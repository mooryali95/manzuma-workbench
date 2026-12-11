-- v6_99: روابط الأعمال (S-2 «الموطن والروابط»)
-- لكل عمل موطن واحد (parent_id كما هو)، ويخدم أماكن أخرى بروابط لها أدوار:
--   founds «يؤسس لـ» · serves «يخدم» · shares «يشارك في» · depends «يعتمد على»
-- الهدف: مجلس أو محفظة أو مفهوم أو عمل آخر. المالية تبقى في الموطن وحده (لا تُحسب عبر الرابط).
-- الصلاحية: القراءة لمن يرى العمل ويرى مجلس الهدف؛ الكتابة لمن يكتب في مجلس العمل ويرى مجلس الهدف
-- (المستخدم يربط بما يراه فقط؛ المالك يرى كل المجالس).
-- آمن للتكرار.
BEGIN;

CREATE TABLE IF NOT EXISTS public.wb_item_links (
  id                text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  item_id           text NOT NULL,
  target_kind       text NOT NULL CHECK (target_kind IN ('council', 'portfolio', 'concept', 'item')),
  target_id         text NOT NULL,
  target_council_id text,
  role              text NOT NULL DEFAULT 'serves' CHECK (role IN ('founds', 'serves', 'shares', 'depends')),
  note              text,
  created_by        uuid DEFAULT auth.uid(),
  created_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  CHECK (NOT (target_kind = 'item' AND target_id = item_id))
);

CREATE UNIQUE INDEX IF NOT EXISTS wb_item_links_uniq
  ON public.wb_item_links (item_id, target_kind, target_id, role) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS wb_item_links_target ON public.wb_item_links (target_kind, target_id) WHERE deleted_at IS NULL;

ALTER TABLE public.wb_item_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_item_links FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_item_links TO authenticated;

DROP POLICY IF EXISTS wb_item_links_read ON public.wb_item_links;
DROP POLICY IF EXISTS wb_item_links_ins  ON public.wb_item_links;
DROP POLICY IF EXISTS wb_item_links_upd  ON public.wb_item_links;
DROP POLICY IF EXISTS wb_item_links_del  ON public.wb_item_links;

-- القراءة: العمل ظاهر (سياسة العناصر تُطبَّق داخل الاستعلام الفرعي) ومجلس الهدف ظاهر
CREATE POLICY wb_item_links_read ON public.wb_item_links FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.wb_items i WHERE i.id::text = wb_item_links.item_id)
    AND (target_council_id IS NULL OR (select public.wb_can_see_council(target_council_id))));
CREATE POLICY wb_item_links_ins ON public.wb_item_links FOR INSERT TO authenticated
  WITH CHECK ((select public.wb_can_write())
    AND EXISTS (SELECT 1 FROM public.wb_items i WHERE i.id::text = wb_item_links.item_id)
    AND (public.wb_item_council(item_id) IS NULL OR public.wb_council_can_write(public.wb_item_council(item_id)))
    AND (target_council_id IS NULL OR (select public.wb_can_see_council(target_council_id))));
CREATE POLICY wb_item_links_upd ON public.wb_item_links FOR UPDATE TO authenticated
  USING ((select public.wb_can_write())
    AND (public.wb_item_council(item_id) IS NULL OR public.wb_council_can_write(public.wb_item_council(item_id))))
  WITH CHECK ((select public.wb_can_write())
    AND (public.wb_item_council(item_id) IS NULL OR public.wb_council_can_write(public.wb_item_council(item_id)))
    AND (target_council_id IS NULL OR (select public.wb_can_see_council(target_council_id))));
CREATE POLICY wb_item_links_del ON public.wb_item_links FOR DELETE TO authenticated
  USING ((select public.wb_can_write())
    AND (public.wb_item_council(item_id) IS NULL OR public.wb_council_can_write(public.wb_item_council(item_id))));

COMMIT;
