-- Run with psql against an empty disposable PostgreSQL database only.
\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create role service_role;
create table public.reports(id uuid primary key,user_id uuid,email_message_id text,
  email_sent_at timestamptz,email_delivered_at timestamptz);
create table public.purchases(id uuid primary key,report_id uuid,user_id uuid,payment_provider text,
  payment_status text,created_at timestamptz default now(),paid_at timestamptz);
\ir ../supabase/migrations/20261125120000_report_email_delivery.sql
\ir ../supabase/migrations/20261215180000_purchase_report_email.sql
do $$
declare
  u uuid := gen_random_uuid();
  r uuid := gen_random_uuid();
  p uuid := gen_random_uuid();
begin
  insert into reports(id,user_id,email_message_id,email_sent_at,email_status,email_attempts)
    values(r,u,'old',now()-interval '10 days','delivered',1);
  insert into purchases(id,report_id,user_id,payment_provider,payment_status)
    values(p,r,u,'airwallex','pending');
  assert not queue_paid_report_email(p);
  update purchases set payment_status='succeeded', paid_at=now() where id=p;
  assert exists(select from report_email_history where message_id='old');
  assert claim_report_email(r);
  assert not claim_report_email(r);
  update reports set email_status='failed',email_next_attempt_at=now() where id=r;
  assert claim_report_email(r);
  update reports set email_status='delivered',email_message_id='new',email_sent_at=now() where id=r;
  update purchases set payment_status='succeeded' where id=p;
  assert not queue_paid_report_email(p);
  assert not claim_report_email(r);
  assert exists(select from reports where id=r and email_message_id='new'
    and email_attempts=2 and email_delivery_key='purchase-original-'||p::text);
  r := gen_random_uuid();
  insert into reports(id,user_id) values(r,u);
  insert into purchases values(gen_random_uuid(),r,u,'airwallex','succeeded',now(),now());
  assert claim_report_email(r);
end $$;
rollback;
