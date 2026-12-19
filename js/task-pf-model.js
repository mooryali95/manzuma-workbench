/**
 * task-pf-model.js  (N1 «مهام الكيان ووسم المحفظة»)
 * دوال نقية: وسم المحفظة لكل مهمة، والكيان الذي تقع فيه، ونطاق شجرة الكيان.
 *
 * الوراثة من موطن المهمة (link_level/link_id):
 *   item/concept ← نوع محفظته · portfolio ← نوعه · council/org ← task.pf_kind (فارغ = تأسيس)
 *   brand ← نوع محفظته (portfolio_id) إن وُجدت وإلا تأسيس · بلا ربط/cmo ← task.pf_kind أو تأسيس.
 * المفاتيح القياسية من kind-model.js: founding (تأسيس) · growth (نمو) · vision (رؤية).
 * مختبر في tests/task-pf-model.test.mjs.
 */

import { resolvePortfolioKind, PORTFOLIO_KINDS } from './kind-model.js';
import { resolveHome } from './hierarchy-model.js';
import { effectiveRole } from './access-model.js';

export const PF_DEFAULT = 'founding';
export const PF_KINDS = ['founding', 'growth', 'vision'];
export const PF_ICON = { founding: '🏗', growth: '🌱', vision: '🔭' };
export const PF_LABEL = Object.fromEntries(PORTFOLIO_KINDS.map(k => [k.id, k.label_ar]));
/* مستويات تحمل pf_kind صريحاً (لا محفظة ترث منها) */
export const PF_OWN_LEVELS = ['org', 'council'];

const S = (v) => (v == null ? '' : String(v));
const find = (rows, id) => (id == null ? null : (rows || []).find(r => S(r.id) === S(id)) || null);
const ITEM_TABLES = ['products', 'initiatives', 'projects'];
const findItem = (f, id) => { for (const t of ITEM_TABLES) { const r = find(f[t], id); if (r) return r; } return null; };

/* المفتاح القياسي أو الافتراضي؛ النوع المخصص خارج الثلاثة يُحسب تأسيساً في الوسم */
const norm = (k) => (PF_KINDS.includes(k) ? k : PF_DEFAULT);

function portfolioKindOf(f, pid) {
  const p = find(f.portfolios, pid);
  if (!p) return null;
  const k = resolvePortfolioKind(p, { kinds: f.portfolio_kinds || [], council: find(f.councils, p.council_id) });
  return k ? norm(k) : null;
}

/* المحفظة التي ترث منها المهمة (أو null) */
export function taskPortfolioId(full, task) {
  const f = full || {};
  const lv = task?.link_level, id = task?.link_id;
  if (lv === 'portfolio') return id ?? null;
  if (lv === 'concept') return find(f.concepts, id)?.portfolio_id ?? null;
  if (lv === 'item') { const w = findItem(f, id); return w ? resolveHome(w, f).portfolioId : null; }
  if (lv === 'brand') return find(f.brands, id)?.portfolio_id ?? null;
  return null;
}

/** وسم المحفظة: 'founding' | 'growth' | 'vision' */
export function taskPfKind(full, task) {
  if (!task) return PF_DEFAULT;
  if (PF_OWN_LEVELS.includes(task.link_level) || !task.link_level || task.link_level === 'cmo') return norm(task.pf_kind);
  const pid = taskPortfolioId(full, task);
  return (pid != null && portfolioKindOf(full || {}, pid)) || PF_DEFAULT;
}

/* المجلس الذي تقع فيه المهمة (أو null) */
export function taskCouncilId(full, task) {
  const f = full || {};
  const lv = task?.link_level, id = task?.link_id;
  if (lv === 'council') return id ?? null;
  if (lv === 'org' || lv === 'cmo' || !lv) return null;
  if (lv === 'item') { const w = findItem(f, id); return w ? resolveHome(w, f).councilId : null; }
  if (lv === 'concept') { const c = find(f.concepts, id); return c ? (find(f.portfolios, c.portfolio_id)?.council_id ?? c.council_id ?? null) : null; }
  if (lv === 'portfolio') return find(f.portfolios, id)?.council_id ?? null;
  if (lv === 'brand') { const b = find(f.brands, id); return b ? (find(f.portfolios, b.portfolio_id)?.council_id ?? b.council_id ?? null) : null; }
  return null;
}

/** الكيان الذي تقع فيه المهمة: صف wb_orgs أو null */
export function taskOrgOf(full, task) {
  const f = full || {};
  if (!task) return null;
  if (task.link_level === 'org') return find(f.orgs, task.link_id);
  if (task.link_level === 'brand') {
    const b = find(f.brands, task.link_id);
    if (b?.org_id != null) return find(f.orgs, b.org_id);
  }
  const cid = taskCouncilId(f, task);
  const c = find(f.councils, cid);
  return c?.org_id != null ? find(f.orgs, c.org_id) : null;
}

/** الوسم كاملاً للعرض: { kind, icon, label, org, text } */
export function taskPfTag(full, task) {
  const kind = taskPfKind(full, task);
  const org = taskOrgOf(full, task);
  const label = PF_LABEL[kind] || '';
  return { kind, icon: PF_ICON[kind], label, org, text: org ? `${label} · ${org.name_ar || ''}` : label };
}

/**
 * هل المهمة داخل نطاق الكيان/البراند (شجرة الكيان كلها: مهامه ومهام مجالسه ومحافظه وأعماله)؟
 * scope: { orgId?, brandId? }. المهمة بلا كيان معروف خارج نطاق أي كيان.
 */
export function taskInOrgScope(full, task, { orgId = null, brandId = null } = {}) {
  if (orgId == null && brandId == null) return true;
  if (!task?.link_level || task.link_level === 'cmo') return true;   /* منظومة قيمة وبلا ربط: ظاهرة في كل نطاق */
  const f = full || {};
  if (brandId != null) {
    if (task?.link_level === 'brand') return S(task.link_id) === S(brandId);
    const b = find(f.brands, brandId);
    const bOrg = orgId ?? b?.org_id ?? null;
    if (task?.link_level === 'org') return bOrg != null && S(task.link_id) === S(bOrg);
    if (task?.link_level === 'item') { const w = findItem(f, task.link_id); if (w && S(w.brand_id) === S(brandId)) return true; }
    const cid = taskCouncilId(f, task);
    const c = find(f.councils, cid);
    return !!c && S(c.brand_id) === S(brandId);
  }
  return S(taskOrgOf(f, task)?.id) === S(orgId);
}

/** خيارات منتقي النوع: [{ value, label, icon }] */
export const pfOptions = () => PF_KINDS.map(k => ({ value: k, label: PF_LABEL[k], icon: PF_ICON[k] }));

/**
 * هل يضيف المستخدم مهمة على الكيان؟ مرآة wb_can_task_org (v6_110): المالك، أو محرر فأعلى في مجلس من مجالسه.
 * ctx: { auth, councils, acc }. auth (الخادم) أولاً؛ وبلا auth: acc (حصر الوضع المحلي mw-local-access) بالقاعدة نفسها؛
 * وبلا الاثنين (الوضع المحلي بلا حصر = مالك) مسموح.
 */
export function canTaskOrg(ctx, orgId) {
  const auth = ctx?.auth;
  const mine = (ctx?.councils || []).filter(c => S(c.org_id) === S(orgId) && !c.deleted_at);
  if (auth) return !!auth.isOwner || mine.some(c => auth.canWriteIn?.(c.id));
  const acc = ctx?.acc;
  if (!acc || acc.role === 'owner') return true;
  const orgOf = (cid) => (ctx.councils || []).find(c => S(c.id) === S(cid))?.org_id ?? null;
  return mine.some(c => ['owner', 'editor'].includes(effectiveRole(acc.role, acc.rows || [], c.id, !!acc.all_councils, orgOf)));
}

/* الترحيل v6_110 مطبَّق؟ (واجهة Store مجمّدة فلا getter جديد) */
export const orgTasksOn = (store) => !!store?.tasksEnabled && !!store?.full?.features?.orgTasks;
/* سياق الصلاحية من المتجر: auth الخادم، وإلا حصر الوضع المحلي (mw-local-access) إن وُجد */
export function taskOrgCtx(store) {
  let acc = null;
  if (!store?.auth) { try { acc = JSON.parse(globalThis.localStorage?.getItem('mw-local-access') || 'null'); } catch { acc = null; } }
  return { auth: store?.auth || null, councils: store?.full?.councils || [], acc };
}

/* مهمة الكيان تحت نطاق مجالس (ids؛ [] = الكل): تظهر إن كان كيانها كيانَ أحد المجالس المحصورة */
export function orgTaskInCouncils(full, task, ids = []) {
  if (!ids.length) return true;
  return ids.some(cid => S((full?.councils || []).find(c => S(c.id) === S(cid))?.org_id) === S(task?.link_id) && task?.link_id != null);
}
