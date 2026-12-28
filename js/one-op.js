/**
 * one-op.js  («سجل المنصة»)
 * العملية الواحدة: كل ما يُكتب عبر s داخل fn يحمل معرّفاً واحداً، فيظهر في السجل سطراً واحداً.
 *  - inOneOp(store, (s) => …): s هو المتجر نفسه، وكتاباته وحدها تحمل المعرّف. ما يُحفظ أثناءها من مكان آخر
 *    يمر بالمتجر الأصلي فلا يحمل شيئاً. ومحوّل بلا scoped (الوضع المحلي والاختبار): s هو store كما هو.
 *  - المتداخلة تتبع الخارجية. وبعد انتهائها s كالمتجر الأصلي، وinOneOp(s, …) عملية جديدة بمعرّفها.
 *  - undoable(store, (s) => …): فعل يعيد «تراجع» (أو يرمي خطأ يحمل e.undo): الفعل عملية وتراجعه عملية.
 * المعرّف «; wb-op=…» في آخر ترويسة X-Client-Info القائمة: لا ترويسة جديدة، فلا تغيير في CORS. القاعدة تقرؤه في wb_audit_enrich (v6_114).
 * ما يُعاد من طابور «دون اتصال» لا يحمل معرّفاً، فتجمعه القاعدة بالدفعة أو المعاملة.
 */
import { uid } from './models.js';

const SCOPE = Symbol('one-op');

export async function inOneOp(store, fn) {
  let sc = store?.[SCOPE];
  if (!sc) {
    if (typeof store?.adapter?.scoped !== 'function') return fn(store);
    sc = { id: null, n: 0 };
    const adapter = store.adapter.scoped(() => sc.id);
    sc.store = new Proxy(store, { get: (t, p, r) => (p === SCOPE ? sc : p === 'adapter' ? adapter : Reflect.get(t, p, r)) });
  }
  if (!sc.n++) sc.id = uid('op');
  try { return await fn(sc.store); } finally { if (!--sc.n) sc.id = null; }
}

export async function undoable(store, fn) {
  let mine = store;
  const again = (undo) => (typeof undo === 'function' ? () => inOneOp(mine, () => undo()) : undo);
  try { return again(await inOneOp(store, (s) => fn(mine = s))); }
  catch (e) { if (typeof e?.undo === 'function') e.undo = again(e.undo); throw e; }
}

/* عميل supabase نفسه، وطلبات جداوله ودواله تحمل معرّف العملية الجارية. الأصل لا يُمس */
export function opClient(client, getOp) {
  if (!client?.rest) return client;
  const headers = () => {
    const own = client.rest.headers, op = getOp(), info = op && new Headers(own).get('X-Client-Info');
    if (!info) return own;
    const h = new Headers(own);
    h.set('X-Client-Info', `${info}; wb-op=${op}`);
    return h;
  };
  return Object.create(client, { rest: { value: Object.create(client.rest, { headers: { get: headers } }) } });
}
