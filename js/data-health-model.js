/**
 * data-health-model.js  (v6.61)
 * تشخيص نظافة البيانات للمالك: مجالس مكررة، أسماء بحروف متباعدة، أسماء لاتينية،
 * مجالس فارغة، عناصر يتيمة، وعناصر بلا خطة. وحدة نقية بلا DOM (مختبرة)، ولا تعدّل شيئاً.
 */
import { normalizeAr } from './tasks-match.js';
import { count } from './ar.js';
import { unlinkedWorks } from './ruya-model.js';   /* المرحلة 2 */
import { decisionsIntegrity } from './governance-model.js';

const ITEM_TABLES = ['products', 'initiatives', 'projects'];
const live = (r) => r && r.is_active !== false && !r.archived_at && !r.deleted_at;
const nameOf = (r) => String(r?.name_ar || r?.name || '').trim();

/* v6.61: مفتاح المقارنة: normalizeAr ثم حذف المسافات والتطويل وما بقي من تشكيل */
export function nameKey(s) {
  return normalizeAr(s).replace(/[ؐ-ًؚ-ٰٟـ]/g, '').replace(/\s+/g, '');
}
/* «م ن ظ و م ة»: ثلاثة حروف مفردة فأكثر تفصلها مسافات */
export function isSpacedName(s) {
  const parts = String(s || '').trim().split(/\s+/).filter(Boolean);
  return parts.length >= 3 && parts.filter(p => [...p].length === 1).length >= Math.ceil(parts.length * 0.75);
}
/* اسم لاتيني خالص (لا حرف عربي فيه، وفيه حرف لاتيني) */
export const isLatinName = (s) => /[A-Za-z]/.test(String(s || '')) && !/[؀-ۿ]/.test(String(s || ''));

export function dataHealth(store) {
  const f = store?.full || store?.state || {};
  const councils = (f.councils || []).filter(c => c.is_active !== false && !c.deleted_at);
  const portfolios = (f.portfolios || []).filter(live);
  const pfCount = new Map();
  for (const p of portfolios) {
    const cid = String(p.council_id || '');
    pfCount.set(cid, (pfCount.get(cid) || 0) + 1);
  }
  /* v6.61: المحافظ المؤرشفة تبقى مرجعاً للمجلس؛ لا يُعدّ «فارغاً آمناً» ما دامت فيه */
  const arCount = new Map();
  for (const p of (f.portfolios || [])) {
    if (!p || live(p)) continue;
    const cid = String(p.council_id || '');
    arCount.set(cid, (arCount.get(cid) || 0) + 1);
  }
  const member = (c) => ({ id: c.id, name: nameOf(c), portfolios: pfCount.get(String(c.id)) || 0,
    archivedPortfolios: arCount.get(String(c.id)) || 0, created_at: c.created_at || null });

  /* المجالس المكررة بالاسم المطبَّع (والاسم المتباعد يطابق نظيره المتصل) */
  const groups = new Map();
  for (const c of councils) {
    const k = nameKey(nameOf(c));
    if (!k) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(member(c));
  }
  const duplicateCouncils = [...groups].filter(([, m]) => m.length > 1)
    .map(([key, members]) => ({ key, members: members.sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || ''))) }));

  const named = [
    ...councils.map(c => ({ kind: 'council', id: c.id, name: nameOf(c) })),
    ...portfolios.map(p => ({ kind: 'portfolio', id: p.id, name: nameOf(p), council_id: p.council_id || null }))
  ];
  const spacedNames = named.filter(x => isSpacedName(x.name));
  const latinNames = named.filter(x => isLatinName(x.name));
  const emptyCouncils = councils.filter(c => !pfCount.get(String(c.id)) && !arCount.get(String(c.id))).map(member);

  /* العنصر اليتيم: أبوه (المفهوم) غير موجود، ولا محفظة فعلية له موجودة */
  const conceptIds = new Set((f.concepts || []).map(c => String(c.id)));
  const pfIds = new Set((f.portfolios || []).map(p => String(p.id)));
  const items = ITEM_TABLES.flatMap(t => (f[t] || []).filter(live).map(i => ({ ...i, _t: t })));
  const orphanItems = items.filter(i => {
    const parentOk = i.parent_id && conceptIds.has(String(i.parent_id));
    const pfOk = i.portfolio_override_id && pfIds.has(String(i.portfolio_override_id));
    return !parentOk && !pfOk && !!(i.parent_id || i.portfolio_override_id);
  }).map(i => ({ id: i.id, name: nameOf(i), table: i._t, parent_id: i.parent_id || null }));
  const itemsWithoutPlan = items.filter(i => i._t === 'projects' && !i.planner_project_id).length;

  /* المرحلة 2: «متعاقد بلا ربط» — null قبل ترحيل v6_72 */
  const contractedUnlinked = Array.isArray(f.fin_links) && typeof store.orgOfItem === 'function'
    ? unlinkedWorks({ items, links: f.fin_links, orgOfItem: (i) => store.orgOfItem(i) }) : null;

  /* سير الحوكمة: سلامة سجل القرارات (null قبل ترحيل القرارات) */
  const decisionIssues = Array.isArray(f.decisions) ? decisionsIntegrity(f).issues : null;

  return { duplicateCouncils, spacedNames, latinNames, emptyCouncils, orphanItems, itemsWithoutPlan, contractedUnlinked, decisionIssues };
}

/* توصية مقروءة لمجموعة مكررة */
/* v6.61: «فارغ» = لا محافظ نشطة ولا مؤرشفة؛ ما فيه مؤرشفة فقط يُنبَّه عليه ولا يُوصى بأرشفته */
export function duplicateAdvice(group) {
  const m = group.members || [];
  const empty = m.filter(x => !x.portfolios && !x.archivedPortfolios).length;
  const archOnly = m.filter(x => !x.portfolios && x.archivedPortfolios).length;
  const head = `${m[0]?.name || group.key} ×${m.length}`;
  const note = archOnly ? ` (${count(archOnly, 'council')} بلا محافظ نشطة وفيه مؤرشفة — لا تؤرشفه قبل نقلها)` : '';
  if (empty === m.length) return `${head}: كلها فارغة — أبقِ أقدمها وأرشف البقية`;
  if (empty === m.length - 1) return `${head}: ${empty === 1 ? 'أحدها فارغ — أرشفته آمنة' : 'البقية فارغة — أرشفتها آمنة، وأبقِ الذي فيه محافظ'}${note}`;
  if (empty > 0) return `${head}: فيها ${count(empty, 'council')} فارغة — أرشفتها آمنة، ثم انقل محافظ البقية إلى واحد${note}`;
  if (archOnly) return `${head}: لا مجلس فارغ تماماً${note} — انقل المحافظ إلى مجلس واحد قبل الأرشفة`;
  return `${head}: كلها فيها محافظ — انقل المحافظ إلى مجلس واحد قبل الأرشفة`;
}

/* v6.65: أزرار الإصلاح لكل ملاحظة في تبويب «البيانات» (للمالك). finding: { type, kind, id }
   type: duplicate | spaced | latin | empty | orphan. الإصلاح يمر بالمسارات القائمة:
   «ادمج» ← منتقي دمج المجلس، «أرشف» ← أثر الإجراء، «انقل» ← تعديل العمل (الأب)، «صحّح» ← تعديل الاسم. */
export const FIX_LABEL = { merge: 'ادمج', archive: 'أرشف', move: 'انقل', edit: 'صحّح الاسم' };
export function fixesFor(finding = {}) {
  const f = finding || {};
  const mk = (id) => ({ id, label: FIX_LABEL[id], kind: f.kind, target: f.id });
  switch (f.type) {
    case 'duplicate': return f.kind === 'council' ? [mk('merge')] : [];
    case 'empty':     return f.kind === 'council' ? [mk('archive'), mk('merge')] : [mk('archive')];
    case 'spaced':
    case 'latin':     return f.kind === 'council' ? [mk('edit'), mk('merge')] : [mk('edit')];
    case 'orphan':    return [mk('move'), mk('archive')];
    default:          return [];
  }
}
