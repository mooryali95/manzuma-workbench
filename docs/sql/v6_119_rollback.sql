-- تراجع v6_119 (قبل تراجع v6_118 إن أُريد). يعيد دوال v6_118 كما كانت ويحذف الأعمدة التسعة.
-- ما كُتب يبقى نصاً: الوقت والمكان والوثائق والقرار و«ممن». وتضيع جهة العضو، ورأس البطاقة، واليوم المقترح، و«أكّده المكتب».
-- الأيام المؤكدة ومواعيد البوابات لا تتغير. وإعادة v6_119 بعده تعمل.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = public, extensions;
DO $$ BEGIN
  IF to_regprocedure('public.wb_card_write_118(text,text,text,jsonb,uuid)') IS NULL OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'wb_card_entries' AND column_name = 'org') THEN
    RAISE EXCEPTION 'v6_119 غير مطبّق، فلا شيء للتراجع عنه';
  END IF;
END $$;
DROP TRIGGER IF EXISTS trg_wb_card_declined ON public.wb_card_entries;
DROP FUNCTION IF EXISTS public.wb_card_declined(), public.wb_card_decide(jsonb, text), public.wb_card_edit(text, jsonb, jsonb), public.wb_card_head(text, jsonb, jsonb, boolean), public.wb_card_gate_calc(text, text),
  public.wb_card_write(text, text, text, jsonb, uuid), public.wb_card_view(text), public.wb_card_dates(text, jsonb, text, text), public.wb_card_undo(jsonb),
  public.wb_card_members(text, jsonb), public.wb_card_return(text, text, text, jsonb), public.wb_card_return(text, text, text);
ALTER FUNCTION public.wb_card_write_118(text, text, text, jsonb, uuid) RENAME TO wb_card_write;
ALTER FUNCTION public.wb_card_view_118(text) RENAME TO wb_card_view;
ALTER FUNCTION public.wb_card_dates_118(text, jsonb, text, text) RENAME TO wb_card_dates;
ALTER FUNCTION public.wb_card_undo_118(jsonb) RENAME TO wb_card_undo;
ALTER FUNCTION public.wb_card_members_118(text, jsonb) RENAME TO wb_card_members;
ALTER FUNCTION public.wb_card_return_118(text, text, text) RENAME TO wb_card_return;
REVOKE ALL ON FUNCTION public.wb_card_write(text, text, text, jsonb, uuid), public.wb_card_view(text), public.wb_card_dates(text, jsonb, text, text), public.wb_card_undo(jsonb), public.wb_card_members(text, jsonb), public.wb_card_return(text, text, text) FROM public, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.wb_card_dates(text, jsonb, text, text), public.wb_card_undo(jsonb), public.wb_card_members(text, jsonb), public.wb_card_return(text, text, text) TO authenticated;

-- «الوقت والمكان» و«الوثائق»: ما لم يُكتب فيه شيء يُحذف، والباقي مطلوب نصّي بما كُتب
ALTER TABLE public.wb_card_reqs DISABLE TRIGGER trg_wb_card_req_lock;
DELETE FROM wb_card_reqs r WHERE (r.id LIKE 'c119-place-%' OR r.id LIKE 'c119-docs-%') AND r.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM wb_card_entries e WHERE e.req_id = r.id);
UPDATE wb_card_entries e SET value_text = nullif(left(concat_ws(' · ', e.time_text, e.value_text, e.value_on::text), 500), ''), value_on = NULL
  FROM wb_card_reqs r WHERE r.id = e.req_id AND r.kind IN ('place', 'docs');
UPDATE wb_card_reqs SET kind = 'text' WHERE kind IN ('place', 'docs');
ALTER TABLE public.wb_card_reqs ENABLE TRIGGER trg_wb_card_req_lock;
-- القرار: كلمته ثم يومه ثم ملاحظته
UPDATE wb_card_entries SET value_text = left(concat_ws(' · ', CASE choice WHEN 'accepted' THEN 'اعتُمد' WHEN 'declined' THEN 'لم يُعتمد' ELSE 'لم يُقرَّر بعد' END, value_on::text, value_text), 500), value_on = NULL WHERE choice IS NOT NULL;
UPDATE wb_card_entries SET stage = 'named' WHERE stage = 'declined';
UPDATE wb_card_updates SET blocker = left(concat_ws(' · ', blocker, blocker_from), 300) WHERE blocker IS NOT NULL AND blocker_from IS NOT NULL;

ALTER TABLE public.wb_card_reqs DROP CONSTRAINT wb_card_reqs_kind_check, ADD CONSTRAINT wb_card_reqs_kind_check CHECK (kind IN ('members', 'dates', 'date', 'list', 'text', 'decision', 'tick'));
ALTER TABLE public.wb_card_entries DROP CONSTRAINT wb_card_entries_stage_check, ADD CONSTRAINT wb_card_entries_stage_check CHECK (stage IN ('named', 'approached', 'agreed'));
ALTER TABLE public.wb_card_entries DROP CONSTRAINT IF EXISTS wb_card_entries_119_chk, DROP COLUMN org, DROP COLUMN time_text, DROP COLUMN choice, DROP COLUMN offer_seen, DROP COLUMN ok_at;
ALTER TABLE public.wb_card_updates DROP CONSTRAINT IF EXISTS wb_card_updates_from_chk, DROP COLUMN blocker_from;
ALTER TABLE public.wb_card_reqs DROP CONSTRAINT IF EXISTS wb_card_reqs_offer_chk, DROP COLUMN offer_on;
ALTER TABLE public.wb_items DROP CONSTRAINT IF EXISTS wb_items_card_partner_chk, DROP COLUMN card_partner, DROP COLUMN card_return_on;
-- ذاكرة مواعيد البوابات تبقى مغلقة لا يقرؤها أحد: فيها الموعد الأصلي للخطة، وبلاها لا يُعرف بعد إعادة v6_119. للحذف نهائياً:
-- DROP TABLE public.wb_card_gate_memo;
NOTIFY pgrst, 'reload schema';
COMMIT;
