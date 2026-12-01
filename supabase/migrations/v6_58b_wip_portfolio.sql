-- v6.58 (G-11): حدّ العمل الجاري لكل محفظة.
-- NULL = يرث حدّ المجلس (wb_councils.wip_limit) ثم الافتراضي ORBIT.wipDefault.
-- قابل لإعادة التشغيل (idempotent).
ALTER TABLE public.wb_portfolios ADD COLUMN IF NOT EXISTS wip_limit int;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'wb_portfolios_wip_limit_range'
      AND conrelid = 'public.wb_portfolios'::regclass
  ) THEN
    ALTER TABLE public.wb_portfolios
      ADD CONSTRAINT wb_portfolios_wip_limit_range
      CHECK (wip_limit IS NULL OR wip_limit BETWEEN 1 AND 50);
  END IF;
END $$;

COMMENT ON COLUMN public.wb_portfolios.wip_limit IS
  'حدّ العمل الجاري للمحفظة (1..50)؛ NULL يرث حدّ المجلس';
