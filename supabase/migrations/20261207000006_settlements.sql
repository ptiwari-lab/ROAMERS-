-- =====================================================================
-- ROAMERS · Balances, settlement payments and trip closure
--
-- Adds:
--   * _trip_balances(): per-person paid / consumed / net / settled /
--     remaining, from PAID expenses and their STORED shares only. The app
--     computes the same numbers in TypeScript and compares the two.
--   * settlements: payments recorded against the suggested transfers.
--     They never modify expenses; they only reduce what is outstanding.
--     Mistakes are voided (kept, with who/when/why), never deleted.
--   * trip_status_events: audit trail of every close / reopen, with a
--     snapshot of the balances at closing time.
--   * RPCs: get_trip_balances, record_settlement, void_settlement,
--     close_trip, reopen_trip. Trip status can no longer be changed with a
--     plain UPDATE; only admins can close or reopen, via these RPCs.
--
-- Safe to run more than once.
-- =====================================================================

-- ---------- Tables ----------------------------------------------------

create table if not exists public.settlements (
  id           uuid primary key default gen_random_uuid(),
  trip_id      uuid not null references public.trips (id) on delete cascade,
  from_user    uuid not null references public.profiles (id) on delete restrict,
  to_user      uuid not null references public.profiles (id) on delete restrict,
  -- Integer minor units (paise for INR).
  amount       bigint not null check (amount > 0 and amount <= 100000000000),
  currency     text not null check (currency ~ '^[A-Z]{3}$'),
  status       text not null default 'settled' check (status in ('settled', 'voided')),
  settled_at   timestamptz not null default now(),
  recorded_by  uuid not null references public.profiles (id) on delete restrict,
  -- Client-generated id for the click that recorded it: retries and double
  -- clicks can't create a second record.
  request_id   uuid not null,
  voided_at    timestamptz,
  voided_by    uuid references public.profiles (id) on delete restrict,
  void_reason  text check (void_reason is null or char_length(void_reason) <= 500),
  created_at   timestamptz not null default now(),
  constraint settlements_not_self check (from_user <> to_user),
  constraint settlements_void_consistent check (
    (status = 'settled' and voided_at is null and voided_by is null) or
    (status = 'voided' and voided_at is not null and voided_by is not null)
  ),
  constraint settlements_request_unique unique (trip_id, request_id)
);

comment on column public.settlements.amount is 'Payment in integer minor units of currency (paise for INR).';

create index if not exists settlements_trip_idx on public.settlements (trip_id, status);
create index if not exists settlements_from_idx on public.settlements (from_user);
create index if not exists settlements_to_idx on public.settlements (to_user);
create index if not exists settlements_recorded_by_idx on public.settlements (recorded_by);

create table if not exists public.trip_status_events (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references public.trips (id) on delete cascade,
  action      text not null check (action in ('closed', 'reopened')),
  actor       uuid not null references public.profiles (id) on delete restrict,
  reason      text check (reason is null or char_length(reason) <= 500),
  -- At closing: totals, balances and the suggested transfers at that moment.
  snapshot    jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists trip_status_events_trip_idx on public.trip_status_events (trip_id, created_at);

-- ---------- RLS ---------------------------------------------------------

alter table public.settlements enable row level security;
alter table public.trip_status_events enable row level security;

drop policy if exists "settlements: members can read" on public.settlements;
create policy "settlements: members can read"
  on public.settlements for select to authenticated
  using (public.is_trip_member(trip_id));

drop policy if exists "trip_status_events: members can read" on public.trip_status_events;
create policy "trip_status_events: members can read"
  on public.trip_status_events for select to authenticated
  using (public.is_trip_member(trip_id));

revoke all on public.settlements, public.trip_status_events from anon, authenticated;
grant select on public.settlements, public.trip_status_events to authenticated;

-- Trip status only changes through close_trip / reopen_trip (audited).
revoke update (status) on public.trips from authenticated;

-- ---------- Balances --------------------------------------------------------

create or replace function public._trip_balances(p_trip_id uuid)
returns table (
  user_id   uuid,
  paid      bigint,
  consumed  bigint,
  net       bigint,
  sent      bigint,
  received  bigint,
  remaining bigint
)
language sql
stable
set search_path = ''
as $$
  with people as (
    select m.user_id from public.trip_members m where m.trip_id = p_trip_id
    union select e.paid_by from public.expenses e where e.trip_id = p_trip_id
    union select s.user_id from public.expense_splits s where s.trip_id = p_trip_id
    union select x.from_user from public.settlements x where x.trip_id = p_trip_id
    union select x.to_user from public.settlements x where x.trip_id = p_trip_id
  ),
  paid as (
    select e.paid_by as u, sum(e.amount)::bigint as v
    from public.expenses e where e.trip_id = p_trip_id and e.status = 'paid' group by 1
  ),
  consumed as (
    select s.user_id as u, sum(s.share_amount)::bigint as v
    from public.expense_splits s join public.expenses e on e.id = s.expense_id
    where e.trip_id = p_trip_id and e.status = 'paid' group by 1
  ),
  sent as (
    select x.from_user as u, sum(x.amount)::bigint as v
    from public.settlements x where x.trip_id = p_trip_id and x.status = 'settled' group by 1
  ),
  received as (
    select x.to_user as u, sum(x.amount)::bigint as v
    from public.settlements x where x.trip_id = p_trip_id and x.status = 'settled' group by 1
  )
  select p.user_id,
         coalesce(pa.v, 0),
         coalesce(c.v, 0),
         coalesce(pa.v, 0) - coalesce(c.v, 0),
         coalesce(se.v, 0),
         coalesce(r.v, 0),
         coalesce(pa.v, 0) - coalesce(c.v, 0) + coalesce(se.v, 0) - coalesce(r.v, 0)
  from people p
  left join paid pa on pa.u = p.user_id
  left join consumed c on c.u = p.user_id
  left join sent se on se.u = p.user_id
  left join received r on r.u = p.user_id
  order by p.user_id;
$$;

-- Members can read the server's view of the balances (used to cross-check the app).
create or replace function public.get_trip_balances(p_trip_id uuid)
returns table (
  user_id   uuid,
  paid      bigint,
  consumed  bigint,
  net       bigint,
  sent      bigint,
  received  bigint,
  remaining bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_user();
  if not public.is_trip_member(p_trip_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query select * from public._trip_balances(p_trip_id);
end;
$$;

-- ---------- RPC: record a settlement payment ----------------------------------
-- Allowed for trip admins and for the receiver (confirming they were paid).
-- The payment must fit what is outstanding right now: the payer still owes at
-- least the amount and the receiver is still owed at least the amount. With
-- the trip row locked, this rules out duplicates, over-payment and payments in
-- the wrong direction. Works on closed trips too (that's when people settle).

create or replace function public.record_settlement(
  p_trip_id    uuid,
  p_from       uuid,
  p_to         uuid,
  p_amount     bigint,
  p_request_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid        uuid := public.require_user();
  v_trip     public.trips;
  v_existing uuid;
  v_from     bigint;
  v_to       bigint;
  v_sum      bigint;
  v_id       uuid;
begin
  select * into v_trip from public.trips where id = p_trip_id for update;
  if not found or not public.is_trip_member(p_trip_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not (public.is_trip_admin(p_trip_id) or uid = p_to) then
    raise exception 'Only a trip admin or the person receiving the money can mark a payment as settled.' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'Missing request id.' using errcode = '22023';
  end if;

  -- Same click retried: return the existing record instead of a duplicate.
  select s.id into v_existing from public.settlements s where s.trip_id = p_trip_id and s.request_id = p_request_id;
  if v_existing is not null then
    return v_existing;
  end if;

  if p_from is null or p_to is null or p_from = p_to then
    raise exception 'Nobody can pay themselves.' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Amount must be more than zero.' using errcode = '22023';
  end if;

  select coalesce(sum(b.remaining), 0) into v_sum from public._trip_balances(p_trip_id) b;
  if v_sum <> 0 then
    raise exception 'Balances don''t add up (off by % minor units). Fix the expenses before recording payments.', v_sum using errcode = 'P0001';
  end if;
  select b.remaining into v_from from public._trip_balances(p_trip_id) b where b.user_id = p_from;
  select b.remaining into v_to from public._trip_balances(p_trip_id) b where b.user_id = p_to;
  if v_from is null or v_to is null then
    raise exception 'Both people must be part of this trip.' using errcode = '22023';
  end if;
  if v_from >= 0 then
    raise exception '% doesn''t owe anything right now. Refresh to see the latest balances.', public._display_name(p_from) using errcode = 'P0001';
  end if;
  if v_to <= 0 then
    raise exception '% isn''t owed anything right now. Refresh to see the latest balances.', public._display_name(p_to) using errcode = 'P0001';
  end if;
  if p_amount > -v_from or p_amount > v_to then
    raise exception 'That payment is more than what''s outstanding. It may already have been recorded. Refresh and try again.' using errcode = 'P0001';
  end if;

  insert into public.settlements (trip_id, from_user, to_user, amount, currency, recorded_by, request_id)
  values (p_trip_id, p_from, p_to, p_amount, v_trip.base_currency, uid, p_request_id)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------- RPC: void a payment recorded by mistake (admins) -------------------

create or replace function public.void_settlement(p_settlement_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid   uuid := public.require_user();
  v_s   public.settlements;
begin
  select * into v_s from public.settlements where id = p_settlement_id;
  if not found or not public.is_trip_member(v_s.trip_id) then
    raise exception 'That payment no longer exists.' using errcode = 'P0002';
  end if;
  perform 1 from public.trips where id = v_s.trip_id for update;
  if not public.is_trip_admin(v_s.trip_id) then
    raise exception 'Only trip admins can undo a recorded payment.' using errcode = '42501';
  end if;
  select * into v_s from public.settlements where id = p_settlement_id for update;
  if v_s.status = 'voided' then
    return; -- already undone
  end if;
  update public.settlements
     set status = 'voided', voided_at = now(), voided_by = uid, void_reason = nullif(trim(p_reason), '')
   where id = p_settlement_id;
end;
$$;

-- ---------- RPC: close / reopen (admins only, audited) -------------------------

create or replace function public.close_trip(p_trip_id uuid, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid       uuid := public.require_user();
  v_trip    public.trips;
  v_sum     bigint;
  v_snap    jsonb;
  v_id      uuid;
begin
  select * into v_trip from public.trips where id = p_trip_id for update;
  if not found or not public.is_trip_admin(p_trip_id) then
    raise exception 'Only trip admins can close a trip.' using errcode = '42501';
  end if;
  if v_trip.status = 'closed' then
    raise exception 'This trip is already closed.' using errcode = 'P0001';
  end if;
  if p_note is not null and char_length(p_note) > 500 then
    raise exception 'Note is too long.' using errcode = '22023';
  end if;

  select coalesce(sum(b.remaining), 0) into v_sum from public._trip_balances(p_trip_id) b;
  if v_sum <> 0 then
    raise exception 'Balances don''t add up (off by % minor units). Fix the expenses before closing.', v_sum using errcode = 'P0001';
  end if;

  select jsonb_build_object(
    'currency', v_trip.base_currency,
    'expenditure', (select coalesce(sum(e.amount), 0) from public.expenses e where e.trip_id = p_trip_id and e.status = 'paid'),
    'paid_count', (select count(*) from public.expenses e where e.trip_id = p_trip_id and e.status = 'paid'),
    'planned', (select coalesce(sum(e.amount), 0) from public.expenses e where e.trip_id = p_trip_id and e.status = 'planned'),
    'planned_count', (select count(*) from public.expenses e where e.trip_id = p_trip_id and e.status = 'planned'),
    'settled', (select coalesce(sum(s.amount), 0) from public.settlements s where s.trip_id = p_trip_id and s.status = 'settled'),
    'balances', (select coalesce(jsonb_agg(to_jsonb(b)), '[]'::jsonb) from public._trip_balances(p_trip_id) b)
  ) into v_snap;

  update public.trips set status = 'closed' where id = p_trip_id;
  insert into public.trip_status_events (trip_id, action, actor, reason, snapshot)
  values (p_trip_id, 'closed', uid, nullif(trim(p_note), ''), v_snap)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.reopen_trip(p_trip_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid     uuid := public.require_user();
  v_trip  public.trips;
  v_id    uuid;
begin
  select * into v_trip from public.trips where id = p_trip_id for update;
  if not found or not public.is_trip_admin(p_trip_id) then
    raise exception 'Only trip admins can reopen a trip.' using errcode = '42501';
  end if;
  if v_trip.status <> 'closed' then
    raise exception 'This trip is already open.' using errcode = 'P0001';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 then
    raise exception 'Give a short reason for reopening (it''s kept in the trip history).' using errcode = '22023';
  end if;
  if char_length(p_reason) > 500 then
    raise exception 'Reason is too long.' using errcode = '22023';
  end if;
  update public.trips set status = 'active' where id = p_trip_id;
  insert into public.trip_status_events (trip_id, action, actor, reason)
  values (p_trip_id, 'reopened', uid, trim(p_reason))
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------- Privileges ------------------------------------------------------------

revoke execute on function public._trip_balances(uuid) from public, anon, authenticated;

revoke execute on function
  public.get_trip_balances(uuid),
  public.record_settlement(uuid, uuid, uuid, bigint, uuid),
  public.void_settlement(uuid, text),
  public.close_trip(uuid, text),
  public.reopen_trip(uuid, text)
from public, anon;

grant execute on function
  public.get_trip_balances(uuid),
  public.record_settlement(uuid, uuid, uuid, bigint, uuid),
  public.void_settlement(uuid, text),
  public.close_trip(uuid, text),
  public.reopen_trip(uuid, text)
to authenticated;
