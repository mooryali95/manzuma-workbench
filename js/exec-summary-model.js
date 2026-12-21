/**
 * exec-summary-model.js (R2 «الوضع يصل إلى الصفحة»)
 * نموذج «الملخص التنفيذي» في وضع «القيادة»: قالب واحد للقمة (منظومة قيمة) وللكيان والبراند.
 *  من الأعلى: جملة حكم واحدة ← ثلاثة أرقام كبيرة (متأخر · معرّض · ينتظر قراري) ← بطاقات المحافظ ←
 *  «يحتاج قرارك» (7 على الأكثر) ← مستهدفات السنة. سبع كتل على الأكثر، بلا جداول ولا خانات ولا أفعال جماعية.
 * الأعداد لا تُحسب هنا: تأتي من نموذج قمرة القيادة (cockpit-model: counts = أطوال قوائم #structure?fh=)
 * ومن عدّاد المستوى الواحد (health-model: levelTally). دوال نقية بلا DOM.
 */
import { count } from './ar.js';

export const EXEC_MAX_BLOCKS = 7;
export const EXEC_NEED_MAX = 7;
/* ترتيب الكتل في القالب (المفاتيح ثابتة: data-exec-block) */
export const EXEC_BLOCKS = ['verdict', 'numbers', 'kinds', 'needs', 'targets', 'entities'];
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

/* جملة الحكم الواحدة: «المنظومة على المسار، مع 3 أعمال متأخرة تحتاج قرارك» */
export function execVerdict({ late = 0, risk = 0, need = 0 } = {}, works = 0, scopeName = 'المنظومة') {
  late = N(late); risk = N(risk); need = N(need);
  const who = String(scopeName || 'المنظومة');
  const off = late > 0 && late * 4 >= Math.max(1, N(works));
  const tone = need > 0 || off ? (off ? 'red' : 'amber') : late || risk ? 'amber' : 'green';
  const head = off ? 'تحتاج تدخلك' : 'على المسار';
  if (!late && !risk && !need) return { tone, text: `${who} ${head}، بلا أعمال متأخرة ولا شيء يحتاج انتباهك` };
  const parts = [];
  if (late) parts.push(`${count(late, 'work')} ${late === 1 ? 'متأخر' : late === 2 ? 'متأخران' : 'متأخرة'}`);
  if (risk && !late) parts.push(`${count(risk, 'work')} ${risk === 1 ? 'معرّض' : risk === 2 ? 'معرّضان' : 'معرّضة'} للخطر`);
  const tail = need ? (parts.length ? ' تحتاج انتباهك' : `${need} ${need === 1 ? 'بند يحتاج' : 'بنود تحتاج'} انتباهك`) : '';
  return { tone, text: `${who} ${head}، مع ${parts.join('')}${tail}` };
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
  if (!n) return 'لا أعمال في هذا النطاق بعد';
  return `${count(n, 'work')} · ${N(tally.late)} متأخر · ${N(tally.at_risk)} معرّض · ${N(tally.on_track)} على المسار`;
}
