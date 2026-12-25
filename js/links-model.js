/**
 * links-model.js (S-2 «الموطن والروابط»، v6.117)
 * لكل عمل موطن واحد (parent_id / المحفظة)، ويخدم أماكن أخرى بروابط (wb_item_links) لها أدوار.
 * نموذج نقي: يقرأ full (store.full أو بيانات الاختبار) ولا يكتب.
 * المالية لا تمر عبر الرابط: الأماكن المرتبطة تعرض العمل بشارة 🔗 خارج العدّ والمجاميع.
 */

import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { lifeOf } from './lifecycle-model.js';
import { activeOn } from './governance-model.js';
import { resolveHome } from './hierarchy-model.js';

export const LINK_ROLES = {
  founds:  { ar: 'يؤسس لـ',     icon: '🏗' },
  serves:  { ar: 'يخدم',        icon: '🤝' },
  shares:  { ar: 'يشارك في',    icon: '🔀' },
  depends: { ar: 'يعتمد على',   icon: '⛓' }
};
export const ROLE_KEYS = Object.keys(LINK_ROLES);
/* أنواع الهدف المسموحة ومفتاحها في شجرة المنصة (store.hierarchy) */
export const TARGET_KINDS = ['council', 'portfolio', 'concept', 'item'];
const ITEM_TABLES = ['products', 'initiatives', 'projects'];

const live = (r) => r && !r.deleted_at && r.is_active !== false;
const byId = (rows, id) => (rows || []).find(r => String(r.id) === String(id)) || null;

export function findWorkRow(full, id) {
  for (const t of ITEM_TABLES) { const r = byId(full?.[t], id); if (r) return { table: t, row: r }; }
  return null;
}

/* المفتاح في الشجرة (council:ID …) ← {kind, id}؛ غير المسموح (cmo، brand) ← null */
export function parseTargetKey(key) {
  const m = /^(council|portfolio|concept|item):(.+)$/.exec(String(key || ''));
  return m ? { kind: m[1], id: m[2] } : null;
}

/* مجلس الهدف (لسياسة القراءة: target_council_id) */
export function targetCouncil(full, kind, id) {
  if (kind === 'council') return String(id);
  if (kind === 'portfolio') return byId(full?.portfolios, id)?.council_id ?? null;
  if (kind === 'concept') {
    const c = byId(full?.concepts, id);
    return byId(full?.portfolios, c?.portfolio_id)?.council_id ?? c?.council_id ?? null;
  }
  if (kind === 'item') return itemCouncil(full, findWorkRow(full, id)?.row);
  return null;
}

/* محفظة العمل الفعلية (التجاوز أولاً كما في effectivePf) ومجلسه */
export function itemPortfolio(full, item) {
  if (!item) return null;
  return resolveHome(item, full).portfolioId;   /* S1: مصدر واحد */
}
export function itemCouncil(full, item) {
  if (!item) return null;
  return resolveHome(item, full).councilId;
}

/* سياق محلي لكل قراءة. تتفق خريطة العلاقات ورحلة البراند على الأهداف التي تظهر.
   لا يُستنتج المجلس من حقل target_council_id وحده إن غاب الهدف. */
export function visibleLinks(full = {}) {
  const life = lifeOf(full);
  const isLive = (r, table) => live(r) && !r.archived_at && life.isLive(table, r);
  const orgs = new Map((full.orgs || []).map(o => [String(o.id), o]));
  const councils = (full.councils || []).filter(c => {
    const org = orgs.get(String(c.org_id));
    return !c._virtual && isLive(c, 'councils') && (!org || isLive(org, 'orgs'));
  });
  const visible = new Set(councils.map(c => String(c.id)));
  function* entries({ brandId, itemId, includeLocal = false } = {}) {
    if (!full.item_links?.length) return;
    const works = new Map();
    for (const table of ITEM_TABLES) for (const row of full[table] || []) {
      works.set(String(row.id), { table, row });
    }
    for (const link of full.item_links) {
      if (!activeOn(link) || !ROLE_KEYS.includes(link.role)) continue;
      if (itemId != null && String(link.item_id) !== String(itemId)) continue;
      const work = works.get(String(link.item_id));
      if (!work || !isLive(work.row, work.table)) continue;
      if (brandId && String(work.row.brand_id) !== String(brandId)) continue;
      const home = resolveHome(work.row, full);
      if (!visible.has(String(home.councilId))) continue;
      const target = placeOfTarget(full, link.target_kind, link.target_id, visible, isLive, works);
      if (!target) continue;
      /* قد يعتمد مشروع على آخر في نفس المحفظة. يظهر الرابط في التفاصيل دون رسم وصلة للمحفظة مع نفسها. */
      if (!includeLocal && target.key === (home.portfolioId ? 'portfolio:' + home.portfolioId : 'council:' + home.councilId)) continue;
      yield { link, target, home, ...work };
    }
  }
  return { councils, visible, live: isLive, entries };
}

/* مكان الهدف ← {key, councilId, pfId} (أو null إن حُذف أو خرج من النطاق المرئي) */
function placeOfTarget(full, kind, id, councilsVisible, live, works) {
  let pfId = null, councilId = null;
  if (kind === 'council') councilId = String(id);
  else if (kind === 'portfolio') { const p = byId(full.portfolios, id); if (!live(p, 'portfolios')) return null; pfId = String(p.id); councilId = p.council_id != null ? String(p.council_id) : null; }
  else if (kind === 'concept') {
    const c = byId(full.concepts, id); if (!live(c, 'concepts')) return null;
    const p = byId(full.portfolios, c.portfolio_id);
    if (live(p, 'portfolios')) { pfId = String(p.id); councilId = p.council_id != null ? String(p.council_id) : null; }
    else councilId = c.council_id != null ? String(c.council_id) : null;
  } else if (kind === 'item') {
    const w = works.get(String(id)); if (!w || !live(w.row, w.table)) return null;
    const p = itemPortfolio(full, w.row); const pp = byId(full.portfolios, p);
    pfId = live(pp, 'portfolios') ? String(pp.id) : null;
    const c = itemCouncil(full, w.row); councilId = c != null ? String(c) : null;
  } else return null;
  if (!councilId || !councilsVisible.has(councilId)) return null;
  return { key: pfId ? 'portfolio:' + pfId : 'council:' + councilId, councilId, pfId };
}

/* اسم الهدف للعرض */
export function targetName(full, kind, id) {
  if (kind === 'council') return fixCouncilName(byId(full?.councils, id)?.name_ar) || 'مجلس محذوف';
  if (kind === 'portfolio') return byId(full?.portfolios, id)?.name_ar || 'محفظة محذوفة';
  if (kind === 'concept') { const c = byId(full?.concepts, id); return c?.name || c?.name_ar || 'مفهوم محذوف'; }
  if (kind === 'item') { const r = findWorkRow(full, id)?.row; return r?.name || r?.name_ar || 'عمل محذوف'; }
  return '—';
}
export function targetHref(kind, id) {
  const e = encodeURIComponent(String(id));
  return kind === 'council' ? `#council?id=${e}` : kind === 'portfolio' ? `#portfolio?pf=${e}`
    : kind === 'concept' ? `#concept?id=${e}` : `#item?id=${e}`;
}

/* سطر «📍 يعيش في»: المحفظة · المجلس (بلا محفظة ← المفهوم أو المجلس) */
export function homeOf(full, item) {
  if (!item) return null;
  const pfId = itemPortfolio(full, item);
  const pf = byId(full?.portfolios, pfId);
  const council = byId(full?.councils, itemCouncil(full, item));
  const concept = byId(full?.concepts, item.parent_id);
  const parts = [pf?.name_ar || (concept && !concept.is_default_line ? concept.name : null), fixCouncilName(council?.name_ar)].filter(Boolean);
  return { label: parts.join(' · ') || 'بلا موطن', portfolioId: pf ? String(pf.id) : null, councilId: council ? String(council.id) : null,
    href: pf ? targetHref('portfolio', pf.id) : council ? targetHref('council', council.id) : null };
}

/* روابط عمل (الحية فقط)، مرتبة بالدور ثم الاسم */
export function linksOf(full, itemId) {
  if (!full?.item_links?.length || itemId == null) return [];
  return [...visibleLinks(full).entries({ itemId, includeLocal: true })]
    .map(({ link: l }) => ({ ...l, name: targetName(full, l.target_kind, l.target_id), href: targetHref(l.target_kind, l.target_id), role_ar: LINK_ROLES[l.role]?.ar || l.role }))
    .sort((a, b) => ROLE_KEYS.indexOf(a.role) - ROLE_KEYS.indexOf(b.role) || a.name.localeCompare(b.name, 'ar'));
}

/* عدّ الأعمال الواردة لكل مجلس مرة واحدة، مهما تعددت الروابط والأدوار. */
export function incomingCouncilCounts(full) {
  const ids = new Map();
  if (full?.item_links?.length) for (const { row, target, home } of visibleLinks(full).entries()) {
    if (String(home.councilId) === target.councilId) continue;
    if (!ids.has(target.councilId)) ids.set(target.councilId, new Set());
    ids.get(target.councilId).add(String(row.id));
  }
  return new Map([...ids].map(([key, set]) => [key, set.size]));
}

/* تُعرض في المكان المضيف خارج إجمالي الموطن. يشمل الرابط إلى عمل أو مفهوم فيه. */
export function linkedInto(full, kind, id) {
  if (!full?.item_links?.length) return [];
  const sid = String(id);
  const out = new Map();
  for (const { link: l, target, home, row, table } of visibleLinks(full).entries()) {
    if (kind === 'council') {
      if (target.councilId !== sid || String(home.councilId) === sid) continue;
    } else if (kind === 'portfolio') {
      if (target.pfId !== sid || String(home.portfolioId) === sid) continue;
    } else if (l.target_kind !== kind || String(l.target_id) !== sid) continue;
    const prev = out.get(String(row.id));
    const role = { role: l.role, role_ar: LINK_ROLES[l.role]?.ar || l.role };
    if (prev) { if (!prev.roles.some(r => r.role === l.role)) prev.roles.push(role); continue; }
    out.set(String(row.id), { id: String(row.id), table, row, name: row.name || row.name_ar || '',
      home: homeOf(full, row), roles: [role] });
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}

/* هل يُسمح بهذا الرابط؟ يعيد سبب الرفض بالعربية أو null */
export function linkProblem(full, item, kind, id, role) {
  if (!item) return 'العمل غير موجود';
  if (!TARGET_KINDS.includes(kind)) return 'اختر مجلساً أو محفظة أو مفهوماً أو عملاً';
  if (!ROLE_KEYS.includes(role)) return 'اختر دور الرابط';
  if (kind === 'item' && String(id) === String(item.id)) return 'لا يُربط العمل بنفسه';
  const home = homeOf(full, item);
  if (kind === 'portfolio' && home?.portfolioId === String(id)) return 'هذه موطنه أصلاً';
  if (kind === 'concept' && String(item.parent_id) === String(id)) return 'هذا موطنه أصلاً';
  if (kind === 'council' && home?.councilId === String(id)) return 'هذا مجلس موطنه أصلاً';
  if ((full?.item_links || []).some(l => activeOn(l) && String(l.item_id) === String(item.id)
    && l.target_kind === kind && String(l.target_id) === String(id) && l.role === role)) return 'الرابط موجود بهذا الدور';
  return null;
}

/* صف الرابط الجديد (بلا id: يُولّده المتجر) */
export function linkRecord(full, item, kind, id, role, note = null) {
  return { item_id: String(item.id), target_kind: kind, target_id: String(id),
    target_council_id: targetCouncil(full, kind, id), role, note: note || null };
}

/* الروابط مفعّلة بعد ترحيل v6_99 (features.itemLinks)؛ واجهة المتجر العامة مجمّدة فلا getter عليه */
export const linksOn = (store) => !!store?.full?.features?.itemLinks;

/* ─── C3 «＋ ربط» أوضح: بحث بالاسم في الأعمال والمجالس والمحافظ ───
   linkCandidates(full, q, { item, limit }) → [{ key:'item:ID'|'council:ID'|'portfolio:ID', kind, id, name, sub, icon }]
   المطابقة بتوحيد الهمزة والتاء المربوطة والياء؛ يستبعد العمل نفسه وموطنه. */
const normQ = (s) => String(s || '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/[\u064B-\u0652\u0640]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
export function linkCandidates(full = {}, q = '', { item = null, limit = 30 } = {}) {
  const k = normQ(q);
  const home = item ? homeOf(full, item) : null;
  const cname = new Map((full.councils || []).map(c => [String(c.id), fixCouncilName(c.name_ar || c.name)]));
  const out = [];
  for (const c of (full.councils || []).filter(c => live(c) && !c._virtual && c.status !== 'archived')) {
    if (home && String(home.councilId) === String(c.id)) continue;
    out.push({ key: 'council:' + c.id, kind: 'council', id: String(c.id), name: fixCouncilName(c.name_ar || c.name), sub: 'مجلس', icon: '🏛' });
  }
  for (const p of (full.portfolios || []).filter(p => live(p) && p.status !== 'archived')) {
    if (home && String(home.portfolioId) === String(p.id)) continue;
    out.push({ key: 'portfolio:' + p.id, kind: 'portfolio', id: String(p.id), name: p.name_ar || p.name || '', sub: 'محفظة · ' + (cname.get(String(p.council_id)) || ''), icon: '📁' });
  }
  const AR = { products: 'منتج', initiatives: 'مبادرة', projects: 'مشروع' };
  for (const t of ITEM_TABLES) for (const r of (full[t] || []).filter(r => live(r) && r.status !== 'archived')) {
    if (item && String(r.id) === String(item.id)) continue;
    out.push({ key: 'item:' + r.id, kind: 'item', id: String(r.id), name: r.name || '', sub: AR[t], icon: t === 'projects' ? '🏗' : t === 'initiatives' ? '🚀' : '📦' });
  }
  const hit = k ? out.filter(x => normQ(x.name).includes(k)) : out;
  const starts = (x) => (normQ(x.name).startsWith(k) ? 0 : 1);
  return hit.sort((a, b) => starts(a) - starts(b) || a.name.localeCompare(b.name, 'ar')).slice(0, limit);
}
