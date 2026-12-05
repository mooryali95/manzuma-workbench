-- ═══════════════════════════════════════════════════════════════
-- check-caps-parity.sql · مركز الصلاحيات، المرحلة 1b (v6_79)
-- يقارن wb_has_cap_for (الظل) بالدوال القائمة لكل مستخدم × مجلس، ولكل مستخدم × عمل، ويعيد الفروقات فقط.
-- النتيجة الفارغة = تكافؤ تام. يُشغَّل بصلاحية service_role أو postgres (محرر SQL في Supabase)،
-- بعد: SELECT * FROM wb_caps_backfill(true);  (من جلسة المالك)
-- قراءة فقط: لا يكتب شيئاً.
--   read          ↔ wb_can_see_council_for
--   propose       ↔ wb_council_role_for ∈ (owner, editor, contributor)
--   write/delete/decide ↔ wb_council_role_for ∈ (owner, editor)   (wb_council_can_write)
--   finance.read  ↔ wb_has_finance_for AND wb_can_see_council_for  (سياسة wb_item_finance)
-- ═══════════════════════════════════════════════════════════════
WITH users AS (
  SELECT user_id AS uid, role FROM public.wb_user_roles
),
caps(cap) AS (VALUES ('read'), ('propose'), ('write'), ('delete'), ('decide'), ('finance.read')),
legacy AS (
  SELECT u.uid, u.role, c.id AS council_id, k.cap,
         CASE k.cap
           WHEN 'read'         THEN public.wb_can_see_council_for(u.uid, c.id)
           WHEN 'propose'      THEN coalesce(public.wb_council_role_for(u.uid, c.id) IN ('owner', 'editor', 'contributor'), false)
           WHEN 'finance.read' THEN public.wb_has_finance_for(u.uid) AND public.wb_can_see_council_for(u.uid, c.id)
           ELSE coalesce(public.wb_council_role_for(u.uid, c.id) IN ('owner', 'editor'), false)
         END AS old_v
  FROM users u CROSS JOIN public.wb_councils c CROSS JOIN caps k
),
councils AS (
  SELECT 'council'::text AS scope_type, l.council_id AS scope_id, l.uid, l.role, l.cap, l.old_v,
         public.wb_has_cap_for(l.uid, 'council', l.council_id, l.cap) AS new_v
  FROM legacy l
),
projects AS (
  SELECT 'project'::text, i.id::text, l.uid, l.role, l.cap, l.old_v,
         public.wb_has_cap_for(l.uid, 'project', i.id::text, l.cap)
  FROM public.wb_items i
  JOIN legacy l ON l.council_id = public.wb_item_council(i.id::text)
)
SELECT x.uid AS user_id, r.email, x.role, x.scope_type, x.scope_id, x.cap,
       x.old_v AS legacy, x.new_v AS caps_shadow
FROM (SELECT * FROM councils UNION ALL SELECT * FROM projects) x
LEFT JOIN public.wb_user_roles r ON r.user_id = x.uid
WHERE x.old_v IS DISTINCT FROM x.new_v
ORDER BY r.email, x.scope_type, x.scope_id, x.cap;
