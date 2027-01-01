/**
 * cards-live.js: قارئ صغير يبقي البطاقات حديثة بلا إعادة تحميل المنصة كلها (adapter.loadCards بدل loadAll).
 *  - متى يقرأ: ثبوت قناة البطاقات أو عودتها، فتح صفحة البطاقات، العودة إلى التبويب، عودة الشبكة، وبعد حدث بطاقة بقليل (المراحل ليست في قناتها).
 *    واحدة في كل مرة وبينها 5 ثوانٍ. ومؤقت كل 45 ثانية ما دامت القناة غير ثابتة وصفحة البطاقات أمام المستخدم.
 *  - بعد فعل المكتب: afterAction تبدأ قراءة جديدة فوراً، فقراءة بدأت قبل الحفظ لا تكفي.
 *  - ما قُرئ لا يغلب ما هو أحدث منه: إن تغيّرت الأسطر أو أُعيد التحميل والقراءة في الطريق، تُترك وتُعاد مرة واحدة.
 *    والتحميل الكامل مثلها لكل الجداول: countWrites تعدّ كل كتابة، وloadFull يترك قراءة حُفظ شيء أثناءها.
 */
import { migrate } from './schema.js';
import { answersOn, cardItems, cardsOn } from './cards-model.js';
import { own } from './own-action.js';
import { dropToast, toastSticky } from './components/toast.js';

const GAP = 5000, POLL = 45000, AFTER_EVENT = 300;
const S = (v) => (v == null ? '' : String(v));
const TABLES = ['card_people', 'card_reqs', 'card_updates', 'card_entries', 'card_asks', 'council_seats'];
/* صفحة البطاقات المرسومة تضع هنا قراءة الروابط، وتنادي enter حين تُبنى من جديد */
export const page = { links: null, enter: null };
export const onCardsPage = (doc = globalThis.document) => !!doc?.querySelector?.('[data-plc]');

const cardIds = (full) => new Set(cardItems(full).map(c => S(c.row.id)));
const rowSig = (r) => JSON.stringify(Object.entries(r).filter(([, v]) => v != null).sort(([a], [b]) => (a < b ? -1 : 1)));
const liveSig = (rows) => (rows || []).filter(r => !r.deleted_at).map(rowSig).sort();
/* ما يمسه القارئ، بلا اعتبار لترتيب الأسطر ولا لترتيب الحقول */
export function cardsSig(full) {
  const ids = cardIds(full);
  return JSON.stringify([...TABLES.map(t => liveSig(full?.[t])), liveSig((full?.project_phases || []).filter(p => ids.has(S(p.item_id))))]);
}
/* الجداول تُستبدل كلها، والمراحل لأعمال القراءة وحدها: مراحل بقية الأعمال لم تُقرأ هنا */
function merge(full, got, ids) {
  for (const t of TABLES) if (Array.isArray(got[t])) full[t] = got[t];
  if (Array.isArray(got.project_phases)) full.project_phases = [...(full.project_phases || []).filter(p => !ids.has(S(p.item_id))), ...got.project_phases];
}

/* ترتيب القراءات لكل متجر: n عدّاد البدء، وdone بدء أحدث قراءة للبطاقات اعتُمدت، وfull بدء أحدث تحميل كامل اعتُمد،
   وwrites عدد ما بدأ وما انتهى من الكتابات */
const order = new WeakMap(), orderOf = (store) => order.get(store) || (order.set(store, { n: 0, done: 0, full: 0, writes: 0, later: null }), order.get(store));

/* ما لا يغيّر شيئاً يقرؤه loadAll. وكل اسم غيره كتابة، فما يُضاف إلى المحوّل يُعدّ من نفسه. replay ينتظر قراءة كاملة بعده فلا يُعدّ هو؛ يُعدّ حدث replayed */
const READS = /^(_|(get|list|load|fetch|find|preview|snapshot|verify|local|explain|audit|subscribe|unsubscribe)([A-Z_]|$)|(init|reapply|attachStore|schedule|replay|constructor|addEventListener|removeEventListener|dispatchEvent|diffSnapshots|homeHistory|latestAssessments|assignableUsers|personContact|personNames|miRows|reportsOpenCount|pendingCount|captureUrl|workshopFileUrl|logAudit|scoped)$)/;
export const isWrite = (name, args = []) => !READS.test(String(name)) && !((name === 'cardCall' && ['links_state', 'ties', 'removed'].includes(args[0])) || (name === 'unifyCall' && ['state', 'preview'].includes(args[0])));
/* المحوّل كما يراه المتجر وكل من يكتب بـstore.adapter: كل كتابة تُعدّ حين تبدأ وحين تنتهي، نجحت أو فشلت. القراءة والخصائص تمر كما هي */
export function countWrites(store, adapter) {
  if (!adapter || typeof adapter !== 'object') return adapter;
  const o = orderOf(store), made = new WeakMap(), bump = () => { o.writes++; };
  const wrap = (raw) => new Proxy(raw, { get: (t, p) => {
    const v = Reflect.get(t, p);
    if (typeof v !== 'function' || typeof p !== 'string' || p === 'constructor') return v;
    if (made.get(v)?.on === t) return made.get(v).fn;
    const fn = p === 'scoped' ? (...a) => { const s = v.apply(t, a); return s && typeof s === 'object' ? wrap(s) : s; }
      : (...a) => {
        if (!isWrite(p, a)) return v.apply(t, a);
        bump(); let r;
        try { r = v.apply(t, a); } catch (e) { bump(); throw e; }
        if (typeof r?.then !== 'function') { bump(); return r; }
        return r.then((x) => { bump(); return x; }, (e) => { bump(); throw e; });
      };
    made.set(v, { on: t, fn }); return fn;
  }, set: (t, p, v) => Reflect.set(t, p, v) });
  adapter.addEventListener?.('replayed', bump);
  return wrap(adapter);
}

const TRIES = 4, LATER = 1000;
/* التحميل الكامل (Store.reload وبث _rtFull). ما حُفظ والقراءة في الطريق قد لا يكون فيها، فتُترك وتُعاد، حتى أربع مرات.
   إن بقيت الكتابة جارية بقي ما على الشاشة، وأُعيدت القراءة بعد ثانية. وإن اعتُمدت أثناءه قراءة بطاقات بدأت بعده فهي الأحدث، فتبقى بطاقاتها ومراحلها فوق ما جاء به.
   beside: { read, keep } ما يُقرأ مع كل محاولة خارج loadAll، ولا يُحفظ إلا مع ما اعتُمد */
export async function loadFull(store, beside = null) {
  const o = orderOf(store);
  for (let i = 1; i <= TRIES; i++) {
    const from = ++o.n, writes = o.writes, [got, also] = await Promise.all([store.adapter.loadAll(), beside?.read()]);
    if (o.full > from) return;   /* اعتُمد بعده تحميل أحدث */
    if (o.writes !== writes && store.full) { if (i < TRIES) continue; return retryLater(store, o); }
    const next = migrate(got), was = store.full;
    if (o.done > from && was?.features?.cards && next.features?.cards) { const ids = cardIds(was); merge(next, { ...was, project_phases: (was.project_phases || []).filter(p => ids.has(S(p.item_id))) }, ids); }
    o.done = Math.max(o.done, from); o.full = from;
    store.full = next; beside?.keep(also); store._reapply();
    return;
  }
}
function retryLater(store, o) {
  if (o.later) return;
  o.later = setTimeout(() => { o.later = null; Promise.resolve(store.reload()).catch(e => console.warn('reload:', e?.message || e)); }, LATER);
  o.later.unref?.();
}

const looked = new WeakSet();   /* متاجر أُعيد تحميلها لهذا السبب، فلا تتكرر إن بقي الجواب «لا» */
/* طُبّق v6_119 والصفحة مفتوحة: الأسطر تصل بأعمدة لا تعرفها هذه الصفحة، فيلزم تحميل كامل يعرف الميزة قبل أي تعديل */
const upgraded = (store, got) => !answersOn(store.full) && !looked.has(store) && !!store.reload && (got.card_reqs || []).some(r => 'offer_on' in r);
const newest = new WeakMap();   /* المتجر ← { p }: آخر قراءة بدأت بعد فعل */
/* يعيد true إن تغيّر شيء، و false إن لم يتغيّر أو تُركت القراءة. يرمي إن فشلت */
export async function readCards(store) {
  const who = () => S(store.auth?.user?.id), me = who();
  for (let i = 0; i < 2; i++) {
    const full = store.full, was = cardsSig(full), ids = cardIds(full), before = newest.get(store), o = orderOf(store), from = ++o.n;
    const got = await store.adapter.loadCards([...ids], me);
    if (who() !== me) return false;                            /* خرج المستخدم أو تغيّر */
    if (newest.get(store) !== before) return newest.get(store).p;   /* بدأت بعدها قراءة فعلٍ أحدث */
    if (store.full !== full || cardsSig(full) !== was) continue;
    if (upgraded(store, got)) { await store.reload(); if (!store.full.features?.cardAnswersUnread) looked.add(store); return true; }
    merge(full, got, ids); o.done = from;
    store._reapply();
    if (cardsSig(full) === was) return false;
    store.emit();
    return true;
  }
  throw new Error('تغيّرت البطاقات أثناء القراءة');
}

/* بعد فعل المكتب. saved = false: الفعل نفسه رُفض، فلا يقال «حُفظ» */
const STALE = 'cards-stale';
export async function afterAction(store, saved = true) {
  if (!store.adapter?.loadCards || !cardsOn(store)) return store.reload().catch(() => {});
  const mine = {}; newest.set(store, mine);
  try { await (mine.p = readCards(store)); dropToast(STALE); }
  catch (e) {
    console.warn('cards read:', e?.message || e);
    if (saved) toastSticky('حُفظ، ولم تتحدث الصفحة بعد', { key: STALE, kind: 'warning', retryLabel: 'حدّث الآن', retry: () => own.during(() => afterAction(store)) });
  }
}

/* القراءة من تلقاء نفسها. onNews: وصل جديد من قراءة لم يطلبها المستخدم */
export function installCardsLive(store, { onNews = null, doc = globalThis.document, win = globalThis.window, now = () => performance.now() } = {}) {
  let running = false, again = false, last = -Infinity, timer = null, due = 0, stopped = false, up = false, sure = false;
  const here = () => /[?&]pv=cards(&|$)/.test(win.location?.hash || '');
  let away = !here();
  const run = async () => {
    timer = null;
    if (stopped || doc.hidden || win.navigator?.onLine === false || !cardsOn(store) || !store.adapter?.loadCards) return;   /* العودة إلى التبويب والشبكة تطلبان من جديد */
    if (running) { again = true; return; }
    running = true; last = now();
    try { if (onCardsPage(doc)) page.links?.(); if (await readCards(store) === true) onNews?.(); }
    catch (e) { console.warn('cards read:', e?.message || e); }
    finally { running = false; if (again) { again = false; request(); } }
  };
  const request = (wait = 0) => {
    if (stopped) return;
    const at = Math.max(now() + wait, last + GAP);
    if (timer) { if (due <= at) return; clearTimeout(timer); }
    due = at; timer = setTimeout(run, Math.max(0, at - now()));
  };
  const onShow = () => { if (!doc.hidden) request(); }, onNet = () => request(), onHash = () => { if (!here()) away = true; };
  doc.addEventListener('visibilitychange', onShow); win.addEventListener('online', onNet); win.addEventListener('hashchange', onHash);
  const poll = setInterval(() => { if (!sure && !doc.hidden && onCardsPage(doc)) request(); }, POLL);
  page.enter = () => { const was = away; if (was) { away = false; request(); } return was; };   /* هل فتحها الآن، أم أُعيد رسمها؟ */
  return {
    request, cardEvent: () => request(AFTER_EVENT),
    /* حال قناة البطاقات: كل ثبوت بعد انقطاع قراءة واحدة تسد ما فات. والمؤقت يتوقف حين يؤكد الخادم القائمة لا حين تُفتح القناة */
    channel({ joined: on, ok }) { if (on && !up) request(); up = on; sure = on && ok === true; },
    stop() { stopped = true; clearTimeout(timer); clearInterval(poll); page.enter = null; doc.removeEventListener('visibilitychange', onShow); win.removeEventListener('online', onNet); win.removeEventListener('hashchange', onHash); }
  };
}
