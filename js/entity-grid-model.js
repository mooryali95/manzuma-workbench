/**
 * entity-grid-model.js (R4 «الكيانات والتفصيل»)
 * نموذج نقي لصفحة «الكيانات» في القيادة (#entities):
 *  • في القمة: بطاقة لكل كيان (entityCardModel): الحكم، والأرقام الثلاثة (متأخر · معرّض · ينتظر قراري)،
 *    والمحافظ، وتقدّم مقاعد المجالس ومتطلباتها، والبراندات. الأرقام لا تُحسب هنا: تأتي من نموذج القمرة
 *    للكيان (cockpitModel ← visibleWorks × verdictOf، مصدر R1 الواحد)، فتساوي أرقام «الملخص» للكيان نفسه.
 *  • داخل الكيان: شبكة المحافظ × المجالس (entityGrid): الصفوف تأسيس/نمو/رؤية، والأعمدة مجالس الكيان،
 *    والخلية عدد الأعمال المعدودة (حيّة غير منجزة) بموطنها (resolveHome) ولون الحكم الأسوأ فيها.
 *    قائمة الخلية في الدرج (cellWorks) هي الصفوف نفسها التي عُدّت، فالعدد = صفوف القائمة.
 * الأعمال تُمرَّر (works) من المصدر الواحد worksAtLevel(store, level)، فيحترم المستوى والبراند وشريط السياق.
 */
import { agree } from './ar.js';
import { resolveKind } from './kind-model.js';
import { resolveHome } from './hierarchy-model.js';
import { execVerdict, hiddenVerdict, execCounts } from './exec-summary-model.js';
import { fixCouncilName } from './terms.js';
import { basisNote } from './kpi-model.js';

const S = (v) => (v == null ? '' : String(v));
const live = (r) => !!r && !r.deleted_at && !r.archived_at && r.is_active !== false;

export const GRID_ROWS = [
  { id: 'founding', label: 'تأسيس', icon: '🏗' },
  { id: 'growth', label: 'نمو', icon: '🌱' },
  { id: 'vision', label: 'رؤية', icon: '🔭' }
];
/* ترتيب السوء: الأول أسوأ (لون الخلية) */
export const TONE_RANK = ['late', 'at_risk', 'on_track', 'noplan', 'paused'];
export const cellKey = (kind, councilId) => `${S(kind)}|${S(councilId)}`;
const emptyCell = () => ({ n: 0, late: 0, at_risk: 0, on_track: 0, noplan: 0, paused: 0, ids: [], pfIds: [] });

/* لون الخلية: الحكم الأسوأ الحاضر، أو '' للخلية الفارغة */
export function cellTone(c) {
  if (!c || !c.n) return '';
  return TONE_RANK.find(k => c[k] > 0) || 'noplan';
}

/**
 * entityGrid(full, { orgId, works, healthOf, portfolioKinds })
 *  → { orgId, rows, cols:[{id,name,kindLabel}], cells: { 'kind|council': {n, late…, ids, pfIds, tone} }, total, outside }
 *  outside: أعمال المستوى بلا محفظة من الأنواع الثلاثة أو بلا مجلس من مجالس الكيان (لا تُفقد بصمت: تُعدّ منفصلة).
 */
export function entityGrid(full = {}, { orgId = null, councils: only = null, works = [], healthOf = () => 'noplan', portfolioKinds = [] } = {}) {
  const councils = (full.councils || []).filter(c => live(c) && !c._virtual && S(c.org_id) === S(orgId) && (!only || only.has(S(c.id))))
    .slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || S(a.name_ar).localeCompare(S(b.name_ar), 'ar'));
  const cById = new Map(councils.map(c => [S(c.id), c]));
  const pById = new Map((full.portfolios || []).map(p => [S(p.id), p]));
  const cells = {};
  for (const r of GRID_ROWS) for (const c of councils) cells[cellKey(r.id, c.id)] = emptyCell();
  let total = 0, outside = 0;
  for (const w of works || []) {
    const h = resolveHome(w, full);
    const pf = h.portfolioId != null ? pById.get(S(h.portfolioId)) : null;
    const cid = S(h.councilId ?? pf?.council_id ?? '');
    const kind = pf ? resolveKind('portfolio', pf, { kinds: portfolioKinds, council: cById.get(cid) || null }) : '';
    const cell = cells[cellKey(kind, cid)];
    if (!cell) { outside++; continue; }
    const v = healthOf(w);
    cell.n++; total++;
    cell[TONE_RANK.includes(v) ? v : 'noplan']++;
    cell.ids.push(S(w.id));
    if (pf && !cell.pfIds.includes(S(pf.id))) cell.pfIds.push(S(pf.id));
  }
  for (const k of Object.keys(cells)) cells[k].tone = cellTone(cells[k]);
  return {
    orgId: S(orgId), rows: GRID_ROWS.map(r => ({ ...r })),
    cols: councils.map(c => ({ id: S(c.id), name: fixCouncilName(c.name_ar || c.name), icon: c.icon || '' })),
    cells, total, outside
  };
}

/* معرّفات أعمال الخلية (قائمة الدرج) — الصفوف نفسها التي عُدّت */
export const cellWorks = (grid, kind, councilId) => (grid?.cells?.[cellKey(kind, councilId)]?.ids || []).slice();

/**
 * بطاقة الكيان في القمة.
 *  card: homeCards(…)[i] (المجالس والمقاعد والمحافظ والبراندات)، lens: orgLens(…)[i] (متطلبات المجالس)،
 *  m: cockpitModel للكيان ({ counts, works }) — المصدر الواحد للأرقام.
 */
/* P1a: outside = الكيان خارج فلتر المجلس في شريط السياق: لا حكم ولا أرقام (الصفر ليس «على المسار») */
export function entityCardModel({ card, lens = null, m = null, outside = false } = {}) {
  const counts = execCounts({ counts: m?.counts || { late: 0, risk: 0, need: 0 } });
  const works = Number(m?.works) || 0, hidden = m?.portfolios === false;   /* بلا «المحافظ»: لا «0 متأخر» */
  const verdict = outside ? { tone: 'muted', icon: '⚪', head: 'خارج الفلتر', text: 'خارج الفلتر: لا مجلس مختاراً في هذا الكيان' }
    : hidden ? hiddenVerdict(counts.need) : execVerdict({ ...counts, paused: m?.pulse?.paused?.length }, works, (m?.brandId ? `${m.name} في ` : '') + fixCouncilName(card?.name || '') + (m?.filtered ? ' (ضمن الفلتر)' : ''));
  const cs = lens?.councils || [];
  const reqs = { done: cs.reduce((s, c) => s + (c.reqs?.seeded ? c.reqs.done || 0 : 0), 0), total: cs.reduce((s, c) => s + (c.reqs?.seeded ? c.reqs.total || 0 : 0), 0) };
  return {
    id: S(card?.id), name: card?.name || '', noOrg: !!card?.noOrg, href: card?.href || '',
    verdict, counts, works, outside,
    numbers: outside ? [] : [
      ...(hidden ? [] : [{ key: 'late', label: 'متأخر', n: counts.late }, { key: 'risk', label: 'معرّض', n: counts.risk }]),
      { key: 'need', label: 'يحتاج انتباهك', n: counts.need }
    ],
    pfs: card?.pfs || 0, kinds: card?.kinds || [],
    councils: { n: card?.councils?.n || 0, seats: { confirmed: card?.councils?.confirmed || 0, total: card?.councils?.total || 0 }, reqs },
    brands: card?.brands || []
  };
}

/**
 * P1a: حاشية «مجموع البطاقات ≠ رقم الملخص» لـ«يحتاج انتباهك»: مجموع أطوال الطوابير (rowsByOrg) مقابل طابور القمة (top)،
 * مفروزةً بنوع البند. المتطلب الناقص نفسه بند واحد في القمة وبند في كل كيان، وما لا كيان له (اجتماع، خطة، مهمة) في القمة وحدها.
 * ← basisNote أو null إن تطابقا.
 */
const SURPLUS = { reqs: ['متطلب مكرر', 'متطلبات مكررة', 'متطلبات مكررة', 'متطلباً مكرراً'].map(x => x + ' بين الكيانات') };   /* في البطاقات أكثر */
const MISSING = { mi: ['اجتماع', 'اجتماعات', 'اجتماعات', 'اجتماعاً'].map(x => x + ' بلا كيان مؤكد'), task: ['مهمة', 'مهام', 'مهام', 'مهمة'].map(x => x + ' بلا كيان'), approval: Array(4).fill('خطة بانتظار الاعتماد') };   /* في القمة وحدها */
export function attentionBasis(rowsByOrg = [], top = [], labelOf = (t) => t) {
  const by = new Map();
  const add = (list, sign) => { for (const r of list || []) by.set(r.type, (by.get(r.type) || 0) + sign); };
  for (const l of rowsByOrg) add(l, 1);
  add(top, -1);
  const parts = [...by].filter(([, n]) => n).map(([t, n]) => ({ n, label: (n > 0 ? SURPLUS : MISSING)[t] ? agree(n, (n > 0 ? SURPLUS : MISSING)[t]) : `«${labelOf(t)}» ${n > 0 ? 'مكرر' : 'بلا كيان'}` }));
  const note = basisNote(rowsByOrg.reduce((s, l) => s + (l || []).length, 0), (top || []).length, parts, '«يحتاج انتباهك»');
  return note && { ...note, text: 'مجموع البطاقات ' + note.text };
}
