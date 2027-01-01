/**
 * card-rules.js (v6.119) · قواعد «البطاقات» النقية، تعمل بها صفحة الجوال (card.js) وصفحة المكتب.
 * بلا متصفح ولا مخزن، ولا يستورد إلا dates.js. القاعدة (v6_118 وv6_119) هي الحكم؛ هذا الملف ينبّه قبلها فقط.
 * قاعدة قبل v6_119 تُعرف بغياب head عن البطاقة وoffer عن المطلوب، وكل دالة هنا تعمل معها.
 * يقبل بوابة الرابط {start,end} وصف المرحلة {start_date,end_date}، وسطر الرابط {with,gate} وصف القاعدة {blocker_with,gate_name}.
 */
import { MONTHS, addDays, dayDiff, gregorian, riyadhDay, riyadhToday } from './dates.js';

export const LIMITS = { text: 300, name: 80, title: 60, value: 500, entries: 40, cards: 30, members: 60, days: 3, dayNote: 60, note: 200, org: 80, time: 60, from: 80 };
export const FIRST_MEETING = '2027-01-12';
const FIRST_START = '2026-12-01';
export const STAGES = { named: 'مرشح', approached: 'تواصلنا معه', agreed: 'وافق', declined: 'معتذر' };
/* ما يقوله صاحب البطاقة عن العضو (named = لم يُسأل بعد)، وما يقوله عن القرار */
export const ANSWERS = { agreed: 'مؤكد', approached: 'بانتظار الرد', declined: 'معتذر' };
export const CHOICES = { accepted: 'اعتُمد', declined: 'لم يُعتمد', waiting: 'لم يُقرَّر بعد' };
/* لماذا لم يصل؟ جدول واحد للإيصال والقائمة والبطاقة ونموذج المكتب. '' = قاعدة قبل v6_119 لا تقول السبب */
export const LOST_WHY = { newer: 'كتبت غيره هنا', confirmed: 'أكّده المكتب قبل وصوله', chosen: 'اختار المكتب يوماً قبل وصوله', closed: 'أُغلق هذا المطلوب قبل وصوله', taken: 'سجّله غيرك', gone: 'لم يعد هذا مطلوباً', card: 'لم تعد هذه البطاقة معك', '': 'تغيّر عند المكتب قبل وصوله' };
export const BLOCKER_WITH = { manager: 'مدير المحفظة', office: 'المكتب', entity: 'الجهة' };
export const CARD_TYPES = { brand: 'براند', project: 'مشروع', initiative: 'مبادرة' };
export const SEAT_WORDS = { proposed: 'مقترح', invited: 'مدعو', confirmed: 'مثبت' };   /* كلمات SEAT_STATES نفسها (يحرسها الاختبار) */

/* ─── الأيام ─── */
const weekday = (iso) => new Date(iso + 'T00:00:00Z').getUTCDay();   /* 2 = الثلاثاء، 3 = الأربعاء */
export const dayText = (d, o = {}) => gregorian(d, { year: false, ...o }).replace('،', '');
/* الاجتماع القادم: الثلاثاء (واليوم إن كان ثلاثاء)، ولا يسبق أول اجتماع */
export function nextMeeting(today) {
  const t = addDays(today, (2 - weekday(today) + 7) % 7);
  return t > FIRST_MEETING ? t : FIRST_MEETING;
}
/* أول يوم يُحسب تحديثه لهذه الدورة: الأربعاء بعد كل اجتماع؛ وقبل أول اجتماع كل ما وصل محسوب */
export function weekStart(today) {
  return today <= FIRST_MEETING ? FIRST_START : addDays(today, -((weekday(today) - 3 + 7) % 7));
}
export const updatedThisWeek = (at, today) => !!at && riyadhDay(at) >= weekStart(today);

/* ─── البوابات ─── */
const gs = (g) => String(g.start ?? g.start_date ?? '').slice(0, 10), ge = (g) => String(g.end ?? g.end_date ?? '').slice(0, 10);
export const GATE_STATES = { done: 'تم', pending: 'بانتظار التأكيد', late: 'متأخر', active: 'جارٍ', todo: 'لم يبدأ' };
export function gateState(g, today) {
  const end = ge(g), start = gs(g), rep = g.reported_on ? String(g.reported_on).slice(0, 10) : '';
  const key = g.status === 'completed' ? 'done' : rep ? 'pending' : end && today > end ? 'late' : start && today >= start ? 'active' : 'todo';
  return { key, ar: GATE_STATES[key], note: key === 'pending' && end && rep > end ? 'أُغلقت بعد موعدها' : '' };
}
/* هل تسمّي العبارة أشهر البوابة كلها ولا شهراً غيرها؟ نُقلت أو امتدت: عبارة الشهر القديم تسقط. ووصف بلا شهر («يشمل ورشة») ليس موعداً */
function namesMonths(text, s, e) {
  const said = new Set(text.split(/[^\u0621-\u064A]+/).map(w => MONTHS.findIndex(m => w === m || (/^[وبلف]/.test(w) && w.slice(1) === m))).filter(i => i > -1));
  const has = new Set(); for (let m = +s.slice(0, 4) * 12 + +s.slice(5, 7) - 1, to = +e.slice(0, 4) * 12 + +e.slice(5, 7) - 1; m <= to; m++) has.add(m % 12);
  return said.size === has.size && [...has].every(m => said.has(m));
}
/* الشهر ما دامت البوابة على أشهر كاملة (وبعبارة الخطة إن وُجدت)؛ وإن حُرّك موعدها فاليوم نفسه */
export function gateWhen(g, reqs = []) {
  const s = gs(g), e = ge(g);
  if (!e) return '';
  if (reqs.some(r => r.kind === 'dates' && (r.gate ?? r.phase_id) === g.id && chosenDay(r) === e)) return dayText(e);   /* اليوم الذي ثبّته المكتب، ولو كان آخر الشهر */
  if (s.slice(8) !== '01' || addDays(e, 1).slice(8) !== '01') return dayText(e);
  const a = MONTHS[+s.slice(5, 7) - 1], b = MONTHS[+e.slice(5, 7) - 1];
  if (g.when && namesMonths(g.when, s, e)) return g.when;
  return s.slice(0, 7) === e.slice(0, 7) ? a : `${a} – ${b}`;
}

/* ─── المطلوبات ─── */
/* العدد من المقاعد. complete = امتلأت المقاعد عند المكتب. have = ما سُمّي ولم يعتذر (المؤكد والمنتظر وما كتبه ولم يُرسل)؛
   والمُعاد لا يُحسب حتى يُصحَّح، منه أو من غيره. out = مؤكدون اعتذروا بعد التأكيد. blank = سطور فارغة تُعرض له.
   rows: سطور reqRows بعد المسودة؛ وبلاها ما في الخادم وحده */
export function membersInfo(req, rows = req.entries || []) {
  const has = (st) => (req.entries || []).filter(e => e.state === st).length, no = (e) => e.stage === 'declined';
  const needed = Number(req.needed ?? 6), filled = Number(req.filled || 0);
  const out = rows.filter(e => e.state === 'confirmed' && no(e)).length, named = (e) => e.state === 'proposed' || e.state === 'draft' || (e.state === 'returned' && e.local);
  const counts = (e) => named(e) && !no(e) && (!e.local || !kindOf('members').check(e));
  const have = Math.max(0, filled - out) + rows.filter(counts).length;
  const open = rows.filter(e => e.mine !== false && !counts(e) && !no(e) && ['proposed', 'draft', 'returned'].includes(e.state)).length;   /* سطوره التي يصححها أو يكملها في مكانها */
  return { needed, filled, fixed: Number(req.fixed || 0), pending: has('proposed'), returned: has('returned'), complete: filled - out >= needed, have, out, blank: Math.max(0, needed - have - open) };
}
const rowsOf = (req, ...st) => (req.entries || []).filter(e => st.includes(e.state));
const onOf = (e) => String(e?.on ?? e?.value_on ?? '').slice(0, 10);
/* آخر سطر مسجّل أو مُعاد، لما له قيمة واحدة (يوم حدث، نص، علامة) */
export const reqValue = (req) => rowsOf(req, 'recorded', 'returned').at(-1) || null;
/* تغيّر اليوم المقترح بعد جوابه: أجاب عن يوم سابق، وما اختاره ليس اليوم الجديد. وجواب بلا offer لا يتغيّر.
   وسُحب اليوم: لا مقترح الآن، وكل ما كتبه قبول له ولم يمضِ. يوم مضى يخفيه الخادم، فلا يُحسب سحباً. e: سطر واحد، وبلاه سطوره كلها */
export function movedDay(req, e = null, today = riyadhToday()) {
  const mine = e ? [e] : rowsOf(req, 'proposed').filter(x => x.mine !== false);
  if (!req.offer) return mine.length > 0 && mine.every(x => x.offer && x.offer === onOf(x)) && mine.some(x => onOf(x) >= today);
  return mine.some(e => e.offer) && !mine.some(e => !e.offer || e.offer === req.offer || onOf(e) === req.offer);
}
const chosenDay = (req) => onOf(rowsOf(req, 'confirmed')[0]);
/* الأيام المقترحة. place: fixed ثُبّت على البوابة · outside خارج شهر الخطة · none بلا بوابة */
export function datesInfo(req, gate = null) {
  const options = rowsOf(req, 'proposed'), returned = rowsOf(req, 'returned'), on = chosenDay(req);
  const place = !on ? null : !gate || !ge(gate) ? 'none' : on === ge(gate) || (on >= gs(gate).slice(0, 8) + '01' && on.slice(0, 7) <= ge(gate).slice(0, 7)) ? 'fixed' : 'outside';
  return { options, returned, on, place, state: on ? 'chosen' : options.length ? 'waiting' : returned.length ? 'returned' : 'todo' };
}
export function listInfo(req) {
  const filled = rowsOf(req, 'recorded').length, needed = Number(req.needed) || null, closed = !!(req.closed ?? req.closed_at);
  return { filled, needed, closed, returned: rowsOf(req, 'returned').length, complete: filled > 0 && (needed ? filled >= needed : closed) };
}

/* ─── سجل أنواع المطلوب: مصدر واحد لصفحة الجوال ولصفحة المكتب ───
   label الاسم · fills ما يكتبه صاحبها · done متى يكتمل · office ما يفعله المكتب · goes أين يذهب
   open(req): بقي عليه شيء؟ · complete(req): اكتمل؟ · status(req, gate): الحالة بكلمة · rec(سطر السجل): جملة «آخر تحديث»
   fields: ما يملكه النوع من حقول السطر في القاعدة · check(سطر المسودة, today, المطلوب): خطأ السطر أو '' · all(السطور كلها بعد المسودة): خطأ المجموع أو ''
   lead: كم بوابة قبل بوابته يصير عليه (الموعد يُقترح والبوابة التي قبله في اليد)
   لا يتفرع أحد على النوع خارج هذا السجل إلا الرسم: رسّام صغير لكل نوع، وغير المعروف يُعرض نصاً */
const single = (over) => ({ one: true, open: (r) => !rowsOf(r, 'recorded').length, complete: (r) => rowsOf(r, 'recorded').length > 0,
  status: (r) => rowsOf(r, 'recorded').length ? 'سُجّل' : 'لم يُسجَّل', rec: (x) => `سُجّل: ${x.title}`, check: () => '', all: () => '', ...over });
/* اليوم المحفوظ لهذا السطر: يوم مضى ولم يغيّره لا يُرفض. ونسخة «عدّله» تُقاس على سطر غيرها الذي نُسخت منه */
const dayWas = (r, e) => onOf((r?.entries || []).find(x => x.id === e.id && x.state !== 'withdrawn') || (e.copy && rowsOf(r || {}, 'recorded', 'returned').filter(x => x.mine === false).at(-1)) || null);
const okWord = (r) => { const v = rowsOf(r, 'recorded').at(-1); return !v ? 'لم يُسجَّل' : v.ok ? 'أكّده المكتب' : 'سُجّل'; };
const TEXT = single({ fields: ['text'], label: 'نص أو رابط', fills: 'نصاً قصيراً أو رابطاً', done: 'حين يُكتب', office: 'يقرأه، أو يعيده بسبب', goes: 'سطر المطلوب في البطاقة',
  check: (e) => cleanText(e.text) ? textError(e.text, 'النص', LIMITS.value) : 'اكتب النص أو الرابط' });
export const KINDS = {
  members: { fields: ['name', 'title', 'org', 'stage'], label: 'أعضاء مجلس', fills: 'اسم كل عضو وجهته وجوابه', done: 'حين تمتلئ مقاعد المجلس', office: 'يؤكد الأسماء، أو يعيدها بسبب', goes: 'مقاعد المجلس',
    open: (r) => { const m = membersInfo(r); return m.have < m.needed; }, complete: (r) => membersInfo(r).complete,
    status: (r) => { const m = membersInfo(r); return m.complete ? 'اكتملت الأسماء' : `${m.filled - m.out} من ${m.needed}${m.pending ? ` · ${m.pending} بانتظار المكتب` : ''}`; },
    rec: (x) => x.stages ? `حُدّثت حالة ${count(x.stages, 'عضو', 'عضوين', 'أعضاء', 'عضواً')}` : x.n ? `سُجّل ${count(x.n, 'عضو واحد', 'عضوان', 'أعضاء', 'عضواً')}` : `عُدّلت ${x.title}`,
    check: (e) => !('name' in e) && e.state !== 'draft' ? '' : cleanText(e.name).length < 2 ? 'اكتب اسم العضو' : textError(e.name, 'الاسم', LIMITS.name) || textError(e.title, 'الصفة', LIMITS.title) || textError(e.org, 'الجهة', LIMITS.org),
    all: (rows) => rows.length > LIMITS.members ? `القائمة طويلة جداً: ${LIMITS.members} اسماً على الأكثر` : '' },
  dates: { fields: ['on', 'text', 'offer'], lead: 1, label: 'مواعيد مقترحة', fills: 'يوماً إلى ثلاثة أيام، ومع كل يوم وقته إن عُرف', done: 'حين يختار المكتب يوماً', office: 'يختار يوماً واحداً، أو يعيد الأيام بسبب', goes: 'تاريخ البوابة إن كان في شهرها',
    open: (r) => ['todo', 'returned'].includes(datesInfo(r).state) || (!datesInfo(r).on && movedDay(r)), complete: (r) => !!datesInfo(r).on,
    status: (r, g) => { const d = datesInfo(r, g); return { todo: 'لم يُقترح يوم', waiting: 'بانتظار المكتب', returned: 'أعادها المكتب', chosen: `الموعد ${dayText(d.on || '2027-01-01')}${d.place === 'outside' ? ' · خارج شهر الخطة' : ''}` }[d.state]; },
    rec: (x) => x.n ? `اقتُرح ${count(x.n, 'يوم', 'يومان', 'أيام', 'يوماً')}: ${x.title}` : `عُدّلت الأيام المقترحة: ${x.title}`,
    check: (e, today, r) => !e.on ? (r?.offer ? 'اختر اليوم البديل، أو اختر «المقترح مناسب»' : 'اختر اليوم المقترح') : e.on < today ? 'اليوم المقترح مضى. اختر يوماً قادماً' : e.on > '2035-12-31' ? 'راجع سنة اليوم المقترح' : textError(e.text, 'الوقت', LIMITS.dayNote),
    all: (rows) => { const d = rows.map(onOf).filter(Boolean); return rows.length > LIMITS.days ? `اقترح ${LIMITS.days} أيام على الأكثر` : new Set(d).size < d.length ? 'اليوم نفسه مكتوب مرتين. اختر أياماً مختلفة' : ''; } },
  place: single({ fields: ['time', 'text'], lead: 1, label: 'الوقت والمكان', fills: 'وقت الانعقاد ومكانه', done: 'حين يُكتب الوقت أو المكان', office: 'يؤكده، أو يعيده بسبب', goes: 'سطر المطلوب في البطاقة', status: okWord,
    check: (e) => cleanText(e.time) || cleanText(e.text) ? textError(e.time, 'الوقت', LIMITS.time) || textError(e.text, 'المكان', LIMITS.value) : 'اكتب الوقت أو المكان' }),
  docs: single({ fields: ['text', 'on'], lead: 1, label: 'الوثائق', fills: 'من يجهّزها ومتى تكون جاهزة', done: 'حين يُكتب من يجهّزها أو اليوم', office: 'يؤكدها، أو يعيدها بسبب', goes: 'سطر المطلوب في البطاقة', status: okWord,
    check: (e, today, r) => !cleanText(e.text) && !e.on ? 'اكتب من يجهّز الوثائق أو متى تكون جاهزة' : e.on && e.on < today && e.on !== dayWas(r, e) ? 'اليوم الذي تكون فيه الوثائق جاهزة مضى. اختر يوماً قادماً' : e.on > '2035-12-31' ? 'راجع سنة جاهزية الوثائق' : textError(e.text, 'من يجهّزها', LIMITS.value) }),
  date: single({ fields: ['on'], label: 'يوم حدث', fills: 'اليوم الذي تم فيه', done: 'حين يُسجَّل اليوم', office: 'يقرأه، أو يعيده بسبب', goes: 'سطر المطلوب في البطاقة',
    status: (r) => { const v = rowsOf(r, 'recorded').at(-1); return v ? dayText(onOf(v)) : 'لم يُسجَّل'; },
    rec: (x) => x.on ? `سُجّل ${x.title}: ${dayText(x.on)}` : `سُجّل: ${x.title}`, check: (e, today) => !e.on ? 'اختر اليوم' : e.on > today ? 'اليوم لم يأتِ بعد' : '' }),
  list: { fields: ['name', 'text'], label: 'قائمة أسماء', fills: 'اسماً في كل سطر، وملاحظة إن لزمت', done: 'حين يكتمل العدد، أو يقول صاحبها «اكتملت القائمة»', office: 'يقرأها، أو يعيد اسماً بسبب', goes: 'سطور المطلوب في البطاقة، ولا يُنشأ منها مورد ولا جهة',
    open: (r) => !listInfo(r).complete, complete: (r) => listInfo(r).complete,
    status: (r) => { const l = listInfo(r); return l.complete ? `اكتملت القائمة: ${l.filled}` : l.needed ? `${l.filled} من ${l.needed}` : l.filled ? `${l.filled} حتى الآن` : 'لم يُسجَّل'; },
    rec: (x) => x.closed ? `اكتملت ${x.title}` : x.n ? `${x.title}: سُجّل ${count(x.n, 'اسم واحد', 'اسمان', 'أسماء', 'اسماً')}` : `عُدّلت ${x.title}`,
    check: (e) => 'closed' in e ? '' : cleanText(e.name).length < 2 ? 'اكتب الاسم' : textError(e.name, 'الاسم', LIMITS.name) || textError(e.text, 'الملاحظة', LIMITS.note),
    all: (rows) => rows.length > LIMITS.members ? `القائمة طويلة جداً: ${LIMITS.members} اسماً على الأكثر` : '' },
  text: TEXT,
  /* القرار اختيار ويومه وملاحظة؛ وسطر بلا choice (قاعدة قبل v6_119، أو جواب قديم) نص كما كان. «لم يُقرَّر بعد» جواب ولا يُكمل المطلوب */
  decision: single({ fields: ['choice', 'on', 'text'], label: 'قرار', fills: 'هل اعتُمد، وفي أي يوم', done: 'حين يُعتمد أو لا يُعتمد', office: 'يؤكده، أو يعيده بسبب', goes: 'سطر المطلوب في البطاقة',
    open: (r) => !rowsOf(r, 'recorded').some(e => e.choice !== 'waiting'), complete: (r) => rowsOf(r, 'recorded').some(e => e.choice !== 'waiting'),
    status: (r) => { const v = rowsOf(r, 'recorded').at(-1); return !v?.choice ? okWord(r) : [CHOICES[v.choice], onOf(v) && dayText(onOf(v))].filter(Boolean).join(' · '); },
    check: (e, today, r) => !('choice' in e) ? (e.local && r && asked(r) ? 'اختر القرار' : TEXT.check(e)) : !Object.hasOwn(CHOICES, e.choice ?? '') ? 'اختر القرار' : e.choice === 'waiting' ? textError(e.text, 'الملاحظة', LIMITS.value)
      : !e.on ? 'اختر يوم القرار' : e.on > today ? 'يوم القرار لم يأتِ بعد' : e.on < '2026-01-01' ? 'راجع سنة القرار' : textError(e.text, 'الملاحظة', LIMITS.value) }),
  tick: single({ fields: [], label: 'علامة تم', fills: 'علامة واحدة', done: 'حين يضعها', office: 'يقرأها، أو يعيدها بسبب', goes: 'سطر المطلوب في البطاقة', status: (r) => rowsOf(r, 'recorded').length ? 'تم' : 'لم يتم' }),
};
export const kindOf = (k) => Object.hasOwn(KINDS, k ?? '') ? KINDS[k] : TEXT;
export const reqStatus = (req, gate = null) => kindOf(req.kind).status(req, gate);
export const reqComplete = (req) => kindOf(req.kind).complete(req);
/* هل بقي على صاحب البطاقة شيء فيه؟ ما أرسله وينتظر المكتب ليس عليه */
const backed = (req) => rowsOf(req, 'returned').some(e => e.mine !== false);   /* أعاده المكتب إليه: عليه الآن ولو كان لبوابة قادمة */
export const reqOpen = (req) => backed(req) || kindOf(req.kind).open(req);
/* يوم أعاده المكتب ولم يُعدَّل: يحل محله أول يوم جديد (wb_card_write)، فلا يُحسب من الثلاثة */
export const staleDay = (req, e) => req.kind === 'dates' && e.state === 'returned' && !e.local;
/* السطر المحفوظ وعليه ما غيّره. تغيّر القرار: يومه القديم ليس يوم القرار الجديد، ونص الجواب القديم ليس ملاحظته */
const overlay = (req, stored, row) => {
  const x = { ...stored, ...row };
  if (req.kind === 'decision' && row.choice && row.choice !== stored?.choice) { if (!Object.hasOwn(row, 'on')) x.on = ''; if (!stored?.choice && !Object.hasOwn(row, 'text')) x.text = ''; }
  if (req.kind === 'decision' && x.choice === 'waiting') x.on = '';
  return x;
};
/* سطور المطلوب كما ستكون بعد المسودة: ما وصل، وعليه ما كُتب ولم يُرسل (local). ويوم غيره المُعاد لا يظهر: لا يملك فيه شيئاً */
export function reqRows(req, draft) {
  const mine = Object.entries(draft?.entries || {}).filter(([, e]) => e.req === req.id && !('closed' in e)), by = new Map(mine);
  const old = (req.entries || []).filter(e => e.state !== 'withdrawn' && !(e.mine === false && staleDay(req, e))).map(e => by.has(e.id) ? { ...overlay(req, e, by.get(e.id)), local: true } : e);
  const ids = new Set(old.map(e => e.id));
  return [...old, ...mine.filter(([id]) => !ids.has(id)).map(([id, e]) => ({ id, state: 'draft', mine: true, ...e, local: true }))].filter(e => !e.remove);
}
/* بطاقة مجلس: فيها أعضاء مجلس. ورقتها واحدة تُعاد في يوم واحد، فالتاريخ والمكان والأعضاء والوثائق عليه الآن مهما كانت بوابتها */
export const councilCard = (card) => (card.reqs || []).some(r => r.kind === 'members');
const PAPER = ['dates', 'place', 'members', 'docs'];
const dueNow = (card) => {
  const gates = card.gates || [], left = gates.filter(g => g.status !== 'completed'), gate = left.find(g => !g.reported_on) || left[0] || null, at = gates.indexOf(gate), paper = councilCard(card);
  return { gates, gate, at, now: (r) => { if (backed(r) || (paper && PAPER.includes(r.kind))) return true; const i = gates.findIndex(g => g.id === r.gate); return i < 0 || !gate || i - (kindOf(r.kind).lead || 0) <= at; } };
};
/* البوابة التي في اليد، وما عليه الآن، وما بعدها */
export function cardNow(card, today) {
  const reqs = card.reqs || [], { gates, gate, at, now } = dueNow(card);
  const open = reqs.filter(reqOpen), due = open.filter(now), laterReq = open.find(r => !now(r)), laterGate = gate ? gates[at + 1] : null;
  const next = laterReq ? { kind: 'req', text: laterReq.title, when: gateWhen(gates.find(g => g.id === laterReq.gate) || {}, reqs) }
    : laterGate ? { kind: 'gate', text: laterGate.name ?? laterGate.name_ar, when: gateWhen(laterGate, reqs) } : null;
  return { gate, state: gate ? gateState(gate, today) : null, due, next };
}
/* «القادم» مأخوذ من الخطة: أول مطلوب لم يُسجَّل، وإلا البوابة التالية */
export function planNext(card, today) {
  const n = cardNow(card, today);
  return n.due[0]?.title || n.next?.text || '';
}

/* ─── آخر تحديث والعائق ─── */
export const count = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : n % 100 >= 3 && n % 100 <= 10 ? `${n} ${few}` : `${n} ${many}`;
export const recText = (x) => x.n === 0 && kindOf(x.kind).one ? `أُلغي ما سُجّل: ${x.title}` : kindOf(x.kind).rec(x);
const newest = (ups) => [...(ups || [])].sort((a, b) => String(b.at).localeCompare(String(a.at)));
const empty = (u) => u.nothing === true;
/* { text, at } أو null إن لم يصل شيء. «لا جديد» يحدّث الوقت وحده */
export function latestLine(updates) {
  const all = newest(updates); if (!all.length) return null;
  const u = all.find(x => !empty(x)), gate = u && (u.gate ?? u.gate_name);
  const text = !u ? 'لا جديد' : u.done || u.next || (u.recs || []).map(recText).join(' · ')
    || (gate ? `أُبلغ بإغلاق «${gate}»` : '') || (u.blocker ? `عائق: ${u.blocker}` : u.no_blocker ? 'لا عائق' : 'لا جديد');
  return { text, at: all[0].at };
}
/* آخر ما قيل عن العائق: يبقى مفتوحاً حتى يُقال «لا عائق» */
export function openBlocker(updates) {
  const u = newest(updates).find(x => x.blocker || x.no_blocker);
  if (!u?.blocker) return null;
  const w = u.with ?? u.blocker_with ?? null;
  return { text: u.blocker, with: w, withAr: BLOCKER_WITH[w] || '', from: u.from ?? u.blocker_from ?? '', at: u.at };
}

/* ─── النص ─── */
/* خطوات wb_card_text نفسها بالترتيب نفسه؛ والعينات مشتركة في tests/fixtures/contact-cases.json */
// eslint-disable-next-line no-control-regex
export const cleanText = (t) => String(t ?? '').replace(/[\u0001-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[ \t]+/g, ' ').trim();
export function hasContact(text) {
  let d = cleanText(text).replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6f0)
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/[\u00a0\u2000-\u200a\u202f]/g, ' ').replace(/[\u2010-\u2015\u2212]/g, '-');
  if (/(wa\.me|whatsapp\.com|tel:|mailto:)/i.test(d)) return true;
  d = d.replace(/https?:\/\/[^\s]+/gi, '|')
    .replace(/(^|[^0-9])((20|14)[0-9]{2}[-/.][0-9]{1,2}[-/.][0-9]{1,2}|[0-9]{1,2}[-/.][0-9]{1,2}[-/.](20|14)[0-9]{2})(?![0-9])/g, '$1|');
  return /[^\s@]+@[^\s@]+\.[^\s@]+/.test(d)
    || /(^|[^0-9])((\+|00)[0-9]{10,}|966[0-9]{8,9}|0[1-9][0-9]{8}|5[0-9]{8}|9200[0-9]{5})([^0-9]|$)/.test(d.replace(/([0-9])[ \-()./_]+(?=[0-9])/g, '$1'));
}
/* نص الخطأ أو '' */
export function textError(text, label, max = LIMITS.text) {
  if ([...cleanText(text)].length > max) return `«${label}» أطول من ${max} حرفاً`;
  return hasContact(text) ? `لا تكتب رقم جوال أو بريداً في «${label}»` : '';
}
const norm = (s) => cleanText(s).toLowerCase().replace(/[\u0640\u064b-\u0652\u0670]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[–—\-\s]+/g, ' ').trim();
export const sameName = (a, b) => !!norm(a) && norm(a) === norm(b);

/* ─── المسودة والإرسال (الجوال، و«حدّث نيابة عنه») ───
   المسودة: { done, next, plan, block: 'no'|'yes'|null, blocker, from, with, ask, gate: {id,on,evidence}|null, entries: { [uuid]: سطر } }
   next = null: لم يُلمس، وplan ما أُخذ من الخطة. السطر: { req, name, title, stage } · { req, stage } · { req, on } · { req, text } · { req, on, text } يوم مقترح · { req, name, text } اسم في قائمة · { req, closed } · { req } · { req, remove } */
export const newDraft = (plan = '') => ({ done: '', next: null, plan, block: null, blocker: '', from: '', with: '', ask: '', gate: null, entries: {} });
export function cardBody(id, draft) {
  const c = { id }; if (!draft) return c;
  const done = cleanText(draft.done), mine = draft.next == null ? '' : cleanText(draft.next), block = cleanText(draft.blocker), from = cleanText(draft.from);
  const rows = Object.entries(draft.entries || {}).map(([eid, e]) => ({ id: eid, ...e }));
  if (done) c.done = done;
  if (mine) c.next = mine;
  if (draft.block === 'no') c.no_blocker = true;
  if (draft.block === 'yes' && block) c.blocker = { text: block, ...(from ? { from } : {}), ...(draft.with ? { with: draft.with } : {}) };
  if (draft.gate) c.gate = { id: draft.gate.id, on: draft.gate.on, ...(cleanText(draft.gate.evidence) ? { evidence: cleanText(draft.gate.evidence) } : {}) };
  if (rows.length) c.entries = rows;
  if (Object.keys(c).length > 1 && draft.next == null && cleanText(draft.plan)) c.next = cleanText(draft.plan);
  if (cleanText(draft.ask)) c.ask = cleanText(draft.ask);   /* v6_120، بعد سطر الخطة: طلب التعديل وحده ليس تحديث الأسبوع */
  return c;
}
/* لم يُكتب فيها شيء: ما جاء من الخطة ولم يُلمس لا يُحسب */
export const isEmptyCard = (draft) => Object.keys(cardBody('x', draft)).length === 1 && !(draft?.block === 'yes');
/* ما يُحسب في حد المطلوب: بعد v6_119 لكل شخص أيامه، فيوم غيره لا يُحسب عليه */
const limited = (q, rows) => rows.filter(e => e.state !== 'unchosen' && !staleDay(q, e) && !(q.kind === 'dates' && 'offer' in q && e.mine === false));
/* أول خطأ في المسودة: { field, text } أو null. مع reqs تُفحص السطور بقواعد نوعها، وfield = req:<المعرّف> */
export function draftError(draft, today, reqs = []) {
  if (!draft) return null;
  const bad = (field, v, label, max) => { const t = textError(v, label, max); return t && { field, text: t }; };
  return bad('done', draft.done, 'تم') || bad('next', draft.next, 'القادم') || bad('ask', draft.ask, 'الطلب')
    || (draft.block === 'yes' ? (cleanText(draft.blocker) ? bad('blocker', draft.blocker, 'العائق') || bad('from', draft.from, 'ممن', LIMITS.from) : { field: 'blocker', text: 'اكتب العائق، أو اختر «لا عائق»' }) : null)
    || (draft.gate ? (!draft.gate.on ? { field: 'gate_on', text: 'اكتب تاريخ إغلاق البوابة' }
      : draft.gate.on > today ? { field: 'gate_on', text: 'تاريخ إغلاق البوابة لا يكون بعد اليوم' }
        : dayDiff(draft.gate.on, today) > 366 ? { field: 'gate_on', text: 'تاريخ إغلاق البوابة أقدم من سنة. راجعه' } : bad('evidence', draft.gate.evidence, 'الدليل')) : null)
    || (Object.keys(draft.entries || {}).length > LIMITS.entries ? { field: 'entries', text: `أرسل ${LIMITS.entries} سطراً على الأكثر في المرة` } : null)
    || reqs.reduce((bad, q) => {
      const mine = Object.entries(draft.entries || {}).filter(([, e]) => e.req === q.id).map(([id, e]) => ({ id, ...e }));
      if (bad || !mine.length || (q.kind === 'dates' && datesInfo(q).on)) return bad;   /* اختار المكتب: ما بقي في المسودة يرده الخادم في skipped ولا يحبس البطاقة */
      const k = kindOf(q.kind), t = mine.filter(e => !e.remove).map(e => k.check(e, today, q)).find(Boolean) || k.all(limited(q, reqRows(q, draft)));
      return t ? { field: 'req:' + q.id, text: t } : null;
    }, null);
}
/* أول خطأ في ما كُتب على بطاقة في صفحة الجوال: { req, id, text } للسطر، { req, id: '', text } للمجموع، { field, text } للتحديث */
export function cardError(card, rows, upd, today) {
  for (const q of card.reqs || []) {
    if (!Object.values(rows || {}).some(e => e.req === q.id) || (q.kind === 'dates' && datesInfo(q).on)) continue;
    const all = reqRows(q, { entries: rows }), bad = all.filter(e => e.local).map(e => ({ req: q.id, id: e.id, text: rowError(q, e, today) })).find(x => x.text), sum = bad ? '' : kindOf(q.kind).all(limited(q, all));
    if (bad || sum) return bad || { req: q.id, id: '', text: sum };
  }
  return draftError(upd && { ...newDraft(), ...upd, entries: {} }, today);
}
/* drafts: [{ id, draft }] بترتيب البطاقات (draft فارغة = «لا جديد»). last: آخر محاولة { key, body }.
   المفتاح نفسه للجسم نفسه وحده؛ وأي تغيير بعد المحاولة، نجحت أو لا، يأخذ مفتاحاً جديداً */
export function sendBody(drafts, last, uuid = () => crypto.randomUUID()) {
  const cards = drafts.map(d => cardBody(d.id, d.draft));
  const same = last?.key && JSON.stringify(last.body?.cards) === JSON.stringify(cards);
  const key = same ? last.key : uuid();
  return { key, body: { key, cards } };
}

/* ─── السطر إلى الخادم: wireRow وحدها تبني سطر الإرسال، في صفحة الجوال وصفحة المكتب ───
   row: { id, ...ما غيّره } · stored: السطر كما في آخر قراءة، أو لا شيء لسطر جديد.
   row.copy: true على سطر جديد نُسخ من جواب غيره، ولو أعاده المكتب («عدّله»، place وdocs): يُرسل كالمحفوظ، كل حقوله والفارغ ''، لأن الخادم يملأ الحقل الغائب من سطر غيره؛ والعلامة نفسها لا تُرسل.
   الجديد: حقوله المملوءة. والمحفوظ: كل حقول نوعه كما هي وعليها ما غيّره، والفارغ '' فيُمسح؛ فلا يضيع حقل لا تعرضه شاشته */
const asked = (req) => Object.hasOwn(req, 'offer');   /* قاعدة v6_119 */
const fieldsOf = (req, row, stored) => kindOf(req.kind).fields.filter(f => f === 'choice' ? 'choice' in row || !!stored?.choice : f === 'on' && req.kind === 'decision' ? 'choice' in row || !!stored?.choice : f !== 'offer' || asked(req));
const plain = (f, v) => f === 'on' || f === 'offer' ? String(v ?? '').slice(0, 10) : f === 'stage' ? v || 'named' : cleanText(v);
const STAGE_ONLY = ['stage', 'org'];
/* سُحب المقترح وكتب يومه نفسه من جديد: هذه المرة يومه هو، لا قبول لمقترح */
const ownNow = (req, row, stored) => req.kind === 'dates' && !req.offer && !!row.on && !!stored && movedDay(req, stored);
export function wireRow(req, row, stored = null) {
  const head = { ...(row.id ? { id: row.id } : {}), req: req.id };
  if (row.remove) return { ...head, remove: true };
  if ('closed' in row) return { req: req.id, closed: !!row.closed };
  const x = overlay(req, stored, row), out = { ...head }, fields = fieldsOf(req, row, stored), unread = (f) => !!stored && !Object.hasOwn(stored, f);   /* حقل لم يصل في المحفوظ أصلاً: لا نعرف ما فيه، فلا نمسحه */
  if (req.kind === 'dates' && asked(req) && !Object.hasOwn(row, 'offer')) x.offer = stored && !ownNow(req, row, stored) && plain('on', x.on) === plain('on', stored.on) ? stored.offer : req.offer;
  if (stored && req.kind === 'members' && ['proposed', 'confirmed'].includes(stored.state) && ['name', 'title'].every(f => plain(f, x[f]) === plain(f, stored[f]))) { for (const f of STAGE_ONLY) { const v = plain(f, x[f]); if (v || !unread(f)) out[f] = v; } return out; }
  for (const f of fields) { const v = f === 'stage' && !x.stage ? '' : plain(f, x[f]); if (!v && unread(f)) continue; if (stored || row.copy) out[f] = f === 'stage' ? v || 'named' : v; else if (v) out[f] = v; }
  return out;
}
/* هل يعرض المحفوظ هذا الجواب نفسه؟ وoffer يُقارن حين كتبه الفعل الذي يجيب عن اليوم، فالإصرار على اليوم السابق جواب جديد */
export function sameAnswer(req, row, stored = null) {
  if (row.remove) return !stored || stored.state === 'withdrawn';
  if ('closed' in row) return !!row.closed === !!(req.closed ?? req.closed_at);
  if (!stored || stored.state === 'withdrawn') return false;
  if (ownNow(req, row, stored) && !Object.hasOwn(row, 'offer')) return false;
  const x = overlay(req, stored, row);
  return fieldsOf(req, row, stored).every(f => (f === 'offer' && !Object.hasOwn(row, 'offer')) || plain(f, x[f]) === plain(f, stored[f]));
}
/* خطأ سطر واحد أو ''. row: السطر كاملاً بعد المسودة */
export const rowError = (req, row, today) => row.remove || 'closed' in row ? '' : kindOf(req.kind).check(row, today, req);

/* ─── الأقسام المرقّمة كورقة المالك ───
   rows: { [معرّف السطر]: { req, ...ما كتبه } } كما في draft.entries · upd: { done, next, block, blocker, from, with, gate }
   n = null: «لاحقاً»، بلا رقم ولا عدّ. wait: «لم يُقرَّر بعد». moved: تغيّر اليوم المقترح */
const FIXED = [['dates', 'التاريخ', 'التاريخ'], ['place', 'الوقت والمكان', 'المكان'], ['members', 'أعضاء المجلس', 'الأعضاء'], ['docs', 'الوثائق', 'الوثائق']];
const LEAD_WORDS = ['تسمية', 'انعقاد', 'قائمة', 'اختيار', 'تحديد'];
/* كلمات كاملة، اثنتان على الأكثر؛ والمتشابهان يأخذان كلمة أخرى ثم رقماً */
function labels(titles, used) {
  const words = titles.map(x => { const w = cleanText(x).split(' ').filter(Boolean), cut = w.length > 1 && LEAD_WORDS.includes(w[0]) ? w.slice(1) : w; return cut; });
  const out = words.map(w => w.slice(0, 2).join(' ')), clash = (x) => used.includes(x) || out.filter(y => y === x).length > 1;
  const wide = out.map((x, i) => clash(x) && words[i].length > 2 ? words[i].slice(0, 3).join(' ') : x), seen = [...used];
  return wide.map(x => { let y = x, n = 2; while (seen.includes(y)) y = `${x} (${n++})`; seen.push(y); return y; });
}
function reqState(req, rows, today) {
  const draft = { entries: rows }, all = reqRows(req, draft), touched = Object.values(rows).some(e => e.req === req.id);
  const back = (req.entries || []).filter(e => e.state === 'returned' && e.mine !== false && !(req.kind === 'dates' ? touched : rows[e.id]));
  const fine = (e) => !e.local || !rowError(req, e, today);
  const live = (e) => (['recorded', 'proposed', 'confirmed'].includes(e.state) || (e.local && e.state !== 'unchosen')) && fine(e);
  let counted = all.filter(live), have = counted.length, need = null, done = have > 0, wait = false, moved = false;
  if (req.kind === 'members') { const m = membersInfo(req, all); counted = counted.filter(e => e.stage !== 'declined'); have = m.have; need = m.needed; done = have >= need; if (m.filled > m.out && !counted.length) counted = [{ state: 'confirmed' }]; }
  else if (req.kind === 'dates') { const on = chosenDay(req); moved = !on && !touched && movedDay(req, null, today || undefined); if (on) counted = rowsOf(req, 'confirmed'); done = !!on || (have > 0 && !moved && !(touched && all.some(e => e.local && !fine(e)))); }
  else if (req.kind === 'list') { const shut = Object.values(rows).find(e => e.req === req.id && 'closed' in e), l = listInfo({ ...req, closed: shut ? shut.closed : req.closed ?? req.closed_at }); need = l.needed; done = have > 0 && (need ? have >= need : l.closed); }
  else if (req.kind === 'decision') { const v = counted.at(-1); wait = v?.choice === 'waiting'; done = !!v && !wait; }
  return { back, touched, have, need, done: done && !back.length, wait, moved, began: have > 0 || touched || back.length > 0, ok: done && !back.length && counted.every(e => e.state === 'confirmed' || e.ok), long: !!need && !done };
}
export const DEVICE = 'محفوظ في جهازك', AT_OFFICE = 'عند المكتب', OFFICE_OK = 'أكّده المكتب';
export function sections(card, rows = {}, upd = null, today = '') {
  const reqs = card.reqs || [], { now } = dueNow(card), due = reqs.filter(now), fixed = FIXED.map(f => f[0]), out = [];
  const build = (key, title, label, list) => {
    const st = list.map(r => reqState(r, rows || {}, today)), some = (f) => st.some(x => x[f]), sum = (f) => st.reduce((n, x) => n + Math.min(x[f] ?? 0, f === 'have' && x.need ? x.need : Infinity), 0);
    const back = st.flatMap(x => x.back), wait = some('wait'), moved = some('moved'), need = st.some(x => x.need) ? sum('need') : null, have = sum('have'), done = st.every(x => x.done);
    const state = back.length ? 'back' : some('touched') ? 'device' : !some('have') || moved ? 'empty' : wait ? 'waiting' : st.every(x => x.ok) ? 'ok' : 'office';
    const words = { back: 'أُعيد بسبب: ' + cleanText(back[0]?.reason), device: DEVICE, empty: 'فارغ', waiting: CHOICES.waiting, office: AT_OFFICE, ok: OFFICE_OK }[state] + (done || !['device', 'office'].includes(state) ? '' : need ? ` · ${have} من ${need}` : list.length > 1 ? ` · ${st.filter(x => x.done).length} من ${list.length}` : '');
    const q = list[st.findIndex(x => x.back.length)] || list[st.findIndex(x => x.moved)] || list[st.findIndex(x => !x.done)] || null;   /* المطلوب الذي يُسأل عنه في هذا القسم */
    return { key, n: null, title, label, reqs: list, q, state, words, have, need, done, wait, moved, began: some('began') };
  };
  for (const [kind, title, label] of FIXED) { const list = due.filter(r => r.kind === kind); if (list.length) out.push(build(kind, title, label, list)); }
  const rest = due.filter(r => !fixed.includes(r.kind)), names = labels(rest.map(r => r.title), [...FIXED.map(f => f[2]), 'العائق']);
  rest.forEach((r, i) => out.push(build(r.id, r.title, names[i], [r])));
  out.push(blockSection(card, upd));
  out.forEach((s, i) => { s.n = i + 1; });
  return [...out, ...reqs.filter(r => !now(r)).map(r => build(r.id, r.title, r.title, [r]))];
}
/* العائق: آخر ما وصل عنه يبقى جوابه حتى يغيّره؛ فارغ لمن لم يجب قط */
export const blockerAnswer = (updates) => newest(updates).find(x => x.blocker || x.no_blocker) || null;
function blockSection(card, upd) {
  const local = upd?.block === 'no' || upd?.block === 'yes', got = !!blockerAnswer(card.updates), done = local ? upd.block === 'no' || !!cleanText(upd.blocker) : got;
  return { key: 'block', n: null, title: 'العائق', label: 'العائق', reqs: [], state: local ? 'device' : got ? 'office' : 'empty', words: local ? DEVICE : got ? AT_OFFICE : 'فارغ', have: done ? 1 : 0, need: null, done, wait: false, moved: false, began: local || got };
}
export const progress = (secs) => { const n = secs.filter(s => s.n); return { done: n.filter(s => s.done).length, all: n.length }; };

/* ─── الدليل: ما المطلوب، وقبل متى، وبأي زر. دالة واحدة تقرر، وما في الشاشة يطبع ─── */
/* أول قسم مرقّم مفتوح. «العائق» يُسأل عنه آخراً، وقبل «أرسل»، ومرة واحدة، و«لم يُقرَّر بعد» مرة كل أسبوع */
const toFill = (card, secs, today) => secs.find(s => s.n && !s.done && (s.key === 'block' ? s.state === 'empty' : s.wait ? s.state === 'waiting' && !updatedThisWeek(card.mine_at, today) : true)) || null;
function effective(card, today) {
  const back = card.head?.return_on ? String(card.head.return_on).slice(0, 10) : '', secs = sections(card, {}, null, today);
  const open = secs.some(s => s.n && (s.state === 'back' || s.moved)) || !!toFill(card, secs, today);
  if (back && back >= today) return { day: back, dayLabel: 'تُعاد في', late: false };
  if (back && open) return { day: back, dayLabel: 'فات موعد الإعادة', late: true };
  return { day: open ? nextMeeting(today) : updateDay(card, today), dayLabel: open ? 'تُعاد في' : 'التحديث القادم', late: false };
}
/* التحديث الأسبوعي للاجتماع لا ليوم الإعادة؛ وما وصل تحديثه فموعده الاجتماع الذي بعده */
const updateDay = (card, today) => { const m = nextMeeting(today); return updatedThisWeek(card.mine_at, today) ? nextMeeting(addDays(m, 1)) : m; };
const fullDay = (d) => dayText(d, { weekday: true, year: true });
const councilName = (title) => cleanText(title).split(' ').filter(w => !['أعضاء', 'أسماء', 'المجلس', 'مجلس'].includes(w)).join(' ');
/* رأس الورقة. who وdate وpartner نصوص تُعرض كما هي (والفارغ '' يُحذف ولا يُكتب «—»)؛ وday يوم واحد للبطاقة كلها بصيغة ISO */
/* dates: موعد كل مجلس { req, name, label, state, on, text }. موعدان مختلفان أو بحالتين: date يسمّي كل مجلس بيومه، وما في المجلس الواحد لا ينكسر بين سطرين */
export function headOf(card, today) {
  const councils = (card.reqs || []).filter(r => r.kind === 'members'), names = councils.map(r => councilName(r.title)), reqs = (card.reqs || []).filter(r => r.kind === 'dates');
  const nameFor = (r) => { const at = names.findIndex(x => x && norm(r.title).includes(norm(x))), mine = councils.filter(c => c.gate && c.gate === r.gate); return names[at] || (mine.length === 1 && councilName(mine[0].title)) || cleanText(r.title).replace(/^(موعد|تاريخ|انعقاد|اجتماع)\s+/, '').replace(/^(المجلس|مجلس)\s+/, '') || cleanText(r.title); };
  const dates = reqs.map(r => {
    const on = chosenDay(r), g = (card.gates || []).find(x => x.id === r.gate), end = g ? ge(g) : '', x = (label, state, day, text, short) => ({ req: r.id, name: nameFor(r), label, state, on: day, text, short });
    if (on) return x('التاريخ', '', on, fullDay(on), dayText(on));
    if (r.offer) return x('التاريخ المقترح', 'مقترح', r.offer, fullDay(r.offer), dayText(r.offer));
    if (!end) return x('', 'لم يُحدَّد', '', '', '');
    if (reqs.some(o => o !== r && o.gate === r.gate && chosenDay(o) === end)) { const m = MONTHS[+end.slice(5, 7) - 1]; return x('شهر الخطة', 'شهر الخطة', '', `${m} ${end.slice(0, 4)}`, m); }   /* يوم مجلس آخر على البوابة نفسها ليس يومه */
    const w = gateWhen(g, card.reqs), day = w === dayText(end);
    return day ? x('موعد الخطة', 'موعد الخطة', end, fullDay(end), w) : x('شهر الخطة', 'شهر الخطة', '', w === g.when && !MONTHS.includes(w) ? w : `${w} ${end.slice(0, 4)}`, w);
  });
  const any = dates.some(d => d.text), one = dates.every(d => d.text === dates[0].text && d.state === dates[0].state), like = dates.every(d => d.state === dates[0].state), years = new Set(dates.map(d => d.on.slice(0, 4)).filter(Boolean)).size > 1;
  const tight = (s) => s.replace(/ /g, '\u00a0'), part = (d) => `${d.name}:\u00a0${tight([d.short && d.short + (years && d.on ? ' ' + d.on.slice(0, 4) : ''), !d.short ? d.state : like || !d.state ? '' : `(${d.state})`].filter(Boolean).join(' '))}`;
  const dateLabel = !any ? '' : like ? dates[0].label : 'التاريخ', date = !any ? '' : one ? dates[0].text : dates.map(part).join(' · ');
  const many = councils.length > 1 ? count(councils.length, 'مجلس', 'مجلسان', 'مجالس', 'مجلساً') : '';
  const partner = cleanText(card.head?.partner) || (many && (names.every(Boolean) ? `${many}: ${names.map((x, i) => (i ? 'و' : '') + x).join(' ')}` : many));
  return { who: cleanText(card.head ? card.head.who : card.owner), dateLabel, date, dates: dates.map(({ short, ...d }) => d), partner, ...effective(card, today) };
}
const BUTTONS = { back: 'صحّحه', bad: 'صحّحه', send: 'راجعها وأرسلها', moved: 'أجب عنه', week: 'اكتب التحديث', done: '' };
const ASKS = { place: 'متى يُعقد، وأين؟', docs: 'من يجهّزها، ومتى تكون جاهزة؟', tick: 'اضغط إن تم.', date: 'في أي يوم تم؟' };
/* سؤال القسم بكلامه، عن المطلوب المفتوح فيه وحده، وباسمه إن كان في القسم غيره */
function asking(s, rows, today) {
  if (s.key === 'block') return 'هل يمنعك شيء، أو لا عائق؟';
  const q = s.q; if (!q) return '';
  const st = reqState(q, rows || {}, today), of = s.reqs.length > 1 ? `${cleanText(q.title)}: ` : '';
  if (q.kind === 'dates') return of + (q.offer ? `هل يناسبك ${fullDay(q.offer)}؟` : 'اقترح يوماً إلى ثلاثة، والمكتب يختار.');
  if (q.kind === 'members') return `${of}سجّلت ${st.have} من ${st.need}. اكتب الاسم${asked(q) ? ' والجهة' : ''} وهل وافق.`;
  if (q.kind === 'list') return of + (!st.have ? 'اكتب الأسماء.' : st.need ? `سجّلت ${st.have} من ${st.need}. اكتب الباقي.` : `سجّلت ${count(st.have, 'اسماً واحداً', 'اسمين', 'أسماء', 'اسماً')}. أضف غيرها، أو اضغط «اكتملت القائمة».`);
  if (s.wait) return 'إن لم يصدر فاضغط «لا يزال لم يُقرَّر».';
  return of + (q.kind === 'decision' ? 'ما القرار؟' : ASKS[q.kind] || 'اكتب النص أو الرابط.');
}
const byDay = (day, today, late) => `${late ? 'فات موعده ' : day === today ? 'اليوم، ' : 'حتى '}${dayText(day, { weekday: true })}`;
const WAITING = 'بقي قرار لم يصدر بعد';
/* list: [{ card, secs: sections(…), unsent, rows, upd }] بترتيب الخادم ← مرتبة بالأهم. اللوحة والخطوات والشريط والقائمة والإيصال تطبع ما هنا ولا تقرر شيئاً:
   line السبب · ask السؤال · when الموعد · sec القسم وreq المطلوب · err جواب يرده الخادم · rest أقسام بقيت عليه · wait قرار لم يصدر · left جملة ما بقي */
export function guide(list, today) {
  return list.map(({ card, secs, unsent, rows = {}, upd = null }, at) => {
    const num = secs.filter(s => s.n), head = effective(card, today), begun = !!unsent || num.some(s => s.began), undone = num.filter(s => !s.done), wait = undone.some(s => s.wait), rest = undone.filter(s => !s.wait), full = !undone.length;
    const back = num.find(s => s.state === 'back'), err = back ? null : cardError(card, rows, upd, today), bad = err && (secs.find(s => err.req ? s.reqs.some(r => r.id === err.req) : ['blocker', 'from'].includes(err.field) && s.key === 'block') || { key: 'week', title: 'تحديث الأسبوع' });
    const moved = num.find(s => s.moved), fill = toFill(card, secs, today);
    const [rank, reason, line, s, ask] = back ? [1, 'back', `أُعيد إليك: ${back.title}`, back, back.words]
      : bad ? [3, 'bad', `راجع ما كتبت: ${bad.title}`, bad, err.text]
        : moved ? [3, 'moved', 'تغيّر اليوم المقترح', moved, asking(moved, rows, today)]
          : fill ? [4, 'fill', fill.wait ? `هل صدر القرار؟ ${fill.title}` : `المطلوب الآن: ${fill.title}`, fill, asking(fill, rows, today)]
            : unsent ? [2, 'send', full ? 'اكتملت ولم تُرسل' : 'لم تُرسل بعد', null, full ? 'راجع ما كتبت، ثم أرسله إلى المكتب.' : `${WAITING}. أرسل ما كتبت إلى المكتب.`]
              : !updatedThisWeek(card.mine_at, today) ? [5, 'week', 'تحديث الأسبوع', null, 'ما الذي تم، وما القادم؟ سطر واحد يكفي.'] : [6, 'done', 'لا شيء عليك الآن', null, full ? num.length > 1 ? 'وصل كل ما طُلب منك إلى المكتب.' : '' : `${WAITING}.`];
    const day = rank > 4 ? updateDay(card, today) : head.day, late = rank < 5 && head.late;
    return { id: card.id, rank, reason, line, ask, when: rank > 5 ? '' : byDay(day, today, late), button: BUTTONS[reason] ?? (begun ? 'أكمل' : 'ابدأ'), sec: s?.key === 'week' ? null : s?.key ?? null, req: err?.req || s?.q?.id || null, title: s?.title || '', label: s?.label || '', err: bad ? err : null,
      rest: rest.map(x => x.label), wait, full, left: rest.length ? `بقي في هذه البطاقة: ${rest.map(x => x.label).join('، ')}` : wait ? WAITING : '', day, late, begun, at };
  }).sort((a, b) => a.rank - b.rank || b.late - a.late || a.day.localeCompare(b.day) || b.begun - a.begun || a.at - b.at);
}
