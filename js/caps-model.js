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
  'finance.read', 'finance.link', 'assign', 'grant', 'admin.data',
  /* v6.85 (اللقطات وخطوط الأساس، م1): تطابق بذرة wb_roles وقيد wb_grants_cap_check في v6_85_snap_core.sql */
  'snapshot.read', 'snapshot.capture', 'snapshot.export', 'snapshot.schedule', 'baseline.propose', 'baseline.approve'];

/* قدرات لا تُمنح منحةً مفردة (للمالك وحده الآن؛ تطابق wb_grants_owner_caps_chk) */
export const OWNER_ONLY_CAPS = ['grant', 'admin.data'];

export const SCOPES = ['platform', 'org', 'council', 'portfolio', 'project'];

/* حزم الأدوار (تطابق الصفوف المزروعة في wb_roles) */
export const ROLE_CAPS = {
  owner:          CAPS.slice(),
  admin:          ['read', 'propose', 'write', 'delete', 'structure', 'decide', 'assign', 'snapshot.read', 'snapshot.capture', 'snapshot.export', 'baseline.propose'],
  editor:         ['read', 'propose', 'write', 'delete', 'decide', 'snapshot.read', 'snapshot.capture', 'snapshot.export', 'baseline.propose'],
  pm:             ['read', 'propose', 'write', 'assign', 'snapshot.read', 'snapshot.capture', 'baseline.propose'],
  finance_viewer: ['read', 'finance.read', 'snapshot.read'],
  contributor:    ['read', 'propose', 'snapshot.read'],
  viewer:         ['read', 'snapshot.read']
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

/* ═══ v6.80 · المرحلة 4 (الظل): المصفوفة والشارح والمعاينة. مرآة wb_explain_cap وwb_grants_preview وwb_grant_set
   في supabase/migrations/v6_80_caps_explain.sql. المنح لا تتحكم في الوصول بعد. ═══ */

export const CAP_LABEL = {
  read: 'القراءة', propose: 'الاقتراح', write: 'الكتابة', delete: 'الحذف', structure: 'الهيكلة', decide: 'القرار',
  'finance.read': 'الاطلاع المالي', 'finance.link': 'الربط المالي', assign: 'الإسناد', grant: 'منح الصلاحيات', 'admin.data': 'إدارة البيانات',
  'snapshot.read': 'قراءة اللقطات', 'snapshot.capture': 'التقاط اللقطات', 'snapshot.export': 'تصدير اللقطات',
  'snapshot.schedule': 'جدولة اللقطات', 'baseline.propose': 'اقتراح خط أساس', 'baseline.approve': 'اعتماد خط أساس'
};
export const ROLE_LABEL = { owner: 'مالك', admin: 'مسؤول', editor: 'محرر', pm: 'مدير مشروع (PM)',
  finance_viewer: 'مطّلع مالي', contributor: 'مقترِح', viewer: 'مشاهد' };
/* الاختصار في الخلية (المفهوم §5.1) */
export const ROLE_SHORT = { owner: 'م', admin: 'مس', editor: 'ح', pm: 'PM', finance_viewer: '$', contributor: 'مق', viewer: 'ش' };
/* الأدوار القابلة للمنح (wb_roles.grantable) */
export const GRANTABLE_ROLES = ['admin', 'editor', 'pm', 'contributor', 'viewer', 'finance_viewer'];
export const SINGLE_CAPS = CAPS.filter(c => !OWNER_ONLY_CAPS.includes(c));
export const SCOPE_LABEL = { platform: 'المنصة', org: 'الكيان', council: 'المجلس', portfolio: 'المحفظة', project: 'العمل' };
export const OP_LABEL = { grant: 'منح', change: 'تعديل', revoke: 'سحب' };
export const DECISION_LABEL = {
  owner: 'المالك يملك كل القدرات', pending: 'الحساب بانتظار التفعيل', allowed: 'مسموح',
  denied: 'ممنوع صراحة على السلسلة', 'no-read': 'القدرة ممنوحة لكن القراءة غير ممنوحة على النطاق', 'no-grant': 'لا منحة تغطيها'
};

const sameNode = (g, t, id) => g.scope_type === t && (t === 'platform' || String(g.scope_id) === String(id));
const byId = (a, b) => String(a.id ?? '').localeCompare(String(b.id ?? ''), 'en', { numeric: true });

/**
 * explainRows: صفوف سلسلة القرار كما تعيدها wb_explain_cap.
 *  لكل منحة على عقدة في السلسلة تغطي القدرة أو القراءة: depth (0 = النطاق نفسه)، النطاق، المنحة، active، covers.
 *  ثم صف القرار: depth = -1، scope_type = 'decision'، scope_id = الرمز، effect = allow|deny.
 */
export function explainRows(user, grants, scopeType, scopeId, cap, world = {}, now = Date.now()) {
  const chain = scopeChain(scopeType, scopeId, world);
  const rows = [];
  chain.forEach(([t, id], depth) => {
    for (const g of (grants || []).filter(x => sameNode(x, t, id)).sort(byId)) {
      const cs = grantCaps(g), c = cs.includes(cap), r = cs.includes('read');
      if (!c && !r) continue;
      rows.push({ depth, scope_type: t, scope_id: id, grant_id: g.id ?? null, role: g.role || null, cap: g.cap || null,
        effect: g.effect || 'allow', expires_at: g.expires_at || null, reason: g.reason || null,
        granted_by: g.granted_by || null, created_at: g.created_at || null,
        active: isActive(g, now), covers: c && r ? 'both' : c ? 'cap' : 'read' });
    }
  });
  const code = decisionCode(user, rows, cap);
  const allowed = code === 'owner' || code === 'allowed';
  rows.push({ depth: -1, scope_type: 'decision', scope_id: code, grant_id: null, role: user?.role || null, cap,
    effect: allowed ? 'allow' : 'deny', expires_at: null, reason: code, granted_by: null, created_at: null, active: allowed, covers: null });
  return rows;
}

/* رمز القرار من الصفوف (يطابق hasCap؛ مختبر بالتكافؤ) */
export function decisionCode(user, rows, cap) {
  const g = user?.role;
  if (!g || g === 'pending') return 'pending';
  if (g === 'owner') return 'owner';
  if (!CAPS.includes(cap)) return 'no-grant';
  const live = (rows || []).filter(r => r.depth >= 0 && r.active);
  const covers = (r, c) => r.covers === 'both' || r.covers === (c === 'read' ? 'read' : 'cap') || (c === 'read' && cap === 'read');
  const has = (c) => live.some(r => r.effect !== 'deny' && covers(r, c));
  const denied = (c) => live.some(r => r.effect === 'deny' && covers(r, c));
  if (denied(cap) || denied('read')) return 'denied';
  if (!has(cap)) return 'no-grant';
  if (cap !== 'read' && !has('read')) return 'no-read';
  return 'allowed';
}

/* القدرات الفعلية على نطاق */
export const effectiveCaps = (user, grants, scopeType, scopeId, world = {}, now = Date.now()) =>
  CAPS.filter(c => hasCap(user, grants, scopeType, scopeId, c, world, now));

/* أقرب دور لمجموعة قدرات (للاختصار): أوسع حزمة محتواة، و$ إن زادت المالية عليها */
export function roleFor(caps) {
  const set = new Set(caps);
  if (CAPS.every(c => set.has(c))) return { role: 'owner', finance: false };
  const best = GRANTABLE_ROLES.filter(r => ROLE_CAPS[r].every(c => set.has(c)))
    .sort((a, b) => ROLE_CAPS[b].length - ROLE_CAPS[a].length)[0] || null;
  return { role: best, finance: set.has('finance.read') && !(best && ROLE_CAPS[best].includes('finance.read')) };
}

/**
 * cellState: حالة خلية المصفوفة (المستخدم × النطاق).
 *  kind: owner | explicit (منحة allow مباشرة على النطاق) | inherited (من أعلى) | denied (منع على القراءة) | none
 *  temp: كل منح القراءة الفعّالة مؤقتة (expires أقربها)؛ limited: منع جزئي لقدرة ما على السلسلة.
 */
export function cellState(user, grants, scopeType, scopeId, world = {}, now = Date.now()) {
  const none = { kind: 'none', caps: [], role: null, finance: false, short: '', temp: false, expires: null, limited: false };
  if (!user || !user.role || user.role === 'pending') return none;
  if (user.role === 'owner') return { ...none, kind: 'owner', caps: CAPS.slice(), role: 'owner', short: ROLE_SHORT.owner };
  const rows = explainRows(user, grants, scopeType, scopeId, 'read', world, now).filter(r => r.depth >= 0 && r.active);
  const caps = effectiveCaps(user, grants, scopeType, scopeId, world, now);
  const chain = scopeChain(scopeType, scopeId, world);
  const onChain = (grants || []).filter(g => isActive(g, now) && chain.some(([t, id]) => sameNode(g, t, id)));
  if (!caps.includes('read')) return { ...none, kind: rows.some(r => r.effect === 'deny') ? 'denied' : 'none' };
  const allows = rows.filter(r => r.effect !== 'deny');
  const explicit = onChain.some(g => g.effect !== 'deny' && sameNode(g, scopeType, scopeId));
  const temp = allows.length > 0 && allows.every(r => r.expires_at);
  const { role, finance } = roleFor(caps);
  return { kind: explicit ? 'explicit' : 'inherited', caps, role, finance,
    short: (role ? ROLE_SHORT[role] : '·') + (finance ? ' $' : ''),
    temp, expires: temp ? allows.map(r => r.expires_at).sort()[0] : null,
    limited: onChain.some(g => g.effect === 'deny') };
}

/**
 * validateChange: يطابق تحقق wb_grant_apply (الرسائل نفسها).
 *  change: { op: grant|change|revoke, id?, user_id, scope_type, scope_id, role|cap, effect, expires_at, reason }
 *  ctx: { users: [{user_id, role}], grants }
 */
export function validateChange(ch, ctx = {}, now = Date.now()) {
  if (!ch || !['grant', 'change', 'revoke'].includes(ch.op)) return 'عملية غير معروفة';
  if (!String(ch.reason || '').trim()) return 'السبب مطلوب';
  const cur = ch.op === 'grant' ? null : (ctx.grants || []).find(g => String(g.id) === String(ch.id));
  if (ch.op !== 'grant' && !cur) return 'المنحة غير موجودة';
  if (ch.op === 'revoke') return null;
  const m = { ...(cur || {}), ...ch };
  let role = m.role || null, cap = m.cap || null;
  if (ch.op === 'change') { if (ch.role) cap = null; if (ch.cap) role = null; }
  const u = (ctx.users || []).find(x => String(x.user_id) === String(cur ? cur.user_id : ch.user_id));
  if (!u) return 'المستخدم غير موجود';
  if (u.role === 'owner') return 'المالك يملك كل القدرات؛ لا منحة له';
  if (!SCOPES.includes(m.scope_type)) return 'نطاق غير معروف';
  if ((m.scope_type === 'platform') !== (m.scope_id == null || m.scope_id === '')) return 'النطاق غير مكتمل';
  if (!!role === !!cap) return 'اختر دوراً أو قدرة واحدة';
  if (role === 'owner' || OWNER_ONLY_CAPS.includes(cap)) return 'منح الصلاحيات وإدارة البيانات للمالك وحده';
  if (role && !GRANTABLE_ROLES.includes(role)) return 'دور غير معروف';
  if (cap && !CAPS.includes(cap)) return 'قدرة غير معروفة';
  if (!['allow', 'deny'].includes(m.effect || 'allow')) return 'أثر غير معروف';
  if (m.expires_at && !(new Date(m.expires_at).getTime() > now)) return 'تاريخ الانتهاء يجب أن يكون في المستقبل';
  return null;
}

/* تطبيق التغييرات على نسخة من المنح (دون كتابة) */
export function applyChanges(grants, changes) {
  let out = (grants || []).map(g => ({ ...g }));
  (changes || []).forEach((ch, i) => {
    if (ch.op === 'grant') out.push({ id: ch.id ?? `new:${i}`, user_id: ch.user_id, scope_type: ch.scope_type,
      scope_id: ch.scope_type === 'platform' ? null : ch.scope_id, role: ch.role || null, cap: ch.role ? null : (ch.cap || null),
      effect: ch.effect || 'allow', expires_at: ch.expires_at || null, reason: ch.reason || null, source: 'manual' });
    else if (ch.op === 'revoke') out = out.filter(g => String(g.id) !== String(ch.id));
    else if (ch.op === 'change') out = out.map(g => String(g.id) !== String(ch.id) ? g : {
      ...g, ...(ch.role ? { role: ch.role, cap: null } : {}), ...(ch.cap ? { cap: ch.cap, role: null } : {}),
      ...(ch.effect ? { effect: ch.effect } : {}), ...('expires_at' in ch ? { expires_at: ch.expires_at || null } : {}),
      ...(ch.reason ? { reason: ch.reason } : {}) });
  });
  return out;
}

/* النطاق وما تحته (مرآة wb_scope_descend): الكيان ← مجالسه ← محافظها؛ المنصة ← الكل */
export function descendants(scopeType, scopeId, world = {}) {
  const { councilOrg = {}, portfolioCouncil = {}, deletedOrgs = [] } = world;
  const councils = [...new Set([...(world.councils || []), ...Object.keys(councilOrg)])];
  const orgs = [...new Set([...(world.orgs || []), ...Object.values(councilOrg).filter(Boolean)])].filter(o => !deletedOrgs.includes(o));
  const pfOf = (cs) => Object.keys(portfolioCouncil).filter(p => cs.includes(String(portfolioCouncil[p])));
  const out = [[scopeType, scopeType === 'platform' ? null : scopeId]];
  if (scopeType === 'platform') {
    orgs.forEach(o => out.push(['org', o]));
    councils.forEach(c => out.push(['council', c]));
    pfOf(councils).forEach(p => out.push(['portfolio', p]));
  } else if (scopeType === 'org') {
    const cs = councils.filter(c => String(councilOrg[c]) === String(scopeId));
    cs.forEach(c => out.push(['council', c]));
    pfOf(cs).forEach(p => out.push(['portfolio', p]));
  } else if (scopeType === 'council') pfOf([String(scopeId)]).forEach(p => out.push(['portfolio', p]));
  return out;
}

/**
 * previewChanges: مرآة wb_grants_preview — صفوف (user_id, scope_type, scope_id, cap, before, after) لما يتغيّر فقط،
 * على نطاق كل تغيير وما تحته، لكل القدرات. لا يكتب شيئاً.
 */
export function previewChanges(users, grants, changes, world = {}, now = Date.now()) {
  const idx = new Map((grants || []).map(g => [String(g.id), g]));
  const targets = new Map();
  for (const ch of changes || []) {
    const g = ch.op === 'grant' ? ch : idx.get(String(ch.id));
    if (!g) continue;
    for (const [t, id] of descendants(g.scope_type, g.scope_id, world)) targets.set(`${g.user_id}|${t}|${id ?? ''}`, [g.user_id, t, id]);
  }
  const after = applyChanges(grants, changes);
  const userOf = (uid) => (users || []).find(u => String(u.user_id) === String(uid)) || null;
  const mine = (list, uid) => list.filter(g => String(g.user_id) === String(uid));
  const rows = [];
  for (const [uid, t, id] of targets.values()) {
    const u = userOf(uid);
    for (const cap of CAPS) {
      const b = hasCap(u, mine(grants || [], uid), t, id, cap, world, now);
      const a = hasCap(u, mine(after, uid), t, id, cap, world, now);
      if (a !== b) rows.push({ user_id: uid, scope_type: t, scope_id: id, cap, before: b, after: a });
    }
  }
  return rows;
}

/* تجميع صفوف المعاينة للعرض: لكل (مستخدم × نطاق) ما يُكتسب وما يُفقد، وملخص */
export function groupPreview(rows) {
  const by = new Map();
  for (const r of rows || []) {
    const k = `${r.user_id}|${r.scope_type}|${r.scope_id ?? ''}`;
    if (!by.has(k)) by.set(k, { user_id: r.user_id, scope_type: r.scope_type, scope_id: r.scope_id ?? null, gained: [], lost: [] });
    (r.after ? by.get(k).gained : by.get(k).lost).push(r.cap);
  }
  const groups = [...by.values()];
  const n = (pred) => groups.filter(pred).length;
  return { groups, summary: { scopes: groups.length, gainRead: n(g => g.gained.includes('read')), loseRead: n(g => g.lost.includes('read')),
    gainFinance: n(g => g.gained.includes('finance.read')), loseWrite: n(g => g.lost.includes('write')), empty: !groups.length } };
}

/* التغيير العكسي للتراجع: المنحة الجديدة تُسحب، والمسحوبة تعود، والمعدّلة ترجع لقيمها */
export function inverseChange(ch, before, newId) {
  const reason = `تراجع: ${ch.reason || ''}`.trim();
  if (ch.op === 'grant') return { op: 'revoke', id: newId, reason };
  if (ch.op === 'revoke') return { op: 'grant', user_id: before.user_id, scope_type: before.scope_type, scope_id: before.scope_id,
    role: before.role || null, cap: before.cap || null, effect: before.effect || 'allow', expires_at: before.expires_at || null, reason };
  return { op: 'change', id: ch.id, ...(before.role ? { role: before.role } : { cap: before.cap }), effect: before.effect || 'allow',
    expires_at: before.expires_at || null, reason };
}

/* أعمدة المصفوفة: الكيان ← المجالس ← المحافظ؛ المجالس بلا كيان بعدها */
export function matrixColumns(state = {}) {
  const live = (a) => (a || []).filter(x => x && !x.deleted_at && x.is_active !== false);
  const nm = (x) => x.name_ar || x.name || String(x.id);
  const orgs = live(state.orgs), councils = live(state.councils), pfs = live(state.portfolios);
  const cols = [];
  const pushCouncil = (c, parent) => {
    cols.push({ type: 'council', id: String(c.id), name: nm(c), depth: parent ? 1 : 0, parent });
    pfs.filter(p => String(p.council_id) === String(c.id))
      .forEach(p => cols.push({ type: 'portfolio', id: String(p.id), name: nm(p), depth: parent ? 2 : 1, parent: String(c.id) }));
  };
  for (const o of orgs) {
    cols.push({ type: 'org', id: String(o.id), name: nm(o), depth: 0, parent: null });
    councils.filter(c => String(c.org_id ?? '') === String(o.id)).forEach(c => pushCouncil(c, String(o.id)));
  }
  const orgIds = new Set(orgs.map(o => String(o.id)));
  councils.filter(c => !orgIds.has(String(c.org_id ?? ''))).forEach(c => pushCouncil(c, null));
  return cols;
}
export function worldFrom(state = {}) {
  const councilOrg = {}, portfolioCouncil = {};
  for (const c of state.councils || []) councilOrg[String(c.id)] = c.org_id != null ? String(c.org_id) : null;
  for (const p of state.portfolios || []) if (p.council_id != null) portfolioCouncil[String(p.id)] = String(p.council_id);
  return { councilOrg, portfolioCouncil, orgs: (state.orgs || []).filter(o => !o.deleted_at).map(o => String(o.id)),
    councils: (state.councils || []).map(c => String(c.id)), deletedOrgs: (state.orgs || []).filter(o => o.deleted_at).map(o => String(o.id)) };
}

/* سجل المنح للعرض: ما مُنح (دور أو قدرة) من after أو before، والسبب من عمود السجل أولاً */
export function logRows(log = []) {
  return (log || []).map(l => {
    const g = l.after || l.before || {};
    return { id: l.id, at: l.at, actor: l.actor || null, user_id: l.user_id, op: l.op, op_label: OP_LABEL[l.op] || l.op,
      scope_type: l.scope_type, scope_id: l.scope_id ?? null,
      what: 'caps_enforce' in g ? (g.caps_enforce ? 'تفعيل مركز الصلاحيات' : 'إيقاف مركز الصلاحيات')
        : g.role ? (ROLE_LABEL[g.role] || g.role) : g.cap ? (CAP_LABEL[g.cap] || g.cap) : '—',
      effect: g.effect || 'allow', expires_at: g.expires_at || null, reason: l.reason || g.reason || '' };
  }).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/* ═══ v6.83 · المرحلة 2: مفتاح التحويل. مرآة الأغلفة وwb_caps_switch_preview في
   supabase/migrations/v6_83_caps_switch.sql. ═══ */
export const SWITCH_KEY = 'caps_enforce';
export const SWITCH_CAPS = ['read', 'write', 'finance.read'];

/* قيمة المفتاح من wb_settings (jsonb true/false أو نص) — أي شيء غير true صريح = مطفأ */
export const switchOn = (v) => v === true || v === 'true';

/* حكم الغلاف: المالك أولاً دائماً، ثم المنح إن كان المفتاح مشغّلاً، وإلا القديم حرفياً */
export function switchedAccess({ isOwner = false, enforce = false, legacy = false, caps = false } = {}) {
  if (isOwner) return true;
  return switchOn(enforce) ? !!caps : !!legacy;
}

/* القديم لقدرة على مجلس (مرآة wb_can_see_council_for · wb_council_role_for · wb_has_finance_for) */
export function legacyCan(user, councilRows = [], orgRows = [], councilId, cap, world = {}) {
  const role = legacyCouncilRole(user, councilRows, orgRows, councilId, world);
  if (cap === 'read') return role != null;
  if (cap === 'finance.read') return role != null && (role === 'owner' || !!user?.can_finance);
  if (cap === 'propose') return ['owner', 'editor', 'contributor'].includes(role);
  return ['owner', 'editor'].includes(role);
}

/* «أي نطاق» للدوال العامة (wb_has_cap_any_for): يكفي فحص نطاقات منح المستخدم */
export function hasCapAny(user, grants, cap, world = {}, now = Date.now()) {
  if (user?.role === 'owner') return true;
  const mine = (grants || []).filter(g => String(g.user_id) === String(user?.user_id) && isActive(g, now));
  return mine.some(g => hasCap(user, mine, g.scope_type, g.scope_type === 'platform' ? null : g.scope_id, cap, world, now));
}

/* فروق التشغيل (مرآة wb_caps_switch_preview): لكل مستخدم غير مالك × مجلس × (read · write · finance.read)،
   والعامّتان على المنصة (write · finance.read). access: { [user_id]: { councils: [], orgs: [] } } */
export function switchDiff(users = [], grants = [], access = {}, world = {}, now = Date.now()) {
  const out = [];
  for (const u of users) {
    if (!u || u.role === 'owner' || u.role === 'pending') continue;
    const a = access[String(u.user_id)] || {};
    const mine = (grants || []).filter(g => String(g.user_id) === String(u.user_id));
    for (const cid of world.councils || []) for (const cap of SWITCH_CAPS) {
      const legacy = legacyCan(u, a.councils || [], a.orgs || [], cid, cap, world);
      const caps = hasCap(u, mine, 'council', cid, cap, world, now);
      if (legacy !== caps) out.push({ user_id: u.user_id, email: u.email || null, role: u.role, scope_type: 'council', scope_id: cid, cap, legacy, caps });
    }
    for (const cap of ['write', 'finance.read']) {
      const legacy = cap === 'write' ? u.role === 'editor' : !!u.can_finance;
      const caps = hasCapAny(u, mine, cap, world, now);
      if (legacy !== caps) out.push({ user_id: u.user_id, email: u.email || null, role: u.role, scope_type: 'platform', scope_id: null, cap, legacy, caps });
    }
  }
  return out;
}

/* ملخص الفروق للعرض: من يفقد ومن يكتسب */
export function switchSummary(rows = []) {
  const users = new Set(rows.map(r => String(r.user_id)));
  const lose = rows.filter(r => r.legacy && !r.caps).length;
  const gain = rows.filter(r => !r.legacy && r.caps).length;
  return { total: rows.length, users: users.size, lose, gain, parity: rows.length === 0 };
}

/* شريط الحالة */
export function switchBanner(enforce) {
  return switchOn(enforce)
    ? { state: 'on', text: 'مركز الصلاحيات مفعّل: المنح هنا هي التي تتحكم في الوصول (المالك مسموح دائماً).' }
    : { state: 'off', text: 'مركز الصلاحيات غير مفعّل: الصلاحيات الفعلية من الأدوار الحالية، والمنح هنا ظلٌّ للمعاينة.' };
}
