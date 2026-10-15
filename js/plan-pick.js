/**
 * plan-pick.js (v6.36)
 * اختيار الخطة لربطها بعنصر — دوال نقية بلا DOM.
 * ترتّب خطط المخطِّط: المقترحة أولاً (تشابه الاسم مع العنصر ومنتجه ومفهومه)،
 * وتعلّم المربوطة بعنصر آخر، وتبحث بالاسم متجاهلة الهمزات والتاء المربوطة والتطويل.
 */

export const norm = (s) => String(s ?? '').toLowerCase()
  .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ً-ْـ]/g, '')
  .replace(/[—–\-_·|()[\]{}.,،:؛/\\]+/g, ' ').replace(/\s+/g, ' ').trim();

const STOP = new Set(['ال', 'في', 'من', 'على', 'و', 'خطه', 'مشروع', 'مبادره', 'منتج', 'xml', 'wbs']);
export const tokens = (s) => norm(s).split(' ').map(t => t.replace(/^ال(?=..)/, '')).filter(t => t.length > 1 && !STOP.has(t));

/* تشابه 0..1: نسبة كلمات الأقصر الموجودة في الأطول */
export function similarity(a, b) {
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  if (!A.size || !B.size) return 0;
  const [small, big] = A.size <= B.size ? [A, B] : [B, A];
  let hit = 0;
  for (const t of small) if (big.has(t) || [...big].some(x => x.length > 3 && t.length > 3 && (x.startsWith(t) || t.startsWith(x)))) hit++;
  return hit / small.size;
}

/**
 * rankPlans(plans, { item, context: [أسماء المنتج والمفهوم], linkedBy: Map(planId → اسم العنصر المربوط), q })
 * ← { suggested: [...], others: [...] }، كل عنصر: { plan, score, linkedTo, current }
 */
export function rankPlans(plans, { item, context = [], linkedBy = new Map(), q = '' } = {}) {
  const nq = norm(q);
  const rows = (plans || []).map(p => {
    const own = similarity(p.name, item?.name);
    const ctx = Math.max(0, ...context.filter(Boolean).map(c => similarity(p.name, c)));
    const score = Math.round((own * 0.75 + ctx * 0.25) * 100) / 100;
    const current = String(p.id) === String(item?.planner_project_id || '');
    const linkedTo = !current ? linkedBy.get(String(p.id)) || null : null;
    return { plan: p, score, linkedTo, current };
  }).filter(r => !nq || norm(r.plan.name).includes(nq));
  const byName = (a, b) => String(a.plan.name).localeCompare(String(b.plan.name), 'ar');
  const suggested = nq ? [] : rows.filter(r => !r.current && !r.linkedTo && r.score >= 0.35)
    .sort((a, b) => b.score - a.score || byName(a, b)).slice(0, 3);
  const sugIds = new Set(suggested.map(r => r.plan.id));
  const others = rows.filter(r => !sugIds.has(r.plan.id))
    .sort((a, b) => (b.current - a.current) || (!!a.linkedTo - !!b.linkedTo) || byName(a, b));
  return { suggested, others };
}

export const HEALTH = {
  late:     { label: 'متأخرة',      cls: 'is-bad' },
  at_risk:  { label: 'معرّضة للخطر', cls: 'is-warn' },
  on_track: { label: 'في المسار',   cls: 'is-good' }
};
