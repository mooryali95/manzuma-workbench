// @ts-nocheck — يستورد وحدة JS مشتركة؛ منطقها مختبر في node (tests/sso-model.test.mjs)
// ═══════════════════════════════════════════════════════════════
// planner-sso (v6.49) · دخول موحّد من اللوحة إلى المخطِّط
//
// اللوحة والمخطِّط على قاعدتين ونطاقين مختلفين، فلا كوكيز مشتركة. بدلها
// تذكرة عشوائية لمرة واحدة عمرها 60 ثانية:
//
//   { "action": "issue" }            ← من اللوحة بجلسة عضو (Authorization)
//       نتحقق من جلسته وبريده المؤكَّد، ثم من حسابه **المعتمد** في المخطِّط
//       (planner_profiles + auth.users هناك)، ونولّد بمفتاح خدمة المخطِّط
//       رابط دخول (generateLink: لا بريد يُرسَل، ولا حساب يُنشأ لأننا تحققنا
//       من وجوده). نحفظ token_hash مقابل **بصمة** التذكرة في wb_sso_tickets،
//       ونعيد التذكرة وحدها.
//   { "action": "redeem", "ticket" } ← من المخطِّط بلا جلسة
//       تحديث ذرّي واحد يحرق التذكرة إن كانت سارية ولم تُستعمل، ويعيد
//       token_hash فيبدّله المخطِّط بجلسته (verifyOtp type=magiclink).
//
// لا يمرّ في الرابط رمز جلسة ولا token_hash؛ التذكرة في جزء # فلا تصل خادماً
// ولا تُسجَّل، ويمسحها المخطِّط من العنوان قبل استبدالها.
//
// النشر:   supabase functions deploy planner-sso --no-verify-jwt (آلياً من GitHub)
// الأسرار: PLANNER_SERVICE_KEY (موجود لـplanner-sync)، PLANNER_URL (اختياري).
// الترحيل: supabase/migrations/v6_49_planner_sso.sql
// ═══════════════════════════════════════════════════════════════

import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import {
  TICKET_TTL_S, ISSUE_PER_MIN, originAllowed, validTicket, newTicket, ticketId, plannerAccountState,
} from "../_shared/sso-model.js";

const env = (k: string) => Deno.env.get(k) || "";
const PLANNER_URL = env("PLANNER_URL") || "https://eormhcupwgwpllhrfxxg.supabase.co";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const plannerKey = env("PLANNER_SERVICE_KEY");
const planner = plannerKey ? createClient(PLANNER_URL, plannerKey, { auth: { persistSession: false } }) : null;

/* CORS مقيّد بالأصل: اللوحة تُصدِر والمخطِّط يستبدل، ولا أحد غيرهما */
function cors(origin: string) {
  const ok = originAllowed(origin, "issue") || originAllowed(origin, "redeem");
  return {
    ...(ok ? { "Access-Control-Allow-Origin": origin } : {}),
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
  };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin") || "";
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json; charset=utf-8" } });

  if (req.method === "OPTIONS") return json({ ok: true });
  if (req.method !== "POST") return json({ ok: false, error: "POST فقط" }, 405);

  let body: any = {};
  try { body = await req.json(); } catch { /* فارغ */ }
  const action = String(body?.action || "");
  if (!["issue", "redeem"].includes(action)) return json({ ok: false, error: "طلب غير صالح" }, 400);
  if (!originAllowed(origin, action)) return json({ ok: false, error: "أصل غير مسموح" }, 403);

  try {
    return action === "issue" ? await issue(req, json) : await redeem(body, json);
  } catch (e) {
    console.error("planner-sso", action, e?.message || e);
    return json({ ok: false, error: "تعذّر الدخول الموحّد" }, 500);
  }
});

async function issue(req: Request, json: Function) {
  if (!planner) return json({ ok: false, reason: "not-configured" });

  /* 1) عضو في اللوحة بجلسة صالحة وبريد مؤكَّد */
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return json({ ok: false, error: "غير مصرّح" }, 401);
  const user = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
    auth: { persistSession: false }, global: { headers: { Authorization: auth } },
  });
  const [{ data: u }, { data: canRead }] = await Promise.all([user.auth.getUser(), user.rpc("wb_can_read")]);
  const me = u?.user;
  if (!me || !canRead || !me.email || !me.email_confirmed_at) return json({ ok: false, error: "غير مصرّح" }, 401);
  const email = String(me.email).toLowerCase();

  /* 2) حدّ المعدّل، وتنظيف المنتهي */
  const since = new Date(Date.now() - 60_000).toISOString();
  const { count } = await db.from("wb_sso_tickets").select("id", { count: "exact", head: true })
    .eq("user_id", me.id).gte("created_at", since);
  if ((count || 0) >= ISSUE_PER_MIN) return json({ ok: false, reason: "rate" }, 429);
  await db.from("wb_sso_tickets").delete().lt("expires_at", new Date(Date.now() - 86_400_000).toISOString());

  /* 3) حسابه المعتمد في المخطِّط — لا ننشئ حساباً ولا نتجاوز اعتماده */
  const { data: prof } = await planner.from("planner_profiles").select("id,status")
    .ilike("email", email.replace(/[%_\\]/g, "\\$&")).limit(1).maybeSingle();
  let authUser = null;
  if (prof?.status === "approved") {
    const { data } = await planner.auth.admin.getUserById(prof.id);
    authUser = data?.user || null;
  }
  const state = plannerAccountState(prof, authUser, email);
  if (state !== "ok") return json({ ok: false, reason: state });

  /* 4) رابط دخول من المخطِّط (لا يُرسَل بريد) */
  const { data: link, error } = await planner.auth.admin.generateLink({ type: "magiclink", email: authUser.email });
  const tokenHash = link?.properties?.hashed_token;
  if (error || !tokenHash) throw new Error("generateLink: " + (error?.message || "بلا رمز"));

  /* 5) التذكرة: نخزّن بصمتها لا نفسها */
  const ticket = newTicket();
  const { error: insErr } = await db.from("wb_sso_tickets").insert({
    id: await ticketId(ticket), user_id: me.id, email, token_hash: tokenHash,
    expires_at: new Date(Date.now() + TICKET_TTL_S * 1000).toISOString(),
  });
  if (insErr) throw new Error("insert: " + insErr.message);
  return json({ ok: true, ticket, expires_in: TICKET_TTL_S });
}

async function redeem(body: any, json: Function) {
  const ticket = body?.ticket;
  if (!validTicket(ticket)) return json({ ok: false, reason: "invalid" }, 400);
  /* wb_sso_redeem: تحديث واحد ذرّي يحرق التذكرة (سارية + لم تُستعمل) ويمحو
     token_hash من الجدول، ويعيده مرة واحدة. الطلب الثاني لا يجد شيئاً */
  const { data, error } = await db.rpc("wb_sso_redeem", { p_id: await ticketId(ticket) }).maybeSingle();
  if (error) throw new Error("redeem: " + error.message);
  if (!data) return json({ ok: false, reason: "expired" }, 410);
  return json({ ok: true, email: data.email, token_hash: data.token_hash });
}
