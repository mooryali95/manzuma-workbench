-- ═══════════════════════════════════════════════════════════════
-- v6_68_push.sql · إشعارات الدفع (Web Push)
--   wb_push_subscriptions: اشتراكات الأجهزة (صفوف المستخدم وحده)
--   wb_push_prefs: الأنواع وساعات الهدوء لكل مستخدم
--   wb_push_log: منع التكرار (للخادم وحده، بلا سياسات)
--   دوال *_for(uid, cid): توأما wb_can_see_council وwb_council_role لسياق الخادم
--   (auth.uid() فارغ مع مفتاح الخدمة)، وwb_push_audience لدالة push-send.
-- آمن للتكرار. جدولة المؤقت ليست هنا (تحتاج سر vault): docs/PUSH_SETUP.md
-- ═══════════════════════════════════════════════════════════════

-- تكليف بمعرّف صاحبه (v6_62)، احتياطاً
ALTER TABLE public.wb_decisions ADD COLUMN IF NOT EXISTS action_owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.wb_push_subscriptions (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint    text NOT NULL UNIQUE CHECK (endpoint LIKE 'https://%' AND length(endpoint) <= 1000),
  p256dh      text NOT NULL CHECK (length(p256dh) <= 200),
  auth        text NOT NULL CHECK (length(auth) <= 100),
  ua          text CHECK (ua IS NULL OR length(ua) <= 300),
  created_at  timestamptz NOT NULL DEFAULT now(),
  last_ok_at  timestamptz,
  fail_count  int NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS wb_push_subs_user ON public.wb_push_subscriptions(user_id);

CREATE TABLE IF NOT EXISTS public.wb_push_prefs (
  user_id     uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  types       jsonb NOT NULL DEFAULT '{}'::jsonb,
  quiet_start time NOT NULL DEFAULT '22:00',
  quiet_end   time NOT NULL DEFAULT '07:00',
  tz          text NOT NULL DEFAULT 'Asia/Riyadh' CHECK (length(tz) <= 64),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.wb_push_log (
  user_id  uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  key      text NOT NULL,
  sent_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);
CREATE INDEX IF NOT EXISTS wb_push_log_sent ON public.wb_push_log(sent_at);

ALTER TABLE public.wb_push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_push_prefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_push_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS wb_push_subs_own ON public.wb_push_subscriptions;
CREATE POLICY wb_push_subs_own ON public.wb_push_subscriptions FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS wb_push_prefs_own ON public.wb_push_prefs;
CREATE POLICY wb_push_prefs_own ON public.wb_push_prefs FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
-- wb_push_log: بلا سياسات، فلا يصله إلا مفتاح الخدمة
REVOKE ALL ON public.wb_push_log FROM anon, authenticated;
REVOKE ALL ON public.wb_push_subscriptions FROM anon;
REVOKE ALL ON public.wb_push_prefs FROM anon;

-- الاشتراك: الجهاز نفسه قد ينتقل بين حسابين (المتصفح يعيد p256dh نفسه)، فيُنقل للمستخدم الحالي
-- فقط إن طابقت المفاتيح أو كان الصف له أصلاً؛ وإلا لا يُمسّ (معرفة الرابط وحدها لا تكفي للاستيلاء عليه)
CREATE OR REPLACE FUNCTION public.wb_push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF coalesce(public.wb_current_role(), 'pending') = 'pending' THEN RAISE EXCEPTION 'account not active'; END IF;
  INSERT INTO wb_push_subscriptions(user_id, endpoint, p256dh, auth, ua)
  VALUES (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_ua, 300))
  ON CONFLICT (endpoint) DO UPDATE
    SET user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua, fail_count = 0
    WHERE wb_push_subscriptions.user_id = auth.uid()
       OR (wb_push_subscriptions.p256dh = excluded.p256dh AND wb_push_subscriptions.auth = excluded.auth);
END $$;

CREATE OR REPLACE FUNCTION public.wb_push_unsubscribe(p_endpoint text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM wb_push_subscriptions WHERE endpoint = p_endpoint AND user_id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.wb_push_subscribe(text, text, text, text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_push_unsubscribe(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_push_subscribe(text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_push_unsubscribe(text) TO authenticated;

-- ─── توأما الرؤية بمعرّف صريح (مطابقان لـ v6_62c مع auth.uid() → uid) ───
CREATE OR REPLACE FUNCTION public.wb_can_see_council_for(uid uuid, cid text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM wb_user_roles r WHERE r.user_id = uid AND r.role = 'owner')
      OR EXISTS (SELECT 1 FROM wb_user_roles r
                 WHERE r.user_id = uid AND r.all_councils AND r.role IS DISTINCT FROM 'pending')
      OR EXISTS (SELECT 1 FROM wb_council_access a JOIN wb_user_roles r ON r.user_id = a.user_id
                 WHERE a.user_id = uid AND a.council_id = cid AND r.role IS DISTINCT FROM 'pending');
$$;

CREATE OR REPLACE FUNCTION public.wb_council_role_for(uid uuid, cid text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  g text;
  has_rows boolean;
  all_c boolean;
  r text;
BEGIN
  SELECT role, coalesce(all_councils, false) INTO g, all_c FROM wb_user_roles WHERE user_id = uid;
  IF g IS NULL OR g = 'pending' THEN RETURN NULL; END IF;
  IF g = 'owner' THEN RETURN 'owner'; END IF;
  SELECT EXISTS (SELECT 1 FROM wb_council_access WHERE user_id = uid) INTO has_rows;
  IF NOT has_rows THEN
    RETURN CASE WHEN all_c THEN g ELSE NULL END;
  END IF;
  IF cid IS NULL THEN
    SELECT coalesce(a.role, g) INTO r FROM wb_council_access a WHERE a.user_id = uid
      ORDER BY public.wb_role_rank(coalesce(a.role, g)) DESC LIMIT 1;
  ELSE
    SELECT coalesce(a.role, g) INTO r FROM wb_council_access a
      WHERE a.user_id = uid AND a.council_id = cid;
    IF NOT FOUND THEN
      IF all_c THEN RETURN g; END IF;
      RETURN NULL;
    END IF;
  END IF;
  RETURN CASE WHEN public.wb_role_rank(r) < public.wb_role_rank(g) THEN r ELSE g END;
END $$;

-- جمهور الإشعارات: من له اشتراك واحد على الأقل، مع دوره في كل مجلس يراه
CREATE OR REPLACE FUNCTION public.wb_push_audience()
RETURNS TABLE(user_id uuid, role text, all_councils boolean, councils jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u.user_id, u.role, coalesce(u.all_councils, false),
         coalesce((SELECT jsonb_object_agg(c.id, public.wb_council_role_for(u.user_id, c.id))
                     FROM wb_councils c
                    WHERE public.wb_can_see_council_for(u.user_id, c.id)
                      AND public.wb_council_role_for(u.user_id, c.id) IS NOT NULL), '{}'::jsonb)
    FROM wb_user_roles u
   WHERE u.role IS DISTINCT FROM 'pending'
     AND EXISTS (SELECT 1 FROM wb_push_subscriptions s WHERE s.user_id = u.user_id);
$$;

-- الاحتفاظ بسجل منع التكرار: المفاتيح اليومية (فيها تاريخ اليوم) تُحذف بعد days،
-- ومفاتيح «مرة واحدة» (قرار ومقترح وتكليف وseed) تبقى keep_days لأن العنصر قد يظل معلّقاً طويلاً
DROP FUNCTION IF EXISTS public.wb_push_log_prune(int);
CREATE OR REPLACE FUNCTION public.wb_push_log_prune(days int DEFAULT 30, keep_days int DEFAULT 180)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  DELETE FROM wb_push_log
   WHERE (key ~ '^(action_due|task_critical_late|test):' AND sent_at < now() - make_interval(days => greatest(days, 1)))
      OR (key !~ '^(action_due|task_critical_late|test):' AND key <> 'seed'
          AND sent_at < now() - make_interval(days => greatest(keep_days, days, 1)));
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.wb_can_see_council_for(uuid, text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_council_role_for(uuid, text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_push_audience() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_push_log_prune(int, int) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wb_can_see_council_for(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wb_council_role_for(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wb_push_audience() TO service_role;
GRANT EXECUTE ON FUNCTION public.wb_push_log_prune(int, int) TO service_role;
