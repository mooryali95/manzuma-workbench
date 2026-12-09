// @ts-nocheck — يُنشر يدوياً أو من GitHub Actions؛ المنطق في _shared/mi-core.js (يُختبر في node: tests/mi-core.test.mjs)
// ═══════════════════════════════════════════════════════════════
// mi-proxy · وسيط اجتماعات MI للوحة (المالك وحده)
//   POST { op: 'sync'|'detail'|'import'|'state'|'audio'|'entities'|'check', ... }
// النشر:   supabase functions deploy mi-proxy --no-verify-jwt   (تلقائياً من deploy-functions.yml؛ الدالة تتحقق من المالك بنفسها)
// الأسرار: MI_SITE_KEY (إلزامي)، MI_BASE_URL (اختياري). لا يصلان إلى المتصفح.
// الخطوات: docs/MI_MEETINGS.md
// ═══════════════════════════════════════════════════════════════
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { withCors } from "../_shared/cors.js";
import { makeMiProxy } from "../_shared/mi-core.js";

const env = (k: string) => Deno.env.get(k) || "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

/* هوية المستدعي بمفتاحه هو؛ الدور من wb_current_role() */
async function userAuth(authorization: string) {
  const user = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
    auth: { persistSession: false }, global: { headers: { Authorization: authorization } },
  });
  const [{ data: u }, { data: role }] = await Promise.all([user.auth.getUser(), user.rpc("wb_current_role")]);
  return { user: u?.user || null, role };
}

const mi = makeMiProxy({ db, env, fetch, userAuth });
Deno.serve(withCors((req: Request) => mi.handle(req)));
