// ═══════════════════════════════════════════════════════════════
// card (v6.118) · رابط صاحب البطاقة: افتح، أرسل. ملف واحد بلا استيراد، يُلصق في لوحة Supabase كما هو.
//
// POST /functions/v1/card
//   { "action": "open", "token": "<64 hex>" }
//   { "action": "send", "token": "…", "key": "<uuid>", "cards": [ … ] }
//   { "action": "send", "token": "…", "wrong": true }          ← «لست فلان؟»
// الرد: { ok, … } أو { ok:false, code, error } بنص عربي يُعرض كما هو.
// code: link · rate · contact · long · stale · invalid · off · server
//
// كل قاعدة (الحقول الخارجة، والملكية، والحد، ومنع التكرار) في القاعدة: wb_card_open وwb_card_send (v6_118).
// هذه الدالة تحمل الطلب فقط، ولا تسجّل الرمز ولا النص.
// النشر: supabase functions deploy card --no-verify-jwt   (ومن اللوحة: أطفئ Verify JWT)
// ═══════════════════════════════════════════════════════════════

/* نسخة حرفية من _shared/cors.js (اختبار tests/card-function.test.mjs يقارن السلوك) */
const ORIGINS = ["https://dash.manzoma.sa", "https://manzuma-workbench.pages.dev"];
const PREVIEW = /^https:\/\/[a-z0-9-]+\.manzuma-workbench\.pages\.dev$/;
const LOCAL = /^http:\/\/localhost(:\d{1,5})?$/;
const MAX_BYTES = 64 * 1024;
const TOKEN = /^[0-9a-f]{64}$/;
const LINK = { ok: false, code: "link", error: "هذا الرابط لم يعد يعمل. اطلب رابطاً جديداً من المكتب." };
const STATUS: Record<string, number> = { link: 404, rate: 429, off: 503, server: 502 };

export async function handle(req: Request, env: { url: string; key: string }, call: typeof fetch = fetch): Promise<Response> {
  const origin = req.headers.get("Origin") || "";
  const headers: Record<string, string> = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Vary": "Origin",
    "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
  if (ORIGINS.includes(origin) || PREVIEW.test(origin) || LOCAL.test(origin)) headers["Access-Control-Allow-Origin"] = origin;
  const reply = (b: Record<string, unknown>) => new Response(JSON.stringify(b), { status: b.ok ? 200 : STATUS[String(b.code)] || 422, headers });
  const fail = (code: string, error: string) => reply({ ok: false, code, error });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return new Response(JSON.stringify({ ok: false, code: "invalid", error: "طلب غير صالح" }), { status: 405, headers });
  if (Number(req.headers.get("Content-Length") || 0) > MAX_BYTES) return fail("long", "النص طويل. اختصره ثم أعد الإرسال.");
  let b: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > MAX_BYTES) return fail("long", "النص طويل. اختصره ثم أعد الإرسال.");
    b = JSON.parse(raw);
    if (!b || typeof b !== "object" || Array.isArray(b)) throw 0;
  } catch { return fail("invalid", "تعذّرت قراءة الطلب. حدّث الصفحة ثم أعد."); }

  const { action, token, ...rest } = b;
  if (typeof token !== "string" || !TOKEN.test(token)) return reply(LINK);
  if (action !== "open" && action !== "send") return fail("invalid", "طلب غير صالح");
  try {
    const res = await call(`${env.url}/rest/v1/rpc/wb_card_${action}`, { method: "POST",
      headers: { "Content-Type": "application/json", apikey: env.key, Authorization: `Bearer ${env.key}` },
      body: JSON.stringify(action === "open" ? { p_token: token } : { p_token: token, p: rest }) });
    if (res.status === 404) return fail("off", "الصفحة لم تُفعَّل بعد. جرّب لاحقاً.");
    if (!res.ok) { console.error("card", action, res.status); return fail("server", "تعذّر الوصول الآن. ما كتبته محفوظ في جوالك، أعد بعد قليل."); }
    return reply(await res.json());
  } catch { console.error("card", action, "network"); return fail("server", "تعذّر الوصول الآن. ما كتبته محفوظ في جوالك، أعد بعد قليل."); }
}

const D = (globalThis as { Deno?: { serve: (h: (r: Request) => Promise<Response>) => unknown; env: { get: (k: string) => string | undefined } } }).Deno;
if (D) D.serve((r) => handle(r, { url: D.env.get("SUPABASE_URL")!, key: D.env.get("SUPABASE_SERVICE_ROLE_KEY")! }));
