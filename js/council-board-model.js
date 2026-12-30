/**
 * council-board-model.js  (S3 · docs/ROADMAP_2027.md، E3)
 * نموذج نقي لـ«لوحة المجلس»: أربعة مسارات أفقية (النمو، التأسيس، المجالس، الممكنات)،
 * لكل عمل صف بمراحله الملوّنة بنوعها ومعالمه ◆، على سنة كاملة أو ربع منها.
 *   buildBoard(full, opts)   ← { year, lanes:[{key,name,rows}], total }
 *   filterBoard(board, sel)  ← نسخة مصفّاة + عدّ الظاهر
 *   windowOf(year, zoom, q)  ← نافذة الأيام المعروضة، وgeo() يحوّل تاريخين إلى موضع وعرض بالنسبة المئوية
 * لا DOM ولا store: الصحة تُمرَّر بدالة (healthOf) والمطابقة بالنطاق بدالة (match).
 * (اسم board-model.js محجوز لنموذج «كل المحافظ» في #board.)
 */

import { phaseKindOf, PHASE_KINDS } from './phase-kind.js';
import { normalizeAr } from './tasks-match.js';
import { verdictOfData } from './health-model.js';   /* L1: الحكم الموحّد */

export const LANES = [
  { key: 'growth', name: 'محفظة النمو' },
  { key: 'foundation', name: 'محفظة التأسيس' },
  { key: 'councils', name: 'التأسيس · المجالس' },
  { key: 'enablers', name: 'الممكنات' }
];
/* «بطاقات الخطة» و«بلا مسار» فئتا عرض فقط، لا تُكتبان في plan_lane. البطاقات تُعتمد بلا مسار، وغيرها لا يُعتمد حتى يُحدَّد مساره. */
export const CARDS_LANE = 'cards';
export const UNASSIGNED = 'unassigned';
export const BOARD_LANES = [{ key: CARDS_LANE, name: 'بطاقات الخطة' }, ...LANES, { key: UNASSIGNED, name: 'بلا مسار' }];
export const isPlanLane = key => LANES.some(l => l.key === key);
/* من الخطة: له مسار، أو بطاقة (v6_118)، أو كُتب مع البطاقات («مواعيد منظومة» بلا نوع بطاقة) */
const isCard = w => !!w.card_type || String(w.import_batch || '').startsWith('p27-cards');
export const inPlan = w => isPlanLane(w?.plan_lane) || (!!w && isCard(w));
const laneFor = w => isPlanLane(w.plan_lane) ? w.plan_lane : isCard(w) ? CARDS_LANE : UNASSIGNED;
export const BOARD_STATES = [{ key: 'proposed', label: 'مقترح' }, { key: 'approved', label: 'معتمد' }, { key: 'unknown', label: 'غير محدد' }];
export const BOARD_HEALTH = [
  { key: 'on_track', label: 'على المسار' }, { key: 'at_risk', label: 'معرّض للخطر' },
  { key: 'late', label: 'متأخر' }, { key: 'noplan', label: 'بلا حكم' }
];
const WORK_TABLES = ['products', 'initiatives', 'projects'];
const KIND_OF_TABLE = { products: 'product', initiatives: 'initiative', projects: 'project' };
const sid = (x) => String(x ?? '');
const live = (arr) => (arr || []).filter(r => r && !r.deleted_at && r.is_active !== false && !r.archived_at && r.status !== 'archived');

/* ─── التقويم: أيام بتوقيت UTC من نص ISO (لا منطقة زمنية) ─── */
const dnum = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const isIso = (s) => /^\d{4}-\d{2}-\d{2}/.test(String(s || ''));
export const quarterOf = (iso) => Math.floor((Number(String(iso).slice(5, 7)) - 1) / 3) + 1;

/* نافذة العرض: السنة كلها أو ربع منها. from/to أيام شاملة */
export function windowOf(year, zoom = 'year', q = 1) {
  const y = Number(year);
  if (zoom === 'quarter') {
    const qq = Math.min(4, Math.max(1, Number(q) || 1));
    const m0 = (qq - 1) * 3;
    const from = Date.UTC(y, m0, 1) / 864e5, to = Date.UTC(y, m0 + 3, 1) / 864e5 - 1;
    return { zoom: 'quarter', q: qq, year: y, from, to, len: to - from + 1, months: [m0, m0 + 1, m0 + 2].map(m => monthTick(y, m, from, to)) };
  }
  const from = Date.UTC(y, 0, 1) / 864e5, to = Date.UTC(y + 1, 0, 1) / 864e5 - 1;
  return { zoom: 'year', q: null, year: y, from, to, len: to - from + 1, months: Array.from({ length: 12 }, (_, m) => monthTick(y, m, from, to)) };
}
function monthTick(y, m, from, to) {
  const a = Date.UTC(y, m, 1) / 864e5, b = Date.UTC(y, m + 1, 1) / 864e5 - 1, len = to - from + 1;
  return { month: m, quarter: Math.floor(m / 3) + 1, start: (a - from) / len * 100, width: (b - a + 1) / len * 100 };
}

/* موضع وعرض شريط بالنسبة المئوية داخل النافذة، أو null إن وقع خارجها. clipStart/clipEnd: قُصّ عند الحافة */
export function geo(win, start, end = start) {
  if (!isIso(start)) return null;
  let a = dnum(start), b = isIso(end) ? dnum(end) : a;
  if (b < a) [a, b] = [b, a];
  if (b < win.from || a > win.to) return null;
  const ca = Math.max(a, win.from), cb = Math.min(b, win.to);
  return { start: (ca - win.from) / win.len * 100, width: (cb - ca + 1) / win.len * 100,
    clipStart: a < win.from, clipEnd: b > win.to };
}
/* موضع اليوم (نسبة مئوية، منتصف اليوم) أو null خارج النافذة */
export function todayAt(win, today) {
  if (!isIso(today)) return null;
  const t = dnum(today);
  return t < win.from || t > win.to ? null : (t - win.from + 0.5) / win.len * 100;
}

/* ─── بناء اللوحة ─── */
export function planRows(full = {}, { year = 2027, match = null, healthOf = null } = {}) {
  const y = Number(year);
  const yFrom = Date.UTC(y, 0, 1) / 864e5, yTo = Date.UTC(y + 1, 0, 1) / 864e5 - 1;
  const inYear = (p) => isIso(p.start_date) && dnum(p.start_date) <= yTo && dnum(isIso(p.end_date) ? p.end_date : p.start_date) >= yFrom;
  const byItem = new Map();
  for (const p of full.project_phases || []) {
    if (!p || p.deleted_at || !inYear(p)) continue;
    const k = sid(p.item_id);
    if (!byItem.has(k)) byItem.set(k, []);
    byItem.get(k).push(p);
  }
  const rows = [];
  for (const tb of WORK_TABLES) for (const r of live(full[tb])) {
    if (match && !match(r)) continue;
    const ph = (byItem.get(sid(r.id)) || []).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.start_date).localeCompare(String(b.start_date)));
    const phases = [], milestones = [];
    for (const p of ph) {
      if (p.is_milestone) {
        milestones.push({ id: sid(p.id), date: isIso(p.end_date) ? p.end_date : p.start_date, label: p.name_ar || '', done: p.status === 'completed', state: p.plan_state || null });
      } else {
        const k = phaseKindOf(p).kind;
        phases.push({ id: sid(p.id), name: p.name_ar || '', kind: k || null, kindLabel: k ? PHASE_KINDS[k].label : 'بلا نوع',
          start: p.start_date, end: isIso(p.end_date) ? p.end_date : p.start_date,
          status: p.status || 'not_started', progress: Math.max(0, Math.min(100, Number(p.progress) || 0)), state: p.plan_state || null });
      }
    }
    const health = (healthOf ? healthOf(r) : verdictOfData(full, r)) || 'noplan';
    rows.push({ raw: r, id: sid(r.id), table: tb, kind: KIND_OF_TABLE[tb], name: r.name || r.name_ar || 'بلا اسم',
      lane: r.plan_lane, inPlan: inPlan(r), state: BOARD_STATES.some(s => s.key === r.plan_state) ? r.plan_state : 'unknown', health, sort: r.sort_order ?? 0, phases, milestones,
      href: `#item?id=${encodeURIComponent(sid(r.id))}&tab=plan` });
  }
  return rows;
}

export function buildBoard(full = {}, opts = {}) {
  const rows = planRows(full, opts);
  const lanes = BOARD_LANES.filter(l => isPlanLane(l.key) || rows.some(r => laneFor(r.raw) === l.key)).map(l => ({ ...l, rows: [] }));
  const laneOf = new Map(lanes.map(l => [l.key, l]));
  for (const { raw, ...row } of rows) laneOf.get(laneFor(raw)).rows.push(row);
  for (const l of lanes) l.rows.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'ar'));
  return { year: Number(opts.year ?? 2027), lanes, total: rows.length };
}

/* ─── التصفية ─── sel: { lanes, kinds, states, health: Set|Array, q }
   المسار والحالة والصحة والبحث تُخفي الصف؛ النوع يُخفي المراحل من غير نوعه ويُخفي الصف إن لم يبقَ فيه مرحلة ولا معلم */
export function filterBoard(board, sel = {}) {
  const S = (x) => new Set((x instanceof Set ? [...x] : x || []).map(String));
  const lanes = S(sel.lanes), kinds = S(sel.kinds), states = S(sel.states), health = S(sel.health);
  const q = normalizeAr(String(sel.q || '').trim());
  let shown = 0;
  const out = board.lanes.filter(l => !lanes.size || lanes.has(l.key)).map(l => {
    const rows = l.rows.filter(r => (!states.size || states.has(r.state)) && (!health.size || health.has(r.health))
      && (!q || normalizeAr(r.name).includes(q)))
      .map(r => kinds.size ? { ...r, phases: r.phases.filter(p => kinds.has(p.kind || 'none')) } : r)
      .filter(r => !kinds.size || r.phases.length || r.milestones.length);   /* المعالم ليست نوعاً: صفها يبقى */
    shown += rows.length;
    return { ...l, rows };
  });
  return { year: board.year, lanes: out, total: board.total, shown };
}

/* عدّ المراحل حسب النوع (لمفتاح القراءة) */
export function kindCounts(board) {
  const c = {};
  for (const l of board.lanes) for (const r of l.rows) for (const p of r.phases) { const k = p.kind || 'none'; c[k] = (c[k] || 0) + 1; }
  return c;
}

/* الرابط ↔ الحالة: bl,bk,bs,bh قوائم مفصولة بفواصل، bq بحث، z=year|quarter، qt=1..4 (q محجوز لبحث النطاق) */
export function parseBoardParams(params = {}, today = '') {
  const list = (v, ok) => String(v || '').split(',').filter(x => ok.includes(x));
  const kindKeys = [...Object.keys(PHASE_KINDS), 'none'];
  const zoom = params.z === 'quarter' ? 'quarter' : 'year';
  const year = /^\d{4}$/.test(String(params.year || '')) ? Number(params.year) : 2027;
  const q = [1, 2, 3, 4].includes(Number(params.qt)) ? Number(params.qt)
    : (isIso(today) && Number(today.slice(0, 4)) === year ? quarterOf(today) : 1);
  return { year, zoom, q,
    lanes: list(params.bl, BOARD_LANES.map(l => l.key)), kinds: list(params.bk, kindKeys),
    states: list(params.bs, BOARD_STATES.map(s => s.key)), health: list(params.bh, BOARD_HEALTH.map(h => h.key)),
    bq: String(params.bq || '') };
}
export function serializeBoard(s) {
  const out = { pv: 'board', year: s.year, z: s.zoom === 'quarter' ? 'quarter' : 'year' };   /* z صريح: الجوال يفترض الربع حين يغيب */
  if (s.zoom === 'quarter') out.qt = s.q;   /* qt لا q: q بحث النطاق في filters.js */
  for (const [k, p] of [['lanes', 'bl'], ['kinds', 'bk'], ['states', 'bs'], ['health', 'bh']]) if (s[k]?.length) out[p] = s[k].join(',');
  if (s.bq?.trim()) out.bq = s.bq.trim();
  return out;
}
