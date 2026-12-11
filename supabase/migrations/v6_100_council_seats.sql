-- v6_100: مقاعد المجلس (U3) والمورد داخلي/خارجي (أساس U2)
-- لكل مجلس عدد مقاعد (6 افتراضياً)، ولكل مقعد حالة: شاغر ← مقترح ← مدعو ← مثبت.
-- المقعد يُشغَل بفرد من «الأفراد» (المورد)، وللفرد انتماء: داخلي أو خارجي؛
-- عند تثبيته في مقعد يصبح داخلياً بتاريخه (تفعله الواجهة، ويُحفظ في سجله).
-- الصلاحية: القراءة لمن يرى المجلس؛ الكتابة لمن يكتب فيه.
-- آمن للتكرار.
BEGIN;

ALTER TABLE public.wb_councils    ADD COLUMN IF NOT EXISTS seat_count smallint NOT NULL DEFAULT 6;
ALTER TABLE public.wb_councils    DROP CONSTRAINT IF EXISTS wb_councils_seat_count_chk;
ALTER TABLE public.wb_councils    ADD CONSTRAINT wb_councils_seat_count_chk CHECK (seat_count BETWEEN 1 AND 30);

ALTER TABLE public.wb_individuals ADD COLUMN IF NOT EXISTS affiliation    text;
ALTER TABLE public.wb_individuals ADD COLUMN IF NOT EXISTS affiliation_at timestamptz;
ALTER TABLE public.wb_individuals DROP CONSTRAINT IF EXISTS wb_individuals_affiliation_chk;
ALTER TABLE public.wb_individuals ADD CONSTRAINT wb_individuals_affiliation_chk CHECK (affiliation IS NULL OR affiliation IN ('internal', 'external'));

CREATE TABLE IF NOT EXISTS public.wb_council_seats (
  id            text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  council_id    text NOT NULL REFERENCES public.wb_councils(id) ON DELETE CASCADE,
  seat_no       smallint NOT NULL CHECK (seat_no BETWEEN 1 AND 30),
  title         text CHECK (title IS NULL OR length(title) <= 60),
  individual_id text REFERENCES public.wb_individuals(id) ON DELETE SET NULL,
  status        text NOT NULL DEFAULT 'vacant' CHECK (status IN ('vacant', 'proposed', 'invited', 'confirmed')),
  note          text CHECK (note IS NULL OR length(note) <= 300),
  status_at     timestamptz NOT NULL DEFAULT now(),
  created_by    uuid DEFAULT auth.uid(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS wb_council_seats_uniq ON public.wb_council_seats (council_id, seat_no) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS wb_council_seats_one_person ON public.wb_council_seats (council_id, individual_id)
  WHERE deleted_at IS NULL AND individual_id IS NOT NULL AND status <> 'vacant';
CREATE INDEX IF NOT EXISTS wb_council_seats_person ON public.wb_council_seats (individual_id) WHERE deleted_at IS NULL;

ALTER TABLE public.wb_council_seats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_council_seats FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_council_seats TO authenticated;

DROP POLICY IF EXISTS wb_council_seats_read ON public.wb_council_seats;
DROP POLICY IF EXISTS wb_council_seats_ins  ON public.wb_council_seats;
DROP POLICY IF EXISTS wb_council_seats_upd  ON public.wb_council_seats;
DROP POLICY IF EXISTS wb_council_seats_del  ON public.wb_council_seats;

CREATE POLICY wb_council_seats_read ON public.wb_council_seats FOR SELECT TO authenticated
  USING ((select public.wb_can_see_council(council_id)));
CREATE POLICY wb_council_seats_ins ON public.wb_council_seats FOR INSERT TO authenticated
  WITH CHECK ((select public.wb_can_write()) AND (select public.wb_council_can_write(council_id)));
CREATE POLICY wb_council_seats_upd ON public.wb_council_seats FOR UPDATE TO authenticated
  USING ((select public.wb_can_write()) AND (select public.wb_council_can_write(council_id)))
  WITH CHECK ((select public.wb_can_write()) AND (select public.wb_council_can_write(council_id)));
CREATE POLICY wb_council_seats_del ON public.wb_council_seats FOR DELETE TO authenticated
  USING ((select public.wb_can_write()) AND (select public.wb_council_can_write(council_id)));

COMMIT;
