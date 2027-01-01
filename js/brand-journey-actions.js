/**
 * brand-journey-actions.js (U5 «البراند تحت الكيان ورحلته»)
 * علاقات البراند بالكيانات، ونقله إلى مرحلة (موطن جديد) مع أعماله اختيارياً، وربط مجلس به — كلها بـ«تراجع» وسجل تدقيق.
 * نقل العمل بالخطة الواحدة (move-model.js) كما في الشجرة والخطة: مفهومه ومحفظته معاً، فلا يبقى له خط في المجلس القديم.
 */
import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { relationProblem, movePreview, brandHome, stagesOf, kindLabel, placeOf, MAX_REASON } from './brand-journey-model.js';
import { offerUndo } from './components/undo.js';
import { toastError } from './components/toast.js';
import { uid } from './models.js';
import { riyadhToday, riyadhDay } from './dates.js';
import { inOneOp } from './one-op.js';
import { movePlan, parentsFirst } from './move-model.js';
import { units } from './components/move-dialog.js';
import { canWriteCouncil } from './council-gate.js';

/* الوضع المحلي بلا مصادقة: مرآة الدور من mw-local-access (كما في reqs-actions) */
function localRole() { try { return JSON.parse(globalThis.localStorage?.getItem('mw-local-access') || 'null')?.role || 'owner'; } catch { return 'owner'; } }
export const canEditJourney = (store) => !!(store?.canWrite && !store.isProposer && (store.auth || ['owner', 'editor'].includes(localRole())));
export const canManageKinds = (store) => canEditJourney(store) && (store.auth ? !!store.auth.isOwner : localRole() === 'owner');
const guard = (store, what) => {
  if (!canEditJourney(store)) throw new Error('لا تملك صلاحية الكتابة');
  store.assertOnline?.(what);
};
const fail = (msg, e) => { toastError(`${msg}: ${e?.message || e}`); return false; };
const S = (v) => (v == null ? '' : String(v));
const audit = (store, action, brand, summary) => store.logAudit?.({ action, entity_type: 'brand', entity_id: S(brand.id), summary_ar: summary });
const relRow = (r) => ({ id: r.id, brand_id: r.brand_id, org_id: r.org_id, relation_kind: r.relation_kind ?? null, sort_order: r.sort_order ?? 0 });

/* ─── العلاقات ─── */
export async function addRelation(store, brand, orgId, kind, { after } = {}) {
  const p = relationProblem(store.full, brand, orgId, kind);
  if (p) { toastError(p); return null; }
  try {
    guard(store, 'علاقة البراند');
    const n = (store.full.brand_orgs || []).filter(r => S(r.brand_id) === S(brand.id)).length;
    const row = await store.actCreate('brand_orgs', { id: uid('bro'), brand_id: S(brand.id), org_id: S(orgId), relation_kind: kind, sort_order: (n + 1) * 10 });
    if (!row) return null;
    const org = (store.full.orgs || []).find(o => S(o.id) === S(orgId));
    const line = `«${brand.name}» ${kindLabel(store.full, kind)} لـ«${org?.name_ar || ''}»`;
    await audit(store, 'brand_relation_add', brand, line);
    offerUndo(`أُضيفت علاقة: ${line}`, () => store.actRemove('brand_orgs', row.id), after);
    after?.();
    return row;
  } catch (e) { fail('تعذّرت إضافة العلاقة', e); return null; }
}

export async function changeRelation(store, brand, rel, kind, { after } = {}) {
  if (!rel?.row || S(rel.row.relation_kind) === S(kind)) return false;
  try {
    guard(store, 'علاقة البراند');
    const was = rel.row.relation_kind ?? null;
    await store.actUpdate('brand_orgs', rel.row.id, { relation_kind: kind || null });
    const line = `«${brand.name}» مع «${rel.orgName}»: ${kindLabel(store.full, was)} ← ${kindLabel(store.full, kind)}`;
    await audit(store, 'brand_relation_change', brand, line);
    offerUndo(`عُدّلت العلاقة: ${line}`, () => store.actUpdate('brand_orgs', rel.row.id, { relation_kind: was }), after);
    after?.();
    return true;
  } catch (e) { return fail('تعذّر تعديل العلاقة', e); }
}

export async function removeRelation(store, brand, rel, { after } = {}) {
  if (!rel?.row) return false;
  try {
    guard(store, 'علاقة البراند');
    const back = relRow(rel.row);
    await store.actRemove('brand_orgs', rel.row.id);
    const line = `«${brand.name}» لم يعد مرتبطاً بـ«${rel.orgName}»`;
    await audit(store, 'brand_relation_remove', brand, line);
    offerUndo(line, () => store.actCreate('brand_orgs', back), after);
    after?.();
    return true;
  } catch (e) { return fail('تعذّرت إزالة العلاقة', e); }
}

/* أنواع العلاقة: يضيفها المالك */
export async function addRelationKind(store, label, { after } = {}) {
  const name = S(label).trim().slice(0, 80);
  if (!name) { toastError('اكتب اسم النوع'); return null; }
  try {
    if (!canManageKinds(store)) throw new Error('أنواع العلاقة للمالك وحده');
    store.assertOnline?.('أنواع العلاقة');
    const n = (store.full.brand_relation_kinds || []).length;
    const row = await store.actCreate('brand_relation_kinds', { id: uid('brk'), label_ar: name, label_en: null, sort_order: (n + 1) * 10 });
    if (!row) return null;
    await store.logAudit?.({ action: 'brand_kind_add', entity_type: 'brand_relation_kinds', entity_id: S(row.id), summary_ar: `نوع علاقة براند: «${name}»` });
    offerUndo(`أُضيف نوع «${name}»`, () => store.actRemove('brand_relation_kinds', row.id), after);
    after?.();
    return row;
  } catch (e) { fail('تعذّرت إضافة النوع', e); return null; }
}

/* ─── النقل إلى مرحلة ─── */
export const moveBrand = (store, ...a) => inOneOp(store, (s) => moveBrandIn(s, ...a));   /* عملية واحدة في «سجل المنصة» */
async function moveBrandIn(store, brand, targetPf, reason, { workIds = [], originId = null, after } = {}) {
  const why = S(reason).trim();
  if (!why) { toastError('اكتب سبب النقل'); return false; }
  const P = movePreview(store.full, brand, targetPf, originId);
  if (P.problem) { toastError(P.problem); return false; }
  const pick = new Set((workIds || []).map(S));
  const works = P.candidates.filter(w => pick.has(w.id)), keep = P.candidates.filter(w => !pick.has(w.id)).map(w => w.id);   /* ما تركه المستخدم يبقى ولو انتقل أبوه */
  const undos = [];
  /* التراجع: كل خطوة باسمها؛ ما تعذّر استرجاعه يُسمّى في تنبيه، ويُسجَّل التراجع في التدقيق */
  const runUndo = async (why = 'تراجع') => {
    const failed = [];
    for (const u of undos.slice().reverse()) { try { await u.fn(); } catch { failed.push(u.label); } }
    if (failed.length) toastError(`تعذّر استرجاع: ${failed.join('، ')}`);
    await audit(store, 'brand_move_undo', brand, `${why}: نقل «${brand.name}»${failed.length ? ` (تعذّر: ${failed.join('، ')})` : ''}`)?.catch?.(() => {});
    if (failed.length) throw new Error(`تعذّر استرجاع ${failed.length}`);
  };
  try {
    guard(store, 'نقل البراند');
    const planOf = (w) => movePlan(store.full, { kind: 'work', id: w.id, dest: targetPf }, { makeId: () => uid('cn'), keep });
    /* قبل أي كتابة: العمل يصير في مجلس الوجهة، فالصلاحية هناك أيضاً */
    for (const w of works) { const p = planOf(w); if (![p.from, p.dest].every(at => canWriteCouncil(store, at.councilId))) throw new Error('لا تملك صلاحية الكتابة في هذا المجلس'); }
    const today = riyadhToday();
    const prevHome = brandHome(store.full, brand, originId);
    /* أول نقل: مرحلة «نشأ» من الموطن السابق */
    if (!stagesOf(store.full, brand.id).length && prevHome && prevHome !== S(targetPf)) {
      const born = await store.actCreate('brand_stages', { id: uid('bst'), brand_id: S(brand.id), portfolio_id: prevHome,
        started_on: riyadhDay(brand.created_at) || today, reason: 'نشأ', created_at: new Date().toISOString() });
      if (born) undos.push({ label: 'مرحلة «نشأ»', fn: () => store.actRemove('brand_stages', born.id) });
    }
    const st = await store.actCreate('brand_stages', { id: uid('bst'), brand_id: S(brand.id), portfolio_id: S(targetPf),
      started_on: today, reason: why.slice(0, MAX_REASON), created_at: new Date(Date.now() + 1).toISOString() });
    if (st) undos.push({ label: 'المرحلة الجديدة', fn: () => store.actRemove('brand_stages', st.id) });
    const was = brand.portfolio_id ?? null;
    await store.actUpdate('brands', brand.id, { portfolio_id: S(targetPf) });
    undos.push({ label: 'موطن البراند', fn: () => store.actUpdate('brands', brand.id, { portfolio_id: was }) });
    const byId = new Map(works.map(w => [w.id, w]));
    for (const { id } of parentsFirst(store.full, works.map(w => ({ kind: 'work', id: w.id })))) {   /* الأب أولاً: ما تحته ينتقل معه ولا ينفك عنه */
      const w = byId.get(id);
      for (const u of units(store, planOf(w), `نقل «${w.name}» مع البراند`)) { await u.run(); undos.push({ label: `«${w.name}»`, fn: u.undo }); }
      await store.logAudit?.({ action: 'item_portfolio_move', entity_type: w.table, entity_id: w.id, summary_ar: `نقل «${w.name}» مع براند «${brand.name}» إلى: ${P.to.portfolioName}` });
    }
    const to = placeOf(store.full, targetPf);
    await audit(store, 'brand_move', brand, `نقل «${brand.name}» إلى ${to?.label || ''}${works.length ? ` مع ${works.length} من أعماله` : ''} (${why})`);
    offerUndo(`نُقل «${brand.name}» إلى ${to?.portfolioName || ''}${works.length ? ` مع ${works.length} من أعماله` : ''}`, () => inOneOp(store, () => runUndo('تراجع')), after);
    after?.();
    return true;
  } catch (e) { await runUndo('إلغاء تلقائي بعد فشل').catch(() => {}); return fail('تعذّر نقل البراند', e); }
}

/* ─── مجلس البراند ─── */
export async function linkCouncil(store, brand, councilId, { after } = {}) {
  const c = (store.full.councils || []).find(x => S(x.id) === S(councilId));
  if (!c) { toastError('اختر المجلس'); return false; }
  return setCouncilBrand(store, brand, c, S(brand.id), `رُبط «${fixCouncilName(c.name_ar)}» بالبراند «${brand.name}»`, after);
}
export async function unlinkCouncil(store, brand, council, { after } = {}) {
  return setCouncilBrand(store, brand, council, null, `فُكّ «${fixCouncilName(council.name_ar)}» عن البراند «${brand.name}»`, after);
}
async function setCouncilBrand(store, brand, c, to, line, after) {
  try {
    guard(store, 'مجلس البراند');
    const was = c.brand_id ?? null;
    await store.actUpdate('councils', c.id, { brand_id: to });
    await audit(store, to ? 'brand_council_link' : 'brand_council_unlink', brand, line);
    offerUndo(line, () => store.actUpdate('councils', c.id, { brand_id: was }), after);
    after?.();
    return true;
  } catch (e) { return fail('تعذّر حفظ مجلس البراند', e); }
}
