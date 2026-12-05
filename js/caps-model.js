/**
 * caps-model.js  (v6.79 · مركز الصلاحيات، المرحلة 1: الظل)
 * مرآة نقية لـ wb_has_cap_for وwb_caps_backfill في supabase/migrations/v6_79_caps_shadow.sql.
 * لا تستعملها الواجهة بعد؛ الدوال القائمة (wb_can_write وwb_can_see_council وwb_has_finance) هي الحَكَم.
 *
 * القواعد:
 *  - الحساب غير الموجود أو pending: لا شيء. المالك: كل شيء.
 *  - السلسلة: project → council → org → platform، وportfolio → council → org → platform (الكيان المحذوف يسقط).
 *  - منحة سارية: expires_at فارغ أو بعد الآن.
 *  - المنع يغلب: deny لقدرة على أي عقدة في السلسلة يلغيها، ويسري نزولاً لا صعوداً.
 *  - كل قدرة غير read تشترط read على النطاق نفسه (لا مالية ولا كتابة على ما لا يُرى).
 *  - المالية لا تدخل أي حزمة عدا owner وfinance_viewer: مدير المشروع لا يرى المبالغ دون منحة صريحة.
 */

export const CAPS = ['read', 'propose', 'write', 'delete', 'structure', 'decide',
  'finance.read', 'finance.link', 'assign', 'grant', 'admin.data'];

/* قدرات لا تُمنح منحةً مفردة (للمالك وحده الآن؛ تطابق wb_grants_owner_caps_chk) */
export const OWNER_ONLY_CAPS = ['grant', 'admin.data'];

export const SCOPES = ['platform', 'org', 'council', 'portfolio', 'project'];

/* حزم الأدوار (تطابق الصفوف المزروعة في wb_roles) */
export const ROLE_CAPS = {
  owner:          CAPS.slice(),
  admin:          ['read', 'propose', 'write', 'delete', 'structure', 'decide', 'assign'],
  editor:         ['read', 'propose', 'write', 'delete', 'decide'],
  pm:             ['read', 'propose', 'write', 'assign'],
  finance_viewer: ['read', 'finance.read'],
  contributor:    ['read', 'propose'],
  viewer:         ['read']
};

/* ترتيب أدوار التوافق (wb_role_rank) */
export const RANK = { pending: 0, viewer: 1, contributor: 2, editor: 3, owner: 4 };
const minRole = (a, b) => (RANK[a] ?? 0) < (RANK[b] ?? 0) ? a : b;

export const isActive = (g, now = Date.now()) => !g.expires_at || new Date(g.expires_at).getTime() > now;

/* الكيان المحذوف يسقط من السلسلة (كما تتجاهل الدوال القائمة منح الكيان المحذوف) */
export function scopeChain(scopeType, scopeId, world = {}) {
  const { itemCouncil = {}, portfolioCouncil = {}, councilOrg = {}, deletedOrgs = [] } = world;
  const out = [];
  let council = null, org = null;
  if (scopeType === 'project') { out.push(['project', scopeId]); council = itemCouncil[scopeId] ?? null; }
  else if (scopeType === 'portfolio') { out.push(['portfolio', scopeId]); council = portfolioCouncil[scopeId] ?? null; }
  else if (scopeType === 'council') council = scopeId;
  else if (scopeType === 'org') org = scopeId;
  if (council != null) { out.push(['council', council]); org = councilOrg[council] ?? null; }
  if (org != null && !deletedOrgs.includes(org)) out.push(['org', org]);
  out.push(['platform', null]);
  return out;
}

const grantCaps = (g) => g.cap ? (OWNER_ONLY_CAPS.includes(g.cap) ? [] : [g.cap])
  : (g.role === 'owner' ? [] : (ROLE_CAPS[g.role] || []));

function rawHas(grants, chain, cap, now) {
  const on = (g) => chain.some(([t, id]) => t === g.scope_type && (t === 'platform' || id === g.scope_id));
  const live = grants.filter(g => on(g) && isActive(g, now) && grantCaps(g).includes(cap));
  if (live.some(g => g.effect === 'deny')) return false;
  return live.some(g => g.effect !== 'deny');
}

/* user: { role, ... } من wb_user_roles؛ grants: صفوف wb_grants لهذا المستخدم */
export function hasCap(user, grants, scopeType, scopeId, cap, world = {}, now = Date.now()) {
  if (!user || !user.role || user.role === 'pending') return false;
  if (!CAPS.includes(cap) || !SCOPES.includes(scopeType)) return false;
  if (user.role === 'owner') return true;
  const chain = scopeChain(scopeType, scopeId, world);
  if (!rawHas(grants || [], chain, cap, now)) return false;
  return cap === 'read' || rawHas(grants || [], chain, 'read', now);
}

/* «لماذا؟»: المنح التي أسهمت في النتيجة (للشارح لاحقاً) */
export function explainCap(user, grants, scopeType, scopeId, cap, world = {}, now = Date.now()) {
  const chain = scopeChain(scopeType, scopeId, world);
  const on = (g) => chain.some(([t, id]) => t === g.scope_type && (t === 'platform' || id === g.scope_id));
  const rel = (grants || []).filter(g => on(g) && grantCaps(g).includes(cap));
  return {
    allowed: hasCap(user, grants, scopeType, scopeId, cap, world, now),
    owner: user?.role === 'owner',
    allows: rel.filter(g => g.effect !== 'deny' && isActive(g, now)),
    denies: rel.filter(g => g.effect === 'deny' && isActive(g, now)),
    expired: rel.filter(g => !isActive(g, now))
  };
}

/**
 * اشتقاق المنح من النموذج القديم (مرآة wb_caps_backfill).
 * user: { role, all_councils, can_finance }؛ councilRows: [{council_id, role}]؛ orgRows: [{org_id, role}]
 * world.councilOrg: {council: org}؛ world.deletedOrgs.
 * يعيد { grants, conflicts }؛ التعارض: مجلس أوسع من كيانه حين يمنع الكيان ما تحت المنصة.
 */
export function deriveGrants(user, councilRows = [], orgRows = [], world = {}) {
  const grants = [], conflicts = [];
  const g = user?.role;
  if (!g || g === 'pending' || g === 'owner') return { grants, conflicts };
  const { councilOrg = {}, deletedOrgs = [] } = world;
  const diff = (wide, narrow) => ROLE_CAPS[wide].filter(c => !ROLE_CAPS[narrow].includes(c));
  const add = (scope_type, scope_id, o) => grants.push({ scope_type, scope_id, effect: 'allow', role: null, cap: null, ...o });

  if (user.all_councils) add('platform', null, { role: g });
  if (user.can_finance) add('platform', null, { cap: 'finance.read' });

  const orgRole = {};
  for (const o of orgRows) {
    if (deletedOrgs.includes(o.org_id)) continue;
    const r = minRole(g, o.role || g);
    orgRole[o.org_id] = r;
    add('org', o.org_id, { role: r });
    if (user.all_councils && RANK[r] < RANK[g])
      for (const cap of diff(g, r)) add('org', o.org_id, { cap, effect: 'deny' });
  }
  for (const a of councilRows) {
    const r = minRole(g, a.role || g);
    add('council', a.council_id, { role: r });
    const org = councilOrg[a.council_id];
    const fromOrg = org != null ? orgRole[org] : undefined;
    const inherited = fromOrg ?? (user.all_councils ? g : null);
    if (inherited && RANK[inherited] > RANK[r])
      for (const cap of diff(inherited, r)) add('council', a.council_id, { cap, effect: 'deny' });
    if (fromOrg && user.all_councils && RANK[fromOrg] < RANK[g] && RANK[r] > RANK[fromOrg])
      conflicts.push({ council_id: a.council_id, org_id: org, council_role: r, org_role: fromOrg });
  }
  return { grants, conflicts };
}

/* الدور الفعلي في مجلس بالنموذج القديم (مرآة wb_council_role_for) — مرجع اختبار التكافؤ */
export function legacyCouncilRole(user, councilRows = [], orgRows = [], councilId, world = {}) {
  const g = user?.role;
  if (!g || g === 'pending') return null;
  if (g === 'owner') return 'owner';
  const { councilOrg = {}, deletedOrgs = [] } = world;
  const a = councilRows.find(x => x.council_id === councilId);
  let r;
  if (a) r = a.role || g;
  else {
    const o = orgRows.find(x => x.org_id === councilOrg[councilId] && !deletedOrgs.includes(x.org_id));
    if (o) r = o.role || g;
    else return user.all_councils ? g : null;
  }
  return minRole(g, r);
}
