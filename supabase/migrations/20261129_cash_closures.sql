-- Ejecutar en Supabase: SQL Editor > New query > Run.
-- Tablas y funciones para gastos y cortes de caja (opcional; la app funciona incluso antes de ejecutarlo).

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
