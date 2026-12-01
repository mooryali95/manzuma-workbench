// @ts-nocheck — يستورد وحدات JS المشتركة؛ فُحص منطقها باختبارات node (tests/plan-ops.test.mjs)
// ═══════════════════════════════════════════════════════════════
// plan-edit (v6.41) · تعديل خطة المخطِّط من اللوحة
//
// المخطِّط يبقى المرجع. هذه الدالة وحدها تكتب فيه، بمفتاح PLANNER_SERVICE_KEY
// نفسه الذي تقرأ به planner-sync، ولا يلمس المتصفح قاعدة المخطِّط.
//
// POST /functions/v1/plan-edit
//   { "action": "load", "planId": "…" }
//       ← الخطة طازجة من المخطِّط بتواريخ محركه، ودور المستخدم فيها.
//   { "action": "save", "planId": "…", "base": <ختم الخطة الذي انطلق منه>, "ops": [...] }
//       ← تُطبَّق العمليات على أحدث نسخة (plan-ops.js). إن غيّر غيرنا حقلاً
//         عدّلناه نُعيد «تعارض» ولا نكتب. وإلا نكتب بشرط الختم، ونعيد الجدولة
//         بمحرك المخطِّط، ونحدّث ملخصه ونسخة wb_plans، ونسجّل في wb_audit_log.
//
// الصلاحية: محرّر في اللوحة (wb_can_write) **و** مالك الخطة أو محرّر فيها في
// المخطِّط، يُعرف ببريده في planner_profiles. من لا حساب له هناك يقرأ فقط.
//
// النشر: supabase functions deploy plan-edit --no-verify-jwt (آلياً من GitHub)
// ═══════════════════════════════════════════════════════════════

import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { applyOps, viewOf, describeChanges, summarizePlan, MAX_OPS } from "../_shared/plan-ops.js";
import { normalizePlan } from "../_shared/plan-normalize.js";
import { eventsSince, structureEvents } from "../_shared/plan-events.js";
import { withCors } from "../_shared/cors.js";

/* v6.57: CORS مقيّد بالأصل (_shared/cors.js) يُضاف لكل ردّ عبر withCors؛ الطلب بلا Origin يُخدَم بلا ACAO */
const CORS_OPTS = { allowHeaders: "authorization, x-client-info, apikey, content-type" };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

const env = (k: string) => Deno.env.get(k) || "";
const PLANNER_URL = env("PLANNER_URL") || "https://eormhcupwgwpllhrfxxg.supabase.co";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const plannerKey = env("PLANNER_SERVICE_KEY");
const planner = plannerKey ? createClient(PLANNER_URL, plannerKey, { auth: { persistSession: false } }) : null;

/* المستخدم في اللوحة: بريده وهل يكتب */
async function caller(req: Request) {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return null;
  const user = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
    auth: { persistSession: false }, global: { headers: { Authorization: auth } },
  });
  const [{ data: u }, { data: canRead }, { data: canWrite }] = await Promise.all([
    user.auth.getUser(), user.rpc("wb_can_read"), user.rpc("wb_can_write"),
  ]);
  if (!u?.user || !canRead) return null;
  /* v6.55: الربط بحساب المخطِّط بالبريد يشترط تأكيده — كما في planner-sso */
  if (!u.user.email || !u.user.email_confirmed_at) return { unconfirmed: true, email: "", canWrite: false };
  return { unconfirmed: false, email: String(u.user.email || "").toLowerCase(), canWrite: !!canWrite };
}

/* دوره في هذه الخطة داخل المخطِّط: owner | edit | view | null */
async function plannerRole(email: string, planId: string, owner: string) {
  if (!email) return null;
  const { data: prof } = await planner.from("planner_profiles").select("id,role,status")
    .ilike("email", email.replace(/[%_\\]/g, "\\$&")).eq("status", "approved").limit(1).maybeSingle();
  if (!prof) return null;
  if (prof.id === owner || prof.role === "owner") return "owner";
  const { data: sh } = await planner.from("planner_project_shares").select("permission")
    .eq("project_id", planId).eq("shared_with", prof.id).maybeSingle();
  return sh?.permission || null;
}

const readPlan = async (planId: string) => {
  const { data, error } = await planner.from("planner_projects").select("id,name,data,updated,owner").eq("id", planId).maybeSingle();
  if (error) throw new Error("تعذّرت القراءة من المخطِّط: " + error.message);
  return data;
};

const roleNote = (role: string | null, canWrite: boolean) =>
  !canWrite ? "صلاحيتك في اللوحة قراءة فقط"
  : !role ? "لا حساب لبريدك في المخطِّط بصلاحية على هذه الخطة. اطلب من مالكها مشاركتها معك محرّراً"
  : role === "view" ? "صلاحيتك في هذه الخطة قراءة فقط في المخطِّط"
  : null;

Deno.serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") return json({ ok: true });
  if (req.method !== "POST") return json({ ok: false, error: "POST فقط" }, 405);
  if (!planner) return json({ ok: false, error: "مفتاح المخطِّط غير مضبوط (PLANNER_SERVICE_KEY)" });

  let body: any = {};
  try { body = await req.json(); } catch { /* فارغ */ }
  const action = String(body?.action || "");
  const planId = String(body?.planId || "");
  if (!["load", "save"].includes(action) || !planId) return json({ ok: false, error: "طلب غير صالح" }, 400);

  const who = await caller(req);
  if (!who) return json({ ok: false, error: "غير مصرّح" }, 401);
  if (who.unconfirmed) return json({ ok: false, error: "أكّد بريدك الإلكتروني أولاً لربط حسابك بالمخطِّط" }, 403);

  try {
    let row = await readPlan(planId);
    if (!row) return json({ ok: false, error: "الخطة لم تعد موجودة في المخطِّط" });
    const role = await plannerRole(who.email, planId, row.owner);
    const canEdit = who.canWrite && (role === "owner" || role === "edit");

    if (action === "load") {
      return json({ ok: true, plan: { id: row.id, name: row.name || row.data?.name || "", updated: row.updated,
        projectStart: row.data?.projectStart || null, calendar: row.data?.calendar || null, uid: row.data?.uid ?? null }, role, canEdit, note: roleNote(role, who.canWrite),
        tasks: viewOf(row.data) });
    }

    /* ─── save ─── */
    if (!canEdit) return json({ ok: false, error: roleNote(role, who.canWrite) || "غير مصرّح بالتعديل" }, 403);
    const ops = Array.isArray(body.ops) ? body.ops : [];
    if (!ops.length || ops.length > MAX_OPS) return json({ ok: false, error: "عدد التعديلات غير صالح" }, 400);
    const base = body.base ?? null;

    /* الكتابة مشروطة بالختم الذي قرأناه؛ إن سبقنا أحد بين القراءة والكتابة نعيد المحاولة على الأحدث */
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt) row = await readPlan(planId);
      if (!row) return json({ ok: false, error: "الخطة حُذفت من المخطِّط" });
      const at = Math.max(Date.now(), (Number(row.updated) || 0) + 1);
      const r = applyOps(row.data, ops, { by: who.email, at });
      if (r.conflicts.length || r.errors.length) {
        return json({ ok: false, conflicts: r.conflicts, errors: r.errors, updated: row.updated, uid: row.data?.uid ?? null, tasks: viewOf(row.data) });
      }
      const doc = r.doc;
      const { data: done, error } = await planner.from("planner_projects")
        .update({ data: doc, name: doc.name || row.name, updated: doc.updated })
        .eq("id", planId).eq("updated", row.updated).select("id");
      if (error) throw new Error("تعذّرت الكتابة في المخطِّط: " + error.message);
      if (!done?.length) continue;

      /* ما بعد الكتابة: لا يُسقط الحفظ إن تعثّر، فالمزامنة الدورية تلحق به */
      const summary = summarizePlan(doc, new Date());
      const sumAt = new Date().toISOString();
      const after = await Promise.allSettled([
        planner.from("planner_plan_summaries").upsert({ project_id: planId, summary, updated_at: sumAt }),
        (async () => {
          const n = normalizePlan({ ...doc, id: planId, name: doc.name || row.name }, summary);
          await db.from("wb_plans").update({ name: n.name, data: n, task_count: n.task_count, overall_pct: n.overall_pct,
            health: n.health, dates_source: n.dates, synced_at: sumAt, planner_updated: `${doc.updated}|${sumAt}` }).eq("id", planId);
        })(),
        db.from("wb_plan_events").upsert([
          ...eventsSince(doc, at - 1, { planId, via: "dash" }),
          ...structureEvents(r, { planId, by: who.email, at }),
        ], { onConflict: "plan_id,task_id,at,kind,label", ignoreDuplicates: true }),
        db.from("wb_audit_log").insert({ action: "plan_edit", entity_type: "plan", entity_id: planId, actor: who.email,
          summary_ar: `تعديل خطة «${doc.name || row.name}» من اللوحة: ${describeChanges(r)}`.slice(0, 1000) }),
      ]);
      after.forEach((a) => { if (a.status === "rejected") console.warn("plan-edit after-save", a.reason); });

      return json({ ok: true, updated: doc.updated, merged: base != null && String(base) !== String(row.updated),
        summary: describeChanges(r), refs: r.refs, uid: doc.uid, tasks: viewOf(doc) });
    }
    return json({ ok: false, error: "الخطة تُعدَّل الآن بكثافة في المخطِّط. أعد المحاولة بعد لحظة" });
  } catch (e) {
    return json({ ok: false, error: (e as Error).message || "خطأ غير معروف" });
  }
}, CORS_OPTS));
