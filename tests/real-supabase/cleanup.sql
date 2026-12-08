-- ROAMERS: remove ONLY the data created by tests/real-supabase/journey.mjs.
--
-- Run this in Supabase → SQL Editor, AFTER the real-Supabase test.
-- What counts as test data:
--   * test accounts:  email like 'roamers-e2e-%@example.test'  (no real person uses this)
--   * test trips:     created by a test account AND named 'ROAMERS TEST …'
-- Safety: the whole script is one transaction. It STOPS with an error and deletes
-- nothing if a test trip contains any non-test member, if a test account created a
-- trip without the 'ROAMERS TEST' label, or if a test account belongs to any other trip.
--
-- Step 1 (optional): preview what would be deleted. Select and run just this query:
--   select u.email, (select count(*) from public.trips t where t.created_by = u.id) as trips_created
--   from auth.users u where u.email like 'roamers-e2e-%@example.test' order by u.email;
--
-- Step 2: run the whole file.

begin;

create temporary table _test_users on commit drop as
  select id from auth.users where email like 'roamers-e2e-%@example.test';

create temporary table _test_trips on commit drop as
  select id from public.trips where created_by in (select id from _test_users);

do $$
declare n int;
begin
  -- 1. Every trip created by a test account must carry the test label.
  select count(*) into n from public.trips
   where id in (select id from _test_trips) and name not like 'ROAMERS TEST %';
  if n > 0 then raise exception 'Stopped: % trip(s) created by a test account are not labelled ROAMERS TEST. Nothing deleted.', n; end if;

  -- 2. Test trips must contain only test accounts (no real person's data inside).
  select count(*) into n from public.trip_members
   where trip_id in (select id from _test_trips) and user_id not in (select id from _test_users);
  if n > 0 then raise exception 'Stopped: a test trip has % non-test member(s). Nothing deleted.', n; end if;

  -- 3. Test accounts must not appear in any other trip.
  select count(*) into n from public.trip_members
   where user_id in (select id from _test_users) and trip_id not in (select id from _test_trips);
  if n > 0 then raise exception 'Stopped: test accounts belong to % membership(s) in non-test trips. Nothing deleted.', n; end if;

  raise notice 'OK: deleting % test trip(s) and % test account(s).',
    (select count(*) from _test_trips), (select count(*) from _test_users);
end $$;

-- Trips first: their stops, legs, members, expenses, splits, settlements, requests,
-- budget/leadership/status history and announcements are removed with them (on delete cascade).
delete from public.trips where id in (select id from _test_trips);

-- Then the accounts: their profile, preferences and notifications go with them.
delete from auth.users where id in (select id from _test_users);

commit;

-- Step 3 (optional): confirm nothing is left. Both counts should be 0:
--   select (select count(*) from auth.users where email like 'roamers-e2e-%@example.test') as test_accounts,
--          (select count(*) from public.trips where name like 'ROAMERS TEST %') as test_trips;
