-- Hostel panel: hostels, rooms, residents, rent and roles.
-- Run once in the Supabase SQL Editor, after the first "expenses" SQL.
-- It keeps the expenses you already saved. If any line fails, nothing changes.

begin;

-- 1. Who may use the panel ---------------------------------------------------

create table public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'manager'))
);

-- The logged-in person's role, or null if they have no access.
create function public.my_role() returns text
language sql stable security definer set search_path = ''
as $$ select role from public.members where user_id = auth.uid() $$;

-- 2. Tables ------------------------------------------------------------------

create table public.hostels (
  id bigint generated always as identity primary key,
  name text not null unique check (name <> '')
);

create table public.rooms (
  id bigint generated always as identity primary key,
  hostel_id bigint not null references public.hostels (id),
  name text not null check (name <> ''),
  beds int not null check (beds between 1 and 50),
  unique (hostel_id, name)
);

create table public.residents (
  id bigint generated always as identity primary key,
  room_id bigint not null references public.rooms (id),
  name text not null check (name <> ''),
  monthly_rent numeric(12, 2) not null check (monthly_rent > 0),
  start_date date not null,
  end_date date check (end_date >= start_date)
);
create index on public.residents (room_id);

-- What each resident owes for each month. Stored per month, so changing
-- someone's rent later never changes past months.
create table public.rent_charges (
  id bigint generated always as identity primary key,
  resident_id bigint not null references public.residents (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount numeric(12, 2) not null check (amount >= 0),
  unique (resident_id, month)
);
create index on public.rent_charges (month);

-- Several payments per month are allowed, for people who pay in parts.
create table public.rent_payments (
  id bigint generated always as identity primary key,
  charge_id bigint not null references public.rent_charges (id),
  amount numeric(12, 2) not null check (amount > 0),
  paid_on date not null,
  recorded_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.rent_payments (charge_id);

alter table public.expenses
  add column hostel_id bigint references public.hostels (id),
  add column note text not null default '',
  add column created_by uuid default auth.uid() references auth.users (id) on delete set null;

create view public.rent_status with (security_invoker = true) as
select
  c.id as charge_id, c.month, c.amount as due, p.paid,
  greatest(c.amount - p.paid, 0) as unpaid,
  r.name as resident_name, rm.name as room_name, rm.hostel_id
from public.rent_charges c
join public.residents r on r.id = c.resident_id
join public.rooms rm on rm.id = r.room_id
cross join lateral (
  select coalesce(sum(amount), 0) as paid
  from public.rent_payments where charge_id = c.id
) p;

-- 3. Actions that must follow rules -----------------------------------------

-- Adds the monthly rent for everyone, up to the current month in India.
create function public.sync_rent_charges() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if public.my_role() is null then raise exception 'No access'; end if;
  insert into public.rent_charges (resident_id, month, amount)
  select r.id, m::date, r.monthly_rent
  from public.residents r
  cross join lateral generate_series(
    date_trunc('month', r.start_date::timestamp),
    date_trunc('month', least(r.end_date, today)::timestamp),
    interval '1 month'
  ) m
  on conflict (resident_id, month) do nothing;
end $$;

create function public.add_resident(
  p_room_id bigint, p_name text, p_monthly_rent numeric,
  p_start_date date, p_first_month_rent numeric
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_beds int;
  v_id bigint;
begin
  if public.my_role() is distinct from 'owner' then raise exception 'Only owners can add residents'; end if;
  select beds into v_beds from public.rooms where id = p_room_id for update;
  if v_beds is null then raise exception 'Room not found'; end if;
  if (select count(*) from public.residents
      where room_id = p_room_id and (end_date is null or end_date > p_start_date)) >= v_beds then
    raise exception 'This room is full';
  end if;
  insert into public.residents (room_id, name, monthly_rent, start_date)
  values (p_room_id, p_name, p_monthly_rent, p_start_date) returning id into v_id;
  insert into public.rent_charges (resident_id, month, amount)
  values (v_id, date_trunc('month', p_start_date::timestamp)::date, p_first_month_rent);
  perform public.sync_rent_charges(); -- adds any months since then
end $$;

create function public.move_out_resident(
  p_resident_id bigint, p_end_date date, p_last_month_rent numeric
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_end_date::timestamp)::date;
begin
  if public.my_role() is distinct from 'owner' then raise exception 'Only owners can move residents out'; end if;
  perform public.sync_rent_charges();
  update public.residents set end_date = p_end_date where id = p_resident_id;
  if not found then raise exception 'Resident not found'; end if;
  if exists (
    select 1 from public.rent_payments p join public.rent_charges c on c.id = p.charge_id
    where c.resident_id = p_resident_id and c.month > v_month
  ) then
    raise exception 'Rent is already recorded for a later month. Delete that payment first.';
  end if;
  delete from public.rent_charges where resident_id = p_resident_id and month > v_month;
  insert into public.rent_charges (resident_id, month, amount)
  values (p_resident_id, v_month, p_last_month_rent)
  on conflict (resident_id, month) do update set amount = excluded.amount;
end $$;

create function public.record_payment(p_charge_id bigint, p_amount numeric, p_paid_on date)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_due numeric;
begin
  if public.my_role() is null then raise exception 'No access'; end if;
  -- The lock stops two people recording the same payment at the same time.
  select amount into v_due from public.rent_charges where id = p_charge_id for update;
  if v_due is null then raise exception 'Rent entry not found'; end if;
  if p_amount + (select coalesce(sum(amount), 0) from public.rent_payments
                 where charge_id = p_charge_id) > v_due then
    raise exception 'That is more than the unpaid amount. Refresh to see the latest payments.';
  end if;
  insert into public.rent_payments (charge_id, amount, paid_on)
  values (p_charge_id, p_amount, p_paid_on);
end $$;

-- 4. Security: nothing is allowed unless listed here -------------------------

alter table public.members enable row level security;
alter table public.hostels enable row level security;
alter table public.rooms enable row level security;
alter table public.residents enable row level security;
alter table public.rent_charges enable row level security;
alter table public.rent_payments enable row level security;

revoke all on public.members, public.hostels, public.rooms, public.residents,
  public.rent_charges, public.rent_payments, public.rent_status, public.expenses
  from anon, authenticated;

grant select on public.hostels, public.rooms, public.residents, public.rent_charges,
  public.rent_payments, public.rent_status, public.expenses to authenticated;
grant insert (name), update (name) on public.hostels to authenticated;
grant insert (hostel_id, name, beds), update (name, beds), delete on public.rooms to authenticated;
grant update (name, monthly_rent), delete on public.residents to authenticated;
grant update (amount) on public.rent_charges to authenticated;
grant delete on public.rent_payments to authenticated;
grant insert (hostel_id, category, amount, date, note),
  update (hostel_id, category, amount, date, note), delete on public.expenses to authenticated;

revoke all on function public.my_role(), public.sync_rent_charges(),
  public.add_resident(bigint, text, numeric, date, numeric),
  public.move_out_resident(bigint, date, numeric),
  public.record_payment(bigint, numeric, date) from public, anon;
grant execute on function public.my_role(), public.sync_rent_charges(),
  public.add_resident(bigint, text, numeric, date, numeric),
  public.move_out_resident(bigint, date, numeric),
  public.record_payment(bigint, numeric, date) to authenticated;

-- Owners and managers can see what is needed to collect rent.
create policy "Members read" on public.hostels for select to authenticated using ((select public.my_role()) is not null);
create policy "Members read" on public.rooms for select to authenticated using ((select public.my_role()) is not null);
create policy "Members read" on public.residents for select to authenticated using ((select public.my_role()) is not null);
create policy "Members read" on public.rent_charges for select to authenticated using ((select public.my_role()) is not null);
create policy "Members read" on public.rent_payments for select to authenticated using ((select public.my_role()) is not null);

-- Only owners change the setup or correct records.
create policy "Owners write" on public.hostels for all to authenticated
  using ((select public.my_role()) = 'owner') with check ((select public.my_role()) = 'owner');
create policy "Owners write" on public.rooms for all to authenticated
  using ((select public.my_role()) = 'owner') with check ((select public.my_role()) = 'owner');
create policy "Owners write" on public.residents for all to authenticated
  using ((select public.my_role()) = 'owner') with check ((select public.my_role()) = 'owner');
create policy "Owners write" on public.rent_charges for all to authenticated
  using ((select public.my_role()) = 'owner') with check ((select public.my_role()) = 'owner');
create policy "Owners write" on public.rent_payments for all to authenticated
  using ((select public.my_role()) = 'owner') with check ((select public.my_role()) = 'owner');

-- Managers can add expenses, and see only the ones they added.
drop policy "Logged-in users can read expenses" on public.expenses;
drop policy "Logged-in users can add expenses" on public.expenses;
create policy "Owners write" on public.expenses for all to authenticated
  using ((select public.my_role()) = 'owner') with check ((select public.my_role()) = 'owner');
create policy "Managers read own" on public.expenses for select to authenticated
  using ((select public.my_role()) = 'manager' and created_by = (select auth.uid()));
create policy "Managers add" on public.expenses for insert to authenticated
  with check ((select public.my_role()) = 'manager' and hostel_id is not null);

commit;

notify pgrst, 'reload schema';
