// @ts-nocheck — يُنشر من GitHub Actions (deploy-functions.yml)؛ فُحصت أنواعه قبل الدمج
// ═══════════════════════════════════════════════════════════════
// ruya-sync (المرحلة 2) · قراءة الأرقام المالية من «رؤية» إلى الحوكمة
//
// اتجاه واحد وقراءة فقط: تطلب من دالة «رؤية» finance-feed (عقد التكامل v1، توقيع HMAC-SHA256)
// وتكتب في wb_fin_snapshot و wb_fin_history و wb_ruya_sync_log بمفتاح الخدمة. لا كتابة في «رؤية».
// الهوية من الحوكمة: «رؤية» تحفظ معرّفاتنا فقط، ونحن نحفظ ruya_project_id في wb_finance_links.
//
// POST /functions/v1/ruya-sync
//   { "mode": "cron" }     المؤقت كل 15 دقيقة (ترويسة x-cron-secret = wb_ruya_sync_secret())
//   { "mode": "now" }      المالك: «حدّث الآن»
//   { "mode": "catalog" }  المالك: شركات ومشاريع «رؤية» + اقتراحات الربط (تُحفظ «اقتراحاً»)
//   { "mode": "check" }    المالك: آخر سجل، وهل السر موضوع
//
// النشر:   supabase functions deploy ruya-sync --no-verify-jwt
// الأسرار: RUYA_FEED_SECRET (إلزامي، ≥ 32 بايت، مطابق لسر «رؤية»)، RUYA_FEED_URL (اختياري).
// الخطوات: docs/RUYA_LINK_SETUP.md
// ═══════════════════════════════════════════════════════════════

import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { withCors } from "../_shared/cors.js";
import { feedHeaders, suggestLinks, snapshotRow, snapshotChanged, unavailableRow, linkConflict, chunk, MAX_IDS } from "../_shared/ruya-model.js";

const CORS_OPTS = { allowHeaders: "authorization, x-client-info, apikey, content-type, x-cron-secret" };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
const env = (k: string) => Deno.env.get(k) || "";
const FEED_URL = env("RUYA_FEED_URL") || "https://krhvqowmhthokqvmnvxj.supabase.co/functions/v1/finance-feed";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function caller(req: Request, mode: string): Promise<string | null> {
  if (mode === "cron") {
    const { data } = await db.rpc("wb_ruya_sync_secret");
    return safeEqual(req.headers.get("x-cron-secret") || "", String(data || "")) ? "cron" : null;
  }
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return null;
  const user = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
    auth: { persistSession: false }, global: { headers: { Authorization: auth } },
  });
  const [{ data: u }, { data: admin }] = await Promise.all([user.auth.getUser(), user.rpc("wb_is_admin")]);
  return u?.user && admin === true ? (u.user.email || u.user.id) : null;
}

/* طلب موقّع واحد إلى finance-feed (nonce جديد لكل طلب) */
async function feed(body: Record<string, unknown>) {
  const secret = env("RUYA_FEED_SECRET");
  if (secret.length < 32) throw new Error("السر RUYA_FEED_SECRET غير موضوع (أو أقصر من 32 حرفاً) في أسرار دوال الحوكمة");
  const raw = JSON.stringify(body);
  const res = await fetch(FEED_URL, { method: "POST", headers: await feedHeaders(secret, raw), body: raw });
  let out: any = null;
  try { out = await res.json(); } catch { /* ليس JSON */ }
  if (!res.ok || !out?.ok) {
    const code = out?.error || `http_${res.status}`;
    if (res.status === 404) throw new Error("دالة finance-feed غير منشورة في «رؤية» بعد");
    if (code === "bad_signature") throw new Error("التوقيع مرفوض: السر RUYA_FEED_SECRET غير متطابق بين المشروعين");
    if (code === "stale_timestamp") throw new Error("فرق الوقت مع «رؤية» أكبر من 5 دقائق");
    throw new Error(`«رؤية» ردّت بخطأ: ${code}${out?.message ? " — " + out.message : ""}`);
  }
  return out;
}

async function log(mode: string, ok: boolean, error: string | null, c: Record<string, number> = {}) {
  await db.from("wb_ruya_sync_log").insert({ mode, ok, error: error ? error.slice(0, 500) : null,
    n_ok: c.n_ok || 0, n_missing: c.n_missing || 0, n_conflict: c.n_conflict || 0, n_unavailable: c.n_unavailable || 0, n_err: c.n_err || 0 });
}

/* الأعمال مع كيانها: العنصر ← المفهوم ← المجلس ← الكيان */
async function worksWithOrg() {
  const [it, co, cn] = await Promise.all([
    db.from("wb_items").select("id,name,parent_id").eq("is_active", true),
    db.from("wb_concepts").select("id,council_id"),
    db.from("wb_councils").select("id,org_id"),
  ]);
  if (it.error) throw it.error;
  const councilOf = new Map((co.data || []).map((c) => [String(c.id), String(c.council_id ?? "")]));
  const orgOf = new Map((cn.data || []).map((c) => [String(c.id), c.org_id ?? null]));
  return (it.data || []).map((i) => ({ id: String(i.id), name: i.name, org_id: orgOf.get(councilOf.get(String(i.parent_id)) || "") ?? null }));
}

async function sync() {
  const { data: links, error } = await db.from("wb_finance_links").select("item_id,ruya_project_id,decided_by,decided_at").eq("status", "linked");
  if (error) throw new Error("جدول wb_finance_links غير موجود: شغّل migrations/v6_72_ruya_link.sql");
  const byProject = new Map((links || []).map((l) => [String(l.ruya_project_id), l]));
  const { data: prevRows } = await db.from("wb_fin_snapshot").select("*");
  const prev = new Map((prevRows || []).map((r) => [String(r.item_id), r]));
  let nOk = 0, nMissing = 0, nConflict = 0, nUnavailable = 0, nErr = 0;

  /* اللقطة + سجلها (السجل دليل التدقيق: فشل كتابته خطأ لا يُتجاوز) */
  async function write(link: any, row: any, payload: unknown, histAsOf: string = row.as_of) {
    const changed = snapshotChanged(prev.get(row.item_id), row);
    const { error: ue } = await db.from("wb_fin_snapshot").upsert(row, { onConflict: "item_id" });
    if (ue) throw ue;
    if (changed) {
      const { error: he } = await db.from("wb_fin_history").upsert({ item_id: row.item_id, as_of: histAsOf, payload,
        ruya_project_id: link.ruya_project_id, decided_by: link.decided_by ?? null, decided_at: link.decided_at ?? null },
        { onConflict: "item_id,as_of", ignoreDuplicates: true });
      if (he) throw he;
    }
    prev.set(row.item_id, row);
  }
  /* لقطة لم تعد صالحة: تُفرَّغ مبالغها وتُوسم (تظهر «غير متاح» لا «قديمة») */
  /* as_of اللقطة يبقى تاريخ آخر رقم صالح؛ السجل يُؤرَّخ بوقت الرد */
  async function markUnavailable(link: any, flag: string, now: string, feedAsOf: string) {
    const row = unavailableRow(prev.get(String(link.item_id)), flag, now);
    nUnavailable++;
    if (row) await write(link, row, { unavailable: flag, ruya_project_id: link.ruya_project_id }, feedAsOf);
  }

  for (const ids of chunk([...byProject.keys()], MAX_IDS)) {
    const r = await feed({ op: "summaries", project_ids: ids });
    const now = new Date().toISOString();
    for (const pid of r.missing || []) {
      const link = byProject.get(String(pid));
      nMissing++;
      if (!link) continue;
      try { await markUnavailable(link, "missing_in_ruya", now, r.as_of); }
      catch (e) { nErr++; console.error("[ruya-sync] missing", link.item_id, (e as Error)?.message); }
    }
    for (const s of r.summaries || []) {
      const link = byProject.get(String(s.project_id));
      if (!link) continue;
      const itemId = String(link.item_id);
      try {
        /* «رؤية» تذكر عملاً آخر لهذا المشروع: لا كتابة حتى يتفق الطرفان */
        if (linkConflict(s, itemId)) {
          nConflict++;
          console.warn("[ruya-sync] conflict", { project_id: s.project_id, gov_item_id: s.gov_item_id, item_id: itemId });
          continue;
        }
        const row = snapshotRow(itemId, s, r.as_of, now);
        if (!row) { await markUnavailable(link, "non_sar_currency", now, r.as_of); continue; }
        await write(link, row, s);
        nOk++;
      } catch (e) {
        nErr++;   /* صف واحد لا يوقف الدفعة */
        console.error("[ruya-sync] row", itemId, (e as Error)?.message);
      }
    }
  }
  return { ok: true, linked: byProject.size, n_ok: nOk, n_missing: nMissing, n_conflict: nConflict, n_unavailable: nUnavailable, n_err: nErr };
}

/* الكتالوج + الاقتراحات: الاقتراح لا يُنشأ لعمل له قرار، ولا لمشروع مربوط */
async function catalog() {
  const [c, p] = await Promise.all([feed({ op: "companies" }), feed({ op: "projects" })]);
  const [{ data: links }, { data: orgs }, works] = await Promise.all([
    db.from("wb_finance_links").select("*"), db.from("wb_orgs").select("id,ruya_company_id"), worksWithOrg(),
  ]);
  const company = new Map((orgs || []).map((o) => [String(o.id), o.ruya_company_id || null]));
  const sugg = suggestLinks({ items: works, projects: p.projects || [], links: links || [], companyOf: (oid: string) => company.get(String(oid)) || null });
  if (sugg.length) {
    await db.from("wb_finance_links").upsert(sugg.map((s) => ({ ...s, status: "suggested", updated_at: new Date().toISOString() })),
      { onConflict: "item_id", ignoreDuplicates: true });
  }
  return { ok: true, as_of: p.as_of, companies: c.companies || [], projects: p.projects || [], suggestions: sugg };
}

Deno.serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") return json({ ok: true });
  if (req.method !== "POST") return json({ ok: false, error: "POST فقط" }, 405);
  let mode = "now";
  try { const b = await req.json(); mode = String(b?.mode || "now"); } catch { /* افتراضي */ }
  if (!["cron", "now", "catalog", "check"].includes(mode)) return json({ ok: false, error: "وضع غير معروف" }, 400);
  const by = await caller(req, mode);
  if (!by) return json({ ok: false, error: "غير مصرّح" }, 401);

  if (mode === "check") {
    const { data } = await db.from("wb_ruya_sync_log").select("*").order("id", { ascending: false }).limit(1).maybeSingle();
    return json({ ok: true, configured: env("RUYA_FEED_SECRET").length >= 32, feed_url: FEED_URL, last: data || null });
  }
  try {
    if (mode === "catalog") return json(await catalog());
    const r = await sync();
    await log(mode, true, null, r);
    return json(r);
  } catch (e) {
    const msg = (e as Error)?.message || String(e);
    if (mode !== "catalog") await log(mode, false, msg);
    return json({ ok: false, error: msg }, 200);
  }
}, CORS_OPTS));
