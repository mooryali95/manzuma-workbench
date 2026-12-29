/**
 * works-table-model.js (R5 «مكتب التشغيل»)
 * جدول الأعمال القابل للتحرير في «كل المحافظ» (التشغيل): الصفوف والمعلم التالي والموعد،
 * وخطة التحرير (سطر واحد أو دفعة): معاينة الفرق (items كما يقرؤها confirmDiff) والخطوات وعكسها لـ«تراجع» واحد.
 * دوال نقية بلا DOM (مختبرة). التنفيذ في works-table-actions.js عبر أفعال المتجر القائمة وحدها.
 *
 *  الحقول القابلة للتحرير:
 *    status  حالة دورة الحياة (active | paused) — store.setStatus
 *    owner   المسؤول (نص) — actUpdate(table, id, { owner })
 *    pf      المحفظة الفعلية — actUpdate(table, id, { portfolio_override_id })
 *    due     موعد المعلم/المرحلة التالية اليدوية — actUpdate('project_phases', phaseId, { end_date })
 *    archive الأرشفة (فعل حساس: يُرفض دون اتصال) — store.setStatus(…, 'archived') و«تراجع» بدفعتها
 */

import { sharingOn } from './task-core.js';
import { latePhase } from './metrics.js';
import { responsibleName, ownerOptions } from './responsible.js';
import { trackLabel, fixCouncilName } from './terms.js';   /* T3 */

export const WORK_TABLES = ['products', 'initiatives', 'projects'];
export const KIND_AR = { products: 'منتج', initiatives: 'مبادرة', projects: 'مشروع' };
export const STATUS_AR = { active: 'نشط', paused: 'موقوف', archived: 'مؤرشف' };
export const EDIT_STATUSES = ['active', 'paused'];
/* T5: الجماعي للأعمال في اللوحة وحدها، فانتقل إليه ما كان في «الإدارة ← الأعمال»: «تغيير الوسم…» (الخط) و«حذف…» (للمالك).
   on: 'live' للحية وحدها، 'archived' للمؤرشفة وحدها (مع «يشمل المؤرشف»)، 'any' للاثنتين. owner: للمالك وحده. impact: يمر بمعاينة الأثر (confirmImpact) */
export const BULK_ACTIONS = [
  { key: 'move', label: 'نقل محفظة', field: 'pf', on: 'live' },
  { key: 'status', label: 'تغيير الحالة', field: 'status', on: 'live' },
  { key: 'assign', label: 'أسند', field: 'owner', on: 'live' },
  { key: 'retag', label: 'تغيير الوسم…', field: 'line', on: 'live' },
  { key: 'archive', label: 'أرشفة', field: 'status', sensitive: true, on: 'live' },
  { key: 'restore', label: 'استعادة من الأرشيف', on: 'archived', impact: true },
  { key: 'delete', label: 'حذف…', on: 'any', owner: true, impact: true }
];
/* الأفعال الظاهرة: «استعادة» حين «يشمل المؤرشف» وحده، و«حذف…» للمالك وحده */
export const bulkActionsFor = ({ owner = false, archived = false } = {}) =>
  BULK_ACTIONS.filter(a => (!a.owner || owner) && (a.on !== 'archived' || archived));
/* هل ينطبق الفعل على الصف؟ (المؤرشف لا يُحرَّر؛ يُستعاد أو يُحذف) */
export const actionFits = (a, row) => a.on === 'any' || (a.on === 'archived' ? !!row?.archived : !row?.archived);
export const FIELD_AR = { status: 'الحالة', owner: 'المسؤول', pf: 'المحفظة', due: 'الموعد', line: 'الخط' };

const S = (x) => String(x ?? '');
const day = (x) => S(x).slice(0, 10);
const DONE = new Set(['completed', 'done', 'cancelled', 'canceled', 'closed']);

/* جدول العمل (من وجوده في مصفوفته) */
export function tableOf(full = {}, raw) {
  if (raw?._tb && WORK_TABLES.includes(raw._tb)) return raw._tb;
  for (const t of WORK_TABLES) if ((full[t] || []).some(r => S(r.id) === S(raw?.id))) return t;
  const et = S(raw?.entity_type);
  return et === 'منتج' ? 'products' : et === 'مبادرة' ? 'initiatives' : 'projects';
}

/* المعلم التالي: أول مرحلة غير منجزة بموعد (المعلم أولاً)، من المراحل اليدوية (القابلة للتحرير) */
export function nextMilestone(phases = [], today = '') {
  const open = (phases || []).filter(p => p && !p.deleted_at && !DONE.has(S(p.status).toLowerCase()) && day(p.end_date))
    .sort((a, b) => day(a.end_date).localeCompare(day(b.end_date)));
  if (!open.length) return null;
  const upcoming = open.filter(p => !today || day(p.end_date) >= today);
  const pick = upcoming.find(p => p.is_milestone) || upcoming[0] || open[open.length - 1];
  return { id: S(pick.id), name: pick.name_ar || pick.name || '', date: day(pick.end_date), milestone: !!pick.is_milestone, late: !!today && latePhase(pick, today) };
}

/* v6_115: المسؤول بمعرّفه، وما يعود إليه «تراجع» هو الأعمدة كلها كما كانت */
function ownerCell(full, w) {
  return { owner: responsibleName(full, w), ownerField: ownerOptions(full, w).value,
    ownerWas: { responsible_id: w.responsible_id ?? null, orbit_owner: w.orbit_owner || null, owner: w.owner || null, team_ids: w.team_ids || [] } };
}
/**
 * workRows(full, works, { home, verdict, verdictLabel, phasesOf, today, canWrite }) → صفوف الجدول
 *  home(raw) → { portfolioId, councilId } (resolveHome)؛ verdict(raw) → مفتاح الحكم؛ phasesOf(id) → المراحل اليدوية
 */
export function workRows(full = {}, works = [], { home = () => ({}), verdict = () => 'noplan', verdictLabel = null, phasesOf = () => [], today = '', canWrite = () => true } = {}) {
  const pfs = new Map((full.portfolios || []).map(p => [S(p.id), p]));
  const cs = new Map((full.councils || []).map(c => [S(c.id), c]));
  const on = sharingOn(full);
  return (works || []).map(w => {
    const table = tableOf(full, w);
    const h = home(w) || {};
    const pf = h.portfolioId != null ? pfs.get(S(h.portfolioId)) : null;
    const c = h.councilId != null ? cs.get(S(h.councilId)) : null;
    const next = nextMilestone(phasesOf(S(w.id)), today);
    const v = verdict(w);
    return {
      id: S(w.id), table, title: w.name || '—', kind: KIND_AR[table] || '',
      pfId: pf ? S(pf.id) : '', portfolio: pf ? (pf.name_ar || pf.name || '') : '',
      councilId: c ? S(c.id) : (h.councilId != null ? S(h.councilId) : ''), council: c ? fixCouncilName(c.name_ar || c.name) : '',
      track: pf ? trackLabel(pf, { council: c }) : '',   /* T3: «نمو · المجلس التنفيذي» */
      ...(on ? ownerCell(full, w) : {
      owner: S(w.orbit_owner || w.owner || ''), ownerField: S(w.orbit_owner || w.owner || ''),   /* المسؤول كما تعرضه صفحة العمل */
      ownerWas: w.orbit_owner ? { owner: w.owner || null, orbit_owner: w.orbit_owner } : null }), pfOverride: S(w.portfolio_override_id || ''), lineId: S(w.parent_id || ''),
      status: w.status === 'paused' ? 'paused' : w.status === 'archived' ? 'archived' : 'active',
      verdict: v, verdictText: verdictLabel ? verdictLabel(w) : v,
      next: next ? next.name : '', nextMilestone: !!next?.milestone, due: next ? next.date : '', dueId: next ? next.id : '', late: !!next?.late,
      writable: !!canWrite(w, c ? S(c.id) : '')
    };
  }).sort((a, b) => a.council.localeCompare(b.council, 'ar') || a.portfolio.localeCompare(b.portfolio, 'ar') || a.title.localeCompare(b.title, 'ar'));
}

/* قيمة الحقل الحالية في الصف (للمعاينة والعكس) */
const current = (row, field) => field === 'status' ? row.status : field === 'owner' ? row.ownerField : field === 'pf' ? row.pfOverride : field === 'due' ? row.due : field === 'line' ? (row.lineId || '') : '';
const shown = (field, v, names = {}, row = null) => {
  if (field === 'owner' && names.owner) return v ? names.owner[v] || row?.owner || v : 'بلا مسؤول';
  if (field === 'status') return STATUS_AR[v] || v || '—';
  if (field === 'pf') return v ? (names.pf?.[v] || v) : 'حسب الخط الأم';
  if (field === 'line') return v ? (names.line?.[v] || v) : '—';
  return v || '—';
};

/**
 * editPlan(rows, field, value, { names, archive }) → { field, value, steps, items, summary, empty, sensitive }
 *  steps: [{ table, id, field, before, after, phaseId?, was? }] لما يتغيّر فعلاً (الصفوف بلا كتابة تُتخطى وتُعدّ)
 *  was: حقلا المسؤول كما كانا، لعمل له مسؤول في المدار: يُكتبان معاً ويعودان معاً
 *  items: [{ head, plus, minus }] لـ confirmDiff
 */
export const PF_DENIED = 'المحفظة المختارة خارج ما تملك الكتابة فيه في هذا المستوى';
export function editPlan(rows = [], field, value, { names = {}, archive = false, pfAllowed = null } = {}) {
  const f = archive ? 'status' : field;
  const after = archive ? 'archived' : S(value);
  /* R5: وجهة النقل يجب أن تكون محفظة يكتب المستخدم في مجلسها داخل المستوى؛ غيرها يُرفض بسبب */
  if (f === 'pf' && after && pfAllowed && !pfAllowed.has(after)) {
    return { field: f, value: after, steps: [], items: [], summary: PF_DENIED, empty: true, denied: PF_DENIED, sensitive: false };
  }
  const steps = [], items = [];
  let skipped = 0, same = 0;
  for (const r of rows || []) {
    if (!r?.writable || r.archived) { skipped++; continue; }   /* T5: المؤرشف لا يُحرَّر */
    if (f === 'due' && !r.dueId) { skipped++; continue; }
    const before = current(r, f);
    if (S(before) === after) { same++; continue; }
    steps.push({ table: f === 'due' ? 'project_phases' : r.table, id: r.id, field: f, before, after, ...(f === 'due' ? { phaseId: r.dueId } : {}), ...(f === 'owner' && r.ownerWas ? { was: r.ownerWas } : {}) });
    items.push({ head: r.title, plus: [`${FIELD_AR[f]}: ${shown(f, after, names)}`], minus: [`${FIELD_AR[f]}: ${shown(f, before, names, r)}`] });
  }
  const verb = archive ? 'أرشفة' : `تغيير ${FIELD_AR[f]}`;
  const parts = [`${verb}: ${steps.length} ${steps.length === 1 ? 'عمل' : 'أعمال'}`];
  if (same) parts.push(`${same} بلا تغيير`);
  if (skipped) parts.push(`${skipped} بلا صلاحية أو بلا معلم`);
  return { field: f, value: after, steps, items, summary: parts.join(' · '), empty: !steps.length, sensitive: !!archive };
}

/* العكس: الخطوات بالترتيب المعاكس وقيمها مقلوبة («تراجع» واحد للدفعة) */
export const inverseSteps = (steps = []) => [...(steps || [])].reverse().map(s => ({ ...s, before: s.after, after: s.before }));

/* تجميع خطوات الحالة بالجدول والقيمة (setStatus بدفعة واحدة لكل مجموعة) */
export function groupStatus(steps = []) {
  const g = new Map();
  for (const s of steps) if (s.field === 'status') {
    const k = s.table + '|' + s.after;
    if (!g.has(k)) g.set(k, { table: s.table, status: s.after, ids: [] });
    g.get(k).ids.push(s.id);
  }
  return [...g.values()];
}
