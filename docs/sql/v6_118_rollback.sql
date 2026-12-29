-- تراجع v6_118. يحذف التحديثات والأسماء غير المؤكدة والروابط. المقاعد والأفراد والبوابات المؤكدة تبقى كما هي.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TRIGGER IF EXISTS trg_wb_phases_done_on ON public.wb_project_phases;
DROP FUNCTION IF EXISTS public.wb_phase_done_on(), public.wb_card_undo(jsonb), public.wb_card_members(text, jsonb), public.wb_card_return(text, text, text), public.wb_card_dates(text, jsonb, text, text), public.wb_card_review(text, text, text),
  public.wb_card_office_send(text, text, uuid, jsonb), public.wb_card_gate(text), public.wb_card_link(text, text, date), public.wb_card_links_state(), public.wb_card_send(text, jsonb), public.wb_card_open(text),
  public.wb_card_page(public.wb_card_links), public.wb_card_hit(text, public.wb_card_links), public.wb_card_view(text), public.wb_card_count(public.wb_card_reqs), public.wb_card_seats(text), public.wb_card_write(text, text, text, jsonb, uuid), public.wb_card_text(text, int, text), public.wb_card_person_used(text, text), public.wb_card_heal();
DROP TABLE IF EXISTS public.wb_card_entries, public.wb_card_updates, public.wb_card_reqs, public.wb_card_people, public.wb_card_links;
DROP FUNCTION IF EXISTS public.wb_card_can(text, boolean), public.wb_card_req_lock();
DROP INDEX IF EXISTS public.wb_items_one_brand_card;
ALTER TABLE public.wb_items DROP COLUMN IF EXISTS card_type;
ALTER TABLE public.wb_project_phases DROP COLUMN IF EXISTS weight, DROP COLUMN IF EXISTS done_on, DROP COLUMN IF EXISTS reported_on;
NOTIFY pgrst, 'reload schema';
COMMIT;
