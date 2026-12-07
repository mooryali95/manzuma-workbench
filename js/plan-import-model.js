/**
 * plan-import-model.js  (S2 — docs/ROADMAP_2027.md، E2)
 * استيراد «الجدول الزمني 2027» إلى المنظومة. دوال نقية بلا DOM (مختبرة في tests/plan-import-model.test.mjs):
 *  - matchPlan: يطابق كل صف بما في المنظومة ← مطابَق | جديد | غير مطابق | متخطّى (لا يُكتب فوق شيء).
 *  - buildOps: عمليات الإنشاء بالترتيب (الخط ثم العمل ثم مراحله ومعالمه)، كلها «مقترح للنقاش» وبدفعة واحدة.
 *  - undoOps: عكس دفعة بعينها ولو بعد إعادة التحميل (من import_batch).
 * المعلم مرحلة بتاريخ واحد (is_milestone، v6_94). النوع من phase-kind.js.
 */

import { normName } from './ruya-model.js';
import { isKind, PHASE_KINDS } from './phase-kind.js';
import { defaultLineOf, DEFAULT_LINE_NAME } from './portfolio-model.js';

export const PLAN_STATE = { proposed: 'مقترح للنقاش', approved: 'معتمد' };
export const STATUS_LABEL = { matched: 'مطابَق', new: 'جديد', unmatched: 'غير مطابق', skipped: 'متخطّى' };
const WORK_TABLES = ['products', 'initiatives', 'projects'];
const sid = (x) => String(x ?? '');
const kept0 = (arr) => (arr || []).filter(r => r && !r.deleted_at);   /* كل ما لم يُحذف، ولو مؤرشفاً */
const live = (arr) => (arr || []).filter(r => r && !r.deleted_at && r.is_active !== false && !r.archived_at);

/* ─── الأشهر العشرية ← تواريخ ─── */
const pad = (n) => String(n).padStart(2, '0');
const iso = (t) => { const d = new Date(t); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
/* نقطة على محور السنة: 0 = 1 يناير، 12 = 1 يناير من السنة التالية */
export function monthPoint(year, m) {
  const i = Math.max(0, Math.min(12, Number(m) || 0));
  const mi = Math.floor(i), frac = i - mi;
  const dim = new Date(Date.UTC(year, mi + 1, 0)).getUTCDate();
  return Date.UTC(year, mi, 1 + Math.round(frac * dim));
}
/* مدى [من، إلى) ← تاريخا البداية والنهاية شاملين؛ النهاية لا تسبق البداية */
export function spanDates(year, from, to) {
  const s = monthPoint(year, from), e = Math.max(s, monthPoint(year, to) - 864e5);
  return { start_date: iso(s), end_date: iso(e) };
}
export const dayOf = (year, m) => iso(Math.min(monthPoint(year, m), Date.UTC(year, 11, 31)));

/* ─── المطابقة ─── */
const n = (s) => normName(s).replace(/\s+/g, ' ').trim();

function itemIndex(full) {
  const concepts = new Map(live(full.concepts).map(c => [sid(c.id), c]));
  const out = [];
  for (const tb of WORK_TABLES) for (const r of live(full[tb])) {
    const c = concepts.get(sid(r.parent_id));
    out.push({ tb, r, keys: new Set([n(r.name), c ? n(`${c.name} ${r.name}`) : null].filter(Boolean)) });
  }
  return out;
}

const portfolioOfLane = (full, key) => {
  const pfs = live(full.portfolios).filter(p => !p.deleted_at);
  const want = key === 'growth' ? 'نمو' : key === 'foundation' ? 'تاسيس' : null;
  if (!want) return null;
  return pfs.find(p => p.key === key) || pfs.find(p => n(p.name_ar || p.name).includes(want)) || null;
};
const firstPortfolioOf = (full, councilId) => live(full.portfolios)
  .filter(p => sid(p.council_id || 'council_manzuma') === sid(councilId))
  .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))[0] || null;

/**
 * matchPlan(plan, full, { defaultCouncil, force }) ← [{ lane, row, status, reason, item?, table, portfolioId?, councilId? }]
 *  force: Set بأسماء صفوف «غير مطابق» بسبب الالتباس يقرّر المالك إنشاءها جديدة.
 */
export function matchPlan(plan, full = {}, { defaultCouncil = 'council_manzuma', force = new Set(), phasesOf = null } = {}) {
  const idx = itemIndex(full);
  const phases = phasesOf || ((id) => (full.project_phases || []).filter(p => sid(p.item_id) === sid(id)));
  const councils = live(full.councils);
  const out = [];
  for (const lane of plan.lanes || []) for (const row of lane.rows || []) {
    const table = lane.kind === 'product' ? 'products' : 'initiatives';
    const base = { lane: lane.key, row, table };
    const hits = idx.filter(x => x.keys.has(n(row.name)));
    if (hits.length === 1) {
      const it = hits[0];
      const busy = it.r.planner_project_id ? 'مرتبط بخطة Planner' : phases(it.r.id).length ? 'له مراحل من قبل' : null;
      out.push({ ...base, table: it.tb, item: it.r, status: busy ? 'skipped' : 'matched', reason: busy || 'الاسم مطابق' });
      continue;
    }
    if (hits.length > 1 && !force.has(row.name)) { out.push({ ...base, status: 'unmatched', reason: `الاسم يطابق ${hits.length} أعمال`, ambiguous: true }); continue; }
    let pf = null, councilId = null;
    if (lane.kind === 'council') {
      const c = councils.filter(x => n(x.name_ar || x.name) === n(row.name));
      if (c.length !== 1) { out.push({ ...base, status: 'unmatched', reason: c.length ? 'أكثر من مجلس بالاسم' : 'لا مجلس بهذا الاسم (لا يُنشأ مجلس)' }); continue; }
      councilId = c[0].id; pf = firstPortfolioOf(full, councilId);
      if (!pf) { out.push({ ...base, status: 'unmatched', reason: 'المجلس بلا محفظة' }); continue; }
    } else if (lane.kind === 'enabler') {
      councilId = defaultCouncil; pf = firstPortfolioOf(full, defaultCouncil);
    } else {
      pf = portfolioOfLane(full, lane.key); councilId = pf?.council_id || defaultCouncil;
    }
    if (!pf) { out.push({ ...base, status: 'unmatched', reason: `لا محفظة لمسار «${lane.name}»` }); continue; }
    out.push({ ...base, status: 'new', reason: hits.length ? 'إنشاء بقرار المالك' : 'غير موجود فيُنشأ', portfolioId: pf.id, councilId });
  }
  return out;
}

export function summary(matches) {
  const c = { matched: 0, new: 0, unmatched: 0, skipped: 0, phases: 0, milestones: 0 };
  for (const m of matches) {
    c[m.status]++;
    if (m.status === 'matched' || m.status === 'new') {
      c.phases += (m.row.segs || []).filter(s => isKind(s[0])).length;
      c.milestones += (m.row.ms || []).length;
    }
  }
  return c;
}

/* ─── العمليات ─── */
export function buildOps(matches, full = {}, { year = 2027, batch, makeId = (p) => `${p}_${Math.random().toString(36).slice(2, 10)}` } = {}) {
  if (!batch) throw new Error('دفعة الاستيراد مطلوبة');
  const ops = [];
  const lines = new Map();   /* محفظة ← خط افتراضي (موجود أو يُنشأ مرة واحدة) */
  const lineOf = (pfId, councilId) => {
    if (lines.has(sid(pfId))) return lines.get(sid(pfId));
    const d = defaultLineOf(full, pfId);
    let id = d?.id;
    if (!id) {
      id = makeId('cn');
      ops.push({ op: 'create', table: 'concepts', record: { id, name: DEFAULT_LINE_NAME, portfolio_id: pfId, is_default_line: true,
        is_active: true, sort_order: 9999, import_batch: batch, ...(councilId ? { council_id: councilId } : {}) } });
    }
    lines.set(sid(pfId), id);
    return id;
  };
  let order = 0;
  for (const m of matches) {
    if (m.status !== 'matched' && m.status !== 'new') continue;
    let itemId;
    if (m.status === 'new') {
      itemId = makeId(m.table === 'products' ? 'prod' : 'init');
      const line = lineOf(m.portfolioId, m.councilId);
      ops.push({ op: 'create', table: m.table, record: { id: itemId, name: m.row.name, parent_id: line,
        ...(m.table !== 'products' ? { portfolio_override_id: m.portfolioId, parent_item_id: null } : {}),
        is_active: true, sort_order: 9000 + order++, plan_state: 'proposed', import_batch: batch, plan_lane: m.lane } });
    } else {
      itemId = m.item.id;
      if (!m.item.plan_lane) ops.push({ op: 'update', table: m.table, id: itemId, patch: { plan_lane: m.lane, plan_lane_batch: batch } });
    }
    let so = 0;
    for (const [kind, from, to] of m.row.segs || []) {
      if (!isKind(kind)) continue;
      ops.push({ op: 'create', table: 'project_phases', record: { id: makeId('ph'), item_id: itemId, name_ar: PHASE_KINDS[kind].label,
        kind, ...spanDates(year, from, to), status: 'not_started', progress: 0, sort_order: so++,
        is_milestone: false, plan_state: 'proposed', import_batch: batch } });
    }
    for (const [at, label] of m.row.ms || []) {
      const d = dayOf(year, at);
      ops.push({ op: 'create', table: 'project_phases', record: { id: makeId('ph'), item_id: itemId, name_ar: String(label),
        start_date: d, end_date: d, status: 'not_started', progress: 0, sort_order: so++,
        is_milestone: true, plan_state: 'proposed', import_batch: batch } });
    }
  }
  return ops;
}

/* الدفعات المستوردة الموجودة (الأحدث أولاً بحسب ما وصلنا من ترتيب) */
export function batchesOf(full = {}) {
  /* الدفعة تُعرف من أي أثر لها (مرحلة، عمل منشأ، مسار مطابَق، خط افتراضي) كي يبقى التراجع متاحاً ولو فشل التنفيذ في منتصفه */
  const m = new Map();
  const at = (b) => { if (!m.has(b)) m.set(b, { batch: b, phases: 0, items: 0 }); return m.get(b); };
  for (const p of full.project_phases || []) if (p.import_batch) at(p.import_batch).phases++;
  for (const tb of WORK_TABLES) for (const r of kept0(full[tb])) {
    if (r.import_batch) at(r.import_batch).items++;
    if (r.plan_lane_batch) at(r.plan_lane_batch);
  }
  for (const c of kept0(full.concepts)) if (c.import_batch) at(c.import_batch);
  return [...m.values()];
}

/* عكس دفعة: المراحل (حذف نهائي، ليست في المحذوفات) ثم الأعمال المنشأة (إلى المحذوفات) ثم مسار الأعمال المطابَقة */
export function undoOps(full = {}, batch) {
  if (!batch) return [];
  const ph = (full.project_phases || []).filter(p => p.import_batch === batch);
  const ops = ph.map(p => ({ op: 'remove', table: 'project_phases', id: p.id }));
  for (const tb of WORK_TABLES) for (const r of kept0(full[tb])) {
    if (r.import_batch === batch) ops.push({ op: 'remove', table: tb, id: r.id });
    /* المسار يُمحى فقط حيث كتبه هذا الاستيراد نفسه */
    else if (r.plan_lane_batch === batch) ops.push({ op: 'update', table: tb, id: r.id, patch: { plan_lane: null, plan_lane_batch: null } });
  }
  /* الخط الافتراضي الذي أنشأه الاستيراد يُزال ما لم يُضف تحته عمل من خارج الدفعة */
  const gone = new Set(ops.filter(o => o.op === 'remove').map(o => sid(o.id)));
  for (const c of kept0(full.concepts)) {
    if (c.import_batch !== batch) continue;
    const kept = WORK_TABLES.some(tb => kept0(full[tb]).some(r => sid(r.parent_id) === sid(c.id) && !gone.has(sid(r.id))));
    /* يُرفع علم الخط الافتراضي قبل النقل إلى المحذوفات، وإلا منع الفهرس الفريد uq_wb_concepts_default_line استيراداً لاحقاً */
    if (!kept) ops.push({ op: 'update', table: 'concepts', id: c.id, patch: { is_default_line: false } }, { op: 'remove', table: 'concepts', id: c.id });
  }
  return ops;
}
