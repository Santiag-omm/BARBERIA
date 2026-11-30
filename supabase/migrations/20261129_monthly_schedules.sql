-- Ejecutar en Supabase: SQL Editor > New query > Run.
-- Tabla de horarios personalizados por mes (no afecta citas ni configuraciones existentes).

create table if not exists public.monthly_schedules (
  month_start date primary key check (extract(day from month_start) = 1),
  times text[] not null check (cardinality(times) > 0),
  updated_at timestamptz not null default now()
);

alter table public.monthly_schedules enable row level security;

drop policy if exists "Public reads monthly schedules" on public.monthly_schedules;
drop policy if exists "Staff manage monthly schedules" on public.monthly_schedules;

create policy "Public reads monthly schedules"
on public.monthly_schedules for select
using (true);

create policy "Staff manage monthly schedules"
on public.monthly_schedules for all to authenticated
using (true)
with check (true);

insert into public.monthly_schedules (month_start, times)
values ('2026-12-01', array['10:30', '11:00', '11:30', '5:30', '6:00', '6:30', '7:00', '7:30'])
on conflict (month_start) do nothing;
