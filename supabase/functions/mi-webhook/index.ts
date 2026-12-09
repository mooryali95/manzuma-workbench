// @ts-nocheck — المنطق في _shared/mi-core.js (يُختبر في node: tests/mi-core.test.mjs)
// ═══════════════════════════════════════════════════════════════
// mi-webhook · إشعار MI بأن اجتماعاً جاهز: POST { id, event: 'meeting.ready' }
// التوقيع: X-MI-Signature = HMAC-SHA256(الجسم الخام, MI_SITE_KEY) بالسداسي. يضيف الاجتماع «جديداً» فقط.
// النشر:   supabase functions deploy mi-webhook --no-verify-jwt   (MI ليس مستخدماً في اللوحة)
// ═══════════════════════════════════════════════════════════════
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { makeMiWebhook } from "../_shared/mi-core.js";

const env = (k: string) => Deno.env.get(k) || "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const hook = makeMiWebhook({ db, env, fetch });
Deno.serve((req: Request) => hook.handle(req));
