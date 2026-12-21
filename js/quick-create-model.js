/**
 * quick-create-model.js
 * منطق «＋ جديد» الصرف: العمل (مبادرة، مشروع) أولاً، والخط والبراند وسمان اختياريان للتصنيف.
 */

/* البطاقات الرئيسية: الأعمال وحدها */
export const PRIMARY_CHOICES = [
  { key: 'initiative', icon: 'growth',    ar: 'مبادرة', hint: 'عمل لعميل محتمل أو فكرة قيد الإعداد' },
  { key: 'project',    icon: 'workbench', ar: 'مشروع',  hint: 'عمل بتعاقد أو تسليم محدد' }
];

/* الوسوم الثانوية: تفتح إنشاء المفهوم والمنتج بأسمائهما الجديدة */
export const TAG_CHOICES = [
  { key: 'concept', ar: 'الخط',    title: 'خط جديد',    hint: 'وسم لتجميع الأعمال المتشابهة وفرزها داخل المحفظة' },
  { key: 'product', ar: 'البراند', title: 'براند جديد', hint: 'وسم لربط الأعمال التي تحمل الاسم التجاري نفسه' }
];

export const TAGS_NOTE = 'وسوم اختيارية للتصنيف والفرز';

/* هل يُستعمل نموذج الأعمال الموحّد (محفظة ثم خط وبراند اختياريان)؟ يكفي أن يكون الترحيل مطبّقاً */
export function useWorkForm({ flatAvailable } = {}, level) {
  return !!flatAvailable && (level === 'initiative' || level === 'project');
}

/* عنوان نموذج الوسم أو العمل */
export function formTitle(level) {
  const t = TAG_CHOICES.find(c => c.key === level);
  if (t) return t.title;
  const p = PRIMARY_CHOICES.find(c => c.key === level);
  return p ? `${p.ar} ${level === 'initiative' ? 'جديدة' : 'جديد'}` : 'جديد';
}

/* تعبئة مسبقة لنموذج العمل من سياق الفتح:
   parentId قد يكون محفظة أو خطاً (مفهوماً) أو براندا (منتجاً) أو عملاً (مبادرة/مشروع)، وconceptId خط.
   يعيد { portfolioId, lineId, parentItemId, brandId } بقيم '' حين لا يُعرف شيء.
   - المنتج: يُحمل براندُه، وخارج التسطيح يبقى العمل تحته (parentItemId).
   - العمل: تُحمل محفظته وخطه، ويُربط تحته متى سمحت الرتبة (مشروع تحت مبادرة). */
const WORK_RANK = { product: 4, initiative: 5, project: 6 };
export function workPrefill(state, { parentId = '', conceptId = '', lineId = '', level = '', flat = false } = {}) {
  const s = (v) => (v == null ? '' : String(v));
  const pfs = state?.portfolios || [], cs = state?.concepts || [], ps = state?.products || [];
  const conceptOf = (id) => cs.find(c => s(c.id) === s(id));
  let pf = '', line = s(lineId || conceptId), parentItemId = '', brandId = '';
  if (parentId) {
    const find = (arr) => (arr || []).find(x => s(x.id) === s(parentId));
    if (pfs.some(p => s(p.id) === s(parentId))) pf = s(parentId);
    else if (conceptOf(parentId)) line = s(parentId);
    else {
      const prod = find(ps);
      const work = !prod && (find(state?.initiatives) ? ['initiative', find(state?.initiatives)]
        : find(state?.projects) ? ['project', find(state?.projects)] : null);
      if (prod) {
        if (prod.parent_id) line = s(prod.parent_id);
        if (prod.brand_id) brandId = s(prod.brand_id);
        if (!flat) parentItemId = s(prod.id);
      } else if (work) {
        const [kind, w] = work;
        if (w.parent_id) line = s(w.parent_id);
        if (w.portfolio_override_id) pf = s(w.portfolio_override_id);
        if (w.brand_id) brandId = s(w.brand_id);
        if (level && WORK_RANK[level] > WORK_RANK[kind]) parentItemId = s(w.id);
      }
    }
  }
  if (line) {
    const c = conceptOf(line);
    if (!c) line = '';
    else if (!pf) pf = s(c.portfolio_id);
    else if (c.portfolio_id != null && s(c.portfolio_id) !== pf) line = '';
    if (c?.is_default_line) line = '';
  }
  return { portfolioId: pf, lineId: line, parentItemId, brandId };
}

/* ─── C3 «الإضافة بحسب السياق» ───
   pageContext({ view, params }): من صفحة مفهوم أو منتج/عمل أو محفظة يُعبّأ «تحت ماذا؟» منها.
   الكيان والمجلس يعبّئهما addPrefill من المستوى كما كانا. null = لا سياق صفحة. */
export function pageContext({ view = '', params = {} } = {}) {
  const s = (v) => (v == null ? '' : String(v));
  if (view === 'concept' && s(params.id)) return { conceptId: s(params.id) };
  if ((view === 'item' || view === 'project') && s(params.id)) return { itemId: s(params.id), fromProductId: s(params.id) };
  if (view === 'portfolio' && s(params.pf)) return { portfolioId: s(params.pf) };
  return null;
}
/* سياق الصفحة ← تعبئة المستوى المختار (لا يتسرب معرّف عمل إلى حقل خط أو محفظة):
   العمل ← المنتج/العمل أو الخط أو المحفظة · المنتج ← خط الصفحة · المفهوم ← محفظة الصفحة. */
export function levelPrefill(state = {}, pc = null, level = '') {
  if (!pc) return {};
  const s = (v) => (v == null ? '' : String(v));
  const cs = state.concepts || [];
  const item = pc.itemId ? ['products', 'initiatives', 'projects'].map(t => (state[t] || []).find(r => s(r.id) === pc.itemId)).find(Boolean) : null;
  const lineOf = () => pc.conceptId || (item && cs.some(c => s(c.id) === s(item.parent_id)) ? s(item.parent_id) : '');
  const pfOf = () => pc.portfolioId || s(item?.portfolio_override_id) || s(cs.find(c => s(c.id) === lineOf())?.portfolio_id);
  if (level === 'initiative' || level === 'project') {
    if (pc.itemId) return { parentId: pc.itemId };
    if (pc.conceptId) return { conceptId: pc.conceptId };
    return pc.portfolioId ? { parentId: pc.portfolioId } : {};
  }
  if (level === 'product') { const l = lineOf(); return l ? { parentId: l } : {}; }
  if (level === 'concept') { const p = pfOf(); return p ? { parentId: p } : {}; }
  return {};
}
/* سطر الملخص «📍 سيُضاف إلى: الأب · الخط · المحفظة» (الفارغ يسقط) */
export function whereLine({ parent = '', line = '', portfolio = '' } = {}) {
  const parts = [parent, line, portfolio].map(x => String(x || '').trim()).filter(Boolean);
  return parts.length ? `📍 سيُضاف إلى: ${parts.join(' · ')}` : '📍 اختر المحفظة التي يُضاف إليها';
}
