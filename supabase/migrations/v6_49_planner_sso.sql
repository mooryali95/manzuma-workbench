-- ═══════════════════════════════════════════════════════════════
-- v6.49 · الدخول الموحّد إلى المخطِّط
-- آمن للتكرار. يُشغَّل مرة واحدة في SQL Editor لمشروع طاولة العمل.
--
-- wb_sso_tickets: تذاكر دخول لمرة واحدة عمرها 60 ثانية تُصدرها الدالة
-- planner-sso. المفتاح بصمة SHA-256 للتذكرة لا التذكرة نفسها، وtoken_hash
-- يُمحى لحظة الاستبدال. لا قراءة ولا كتابة لأحد غير الدالة (service role).
-- ═══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.wb_sso_tickets (
  id          text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{64}$'),
  user_id     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  email       text NOT NULL,
  token_hash  text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz
);
CREATE INDEX IF NOT EXISTS idx_wb_sso_tickets_user ON public.wb_sso_tickets (user_id, created_at DESC);

ALTER TABLE public.wb_sso_tickets ENABLE ROW LEVEL SECURITY;
-- بلا سياسات عمداً: anon وauthenticated لا يرون شيئاً
REVOKE ALL ON public.wb_sso_tickets FROM anon, authenticated;

-- الاستبدال الذرّي: يحرق التذكرة ويعيد token_hash مرة واحدة فقط
CREATE OR REPLACE FUNCTION public.wb_sso_redeem(p_id text)
RETURNS TABLE (email text, token_hash text)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH hit AS (
    SELECT t.id, t.email, t.token_hash FROM public.wb_sso_tickets t
    WHERE t.id = p_id AND t.used_at IS NULL AND t.expires_at > now() AND t.token_hash <> ''
    FOR UPDATE
  ), burn AS (
    UPDATE public.wb_sso_tickets t SET used_at = now(), token_hash = ''
    FROM hit WHERE t.id = hit.id
    RETURNING t.id
  )
  SELECT hit.email, hit.token_hash FROM hit JOIN burn ON burn.id = hit.id;
$$;
REVOKE ALL ON FUNCTION public.wb_sso_redeem(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wb_sso_redeem(text) TO service_role;

-- للتحقق (يجب أن يكون صفراً لغير المنتهية بعد دقيقة):
-- SELECT count(*) FROM public.wb_sso_tickets WHERE used_at IS NULL AND expires_at > now();
