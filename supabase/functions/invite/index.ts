// ═══════════════════════════════════════════════════════════════
// invite (v6.62) · دعوة عضو بالبريد من الخادم (S-04)
//
// POST /functions/v1/invite   (ترويسة Authorization: Bearer <رمز دخول المالك>)
//   { "email": "x@y.sa", "role": "editor|contributor|viewer", "redirectTo": "https://…/" }
// الرد: { ok: true } أو { ok: true, existing: true } أو { ok: false, error }
//
// قبل v6.62 كان المتصفح يُنشئ الحساب بـ signInWithOtp({shouldCreateUser:true})، وهذا
// يتطلب بقاء «Enable signups» مفعّلاً لأي أحد. الآن الإنشاء هنا وحده بمفتاح الخدمة،
// بعد التحقق أن المتصل مالك (wb_current_role)، فيمكن تعطيل التسجيل العام.
// صف الدعوة (wb_invites) يحفظه المتصفح قبلها عبر wb_invite_save، ومُشغِّل الحساب الجديد
// يطبّقه؛ وهنا نضمن الدور المطلوب إن بقي الحساب «بانتظار التفعيل».
//
// النشر:  supabase functions deploy invite --no-verify-jwt   (التحقق من الرمز داخل الدالة)
// الأسرار: SUPABASE_URL و SUPABASE_ANON_KEY و SUPABASE_SERVICE_ROLE_KEY متاحة تلقائياً.
// ═══════════════════════════════════════════════════════════════

import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { withCors, corsOriginAllowed } from "../_shared/cors.js";
import { parseInvite, safeRedirect } from "../_shared/roles.js";

const CORS_OPTS = { allowHeaders: "authorization, x-client-info, apikey, content-type" };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
const env = (k: string) => Deno.env.get(k) || "";

/* المتصل مالك؟ نسأل wb_current_role() برمزه هو (لا بمفتاح الخدمة) فتُطبَّق قاعدة الدور نفسها */
async function isOwner(jwt: string) {
  const asUser = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data: u } = await asUser.auth.getUser(jwt);
  if (!u?.user) return null;
  const { data: role, error } = await asUser.rpc("wb_current_role");
  return !error && role === "owner" ? u.user : null;
}

Deno.serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null);
  if (req.method !== "POST") return json({ ok: false, error: "POST فقط" }, 405);

  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ ok: false, error: "سجّل الدخول أولاً" }, 401);
  const me = await isOwner(jwt);
  if (!me) return json({ ok: false, error: "الدعوة للمالك فقط" }, 403);

  let body: { email?: string; role?: string; redirectTo?: string } = {};
  try { body = await req.json(); } catch { /* فارغ */ }
  const inv = parseInvite(body);
  if ("error" in inv) return json({ ok: false, error: inv.error }, 400);
  const redirectTo = safeRedirect(body.redirectTo, (o: string) => corsOriginAllowed(o)) || undefined;

  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const { data, error } = await admin.auth.admin.inviteUserByEmail(inv.email, { redirectTo });
  if (error) {
    /* للبريد حساب قائم: wb_invite_save طبّق الصلاحيات عليه، ويدخل برابط الدخول العادي */
    if (/already|registered|exists/i.test(error.message)) return json({ ok: true, existing: true });
    console.error("invite", error.message);
    return json({ ok: false, error: "تعذّر إرسال الدعوة، حاول لاحقاً" }, 502);
  }
  const uid = data?.user?.id;
  if (uid) {
    /* لا نخفض ولا نغيّر دوراً مُنح فعلاً (مُشغِّل الدعوة قد طبّقه)؛ نرفع فقط من «بانتظار التفعيل» أو الغياب */
    const { data: cur } = await admin.from("wb_user_roles").select("role").eq("user_id", uid).maybeSingle();
    if (!cur) {
      await admin.from("wb_user_roles").insert({ user_id: uid, email: inv.email, role: inv.role });
    } else if (cur.role === "pending") {
      await admin.from("wb_user_roles").update({ role: inv.role, email: inv.email }).eq("user_id", uid);
    }
  }
  return json({ ok: true });
}, CORS_OPTS));
