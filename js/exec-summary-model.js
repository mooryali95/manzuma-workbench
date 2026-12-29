/**
 * exec-summary-model.js (R2 «الوضع يصل إلى الصفحة»)
 * نموذج «الملخص التنفيذي» في وضع «القيادة»: قالب واحد للقمة (Value) وللكيان والبراند.
 *  من الأعلى: جملة حكم واحدة ← ثلاثة أرقام كبيرة (متأخر · معرّض · ينتظر قراري) ← بطاقات المحافظ ←
 *  «يحتاج قرارك» (7 على الأكثر) ← مستهدفات السنة. سبع كتل على الأكثر، بلا جداول ولا خانات ولا أفعال جماعية.
 * الأعداد لا تُحسب هنا: تأتي من نموذج قمرة القيادة (cockpit-model: counts = أطوال قوائم #structure?fh=)
 * ومن عدّاد المستوى الواحد (health-model: levelTally). دوال نقية بلا DOM.
 */
import { count, agree } from './ar.js';
import { emptyScopeText } from './context-model.js';
import { TOP_SAY } from './terms.js';

export const EXEC_MAX_BLOCKS = 7;
export const EXEC_NEED_MAX = 7;
/* ترتيب الكتل في القالب (المفاتيح ثابتة: data-exec-block) */
export const EXEC_BLOCKS = ['verdict', 'numbers', 'kinds', 'needs', 'targets'];
export const EXEC_NUMBERS = [
  { key: 'late', label: 'متأخر' },
  { key: 'risk', label: 'معرّض' },
  { key: 'need', label: 'يحتاج انتباهك' }
];

const N = (v) => Math.max(0, Number(v) || 0);

/* الأرقام الثلاثة من عدّاد المستوى (tally: levelTally) وطابور القرار (queue: عدد ما ينتظر قراري)؛
   counts (اختياري) من نموذج القمرة له الأولوية لأنه طول القائمة المستهدفة نفسها */
export function execCounts({ tally = null, queue = 0, counts = null } = {}) {
  if (counts) return { late: N(counts.late), risk: N(counts.risk), need: N(counts.need) };
  return { late: N(tally?.late), risk: N(tally?.at_risk), need: N(queue) };
}

/* P1a «حكم واحد»: جملة الحكم الواحدة لكل نطاق (القمة «Value»، الكيان، المجلس، المحفظة) في كل صفحة وفي الوضعين.
   «تحتاج تدخلك» (أحمر) إن تأخر ربع الأعمال أو أكثر، وإلا «على المسار»؛ وبنود الطابور وحدها لا تُحمِّر الحكم:
   «على المسار، مع 7 بنود تحتاج انتباهك». المتأخر والمعرّض يُذكران دائماً إن وُجدا، فلا تناقض الجملة الأرقام بجوارها.
   { tone, icon, head, text, short } — short: الجملة بلا اسم المكان، لما يُكتب الاسم فوقه. الفعل يتبع الاسم: «المجلس … يحتاج» و«Value تحتاج». */
export const VERDICT_ICON = { red: '🔴', amber: '🟠', green: '🟢' };
const works2 = (n) => (n === 2 ? 'عملين' : count(n, 'work'));   /* بعد «مع» */
const needsYou = (n) => agree(n, ['يحتاج', 'يحتاجان', 'تحتاج', 'يحتاج']) + ' انتباهك';
/* نطاق بلا أعمال ولا بنود: لا «على المسار» لما لا شيء فيه */
const emptyVerdict = () => ({ tone: 'muted', icon: '⚪', head: 'لا أعمال', text: emptyScopeText(), short: emptyScopeText() });
/* بلا صلاحية «المحافظ» الأعمال محجوبة: لا حكم ولا «0 متأخر»، بل يُقال إنها غير متاحة (والبنود الأخرى تُذكر) */
export const HIDDEN_WORKS = 'أعمال المحافظ غير متاحة لحسابك';
const itemsN = (n) => (n === 2 ? 'بندين' : count(n, ['بند', 'بندان', 'بنود', 'بنداً']));
export const hiddenVerdict = (need = 0) => {
  const text = HIDDEN_WORKS + (N(need) ? `، ولديك ${count(N(need), ['بند', 'بندان', 'بنود', 'بنداً'])} ${needsYou(N(need))}` : '');
  return { tone: 'muted', icon: '⚪', head: '', hidden: true, text, short: text };
};
/* نطاق كل أعماله موقوفة: لا متأخر ولا «على المسار»، وإن انتظرتك فيه بنود ذُكرت (كهرماني) */
const pausedVerdict = (who, need) => {
  const tone = need ? 'amber' : 'muted', short = 'موقوف، كل الأعمال موقوفة' + (need ? `، مع ${itemsN(need)} ${needsYou(need)}` : '');
  return { tone, icon: need ? VERDICT_ICON.amber : '⚪', head: 'موقوف', text: `${who}: ${short}`, short };
};
/* works: عدد أعمال النطاق (null = غير معروف)؛ need: null = لم يُحسب (نطاق بلا طابور)، فلا يُنفى ما لم يُعدّ */
export function execVerdict({ late = 0, risk = 0, need = 0, paused = 0 } = {}, works = null, scopeName = TOP_SAY) {
  const noNeed = need != null;
  late = N(late); risk = N(risk); need = N(need);
  if (works != null && !N(works) && !late && !risk && !need) return emptyVerdict();
  const who = String(scopeName || TOP_SAY);
  if (N(works) && N(paused) === N(works) && !late && !risk) return pausedVerdict(who, need);
  const off = late > 0 && late * 4 >= Math.max(1, N(works));
  const tone = off ? 'red' : late || risk || need ? 'amber' : 'green';
  const head = off ? (/^(ال)?مجلس(\s|$)/.test(who) ? 'يحتاج تدخلك' : 'تحتاج تدخلك') : 'على المسار';
  const out = (tail) => ({ tone, icon: VERDICT_ICON[tone], head, text: `${who} ${head}، ${tail}`, short: `${head}، ${tail}` });
  if (!late && !risk && !need) return out('بلا أعمال متأخرة' + (noNeed ? ' ولا شيء يحتاج انتباهك' : ''));
  if (late) return out(`مع ${works2(late)} ${agree(late, ['متأخر', 'متأخرين', 'متأخرة', 'متأخراً'])}${need ? ' ' + needsYou(late) : ''}`);
  if (risk) return out(`مع ${works2(risk)} ${agree(risk, ['معرّض', 'معرّضين', 'معرّضة', 'معرّضاً'])} للخطر${need ? ' ' + needsYou(risk) : ''}`);
  return out(`مع ${itemsN(need)} ${needsYou(need)}`);
}
/* الجملة من عدّاد الحكم (health-model: levelTally/verdictTally) لنطاق بلا طابور: المجلس والمحفظة والمدار */
export function tallyVerdict(tally = {}, scopeName = '', need = null) {
  if (tally?.hidden) return hiddenVerdict(need || 0);
  return execVerdict({ late: tally?.late, risk: tally?.at_risk, need, paused: tally?.paused }, N(tally?.n), scopeName);
}

/* الأرقام الكبيرة بروابطها (hrefOf(key) ← قائمة التشغيل التي عدد صفوفها = الرقم) */
export function execNumbers(counts = {}, hrefOf = () => '') {
  return EXEC_NUMBERS.map(x => ({ ...x, n: N(counts[x.key]), href: String(hrefOf(x.key) || '') }));
}

/* «يحتاج قرارك» في القيادة: 7 على الأكثر، والفعل الوحيد المتاح «اعتماد القرار» (approval)؛ غيره رابط قراءة */
export const DECISION_TYPES = new Set(['approval', 'decision']);
export function execNeeds(all = [], max = EXEC_NEED_MAX) {
  const list = (all || []).slice(0, max).map(n => ({ ...n, act: DECISION_TYPES.has(n.type) }));
  return { list, more: Math.max(0, (all || []).length - list.length), total: (all || []).length };
}

/* الكتل الظاهرة بالترتيب، والسقف سبع: present { key: bool } */
export function execBlocks(present = {}, max = EXEC_MAX_BLOCKS) {
  return EXEC_BLOCKS.filter(k => present[k] !== false && (k === 'verdict' || k === 'numbers' || present[k])).slice(0, max);
}

/* سطر ملخص لصفحات القيادة الأخرى (المحافظ/المجالس/الخطة/اليوم) من عدّاد المستوى */
export function leadTallyLine(tally = {}) {
  const n = N(tally.n);
  if (tally.hidden) return HIDDEN_WORKS;
  if (!n) return emptyScopeText();
  return `${count(n, 'work')} · ${N(tally.late)} متأخر · ${N(tally.at_risk)} معرّض · ${N(tally.on_track)} على المسار`;
}
