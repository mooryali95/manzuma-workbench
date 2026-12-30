/**
 * conn-state.js: نص شارة الاتصال من الحال الحقيقية وحدها. «مزامنة حية» لا تُقال إلا إن أكد الخادم كل قناة بث، وما لم يُعرف فهو «متصل».
 * conn: { local, booting, trouble: [state, text] | null (انقطاع أو تعذّر تحديث), rt: { القناة: { joined, ok } } }
 */
export function connState({ local = false, booting = false, trouble = null, rt = {} } = {}) {
  if (local) return ['local', 'وضع محلي على هذا الجهاز'];
  if (trouble) return trouble;
  if (booting) return ['loading', 'تحميل البيانات…'];
  const all = Object.values(rt);
  return ['ok', all.length && all.every(c => c.joined && c.ok === true) ? 'متصل · مزامنة حية' : 'متصل'];
}
