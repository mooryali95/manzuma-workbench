/**
 * one-op.js  («سجل المنصة»)
 * العملية الواحدة: كل ما يُكتب داخل fn يحمل معرّفاً واحداً، فيظهر في السجل سطراً واحداً.
 *  - inOneOp(adapter, fn): يمر بـadapter.withOp إن وُجدت، وإلا ينفّذ fn كما هي (محوّلات الاختبار).
 *  - opFetch(getOp, base): غلاف fetch يضيف «; wb-op=<المعرّف>» إلى ترويسة X-Client-Info القائمة ما دامت عملية جارية.
 *    لا ترويسة جديدة، فلا تغيير في CORS؛ وبلا الترويسة القائمة لا يُضاف شيء. القاعدة تقرؤه في wb_audit_enrich (v6_114).
 * ما يُعاد من طابور «دون اتصال» لا يحمل معرّفاً، فتجمعه القاعدة بالدفعة أو المعاملة.
 */
export const inOneOp = (adapter, fn) => (typeof adapter?.withOp === 'function' ? adapter.withOp(fn) : fn());

export const opFetch = (getOp, base = (...a) => globalThis.fetch(...a)) => (input, init = {}) => {
  const op = getOp();
  if (!op) return base(input, init);
  const headers = new Headers(init?.headers || {});
  const info = headers.get('X-Client-Info');
  if (!info) return base(input, init);
  headers.set('X-Client-Info', `${info}; wb-op=${op}`);
  return base(input, { ...init, headers });
};
