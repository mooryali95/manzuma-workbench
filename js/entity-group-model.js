/**
 * entity-group-model.js  (S3 «الكيان في كل مكان»)
 * مصدر واحد لتجميع أي قائمة في «منظومة قيمة» (القمة): الكيان أولاً بترتيبه (sort_order ثم الاسم)،
 * ثم النوع بترتيب ثابت (المحفظة: تأسيس ← نمو ← رؤية؛ المجلس: تأسيسي ← تنفيذي ← أمناء ← المخصص)،
 * و«بلا كيان» آخراً (مجلس بلا org_id، أو كيانه محذوف/مؤرشف/معطّل، أو عنصر بلا مجلس).
 * داخل كيان لا تجميع بالكيان (isTopLevel يقول متى).
 * دوال نقية بلا DOM (مختبرة في tests/entity-group-model.test.mjs). تقرأ full وحده.
 */
import { resolveKind, kindList } from './kind-model.js';
import { orgsList, liveOrg, resolveLevel } from './level-model.js';
import { resolveHome } from './hierarchy-model.js';

export const NO_ORG = '_no_org';
export const NO_ORG_LABEL = 'بلا كيان';
export const NO_KIND = '_no_kind';
export const NO_KIND_LABEL = 'بلا نوع';

const S = (v) => (v == null ? '' : String(v));
const byId = (rows, id) => (id == null || id === '' ? null : (rows || []).find(r => S(r.id) === S(id)) || null);

/* القمة = المستوى بلا كيان، والكيانات مفعّلة */
export function isTopLevel(store, view, params = {}, effParams = params) {
  if (!store?.orgsEnabled || !store.full) return false;
  try { return !resolveLevel(view, effParams, store.full).orgId; } catch { return false; }
}

/* كيان المجلس الحي أو null */
export function councilOrg(full, councilId) {
  const c = byId(full?.councils, councilId);
  return c ? liveOrg(full, c.org_id) : null;
}

/**
 * groupByEntity(items, getCouncilId, full, opts) → [{ org:{id,name}|null, key, name, kindGroups:[{ kind:{id,label}|null, items }] }]
 * opts.kindType: 'portfolio' (افتراضي) | 'council' | null (بلا تجميع بالنوع: مجموعة واحدة kind=null).
 * opts.getKind(item, council): معرّف النوع؛ الافتراضي: نوع المجلس للـcouncil، ونوع العنصر نفسه (صف محفظة) للـportfolio.
 * opts.getPortfolio(item): صف المحفظة لنوع العنصر (للأعمال والمفاهيم)؛ الافتراضي العنصر نفسه.
 * opts.getOrgId(item): كيان العنصر مباشرة (البراند) بدل كيان مجلسه.
 * opts.keepEmptyOrgs: إظهار الكيانات بلا عناصر (افتراضياً لا).
 * ترتيب العناصر داخل المجموعة كما جاءت (المستدعي يرتّب).
 */
export function groupByEntity(items = [], getCouncilId = (x) => x?.council_id, full = null, opts = {}) {
  const { kindType = 'portfolio', keepEmptyOrgs = false } = opts;
  const kindsRaw = kindType === 'council' ? full?.council_kinds || [] : full?.portfolio_kinds || [];
  const kinds = kindType ? [...kindList(kindType, kindsRaw), ...(opts.extraKinds || []).map(k => ({ id: k.id, label_ar: k.label }))] : [];   /* extraKinds: دلاء إضافية بعد الأنواع (مثل «أعمال بلا محفظة») */
  const kOrder = new Map(kinds.map((k, i) => [S(k.id), i]));
  const getKind = opts.getKind || ((it, council) => kindType === 'council'
    ? resolveKind('council', council || it, { kinds: kindsRaw })
    : resolveKind('portfolio', opts.getPortfolio ? opts.getPortfolio(it) : it, { kinds: kindsRaw, council }));
  const orgs = orgsList(full);
  const groups = new Map(orgs.map((o, i) => [o.id, { org: o, key: o.id, name: o.name, i, buckets: new Map() }]));
  const none = { org: null, key: NO_ORG, name: NO_ORG_LABEL, i: 1e9, buckets: new Map() };
  for (const it of items || []) {
    const cid = getCouncilId(it);
    const council = byId(full?.councils, cid);
    const org = opts.getOrgId ? liveOrg(full, opts.getOrgId(it)) : council ? liveOrg(full, council.org_id) : null;
    const g = (org && groups.get(S(org.id))) || none;
    let kid = null;
    if (kindType) { try { kid = getKind(it, council); } catch { kid = null; } }
    const k = kindType ? (kid != null && kOrder.has(S(kid)) ? S(kid) : NO_KIND) : '';
    if (!g.buckets.has(k)) g.buckets.set(k, []);
    g.buckets.get(k).push(it);
  }
  const out = [...groups.values(), none]
    .filter(g => g.buckets.size || (keepEmptyOrgs && g.org))
    .sort((a, b) => a.i - b.i);
  return out.map(g => ({
    org: g.org, key: g.key, name: g.name,
    kindGroups: [...g.buckets.entries()]
      .sort(([a], [b]) => (kOrder.get(a) ?? 1e9) - (kOrder.get(b) ?? 1e9))
      .map(([k, list]) => ({ kind: k === '' ? null : k === NO_KIND ? { id: NO_KIND, label: NO_KIND_LABEL } : { id: k, label: kinds.find(x => S(x.id) === k)?.label_ar || k }, items: list }))
  }));
}

/* تسطيح المجموعات بترتيبها (للصفحات التي تريد الترتيب وحده) */
export const flattenGroups = (groups) => (groups || []).flatMap(g => g.kindGroups.flatMap(k => k.items));

/**
 * R3: تسمية بالكيان عند الالتباس في القمة: «نمو · منظومة» حين يتكرر الاسم نفسه في أكثر من كيان.
 * يعيد دالة (item) → الاسم المعروض.
 */
export function entityLabeler(items = [], nameOf = (x) => x?.name_ar || x?.name || '', getCouncilId = (x) => x?.council_id, full = null) {
  const orgsByName = new Map();
  const orgOf = (it) => councilOrg(full, getCouncilId(it));
  for (const it of items || []) {
    const n = S(nameOf(it)).trim();
    if (!orgsByName.has(n)) orgsByName.set(n, new Set());
    orgsByName.get(n).add(S(orgOf(it)?.id ?? NO_ORG));
  }
  return (it) => {
    const n = S(nameOf(it)).trim();
    if ((orgsByName.get(n)?.size || 0) < 2) return n;
    const o = orgOf(it);
    return `${n} · ${o ? o.name_ar || '' : NO_ORG_LABEL}`;
  };
}

/* للأعمال والمنتجات والمفاهيم: المجلس والمحفظة من الموطن (resolveHome) */
export function homeAccessors(full) {
  const cache = new Map();
  const home = (row) => {
    if (!row) return {};
    const k = S(row.id);
    if (!cache.has(k)) {
      let h;
      if (row.entity_type === 'مفهوم' || (full?.concepts || []).some(c => S(c.id) === k)) {
        const pf = byId(full?.portfolios, row.portfolio_id);
        h = { portfolioId: pf ? S(pf.id) : null, councilId: S(pf?.council_id ?? row.council_id) || null };
      } else h = resolveHome(row, full);
      cache.set(k, h);
    }
    return cache.get(k);
  };
  return {
    councilOf: (row) => home(row).councilId,
    portfolioOf: (row) => byId(full?.portfolios, home(row).portfolioId)
  };
}
