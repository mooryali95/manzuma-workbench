/**
 * brand-journey-model.js (U5 «البراند تحت الكيان ورحلته»)
 * البراند يتبع كياناً أساساً (brand.org_id) ويرتبط بكيانات أخرى بعلاقة لها نوع (wb_brand_orgs)،
 * وله موطن حالي (brand.portfolio_id) ورحلة مراحل (wb_brand_stages): الأولى «نشأ» والأخيرة «الآن».
 * «يُؤسَّس في»: روابط «يؤسس لـ» (wb_item_links) من أعمال البراند (الروابط لا تستهدف البراند نفسه).
 * نموذج نقي: يقرأ full ولا يكتب. بلا مبالغ.
 */
import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { LINK_ROLES, visibleLinks, itemCouncil, itemPortfolio, targetName, targetHref } from './links-model.js';
import { lifeOf } from './lifecycle-model.js';
import { seatsOf, seatSummary } from './seats-model.js';
import { reqsOf, reqSummary, progressLine } from './reqs-model.js';

/* مرآة بذرة v6_103 */
export const DEFAULT_RELATION_KINDS = [
  { id: 'subsidiary', label_ar: 'تابع', label_en: 'Subsidiary', sort_order: 10 },
  { id: 'powered_by', label_ar: 'Powered by', label_en: 'Powered by', sort_order: 20 },
  { id: 'partner', label_ar: 'شريك', label_en: 'Partner', sort_order: 30 },
  { id: 'joint', label_ar: 'مشروع مشترك', label_en: 'Joint venture', sort_order: 40 }
];
export const PRIMARY = '_primary';
export const MAX_REASON = 300;
const ITEM_TABLES = ['products', 'initiatives', 'projects'];

const S = (v) => (v == null ? '' : String(v));
const live = (r) => !!r && !r.deleted_at && r.is_active !== false;
const byId = (rows, id) => (id == null ? null : (rows || []).find(r => S(r.id) === S(id)) || null);
const ar = (a, b) => S(a).localeCompare(S(b), 'ar');

export const journeyOn = (store) => !!store?.full?.features?.brandJourney;

export function relationKinds(full) {
  /* الافتراضي فقط بلا الجدول (الميزة مطفأة)؛ جدول فارغ في الخادم ← لا أنواع (لا نعرض ما لا يوجد) */
  const rows = Array.isArray(full?.brand_relation_kinds) ? full.brand_relation_kinds : DEFAULT_RELATION_KINDS;
  return rows.slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || ar(a.label_ar, b.label_ar));
}
export const kindLabel = (full, id) => (id === PRIMARY ? 'الكيان الأساس' : relationKinds(full).find(k => S(k.id) === S(id))?.label_ar || 'بلا نوع');

/* المكان: محفظة ← مجلس ← كيان */
export function placeOf(full, pfId) {
  const pf = byId(full?.portfolios, pfId);
  if (!pf) return null;
  const council = byId(full?.councils, pf.council_id);
  const org = byId(full?.orgs, council?.org_id);
  return { portfolioId: S(pf.id), portfolioName: pf.name_ar || '', councilId: council ? S(council.id) : null, councilName: fixCouncilName(council?.name_ar),
    orgId: org ? S(org.id) : null, orgName: org?.name_ar || '',
    label: [pf.name_ar, fixCouncilName(council?.name_ar), org?.name_ar].filter(Boolean).join(' · ') };
}

/* أعمال البراند (الموسومة به، ومنها المنتج الأصل) بمحفظتها الفعلية */
export function brandWorks(full, brandId) {
  const out = [];
  for (const t of ITEM_TABLES) for (const r of full?.[t] || []) {
    if (!live(r) || r.archived_at || S(r.brand_id) !== S(brandId)) continue;
    const pf = itemPortfolio(full, r);
    out.push({ id: S(r.id), table: t, row: r, name: r.name || r.name_ar || '', portfolioId: pf ? S(pf) : null, override: r.portfolio_override_id ?? null });
  }
  return out.sort((a, b) => ar(a.name, b.name));
}

/* علاقات البراند: الكيان الأساس أولاً ثم wb_brand_orgs */
export function brandRelations(full, brand) {
  if (!brand) return [];
  const out = [];
  const prim = byId(full?.orgs, brand.org_id);
  if (prim) out.push({ id: PRIMARY, orgId: S(prim.id), orgName: prim.name_ar || '', kind: PRIMARY, kindLabel: kindLabel(full, PRIMARY), primary: true, row: null });
  const rows = (full?.brand_orgs || []).filter(r => !r.deleted_at && S(r.brand_id) === S(brand.id) && S(r.org_id) !== S(brand.org_id));
  for (const r of rows.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))) {
    const o = byId(full?.orgs, r.org_id);
    if (!o) continue;
    out.push({ id: S(r.id), orgId: S(o.id), orgName: o.name_ar || '', kind: r.relation_kind || null, kindLabel: kindLabel(full, r.relation_kind), primary: false, row: r });
  }
  return out;
}
/* الكيانات المتاحة لعلاقة جديدة */
export function freeOrgs(full, brand) {
  const used = new Set(brandRelations(full, brand).map(r => r.orgId));
  return (full?.orgs || []).filter(o => live(o) && !used.has(S(o.id))).sort((a, b) => ar(a.name_ar, b.name_ar));
}
export function relationProblem(full, brand, orgId, kind) {
  if (!brand) return 'البراند غير موجود';
  if (!byId(full?.orgs, orgId)) return 'اختر الكيان';
  if (!relationKinds(full).some(k => S(k.id) === S(kind))) return 'اختر نوع العلاقة';
  if (brandRelations(full, brand).some(r => r.orgId === S(orgId))) return 'الكيان مرتبط بالبراند أصلاً';
  return null;
}

/* المراحل مرتبة زمنياً */
export function stagesOf(full, brandId) {
  return (full?.brand_stages || []).filter(s => !s.deleted_at && S(s.brand_id) === S(brandId))
    .slice().sort((a, b) => S(a.started_on).localeCompare(S(b.started_on)) || S(a.created_at).localeCompare(S(b.created_at)));
}

/* الموطن الحالي: brand.portfolio_id، وإلا آخر مرحلة، وإلا محفظة المنتج الأصل */
export function brandHome(full, brand, originId = null) {
  if (!brand) return null;
  if (brand.portfolio_id && byId(full?.portfolios, brand.portfolio_id)) return S(brand.portfolio_id);
  const st = stagesOf(full, brand.id).filter(s => s.portfolio_id);
  if (st.length) return S(st[st.length - 1].portfolio_id);
  const origin = originId ? ITEM_TABLES.map(t => byId(full?.[t], originId)).find(Boolean) : null;
  const pf = origin ? itemPortfolio(full, origin) : null;
  return pf ? S(pf) : null;
}

/* الرحلة: نشأ (أول مرحلة أو الموطن الحالي إن لا مراحل) ← الآن */
export function journeyOf(full, brand, originId = null) {
  const stages = stagesOf(full, brand?.id).map((s, i, a) => ({ id: S(s.id), started_on: S(s.started_on).slice(0, 10), reason: s.reason || '',
    place: placeOf(full, s.portfolio_id), born: i === 0, current: i === a.length - 1, row: s }));
  const nowId = brandHome(full, brand, originId);
  const now = placeOf(full, nowId);
  const born = stages.length ? stages[0].place : now;
  return { stages, born, now, nowId };
}

/* «يُؤسَّس في»: أهداف روابط «يؤسس لـ» من أعمال البراند (بلا تكرار) */
export function foundsIn(full, brandId) {
  if (!full || !brandId) return [];
  const scope = visibleLinks(full);
  if (!scope.live(byId(full.brands, brandId), 'brands')) return [];
  const out = new Map();
  for (const { link: l, row } of scope.entries({ brandId })) {
    if (l.role !== 'founds') continue;
    const k = l.target_kind + ':' + S(l.target_id);
    const from = row.name || row.name_ar || '';
    if (out.has(k)) { if (!out.get(k).from.includes(from)) out.get(k).from.push(from); continue; }
    out.set(k, { key: k, kind: l.target_kind, id: S(l.target_id), name: targetName(full, l.target_kind, l.target_id), href: targetHref(l.target_kind, l.target_id), from: [from] });
  }
  return [...out.values()].sort((a, b) => ar(a.name, b.name));
}
export const FOUNDS_ICON = LINK_ROLES.founds.icon;

/* نطاق البراند يمثل أسباب الوصول للنطاق المرئي، ولا يستنتج تفويضاً أو ملكية من رابط.
   تبقى علاقة المجلس المباشرة وحدها قابلة لفك الربط. */
export function brandCouncilPaths(full, brandId, { includeLinks = false } = {}) {
  const brand = byId(full?.brands, brandId);
  if (!live(brand)) return [];
  const scope = visibleLinks(full);
  const visible = (table, row) => scope.live(row, table);
  if (!visible('brands', brand)) return [];
  const paths = new Map();
  for (const council of scope.councils) {
    const id = S(council.id);
    const org = byId(full.orgs, council.org_id);
    paths.set(id, { id, council, orgName: org?.name_ar || '', direct: S(council.brand_id) === S(brandId),
      portfolio: null, works: new Set(), roles: new Map() });
  }
  const origin = (full.products || []).filter(w => S(w.brand_id) === S(brandId) && visible('products', w))
    .sort((a, b) => S(a.created_at).localeCompare(S(b.created_at)))[0];
  const pf = byId(full.portfolios, brandHome(full, brand, origin?.id));
  const home = pf && paths.get(S(pf.council_id));
  if (home && visible('portfolios', pf)) home.portfolio = pf;
  for (const t of ITEM_TABLES) for (const w of full[t] || []) {
    if (S(w.brand_id) !== S(brandId) || !visible(t, w)) continue;
    paths.get(S(itemCouncil(full, w)))?.works.add(S(w.id));
  }
  if (includeLinks) {
    for (const { link, target, row } of scope.entries({ brandId })) {
      const roles = paths.get(target.councilId).roles;
      if (!roles.has(link.role)) roles.set(link.role, new Map());
      roles.get(link.role).set(S(row.id), row.name || row.name_ar || 'عمل');
    }
  }
  return [...paths.values()].filter(p => p.direct || p.portfolio || p.works.size || p.roles.size)
    .map(({ works, roles, ...p }) => ({ ...p, workIds: [...works], linkRoles: [...roles].map(([role, rows]) =>
      ({ role, label: LINK_ROLES[role].ar, works: [...rows].map(([id, name]) => ({ id, name })) })) }));
}

/* استدعاءات إدارة الربط تقرأ المباشر وحده. شاشة الاستكشاف تعرض الأسباب الإضافية. */
export function brandCouncils(full, brandId, today = '', { related = false } = {}) {
  return brandCouncilPaths(full, brandId, { includeLinks: related }).filter(path => related || path.direct)
    .map(path => {
      const c = path.council;
      const seats = seatsOf(full, c);
      const ss = seatSummary(seats);
      const rs = reqSummary(reqsOf(full, c, today));
      return { ...path, name: fixCouncilName(c.name_ar), icon: c.icon || '🏛', seats, seatSum: ss, reqSum: rs, line: progressLine(ss, rs) };
    }).sort((a, b) => Number(b.direct) - Number(a.direct) || ar(a.name, b.name));
}
/* المجالس القابلة للربط؛ المرتبط ببراند آخر يحمل اسمه (linkedTo) ويحتاج تأكيداً */
export const linkableCouncils = (full, brandId) => (full?.councils || [])
  .filter(c => live(c) && !c._virtual && S(c.brand_id) !== S(brandId)).sort((a, b) => ar(a.name_ar, b.name_ar))
  .map(c => ({ ...c, linkedTo: c.brand_id ? (byId(full?.brands, c.brand_id)?.name || 'براند آخر') : null }));

/* خيارات المحفظة مجمّعة: الكيان ← المجلس ← المحفظة */
export function portfolioOptions(full) {
  const rows = [];
  for (const p of full?.portfolios || []) {
    if (p.deleted_at || p.is_active === false) continue;
    const pl = placeOf(full, p.id);
    rows.push({ value: pl.portfolioId, org: pl.orgName || 'بلا كيان', council: pl.councilName || 'بلا مجلس', name: pl.portfolioName,
      label: [pl.orgName || 'بلا كيان', pl.councilName || 'بلا مجلس', pl.portfolioName].join(' › ') });
  }
  return rows.sort((a, b) => ar(a.org, b.org) || ar(a.council, b.council) || ar(a.name, b.name));
}

/* معاينة النقل: الأعمال التي موطنها الموطن الحالي (مرشحة للنقل معه إن اختير ذلك) */
export function movePreview(full, brand, targetPf, originId = null) {
  const from = brandHome(full, brand, originId);
  const to = placeOf(full, targetPf);
  const works = brandWorks(full, brand?.id);
  const candidates = works.filter(w => from && w.portfolioId !== S(targetPf) && w.portfolioId === from);
  const problem = !brand ? 'البراند غير موجود' : !to ? 'اختر المحفظة' : from && from === S(targetPf) ? 'هذا موطنه الحالي' : null;
  return { from, fromPlace: placeOf(full, from), to, candidates, stay: works.filter(w => !candidates.includes(w)), problem };
}

/* «بيت الكيان»: براندات الكيان مجمّعة بنوع العلاقة (الأساس أولاً) */
export function orgBrandGroups(full, orgId, life = lifeOf(full)) {
  const brands = (full?.brands || []).filter(b => live(b) && life.isLive('brands', b));
  const groups = new Map([[PRIMARY, { id: PRIMARY, label: kindLabel(full, PRIMARY), brands: [] }]]);
  for (const k of relationKinds(full)) groups.set(S(k.id), { id: S(k.id), label: k.label_ar, brands: [] });
  for (const b of brands) if (S(b.org_id) === S(orgId)) groups.get(PRIMARY).brands.push(b);
  for (const r of full?.brand_orgs || []) {
    if (r.deleted_at || S(r.org_id) !== S(orgId)) continue;
    const b = brands.find(x => S(x.id) === S(r.brand_id));
    if (!b || S(b.org_id) === S(orgId)) continue;
    const k = r.relation_kind && groups.has(S(r.relation_kind)) ? S(r.relation_kind) : '_none';
    if (!groups.has(k)) groups.set(k, { id: k, label: 'بلا نوع', brands: [] });
    if (!groups.get(k).brands.includes(b)) groups.get(k).brands.push(b);
  }
  return [...groups.values()].filter(g => g.brands.length).map(g => ({ ...g, brands: g.brands.slice().sort((a, b) => ar(a.name, b.name)) }));
}

/* اسم براند المجلس (لمنظور المجالس) */
export function councilBrand(full, council) {
  const b = council?.brand_id ? byId(full?.brands, council.brand_id) : null;
  return b && live(b) ? { id: S(b.id), name: b.name || '' } : null;
}
