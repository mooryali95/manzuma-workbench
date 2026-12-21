/**
 * desk-model.js (R5 «مكتب التشغيل»)
 * «اليوم» في «التشغيل» مكتب واحد بأقسام: اليوم · مهامي · مشاريعي · الطابور (#today?dk=…).
 * الصفحات القديمة (#tasks · #mine · #queue) تُحوَّل إلى قسمها في «التشغيل» وحده؛ «القيادة» بلا تغيير.
 * دوال نقية بلا DOM (مختبرة). الأرقام تُمرَّر من مصادرها: الحكم والعدّ من health-model (levelTally)،
 * والطابور من cockpitModel (المصدر نفسه لرقم «ينتظر قراري» في «نظرة»).
 */

export const DESK_SECTIONS = [
  { key: 'today', label: 'اليوم', icon: '☀', hint: 'ما يحتاجك اليوم: الأعمال المتأخرة والمعرّضة', legacy: null },
  { key: 'tasks', label: 'مهامي', icon: '✅', hint: 'مهامك المفتوحة بمواعيدها', legacy: 'tasks' },
  { key: 'projects', label: 'مشاريعي', icon: '📁', hint: 'الأعمال التي تديرها أو تعمل فيها', legacy: 'mine' },
  { key: 'queue', label: 'الطابور', icon: '⚖', hint: 'كل ما يحتاج انتباهك، بتحديد متعدد', legacy: 'queue' }
];
export const DESK_KEYS = DESK_SECTIONS.map(s => s.key);
const LEGACY = Object.fromEntries(DESK_SECTIONS.filter(s => s.legacy).map(s => [s.legacy, s.key]));

/* القسم من الرابط (dk)؛ غير المعروف ← «اليوم» */
export const resolveDesk = (params = {}) => (DESK_KEYS.includes(String(params?.dk || '')) ? String(params.dk) : 'today');

/* المسار القديم ← قسمه في المكتب (التشغيل وحده)، بكل معاملاته */
export function deskRedirect(view, params = {}, mode = '') {
  if (mode !== 'ops') return null;
  const dk = LEGACY[view];
  if (!dk) return null;
  const { dk: _old, ...rest } = params || {};
  return { view: 'today', params: { dk, ...rest } };
}

/* معاملات القسم: النطاق (f_*) وسياق الشريط يرافقان التبديل، ومعاملات القسم السابق لا */
const KEEP = /^(f_|per$|xk$|xc$|xs$|xt$)/;
export function deskHref(key, params = {}) {
  const q = new URLSearchParams();
  if (key !== 'today') q.set('dk', key);
  for (const [k, v] of Object.entries(params || {})) if (KEEP.test(k) && v !== undefined && v !== null) q.set(k, String(v));
  const s = q.toString();
  return '#today' + (s ? '?' + s : '');
}

/**
 * deskCounts({ tally, openTasks, myWorks, queue }) → { today, tasks, projects, queue }
 *  tally: levelTally (health-model) — «اليوم» = المتأخر + المعرّض؛ openTasks/myWorks/queue أعداد من مصادرها (null = غير متاح)
 */
export function deskCounts({ tally = null, openTasks = null, myWorks = null, queue = null } = {}) {
  const n = (x) => (x == null || !Number.isFinite(Number(x)) ? null : Math.max(0, Number(x)));
  return {
    today: tally ? n((tally.late || 0) + (tally.at_risk || 0)) : null,
    tasks: n(openTasks),
    projects: n(myWorks),
    queue: n(queue)
  };
}

/* تبويبات المكتب: [{ key, label, icon, hint, href, n, active }] — available يحجب «مهامي» حين تُعطَّل المهام */
export function deskTabs(active, counts = {}, params = {}, { tasksEnabled = true } = {}) {
  const cur = DESK_KEYS.includes(active) ? active : 'today';
  return DESK_SECTIONS.filter(s => s.key !== 'tasks' || tasksEnabled)
    .map(s => ({ key: s.key, label: s.label, icon: s.icon, hint: s.hint, href: deskHref(s.key, params), n: counts[s.key] ?? null, active: s.key === cur }));
}
