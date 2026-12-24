/**
 * badges-model.js (V3 «الشارات القابلة للضغط والإضافة بالمستوى»)
 * نموذج نقي: ما الشارات التي يحملها عمل، وما التعبئة المسبقة لـ«＋ إضافة» من المستوى الحالي.
 *   - شارة نوع المحفظة: 🏗 تأسيس / 🌱 نمو / 🔭 رؤية (واسم المحفظة تلميحاً) ← فلتر الصفحة f_pf.
 *   - شارة المجلس: اسم مجلس الموطن ← فلتر الصفحة f_c.
 *   - شارة 🔗 لكل كيان آخر يرتبط به العمل (wb_item_links)، باسم الكيان والأدوار تلميحاً ← ينقل المستوى إليه.
 * المؤرشف والمحذوف (الرابط أو هدفه أو كيانه) خارج الشارات. يقرأ full وحده (مختبر في tests/badges-model.test.mjs).
 */
import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { activeOn } from './governance-model.js';
import { itemPortfolio, itemCouncil, targetCouncil, LINK_ROLES, ROLE_KEYS } from './links-model.js';
import { pageLevel, liveOrg, liveBrand, brandInOrg, brandScopeCouncilIds } from './level-model.js';

const S = (v) => (v == null ? '' : String(v));
const byId = (rows, id) => (id == null || id === '' ? null : (rows || []).find(r => S(r.id) === S(id)) || null);
const live = (r) => !!r && !r.deleted_at && r.is_active !== false && !r.archived_at && r.status !== 'archived';
const ITEM_TABLES = ['products', 'initiatives', 'projects'];

/* أيقونات أنواع المحافظ المعروفة (البذرة: growth/founding/vision)؛ غيرها بلا أيقونة */
export const PF_KIND_ICON = { founding: '🏗', growth: '🌱', vision: '🔭' };
const PF_KIND_FALLBACK = { founding: 'تأسيس', growth: 'نمو', vision: 'رؤية' };

/* نوع المحفظة: kind صريح، وإلا قرين نوع مجلسها (كما في المنظورات) */
export function portfolioKind(full, pf) {
  if (!pf) return null;
  const kinds = (full?.portfolio_kinds || []).filter(k => !k.deleted_at);
  let k = pf.kind ? kinds.find(x => S(x.id) === S(pf.kind)) : null;
  if (!k && pf.kind && PF_KIND_FALLBACK[pf.kind]) k = { id: pf.kind };
  if (!k) {
    const c = byId(full?.councils, pf.council_id);
    if (c?.kind) k = kinds.find(x => S(x.paired_council_kind) === S(c.kind)) || null;
  }
  if (!k) return null;
  return { id: S(k.id), label: k.label_ar || PF_KIND_FALLBACK[k.id] || S(k.id), icon: PF_KIND_ICON[k.id] || '' };
}

/* كيان الهدف: مجلس الهدف ← كيانه الحي */
function targetOrg(full, kind, id) {
  const cid = targetCouncil(full, kind, id);
  const c = byId(full?.councils, cid);
  return c && live(c) ? liveOrg(full, c.org_id) : null;
}
function targetLive(full, kind, id) {
  if (kind === 'council') return live(byId(full?.councils, id));
  if (kind === 'portfolio') return live(byId(full?.portfolios, id));
  if (kind === 'concept') return live(byId(full?.concepts, id));
  if (kind === 'item') { for (const t of ITEM_TABLES) { const r = byId(full?.[t], id); if (r) return live(r); } return false; }
  return false;
}

/**
 * شارات عمل: { portfolio: {id,name,kind,label,icon}|null, council: {id,name}|null, links: [{orgId,name,roles:[ar],title}] }
 */
export function workBadges(full, item) {
  if (!item) return { portfolio: null, council: null, links: [] };
  const pf = byId(full?.portfolios, itemPortfolio(full, item));
  const k = pf && live(pf) ? portfolioKind(full, pf) : null;
  const portfolio = pf && live(pf) ? { id: S(pf.id), name: pf.name_ar || '', kind: k?.id || '', label: k?.label || '', icon: k?.icon || '' } : null;
  const c = byId(full?.councils, itemCouncil(full, item));
  const council = c && live(c) ? { id: S(c.id), name: fixCouncilName(c.name_ar) } : null;
  const homeOrg = c ? S(c.org_id) : '';
  const byOrg = new Map();
  for (const l of full?.item_links || []) {
    if (!activeOn(l) || S(l.item_id) !== S(item.id)) continue;
    if (!targetLive(full, l.target_kind, l.target_id)) continue;
    const o = targetOrg(full, l.target_kind, l.target_id);
    if (!o || S(o.id) === homeOrg) continue;
    const role = LINK_ROLES[l.role]?.ar || S(l.role);
    const prev = byOrg.get(S(o.id));
    if (prev) { if (!prev.roleKeys.includes(l.role)) { prev.roleKeys.push(l.role); prev.roles.push(role); } continue; }
    byOrg.set(S(o.id), { orgId: S(o.id), name: o.name_ar || '', roleKeys: [l.role], roles: [role] });
  }
  const links = [...byOrg.values()].map(x => {
    const order = x.roleKeys.map((r, i) => [ROLE_KEYS.indexOf(r), x.roles[i]]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
    return { orgId: x.orgId, name: x.name, roles: order, title: `${order.join('، ')} ${x.name}` };
  }).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  return { portfolio, council, links };
}

/* الصفحات التي تفهم فلتر الصفحة (f_pf / f_c) فيبقى فيها النقر؛ غيرها ينتقل إلى «الأعمال» */
export const FILTER_VIEWS = new Set(['structure', 'board', 'roadmap', 'matrix', 'risks', 'snapshots', 'mine', 'tasks', 'tree', 'relations']);

/**
 * وجهة النقر على شارة فلتر: { view, params } — يستبدل فلتر الصفحة ويبقي معاملات الصفحة.
 * which: 'pf' | 'c'. متى مُرِّر full: إن كان الهدف في كيان غير f_o يُضبط f_o على كيانه (والتنبيه التلقائي «انتقلت إلى…»)،
 * ويُسقط f_b ما لم يكن مجلس الهدف داخل نطاق البراند في ذلك الكيان — فالشريط والفلتر والمحتوى لا يختلفون.
 */
export function badgeFilterRoute(view, params = {}, which, id, full = null) {
  /* T4: في «الكيانات» وصفحة الكيان الشارة رابط إلى صفحة المجلس أو المحفظة نفسها */
  if (view === 'councils' || view === 'org') return which === 'pf' ? { view: 'portfolio', params: { pf: S(id) } } : { view: 'council', params: { id: S(id) } };
  const p = params || {};
  const keep = {};
  for (const [k, v] of Object.entries(p)) if (!/^f_(c|pf)$/.test(k) && k !== 'council' && k !== 'cell') keep[k] = v;
  /* R5: قسما «مهامي» و«مشاريعي» في مكتب التشغيل (#today?dk=…) كصفحتيهما */
  const stay = FILTER_VIEWS.has(view) || (view === 'today' && ['tasks', 'projects'].includes(S(p.dk)));
  if (view === 'structure') { delete keep.pf; delete keep.concept; }
  const base = stay ? keep : Object.fromEntries(Object.entries(keep).filter(([k]) => /^f_(o|b)$/.test(k)));
  /* R6: على «كل المحافظ» يُنقل f_c في app.js (migrateBoardCouncil) إلى وسم المجلس xc ويُحفظ نطاقاً، فالشارة والمبدّل مسار واحد */
  const out = { ...base, [which === 'pf' ? 'f_pf' : 'f_c']: S(id) };
  if (full) {
    const cid = which === 'pf' ? byId(full?.portfolios, id)?.council_id : id;
    const c = byId(full?.councils, cid);
    if (c) {
      const org = liveOrg(full, c.org_id) ? S(c.org_id) : '';
      const curO = S(out.f_o), curB = S(out.f_b);
      if (org !== curO) out.f_o = org;
      if (curB) {
        const okB = org && brandInOrg(full, curB, org) && brandScopeCouncilIds(full, curB, org).includes(S(c.id));
        if (!okB) out.f_b = '';
      }
      if (!org && !curO && 'f_o' in out && out.f_o === '') delete out.f_o;
    }
  }
  return { view: stay ? view : 'board', params: out };
}

/* صلاحية الإضافة في مجلس: 'write' | 'propose' | null.
   ctx: { auth, localCanWrite(cid)?, flatAvailable } — المالك وبلا مصادقة (محلياً بلا مستخدم مقيّد) كتابة. */
export function councilAccess(ctx = {}, cid) {
  const a = ctx.auth;
  if (!a) return ctx.localCanWrite ? (ctx.localCanWrite(cid) ? 'write' : null) : 'write';
  if (a.isOwner) return 'write';
  if (a.canWriteIn ? a.canWriteIn(cid) : a.canWrite) return 'write';
  const prop = a.canProposeIn ? a.canProposeIn(cid) : a.canPropose;
  return prop && ctx.flatAvailable ? 'propose' : null;
}

/**
 * التعبئة المسبقة لـ«＋ إضافة» من المستوى وفلتر الصفحة:
 *   { orgId, brandId, portfolioId, councilId } بقيم '' حين لا شيء.
 *   - «منظومة قيمة»: لا شيء (إلا فلتر صفحة صريح).
 *   - الكيان: الكيان؛ والبراند: البراند ومحفظة موطنه إن كانت حية في الكيان.
 *   - f_c / f_pf الواحد يغلب: المجلس أو المحفظة (ومجلسها) افتراضياً.
 */
export function addPrefill(full, level = {}, params = {}, { canAdd = null } = {}) {
  const ok = (cid) => !canAdd || !!canAdd(S(cid));
  const out = { orgId: '', brandId: '', portfolioId: '', councilId: '' };
  const o = liveOrg(full, level?.orgId);
  if (o) out.orgId = S(o.id);
  const b = o && level?.brandId && liveBrand(full, level.brandId) && brandInOrg(full, level.brandId, o.id) ? liveBrand(full, level.brandId) : null;
  if (b) {
    out.brandId = S(b.id);
    const home = byId(full?.portfolios, b.portfolio_id);
    const hc = home && live(home) ? byId(full?.councils, home.council_id) : null;
    if (hc && live(hc) && S(hc.org_id) === out.orgId && ok(hc.id)) { out.portfolioId = S(home.id); out.councilId = S(hc.id); }
  }
  const one = (v) => { const a = S(v).split(',').filter(Boolean); return a.length === 1 ? a[0] : ''; };
  const fc = one(params?.f_c), fpf = one(params?.f_pf);
  const inLevel = (c) => c && live(c) && ok(c.id) && (!out.orgId || S(c.org_id) === out.orgId);
  if (fc) {
    const c = byId(full?.councils, fc);
    if (inLevel(c)) {
      out.councilId = S(c.id);
      if (out.portfolioId && S(byId(full?.portfolios, out.portfolioId)?.council_id) !== out.councilId) out.portfolioId = '';
      if (!out.orgId && liveOrg(full, c.org_id)) out.orgId = S(c.org_id);
    }
  }
  if (fpf) {
    const pf = byId(full?.portfolios, fpf);
    const c = pf && live(pf) ? byId(full?.councils, pf.council_id) : null;
    if (inLevel(c)) {
      out.portfolioId = S(pf.id); out.councilId = S(c.id);
      if (!out.orgId && liveOrg(full, c.org_id)) out.orgId = S(c.org_id);
    }
  }
  return out;
}

/**
 * P1b: التعبئة على صفحة عمل أو مفهوم أو محفظة: من موطن الصفحة نفسها (pageLevel) وحده، لا من مستوى المستخدم ولا فلاتره.
 * المحفظة المعروفة يمررها الأب الصريح (workPrefill)؛ وما لا محفظة له يبقى فارغاً إلزامياً (askPf) ولو كان في الكيان محفظة واحدة.
 */
export function homePrefill(full, view, params = {}, { canAdd = null } = {}) {
  const h = pageLevel(view, { id: params?.id, pf: params?.pf }, full) || {};
  const c = byId(full?.councils, h.councilId);
  return { orgId: S(h.orgId), brandId: S(h.brandId), portfolioId: '', askPf: true,
    councilId: c && live(c) && (!canAdd || canAdd(S(c.id))) ? S(c.id) : '' };
}
/* براند المستوى يُعبّأ فقط إن انتمى إلى كيان المحفظة المختارة (مجلس بلا كيان: لا براند) */
export function brandFitsPortfolio(full, brandId, portfolioId) {
  const pf = byId(full?.portfolios, portfolioId);
  const c = pf && byId(full?.councils, pf.council_id);
  return !!brandId && !!c?.org_id && brandInOrg(full, brandId, c.org_id);
}

/* خيارات المحافظ بعد حصرها بالكيان والمجلس (لنموذج الإضافة) */
export function portfoliosUnder(full, pfs, { orgId = '', councilId = '' } = {}) {
  return (pfs || []).filter(p => {
    const c = byId(full?.councils, p.council_id);
    if (councilId && S(p.council_id) !== S(councilId)) return false;
    if (orgId && S(c?.org_id) !== S(orgId)) return false;
    return true;
  });
}
