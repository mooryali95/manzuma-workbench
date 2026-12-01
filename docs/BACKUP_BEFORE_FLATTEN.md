# نسخة احتياطية قبل ترحيل التسطيح (v6.55)

ترحيل التسطيح (المحفظة ← مبادرة/مشروع، والمفهوم والمنتج وسمان) يلمس صفوفاً كثيرة في `wb_items`.
لا يُشغَّل على الإنتاج قبل إتمام الخطوات الثلاث هنا. كلها تُنفَّذ من حساب المالك في Supabase.

## ١. تأكد من النسخ التلقائي
Supabase ← Project Settings ← **Database** ← **Backups**
- تأكد أن آخر نسخة يومية موجودة وتاريخها اليوم أو أمس.
- إن كانت الخطة تدعم **PITR** (Point-in-Time Recovery) ففعّلها قبل الترحيل؛ تتيح الرجوع إلى أي دقيقة.

## ٢. نسخة يدوية كاملة (من جهازك)
اسحب رابط الاتصال من Supabase ← Connect ← **Session pooler**، ثم:

```bash
pg_dump "postgresql://postgres.<ref>:<password>@<host>:5432/postgres" \
  --schema=public --no-owner --no-privileges \
  -f workbench-before-flatten-$(date +%F).sql
```

احفظ الملف خارج الجهاز (مثلاً Google Drive). لا ترفعه إلى GitHub: فيه بيانات.

## ٣. لقطة داخل القاعدة (للتراجع السريع)
في SQL Editor، قبل الترحيل مباشرة:

```sql
create table if not exists wb_snapshot_items_v655    as table wb_items;
create table if not exists wb_snapshot_concepts_v655 as table wb_concepts;
create table if not exists wb_snapshot_tasks_v655    as table wb_tasks;
alter table wb_snapshot_items_v655    enable row level security;   -- لا يقرؤها أحد من الواجهة
alter table wb_snapshot_concepts_v655 enable row level security;
alter table wb_snapshot_tasks_v655    enable row level security;
select (select count(*) from wb_items) items, (select count(*) from wb_snapshot_items_v655) snap;
```

العددان في السطر الأخير يجب أن يتطابقا. تُحذف اللقطات بعد شهر من استقرار التسطيح.

## التراجع
- خطأ في العرض فقط: أطفئ علم الميزة `flatPortfolio` (لا يحتاج استعادة).
- خطأ في البيانات بعد الترحيل: استعد الأعمدة من `wb_snapshot_items_v655` (`parent_id`، `parent_item_id`، `portfolio_override_id`، `brand_id`) بمطابقة `id`.
- كارثة: استعادة PITR أو ملف `pg_dump`.
