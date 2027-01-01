/**
 * cards-actions.js (خطة 2027، المرحلة 1): أفعال المكتب على البطاقات. خارج Store (واجهته ثابتة) وبلا DOM إلا الرسالة و«تراجع».
 * كل تأكيد وإعادة ورد يمر بدالة خادمية واحدة cardCall تفحص الصلاحية وما رآه المكتب، وتعيد ما يلزم «تراجع».
 * الرابط: الرمز لا يُحفظ ولا يُكتب في الصفحة؛ يعيش داخل نقرة النسخ وحدها.
 */
import { offerUndo as offer } from './components/undo.js';
import { toastError, toastInfo, toastSuccess } from './components/toast.js';
import { canWriteCouncil } from './council-gate.js';
import { writeIn } from './queue-actions.js';
import { resolveHome } from './hierarchy-model.js';
import { completionNote, syncCompletion } from './completion-sync.js';
import { inOneOp } from './one-op.js';
import { own } from './own-action.js';
import { afterAction, readCards } from './cards-live.js';
import { uid } from './models.js';
import { CHOICES, count, dayText, newDraft, sendBody } from './card-rules.js';
import { answersOn, decidable, decideRows, linkMessage, linkUrl, memberSeen, reqCouncil, withoutCards } from './cards-model.js';
import { createPerson } from './seats-actions.js';
import { councilOrg } from './person-add.js';
import { fixCouncilName, nameText as nm } from './terms.js';

const S = (v) => (v == null ? '' : String(v));
export const isCardOwner = (store) => (store.auth ? !!store.auth.isOwner : store.adapter?.localIsOwner?.() !== false);
/* مرآة wb_card_can: عمل بلا مجلس للمالك وحده؛ والمقترِح لا يكتب هنا، ولا فعل يمر بالمقترحات */
export function canWriteCard(store, item) {
  if (isCardOwner(store)) return true;
  const cid = resolveHome(item, store.full).councilId;
  return cid != null && canWriteCouncil(store, cid);
}
const why = (e) => S(e?.message || e) || 'خطأ غير معروف';
/* رسائل «تراجع» هنا: آخر اثنتين وحدهما، فلا تغطي الصفوف التالية. وما يُتراجع عنه الآن، وما يبقى حتى يُغلق، لا يُرفع */
export function lastUndos(n = 2) {
  const all = [...(globalThis.document?.querySelectorAll?.('.toast-container .toast-undo:not(.toast-sticky)') || [])].filter(t => !t.style.animation && !t.querySelector('[data-tu-close], .tu-btn:disabled'));
  for (const t of all.slice(0, Math.max(0, all.length - n))) t.remove();
}
const offerUndo = (...a) => { const t = offer(...a); lastUndos(); return t; };
async function call(store, fn, args = {}) {
  store.markLocalWrite();            /* بوابة «القيادة» ترفض هنا */
  store.assertOnline('cards');
  return own.during(() => store.adapter.cardCall(fn, args));
}
const fresh = (store) => own.during(() => store.reload().catch(() => {}));   /* الفعل حُفظ؛ وفشل القراءة لا يعني فشله */
const freshCards = (store, saved = true) => own.during(() => afterAction(store, saved));   /* البوابة والرد والأيام والتحديث: البطاقات وحدها تُقرأ */
/* ينفّذ ويعيد القراءة ويعرض «تراجع». يعيد جواب الخادم، أو null إن رُفض */
async function act(store, fn, args, message, after, fail = 'لم يُحفظ', read = freshCards) {
  try {
    const undo = await call(store, fn, args);
    await read(store);
    offerUndo(message, undoing(store, undo, after, read), after);
    after?.();
    return undo;
  } catch (e) { toastError(`${fail}: ${why(e)}`); await read(store, false); after?.(); return null; }
}
/* «تراجع» بجواب الخادم. إن رُفض قُرئت البطاقة من جديد ورُسمت، فلا يبقى على الشاشة ما تغيّر */
const undoing = (store, undo, after, read = freshCards) => async () => {
  try { await call(store, 'undo', { p: undo }); } catch (e) { await read(store, false); after?.(); throw e; }
  await read(store);
};

/* حالة الروابط بلا الرمز. تعذّرها لا يوقف الصفحة */
export async function linksState(store) {
  try { return await store.adapter.cardCall('links_state', {}) || []; } catch { return null; }
}

/* ─── البوابة والرد والإعادة ─── */
export const confirmGate = (store, card, u, after) => act(store, 'review', { p_update: u.id, p_action: 'confirm' }, `أُكدت «${u.gate_name}» في ${card.name}`, after, 'لم تُؤكَّد البوابة');
export const returnGate = (store, card, u, reason, after) => act(store, 'review', { p_update: u.id, p_action: 'return', p_text: reason }, `أُعيدت «${u.gate_name}» في ${card.name}. السبب يظهر لصاحب البطاقة`, after, 'لم تُعَد البوابة');
/* u: تحديث، أو طلب تعديل (kind: 'ask') وله رده وحده */
export const replyTo = (store, card, u, text, after) => act(store, ...(u.kind === 'ask' ? ['ask_reply', { p_ask: u.id, p_text: text }] : ['review', { p_update: u.id, p_action: 'reply', p_text: text }]), `أُرسل الرد في ${card.name}. يظهر لصاحب البطاقة`, after, 'لم يُحفظ الرد');
/* الأعضاء بـwb_card_return كما كانوا. وكل جواب غيرهم في v6_119 بـwb_card_decide: يقارن السطر كله، فلا يُعاد جواب تغيّر وقته أو يومه أو قراره وحده */
export const returnEntry = (store, card, req, e, reason, after) => act(store, ...(answersOn(store.full) && decidable(req.kind) ? ['decide', { p_rows: decideRows([e]), p_reason: reason }]
  : ['return', { p_entry: e.id, p_reason: reason, p_seen: e.name || e.text || e.on || '', ...(req.kind === 'members' && memberSeen(e) ? { p_seen_more: memberSeen(e) } : {}) }]), `أُعيد «${e.name || req.title}» في ${card.name}. السبب يظهر لصاحب البطاقة`, after, 'لم يُعَد');
/* تأكيد أجوبة مطلوب واحد. سبقك زميل إليها كلها: لا شيء لتراجع عنه */
const okSay = (card, req, e) => (req.kind !== 'decision' ? `أُكد «${req.title}» في ${card.name}` : `${card.name}: أُكد جواب «${req.title}»${CHOICES[e.choice] ? `: ${CHOICES[e.choice]}` : ''}`);   /* القرار بجوابه: تأكيد الجواب ليس اعتماداً */
export async function confirmAnswers(store, card, req, entries, after) {
  try {
    const undo = await call(store, 'decide', { p_rows: decideRows(entries), p_reason: null });
    await freshCards(store);
    if (undo?.rows?.length) offerUndo(okSay(card, req, entries[0]), undoing(store, undo, after), after); else toastInfo(`«${req.title}» في ${card.name} مؤكد من قبل`);
    after?.();
    return undo;
  } catch (e) { toastError(`لم يُؤكَّد: ${why(e)}`); await freshCards(store, false); after?.(); return null; }
}
/* رأس البطاقة (wb_card_edit): الشريك ويوم الإعادة واليوم المقترح والمقاعد.
   patch وseen بالمفاتيح نفسها: ما يُكتب، وما كان على الشاشة. الرأس في جدول الأعمال، فتُقرأ المنصة كلها لا البطاقات وحدها */
export const editHead = (store, card, patch, seen, after) => act(store, 'edit', { p_item: S(card.id), p_patch: patch, p_seen: seen }, `حُفظت بيانات «${card.name}»`, after, 'لم يُحفظ', fresh);

/* ─── ما في البطاقة (v6_120): يُحفظ في الحال، ولكلٍّ «تراجع». والإزالة لا تمحو ما كُتب ─── */
/* rows: [{ id, kind, title, gate, council, needed, offer }]. المعرّف من المتصفح، فالإعادة لا تضيف مرتين */
const added = (card, rows) => `أُضيف ${rows.map(r => `«${r.title}»`).join(' و')} إلى ${card.name}`;
export async function addReqs(store, card, rows, after) {
  let undo, text = added(card, rows), bad = null;
  try { undo = await call(store, 'req_add', { p_item: S(card.id), p_rows: rows }); } catch (e) { bad = e; }
  await freshCards(store, !bad);
  if (bad) {   /* ضاع الرد بعد الحفظ: المطلوب في البطاقة بما أُرسل أول مرة. يُقال ما فيها، وله «تراجع»، ولا يُحفظ ما عُدّل بعده صامتاً */
    const have = rows.map(r => (store.full.card_reqs || []).find(q => S(q.id) === S(r.id) && !q.deleted_at));
    if (!have.every(Boolean)) { toastError(`لم يُضف: ${why(bad)}`); after?.(); return null; }
    undo = { kind: 'req_add', item: S(card.id), ids: rows.map(r => S(r.id)) };
    text = `${added(card, have)} من محاولتك السابقة. راجع ما فيه`;
  }
  offerUndo(text, undoing(store, undo, after), after);
  after?.();
  return undo;
}
/* من v6_120 تُرسل أسطر المطلوب كلها كما قُرئت، لا ما ظهر منها وحده: سطر عضو فرغ مقعده لا يظهر */
const reqSeen = (store, req) => ({ title: req.row.title, offer_on: req.row.offer_on ?? null, needed: req.row.needed ?? null, council_id: req.row.council_id ?? null, phase_id: req.row.phase_id ?? null,
  entries: (store.full.card_entries || []).filter(e => S(e.req_id) === S(req.id) && e.state !== 'withdrawn').map(e => S(e.id)) });
export const removeReq = (store, card, req, after) => act(store, 'req_remove', { p_req: S(req.id), p_seen: reqSeen(store, req) }, `أُزيل «${req.title}» من ${card.name}. ما كُتب فيه محفوظ`, after, 'لم يُزل');
/* «أعده»: هو «تراجع» الإزالة نفسه بلا مهلة. وتراجعه إزالة بما عليه الآن */
export async function restoreReq(store, card, row, after) {
  try {
    await call(store, 'undo', { p: { kind: 'req_remove', req: S(row.id) } });
    await freshCards(store);
    offerUndo(`عاد «${row.title}» إلى ${card.name}`, async () => {
      const now = (store.full.card_reqs || []).find(r => S(r.id) === S(row.id) && !r.deleted_at);
      if (now) await call(store, 'req_remove', { p_req: S(row.id), p_seen: reqSeen(store, { id: row.id, row: now }) });
      await freshCards(store);
    }, after);
    after?.();
    return { ok: true };
  } catch (e) { toastError(`لم يعد: ${why(e)}`); await freshCards(store, false); after?.(); return null; }
}
/* قراءة: مسموحة في «القيادة»، ولا تُحسب كتابة */
export async function removedReqs(store, card) {
  try { return await store.adapter.cardCall('removed', { p_item: S(card.id) }) || []; } catch (e) { return { error: why(e) }; }
}
/* «غيّر الموعد»: يعود الاختيار إلى صاحب البطاقة. الرسالة تقول ما فعله الخادم بموعد الخطة */
export async function reopenDay(store, card, req, entry, offer, after) {
  try {
    const r = await call(store, 'reopen', { p_req: S(req.id), p_entry: S(entry.id), p_offer: offer || null });
    await freshCards(store);
    const plan = r.gate === 'moved' ? `. موعد الخطة الآن ${dayText(r.gate_on)}` : r.gate === 'kept' ? '. لم يتغيّر موعد الخطة' : '';
    offerUndo(`${card.name}: يختار صاحب البطاقة يوماً جديداً لـ«${req.title}»${plan}`, undoing(store, r.undo, after), after);
    after?.();
    return { gate: r.gate, gate_on: r.gate_on };
  } catch (e) { toastError(`لم يُحفظ: ${why(e)}`); await freshCards(store, false); after?.(); return null; }
}

/* ─── الأيام المقترحة: يوم واحد، أو تُعاد كلها ─── */
const DAY_SAY = { fixed: '، وثُبّت في الخطة', outside: '. خارج شهر الخطة، فلم يتغيّر موعدها', no_gate: '', no_dates: '', done: '. البوابة مغلقة، فلم يتغيّر موعدها' };
async function days(store, args, message, after) {
  try {
    const r = await call(store, 'dates', args);
    await freshCards(store, !!r?.ok);
    if (!r?.ok) { toastError(r?.error || 'لم يُحفظ'); after?.(); return null; }
    offerUndo(message(r), undoing(store, r.undo, after), after);
    after?.();
    return r;
  } catch (e) { toastError(`لم يُحفظ: ${why(e)}`); await freshCards(store, false); after?.(); return null; }
}
export const chooseDay = (store, card, req, seen, entry, after) => days(store, { p_req: req.id, p_seen: seen, p_pick: entry.id, p_reason: null }, (r) => `${card.name}: اختير ${dayText(r.on)}${DAY_SAY[r.why] || ''}${r.gate_on && r.gate_on !== r.on ? `. البوابة على ${dayText(r.gate_on)}، آخر يوم مؤكد` : ''}`, after);
export const returnDays = (store, card, req, seen, reason, after) => days(store, { p_req: req.id, p_seen: seen, p_pick: null, p_reason: reason }, () => `أُعيدت الأيام المقترحة في ${card.name}. السبب يظهر لصاحب البطاقة`, after);

/* ─── الأعضاء ─── */
export const CODE_TEXT = { no_council: 'اختر المجلس أولاً، ثم أكّد الأعضاء', gone: 'تغيّرت بيانات هذا العضو. راجعها ثم أكّد', same_name: 'في الموارد شخص بهذا الاسم. هل هو نفسه؟', choose_seat: 'بقيت مقاعد لها صفات. اختر المقعد', taken: 'هذا المقعد مشغول الآن. اختر غيره' };
export const fullText = (n) => `${n === 6 ? 'المقاعد الستة' : `المقاعد كلها (${n})`} ممتلئة`;
/* يعيد { code? , rows: { entry: {code, free, seats} } } لما بقي بلا تأكيد */
export async function confirmMembers(store, card, req, rows, after) {
  const cid = S(req.row.council_id);
  try {
    const r = await call(store, 'members', { p_req: req.id, p_rows: rows });
    if (!r?.ok) { await fresh(store); toastError(CODE_TEXT[r?.code] || r?.error || 'لم يُؤكَّد أحد'); after?.(); return { code: r?.code || 'error', rows: {} }; }
    await fresh(store);
    const left = Object.fromEntries((r.rows || []).filter(x => !x.ok).map(x => [x.entry, x])), n = (r.rows || []).length - Object.keys(left).length;
    if (n) {
      const council = (store.full.councils || []).find(c => S(c.id) === cid), name = fixCouncilName(council?.name_ar) || 'المجلس';
      const note = council ? await completionNote(store, council).catch(() => '') : '';
      offerUndo(`${card.name}: ${n === 1 ? 'أُكد عضو وظهر' : n === 2 ? 'أُكد عضوان وظهرا' : `أُكد ${count(n, '', '', 'أعضاء', 'عضواً')} وظهروا`} في «${name}»${note || ''}`, async () => {
        await undoing(store, r.undo, after, fresh)();
        if (council) await syncCompletion(store, council).catch(() => {});
      }, after);
    } else toastError(CODE_TEXT[Object.values(left)[0]?.code] || (Object.values(left)[0]?.code === 'full' ? fullText(Object.values(left)[0].seats) : 'لم يُؤكَّد أحد'));
    after?.(left);
    return { rows: left };
  } catch (e) { toastError(`لم يُؤكَّد أحد: ${why(e)}`); await fresh(store); after?.(); return { code: 'error', rows: {} }; }
}

/* ─── حدّث نيابة عنه ─── */
/* last: آخر محاولة { key, body } تُحفظ عند المستدعي: المفتاح نفسه للنص نفسه وحده، فلا يتكرر التحديث.
   draft = null: المسودة لم تتغير منذ last، فيُعاد جسمها كما هو ولو وصلت أسطرها في هذه الأثناء */
export async function officeSend(store, card, draft, last, after, say = `حُفظ تحديث ${card.name}`) {
  const s = draft ? sendBody([{ id: card.id, draft }], last) : last;
  try {
    const r = await call(store, 'office_send', { p_item: card.id, p_person: card.main ? S(card.main.id) : null, p_key: s.key, p_card: s.body.cards[0] });
    await freshCards(store);
    const skipped = r?.skipped || [], n = skipped.length, told = skipped.some(x => x.why);   /* v6_119 يقول سبب كل سطر: يبقى في النموذج بسببه */
    toastSuccess(say + (told ? `. ${count(n, 'سطر واحد لم يُحفظ', 'سطران لم يُحفظا', 'أسطر لم تُحفظ', 'سطراً لم يُحفظ')}، والسبب في البطاقة` : n ? `. ${count(n, 'سطر واحد لم يتغير', 'سطران لم يتغيرا', 'أسطر لم تتغير', 'سطراً لم يتغير')} لأنه أُكد من قبل` : ''));
    after?.();
    return { ok: true, last: s, skipped: told ? skipped : [] };
  } catch (e) { toastError(`لم يُحفظ. ما كتبته باقٍ هنا: ${why(e)}`); return { ok: false, last: s }; }
}
/* «انتهى العائق»: تحديث من المكتب بلا شخص، فلا يغيّر من حدّث هذا الأسبوع. مفتاح واحد لكل عائق، فالإعادة لا تكرره. لا «تراجع»: السطر لا يُحذف */
const ended = new Map();
export async function endBlocker(store, card, after) {
  try { await readCards(store); /* ترمي إن لم تُقرأ البطاقات كاملة، فلا يُكتب شيء */ } catch (e) { console.warn('cards read:', why(e)); toastError('لم يُسجَّل «لا عائق»: تعذّر التحقق من آخر عائق. أعد المحاولة'); return false; }
  const id = S(card.blockerRow.id), now = (store.full.card_updates || []).filter(u => S(u.item_id) === S(card.id) && (u.blocker || u.no_blocker)).sort((a, b) => S(b.at).localeCompare(S(a.at)))[0], say = `سُجّل «لا عائق» في ${card.name}`;
  if (now?.no_blocker && now.send_key === ended.get(id)?.key) { toastSuccess(say); after?.(); return true; }   /* ضاع الرد ووصل التحديث */
  if (S(now?.id) !== id) { toastError('تغيّر العائق وأنت هنا. راجعه ثم أعد المحاولة'); after?.(); return true; }
  const r = await officeSend(store, { ...card, main: null }, { ...newDraft(), block: 'no' }, ended.get(id), after, say);
  ended.set(id, r.last);
  return r.ok;
}

/* ─── من يحدّث، والمجلس: كتابة عادية عبر المتجر ─── */
const enter = (store, item) => { if (!canWriteCard(store, item)) throw new Error('صلاحيتك على هذه البطاقة للقراءة فقط'); store.assertOnline('cards'); writeIn(store, resolveHome(item, store.full).councilId); };
const peopleRows = (full, cardId) => (full.card_people || []).filter(r => !r.deleted_at && S(r.item_id) === S(cardId));
/* البطاقة كما يجب أن تكون: want = Map(الشخص ← دوره). القاعدة تسمح بأساس حي واحد، فالرفع والتنزيل قبل الترقية والإضافة */
async function shape(s, store, card, want, label, back) {
  const rows = peopleRows(s.full, card.id), role = (r) => want.get(S(r.individual_id)), name = 'card_people';
  const put = async (r, patch, was) => { await s.actUpdate(name, r.id, patch, label); back.push(() => store.actUpdate(name, r.id, was)); };
  for (const r of rows.filter(x => !role(x))) await put(r, { deleted_at: new Date().toISOString() }, { deleted_at: null });
  for (const to of ['contributor', 'main']) for (const r of rows.filter(x => role(x) === to && x.role !== to)) await put(r, { role: to }, { role: r.role });
  for (const [id, to] of want) if (!rows.some(r => S(r.individual_id) === id)) {
    const row = await s.actCreate(name, { id: uid('cp'), item_id: card.id, individual_id: id, role: to }, label);
    back.push(() => store.actUpdate(name, row.id, { deleted_at: new Date().toISOString() }));
  }
}
/* «تراجع» متعدد الخطوات: الخطوة تخرج من القائمة بعد نجاحها وحدها، فضغطة ثانية تكمل من حيث وقف ولا تقول «تم» وشيء لم يعد */
async function rewind(back) { while (back.length) { await back.at(-1)(); back.pop(); } }
const peopleSig = (full, jobs) => JSON.stringify(jobs.map(j => [S(j.card.id), peopleRows(full, j.card.id).map(r => `${r.individual_id}:${r.role}`).sort()]));
/* يكتب الوظائف كلها ويضيف عكسها إلى back. إن فشل أعاد ما كتبه هو، وقال ما بقي إن لم يعد كله */
async function writePeople(s, store, jobs, label, back) {
  const mine = [];
  try { for (const j of jobs) { enter(s, j.card.item); await shape(s, store, j.card, j.want, label, mine); } } catch (e) {
    try { await rewind(mine); } catch { throw Object.assign(new Error(`حُفظ جزء من التغيير وبقي جزء. راجع من يحدّث البطاقة: ${why(e)}`), { part: true }); }
    throw e;
  }
  back.push(...mine);
  return mine.length;
}
/* أول ضغطة تقارن ما في البطاقة بما تركه الفعل، فلا يُمحى تغيير زميل. وبعد أن تبدأ الإعادة لا مقارنة */
function peopleUndo(store, jobs, back) {
  const left = peopleSig(store.full, jobs); let begun = false;
  return async () => {
    for (const j of jobs) enter(store, j.card.item);
    if (!begun) { await fresh(store); if (peopleSig(store.full, jobs) !== left) throw new Error('تغيّر من يحدّث البطاقة بعد فعلك، فلا تراجع من هنا'); }
    begun = true;
    try { await rewind(back); } catch (e) { await fresh(store); throw e; }
  };
}
/* من رابطه يعمل ولم تبق له بطاقة. غير المالك لا يرى رابط من رُفع من بطاقاته، فيُعتمد ما قُرئ قبل الفعل */
function linkWatch(store, jobs) {
  const touched = [...new Set(jobs.flatMap(j => [...j.want.keys(), ...peopleRows(store.full, j.card.id).map(r => S(r.individual_id))]))];
  let before = null;
  return { start: async () => { before = await linksState(store); },
    empty: async () => {
      const now = isCardOwner(store) ? await linksState(store) || before || [] : before || [], live = new Set(now.filter(l => l.state === 'live').map(l => S(l.person_id)));
      return withoutCards(store.full, touched).filter(p => live.has(S(p.id)));
    } };
}
const askEmpty = async (watch, onEmpty) => { if (!onEmpty) return; const who = await watch.empty(); if (who.length) onEmpty(who); };
/* jobs: [{ card: { id, item }, want }]. onEmpty(أشخاص): رابطهم يعمل ولم تبق لهم بطاقة، بعد الفعل أو بعد «تراجع» */
export const setPeople = (store, jobs, label, { after, onEmpty } = {}) => inOneOp(store, async (s) => {
  const back = [], watch = linkWatch(store, jobs);
  try { for (const j of jobs) enter(s, j.card.item); if (onEmpty) await watch.start(); await writePeople(s, store, jobs, label, back); }
  catch (e) { await fresh(store); toastError(e.part ? why(e) : `لم يُحفظ: ${why(e)}`); after?.(); return false; }
  if (back.length) { const undo = peopleUndo(store, jobs, back); offerUndo(label, async () => { await undo(); await fresh(store); await askEmpty(watch, onEmpty); }, after); }
  after?.();
  if (back.length) await askEmpty(watch, onEmpty);
  return true;
});
/* ما في نافذة «من يحدّثها» فرقاً عمّا فُتحت عليه، فوق ما في البطاقة الآن: ما أضافه زميل وهي مفتوحة لا يُرفع.
   was و now: { main, helpers }. يعيد want، أو null إن غيّر الزميل ما تغيّره أنت */
export function peopleDiff(full, cardId, was, now) {
  const want = wantOf(full, cardId, null), main = [...want].find(([, r]) => r === 'main')?.[0] || '';
  for (const id of was.helpers) if (!now.helpers.includes(id)) { if (want.get(id) === 'main') return null; want.delete(id); }
  for (const id of now.helpers) if (!was.helpers.includes(id) && !want.has(id)) want.set(id, 'contributor');
  if (now.main !== was.main) {
    if (main !== was.main) return null;
    if (now.helpers.includes(main)) want.set(main, 'contributor'); else want.delete(main);
    if (now.main) want.set(now.main, 'main');
  }
  return want;
}
export const PEOPLE_MOVED = 'تغيّر من يحدّث البطاقة وأنت هنا. أغلق النافذة وراجعها';
/* «بطاقات {الاسم}»: وظيفة لكل بطاقة تغيّر فيها، فرقاً عمّن كان عليها حين فُتحت النافذة.
   rows: [{ card, was: { main, helpers }, role: 'main' | 'contributor' | null, keep }]. keep: من كان يحدّثها يبقى مساعداً.
   moved: بطاقات غيّرها زميل، فلا يُحفظ شيء */
export function personJobs(full, personId, rows) {
  const id = S(personId), jobs = [], moved = [];
  for (const { card, was, role, keep } of rows) {
    const mine = was.main === id ? 'main' : was.helpers.includes(id) ? 'contributor' : null;
    if (role === mine) continue;
    const main = role === 'main' ? id : mine === 'main' ? '' : was.main, helpers = was.helpers.filter(x => x !== id);
    if (role === 'contributor') helpers.push(id);
    if (role === 'main' && was.main && keep) helpers.push(was.main);
    const want = peopleDiff(full, card.id, was, { main, helpers });
    if (want) jobs.push({ card, want }); else moved.push(card);
  }
  return { jobs, moved };
}
/* من على البطاقة الآن ومعهم هذا الشخص بدوره. من يحدّثها الجديد يحل محل القديم، ومن ليس في الموارد يُرفع */
export function wantOf(full, cardId, personId, role) {
  const want = new Map(peopleRows(full, cardId).filter(r => (full.individuals || []).some(p => S(p.id) === S(r.individual_id) && !p.deleted_at)).map(r => [S(r.individual_id), r.role]));
  if (role === 'main') for (const [id, r] of want) if (r === 'main') want.delete(id);
  return personId == null ? want : want.set(S(personId), role);
}
/* ─── «رابط لشخص»: الشخص، ثم بطاقاته، ثم الرابط والرسالة. للمالك وحده ───
   flow: كل ما كُتب في محاولات النافذة { undos (البطاقات), made: { id, name, org }, link: { id, person }, renewed }. كل خطوة تحمل صاحبها، فلا يعتمد «تراجع» على من هو مختار الآن.
   والفشل يعود إلى النافذة نصاً: لا رسالة ولا «تراجع» فوق نافذة مفتوحة */
export const newFlow = () => ({ undos: [], told: [], made: null, link: null, renewed: false });
export const flowOpen = (f) => !!(f.undos.length || f.made || f.link);
const alive = (store, id) => (store.full.individuals || []).some(p => S(p.id) === S(id) && !p.deleted_at);
/* ما بقي محفوظاً منها، بجملة واحدة */
export const flowKept = (f) => [f.made && `أُضيف ${f.made.name} إلى الموارد`, f.undos.length && 'حُفظت بطاقاته', f.link && 'أُنشئ الرابط'].filter(Boolean).join('، و');
/* يعيد كل ما كُتب: البطاقات، ثم الرابط الذي أنشأه، ثم من أضافه إن لم يُستعمل. ما نجح يخرج منها، فالضغطة الثانية تكمل. يعيد ملاحظة إن بقي الشخص.
   ومن أضافه الفعل فكل رابط يعمل له من الفعل نفسه، ولو ضاع رد إنشائه. onEmpty: لمن يطلب «تراجع» الآن، لا لمن كتب */
export async function undoFlow(store, flow, onEmpty) {
  const undo = (person, link, made) => call(store, 'undo', { p: { kind: 'person_link', person, link, made: !!made, org: made?.org ?? null } });
  const made = flow.made;
  try {
    await rewind(flow.undos);
    if (flow.link) { await undo(flow.link.person, flow.link.id, null); flow.link = null; }
    else if (made && alive(store, made.id)) await call(store, 'link', { p_action: 'stop', p_person: made.id, p_until: null });
    if (made) { await undo(made.id, null, made); flow.made = null; }
  } catch (e) {
    await fresh(store);   /* قد يضيع الرد بعد أن تم الفعل: ما زال من القاعدة خرج من هنا، فلا تبني عليه المحاولة التالية */
    if (made && !alive(store, made.id)) flow.made = null;
    if (flowOpen(flow)) throw e;
  }
  await fresh(store);
  const told = flow.told; flow.told = [];
  for (const w of told) await askEmpty(w, onEmpty);
  return made && alive(store, made.id) ? `بقي ${made.name} في الموارد لأنه مستعمل في مكان آخر` : '';
}
const flowToast = (store, flow, say, undone, onEmpty, opts) => offerUndo(say, async () => { const note = await undoFlow(store, flow, onEmpty); if (note) toastInfo(note); }, undone, opts);
/* أُغلقت النافذة وبقي شيء محفوظ بلا رابط: رسالة واحدة تبقى، و«تراجع» فيها */
export const keptToast = (store, flow, undone, onEmpty) => flowToast(store, flow, `${flowKept(flow)}، ولم يُنشأ الرابط`, undone, onEmpty, { stay: true });
/* spec: { person | name, picks: [{ card, role }], until (null: يبقى رابطه العامل), renew, today, flow }
   يعيد { ok, person, copied } أو { ok: false, person, error }: ما كُتب قبل الفشل في flow، وperson فيها فلا يُضاف مرتين */
export async function sendLink(store, spec, { after, undone = after, onEmpty } = {}) {
  const flow = spec.flow || newFlow();
  let person = spec.person || null;
  const job = (async () => {
    if (!isCardOwner(store)) throw new Error('الروابط للمالك وحده');
    store.markLocalWrite(); store.assertOnline('cards');
    if (person && !alive(store, person.id)) throw new Error(`${nm(person.name_ar)} لم يعد في الموارد. اختر الشخص من جديد`);
    if (!spec.picks.length && !(person && withoutCards(store.full, [S(person.id)]).length === 0)) throw new Error('اختر بطاقة واحدة على الأقل');
    if (!person) {
      const org = spec.picks.map(p => councilOrg(store.full, resolveHome(p.card.item, store.full).councilId)).find(o => o != null) ?? null;
      person = await createPerson(store, { name_ar: spec.name, orgId: org });
      if (!person) throw new Error('لم يُضف الشخص');
      flow.made = { id: S(person.id), name: nm(person.name_ar), org };
    }
    const name = nm(person.name_ar);
    if (spec.picks.length) {
      const jobs = spec.picks.map(p => ({ card: p.card, want: wantOf(store.full, p.card.id, S(person.id), p.role) })), back = [], watch = linkWatch(store, jobs);
      await watch.start();
      if (await inOneOp(store, (s) => writePeople(s, store, jobs, `بطاقات ${name}`, back))) { flow.undos.push(peopleUndo(store, jobs, back)); flow.told.push(watch); await askEmpty(watch, onEmpty); }
    }
    const r = spec.until ? await call(store, 'link', { p_action: 'new', p_person: S(person.id), p_until: spec.until }) : await call(store, 'link', { p_action: 'copy', p_person: S(person.id), p_until: null });
    if (r?.state !== 'live') throw new Error('لا رابط يعمل. أنشئ رابطاً جديداً');
    if (spec.until || flow.made?.id === S(person.id)) { flow.link = { id: r.id, person: S(person.id) }; flow.renewed = !!spec.renew && !flow.made; }
    return linkMessage(name, spec.today, linkUrl(location.origin, r.token));
  })();
  const copied = copy(() => job).then(() => true, () => false);   /* يبدأ داخل النقرة: الحافظة تطلب ذلك */
  try { await job; } catch (e) { await copied; await fresh(store); return { ok: false, person, error: why(e) }; }
  const ok = await copied, name = nm(person.name_ar);
  /* ما سيفعله «تراجع» يُقال قبل ضغطه */
  const more = [flow.link && (flow.renewed ? 'يوقف الرابط الجديد، والقديم لا يعود' : 'يوقف هذا الرابط'), flow.made && `يزيل ${flow.made.name} من الموارد`].filter(Boolean).join('، و');
  const say = `${ok ? 'الرابط جاهز، ونُسخت الرسالة' : 'الرابط جاهز'}${spec.picks.length ? ` · ${name}: ${count(spec.picks.length, 'بطاقة واحدة', 'بطاقتان', 'بطاقات', 'بطاقة')}` : ''}`;
  if (flowOpen(flow)) flowToast(store, flow, more ? `${say}. «تراجع» ${more}.` : say, undone, onEmpty, { ms: 15000 });
  else if (ok) toastSuccess(say);
  after?.();
  return { ok: true, person, copied: ok };
}
export async function chooseCouncil(store, card, req, councilId, after) {
  const was = req.row.council_id ?? null, c = (store.full.councils || []).find(x => S(x.id) === S(councilId)), label = `${card.name}: مجلس «${req.title}» هو ${fixCouncilName(c?.name_ar) || ''}`;
  try {
    if (!c) throw new Error('اختر المجلس');
    enter(store, card.item);
    if (reqCouncil(store.full, req.row, isCardOwner(store)).hidden) throw new Error('المجلس الحالي لهذه القائمة خارج صلاحيتك، فلا تغيّره');
    await store.actUpdate('card_reqs', req.id, { council_id: S(councilId) }, label);
    offerUndo(label, async () => { enter(store, card.item); await store.actUpdate('card_reqs', req.id, { council_id: was }); }, after);
    after?.();
    return true;
  } catch (e) { toastError(`لم يُحفظ: ${why(e)}`); after?.(); return false; }
}

/* ─── الرابط: للمالك وحده ─── */
/* المتصفح يطلب أن تبدأ الكتابة إلى الحافظة داخل النقرة نفسها: نعطيه وعداً بالنص حيث يدعمه */
const NO_CLIP = 'المتصفح منع النسخ. اسمح به من إعداداته، أو افتح المنصة في Safari أو Chrome';
async function copy(textOf) {
  const cb = globalThis.navigator?.clipboard;
  if (!cb) throw new Error(NO_CLIP);
  const put = async (t) => { try { await cb.writeText(t); } catch (e) { console.warn('clipboard:', e?.message || e); throw new Error(NO_CLIP); } };   /* خطأ المتصفح ليس خطأ صلاحية ولا خادم */
  if (typeof ClipboardItem !== 'undefined' && cb.write) {
    const text = textOf();
    const blob = text.then(t => new Blob([t], { type: 'text/plain' }));
    text.catch(() => {}); blob.catch(() => {});   /* المتصفح قد يترك الوعد بلا قراءة */
    let ok = false;
    try { await cb.write([new ClipboardItem({ 'text/plain': blob })]); ok = true; } catch { /* المتصفح لا يقبل الوعد: ننسخ بعد وصول النص */ }
    if (!ok) await put(await text);
    return;
  }
  await put(await textOf());
}
export async function copyLink(store, person, today, { message = true } = {}) {
  try {
    await copy(async () => {
      const r = await call(store, 'link', { p_action: 'copy', p_person: S(person.id), p_until: null });
      if (r?.state !== 'live') throw new Error('لا رابط يعمل. أنشئ رابطاً جديداً');
      const url = linkUrl(location.origin, r.token);
      return message ? linkMessage(nm(person.name_ar), today, url) : url;
    });
    toastSuccess(message ? 'نُسخت الرسالة' : 'نُسخ الرابط');
    return true;
  } catch (e) { toastError(`لم يُنسخ: ${why(e)}`); return false; }
}
export async function newLink(store, person, until, after) {
  try {
    await call(store, 'link', { p_action: 'new', p_person: S(person.id), p_until: until });   /* الرمز في الجواب لا يُقرأ هنا */
    toastSuccess('الرابط الجديد جاهز. انسخ الرسالة');
    after?.(); return true;
  } catch (e) { toastError(`لم يُنشأ الرابط: ${why(e)}`); return false; }
}
/* people: شخص أو أكثر. ما لم يقف يُقال باسمه */
export async function stopLink(store, people, after) {
  const all = [people].flat(), left = []; let bad = null;
  for (const p of all) try { await call(store, 'link', { p_action: 'stop', p_person: S(p.id), p_until: null }); } catch (e) { left.push(p); bad ??= e; }
  if (left.length) toastError(`لم يقف رابط ${left.map(p => nm(p.name_ar)).join('، ')}: ${why(bad)}`);
  else toastSuccess(all.length === 1 ? 'وقف الرابط' : 'وقفت الروابط');
  after?.();
  return !left.length;
}
