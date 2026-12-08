-- =====================================================================
-- ROAMERS · Phase 2 · Core schema
-- profiles, trips, trip_members, stops, route_legs
-- =====================================================================

-- ---------- Shared helpers -------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- 10-character invite code from an unambiguous alphabet (no 0/O/1/I/L).
-- 31^10 ≈ 8 × 10^14 possibilities, drawn from gen_random_uuid() (CSPRNG).
create or replace function public.generate_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes bytea := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
  code text := '';
  i int;
begin
  for i in 0..9 loop
    code := code || substr(alphabet, (get_byte(bytes, i) % length(alphabet)) + 1, 1);
  end loop;
  return code;
end;
$$;

-- ---------- profiles --------------------------------------------------

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text check (char_length(full_name) <= 100),
  email       text,
  avatar_url  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Create a profile row automatically for every new auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- trips -----------------------------------------------------

create table public.trips (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (char_length(trim(name)) between 1 and 120),
  origin         text not null check (char_length(trim(origin)) between 1 and 120),
  destination    text not null check (char_length(trim(destination)) between 1 and 120),
  start_date     date not null,
  end_date       date not null,
  base_currency  text not null default 'INR' check (base_currency ~ '^[A-Z]{3}$'),
  invite_code    text not null unique default public.generate_invite_code()
                   check (invite_code ~ '^[A-Z0-9]{10}$'),
  created_by     uuid not null references public.profiles (id) on delete restrict,
  status         text not null default 'active' check (status in ('active', 'closed')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint trips_dates_valid check (end_date >= start_date)
);

create index trips_created_by_idx on public.trips (created_by);

create trigger trips_set_updated_at
  before update on public.trips
  for each row execute function public.set_updated_at();

-- ---------- trip_members ----------------------------------------------
-- One row per membership period. If someone leaves and later rejoins,
-- a new row is created, so join/leave history is preserved exactly.

create table public.trip_members (
  id         uuid primary key default gen_random_uuid(),
  trip_id    uuid not null references public.trips (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role       text not null default 'member' check (role in ('admin', 'member')),
  joined_at  timestamptz not null default now(),
  left_at    timestamptz,
  status     text not null default 'active' check (status in ('active', 'left')),
  constraint trip_members_left_consistent check (
    (status = 'active' and left_at is null) or
    (status = 'left' and left_at is not null and left_at >= joined_at)
  )
);

-- At most one *active* membership per user per trip.
create unique index trip_members_one_active_idx
  on public.trip_members (trip_id, user_id) where status = 'active';
create index trip_members_user_idx on public.trip_members (user_id, status);
create index trip_members_trip_idx on public.trip_members (trip_id, status);

-- ---------- stops -----------------------------------------------------

create table public.stops (
  id            uuid primary key default gen_random_uuid(),
  trip_id       uuid not null references public.trips (id) on delete cascade,
  name          text not null check (char_length(trim(name)) between 1 and 120),
  position      integer not null check (position >= 0),
  arrival_at    timestamptz,
  departure_at  timestamptz,
  duration      interval check (duration is null or duration >= interval '0'),
  notes         text check (char_length(notes) <= 2000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint stops_times_valid check (
    arrival_at is null or departure_at is null or departure_at >= arrival_at
  ),
  -- Lets route_legs reference (stop, trip) pairs so legs can't cross trips.
  constraint stops_id_trip_unique unique (id, trip_id),
  -- Deferrable so stops can be reordered inside one transaction.
  constraint stops_position_unique unique (trip_id, position) deferrable initially deferred
);

create trigger stops_set_updated_at
  before update on public.stops
  for each row execute function public.set_updated_at();

-- ---------- route_legs ------------------------------------------------

create table public.route_legs (
  id            uuid primary key default gen_random_uuid(),
  trip_id       uuid not null references public.trips (id) on delete cascade,
  from_stop_id  uuid not null,
  to_stop_id    uuid not null,
  travel_mode   text not null default 'car'
                  check (travel_mode in ('car', 'bus', 'train', 'flight', 'ferry', 'bike', 'walk', 'other')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint route_legs_distinct_stops check (from_stop_id <> to_stop_id),
  constraint route_legs_from_fk foreign key (from_stop_id, trip_id)
    references public.stops (id, trip_id) on delete cascade,
  constraint route_legs_to_fk foreign key (to_stop_id, trip_id)
    references public.stops (id, trip_id) on delete cascade,
  constraint route_legs_unique unique (trip_id, from_stop_id, to_stop_id)
);

create index route_legs_from_idx on public.route_legs (from_stop_id);
create index route_legs_to_idx on public.route_legs (to_stop_id);

create trigger route_legs_set_updated_at
  before update on public.route_legs
  for each row execute function public.set_updated_at();
