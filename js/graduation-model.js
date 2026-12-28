/**
 * graduation-model.js  (N3 «تخرّج المنتج إلى كيان»)
 * دوال نقية: خطة تخرّج منتج إلى كيان جديد دفعة واحدة، تُطبَّق بـStore._applyOps (عبر applySetupOps)
 * فتُرجعها «تراجع» كاملة (undoStructure: الأعمدة تعود لقيمها، والمنشأ يُختم محذوفاً).
 *
 * المنتج = عمل في wb_items بنوع «منتج» (products). يبقى في كيانه الأم ويحمل graduated_to_org_id.
 * الكيان الجديد: created_by_org_id = الكيان الأم (v6_105)، born_from_item_id، born_relation، born_at (v6_111).
 * الهيكل: القالب القياسي (TEMPLATE في store.js: تنفيذي/نمو · تأسيس/تأسيس · أمناء/رؤية).
 *   المجلس التأسيسي للمنتج (مجلس موطنه إن كان نوعه «تأسيس»، أو ما يُختار صراحة) ينتقل إلى الكيان الجديد
 *   بدل إنشاء مجلس تأسيس مكرر (ومعه كل ما فيه).
 * الأعمال المختارة ← محفظة الكيان الجديد من النوع نفسه (portfolio_override_id)، وإلا «تأسيس».
 * مهام المنتج المختارة ← مهام الكيان (link_level 'org'، pf_kind founding) — تحتاج orgTasks (v6_110).
 * مختبر في tests/graduation-model.test.mjs.
 */

import { TEMPLATE } from './store.js';
import { resolveHome } from './hierarchy-model.js';
import { resolvePortfolioKind } from './kind-model.js';
import { count } from './ar.js';
import { buildJourney } from './journey-model.js';   /* N4 */

export const RELATIONS = [
  { id: 'born_from',  label: 'نشأ من' },
  { id: 'subsidiary', label: 'تابع لـ' },
  { id: 'powered_by', label: 'بدعم من' }
];
export const RELATION_LABEL = Object.fromEntries(RELATIONS.map(r => [r.id, r.label]));
const KINDS = ['founding', 'growth', 'vision'];
const WORK_TABLES = ['initiatives', 'projects'];

const S = (v) => (v == null ? '' : String(v));
const find = (rows, id) => (id == null ? null : (rows || []).find(r => S(r.id) === S(id)) || null);
const live = (r) => r && !r.deleted_at && r.is_active !== false && r.status !== 'archived';
const defUid = (p) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export const isGraduated = (full, product) => {
  const o = find(full?.orgs, product?.graduated_to_org_id);
  return !!(o && !o.deleted_at);
};
export const isWorkDone = (w) => !!w?.deleted_at || w?.status === 'archived' || !!w?.done_at || w?.orbit_stage === 'handover';

function pfKind(full, pid) {
  const p = find(full.portfolios, pid);
  if (!p) return null;
  const k = resolvePortfolioKind(p, { kinds: full.portfolio_kinds || [], council: find(full.councils, p.council_id) });
  return KINDS.includes(k) ? k : null;
}

/* مجلس المنتج التأسيسي المرشّح: مجلس موطنه إن كان نوعه «تأسيس» */
export function foundingCandidate(full, product) {
  const cid = resolveHome(product, full).councilId;
  const c = find(full?.councils, cid);
  return c && live(c) && c.kind === 'founding' ? S(c.id) : null;
}

/* الكيان الأم: كيان مجلس موطن المنتج */
export function parentOrgOf(full, product) {
  const c = find(full?.councils, resolveHome(product, full).councilId);
  return c?.org_id != null ? find(full.orgs, c.org_id) : null;
}

/* المرشحون للنقل: أعمال المنتج ومهامه، والافتراضي المحدد: المفتوح منها */
export function candidates(full, productId, { tasks: written = full?.tasks } = {}) {
  const f = full || {};
  const works = [];
  for (const t of WORK_TABLES) for (const w of f[t] || []) {
    if (w.deleted_at || w.is_active === false) continue;
    if (resolveHome(w, f).productId !== S(productId)) continue;
    works.push({ id: S(w.id), table: t, name: w.name || w.name_ar || '', done: isWorkDone(w), kind: pfKind(f, resolveHome(w, f).portfolioId) || 'founding' });
  }
  const tasks = (written || []).filter(t => t.link_level === 'item' && S(t.link_id) === S(productId) && !t.deleted_at)
    .map(t => ({ id: S(t.id), name: t.title || t.name || '', done: !!t.done }));
  return { works, tasks };
}

/**
 * planGraduation(full, productId, opts) → { ok, error?, orgId, ops, counts, preview, moves }
 * opts: { name, relation, template=true, moveWorkIds?, moveTaskIds?, foundingCouncilId? (undefined=المرشح، null=لا شيء),
 *         orgTasks=true, now, uid }
 */
export function planGraduation(full, productId, opts = {}) {
  const f = full || {};
  const product = find(f.products, productId);
  if (!product || product.deleted_at) return { ok: false, error: 'المنتج غير موجود' };
  if (isGraduated(f, product)) return { ok: false, error: 'تخرّج هذا المنتج من قبل' };
  const name = S(opts.name).trim();
  if (!name) return { ok: false, error: 'اسم الكيان مطلوب' };
  const relation = RELATION_LABEL[opts.relation] ? opts.relation : 'born_from';
  const uid = opts.uid || defUid;
  const now = opts.now || new Date().toISOString();
  const parent = parentOrgOf(f, product);
  const cand = candidates(f, productId, { tasks: opts.tasks || f.tasks });   /* opts.tasks: ما كتبه المستخدم وحده */
  /* المراجعة: نقل المجلس التأسيسي اختيار صريح فقط (الافتراضي لا نقل) لأنه ينقل كل ما فيه، والمنتج نفسه إن كان موطنه */
  const foundingId = opts.foundingCouncilId ? S(opts.foundingCouncilId) : null;
  const founding = foundingId ? find(f.councils, foundingId) : null;

  const orgId = uid('org');
  const ops = [{ op: 'create', table: 'orgs', record: { id: orgId, name_ar: name, name_en: null, kind: 'company', has_finance: false,
    ruya_company_id: null, status: 'active', sort_order: (f.orgs || []).filter(o => !o.deleted_at).length + 1,
    created_by_org_id: parent ? S(parent.id) : null, born_from_item_id: S(product.id), born_relation: relation, born_at: now } }];

  /* المحافظ بالنوع في الكيان الجديد */
  const pfByKind = {};
  const foundingPfIds = new Set();
  if (founding) {
    ops.push({ op: 'update', table: 'councils', id: S(founding.id), patch: { org_id: orgId } });
    for (const p of (f.portfolios || []).filter(p => S(p.council_id) === S(founding.id) && live(p))) {
      foundingPfIds.add(S(p.id));
      const k = pfKind(f, p.id) || 'founding';
      pfByKind[k] ??= S(p.id);
    }
  }
  let newCouncils = 0, newPfs = 0;
  if (opts.template !== false) {
    const T = templateOps(f, orgId, name, { uid, skip: (t) => (founding && t.council === 'founding') || !!pfByKind[t.portfolio] });
    ops.push(...T.ops); Object.assign(pfByKind, T.pfByKind);
    newCouncils = T.councils; newPfs = T.portfolios;
  }

  /* الأعمال */
  const workSel = new Set((opts.moveWorkIds ?? cand.works.filter(w => !w.done).map(w => w.id)).map(S));
  const moves = [];
  for (const w of cand.works.filter(x => workSel.has(x.id))) {
    const row = find(f[w.table], w.id);
    if (foundingPfIds.has(S(resolveHome(row, f).portfolioId))) continue;   /* ينتقل مع مجلسه التأسيسي */
    const target = pfByKind[w.kind] || pfByKind.founding || Object.values(pfByKind)[0];
    if (!target) continue;
    ops.push({ op: 'update', table: w.table, id: w.id, patch: { portfolio_override_id: target } });
    moves.push({ id: w.id, kind: pfByKind[w.kind] ? w.kind : 'founding', to: target });
  }
  /* المهام */
  const taskSel = new Set((opts.moveTaskIds ?? cand.tasks.filter(t => !t.done).map(t => t.id)).map(S));
  let tasksMoved = 0;
  if (opts.orgTasks !== false) for (const t of cand.tasks.filter(x => taskSel.has(x.id))) {
    ops.push({ op: 'update', table: 'tasks', id: t.id, patch: { link_level: 'org', link_id: orgId, pf_kind: 'founding' } });
    tasksMoved++;
  }
  ops.push({ op: 'update', table: 'products', id: S(product.id), patch: { graduated_to_org_id: orgId } });

  /* ما ينتقل مع المجلس التأسيسي (كل منتجاته وأعماله) */
  let withCouncil = { products: 0, works: 0 }, productLeaves = false;
  if (founding) for (const t of ['products', ...WORK_TABLES]) for (const r of f[t] || []) {
    if (r.deleted_at || r.is_active === false || S(resolveHome(r, f).councilId) !== S(founding.id)) continue;
    if (t === 'products') { withCouncil.products++; if (S(r.id) === S(product.id)) productLeaves = true; } else withCouncil.works++;
  }
  const noPf = !Object.keys(pfByKind).length;
  const counts = { councils: newCouncils, portfolios: newPfs, works: moves.length, tasks: tasksMoved, foundingMoved: founding ? 1 : 0,
    councilProducts: withCouncil.products, councilWorks: withCouncil.works, productLeaves };
  const lines = [
    `🏛 كيان جديد «${name}» — ${RELATION_LABEL[relation]} ${parent ? parent.name_ar : '—'}`,
    `${count(newCouncils, 'council')} و${count(newPfs, 'portfolio')} بالقالب القياسي`,
    founding ? `⚠ ينتقل المجلس «${founding.name_ar || founding.name || ''}» كاملاً بكل ما فيه: ${count(withCouncil.products, 'product')} و${count(withCouncil.works, 'work')}` : null,
    noPf && workSel.size ? '⚠ الأعمال لن تنتقل بلا محافظ (اختر القالب أو المجلس التأسيسي)' : null,
    `ينتقل ${count(moves.length, 'work')} و${count(tasksMoved, 'task')}`,
    productLeaves
      ? `💡 المنتج «${product.name || ''}» يغادر ${parent ? parent.name_ar : 'كيانه'} مع مجلسه، ويحمل شارة «🎓 تخرّج»`
      : `💡 يبقى المنتج «${product.name || ''}» في ${parent ? parent.name_ar : 'مكانه'} بشارة «🎓 تخرّج»`
  ].filter(Boolean);
  return { ok: true, orgId, ops, counts, moves, preview: lines.join('\n'), lines };
}

/* القالب القياسي (TEMPLATE): مجلس ومحفظة لكل نوع — مشترك بين التخرّج و«🏛 كيان جديد» (C3) */
export function templateOps(full, orgId, name, { uid = defUid, skip = () => false } = {}) {
  const f = full || {};
  const ops = [], pfByKind = {};
  let councils = 0, portfolios = 0;
  const base = (f.councils || []).length;
  TEMPLATE.forEach((t, k) => {
    if (skip(t)) return;
    const cid = uid('council'), pid = uid('pf');
    const pk = (f.portfolio_kinds || []).find(x => x.id === t.portfolio);
    ops.push({ op: 'create', table: 'councils', record: { id: cid, name_ar: `${t.councilName} — ${name}`, org_id: orgId, kind: t.council,
      icon: '🏛', color: null, sort_order: base + k + 1, is_active: true, status: 'active' } });
    ops.push({ op: 'create', table: 'portfolios', record: { id: pid, council_id: cid, kind: t.portfolio, key: t.portfolio,
      name_ar: `محفظة ${pk?.label_ar || t.portfolioLabel}`, sort_order: k + 1, is_active: true, status: 'active' } });
    pfByKind[t.portfolio] = pid;
    councils++; portfolios++;
  });
  return { ops, pfByKind, councils, portfolios };
}

/**
 * C3 «🏛 كيان جديد» (للمالك): كيان بالقالب القياسي، وعلاقته بكيان آخر اختيارية
 * (created_by_org_id + born_relation من v6_105/v6_111؛ born_from_item_id فارغ إذ لا منتج أصل).
 * يعيد { ok, orgId, ops, counts, lines } أو { ok:false, error }. يُطبَّق بـapplySetupOps ويُتراجع بـundoStructure.
 */
export function planNewEntity(full, { name = '', relation = '', parentOrgId = '', uid = defUid, now = new Date().toISOString(), graduation = !!(full?.features?.graduation) } = {}) {
  const f = full || {};
  const nm = S(name).trim();
  if (!nm) return { ok: false, error: 'اسم الكيان مطلوب' };
  if ((f.orgs || []).some(o => !o.deleted_at && S(o.name_ar).trim() === nm)) return { ok: false, error: 'يوجد كيان بهذا الاسم' };
  const parent = parentOrgId ? find(f.orgs, parentOrgId) : null;
  if (parentOrgId && (!parent || parent.deleted_at)) return { ok: false, error: 'الكيان المرتبط غير موجود' };
  /* بلا ترحيل v6_111 (features.graduation) لا تُرسل أعمدة born_* أصلاً، ولا تُرسل المفاتيح الفارغة */
  const rel = graduation && parent && RELATION_LABEL[relation] ? relation : null;
  const orgId = uid('org');
  const record = { id: orgId, name_ar: nm, kind: 'company', has_finance: false, status: 'active',
    sort_order: (f.orgs || []).filter(o => !o.deleted_at).length + 1 };
  if (parent) record.created_by_org_id = S(parent.id);
  if (rel) { record.born_relation = rel; record.born_at = now; }
  const ops = [{ op: 'create', table: 'orgs', record }];
  const T = templateOps(f, orgId, nm, { uid });
  ops.push(...T.ops);
  const counts = { councils: T.councils, portfolios: T.portfolios };
  const lines = [
    `🏛 كيان جديد «${nm}»${rel ? ` — ${RELATION_LABEL[rel]} ${parent.name_ar}` : parent ? ` — أنشأه ${parent.name_ar}` : ' — مستقل'}`,
    `${count(T.councils, 'council')} و${count(T.portfolios, 'portfolio')} بالقالب القياسي`,
    ...T.ops.filter(o => o.table === 'councils').map(o => `• ${o.record.name_ar}`)
  ];
  return { ok: true, orgId, ops, counts, lines };
}

/* السطر على بيت الكيان: «🌱 نشأ من <منتج> في <الكيان الأم>» (التاريخ يضيفه العرض عبر dates.js) */
export function bornFrom(full, org) {
  if (!org?.born_from_item_id) return null;
  const product = find(full?.products, org.born_from_item_id);
  const parent = find(full?.orgs, org.created_by_org_id);
  return { product, parent, relation: org.born_relation || 'born_from', at: org.born_at || null,
    label: RELATION_LABEL[org.born_relation] || RELATION_LABEL.born_from };
}

/* خط الرحلة: توافق N3 — صار مصدره الوحيد buildJourney (journey-model.js، N4)؛ الكيان هنا بأيقونة 🏛 كما كان */
export function journeyOf(full, org) {
  if (!org?.id) return [];
  return buildJourney(full, { kind: 'org', id: org.id }).map(x => (x.key === 'org' ? { ...x, icon: '🏛' } : x));
}
