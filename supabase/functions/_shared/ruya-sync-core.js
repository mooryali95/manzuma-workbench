/**
 * ruya-sync-core.js · منطق دالة ruya-sync بلا Deno ولا شبكة مباشرة (WP1–WP3)
 * index.ts يحقن: db (عميل الخدمة)، env، fetch، userAuth(authHeader) → { user, admin }.
 * فيُختبر المعالج كاملاً في node (tests/ruya-sync.test.mjs) بقاعدة وهمية في الذاكرة.
 *
 *  • الفشل يرد 502 (والمتطلبات الناقصة 503) لا 200، فيظهر في سجلات الجدولة والمراقبة.
 *  • أخطاء الكتالوج تُسجَّل في wb_ruya_sync_log (mode = catalog).
 *  • التعارض والمفقود يُوسمان بصف «غير متاح» حتى في أول مزامنة (بلا لقطة سابقة).
 *  • غير الحي (المؤرشف أو المحذوف بنفسه أو بالوراثة: العمل ← الخط ← المحفظة ← المجلس ← الكيان) لا يُزامن ولا يُقترح.
 *  • كتابة اللقطة مشروطة بأن الربط ما زال «مرتبطاً» بالمشروع نفسه (المحفّز في الترحيل يرفض غيره).
 *  • v6.76: أوامر التغيير (change_orders) تُخزَّن مؤقتاً في wb_ruya_change_orders لشاشة القرار، ومخاطر «رؤية» (risks)
 *    تُستورد إلى wb_risks مرة واحدة (إدراج الجديد فقط؛ ما حرّرته الحوكمة لا يُكتب فوقه). كلاهما اختياري: «رؤية» أو قاعدة
 *    بلا العملية أو الترحيل تُتجاوز فيها الخطوة بلا إفشال المزامنة.
 */
import { feedHeaders, suggestLinks, snapshotRow, snapshotChanged, unavailableRow, linkConflict, contractError, chunk, MAX_IDS, recordDecisionBody, DECISION_OK, changeOrderRow, riskImportRow } from './ruya-model.js';
import { lifeOf } from './lifecycle-model.js';

/* اسم ترحيل هذه الحزمة (يُثبَّت رقمه عند الدمج) */
export const LIVE_MIGRATION = 'v6_73_ruya_live.sql';
export const DEFAULT_FEED_URL = 'https://krhvqowmhthokqvmnvxj.supabase.co/functions/v1/finance-feed';
export const MODES = ['cron', 'now', 'catalog', 'check'];

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });

export function safeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/* خطأ بحالة HTTP (502 افتراضياً: الطرف الآخر أو القاعدة فشل) */
export class SyncError extends Error {
  constructor(message, { status = 502, code = 'sync_failed' } = {}) { super(message); this.status = status; this.code = code; }
}

/* رسائل أخطاء finance-feed بالعربية */
export function feedErrorMessage(status, out) {
  const code = out?.error || `http_${status}`;
  if (status === 404) return 'دالة finance-feed غير منشورة في «رؤية» بعد';
  if (code === 'bad_signature') return 'التوقيع مرفوض: السر RUYA_FEED_SECRET غير متطابق بين المشروعين';
  if (code === 'stale_timestamp') return 'فرق الوقت مع «رؤية» أكبر من 5 دقائق';
  if (code === 'replay') return 'رفضت «رؤية» الطلب مكرراً (replay): أعد المحاولة';
  if (code === 'not_configured') return 'السر RUYA_FEED_SECRET غير موضوع في «رؤية»';
  return `«رؤية» ردّت بخطأ: ${code}${out?.message ? ' — ' + out.message : ''}`;
}

const LIFE = 'status,archived_at,deleted_at';
/* المحذوف من الآباء يُعامَل مؤرشفاً في التوريث (نمط push-send) */
const asLife = (rows) => (rows || []).map((r) => (r.deleted_at ? { ...r, status: 'archived' } : r));

export function makeRuyaSync({ db, env = () => '', fetch: doFetch = globalThis.fetch, userAuth = async () => ({}), now = () => Date.now(), logger = console } = {}) {
  const FEED_URL = env('RUYA_FEED_URL') || DEFAULT_FEED_URL;
  const iso = () => new Date(now()).toISOString();

  async function caller(req, mode) {
    if (mode === 'cron') {
      const { data } = await db.rpc('wb_ruya_sync_secret');
      return safeEqual(req.headers.get('x-cron-secret') || '', String(data || '')) ? 'cron' : null;
    }
    const auth = req.headers.get('Authorization') || '';
    if (!auth.startsWith('Bearer ')) return null;
    const { user, admin } = (await userAuth(auth)) || {};
    return user && admin === true ? (user.email || user.id) : null;
  }

  /* طلب موقّع واحد إلى finance-feed (nonce جديد لكل طلب) */
  async function post(body) {
    const secret = env('RUYA_FEED_SECRET');
    if (secret.length < 32) throw new SyncError('السر RUYA_FEED_SECRET غير موضوع (أو أقصر من 32 حرفاً) في أسرار دوال الحوكمة', { status: 503, code: 'not_configured' });
    const raw = JSON.stringify(body);
    let res;
    try { res = await doFetch(FEED_URL, { method: 'POST', headers: await feedHeaders(secret, raw, { now: now() }), body: raw }); }
    catch (e) { throw new SyncError(`تعذّر الوصول إلى «رؤية»: ${e?.message || e}`); }
    let out = null;
    try { out = await res.json(); } catch { /* ليس JSON */ }
    return { res, out };
  }

  /* + فحص إصدار العقد */
  async function feed(body) {
    const { res, out } = await post(body);
    if (!res.ok || !out?.ok) throw new SyncError(feedErrorMessage(res.status, out), { code: out?.error || `http_${res.status}` });
    const ce = contractError(body.op, out);
    if (ce) throw new SyncError(ce, { code: 'contract_mismatch' });
    return out;
  }

  /* عملية إضافية في عقد v1: null إن لم تنشرها «رؤية» (bad_op) أو لم تُهيَّأ (not_configured) */
  async function optionalFeed(body) {
    const { res, out } = await post(body);
    if (out?.error === 'bad_op' || out?.error === 'not_configured') { logger.warn(`[ruya-sync] ${body.op} not available in Ruya`); return null; }
    if (!res.ok || !out?.ok) throw new SyncError(feedErrorMessage(res.status, out), { code: out?.error || `http_${res.status}` });
    const ce = contractError(body.op, out);
    if (ce) throw new SyncError(ce, { code: 'contract_mismatch' });
    return out;
  }

  /* v6.76: أوامر تغيير المشاريع المربوطة ← wb_ruya_change_orders (مفتاح الخدمة وحده يكتب).
     العمل من ربط الحوكمة لا مما تذكره «رؤية»؛ ما اختفى من «رؤية» لعمل حُدِّث يُحذف من الذاكرة المؤقتة. */
  async function cacheChangeOrders(byProject) {
    const r = { n_co: 0, n_co_err: 0 };
    const { error: te } = await db.from('wb_ruya_change_orders').select('id').limit(1);
    if (te) { logger.warn('[ruya-sync] change orders skipped:', te.message); return { ...r, co_skipped: true }; }
    for (const ids of chunk([...byProject.keys()], MAX_IDS)) {
      let out;
      try { out = await optionalFeed({ op: 'change_orders', project_ids: ids }); }
      catch (e) { if (e instanceof SyncError && e.code === 'not_configured') throw e; r.n_co_err++; logger.error('[ruya-sync] change_orders', e?.message); continue; }
      if (!out) return { ...r, co_skipped: true };
      const at = iso();
      const seen = new Map();   /* item_id ← معرّفات الأوامر الحالية */
      for (const pid of ids) seen.set(String(byProject.get(pid).item_id), new Set());
      for (const c of out.change_orders || []) {
        const link = byProject.get(String(c.project_id || '').toLowerCase()) || byProject.get(String(c.project_id));
        const row = link ? changeOrderRow(c, link.item_id, out.as_of || at, at) : null;
        if (!row) continue;
        const { error: ue } = await db.from('wb_ruya_change_orders').upsert(row, { onConflict: 'id' });
        if (ue) { r.n_co_err++; logger.error('[ruya-sync] co', row.id, ue.message); continue; }
        seen.get(row.item_id)?.add(row.id);
        r.n_co++;
      }
      for (const [itemId, keep] of seen) {
        const { data: old } = await db.from('wb_ruya_change_orders').select('id').eq('item_id', itemId);
        for (const o of old || []) if (!keep.has(String(o.id))) await db.from('wb_ruya_change_orders').delete().eq('id', o.id);
      }
    }
    return r;
  }

  /* RD-1 (v6.76): مخاطر «رؤية» ← wb_risks. الإدراج للجديد فقط (ignoreDuplicates على ruya_risk_id):
     بعد الاستيراد تملك الحوكمة الخطر (و«رؤية» تجمّده)، فلا يُكتب فوق ما حرّرته أو حذفته.
     خطر المشروع يُستورد إلى العمل المربوط به فعلاً (الحي)؛ خطر المحفظة بلا عمل يُعدّ ولا يُستورد (السجل لكل عمل). */
  async function importRisks(byProject, live) {
    const r = { n_risk_new: 0, n_risk_skipped: 0, n_risk_err: 0 };
    const { error: te } = await db.from('wb_risks').select('id,ruya_risk_id').limit(1);
    if (te) { logger.warn('[ruya-sync] risks skipped:', te.message); return { ...r, risk_skipped: true }; }
    let out;
    try { out = await optionalFeed({ op: 'risks' }); }
    catch (e) { if (e instanceof SyncError && e.code === 'not_configured') throw e; logger.error('[ruya-sync] risks', e?.message); return { ...r, n_risk_err: 1 }; }
    if (!out) return { ...r, risk_skipped: true };
    const at = iso();
    const rows = [];
    for (const k of out.risks || []) {
      const link = k.project_id ? byProject.get(String(k.project_id).toLowerCase()) || byProject.get(String(k.project_id)) : null;
      const itemId = link && (!k.gov_item_id || String(k.gov_item_id) === String(link.item_id)) && live.has(String(link.item_id)) ? link.item_id : null;
      const row = riskImportRow(k, itemId, at);
      if (row) rows.push(row); else r.n_risk_skipped++;
    }
    for (const part of chunk(rows, MAX_IDS)) {
      const { data, error } = await db.from('wb_risks').upsert(part, { onConflict: 'ruya_risk_id', ignoreDuplicates: true }).select('id');
      if (error) { r.n_risk_err++; logger.error('[ruya-sync] risks import', error.message); continue; }
      r.n_risk_new += (data || []).length;
    }
    return r;
  }

  /* RD-2 (v6.75): قرارات اعتماد أوامر التغيير ← «رؤية» تختم gov_decision_id (record_decision).
     الحوكمة الكاتب الوحيد؛ المصدر عرض wb_gov_change_decisions_due (مربوط، معتمد، غير مُبطَل، لم يُسجَّل).
     قاعدة بلا ترحيل v6_75 أو «رؤية» بلا العملية: تُتجاوز الخطوة بلا إفشال المزامنة. */
  async function pushDecisions(live = null) {
    const r = { n_dec_ok: 0, n_dec_refused: 0, n_dec_err: 0 };
    const { data, error } = await db.from('wb_gov_change_decisions_due').select('*');
    if (error) { logger.warn('[ruya-sync] decisions skipped:', error.message); return { ...r, skipped: true }; }
    for (const row of data || []) {
      if (live && !live.has(String(row.gov_item_id))) continue;
      const body = recordDecisionBody(row);
      if (!body) { r.n_dec_err++; continue; }
      let result;
      try {
        const { res, out } = await post(body);
        if (res.status === 400 && out?.error === 'bad_op') { logger.warn('[ruya-sync] record_decision not deployed in Ruya'); return { ...r, skipped: true }; }
        if (!res.ok && !out?.result) throw new SyncError(feedErrorMessage(res.status, out), { code: out?.error || `http_${res.status}` });
        result = String(out?.result || 'unknown').slice(0, 40);
      } catch (e) {
        if (e instanceof SyncError && e.code === 'not_configured') throw e;
        r.n_dec_err++; logger.error('[ruya-sync] decision', row.gov_decision_id, e?.message); continue;
      }
      if (DECISION_OK.includes(result)) r.n_dec_ok++; else r.n_dec_refused++;
      const { error: we } = await db.from('wb_ruya_decision_push').upsert({ decision_id: String(row.gov_decision_id),
        change_order_id: body.change_order_id, result, pushed_at: iso() }, { onConflict: 'decision_id' });
      if (we) { r.n_dec_err++; logger.error('[ruya-sync] decision log', we.message); }
    }
    return r;
  }

  async function log(mode, ok, error, c = {}) {
    const { error: le } = await db.from('wb_ruya_sync_log').insert({ mode, ok, error: error ? String(error).slice(0, 500) : null,
      n_ok: c.n_ok || 0, n_missing: c.n_missing || 0, n_conflict: c.n_conflict || 0, n_unavailable: c.n_unavailable || 0, n_err: c.n_err || 0 });
    if (le) logger.error('[ruya-sync] log', le.message);
  }

  /* المتطلبات: الترحيلان v6_72 و LIVE_MIGRATION (wb_ruya_preflight يعيد الناقص بالاسم) */
  async function preflight() {
    const { data, error } = await db.rpc('wb_ruya_preflight');
    if (error) throw new SyncError(`الدالة wb_ruya_preflight غير موجودة: شغّل migrations/v6_72_ruya_link.sql ثم migrations/${LIVE_MIGRATION}`, { status: 503, code: 'preflight' });
    const missing = Array.isArray(data) ? data.filter(Boolean) : [];
    if (missing.length) throw new SyncError(`ينقص في قاعدة الحوكمة: ${missing.join('، ')} (docs/RUYA_LINK_SETUP.md)`, { status: 503, code: 'preflight' });
  }

  /* الأعمال الحية مع كيانها: العنصر ← المفهوم ← المجلس ← الكيان (المؤرشف والمحذوف بالوراثة خارجها) */
  async function worksWithOrg() {
    const [it, co, pf, cn, og] = await Promise.all([
      db.from('wb_items').select(`id,name,parent_id,portfolio_override_id,is_active,${LIFE}`).eq('is_active', true),
      db.from('wb_concepts').select(`id,council_id,portfolio_id,${LIFE}`),
      db.from('wb_portfolios').select(`id,council_id,${LIFE}`),
      db.from('wb_councils').select(`id,org_id,${LIFE}`),
      db.from('wb_orgs').select(`id,ruya_company_id,${LIFE}`),
    ]);
    const bad = [it, co, pf, cn].find((r) => r.error);
    if (bad) throw new SyncError('تعذّر تحميل هيكل الأعمال: ' + bad.error.message);
    const orgs = og.error ? [] : og.data || [];
    const life = lifeOf({ orgs: asLife(orgs), councils: asLife(cn.data), portfolios: asLife(pf.data), concepts: asLife(co.data) });
    const pfCouncil = new Map((pf.data || []).map((p) => [String(p.id), p.council_id]));
    const councilOf = new Map((co.data || []).map((c) => [String(c.id), String(c.council_id ?? pfCouncil.get(String(c.portfolio_id)) ?? '')]));
    const orgOf = new Map((cn.data || []).map((c) => [String(c.id), c.org_id ?? null]));
    return {
      orgs,
      works: (it.data || []).filter((i) => i.is_active !== false && life.isLive('projects', i))
        .map((i) => ({ id: String(i.id), name: i.name, org_id: orgOf.get(councilOf.get(String(i.parent_id)) || '') ?? null })),
    };
  }

  async function sync() {
    await preflight();
    const { data: links, error } = await db.from('wb_finance_links').select('item_id,ruya_project_id,decided_by,decided_at').eq('status', 'linked');
    if (error) throw new SyncError('تعذّر قراءة wb_finance_links: ' + error.message);
    const { works } = await worksWithOrg();
    const live = new Set(works.map((w) => w.id));
    let nSkipped = 0;
    const byProject = new Map();
    for (const l of links || []) {
      if (!live.has(String(l.item_id))) { nSkipped++; continue; }   /* غير الحي لا يُزامن */
      byProject.set(String(l.ruya_project_id), l);
    }
    const { data: prevRows, error: pe } = await db.from('wb_fin_snapshot').select('*');
    if (pe) throw new SyncError('تعذّر قراءة wb_fin_snapshot: ' + pe.message);
    const prev = new Map((prevRows || []).map((r) => [String(r.item_id), r]));
    let nOk = 0, nMissing = 0, nConflict = 0, nUnavailable = 0, nErr = 0;

    /* اللقطة + سجلها (السجل دليل التدقيق: فشل كتابته خطأ لا يُتجاوز).
       الكتابة مشروطة بالربط: المحفّز يُسقط الصف إن فُكّ الربط أثناء الدورة، فلا يُكتب سجل له. */
    async function write(link, row, payload, histAsOf = row.as_of) {
      const changed = snapshotChanged(prev.get(row.item_id), row);
      const { data: up, error: ue } = await db.from('wb_fin_snapshot').upsert(row, { onConflict: 'item_id' }).select('item_id');
      if (ue) throw ue;
      if (!up || !up.length) { nSkipped++; return false; }
      if (changed) {
        const { error: he } = await db.from('wb_fin_history').upsert({ item_id: row.item_id, as_of: histAsOf, payload,
          ruya_project_id: link.ruya_project_id, decided_by: link.decided_by ?? null, decided_at: link.decided_at ?? null },
          { onConflict: 'item_id,as_of', ignoreDuplicates: true });
        if (he) throw he;
      }
      prev.set(row.item_id, row);
      return true;
    }
    /* «غير متاح»: المبالغ تُفرَّغ ويُوسم السبب؛ بلا لقطة سابقة يُنشأ الصف (أول مزامنة) */
    async function markUnavailable(link, flag, at, feedAsOf) {
      const row = unavailableRow(prev.get(String(link.item_id)), flag, at, { item_id: link.item_id, ruya_project_id: link.ruya_project_id, as_of: feedAsOf });
      nUnavailable++;
      if (row) await write(link, row, { unavailable: flag, ruya_project_id: link.ruya_project_id }, feedAsOf || at);
    }

    for (const ids of chunk([...byProject.keys()], MAX_IDS)) {
      const r = await feed({ op: 'summaries', project_ids: ids });
      const at = iso();
      for (const pid of r.missing || []) {
        const link = byProject.get(String(pid));
        nMissing++;
        if (!link) continue;
        try { await markUnavailable(link, 'missing_in_ruya', at, r.as_of); }
        catch (e) { nErr++; logger.error('[ruya-sync] missing', link.item_id, e?.message); }
      }
      for (const s of r.summaries || []) {
        const link = byProject.get(String(s.project_id));
        if (!link) continue;
        const itemId = String(link.item_id);
        try {
          /* «رؤية» تذكر عملاً آخر لهذا المشروع: لا أرقام حتى يتفق الطرفان، والصف يُوسم */
          if (linkConflict(s, itemId)) {
            nConflict++;
            logger.warn('[ruya-sync] conflict', { project_id: s.project_id, gov_item_id: s.gov_item_id, item_id: itemId });
            await markUnavailable(link, 'link_conflict', at, r.as_of);
            continue;
          }
          const row = snapshotRow(itemId, s, r.as_of, at);
          if (!row) { await markUnavailable(link, 'non_sar_currency', at, r.as_of); continue; }
          if (await write(link, row, s)) nOk++;
        } catch (e) {
          nErr++;   /* صف واحد لا يوقف الدفعة */
          logger.error('[ruya-sync] row', itemId, e?.message);
        }
      }
    }
    const dec = await pushDecisions(live);
    const cos = await cacheChangeOrders(byProject);
    const rk = await importRisks(byProject, live);
    return { ok: true, linked: byProject.size, ...dec, ...cos, ...rk, n_ok: nOk, n_missing: nMissing, n_conflict: nConflict, n_unavailable: nUnavailable, n_err: nErr, n_skipped: nSkipped };
  }

  /* الكتالوج + الاقتراحات: لا اقتراح لعمل غير حي، ولا لعمل له قرار، ولا لمشروع مربوط */
  async function catalog() {
    await preflight();
    const [c, p] = await Promise.all([feed({ op: 'companies' }), feed({ op: 'projects' })]);
    const [{ data: links, error: le }, { works, orgs }] = await Promise.all([db.from('wb_finance_links').select('*'), worksWithOrg()]);
    if (le) throw new SyncError('تعذّر قراءة wb_finance_links: ' + le.message);
    const company = new Map(orgs.map((o) => [String(o.id), o.ruya_company_id || null]));
    const sugg = suggestLinks({ items: works, projects: p.projects || [], links: links || [], companyOf: (oid) => company.get(String(oid)) || null });
    if (sugg.length) {
      const { error: se } = await db.from('wb_finance_links').upsert(sugg.map((s) => ({ ...s, status: 'suggested', updated_at: iso() })),
        { onConflict: 'item_id', ignoreDuplicates: true });
      if (se) throw new SyncError('تعذّر حفظ اقتراحات الربط: ' + se.message);
    }
    return { ok: true, as_of: p.as_of, companies: c.companies || [], projects: p.projects || [], suggestions: sugg };
  }

  async function handle(req) {
    if (req.method === 'OPTIONS') return json({ ok: true });
    if (req.method !== 'POST') return json({ ok: false, error: 'POST فقط' }, 405);
    let mode = 'now';
    try { const b = await req.json(); mode = String(b?.mode || 'now'); } catch { /* افتراضي */ }
    if (!MODES.includes(mode)) return json({ ok: false, error: 'وضع غير معروف' }, 400);
    const by = await caller(req, mode);
    if (!by) return json({ ok: false, error: 'غير مصرّح' }, 401);

    if (mode === 'check') {
      const { data } = await db.from('wb_ruya_sync_log').select('*').order('id', { ascending: false }).limit(1).maybeSingle();
      const pre = await db.rpc('wb_ruya_preflight');
      return json({ ok: true, configured: env('RUYA_FEED_SECRET').length >= 32, feed_url: FEED_URL, last: data || null,
        missing: pre.error ? [`wb_ruya_preflight (${LIVE_MIGRATION})`] : pre.data || [] });
    }
    try {
      if (mode === 'catalog') return json(await catalog());
      const r = await sync();
      await log(mode, true, null, r);
      return json(r);
    } catch (e) {
      const msg = e?.message || String(e);
      const status = e instanceof SyncError ? e.status : 502;
      logger.error('[ruya-sync]', mode, msg);
      await log(mode, false, msg).catch(() => {});
      return json({ ok: false, error: msg, code: e?.code || 'sync_failed' }, status);
    }
  }

  return { handle, feed, post, optionalFeed, pushDecisions, cacheChangeOrders, importRisks, sync, catalog, preflight, worksWithOrg, caller, log, FEED_URL };
}
