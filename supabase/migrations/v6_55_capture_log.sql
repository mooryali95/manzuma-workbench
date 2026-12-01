-- v6.55: سجل طلبات الالتقاط لحدّ المعدّل
-- يُسجَّل كل طلب موثَّق قبل أي عمل مكلف (قراءة صورة بالذكاء الاصطناعي)، حتى الطلب الذي لم يُنتج مهمة.
-- تكتبه دالة capture بمفتاح الخدمة فقط؛ لا سياسات، فلا يقرؤه أحد من الواجهة.
-- آمن للتكرار. قبل تشغيله تعمل الدالة بالعدّ من مهام الالتقاط القائمة (احتياط أضعف).

create table if not exists wb_capture_log (
  id      bigserial primary key,
  user_id uuid not null,
  at      timestamptz not null default now()
);
create index if not exists wb_capture_log_user_at on wb_capture_log (user_id, at desc);
alter table wb_capture_log enable row level security;
revoke all on wb_capture_log from anon, authenticated;
