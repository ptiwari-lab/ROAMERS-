-- =====================================================================
-- ROAMERS · Route planner
--
-- Reuses the existing stops / route_legs tables. Adds:
--   * stops.kind ('origin' | 'stop' | 'destination') and stops.location
--   * invariants: one origin + one destination per trip, contiguous
--     positions, exactly one leg per consecutive pair of stops
--   * transactional RPCs for every structural change (insert, edit,
--     delete, reorder). Clients can no longer INSERT/DELETE stops or legs
--     directly, so the route cannot be left half-updated or corrupted.
--
-- Safe to run on a database that already has migrations 0001–0003
-- (existing trips are back-filled with origin/destination stops).
-- =====================================================================

-- ---------- Columns & constraints ------------------------------------

alter table public.stops
  add column if not exists kind text not null default 'stop'
    check (kind in ('origin', 'stop', 'destination'));

alter table public.stops
  add column if not exists location text
    check (location is null or char_length(location) <= 200);

create unique index if not exists stops_one_origin_idx
  on public.stops (trip_id) where kind = 'origin';
create unique index if not exists stops_one_destination_idx
  on public.stops (trip_id) where kind = 'destination';

-- A stop has at most one outgoing and one incoming leg.
alter table public.route_legs drop constraint if exists route_legs_one_out;
alter table public.route_legs add constraint route_legs_one_out unique (from_stop_id);
alter table public.route_legs drop constraint if exists route_legs_one_in;
alter table public.route_legs add constraint route_legs_one_in unique (to_stop_id);

-- ---------- Duration of stay is always derived ------------------------

create or replace function public.stops_compute_duration()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.duration := case
    when new.arrival_at is not null and new.departure_at is not null
      then new.departure_at - new.arrival_at
    else null
  end;
  return new;
end;
$$;

drop trigger if exists stops_compute_duration on public.stops;
create trigger stops_compute_duration
  before insert or update on public.stops
  for each row execute function public.stops_compute_duration();

-- ---------- Internal route helpers ------------------------------------

-- Travel mode of each leg, indexed by slot (slot i = leg leaving the stop
-- at position i). Assumes positions are contiguous (the route invariant).
create or replace function public._route_slot_modes(p_trip_id uuid)
returns text[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(coalesce(l.travel_mode, 'car') order by a.position), '{}')
  from public.stops a
  join public.stops b on b.trip_id = a.trip_id and b.position = a.position + 1
  left join public.route_legs l on l.from_stop_id = a.id and l.to_stop_id = b.id
  where a.trip_id = p_trip_id;
$$;

-- Restores the route invariant for one trip:
--   1. positions become 0..n-1 with the origin first and destination last
--   2. legs that don't join consecutive stops are removed
--   3. each consecutive pair without a leg gets one (mode from p_slot_modes)
create or replace function public._normalize_route(p_trip_id uuid, p_slot_modes text[] default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  with ordered as (
    select id,
           (row_number() over (
              order by case kind when 'origin' then 0 when 'destination' then 2 else 1 end,
                       position, created_at, id
           ) - 1)::int as rn
    from public.stops
    where trip_id = p_trip_id
  )
  update public.stops s
  set position = o.rn
  from ordered o
  where s.id = o.id and s.position is distinct from o.rn;

  delete from public.route_legs l
  where l.trip_id = p_trip_id
    and not exists (
      select 1
      from public.stops a
      join public.stops b on b.trip_id = a.trip_id and b.position = a.position + 1
      where a.trip_id = p_trip_id and a.id = l.from_stop_id and b.id = l.to_stop_id
    );

  insert into public.route_legs (trip_id, from_stop_id, to_stop_id, travel_mode)
  select p_trip_id, a.id, b.id, coalesce(p_slot_modes[a.position + 1], 'car')
  from public.stops a
  join public.stops b on b.trip_id = a.trip_id and b.position = a.position + 1
  where a.trip_id = p_trip_id
    and not exists (
      select 1 from public.route_legs l where l.from_stop_id = a.id and l.to_stop_id = b.id
    );
end;
$$;

-- Locks the trip row (serialising concurrent route edits) and checks
-- that the caller may edit this trip's itinerary.
create or replace function public._lock_route_for_edit(p_trip_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform public.require_user();
  perform 1 from public.trips where id = p_trip_id for update;
  if not public.can_edit_itinerary(p_trip_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
end;
$$;

-- ---------- Back-fill existing trips ----------------------------------

do $$
declare
  t record;
begin
  for t in
    select tr.id, tr.origin from public.trips tr
    where not exists (select 1 from public.stops s where s.trip_id = tr.id and s.kind = 'origin')
  loop
    update public.stops set position = position + 1 where trip_id = t.id;
    insert into public.stops (trip_id, name, position, kind) values (t.id, t.origin, 0, 'origin');
  end loop;

  for t in
    select tr.id, tr.destination from public.trips tr
    where not exists (select 1 from public.stops s where s.trip_id = tr.id and s.kind = 'destination')
  loop
    insert into public.stops (trip_id, name, position, kind)
    values (t.id, t.destination,
            (select coalesce(max(position), -1) + 1 from public.stops where trip_id = t.id),
            'destination');
  end loop;

  for t in select id from public.trips loop
    perform public._normalize_route(t.id);
  end loop;
end;
$$;

-- ---------- Keep trips.origin/destination and endpoint stops in sync --

create or replace function public.sync_route_endpoints()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.origin is distinct from old.origin then
    update public.stops set name = new.origin
    where trip_id = new.id and kind = 'origin' and name is distinct from new.origin;
  end if;
  if new.destination is distinct from old.destination then
    update public.stops set name = new.destination
    where trip_id = new.id and kind = 'destination' and name is distinct from new.destination;
  end if;
  return new;
end;
$$;

drop trigger if exists trips_sync_route_endpoints on public.trips;
create trigger trips_sync_route_endpoints
  after update of origin, destination on public.trips
  for each row execute function public.sync_route_endpoints();

-- ---------- create_trip now seeds the route ---------------------------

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
      attempt := attempt + 1;
      if attempt >= 5 then raise; end if;
    end;
  end loop;

  insert into public.trip_members (trip_id, user_id, role)
  values (new_id, uid, 'admin');

  -- Route endpoints: origin → destination, joined by one leg.
  insert into public.stops (trip_id, name, position, kind)
  values (new_id, trim(p_origin), 0, 'origin'),
         (new_id, trim(p_destination), 1, 'destination');
  perform public._normalize_route(new_id);

  return new_id;
end;
$$;

-- ---------- Route RPCs -------------------------------------------------

-- Insert a stop directly after p_after_stop_id (any stop except the
-- destination). The two new legs inherit the mode of the leg they
-- replace unless modes are given.
create or replace function public.insert_stop(
  p_trip_id uuid,
  p_after_stop_id uuid,
  p_name text,
  p_location text default null,
  p_arrival_at timestamptz default null,
  p_departure_at timestamptz default null,
  p_notes text default null,
  p_mode_before text default null,
  p_mode_after text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_after public.stops;
  v_modes text[];
  v_replaced text;
  v_id uuid;
begin
  perform public._lock_route_for_edit(p_trip_id);

  select * into v_after from public.stops where id = p_after_stop_id and trip_id = p_trip_id;
  if not found then
    raise exception 'That stop no longer exists. Refresh and try again.' using errcode = 'P0001';
  end if;
  if v_after.kind = 'destination' then
    raise exception 'New stops must come before the destination.' using errcode = 'P0001';
  end if;

  v_modes := public._route_slot_modes(p_trip_id);
  v_replaced := v_modes[v_after.position + 1];
  v_modes := v_modes[1:v_after.position]
          || array[coalesce(p_mode_before, v_replaced, 'car'), coalesce(p_mode_after, v_replaced, 'car')]
          || v_modes[v_after.position + 2:];

  update public.stops set position = position + 1
  where trip_id = p_trip_id and position > v_after.position;

  insert into public.stops (trip_id, name, location, position, kind, arrival_at, departure_at, notes)
  values (p_trip_id, trim(p_name), nullif(trim(p_location), ''), v_after.position + 1, 'stop',
          p_arrival_at, p_departure_at, nullif(trim(p_notes), ''))
  returning id into v_id;

  perform public._normalize_route(p_trip_id, v_modes);
  return v_id;
end;
$$;

-- Edit a stop's details. Renaming the origin/destination is admin-only
-- and also updates the trip's origin/destination.
create or replace function public.update_stop(
  p_stop_id uuid,
  p_name text,
  p_location text default null,
  p_arrival_at timestamptz default null,
  p_departure_at timestamptz default null,
  p_notes text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.stops;
begin
  select * into v from public.stops where id = p_stop_id;
  if not found then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  perform public._lock_route_for_edit(v.trip_id);

  if v.kind <> 'stop' and trim(p_name) <> v.name and not public.is_trip_admin(v.trip_id) then
    raise exception 'Only trip admins can rename the origin or destination.' using errcode = 'P0001';
  end if;

  update public.stops
  set name = trim(p_name),
      location = nullif(trim(p_location), ''),
      arrival_at = p_arrival_at,
      departure_at = p_departure_at,
      notes = nullif(trim(p_notes), '')
  where id = p_stop_id;

  if v.kind = 'origin' then
    update public.trips set origin = trim(p_name) where id = v.trip_id and origin <> trim(p_name);
  elsif v.kind = 'destination' then
    update public.trips set destination = trim(p_name) where id = v.trip_id and destination <> trim(p_name);
  end if;
end;
$$;

-- Delete an intermediate stop. Its neighbours are joined by one leg that
-- keeps the mode of the leg arriving at the deleted stop.
create or replace function public.delete_stop(p_stop_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.stops;
  v_modes text[];
begin
  select * into v from public.stops where id = p_stop_id;
  if not found then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  perform public._lock_route_for_edit(v.trip_id);

  if v.kind <> 'stop' then
    raise exception 'The origin and destination can''t be removed. Change them in trip settings instead.'
      using errcode = 'P0001';
  end if;

  v_modes := public._route_slot_modes(v.trip_id);
  v_modes := v_modes[1:v.position] || v_modes[v.position + 2:];

  delete from public.stops where id = p_stop_id;
  perform public._normalize_route(v.trip_id, v_modes);
end;
$$;

-- Reorder the whole route in one transaction. The origin must stay first
-- and the destination last. Legs keep their mode by slot.
create or replace function public.reorder_stops(p_trip_id uuid, p_stop_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int;
  v_modes text[];
begin
  perform public._lock_route_for_edit(p_trip_id);

  select count(*) into n from public.stops where trip_id = p_trip_id;
  if n <> coalesce(array_length(p_stop_ids, 1), 0)
     or n <> (select count(distinct x) from unnest(p_stop_ids) x)
     or n <> (select count(*) from public.stops where trip_id = p_trip_id and id = any (p_stop_ids)) then
    raise exception 'Stop list does not match this trip' using errcode = '22023';
  end if;

  if (select kind from public.stops where id = p_stop_ids[1]) <> 'origin'
     or (select kind from public.stops where id = p_stop_ids[n]) <> 'destination' then
    raise exception 'The origin must stay first and the destination last.' using errcode = 'P0001';
  end if;

  v_modes := public._route_slot_modes(p_trip_id);

  update public.stops s
  set position = o.ord - 1
  from unnest(p_stop_ids) with ordinality as o (id, ord)
  where s.id = o.id and s.trip_id = p_trip_id;

  perform public._normalize_route(p_trip_id, v_modes);
end;
$$;

-- ---------- Privileges ------------------------------------------------
-- Structural changes go through the RPCs above. Clients may only change
-- a leg's travel mode directly (RLS: active members of an open trip).

revoke insert, update, delete on public.stops from authenticated;
revoke insert, update, delete on public.route_legs from authenticated;
grant update (travel_mode) on public.route_legs to authenticated;

drop policy if exists "stops: members can add" on public.stops;
drop policy if exists "stops: members can edit" on public.stops;
drop policy if exists "stops: members can remove" on public.stops;
drop policy if exists "route_legs: members can add" on public.route_legs;
drop policy if exists "route_legs: members can remove" on public.route_legs;

revoke execute on function
  public.stops_compute_duration(),
  public._route_slot_modes(uuid),
  public._normalize_route(uuid, text[]),
  public._lock_route_for_edit(uuid),
  public.sync_route_endpoints()
from public, anon, authenticated;

revoke execute on function
  public.create_trip(text, text, text, date, date, text),
  public.insert_stop(uuid, uuid, text, text, timestamptz, timestamptz, text, text, text),
  public.update_stop(uuid, text, text, timestamptz, timestamptz, text),
  public.delete_stop(uuid),
  public.reorder_stops(uuid, uuid[])
from public, anon;

grant execute on function
  public.create_trip(text, text, text, date, date, text),
  public.insert_stop(uuid, uuid, text, text, timestamptz, timestamptz, text, text, text),
  public.update_stop(uuid, text, text, timestamptz, timestamptz, text),
  public.delete_stop(uuid),
  public.reorder_stops(uuid, uuid[])
to authenticated;
