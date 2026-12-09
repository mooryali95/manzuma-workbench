-- للمنظومة (urdgaplsjirwqovpncbn) — ليس لـ«رؤية»
-- ═══════════════════════════════════════════════════════════════
-- v6_98 — ورش العمل (W1: «ورشة العمل الذكية»، الترتيب اليدوي)
--   wb_workshops: جلسة ورشة بعنوانها وتاريخها وجهتها (org_id/council_id)، ونصها (محضر ملصوق أو نص ملف أو محضر اجتماع MI)،
--     وملفاتها في التخزين (files: [{name, path, size, type}])، وبطاقاتها في cards (jsonb):
--       [{id, col: entities|works|ideas|decisions|tasks, title, note, quote, tags[], state: proposed|approved|dropped,
--         result: {table, id} | null, sort}]
--     status: draft | done. source: manual | file | mi (mi_meeting_id = معرّف اجتماع MI المستورد).
--   wb_items.workshop_id: العمل الذي وُلد في ورشة («📍 وُلد في ورشة …»).
--   التخزين: حاوية خاصة «workshops» (قراءة لكل مستخدم مسجّل، والرفع والحذف لمن يكتب).
--   القراءة لكل مستخدم مسجّل، والكتابة بـ wb_can_write() كبقية جداول المحتوى.
-- التراجع:
--   DROP TABLE IF EXISTS public.wb_workshops; ALTER TABLE public.wb_items DROP COLUMN IF EXISTS workshop_id;
--   DELETE FROM storage.buckets WHERE id = 'workshops';  (بعد إفراغها)
-- ═══════════════════════════════════════════════════════════════
BEGIN;

CREATE TABLE IF NOT EXISTS public.wb_workshops (
  id            text PRIMARY KEY,
  title         text NOT NULL DEFAULT '',
  held_on       date,
  org_id        text,
  council_id    text,
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'done')),
  source        text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'file', 'mi')),
  mi_meeting_id text,
  summary       text NOT NULL DEFAULT '',
  body          text NOT NULL DEFAULT '',
  files         jsonb NOT NULL DEFAULT '[]'::jsonb,
  cards         jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by    uuid DEFAULT auth.uid(),
  deleted_at    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wb_workshops_held_idx ON public.wb_workshops(held_on DESC) WHERE deleted_at IS NULL;

ALTER TABLE public.wb_workshops ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_workshops_read  ON public.wb_workshops;
DROP POLICY IF EXISTS wb_workshops_write ON public.wb_workshops;
DROP POLICY IF EXISTS wb_workshops_ins   ON public.wb_workshops;
DROP POLICY IF EXISTS wb_workshops_upd   ON public.wb_workshops;
DROP POLICY IF EXISTS wb_workshops_del   ON public.wb_workshops;
/* القراءة بنطاق المجلس كبقية المحتوى (ورشة بلا مجلس للجميع)؛ الكتابة لمن يكتب، وفي مجلسها إن كان لها مجلس.
   سياسات منفصلة لا FOR ALL: سياسة الكتابة لا تفتح القراءة خارج النطاق */
CREATE POLICY wb_workshops_read ON public.wb_workshops FOR SELECT TO authenticated
  USING (council_id IS NULL OR (select public.wb_can_see_council(council_id)));
CREATE POLICY wb_workshops_ins ON public.wb_workshops FOR INSERT TO authenticated
  WITH CHECK ((select public.wb_can_write()) AND (council_id IS NULL OR (select public.wb_council_can_write(council_id))));
CREATE POLICY wb_workshops_upd ON public.wb_workshops FOR UPDATE TO authenticated
  USING ((select public.wb_can_write()) AND (council_id IS NULL OR (select public.wb_council_can_write(council_id))))
  WITH CHECK ((select public.wb_can_write()) AND (council_id IS NULL OR (select public.wb_council_can_write(council_id))));
CREATE POLICY wb_workshops_del ON public.wb_workshops FOR DELETE TO authenticated
  USING ((select public.wb_can_write()) AND (council_id IS NULL OR (select public.wb_council_can_write(council_id))));
REVOKE ALL ON public.wb_workshops FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_workshops TO authenticated;

ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS workshop_id text;

INSERT INTO storage.buckets (id, name, public) VALUES ('workshops', 'workshops', false) ON CONFLICT (id) DO NOTHING;
DROP POLICY IF EXISTS wb_workshop_files_read  ON storage.objects;
DROP POLICY IF EXISTS wb_workshop_files_write ON storage.objects;
DROP POLICY IF EXISTS wb_workshop_files_del   ON storage.objects;
/* الملف تحت <معرّف الورشة>/…: يُقرأ ويُرفع فقط لمن يرى ورشته (RLS الجدول يسري داخل الاستعلام الفرعي) */
CREATE POLICY wb_workshop_files_read  ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'workshops'
  AND EXISTS (SELECT 1 FROM public.wb_workshops w WHERE w.id = split_part(name, '/', 1)));
CREATE POLICY wb_workshop_files_write ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'workshops' AND (select public.wb_can_write())
  AND EXISTS (SELECT 1 FROM public.wb_workshops w WHERE w.id = split_part(name, '/', 1)));
CREATE POLICY wb_workshop_files_del   ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'workshops' AND (select public.wb_can_write())
  AND EXISTS (SELECT 1 FROM public.wb_workshops w WHERE w.id = split_part(name, '/', 1)));

COMMIT;
