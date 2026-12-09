-- للمنظومة (urdgaplsjirwqovpncbn) — ليس لـ«رؤية»
-- ═══════════════════════════════════════════════════════════════
-- v6_97 — اجتماعات MI (تصور MI-Manzoma-Meetings-Spec-v1)
--   wb_mi_meetings: الوارد من MI ومستورده، للمالك وحده (RLS بـ wb_current_role() = 'owner').
--     state: new | imported | ignored. «جديد» يحفظ عنصر القائمة المختصر (يُقرأ دون اتصال)،
--     و«مستورد» يحفظ الملخص والنص والقرارات والتكليفات كاملة (يبقى ولو حُذف من MI). الصوت يبقى عند MI.
--     entity_key: معرّف الكيان (wb_orgs.id) أو 'general'. council_id/portfolio_id/item_id: ربط اختياري.
--     applied: ما اعتُمد من المقترحات {d:{<i>:<decision_id>}, a:{<i>:<task_id>}} (يبقى عند الإرجاع إلى «جديد»).
--     ack_pending: حالة لم تُبلَّغ لـ MI بعد (تُعاد عند المزامنة التالية).
--   الكتابة الأساسية من دالة mi-proxy بمفتاح الخدمة؛ والمالك يحدّث applied والربط مباشرة.
-- التراجع: DROP TABLE IF EXISTS public.wb_mi_meetings;
-- ═══════════════════════════════════════════════════════════════
BEGIN;

CREATE TABLE IF NOT EXISTS public.wb_mi_meetings (
  id               text PRIMARY KEY,                 -- معرّف MI
  title            text NOT NULL DEFAULT '',
  started_at       timestamptz,
  duration_min     integer,
  provider         text,
  source           text,
  has_summary      boolean NOT NULL DEFAULT false,
  tag              text,
  suggested_entity jsonb,                            -- {key, confidence, reason}
  summary_preview  text,
  state            text NOT NULL DEFAULT 'new' CHECK (state IN ('new', 'imported', 'ignored')),
  entity_key       text,
  council_id       text,
  portfolio_id     text,
  item_id          text,
  summary          text,
  transcript       text,
  decisions        jsonb NOT NULL DEFAULT '[]'::jsonb,
  actions          jsonb NOT NULL DEFAULT '[]'::jsonb,
  participants     jsonb NOT NULL DEFAULT '[]'::jsonb,
  applied          jsonb NOT NULL DEFAULT '{}'::jsonb,
  ack_pending      text CHECK (ack_pending IS NULL OR ack_pending IN ('new', 'imported', 'ignored')),
  imported_by      text,
  imported_at      timestamptz,
  ignored_at       timestamptz,
  deleted_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wb_mi_meetings_state_idx  ON public.wb_mi_meetings(state, started_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS wb_mi_meetings_entity_idx ON public.wb_mi_meetings(entity_key) WHERE state = 'imported';

ALTER TABLE public.wb_mi_meetings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_mi_meetings_owner ON public.wb_mi_meetings;
CREATE POLICY wb_mi_meetings_owner ON public.wb_mi_meetings FOR ALL TO authenticated
  USING ((select public.wb_current_role()) = 'owner') WITH CHECK ((select public.wb_current_role()) = 'owner');
REVOKE ALL ON public.wb_mi_meetings FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_mi_meetings TO authenticated;

COMMIT;
