/**
 * mi-actions.js · أفعال اجتماعات MI خارج Store (واجهته ثابتة: tests/store-split.test.mjs).
 * الصفوف تُحفظ في ذاكرة محلية (manzuma_mi_cache_v1) فتُقرأ دون اتصال؛ الاستيراد والتجاهل يحتاجان الاتصال (MI يُبلَّغ بـack).
 */
import { miEntities, pending, withApplied, taskFromAction } from './mi-model.js';
import { sharingOn } from './task-core.js';
import { inOneOp } from './one-op.js';

const KEY = 'manzuma_mi_cache_v1';
let rows = null;
let fetched = false;        /* قُرئت من الجدول في هذه الجلسة */
export const miFetched = () => fetched;
let entitiesSent = false;   /* MI يرفض ack بجهة لا يعرفها: تُرسل الكيانات قبل أول استيراد في الجلسة */
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null')?.rows || []; } catch { return []; } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ at: new Date().toISOString(), rows })); } catch { /* التخزين ممتلئ أو محجوب */ } };
export const miCached = () => (rows ??= load());
export function miClearCache() { rows = []; try { localStorage.removeItem(KEY); } catch { /* محجوب */ } }
export function miCacheAt() { try { return JSON.parse(localStorage.getItem(KEY) || 'null')?.at || null; } catch { return null; } }
const put = (row) => {
  if (!row) return;
  miCached();
  const i = rows.findIndex(r => String(r.id) === String(row.id));
  if (i > -1) rows[i] = row; else rows.unshift(row);
  save();
};
const need = (store) => {
  if (!store.adapter?.miCall) throw new Error('اجتماعات MI غير متاحة في هذا الوضع');
  if (store.auth && !store.auth.isOwner) throw new Error('اجتماعات MI للمالك وحده');
};
const offline = (what) => Object.assign(new Error(`${what} يحتاج الاتصال: MI يُبلَّغ بكل فعل. أعد المحاولة حين يعود الاتصال.`), { code: 'OFFLINE' });

/* السحب: المزامنة ثم القراءة من الجدول. دون اتصال: المحفوظ كما هو */
export async function miRefresh(store, { sync = true } = {}) {
  need(store);
  if (!store.online) return { rows: miCached(), offline: true };
  let synced = null, syncError = null;
  if (sync) { try { synced = await store.adapter.miCall('sync'); } catch (e) { syncError = e?.message || String(e); } }
  rows = await store.adapter.miRows();
  fetched = true;
  save();
  return { rows, added: synced?.added || 0, syncError };
}
export async function miPushEntities(store) {
  need(store);
  if (!store.online) throw offline('إرسال الكيانات');
  return store.adapter.miCall('entities', { list: miEntities(store.full || {}) });
}
export async function miDetail(store, id) {
  need(store);
  const r = miCached().find(x => String(x.id) === String(id));
  if (r && r.state === 'imported') return r;
  if (!store.online) throw offline('فتح التفاصيل');
  return (await store.adapter.miCall('detail', { id })).detail;
}
export async function miAudio(store, id) {
  need(store);
  if (!store.online) throw offline('الاستماع');
  return (await store.adapter.miCall('audio', { id })).url;
}
export async function miImport(store, row, { entity, councilId = null, portfolioId = null, itemId = null } = {}) {
  need(store);
  if (!store.online) throw offline('الاستيراد');
  if (!entity) throw new Error('اختر الجهة');
  if (!entitiesSent) { try { await miPushEntities(store); entitiesSent = true; } catch { /* يُعاد ack في المزامنة */ } }
  const out = await store.adapter.miCall('import', { id: row.id, entity_key: entity, council_id: councilId, portfolio_id: portfolioId, item_id: itemId });
  put(out.row);
  return out;
}
export async function miSetState(store, row, state) {
  need(store);
  if (!store.online) throw offline(state === 'ignored' ? 'التجاهل' : 'الإرجاع');
  const out = await store.adapter.miCall('state', { id: row.id, state });
  put(out.row);
  return out;
}
/* «تراجع» الاستيراد: يعود «جديداً» (والمعتمد منه يبقى في القرارات والمهام) */
export const miUndoImport = (store, row) => miSetState(store, row, 'new');

async function patchApplied(store, row, kind, i, id) {
  const applied = withApplied(row.applied, kind, i, id);
  const r = await store.adapter.miPatch(row.id, { applied });
  put(r || { ...row, applied });
  return r || { ...row, applied };
}
/* القرار المقترح ← سجل القرارات (عمل مختار) */
export async function miApproveDecision(store, row, i, item) {
  need(store);
  if (!store.online) throw offline('اعتماد القرار');
  const d = pending(row).decisions[i];
  if (!d || d.done) throw new Error('القرار معتمد سلفاً');
  const tb = ['projects', 'initiatives', 'products'].find(t => (store.full?.[t] || []).some(x => String(x.id) === String(item?.id)));
  if (!tb) throw new Error('اختر العمل الذي يُسجَّل عليه القرار');
  const dec = await store.recordDecision(tb, item, { outcome: d.text.slice(0, 500), action: null, owner: null, due: null });
  return patchApplied(store, row, 'd', i, dec.id);
}
/* التكليفات ← المهام (واحداً أو دفعة)؛ يعيد ما أُنشئ للتراجع */
export const miApproveActions = (store, ...a) => inOneOp(store, (s) => miApproveActionsIn(s, ...a));   /* عملية واحدة في «سجل المنصة» */
async function miApproveActionsIn(store, row, idxs, itemId = null, share = {}) {
  need(store);
  if (!store.online) throw offline('اعتماد التكليفات');
  let cur = row; const created = [];
  for (const i of idxs) {
    const a = pending(cur).actions[i];
    if (!a || a.done) continue;
    let t;   /* share دالة: لكل تكليف منفّذه (v6_116). وما أُنشئ قبل الفشل يعود مع الخطأ */
    try { t = await store.taskCreate(taskFromAction(cur, a, itemId, { wide: sharingOn(store.full), share: typeof share === 'function' ? share(a) : share })); }
    catch (e) { throw Object.assign(e, { created, row: cur }); }
    if (!t) continue;
    try { cur = await patchApplied(store, cur, 'a', i, t.id); }
    catch (e) {   /* لا مهمة يتيمة: ما لم يُسجَّل في الاجتماع يُحذف، وما سبقه يبقى قابلاً للتراجع */
      await store.taskRemove(t.id).catch(() => {});
      throw Object.assign(e, { created, row: cur });
    }
    created.push({ i, id: t.id });
  }
  return { row: cur, created };
}
/* التراجع: يُفكّ الربط في الاجتماع أولاً ثم تُحذف المهمة (فلا يبقى «✓ في المهام» على محذوف) */
export const miUndoActions = (store, ...a) => inOneOp(store, (s) => miUndoActionsIn(s, ...a));   /* عملية واحدة في «سجل المنصة» */
async function miUndoActionsIn(store, row, created) {
  need(store);
  if (!store.online) throw offline('التراجع');
  let cur = row;
  for (const c of [...created].reverse()) {
    cur = await patchApplied(store, cur, 'a', c.i, null);
    await store.taskRemove(c.id);
  }
  return cur;
}
