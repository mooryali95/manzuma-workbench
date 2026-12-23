/**
 * components/board-context.js
 * سياق الرسمة الواحد لصفحة «الكيانات» وصفحة الكيان: lensContext واحد بخياراته كاملة، وأعمال المستوى المعدودة (worksAtLevel)،
 * وعدد القرارات لكل مجلس بتعريف kpi-model. تشترك فيه القوائم الثلاث فلا يُحسب رقم مرتين.
 */
import { lensContext } from '../lenses-model.js';
import { verdictOf, worksAtLevel } from '../health-model.js';
import { isPendingDecision } from '../kpi-model.js';
import { resolveHome } from '../hierarchy-model.js';
import { applyLevel, brandWorks } from '../level-model.js';
import { buildCouncilCards, councilLink } from '../council-card-model.js';
import { incomingCouncilCounts, linksOn } from '../links-model.js';
import { seatsOn } from '../seats-model.js';
import { reqsOn } from '../reqs-model.js';
import { isOwnerOf } from './entity-groups.js';
import { viewAccess } from './cockpit.js';
import { seesPortfolios } from '../visible-works.js';
import { riyadhToday } from '../dates.js';
import { councilTypes, councilTypeLabel } from '../kind-model.js';

const S = (v) => (v == null ? '' : String(v));

/* المالك فعلاً: لقطة دون اتصال ليست مالكاً، والوضع المحلي بمرآته */
export const ownerHere = (store) => (store.auth ? isOwnerOf(store) : store.adapter?.localIsOwner?.() !== false);
/* المستخدم المحصور بمجالس بعينها: لا يرى إلا كياناتها */
const limited = (store) => !!store.auth && !store.auth.isOwner && !!store.auth.councilRows?.length;

/* الكيانات الممنوحة له بالاسم (wb_org_access)، ولو بلا مجلس بعد */
const grantedOrgs = (store) => new Set((store.auth?.councilRows || []).filter(r => r.org_id != null).map(r => S(r.org_id)));

/* هل يُذكر هذا الكيان لهذا المستخدم؟ المحصور ومن بلا «المحافظ» و«الهيكل»: كيان مُنح له، أو له مجلس يراه، وحده.
   والمؤرشف كذلك (صفحته تقول إنه مؤرشف)، فالمجالس من البيانات لا من قائمة الحية */
export function visibleOrg(store, orgId, access = viewAccess(store)) {
  if (!store.orgById?.(orgId) || store.orgById(orgId).deleted_at) return false;
  return !(limited(store) || (!seesPortfolios(access) && access.canSee('tree') === false))
    || grantedOrgs(store).has(S(orgId)) || (store.full?.councils || store.councils || []).some(c => !c.deleted_at && !c._virtual && S(c.org_id) === S(orgId));
}

/**
 * boardContext(store, { level, councils, whole }) →
 *  { ctx, level, councils, works, seePf, seeTree, isOwner, today, linkedBy, pendingOf }
 *  councils: مجالس الصفحة (الافتراضي مجالس المستوى)؛ whole: كل المجالس على مستوى البراند (المقاعد والمتطلبات للمجلس كله).
 */
export function boardContext(store, { level = { orgId: null, brandId: null }, councils = null, whole = false, access = viewAccess(store) } = {}) {
  const full = store.full || {}, today = riyadhToday();
  const seePf = seesPortfolios(access), seeTree = access.canSee('tree') !== false;
  const visible = (store.councils || []).filter(c => !c._virtual);
  const L = whole ? null : applyLevel(full, level);
  const list = councils ? councils.filter(c => !c._virtual) : L ? visible.filter(c => L.has(c.id)) : visible;
  const ids = new Set(list.map(c => S(c.id)));
  /* مجالس بعينها (f_c): أعمالها وحدها؛ وإلا أعمال المستوى كلها، ومنها ما لا مجلس له */
  const works = seePf ? worksAtLevel(store, level, access).filter(w => !councils || ids.has(S(resolveHome(w, full).councilId))) : [];
  const ctx = lensContext(full, {
    today, councils: list, restricted: !level.orgId && (limited(store) || (!!level.brandId && !whole) || (!seePf && !seeTree)),
    granted: limited(store) && !level.brandId ? grantedOrgs(store) : null, orgs: store.orgsEnabled ? store.orgs : [], org: level.orgId || '', councilKinds: councilTypes(store.councilKinds), portfolioKinds: store.portfolioKinds,
    healthOf: (r) => verdictOf(store, r, today), statusOf: (r, t) => store.life?.status?.(t, r) || 'active',
    works, within: brandWorks(full, level)
  });
  const pend = new Map();
  for (const w of works) if (isPendingDecision(w)) { const c = S(resolveHome(w, full).councilId); pend.set(c, (pend.get(c) || 0) + 1); }
  return { ctx, level, councils: list, works, seePf, seeTree, isOwner: ownerHere(store), today,
    linkedBy: seePf && linksOn(store) ? incomingCouncilCounts(full) : new Map(), pendingOf: (cid) => pend.get(S(cid)) || 0 };
}

/* بطاقات المجالس من السياق نفسه: الأقل اكتمالاً أولاً، والقرارات بتعريف رأس الصفحة */
export function contextCards(store, B, opts = {}) {
  const cm = buildCouncilCards(store.full, { councils: B.councils, today: B.today, seatsOn: seatsOn(store), reqsOn: reqsOn(store),
    pendingOf: B.pendingOf, group: 'type', other: true, sort: 'incomplete', ...opts });
  for (const c of cm.all) c.hrefs = { ...c.hrefs, open: councilLink(store.full, c.id, B.level), ...Object.fromEntries(['seats', 'reqs', 'works'].map(s => [s, councilLink(store.full, c.id, B.level, s)])) };
  for (const c of cm.all) if (c.kind) c.kind = { ...c.kind, label: councilTypeLabel(c.kind.id, c.kind.label) };
  for (const g of cm.groups) g.name = councilTypeLabel(g.key, g.name);
  return cm;
}
