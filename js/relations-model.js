/**
 * relations-model.js (S-3 «خريطة العلاقات»، v6.118)
 * يبني من الهيكل والروابط (wb_item_links) صورة واحدة: الكيانات أعمدةً، وفيها مجالسها ومحافظها،
 * والأعمال المشتركة في الوسط بخطوط إلى أماكنها (الموطن 📍 خط متصل، وكل رابط خط بلون دوره).
 * نموذج نقي: يقرأ full (store.full أو بيانات الاختبار) ولا يكتب، ولا يحمل مبالغ مالية.
 *
 * مفاتيح الأماكن: council:ID و portfolio:ID. الرابط إلى مفهوم يُنسب إلى محفظته (أو مجلسه)،
 * والرابط إلى عمل آخر يُنسب إلى موطن ذلك العمل.
 */
import { LINK_ROLES, ROLE_KEYS, findWorkRow, itemPortfolio, itemCouncil } from './links-model.js';
import { lifeOf } from './lifecycle-model.js';

const ITEM_TABLES = ['products', 'initiatives', 'projects'];
const KIND_AR = { products: 'منتج', initiatives: 'مبادرة', projects: 'مشروع' };
const NO_ORG = '__none';
/* الحي: مصفاة المنصة الواحدة (المؤرشف بنفسه أو تبعاً لأبيه، والمحذوف، خارج الصورة) */
let L = null;
const live = (r, tb) => !!r && !r.deleted_at && r.is_active !== false && (!L || !tb || L.isLive(tb, r));
const byId = (rows, id) => (rows || []).find(r => String(r.id) === String(id)) || null;
const order = (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.name_ar || '').localeCompare(String(b.name_ar || ''), 'ar');

/* فلاتر الرابط: rl_o (الكيان) rl_c (المجلس) rl_p (المحفظة) rl_r (الدور) rl_a (الكل) rl_q (بحث) rl_v (tree) */
export const REL_PARAMS = { org: 'rl_o', council: 'rl_c', pf: 'rl_p', role: 'rl_r', all: 'rl_a', q: 'rl_q', view: 'rl_v' };
export function parseRelFilters(params = {}) {
  const g = (k) => String(params[REL_PARAMS[k]] ?? '').trim();
  return { org: g('org'), council: g('council'), pf: g('pf'), role: ROLE_KEYS.includes(g('role')) ? g('role') : '',
    all: g('all') === '1', q: g('q'), view: g('view') === 'tree' ? 'tree' : 'net' };
}
export function relHref(f = {}) {
  const p = new URLSearchParams();
  for (const k of ['org', 'council', 'pf', 'role', 'q']) if (f[k]) p.set(REL_PARAMS[k], f[k]);
  if (f.all) p.set(REL_PARAMS.all, '1');
  if (f.view === 'tree') p.set(REL_PARAMS.view, 'tree');
  const s = p.toString();
  return '#relations' + (s ? '?' + s : '');
}

/* مكان الهدف ← {key, councilId, pfId} (أو null إن حُذف أو خرج من النطاق المرئي) */
function placeOfTarget(full, kind, id, councilsVisible) {
  let pfId = null, councilId = null;
  if (kind === 'council') councilId = String(id);
  else if (kind === 'portfolio') { const p = byId(full.portfolios, id); if (!live(p, 'portfolios')) return null; pfId = String(p.id); councilId = p.council_id != null ? String(p.council_id) : null; }
  else if (kind === 'concept') {
    const c = byId(full.concepts, id); if (!live(c, 'concepts')) return null;
    const p = byId(full.portfolios, c.portfolio_id);
    if (live(p, 'portfolios')) { pfId = String(p.id); councilId = p.council_id != null ? String(p.council_id) : null; }
    else councilId = c.council_id != null ? String(c.council_id) : null;
  } else if (kind === 'item') {
    const w = findWorkRow(full, id); if (!w || !live(w.row, w.table)) return null;
    const p = itemPortfolio(full, w.row); const pp = byId(full.portfolios, p);
    pfId = live(pp, 'portfolios') ? String(pp.id) : null;
    const c = itemCouncil(full, w.row); councilId = c != null ? String(c) : null;
  } else return null;
  if (!councilId || !councilsVisible.has(councilId)) return null;
  return { key: pfId ? 'portfolio:' + pfId : 'council:' + councilId, councilId, pfId };
}

/* الصورة كاملة قبل الفلترة */
export function buildRelations(full) {
  const f = full || {};
  L = lifeOf(f);
  const councils = (f.councils || []).filter(c => live(c, 'councils') && !c._virtual).sort(order);
  const visible = new Set(councils.map(c => String(c.id)));
  const pfs = (f.portfolios || []).filter(p => live(p, 'portfolios') && visible.has(String(p.council_id))).sort(order);
  const orgs = (f.orgs || []).filter(o => live(o, 'orgs')).sort(order);
  const orgIds = new Set(orgs.map(o => String(o.id)));
  const orgOfCouncil = new Map(councils.map(c => [String(c.id), c.org_id != null && orgIds.has(String(c.org_id)) ? String(c.org_id) : NO_ORG]));

  /* الأماكن: لكل مكان اسمه ومجلسه وكيانه، وعدّ ما موطنه فيه وما يرتبط به */
  const places = new Map();
  for (const c of councils) places.set('council:' + c.id, { key: 'council:' + c.id, kind: 'council', id: String(c.id), name: c.name_ar || '', councilId: String(c.id), orgId: orgOfCouncil.get(String(c.id)), home: 0, linked: 0 });
  for (const p of pfs) places.set('portfolio:' + p.id, { key: 'portfolio:' + p.id, kind: 'portfolio', id: String(p.id), name: p.name_ar || '', councilId: String(p.council_id), orgId: orgOfCouncil.get(String(p.council_id)), home: 0, linked: 0 });

  /* الأعمال: الموطن، والروابط الحية المنسوبة إلى أماكن مرئية */
  const linksBy = new Map();
  for (const l of f.item_links || []) { if (l.deleted_at) continue; const k = String(l.item_id); (linksBy.get(k) || linksBy.set(k, []).get(k)).push(l); }
  const works = [];
  for (const t of ITEM_TABLES) for (const r of f[t] || []) {
    if (!live(r, t)) continue;
    const pfId = itemPortfolio(f, r); const pf = byId(f.portfolios, pfId);
    const cId = itemCouncil(f, r);
    if (cId == null || !visible.has(String(cId))) continue;
    const homeKey = live(pf, 'portfolios') && visible.has(String(pf.council_id)) ? 'portfolio:' + pf.id : 'council:' + cId;
    if (!places.has(homeKey)) continue;
    const seen = new Set();
    const links = [];
    for (const l of linksBy.get(String(r.id)) || []) {
      if (!LINK_ROLES[l.role]) continue;
      const pl = placeOfTarget(f, l.target_kind, l.target_id, visible);
      if (!pl || pl.key === homeKey || !places.has(pl.key)) continue;
      const k = pl.key + '|' + l.role;
      if (seen.has(k)) continue;
      seen.add(k);
      links.push({ key: pl.key, role: l.role, role_ar: LINK_ROLES[l.role].ar, icon: LINK_ROLES[l.role].icon, targetKind: l.target_kind, targetId: String(l.target_id) });
    }
    links.sort((a, b) => ROLE_KEYS.indexOf(a.role) - ROLE_KEYS.indexOf(b.role) || places.get(a.key).name.localeCompare(places.get(b.key).name, 'ar'));
    places.get(homeKey).home++;
    for (const k of new Set(links.map(x => x.key))) places.get(k).linked++;
    works.push({ id: String(r.id), table: t, kind_ar: KIND_AR[t], name: r.name || r.name_ar || '', home: homeKey, links, shared: links.length > 0 });
  }
  works.sort((a, b) => b.links.length - a.links.length || a.name.localeCompare(b.name, 'ar'));

  /* الأعمدة: الكيانات بترتيبها، ثم «بلا كيان» إن وُجد مجلس بلا كيان */
  const cols = orgs.map(o => ({ id: String(o.id), name: o.name_ar || '', councils: [] }));
  const colOf = new Map(cols.map(c => [c.id, c]));
  for (const c of councils) {
    const oid = orgOfCouncil.get(String(c.id));
    let col = colOf.get(oid);
    if (!col) { col = { id: NO_ORG, name: 'بلا كيان', councils: [] }; cols.push(col); colOf.set(NO_ORG, col); }
    col.councils.push({ ...places.get('council:' + c.id), portfolios: pfs.filter(p => String(p.council_id) === String(c.id)).map(p => places.get('portfolio:' + p.id)) });
  }
  return { cols: cols.filter(c => c.councils.length), places, works };
}

/* هل المكان داخل نطاق الفلتر (الكيان/المجلس/المحفظة)؟ */
function placeIn(pl, f) {
  if (!pl) return false;
  if (f.org && pl.orgId !== f.org) return false;
  if (f.council && pl.councilId !== f.council) return false;
  if (f.pf && !(pl.kind === 'portfolio' && pl.id === f.pf)) return false;
  return true;
}
const norm = (s) => String(s || '').toLowerCase().replace(/[ً-ْ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();

/* الأعمال بعد الفلترة: «المشترك فقط» افتراضياً، والعمل يبقى إن مسّ أحد أماكنه النطاق */
export function filterWorks(R, f = {}) {
  const q = norm(f.q);
  return R.works.filter(w => {
    if (!f.all && !w.shared) return false;
    if (f.role && !w.links.some(l => l.role === f.role)) return false;
    if (q && !norm(w.name).includes(q)) return false;
    if (f.org || f.council || f.pf) {
      const keys = [w.home, ...w.links.filter(l => !f.role || l.role === f.role).map(l => l.key)];
      if (!keys.some(k => placeIn(R.places.get(k), f))) return false;
    }
    return true;
  });
}

/* الأعمدة بعد الفلترة (الكيان والمجلس يضيّقان الأعمدة؛ المحفظة تضيّق المحافظ) */
export function filterCols(R, f = {}) {
  return R.cols
    .filter(c => !f.org || c.id === f.org)
    .map(c => ({ ...c, councils: c.councils.filter(cn => !f.council || cn.id === f.council)
      .map(cn => ({ ...cn, portfolios: cn.portfolios.filter(p => !f.pf || p.id === f.pf) })) }))
    .filter(c => c.councils.length);
}

/* الخطوط: من العمل إلى موطنه (home) وإلى كل رابط (role)؛ ما لا يظهر مكانه في الأعمدة يسقط */
export function edgesOf(works, cols) {
  const shown = new Set();
  for (const c of cols) for (const cn of c.councils) { shown.add(cn.key); for (const p of cn.portfolios) shown.add(p.key); }
  const out = [];
  for (const w of works) {
    if (shown.has(w.home)) out.push({ work: w.id, to: w.home, type: 'home' });
    for (const l of w.links) if (shown.has(l.key)) out.push({ work: w.id, to: l.key, type: l.role });
  }
  return out;
}

/* كل أماكن العمل (للإضاءة) */
export const placesOfWork = (w) => new Set([w.home, ...w.links.map(l => l.key)]);
/* الأعمال الداخلة إلى مكان (موطنها فيه أو مرتبطة به؛ والمجلس يشمل محافظه) */
export function worksIntoPlace(R, works, key) {
  const pl = R.places.get(key);
  if (!pl) return new Set();
  const hit = (k) => k === key || (pl.kind === 'council' && R.places.get(k)?.councilId === pl.id);
  return new Set(works.filter(w => hit(w.home) || w.links.some(l => hit(l.key))).map(w => w.id));
}

/* اسم المكان كاملاً: «محفظة النمو · المجلس التنفيذي · منظومة» */
export function placeLabel(R, key, withOrg = true) {
  const pl = R.places.get(key);
  if (!pl) return '—';
  const council = R.places.get('council:' + pl.councilId);
  const col = R.cols.find(c => c.id === pl.orgId);
  return [pl.kind === 'portfolio' ? pl.name : null, council?.name, withOrg && col && col.id !== NO_ORG ? col.name : null].filter(Boolean).join(' · ');
}

/* سطر الملخّص عند اختيار عمل */
export function summaryParts(R, w) {
  const parts = [{ icon: '📍', label: 'يعيش في', place: placeLabel(R, w.home), key: w.home, role: 'home' }];
  for (const l of w.links) parts.push({ icon: l.icon, label: l.role_ar, place: placeLabel(R, l.key), key: l.key, role: l.role });
  return parts;
}

/* الشجرة: كيان ← مجلس ← محفظة ← أعمال موطنها هنا + المرتبطة بشارة «🔗 من …» */
export function treeOf(R, works, cols) {
  const into = (key) => works.filter(w => w.links.some(l => l.key === key))
    .map(w => ({ ...w, via: w.links.filter(l => l.key === key), from: placeLabel(R, w.home) }));
  const homeHere = (key) => works.filter(w => w.home === key);
  return cols.map(c => ({ ...c, councils: c.councils.map(cn => ({ ...cn,
    homeWorks: homeHere(cn.key), linkedWorks: into(cn.key),
    portfolios: cn.portfolios.map(p => ({ ...p, homeWorks: homeHere(p.key), linkedWorks: into(p.key) })) })) }));
}

/* أعداد الشريط العلوي */
export function relStats(R, works) {
  return { works: works.length, shared: works.filter(w => w.shared).length, links: works.reduce((a, w) => a + w.links.length, 0),
    orgs: R.cols.filter(c => c.id !== NO_ORG).length, councils: R.cols.reduce((a, c) => a + c.councils.length, 0) };
}
export { NO_ORG };
