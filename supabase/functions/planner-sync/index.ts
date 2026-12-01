// @ts-nocheck — ملف واحد يُلصق في محرر Supabase؛ فُحصت أنواعه قبل الدمج
// ═══════════════════════════════════════════════════════════════
// planner-sync (v6.30) · مزامنة خطط المخطِّط إلى طاولة العمل
//
// المخطِّط على قاعدة أخرى. هذه الدالة تقرأ خططه (قراءة فقط) بمفتاح
// PLANNER_SERVICE_KEY، وتطبّعها (plan-normalize.js: نسخة مطابقة لملف
// التطبيق مضمّنة أسفل هذا الملف بين علامتين، يحرس تطابقها اختبار)، وتكتبها في wb_plans. لا كتابة في المخطِّط.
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
import { eventsSince } from "../_shared/plan-events.js";
import { withCors } from "../_shared/cors.js";

/* v6.57: CORS مقيّد بالأصل (_shared/cors.js) يُضاف لكل ردّ عبر withCors؛ الطلب بلا Origin يُخدَم بلا ACAO */
const CORS_OPTS = { allowHeaders: "authorization, x-client-info, apikey, content-type, x-cron-secret" };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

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
  /* v6.43: المخطِّط نفسه يُنبّه عند حفظ خطة (planner_hook.sql في قاعدته). سرّه في Vault هناك،
     ونقرؤه بمفتاح الخدمة، فلا يُنسخ سرّ بين القاعدتين باليد */
  if (mode === "push") {
    const key = env("PLANNER_SERVICE_KEY");
    if (!key) return null;
    const { data } = await createClient(PLANNER_URL, key, { auth: { persistSession: false } }).rpc("planner_hook_secret");
    return safeEqual(req.headers.get("x-planner-hook") || "", String(data || "")) ? "المخطِّط" : null;
  }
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

async function recordHistory(ids: string[]) {
  const day = isoDay(Date.now());
  const { data: have, error } = await db.from("wb_plan_history").select("plan_id").eq("day", day);
  if (error) return;   /* الجدول غير موجود بعد */
  const done = new Set((have || []).map((r) => String(r.plan_id)));
  const todo = ids.filter((id) => !done.has(id));
  for (let i = 0; i < todo.length; i += 50) {
    const { data } = await db.from("wb_plans").select("id,data").in("id", todo.slice(i, i + 50)).eq("is_deleted", false);
    const rows = (data || []).filter((r) => r.data?.tasks?.length).map((r) => ({ plan_id: r.id, day, ...plannedActual(r.data, day) }));
    if (rows.length) await db.from("wb_plan_history").upsert(rows);
  }
}

async function sync(by: string, dry: boolean, only = "") {
  const key = env("PLANNER_SERVICE_KEY");
  if (!key) throw new Error("السر PLANNER_SERVICE_KEY غير موضوع في أسرار دوال طاولة العمل");
  const planner = createClient(PLANNER_URL, key, { auth: { persistSession: false } });

  /* 1) الأختام فقط، ثم البيانات الكاملة لما تغيّر */
  type Head = { id: string; name: string; updated: unknown };
  let heads: Head[];
  try {
    heads = await pageAll<Head>((a, b) => (only ? planner.from("planner_projects").select("id,name,updated").eq("id", only) : planner.from("planner_projects").select("id,name,updated")).order("id").range(a, b));
  } catch (e) { throw new Error(plannerError(e as { message?: string })); }

  type Sum = { project_id: string; summary: Record<string, unknown>; updated_at: string };
  let sums: Sum[] = [];
  try {
    sums = await pageAll<Sum>((a, b) => (only ? planner.from("planner_plan_summaries").select("project_id,summary,updated_at").eq("project_id", only) : planner.from("planner_plan_summaries").select("project_id,summary,updated_at")).order("project_id").range(a, b));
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
    /* v6.43: ما تغيّر منذ آخر مزامنة يصير إشعارات (أول وصول للخطة لا يُغرق الجرس بتاريخها) */
    const events = (data || []).flatMap((r: { id: string; data: Record<string, unknown> }) => {
      const prev = Number(String(known.get(String(r.id))?.planner_updated || "").split("|")[0]);
      return Number.isFinite(prev) && prev > 0 ? eventsSince(r.data, prev, { planId: r.id, via: "planner", max: 100 }) : [];
    });
    if (events.length) {
      const { error: ee } = await db.from("wb_plan_events").upsert(events, { onConflict: "plan_id,task_id,at,kind,label", ignoreDuplicates: true });
      if (ee && !/wb_plan_events|PGRST205|42P01/i.test(ee.message)) console.warn("plan events", ee.message);
    }
    if (rows.length) {
      const { error: ue } = await db.from("wb_plans").upsert(rows);
      if (ue) throw new Error("تعذّرت الكتابة في wb_plans: " + ue.message);
      changed += rows.length;
      /* v6.31: خط الأساس يُثبَّت عند أول وصول للخطة فقط (لا يُكتب فوق خط قائم) */
      for (const r of rows) {
        if (known.has(r.id)) continue;
        await db.from("wb_plans").update({ baseline: baselineOf(r.data), baseline_at: new Date().toISOString(), baseline_by: "أول مزامنة" })
          .eq("id", r.id).is("baseline", null).then(() => {}, () => {});
      }
    }
  }

  /* v6.31: نقطة اليوم لكل خطة (المخطط والفعلي) لمنحنى التقدم. صامتة قبل ترحيل v6.31 */
  await recordHistory(heads.map((h) => String(h.id)));

  /* 2) ما حُذف من المخطِّط يُعلَّم ولا يُمسح (الربط القائم يبقى مفهوماً) */
  const live = new Set(heads.map((h) => String(h.id)));
  if (only) {                               /* تنبيه لخطة واحدة: غيابها يعني حذفها هي وحدها */
    if (!live.has(only) && known.get(only) && !known.get(only).is_deleted) { await db.from("wb_plans").update({ is_deleted: true }).eq("id", only); return { ok: true, plans: 0, summaries: sums.length, changed, deleted: 1 }; }
    return { ok: true, plans: heads.length, summaries: sums.length, changed, deleted: 0 };
  }
  const gone = [...known.values()].filter((r) => !r.is_deleted && !live.has(String(r.id))).map((r) => r.id);
  if (gone.length) await db.from("wb_plans").update({ is_deleted: true }).in("id", gone);

  return { ok: true, plans: heads.length, summaries: sums.length, changed, deleted: gone.length };
}

Deno.serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") return json({ ok: true });
  if (req.method !== "POST") return json({ ok: false, error: "POST فقط" }, 405);
  let mode = "now", planId = "";
  try { const b = await req.json(); mode = String(b?.mode || "now"); planId = String(b?.planId || "").slice(0, 128); } catch { /* افتراضي */ }
  if (mode === "push" && !planId) return json({ ok: false, error: "planId مطلوب" }, 400);
  if (!["cron", "now", "check", "push"].includes(mode)) return json({ ok: false, error: "وضع غير معروف" }, 400);

  const by = await caller(req, mode);
  if (!by) return json({ ok: false, error: "غير مصرّح" }, 401);

  if (mode === "now") {
    const { data: st } = await db.from("wb_plan_sync").select("*").eq("id", 1).maybeSingle();
    if (st?.last_run && Date.now() - Date.parse(st.last_run) < 30000) return json({ ok: true, throttled: true, ...st });
  }

  if (mode === "push") {                    /* لا يمسّ حال المزامنة الشاملة، ولا يُبطئه الحدّ */
    try { return json({ ...(await sync(by, false, planId)), push: true }); }
    catch (e) { return json({ ok: false, error: (e as Error).message }, 200); }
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
}, CORS_OPTS));

// ─── BEGIN plan-normalize.js (لا تعدّل هنا: انسخ من js/plan-normalize.js) ───
/**
 * plan-normalize.js (v6.30)
 * تحويل خطة مُخطِّط بصيرة إلى الشكل الذي تقرؤه طاولة العمل — دوال نقية.
 * نسخة مطابقة في supabase/functions/planner-sync/ يحرسها اختبار.
 *
 * المخطِّط يحفظ المدد والتبعيات ويحسب التواريخ عند الفتح (_start و_finish)،
 * ويكتب ملخصاً محسوباً بجدولته الحقيقية في planner_plan_summaries.
 * مصدر التواريخ بالأولوية:
 *   stored   تواريخ محفوظة في المهام (start/finish أو _start/_finish)
 *   summary  مراحل الملخص الذي كتبه المخطِّط نفسه (أدق من حسابنا)
 *   computed جدولة مبسطة هنا: تبعيات «انتهاء ← بدء» وأيام العمل
 *   none     لا تواريخ
 */

const DAY = 86400000;
const RIYADH = 3 * 3600000;

/* تاريخ ISO قصير؛ الطوابع الزمنية تُقرأ بتوقيت الرياض (منتصف الليل المحلي = 21:00 UTC) */
export function isoDay(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const t = typeof v === 'number' ? v : Date.parse(v);
  if (!Number.isFinite(t)) return null;
  return new Date(t + RIYADH).toISOString().slice(0, 10);
}

const pct = (v) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
const isSummaryAt = (tasks, i) => !!(tasks[i + 1] && (tasks[i + 1].level || 0) > (tasks[i].level || 0));
/* v6.58 (D-12): علامة الملخص من التطبيع نفسه (isSummary على كل مهمة)، والترتيب احتياط للبيانات المخزنة قبلها */
export const isSummaryTask = (tasks, i) => typeof tasks?.[i]?.isSummary === 'boolean' ? tasks[i].isSummary : isSummaryAt(tasks, i);

/* ─── أيام العمل ─── */
function calendar(doc) {
  const c = doc?.calendar || {};
  const weekend = new Set(Array.isArray(c.weekendDays) ? c.weekendDays : [5, 6]);
  const holidays = new Set((c.holidays || []).map(h => isoDay(typeof h === 'object' ? h?.date : h)).filter(Boolean));
  const off = (d) => weekend.has(new Date(d + 'T00:00:00Z').getUTCDay()) || holidays.has(d);
  const add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
  const firstWork = (d) => { let x = d, g = 0; while (off(x) && g++ < 400) x = add(x, 1); return x; };
  /* بعد n يوم عمل (n=0: اليوم نفسه إن كان يوم عمل) */
  const addWork = (d, n) => { let x = firstWork(d), left = n, g = 0; while (left > 0 && g++ < 5000) { x = add(x, 1); if (!off(x)) left--; } return x; };
  return { off, add, firstWork, addWork };
}

/* جدولة مبسطة للمهام بلا تواريخ */
function schedule(doc, tasks) {
  const cal = calendar(doc);
  const start0 = isoDay(doc?.projectStart) || isoDay(Date.now());
  const byId = new Map(tasks.map(t => [String(t.id), t]));
  const leafIdx = tasks.map((_, i) => !isSummaryAt(tasks, i));
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    tasks.forEach((t, i) => {
      if (!leafIdx[i]) return;
      let s = cal.firstWork(isoDay(t.manualStart) || start0);
      for (const d of t.deps || []) {
        const p = byId.get(String(d?.id ?? d));
        if (!p?.start) continue;
        const lag = Number(d?.lag) || 0;
        const type = String(d?.type || 'FS').toUpperCase();
        const cand = type === 'SS' ? cal.addWork(p.start, lag) : cal.addWork(p.finish, 1 + lag);
        if (cand > s) s = cand;
      }
      const dur = Math.max(0, Math.round(Number(t.duration) || 0));
      const f = t.milestone || dur === 0 ? s : cal.addWork(s, dur - 1);
      if (t.start !== s || t.finish !== f) { t.start = s; t.finish = f; changed = true; }
    });
    if (!changed) break;
  }
  rollUp(tasks);
}

/* المهام التجميعية: من أول بداية لآخر نهاية تحتها، وإنجاز موزون بالمدة */
function rollUp(tasks) {
  for (let i = tasks.length - 1; i >= 0; i--) {
    if (!isSummaryAt(tasks, i)) continue;
    const lv = tasks[i].level || 0;
    const kids = [];
    for (let j = i + 1; j < tasks.length && (tasks[j].level || 0) > lv; j++) if ((tasks[j].level || 0) === lv + 1) kids.push(tasks[j]);
    const st = kids.map(k => k.start).filter(Boolean).sort();
    const fn = kids.map(k => k.finish).filter(Boolean).sort();
    if (st.length && !tasks[i].start) tasks[i].start = st[0];
    if (fn.length && !tasks[i].finish) tasks[i].finish = fn[fn.length - 1];
    let n = 0, d = 0;
    for (const k of kids) { if (k.milestone) continue; const w = Math.max(1, Number(k.duration) || 1); n += pct(k.percent) * w; d += w; }
    if (d && !tasks[i]._pctFixed) tasks[i].percent = Math.round(n / d);
  }
}

/* مهام من مراحل الملخص (حين لا تحمل المهام تواريخ) */
function fromSummary(summary) {
  const out = [];
  const phases = [...(summary?.phases || [])].filter(p => p && (p.start || p.finish)).sort((a, b) => String(a.start).localeCompare(String(b.start)));
  for (const p of phases) out.push({ id: 'ph-' + p.id, name: p.name || '—', level: 0, start: isoDay(p.start), finish: isoDay(p.finish), percent: pct(p.pct), milestone: false, critical: false });
  const ms = [...(summary?.milestones || [])].filter(m => m && m.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  /* كل مَعلَم بعد المرحلة التي يقع في مداها (planToPhases يلحقه بها) */
  for (const m of ms) {
    const d = isoDay(m.date);
    let at = out.length;
    for (let i = out.length - 1; i >= 0; i--) if (!out[i].milestone && out[i].start && out[i].start <= d) { at = i + 1; while (out[at]?.milestone) at++; break; }
    out.splice(at, 0, { id: 'ms-' + m.id, name: m.name || '—', level: 0, start: d, finish: d, percent: m.done ? 100 : 0, milestone: true, critical: false });
  }
  return out;
}

/**
 * normalizePlan(doc, summary) ← { id, name, projectStart, tasks, summary, dates, task_count, overall_pct, health }
 * tasks: [{ id, name, level, start, finish, percent, duration, milestone, critical, owner }]
 * @param {any} doc      وثيقة الخطة من planner_projects.data
 * @param {any} [summary] الملخص من planner_plan_summaries.summary
 */
export function normalizePlan(doc, summary = null) {
  const raw = Array.isArray(doc?.tasks) ? doc.tasks.filter(Boolean) : [];
  let tasks = raw.map(t => ({
    id: t.id != null ? String(t.id) : null,
    name: String(t.name || '—'),
    level: Math.max(0, Number(t.level) || 0),
    start: isoDay(t.start ?? t._start),
    finish: isoDay(t.finish ?? t._finish),
    percent: pct(t.percent ?? t.pct),
    duration: Number(t.duration) || 0,
    milestone: !!t.milestone,
    critical: !!(t.critical ?? t._critical),
    owner: t.owner || t.resource || null,
    deps: Array.isArray(t.deps) ? t.deps : [],
    manualStart: t.manualStart || null
  }));

  let dates = 'none';
  const stored = tasks.filter((t, i) => !isSummaryAt(tasks, i) && t.start && t.finish).length;
  const leaves = tasks.filter((t, i) => !isSummaryAt(tasks, i)).length;
  if (leaves && stored >= Math.ceil(leaves / 2)) { dates = 'stored'; rollUp(tasks); }
  else if (summary?.phases?.some(p => p?.start)) { tasks = fromSummary(summary); dates = 'summary'; }
  else if (tasks.length) { schedule(doc, tasks); dates = tasks.some(t => t.start) ? 'computed' : 'none'; }

  const work = tasks.filter((t, i) => !isSummaryAt(tasks, i) && !t.milestone);
  let n = 0, d = 0;
  for (const t of work) { const w = Math.max(1, t.duration || 1); n += t.percent * w; d += w; }
  const overall = summary && Number.isFinite(Number(summary.pct)) ? pct(summary.pct) : (d ? Math.round(n / d) : 0);

  return {
    id: doc?.id != null ? String(doc.id) : null,
    name: String(doc?.name || summary?.name || ''),
    projectStart: isoDay(doc?.projectStart),
    tasks: tasks.map(({ deps, manualStart, _pctFixed, ...t }, i) => ({ ...t, isSummary: isSummaryAt(tasks, i) })),
    summary: summary || null,
    dates,
    task_count: Number(summary?.taskCount) || work.length + tasks.filter(t => t.milestone).length,
    overall_pct: overall,
    health: summary?.health || null
  };
}

/* ─── v6.31: المخطط والفعلي وخط الأساس (يستعملها التطبيق والدالة معاً) ─── */

const leafAt = (tasks, i) => !isSummaryAt(tasks, i);
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);

/* المتوقع إنجازه من مهمة حتى يوم ما (خطي بين بدايتها ونهايتها) */
function expectedAt(t, day) {
  if (!t.start || !t.finish || day < t.start) return 0;
  if (day >= t.finish) return 100;
  return (dayDiff(t.start, day) + 1) / Math.max(1, dayDiff(t.start, t.finish) + 1) * 100;
}
function workOf(plan) {
  const tasks = plan?.tasks || [];
  return tasks.filter((t, i) => leafAt(tasks, i) && !t.milestone);
}
const weightOf = (t) => Math.max(1, Number(t.duration) || (t.start && t.finish ? dayDiff(t.start, t.finish) + 1 : 1));

/** المخطط والفعلي ليوم واحد: { planned, actual } بالنسبة المئوية الصحيحة */
export function plannedActual(plan, day) {
  const work = workOf(plan);
  let n = 0, a = 0, d = 0;
  for (const t of work) { const w = weightOf(t); n += expectedAt(t, day) * w; a += pct(t.percent) * w; d += w; }
  return { planned: d ? Math.round(n / d) : 0, actual: d ? Math.round(a / d) : 0 };
}

/** منحنى المخطط: نقطة لكل فترة من بداية الخطة إلى نهايتها (steps نقاط على الأكثر) */
export function plannedCurve(plan, steps = 24) {
  const tasks = plan?.tasks || [];
  const st = tasks.map(t => t.start).filter(Boolean).sort();
  const fn = tasks.map(t => t.finish).filter(Boolean).sort();
  if (!st.length || !fn.length) return [];
  const a = st[0], b = fn[fn.length - 1];
  const span = Math.max(1, dayDiff(a, b));
  const n = Math.max(2, Math.min(steps, span + 1));
  const out = [];
  for (let i = 0; i < n; i++) {
    const day = new Date(Date.parse(a + 'T00:00:00Z') + Math.round(span * i / (n - 1)) * DAY).toISOString().slice(0, 10);
    out.push({ day, planned: plannedActual(plan, day).planned });
  }
  return out;
}

/** لقطة خط الأساس: تواريخ كل مهمة الآن */
export function baselineOf(plan, at = isoDay(Date.now())) {
  return { at, end: (plan?.tasks || []).map(t => t.finish).filter(Boolean).sort().pop() || null,
    tasks: (plan?.tasks || []).filter(t => t.id).map(t => ({ id: t.id, start: t.start, finish: t.finish })) };
}

/** الانزياح عن خط الأساس بالأيام: للمشروع كله ولكل مهمة لها id. موجب = تأخر */
export function baselineShift(plan, baseline) {
  if (!baseline?.tasks?.length) return null;
  const base = new Map(baseline.tasks.map(t => [String(t.id), t]));
  const byTask = new Map();
  for (const t of plan?.tasks || []) {
    const b = base.get(String(t.id));
    if (b?.finish && t.finish) byTask.set(String(t.id), dayDiff(b.finish, t.finish));
  }
  const end = (plan?.tasks || []).map(t => t.finish).filter(Boolean).sort().pop();
  return { end: baseline.end && end ? dayDiff(baseline.end, end) : null, byTask, at: baseline.at || null };
}
// ─── END plan-normalize.js ───
