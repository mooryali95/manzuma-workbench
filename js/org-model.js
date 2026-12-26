import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { brandScopeCouncilIds } from './level-model.js';
/**
 * org-model.js (v6.71)
 * «بيت الكيان»: دوال نقية بلا DOM (مختبرة في tests/org-model.test.mjs).
 * الكيان ← مجالسه (بنوعها) ← محافظه مجمّعة بنوع المحفظة، والصحة والقرارات المنتظرة من الأعمال.
 * الصحة من healthOfItem، والعضوية من pathOf كما في board-model (لا منطق مكرر).
 */

import { parseFilters } from './filters.js';
import { pathOf, workBrand } from './tasks-model.js';
import { healthOfItem, isDone } from './health-model.js';
import { financeSource } from './finance-model.js';
import { riyadhToday } from './dates.js';
import { activeFilter } from './context-model.js';
import { resolveKind, kindList } from './kind-model.js';
import { myTasks } from './task-core.js';

export const ORG_KIND_LABEL = { company: 'شركة', nonprofit: 'غير ربحي', brand_house: 'بيت براندات', other: 'أخرى' };

const KINDS = new Set(['product', 'initiative', 'project']);
const blank = () => ({ late: 0, at_risk: 0, on_track: 0, noplan: 0, paused: 0 });

/* عناصر مصفوفة مجمّعة بمفتاح النوع، بترتيب قائمة الأنواع، و«بلا نوع» آخراً */
export function groupByKind(rows = [], kinds = [], keyOf = (r) => r.kind) {
  const order = new Map(kinds.map((k, i) => [String(k.id), i]));
  const m = new Map();
  for (const r of rows) {
    const k = keyOf(r) != null && order.has(String(keyOf(r))) ? String(keyOf(r)) : '_none';
    if (!m.has(k)) {
      const def = kinds.find(x => String(x.id) === k);
      m.set(k, { id: k, label: def?.label_ar || 'بلا نوع', color: def?.color || null, rows: [] });
    }
    m.get(k).rows.push(r);
  }
  return [...m.values()].sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));
}

/* P1a: keep = مرشّح شريط السياق (الفترة والوسوم)، فأعداد الكيان هنا = الملخص والكيانات */
export function orgSummary(store, oid, { today = riyadhToday(), brandId = null, keep = activeFilter() } = {}) {
  const org = store?.orgById?.(oid) || (store?.full?.orgs || []).find(o => String(o.id) === String(oid)) || null;
  if (!org) return null;
  const ids = brandId ? new Set(brandScopeCouncilIds(store.full, brandId, oid)) : null;
  const councils = (store.councils || []).filter(c => String(c.org_id ?? '') === String(oid) && (!ids || ids.has(String(c.id))));
  const cIds = new Set(councils.map(c => String(c.id)));
  const ckRaw = store.councilKinds || [], pkRaw = store.portfolioKinds || [];
  const ckinds = kindList('council', ckRaw), pkinds = kindList('portfolio', pkRaw);   /* S1 */
  const H = store.hierarchy;
  const pfs = [];
  const pfById = new Map();
  for (const n of H?.list || []) {
    if (n.level !== 'portfolio' || n.hidden || n.archived) continue;
    const cn = pathOf(H.nodes, n.key).find(x => x.level === 'council');
    if (!cn || !cIds.has(String(cn.id))) continue;
    const raw = (store.full?.portfolios || []).find(p => String(p.id) === String(n.id)) || {};
    const row = { id: String(n.id), name: n.name, color: n.color || raw.color || null, kind: resolveKind('portfolio', raw, { kinds: pkRaw, council: (store.full?.councils || []).find(c => String(c.id) === String(cn.id)) }),
      councilId: String(cn.id), councilName: cn.name, health: blank(), n: 0 };
    pfs.push(row); pfById.set(row.id, row);
  }
  const health = blank();
  let works = 0;
  const decisions = [];
  for (const n of H?.list || []) {
    if (n.level !== 'item' || n.hidden || n.archived || !KINDS.has(n.kind)) continue;
    const p = pathOf(H.nodes, n.key);
    const cn = p.find(x => x.level === 'council');
    if (!cn || !cIds.has(String(cn.id))) continue;
    if (brandId && workBrand(n, store.full.councils?.find(c => c.id === cn.id)) !== brandId) continue;
    const ov = n.home?.portfolioId ?? n.raw?.portfolio_override_id;   /* S1 */
    const pfId = ov != null && ov !== '' ? String(ov) : String(p.find(x => x.level === 'portfolio')?.id ?? '');
    if (keep && !keep(n.raw)) continue;
    if (isDone(n.raw)) continue;   /* P1a: المنجز والمغلق خارج العدّ كالملخص (countedWork) */
    const h = healthOfItem(store, n.raw || {}, today);
    health[h] = (health[h] || 0) + 1; works++;
    const r = pfById.get(pfId);
    if (r) { r.health[h] = (r.health[h] || 0) + 1; r.n++; }
    const q = String(n.raw?.orbit_decision || '').trim();
    if (q) decisions.push({ id: String(n.id), name: n.name, question: q, councilName: cn.name });
  }
  if (brandId) {
    const selected = store.brands?.find(b => b.id === brandId)?.portfolio_id;
    for (let i = pfs.length - 1; i >= 0; --i) {
      const p = pfs[i];
      if (!p.n && p.id !== selected && !store.full.councils?.some(c=>c.id===p.councilId && c.brand_id===brandId)) pfs.splice(i,1);
    }
  }
  const cRows = councils.map(c => {
    const kid = resolveKind('council', c, { kinds: ckRaw });
    const k = ckinds.find(x => String(x.id) === String(kid ?? ''));
    return { id: String(c.id), name: fixCouncilName(c.name_ar), icon: c.icon || null, kind: kid, kindLabel: k?.label_ar || '',
      portfolios: pfs.filter(p => p.councilId === String(c.id)).length };
  });
  return {
    org, finance: financeSource(org),
    councils: cRows, councilsByKind: groupByKind(cRows, ckinds),
    portfolios: pfs, portfoliosByKind: groupByKind(pfs, pkinds),
    brands: (store.brands || []).filter(b => brandId ? String(b.id) === String(brandId) : String(b.org_id ?? '') === String(oid)).map(b => ({ id: String(b.id), name: b.name, color: b.color || null })),
    health, works, decisions
  };
}

/* تعتمد كل مناظير النظرة على شجرة الأعمال الحية ذاتها. لا تنتقل مهام مجلس
   كامل إلى براند لمجرد أن أحد أعمال ذلك المجلس موسوم به. */
export function overviewRows(store, oid, params = {}) {
  const f = store.full;
  const bid = params.f_b;
  const filters = parseFilters(params);
  const permitted = bid ? new Set(brandScopeCouncilIds(f,bid,oid)) : null;
  const all = store.councils.filter(c => !c._virtual && (!oid || c.org_id === oid) && (!permitted || permitted.has(c.id)));
  const byId = new Map(all.map(c => [c.id,c]));
  const selected = store.brands.find(b=>b.id===bid);
  const brandPfs = new Set([selected?.portfolio_id]);
  const items = [];
  for (const n of store.hierarchy.list) {
    if (n.level !== 'item' || n.hidden || n.archived) continue;
    const parent = byId.get(n.home?.councilId);
    if (!parent) continue;
    const brand = workBrand(n,parent);
    if (bid && brand!==bid) continue;
    if (filters.e.length && !pathOf(store.hierarchy.nodes,n.key).some(a=>a.entityId && filters.e.includes(String(a.entityId)))) continue;
    brandPfs.add(n.home.portfolioId);
    items.push({...n.raw,brand_id:brand,home:n.home});
  }
  const pool = (f.portfolios || []).filter(p => p.is_active !== false && store.life.isLive('portfolios',p) && byId.has(p.council_id)
    && (!bid || brandPfs.has(p.id) || byId.get(p.council_id).brand_id===bid));
  const selectedPf = new Set(filters.pf);
  /* المعرّف غير المتاح يظل شرطاً في الرابط. حذفه قد يحوّل نتيجة فارغة إلى كل المجالس. */
  const selectedCouncils = new Set(filters.c);
  const matched = pool.filter(p=>!selectedPf.size || selectedPf.has(p.id));
  const owners = new Set(matched.map(p=>p.council_id));
  const councils = all.filter(c=>(!selectedCouncils.size || selectedCouncils.has(c.id)) && (!selectedPf.size || owners.has(c.id)));
  const allowed = new Set(councils.map(c=>c.id));
  const council = (selectedPf.size || selectedCouncils.size) && councils.length===1 ? councils[0] : null;
  const portfolios = matched.filter(p=>allowed.has(p.council_id));
  const pf = selectedPf.size===1 ? portfolios[0] || null : null;
  const works = items.filter(w=>allowed.has(w.home.councilId) && (!selectedPf.size || selectedPf.has(w.home.portfolioId)));
  const taskCouncils = selectedPf.size || filters.e.length ? [] : councils.filter(c => !bid || c.brand_id===bid);
  const taskPfs = filters.e.length ? [] : portfolios.filter(p => !bid || p.id===selected?.portfolio_id || byId.get(p.council_id)?.brand_id===bid);
  const taskBrands = selectedCouncils.size || selectedPf.size || filters.e.length ? [] : store.brands.filter(b => bid ? b.id===bid : !oid || b.org_id===oid);
  const targets = new Set([...taskCouncils.map(c=>'council:'+c.id), ...taskPfs.map(p=>'portfolio:'+p.id),
    ...taskBrands.map(b=>'brand:'+b.id), ...works.map(w=>'item:'+w.id)]);
  if (!bid) for (const line of f.concepts || []) {
    const parent = line.portfolio_id ? 'portfolio:'+line.portfolio_id : 'council:'+line.council_id;
    if (line.is_active!==false && store.life.isLive('concepts',line) && targets.has(parent)) targets.add('concept:'+line.id);
  }
  const tasks = myTasks(store).filter(t => targets.has(t.link_level+':'+t.link_id));
  return {oid,all,byId,pool,works,council,pf,councils,portfolios,tasks,bid,taskPfs,taskBrands,taskCouncils,selectedPf,selectedCouncils};
}
