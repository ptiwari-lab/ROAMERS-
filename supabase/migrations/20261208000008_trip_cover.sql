-- ROAMERS · migration 8 · Trip cover photo
-- Lets a trip admin pick one of the app's bundled destination photos as the trip's
-- cover. Only a short photo key is stored (e.g. 'ladakh'); the photos themselves ship
-- with the app. NULL means "choose automatically from the destination".
-- Safe to run more than once.

alter table public.trips add column if not exists cover_photo text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'trips_cover_photo_format') then
    alter table public.trips
      add constraint trips_cover_photo_format check (cover_photo is null or cover_photo ~ '^[a-z0-9_]{1,32}$');
  end if;
end $$;

-- Admins may change it through the existing "trips: admins can update settings" policy.
grant update (cover_photo) on public.trips to authenticated;

-- Public listings (Explore) may show the chosen cover too.
-- list_public_trips() returns a fixed set of columns, so the cover is exposed through
-- this small helper instead (public trips only; private trips return nothing).
create or replace function public.public_trip_covers(p_trip_ids uuid[])
returns table (trip_id uuid, cover_photo text)
language sql
stable
security definer
set search_path = public
as $$
  select t.id, t.cover_photo
  from public.trips t
  where t.id = any(p_trip_ids)
    and t.visibility = 'public'
    and t.cover_photo is not null;
$$;

revoke all on function public.public_trip_covers(uuid[]) from public, anon;
grant execute on function public.public_trip_covers(uuid[]) to authenticated;
