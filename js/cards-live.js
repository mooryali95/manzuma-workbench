/**
 * cards-live.js: قارئ صغير يبقي البطاقات حديثة بلا إعادة تحميل المنصة كلها (adapter.loadCards بدل loadAll).
 *  - متى يقرأ: ثبوت قناة البطاقات أو عودتها، فتح صفحة البطاقات، العودة إلى التبويب، عودة الشبكة، وبعد حدث بطاقة بقليل (المراحل ليست في قناتها).
 *    واحدة في كل مرة وبينها 5 ثوانٍ. ومؤقت كل 45 ثانية ما دامت القناة غير ثابتة وصفحة البطاقات أمام المستخدم.
 *  - بعد فعل المكتب: afterAction تبدأ قراءة جديدة فوراً، فقراءة بدأت قبل الحفظ لا تكفي.
 *  - ما قُرئ لا يغلب ما هو أحدث منه: إن تغيّرت الأسطر أو أُعيد التحميل والقراءة في الطريق، تُترك وتُعاد مرة واحدة.
 */
import { migrate } from './schema.js';
import { cardItems, cardsOn } from './cards-model.js';
import { own } from './own-action.js';
import { dropToast, toastSticky } from './components/toast.js';

const GAP = 5000, POLL = 45000, AFTER_EVENT = 300;
const S = (v) => (v == null ? '' : String(v));
const TABLES = ['card_people', 'card_reqs', 'card_updates', 'card_entries', 'council_seats'];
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

/* ترتيب القراءات لكل متجر: n عدّاد البدء، وdone بدء أحدث قراءة للبطاقات اعتُمدت */
const order = new WeakMap(), orderOf = (store) => order.get(store) || (order.set(store, { n: 0, done: 0 }), order.get(store));
/* التحميل الكامل (Store.reload وبث _rtFull): إن اعتُمدت أثناءه قراءة بطاقات بدأت بعده فهي الأحدث، فتبقى بطاقاتها ومراحلها فوق ما جاء به */
export async function loadFull(store) {
  const o = orderOf(store), from = ++o.n, next = migrate(await store.adapter.loadAll()), was = store.full;
  if (o.done > from && was?.features?.cards && next.features?.cards) { const ids = cardIds(was); merge(next, { ...was, project_phases: (was.project_phases || []).filter(p => ids.has(S(p.item_id))) }, ids); }
  o.done = Math.max(o.done, from);
  store.full = next; store._reapply();
}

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
