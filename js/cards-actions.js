/**
 * cards-actions.js (خطة 2027، المرحلة 1): أفعال المكتب على البطاقات. خارج Store (واجهته ثابتة) وبلا DOM إلا الرسالة و«تراجع».
 * كل تأكيد وإعادة ورد يمر بدالة خادمية واحدة cardCall تفحص الصلاحية وما رآه المكتب، وتعيد ما يلزم «تراجع».
 * الرابط: الرمز لا يُحفظ ولا يُكتب في الصفحة؛ يعيش داخل نقرة النسخ وحدها.
 */
import { offerUndo } from './components/undo.js';
import { toastError, toastSuccess } from './components/toast.js';
import { canWriteCouncil } from './council-gate.js';
import { writeIn } from './queue-actions.js';
import { resolveHome } from './hierarchy-model.js';
import { completionNote, syncCompletion } from './completion-sync.js';
import { inOneOp } from './one-op.js';
import { uid } from './models.js';
import { count, dayText, sendBody } from './card-rules.js';
import { linkMessage, linkUrl } from './cards-model.js';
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
async function call(store, fn, args = {}) {
  store.markLocalWrite();            /* بوابة «القيادة» ترفض هنا */
  store.assertOnline('cards');
  return store.adapter.cardCall(fn, args);
}
const fresh = (store) => store.reload().catch(() => {});   /* الفعل حُفظ؛ وفشل القراءة لا يعني فشله */
/* ينفّذ ويعيد القراءة ويعرض «تراجع». يعيد جواب الخادم، أو null إن رُفض */
async function act(store, fn, args, message, after, fail = 'لم يُحفظ') {
  try {
    const undo = await call(store, fn, args);
    await fresh(store);
    offerUndo(message, async () => { await call(store, 'undo', { p: undo }); await fresh(store); }, after);
    after?.();
    return undo;
  } catch (e) { toastError(`${fail}: ${why(e)}`); await fresh(store); after?.(); return null; }
}

/* حالة الروابط بلا الرمز. تعذّرها لا يوقف الصفحة */
export async function linksState(store) {
  try { return await store.adapter.cardCall('links_state', {}) || []; } catch { return null; }
}

/* ─── البوابة والرد والإعادة ─── */
export const confirmGate = (store, card, u, after) => act(store, 'review', { p_update: u.id, p_action: 'confirm' }, `أُكدت «${u.gate_name}» في ${card.name}`, after, 'لم تُؤكَّد البوابة');
export const returnGate = (store, card, u, reason, after) => act(store, 'review', { p_update: u.id, p_action: 'return', p_text: reason }, `أُعيدت «${u.gate_name}». السبب يظهر لصاحب البطاقة`, after, 'لم تُعَد البوابة');
export const replyTo = (store, u, text, after) => act(store, 'review', { p_update: u.id, p_action: 'reply', p_text: text }, 'أُرسل الرد. يظهر لصاحب البطاقة', after, 'لم يُحفظ الرد');
export const returnEntry = (store, e, reason, after) => act(store, 'return', { p_entry: e.id, p_reason: reason, p_seen: e.name || e.text || e.on || '' }, 'أُعيد السطر. السبب يظهر لصاحب البطاقة', after, 'لم يُعَد السطر');

/* ─── الأيام المقترحة: يوم واحد، أو تُعاد كلها ─── */
const DAY_SAY = { fixed: '، وثُبّت في الخطة', outside: '. خارج شهر الخطة، فلم يتغيّر موعدها', no_gate: '', no_dates: '', done: '. البوابة مغلقة، فلم يتغيّر موعدها' };
async function days(store, args, message, after) {
  try {
    const r = await call(store, 'dates', args);
    await fresh(store);
    if (!r?.ok) { toastError(r?.error || 'لم يُحفظ'); after?.(); return null; }
    offerUndo(message(r), async () => { await call(store, 'undo', { p: r.undo }); await fresh(store); }, after);
    after?.();
    return r;
  } catch (e) { toastError(`لم يُحفظ: ${why(e)}`); await fresh(store); after?.(); return null; }
}
export const chooseDay = (store, req, seen, entry, after) => days(store, { p_req: req.id, p_seen: seen, p_pick: entry.id, p_reason: null }, (r) => `اختير ${dayText(r.on)}${DAY_SAY[r.why] || ''}`, after);
export const returnDays = (store, req, seen, reason, after) => days(store, { p_req: req.id, p_seen: seen, p_pick: null, p_reason: reason }, () => 'أُعيدت الأيام المقترحة. السبب يظهر لصاحب البطاقة', after);

/* ─── الأعضاء ─── */
export const CODE_TEXT = { no_council: 'اختر المجلس أولاً، ثم أكّد الأعضاء', gone: 'تغيّر هذا الاسم. راجعه ثم أكّد', same_name: 'في الموارد شخص بهذا الاسم. هل هو نفسه؟', choose_seat: 'بقيت مقاعد لها صفات. اختر المقعد', taken: 'هذا المقعد مشغول الآن. اختر غيره' };
export const fullText = (n) => `${n === 6 ? 'المقاعد الستة' : `المقاعد كلها (${n})`} ممتلئة`;
/* يعيد { code? , rows: { entry: {code, free, seats} } } لما بقي بلا تأكيد */
export async function confirmMembers(store, req, rows, after) {
  const cid = S(req.row.council_id);
  try {
    const r = await call(store, 'members', { p_req: req.id, p_rows: rows });
    if (!r?.ok) { await fresh(store); toastError(CODE_TEXT[r?.code] || r?.error || 'لم يُؤكَّد أحد'); after?.(); return { code: r?.code || 'error', rows: {} }; }
    await fresh(store);
    const left = Object.fromEntries((r.rows || []).filter(x => !x.ok).map(x => [x.entry, x])), n = (r.rows || []).length - Object.keys(left).length;
    if (n) {
      const council = (store.full.councils || []).find(c => S(c.id) === cid), name = fixCouncilName(council?.name_ar) || 'المجلس';
      const note = council ? await completionNote(store, council).catch(() => '') : '';
      offerUndo(`${n === 1 ? 'أُكد عضو وظهر' : n === 2 ? 'أُكد عضوان وظهرا' : `أُكد ${count(n, '', '', 'أعضاء', 'عضواً')} وظهروا`} في «${name}»${note || ''}`, async () => {
        await call(store, 'undo', { p: r.undo }); await fresh(store);
        if (council) await syncCompletion(store, council).catch(() => {});
      }, after);
    } else toastError(CODE_TEXT[Object.values(left)[0]?.code] || (Object.values(left)[0]?.code === 'full' ? fullText(Object.values(left)[0].seats) : 'لم يُؤكَّد أحد'));
    after?.(left);
    return { rows: left };
  } catch (e) { toastError(`لم يُؤكَّد أحد: ${why(e)}`); await fresh(store); after?.(); return { code: 'error', rows: {} }; }
}

/* ─── حدّث نيابة عنه ─── */
/* last: آخر محاولة { key, body } تُحفظ عند المستدعي: المفتاح نفسه للنص نفسه وحده، فلا يتكرر التحديث */
export async function officeSend(store, card, draft, last, after) {
  const s = sendBody([{ id: card.id, draft }], last);
  try {
    const r = await call(store, 'office_send', { p_item: card.id, p_person: card.main ? S(card.main.id) : null, p_key: s.key, p_card: s.body.cards[0] });
    await fresh(store);
    const n = (r?.skipped || []).length;
    toastSuccess(`حُفظ تحديث ${card.name}` + (n ? `. ${count(n, 'سطر واحد لم يتغير', 'سطران لم يتغيرا', 'أسطر لم تتغير', 'سطراً لم يتغير')} لأنه أُكد من قبل` : ''));
    after?.();
    return { ok: true, last: s };
  } catch (e) { toastError(`لم يُحفظ. ما كتبته باقٍ هنا: ${why(e)}`); return { ok: false, last: s }; }
}

/* ─── من يحدّث، والمجلس: كتابة عادية عبر المتجر ─── */
const enter = (store, item) => { if (!canWriteCard(store, item)) throw new Error('صلاحيتك على هذه البطاقة للقراءة فقط'); store.assertOnline('cards'); writeIn(store, resolveHome(item, store.full).councilId); };
export const chooseMain = (store, card, personId, after) => inOneOp(store, async (s) => {
  const person = (s.full.individuals || []).find(p => S(p.id) === S(personId) && !p.deleted_at);
  if (!person) { toastError('اختر شخصاً من الموارد'); return false; }
  const back = [], label = `من يحدّث ${card.name}: ${nm(person.name_ar)}`;
  const undo = async () => { enter(store, card.item); for (const f of back.splice(0).reverse()) await f(); };
  try {
    enter(s, card.item);
    const rows = (s.full.card_people || []).filter(r => !r.deleted_at && S(r.item_id) === card.id);
    /* القاعدة تسمح بمسؤول حي واحد: القديم يُقفل أولاً */
    for (const r of rows.filter(x => x.role === 'main' && S(x.individual_id) !== S(personId))) {
      await s.actUpdate('card_people', r.id, { deleted_at: new Date().toISOString() }, label);
      back.push(() => store.actUpdate('card_people', r.id, { deleted_at: null }));
    }
    const his = rows.find(x => S(x.individual_id) === S(personId));
    if (his) { await s.actUpdate('card_people', his.id, { role: 'main' }, label); back.push(() => store.actUpdate('card_people', his.id, { role: his.role })); }
    else {
      const row = await s.actCreate('card_people', { id: uid('cp'), item_id: card.id, individual_id: S(personId), role: 'main' }, label);
      back.push(() => store.actUpdate('card_people', row.id, { deleted_at: new Date().toISOString() }));
    }
    offerUndo(label, async () => { await undo(); await fresh(store); }, after);
    after?.();
    return true;
  } catch (e) { await undo().catch(() => {}); await fresh(store); toastError(`لم يُحفظ: ${why(e)}`); after?.(); return false; }
});
export async function chooseCouncil(store, card, req, councilId, after) {
  const was = req.row.council_id ?? null, c = (store.full.councils || []).find(x => S(x.id) === S(councilId)), label = `مجلس «${req.title}»: ${fixCouncilName(c?.name_ar) || ''}`;
  try {
    if (!c) throw new Error('اختر المجلس');
    enter(store, card.item);
    await store.actUpdate('card_reqs', req.id, { council_id: S(councilId) }, label);
    offerUndo(label, async () => { enter(store, card.item); await store.actUpdate('card_reqs', req.id, { council_id: was }); }, after);
    after?.();
    return true;
  } catch (e) { toastError(`لم يُحفظ: ${why(e)}`); after?.(); return false; }
}

/* ─── الرابط: للمالك وحده ─── */
/* المتصفح يطلب أن تبدأ الكتابة إلى الحافظة داخل النقرة نفسها: نعطيه وعداً بالنص حيث يدعمه */
async function copy(textOf) {
  const cb = globalThis.navigator?.clipboard;
  if (!cb) throw new Error('المتصفح لا يسمح بالنسخ');
  if (typeof ClipboardItem !== 'undefined' && cb.write) {
    const text = textOf();
    text.catch(() => {});
    let ok = false;
    try { await cb.write([new ClipboardItem({ 'text/plain': text.then(t => new Blob([t], { type: 'text/plain' })) })]); ok = true; } catch { /* المتصفح لا يقبل الوعد: ننسخ بعد وصول النص */ }
    if (!ok) await cb.writeText(await text);
    return;
  }
  await cb.writeText(await textOf());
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
export async function stopLink(store, person, after) {
  try { await call(store, 'link', { p_action: 'stop', p_person: S(person.id), p_until: null }); toastSuccess('وقف الرابط'); after?.(); return true; }
  catch (e) { toastError(`لم يقف الرابط: ${why(e)}`); return false; }
}
