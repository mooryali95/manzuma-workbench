/**
 * card-rules.js (v6.118) · قواعد «البطاقات» النقية، تعمل بها صفحة الجوال (card.js) وصفحة المكتب.
 * بلا متصفح ولا مخزن، ولا يستورد إلا dates.js. القاعدة (v6_118) هي الحكم؛ هذا الملف ينبّه قبلها فقط.
 * يقبل بوابة الرابط {start,end} وصف المرحلة {start_date,end_date}، وسطر الرابط {with,gate} وصف القاعدة {blocker_with,gate_name}.
 */
import { MONTHS, addDays, dayDiff, gregorian, riyadhDay } from './dates.js';

export const LIMITS = { text: 300, name: 80, title: 60, value: 500, entries: 40, cards: 30, members: 60 };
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
/* الشهر ما دامت البوابة على أشهر كاملة (وبعبارة الخطة إن وُجدت)؛ وإن حُرّك موعدها فاليوم نفسه */
export function gateWhen(g) {
  const s = gs(g), e = ge(g);
  if (!e) return '';
  if (s.slice(8) !== '01' || addDays(e, 1).slice(8) !== '01') return dayText(e);
  if (g.when) return g.when;
  const a = MONTHS[+s.slice(5, 7) - 1], b = MONTHS[+e.slice(5, 7) - 1];
  return s.slice(0, 7) === e.slice(0, 7) ? a : `${a} – ${b}`;
}

/* ─── المطلوبات ─── */
/* العدد من المقاعد. «اكتملت الأسماء» نتيجة تُحسب، ولا يضغطها أحد */
export function membersInfo(req) {
  const has = (st) => (req.entries || []).filter(e => e.state === st).length;
  const needed = Number(req.needed ?? 6), filled = Number(req.filled || 0);
  return { needed, filled, fixed: Number(req.fixed || 0), pending: has('proposed'), returned: has('returned'), complete: filled >= needed };
}
/* القيمة الحالية لغير الأعضاء: آخر سطر مسجّل أو مُعاد */
export const reqValue = (req) => (req.entries || []).filter(e => e.state === 'recorded' || e.state === 'returned').at(-1) || null;
/* هل بقي على صاحب البطاقة شيء فيه؟ ما أرسله وينتظر المكتب ليس عليه */
export function reqOpen(req) {
  if ((req.entries || []).some(e => e.state === 'returned' && e.mine !== false)) return true;
  if (req.kind === 'members') { const m = membersInfo(req); return m.filled + m.pending < m.needed; }
  return !(req.entries || []).some(e => e.state === 'recorded');
}
/* البوابة التي في اليد، وما عليه الآن، وما بعدها */
export function cardNow(card, today) {
  const gates = card.gates || [], reqs = card.reqs || [];
  const left = gates.filter(g => g.status !== 'completed');
  const gate = left.find(g => !g.reported_on) || left[0] || null, at = gates.indexOf(gate);
  const now = (r) => { const i = gates.findIndex(g => g.id === r.gate); return i < 0 || !gate || i <= at; };
  const open = reqs.filter(reqOpen), due = open.filter(now), laterReq = open.find(r => !now(r)), laterGate = gate ? gates[at + 1] : null;
  const next = laterReq ? { kind: 'req', text: laterReq.title, when: gateWhen(gates.find(g => g.id === laterReq.gate) || {}) }
    : laterGate ? { kind: 'gate', text: laterGate.name ?? laterGate.name_ar, when: gateWhen(laterGate) } : null;
  return { gate, state: gate ? gateState(gate, today) : null, due, next };
}
/* «القادم» مأخوذ من الخطة: أول مطلوب لم يُسجَّل، وإلا البوابة التالية */
export function planNext(card, today) {
  const n = cardNow(card, today);
  return n.due[0]?.title || n.next?.text || '';
}

/* ─── آخر تحديث والعائق ─── */
export const count = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : n % 100 >= 3 && n % 100 <= 10 ? `${n} ${few}` : `${n} ${many}`;
export function recText(r) {
  if (r.stages) return `حُدّثت حالة ${count(r.stages, 'عضو', 'عضوين', 'أعضاء', 'عضواً')}`;
  if (r.kind === 'members') return r.n ? `سُجّل ${count(r.n, 'عضو واحد', 'عضوان', 'أعضاء', 'عضواً')}` : `عُدّلت ${r.title}`;
  if (r.n === 0) return `أُلغي ما سُجّل: ${r.title}`;
  return r.on ? `سُجّل ${r.title}: ${dayText(r.on)}` : `سُجّل: ${r.title}`;
}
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
   next = null: لم يُلمس، وplan ما أُخذ من الخطة. السطر: { req, name, title, stage } · { req, stage } · { req, on } · { req, text } · { req } · { req, remove } */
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
/* أول خطأ في المسودة: { field, text } أو null */
export function draftError(draft, today) {
  if (!draft) return null;
  const bad = (field, v, label) => { const t = textError(v, label); return t && { field, text: t }; };
  return bad('done', draft.done, 'تم') || bad('next', draft.next, 'القادم')
    || (draft.block === 'yes' ? (cleanText(draft.blocker) ? bad('blocker', draft.blocker, 'العائق') : { field: 'blocker', text: 'اكتب العائق، أو اختر «لا عائق»' }) : null)
    || (draft.gate ? (!draft.gate.on ? { field: 'gate_on', text: 'اكتب تاريخ إغلاق البوابة' }
      : draft.gate.on > today ? { field: 'gate_on', text: 'تاريخ إغلاق البوابة لا يكون بعد اليوم' }
        : dayDiff(draft.gate.on, today) > 366 ? { field: 'gate_on', text: 'تاريخ إغلاق البوابة أقدم من سنة. راجعه' } : bad('evidence', draft.gate.evidence, 'الدليل')) : null)
    || (Object.keys(draft.entries || {}).length > LIMITS.entries ? { field: 'entries', text: `أرسل ${LIMITS.entries} سطراً على الأكثر في المرة` } : null);
}
/* drafts: [{ id, draft }] بترتيب البطاقات (draft فارغة = «لا جديد»). last: آخر محاولة { key, body }.
   المفتاح نفسه للجسم نفسه وحده؛ وأي تغيير بعد المحاولة، نجحت أو لا، يأخذ مفتاحاً جديداً */
export function sendBody(drafts, last, uuid = () => crypto.randomUUID()) {
  const cards = drafts.map(d => cardBody(d.id, d.draft));
  const same = last?.key && JSON.stringify(last.body?.cards) === JSON.stringify(cards);
  const key = same ? last.key : uuid();
  return { key, body: { key, cards } };
}
