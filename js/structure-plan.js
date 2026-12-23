import { resolveHome } from './hierarchy-model.js';
import { normName } from './resources-model.js';
import { lifeOf } from './lifecycle-model.js';
import { activeOn } from './governance-model.js';
import { uid } from './models.js';
import { riyadhToday } from './dates.js';

export const oversightRoles = { oversight: 'إشراف', advisory: 'استشارة', founding: 'تأسيس', trustees: 'أمناء' };
const live = r => r && !r.deleted_at && r.is_active !== false && r.status !== 'archived';
export function associatedCouncils(full, orgId) {
  const life = lifeOf(full);   /* مجلس كيان مؤرشف مؤرشف معه */
  return (full.council_orgs || []).filter(r => r.org_id === orgId && activeOn(r)).flatMap(r => {
    const c = full.councils?.find(c => c.id === r.council_id && live(c) && life.isLive('councils', c));
    return c && c.org_id !== orgId ? [{ council: c, role: oversightRoles[r.role], linkId: r.id }] : [];
  });
}

export function structureOps(full, draft, makeId = uid) {
  const name = draft.name?.trim();
  if (!normName(name)) throw new Error('اكتب اسم الكيان');
  if (full.orgs?.some(o => !o.deleted_at && normName(o.name_ar) === normName(name))) throw new Error('يوجد كيان بهذا الاسم. راجع الكيان القائم قبل الإنشاء');
  const id = makeId('org');
  const ops = [];
  const add = (table, record) => ops.push({ op: 'create', table, record });
  add('orgs', { id, name_ar: name, kind: 'company', status: 'active', sort_order: (full.orgs?.length || 0) + 1, has_finance: false });
  const seen = new Set();
  for (const [i, row] of draft.rows.entries()) {
    const existing = row.existing && full.councils?.find(c => c.id === row.existing && live(c));
    const label = existing ? existing.name_ar : row.name?.trim();
    const key = existing ? 'id:' + existing.id : 'name:' + normName(label);
    if (!label || !normName(label) || seen.has(key)) throw new Error('راجع اسم المجلس والتكرار في السطر ' + (i + 1));
    seen.add(key);
    if (row.existing) {
      if (!existing || !full.features?.governance || !Object.hasOwn(oversightRoles, row.role)) throw new Error('راجع المجلس المرتبط وصفته');
      add('council_orgs', { id: makeId('co'), org_id: id, council_id: existing.id, role: row.role, source: 'setup', valid_from: riyadhToday() });
      continue;
    }
    if (row.kind && !full.council_kinds?.some(k => !k.deleted_at && k.id === row.kind)) throw new Error('اختر نوع مجلس متاحاً');
    const n = Number(row.count);
    if (!Number.isInteger(n) || n < 1 || n > 30) throw new Error('عدد المقاعد من ١ إلى ٣٠');
    const cid = makeId('council');
    add('councils', { id: cid, org_id: id, name_ar: label, kind: row.kind || null, seat_count: n, icon: '🏛',
      sort_order: (full.councils?.length || 0) + i + 1, is_active: true, status: 'active' });
    if (row.portfolio) {
      const pf = full.portfolio_kinds?.find(k => !k.deleted_at && k.id === row.portfolio);
      if (!pf) throw new Error('اختر نوع محفظة متاحاً');
      add('portfolios', { id: makeId('pf'), council_id: cid, kind: pf.id, key: pf.id, name_ar: 'محفظة ' + pf.label_ar, sort_order: 1, is_active: true, status: 'active' });
    }
  }
  return ops;
}

/* لا يُستخدم تشخيص الفروق في الحساب أو في منح الوصول. */
export function homeReview(full, history = null) {
  const concepts = new Map((full.concepts || []).filter(live).map(c => [String(c.id), c]));
  const councils = new Set((full.councils || []).filter(live).map(c => String(c.id)));
  const portfolios = new Set((full.portfolios || []).filter(live).map(p => String(p.id)));
  const recorded = new Map((history || []).filter(r => !r.valid_until).map(r => [String(r.item_id), r]));
  const result = { matched: 0, unresolved: [], mismatch: [], changed: [] };
  for (const table of ['products', 'initiatives', 'projects']) for (const item of full[table] || []) {
    if (!live(item)) continue;
    const h = resolveHome(item, full), ledger = recorded.get(String(item.id));
    const previous = concepts.get(String(item.parent_id))?.council_id ?? null;
    const entry = { id: item.id, name: item.name || item.name_ar || item.id, previous, current: h.councilId,
      source: ledger?.source || (item.portfolio_override_id ? 'override' : 'inherited') };
    if (!councils.has(h.councilId) || (h.portfolioId && !portfolios.has(h.portfolioId))) result.unresolved.push(entry);
    else if (history && (!ledger || ledger.council_id !== h.councilId || ledger.portfolio_id !== h.portfolioId)) result.mismatch.push(entry);
    else if (previous !== h.councilId) result.changed.push(entry);
    else result.matched++;
  }
  return result;
}
