-- A report snapshot can outlive its original checkout. Only a verified
-- purchase can start a new email cycle. Keep the download entitlement intact.
create table public.report_email_history (
  report_id uuid not null references public.reports(id) on delete cascade,
  message_id text primary key,
  status text not null,
  sent_at timestamptz,
  delivered_at timestamptz,
  archived_at timestamptz not null default now()
);
alter table public.report_email_history enable row level security;
revoke all on public.report_email_history from public, anon, authenticated;
grant select, insert on public.report_email_history to service_role;

create function public.queue_paid_report_email(p_purchase_id uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  p public.purchases%rowtype;
  r public.reports%rowtype;
  delivery_key text := 'purchase-original-' || p_purchase_id::text;
begin
  select * into p from public.purchases where id = p_purchase_id
    and payment_provider = 'airwallex' and payment_status = 'succeeded'
    and paid_at is not null and report_id is not null;
  if not found then return false; end if;

  select * into r from public.reports where id = p.report_id and user_id = p.user_id for update;
  if not found or r.email_delivery_key = delivery_key
    or r.email_status in ('sending','complained','bounced')
    or exists (select 1 from public.purchases where report_id = r.id
      and payment_status = 'succeeded' and id <> p.id)
  then return false; end if;

  -- Never replay an accepted email for this checkout, or restart a retry.
  if r.email_message_id is not null then
    if r.email_status not in ('sent','delivered') or r.email_sent_at is null
      or r.email_sent_at >= p.created_at then return false; end if;
    insert into public.report_email_history(report_id,message_id,status,sent_at,delivered_at)
      values (r.id,r.email_message_id,r.email_status,r.email_sent_at,r.email_delivered_at);
  elsif r.email_status <> 'pending' or r.email_attempts <> 0 then
    return false;
  end if;

  update public.reports set email_status = 'pending', email_attempts = 0,
    email_next_attempt_at = now(), email_claimed_at = null,
    email_delivery_key = delivery_key, email_message_id = null,
    email_sent_at = null, email_delivered_at = null, email_last_error = null
    where id = r.id;
  return true;
end;
$$;
revoke all on function public.queue_paid_report_email(uuid) from public, anon, authenticated;
grant execute on function public.queue_paid_report_email(uuid) to service_role;

create function public.on_purchase_email_ready() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or old.payment_status is distinct from new.payment_status then
    perform public.queue_paid_report_email(new.id);
  end if;
  return new;
end;
$$;
create trigger purchase_email_ready after insert or update of payment_status on public.purchases
  for each row when (new.payment_status = 'succeeded')
  execute function public.on_purchase_email_ready();
