/**
 * gates-model.js (S6 · E5 المعالم كبوابات · E7 اعتماد الخطة)
 * وحدة نقية بلا DOM ولا شبكة (مختبرة):
 *   • انزياح المعالم: تاريخ المعلم الحي مقابل تاريخه في خط الأساس الساري (أعضاء اللقطة)، والنغمة من عتبة
 *     الجدول القائمة (slip_days في wb_variance_tolerance) — لا عتبة ثانية. والمعلم «متأخر» إن مضى تاريخه ولم يكتمل.
 *   • اعتماد الخطة: ما سيُعتمد (أعمال ومراحل ومعالم «مقترحة») للخطة كلها أو لمسار واحد، والعمليات وعكسها.
 */
import { isPlanLane } from './council-board-model.js';
import { DEFAULT_TOL } from './variance-model.js';
import { latePhase } from './metrics.js';
import { count } from './ar.js';

const S = (x) => String(x ?? '');
const DAY = 86_400_000;
const days = (a, b) => (a && b ? Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY) : null);
const ymd = (v) => (v ? String(v).slice(0, 10) : null);
export const MS_DONE = 'completed';

/* ═══ 1) المعالم كبوابات ═══ */

/* صف المعلم من عضو لقطة (data) أو من صف حي */
const msOf = (r) => { const d = r?.data || r || {}; return d.is_milestone ? d : null; };

/**
 * milestoneVariance(baseMembers, livePhases, { today, tol, names }) → [{ phase_id, item_id, name, item_name, base, cur, slip, late, tone }]
 *  baseMembers: أعضاء خط الأساس (entity 'phase'، data صف المرحلة). livePhases: المراحل الحية.
 *  slip بالأيام (موجب = تأخر)؛ null إن لم يكن المعلم في الخط. tone: 'red' إن تجاوز slip_days أو كان متأخراً،
 *  'amber' لأي انزياح موجب أقل، وإلا null.
 */
export function milestoneVariance(baseMembers = [], livePhases = [], { today = null, tol = DEFAULT_TOL, names = new Map() } = {}) {
  const base = new Map();
  for (const m of baseMembers) if (m?.entity === 'phase' && msOf(m)) base.set(S(m.row_id ?? m.data?.id), msOf(m));
  const out = [];
  for (const p of livePhases) {
    if (!p?.is_milestone || p.deleted_at) continue;
    const cur = ymd(p.end_date || p.start_date);
    const b = base.get(S(p.id));
    const bd = b ? ymd(b.end_date || b.start_date) : null;
    const slip = bd && cur ? days(bd, cur) : null;
    const late = !!(cur && today && latePhase({ ...p, end_date: cur }, today));
    const tone = late || (slip != null && slip > Number(tol?.slip_days ?? DEFAULT_TOL.slip_days)) ? 'red' : slip > 0 ? 'amber' : null;
    out.push({ phase_id: S(p.id), item_id: S(p.item_id), name: p.name_ar || p.name || S(p.id), item_name: names.get(S(p.item_id)) || S(p.item_id),
      base: bd, cur, slip, late, tone, done: p.status === MS_DONE });
  }
  return out.sort((a, b) => (b.tone === 'red') - (a.tone === 'red') || (b.slip ?? -1e9) - (a.slip ?? -1e9) || a.name.localeCompare(b.name, 'ar'));
}

/* النص المختصر للانزياح */
export function slipText(r) {
  if (!r) return '';
  const parts = [];
  if (r.slip > 0) parts.push(`انزاح ${r.slip} يوماً`);
  else if (r.slip < 0) parts.push(`تقدّم ${-r.slip} يوماً`);
  else if (r.slip === 0 && !r.late) parts.push('في موعده');
  if (r.late) parts.push('متأخر');
  return parts.join(' · ');
}

/* اسم لقطة البوابة: يفرّق المعلم عن المرحلة (مرآة wb_snap_on_phase_gate في v6_95) */
export function gateSnapName(phase, from, to) {
  const nm = String(phase?.name_ar ?? phase?.name ?? '').slice(0, 80);
  return phase?.is_milestone ? `بوابة معلم: ${nm}` : `بوابة مرحلة: ${nm} (${from ?? '—'} ← ${to ?? '—'})`;
}
export function gateSnapRef(phase, from, to, today = null) {
  return phase?.is_milestone
    ? { event: 'milestone_gate', phase_id: S(phase.id), from: from ?? null, to: to ?? null, planned: ymd(phase.end_date || phase.start_date),
        actual: to === MS_DONE ? today : null }
    : { event: 'phase_gate', phase_id: S(phase.id), from: from ?? null, to: to ?? null };
}

/* ═══ 2) اعتماد الخطة ═══ */
export const APPROVE_SCOPE_ALL = 'all';

/**
 * approvalPlan(full, { lane, itemIds }) → { items:[], phases:[], milestones, counts, empty }
 *  lane: مفتاح مسار أو 'all'. itemIds: حصر اختياري بما يظهر في اللوحة (النطاق والفلاتر).
 *  يُعتمد: كل عمل «مقترح» في النطاق، وكل مرحلة «مقترحة» لأعمال النطاق (ولو كان العمل نفسه معتمداً).
 */
/* المرحلة في السنة: تتقاطع [البداية، النهاية] مع السنة؛ بلا تواريخ تُعدّ ضمنها */
function inYear(p, year) {
  if (!year) return true;
  const a = String(p.start_date || p.end_date || ''), b = String(p.end_date || p.start_date || '');
  if (!a) return true;
  return a.slice(0, 4) <= String(year) && b.slice(0, 4) >= String(year);
}
export function approvalPlan(full = {}, { lane = APPROVE_SCOPE_ALL, itemIds = null, year = null } = {}) {
  const allow = itemIds ? new Set([...itemIds].map(S)) : null;
  const items = ['products', 'initiatives', 'projects'].flatMap(t => (full[t] || []).map(r => ({ ...r, _t: t })))
    .filter(r => isPlanLane(r.plan_lane) && r.is_active !== false && !r.archived_at && r.status !== 'archived' && !r.deleted_at && (lane === APPROVE_SCOPE_ALL || r.plan_lane === lane) && (!allow || allow.has(S(r.id))));
  const inScope = new Set(items.map(r => S(r.id)));
  const pItems = items.filter(r => r.plan_state === 'proposed');
  const phases = (full.project_phases || []).filter(p => inScope.has(S(p.item_id)) && !p.deleted_at && p.plan_state === 'proposed' && inYear(p, year));
  const milestones = phases.filter(p => p.is_milestone).length;
  return { items: pItems, phases, milestones,
    counts: { items: pItems.length, phases: phases.length - milestones, milestones },
    empty: !pItems.length && !phases.length };
}

export function approvalSummary(plan) {
  const c = plan?.counts || { items: 0, phases: 0, milestones: 0 };
  if (plan?.empty) return 'لا شيء مقترح في هذا النطاق.';
  const parts = [];
  if (c.items) parts.push(count(c.items, 'work'));
  if (c.phases) parts.push(count(c.phases, 'phase'));
  if (c.milestones) parts.push(count(c.milestones, 'milestone'));
  return `سيُعتمد ${parts.join(' و')}.`;
}

/* العمليات: «مقترح» ← «معتمد»، والعكس للتراجع */
export function approvalOps(plan) {
  return [
    ...(plan?.items || []).map(r => ({ table: r._t, id: S(r.id), patch: { plan_state: 'approved' }, before: { plan_state: 'proposed' } })),
    ...(plan?.phases || []).map(p => ({ table: 'project_phases', id: S(p.id), patch: { plan_state: 'approved' }, before: { plan_state: 'proposed' } }))
  ];
}
export const approvalUndo = (ops = []) => ops.slice().reverse().map(o => ({ table: o.table, id: o.id, patch: o.before }));

/* اسم لقطة خط الأساس بعد الاعتماد */
export function approvalSnapName(year, laneLabel = null) {
  return `خط أساس الخطة ${year} · ${laneLabel || 'الخطة كاملة'}`;
}
