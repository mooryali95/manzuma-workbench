/**
 * home-model.js (S5 «دمج المكرر»)
 * بطاقة لكل كيان بترتيبه، و«بلا كيان» آخراً: أرقام صف الكيان في «الكيانات» (#councils) ورأس صفحته (#org).
 *  البطاقة: المجالس واكتمال مقاعدها، المحافظ بعدّها لكل نوع، البراندات بنوع علاقتها،
 *  الأعمال المشتركة (🔗)، و«🌱 أنشأه». بلا مبالغ مالية.
 * نموذج نقي فوق orgLens (lenses-model) فلا يتكرر الحساب؛ لا DOM ولا متجر.
 */
import { orgLens, NO_ORG } from './lenses-model.js';
import { orgBrandGroups } from './brand-journey-model.js';
import { lifeOf } from './lifecycle-model.js';
import { creatorLine } from './data-setup-model.js';

const S = (v) => (v == null ? '' : String(v));

/* رابط «رتّب بياناتك» في الإدارة (بطاقة الإعداد) */
export const SETUP_HREF = '#build?at=setup';

/**
 * homeCards(full, opts) → [{ id, name, noOrg, councils:{ n, complete, confirmed, total, list }, kinds:[{ id, label, pfs, n }],
 *   pfs, brands:[{ id, name, rel, own, href }], shared, works, creator, href }]
 * opts كما في lensContext (today، councils، orgs، councilKinds، portfolioKinds، healthOf، statusOf).
 */
export function homeCards(full, opts = {}) {
  const life = lifeOf(full);
  const cards = orgLens(full, opts).map(o => {
    const noOrg = o.id === NO_ORG;
    const cs = o.councils || [];
    const brands = noOrg ? [] : orgBrandGroups(full, o.id, life).flatMap(g => g.brands.map(b => ({
      id: S(b.id), name: b.name_ar || b.name || '', rel: g.label, own: S(b.org_id) === S(o.id),
      href: '#brands?' + new URLSearchParams({ b: S(b.id), f_o: o.id, f_b: S(b.id) })
    })));
    const org = noOrg ? null : (full?.orgs || []).find(x => S(x.id) === o.id) || null;
    return {
      id: o.id, name: o.name, noOrg,
      councils: { n: cs.length, complete: cs.filter(c => c.seats.total > 0 && c.seats.confirmed >= c.seats.total).length,
        confirmed: cs.reduce((s, c) => s + (c.seats.confirmed || 0), 0), total: cs.reduce((s, c) => s + (c.seats.total || 0), 0),
        list: cs.map(c => ({ id: c.id, name: c.name, kindLabel: c.kindLabel, seats: c.seats })) },
      kinds: (o.kinds || []).map(k => ({ id: k.id, label: k.label, pfs: k.pfs || 0, n: k.n || 0 })),
      pfs: (o.kinds || []).reduce((s, k) => s + (k.pfs || 0), 0),
      brands, shared: o.shared || 0, works: o.works || 0,
      creator: org ? creatorLine(full, org) : '',
      href: noOrg ? SETUP_HREF : `#org?o=${encodeURIComponent(o.id)}&f_o=${encodeURIComponent(o.id)}`
    };
  });
  /* «بلا كيان» آخراً دائماً */
  return [...cards.filter(c => !c.noOrg), ...cards.filter(c => c.noOrg)];
}
