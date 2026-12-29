/**
 * kpi-model.js (T1 «مصدر واحد لكل رقم، ومعه مسرد»)
 * المحدِّد الواحد لأرقام القمرة في كل الصفحات: لا يحسب من جديد، بل يقرأ نموذج قمرة القيادة
 * (cockpit-model.buildCockpit) الذي يعدّ بدوره بالحكم الموحّد (health-model.verdictOf وmetrics.js).
 *   needsAttention   حجم الطابور القابل للفعل (متأخر، مقاعد شاغرة، متطلبات ناقصة، MI، مهام اليوم والمتأخرة، إغلاق…) = #queue
 *   pendingDecisions القرارات الرسمية وحدها: قرارات منتظرة على الأعمال (orbit_decision) + خطة بانتظار الاعتماد
 *   works            الأعمال الحية المرئية غير المنجزة في المستوى (countedWork)
 *   noPlan           منها «بلا خطة»: لا خطة مربوطة ولا مراحل يدوية
 *   coverage         نسبة ما له خطة أو مراحل من الأعمال = (works − noPlan) ÷ works
 *   verdict          جملة الحكم الواحدة (exec-summary-model.execVerdict)
 * والمسرد (KPI_DEFS) المصدر الواحد لتعريفات «ما معنى هذا الرقم؟». دوال نقية بلا DOM.
 */
import { execVerdict, hiddenVerdict } from './exec-summary-model.js';
import { TOP_SAY } from './terms.js';

export const KPI_KEYS = ['works', 'late', 'risk', 'needsAttention', 'pendingDecisions', 'noPlan', 'coverage', 'verdict'];

/* P3: من يحكم على العمل بالتأخير (judgeOf في health-model)، بنص واحد في كل تعريف */
export const JUDGE_NOTE = 'المنتج والمبادرة من خطتهما العامة ما دامت فيها مرحلة مفتوحة بموعد، وإلا فمن المخطِّط؛ والمشروع من المخطِّط.';
/* المسرد: سطر واحد لكل رقم */
export const KPI_DEFS = Object.freeze({
  works: { label: 'الأعمال', def: 'المشاريع والمنتجات والمبادرات الحية في النطاق، بلا المنجز والمغلق والمؤرشف.' },
  late: { label: 'متأخر', def: 'عمل فات موعد مرحلة أو معلم فيه، أو مهمة حرجة في خطته، أو أعلن المخطِّط تأخره. ' + JUDGE_NOTE },
  risk: { label: 'معرّض', def: 'عمل يقترب معلمه خلال ٧ أيام أو أعلن المخطِّط أنه معرّض للخطر.' },
  needsAttention: { label: 'يحتاج انتباهك', def: 'كل ما في طابورك ويمكنك فعله: المتأخر والمقاعد الشاغرة والمتطلبات الناقصة واجتماعات MI ومهام اليوم والمتأخرة والإغلاق.' },
  pendingDecisions: { label: 'قرارات معلّقة', def: 'القرارات الرسمية وحدها: قرار منتظر على عمل، وخطة السنة بانتظار الاعتماد.' },
  noPlan: { label: 'بلا خطة', def: 'عمل بلا خطة مربوطة في المخطِّط ولا مراحل يدوية، فلا يُحكم عليه بالتأخير.' },
  coverage: { label: 'التغطية', def: 'نسبة الأعمال التي لها خطة أو مراحل من مجموع الأعمال.' },
  verdict: { label: 'الحكم', def: 'جملة واحدة من الأرقام: «تحتاج تدخلك» إن تأخر ربع الأعمال أو أكثر، وإلا «على المسار» مع ذكر المتأخر والمعرّض إن وُجدا.' }
});

const N = (v) => Math.max(0, Number(v) || 0);

/* قرار رسمي منتظر على عمل */
export const isPendingDecision = (raw) => !!String(raw?.orbit_decision ?? '').trim();
/* سطر القرار في كل قائمة يفتحها رقم «قرارات معلّقة» («اليوم» والمدار) */
export const decisionRow = (w) => ({ id: String(w.id), title: w.name_ar || w.name || '', sub: String(w.orbit_decision ?? '').trim(), href: '#item?id=' + encodeURIComponent(String(w.id)) });

/* التغطية بقاعدة واحدة */
export const coveragePct = (works, noPlan) => (N(works) ? Math.round(100 * (N(works) - Math.min(N(noPlan), N(works))) / N(works)) : null);
export const coverageLabel = (pct) => (pct == null ? '—' : pct + '٪');

/* القرارات الرسمية: على الأعمال + الخطط بانتظار الاعتماد */
export const pendingDecisionsOf = ({ works = 0, plans = 0 } = {}) => N(works) + N(plans);

/**
 * المحدِّد: m = cockpitModel(…) أو buildCockpit(…) ← الأرقام الستة والحكم.
 * scopeName للجملة (اسم الكيان، أو «Value» في القمة).
 */
export function kpisOf(m = {}, scopeName = '') {
  const counts = m.counts || {};
  const works = N(m.works);
  const noPlan = N(m.noPlan);
  const dec = m.decisions || {};
  const k = {
    works, late: N(counts.late), risk: N(counts.risk),
    needsAttention: N(counts.need),
    pendingDecisions: pendingDecisionsOf(dec),
    decisionParts: { works: N(dec.works), plans: N(dec.plans) },
    noPlan, coverage: coveragePct(works, noPlan)
  };
  /* P1a: بلا «المحافظ» الأعمال محجوبة لا صفر: الصفحات تُسقط أرقامها (hidden)، والحكم «غير متاحة لحسابك» */
  k.hidden = m.portfolios === false;
  k.verdict = k.hidden ? hiddenVerdict(k.needsAttention) : execVerdict({ late: k.late, risk: k.risk, need: k.needsAttention, paused: m.pulse?.paused?.length }, works, (scopeName || (m.top !== false && !m.orgId ? TOP_SAY : m.name || '')) + (m.filtered ? ' (ضمن الفلتر)' : ''));   /* P1a: الحكم المصفّى لا يُقرأ حكماً على الكل */
  return k;
}

/**
 * حاشية الأساس المختلف: shown (الرقم المعروض في صفحة)، base (رقم المحدِّد)، parts [{ n, label }] بإشارتها.
 * ← null إن تطابقا؛ وإلا { text: «46 = 43 + 3 مشتركة»، title: للتلميح وaria }.
 */
export function basisNote(shown, base, parts = [], what = 'الأعمال') {
  shown = Number(shown) || 0; base = Number(base) || 0;
  if (shown === base) return null;
  const ps = (parts || []).filter(p => p && Number(p.n));
  const sumParts = ps.reduce((s, p) => s + Number(p.n), 0);
  const rest = shown - base - sumParts;
  if (rest) ps.push({ n: rest, label: 'أساس آخر' });
  const text = `${shown} = ${base}` + ps.map(p => ` ${p.n > 0 ? '+' : '−'} ${Math.abs(p.n)} ${p.label}`).join('');
  const title = `يعدّ هذا الرقم بأساس مختلف عن ${what} في الملخص (${base}): ` + ps.map(p => `${p.n > 0 ? 'يزيد' : 'ينقص'} ${Math.abs(p.n)} ${p.label}`).join('، ');
  return { text, title };
}
