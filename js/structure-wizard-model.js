/**
 * structure-wizard-model.js (v6.71)
 * «معالج الهيكل»: يقترح الكيانات من المجالس الحالية دون حذف شيء. دوال نقية بلا DOM (مختبرة).
 *
 * قرار المالك (OWNER_MAP): منظومة، وبصيرة، ومهر كيانات مستقلة؛ رواد براند تحت منظومة
 * (ومجلسه يبقى كما هو ويُلحق بكيان منظومة). المجلس غير المعروف يصير كياناً باسمه (اقتراح).
 * المجلس الذي له org_id لا يُقترح له شيء، فإعادة التشغيل لا تقترح ما طُبّق.
 *
 * الخرج خطة واحدة تُطبَّق دفعة واحدة (store.applyStructure) مع تراجع:
 *   { orgsToCreate, brandsToCreate, councilPatches[{id, org_id, kind, prev}], portfolioPatches, brandPatches, rows }
 */

import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { dupKey } from './scope-model.js';

/* المفتاح المطبَّع ← الكيان. brandOf: المجلس براند تحت كيان آخر */
export const OWNER_MAP = {
  [dupKey('منظومة')]: { org: 'منظومة', name_ar: 'منظومة الخبرة', has_finance: true, sort_order: 1 },
  [dupKey('بصيرة')]:  { org: 'بصيرة', name_ar: 'بصيرة', has_finance: false, sort_order: 2 },
  [dupKey('مهر')]:    { org: 'مهر', name_ar: 'مهر', has_finance: false, sort_order: 3 },
  [dupKey('رواد')]:   { brandOf: 'منظومة', brand: 'رواد' }
};

/* «المجلس التنفيذي لمنظومة» ← منظومة؛ نبحث عن أي مفتاح معروف داخل الاسم المطبَّع */
const STOP = ['المجلس', 'مجلس', 'التنفيذي', 'تنفيذي', 'الأمناء', 'أمناء', 'التأسيس', 'تأسيس', 'لمنظومة'];
export function councilKey(name) {
  const full = dupKey(name);
  for (const k of Object.keys(OWNER_MAP)) if (full.includes(k)) return k;
  /* بلا كلمات المجلس العامة: «مجلس بصيرة» ← بصيرة */
  const words = String(name || '').split(/\s+/).filter(w => w && !STOP.includes(w.replace(/^ل/, '')) && !STOP.includes(w));
  return words.length ? dupKey(words.join(' ')) : full;
}

/* نوع المجلس من اسمه، وإلا «تنفيذي» */
export function inferCouncilKind(name) {
  const n = String(name || '');
  if (/أمناء|امناء/.test(n)) return 'trustees';
  if (/تأسيس|تاسيس/.test(n)) return 'founding';
  return 'exec';
}
/* نوع المحفظة من اسمها، وإلا قرينة نوع مجلسها */
export function inferPortfolioKind(name, councilKind, kinds = []) {
  const n = String(name || '');
  if (/نمو/.test(n)) return 'growth';
  if (/رؤية|رؤيه|الرؤية/.test(n)) return 'vision';
  if (/تأسيس|تاسيس/.test(n)) return 'founding';
  const paired = kinds.find(k => k.paired_council_kind === councilKind);
  return paired?.id || ({ exec: 'growth', founding: 'founding', trustees: 'vision' }[councilKind] || null);
}

const slug = (s) => 'org_' + dupKey(s).replace(/[^\p{L}\p{N}]+/gu, '').slice(0, 24);

/**
 * proposeOrgs({ councils, portfolios, brands, orgs, portfolioKinds }, { idOf }) → plan
 * idOf(name) يولّد معرّف الكيان الجديد (افتراضياً ثابت من الاسم كي تبقى الخطة قابلة للاختبار).
 */
export function proposeOrgs({ councils = [], portfolios = [], brands = [], orgs = [], portfolioKinds = [] } = {}, { idOf = slug, brandIdOf = (n) => 'brand_' + slug(n).slice(4) } = {}) {
  const orgsToCreate = [], brandsToCreate = [], councilPatches = [], portfolioPatches = [], brandPatches = [], rows = [];
  const live = (orgs || []).filter(o => !o.deleted_at);
  const byKey = new Map(live.map(o => [dupKey(o.name_ar), o]));
  /* الكيان بالاسم: القائم أولاً، ثم المقترح في هذه الخطة */
  const ensureOrg = (key, spec) => {
    const hit = byKey.get(dupKey(spec.name_ar)) || byKey.get(key);
    if (hit) return { id: hit.id, name_ar: hit.name_ar, isNew: false };
    const o = { id: idOf(spec.name_ar), name_ar: spec.name_ar, kind: 'company', has_finance: !!spec.has_finance,
      sort_order: spec.sort_order ?? (live.length + orgsToCreate.length + 1) };
    orgsToCreate.push(o);
    byKey.set(dupKey(o.name_ar), o); byKey.set(key, o);
    return { id: o.id, name_ar: o.name_ar, isNew: true };
  };
  const councilOrg = new Map();
  const sorted = (councils || []).filter(c => !c.deleted_at).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  /* الكيانات المعروفة أولاً كي يجد «رواد» كيان منظومة */
  const known = (c) => { const m = OWNER_MAP[councilKey(c.name_ar)]; return m?.org ? 0 : m?.brandOf ? 2 : 1; };
  for (const c of sorted.slice().sort((a, b) => known(a) - known(b))) {
    const kind = c.kind || inferCouncilKind(c.name_ar);
    if (c.org_id) { councilOrg.set(String(c.id), String(c.org_id)); continue; }
    const key = councilKey(c.name_ar);
    const m = OWNER_MAP[key];
    let org, note = '', proposal = false;
    if (m?.org) org = ensureOrg(key, m);
    else if (m?.brandOf) {
      const parent = OWNER_MAP[dupKey(m.brandOf)];
      org = ensureOrg(dupKey(m.brandOf), parent);
      const b = (brands || []).find(x => !x.deleted_at && dupKey(x.name) === dupKey(m.brand));
      if (b) { if (String(b.org_id ?? '') !== String(org.id)) brandPatches.push({ id: b.id, org_id: org.id, prev: { org_id: b.org_id ?? null } }); }
      else if (!brandsToCreate.some(x => dupKey(x.name) === dupKey(m.brand))) brandsToCreate.push({ id: brandIdOf(m.brand), name: m.brand, org_id: org.id, sort_order: (brands || []).length + 1 });
      note = `براند «${m.brand}» تحت ${org.name_ar}`;
    } else {
      const name = String(c.name_ar || '').replace(/^(المجلس التنفيذي|مجلس|المجلس)\s*(ل|-)?\s*/u, '').trim() || c.name_ar;
      org = ensureOrg(key, { name_ar: name, has_finance: false });
      proposal = true; note = 'اقتراح';
    }
    councilOrg.set(String(c.id), String(org.id));
    councilPatches.push({ id: c.id, org_id: org.id, kind, prev: { org_id: c.org_id ?? null, kind: c.kind ?? null } });
    rows.push({ councilId: c.id, councilName: fixCouncilName(c.name_ar), orgId: org.id, orgName: org.name_ar, newOrg: org.isNew, kind, note, proposal });
  }
  for (const p of portfolios || []) {
    if (p.deleted_at || p.kind) continue;
    const c = sorted.find(x => String(x.id) === String(p.council_id));
    const ck = councilPatches.find(x => String(x.id) === String(p.council_id))?.kind || c?.kind || inferCouncilKind(c?.name_ar);
    const k = inferPortfolioKind(p.name_ar, ck, portfolioKinds);
    if (k) portfolioPatches.push({ id: p.id, kind: k, prev: { kind: null } });
  }
  /* البراند يتبع كيان مجلسه (إن كان للبراند مجلس) */
  for (const b of brands || []) {
    if (b.deleted_at || b.org_id || brandPatches.some(x => x.id === b.id)) continue;
    const o = b.council_id != null ? councilOrg.get(String(b.council_id)) : null;
    if (o) brandPatches.push({ id: b.id, org_id: o, prev: { org_id: null } });
  }
  return { orgsToCreate, brandsToCreate, councilPatches, portfolioPatches, brandPatches, rows };
}

/* هل في الخطة ما يُطبَّق؟ */
export const planSize = (p) => !p ? 0 : (p.orgsToCreate.length + p.brandsToCreate.length + p.councilPatches.length + p.portfolioPatches.length + p.brandPatches.length);

/* تعديل المالك لاختيار كيان مجلس قبل التأكيد (orgId قائم أو مقترح في الخطة) */
export function reassign(plan, councilId, orgId) {
  const out = { ...plan, councilPatches: plan.councilPatches.map(p => String(p.id) === String(councilId) ? { ...p, org_id: orgId } : p),
    rows: plan.rows.map(r => String(r.councilId) === String(councilId) ? { ...r, orgId } : r) };
  /* الكيان المقترح الذي لم يعد له مجلس لا يُنشأ */
  const used = new Set(out.councilPatches.map(p => String(p.org_id)));
  for (const b of out.brandsToCreate) used.add(String(b.org_id));
  out.orgsToCreate = plan.orgsToCreate.filter(o => used.has(String(o.id)));
  return out;
}
