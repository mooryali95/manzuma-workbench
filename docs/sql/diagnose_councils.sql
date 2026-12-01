-- v6.61: تشخيص المجالس المكررة — قراءة فقط (لا كتابة). شغّله في Supabase SQL Editor.
-- التطبيع: حذف المسافات والتطويل والتشكيل، وتوحيد الألف والياء والتاء المربوطة.
with c as (
  select
    c.id, c.name_ar, c.created_at, c.is_active,
    lower(
      translate(
        regexp_replace(coalesce(c.name_ar, ''), '[\sـً-ٰٟ]', '', 'g'),
        'أإآٱىة', 'ااااي' || 'ه'
      )
    ) as norm_name,
    (select count(*) from wb_portfolios p
      where p.council_id = c.id and coalesce((to_jsonb(p)->>'is_active')::boolean, true)) as portfolios
  from wb_councils c
),
g as (
  select norm_name, count(*) as group_size from c group by norm_name
)
select c.norm_name, g.group_size, c.id, c.name_ar, c.portfolios, c.created_at, c.is_active,
       (g.group_size > 1) as is_duplicate
from c join g using (norm_name)
order by g.group_size desc, c.norm_name, c.created_at;
