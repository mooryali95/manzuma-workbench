/**
 * council-gate.js — هل يكتب المستخدم في هذا المجلس بعينه؟ دالة نقية بلا استيراد: تقرؤها الأفعال (queue-actions.js) والمهام (task-core.js).
 */
/* الكتابة في مجلس بعينه (مرآة canWrite في components/cockpit.js ← may(cid) في القمرة)، لا store.canWrite (المجلس الحالي):
   من يقترح في المجلس الحالي ويحرر في غيره يكتب في الآخر. roleIn(cid) في canWriteIn يستثني المقترِح في cid نفسه */
export function canWriteCouncil(store, cid) {
  if (cid == null || cid === '' || (store.isProposer && !store.auth?.canWriteIn)) return false;
  if (!store.auth) return store.adapter?.localCanWriteCouncil ? !!store.adapter.localCanWriteCouncil(cid) : true;
  return store.auth.canWriteIn ? !!store.auth.canWriteIn(cid) : !!store.auth.canWrite;
}
