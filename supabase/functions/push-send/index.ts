// ═══════════════════════════════════════════════════════════════
// push-send (v6.68) · إشعارات الدفع (Web Push)
//
// GET  /functions/v1/push-send              → { publicKey }  (المفتاح العام ليس سراً)
// POST { "mode": "cron" }                   من المؤقت كل 15 دقيقة (ترويسة x-cron-secret)
// POST { "mode": "event", "type", "id" }    من مُشغِّل في القاعدة أو خادم (السر نفسه أو مفتاح الخدمة)
// POST { "mode": "test" }                   المستخدم برمز دخوله: إشعار تجريبي لأجهزته هو وحده
//
// القواعد كلها في _shared/push-model.js (نسخة مطابقة لـ js/push-model.js):
// من يُشعَر بماذا، والتجميع، وساعات الهدوء، ومفاتيح منع التكرار. هنا الإدخال والإخراج فقط.
//
// النشر:  supabase functions deploy push-send --no-verify-jwt
// الأسرار: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:…), PUSH_CRON_SECRET.
//          SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY متاحان تلقائياً. docs/PUSH_SETUP.md
// لا تُسجَّل نقاط الاشتراك ولا المفاتيح أبداً.
// ═══════════════════════════════════════════════════════════════

import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";
import { withCors } from "../_shared/cors.js";
import { planSends, payloadFor, riyadhDayISO } from "../_shared/push-model.js";
import { lifeOf } from "../_shared/lifecycle-model.js";

const CORS_OPTS = { allowHeaders: "authorization, x-client-info, apikey, content-type, x-cron-secret", methods: "GET, POST, OPTIONS" };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

const env = (k: string) => Deno.env.get(k) || "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

/* مقارنة ثابتة الزمن للسر */
function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/* المؤقت أو خادم: x-cron-secret، أو مفتاح الخدمة في Authorization */
function isServer(req: Request) {
  if (safeEqual(req.headers.get("x-cron-secret") || "", env("PUSH_CRON_SECRET"))) return true;
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  return safeEqual(token, env("SUPABASE_SERVICE_ROLE_KEY"));
}

let vapidReady = false;
function vapid() {
  if (vapidReady) return;
  const pub = env("VAPID_PUBLIC_KEY"), priv = env("VAPID_PRIVATE_KEY"), subj = env("VAPID_SUBJECT");
  if (!pub || !priv || !subj) throw new Error("أسرار VAPID غير مضبوطة (VAPID_PUBLIC_KEY و VAPID_PRIVATE_KEY و VAPID_SUBJECT)");
  webpush.setVapidDetails(subj, pub, priv);
  vapidReady = true;
}

type Sub = { id: number; user_id: string; endpoint: string; p256dh: string; auth: string; fail_count: number };
type Payload = Record<string, unknown>;

/* يرسل لكل أجهزة المستخدم؛ ينظّف المنتهي (404/410) ويعدّ الإخفاق */
async function deliver(subs: Sub[], payload: Payload, topic?: string) {
  let ok = 0, pruned = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
        { TTL: 3600, urgency: "normal", ...(topic ? { topic } : {}) },
      );
      ok++;
      await db.from("wb_push_subscriptions").update({ last_ok_at: new Date().toISOString(), fail_count: 0 }).eq("id", s.id);
    } catch (e) {
      const code = Number((e as { statusCode?: number }).statusCode) || 0;
      if (code === 404 || code === 410 || s.fail_count + 1 >= 5) {
        await db.from("wb_push_subscriptions").delete().eq("id", s.id);
        pruned++;
      } else {
        await db.from("wb_push_subscriptions").update({ fail_count: s.fail_count + 1 }).eq("id", s.id);
      }
      console.warn("push failed", code);
    }
  }
  return { ok, pruned };
}

async function loadSubs(userIds?: string[]) {
  let q = db.from("wb_push_subscriptions").select("id,user_id,endpoint,p256dh,auth,fail_count");
  if (userIds) q = q.in("user_id", userIds);
  const { data, error } = await q;
  if (error) throw new Error("جدول الاشتراكات غير موجود: شغّل v6_68_push.sql");
  const by = new Map<string, Sub[]>();
  for (const s of (data || []) as Sub[]) { if (!by.has(s.user_id)) by.set(s.user_id, []); by.get(s.user_id)!.push(s); }
  return by;
}

/* كل الصفوف بصفحات (PostgREST يقصّ عند 1000 صف افتراضياً) */
const PAGE = 1000;
// deno-lint-ignore no-explicit-any
async function fetchAll(build: () => any, cap = 50000): Promise<{ data: any[]; error: any }> {
  const out: unknown[] = [];
  for (let from = 0; from < cap; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) return { data: out, error };
    out.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return { data: out, error: null };
}

/* لقطة البيانات بصلاحية الخادم؛ الرؤية تُحصر لكل مستخدم في النموذج (councils من wb_push_audience) */
async function loadSnapshot() {
  /* v6.69: أعمدة دورة الحياة (v6.64) كي يطابق الإشعار ما تعرضه الصفحات (isLive/isPaused) */
  const LIFE = "status,archived_at,deleted_at";
  const [items, concepts, portfolios, councils, decisions, proposals, risks] = await Promise.all([
    fetchAll(() => db.from("wb_items").select(`id,name,entity_type,orbit_decision,parent_id,parent_item_id,portfolio_override_id,planner_project_id,is_active,${LIFE}`).eq("is_active", true).order("id")),
    fetchAll(() => db.from("wb_concepts").select(`id,portfolio_id,council_id,${LIFE}`).order("id")),
    fetchAll(() => db.from("wb_portfolios").select(`id,name_ar,council_id,${LIFE}`).order("id")),
    fetchAll(() => db.from("wb_councils").select(`id,org_id,${LIFE}`).order("id")),
    fetchAll(() => db.from("wb_decisions").select("id,item_id,council_id,action,action_owner_id,action_due,action_done_at,voided_at,supersedes_id,decided_at,created_at")
      .not("action", "is", null).is("action_done_at", null).order("id")),
    fetchAll(() => db.from("wb_proposals").select("id,status,summary_ar,target_table").eq("status", "pending").order("id")),
    /* v6.70: المخاطر (لا بيانات مالية في الإشعارات)؛ قبل الترحيل تُتجاهل */
    fetchAll(() => db.from("wb_risks").select("id,item_id,title,likelihood,impact,score,status,mitigation,review_date,red_since,owner_name,deleted_at")
      .is("deleted_at", null).neq("status", "closed").order("id")),
  ]);
  /* v6.71: الكيانات (أرشفة الكيان تُخفي مجالسه)؛ قبل الترحيل تُتجاهل */
  const orgs = await fetchAll(() => db.from("wb_orgs").select(`id,${LIFE}`).order("id"));
  /* WP1: صحة مزامنة «رؤية» (fin_stale للمالك، بلا مبالغ)؛ قبل v6_72 تُتجاهل */
  const ruyaSync = await db.from("wb_ruya_sync_log").select("at,mode,ok").order("id", { ascending: false }).limit(20);
  const bad = [items, concepts, portfolios, councils].find((r) => r.error);
  if (bad) throw new Error("تعذّر تحميل البيانات: " + bad.error.message);
  const planIds = [...new Set((items.data || []).map((i: { planner_project_id?: string }) => i.planner_project_id).filter(Boolean))];
  const plans = planIds.length
    ? await fetchAll(() => db.from("wb_plans").select("id,data,is_deleted").in("id", planIds as string[]).order("id"))
    : { data: [], error: null };
  return {
    items: items.data || [], concepts: concepts.data || [], portfolios: portfolios.data || [], councils: councils.data || [],
    orgs: orgs.error ? [] : orgs.data || [],
    decisions: decisions.error ? [] : decisions.data || [],
    plans: plans.error ? [] : plans.data || [],
    proposals: proposals.error ? [] : proposals.data || [],
    risks: risks.error ? [] : risks.data || [],
    ruyaSync: ruyaSync.error ? null : ruyaSync.data || [],
  };
}

async function runCycle(now = Date.now()) {
  const { data: audience, error } = await db.rpc("wb_push_audience");
  if (error) throw new Error("wb_push_audience غير موجودة: شغّل v6_68_push.sql");
  const aud = (audience || []) as { user_id: string; role: string; councils: Record<string, string> }[];
  if (!aud.length) return { users: 0, sent: 0, pruned: 0 };
  const ids = aud.map((a) => a.user_id);
  const [prefsR, logR, snap, subs] = await Promise.all([
    db.from("wb_push_prefs").select("*").in("user_id", ids),
    /* السجل كله بصفحات: الاحتفاظ (wb_push_log_prune) يحدّه، فلا نافذة قراءة ثانية تخالفه */
    fetchAll(() => db.from("wb_push_log").select("user_id,key").in("user_id", ids).order("user_id").order("key"), 500000),
    loadSnapshot(),
    loadSubs(ids),
  ]);
  const prefs = new Map((prefsR.data || []).map((p: { user_id: string }) => [p.user_id, p]));
  if (logR.error) throw new Error("تعذّر قراءة سجل منع التكرار");
  const logged = new Map<string, Set<string>>();
  for (const r of (logR.data || []) as { user_id: string; key: string }[]) {
    if (!logged.has(r.user_id)) logged.set(r.user_id, new Set());
    logged.get(r.user_id)!.add(r.key);
  }
  vapid();
  let sent = 0, pruned = 0;
  const logKeys = (uid: string, keys: string[]) => keys.length
    ? db.from("wb_push_log").upsert(keys.map((key) => ({ user_id: uid, key, sent_at: new Date(now).toISOString() })), { onConflict: "user_id,key", ignoreDuplicates: true })
    : Promise.resolve();
  /* المحذوف من الآباء يُعامَل مؤرشفاً في التوريث (resolve لا يقرأ deleted_at الأب) */
  const asLife = (rows: Record<string, unknown>[]) => rows.map((r) => r.deleted_at ? { ...r, status: "archived" } : r);
  const life = lifeOf({ orgs: asLife(snap.orgs), councils: asLife(snap.councils), portfolios: asLife(snap.portfolios), concepts: asLife(snap.concepts) });
  for (const plan of planSends(aud, prefs, snap, logged, now, { life })) {
    if (plan.quiet) continue;   /* الهدوء: لا تسجيل، فيصل بعده */
    /* أول دورة بعد الاشتراك: القائم سابقاً يُسجَّل بلا إرسال */
    if (plan.seedKeys?.length) await logKeys(plan.userId, plan.seedKeys);
    if (!plan.groups.length) continue;   /* الهدوء: لا تسجيل، فيصل بعده */
    const mine = subs.get(plan.userId) || [];
    if (!mine.length) continue;
    for (const g of plan.groups) {
      const r = await deliver(mine, g.payload, g.topic);
      pruned += r.pruned;
      if (r.ok) {
        sent++;
        await logKeys(plan.userId, g.keys);
      }
    }
  }
  return { users: aud.length, sent, pruned };
}

/* المستخدم من رمز الدخول */
async function caller(req: Request) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  return data?.user || null;
}

Deno.serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok");
  if (req.method === "GET") return json({ publicKey: env("VAPID_PUBLIC_KEY") || null });
  if (req.method !== "POST") return json({ ok: false, error: "GET أو POST فقط" }, 405);

  let body: { mode?: string; type?: string; id?: string } = {};
  try { body = await req.json(); } catch { /* فارغ */ }
  const mode = body.mode || "";

  try {
    /* ── المؤقت أو حدث من الخادم: نفس الدورة (منع التكرار يمنع الإعادة) ── */
    if (mode === "cron" || mode === "event") {
      if (!isServer(req)) return json({ ok: false }, 401);
      const r = await runCycle();
      return json({ ok: true, ...r });
    }

    /* ── تجريبي: لأجهزة المتصل وحده، مرة في الدقيقة ── */
    if (mode === "test") {
      const user = await caller(req);
      if (!user) return json({ ok: false, error: "سجّل الدخول أولاً" }, 401);
      const now = Date.now();
      const subs = (await loadSubs([user.id])).get(user.id) || [];
      if (!subs.length) return json({ ok: false, error: "لا اشتراك على أي جهاز: فعّل الإشعارات أولاً" }, 400);
      const key = `test:${user.id}:${Math.floor(now / 60000)}`;
      const { error: dup } = await db.from("wb_push_log").insert({ user_id: user.id, key });
      if (dup) return json({ ok: false, error: "انتظر دقيقة قبل تجربة أخرى" }, 429);
      vapid();
      const payload = payloadFor({ title: "إشعار تجريبي", body: `الإشعارات تعمل على هذا الجهاز · ${riyadhDayISO(now)}`, url: "/#today", tag: "test" }, now);
      const r = await deliver(subs, payload);
      return json({ ok: r.ok > 0, sent: r.ok, pruned: r.pruned });
    }

    return json({ ok: false, error: "mode غير معروف" }, 400);
  } catch (e) {
    console.error("push-send", (e as Error).message);
    return json({ ok: false, error: "خطأ داخلي" }, 500);
  }
}, CORS_OPTS));
