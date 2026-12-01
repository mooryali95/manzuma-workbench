// ═══════════════════════════════════════════════════════════════
// invite (v6.62) · دعوة عضو بالبريد من الخادم (S-04)
//
// POST /functions/v1/invite   (ترويسة Authorization: Bearer <رمز دخول المالك>)
//   { "email": "x@y.sa", "role": "editor|contributor|viewer", "redirectTo": "https://…/" }
// الرد: { ok: true } أو { ok: true, existing: true, emailed } أو { ok: false, error }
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
/* v6.62: أُرسلت الدعوة لكن تعذّر حفظ الدور/النطاق — لا نُخبر المالك بنجاح زائف */
const roleFail = (msg: string) => {
  console.error("invite role", msg);
  return json({ ok: false, error: "أُرسل البريد لكن تعذّر حفظ دور العضو أو نطاقه؛ راجعه في نافذة الصلاحيات" }, 502);
};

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
    /* v6.62: للبريد حساب قائم: wb_invite_save طبّق الصلاحيات عليه؛ نرسل له رابط دخول عادياً
       (كما كان يفعل المسار القديم)، ونعيد existing ليُخبر المالك بذلك بدقة */
    if (/already|registered|exists/i.test(error.message)) {
      const anon = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { auth: { persistSession: false } });
      const { error: e2 } = await anon.auth.signInWithOtp({
        email: inv.email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
      });
      if (e2) console.error("invite login-link", e2.message);
      return json({ ok: true, existing: true, emailed: !e2 });
    }
    console.error("invite", error.message);
    return json({ ok: false, error: "تعذّر إرسال الدعوة، حاول لاحقاً" }, 502);
  }
  const uid = data?.user?.id;
  if (uid) {
    /* لا نخفض ولا نغيّر دوراً مُنح فعلاً (مُشغِّل الدعوة قد طبّقه)؛ نرفع فقط من «بانتظار التفعيل» أو الغياب */
    const { data: cur, error: eRead } = await admin.from("wb_user_roles").select("role").eq("user_id", uid).maybeSingle();
    if (eRead) return roleFail(eRead.message);
    if (!cur || cur.role === "pending") {
      /* v6.62: النطاق من صف الدعوة المحفوظ: منحة فارغة = كل المجالس (عقد wb_apply_grants) */
      const { data: invRow } = await admin.from("wb_invites").select("grants, views")
        .eq("email", inv.email).maybeSingle();
      const grants: { council_id?: string; role?: string }[] = Array.isArray(invRow?.grants) ? invRow.grants : [];
      const patch: Record<string, unknown> = { role: inv.role, email: inv.email, all_councils: grants.length === 0 };
      if (invRow && "views" in invRow) patch.allowed_views = invRow.views ?? null;
      const write = (p: Record<string, unknown>) => cur
        ? admin.from("wb_user_roles").update(p).eq("user_id", uid)
        : admin.from("wb_user_roles").insert({ user_id: uid, ...p });
      let { error: eW } = await write(patch);
      if (eW && /all_councils/.test(eW.message)) {   /* قبل v6_62c: العمود غير موجود والغياب = كل المجالس */
        delete patch.all_councils;
        ({ error: eW } = await write(patch));
      }
      if (eW) return roleFail(eW.message);
      if (grants.length) {
        const rows = grants.filter(g => g?.council_id)
          .map(g => ({ user_id: uid, council_id: g.council_id, role: g.role || null }));
        const { error: eG } = await admin.from("wb_council_access").upsert(rows, { onConflict: "user_id,council_id" });
        if (eG) return roleFail(eG.message);
      }
    }
  }
  return json({ ok: true });
}, CORS_OPTS));
