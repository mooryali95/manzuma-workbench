// ═══════════════════════════════════════════════════════════════
// planner-sync (v6.30) · مزامنة خطط المخطِّط إلى طاولة العمل
//
// المخطِّط على قاعدة أخرى. هذه الدالة تقرأ خططه (قراءة فقط) بمفتاح
// PLANNER_SERVICE_KEY، وتطبّعها (plan-normalize.js: نسخة مطابقة لملف
// التطبيق يحرسها اختبار)، وتكتبها في wb_plans. لا كتابة في المخطِّط.
//
// POST /functions/v1/planner-sync
//   { "mode": "cron" }   من المؤقت كل 15 دقيقة (ترويسة x-cron-secret)
//   { "mode": "now" }    عضو مسجّل: «⟳ حدّث من المخطِّط» (مرة كل 30 ثانية)
//   { "mode": "check" }  عضو مسجّل: يتحقق من المفتاح دون كتابة
// المزامنة تزايدية: لا تُعاد كتابة خطة لم يتغير ختمها ولا ملخصها.
//
// النشر:   supabase functions deploy planner-sync --no-verify-jwt
// الأسرار: PLANNER_SERVICE_KEY (إلزامي)، PLANNER_URL (اختياري).
//          SUPABASE_URL و SUPABASE_ANON_KEY و SUPABASE_SERVICE_ROLE_KEY تلقائية.
// ═══════════════════════════════════════════════════════════════

import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { normalizePlan } from "./plan-normalize.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });

const env = (k: string) => Deno.env.get(k) || "";
const PLANNER_URL = env("PLANNER_URL") || "https://eormhcupwgwpllhrfxxg.supabase.co";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/* من يطلب: المؤقت بسره، أو عضو مسجّل يقرأ */
async function caller(req: Request, mode: string): Promise<string | null> {
  if (mode === "cron") {
    const { data } = await db.rpc("wb_planner_sync_secret");
    return safeEqual(req.headers.get("x-cron-secret") || "", String(data || "")) ? "cron" : null;
  }
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return null;
  const user = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
    auth: { persistSession: false }, global: { headers: { Authorization: auth } },
  });
  const [{ data: u }, { data: canRead }] = await Promise.all([user.auth.getUser(), user.rpc("wb_can_read")]);
  return u?.user && canRead ? (u.user.email || u.user.id) : null;
}

const plannerError = (e: { message?: string; code?: string } | null) => {
  const m = e?.message || "";
  if (/JWT|Invalid API key|invalid.*key|401|No API key/i.test(m))
    return "مفتاح المخطِّط غير صحيح أو لا يخص قاعدته. راجع PLANNER_SERVICE_KEY (docs/PLANNER_SYNC.md)";
  if (/does not exist|PGRST205|42P01/i.test(m)) return "جدول planner_projects غير موجود في قاعدة المخطِّط";
  return "تعذّرت القراءة من المخطِّط: " + m;
};

async function pageAll<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>, size = 500) {
  const out: T[] = [];
  for (let from = 0; from < 20000; from += size) {
    const { data, error } = await q(from, from + size - 1);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < size) break;
  }
  return out;
}

async function status(patch: Record<string, unknown>) {
  await db.from("wb_plan_sync").update(patch).eq("id", 1);
}

async function sync(by: string, dry: boolean) {
  const key = env("PLANNER_SERVICE_KEY");
  if (!key) throw new Error("السر PLANNER_SERVICE_KEY غير موضوع في أسرار دوال طاولة العمل");
  const planner = createClient(PLANNER_URL, key, { auth: { persistSession: false } });

  /* 1) الأختام فقط، ثم البيانات الكاملة لما تغيّر */
  type Head = { id: string; name: string; updated: unknown };
  let heads: Head[];
  try {
    heads = await pageAll<Head>((a, b) => planner.from("planner_projects").select("id,name,updated").order("id").range(a, b));
  } catch (e) { throw new Error(plannerError(e as { message?: string })); }

  type Sum = { project_id: string; summary: Record<string, unknown>; updated_at: string };
  let sums: Sum[] = [];
  try {
    sums = await pageAll<Sum>((a, b) => planner.from("planner_plan_summaries").select("project_id,summary,updated_at").order("project_id").range(a, b));
  } catch { /* الملخصات اختيارية */ }
  const sumOf = new Map(sums.map((s) => [String(s.project_id), s]));

  if (dry) return { ok: true, plans: heads.length, summaries: sums.length, changed: 0, deleted: 0 };

  const { data: mine, error: me } = await db.from("wb_plans").select("id,planner_updated,is_deleted");
  if (me) throw new Error("جدول wb_plans غير موجود: شغّل migrations/v6_30_planner_sync.sql");
  const known = new Map((mine || []).map((r) => [String(r.id), r]));
  const stamp = (h: Head) => `${h.updated ?? ""}|${sumOf.get(String(h.id))?.updated_at ?? ""}`;
  const todo = heads.filter((h) => known.get(String(h.id))?.planner_updated !== stamp(h) || known.get(String(h.id))?.is_deleted);

  let changed = 0;
  for (let i = 0; i < todo.length; i += 25) {
    const ids = todo.slice(i, i + 25).map((h) => h.id);
    const { data, error } = await planner.from("planner_projects").select("id,name,data,updated").in("id", ids);
    if (error) throw new Error(plannerError(error));
    const rows = (data || []).map((r: { id: string; name: string; data: Record<string, unknown>; updated: unknown }) => {
      const s = sumOf.get(String(r.id));
      const n = normalizePlan({ ...(r.data || {}), id: r.id, name: r.name || (r.data as { name?: string })?.name }, s?.summary || null);
      return {
        id: String(r.id), name: n.name, data: n, task_count: n.task_count, overall_pct: n.overall_pct,
        health: n.health, dates_source: n.dates, synced_at: new Date().toISOString(), is_deleted: false,
        planner_updated: `${r.updated ?? ""}|${s?.updated_at ?? ""}`,
      };
    });
    if (rows.length) {
      const { error: ue } = await db.from("wb_plans").upsert(rows);
      if (ue) throw new Error("تعذّرت الكتابة في wb_plans: " + ue.message);
      changed += rows.length;
    }
  }

  /* 2) ما حُذف من المخطِّط يُعلَّم ولا يُمسح (الربط القائم يبقى مفهوماً) */
  const live = new Set(heads.map((h) => String(h.id)));
  const gone = [...known.values()].filter((r) => !r.is_deleted && !live.has(String(r.id))).map((r) => r.id);
  if (gone.length) await db.from("wb_plans").update({ is_deleted: true }).in("id", gone);

  return { ok: true, plans: heads.length, summaries: sums.length, changed, deleted: gone.length };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return json({ ok: true });
  if (req.method !== "POST") return json({ ok: false, error: "POST فقط" }, 405);
  let mode = "now";
  try { mode = String((await req.json())?.mode || "now"); } catch { /* افتراضي */ }
  if (!["cron", "now", "check"].includes(mode)) return json({ ok: false, error: "وضع غير معروف" }, 400);

  const by = await caller(req, mode);
  if (!by) return json({ ok: false, error: "غير مصرّح" }, 401);

  if (mode === "now") {
    const { data: st } = await db.from("wb_plan_sync").select("*").eq("id", 1).maybeSingle();
    if (st?.last_run && Date.now() - Date.parse(st.last_run) < 30000) return json({ ok: true, throttled: true, ...st });
  }

  const started = Date.now();
  if (mode !== "check") await status({ last_run: new Date().toISOString(), triggered_by: by });
  try {
    const r = await sync(by, mode === "check");
    if (mode !== "check") {
      await status({ ok: true, last_ok: new Date().toISOString(), plans_count: r.plans, changed: r.changed,
        detail: `${r.plans} خطة، تغيّر ${r.changed}${r.deleted ? `، حُذف ${r.deleted}` : ""} (${Date.now() - started}ms)` });
    }
    return json({ ...r, ms: Date.now() - started });
  } catch (e) {
    const msg = (e as Error).message || "خطأ غير معروف";
    if (mode !== "check") await status({ ok: false, detail: msg.slice(0, 500) });
    return json({ ok: false, error: msg }, 200);
  }
});
