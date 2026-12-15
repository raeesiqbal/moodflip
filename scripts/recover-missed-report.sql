-- Run manually after migration, only for a confirmed missed delivery.
-- Supply the order number in place of the placeholder. This queues email.
select public.queue_paid_report_email(p.id) as queued
from public.purchases p join public.reports r on p.report_id = r.id
where p.order_number = 'REPLACE_WITH_ORDER_NUMBER'
  and p.payment_status = 'succeeded'
  and p.paid_at >= now() - interval '30 days'
  and r.email_status in ('sent','delivered')
  and r.email_sent_at < p.created_at;
