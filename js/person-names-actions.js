/**
 * person-names-actions.js (v6_116): قرارات المالك في أسماء الاجتماعات والورش، خارج Store (واجهته ثابتة).
 * القرارات في الذاكرة وحدها: لا تدخل store.full ولا التخزين ولا الطابور ولا السجل القديم الذي تحمّله كل جلسة.
 * كل ربط يمر بدالة واحدة (linkIn): الصف أولاً بمعرّفات المهام، ثم المهام. وما فشل نصفه يعود كله.
 * الترتيب في كل كتابة: تُقرأ القرارات من جديد ويُرفض جواب على قديم، ثم تُسجَّل خطوة الإرجاع، ثم الصفوف، ثم المهام.
 * و«تراجع» يبدأ بالصفوف أيضاً: لا تدخل طابور «دون اتصال»، فإن رُفضت لم تُمس مهمة.
 */
import { heardNames, liveEvents, nameGroups, orgKeysOf, personKey, splitNames, kindOf, tasksToMove, tasksToReturn, heldTasks } from './person-names-model.js';
import { miCached, miRefresh, miFetched, miApproveActions } from './mi-actions.js';
import { approveCard, unapproveCard, tagOf } from './workshop-actions.js';
import { addInsideOrNull } from './person-add.js';
import { assigneeWas } from './task-share.js';
import { sharingOn } from './task-core.js';
import { isOwner } from './person-model.js';
import { inOneOp } from './one-op.js';
import { uid } from './models.js';
import { count } from './ar.js';
import { offerUndo } from './components/undo.js';
import { toastError, friendlyError, navSeq } from './components/toast.js';
import { isBusy } from './auto-refresh.js';

const S = (v) => (v == null ? '' : String(v));
const blank = () => ({ user: null, rows: [], phase: 'idle', loaded: false, seq: null, job: null, v: 0 });
let st = blank();
const OFF = new Set(['42P01', 'PGRST205']);   /* الترحيل لم يُطبَّق */

/* ─── القراءة ─── */
const mayRead = (store) => isOwner(store) && !!store.adapter?.personNames && sharingOn(store.full);
/* المستخدم تغيّر أو لم يعد مالكاً: لا يبقى في الذاكرة شيء */
function guardUser(store) {
  const me = S(store.myUserId);
  if (!mayRead(store)) { if (st.user != null || st.rows.length) st = blank(); return false; }
  if (st.user !== me) st = { ...blank(), user: me };
  return true;
}
export const namesOn = (store) => guardUser(store) && st.loaded;
/* denied | off | loading | error | offline | on */
export function namesPhase(store) {
  if (!guardUser(store)) return 'denied';
  if (st.loaded) return 'on';
  if (st.phase === 'off' || st.phase === 'error') return st.phase;
  return store.online === false ? 'offline' : 'loading';
}
/**
 * ensureNames(store, { fresh }) → هل الميزة تعمل. قراءة واحدة في الوقت نفسه، ولا طلب إلى MI.
 * خطأ عابر بعد قراءة ناجحة يُبقي آخر ما قُرئ.
 */
export async function ensureNames(store, { fresh = false } = {}) {
  if (!guardUser(store) || st.phase === 'off') return false;
  if (st.loaded && !fresh) return true;
  if (st.job) return st.job;
  if (store.online === false) return st.loaded;
  const mine = st, v = st.v;
  mine.job = (async () => {
    try {
      const [rows] = await Promise.all([store.adapter.personNames(), miFetched() || !store.adapter.miRows ? null : miRefresh(store, { sync: false })]);
      if (mine.v === v) mine.rows = rows || [];   /* كُتب أثناء القراءة: ما في الذاكرة أحدث */
      Object.assign(mine, { loaded: true, phase: 'on' });
    } catch (e) {
      if (OFF.has(S(e?.code))) Object.assign(mine, { loaded: false, rows: [], phase: 'off' });
      else { console.warn('person names:', e?.message || e); mine.phase = 'error'; }
    }
    mine.job = null;
    return mine.loaded;
  })();
  return mine.job;
}
/* مرة لكل فتح صفحة لا لكل رسم؛ وإن تغيّر ما قُرئ تُرسم من جديد */
export function openNames(store, repaint) {
  if (!guardUser(store) || st.phase === 'off' || st.seq === navSeq() || store.online === false) return;
  st.seq = navSeq();
  const now = () => `${st.phase}${JSON.stringify(st.rows)}`, was = now(), mine = st, seq = st.seq;
  /* لا يُرسم فوق حقل يُكتب فيه ولا تحت نافذة مفتوحة */
  const draw = () => { if (seq !== navSeq()) return; if (isBusy()) setTimeout(draw, 400); else repaint?.(); };
  ensureNames(store, { fresh: true }).then(() => { if (mine === st && now() !== was) draw(); });
}

/* لقطة ما ورد الآن: الأحداث والمداخل والبطاقات */
export function namesNow(store) {
  if (!namesOn(store)) return null;
  const full = store.full, events = liveEvents(full, miCached()), entries = heardNames(full, miCached(), st.rows, orgKeysOf(full), events);
  return { events, entries, rows: st.rows, people: (full.individuals || []).filter(p => !p.deleted_at) };
}
/* للاعتماد: تعذّرت القراءة، فلا اسم مؤكد. وقبل الترحيل ولغير المالك null كما كان */
export const namesOrBlank = (store) => namesNow(store) || (namesPhase(store) === 'error' ? { events: new Map(), entries: [], rows: [], people: [] } : null);
export const nameBuckets = (now) => nameGroups(now.entries, now.people);
export const openCount = (store) => { const now = namesNow(store); return now ? nameBuckets(now).open.length : 0; };
/* resourceTaskIndex(full, heldFor(store)): بلا الميزة لا يتغير شيء */
export const heldFor = (store) => { const now = namesNow(store); return now ? { held: heldTasks(store.full, now.entries, store.myUserId) } : {}; };
export const eventKeyOf = (ws) => (ws.mi_meeting_id ? `mi:${ws.mi_meeting_id}` : `workshop:${ws.id}`);
export const entryOf = (now, ek, name) => now?.entries.find(x => x.ek === ek && x.key === personKey(name)) || null;
const personOf = (store, id) => (store.full.individuals || []).find(p => S(p.id) === S(id) && !p.deleted_at) || null;

/* ─── الكتابة ─── */
function ready(store) {
  if (!isOwner(store)) throw new Error('أسماء الاجتماعات والورش للمالك وحده');
  store.markLocalWrite();   /* بوابة «القيادة» ترفض هنا */
  store.assertOnline('names');
}
const keep = (saved, gone = []) => {
  const ids = new Set([...saved.map(r => S(r.id)), ...gone.map(S)]);
  st.rows = [...st.rows.filter(r => !ids.has(S(r.id))), ...saved];
  st.v++;
};
async function save(s, rows) { ready(s); const out = await s.adapter.savePersonNames(rows); keep(out); return out; }
async function drop(s, ids) { if (!ids.length) return; ready(s); await s.adapter.removePersonNames(ids); keep([], ids); }
const rowOf = (x, individual_id, task_ids = []) => ({ ...(x.row ? { id: x.row.id, name_key: x.row.name_key, heard: x.row.heard } : { name_key: x.key.slice(0, 200), heard: x.heard }), source: x.event.source, source_id: x.event.source_id, individual_id, task_ids });
/* created_at وقت القرار: يعود مع الصف في «تراجع»، فيبقى التجاهل على ما حُمل إليه */
const plain = ({ id, source, source_id, name_key, heard, individual_id, task_ids, created_at }) => ({ id, source, source_id, name_key, heard, individual_id, task_ids, ...(created_at ? { created_at } : {}) });
const sameName = (r, x) => r.source === x.event.source && S(r.source_id) === S(x.event.source_id) && personKey(r.heard) === x.key;
/* حفظ قرار لكل مدخل: يبقى صف واحد للاسم في الحدث. يعيد دالة تراجع. الحفظ صف بعد صف: إن فشل أوسطه عاد ما قبله */
async function decide(s, list) {
  const back = async (q) => {
    const had = list.filter(({ x }) => x.row), fresh = list.filter(({ x }) => !x.row);
    ready(q);
    await drop(q, st.rows.filter(r => fresh.some(({ x }) => sameName(r, x))).map(r => r.id));
    if (had.length) await save(q, had.map(({ x }) => ({ ...plain(x.row), id: st.rows.find(r => sameName(r, x))?.id || x.row.id })));
  };
  try {
    /* تجاهل فوق صف قديم: وقته الآن */
    await save(s, list.map(({ x, id, tasks }) => ({ ...rowOf(x, id, tasks), ...(x.row && id == null ? { created_at: new Date().toISOString() } : {}) })));
    await drop(s, list.flatMap(({ x }) => x.extra).map(r => r.id));   /* صفوف بمفتاح قديم لا قرار فيها بعد الآن */
    return back;
  } catch (e) { await ensureNames(s, { fresh: true }); await back(s).catch(() => {}); throw e; }
}
const STALE = 'تغيّرت الأسماء. أعد فتح الصفحة.';
/* القرار في الاسم الآن: '' لم يُجب، '-' متجاهَل، وإلا الفرد */
export const decisionOf = (x) => (x?.row ? S(x.row.individual_id) || '-' : '');
const at = (now, r) => now?.entries.find(x => x.ek === r.ek && x.key === r.key);
/* المداخل كما هي الآن: ما رُسم قد يكون قديماً */
function freshEntries(store, refs) {
  const now = namesNow(store), out = refs.map(r => at(now, r)).filter(Boolean);
  if (!out.length) throw new Error(STALE);
  return out;
}
async function reread(store) {
  await ensureNames(store, { fresh: true });
  if (st.phase === 'error') throw new Error('تعذّرت قراءة الأسماء. أعد المحاولة.');
}
/* جواب على صفحة لم تر جواب جهاز آخر لا يُكتب فوقه. was: القرار الذي رآه المالك، وإلا ما في الذاكرة */
async function sameAsSeen(store, refs, read = reread) {
  const now = namesNow(store), was = refs.map(r => r.was ?? decisionOf(at(now, r)));
  await read(store);
  const next = namesNow(store);
  if (next && refs.some((r, i) => decisionOf(at(next, r)) !== was[i])) throw new Error(STALE);
}
/* الدالة الواحدة التي تكتب ربطاً: الصفوف، ثم مهام الاسم التي كتبها المالك. skip: ما أزال علامته */
async function linkIn(s, refs, personId, { skip = [] } = {}) {
  const person = personOf(s, personId);
  if (!person) throw new Error('اختر فرداً من الموارد');
  const no = new Set(skip.map(S)), me = s.myUserId;
  const list = freshEntries(s, refs).map(x => {
    const tasks = tasksToMove(s.full, x, me).filter(t => !no.has(S(t.id)));
    const had = x.row && S(x.row.individual_id) === S(person.id) ? x.row.task_ids || [] : [];
    /* مهمة على فرد محذوف: «تراجع» يعيدها إلى الاسم المسموع، فلا تُسند إلى محذوف */
    const heard = new Map(x.row ? tasksToReturn(s.full, x.row, me).map(r => [S(r.id), r.patch]) : []);
    return { x, id: S(person.id), move: tasks.map(t => ({ t, was: t.assignee_individual_id != null && heard.get(S(t.id)) || assigneeWas(s.full, t) })), tasks: [...new Set([...had, ...tasks.map(t => S(t.id))])] };
  });
  const back = await decide(s, list), undos = [];
  const undo = async (q) => { await back(q); for (const u of [...undos].reverse()) await u(q); };
  let moved = 0;
  try {
    for (const { t, was } of list.flatMap(l => l.move)) {
      const id = t.id;
      await s.taskUpdate(id, { assignee_individual_id: S(person.id), assignee: person.name_ar, ...(t.share_person_id != null ? { share_person_id: null } : {}) });
      undos.push(async (q) => { const cur = (q.full.tasks || []).find(k => S(k.id) === S(id)); if (cur && S(cur.assignee_individual_id) === S(person.id)) await q.taskUpdate(id, was); });
      moved++;
    }
  } catch (e) { await undo(s).catch(() => {}); throw e; }
  return { undo, moved, person, entries: list.map(l => l.x) };
}
/* فرد جديد من اسم: خارجي وبلا ملاحظة ولا أثر للاجتماع، فسجله يقرؤه كل حساب */
async function createPerson(s, name, orgId, more = {}) {
  ready(s);
  const rec = { id: uid('ind'), name_ar: S(name).trim().slice(0, 200), affiliation: 'external', affiliation_at: new Date().toISOString(), ...more };
  if (!rec.name_ar) throw new Error('اكتب الاسم');
  const row = await addInsideOrNull(s, orgId, rec) || await s.actCreate('individuals', rec, `إضافة فرد: «${rec.name_ar}»`);
  if (!row) throw new Error('لم يُنشأ الفرد');
  return row;
}

/* ─── النصوص ─── */
const MEET = ['اجتماع', 'اجتماعين', 'اجتماعات', 'اجتماعاً'], SHOP = ['ورشة', 'ورشتين', 'ورش', 'ورشة'], MOVED = ['مهمة', 'مهمتان', 'مهام', 'مهمة'];
export function eventsText(events) {
  const m = events.filter(e => e.source === 'mi').length, w = events.length - m;
  return [m && count(m, MEET), w && count(w, SHOP)].filter(Boolean).join(' و');
}
const movedText = (n) => (n ? `، ${n === 2 ? 'وانتقلت مهمتان' : `وانتقلت ${count(n, MOVED)}`} إلى ملفه` : '');
const say = (what, e) => { toastError(`${what}: ${friendlyError(e?.message || String(e))}`); return false; };
/* فعل بعملية واحدة، ورسالته بـ«تراجع». refs: الأسماء التي يُجاب عنها، ولا يُكتب فوق قرار لم يره المالك */
async function act(store, what, after, fn, refs = []) {
  try {
    ready(store);
    if (refs.length) await sameAsSeen(store, refs);
    const { text, undo } = await inOneOp(store, fn);
    after?.();
    offerUndo(text, () => inOneOp(store, (q) => undo(q)), after);
    return true;
  } catch (e) { await ensureNames(store, { fresh: true }); after?.(); return say(what, e); }   /* قد يكون نصفه حُفظ: تُقرأ من جديد */
}

/* ─── الأجوبة ─── refs: [{ ek, key }] لما يراه المالك وعليه علامته فقط */
export const linkName = (store, refs, personId, { heard = '', skip = [], after } = {}) => act(store, 'تعذّر الربط', after, async (s) => {
  const r = await linkIn(s, refs, personId, { skip });
  return { undo: r.undo, text: `رُبط «${heard || r.entries[0].heard}» بـ«${r.person.name_ar}» في ${eventsText(r.entries.map(x => x.event))}${movedText(r.moved)}.` };
}, refs);
export const newPersonForName = (store, refs, name, { heard = '', skip = [], after } = {}) => act(store, 'تعذّرت الإضافة', after, async (s) => {
  const orgId = freshEntries(s, refs).find(x => x.orgId)?.orgId || null, row = await createPerson(s, name, orgId);
  try {
    const r = await linkIn(s, refs, row.id, { skip });
    return { text: `أُضيف «${row.name_ar}» ورُبط به «${heard || r.entries[0].heard}»${movedText(r.moved)}.`, undo: async (q) => { await r.undo(q); await q.actRemove('individuals', row.id); } };
  } catch (e) { await s.actRemove('individuals', row.id).catch(() => {}); throw e; }
}, refs);
export const ignoreName = (store, refs, { after } = {}) => act(store, 'تعذّر التجاهل', after, async (s) => {
  const list = freshEntries(s, refs), back = await decide(s, list.map(x => ({ x, id: null, tasks: [] })));
  const quiet = list.every(x => !(x.cand?.people.length)) && !namesNow(s).entries.some(x => x.state === 'open' && list.some(y => y.key === x.key));
  return { undo: back, text: `تُجوهل «${list[0].heard}» في ${eventsText(list.map(x => x.event))}.${quiet ? ' ولن يُسأل عنه لاحقاً ما لم يُضف مورد بهذا الاسم.' : ''}` };
}, refs);
/* «أرجِع»: يُسأل عن الاسم من جديد في كل اجتماعاته، ومنها ما حُمل إليه التجاهل */
export const restoreName = (store, key, { heard = '', after } = {}) => act(store, 'تعذّر الإرجاع', after, async (s) => {
  const off = () => st.rows.filter(r => r.individual_id == null && personKey(r.heard) === key), seen = off().map(r => S(r.id));
  await reread(s);
  const now = namesNow(s), nulls = off();
  const extra = now.entries.filter(x => x.key === key && x.row && x.row.individual_id == null).flatMap(x => x.extra);
  if (!nulls.length || seen.some(id => !nulls.some(r => S(r.id) === id))) throw new Error(STALE);   /* رُبط أحدها من جهاز آخر */
  const back = [...new Map(nulls.map(r => [`${r.source}:${r.source_id}`, plain(r)])).values()];
  await drop(s, [...new Set([...nulls, ...extra].map(r => S(r.id)))]);
  return { text: `عاد «${heard || nulls[0].heard}» إلى القائمة.`, undo: (q) => save(q, back.filter(r => !st.rows.some(x => x.source === r.source && S(x.source_id) === S(r.source_id) && personKey(x.heard) === key))) };
});
/* «ليس هو»: يُحذف الصف، ويعود ما نقله هذا الربط وحده وما زال على الفرد. asks: هل يعود الاسم سؤالاً (لا يعود إن غاب عن نسخة الاجتماع أو حُمل إليه تجاهل) */
const sameRow = (row) => (r) => r.source === row.source && S(r.source_id) === S(row.source_id) && personKey(r.heard) === personKey(row.heard);
export function unlinkPreview(store, rowId) {
  const row = st.rows.find(r => S(r.id) === S(rowId));
  if (!row) return null;
  const same = sameRow(row), left = heardNames(store.full, miCached(), st.rows.filter(r => !same(r)), orgKeysOf(store.full)).find(x => x.ek === `${row.source}:${row.source_id}` && x.key === personKey(row.heard));
  return { row, tasks: tasksToReturn(store.full, row, store.myUserId), asks: left?.state === 'open' };
}
/* was: الفرد المفتوحة صفحته */
export const unlinkName = (store, rowId, { was: shown, after } = {}) => act(store, 'تعذّر فك الربط', after, async (s) => {
  const seen = shown ?? st.rows.find(r => S(r.id) === S(rowId))?.individual_id;
  await reread(s);
  const p = unlinkPreview(s, rowId);
  if (!p || S(p.row.individual_id) !== S(seen)) throw new Error(STALE);
  const row = plain(p.row), same = sameRow(row), person = personOf(s, row.individual_id), undos = [];
  const undo = async (q) => { await save(q, [{ ...row, id: st.rows.find(same)?.id || row.id }]); for (const u of [...undos].reverse()) await u(q); };
  try {
    await drop(s, st.rows.filter(same).map(r => r.id));
    for (const { id, task, patch } of p.tasks) {
      const was = assigneeWas(s.full, task);
      await s.taskUpdate(id, patch);
      undos.push((q) => q.taskUpdate(id, was));
    }
  } catch (e) { await undo(s).catch(() => {}); throw e; }
  return { undo, text: `فُكّ ربط «${row.heard}» عن «${person?.name_ar || ''}»${p.tasks.length ? `، ${p.tasks.length === 2 ? 'وعادت مهمتان' : `وعادت ${count(p.tasks.length, MOVED)}`} كما كانت` : ''}.` };
});

/* ─── الاعتماد ─── */
/* المنفّذ لتكليف من حدث: فرد مربوط يُسند إليه، وما لم يُربط لا يقرأ مجلسٌ نصه، اسماً كان أو بريداً */
export function ownerIn(now, ek, owner) {
  const names = splitNames(owner), x = names.length === 1 ? entryOf(now, ek, names[0]) : null;
  const person = x?.state === 'linked' ? now.people.find(p => S(p.id) === S(x.row.individual_id)) || null : null;
  return { person, heard: names.join('، '), key: x?.key || null, unconfirmed: names.length && !person ? names : [] };
}
export function ownerPatch(now, ek, owner, share = {}) {
  if (!now) return {};
  const o = ownerIn(now, ek, owner);
  if (o.person) return { assignee_individual_id: S(o.person.id), assignee: o.person.name_ar };
  return S(owner).trim() && (share.follow_council_id != null || share.follow_work) ? { assignee: null } : {};
}
/* المهام المعتمدة بعد الربط تُضاف إلى صفه، فيعيدها «ليس هو» وينقلها الدمج. made: [{ key, id, person }]. صف لم يعد لمن أُسندت إليه لا يُكتب فوقه */
export async function addLinkedTasks(s, ek, made) {
  if (!made.length) return true;
  try {
    await reread(s);
    const now = namesNow(s), by = new Map();
    for (const { key, id, person } of made) { const x = at(now, { ek, key }); if (x?.state === 'linked' && S(x.row.individual_id) === S(person)) (by.get(x) || by.set(x, []).get(x)).push(S(id)); }
    if (by.size) await save(s, [...by].map(([x, ids]) => rowOf(x, S(x.row.individual_id), [...new Set([...(x.row.task_ids || []), ...ids])])));
    return [...by.values()].flat().length === made.length;
  }
  catch (e) { console.warn('person names:', e?.message || e); return false; }
}
export const NOT_KEPT = ' ولم يُحفظ ارتباطها بالاسم، فلن يعيدها «ليس هو».';
/* تكليفات اجتماع: لكل تكليف منفّذه */
export async function approveMiActions(store, row, idxs, itemId, share) {
  const now = namesOrBlank(store), ek = `mi:${row.id}`;
  if (!now) return { ...await miApproveActions(store, row, idxs, itemId, share), kept: true };
  return inOneOp(store, async (s) => {
    const keepIds = (created) => addLinkedTasks(s, ek, created.map(c => ({ id: c.id, key: ownerIn(now, ek, row.actions?.[c.i]?.owner) })).filter(m => m.key.person).map(m => ({ id: m.id, key: m.key.key, person: m.key.person.id })));
    try {
      const res = await miApproveActions(s, row, idxs, itemId, (a) => ({ ...share, ...ownerPatch(now, ek, a.owner, share) }));
      return { ...res, kept: await keepIds(res.created) };
    } catch (e) { if (e?.created?.length) e.kept = await keepIds(e.created); throw e; }   /* اعتُمد بعضها ثم فشل ما بعده */
  });
}
/* بطاقة مهمة في ورشة */
export async function approveTaskCard(store, ws, card, opts, share = {}) {
  const now = namesOrBlank(store), ek = eventKeyOf(ws);
  if (!now) return { ...await approveCard(store, ws, card, { ...opts, share }), kept: true };
  return inOneOp(store, async (s) => {
    const res = await approveCard(s, ws, card, { ...opts, share: { ...share, ...ownerPatch(now, ek, card.owner, share) } }), o = ownerIn(now, ek, card.owner);
    return { ...res, kept: !o.person || await addLinkedTasks(s, ek, res.created.filter(c => c.table === 'tasks').map(c => ({ key: o.key, id: c.id, person: o.person.id }))) };
  });
}
/* بطاقة شخص في ورشة: الفرد (قائم أو جديد)، ثم اعتماد البطاقة، ثم الربط الذي ينقل ما اعتُمد باسمه. pick: { personId } أو { name } */
export async function approvePersonCard(store, ws, card, pick) {
  const ek = eventKeyOf(ws), name = splitNames(card.title)[0] || '', key = personKey(name);
  return inOneOp(store, async (s) => {
    if (key && namesOn(s) && s.online !== false) await sameAsSeen(s, [{ ek, key, ...(pick.was != null ? { was: pick.was } : {}) }], (x) => ensureNames(x, { fresh: true }));   /* تعذّر القراءة لا يوقف الاعتماد */
    let person = pick.personId != null ? personOf(s, pick.personId) : null, made = [];
    if (!person) {
      if (!pick.name) throw new Error('اختر فرداً من الموارد');
      person = await createPerson(s, pick.name, entryOf(namesNow(s), ek, name)?.orgId || ws.org_id || null,
        ws.mi_meeting_id ? {} : { notes: [card.note, tagOf(s, ws)].filter(Boolean).join('\n') });   /* الورشة العادية: موسوم بها كما كان */
      made = [{ table: 'individuals', id: S(person.id) }];
    }
    let res;
    try { res = await approveCard(s, ws, card, { personId: S(person.id), personNew: !!made.length }); }
    catch (e) { if (made.length) await s.actRemove('individuals', person.id).catch(() => {}); throw e; }
    let link = null;
    try { ready(s); link = await linkIn(s, [{ ek, key }], person.id); } catch (e) { console.warn('person names:', e?.message || e); }
    return { ws: res.ws, person, linked: !!link, moved: link?.moved || 0,
      undo: (q) => inOneOp(q, async (z) => { if (link) await link.undo(z); return unapproveCard(z, res.ws, card, made); }) };
  });
}
/* هل تُسأل بطاقة شخص: اسم واحد له مدخل في حدثه. null: الاعتماد كما كان */
export function cardQuestion(store, ws, card) {
  const now = namesNow(store), names = splitNames(card.title);
  if (!now || names.length !== 1 || kindOf(names[0]) === 'none') return null;
  const x = entryOf(now, eventKeyOf(ws), names[0]);
  return x ? { x, now } : null;
}

/* ─── الدمج ─── */
/* مهام وضعها ربط الاسم على الفرد وما زالت عليه: لا تمنع الدمج، فهي تنتقل معه */
export const linkedTaskIds = (store, personId) => (namesOn(store) ? [...new Set(st.rows.filter(r => S(r.individual_id) === S(personId)).flatMap(r => tasksToReturn(store.full, r, store.myUserId).map(t => S(t.id))))] : []);
export function mergeNamesLine(store, personId) {
  if (!namesOn(store)) return '';
  const events = [...new Map(st.rows.filter(r => S(r.individual_id) === S(personId)).map(r => [`${r.source}:${r.source_id}`, r])).values()], n = linkedTaskIds(store, personId).length;
  return events.length ? `وأسماؤه في ${eventsText(events)}${n ? ` ومعها ${n === 2 ? 'مهمتان' : count(n, MOVED)}` : ''}` : '';
}
/* داخل عملية الدمج: الصفوف ومهامها إلى الباقي. خطوة تراجع واحدة في undos: الصفوف ثم المهام. يعيد هل نُقل شيء */
export async function moveNamesOnMerge(s, from, into, undos) {
  if (!namesOn(s)) return false;
  const rows = st.rows.filter(r => S(r.individual_id) === S(from.id)).map(plain), ids = linkedTaskIds(s, from.id);
  if (!rows.length) return false;
  const tasks = [];
  undos.push(async () => {
    await save(s, rows);
    let bad = null;   /* مهمة تعذّرت لا تترك ما بعدها، وما عاد لا يُعاد بضغطة ثانية */
    for (const u of [...tasks].reverse()) try { await u(); tasks.splice(tasks.indexOf(u), 1); } catch (e) { bad ??= e; }
    if (bad) throw bad;
  });
  await save(s, rows.map(r => ({ ...r, individual_id: S(into.id) })));
  for (const id of ids) {
    const t = s.full.tasks.find(k => S(k.id) === id), was = assigneeWas(s.full, t);
    await s.taskUpdate(id, { assignee_individual_id: S(into.id), assignee: into.name_ar, ...(t.share_person_id != null ? { share_person_id: null } : {}) });
    tasks.push(() => s.taskUpdate(id, was));
  }
  return true;
}
