-- docs/sql/v6_116_rollback.sql — التراجع عن v6_116 كاملاً في معاملة واحدة. يدوي، وعند الحاجة وحدها.
-- المهام المربوطة يبقى عليها صاحبها. تضيع الأسماء المحفوظة واختيارات «تجاهل».
-- تنبيه: الورش المفتوحة من اجتماعات MI تعود مقروءة لغيرك كما في v6_98.
-- شغّله قبل v6_115_rollback.sql. وما كُتب في wb_audit يبقى.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP POLICY IF EXISTS wb_workshops_mi_owner ON public.wb_workshops;   -- القسم 3 من الترحيل
DROP TABLE IF EXISTS public.wb_person_names;
DROP FUNCTION IF EXISTS public.wb_person_names_audit();
NOTIFY pgrst, 'reload schema';
COMMIT;
