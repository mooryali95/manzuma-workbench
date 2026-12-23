/**
 * matrix-model.js  (v6.11)
 * مصفوفة البراندات: العناصر صفوفاً، ومسارات العمل أعمدة.
 *
 * مسار العمل = مهمة في المستوى الأعلى (level 0) من خطة المخطِّط.
 * المسارات تختلف بين الخطط، فأعمدة المجلس هي الأكثر تكراراً بين خططه
 * (بعد تطبيع الأسماء)، وما سواها يُجمع في عمود «أخرى».
 *
 * حالة الخلية من المهام الورقية تحت المسار:
 *   red   متعثر: ٣ متأخرة فأكثر، أو مهمة حرجة متأخرة، أو تأخر أكثر من ١٤ يوماً
 *   amber تأخر بسيط
 *   green يسير
 *   done  اكتمل
 *   idle  لم يبدأ (لا مهام، أو لا تقدم ولا موعد حلّ)
 */

import { normalizeAr } from './tasks-match.js';
import { itemHealth, healthInputs } from './health-model.js';
import { isSummaryTask } from './plan-normalize.js';
import { count, NOUNS } from './ar.js';
import { dayDiff } from './dates.js';

export const OTHER = '__other__';
const DAY = 86400000;

/* العدد مع المعدود بالعربية — v6.58 (L-08): غلاف لـ count في js/ar.js (الصفر «0 …» كما كان) */
export const arCount = (n, forms) => count(n, forms, { zero: false });
const W = {
  red:  ['مسار أحمر', 'مساران أحمران', 'مسارات حمراء', 'مساراً أحمر'],
  late: ['مهمة متأخرة', 'مهمتان متأخرتان', 'مهام متأخرة', 'مهمة متأخرة']
};

/* يقسم الخطة إلى مسارات: كل مهمة level 0 ومهامها الورقية حتى المسار التالي */
export function planStreams(plan) {
  const tasks = plan?.tasks || [];
  const streams = [];
  let cur = null;
  tasks.forEach((t, i) => {
    const lvl = t.level || 0;
    const isSummary = isSummaryTask(tasks, i);   /* v6.58 (D-12): علامة plan-normalize، والترتيب احتياطاً */
    if (lvl === 0) {
      cur = { name: String(t.name || '').trim() || 'بلا اسم', key: normalizeAr(t.name), leaves: [], milestones: [] };
      streams.push(cur);
      if (isSummary) return;              /* المسار نفسه ملخص؛ ورقته الوحيدة إن لم يكن له أبناء */
    }
    if (!cur) { cur = { name: 'عام', key: normalizeAr('عام'), leaves: [], milestones: [] }; streams.push(cur); }
    if (t.milestone) cur.milestones.push(t);
    else if (!isSummary) cur.leaves.push(t);
  });
  return streams;
}

export function cellStatus(leaves, today) {
  const t0 = today;
  if (!leaves.length) return { status: 'idle', late: 0, maxLate: 0, pct: 0, total: 0, done: 0, critLate: 0 };
  /* v6.58 (D-11): النسبة موزونة بالمدة كما في planProgress؛ (D-10): البدء = تقدّم فعلي، وما فات موعد بدئه بلا تقدّم «تأخر البدء» */
  let late = 0, maxLate = 0, critLate = 0, done = 0, pctSum = 0, wSum = 0, started = false, dueStart = false;
  for (const t of leaves) {
    const p = Math.max(0, Math.min(100, Number(t.percent) || 0));
    const w = Math.max(1, Number(t.duration) || (t.start && t.finish ? dayDiff(t.start, t.finish) + 1 : 1));
    pctSum += p * w; wSum += w;
    /* v6.58 (PMO-1): ورقة مكتملة تقدّمٌ فعلي؛ تُحسب بدءاً قبل التخطي */
    if (p > 0) started = true;
    if (p >= 100) { done++; continue; }
    if (p === 0 && t.start && t.start < t0) dueStart = true;
    if (t.finish && t.finish < t0) {
      late++;
      if (t.critical) critLate++;
      maxLate = Math.max(maxLate, Math.round((Date.parse(t0) - Date.parse(t.finish)) / DAY));
    }
  }
  const pct = Math.round(pctSum / wSum);
  const base = { late, maxLate, critLate, pct, total: leaves.length, done };
  if (done === leaves.length) return { status: 'done', ...base };
  if (late >= 3 || critLate > 0 || maxLate > 14) return { status: 'red', ...base };
  if (late > 0) return { status: 'amber', ...base };
  if (!started && dueStart) return { status: 'late_start', ...base };
  if (!started) return { status: 'idle', ...base };
  return { status: 'green', ...base };
}

const RANK = { red: 5, amber: 4, late_start: 3, green: 2, done: 1, idle: 0 };
export const worse = (a, b) => (RANK[a] >= RANK[b] ? a : b);

/* دمج عدة مسارات في خلية واحدة (عمود «أخرى» أو تجميع مستوى أعلى) */
function mergeCells(cells, today) {
  const leaves = cells.flatMap(c => c.leaves || []);
  return { ...cellStatus(leaves, today), leaves, names: cells.map(c => c.name) };
}

/**
 * يبني مصفوفة مجموعة عناصر.
 * rows: [{ key, label, plan, adhoc }]   (plan قد يكون null)
 * maxCols: أقصى عدد أعمدة قبل «أخرى»
 */
export function buildMatrix(rows, { today, maxCols = 7 } = {}) {
  const parsed = rows.map(r => ({ ...r, streams: r.plan ? planStreams(r.plan) : [] }));
  /* تكرار كل مسار بين الخطط، وأول اسم ظهر به */
  const freq = new Map();
  for (const r of parsed) {
    const seen = new Set();
    for (const s of r.streams) {
      if (seen.has(s.key)) continue;
      seen.add(s.key);
      const f = freq.get(s.key) || { key: s.key, name: s.name, n: 0, first: freq.size };
      f.n++;
      freq.set(s.key, f);
    }
  }
  const ranked = [...freq.values()].sort((a, b) => b.n - a.n || a.first - b.first);
  /* المسار الفريد لخطة واحدة لا يستحق عموداً إن كثرت الأعمدة */
  const main = ranked.filter((f, i) => i < maxCols && (f.n > 1 || ranked.length <= maxCols));
  const mainKeys = new Set(main.map(f => f.key));
  const hasOther = ranked.some(f => !mainKeys.has(f.key));
  const columns = [...main.map(f => ({ key: f.key, name: f.name })), ...(hasOther ? [{ key: OTHER, name: 'أخرى' }] : [])];

  const out = parsed.map(r => {
    const cells = {};
    for (const col of columns) {
      const ss = col.key === OTHER ? r.streams.filter(s => !mainKeys.has(s.key)) : r.streams.filter(s => s.key === col.key);
      cells[col.key] = ss.length ? { ...mergeCells(ss, today), streams: ss } : null;   /* null = المسار غير موجود في هذه الخطة */
    }
    const all = mergeCells(r.streams, today);
    /* v6.64: الموقوف يظهر بشارة ويُستثنى من الاختناق والتأخر */
    return { key: r.key, label: r.label, sub: r.sub, hasPlan: !!r.plan, adhoc: r.adhoc || 0, cells, paused: r.health === 'paused',
             overall: r.plan ? all.status : 'none',
             /* v6.58 (L-02): الصف يحمل pct من progressOf إن مُرِّر، فيتطابق مع بقية الشاشات */
             pct: Number.isFinite(r.pct) ? r.pct : all.pct, covered: r.covered ?? !!r.plan, late: all.late, ref: r.ref,
             /* v6.56: حكم العنصر الموحّد (health-model) — يتفق مع الخطة الشاملة والفلتر؛ ألوان الخلايا تبقى للمسارات.
                الصف قد يحمل summary (ملخص المخطِّط) وphases (المراحل اليدوية) ليطابق المسارين الآخرين */
             /* v6.56: يُفضَّل حكم الصف المُمرَّر (healthOfItem في العرض) على إعادة الحساب */
             health: r.health || itemHealth(healthInputs({ hasPlan: !!r.plan, data: r.plan, summary: r.summary || null, phases: r.phases || [], today })) };
  });

  /* اختناق العمود: نسبة الصفوف المتعثرة بين الصفوف التي تملك هذا المسار */
  const colStats = columns.map(col => {
    const present = out.filter(r => r.cells[col.key] && !r.paused);
    const red = present.filter(r => r.cells[col.key].status === 'red').length;
    const amber = present.filter(r => r.cells[col.key].status === 'amber').length;
    const late = present.reduce((a, r) => a + r.cells[col.key].late, 0);
    return { ...col, present: present.length, red, amber, late, jam: present.length >= 2 && red / present.length >= 0.4 };
  });
  return { columns: colStats, rows: out };
}

/* جملة الحكم: أين الاختناق الأكبر، ومن الأكثر تعثراً.
   v6.58 (L-03): لا «كل شيء بخير» مع أعمال بلا خطة أو تجاوز لحد العمل (WIP)؛ يُذكران في النص الفرعي.
   unit: مفتاح في NOUNS أو صيغ [مفرد، مثنى، جمع، تمييز]؛ wip: [{ name, open, wip }] للقطاعات المتجاوزة */
const unitForms = (u) => Array.isArray(u) ? u : NOUNS[u] || NOUNS.work;
/* P1a: قراءة لمسارات خطط المخطِّط وحدها لا حكم على النطاق (الحكم من execVerdict فوقها)؛
   lateWorks: أعمال متأخرة بالحكم الواحد، فلا تقول القراءة «بلا تعثر» وفي النطاق متأخر؛ و«بلا ربط» غير «بلا خطة» (قد تكون له مراحل يدوية) */
export function matrixVerdict(m, unit = 'work', { wip = [], lateWorks = 0 } = {}) {
  const U = unitForms(unit);
  const withPlan = m.rows.filter(r => r.hasPlan);
  const noPlan = m.rows.length - withPlan.length;
  const over = (wip || []).filter(Boolean);
  const notes = [
    noPlan ? `${count(noPlan, U)} بلا ربط بالمخطِّط` : '',
    over.length ? `تجاوز حد العمل في ${over.map(w => w.name || '—').join('، ')}` : ''
  ].filter(Boolean).join('، ');
  if (!withPlan.length) return { tone: 'idle', text: 'لا خطط مربوطة بالمخطِّط بعد، فلا يمكن قراءة المسارات.', sub: 'اربط كل مشروع بخطته في المخطِّط لتظهر هنا؛ والمراحل اليدوية تُحتسب في الحكم والتغطية.' + (over.length ? ` ${notes}.` : '') };
  const col = m.columns.filter(c => c.key !== OTHER && c.present).sort((a, b) => b.red - a.red || b.late - a.late)[0];
  const worst = withPlan.slice().sort((a, b) =>
    Object.values(b.cells).filter(c => c?.status === 'red').length - Object.values(a.cells).filter(c => c?.status === 'red').length
    || b.late - a.late)[0];
  const worstRed = Object.values(worst.cells).filter(c => c?.status === 'red').length;
  if (!col || (!col.red && !col.amber)) {
    const tone = noPlan || over.length || lateWorks ? 'amber' : 'good';
    return { tone, text: tone === 'good' ? 'كل المسارات تسير بلا تعثر ظاهر.' : lateWorks ? 'لا تعثر في مسارات الخطط المربوطة، والمتأخر من المراحل والمعالم.' : 'المسارات المخطَّطة بلا تعثر ظاهر، لكن الصورة ناقصة.',
      sub: `${count(withPlan.length, U)} بخطط مربوطة${notes ? `، و${notes}` : ''}.` };
  }
  const worstSub = worstRed || worst.late ? `الأكثر تعثراً: ${worst.label} (${worstRed ? arCount(worstRed, W.red) : arCount(worst.late, W.late)}).` : '';
  return {
    tone: col.jam ? 'red' : 'amber',
    text: col.red ? `الاختناق الأكبر: «${col.name}»، متعثر في ${col.red} من ${col.present}.` : `«${col.name}» فيه تأخر في ${col.amber} من ${col.present}.`,
    sub: [worstSub, notes ? `${notes}.` : ''].filter(Boolean).join(' ')
  };
}

/* تفاصيل خلية: المهام مرتبة المتأخر أولاً ثم الحرج ثم الأقرب */
export function cellTasks(cell, today) {
  return (cell?.leaves || []).map(t => ({
    name: t.name, finish: t.finish || null, percent: Number(t.percent) || 0, critical: !!t.critical,
    resource: t.resource || t.owner || t.assignee || null,
    late: !!(t.finish && t.finish < today && (Number(t.percent) || 0) < 100),
    done: (Number(t.percent) || 0) >= 100
  })).sort((a, b) => (a.done - b.done) || (b.late - a.late) || (b.critical - a.critical)
    || String(a.finish || '9999').localeCompare(String(b.finish || '9999')));
}
