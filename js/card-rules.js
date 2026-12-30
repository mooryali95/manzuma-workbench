/**
 * card-rules.js (v6.118) · قواعد «البطاقات» النقية، تعمل بها صفحة الجوال (card.js) وصفحة المكتب.
 * بلا متصفح ولا مخزن، ولا يستورد إلا dates.js. القاعدة (v6_118) هي الحكم؛ هذا الملف ينبّه قبلها فقط.
 * يقبل بوابة الرابط {start,end} وصف المرحلة {start_date,end_date}، وسطر الرابط {with,gate} وصف القاعدة {blocker_with,gate_name}.
 */
import { MONTHS, addDays, dayDiff, gregorian, riyadhDay } from './dates.js';

export const LIMITS = { text: 300, name: 80, title: 60, value: 500, entries: 40, cards: 30, members: 60, days: 3, dayNote: 60, note: 200 };
export const FIRST_MEETING = '2027-01-12';
const FIRST_START = '2026-12-01';
export const STAGES = { named: 'مرشح', approached: 'تواصلنا معه', agreed: 'وافق' };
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
/* العدد من المقاعد. «اكتملت الأسماء» نتيجة تُحسب، ولا يضغطها أحد */
export function membersInfo(req) {
  const has = (st) => (req.entries || []).filter(e => e.state === st).length;
  const needed = Number(req.needed ?? 6), filled = Number(req.filled || 0);
  return { needed, filled, fixed: Number(req.fixed || 0), pending: has('proposed'), returned: has('returned'), complete: filled >= needed };
}
const rowsOf = (req, ...st) => (req.entries || []).filter(e => st.includes(e.state));
const onOf = (e) => String(e?.on ?? e?.value_on ?? '').slice(0, 10);
/* آخر سطر مسجّل أو مُعاد، لما له قيمة واحدة (يوم حدث، نص، علامة) */
export const reqValue = (req) => rowsOf(req, 'recorded', 'returned').at(-1) || null;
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
   check(سطر المسودة, today): خطأ السطر أو '' · all(السطور كلها بعد المسودة): خطأ المجموع أو ''
   lead: كم بوابة قبل بوابته يصير عليه (الموعد يُقترح والبوابة التي قبله في اليد)
   لا يتفرع أحد على النوع خارج هذا السجل إلا الرسم: رسّام صغير لكل نوع، وغير المعروف يُعرض نصاً */
const single = (over) => ({ one: true, open: (r) => !rowsOf(r, 'recorded').length, complete: (r) => rowsOf(r, 'recorded').length > 0,
  status: (r) => rowsOf(r, 'recorded').length ? 'سُجّل' : 'لم يُسجَّل', rec: (x) => `سُجّل: ${x.title}`, check: () => '', all: () => '', ...over });
const TEXT = single({ label: 'نص أو رابط', fills: 'نصاً قصيراً أو رابطاً', done: 'حين يُكتب', office: 'يقرأه، أو يعيده بسبب', goes: 'سطر المطلوب في البطاقة',
  check: (e) => cleanText(e.text) ? textError(e.text, 'النص', LIMITS.value) : 'اكتب النص أو الرابط' });
export const KINDS = {
  members: { label: 'أعضاء مجلس', fills: 'اسم كل عضو وصفته وأين وصلنا معه', done: 'حين تمتلئ مقاعد المجلس', office: 'يؤكد الأسماء، أو يعيدها بسبب', goes: 'مقاعد المجلس',
    open: (r) => { const m = membersInfo(r); return m.filled + m.pending < m.needed; }, complete: (r) => membersInfo(r).complete,
    status: (r) => { const m = membersInfo(r); return m.complete ? 'اكتملت الأسماء' : `${m.filled} من ${m.needed}${m.pending ? ` · ${m.pending} بانتظار المكتب` : ''}`; },
    rec: (x) => x.stages ? `حُدّثت حالة ${count(x.stages, 'عضو', 'عضوين', 'أعضاء', 'عضواً')}` : x.n ? `سُجّل ${count(x.n, 'عضو واحد', 'عضوان', 'أعضاء', 'عضواً')}` : `عُدّلت ${x.title}`,
    check: (e) => !('name' in e) ? '' : cleanText(e.name).length < 2 ? 'اكتب اسم العضو' : textError(e.name, 'الاسم', LIMITS.name) || textError(e.title, 'الصفة', LIMITS.title),
    all: (rows) => rows.length > LIMITS.members ? `القائمة طويلة جداً: ${LIMITS.members} اسماً على الأكثر` : '' },
  dates: { lead: 1, label: 'مواعيد مقترحة', fills: 'يوماً إلى ثلاثة أيام، ومع كل يوم وقته إن عُرف', done: 'حين يختار المكتب يوماً', office: 'يختار يوماً واحداً، أو يعيد الأيام بسبب', goes: 'تاريخ البوابة إن كان في شهرها',
    open: (r) => ['todo', 'returned'].includes(datesInfo(r).state), complete: (r) => !!datesInfo(r).on,
    status: (r, g) => { const d = datesInfo(r, g); return { todo: 'لم يُقترح يوم', waiting: 'بانتظار المكتب', returned: 'أعادها المكتب', chosen: `الموعد ${dayText(d.on || '2027-01-01')}${d.place === 'outside' ? ' · خارج شهر الخطة' : ''}` }[d.state]; },
    rec: (x) => x.n ? `اقتُرح ${count(x.n, 'يوم', 'يومان', 'أيام', 'يوماً')}: ${x.title}` : `عُدّلت الأيام المقترحة: ${x.title}`,
    check: (e, today) => !e.on ? 'اختر اليوم المقترح' : e.on < today ? 'اليوم المقترح مضى. اختر يوماً قادماً' : e.on > '2035-12-31' ? 'راجع سنة اليوم المقترح' : textError(e.text, 'الوقت', LIMITS.dayNote),
    all: (rows) => { const d = rows.map(onOf).filter(Boolean); return rows.length > LIMITS.days ? `اقترح ${LIMITS.days} أيام على الأكثر` : new Set(d).size < d.length ? 'اليوم نفسه مكتوب مرتين. اختر أياماً مختلفة' : ''; } },
  date: single({ label: 'يوم حدث', fills: 'اليوم الذي تم فيه', done: 'حين يُسجَّل اليوم', office: 'يقرأه، أو يعيده بسبب', goes: 'سطر المطلوب في البطاقة',
    status: (r) => { const v = rowsOf(r, 'recorded').at(-1); return v ? dayText(onOf(v)) : 'لم يُسجَّل'; },
    rec: (x) => x.on ? `سُجّل ${x.title}: ${dayText(x.on)}` : `سُجّل: ${x.title}`, check: (e, today) => !e.on ? 'اختر اليوم' : e.on > today ? 'اليوم لم يأتِ بعد' : '' }),
  list: { label: 'قائمة أسماء', fills: 'اسماً في كل سطر، وملاحظة إن لزمت', done: 'حين يكتمل العدد، أو يقول صاحبها «اكتملت القائمة»', office: 'يقرأها، أو يعيد اسماً بسبب', goes: 'سطور المطلوب في البطاقة، ولا يُنشأ منها مورد ولا جهة',
    open: (r) => !listInfo(r).complete, complete: (r) => listInfo(r).complete,
    status: (r) => { const l = listInfo(r); return l.complete ? `اكتملت القائمة: ${l.filled}` : l.needed ? `${l.filled} من ${l.needed}` : l.filled ? `${l.filled} حتى الآن` : 'لم يُسجَّل'; },
    rec: (x) => x.closed ? `اكتملت ${x.title}` : x.n ? `${x.title}: سُجّل ${count(x.n, 'اسم واحد', 'اسمان', 'أسماء', 'اسماً')}` : `عُدّلت ${x.title}`,
    check: (e) => 'closed' in e ? '' : cleanText(e.name).length < 2 ? 'اكتب الاسم' : textError(e.name, 'الاسم', LIMITS.name) || textError(e.text, 'الملاحظة', LIMITS.note),
    all: (rows) => rows.length > LIMITS.members ? `القائمة طويلة جداً: ${LIMITS.members} اسماً على الأكثر` : '' },
  text: TEXT,
  decision: { ...TEXT, label: 'قرار' },   /* طريقته في المرحلة الثانية، وحتى ذلك الحين نص */
  tick: single({ label: 'علامة تم', fills: 'علامة واحدة', done: 'حين يضعها', office: 'يقرأها، أو يعيدها بسبب', goes: 'سطر المطلوب في البطاقة', status: (r) => rowsOf(r, 'recorded').length ? 'تم' : 'لم يتم' }),
};
export const kindOf = (k) => Object.hasOwn(KINDS, k ?? '') ? KINDS[k] : TEXT;
export const reqStatus = (req, gate = null) => kindOf(req.kind).status(req, gate);
export const reqComplete = (req) => kindOf(req.kind).complete(req);
/* هل بقي على صاحب البطاقة شيء فيه؟ ما أرسله وينتظر المكتب ليس عليه */
const backed = (req) => rowsOf(req, 'returned').some(e => e.mine !== false);   /* أعاده المكتب إليه: عليه الآن ولو كان لبوابة قادمة */
export const reqOpen = (req) => backed(req) || kindOf(req.kind).open(req);
/* يوم أعاده المكتب ولم يُعدَّل: يحل محله أول يوم جديد (wb_card_write)، فلا يُحسب من الثلاثة */
export const staleDay = (req, e) => req.kind === 'dates' && e.state === 'returned' && !e.local;
/* سطور المطلوب كما ستكون بعد المسودة: ما وصل، وعليه ما كُتب ولم يُرسل (local). ويوم غيره المُعاد لا يظهر: لا يملك فيه شيئاً */
export function reqRows(req, draft) {
  const mine = Object.entries(draft?.entries || {}).filter(([, e]) => e.req === req.id && !('closed' in e)), by = new Map(mine);
  const old = (req.entries || []).filter(e => e.state !== 'withdrawn' && !(e.mine === false && staleDay(req, e))).map(e => by.has(e.id) ? { ...e, ...by.get(e.id), local: true } : e);
  const ids = new Set(old.map(e => e.id));
  return [...old, ...mine.filter(([id]) => !ids.has(id)).map(([id, e]) => ({ id, state: 'draft', mine: true, ...e, local: true }))].filter(e => !e.remove);
}
/* البوابة التي في اليد، وما عليه الآن، وما بعدها */
export function cardNow(card, today) {
  const gates = card.gates || [], reqs = card.reqs || [];
  const left = gates.filter(g => g.status !== 'completed');
  const gate = left.find(g => !g.reported_on) || left[0] || null, at = gates.indexOf(gate);
  const now = (r) => { if (backed(r)) return true; const i = gates.findIndex(g => g.id === r.gate); return i < 0 || !gate || i - (kindOf(r.kind).lead || 0) <= at; };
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
  return { text: u.blocker, with: w, withAr: BLOCKER_WITH[w] || '', at: u.at };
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
   المسودة: { done, next, plan, block: 'no'|'yes'|null, blocker, with, gate: {id,on,evidence}|null, entries: { [uuid]: سطر } }
   next = null: لم يُلمس، وplan ما أُخذ من الخطة. السطر: { req, name, title, stage } · { req, stage } · { req, on } · { req, text } · { req, on, text } يوم مقترح · { req, name, text } اسم في قائمة · { req, closed } · { req } · { req, remove } */
export const newDraft = (plan = '') => ({ done: '', next: null, plan, block: null, blocker: '', with: '', gate: null, entries: {} });
export function cardBody(id, draft) {
  const c = { id }; if (!draft) return c;
  const done = cleanText(draft.done), mine = draft.next == null ? '' : cleanText(draft.next), block = cleanText(draft.blocker);
  const rows = Object.entries(draft.entries || {}).map(([eid, e]) => ({ id: eid, ...e }));
  if (done) c.done = done;
  if (mine) c.next = mine;
  if (draft.block === 'no') c.no_blocker = true;
  if (draft.block === 'yes' && block) c.blocker = { text: block, ...(draft.with ? { with: draft.with } : {}) };
  if (draft.gate) c.gate = { id: draft.gate.id, on: draft.gate.on, ...(cleanText(draft.gate.evidence) ? { evidence: cleanText(draft.gate.evidence) } : {}) };
  if (rows.length) c.entries = rows;
  if (Object.keys(c).length > 1 && draft.next == null && cleanText(draft.plan)) c.next = cleanText(draft.plan);
  return c;
}
/* لم يُكتب فيها شيء: ما جاء من الخطة ولم يُلمس لا يُحسب */
export const isEmptyCard = (draft) => Object.keys(cardBody('x', draft)).length === 1 && !(draft?.block === 'yes');
/* أول خطأ في المسودة: { field, text } أو null. مع reqs تُفحص السطور بقواعد نوعها، وfield = req:<المعرّف> */
export function draftError(draft, today, reqs = []) {
  if (!draft) return null;
  const bad = (field, v, label) => { const t = textError(v, label); return t && { field, text: t }; };
  return bad('done', draft.done, 'تم') || bad('next', draft.next, 'القادم')
    || (draft.block === 'yes' ? (cleanText(draft.blocker) ? bad('blocker', draft.blocker, 'العائق') : { field: 'blocker', text: 'اكتب العائق، أو اختر «لا عائق»' }) : null)
    || (draft.gate ? (!draft.gate.on ? { field: 'gate_on', text: 'اكتب تاريخ إغلاق البوابة' }
      : draft.gate.on > today ? { field: 'gate_on', text: 'تاريخ إغلاق البوابة لا يكون بعد اليوم' }
        : dayDiff(draft.gate.on, today) > 366 ? { field: 'gate_on', text: 'تاريخ إغلاق البوابة أقدم من سنة. راجعه' } : bad('evidence', draft.gate.evidence, 'الدليل')) : null)
    || (Object.keys(draft.entries || {}).length > LIMITS.entries ? { field: 'entries', text: `أرسل ${LIMITS.entries} سطراً على الأكثر في المرة` } : null)
    || reqs.reduce((bad, q) => {
      const mine = Object.values(draft.entries || {}).filter(e => e.req === q.id);
      if (bad || !mine.length || (q.kind === 'dates' && datesInfo(q).on)) return bad;   /* اختار المكتب: ما بقي في المسودة يرده الخادم في skipped ولا يحبس البطاقة */
      const k = kindOf(q.kind), t = mine.filter(e => !e.remove).map(e => k.check(e, today)).find(Boolean) || k.all(reqRows(q, draft).filter(e => e.state !== 'unchosen' && !staleDay(q, e)));
      return t ? { field: 'req:' + q.id, text: t } : null;
    }, null);
}
/* drafts: [{ id, draft }] بترتيب البطاقات (draft فارغة = «لا جديد»). last: آخر محاولة { key, body }.
   المفتاح نفسه للجسم نفسه وحده؛ وأي تغيير بعد المحاولة، نجحت أو لا، يأخذ مفتاحاً جديداً */
export function sendBody(drafts, last, uuid = () => crypto.randomUUID()) {
  const cards = drafts.map(d => cardBody(d.id, d.draft));
  const same = last?.key && JSON.stringify(last.body?.cards) === JSON.stringify(cards);
  const key = same ? last.key : uuid();
  return { key, body: { key, cards } };
}
