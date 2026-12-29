/**
 * plan-waiting-model.js (S4): «خطة السنة بانتظار الاعتماد»: أي المجالس تنتظر، وكم في كل منها.
 * المصدر الواحد لبطاقة «اليوم» و«الملخص» و«الطابور» (cockpit-model) ولقائمة المجالس وزر الاعتماد في «لوحة المجلس»:
 * الأعمال نفسها (visibleWorks بلا مرشّح الفترة: خطة السنة لا يخفيها الربع الحالي) والعدّ نفسه (approvalPlan)،
 * فالبطاقة تختفي حين يُعتمد كل ما عدّته لا قبله ولا بعده.
 * العمل المقترح بلا مسار صالح أو بلا مجلس لا يُعتمد (خط الأساس لمجلس، والاعتماد بالمسار): لا يُحسب منتظراً، ويُذكر عدده.
 * نموذج نقي بلا DOM.
 */
import { visibleWorks } from './visible-works.js';
import { resolveHome } from './hierarchy-model.js';
import { approvalPlan } from './gates-model.js';
import { isPlanLane } from './council-board-model.js';
import { count } from './ar.js';

const S = (v) => (v == null ? '' : String(v));

/* اسم الكيان يُذكر حين لا يحمله اسم المجلس («المجلس التنفيذي» في كيانين) */
export function orgBeside(full = {}, c = {}) {
  const o = (full.orgs || []).find(x => S(x.id) === S(c?.org_id)), n = S(o?.name_ar || o?.name);
  return n && !S(c?.name_ar || c?.name).includes(n) ? n : '';
}

/**
 * plansWaiting(full, { level, access, year, only }) → { year, councils: [{ id, name, orgId, items, plan }], n, items, phases, milestones, blocked, empty }
 *  only: مجالس وسم السياق (اختياري). blocked: أعمال مقترحة لا تدخل الاعتماد بعد.
 */
export function plansWaiting(full = {}, { level, access = null, year = null, only = null } = {}) {
  const councils = new Map((full.councils || []).filter(c => c.is_active !== false).map(c => [S(c.id), c]))   /* ما تفتحه اللوحة (store.councils): الموقوف لا يُعتمد له */;
  const pfs = new Map((full.portfolios || []).map(p => [S(p.id), p]));
  const by = new Map();
  let blocked = 0;
  for (const w of visibleWorks(full, access, { level, filter: false })) {
    const h = resolveHome(w, full), cid = S(h.councilId || pfs.get(S(h.portfolioId))?.council_id);
    if (only?.length && !only.map(S).includes(cid)) continue;
    if (!isPlanLane(w.plan_lane) || !councils.has(cid)) { if (w.plan_state === 'proposed') blocked++; continue; }
    (by.get(cid) || by.set(cid, []).get(cid)).push(S(w.id));
  }
  const rows = [];
  const sum = { items: 0, phases: 0, milestones: 0 };
  for (const [id, ids] of by) {
    const plan = approvalPlan(full, { itemIds: ids, year });
    if (plan.empty) continue;
    const c = councils.get(id);
    rows.push({ id, name: S(c.name_ar || c.name), orgId: S(c.org_id), items: ids, plan });
    for (const k of Object.keys(sum)) sum[k] += plan.counts[k];
  }
  const orgAt = new Map((full.orgs || []).map(o => [S(o.id), o.sort_order ?? 0]));
  for (const r of rows) r.org = orgBeside(full, councils.get(r.id));
  rows.sort((a, b) => (orgAt.get(a.orgId) ?? 1e9) - (orgAt.get(b.orgId) ?? 1e9)
    || (councils.get(a.id).sort_order ?? 0) - (councils.get(b.id).sort_order ?? 0) || a.name.localeCompare(b.name, 'ar'));
  return { year, councils: rows, n: rows.length, counts: sum, blocked, empty: !rows.length };
}

/* «عملان ومرحلة ومعلمان» */
export function waitingText(c = {}) {
  return [c.items ? count(c.items, 'work') : '', c.phases ? count(c.phases, 'phase') : '',
    c.milestones ? count(c.milestones, ['معلم', 'معلمان', 'معالم', 'معلماً']) : ''].filter(Boolean).join(' و');
}
/* بعد حرف الجر: «في مجلسين» */
export const inCouncils = (n) => (n === 2 ? 'مجلسين' : count(n, 'council'));
/* مجالس تنتظر ولا يعرضها وسم المجلس في شريط السياق */
export const hiddenText = (n) => `${n === 1 ? 'مجلس ينتظر' : n === 2 ? 'مجلسان ينتظران' : `${count(n, 'council')} ${n <= 10 ? 'تنتظر' : 'ينتظر'}`} الاعتماد خارج وسم المجلس المختار.`;
/* الجملة الواحدة لما لا يدخل الاعتماد؛ '' إن لم يكن منه شيء */
export function blockedText(n) {
  if (!n) return '';
  const what = n === 1 ? 'عمل مقترح واحد لا يدخل' : n === 2 ? 'عملان مقترحان لا يدخلان' : `${n} ${n <= 10 ? 'أعمال مقترحة' : 'عملاً مقترحاً'} لا تدخل`;
  return `${what} الاعتماد بعد، إلى أن يُحدَّد المسار أو المجلس.`;
}
/* اللوحة على مجلس بعينه (أو كل المجالس حين cid فارغ)، بالسنة والمستوى نفسه. ap=1: تُفتح عند الاعتماد لا عند رأس الصفحة (مرة واحدة ثم يُزال) */
export function waitingHref(year, level = {}, cid = '') {
  return '#roadmap?' + new URLSearchParams({ view: 'board', year: S(year), f_o: S(level?.orgId),
    ...(level?.brandId ? { f_b: S(level.brandId) } : {}), ...(cid ? { f_c: S(cid) } : {}), ap: '1' }).toString();
}
