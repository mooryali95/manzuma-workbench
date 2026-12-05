// ═══════════════════════════════════════════════════════════════
// brief-mailer (v6.27) · الموجز الأسبوعي بالبريد
//
// POST /functions/v1/brief-mailer
//   { "mode": "cron" }      من المؤقت كل ساعة (ترويسة x-cron-secret). يرسل فقط إن
//                           كان مفعّلاً وحان يومه وساعته ولم يبلغ حد الأسبوع.
//   { "mode": "test" }      المالك: نسخة تجريبية إلى بريده هو وحده.
//   { "mode": "now" }       المالك: أرسل الآن إلى قائمة المستلمين.
//   { "mode": "preview" }   المالك: يعيد HTML الرسالة دون إرسال.
// الإرسال اليدوي (test و now) محدود بـ manual_daily_cap في اليوم.
// كل محاولة تُسجَّل في wb_brief_log.
//
// القواعد كلها في الوحدات المشتركة (_shared) وهي نسخ مطابقة لملفات التطبيق،
// فما يراه المالك في «الموجز الأسبوعي» هو ما يصل بالبريد.
//
// النشر:  supabase functions deploy brief-mailer --no-verify-jwt
// الأسرار: RESEND_API_KEY, BRIEF_FROM ("منصة المجالس <brief@example.com>"),
//          BRIEF_CRON_SECRET, BRIEF_APP_URL (اختياري).
//          SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY متاحان تلقائياً.
// ═══════════════════════════════════════════════════════════════

import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { briefFromRows, briefIsEmpty } from "../_shared/brief-source.js";
import { briefEmail } from "../_shared/brief-email.js";
import { shouldSend, manualAllowed, DEFAULTS } from "../_shared/brief-schedule.js";
import { withCors } from "../_shared/cors.js";
import { activeRecipients } from "../_shared/roles.js";

/* v6.57: CORS مقيّد بالأصل (_shared/cors.js) يُضاف لكل ردّ عبر withCors؛ الطلب بلا Origin يُخدَم بلا ACAO */
const CORS_OPTS = { allowHeaders: "authorization, x-client-info, apikey, content-type, x-cron-secret" };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

const env = (k: string) => Deno.env.get(k) || "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

type Log = { sent_at: string; kind: string; status: string };
type Kind = "scheduled" | "manual" | "test";
const headline = (b: unknown) => String((b as { headline?: string }).headline || "");

/* مقارنة ثابتة الزمن للسر */
function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function loadSettings() {
  const { data, error } = await db.from("wb_brief_settings").select("*").eq("id", 1).maybeSingle();
  if (error) throw new Error("جدول الإعدادات غير موجود: شغّل v6_27_brief_mailer.sql");
  return { ...DEFAULTS, subject_prefix: "الموجز الأسبوعي", ...(data || {}) };
}

async function loadLog(): Promise<Log[]> {
  const since = new Date(Date.now() - 8 * 86400_000).toISOString();
  const { data } = await db.from("wb_brief_log").select("sent_at,kind,status").gte("sent_at", since);
  return data || [];
}

async function writeLog(kind: Kind, status: string, count: number, detail: string, by: string | null) {
  await db.from("wb_brief_log").insert({
    kind, status, recipients_count: count, detail: detail.slice(0, 500), triggered_by: by,
  });
}

/* صفوف الموجز بصلاحية الخادم (المالك يرى كل المجالس) */
async function loadRows() {
  const sel = (t: string) => db.from(t).select("*");
  const since = new Date(Date.now() - 31 * 86400000).toISOString();
  const [councils, portfolios, concepts, items, phases, decisions, stages, planEvents, risks, orgs] = await Promise.all([
    sel("wb_councils"), sel("wb_portfolios"), sel("wb_concepts").eq("is_active", true),
    sel("wb_items").eq("is_active", true), sel("wb_project_phases"),
    db.from("wb_decisions").select("*").order("decided_at", { ascending: false }).limit(1000),
    sel("wb_orbit_stages"),
    db.from("wb_plan_events").select("plan_id,at,by,kind,task_name,label,from_txt,to_txt,via").gte("at", since).order("at", { ascending: false }).limit(2000),
    /* v6.70: المخاطر الحمراء (بلا أي مبالغ: wb_item_finance لا يُقرأ هنا) */
    db.from("wb_risks").select("id,item_id,title,likelihood,impact,score,status,mitigation,review_date,deleted_at").is("deleted_at", null).neq("status", "closed").limit(2000),
    /* v6.74: الكيانات لتجميع الموجز بها (أسماء وترتيب وحالة فقط) */
    db.from("wb_orgs").select("id,name_ar,sort_order,status,deleted_at").is("deleted_at", null),
  ]);
  const bad = [portfolios, concepts, items, phases].find((r) => r.error);
  if (bad) throw new Error("تعذّر تحميل البيانات: " + bad.error!.message);
  return {
    councils: councils.data || [], portfolios: portfolios.data || [], concepts: concepts.data || [],
    items: items.data || [], project_phases: phases.data || [],
    decisions: decisions.error ? [] : decisions.data || [],
    orbit_stages: stages.error ? [] : stages.data || [],
    plan_events: planEvents.error ? [] : planEvents.data || [],   /* قبل ترحيل v6.43: بلا قسم الخطط */
    risks: risks.error ? [] : risks.data || [],   /* قبل ترحيل v6.70: بلا قسم المخاطر */
    orgs: orgs.error ? [] : orgs.data || [],      /* قبل ترحيل v6.71: بلا تجميع بالكيان */
  };
}

/* v6.62 (S-06): المستلمون من قائمة الإعدادات يُقصرون على المستخدمين الفعّالين في wb_user_roles
   (لا «بانتظار التفعيل» ولا بريد خارجي حر). يعيد { to, dropped } */
async function recipientsFor(list: string[], max: number) {
  const { data, error } = await db.from("wb_user_roles").select("email,role");
  if (error) throw new Error("تعذّر التحقق من المستلمين: " + error.message);
  const r = activeRecipients(list, data || []);
  return { to: r.to.slice(0, max), dropped: r.dropped };
}
/* نص السجل: العنوان، ثم المستلمون الفعليون والمستبعدون (detail حدّه 500 حرف) */
const detailOf = (head: string, to: string[], dropped: string[]) =>
  [head, to.length ? "إلى: " + to.join("، ") : "", dropped.length ? "استُبعد (غير فعّال): " + dropped.join("، ") : ""]
    .filter(Boolean).join(" · ");

/* إرسال عبر Resend: رسالة مستقلة لكل مستلم (لا يرى أحد بريد غيره) */
async function send(to: string[], mail: { subject: string; html: string; text: string }) {
  const key = env("RESEND_API_KEY"), from = env("BRIEF_FROM");
  if (!key || !from) throw new Error("أسرار البريد غير مضبوطة (RESEND_API_KEY و BRIEF_FROM)");
  const batch = to.map((addr) => ({ from, to: [addr], subject: mail.subject, html: mail.html, text: mail.text }));
  for (let i = 0; i < batch.length; i += 100) {
    const r = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(batch.slice(i, i + 100)),
    });
    if (!r.ok) throw new Error(`مزود البريد رفض الإرسال (${r.status}): ${(await r.text()).slice(0, 200)}`);
  }
}

/* المستخدم من رمز الدخول، ويجب أن يكون المالك */
async function owner(req: Request) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  const user = data?.user;
  if (!user) return null;
  const { data: role } = await db.from("wb_user_roles").select("role,email").eq("user_id", user.id).maybeSingle();
  return role?.role === "owner" ? { id: user.id, email: (role.email || user.email || "").toLowerCase() } : null;
}

Deno.serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok");
  if (req.method !== "POST") return json({ ok: false, error: "POST فقط" }, 405);

  let body: { mode?: string } = {};
  try { body = await req.json(); } catch { /* فارغ */ }
  const mode = body.mode || "";

  try {
    /* ── المؤقت ── */
    if (mode === "cron") {
      if (!safeEqual(req.headers.get("x-cron-secret") || "", env("BRIEF_CRON_SECRET"))) return json({ ok: false }, 401);
      const s = await loadSettings();
      const log = await loadLog();
      const d = shouldSend(s, log);
      if (!d.send) return json({ ok: true, sent: false, reason: d.reason });
      const b = briefFromRows(await loadRows(), { scope: s.scope });
      if (s.skip_if_empty && briefIsEmpty(b)) {
        await writeLog("scheduled", "skipped", 0, "لا جديد هذا الأسبوع", "المؤقت");
        return json({ ok: true, sent: false, reason: "لا جديد" });
      }
      const { to, dropped } = await recipientsFor(s.recipients, s.max_recipients);
      if (!to.length) {
        await writeLog("scheduled", "skipped", 0, detailOf("لا مستلمين فعّالين", to, dropped), "المؤقت");
        return json({ ok: true, sent: false, reason: "لا مستلمين فعّالين" });
      }
      try {
        await send(to, briefEmail(b, { appUrl: env("BRIEF_APP_URL"), prefix: s.subject_prefix }));
        await writeLog("scheduled", "sent", to.length, detailOf(headline(b), to, dropped), "المؤقت");
        return json({ ok: true, sent: true, count: to.length });
      } catch (e) {
        await writeLog("scheduled", "failed", 0, String((e as Error).message), "المؤقت");
        throw e;
      }
    }

    /* ── أوامر المالك ── */
    if (!["test", "now", "preview"].includes(mode)) return json({ ok: false, error: "وضع غير معروف" }, 400);
    const me = await owner(req);
    if (!me) return json({ ok: false, error: "للمالك فقط" }, 403);
    const s = await loadSettings();
    const b = briefFromRows(await loadRows(), { scope: s.scope });
    const mail = briefEmail(b, { appUrl: env("BRIEF_APP_URL"), prefix: s.subject_prefix });
    if (mode === "preview") return json({ ok: true, subject: mail.subject, html: mail.html, empty: briefIsEmpty(b) });

    const m = manualAllowed(s, await loadLog());
    if (!m.ok) return json({ ok: false, error: `بلغت حد الإرسال اليدوي اليوم (${m.cap}). ارفعه من الإعدادات أو انتظر غداً.` }, 429);
    const kind: Kind = mode === "test" ? "test" : "manual";
    const r = kind === "test" ? { to: [me.email], dropped: [] as string[] } : await recipientsFor(s.recipients, s.max_recipients);
    const to = r.to;
    if (!to.length || !to[0]) {
      return json({ ok: false, error: r.dropped.length
        ? "لا مستلم فعّال: القائمة لمستخدمين غير مفعّلين أو بريد خارج المنصة." : "لا مستلمين. أضف بريداً واحداً على الأقل." }, 400);
    }
    try {
      await send(to, mail);
    } catch (e) {
      await writeLog(kind, "failed", 0, String((e as Error).message), me.email);
      return json({ ok: false, error: (e as Error).message }, 502);
    }
    await writeLog(kind, "sent", to.length, detailOf(headline(b), to, r.dropped), me.email);
    return json({ ok: true, sent: true, count: to.length, dropped: r.dropped.length, used: m.used + 1, cap: m.cap });
  } catch (e) {
    return json({ ok: false, error: (e as Error).message }, 500);
  }
}, CORS_OPTS));
