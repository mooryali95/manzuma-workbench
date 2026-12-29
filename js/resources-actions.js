/**
 * resources-actions.js (U2 «الموارد»)
 * إضافة مورد وتعديله، وتغيير انتمائه بسبب (مع سطر في wb_affiliation_log)، وأدوار الجهة، والفرد يمثل جهة، والدمج — كلها بـ«تراجع».
 */
import { AFFILIATION, ENTITY_ROLES, KIND, kindKey, mergePlan } from './resources-model.js';
import { offerUndo } from './components/undo.js';
import { toastError, toastSticky } from './components/toast.js';
import { uid } from './models.js';
import { inOneOp } from './one-op.js';
import { sharingOn, isWriter } from './task-core.js';
import { canAddInside, addPersonInside } from './person-add.js';
import { ensureNames, linkedTaskIds, moveNamesOnMerge } from './person-names-actions.js';
import { keepAffiliation, seatBack } from './seat-affiliation.js';

const nowIso = () => new Date().toISOString();
export const canEditResources = (store) => !!(store?.canWrite && !store.isProposer);
const guard = (store, what) => {
  if (!canEditResources(store)) throw new Error('لا تملك صلاحية الكتابة');
  store.assertOnline?.(what);
};
const fail = (msg, e) => { toastError(`${msg}: ${e?.message || e}`); return false; };

/* G: المقاعد المثبتة للفرد (لتنبيه التحويل إلى خارجي) */
export const confirmedSeatsOf = (full, id) => (full?.features?.governance || full?.orgs?.length ? [] : full?.council_seats || [])
  .filter(s => !s.deleted_at && s.status === 'confirmed' && String(s.individual_id) === String(id));

/* G: فشل سطر السجل لا يُلغي تغيير الانتماء (القيمة الصحيحة في القاعدة أهم من سطر التاريخ):
   يبقى التغيير ويظهر خطأ دائم واضح يُغلق يدوياً. يعيد دالة حذف السطر أو null */
export async function logAffiliationSafe(store, kind, id, from, to, reason, name = '') {
  try { return await logAffiliation(store, kind, id, from, to, reason); }
  catch (e) {
    toastSticky(`تغيّر انتماء «${name || id}» إلى ${to === 'internal' ? 'داخلي' : to === 'external' ? 'خارجي' : '—'}، لكن تعذّر تسجيله في سجل الانتماء: ${e?.message || e}. أبلغ مالك النظام (صلاحية الإضافة إلى سجل الانتماء).`, { key: `aff-log-${id}` });
    return null;
  }
}

/* سطر في سجل الانتماء؛ يعيد دالة حذفه (أو null بلا الميزة) */
export async function logAffiliation(store, kind, id, from, to, reason) {
  if (!store?.full?.features?.resources) return null;
  const row = await store.actCreate('affiliation_log', { id: uid('aff'), subject_kind: KIND[kindKey(kind)].subject, subject_id: String(id),
    from_aff: from || null, to_aff: to, reason: String(reason || '').trim().slice(0, 300) || null, created_at: nowIso() });
  return row ? () => store.actRemove('affiliation_log', row.id) : null;
}

/* org: الكيان الذي يعمل فيه المستخدم {id, name} (v6_115)؛ الفرد يُضاف إليه مباشرة إن كان يحرره */
export async function createResource(store, kind, data = {}, { after, org = null } = {}) {
  const k = kindKey(kind);
  const name = String(data.name_ar || '').trim();
  if (!name) { toastError('اكتب الاسم'); return null; }
  try {
    guard(store, 'إضافة مورد');
    const aff = AFFILIATION[data.affiliation] ? data.affiliation : 'external';
    const rec = { id: uid(k), name_ar: name, sector: data.sector || null, notes: data.notes || null, affiliation: aff, affiliation_at: nowIso() };
    if (k === 'ent') rec.roles = (data.roles || []).filter(r => ENTITY_ROLES[r]);
    if (k === 'ind' && data.entity_id) rec.entity_id = String(data.entity_id);
    const here = k === 'ind' && org?.id && sharingOn(store.full) ? org : null, inside = here && canAddInside(store, here.id);
    const row = inside ? await addPersonInside(store, here.id, rec) : await store.actCreate(KIND[k].table, rec, `إضافة ${KIND[k].ar}: «${name}»`);
    if (!row) return null;
    /* G: الإنشاء «داخلياً» يكتب سطراً في السجل (— ← داخلي) */
    const undoLog = aff === 'internal' ? await logAffiliationSafe(store, k, row.id, null, 'internal', 'إنشاء', name) : null;
    await store.logAudit?.({ action: k === 'ind' ? 'individual_create' : 'entity_create', entity_type: KIND[k].subject, entity_id: String(row.id), summary_ar: `إضافة ${KIND[k].ar}: «${name}»` });
    offerUndo(inside ? `أُضيف ملف «${name}» إلى «${here.name}»` : here ? `أُضيف ملف «${name}» إلى الموارد. ربطه بـ«${here.name}» لمحرريه.` : `أُضيف «${name}»`, async () => { await undoLog?.(); await store.actRemove(KIND[k].table, row.id); }, after);
    after?.();
    return row;
  } catch (e) { fail('تعذّرت الإضافة', e); return null; }
}

export async function updateResource(store, kind, rec, patch, { after, label } = {}) {
  const k = kindKey(kind);
  try {
    guard(store, 'تعديل مورد');
    const before = Object.fromEntries(Object.keys(patch).map(f => [f, rec[f] ?? null]));
    await store.actUpdate(KIND[k].table, rec.id, patch, `تعديل «${rec.name_ar}»`);
    await store.logAudit?.({ action: 'resource_update', entity_type: KIND[k].subject, entity_id: String(rec.id), summary_ar: label || `تعديل «${rec.name_ar}»` });
    offerUndo(label || `عُدّل «${rec.name_ar}»`, () => store.actUpdate(KIND[k].table, rec.id, before), after);
    after?.();
    return true;
  } catch (e) { return fail('تعذّر الحفظ', e); }
}

const councilOf = (store, seat) => (store.full.councils || []).find(c => String(c.id) === String(seat.council_id));
/* opts.seatsToProposed: عند التحويل إلى خارجي، يُعاد كل مقعد مثبت له إلى «مقترح» ضمن التراجع نفسه */
export const setAffiliation = (store, ...a) => inOneOp(store, (s) => setAffiliationIn(s, ...a));   /* عملية واحدة في «سجل المنصة» */
async function setAffiliationIn(store, kind, rec, to, reason, { after, seatsToProposed = false } = {}) {
  const k = kindKey(kind);
  if (!AFFILIATION[to]) return false;
  if (!String(reason || '').trim()) { toastError('اكتب سبب التحول'); return false; }
  const from = rec.affiliation || null;
  if (from === to) { toastError(`«${rec.name_ar}» ${AFFILIATION[to].ar} أصلاً`); return false; }
  const undos = [];        /* كل ما يعكسه «تراجع» بعد النجاح */
  const seatUndos = [];    /* المقاعد وحدها: تُرجَع إن فشل الفعل بعد حفظ الانتماء */
  try {
    guard(store, 'تغيير الانتماء');
    const before = { affiliation: from, affiliation_at: rec.affiliation_at ?? null };
    const at = nowIso();
    await store.actUpdate(KIND[k].table, rec.id, { affiliation: to, affiliation_at: at }, `«${rec.name_ar}» أصبح ${AFFILIATION[to].ar}اً`);
    /* التراجع لا يكتب فوق تغيير لاحق: يُرجَع فقط إن بقي ما كتبناه */
    undos.push(() => restoreAffIfUnchanged(store, k, rec.id, to, at, before));
    const undoLog = await logAffiliationSafe(store, k, rec.id, from, to, reason, rec.name_ar);
    if (undoLog) undos.push(undoLog);
    let moved = 0;
    if (k === 'ind' && to === 'external' && seatsToProposed) {
      const seats = confirmedSeatsOf(store.full, rec.id), affBack = keepAffiliation(store, seats.map(s => ({ id: rec.id, council: councilOf(store, s) })));
      for (const seat of seats) {
        const prev = { status: seat.status, status_at: seat.status_at ?? null };
        await store.actUpdate('council_seats', seat.id, { status: 'proposed', status_at: nowIso(), updated_at: nowIso() }, `المقعد ${seat.seat_no}: مقترح (تحوّل «${rec.name_ar}» إلى خارجي)`);
        const back = async () => { await store.actUpdate('council_seats', seat.id, prev); await seatBack(store, affBack); };
        undos.push(back); seatUndos.push(back);
        moved++;
      }
    }
    await store.logAudit?.({ action: 'affiliation_change', entity_type: KIND[k].subject, entity_id: String(rec.id),
      summary_ar: `«${rec.name_ar}»: ${from ? AFFILIATION[from].ar : 'غير محدد'} ← ${AFFILIATION[to].ar} (${String(reason).trim()})${moved ? ` · ${moved} مقعد أُعيد إلى «مقترح»` : ''}` });
    const runUndo = async () => { for (const u of undos.slice().reverse()) await u(); };
    offerUndo(`«${rec.name_ar}» أصبح ${AFFILIATION[to].ar}اً${moved ? ' · المقعد مقترح' : ''}`, () => inOneOp(store, runUndo), after);
    after?.();
    return true;
  } catch (e) {
    for (const u of seatUndos.slice().reverse()) await u().catch(() => {});   /* المقاعد فقط؛ الانتماء وسطر سجله يبقيان */
    return fail('تعذّر تغيير الانتماء', e);
  }
}

/* G: يُرجع الانتماء إلى before فقط إن كانت القيمة الحالية ما زالت ما كتبه الفعل (to وتاريخه) */
export async function restoreAffIfUnchanged(store, kind, id, to, at, before) {
  const k = kindKey(kind);
  const cur = (store.full?.[KIND[k].table] || []).find(r => String(r.id) === String(id));
  if (cur && (cur.affiliation !== to || (at && cur.affiliation_at && String(cur.affiliation_at) !== String(at)))) {
    toastError(`لم يُرجَع انتماء «${cur.name_ar || id}»: تغيّر بعد هذا الفعل`);
    return false;
  }
  await store.actUpdate(KIND[k].table, id, before);
  return true;
}

export const toggleRole = (store, ent, role, opts) => {
  const cur = Array.isArray(ent.roles) ? ent.roles : [];
  const roles = cur.includes(role) ? cur.filter(r => r !== role) : [...cur, role];
  return updateResource(store, 'ent', ent, { roles }, { ...opts, label: `«${ent.name_ar}»: ${cur.includes(role) ? 'بلا' : ''} دور ${ENTITY_ROLES[role]?.ar || role}`.replace('  ', ' ') });
};

/* «أزل الانتماء» (المالك): ختم deleted_at، و«تراجع» يعيده كما كان */
export async function removeMembership(store, person, row, orgName, { after } = {}) {
  try {
    guard(store, 'الانتماء');
    if (store.auth ? !store.auth.isOwner : store.adapter?.localIsOwner?.() === false) throw new Error('الانتماء يزيله المالك');
    await store.actUpdate('resource_orgs', row.id, { deleted_at: nowIso() }, `أُزيل انتماء «${person.name_ar}» إلى «${orgName}»`);
    offerUndo(`أُزيل انتماء «${person.name_ar}» إلى «${orgName}»`, () => store.actUpdate('resource_orgs', row.id, { deleted_at: null }), after);
    after?.();
    return true;
  } catch (e) { return fail('تعذّر إزالة الانتماء', e); }
}

/* إرجاع المحذوف: من المحذوفات إن انتقل إليها، وإلا بختم deleted_at فارغاً (أو إعادة إنشائه بلا المحذوفات) */
async function restoreRow(store, table, rec) {
  if (!store.trashEnabled) return store.actCreate(table, { ...rec });
  const entry = (store.full?.trash || []).find(t => t._tb === table && String(t.id) === String(rec.id));
  if (entry) return store.restoreTrash(entry);
  return store.actUpdate(table, rec.id, { deleted_at: null, deleted_by: null, deleted_batch: null });
}

/* ما لا ينقله الدمج عن الفرد (v6_115). انتماء داخلي ومعه مقعد مثبت في الكيان لا يمنع: نقل المقعد ينقله.
   والمهمة المنجزة، والتي كتبها غيري، لا تمنعان وتبقيان على الاسم القديم (الثانية لا يغيّر مسؤولها إلا كاتبها).
   بيانات التواصل يراها المالك وصاحبها، فغيرهما يُقال له إنها لا تنتقل (contactsUnknown) */
/* named (v6_116): معرّفات مهام وضعها ربط الاسم عليه؛ تنتقل مع أسمائه فلا تمنع */
/* v6_118: من يحدّث بطاقات أو له رابط يعمل: ينقلها المالك أولاً، فلا تُنقل صامتة. والعضو المؤكد لا يمنع: البطاقة تتبع مقعده
   الخادم يجيب (wb_card_ties): بطاقته ورابطه قد يكونان خارج ما أراه. وإن تعذّر السؤال يُرمى TIES_UNKNOWN، فلا يُدمج ولا يُحذف */
export const TIES_UNKNOWN = 'تعذّر التحقق من بطاقاته ورابطه. أعد المحاولة';
export async function cardTies(store, id) {
  const f = store.full?.features || {};
  if (!f.cards && !f.cardsUnread) return [];   /* الترحيل لم يُطبَّق: لا بطاقات */
  let t = null;
  try { t = await store.adapter.cardCall('ties', { p_person: String(id) }); } catch (e) { console.warn('card ties:', e?.message || e); }
  if (typeof t?.cards !== 'boolean' || typeof t?.link !== 'boolean') throw new Error(TIES_UNKNOWN);
  return [t.cards && 'يحدّث بطاقات', t.link && 'رابط يعمل'].filter(Boolean);
}
export async function mergeTies(store, from, named = []) {
  const full = store.full || {}, id = String(from.id), hit = (v) => v != null && String(v) === id, live = (r) => r && !r.deleted_at;
  const works = ['products', 'initiatives', 'projects'].flatMap(t => full[t] || []).filter(live);
  const seated = new Set((full.council_seats || []).filter(s => live(s) && s.status === 'confirmed' && hit(s.individual_id))
    .map(s => (full.councils || []).find(c => live(c) && String(c.id) === String(s.council_id))?.org_id).filter(o => o != null).map(String));
  let contact = null;
  try { contact = await store.adapter?.personContact?.(id); } catch { contact = null; }
  return [
    ...await cardTies(store, id),
    (full.resource_orgs || []).some(r => live(r) && hit(r.individual_id) && !(r.affiliation === 'internal' && seated.has(String(r.org_id)))) && 'انتماء إلى كيان',
    (full.person_accounts || []).some(a => hit(a.individual_id)) && 'حساب مرتبط',
    (contact?.phone || contact?.email) && 'بيانات التواصل',
    (full.tasks || []).some(t => live(t) && !t.done && hit(t.assignee_individual_id) && isWriter(t, store.myUserId) && !named.includes(String(t.id))) && 'مهام كتبتها أنت',
    works.some(w => hit(w.responsible_id)) && 'مسؤولية عن أعمال',
    works.some(w => (w.team_ids || []).some(hit)) && 'فريق أعمال',
    (full.brands || []).some(b => live(b) && hit(b.owner_individual_id)) && 'مسؤولية عن براند',
    (full.council_reqs || []).some(r => live(r) && hit(r.owner_individual_id)) && 'متطلب مجلس'
  ].filter(Boolean);
}

/* الدمج: يُنقل كل ما يشير إلى from إلى into، ثم يُحذف from (إلى المحذوفات)؛ والتراجع يعيد كل شيء */
export const mergeResource = (store, ...a) => inOneOp(store, (s) => mergeResourceIn(s, ...a));   /* عملية واحدة في «سجل المنصة» */
async function mergeResourceIn(store, kind, from, into, { after } = {}) {
  const k = kindKey(kind);
  if (k === 'ind' && sharingOn(store.full)) {
    await ensureNames(store, { fresh: true });
    let ties;
    try { ties = await mergeTies(store, from, linkedTaskIds(store, from.id)); } catch (e) { toastError(`لم يُدمج: ${e.message}`); return false; }
    if (ties.length) { toastError(`انقل هذه أولاً أو أزلها: ${ties.join('، ')}.`); return false; }
  } else if (k === 'ind' && (store.full.resource_orgs?.some(r => !r.deleted_at && r.individual_id === from.id)
    || store.full.tasks?.some(t => t.assignee_individual_id === from.id))) {
    toastError('راجع ارتباطات الكيانات والتكليفات قبل دمج هذا المورد'); return false;
  }
  if (k === 'ind' && !sharingOn(store.full)) {
    let held;
    try { held = await cardTies(store, from.id); } catch (e) { toastError(`لم يُدمج: ${e.message}`); return false; }
    if (held.length) { toastError(`انقل هذه أولاً أو أزلها: ${held.join('، ')}.`); return false; }
  }
  const plan = mergePlan(store.full, k, from, into);
  if (!plan) { toastError('اختر مورداً آخر للدمج'); return false; }
  if (plan.clash.length) { toastError(`«${into.name_ar}» يشغل مقعداً في المجلس نفسه؛ فرّغ أحد المقعدين أولاً`); return false; }
  const undos = [];
  const affBack = keepAffiliation(store, plan.seats.flatMap(s => [from.id, into.id].map(id => ({ id, council: councilOf(store, s) }))));
  /* تُجرّب كل الخطوات، وما تم يخرج من القائمة فلا تكرره ضغطة ثانية. تعيد أول خطأ */
  const runUndo = async () => { let bad = null; for (const u of undos.slice().reverse()) try { await u(); undos.splice(undos.indexOf(u), 1); } catch (e) { bad ??= e; } return bad; };
  try {
    guard(store, 'دمج الموارد');
    for (const s of plan.seats) {
      await store.actUpdate('council_seats', s.id, { individual_id: String(into.id) });
      undos.push(async () => { await store.actUpdate('council_seats', s.id, { individual_id: String(from.id) }); await seatBack(store, affBack); });
    }
    for (const m of plan.members) {
      if (k === 'ind') {
        await store.actRemoveMember(m.formation_id, m.individual_id);
        undos.push(() => store.actAddMember(m.formation_id, m.individual_id));
        if (!m.dup) { await store.actAddMember(m.formation_id, into.id); undos.push(() => store.actRemoveMember(m.formation_id, into.id)); }
      } else {
        await store.actRemoveEntityFromFormation(m.formation_id, m.entity_id);
        undos.push(() => store.actAddEntityToFormation(m.formation_id, m.entity_id));
        if (!m.dup) { await store.actAddEntityToFormation(m.formation_id, into.id); undos.push(() => store.actRemoveEntityFromFormation(m.formation_id, into.id)); }
      }
    }
    for (const p of plan.reps) {
      await store.actUpdate('individuals', p.id, { entity_id: String(into.id) });
      undos.push(() => store.actUpdate('individuals', p.id, { entity_id: String(from.id) }));
    }
    for (const it of plan.items) {
      await store.actUpdate(it.tb, it.id, { entity_id: String(into.id) });
      undos.push(() => store.actUpdate(it.tb, it.id, { entity_id: String(from.id) }));
    }
    const named = k === 'ind' && await moveNamesOnMerge(store, from, into, undos);
    await store.actRemove(KIND[k].table, from.id);
    undos.push(() => restoreRow(store, KIND[k].table, from));
    await store.logAudit?.({ action: 'resource_merge', entity_type: KIND[k].subject, entity_id: String(into.id), summary_ar: `دمج «${from.name_ar}» في «${into.name_ar}» (${plan.line})` });
    offerUndo(`دُمج «${from.name_ar}» في «${into.name_ar}»`, () => {
      if (named) store.assertOnline('names');   /* أسماؤه لا تدخل الطابور: لا يقال «تم التراجع» ونصفه لم يعد */
      return inOneOp(store, async () => { const bad = await runUndo(); if (bad) throw bad; });
    }, after);
    after?.();
    return true;
  } catch (e) { await runUndo(); return fail('تعذّر الدمج', e); }
}
