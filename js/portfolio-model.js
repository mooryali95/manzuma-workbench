/**
 * portfolio-model.js (v6.41)
 * إدارة المحافظ — دوال نقية بلا DOM (مختبرة).
 * حذف المحفظة لا يحذف ما فيها: مفاهيمها وما تحتها تُنقل أولاً إلى محفظة أخرى أو إلى «غير مصنف»،
 * والعناصر التي أُسندت إليها بالتجاوز تعود لمحفظة مفهومها.
 */

import { count } from './ar.js';
import { rollupProgress, portfolioWorks, storeCtx, pctText } from './progress-model.js';

const live = (a) => (a || []).filter(r => r && r.is_active !== false);

/* محتوى المحفظة: مفاهيمها، وما تحت مفاهيمها، والعناصر الواردة إليها بالتجاوز */
export function portfolioContents(state, pfId, { flat = false } = {}) {
  const id = String(pfId);
  const concepts = live(state.concepts).filter(c => String(c.portfolio_id) === id);
  const cIds = new Set(concepts.map(c => String(c.id)));
  /* v6.56: السلوك السابق كما هو لكل عنصر بلا portfolio_override_id. منطق إزالة التكرار لا يمس إلا ما له تجاوز:
     - المُسند إلى محفظة مفهومه نفسها (يُنشأ في وضع التسطيح أو يُثبَّت صراحة) يُعدّ تحت مفهومه مرة واحدة،
       ويُنقل مع مفهومه في خطة الحذف (pinned).
     - في وضع التسطيح فقط ({ flat: true }): المُسند إلى محفظة أخرى لا يُعدّ في محفظة مفهومه. */
  const ov = (i) => i.portfolio_override_id != null && i.portfolio_override_id !== '' ? String(i.portfolio_override_id) : null;
  /* S1: المفهوم المباشر، أو مفهوم المنتج في الشكل القديم (parent_id → منتج)؛ العمل الفرعي لا يرث هنا */
  const prodRows = new Map(live(state.products).map(p => [String(p.id), p]));
  /* F5: parent_id إلى منتج ← مفهوم المنتج؛ لا تسلّق عبر الأعمال الأخرى */
  const cOf = (i) => { const p = String(i.parent_id); const pr = prodRows.get(p); return pr && !cIds.has(p) ? String(pr.parent_id) : p; };
  const under = (tb) => live(state[tb]).filter(i => cIds.has(cOf(i)) && !(flat && ov(i) != null && ov(i) !== id));
  const products = under('products'), initiatives = under('initiatives'), projects = under('projects');
  const tagged = ['products', 'initiatives', 'projects']
    .flatMap(tb => live(state[tb]).filter(i => ov(i) === id).map(i => ({ ...i, _tb: tb })));
  const overrides = tagged.filter(i => !cIds.has(cOf(i)));
  const pinned = tagged.filter(i => cIds.has(cOf(i)));
  /* v6.58 (L-08): الخط الافتراضي المخفي (is_default_line) يبقى في concepts لتنقله خطة الحذف، ولا يُعدّ */
  const shown = concepts.filter(c => !c.is_default_line);
  const total = shown.length + products.length + initiatives.length + projects.length + overrides.length;
  return { concepts, shown, flat, products, initiatives, projects, overrides, pinned, total, empty: total === 0 };
}

/* سطر عربي واحد بما في المحفظة: «3 مفاهيم · منتجان · 5 مشاريع»
   v6.58 (L-08): العدّ عبر count في js/ar.js، وفي وضع التسطيح ({ flat }) المفهوم «خط»، والخط الافتراضي لا يُعدّ */
export function contentsSummary(c, { flat = c?.flat || false } = {}) {
  const parts = [];
  const cs = c.shown || (c.concepts || []).filter(x => !x.is_default_line);
  if (cs.length)            parts.push(count(cs.length, flat ? 'line' : 'concept'));
  if (c.products.length)    parts.push(count(c.products.length, 'product'));
  if (c.initiatives.length) parts.push(count(c.initiatives.length, 'initiative'));
  if (c.projects.length)    parts.push(count(c.projects.length, 'project'));
  if (c.overrides.length)   parts.push(count(c.overrides.length, ['عنصر مُسند إليها', 'عنصران مُسندان إليها', 'عناصر مُسندة إليها', 'عنصراً مُسنداً إليها'], { oneLabel: false }));
  return parts.join(' · ');
}

/* خطة الحذف: ما يُحدَّث قبل حذف المحفظة. target = معرّف محفظة أخرى أو null («غير مصنف»).
   councilId: المفهوم غير المصنف يُنسب لمجلسه بنفسه، فيُختم بمجلس المحفظة كي لا يغيب عنه. */
export function deletionPlan(state, pfId, target = null, { councilId = null, flat = false } = {}) {
  if (target != null && String(target) === String(pfId)) throw new Error('لا تُنقل المحفظة إلى نفسها');
  const c = portfolioContents(state, pfId, { flat });
  return [
    ...c.concepts.map(x => ({ table: 'concepts', id: x.id,
      patch: target == null && councilId ? { portfolio_id: null, council_id: councilId } : { portfolio_id: target ?? null } })),
    ...c.overrides.map(x => ({ table: x._tb, id: x.id, patch: { portfolio_override_id: null } })),
    /* v6.56: ما تحت مفاهيمها ومُسند إليها يتبع مفهومه إلى الهدف */
    ...(c.pinned || []).map(x => ({ table: x._tb, id: x.id, patch: { portfolio_override_id: target ?? null } }))
  ];
}

/* ─── v6.56 «التسطيح»: إنشاء مبادرة أو مشروع بمحفظة وخط وبراند ───
   الخط = المفهوم (parent_id) ويبقى إلزامياً في البيانات لأن الصلاحيات (RLS) تمر به.
   بلا خط مختار يُستعمل «الخط الافتراضي» للمحفظة (مفهوم مخفي is_default_line باسم «عام»)، ويُنشأ إن غاب. */
export const DEFAULT_LINE_NAME = 'عام';

export function defaultLineOf(state, pfId) {
  return live(state?.concepts).find(c => c.is_default_line && String(c.portfolio_id) === String(pfId) && !c.archived_at) || null;
}

/* خطة إنشاء نقية: { createLine: سجل مفهوم يُنشأ أولاً أو null, patch: حقول العنصر, lineMismatch }
   makeId: مولّد معرّف للمفهوم الجديد. councilId: مجلس المحفظة للمفهوم الجديد.
   v6.56: خط من محفظة أخرى يُتجاهل ويُستعمل الخط الافتراضي للمحفظة، مع lineMismatch: true للتنبيه. */
export function flatWorkPlan(state, { portfolioId, lineId = null, brandId = null, councilId = null } = {}, makeId = () => 'cn_' + Date.now()) {
  if (!portfolioId && !lineId) throw new Error('اختر المحفظة');
  let pf = portfolioId || null, createLine = null, line = lineId || null, lineMismatch = false;
  if (line) {
    const c = live(state?.concepts).find(x => String(x.id) === String(line));
    if (!c) throw new Error('الخط غير موجود');
    if (!pf) pf = c.portfolio_id ?? null;
    else if (c.portfolio_id != null && String(c.portfolio_id) !== String(pf)) { line = null; lineMismatch = true; }
  }
  if (!line) {
    const d = defaultLineOf(state, pf);
    if (d) line = d.id;
    else {
      createLine = { id: makeId(), name: DEFAULT_LINE_NAME, portfolio_id: pf, is_default_line: true, is_active: true,
        sort_order: 9999, ...(councilId ? { council_id: councilId } : {}) };
      line = createLine.id;
    }
  }
  return { createLine, lineMismatch,
    patch: { parent_id: line, portfolio_override_id: pf, parent_item_id: null, ...(brandId ? { brand_id: brandId } : {}) } };
}

/* ─── CC-4: حسابات «المحفظة» النقية (نُقلت من views/portfolio.js بلا تغيير سلوك) ─── */
/* عناصر المفهوم موسومة بنوعها */
export function conceptItems(store, conceptId) {
  return [
    ...store.productsOfConcept(conceptId).map(p => ({ ...p, _kind:'product' })),
    ...store.initiativesOfConcept(conceptId).map(p => ({ ...p, _kind:'initiative' })),
    ...store.projectsOfConcept(conceptId).map(p => ({ ...p, _kind:'project' }))
  ];
}
export const itemLink = (i) => i.linked_bot_entity_id ? 'linked' : 'unlinked';
export function computePortfolioStats(store, concepts, pfId = null) {
  const ids = new Set(concepts.map(c => String(c.id)));
  const products = ((store.full || store.state).products || []).filter(p => ids.has(String(p.parent_id)) && p.is_active !== false);
  const initiatives = ((store.full || store.state).initiatives || []).filter(p => ids.has(String(p.parent_id)) && p.is_active !== false);
  const projects = ((store.full || store.state).projects || []).filter(p => ids.has(String(p.parent_id)) && p.is_active !== false);

  /* v6.58 (L-02/L-13): progressOf الموحّدة على أعمال المحفظة الفعلية (كما في الشجرة والمجالس)، مع التغطية */
  const roll = rollupProgress(portfolioWorks(store, pfId, concepts), storeCtx(store));
  return {
    products: products.length,
    initiatives: initiatives.length,
    projects: projects.length,
    avgProgress: pctText(roll), pct: roll.pct, coverage: roll.coverage
  };
}
export const hashOf = ([view, p = {}]) => '#' + view + (Object.keys(p).length ? '?' + new URLSearchParams(p).toString() : '');
