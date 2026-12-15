import { brandScopeCouncilIds } from './level-model.js';
/**
 * org-model.js (v6.71)
 * «بيت الكيان»: دوال نقية بلا DOM (مختبرة في tests/org-model.test.mjs).
 * الكيان ← مجالسه (بنوعها) ← محافظه مجمّعة بنوع المحفظة، والصحة والقرارات المنتظرة من الأعمال.
 * الصحة من healthOfItem، والعضوية من pathOf كما في board-model (لا منطق مكرر).
 */

import { pathOf } from './tasks-model.js';
import { healthOfItem } from './health-model.js';
import { financeSource } from './finance-model.js';
import { riyadhToday } from './dates.js';
import { resolveKind, kindList } from './kind-model.js';

const KINDS = new Set(['initiative', 'project']);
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

export function orgSummary(store, oid, { today = riyadhToday(), brandId = null } = {}) {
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
    if (n.level !== 'portfolio' || n.hidden) continue;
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
    if (n.level !== 'item' || n.hidden || !KINDS.has(n.kind)) continue;
    const p = pathOf(H.nodes, n.key);
    const cn = p.find(x => x.level === 'council');
    if (!cn || !cIds.has(String(cn.id))) continue;
    const ov = n.home?.portfolioId ?? n.raw?.portfolio_override_id;   /* S1 */
    const pfId = ov != null && ov !== '' ? String(ov) : String(p.find(x => x.level === 'portfolio')?.id ?? '');
    const h = healthOfItem(store, n.raw || {}, today);
    health[h] = (health[h] || 0) + 1; works++;
    const r = pfById.get(pfId);
    if (r) { r.health[h] = (r.health[h] || 0) + 1; r.n++; }
    const q = String(n.raw?.orbit_decision || '').trim();
    if (q) decisions.push({ id: String(n.id), name: n.name, question: q, councilName: cn.name });
  }
  const cRows = councils.map(c => {
    const kid = resolveKind('council', c, { kinds: ckRaw });
    const k = ckinds.find(x => String(x.id) === String(kid ?? ''));
    return { id: String(c.id), name: c.name_ar, icon: c.icon || null, kind: kid, kindLabel: k?.label_ar || '',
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
