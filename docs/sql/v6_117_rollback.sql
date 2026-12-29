-- docs/sql/v6_117_rollback.sql: الورش المفتوحة من اجتماعات MI تعود مقروءة لغيرك كما في v6_98. يدوي، وعند الحاجة وحدها.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP POLICY IF EXISTS wb_workshops_mi_owner ON public.wb_workshops;
COMMIT;
