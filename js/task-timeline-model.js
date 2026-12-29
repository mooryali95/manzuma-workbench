/**
 * task-timeline-model.js (v6.44)
 * حساب «الخط الزمني» لمهامي: امتداد كل مهمة، نطاق المحور وتدرّجه، ونتيجة السحب.
 * دوال صافية بلا DOM لتُختبر بـ node --test.
 *
 * المهمة تبقى مهمة: لا صحة ولا تأخير محسوب من خطة. الامتداد من start_date
 * (اختياري، بعد ترحيل v6_44) إلى due_date، وما بلا بداية يوم واحد.
 * التواريخ نصوص ISO (YYYY-MM-DD) وتُحسب بالتوقيت العالمي لتسلم من فروق المناطق.
 */
import { fixCouncilName, TOP_NAME } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */

const DAY = 86400000;
const toMs = (iso) => Date.parse(iso + 'T00:00:00Z');
const toIso = (ms) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (iso, n) => toIso(toMs(iso) + n * DAY);
export const diffDays = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY);   /* b - a */
const weekday = (iso) => new Date(toMs(iso)).getUTCDay();   /* 0 الأحد … 6 السبت */

export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export const fmtDay = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

/* عرض اليوم بالبكسل لكل تكبير، والحد الأدنى للنطاق بالأيام */
export const ZOOM = {
  day:   { px: 40, label: 'يوم',  minDays: 42 },
  week:  { px: 16, label: 'أسبوع', minDays: 126 },
  month: { px: 5,  label: 'شهر',  minDays: 365 }
};
export const zoomOf = (z) => (ZOOM[z] ? z : 'week');

/* امتداد المهمة: null لما بلا موعد. البداية بعد النهاية تُهمل. */
export function spanOf(t) {
  if (!t?.due_date) return null;
  const end = t.due_date;
  const start = t.start_date && t.start_date <= end ? t.start_date : end;
  return { start, end, days: diffDays(start, end) + 1 };
}

/* نطاق المحور: يحوي كل الامتدادات واليوم، بهامش، ومحاذى لبداية الأسبوع (الأحد) أو الشهر */
export function axisRange(spans, zoom, today) {
  const z = ZOOM[zoomOf(zoom)];
  let lo = today, hi = today;
  for (const s of spans) { if (s.start < lo) lo = s.start; if (s.end > hi) hi = s.end; }
  let from, to;
  if (zoom === 'month') {
    from = addDays(lo.slice(0, 8) + '01', -1).slice(0, 8) + '01';            /* أول الشهر السابق */
    const m = new Date(toMs(hi.slice(0, 8) + '01'));
    to = toIso(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 3, 0));        /* آخر الشهر بعد شهرين */
  } else if (zoom === 'day') {
    from = addDays(lo, -weekday(lo) - 7);
    to = addDays(hi, 21);
  } else {
    from = addDays(lo, -weekday(lo) - 14);
    to = addDays(hi, 56);
  }
  if (diffDays(from, to) + 1 < z.minDays) to = addDays(from, z.minDays - 1);
  return { from, days: diffDays(from, to) + 1 };
}

/* تدرّج المحور: صف علوي (شهور أو سنوات) وصف سفلي (أيام أو أسابيع أو شهور) بمواضع بالأيام */
export function axisTicks(from, days, zoom) {
  const top = [], bottom = [];
  const push = (arr, key, label, at, extra = {}) => {
    const last = arr[arr.length - 1];
    if (last && last.key === key) { last.span = at - last.at + 1; return; }
    arr.push({ key, label, at, span: 1, ...extra });
  };
  for (let i = 0; i < days; i++) {
    const d = addDays(from, i);
    const y = d.slice(0, 4), m = Number(d.slice(5, 7)) - 1;
    if (zoom === 'month') {
      push(top, y, y, i);
      push(bottom, d.slice(0, 7), MONTHS[m], i, { first: m === 0 });
    } else {
      push(top, d.slice(0, 7), `${MONTHS[m]} ${y}`, i);
      if (zoom === 'day') bottom.push({ key: d, label: String(Number(d.slice(8))), at: i, span: 1, weekend: [5, 6].includes(weekday(d)), iso: d });
      else if (weekday(d) === 0 || i === 0) bottom.push({ key: d, label: fmtDay(d), at: i, span: 7, iso: d });
    }
  }
  if (zoom === 'week') bottom.forEach((b, i) => { b.span = (bottom[i + 1]?.at ?? days) - b.at; });
  return { top, bottom };
}

/* نتيجة السحب: move يحرّك الطرفين، start/end يغيّر طرفاً واحداً ولا يتجاوز الآخر */
export function applyDrag(span, mode, delta) {
  if (mode === 'move') return { start: addDays(span.start, delta), end: addDays(span.end, delta) };
  if (mode === 'start') { const s = addDays(span.start, delta); return { start: s > span.end ? span.end : s, end: span.end }; }
  if (mode === 'end') { const e = addDays(span.end, delta); return { start: span.start, end: e < span.start ? span.start : e }; }
  return { ...span };
}

/* التعديل المحفوظ. قبل ترحيل start_date يتحرك الموعد وحده. اليوم الواحد لا يحفظ بداية. */
export function patchFor(next, hasStart) {
  if (!hasStart) return { due_date: next.end };
  return { start_date: next.start < next.end ? next.start : null, due_date: next.end };
}

/* ─── الفلترة الزمنية والتجميع والترتيب (v6.47) ─────────────────── */

/* فترات سريعة: الأسبوع يبدأ الأحد. null = كل الفترات */
export const PERIODS = {
  '':      { label: 'كل الفترات' },
  week:    { label: 'هذا الأسبوع' },
  next14:  { label: 'أسبوعان' },
  month:   { label: 'هذا الشهر' },
  next30:  { label: '٣٠ يوماً' },
  quarter: { label: 'هذا الربع' }
};
export const periodOf = (k) => (k && PERIODS[k] ? k : '');

export function periodRange(key, today) {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)) - 1;
  const iso = (Y, M, D) => toIso(Date.UTC(Y, M, D));
  if (key === 'week') { const s = addDays(today, -weekday(today)); return { start: s, end: addDays(s, 6) }; }
  if (key === 'next14') return { start: today, end: addDays(today, 13) };
  if (key === 'month') return { start: iso(y, m, 1), end: iso(y, m + 1, 0) };
  if (key === 'next30') return { start: today, end: addDays(today, 29) };
  if (key === 'quarter') { const q = Math.floor(m / 3) * 3; return { start: iso(y, q, 1), end: iso(y, q + 3, 0) }; }
  return null;
}

/* المهمة داخل الفترة إن تقاطع امتدادها معها (لا إن وقع موعدها فيها فقط) */
export const overlaps = (span, r) => !r || (!!span && span.start <= r.end && span.end >= r.start);

/* المحور مضبوطاً على فترة: هامش صغير، ومحاذاة للأحد أو أول الشهر */
export function fitRange(r, zoom) {
  if (zoom === 'month') {
    const from = r.start.slice(0, 8) + '01';
    const m = new Date(toMs(r.end.slice(0, 8) + '01'));
    const to = toIso(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 0));
    return { from, days: diffDays(from, to) + 1 };
  }
  const from = addDays(r.start, -weekday(r.start));
  const to = addDays(r.end, 6 - weekday(r.end) + (zoom === 'day' ? 0 : 7));
  return { from, days: diffDays(from, to) + 1 };
}

export const GROUP_BY = { council: 'المجلس', assignee: 'المسؤول', priority: 'الأولوية', link: 'الجهة', none: 'بلا تجميع' };
export const SORT_BY = { start: 'البداية', due: 'الموعد', priority: 'الأولوية', title: 'العنوان' };
export const groupOf = (k) => (GROUP_BY[k] ? k : 'council');
export const sortOf = (k) => (SORT_BY[k] ? k : 'start');

const PR_LABEL = { 3: 'عاجلة', 2: 'مهمة', 1: 'عادية' };
const pr = (t) => Number(t.priority) || 2;

export function sorter(by) {
  const s = (t) => spanOf(t);
  const title = (a, b) => String(a.title).localeCompare(String(b.title), 'ar');
  if (by === 'due') return (a, b) => s(a).end.localeCompare(s(b).end) || pr(b) - pr(a) || title(a, b);
  if (by === 'priority') return (a, b) => pr(b) - pr(a) || s(a).start.localeCompare(s(b).start) || title(a, b);
  if (by === 'title') return title;
  return (a, b) => s(a).start.localeCompare(s(b).start) || pr(b) - pr(a) || s(a).end.localeCompare(s(b).end) || title(a, b);
}

/* المجموعات. ctx: { councilOf, councils, linkOf(t) → { key, label, icon } }.
   كل مجموعة تحمل امتدادها الكلي (أول بداية ← آخر موعد) لشريط الملخّص. */
export function timelineGroups(tasks, { councilOf, councils = [], linkOf, by = 'council', sort = 'start' } = {}) {
  const dated = [], undated = [];
  for (const t of tasks || []) (spanOf(t) ? dated : undated).push(t);
  const meta = new Map();
  const keyOf = (t) => {
    if (by === 'none') return ['_all', 'كل المهام', '▤', 0];
    if (by === 'priority') { const p = pr(t); return ['p' + p, PR_LABEL[p], p === 3 ? '▲' : p === 1 ? '▽' : '◆', 4 - p]; }
    if (by === 'assignee') return t.assignee ? ['a:' + t.assignee, t.assignee, '👤', 1] : ['_me', 'أنا', '★', 0];
    if (by === 'link') {
      const l = t.link_level ? linkOf?.(t) : null;
      return l ? ['l:' + l.key, l.label, l.icon || '●', 1] : ['_inbox', 'صندوق الالتقاط', '☐', 9];
    }
    if (!t.link_level) return ['_inbox', 'صندوق الالتقاط', '☐', 999];
    const c = councilOf?.(t);
    const i = councils.findIndex(x => x.id === c);
    return c && i > -1 ? [c, fixCouncilName(councils[i].name_ar), councils[i].icon || '◼', i] : ['_cmo', TOP_NAME, '★', 998];
  };
  const byKey = new Map();
  for (const t of dated) {
    const [k, label, icon, rank] = keyOf(t);
    if (!byKey.has(k)) { byKey.set(k, []); meta.set(k, { label, icon, rank }); }
    byKey.get(k).push(t);
  }
  const cmp = sorter(sort);
  const groups = [...byKey.keys()]
    .sort((a, b) => meta.get(a).rank - meta.get(b).rank || String(meta.get(a).label).localeCompare(String(meta.get(b).label), 'ar'))
    .map(k => {
      const list = byKey.get(k).sort(cmp);
      const sp = list.map(spanOf);
      return { key: k, ...meta.get(k), tasks: list,
        start: sp.reduce((m, x) => x.start < m ? x.start : m, sp[0].start),
        end: sp.reduce((m, x) => x.end > m ? x.end : m, sp[0].end),
        urgent: list.filter(t => pr(t) === 3).length };
    });
  const prU = (a, b) => pr(b) - pr(a) || String(b.created_at).localeCompare(String(a.created_at));
  return { groups, undated: undated.sort(prU) };
}

/* اليوم الواقع تحت المؤشر داخل مسار عرضه days*px، مع مراعاة الاتجاه */
export function dayAtX(clientX, rect, px, rtl = true) {
  const off = rtl ? rect.right - clientX : clientX - rect.left;
  return Math.max(0, Math.floor(off / px));
}

/* تغيير الموعد من القائمة مع احترام البداية (القيد: البداية ≤ الموعد):
   keepSpan (التأجيل) يزيح البداية بالمقدار نفسه؛ وإلا تبقى البداية ما لم تتجاوز الموعد الجديد فتُفرَّغ. */
export function duePatch(t, due, { keepSpan = false } = {}) {
  if (!t?.start_date) return { due_date: due || null };
  if (!due) return { due_date: null, start_date: null };
  if (keepSpan && t.due_date) return { due_date: due, start_date: addDays(t.start_date, diffDays(t.due_date, due)) };
  return { due_date: due, start_date: t.start_date <= due ? t.start_date : null };
}
