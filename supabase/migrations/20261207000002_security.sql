-- =====================================================================
-- ROAMERS · Phase 2 · Row Level Security, helpers and RPCs
--
-- Design notes
-- * Policies never query trip_members directly. They call SECURITY
--   DEFINER helpers that bypass RLS, which avoids recursive policies.
-- * Clients cannot INSERT/UPDATE/DELETE trip_members or INSERT trips
--   directly. Those flows go through the RPCs below, which check
--   permissions and keep invariants (e.g. a trip always has an admin).
-- * Trips are only visible to active members, so knowing a trip's UUID
--   gives nothing. Joining requires the trip's invite code.
-- =====================================================================

-- ---------- Permission helpers (used by policies) ---------------------

create or replace function public.is_trip_member(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trip_members m
    where m.trip_id = p_trip_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  );
$$;

create or replace function public.is_trip_admin(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trip_members m
    where m.trip_id = p_trip_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role = 'admin'
  );
$$;

-- Active members may edit the itinerary while the trip is still open.
create or replace function public.can_edit_itinerary(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_trip_member(p_trip_id)
     and exists (select 1 from public.trips t where t.id = p_trip_id and t.status = 'active');
$$;

-- True when the caller is an active member of a trip that p_user_id
-- belongs (or belonged) to. Lets members see each other's profiles.
create or replace function public.shares_trip_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.trip_members me
    join public.trip_members other on other.trip_id = me.trip_id
    where me.user_id = (select auth.uid())
      and me.status = 'active'
      and other.user_id = p_user_id
  );
$$;

-- ---------- Enable RLS ------------------------------------------------

alter table public.profiles     enable row level security;
alter table public.trips        enable row level security;
alter table public.trip_members enable row level security;
alter table public.stops        enable row level security;
alter table public.route_legs   enable row level security;

-- ---------- Table privileges -----------------------------------------
-- Anonymous visitors get nothing. Signed-in users get only what the
-- app needs; RLS then narrows it down to rows they're allowed to see.

revoke all on public.profiles, public.trips, public.trip_members, public.stops, public.route_legs from anon;
revoke all on public.profiles, public.trips, public.trip_members, public.stops, public.route_legs from authenticated;

grant select on public.profiles to authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;

grant select, delete on public.trips to authenticated;
grant update (name, origin, destination, start_date, end_date, base_currency, status) on public.trips to authenticated;

grant select on public.trip_members to authenticated;

grant select, insert, update, delete on public.stops to authenticated;
grant select, insert, update, delete on public.route_legs to authenticated;

-- ---------- Policies: profiles ---------------------------------------

create policy "profiles: read own or trip-mates"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_trip_with(id));

create policy "profiles: update own"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------- Policies: trips ------------------------------------------

create policy "trips: members can read"
  on public.trips for select to authenticated
  using (public.is_trip_member(id));

create policy "trips: admins can update settings"
  on public.trips for update to authenticated
  using (public.is_trip_admin(id))
  with check (public.is_trip_admin(id));

create policy "trips: admins can delete"
  on public.trips for delete to authenticated
  using (public.is_trip_admin(id));

-- (No INSERT policy: trips are created through create_trip().)

-- ---------- Policies: trip_members -----------------------------------

create policy "trip_members: members can read their trip's roster"
  on public.trip_members for select to authenticated
  using (public.is_trip_member(trip_id));

-- (No write policies: joins, leaves and role changes go through RPCs.)

-- ---------- Policies: stops ------------------------------------------

create policy "stops: members can read"
  on public.stops for select to authenticated
  using (public.is_trip_member(trip_id));

create policy "stops: members can add"
  on public.stops for insert to authenticated
  with check (public.can_edit_itinerary(trip_id));

create policy "stops: members can edit"
  on public.stops for update to authenticated
  using (public.can_edit_itinerary(trip_id))
  with check (public.can_edit_itinerary(trip_id));

create policy "stops: members can remove"
  on public.stops for delete to authenticated
  using (public.can_edit_itinerary(trip_id));

-- ---------- Policies: route_legs -------------------------------------

create policy "route_legs: members can read"
  on public.route_legs for select to authenticated
  using (public.is_trip_member(trip_id));

create policy "route_legs: members can add"
  on public.route_legs for insert to authenticated
  with check (public.can_edit_itinerary(trip_id));

create policy "route_legs: members can edit"
  on public.route_legs for update to authenticated
  using (public.can_edit_itinerary(trip_id))
  with check (public.can_edit_itinerary(trip_id));

create policy "route_legs: members can remove"
  on public.route_legs for delete to authenticated
  using (public.can_edit_itinerary(trip_id));

-- =====================================================================
-- RPCs (SECURITY DEFINER, each does its own permission checks)
-- =====================================================================

create or replace function public.require_user()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  return uid;
end;
$$;

-- Create a trip and make the caller its first admin, atomically.
create or replace function public.create_trip(
  p_name text,
  p_origin text,
  p_destination text,
  p_start_date date,
  p_end_date date,
  p_base_currency text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  new_id uuid;
  attempt int := 0;
begin
  -- Backfill a profile for accounts created before the signup trigger existed.
  insert into public.profiles (id, email)
  select u.id, u.email from auth.users u where u.id = uid
  on conflict (id) do nothing;

  loop
    begin
      insert into public.trips (name, origin, destination, start_date, end_date, base_currency, created_by)
      values (trim(p_name), trim(p_origin), trim(p_destination), p_start_date, p_end_date, upper(p_base_currency), uid)
      returning id into new_id;
      exit;
    exception when unique_violation then
      -- Astronomically unlikely invite-code collision: retry with a new code.
      attempt := attempt + 1;
      if attempt >= 5 then raise; end if;
    end;
  end loop;

  insert into public.trip_members (trip_id, user_id, role)
  values (new_id, uid, 'admin');

  return new_id;
end;
$$;

-- Lets someone holding an invite code see what they're about to join.
-- Returns nothing for unknown codes or closed trips.
create or replace function public.get_invite_preview(p_code text)
returns table (
  name text,
  origin text,
  destination text,
  start_date date,
  end_date date,
  member_count bigint,
  already_member boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.name, t.origin, t.destination, t.start_date, t.end_date,
         (select count(*) from public.trip_members m where m.trip_id = t.id and m.status = 'active'),
         exists (select 1 from public.trip_members m
                 where m.trip_id = t.id and m.user_id = (select auth.uid()) and m.status = 'active')
  from public.trips t
  where t.invite_code = upper(trim(p_code))
    and t.status = 'active'
    and (select auth.uid()) is not null;
$$;

-- Join a trip with its invite code. Records the exact join time.
create or replace function public.join_trip(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  v_trip_id uuid;
begin
  select t.id into v_trip_id
  from public.trips t
  where t.invite_code = upper(trim(p_code)) and t.status = 'active';

  if v_trip_id is null then
    raise exception 'Invalid or expired invite code' using errcode = 'P0002';
  end if;

  insert into public.profiles (id, email)
  select u.id, u.email from auth.users u where u.id = uid
  on conflict (id) do nothing;

  -- Already an active member: nothing to do.
  if exists (select 1 from public.trip_members m
             where m.trip_id = v_trip_id and m.user_id = uid and m.status = 'active') then
    return v_trip_id;
  end if;

  insert into public.trip_members (trip_id, user_id, role, joined_at)
  values (v_trip_id, uid, 'member', clock_timestamp());

  return v_trip_id;
end;
$$;

-- Internal: refuse to remove/demote the last active admin.
create or replace function public.assert_not_last_admin(p_trip_id uuid, p_member_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- Serialise concurrent admin changes on the same trip.
  perform 1 from public.trips where id = p_trip_id for update;

  if exists (select 1 from public.trip_members m
             where m.id = p_member_id and m.role = 'admin' and m.status = 'active')
     and (select count(*) from public.trip_members m
          where m.trip_id = p_trip_id and m.role = 'admin' and m.status = 'active') <= 1 then
    raise exception 'A trip must keep at least one admin. Promote someone else first.'
      using errcode = 'P0001';
  end if;
end;
$$;

-- Admin marks a member as having left. Records left_at.
create or replace function public.mark_member_left(p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  v_trip_id uuid;
begin
  select m.trip_id into v_trip_id
  from public.trip_members m
  where m.id = p_member_id and m.status = 'active';

  if v_trip_id is null or not public.is_trip_admin(v_trip_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  perform public.assert_not_last_admin(v_trip_id, p_member_id);

  update public.trip_members
  set status = 'left', left_at = clock_timestamp()
  where id = p_member_id;
end;
$$;

-- A member leaves a trip themselves.
create or replace function public.leave_trip(p_trip_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  v_member_id uuid;
begin
  select m.id into v_member_id
  from public.trip_members m
  where m.trip_id = p_trip_id and m.user_id = uid and m.status = 'active';

  if v_member_id is null then
    raise exception 'Not a member of this trip' using errcode = '42501';
  end if;

  perform public.assert_not_last_admin(p_trip_id, v_member_id);

  update public.trip_members
  set status = 'left', left_at = clock_timestamp()
  where id = v_member_id;
end;
$$;

-- Admin changes a member's role.
create or replace function public.set_member_role(p_member_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  v_trip_id uuid;
begin
  if p_role not in ('admin', 'member') then
    raise exception 'Invalid role' using errcode = '22023';
  end if;

  select m.trip_id into v_trip_id
  from public.trip_members m
  where m.id = p_member_id and m.status = 'active';

  if v_trip_id is null or not public.is_trip_admin(v_trip_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  if p_role = 'member' then
    perform public.assert_not_last_admin(v_trip_id, p_member_id);
  end if;

  update public.trip_members set role = p_role where id = p_member_id;
end;
$$;

-- Admin rotates the invite code (old links stop working).
create or replace function public.regenerate_invite_code(p_trip_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  v_code text;
begin
  if not public.is_trip_admin(p_trip_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  loop
    begin
      update public.trips set invite_code = public.generate_invite_code()
      where id = p_trip_id
      returning invite_code into v_code;
      return v_code;
    exception when unique_violation then
      null; -- retry
    end;
  end loop;
end;
$$;

-- ---------- Function privileges --------------------------------------
-- Signed-in users may call the RPCs and the read-only policy helpers
-- (policies are evaluated with the caller's privileges). Internal helpers
-- (require_user, assert_not_last_admin, generate_invite_code, triggers)
-- run only inside SECURITY DEFINER functions and are not exposed.

revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.is_trip_member(uuid),
  public.is_trip_admin(uuid),
  public.can_edit_itinerary(uuid),
  public.shares_trip_with(uuid),
  public.create_trip(text, text, text, date, date, text),
  public.get_invite_preview(text),
  public.join_trip(text),
  public.mark_member_left(uuid),
  public.leave_trip(uuid),
  public.set_member_role(uuid, text),
  public.regenerate_invite_code(uuid)
to authenticated;
