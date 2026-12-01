/**
 * scope-model.js (v6.60)
 * نموذج «مبدّل الشارة» — دوال نقية بلا DOM (مختبرة في tests/scope-model.test.mjs).
 * يبني من store.hierarchy: كل المحافظ، المثبّتة، الأخيرة، المجالس وتحتها محافظها (الأسوأ أولاً)،
 * ونتائج المشاريع أثناء البحث فقط، وتنبيهات البيانات (مجالس مكررة أو فارغة) للمالك وحده.
 * الصحة من healthOfItem، وعضوية المحفظة من pathOf (تشمل التجاوز portfolio_override_id في الوضع المسطّح)
 * كما في boardModel، فلا منطق مكرر.
 */

import { pathOf } from './tasks-model.js';
import { healthOfItem } from './health-model.js';
import { growthPortfolio } from './nav-model.js';
import { normalizeAr } from './tasks-match.js';
import { riyadhToday } from './dates.js';

const KINDS = new Set(['initiative', 'project']);
const DONE = new Set(['completed', 'done', 'cancelled', 'canceled', 'closed']);
export const PIN_KEY = 'mi_pins';
export const RECENT_KEY = 'mi_recent_pf';
export const MAX_PINS = 9;
export const MAX_RECENT = 5;
export const MAX_PROJECTS = 8;

/* v6.60: أسماء لاتينية معروفة لمجالس عربية — تُعدّ مكررة فقط حين يوجد ربط هنا */
export const COUNCIL_ALIASES = { mahr: 'مهر', manzuma: 'منظومة', manzoma: 'منظومة' };

/* مفتاح المقارنة: همزات وتاء مربوطة موحّدة، والمسافات محذوفة (فيلتقي «م ن ظ و م ة» و«منظومة») */
export function dupKey(name, aliases = COUNCIL_ALIASES) {
  const n = normalizeAr(name).replace(/\s+/g, '');
  const mapped = aliases[n];
  return mapped ? normalizeAr(mapped).replace(/\s+/g, '') : n;
}

/* مطابقة البحث: يتجاهل الهمزات والتشكيل، ويقبل الاسم المتباعد الحروف */
export function matches(name, q) {
  if (!q) return true;
  const n = normalizeAr(name);
  return n.includes(q) || n.replace(/\s+/g, '').includes(q.replace(/\s+/g, ''));
}

const isOwner = (access) => !access || !!access.isOwner;
const councilOk = (access, id) => !access || typeof access.canCouncil !== 'function' || access.canCouncil(id) !== false;
const worst = (a, b) => b.late - a.late || b.health.at_risk - a.health.at_risk || String(a.name).localeCompare(String(b.name), 'ar');

/* رتبة المطابقة: 0 تام، 1 بادئة، 2 بداية كلمة، 3 احتواء */
export function rankMatch(name, q) {
  const n = normalizeAr(name).trim();
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  if (n.split(/\s+/).some(w => w.startsWith(q))) return 2;
  return 3;
}

export function scopeModel(store, { pinned = [], recent = [], query = '', currentPf = null, currentCouncil = null, access = null, today = riyadhToday() } = {}) {
  const empty = { allPortfolios: { count: 0, late: 0 }, pinned: [], recent: [], councils: [], projects: [], dataWarnings: [] };
  if (access && typeof access.canSee === 'function' && !access.canSee('portfolios')) return empty;
  const H = store?.hierarchy;
  if (!H) return empty;
  const q = normalizeAr(query);
  const pinSet = new Set(pinned.map(String));
  const cur = currentPf != null ? String(currentPf) : null;

  /* المجالس الظاهرة بترتيب sort_order */
  const councilRows = (store.councils || []).filter(c => councilOk(access, c.id))
    .slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const councilById = new Map(councilRows.map(c => [String(c.id), c]));

  /* المحافظ: صف لكل محفظة ظاهرة في مجلس مسموح */
  const pfRows = new Map();
  for (const n of H.list || []) {
    if (n.level !== 'portfolio' || n.hidden) continue;
    const cn = pathOf(H.nodes, n.key).find(x => x.level === 'council');
    const cid = cn ? String(cn.id) : null;
    if (cid && !councilById.has(cid)) continue;
    if (!cid && access && typeof access.canCouncil === 'function') continue;
    pfRows.set(String(n.id), {
      id: String(n.id), name: n.name || '', color: n.color || null, councilId: cid,
      councilName: cid ? (councilById.get(cid)?.name_ar || cn.name || '') : '',
      health: { late: 0, at_risk: 0, on_track: 0, noplan: 0 }, late: 0, active: 0,
      current: String(n.id) === cur, pinned: pinSet.has(String(n.id))
    });
  }

  /* العناصر: الصحة مجمّعة لكل محفظة، والمشاريع للبحث */
  const projects = [];
  for (const n of H.list || []) {
    if (n.level !== 'item' || n.hidden || !KINDS.has(n.kind)) continue;
    const p = pathOf(H.nodes, n.key);
    const pfn = p.find(x => x.level === 'portfolio');
    const row = pfn && pfRows.get(String(pfn.id));
    let h = null;
    if (row) {
      h = healthOfItem(store, n.raw || {}, today);
      row.health[h] = (row.health[h] || 0) + 1;
      if (!DONE.has(String(n.raw?.status || '').toLowerCase())) row.active++;
    }
    if (q && matches(n.name, q)) {
      /* v6.60: عنصر بلا محفظة يظهر في البحث إن كان مجلسه مسموحاً */
      let councilName = row?.councilName || '';
      if (!row) {
        if (pfn) continue;
        const cn = p.find(x => x.level === 'council');
        const cid = cn ? String(cn.id) : null;
        if (cid ? !councilById.has(cid) : (access && typeof access.canCouncil === 'function')) continue;
        councilName = cid ? (councilById.get(cid)?.name_ar || cn.name || '') : '';
        h = healthOfItem(store, n.raw || {}, today);
      }
      projects.push({ id: String(n.id), name: n.name, pfName: row?.name || '', councilName, health: h, rank: rankMatch(n.name, q) });
    }
  }
  for (const r of pfRows.values()) r.late = r.health.late;
  /* v6.60: ترتيب نتائج المشاريع: تطابق تام ثم بادئة ثم بداية كلمة ثم احتواء */
  projects.sort((a, b) => a.rank - b.rank);
  projects.length = Math.min(projects.length, MAX_PROJECTS);
  projects.forEach(p => delete p.rank);

  const all = [...pfRows.values()];
  const byCouncil = new Map();
  for (const r of all) {
    const k = r.councilId || '';
    if (!byCouncil.has(k)) byCouncil.set(k, []);
    byCouncil.get(k).push(r);
  }

  /* تنبيهات البيانات (المالك فقط): الفارغ والمكرر بالاسم المطبَّع */
  const dataWarnings = [];
  const seen = new Map();
  const hiddenCouncils = new Set();
  for (const c of councilRows) {
    const k = dupKey(c.name_ar);
    const has = (byCouncil.get(String(c.id)) || []).length > 0;
    if (!has) { hiddenCouncils.add(String(c.id)); dataWarnings.push({ kind: 'empty', label: `مجلس فارغ: ${c.name_ar || c.id}` }); }
    if (seen.has(k)) dataWarnings.push({ kind: 'duplicate', label: `مجلس مكرر: ${c.name_ar || c.id} ≈ ${seen.get(k).name_ar || seen.get(k).id}` });
    else seen.set(k, c);
  }

  const councilMatch = (c) => matches(c.name_ar, q);
  const councils = councilRows.filter(c => !hiddenCouncils.has(String(c.id))).map(c => {
    let pfs = (byCouncil.get(String(c.id)) || []).slice().sort(worst);
    /* v6.60: عدد المتأخر من كل محافظ المجلس، لا من نتائج البحث فقط */
    const late = pfs.reduce((s, r) => s + r.late, 0);
    if (q && !councilMatch(c)) pfs = pfs.filter(r => matches(r.name, q));
    const open = !!q || late > 0 || String(c.id) === String(currentCouncil ?? '') || pfs.some(r => r.current);
    return { id: String(c.id), name: c.name_ar || '', icon: c.icon || null, color: c.color || null, open, late, portfolios: pfs, so: c.sort_order ?? 0 };
  }).sort((a, b) => b.late - a.late || a.so - b.so).filter(c => !q || c.portfolios.length || councilMatch(c));

  const pick = (ids) => ids.map(id => pfRows.get(String(id))).filter(Boolean).filter(r => !q || matches(r.name, q));
  return {
    allPortfolios: { count: all.length, late: all.reduce((s, r) => s + r.late, 0) },
    pinned: pick(pinned),
    recent: pick(recent.filter(id => !pinSet.has(String(id)))),
    councils,
    portfolios: q ? all.filter(r => matches(r.name, q)).sort(worst) : [],
    projects: q ? projects : [],
    dataWarnings: isOwner(access) ? dataWarnings : []
  };
}

/* ─── التخزين المحلي (try/catch: الوضع الخاص أو التخزين المحجوب) ─── */
const storage = () => { try { return globalThis.localStorage || null; } catch { return null; } };
function readList(key) {
  try { const v = JSON.parse(storage()?.getItem(key) || 'null'); return Array.isArray(v) ? v.map(String) : null; } catch { return null; }
}
function writeList(key, list) { try { storage()?.setItem(key, JSON.stringify(list)); } catch {} }

/* المثبّتة: إن لم يُحفظ شيء فـ«محفظة النمو» للمالك */
export function getPinned({ portfolios = [], access = null } = {}) {
  const v = readList(PIN_KEY);
  if (v) return v.slice(0, MAX_PINS);
  const g = isOwner(access) ? growthPortfolio(portfolios) : null;
  return g ? [String(g.id)] : [];
}
export function togglePin(pfId, opts = {}) {
  const id = String(pfId);
  const cur = getPinned(opts);
  const next = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id].slice(-MAX_PINS);
  writeList(PIN_KEY, next);
  return next;
}
export const getRecent = () => (readList(RECENT_KEY) || []).slice(0, MAX_RECENT);
export function pushRecent(pfId) {
  const id = String(pfId);
  const next = [id, ...getRecent().filter(x => x !== id)].slice(0, MAX_RECENT);
  writeList(RECENT_KEY, next);
  return next;
}
