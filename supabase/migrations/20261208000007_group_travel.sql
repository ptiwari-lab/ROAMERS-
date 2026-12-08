-- =============================================================================
-- ROAMERS · migration 7 · Group travel
--   Team Leader (+ history), public/private trips with joining rules, join
--   requests (+ waitlist, capacity), trip budget (+ history, 75/90/100% alerts),
--   compulsory/optional expense requests with per-member consent, private travel
--   interests, in-app notifications and trip announcements.
--
-- Safe to run more than once. Requires migrations 1–6.
-- All money is integer minor units (paise). All writes go through checked
-- SECURITY DEFINER functions; clients only get SELECT, narrowed by RLS.
-- =============================================================================

-- ---------- Trips: leader, visibility, joining rules, budget ------------------
alter table public.trips
  add column if not exists leader_id              uuid references public.profiles (id) on delete restrict,
  add column if not exists visibility             text not null default 'private',
  add column if not exists join_mode              text not null default 'approval',
  add column if not exists capacity               int,
  add column if not exists registration_closes_on date,
  add column if not exists description            text,
  add column if not exists category               text,
  add column if not exists min_age                int,
  add column if not exists requirements           text,
  add column if not exists show_budget            boolean not null default false,
  add column if not exists budget_total           bigint,
  add column if not exists budget_per_person      bigint,
  add column if not exists budget_alert_level     int not null default 0;

alter table public.trips drop constraint if exists trips_visibility_valid;
alter table public.trips add constraint trips_visibility_valid check (visibility in ('private', 'public'));
alter table public.trips drop constraint if exists trips_join_mode_valid;
alter table public.trips add constraint trips_join_mode_valid check (join_mode in ('open', 'approval'));
alter table public.trips drop constraint if exists trips_capacity_valid;
alter table public.trips add constraint trips_capacity_valid check (capacity is null or capacity between 1 and 500);
alter table public.trips drop constraint if exists trips_description_len;
alter table public.trips add constraint trips_description_len check (description is null or char_length(description) <= 2000);
alter table public.trips drop constraint if exists trips_requirements_len;
alter table public.trips add constraint trips_requirements_len check (requirements is null or char_length(requirements) <= 2000);
alter table public.trips drop constraint if exists trips_min_age_valid;
alter table public.trips add constraint trips_min_age_valid check (min_age is null or min_age between 1 and 100);
alter table public.trips drop constraint if exists trips_category_valid;
alter table public.trips add constraint trips_category_valid check (category is null or category in (
  'road_trip', 'adventure', 'trekking', 'mountains', 'beach', 'wildlife', 'heritage', 'cultural',
  'pilgrimage', 'religious_event', 'food', 'city', 'other'));
alter table public.trips drop constraint if exists trips_budget_valid;
alter table public.trips add constraint trips_budget_valid check (
  (budget_total is null or budget_total between 1 and 100000000000) and
  (budget_per_person is null or budget_per_person between 1 and 100000000000));
alter table public.trips drop constraint if exists trips_alert_level_valid;
alter table public.trips add constraint trips_alert_level_valid check (budget_alert_level in (0, 75, 90, 100));

-- Expense type (separate from planned/paid status): standard, or confirmed from a compulsory/optional request.
alter table public.expenses add column if not exists kind text not null default 'standard';

-- Every trip has a Team Leader: the creator unless changed. Existing trips stay private.
update public.trips set leader_id = created_by where leader_id is null;
alter table public.trips alter column leader_id set not null;

create or replace function public._trips_default_leader()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.leader_id := coalesce(new.leader_id, new.created_by);
  return new;
end;
$$;
drop trigger if exists trips_default_leader on public.trips;
create trigger trips_default_leader before insert on public.trips
  for each row execute function public._trips_default_leader();

create index if not exists trips_public_idx on public.trips (start_date) where visibility = 'public';
create index if not exists trips_leader_idx on public.trips (leader_id);

-- ---------- Helpers ------------------------------------------------------------
-- The caller is the trip's Team Leader AND still an active member.
create or replace function public.is_trip_leader(p_trip_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trips t where t.id = p_trip_id and t.leader_id = (select auth.uid()))
     and public.is_trip_member(p_trip_id);
$$;

-- The trip's own calendar date "today".
create or replace function public._trip_today(p_trip_id uuid)
returns date language sql stable set search_path = '' as $$
  select (now() at time zone coalesce(t.time_zone, 'Asia/Kolkata'))::date from public.trips t where t.id = p_trip_id;
$$;

-- ---------- Notifications ----------------------------------------------------
create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  trip_id     uuid references public.trips (id) on delete cascade,
  kind        text not null check (kind in (
                'expense_request', 'expense_response', 'expense_confirmed', 'expense_cancelled',
                'join_request', 'join_decision', 'itinerary', 'leadership', 'budget', 'announcement', 'member_joined')),
  title       text not null check (char_length(title) <= 200),
  body        text check (body is null or char_length(body) <= 1000),
  link        text check (link is null or link ~ '^/'),
  dedupe_key  text not null default gen_random_uuid()::text,
  read_at     timestamptz,
  created_at  timestamptz not null default clock_timestamp(),
  constraint notifications_dedupe unique (user_id, dedupe_key)
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

-- Internal: one notification, never duplicated for the same (user, dedupe key).
create or replace function public._notify(
  p_user uuid, p_trip uuid, p_kind text, p_title text, p_body text, p_link text, p_dedupe text default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then return; end if;
  insert into public.notifications (user_id, trip_id, kind, title, body, link, dedupe_key)
  values (p_user, p_trip, p_kind, left(p_title, 200), left(p_body, 1000), p_link, coalesce(p_dedupe, gen_random_uuid()::text))
  on conflict (user_id, dedupe_key) do nothing;
end;
$$;

-- Internal: notify every active member of a trip except p_except.
create or replace function public._notify_members(
  p_trip uuid, p_except uuid, p_kind text, p_title text, p_body text, p_link text, p_dedupe text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select m.user_id from public.trip_members m
           where m.trip_id = p_trip and m.status = 'active' and m.user_id is distinct from p_except loop
    perform public._notify(r.user_id, p_trip, p_kind, p_title, p_body, p_link, p_dedupe);
  end loop;
end;
$$;

-- Internal: notify the leader and admins (deduplicated per person).
create or replace function public._notify_managers(
  p_trip uuid, p_except uuid, p_kind text, p_title text, p_body text, p_link text, p_dedupe text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select distinct m.user_id from public.trip_members m join public.trips t on t.id = m.trip_id
           where m.trip_id = p_trip and m.status = 'active' and (m.role = 'admin' or m.user_id = t.leader_id)
             and m.user_id is distinct from p_except loop
    perform public._notify(r.user_id, p_trip, p_kind, p_title, p_body, p_link, p_dedupe);
  end loop;
end;
$$;

create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns int language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_user(); n int;
begin
  update public.notifications set read_at = clock_timestamp()
  where user_id = uid and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ---------- Team Leader ---------------------------------------------------------
create table if not exists public.leadership_events (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references public.trips (id) on delete cascade,
  from_user   uuid references public.profiles (id) on delete restrict,
  to_user     uuid not null references public.profiles (id) on delete restrict,
  changed_by  uuid not null references public.profiles (id) on delete restrict,
  note        text check (note is null or char_length(note) <= 300),
  created_at  timestamptz not null default clock_timestamp()
);
create index if not exists leadership_events_trip_idx on public.leadership_events (trip_id, created_at);

-- The current leader (or an admin, e.g. if the leader has left) hands leadership to an active member.
create or replace function public.transfer_leadership(p_trip_id uuid, p_new_leader uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_user(); v_trip public.trips;
begin
  select * into v_trip from public.trips where id = p_trip_id for update;
  if not found or not public.is_trip_member(p_trip_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not (public.is_trip_leader(p_trip_id) or public.is_trip_admin(p_trip_id)) then
    raise exception 'Only the Team Leader or a trip admin can change the Team Leader.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.trip_members m where m.trip_id = p_trip_id and m.user_id = p_new_leader and m.status = 'active') then
    raise exception 'The new Team Leader must be an active member of the trip.' using errcode = '22023';
  end if;
  if v_trip.leader_id = p_new_leader then raise exception 'That person is already the Team Leader.' using errcode = '22023'; end if;
  update public.trips set leader_id = p_new_leader, updated_at = now() where id = p_trip_id;
  insert into public.leadership_events (trip_id, from_user, to_user, changed_by, note)
  values (p_trip_id, v_trip.leader_id, p_new_leader, uid, nullif(trim(p_note), ''));
  perform public._notify_members(p_trip_id, uid, 'leadership',
    public._display_name(p_new_leader) || ' is now the Team Leader of ' || v_trip.name,
    nullif(trim(p_note), ''), '/trips/' || p_trip_id || '/members', 'leader:' || p_trip_id || ':' || p_new_leader || ':' || clock_timestamp());
end;
$$;

-- ---------- Sharing: visibility & joining rules ------------------------------------
create or replace function public.update_trip_sharing(
  p_trip_id uuid, p_visibility text, p_join_mode text, p_capacity int, p_registration_closes_on date,
  p_description text, p_category text, p_min_age int, p_requirements text, p_show_budget boolean
) returns void language plpgsql security definer set search_path = '' as $$
declare v_active int;
begin
  perform public.require_user();
  perform 1 from public.trips where id = p_trip_id for update;
  if not found or not (public.is_trip_admin(p_trip_id) or public.is_trip_leader(p_trip_id)) then
    raise exception 'Only the Team Leader or a trip admin can change how people join.' using errcode = '42501';
  end if;
  select count(*) into v_active from public.trip_members where trip_id = p_trip_id and status = 'active';
  if p_capacity is not null and p_capacity < v_active then
    raise exception 'Capacity can''t be lower than the % people already on the trip.', v_active using errcode = '22023';
  end if;
  update public.trips set
    visibility = p_visibility, join_mode = p_join_mode, capacity = p_capacity,
    registration_closes_on = p_registration_closes_on,
    description = nullif(trim(p_description), ''), category = p_category, min_age = p_min_age,
    requirements = nullif(trim(p_requirements), ''), show_budget = coalesce(p_show_budget, false), updated_at = now()
  where id = p_trip_id;
end;
$$;

-- Capacity is enforced for EVERY way of joining (invite code, open joining, approvals).
create or replace function public._enforce_capacity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_cap int; v_active int;
begin
  if new.status <> 'active' then return new; end if;
  select capacity into v_cap from public.trips where id = new.trip_id for update;
  if v_cap is null then return new; end if;
  select count(*) into v_active from public.trip_members where trip_id = new.trip_id and status = 'active';
  if v_active >= v_cap then raise exception 'This trip is full (% of % places taken).', v_active, v_cap using errcode = '23514'; end if;
  return new;
end;
$$;
drop trigger if exists trip_members_capacity on public.trip_members;
create trigger trip_members_capacity before insert on public.trip_members
  for each row execute function public._enforce_capacity();

-- ---------- Join requests (public trips) ------------------------------------------
create table if not exists public.trip_join_requests (
  id              uuid primary key default gen_random_uuid(),
  trip_id         uuid not null references public.trips (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  status          text not null default 'pending' check (status in ('pending', 'waitlisted', 'approved', 'rejected', 'cancelled')),
  message         text check (message is null or char_length(message) <= 500),
  requester_name  text not null default 'Traveller' check (char_length(requester_name) <= 100),
  acknowledged    boolean not null default false,
  decided_by      uuid references public.profiles (id) on delete set null,
  decided_at      timestamptz,
  decision_note   text check (decision_note is null or char_length(decision_note) <= 500),
  created_at      timestamptz not null default clock_timestamp()
);
-- At most one open request per person per trip.
alter table public.trip_join_requests add column if not exists requester_name text not null default 'Traveller';
create unique index if not exists trip_join_requests_one_open on public.trip_join_requests (trip_id, user_id)
  where status in ('pending', 'waitlisted');
create index if not exists trip_join_requests_trip_idx on public.trip_join_requests (trip_id, status);

-- Public listing: safe fields only (no emails, no member list). Never returns private trips.
create or replace function public.list_public_trips(
  p_query text default null, p_from date default null, p_to date default null, p_category text default null,
  p_has_space boolean default false, p_budget_max bigint default null, p_trip_id uuid default null
) returns table (
  id uuid, name text, origin text, destination text, start_date date, end_date date, description text, category text,
  leader_name text, capacity int, member_count int, spots_left int, registration_closes_on date, registration_open boolean,
  join_mode text, currency text, budget_total bigint, budget_per_person bigint, min_age int, requirements text, my_status text
) language sql stable security definer set search_path = '' as $$
  with base as (
    select t.*,
      (select count(*)::int from public.trip_members m where m.trip_id = t.id and m.status = 'active') as n_active,
      (select (now() at time zone coalesce(t.time_zone, 'Asia/Kolkata'))::date) as today
    from public.trips t
    where t.visibility = 'public' and t.status = 'active'
      and (p_trip_id is null or t.id = p_trip_id)
  )
  select b.id, b.name, b.origin, b.destination, b.start_date, b.end_date, b.description, b.category,
    coalesce((select nullif(trim(p.full_name), '') from public.profiles p where p.id = b.leader_id), 'Team Leader'), b.capacity, b.n_active,
    case when b.capacity is null then null else greatest(b.capacity - b.n_active, 0) end,
    b.registration_closes_on,
    (b.registration_closes_on is null or b.registration_closes_on >= b.today) and b.end_date >= b.today,
    b.join_mode, b.base_currency,
    case when b.show_budget then b.budget_total end, case when b.show_budget then b.budget_per_person end,
    b.min_age, b.requirements,
    case
      when exists (select 1 from public.trip_members m where m.trip_id = b.id and m.user_id = (select auth.uid()) and m.status = 'active') then 'member'
      else coalesce((select r.status from public.trip_join_requests r where r.trip_id = b.id and r.user_id = (select auth.uid())
                     order by r.created_at desc limit 1), 'none')
    end
  from base b
  where (p_query is null or trim(p_query) = '' or b.destination ilike '%' || trim(p_query) || '%' or b.origin ilike '%' || trim(p_query) || '%'
         or b.name ilike '%' || trim(p_query) || '%')
    and (p_from is null or b.end_date >= p_from)
    and (p_to is null or b.start_date <= p_to)
    and (p_category is null or p_category = '' or b.category = p_category)
    and (not coalesce(p_has_space, false) or b.capacity is null or b.capacity > b.n_active)
    and (p_budget_max is null or (b.show_budget and coalesce(b.budget_per_person, b.budget_total) <= p_budget_max))
  order by b.start_date, b.name
  limit 200;
$$;

-- Join a public trip: open joining → member now; approval → pending; full → waitlist.
create or replace function public.request_to_join(p_trip_id uuid, p_message text default null, p_acknowledged boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_user(); v_trip public.trips; v_active int; v_last text; v_name text;
begin
  select * into v_trip from public.trips where id = p_trip_id for update;
  -- Private (or missing) trips look identical: nothing to find.
  if not found or v_trip.visibility <> 'public' then raise exception 'Trip not found.' using errcode = 'P0002'; end if;
  if v_trip.status <> 'active' then raise exception 'This trip is closed.' using errcode = '22023'; end if;
  if (v_trip.registration_closes_on is not null and v_trip.registration_closes_on < public._trip_today(p_trip_id))
     or v_trip.end_date < public._trip_today(p_trip_id) then
    raise exception 'Registration for this trip has closed.' using errcode = '22023';
  end if;
  if exists (select 1 from public.trip_members where trip_id = p_trip_id and user_id = uid and status = 'active') then
    raise exception 'You''re already on this trip.' using errcode = '23505';
  end if;
  if exists (select 1 from public.trip_join_requests where trip_id = p_trip_id and user_id = uid and status in ('pending', 'waitlisted')) then
    raise exception 'You''ve already asked to join this trip. The Team Leader will reply.' using errcode = '23505';
  end if;
  select status into v_last from public.trip_join_requests where trip_id = p_trip_id and user_id = uid order by created_at desc limit 1;
  if v_last = 'rejected' then raise exception 'The Team Leader has declined your request for this trip.' using errcode = '42501'; end if;
  if (v_trip.requirements is not null or v_trip.min_age is not null) and not coalesce(p_acknowledged, false) then
    raise exception 'Please confirm you''ve read and meet the trip''s requirements.' using errcode = '22023';
  end if;

  insert into public.profiles (id, email) select u.id, u.email from auth.users u where u.id = uid on conflict (id) do nothing;
  -- A name for the leader to see: full name only, never derived from the email.
  select coalesce(nullif(left(trim(full_name), 100), ''), 'Traveller') into v_name from public.profiles where id = uid;
  select count(*) into v_active from public.trip_members where trip_id = p_trip_id and status = 'active';

  if v_trip.capacity is not null and v_active >= v_trip.capacity then
    insert into public.trip_join_requests (trip_id, user_id, status, message, acknowledged, requester_name)
    values (p_trip_id, uid, 'waitlisted', nullif(trim(p_message), ''), coalesce(p_acknowledged, false), v_name);
    perform public._notify_managers(p_trip_id, uid, 'join_request', v_name || ' joined the waitlist for ' || v_trip.name,
      nullif(trim(p_message), ''), '/trips/' || p_trip_id || '/members', 'joinreq:' || p_trip_id || ':' || uid || ':' || clock_timestamp());
    return 'waitlisted';
  end if;

  if v_trip.join_mode = 'open' then
    insert into public.trip_members (trip_id, user_id, role, joined_at) values (p_trip_id, uid, 'member', clock_timestamp());
    insert into public.trip_join_requests (trip_id, user_id, status, message, acknowledged, decided_at, requester_name)
    values (p_trip_id, uid, 'approved', nullif(trim(p_message), ''), coalesce(p_acknowledged, false), clock_timestamp(), v_name);
    perform public._notify_managers(p_trip_id, uid, 'member_joined', v_name || ' joined ' || v_trip.name,
      null, '/trips/' || p_trip_id || '/members', 'joined:' || p_trip_id || ':' || uid || ':' || clock_timestamp());
    return 'joined';
  end if;

  insert into public.trip_join_requests (trip_id, user_id, status, message, acknowledged, requester_name)
  values (p_trip_id, uid, 'pending', nullif(trim(p_message), ''), coalesce(p_acknowledged, false), v_name);
  perform public._notify_managers(p_trip_id, uid, 'join_request', v_name || ' asked to join ' || v_trip.name,
    nullif(trim(p_message), ''), '/trips/' || p_trip_id || '/members', 'joinreq:' || p_trip_id || ':' || uid || ':' || clock_timestamp());
  return 'pending';
end;
$$;

create or replace function public.decide_join_request(p_request_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_user(); v_req public.trip_join_requests; v_trip public.trips;
begin
  select * into v_req from public.trip_join_requests where id = p_request_id;
  if not found then raise exception 'That request no longer exists.' using errcode = 'P0002'; end if;
  select * into v_trip from public.trips where id = v_req.trip_id for update;
  if not (public.is_trip_leader(v_req.trip_id) or public.is_trip_admin(v_req.trip_id)) then
    raise exception 'Only the Team Leader or a trip admin can answer join requests.' using errcode = '42501';
  end if;
  if v_req.status not in ('pending', 'waitlisted') then raise exception 'This request has already been answered.' using errcode = '22023'; end if;
  if p_approve then
    if v_trip.status <> 'active' then raise exception 'This trip is closed.' using errcode = '22023'; end if;
    if not exists (select 1 from public.trip_members where trip_id = v_req.trip_id and user_id = v_req.user_id and status = 'active') then
      insert into public.trip_members (trip_id, user_id, role, joined_at) values (v_req.trip_id, v_req.user_id, 'member', clock_timestamp());
    end if;
  end if;
  update public.trip_join_requests set status = case when p_approve then 'approved' else 'rejected' end,
    decided_by = uid, decided_at = clock_timestamp(), decision_note = nullif(trim(p_note), '')
  where id = p_request_id;
  perform public._notify(v_req.user_id, v_req.trip_id, 'join_decision',
    case when p_approve then 'You''re in! Your request to join ' || v_trip.name || ' was approved'
         else 'Your request to join ' || v_trip.name || ' was declined' end,
    nullif(trim(p_note), ''),
    case when p_approve then '/trips/' || v_req.trip_id else '/explore' end,
    'joindecision:' || p_request_id);
end;
$$;

create or replace function public.cancel_join_request(p_request_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_user();
begin
  update public.trip_join_requests set status = 'cancelled', decided_at = clock_timestamp()
  where id = p_request_id and user_id = uid and status in ('pending', 'waitlisted');
  if not found then raise exception 'There''s no open request to cancel.' using errcode = 'P0002'; end if;
end;
$$;

-- ---------- Budget ---------------------------------------------------------------------
create table if not exists public.budget_history (
  id                  uuid primary key default gen_random_uuid(),
  trip_id             uuid not null references public.trips (id) on delete cascade,
  old_total           bigint,
  new_total           bigint,
  old_per_person      bigint,
  new_per_person      bigint,
  changed_by          uuid not null references public.profiles (id) on delete restrict,
  note                text check (note is null or char_length(note) <= 300),
  created_at          timestamptz not null default clock_timestamp()
);
create index if not exists budget_history_trip_idx on public.budget_history (trip_id, created_at);

-- Budget usage = paid expenses + confirmed-but-unpaid commitments (planned expenses that came
-- from a compulsory/optional request). Ordinary planned expenses and open proposals are NOT counted.
create or replace function public._budget_used(p_trip_id uuid)
returns bigint language sql stable set search_path = '' as $$
  select coalesce(sum(amount), 0)::bigint from public.expenses
  where trip_id = p_trip_id and (status = 'paid' or kind in ('compulsory', 'optional'));
$$;

-- Raise a 75 / 90 / 100 % alert once per threshold (per budget value) to the leader and admins.
create or replace function public._budget_check(p_trip_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_trip public.trips; v_used bigint; v_level int;
begin
  select * into v_trip from public.trips where id = p_trip_id;
  if not found then return; end if;
  if v_trip.budget_total is null then
    if v_trip.budget_alert_level <> 0 then update public.trips set budget_alert_level = 0 where id = p_trip_id; end if;
    return;
  end if;
  v_used := public._budget_used(p_trip_id);
  v_level := case when v_used * 100 >= v_trip.budget_total * 100 then 100
                  when v_used * 100 >= v_trip.budget_total * 90 then 90
                  when v_used * 100 >= v_trip.budget_total * 75 then 75 else 0 end;
  if v_level > v_trip.budget_alert_level then
    perform public._notify_managers(p_trip_id, null, 'budget',
      case when v_level = 100 then v_trip.name || ' has reached its budget'
           else v_trip.name || ' has used ' || v_level || '% of its budget' end,
      'Spent and committed so far: ' || v_used || ' of ' || v_trip.budget_total || ' (minor units).',
      '/trips/' || p_trip_id || '/analytics', 'budget:' || p_trip_id || ':' || v_level || ':' || v_trip.budget_total);
  end if;
  if v_level <> v_trip.budget_alert_level then update public.trips set budget_alert_level = v_level where id = p_trip_id; end if;
end;
$$;

create or replace function public.set_trip_budget(p_trip_id uuid, p_total bigint, p_per_person bigint, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_user(); v_trip public.trips;
begin
  select * into v_trip from public.trips where id = p_trip_id for update;
  if not found or not public.is_trip_leader(p_trip_id) then
    raise exception 'Only the Team Leader can set the budget.' using errcode = '42501';
  end if;
  if (p_total is not null and p_total <= 0) or (p_per_person is not null and p_per_person <= 0) then
    raise exception 'A budget must be more than zero (or left empty).' using errcode = '22023';
  end if;
  if v_trip.budget_total is not distinct from p_total and v_trip.budget_per_person is not distinct from p_per_person then return; end if;
  update public.trips set budget_total = p_total, budget_per_person = p_per_person, updated_at = now() where id = p_trip_id;
  insert into public.budget_history (trip_id, old_total, new_total, old_per_person, new_per_person, changed_by, note)
  values (p_trip_id, v_trip.budget_total, p_total, v_trip.budget_per_person, p_per_person, uid, nullif(trim(p_note), ''));
  perform public._budget_check(p_trip_id);
end;
$$;

-- ---------- Expense kinds and requests --------------------------------------------
create table if not exists public.expense_requests (
  id                    uuid primary key default gen_random_uuid(),
  trip_id               uuid not null references public.trips (id) on delete cascade,
  kind                  text not null check (kind in ('compulsory', 'optional')),
  title                 text not null check (char_length(trim(title)) between 1 and 120),
  description           text check (description is null or char_length(description) <= 1000),
  amount                bigint not null check (amount > 0 and amount <= 100000000000),
  currency              text not null check (currency ~ '^[A-Z]{3}$'),
  category              text not null check (category in ('stay', 'food', 'transport', 'activities', 'shopping', 'other')),
  expense_date          date not null,
  split_type            text not null check (split_type in ('equal', 'exact')),
  deadline              timestamptz,
  -- Optional record that the booking was already paid by someone (shown separately from contributions).
  prepaid_by            uuid references public.profiles (id) on delete restrict,
  status                text not null default 'open' check (status in ('open', 'confirmed', 'cancelled')),
  created_by            uuid not null references public.profiles (id) on delete restrict,
  created_at            timestamptz not null default clock_timestamp(),
  confirmed_expense_id  uuid references public.expenses (id) on delete set null,
  confirmed_by          uuid references public.profiles (id) on delete set null,
  confirmed_at          timestamptz,
  cancelled_by          uuid references public.profiles (id) on delete set null,
  cancelled_at          timestamptz,
  cancel_reason         text check (cancel_reason is null or char_length(cancel_reason) <= 300)
);
create index if not exists expense_requests_trip_idx on public.expense_requests (trip_id, created_at);

create table if not exists public.expense_request_responses (
  request_id      uuid not null references public.expense_requests (id) on delete cascade,
  trip_id         uuid not null references public.trips (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete restrict,
  proposed_share  bigint not null check (proposed_share > 0),
  status          text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  responded_at    timestamptz,
  note            text check (note is null or char_length(note) <= 300),
  primary key (request_id, user_id),
  constraint responses_responded_consistent check ((status = 'pending') = (responded_at is null))
);
create index if not exists expense_request_responses_user_idx on public.expense_request_responses (user_id, status);

alter table public.expenses
  add column if not exists request_id uuid references public.expense_requests (id) on delete set null;
alter table public.expenses drop constraint if exists expenses_kind_valid;
alter table public.expenses add constraint expenses_kind_valid check (kind in ('standard', 'compulsory', 'optional'));

-- A confirmed request's shares are what people agreed to: lock them against later edits.
create or replace function public._lock_request_splits()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_req uuid;
begin
  select request_id into v_req from public.expenses where id = coalesce(new.expense_id, old.expense_id);
  if v_req is not null then
    raise exception 'This expense was confirmed from a request, so its participants and shares are locked to what people accepted.'
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
drop trigger if exists expense_splits_request_lock on public.expense_splits;
create trigger expense_splits_request_lock before insert or update or delete on public.expense_splits
  for each row execute function public._lock_request_splits();

create or replace function public._lock_request_expense()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.request_id is not null and (
       new.amount, new.title, new.category, new.expense_date, new.expense_time, new.paid_by, new.split_type, new.kind, new.request_id
     ) is distinct from (
       old.amount, old.title, old.category, old.expense_date, old.expense_time, old.paid_by, old.split_type, old.kind, old.request_id) then
    raise exception 'This expense was confirmed from a request, so it can''t be edited. Only its paid/planned status can change.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
-- Only the Team Leader may delete an expense that came from a request; the request is then marked cancelled.
create or replace function public._guard_request_expense_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.request_id is null then return old; end if;
  if not exists (select 1 from public.trips where id = old.trip_id) then return old; end if;  -- whole trip deleted
  if not public.is_trip_leader(old.trip_id) then
    raise exception 'Only the Team Leader can delete an expense that people accepted through a request.' using errcode = '42501';
  end if;
  update public.expense_requests set status = 'cancelled', cancelled_by = (select auth.uid()), cancelled_at = clock_timestamp(),
    cancel_reason = 'The confirmed expense was deleted.' where id = old.request_id;
  return old;
end;
$$;
drop trigger if exists expenses_request_delete on public.expenses;
create trigger expenses_request_delete before delete on public.expenses
  for each row execute function public._guard_request_expense_delete();

drop trigger if exists expenses_request_lock on public.expenses;
create trigger expenses_request_lock before update on public.expenses
  for each row execute function public._lock_request_expense();

-- Any expense change re-checks the budget thresholds.
create or replace function public._expenses_budget_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public._budget_check(coalesce(new.trip_id, old.trip_id));
  return null;
end;
$$;
drop trigger if exists expenses_budget_check on public.expenses;
create trigger expenses_budget_check after insert or update or delete on public.expenses
  for each row execute function public._expenses_budget_trigger();

-- Leader proposes a compulsory or optional expense to selected active members.
-- p_recipients: [{"user_id": uuid, "share_amount": int}] — share_amount only for exact splits.
-- Equal split: floor(amount / n) each; the leftover paise go one each to recipients in user-id order.
create or replace function public.create_expense_request(
  p_trip_id uuid, p_kind text, p_title text, p_description text, p_amount bigint, p_category text,
  p_expense_date date, p_split_type text, p_recipients jsonb, p_deadline timestamptz default null, p_prepaid_by uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user(); v_trip public.trips; v_id uuid; v_n int; v_distinct int; v_sum bigint; r record; i int := 0;
begin
  select * into v_trip from public.trips where id = p_trip_id for update;
  if not found or not public.is_trip_member(p_trip_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not public.is_trip_leader(p_trip_id) then
    raise exception 'Only the Team Leader can propose compulsory or optional expenses.' using errcode = '42501';
  end if;
  if v_trip.status <> 'active' then raise exception 'This trip is closed. An admin can reopen it on the Settlement page.' using errcode = '22023'; end if;
  if p_kind not in ('compulsory', 'optional') then raise exception 'Unknown expense type.' using errcode = '22023'; end if;
  if p_split_type not in ('equal', 'exact') then raise exception 'Unknown split type.' using errcode = '22023'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'The amount must be more than zero.' using errcode = '22023'; end if;
  if p_deadline is not null and p_deadline <= now() then raise exception 'The deadline must be in the future.' using errcode = '22023'; end if;
  if p_prepaid_by is not null and not exists (select 1 from public.trip_members where trip_id = p_trip_id and user_id = p_prepaid_by and status = 'active') then
    raise exception 'The person who paid must be an active member.' using errcode = '22023';
  end if;
  if p_recipients is null or jsonb_typeof(p_recipients) <> 'array' or jsonb_array_length(p_recipients) = 0 then
    raise exception 'Choose at least one person to send this to.' using errcode = '22023';
  end if;
  select count(*), count(distinct (e->>'user_id')) into v_n, v_distinct from jsonb_array_elements(p_recipients) e;
  if v_n <> v_distinct then raise exception 'Someone is listed twice.' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(p_recipients) e
             where not exists (select 1 from public.trip_members m where m.trip_id = p_trip_id and m.user_id = (e->>'user_id')::uuid and m.status = 'active')) then
    raise exception 'Requests can only be sent to active members of the trip.' using errcode = '22023';
  end if;
  if p_split_type = 'exact' then
    if exists (select 1 from jsonb_array_elements(p_recipients) e where coalesce((e->>'share_amount')::bigint, 0) <= 0) then
      raise exception 'Every share must be more than zero.' using errcode = '22023';
    end if;
    select sum((e->>'share_amount')::bigint) into v_sum from jsonb_array_elements(p_recipients) e;
    if v_sum <> p_amount then raise exception 'The shares (%) must add up exactly to the amount (%).', v_sum, p_amount using errcode = '22023'; end if;
  elsif p_amount < v_n then
    raise exception 'The amount is too small to split between % people.', v_n using errcode = '22023';
  end if;

  insert into public.expense_requests (trip_id, kind, title, description, amount, currency, category, expense_date, split_type,
                                       deadline, prepaid_by, created_by)
  values (p_trip_id, p_kind, trim(p_title), nullif(trim(p_description), ''), p_amount, v_trip.base_currency, p_category, p_expense_date,
          p_split_type, case when p_kind = 'optional' then p_deadline end, p_prepaid_by, uid)
  returning id into v_id;

  for r in select (e->>'user_id')::uuid as user_id, (e->>'share_amount')::bigint as share
           from jsonb_array_elements(p_recipients) e order by (e->>'user_id') loop
    insert into public.expense_request_responses (request_id, trip_id, user_id, proposed_share, status, responded_at)
    values (v_id, p_trip_id, r.user_id,
            case when p_split_type = 'exact' then r.share else p_amount / v_n + case when i < p_amount % v_n then 1 else 0 end end,
            -- The leader proposing it has agreed to their own share.
            case when r.user_id = uid then 'accepted' else 'pending' end,
            case when r.user_id = uid then clock_timestamp() end);
    if r.user_id <> uid then
      perform public._notify(r.user_id, p_trip_id, 'expense_request',
        case when p_kind = 'compulsory' then 'Compulsory expense: ' else 'Optional expense: ' end || trim(p_title) || ' — please respond',
        public._display_name(uid) || ' proposed this for ' || v_trip.name || '.',
        '/trips/' || p_trip_id || '/expenses#request-' || v_id, 'expreq:' || v_id);
    end if;
    i := i + 1;
  end loop;
  return v_id;
end;
$$;

-- The selected member answers once; nobody can answer for someone else.
create or replace function public.respond_expense_request(p_request_id uuid, p_accept boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_user(); v_req public.expense_requests; v_resp public.expense_request_responses;
begin
  select * into v_req from public.expense_requests where id = p_request_id for update;
  if not found or not public.is_trip_member(v_req.trip_id) then raise exception 'That request no longer exists.' using errcode = 'P0002'; end if;
  select * into v_resp from public.expense_request_responses where request_id = p_request_id and user_id = uid for update;
  if not found then raise exception 'This request wasn''t sent to you.' using errcode = '42501'; end if;
  if v_req.status <> 'open' then raise exception 'This request is already %.', v_req.status using errcode = '22023'; end if;
  if v_req.deadline is not null and v_req.deadline < now() then raise exception 'The deadline for this request has passed.' using errcode = '22023'; end if;
  if v_resp.status <> 'pending' then raise exception 'You''ve already responded (%).', v_resp.status using errcode = '23505'; end if;
  update public.expense_request_responses
  set status = case when p_accept then 'accepted' else 'declined' end, responded_at = clock_timestamp(), note = nullif(trim(p_note), '')
  where request_id = p_request_id and user_id = uid;
  perform public._notify(v_req.created_by, v_req.trip_id, 'expense_response',
    public._display_name(uid) || case when p_accept then ' accepted ' else ' declined ' end || '"' || v_req.title || '"',
    nullif(trim(p_note), ''), '/trips/' || v_req.trip_id || '/expenses#request-' || p_request_id, 'expresp:' || p_request_id || ':' || uid);
end;
$$;

-- Leader confirms: ONLY accepted members are charged, each exactly the share they accepted.
-- Creates a normal expense through save_expense (eligibility, integer checks, balancing),
-- then locks it. Refuses to exceed the budget unless p_allow_over_budget is true.
create or replace function public.confirm_expense_request(
  p_request_id uuid, p_paid_by uuid, p_status text, p_allow_over_budget boolean default false
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user(); v_req public.expense_requests; v_trip public.trips; v_amount bigint; v_parts jsonb;
  v_exp uuid; v_used bigint; r record;
begin
  select * into v_req from public.expense_requests where id = p_request_id for update;
  if not found or not public.is_trip_member(v_req.trip_id) then raise exception 'That request no longer exists.' using errcode = 'P0002'; end if;
  if not public.is_trip_leader(v_req.trip_id) then raise exception 'Only the Team Leader can confirm this expense.' using errcode = '42501'; end if;
  if v_req.status <> 'open' then raise exception 'This request is already %.', v_req.status using errcode = '22023'; end if;
  select * into v_trip from public.trips where id = v_req.trip_id;
  select coalesce(sum(proposed_share), 0),
         coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'share_amount', proposed_share) order by user_id), '[]'::jsonb)
    into v_amount, v_parts
  from public.expense_request_responses where request_id = p_request_id and status = 'accepted';
  if v_amount = 0 then raise exception 'Nobody has accepted yet, so there''s nothing to confirm.' using errcode = '22023'; end if;
  if v_trip.budget_total is not null and not coalesce(p_allow_over_budget, false) then
    v_used := public._budget_used(v_req.trip_id);
    if v_used + v_amount > v_trip.budget_total then
      raise exception 'OVER_BUDGET: confirming this brings the trip to % of its % budget.', v_used + v_amount, v_trip.budget_total
        using errcode = 'P0001';
    end if;
  end if;

  v_exp := public.save_expense(v_req.trip_id, null, v_req.title, v_amount, v_req.category, v_req.expense_date, null,
                               coalesce(p_paid_by, v_req.prepaid_by, uid), 'exact', coalesce(p_status, 'planned'), v_parts, v_req.description);
  update public.expenses set kind = v_req.kind, request_id = v_req.id where id = v_exp;
  update public.expense_requests set status = 'confirmed', confirmed_expense_id = v_exp, confirmed_by = uid, confirmed_at = clock_timestamp()
  where id = p_request_id;

  for r in select user_id, status, proposed_share from public.expense_request_responses where request_id = p_request_id loop
    if r.user_id <> uid then
      perform public._notify(r.user_id, v_req.trip_id, 'expense_confirmed',
        case when r.status = 'accepted' then '"' || v_req.title || '" is confirmed — your share is included'
             else '"' || v_req.title || '" went ahead without you — you won''t be charged' end,
        null, '/trips/' || v_req.trip_id || '/expenses#request-' || p_request_id, 'expconf:' || p_request_id);
    end if;
  end loop;
  return v_exp;
end;
$$;

create or replace function public.cancel_expense_request(p_request_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_user(); v_req public.expense_requests; r record;
begin
  select * into v_req from public.expense_requests where id = p_request_id for update;
  if not found or not public.is_trip_member(v_req.trip_id) then raise exception 'That request no longer exists.' using errcode = 'P0002'; end if;
  if not public.is_trip_leader(v_req.trip_id) then raise exception 'Only the Team Leader can cancel this request.' using errcode = '42501'; end if;
  if v_req.status <> 'open' then raise exception 'Only open requests can be cancelled (this one is %).', v_req.status using errcode = '22023'; end if;
  update public.expense_requests set status = 'cancelled', cancelled_by = uid, cancelled_at = clock_timestamp(),
    cancel_reason = nullif(trim(p_reason), '') where id = p_request_id;
  for r in select user_id from public.expense_request_responses where request_id = p_request_id and user_id <> uid loop
    perform public._notify(r.user_id, v_req.trip_id, 'expense_cancelled', '"' || v_req.title || '" was cancelled — nobody is charged',
      nullif(trim(p_reason), ''), '/trips/' || v_req.trip_id || '/expenses#request-' || p_request_id, 'expcancel:' || p_request_id);
  end loop;
end;
$$;

-- ---------- Itinerary change notifications (at most one per member per trip per hour) --
create or replace function public._stops_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_trip uuid := coalesce(new.trip_id, old.trip_id); v_name text;
begin
  if (select auth.uid()) is null then return null; end if;
  select name into v_name from public.trips where id = v_trip;
  if v_name is null then return null; end if;  -- trip itself is being deleted
  perform public._notify_members(v_trip, (select auth.uid()), 'itinerary', 'The itinerary for ' || v_name || ' was updated',
    public._display_name((select auth.uid())) || ' changed the route.', '/trips/' || v_trip || '/itinerary',
    'itin:' || v_trip || ':' || to_char(date_trunc('hour', now()), 'YYYYMMDDHH24'));
  return null;
end;
$$;
drop trigger if exists stops_notify on public.stops;
create trigger stops_notify after insert or update or delete on public.stops
  for each row execute function public._stops_notify();

-- ---------- Announcements ------------------------------------------------------------
create table if not exists public.trip_announcements (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references public.trips (id) on delete cascade,
  author      uuid not null references public.profiles (id) on delete restrict,
  body        text not null check (char_length(trim(body)) between 1 and 1000),
  created_at  timestamptz not null default clock_timestamp()
);
create index if not exists trip_announcements_trip_idx on public.trip_announcements (trip_id, created_at desc);

create or replace function public.post_announcement(p_trip_id uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_user(); v_id uuid; v_name text;
begin
  if not (public.is_trip_leader(p_trip_id) or public.is_trip_admin(p_trip_id)) then
    raise exception 'Only the Team Leader or a trip admin can post announcements.' using errcode = '42501';
  end if;
  if p_body is null or char_length(trim(p_body)) = 0 then raise exception 'Write something to announce.' using errcode = '22023'; end if;
  insert into public.trip_announcements (trip_id, author, body) values (p_trip_id, uid, trim(p_body)) returning id into v_id;
  select name into v_name from public.trips where id = p_trip_id;
  perform public._notify_members(p_trip_id, uid, 'announcement', 'New announcement in ' || v_name, left(trim(p_body), 300),
    '/trips/' || p_trip_id, 'announce:' || v_id);
  return v_id;
end;
$$;

-- ---------- Travel interests (private) --------------------------------------------------
create table if not exists public.user_preferences (
  user_id            uuid primary key references public.profiles (id) on delete cascade,
  interests          text[] not null default '{}',
  sacred_destinations text[] not null default '{}',
  share_publicly     boolean not null default false,
  onboarding_done_at timestamptz,
  updated_at         timestamptz not null default now(),
  constraint prefs_interests_valid check (interests <@ array[
    'pilgrimage', 'mountains', 'beaches', 'trekking', 'camping', 'wildlife', 'history', 'food_culture', 'road_trips', 'spiritual']::text[]),
  constraint prefs_sacred_valid check (sacred_destinations <@ array[
    'char_dham', 'varanasi', 'golden_temple', 'sufi_shrines', 'buddhist_circuit', 'jain_tirthas', 'churches_goa',
    'south_temples', 'jyotirlingas', 'kumbh']::text[])
);

-- Saves (or, with p_skip, just records that onboarding was skipped). Only ever touches the caller's own row.
create or replace function public.save_travel_preferences(
  p_interests text[], p_sacred text[], p_share_publicly boolean default false, p_skip boolean default false
) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_user();
begin
  insert into public.profiles (id, email) select u.id, u.email from auth.users u where u.id = uid on conflict (id) do nothing;
  if p_skip then
    insert into public.user_preferences (user_id, onboarding_done_at) values (uid, now())
    on conflict (user_id) do update set onboarding_done_at = coalesce(public.user_preferences.onboarding_done_at, now());
    return;
  end if;
  insert into public.user_preferences (user_id, interests, sacred_destinations, share_publicly, onboarding_done_at, updated_at)
  values (uid, coalesce(p_interests, '{}'), case when 'pilgrimage' = any (coalesce(p_interests, '{}')) then coalesce(p_sacred, '{}') else '{}' end,
          coalesce(p_share_publicly, false), now(), now())
  on conflict (user_id) do update set interests = excluded.interests, sacred_destinations = excluded.sacred_destinations,
    share_publicly = excluded.share_publicly, onboarding_done_at = coalesce(public.user_preferences.onboarding_done_at, now()), updated_at = now();
exception when check_violation then
  raise exception 'Unknown interest in the list.' using errcode = '22023';
end;
$$;

-- ---------- Privileges & RLS ------------------------------------------------------------------
alter table public.notifications            enable row level security;
alter table public.leadership_events        enable row level security;
alter table public.trip_join_requests       enable row level security;
alter table public.budget_history           enable row level security;
alter table public.expense_requests         enable row level security;
alter table public.expense_request_responses enable row level security;
alter table public.trip_announcements       enable row level security;
alter table public.user_preferences         enable row level security;

revoke all on public.notifications, public.leadership_events, public.trip_join_requests, public.budget_history,
  public.expense_requests, public.expense_request_responses, public.trip_announcements, public.user_preferences
  from anon, authenticated;
grant select on public.notifications, public.leadership_events, public.trip_join_requests, public.budget_history,
  public.expense_requests, public.expense_request_responses, public.trip_announcements, public.user_preferences
  to authenticated;

drop policy if exists "notifications: own" on public.notifications;
create policy "notifications: own" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "leadership_events: members" on public.leadership_events;
create policy "leadership_events: members" on public.leadership_events for select to authenticated using (public.is_trip_member(trip_id));
drop policy if exists "join_requests: own or managers" on public.trip_join_requests;
create policy "join_requests: own or managers" on public.trip_join_requests for select to authenticated
  using (user_id = (select auth.uid()) or public.is_trip_leader(trip_id) or public.is_trip_admin(trip_id));
drop policy if exists "budget_history: members" on public.budget_history;
create policy "budget_history: members" on public.budget_history for select to authenticated using (public.is_trip_member(trip_id));
drop policy if exists "expense_requests: members" on public.expense_requests;
create policy "expense_requests: members" on public.expense_requests for select to authenticated using (public.is_trip_member(trip_id));
drop policy if exists "expense_request_responses: members" on public.expense_request_responses;
create policy "expense_request_responses: members" on public.expense_request_responses for select to authenticated using (public.is_trip_member(trip_id));
drop policy if exists "trip_announcements: members" on public.trip_announcements;
create policy "trip_announcements: members" on public.trip_announcements for select to authenticated using (public.is_trip_member(trip_id));
-- Join requesters are NOT trip-mates, so managers never read their profile (which holds the email).
-- The request stores just a display name instead.
drop policy if exists "profiles: join requesters visible to trip managers" on public.profiles;
drop function if exists public.requested_to_join_my_trip(uuid);

drop policy if exists "user_preferences: own" on public.user_preferences;
create policy "user_preferences: own" on public.user_preferences for select to authenticated using (user_id = (select auth.uid()));

-- New trip columns are written only through the functions above (no column grants).
-- Functions: callable by signed-in users only; internal helpers by nobody.
do $$
declare f text;
begin
  foreach f in array array[
    'public.is_trip_leader(uuid)', 'public.mark_notifications_read(uuid[])', 'public.transfer_leadership(uuid, uuid, text)',
    'public.update_trip_sharing(uuid, text, text, int, date, text, text, int, text, boolean)',
    'public.list_public_trips(text, date, date, text, boolean, bigint, uuid)', 'public.request_to_join(uuid, text, boolean)',
    'public.decide_join_request(uuid, boolean, text)', 'public.cancel_join_request(uuid)',
    'public.set_trip_budget(uuid, bigint, bigint, text)',
    'public.create_expense_request(uuid, text, text, text, bigint, text, date, text, jsonb, timestamptz, uuid)',
    'public.respond_expense_request(uuid, boolean, text)', 'public.confirm_expense_request(uuid, uuid, text, boolean)',
    'public.cancel_expense_request(uuid, text)', 'public.post_announcement(uuid, text)',
    'public.save_travel_preferences(text[], text[], boolean, boolean)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array[
    'public._notify(uuid, uuid, text, text, text, text, text)', 'public._notify_members(uuid, uuid, text, text, text, text, text)',
    'public._notify_managers(uuid, uuid, text, text, text, text, text)', 'public._budget_check(uuid)', 'public._budget_used(uuid)',
    'public._trip_today(uuid)', 'public._enforce_capacity()', 'public._lock_request_splits()', 'public._lock_request_expense()',
    'public._expenses_budget_trigger()', 'public._guard_request_expense_delete()', 'public._stops_notify()', 'public._trips_default_leader()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
