/**
 * task-timeline-model.js (v6.44)
 * حساب «الخط الزمني» لمهامي: امتداد كل مهمة، نطاق المحور وتدرّجه، ونتيجة السحب.
 * دوال صافية بلا DOM لتُختبر بـ node --test.
 *
 * المهمة تبقى مهمة: لا صحة ولا تأخير محسوب من خطة. الامتداد من start_date
 * (اختياري، بعد ترحيل v6_44) إلى due_date، وما بلا بداية يوم واحد.
 * التواريخ نصوص ISO (YYYY-MM-DD) وتُحسب بالتوقيت العالمي لتسلم من فروق المناطق.
 */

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

/* المجموعات: المجلس، ثم المكتب الأم وصندوق الالتقاط. داخلها بالبداية ثم الأولوية ثم العنوان. */
export function timelineGroups(tasks, { councilOf, councils = [] } = {}) {
  const dated = [], undated = [];
  for (const t of tasks || []) (spanOf(t) ? dated : undated).push(t);
  const byKey = new Map();
  const keyOf = (t) => (!t.link_level ? '_inbox' : councilOf?.(t) || '_cmo');
  for (const t of dated) { const k = keyOf(t); (byKey.get(k) || byKey.set(k, []).get(k)).push(t); }
  const pr = (t) => Number(t.priority) || 2;
  const sort = (a, b) => spanOf(a).start.localeCompare(spanOf(b).start) || pr(b) - pr(a)
    || spanOf(a).end.localeCompare(spanOf(b).end) || String(a.title).localeCompare(String(b.title), 'ar');
  const order = [...councils.map(c => c.id), '_cmo', '_inbox'];
  const label = (k) => k === '_cmo' ? 'المكتب الأم' : k === '_inbox' ? 'صندوق الالتقاط'
    : (councils.find(c => c.id === k)?.name_ar || 'مجلس');
  const groups = [...byKey.keys()]
    .sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
    .map(k => ({ key: k, label: label(k), icon: councils.find(c => c.id === k)?.icon || (k === '_inbox' ? '☐' : k === '_cmo' ? '★' : '◼'),
      tasks: byKey.get(k).sort(sort) }));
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
