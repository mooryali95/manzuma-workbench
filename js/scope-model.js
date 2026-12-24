/**
 * scope-model.js (v6.60)
 * نموذج «مبدّل الشارة» — دوال نقية بلا DOM (مختبرة في tests/scope-model.test.mjs).
 * يبني من store.hierarchy: كل المحافظ، المثبّتة، الأخيرة، المجالس وتحتها محافظها (الأسوأ أولاً)،
 * ونتائج المشاريع أثناء البحث فقط، وتنبيهات البيانات (مجالس مكررة أو فارغة) للمالك وحده.
 * الصحة من healthOfItem، وعضوية المحفظة من pathOf (تشمل التجاوز portfolio_override_id في الوضع المسطّح)
 * كما في boardModel، فلا منطق مكرر.
 */

import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { pathOf } from './tasks-model.js';
import { healthOfItem, countedWork } from './health-model.js';
import { normalizeAr } from './tasks-match.js';
import { riyadhToday } from './dates.js';

const KINDS = new Set(['initiative', 'project']);
/* L1: التعريف الواحد للمنجز في metrics.js، ويُستورد من هنا في الواجهة */
export { DONE, isDone } from './metrics.js';
export const PIN_KEY = 'mi_pins';
export const RECENT_KEY = 'mi_recent_pf';
export const MAX_PINS = 9;
export const MAX_RECENT = 5;
export const MAX_PROJECTS = 8;

/* v6.60: أسماء لاتينية معروفة لمجالس عربية — تُعدّ مكررة فقط حين يوجد ربط هنا */
export const COUNCIL_ALIASES = { mahr: 'مهر', manzuma: 'منظومة', manzoma: 'منظومة', basira: 'بصيرة', baseera: 'بصيرة', ruwad: 'رواد', rowad: 'رواد' };   /* v6.71: وبصيرة ورواد */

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

export function scopeModel(store, { pinned = [], recent = [], query = '', currentPf = null, currentCouncil = null, currentOrg = null, access = null, today = riyadhToday() } = {}) {
  const empty = { allPortfolios: { count: 0, councils: 0, works: 0, late: 0, paused: 0 }, pinned: [], recent: [], councils: [], orgs: [], trail: [], projects: [], dataWarnings: [] };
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
      councilName: cid ? fixCouncilName(councilById.get(cid)?.name_ar || cn.name) : '',
      health: { late: 0, at_risk: 0, on_track: 0, noplan: 0, paused: 0 }, late: 0, active: 0,
      paused: !!store.life?.isPaused?.('portfolios', (store.full?.portfolios || []).find(p => String(p.id) === String(n.id))),
      current: String(n.id) === cur, pinned: pinSet.has(String(n.id))
    });
  }

  /* v6.61: عضوية المجلس من المفاهيم والعناصر أيضاً، لا من المحافظ وحدها
     (أعمال مجالس كثيرة تحت مفاهيم لها council_id بلا portfolio_id) */
  const cStat = new Map();
  const statOf = (cid) => {
    if (!cStat.has(cid)) cStat.set(cid, { nodes: 0, works: 0, late: 0, loose: { count: 0, late: 0, active: 0, health: { late: 0, at_risk: 0, on_track: 0, noplan: 0, paused: 0 } } });
    return cStat.get(cid);
  };
  const projects = [];
  for (const n of H.list || []) {
    if (n.hidden || n.level === 'council' || n.level === 'portfolio') continue;
    const p = pathOf(H.nodes, n.key);
    const cn = p.find(x => x.level === 'council');
    const cid = cn ? String(cn.id) : null;
    const allowed = cid ? councilById.has(cid) : !(access && typeof access.canCouncil === 'function');
    if (cid && allowed) statOf(cid).nodes++;
    if (n.level !== 'item' || !KINDS.has(n.kind)) continue;
    const pfn = p.find(x => x.level === 'portfolio');
    const row = pfn && pfRows.get(String(pfn.id));
    let h = null;
    if (row || (!pfn && allowed)) {
      h = healthOfItem(store, n.raw || {}, today);
      const active = countedWork(n.raw || {});   /* C1: المنجز والمغلق كـlevelTally */
      if (row) { row.health[h] = (row.health[h] || 0) + 1; if (active) row.active++; }
      if (cid && allowed) {
        const st = statOf(cid);
        st.works++;
        if (h === 'late') st.late++;
        if (!row) { st.loose.count++; st.loose.health[h] = (st.loose.health[h] || 0) + 1; if (h === 'late') st.loose.late++; if (active) st.loose.active++; }
      }
    }
    if (q && matches(n.name, q)) {
      /* v6.60: عنصر بلا محفظة يظهر في البحث إن كان مجلسه مسموحاً */
      if (!row && (pfn || !allowed)) continue;
      const councilName = row?.councilName || (cid ? fixCouncilName(councilById.get(cid)?.name_ar || cn.name) : '');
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
  for (const c of councilRows) {
    const k = dupKey(c.name_ar);
    const st = cStat.get(String(c.id));
    const has = (byCouncil.get(String(c.id)) || []).length > 0 || (st && st.nodes > 0);
    if (!has) dataWarnings.push({ kind: 'empty', label: `مجلس فارغ: ${fixCouncilName(c.name_ar || c.id)}` });
    if (seen.has(k)) dataWarnings.push({ kind: 'duplicate', label: `مجلس مكرر: ${fixCouncilName(c.name_ar || c.id)} ≈ ${fixCouncilName(seen.get(k).name_ar || seen.get(k).id)}` });
    else seen.set(k, c);
  }

  /* v6.61: كل مجلس مسموح يظهر، ولو بلا محافظ أو فارغاً (التكرار يُنبَّه عليه ولا يُخفى) */
  const councilMatch = (c) => matches(c.name_ar, q);
  const councils = councilRows.map(c => {
    let pfs = (byCouncil.get(String(c.id)) || []).slice().sort(worst);
    const st = cStat.get(String(c.id)) || statOf(String(c.id));
    const pfCount = pfs.length;
    /* v6.60: عدد المتأخر من كل أعمال المجلس، لا من نتائج البحث فقط */
    const late = pfs.reduce((s, r) => s + r.late, 0) + st.loose.late;
    if (q && !councilMatch(c)) pfs = pfs.filter(r => matches(r.name, q));
    const open = pfCount > 0 && (!!q || late > 0 || String(c.id) === String(currentCouncil ?? '') || pfs.some(r => r.current));
    return { id: String(c.id), orgId: c.org_id != null ? String(c.org_id) : null, kind: c.kind || null, name: fixCouncilName(c.name_ar), icon: c.icon || null, color: c.color || null, open, late,
      portfolios: pfs, pfCount, works: st.works, loose: st.loose, empty: !pfCount && !st.nodes,
      current: String(c.id) === String(currentCouncil ?? ''), so: c.sort_order ?? 0 };
  }).sort((a, b) => b.late - a.late || a.so - b.so).filter(c => !q || c.portfolios.length || matches(c.name, q));

  const pick = (ids) => ids.map(id => pfRows.get(String(id))).filter(Boolean).filter(r => !q || matches(r.name, q));

  /* v6.71: المستوى الثاني «الكيان»: الكيانات الظاهرة (منحة الكيان أو مجلس داخله) بترتيبها */
  const orgOk = (id) => !access || typeof access.canOrg !== 'function' || access.canOrg(id) !== false;
  const orgsAll = (store.orgs || []).filter(o => orgOk(o.id))
    .slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map(o => {
      const cs = councils.filter(c => c.orgId === String(o.id));
      return { id: String(o.id), name: o.name_ar || '', councils: cs.length, late: cs.reduce((x, c) => x + c.late, 0),
        current: String(o.id) === String(currentOrg ?? '') };
    })
    .filter(o => o.councils > 0 || isOwner(access));
  /* مسار المستويات الأربعة: المجموعة ← الكيان ← المجلس ← المحفظة */
  const curC = currentCouncil != null ? councils.find(c => c.id === String(currentCouncil)) : (cur ? councils.find(c => c.portfolios.some(r => r.current)) || null : null);
  const orgId = currentOrg != null ? String(currentOrg) : curC?.orgId || null;
  const curOrg = orgId ? orgsAll.find(o => o.id === orgId) || null : null;
  const curPf = cur ? pfRows.get(cur) || null : null;
  const trail = [{ level: 'group', id: null, name: 'المجموعة' }];
  if (curOrg) trail.push({ level: 'org', id: curOrg.id, name: curOrg.name });
  if (curC) trail.push({ level: 'council', id: curC.id, name: curC.name });
  if (curPf) trail.push({ level: 'portfolio', id: curPf.id, name: curPf.name });
  const orgs = orgsAll.filter(o => !q || matches(o.name, q));   /* البحث يرشّح القائمة لا المسار */
  return {
    orgs, trail,
    allPortfolios: { count: all.length, councils: councils.length, paused: all.filter(r => r.paused).length,
      works: [...cStat.values()].reduce((s, x) => s + x.works, 0),
      late: all.reduce((s, r) => s + r.late, 0) + [...cStat.values()].reduce((s, x) => s + x.loose.late, 0) },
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

/* v6.61: المثبّتة ما ثبّته المستخدم صراحة فقط (لا تثبيت افتراضي)، فيختفي القسم حين يكون فارغاً */
export function getPinned() {
  return (readList(PIN_KEY) || []).slice(0, MAX_PINS);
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
