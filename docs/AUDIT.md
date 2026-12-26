# «سجل المنصة» (wb_audit)

من فعل ماذا، ومتى، وأين. للمالك وحده، في «الإدارة ← سجل المنصة» (`#admin?tab=log`).

الترحيلات: `v6_56b_audit.sql` (الجدول والمشغّل)، `v6_77_audit_grants.sql` (الصلاحيات والحجب)،
`v6_82_audit_row_filter.sql` (سجل العنصر الواحد)، `v6_114_activity_log.sql` (المكان والعملية والخصوصية والصفحة).
التحقق بعد التطبيق: `docs/sql/v6_114_verify.sql`. قبل تطبيق v6_114 تعمل الصفحة على `wb_audit_list` وتقول ذلك.

## ما الذي يُسجَّل
48 جدولاً. القائمة في القسم 4 من `v6_114_activity_log.sql`، والمستثنى وسبب استثنائه في `tests/audit-coverage.test.mjs`
(الاختبار يفشل عند إضافة جدول `wb_*` بلا قرار: يُسجَّل، أو يُستثنى بسبب).

| العمود | المعنى |
|---|---|
| `at` · `actor` | الوقت، والفاعل (`auth.uid()`؛ فارغ حين يكتب النظام أو الخدمة) |
| `ev` | add edit complete move archive delete restore perm signin export |
| `table_name` · `row_id` · `name` | السجل واسمه لحظة الحدث |
| `branch` · `org_id` · `council_id` · `portfolio_id` · `item_id` | المكان لحظة الحدث. يبقى بعد النقل والحذف النهائي |
| `subject` | صاحب الصلاحية أو المهمة |
| `op` | مفتاح العملية الواحدة: معرّف من التطبيق، ثم الدفعة، ثم إعادة الترتيب، ثم المعاملة |
| `src` | user service system capture invite auto app |
| `old_row` · `new_row` | في التعديل: **الحقول المتغيّرة وحدها**. في الإضافة والحذف: الصف بلا الفارغ |
| `err` | رمز تعذّر التفاصيل. الحدث نفسه باقٍ: من ومتى وأي سجل |

- تعديل لا يمس إلا أعمدة الآلة (`updated_at` ونحوه) لا يُسجَّل.
- الدخول والتصدير (`table_name = 'app'`) يرسلهما التطبيق عبر `wb_audit_app_event`، ولا تتحقق منهما القاعدة.
- إن تعذّرت كتابة حدث يزيد العدّاد `wb_audit_lost` ويظهر في الصفحة. كتابة المستخدم تمضي في كل الأحوال.

### لا يُحفظ نصه، ويُسجَّل أنه تغيّر («[لا يُسجَّل نصه]»)
- عنوان مهمة صاحبها ليس مالكاً ونصها. ومهمة الغير الخاصة تظهر للمالك: من ومتى ونوع الفعل فقط.
- الهاتف والبريد وجهة التواصل والملاحظات للأشخاص والجهات.
- محضر اجتماع MI وملخصه والمشاركون، ومتن الورشة وملخصها وملفاتها.
- مستلمو الموجز، وأعضاء دورة المجلس، وملاحظات التقييم، ومحتوى المقترحات.
- أي عمود اسمه رمز أو سر أو بصمة (`wb_audit_redact`، v6.77).

## الصلاحيات
- لا دور في المنصة يقرأ `wb_audit` أو يكتبه مباشرة، ولا `service_role`.
- القراءة للمالك عبر `wb_audit_summary` و`wb_audit_lines` و`wb_audit_events` (والقديمتان `wb_audit_list` و`wb_audit_for_row`).
- `wb_audit_prune` للمهمة المجدولة وحدها؛ لا يستدعيها أحد من التطبيق.

## الاحتفاظ
- **للأبد:** الصلاحيات، والحذف، والقرارات وسؤال القرار وسبب سحبه، ودمج المجالس، وما تعذّرت تفاصيله.
- **سنة:** ما عدا ذلك، ومنه الدخول والتصدير. الحد الأدنى 365 يوماً، وما دونه يُرفض.
- المهمة `wb-audit-prune` يومياً 00:40 بتوقيت الرياض إن كان `pg_cron` مفعّلاً:
```sql
SELECT jobname, schedule FROM cron.job WHERE jobname = 'wb-audit-prune';
```

## استعادة صف (من محرر SQL في Supabase)
**صف حُذف**، كما كان، عدا ما لا يُحفظ نصه (القائمة أعلاه):
```sql
INSERT INTO public.wb_items
SELECT * FROM jsonb_populate_record(NULL::public.wb_items,
  (SELECT old_row FROM public.wb_audit WHERE id = <رقم الحدث>));
```

**تعديل خاطئ**: `old_row` يحمل الحقول المتغيّرة وحدها، فيُطبَّق فوق الصف الحي:
```sql
UPDATE public.wb_items t
SET (name, status) = (r.name, r.status)          -- الأعمدة المراد إرجاعها، من مفاتيح old_row فقط
FROM public.wb_audit a
JOIN public.wb_items live ON live.id = a.row_id
CROSS JOIN LATERAL jsonb_populate_record(live, a.old_row) r
WHERE a.id = <رقم الحدث> AND t.id = live.id;
```
حقل قيمته «[لا يُسجَّل نصه]» في `new_row` محفوظ فارغاً في `old_row`، فلا يُسترد. والاستعادة نفسها تُسجَّل حدثاً جديداً.

## خطر معروف: إغراق السجل
مستخدم مسجّل يستطيع إضافة مهام خاصة وحذفها بالآلاف، والحذف يبقى للأبد بقرار المالك. الأعداد تظهر في «حسب الشخص».
التنظيف من محرر SQL، بعد التحقق من الشخص والفترة:
```sql
DELETE FROM public.wb_audit WHERE table_name = 'wb_tasks' AND actor = '<uuid>' AND at BETWEEN '<from>' AND '<to>';
```

## لمن يضيف جدولاً أو عموداً
- جدول جديد: المشغّل `wb_audit_trg` في ترحيله، واسم في `TABLE_NOUN` وتسميات في `FIELD_MORE` (`js/activity-log-model.js`). اختبار التغطية يفرض ذلك.
- عمود جديد في `wb_tasks` يظهر «تغيّر، ولا يُسجَّل نصه» حتى يُضاف إلى قاعدة `wb_tasks` في `wb_audit_enrich`.
- المشاركة (v6_115): يُعاد تعريف `wb_audit_shared_tasks()` و`wb_audit_people()` وحدهما، ويبقيان SECURITY DEFINER ومسحوبَين من كل دور.

`wb_audit_log` جدول آخر: ملخصات نصية تكتبها الواجهة. يبقى كما هو، وليس مصدراً للإثبات.
