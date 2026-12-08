-- =====================================================================
-- ROAMERS · Phase 2 · Itinerary helpers
-- =====================================================================

-- Reorder all stops of a trip in one transaction and drop route legs
-- that no longer connect consecutive stops.
-- SECURITY INVOKER: the caller's RLS policies on stops/route_legs apply,
-- so only members allowed to edit the itinerary can reorder it.
create or replace function public.reorder_stops(p_trip_id uuid, p_stop_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n int;
begin
  if not public.can_edit_itinerary(p_trip_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select count(*) into n from public.stops where trip_id = p_trip_id;
  if n <> coalesce(array_length(p_stop_ids, 1), 0)
     or n <> (select count(*) from public.stops where trip_id = p_trip_id and id = any (p_stop_ids)) then
    raise exception 'Stop list does not match this trip' using errcode = '22023';
  end if;

  -- stops_position_unique is DEFERRABLE INITIALLY DEFERRED, so the
  -- intermediate duplicates here are fine until commit.
  update public.stops s
  set position = o.ord - 1
  from unnest(p_stop_ids) with ordinality as o (id, ord)
  where s.id = o.id and s.trip_id = p_trip_id;

  delete from public.route_legs l
  where l.trip_id = p_trip_id
    and not exists (
      select 1
      from public.stops a
      join public.stops b on b.trip_id = a.trip_id and b.position = a.position + 1
      where a.trip_id = p_trip_id and a.id = l.from_stop_id and b.id = l.to_stop_id
    );
end;
$$;

revoke execute on function public.reorder_stops(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_stops(uuid, uuid[]) to authenticated;
