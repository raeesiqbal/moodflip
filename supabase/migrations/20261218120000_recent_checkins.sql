-- Support the most recent 100 check-ins per user in GET /api/user/activity.
create index if not exists idx_checkins_user_created_at
  on public.checkins (user_id, created_at desc);
