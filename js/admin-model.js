/**
 * admin-model.js (v6.62)
 * «الإدارة» — المرحلة 1: سجل واحد لأفعال كل كائن (ADMIN_ACTIONS[kind])، وحساب أثر الإجراء (impactOf)،
 * وخطة الحذف (deleteSteps). دوال نقية بلا DOM (مختبرة)، تعيد استعمال portfolio-model وconcept-model وtrash-model.
 *
 * الأنواع: council (مجلس)، portfolio (محفظة)، line (خط = مفهوم)، brand (براند)، work (منتج/مبادرة/مشروع)، formation (تشكيل).
 * المجموعات بترتيب ثابت: open ← edit ← state ← danger (الأخيرة بلون --danger).
 * الحذف النهائي ليس في الورقة. حذف المحفظة والمجلس للمالك وحده، والكاتب يرى البند معطّلاً بسببه.
 */

import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { count } from './ar.js';
import { portfolioContents, deletionPlan } from './portfolio-model.js';
import { conceptContents, reshapePlan } from './concept-model.js';
import { TRASH_TABLES, retentionFor } from './trash-model.js';
import { lifeOf, ownStatus } from './lifecycle-model.js';
import { gregorian, addDays, riyadhToday } from './dates.js';
import { sortRows, edgeOf } from './order-model.js';
import { unifiedBlock } from './work-merge-model.js';   /* v6_120 */

export const KINDS = ['council', 'portfolio', 'line', 'brand', 'work', 'formation', 'member'];
export const GROUPS = ['open', 'edit', 'state', 'danger'];
export const KIND_LABEL = { council: 'مجلس', portfolio: 'محفظة', line: 'خط', brand: 'براند', work: 'عمل', formation: 'تشكيل', member: 'عضو تشكيل' };
export const WORK_TABLES = ['products', 'initiatives', 'projects'];
const KIND_TABLE = { council: 'councils', portfolio: 'portfolios', line: 'concepts', brand: 'brands', formation: 'formations', member: 'formation_members' };
/* v6.62: قرار المالك — 90 يوماً للمحافظ والمجالس و30 للباقي (v6.64: مطبَّق في trash-model.retentionFor وwb_purge_trash) */
export const POLICY_RETENTION = { council: 90, portfolio: 90 };
export const OWNER_ONLY_DELETE = new Set(['council', 'portfolio']);
export const OWNER_REASON = 'للمالك — أرسل اقتراحاً';

const live = (a) => (a || []).filter(r => r && r.is_active !== false && !r.deleted_at);
const sid = (x) => String(x);
const nm = (r) => fixCouncilName(r?.name_ar || r?.name) || '—';

/* الجدول الفعلي للكائن: العمل يحمل _tb أو يُبحث عنه في جداول الأعمال */
export function tableOf(kind, obj = null) {
  if (kind === 'work') return obj?._tb || null;
  return KIND_TABLE[kind] || null;
}

/* السجل بالنوع والمعرّف (العمل يُبحث في جداوله الثلاثة) */
export function findObject(state, kind, id) {
  const s = state || {};
  if (kind === 'work') {
    for (const tb of WORK_TABLES) {
      const r = (s[tb] || []).find(x => sid(x.id) === sid(id));
      if (r) return { ...r, _tb: tb };
    }
    return null;
  }
  if (kind === 'member') {
    /* v6.65: عضو التشكيل بمفتاحه المركّب formation_id|individual_id */
    const [fid, iid] = sid(id).split('|');
    const l = (s.formation_members || []).find(m => sid(m.formation_id) === fid && sid(m.individual_id) === iid);
    if (!l) return null;
    const ind = (s.individuals || []).find(x => sid(x.id) === iid);
    return { ...l, id: `${fid}|${iid}`, name_ar: ind?.name_ar || ind?.name || iid };
  }
  const r = (s[KIND_TABLE[kind]] || []).find(x => sid(x.id) === sid(id));
  return r ? { ...r } : null;
}

/* الصلاحية المختصرة: { write, owner } من store.auth أو من auth صريح */
export function authOf(store, auth = null) {
  const a = auth || store?.auth || null;
  const write = auth && 'canWrite' in auth ? !!auth.canWrite : (store ? !!store.canWrite && !store.isProposer : !!a?.canWrite);
  const owner = a ? !!a.isOwner : true;          /* بلا مصادقة (الوضع المحلي) = مالك */
  return { write: write || owner, owner };
}

const OK = { ok: true, reason: '' };
const no = (reason) => ({ ok: false, reason });
const needWrite = (store, obj, auth) => authOf(store, auth).write ? OK : no('صلاحيتك للقراءة فقط');

/* v6_120: سجل موحّد في غيره لا يُستعاد ولا يُحذف، والباقي لا يُحذف */
const unifiedWhy = (store, kind, obj, action) => unifiedBlock(store?.full || store?.state || store, kind === 'line' ? 'concept' : kind, obj?.id, action);
function canDelete(kind) {
  return (store, obj, auth) => {
    const a = authOf(store, auth);
    if (!a.write) return no('صلاحيتك للقراءة فقط');
    if (OWNER_ONLY_DELETE.has(kind) && !a.owner) return no(OWNER_REASON);
    const held = unifiedWhy(store, kind, obj, 'delete'); if (held) return no(held);
    if (kind === 'council') {
      /* حذف المجلس يكتب deleted_at عليه، وهذا العمود يأتي مع ترحيل v6.64 */
      if (store && 'full' in store && !lifecycleOn(store)) return no('يحتاج ترحيل دورة الحياة');
      const n = liveCouncilPortfolios(store?.full || store?.state || store, obj?.id).length;
      if (n) return no(`فيه ${count(n, 'portfolio')} نشطة — انقلها أو ادمج المجلس`);
    }
    return OK;
  };
}

const open  = { id: 'open', label: 'فتح', icon: '↗', group: 'open', allowed: () => OK };
const edit  = (label = 'تعديل') => ({ id: 'edit', label, icon: '✎', group: 'edit', allowed: needWrite });
const del   = (kind) => ({ id: 'delete', label: 'نقل إلى المحذوفات…', icon: '🗑', group: 'danger', allowed: canDelete(kind) });
const copy  = { id: 'copy-link', label: 'نسخ الرابط', icon: '🔗', group: 'state', allowed: () => OK };

/* ─── دورة الحياة (v6.64) ─── */
/* حالة الكائن: { own, effective, inheritedFrom } من store.life أو من البيانات مباشرة */
export function statusFor(store, kind, obj) {
  if (!obj) return { own: 'active', effective: 'active', inheritedFrom: null };
  const tb = tableOf(kind, obj);
  const full = store?.full || store?.state || store || {};
  /* الكائن المُمرَّر يغلب صفه المخزّن (قد يحمل حالة أحدث) */
  const row = { ...((full[tb] || []).find(r => sid(r.id) === sid(obj.id)) || {}), ...obj };
  const L = store?.life || lifeOf(full);
  return L.info(tb, row);
}
/* الإيقاف يحتاج ترحيل v6.64؛ الأرشفة كذلك إلا للخط (archived_at منذ v6.41) */
const lifecycleOn = (store) => store?.lifecycleEnabled ?? (store?.full?.features ? !!store.full.features.lifecycle : true);
const lifeFeature = (store, kind) => {
  if (!store || !('full' in store)) return true;   /* نموذج نقي بلا متجر */
  if (lifecycleOn(store)) return true;
  return kind === 'line' && !!store.conceptArchiveEnabled;
};
export const inheritedReason = (st) => `مؤرشف تبعاً لـ«${fixCouncilName(st.inheritedFrom?.name) || '—'}»`;
const lifecycle = (kind) => [
  { id: 'pause', label: 'إيقاف', icon: '⏸', group: 'state',
    visible: (store, obj) => statusFor(store, kind, obj).own === 'active',
    allowed: (store, obj, auth) => !(store && 'full' in store) || lifecycleOn(store) ? needWrite(store, obj, auth) : no('يحتاج ترحيل دورة الحياة') },
  { id: 'resume', label: 'استئناف', icon: '▶', group: 'state',
    visible: (store, obj) => statusFor(store, kind, obj).own === 'paused',
    allowed: needWrite },
  { id: 'archive', label: 'أرشفة', icon: '🗄', group: 'state',
    visible: (store, obj) => statusFor(store, kind, obj).own !== 'archived',
    allowed: (store, obj, auth) => {
      const st = statusFor(store, kind, obj);
      if (st.effective === 'archived') return no(inheritedReason(st));
      if (!lifeFeature(store, kind)) return no('تحتاج ترحيل الأرشفة');
      return needWrite(store, obj, auth);
    } },
  { id: 'restore', label: 'استعادة من الأرشيف', icon: '↺', group: 'state',
    visible: (store, obj) => statusFor(store, kind, obj).own === 'archived',
    allowed: (store, obj, auth) => { const held = unifiedWhy(store, kind, obj, 'restore'); return held ? no(held) : statusFor(store, kind, obj).own === 'archived' ? needWrite(store, obj, auth) : no('غير مؤرشف'); } }
];
const merge = { id: 'merge', label: 'دمج في مجلس…', icon: '⇉', group: 'edit',
  allowed: (store, obj, auth) => {
    const a = authOf(store, auth);
    if (!a.owner) return no(OWNER_REASON);
    if (statusFor(store, 'council', obj).own === 'archived') return no('استعده من الأرشيف أولاً');
    const others = (store?.councils || (store?.full || store?.state || {}).councils || []).filter(c => sid(c.id) !== sid(obj?.id) && !c.deleted_at && ownStatus(c) !== 'archived');
    return others.length ? OK : no('لا مجلس آخر للدمج فيه');
  } };

/* ─── v6.65: الترتيب («أعلى» و«أسفل») ─── */
/* الإخوة بالترتيب المعروض: { table, keys, keyOf } */
export function orderSiblings(src, kind, obj) {
  const s = src?.full || src?.state || src || {};
  if (!obj) return { table: null, keys: [] };
  const alive = (a) => (a || []).filter(r => r && !r.deleted_at && r.is_active !== false);
  const same = (f) => (r) => sid(r[f]) === sid(obj[f]);
  let table = KIND_TABLE[kind], rows = [];
  if (kind === 'council') rows = alive(s.councils);
  else if (kind === 'portfolio') rows = alive(s.portfolios).filter(same('council_id'));
  else if (kind === 'line') rows = alive(s.concepts).filter(r => !r.is_default_line).filter(same('portfolio_id'));
  else if (kind === 'brand') rows = alive(s.brands);
  else if (kind === 'formation') rows = alive(s.formations).filter(same('concept_id'));
  else if (kind === 'member') {
    const ind = new Map((s.individuals || []).map(i => [sid(i.id), i]));
    rows = (s.formation_members || []).filter(same('formation_id'))
      .map(m => ({ ...m, name_ar: ind.get(sid(m.individual_id))?.name_ar || '' }));
    const keyOf = (r) => `${r.formation_id}|${r.individual_id}`;
    return { table, rows, keys: sortRows(rows).map(keyOf), keyOf, key: keyOf(obj) };
  } else return { table: null, keys: [] };
  return { table, rows, keys: sortRows(rows).map(r => sid(r.id)), keyOf: (r) => sid(r.id), key: sid(obj.id) };
}
const orderMove = (kind, dir) => ({
  id: dir, label: dir === 'up' ? 'أعلى' : 'أسفل', icon: dir === 'up' ? '↑' : '↓', group: 'edit',
  allowed: (store, obj, auth) => {
    const w = needWrite(store, obj, auth);
    if (!w.ok) return w;
    const sib = orderSiblings(store, kind, obj);
    const e = edgeOf(sib.keys, sib.key);
    if (e.index < 0 || sib.keys.length < 2) return no('لا عناصر أخرى في مستواه لترتيبها');
    if (dir === 'up' && e.first) return no('هو الأول في ترتيبه');
    if (dir === 'down' && e.last) return no('هو الأخير في ترتيبه');
    return OK;
  } });
const order = (kind) => [orderMove(kind, 'up'), orderMove(kind, 'down')];

export const ADMIN_ACTIONS = {
  council: [open, edit('تعديل المجلس'), ...order('council'), merge, ...lifecycle('council'), copy, del('council')],
  portfolio: [open, edit('تعديل المحفظة'), ...order('portfolio'), ...lifecycle('portfolio'), copy, del('portfolio')],
  line: [open, edit('تعديل الاسم والوصف'), ...order('line'),
    { id: 'move', label: 'نقل إلى محفظة…', icon: '🗂', group: 'edit', allowed: needWrite },
    ...lifecycle('line'), copy, del('line')],
  brand: [open, ...order('brand'), ...lifecycle('brand'), copy, del('brand')],
  work: [open, edit(), ...lifecycle('work'), copy, del('work')],
  formation: [open, ...order('formation'), ...lifecycle('formation'), del('formation')],
  /* v6.65: عضو التشكيل: الترتيب والإزالة (الإزالة لا تحذف الفرد) */
  member: [...order('member'), { id: 'remove-member', label: 'إزالة من التشكيل', icon: '✕', group: 'danger', allowed: needWrite }]
};

/* أفعال الكائن مرتّبة بالمجموعات، مع حالة السماح لكل بند (المخفي بـ visible لا يظهر) */
export function actionsFor(store, kind, obj, auth = null) {
  const list = (ADMIN_ACTIONS[kind] || []).filter(a => !a.visible || a.visible(store, obj));
  return GROUPS.map(g => ({ group: g, items: list.filter(a => a.group === g).map(a => ({ ...a, ...a.allowed(store, obj, auth) })) }))
    .filter(g => g.items.length);
}

/* ─── الأثر ─── */
const emptyCounts = () => ({ works: 0, initiatives: 0, projects: 0, products: 0, lines: 0, portfolios: 0, brands: 0, plansLinked: 0, tasks: 0, decisions: 0, formations: 0 });

/* الأعمال التي تتأثر بالكائن (لا الكائن نفسه) */
function affectedWorks(s, kind, id, obj) {
  if (kind === 'work') {
    if (obj?._tb !== 'products') return [];
    return ['initiatives', 'projects'].flatMap(tb => live(s[tb]).filter(w => sid(w.parent_item_id) === sid(id)).map(w => ({ ...w, _tb: tb })));
  }
  if (kind === 'line') return conceptContents(s, id).items.map(i => ({ ...i }));
  if (kind === 'portfolio') {
    const c = portfolioContents(s, id);
    return [...c.products.map(x => ({ ...x, _tb: 'products' })), ...c.initiatives.map(x => ({ ...x, _tb: 'initiatives' })),
      ...c.projects.map(x => ({ ...x, _tb: 'projects' })), ...c.overrides];
  }
  if (kind === 'brand') return WORK_TABLES.flatMap(tb => live(s[tb]).filter(w => sid(w.brand_id) === sid(id)).map(w => ({ ...w, _tb: tb })));
  if (kind === 'council') {
    const lines = councilLines(s, id);
    const ids = new Set(lines.map(l => sid(l.id)));
    return WORK_TABLES.flatMap(tb => live(s[tb]).filter(w => ids.has(sid(w.parent_id))).map(w => ({ ...w, _tb: tb })));
  }
  return [];
}
function councilPortfolios(s, id) { return live(s.portfolios).filter(p => sid(p.council_id) === sid(id)); }
/* v6.64: المحافظ الحية في المجلس (غير المؤرشفة بنفسها) — تمنع حذف المجلس */
export function liveCouncilPortfolios(s, id) {
  return councilPortfolios(s || {}, id).filter(p => ownStatus(p) !== 'archived');
}
function councilLines(s, id) {
  const pf = new Set(councilPortfolios(s, id).map(p => sid(p.id)));
  return live(s.concepts).filter(c => pf.has(sid(c.portfolio_id)) || (!c.portfolio_id && sid(c.council_id) === sid(id)));
}

/**
 * impactOf(state|store, kind, id, { trashEnabled, retention }) →
 *  { counts, children, restorable, retentionDays, policyDays, notes }
 * children: الأبناء المباشرون الذين يُحذفون أو يُنقلون مع الكائن ({ kind, id, name, _tb }).
 */
export function impactOf(src, kind, id, opts = {}) {
  const s = src?.full || src || {};
  const trashEnabled = opts.trashEnabled ?? (src?.full ? !!src.trashEnabled : true);
  const obj = findObject(s, kind, id);
  /* v6.64: مدة الاحتفاظ بحسب الجدول (90 للمحافظ والمجالس) */
  const retentionDays = retentionFor(tableOf(kind, obj) || KIND_TABLE[kind], opts.retention ?? s?.settings?.trash_retention_days ?? src?.retentionDays);
  const today = opts.today || riyadhToday();
  const purgeDate = gregorian(addDays(today, retentionDays));
  const counts = emptyCounts();
  const notes = [];
  const works = affectedWorks(s, kind, id, obj);
  for (const w of works) {
    if (w._tb === 'products') counts.products++;
    else { counts.works++; if (w._tb === 'initiatives') counts.initiatives++; else counts.projects++; }
  }
  const self = obj ? [obj] : [];
  const touched = [...self, ...works];
  const ids = new Set(touched.map(r => sid(r.id)));
  counts.plansLinked = touched.filter(r => r.planner_project_id).length;
  counts.tasks = (s.tasks || []).filter(t => !t.done && t.link_id != null && ids.has(sid(t.link_id))).length;
  counts.decisions = (s.decisions || []).filter(d => ids.has(sid(d.item_id))).length;
  let children = [];
  if (kind === 'line') {
    const c = conceptContents(s, id);
    counts.formations = c.formations.length;
    children = c.items.map(i => ({ kind: 'work', id: i.id, name: nm(i), _tb: i._tb }));
  } else if (kind === 'portfolio') {
    const c = portfolioContents(s, id);
    counts.lines = c.shown.length;
    counts.formations = (s.formations || []).filter(f => c.concepts.some(x => sid(x.id) === sid(f.concept_id))).length;
    children = c.shown.map(x => ({ kind: 'line', id: x.id, name: nm(x), _tb: 'concepts' }));
    if (!c.empty) notes.push('لا يُحذف محتوى المحفظة: يُنقل إلى الوجهة التي تختارها، ثم تُحذف المحفظة.');
  } else if (kind === 'council') {
    const pfs = liveCouncilPortfolios(s, id);
    counts.portfolios = pfs.length;
    counts.archivedPortfolios = councilPortfolios(s, id).length - pfs.length;
    counts.lines = councilLines(s, id).filter(c => !c.is_default_line).length;
    children = pfs.map(p => ({ kind: 'portfolio', id: p.id, name: nm(p), _tb: 'portfolios' }));
    if (pfs.length) notes.push('المجلس لا يُحذف ما دامت فيه محافظ نشطة.');
  } else if (kind === 'brand') {
    counts.brands = 1;
    children = works.map(w => ({ kind: 'work', id: w.id, name: nm(w), _tb: w._tb }));
    if (works.length) notes.push('لا يُحذف أي عمل يحمل البراند؛ يبقى العمل ويغيب عنه الوسم.');
  } else if (kind === 'work') {
    children = works.map(w => ({ kind: 'work', id: w.id, name: nm(w), _tb: w._tb }));
    if (works.length) notes.push('أعمال المنتج تُحذف معه في دفعة واحدة وتُستعاد معه.');
  } else if (kind === 'formation') {
    const members = (s.formation_members || []).filter(m => sid(m.formation_id) === sid(id)).length;
    if (members) notes.push(`يعود ${count(members, 'member')} إلى القائمة الجانبية ولا يُحذف أحد.`);
  }
  if (counts.plansLinked) notes.push(`${count(counts.plansLinked, 'plan')} في المخطِّط مربوطة؛ تبقى في المخطِّط ويغيب ربطها.`);
  const table = tableOf(kind, obj);
  const restorable = !!trashEnabled && TRASH_TABLES.includes(table);
  if (counts.archivedPortfolios) notes.push(`و${count(counts.archivedPortfolios, 'portfolio')} مؤرشفة فيه تبقى في الأرشيف.`);
  if (restorable) notes.push(`ينتقل إلى المحذوفات ويُستعاد خلال ${count(retentionDays, 'day')} (حتى ${purgeDate})، ثم يُحذف نهائياً.`);
  else notes.push('لا يمكن التراجع عن هذا الحذف.');
  /* الأبناء المحذوفون فعلاً (لا المنقولون) يحدّدون هل يُنفَّذ فوراً */
  const cascades = kind === 'line' || kind === 'work';
  const status = obj ? lifeOf(s).info(table, (s[table] || []).find(r => sid(r.id) === sid(id)) || obj) : null;
  return { kind, id, name: nm(obj), table, counts, children, restorable, cascades, retentionDays, purgeDate, status,
    policyDays: POLICY_RETENTION[kind] || 30, notes, ...(s.features?.sharing ? { shared: true } : {}) };
}

/* سطر عربي بالأعداد غير الصفرية: «3 خطوط · مبادرتان · 4 مهام» */
export function impactSummary(im) {
  const c = im.counts, parts = [];
  if (c.portfolios) parts.push(count(c.portfolios, 'portfolio'));
  if (c.lines) parts.push(count(c.lines, 'line'));
  if (c.products) parts.push(count(c.products, 'product'));
  if (c.initiatives) parts.push(count(c.initiatives, 'initiative'));
  if (c.projects) parts.push(count(c.projects, 'project'));
  if (c.formations) parts.push(count(c.formations, 'formation'));
  if (c.tasks) parts.push(count(c.tasks, 'task') + (im.shared ? ' ظاهرة لك' : ''));   /* مع المشاركة: على العمل مهام خاصة بكتّابها لا تصل هنا */
  if (c.decisions) parts.push(count(c.decisions, 'decision'));
  if (c.plansLinked) parts.push(count(c.plansLinked, 'plan'));
  return parts.join(' · ');
}

/* ما يُنفَّذ فوراً بلا معاينة: الإيقاف والاستئناف والأرشفة والاستعادة (تُستعاد بشريط تراجع)،
   والحذف القابل للاستعادة بلا أبناء. الأرشفة على كائن له أبناء تمر بالمعاينة أولاً */
export const IMMEDIATE = new Set(['pause', 'resume', 'restore']);
export function runsImmediately(im, action = 'delete') {
  if (IMMEDIATE.has(action)) return true;
  if (action === 'archive') return !im.children.length;
  return im.restorable && !im.children.length;
}

/**
 * البدائل بترتيب ثابت: pause ← archive ← move ← all. كل بطاقة { id, ok, reason, recommended }:
 * المحجوب يبقى معطّلاً بسببه ولا يُحذف. «أرشف» مستحسن إن كان للكائن أبناء أو تاريخ.
 */
export const ALT_ORDER = ['pause', 'archive', 'move', 'all'];
export function alternativesFor(store, kind, obj, im, auth = null) {
  const acts = Object.fromEntries((ADMIN_ACTIONS[kind] || []).map(a => [a.id, a]));
  const check = (id) => acts[id] ? acts[id].allowed(store, obj, auth) : no('غير متاح');
  const st = statusFor(store, kind, obj);
  const out = [];
  if (acts.pause && st.own === 'active') out.push({ id: 'pause', ...check('pause') });
  if (acts.archive && st.own !== 'archived') {
    const hist = (im.counts.decisions || 0) + (im.counts.tasks || 0) + (im.counts.plansLinked || 0);
    out.push({ id: 'archive', ...check('archive'), recommended: !!(im.children.length || hist) });
  }
  if ((kind === 'line' && im.children.length) || kind === 'portfolio') out.push({ id: 'move', ...check('delete') });
  /* المجلس: «انقل المحتوى إلى…» = دمجه في مجلس آخر (للمالك) */
  if (kind === 'council') out.push({ id: 'move', merge: true, ...check('merge') });
  if (kind !== 'portfolio') out.push({ id: 'all', ...check('delete') });
  return out;
}

/* وجهات النقل: محافظ المجلس الأخرى (+ «غير مصنف» = null) أو خطوط أخرى */
export function moveTargets(state, kind, id) {
  const s = state || {};
  if (kind === 'portfolio') {
    const pf = findObject(s, 'portfolio', id);
    const others = live(s.portfolios).filter(p => sid(p.id) !== sid(id) && (pf?.council_id == null || sid(p.council_id) === sid(pf.council_id)))
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)).map(p => ({ id: p.id, label: nm(p) }));
    return [...others, { id: null, label: 'غير مصنف' }];
  }
  if (kind === 'line') {
    return live(s.concepts).filter(c => sid(c.id) !== sid(id) && ownStatus(c) !== 'archived')
      .sort((a, b) => nm(a).localeCompare(nm(b), 'ar')).map(c => ({ id: c.id, label: nm(c) }));
  }
  return [];
}

/**
 * deleteSteps(state, kind, id, { mode: 'all'|'move', target, councilId, flat }) →
 *  { updates: [{table,id,patch}], removes: [{table,id}] }  — تُنفَّذ التحديثات ثم الحذف في دفعة واحدة.
 */
export function deleteSteps(state, kind, id, { mode = 'all', target = null, councilId = null, flat = false } = {}) {
  const s = state || {};
  const obj = findObject(s, kind, id);
  if (!obj) throw new Error('العنصر غير موجود');
  if (kind === 'council') {
    const n = liveCouncilPortfolios(s, id).length;
    if (n) throw new Error(`فيه ${count(n, 'portfolio')} نشطة — انقلها أو ادمج المجلس`);
    return { updates: [], removes: [{ table: 'councils', id }] };
  }
  if (kind === 'portfolio') {
    return { updates: deletionPlan(s, id, target, { councilId: councilId ?? obj.council_id ?? null, flat }), removes: [{ table: 'portfolios', id }] };
  }
  if (kind === 'line') {
    if (mode === 'move') return { updates: reshapePlan(s, id, target), removes: [{ table: 'concepts', id }] };
    const items = conceptContents(s, id).items;
    return { updates: [], removes: [...items.map(i => ({ table: i._tb, id: i.id })), { table: 'concepts', id }] };
  }
  if (kind === 'work') {
    const works = affectedWorks(s, 'work', id, obj);
    return { updates: [], removes: [...works.map(w => ({ table: w._tb, id: w.id })), { table: obj._tb, id }] };
  }
  return { updates: [], removes: [{ table: tableOf(kind, obj), id }] };
}

/* مسار الكائن للرأس: «المجلس › المحفظة» */
export function pathOf(state, kind, obj) {
  const s = state || {};
  if (!obj) return [];
  const council = (cid) => cid ? nm((s.councils || []).find(c => sid(c.id) === sid(cid))) : null;
  const pf = (pid) => (s.portfolios || []).find(p => sid(p.id) === sid(pid));
  const line = (lid) => (s.concepts || []).find(c => sid(c.id) === sid(lid));
  let parts = [];
  if (kind === 'portfolio') parts = [council(obj.council_id)];
  else if (kind === 'line') { const p = pf(obj.portfolio_id); parts = [council(p?.council_id ?? obj.council_id), p ? nm(p) : 'غير مصنف']; }
  else if (kind === 'work') {
    const l = line(obj.parent_id); const p = pf(obj.portfolio_override_id || l?.portfolio_id);
    parts = [council(p?.council_id ?? l?.council_id), p ? nm(p) : null, l && !l.is_default_line ? nm(l) : null];
  } else if (kind === 'formation') { const l = line(obj.concept_id); parts = [l ? nm(l) : null]; }
  return parts.filter(x => x && x !== '—');
}

/* عدد الأبناء المعروض في الرأس */
export function childrenLabel(im) {
  if (im.kind === 'council') return count(im.counts.portfolios, 'portfolio');
  if (im.kind === 'portfolio') return count(im.counts.lines, 'line');
  if (im.kind === 'line' || im.kind === 'work' || im.kind === 'brand') return count(im.children.length, 'work');
  return '';
}
