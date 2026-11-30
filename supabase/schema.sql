-- Ejecuta este script en Supabase: SQL Editor > New query > Run.

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  client_name text not null check (char_length(client_name) between 2 and 120),
  phone text not null check (phone ~ '^[0-9]{10}$'),
  service text not null,
  barber text not null,
  appointment_date date not null,
  appointment_time text not null,
  status text not null default 'confirmada'
    check (status in ('pendiente', 'confirmada', 'completada', 'cancelada')),
  price numeric(10, 2) not null check (price >= 0),
  created_at timestamptz not null default now()
);

alter table public.appointments enable row level security;

drop index if exists public.appointments_active_slot_key;
create unique index appointments_active_slot_key
on public.appointments (appointment_date, barber, appointment_time)
where status <> 'cancelada' and appointment_time <> 'Por orden de llegada';

-- Permite que el formulario público cree una reserva; no permite leer datos de clientes.
drop policy if exists "Public booking inserts" on public.appointments;
create policy "Public booking inserts"
on public.appointments for insert
with check (true);

-- Las cuentas de Supabase autenticadas pueden gestionar las reservas.
drop policy if exists "Authenticated staff manage appointments" on public.appointments;
create policy "Authenticated staff manage appointments"
on public.appointments for all to authenticated
using (true)
with check (true);

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price numeric(10, 2) not null check (price >= 0),
  duration integer not null check (duration > 0),
  active boolean not null default true
);

create table if not exists public.barbers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  specialty text not null,
  initials text not null,
  color text not null default 'bg-amber-700',
  is_apprentice boolean not null default false
);

alter table public.barbers add column if not exists is_apprentice boolean not null default false;

alter table public.services enable row level security;
alter table public.barbers enable row level security;

drop policy if exists "Public reads services" on public.services;
drop policy if exists "Staff manage services" on public.services;
drop policy if exists "Public reads barbers" on public.barbers;
drop policy if exists "Staff manage barbers" on public.barbers;
create policy "Public reads services" on public.services for select using (true);
create policy "Staff manage services" on public.services for all to authenticated using (true) with check (true);
create policy "Public reads barbers" on public.barbers for select using (true);
create policy "Staff manage barbers" on public.barbers for all to authenticated using (true) with check (true);

create table if not exists public.booking_settings (
  id integer primary key check (id = 1),
  limit_months boolean not null default false,
  max_months integer not null default 2 check (max_months between 1 and 12)
);

insert into public.booking_settings (id, limit_months, max_months)
values (1, false, 2)
on conflict (id) do nothing;

alter table public.booking_settings enable row level security;
drop policy if exists "Public reads booking settings" on public.booking_settings;
drop policy if exists "Staff manage booking settings" on public.booking_settings;
create policy "Public reads booking settings" on public.booking_settings for select using (true);
create policy "Staff manage booking settings" on public.booking_settings for all to authenticated using (true) with check (true);

create table if not exists public.closed_dates (
  date date primary key
);

alter table public.closed_dates enable row level security;
drop policy if exists "Public reads closed dates" on public.closed_dates;
drop policy if exists "Staff manage closed dates" on public.closed_dates;
create policy "Public reads closed dates" on public.closed_dates for select using (true);
create policy "Staff manage closed dates" on public.closed_dates for all to authenticated using (true) with check (true);

create or replace function public.validate_appointment_date()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  settings public.booking_settings%rowtype;
  booking_month_limit integer;
  business_today date := timezone('America/Mexico_City', now())::date;
begin
  if new.status = 'cancelada' then
    return new;
  end if;

  if exists (select 1 from public.closed_dates where date = new.appointment_date) then
    raise exception 'La fecha seleccionada no está disponible.' using errcode = '23514';
  end if;

  select * into settings from public.booking_settings where id = 1;
  booking_month_limit := case when coalesce(settings.limit_months, false) then coalesce(settings.max_months, 2) else 12 end;
  if new.appointment_date < business_today or new.appointment_date > (business_today + make_interval(months => booking_month_limit))::date then
    raise exception 'La fecha está fuera del periodo permitido para reservar.' using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists validate_appointment_date on public.appointments;
create trigger validate_appointment_date
before insert or update of appointment_date on public.appointments
for each row execute function public.validate_appointment_date();

create or replace function public.validate_appointment_slot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  existing record;
  new_start integer;
  existing_start integer;
  new_duration integer;
begin
  if new.status = 'cancelada' or new.appointment_time = 'Por orden de llegada' then
    return new;
  end if;

  if new.appointment_time !~ '^(1[0-2]|[1-9]):(00|30)$' then
    raise exception 'La hora seleccionada no es válida.' using errcode = '23514';
  end if;

  new_start := (case
    when split_part(new.appointment_time, ':', 1)::integer between 1 and 7
      then split_part(new.appointment_time, ':', 1)::integer + 12
    else split_part(new.appointment_time, ':', 1)::integer
  end) * 60 + split_part(new.appointment_time, ':', 2)::integer;
  select coalesce((select duration from public.services where name = new.service limit 1), 30)
  into new_duration;

  perform pg_advisory_xact_lock(hashtextextended(new.appointment_date::text || ':' || new.barber, 0));

  for existing in
    select a.id, a.appointment_time, coalesce(s.duration, 30) as duration
    from public.appointments a
    left join public.services s on s.name = a.service
    where a.appointment_date = new.appointment_date
      and a.barber = new.barber
      and a.status <> 'cancelada'
      and a.appointment_time <> 'Por orden de llegada'
      and a.id is distinct from new.id
  loop
    if existing.appointment_time !~ '^(1[0-2]|[1-9]):(00|30)$' then
      continue;
    end if;

    existing_start := (case
      when split_part(existing.appointment_time, ':', 1)::integer between 1 and 7
        then split_part(existing.appointment_time, ':', 1)::integer + 12
      else split_part(existing.appointment_time, ':', 1)::integer
    end) * 60 + split_part(existing.appointment_time, ':', 2)::integer;
    if new_start < existing_start + existing.duration and existing_start < new_start + new_duration then
      raise exception 'El horario se acaba de reservar para este barbero.' using errcode = '23P01';
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists validate_appointment_slot on public.appointments;
create trigger validate_appointment_slot
before insert or update of appointment_date, appointment_time, barber, service on public.appointments
for each row execute function public.validate_appointment_slot();

-- El formulario público solo recibe horas reservadas, nunca datos de clientes.
drop function if exists public.booked_appointment_times(date);
drop function if exists public.booked_appointment_times(date, text);
create or replace function public.booked_appointment_times(selected_date date, selected_barber text)
returns table(appointment_time text, duration integer)
language sql
security definer
set search_path = public
as $$
  select a.appointment_time, coalesce(s.duration, 30)
  from public.appointments a
  left join public.services s on s.name = a.service
  where a.appointment_date = selected_date
    and a.barber = selected_barber
    and a.status <> 'cancelada'
    and a.appointment_time <> 'Por orden de llegada';
$$;

grant execute on function public.booked_appointment_times(date, text) to anon, authenticated;

insert into public.services (name, price, duration, active)
select 'Corte Natural', 120, 30, true
where not exists (select 1 from public.services);

insert into public.services (name, price, duration, active)
select 'Corte y Barba', 180, 45, true
where not exists (select 1 from public.services where name = 'Corte y Barba');

insert into public.services (name, price, duration, active)
select 'Corte, Barba y Ceja', 200, 60, true
where not exists (select 1 from public.services where name = 'Corte, Barba y Ceja');

insert into public.services (name, price, duration, active)
select 'Arreglo de Barba', 90, 30, true
where not exists (select 1 from public.services where name = 'Arreglo de Barba');

update public.barbers
set name = 'Jackie Ramos', specialty = 'Estilista', initials = 'JR', color = 'bg-amber-700'
where name = 'Mateo Cruz';

insert into public.barbers (name, specialty, initials, color)
select 'Jackie Ramos', 'Estilista', 'JR', 'bg-amber-700'
where not exists (select 1 from public.barbers);

create table if not exists public.monthly_schedules (
  month_start date primary key check (extract(day from month_start) = 1),
  times text[] not null check (cardinality(times) > 0),
  updated_at timestamptz not null default now()
);

alter table public.monthly_schedules enable row level security;
drop policy if exists "Public reads monthly schedules" on public.monthly_schedules;
drop policy if exists "Staff manage monthly schedules" on public.monthly_schedules;
create policy "Public reads monthly schedules" on public.monthly_schedules for select using (true);
create policy "Staff manage monthly schedules" on public.monthly_schedules for all to authenticated using (true) with check (true);

insert into public.monthly_schedules (month_start, times)
values ('2026-12-01', array['10:30', '11:00', '11:30', '5:30', '6:00', '6:30', '7:00', '7:30'])
on conflict (month_start) do nothing;

create table if not exists public.cash_expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null,
  description text not null check (char_length(trim(description)) between 1 and 200),
  amount numeric(10, 2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id),
  cancelled_at timestamptz
);

create table if not exists public.cash_closures (
  id uuid primary key default gen_random_uuid(),
  period_type text not null check (period_type in ('day', 'week', 'month')),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  appointment_count bigint not null check (appointment_count >= 0),
  income numeric(12, 2) not null,
  expenses numeric(12, 2) not null,
  opening_cash numeric(10, 2) not null check (opening_cash >= 0),
  counted_cash numeric(10, 2) not null check (counted_cash >= 0),
  expected_cash numeric(12, 2) not null,
  difference numeric(12, 2) not null,
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id)
);

alter table public.cash_expenses enable row level security;
alter table public.cash_closures enable row level security;

drop policy if exists "Staff read cash expenses" on public.cash_expenses;
drop policy if exists "Staff insert cash expenses" on public.cash_expenses;
drop policy if exists "Staff update cash expenses" on public.cash_expenses;
drop policy if exists "Staff read cash closures" on public.cash_closures;
drop policy if exists "Staff insert cash closures" on public.cash_closures;
create policy "Staff read cash expenses" on public.cash_expenses for select to authenticated using (true);
create policy "Staff insert cash expenses" on public.cash_expenses for insert to authenticated with check (created_by = auth.uid());
create policy "Staff update cash expenses" on public.cash_expenses for update to authenticated using (true) with check (true);
create policy "Staff read cash closures" on public.cash_closures for select to authenticated using (true);
create policy "Staff insert cash closures" on public.cash_closures for insert to authenticated with check (created_by = auth.uid());

create or replace function public.cash_summary(period_start date, period_end date)
returns table(appointment_count bigint, income numeric, expenses numeric)
language sql
security invoker
set search_path = public
as $$
  select
    (select count(*) from public.appointments a where a.status = 'completada' and a.appointment_date between period_start and period_end),
    (select coalesce(sum(a.price), 0) from public.appointments a where a.status = 'completada' and a.appointment_date between period_start and period_end),
    (select coalesce(sum(e.amount), 0) from public.cash_expenses e where e.cancelled_at is null and e.expense_date between period_start and period_end);
$$;

create or replace function public.save_cash_closure(
  selected_type text, selected_start date, selected_end date, opening numeric, counted numeric
)
returns public.cash_closures
language plpgsql
security definer
set search_path = public
as $$
declare
  totals record;
  saved public.cash_closures;
begin
  if auth.uid() is null then raise exception 'Se requiere una sesión de administrador'; end if;
  if selected_type is null or selected_type not in ('day', 'week', 'month')
    or selected_start is null or selected_end is null or opening is null or counted is null
    or opening < 0 or counted < 0 or opening > 99999999.99 or counted > 99999999.99
    or opening <> round(opening, 2) or counted <> round(counted, 2)
    or (selected_type = 'day' and selected_end <> selected_start)
    or (selected_type = 'week' and (extract(isodow from selected_start) <> 1 or selected_end <> selected_start + 6))
    or (selected_type = 'month' and (extract(day from selected_start) <> 1 or selected_end <> (selected_start + interval '1 month - 1 day')::date))
  then raise exception 'Los datos del cierre no son válidos'; end if;
  select * into totals from public.cash_summary(selected_start, selected_end);
  insert into public.cash_closures
    (period_type, period_start, period_end, appointment_count, income, expenses, opening_cash, counted_cash, expected_cash, difference)
  values
    (selected_type, selected_start, selected_end, totals.appointment_count, totals.income, totals.expenses, opening, counted,
     opening + totals.income - totals.expenses, counted - (opening + totals.income - totals.expenses))
  returning * into saved;
  return saved;
end;
$$;

revoke all on function public.cash_summary(date, date) from public, anon;
revoke all on function public.save_cash_closure(text, date, date, numeric, numeric) from public, anon;
grant execute on function public.cash_summary(date, date) to authenticated;
grant execute on function public.save_cash_closure(text, date, date, numeric, numeric) to authenticated;
