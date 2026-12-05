# سجل تدقيق البيانات (v6.56)

الترحيل: `supabase/migrations/v6_56b_audit.sql`، الجدول `wb_audit`.

## ما الذي يُسجَّل
كل إضافة (INSERT) وتعديل (UPDATE) وحذف (DELETE) على الجداول:
`wb_items`، `wb_concepts`، `wb_portfolios`، `wb_brands`، `wb_councils`، `wb_decisions`، `wb_council_access`
(الموجود منها فقط وقت تشغيل الترحيل؛ أعد تشغيله بعد إنشاء جدول جديد من القائمة).

لكل تغيير صف فيه: الوقت `at`، المنفّذ `actor` (معرّف المستخدم `auth.uid()`، فارغ إن كان التغيير من خادم/مهمة)،
`table_name`، `row_id` (قيمة `id`، أو `user_id:council_id` لصلاحيات المجالس)، `action`،
وصورة الصف قبل `old_row` وبعد `new_row` بصيغة jsonb.
التعديل الذي لا يغيّر شيئاً لا يُسجَّل.

## الصلاحيات
- القراءة للمالك (owner) فقط عبر سياسة RLS تستعمل `wb_current_role()`.
- لا أحد يكتب أو يعدّل أو يحذف مباشرة؛ الكتابة من دالة المشغّل `wb_audit_row()` فقط.
- الحذف الوحيد المسموح هو التقليم عبر `wb_audit_prune`: للمالك، أو لأدوار القاعدة المميّزة
  (`postgres`، `service_role`، `supabase_admin`) عند التشغيل من pg_cron أو محرر SQL.

## «من غيّر هذا العنصر؟»
```sql
SELECT a.at, a.action, u.email, a.old_row, a.new_row
FROM public.wb_audit a
LEFT JOIN auth.users u ON u.id = a.actor
WHERE a.table_name = 'wb_items' AND a.row_id = '<معرّف العنصر>'
ORDER BY a.at DESC;
```

الحقول التي تغيّرت فقط في كل تعديل:
```sql
SELECT a.at, a.actor, k AS field, a.old_row->k AS before, a.new_row->k AS after
FROM public.wb_audit a, jsonb_object_keys(a.new_row) k
WHERE a.table_name = 'wb_items' AND a.row_id = '<معرّف العنصر>'
  AND a.action = 'UPDATE' AND a.old_row->k IS DISTINCT FROM a.new_row->k
ORDER BY a.at DESC;
```

آخر التغييرات عامة:
```sql
SELECT at, table_name, row_id, action, actor FROM public.wb_audit ORDER BY at DESC LIMIT 100;
```

## استعادة صف من `old_row`
(من محرر SQL في Supabase بصلاحية الخدمة.)

صف حُذف — إعادته كما كان:
```sql
INSERT INTO public.wb_items
SELECT * FROM jsonb_populate_record(NULL::public.wb_items,
  (SELECT old_row FROM public.wb_audit WHERE id = <رقم سطر التدقيق>));
```

تعديل خاطئ — إرجاع الصف لحالته السابقة:
```sql
UPDATE public.wb_items t
SET (title, status) = (r.title, r.status)   -- الأعمدة المراد إرجاعها
FROM jsonb_populate_record(NULL::public.wb_items,
  (SELECT old_row FROM public.wb_audit WHERE id = <رقم سطر التدقيق>)) r
WHERE t.id = r.id;
```
الاستعادة نفسها تُسجَّل في السجل كتغيير جديد.

## الاحتفاظ
الافتراضي سنة. التقليم يدوي أو بمهمة مجدولة، والحد الأدنى 30 يوماً.
يُسمح به للمالك من التطبيق، ولأدوار القاعدة المميّزة (`postgres`، `service_role`، `supabase_admin`)
لأن `auth.uid()` فارغ في pg_cron ومحرر SQL (الفحص على `session_user`):
```sql
SELECT public.wb_audit_prune();      -- أقدم من 365 يوماً
SELECT public.wb_audit_prune(180);   -- أقدم من 180 يوماً
```
تُرجع الدالة عدد الصفوف المحذوفة.

جدولة شهرية بـ pg_cron (فعّل الامتداد `pg_cron` من Extensions أولاً؛ تعمل بدور `postgres`):
```sql
SELECT cron.schedule('wb-audit-prune', '17 3 1 * *', $$SELECT public.wb_audit_prune(365)$$);
-- مراجعة التشغيلات: SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 5;
-- الإلغاء:          SELECT cron.unschedule('wb-audit-prune');
```

## v6.77: تغييرات الصلاحيات والقراءة المصفّاة
- الترحيل `supabase/migrations/v6_77_audit_grants.sql` يضيف المشغّل إلى `wb_user_roles` و`wb_org_access` و`wb_invites`.
- `wb_audit_redact` تحجب أي عمود اسمه رمز أو سر أو بصمة (`token`، `secret`، `password`، `hash`، `otp`، `api_key`) قبل الكتابة وعند القراءة.
- `wb_audit_list(p_table, p_actor, p_from, p_to, p_limit, p_offset)` للمالك فقط، بحد أقصى 200 صف للصفحة، ويعيد `total` للترقيم.
- نافذة «سجل التغييرات» تعرض «السجل الموثوق (الخادم)» من `wb_audit` أولاً، و«ملخصات الواجهة» من `wb_audit_log` في تبويب موسوم بأنه ليس مصدراً معتمداً.
