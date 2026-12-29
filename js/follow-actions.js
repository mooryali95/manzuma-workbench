/**
 * follow-actions.js (v6_115): المجلس المتابع للعمل (منفرداً وبالجملة)، ومشاركة مهامي القائمة، والمسؤول والفريق، وفتح مهام المجلس لأعضائه.
 * كل كتابة تدخل مجلسها قبلها مباشرة (writeRow)، والتراجع كذلك. كل فعل عملية واحدة في «سجل المنصة»، و«تراجعه» عملية.
 * القاعدة تنقل مهام follow_work مع مجلس العمل، فيُعاد التحميل بعد التغيير وبعد «تراجع».
 */
import { undoable } from './one-op.js';
import { writeRow, planAccess } from './queue-actions.js';
import { canWriteCouncil } from './council-gate.js';
import { sharingOn, isWriter } from './task-core.js';
import { reachPatch, reachOf } from './task-share.js';

const S = (v) => (v == null ? '' : String(v));
const rowOf = (store, table, id) => (store.full?.[table] || []).find(r => S(r.id) === S(id)) || null;
const reread = (store) => (store.online === false ? null : store.reload().catch(() => {}));

/* المنتج والمبادرة وحدهما، ولمن يكتب في مجلس العمل وفي المجلس المتابع الآن */
export const mayFollow = (store, table, item) => sharingOn(store.full) && table !== 'projects' && !!planAccess(store, item).write
  && (item.follow_council_id == null || canWriteCouncil(store, item.follow_council_id));
export const followCouncils = (store) => (store.councils || []).filter(c => !c._virtual && canWriteCouncil(store, c.id));

async function put(store, table, id, patch, summary) {
  writeRow(store, table, id);
  return store.actUpdate(table, id, patch, summary);
}
/* خطوات بالترتيب؛ فشل واحدة يعيد ما سبقها. وتراجعها يُستأنف من حيث وقف */
async function steps(store, list) {
  const done = [];
  const back = async () => { while (done.length) { await done[done.length - 1](); done.pop(); } };
  try { for (const s of list) { await s.run(); done.push(s.undo); } }
  catch (e) { try { await back(); } catch { e.undo = back; } throw e; }
  return back;
}

export async function setFollow(store, works, councilId) {
  const list = works.filter(({ table, raw }) => mayFollow(store, table, raw) && S(raw.follow_council_id) !== S(councilId));
  if (!list.length) return null;
  const undo = await undoable(store, (s) => steps(s, list.map(({ table, raw }) => {
    const was = raw.follow_council_id ?? null, id = raw.id;
    return { run: () => put(s, table, id, { follow_council_id: councilId || null }, 'المجلس المتابع'), undo: () => put(s, table, id, { follow_council_id: was }, 'تراجع: المجلس المتابع') };
  })));
  await reread(store);
  return async () => { await undo(); await reread(store); };
}

/* مهام كتبتُها وحدها. choice: 'work' (مجلس العمل) أو معرّف مجلس */
export async function shareTasks(store, tasks, choice) {
  const mine = tasks.filter(t => isWriter(t, store.myUserId));
  if (!mine.length) return null;
  return undoable(store, (s) => steps(s, mine.map(t => {
    const before = reachPatch(reachOf(t), { existing: true });
    return { run: () => s.taskUpdate(t.id, reachPatch(choice, { existing: true })),
      undo: async () => { if (rowOf(s, 'tasks', t.id)) await s.taskUpdate(t.id, before); } };
  })));
}

/* المسؤول والفريق في كتابة واحدة. لا يغيّر صلاحية أحد */
export async function setPeople(store, table, item, patch) {
  const now = rowOf(store, table, item.id) || item;
  const changed = Object.fromEntries(Object.entries(patch).filter(([k, v]) => JSON.stringify(now[k] ?? (k === 'team_ids' ? [] : null)) !== JSON.stringify(v ?? null)));
  if (!Object.keys(changed).length) return null;
  const before = Object.fromEntries(Object.keys(changed).map(k => [k, now[k] ?? (k === 'team_ids' ? [] : null)]));
  if (!await put(store, table, item.id, changed, 'المسؤول والفريق')) return null;   /* اقتراح أُرسل للمالك */
  return () => put(store, table, item.id, before, 'تراجع: المسؤول والفريق');
}
