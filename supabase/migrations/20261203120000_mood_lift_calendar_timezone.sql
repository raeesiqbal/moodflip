-- Pin the calendar to the first reported timezone. Authenticated clients
-- can update profile names only; timezone enrollment is server-owned.
alter table public.profiles add column if not exists mood_lift_timezone text;
