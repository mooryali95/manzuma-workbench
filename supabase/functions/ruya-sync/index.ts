// @ts-nocheck — يُنشر من GitHub Actions (deploy-functions.yml)؛ فُحصت أنواعه قبل الدمج
// ═══════════════════════════════════════════════════════════════
// ruya-sync (المرحلة 2) · قراءة الأرقام المالية من «رؤية» إلى الحوكمة
//
// اتجاه واحد وقراءة فقط: تطلب من دالة «رؤية» finance-feed (عقد التكامل v1، توقيع HMAC-SHA256)
// وتكتب في wb_fin_snapshot و wb_fin_history و wb_ruya_sync_log بمفتاح الخدمة. لا كتابة في «رؤية».
// الهوية من الحوكمة: «رؤية» تحفظ معرّفاتنا فقط، ونحن نحفظ ruya_project_id في wb_finance_links.
//
// POST /functions/v1/ruya-sync
//   { "mode": "cron" }     المؤقت كل 15 دقيقة (ترويسة x-cron-secret = wb_ruya_sync_secret())
//   { "mode": "now" }      المالك: «حدّث الآن»
//   { "mode": "catalog" }  المالك: شركات ومشاريع «رؤية» + اقتراحات الربط (تُحفظ «اقتراحاً»)
//   { "mode": "check" }    المالك: آخر سجل، وهل السر موضوع
//
// النشر:   supabase functions deploy ruya-sync --no-verify-jwt
// الأسرار: RUYA_FEED_SECRET (إلزامي، ≥ 32 بايت، مطابق لسر «رؤية»)، RUYA_FEED_URL (اختياري).
// الخطوات: docs/RUYA_LINK_SETUP.md
// المنطق كله في _shared/ruya-sync-core.js (يُختبر في node: tests/ruya-sync.test.mjs)؛ هنا الحقن فقط.
// الفشل يرد 502 (والمتطلبات الناقصة 503) ويُسجَّل في wb_ruya_sync_log، والكتالوج أيضاً.
// ═══════════════════════════════════════════════════════════════

import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { withCors } from "../_shared/cors.js";
import { makeRuyaSync } from "../_shared/ruya-sync-core.js";

const CORS_OPTS = { allowHeaders: "authorization, x-client-info, apikey, content-type, x-cron-secret" };
const env = (k: string) => Deno.env.get(k) || "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

/* هوية المستدعي (المالك) بمفتاحه هو، لا بمفتاح الخدمة */
async function userAuth(authorization: string) {
  const user = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
    auth: { persistSession: false }, global: { headers: { Authorization: authorization } },
  });
  const [{ data: u }, { data: admin }] = await Promise.all([user.auth.getUser(), user.rpc("wb_is_admin")]);
  return { user: u?.user || null, admin };
}

const ruya = makeRuyaSync({ db, env, fetch, userAuth });
Deno.serve(withCors((req: Request) => ruya.handle(req), CORS_OPTS));
