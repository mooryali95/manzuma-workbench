/**
 * plan-seed-model.js  (المرحلة 1 · زرع نموذج المحفظة)
 * دوال نقية بلا DOM (مختبرة في tests/plan-seed-model.test.mjs):
 *  - seedPreview: يقرأ ما في المنظومة ويحدد لكل رمز ومشروع ومستهدف: يُضاف | موجود | غير مطابق.
 *  - seedOps: عمليات الدفعة بالترتيب، ولا تكتب فوق شيء قائم (رمز مكتوب أو مستهدف بالعنوان نفسه يبقى).
 *  - seedUndoOps / seedBatches: عكس دفعة بعينها ولو بعد إعادة التحميل.
 * الرمز على العمل (ref_code، v6_109). الدفعة في import_batch و ref_code_batch.
 */
import { normName } from './ruya-model.js';
import { TOP_NAME } from './terms.js';
import { dayOf } from './plan-import-model.js';

const WORK_TABLES = ['products', 'initiatives', 'projects'];
const sid = (x) => String(x ?? '');
const n = (s) => normName(s).replace(/\s+/g, ' ').trim();
const kept = (arr) => (arr || []).filter(r => r && !r.deleted_at);
const live = (arr) => kept(arr).filter(r => r.is_active !== false && !r.archived_at);
export const SEED_STATUS = { add: 'يُضاف', exists: 'موجود', unmatched: 'غير مطابق' };
export const SEED_PREFIX = 'seed_';

function works(full) {
  const concepts = new Map(live(full.concepts).map(c => [sid(c.id), c]));
  const out = [];
  for (const tb of WORK_TABLES) for (const r of live(full[tb])) {
    const c = concepts.get(sid(r.parent_id));
    out.push({ tb, r, keys: new Set([n(r.name), c ? n(`${c.name} ${r.name}`) : null].filter(Boolean)) });
  }
  return out;
}
const byCode = (all, code) => all.find(x => sid(x.r.ref_code).toUpperCase() === code.toUpperCase());

/**
 * seedPreview(seed, full, { orgOfCouncil }) ←
 *   { codes:[{ code, name, status, reason, item?, table? }], projects:[{ code, name, at, status, reason }],
 *     plan:{ status, ref, existing? }, targets:[{ title, status, ... }], host }
 */
export function seedPreview(seed, full = {}, { orgOfCouncil = () => null } = {}) {
  const all = works(full);
  const codes = seed.codes.map(([code, name]) => {
    const holder = byCode(all, code);
    if (holder) return { code, name, status: 'exists', reason: `الرمز على «${holder.r.name}»`, item: holder.r, table: holder.tb };
    const hits = all.filter(x => x.keys.has(n(name)));
    if (hits.length !== 1) return { code, name, status: 'unmatched', reason: hits.length ? `الاسم يطابق ${hits.length} أعمال` : 'لا عمل بهذا الاسم (استورد الجدول الزمني أولاً)' };
    const it = hits[0];
    if (it.r.ref_code) return { code, name, status: 'unmatched', reason: `للعمل رمز آخر (${it.r.ref_code})`, item: it.r, table: it.tb };
    return { code, name, status: 'add', reason: 'يُكتب الرمز على العمل المطابق', item: it.r, table: it.tb };
  });
  const itemOf = (code) => codes.find(c => c.code === code && c.status !== 'unmatched')?.item || null;
  const host = itemOf(seed.host);
  const projects = seed.projects.map(([code, name, at]) => {
    const holder = byCode(all, code);
    if (holder) return { code, name, at, status: 'exists', reason: `الرمز على «${holder.r.name}»`, item: holder.r };
    if (!host) return { code, name, at, status: 'unmatched', reason: `بطاقة ${seed.host} غير موجودة` };
    return { code, name, at, status: 'add', reason: `مشروع تحت «${host.name}»` };
  });
  /* الخطة: كيان مجلس محفظة النمو، وإلا خطة المجموعة */
  const pfs = live(full.portfolios);
  const pf = pfs.find(p => p.key === seed.planLane) || pfs.find(p => n(p.name_ar || p.name).includes('نمو')) || null;
  const org = pf ? orgOfCouncil(pf.council_id) : null;
  const ref = org ? { org_id: sid(org.id) } : {};
  const same = (p) => ['org_id', 'council_id', 'portfolio_id'].every(k => sid(p[k] || '') === sid(ref[k] || ''));
  const existing = (full.annual_plans || []).find(p => Number(p.year) === seed.year && same(p)) || null;
  const plan = { status: existing ? 'exists' : 'add', ref, existing, scopeName: org ? (org.name_ar || org.name) : TOP_NAME };
  const mine = existing ? (full.annual_targets || []).filter(t => sid(t.plan_id) === sid(existing.id)) : [];
  const targets = seed.targets.map(([title, note, unit, goal, state, code], i) => {
    const dup = mine.find(t => n(t.title) === n(title));
    return { title, note, unit, goal, state, sort_order: (i + 1) * 10, item: code ? itemOf(code) : null,
      status: dup ? 'exists' : 'add', reason: dup ? 'مستهدف بالعنوان نفسه في الخطة' : state === 'tbd' ? 'بلا رقم حتى يُحدَّد' : 'يُضاف إلى خطة السنة' };
  });
  return { codes, projects, plan, targets, host };
}

export function seedSummary(pv) {
  const c = (list) => list.filter(x => x.status === 'add').length;
  return { codes: c(pv.codes), projects: c(pv.projects), targets: c(pv.targets), plan: pv.plan.status === 'add' ? 1 : 0,
    unmatched: [...pv.codes, ...pv.projects].filter(x => x.status === 'unmatched').length,
    total: c(pv.codes) + c(pv.projects) + c(pv.targets) };
}

export function seedOps(seed, pv, { batch, makeId = (p) => `${p}_${Math.random().toString(36).slice(2, 10)}` } = {}) {
  if (!batch) throw new Error('دفعة الزرع مطلوبة');
  const ops = [];
  for (const c of pv.codes) if (c.status === 'add')
    ops.push({ op: 'update', table: c.table, id: c.item.id, patch: { ref_code: c.code, ref_code_batch: batch } });
  let order = 0;
  for (const p of pv.projects) {
    if (p.status !== 'add') continue;
    const id = makeId('proj'), d = dayOf(seed.year, p.at);
    ops.push({ op: 'create', table: 'projects', record: { id, name: p.name, parent_id: pv.host.parent_id ?? null, parent_item_id: pv.host.id,
      is_active: true, sort_order: 9000 + order++, plan_state: 'proposed', plan_lane: pv.host.plan_lane || seed.planLane,
      ref_code: p.code, import_batch: batch } });
    ops.push({ op: 'create', table: 'project_phases', record: { id: makeId('ph'), item_id: id, name_ar: seed.projectMilestone,
      start_date: d, end_date: d, status: 'not_started', progress: 0, sort_order: 0, is_milestone: true, plan_state: 'proposed', import_batch: batch } });
  }
  const adds = pv.targets.filter(t => t.status === 'add');
  let planId = pv.plan.existing?.id;
  if (!planId && adds.length) {
    planId = makeId('ap');
    ops.push({ op: 'create', table: 'annual_plans', record: { id: planId, year: seed.year, ...pv.plan.ref, purpose: seed.purpose, import_batch: batch } });
  }
  for (const t of adds)
    ops.push({ op: 'create', table: 'annual_targets', record: { id: makeId('at'), year: seed.year, plan_id: planId, title: t.title, note: t.note,
      unit: t.unit, goal: t.goal, state: t.state, sort_order: t.sort_order, item_id: t.item?.id || null, import_batch: batch } });
  return ops;
}

export function seedBatches(full = {}) {
  const m = new Map();
  const at = (b) => { if (!m.has(b)) m.set(b, { batch: b, codes: 0, projects: 0, targets: 0 }); return m.get(b); };
  const is = (b) => typeof b === 'string' && b.startsWith(SEED_PREFIX);
  for (const tb of WORK_TABLES) for (const r of kept(full[tb])) {
    if (is(r.import_batch)) at(r.import_batch).projects++;
    else if (is(r.ref_code_batch)) at(r.ref_code_batch).codes++;
  }
  for (const t of full.annual_targets || []) if (is(t.import_batch)) at(t.import_batch).targets++;
  for (const p of full.annual_plans || []) if (is(p.import_batch)) at(p.import_batch);
  return [...m.values()];
}

/* عكس الدفعة: المعالم ثم المشاريع (إلى المحذوفات) ثم الرموز ثم المستهدفات ثم الخطة إن خلت */
export function seedUndoOps(full = {}, batch) {
  if (!batch) return [];
  const ops = (full.project_phases || []).filter(p => p.import_batch === batch).map(p => ({ op: 'remove', table: 'project_phases', id: p.id }));
  for (const tb of WORK_TABLES) for (const r of kept(full[tb])) {
    if (r.import_batch === batch) ops.push({ op: 'remove', table: tb, id: r.id });
    else if (r.ref_code_batch === batch) ops.push({ op: 'update', table: tb, id: r.id, patch: { ref_code: null, ref_code_batch: null } });
  }
  const gone = new Set();
  /* مستهدف رُبط بخطة أخرى بعد الزرع يبقى (الرابط يشير إليه) */
  const linkedT = new Set((full.annual_links || []).map(l => sid(l.target_id)));
  for (const t of full.annual_targets || []) if (t.import_batch === batch && !linkedT.has(sid(t.id))) { ops.push({ op: 'remove', table: 'annual_targets', id: t.id }); gone.add(sid(t.id)); }
  for (const p of full.annual_plans || []) {
    if (p.import_batch !== batch) continue;
    const left = (full.annual_targets || []).some(t => sid(t.plan_id) === sid(p.id) && !gone.has(sid(t.id)));
    const linked = (full.annual_links || []).some(l => sid(l.plan_id) === sid(p.id));
    if (!left && !linked) ops.push({ op: 'remove', table: 'annual_plans', id: p.id });
  }
  return ops;
}
