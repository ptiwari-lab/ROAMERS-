-- =====================================================================
-- ROAMERS · Expenses and splits
--
-- Adds:
--   * trips.time_zone: the time zone expense dates/times are written in,
--     so they can be compared with members' exact joined_at / left_at.
--   * expenses: one row per expense. Money is an integer number of minor
--     units (paise for INR). status moves planned → paid on the SAME row,
--     so a planned expense can never be counted twice.
--   * expense_splits: one row per participant with their exact share.
--     These rows are the permanent record of who owes what; nothing
--     rewrites them when people join or leave later.
--   * Integrity: shares must add up exactly to the amount (checked at
--     commit by a deferred constraint trigger, whatever wrote the rows).
--   * RPCs save_expense / set_expense_status / delete_expense. Clients
--     cannot write the tables directly; every change is one transaction.
--
-- Eligibility (late joiners / early leavers), mirrored in
-- src/lib/expenses/engine.ts:
--   * Expense with a time: joined_at ≤ that moment < left_at.
--   * Expense with only a date: join day ≤ date ≤ leave day (trip zone).
--   * Any membership period counts (people can leave and rejoin).
--   * Ineligible people can only be included by a trip admin; those
--     shares are stored with explicitly_included = true.
--
-- Safe to run more than once.
-- =====================================================================

-- ---------- Trip time zone --------------------------------------------

create or replace function public.is_valid_time_zone(p_tz text)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_tz is null or p_tz = '' then
    return false;
  end if;
  perform now() at time zone p_tz;
  return true;
exception when others then
  return false;
end;
$$;

alter table public.trips
  add column if not exists time_zone text not null default 'Asia/Kolkata';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'trips_time_zone_valid') then
    alter table public.trips add constraint trips_time_zone_valid check (public.is_valid_time_zone(time_zone));
  end if;
end;
$$;

grant update (time_zone) on public.trips to authenticated;

-- ---------- Tables ------------------------------------------------------

create table if not exists public.expenses (
  id            uuid primary key default gen_random_uuid(),
  trip_id       uuid not null references public.trips (id) on delete cascade,
  title         text not null check (char_length(trim(title)) between 1 and 120),
  -- Integer minor units (paise for INR). Never a float.
  amount        bigint not null check (amount > 0 and amount <= 100000000000),
  currency      text not null check (currency ~ '^[A-Z]{3}$'),
  category      text not null
                  check (category in ('stay', 'food', 'transport', 'activities', 'shopping', 'other')),
  -- Date and optional local time, in the trip's time zone.
  expense_date  date not null,
  expense_time  time,
  paid_by       uuid not null references public.profiles (id) on delete restrict,
  split_type    text not null check (split_type in ('equal', 'exact')),
  status        text not null default 'paid' check (status in ('planned', 'paid')),
  paid_at       timestamptz,
  notes         text check (notes is null or char_length(notes) <= 2000),
  created_by    uuid not null references public.profiles (id) on delete restrict,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint expenses_id_trip_unique unique (id, trip_id),
  constraint expenses_paid_at_consistent check ((status = 'paid') = (paid_at is not null))
);

comment on column public.expenses.amount is 'Total in integer minor units of currency (paise for INR).';

create table if not exists public.expense_splits (
  expense_id           uuid not null,
  trip_id              uuid not null,
  user_id              uuid not null references public.profiles (id) on delete restrict,
  -- This person's share in integer minor units.
  share_amount         bigint not null check (share_amount > 0),
  -- True when the person wasn't on the trip at the expense's date/time and
  -- a trip admin included them anyway.
  explicitly_included  boolean not null default false,
  created_at           timestamptz not null default now(),
  primary key (expense_id, user_id),
  constraint expense_splits_expense_fk foreign key (expense_id, trip_id)
    references public.expenses (id, trip_id) on delete cascade
);

comment on column public.expense_splits.share_amount is 'Share in integer minor units (paise for INR).';

create index if not exists expenses_trip_date_idx on public.expenses (trip_id, expense_date, expense_time);
create index if not exists expenses_paid_by_idx on public.expenses (paid_by);
create index if not exists expenses_created_by_idx on public.expenses (created_by);
create index if not exists expense_splits_trip_idx on public.expense_splits (trip_id);
create index if not exists expense_splits_user_idx on public.expense_splits (user_id);

drop trigger if exists expenses_set_updated_at on public.expenses;
create trigger expenses_set_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

-- ---------- Integrity: shares add up exactly to the amount --------------
-- Deferred to commit, so an RPC can replace all splits in one transaction.

create or replace function public._check_expense_balanced()
returns trigger
language plpgsql
security definer -- deferred checks run at commit, outside the RPC's rights
set search_path = ''
as $$
declare
  v_id uuid;
  v_amount bigint;
  v_sum bigint;
begin
  if tg_table_name = 'expenses' then
    v_id := new.id;
  elsif tg_op = 'DELETE' then
    v_id := old.expense_id;
  else
    v_id := new.expense_id;
  end if;

  select e.amount into v_amount from public.expenses e where e.id = v_id;
  if not found then
    return null; -- the expense itself was deleted
  end if;
  select coalesce(sum(s.share_amount), 0) into v_sum from public.expense_splits s where s.expense_id = v_id;
  if v_sum <> v_amount then
    raise exception 'Expense shares (%) do not add up to its amount (%)', v_sum, v_amount using errcode = '23514';
  end if;
  return null;
end;
$$;

drop trigger if exists expenses_balanced on public.expenses;
create constraint trigger expenses_balanced
  after insert or update on public.expenses
  deferrable initially deferred
  for each row execute function public._check_expense_balanced();

drop trigger if exists expense_splits_balanced on public.expense_splits;
create constraint trigger expense_splits_balanced
  after insert or update or delete on public.expense_splits
  deferrable initially deferred
  for each row execute function public._check_expense_balanced();

-- ---------- Row Level Security -------------------------------------------

alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;

drop policy if exists "expenses: members can read" on public.expenses;
create policy "expenses: members can read"
  on public.expenses for select to authenticated
  using (public.is_trip_member(trip_id));

drop policy if exists "expense_splits: members can read" on public.expense_splits;
create policy "expense_splits: members can read"
  on public.expense_splits for select to authenticated
  using (public.is_trip_member(trip_id));

-- Read-only for clients; all writes go through the RPCs below.
revoke all on public.expenses, public.expense_splits from anon, authenticated;
grant select on public.expenses, public.expense_splits to authenticated;

-- ---------- Eligibility ----------------------------------------------------

-- Was p_user_id a member of the trip at this expense's date/time?
create or replace function public._on_trip_at(p_trip_id uuid, p_user_id uuid, p_date date, p_time time, p_tz text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.trip_members m
    where m.trip_id = p_trip_id
      and m.user_id = p_user_id
      and case
        when p_time is not null then
          m.joined_at <= ((p_date + p_time) at time zone p_tz)
          and (m.left_at is null or ((p_date + p_time) at time zone p_tz) < m.left_at)
        else
          (m.joined_at at time zone p_tz)::date <= p_date
          and (m.left_at is null or p_date <= (m.left_at at time zone p_tz)::date)
      end
  );
$$;

-- Caller may change this expense: whoever added it, whoever paid, or an admin.
create or replace function public._can_change_expense(p_expense public.expenses)
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.is_trip_member(p_expense.trip_id)
     and (p_expense.created_by = (select auth.uid())
          or p_expense.paid_by = (select auth.uid())
          or public.is_trip_admin(p_expense.trip_id));
$$;

create or replace function public._display_name(p_user_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(nullif(trim(p.full_name), ''), split_part(p.email, '@', 1), 'Someone')
  from public.profiles p where p.id = p_user_id;
$$;

-- ---------- RPC: save_expense (create or edit, with its splits) ------------
--
-- p_participants: JSON array of {"user_id": uuid, "share_amount": int}.
-- share_amount is required for exact splits and ignored for equal splits.
-- Equal split: floor(amount / n) each; the leftover paise (fewer than n)
-- go one each to the payer first, then participants by user id.

create or replace function public.save_expense(
  p_trip_id       uuid,
  p_expense_id    uuid,
  p_title         text,
  p_amount        bigint,
  p_category      text,
  p_expense_date  date,
  p_expense_time  time,
  p_paid_by       uuid,
  p_split_type    text,
  p_status        text,
  p_participants  jsonb,
  p_notes         text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid          uuid := public.require_user();
  v_trip       public.trips;
  v_old        public.expenses;
  v_is_admin   boolean;
  v_editing    boolean := p_expense_id is not null;
  v_same_when  boolean := false;
  v_prev       uuid[] := '{}';
  v_prev_expl  uuid[] := '{}';
  v_n          int;
  v_distinct   int;
  v_base       bigint;
  v_rem        bigint;
  v_sum        bigint;
  v_id         uuid;
  v_instant    timestamptz;
  r            record;
begin
  -- Lock the trip: serialises expense edits with each other.
  select * into v_trip from public.trips where id = p_trip_id for update;
  if not found or not public.is_trip_member(p_trip_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_trip.status <> 'active' then
    raise exception 'This trip is closed. An admin can reopen it on the Settlement page.' using errcode = 'P0001';
  end if;
  v_is_admin := public.is_trip_admin(p_trip_id);

  if v_editing then
    select * into v_old from public.expenses where id = p_expense_id and trip_id = p_trip_id for update;
    if not found then
      raise exception 'That expense no longer exists. Refresh and try again.' using errcode = 'P0002';
    end if;
    if not public._can_change_expense(v_old) then
      raise exception 'Only the person who added this expense, the payer or a trip admin can change it.' using errcode = '42501';
    end if;
    v_same_when := v_old.expense_date = p_expense_date and v_old.expense_time is not distinct from p_expense_time;
    select coalesce(array_agg(s.user_id), '{}'),
           coalesce(array_agg(s.user_id) filter (where s.explicitly_included), '{}')
      into v_prev, v_prev_expl
      from public.expense_splits s where s.expense_id = p_expense_id;
  end if;

  -- Field validation
  if p_title is null or char_length(trim(p_title)) not between 1 and 120 then
    raise exception 'Give the expense a title (up to 120 characters).' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Amount must be more than zero.' using errcode = '22023';
  end if;
  if p_amount > 100000000000 then
    raise exception 'That amount is too large.' using errcode = '22023';
  end if;
  if p_category is null or p_category not in ('stay', 'food', 'transport', 'activities', 'shopping', 'other') then
    raise exception 'Choose a category.' using errcode = '22023';
  end if;
  if p_split_type is null or p_split_type not in ('equal', 'exact') then
    raise exception 'Choose how to split the expense.' using errcode = '22023';
  end if;
  if p_status is null or p_status not in ('planned', 'paid') then
    raise exception 'Choose whether the expense is planned or paid.' using errcode = '22023';
  end if;
  if p_expense_date is null then
    raise exception 'Choose a date.' using errcode = '22023';
  end if;
  if p_notes is not null and char_length(p_notes) > 2000 then
    raise exception 'Notes are too long.' using errcode = '22023';
  end if;
  if p_paid_by is null or not exists (select 1 from public.trip_members m where m.trip_id = p_trip_id and m.user_id = p_paid_by) then
    raise exception 'The payer must be a member of this trip.' using errcode = '22023';
  end if;

  -- Participants
  if p_participants is null or jsonb_typeof(p_participants) <> 'array' or jsonb_array_length(p_participants) = 0 then
    raise exception 'Choose at least one person to split with.' using errcode = '22023';
  end if;
  select count(*), count(distinct x.user_id), sum(x.share_amount)
    into v_n, v_distinct, v_sum
    from jsonb_to_recordset(p_participants) as x(user_id uuid, share_amount bigint);
  if exists (select 1 from jsonb_to_recordset(p_participants) as x(user_id uuid) where x.user_id is null) then
    raise exception 'Every participant needs a user id.' using errcode = '22023';
  end if;
  if v_distinct <> v_n then
    raise exception 'A person appears twice in the split.' using errcode = '22023';
  end if;

  v_instant := case when p_expense_time is null then null
                    else (p_expense_date + p_expense_time) at time zone v_trip.time_zone end;

  for r in select x.user_id from jsonb_to_recordset(p_participants) as x(user_id uuid) loop
    if not exists (select 1 from public.trip_members m where m.trip_id = p_trip_id and m.user_id = r.user_id) then
      raise exception 'Someone in the split isn''t a member of this trip.' using errcode = '22023';
    end if;
    if not public._on_trip_at(p_trip_id, r.user_id, p_expense_date, p_expense_time, v_trip.time_zone)
       and not v_is_admin
       and not (v_same_when and r.user_id = any (v_prev)) then
      if exists (
        select 1 from public.trip_members m
        where m.trip_id = p_trip_id and m.user_id = r.user_id
          and case when v_instant is null then (m.joined_at at time zone v_trip.time_zone)::date <= p_expense_date
                   else m.joined_at <= v_instant end
      ) then
        raise exception '% had left before this expense. Only a trip admin can include them.', public._display_name(r.user_id)
          using errcode = '42501';
      else
        raise exception '% joined after this expense. Only a trip admin can include them.', public._display_name(r.user_id)
          using errcode = '42501';
      end if;
    end if;
  end loop;

  if p_split_type = 'equal' then
    if p_amount < v_n then
      raise exception 'The amount is too small to split between % people.', v_n using errcode = '22023';
    end if;
    v_base := p_amount / v_n; -- integer division (both positive → floor)
    v_rem := p_amount - v_base * v_n;
  else
    if exists (select 1 from jsonb_to_recordset(p_participants) as x(share_amount bigint)
               where x.share_amount is null or x.share_amount <= 0) then
      raise exception 'Each person''s share must be more than zero.' using errcode = '22023';
    end if;
    if v_sum <> p_amount then
      raise exception 'The individual amounts add up to % but the total is % (minor units). They must match exactly.', v_sum, p_amount
        using errcode = '22023';
    end if;
  end if;

  -- Write the expense
  if v_editing then
    update public.expenses set
      title = trim(p_title),
      amount = p_amount,
      category = p_category,
      expense_date = p_expense_date,
      expense_time = p_expense_time,
      paid_by = p_paid_by,
      split_type = p_split_type,
      status = p_status,
      paid_at = case when p_status = 'paid' then coalesce(v_old.paid_at, now()) else null end,
      notes = nullif(trim(p_notes), '')
    where id = p_expense_id;
    v_id := p_expense_id;
    delete from public.expense_splits where expense_id = v_id;
  else
    insert into public.expenses (trip_id, title, amount, currency, category, expense_date, expense_time,
                                 paid_by, split_type, status, paid_at, notes, created_by)
    values (p_trip_id, trim(p_title), p_amount, v_trip.base_currency, p_category, p_expense_date, p_expense_time,
            p_paid_by, p_split_type, p_status, case when p_status = 'paid' then now() end,
            nullif(trim(p_notes), ''), uid)
    returning id into v_id;
  end if;

  -- Write the splits.
  -- explicitly_included: on the trip at that time → false; kept from before
  -- (same date/time, edit) → previous flag; otherwise an admin override → true.
  insert into public.expense_splits (expense_id, trip_id, user_id, share_amount, explicitly_included)
  select v_id,
         p_trip_id,
         x.user_id,
         case when p_split_type = 'equal'
              then v_base + case when x.rn <= v_rem then 1 else 0 end
              else x.share_amount end,
         case
           when public._on_trip_at(p_trip_id, x.user_id, p_expense_date, p_expense_time, v_trip.time_zone) then false
           when v_same_when and x.user_id = any (v_prev) then x.user_id = any (v_prev_expl)
           else true
         end
  from (
    select y.user_id, y.share_amount,
           row_number() over (order by (y.user_id = p_paid_by) desc, y.user_id) as rn
    from jsonb_to_recordset(p_participants) as y(user_id uuid, share_amount bigint)
  ) x;

  return v_id;
end;
$$;

-- ---------- RPC: mark planned ↔ paid -----------------------------------------
-- Changes status on the same row; the amount and splits are untouched, so
-- the expense is never counted twice.

create or replace function public.set_expense_status(p_expense_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_exp public.expenses;
begin
  perform public.require_user();
  if p_status is null or p_status not in ('planned', 'paid') then
    raise exception 'Unknown status.' using errcode = '22023';
  end if;
  select * into v_exp from public.expenses where id = p_expense_id;
  if not found or not public.is_trip_member(v_exp.trip_id) then
    raise exception 'That expense no longer exists. Refresh and try again.' using errcode = 'P0002';
  end if;
  perform 1 from public.trips where id = v_exp.trip_id for update;
  select * into v_exp from public.expenses where id = p_expense_id for update;
  if not exists (select 1 from public.trips t where t.id = v_exp.trip_id and t.status = 'active') then
    raise exception 'This trip is closed. An admin can reopen it on the Settlement page.' using errcode = 'P0001';
  end if;
  if not public._can_change_expense(v_exp) then
    raise exception 'Only the person who added this expense, the payer or a trip admin can change it.' using errcode = '42501';
  end if;
  update public.expenses
     set status = p_status,
         paid_at = case when p_status = 'paid' then coalesce(paid_at, now()) else null end
   where id = p_expense_id;
end;
$$;

-- ---------- RPC: delete -----------------------------------------------------

create or replace function public.delete_expense(p_expense_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_exp public.expenses;
begin
  perform public.require_user();
  select * into v_exp from public.expenses where id = p_expense_id;
  if not found or not public.is_trip_member(v_exp.trip_id) then
    raise exception 'That expense no longer exists. Refresh and try again.' using errcode = 'P0002';
  end if;
  perform 1 from public.trips where id = v_exp.trip_id for update;
  if not exists (select 1 from public.trips t where t.id = v_exp.trip_id and t.status = 'active') then
    raise exception 'This trip is closed. An admin can reopen it on the Settlement page.' using errcode = 'P0001';
  end if;
  if not public._can_change_expense(v_exp) then
    raise exception 'Only the person who added this expense, the payer or a trip admin can delete it.' using errcode = '42501';
  end if;
  delete from public.expenses where id = p_expense_id; -- splits cascade
end;
$$;

-- ---------- Privileges ----------------------------------------------------------

revoke execute on function
  public._check_expense_balanced(),
  public._on_trip_at(uuid, uuid, date, time, text),
  public._can_change_expense(public.expenses),
  public._display_name(uuid)
from public, anon, authenticated;

revoke execute on function
  public.save_expense(uuid, uuid, text, bigint, text, date, time, uuid, text, text, jsonb, text),
  public.set_expense_status(uuid, text),
  public.delete_expense(uuid),
  public.is_valid_time_zone(text)
from public, anon;

grant execute on function
  public.save_expense(uuid, uuid, text, bigint, text, date, time, uuid, text, text, jsonb, text),
  public.set_expense_status(uuid, text),
  public.delete_expense(uuid),
  public.is_valid_time_zone(text)
to authenticated;
