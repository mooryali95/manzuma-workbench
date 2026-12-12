// @ts-nocheck — يُنشر من GitHub Actions؛ المنطق في _shared/workshop-analyze-core.js (يُختبر في node: tests/workshop-analyze-core.test.mjs)
// ═══════════════════════════════════════════════════════════════
// workshop-analyze (W2) · التحليل التلقائي لمحضر الورشة إلى بطاقات مقترحة
//   POST { workshop_id } | { text } · GET أو POST { probe:true } ← { enabled }
// النشر:   supabase functions deploy workshop-analyze --no-verify-jwt   (تلقائياً من deploy-functions.yml؛ الدالة تتحقق من الجلسة وحق الكتابة بنفسها)
// الأسرار: ANTHROPIC_API_KEY (بلاه يُخفى زر «حلّل»). الخطوات: docs/WORKSHOPS.md
// ═══════════════════════════════════════════════════════════════
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import Anthropic from "npm:@anthropic-ai/sdk";
import { withCors } from "../_shared/cors.js";
import { makeWorkshopAnalyze } from "../_shared/workshop-analyze-core.js";

const env = (k: string) => Deno.env.get(k) || "";
/* النموذج نفسه المستعمل في capture */
const MODEL = "claude-opus-5-5";

/* عميل بمفتاح المستدعي: القراءة تحت RLS والصلاحيات من دوال wb_* */
const userClient = (authorization: string) => createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
  auth: { persistSession: false }, global: { headers: { Authorization: authorization } },
});

const app = makeWorkshopAnalyze({ env, userClient, model: MODEL, makeAnthropic: (apiKey: string) => new Anthropic({ apiKey }) });
Deno.serve(withCors((req: Request) => app.handle(req), { methods: "GET, POST, OPTIONS" }));
