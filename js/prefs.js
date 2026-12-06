/* X7: طبقة تفضيلات واحدة فوق localStorage/sessionStorage.
   • كل وصول داخل try/catch؛ إن رمى التخزين (وضع خاص، محجوب، ممتلئ) تُستعمل ذاكرة مؤقتة للجلسة فلا تنكسر الصفحة.
   • المفاتيح تُحفظ كما هي حرفياً (توافق مع ما خزّنه المستخدمون سابقاً)؛ ns() يعطي مفاتيح ببادئة للجديد.
   • getJSON يقبل دالة تحقق (validate) تُرجع القيمة المنقّحة أو undefined لرفضها؛ البيانات المخزّنة غير موثوقة.
   منطق خالص: التخزين يُحقن في createPrefs للاختبار. */

export function createPrefs(getStorage) {
  const mem = new Map();
  let broken = false;
  const store = () => { if (broken) return null; try { return getStorage() || null; } catch { return null; } };

  function get(key, def = null) {
    const k = String(key);
    /* كتابة فشلت (تخزين ممتلئ) تبقى في الذاكرة وهي الأحدث؛ لا نعيد القيمة القديمة من التخزين */
    if (mem.has(k)) return mem.get(k);
    const s = store();
    if (s) {
      try { const v = s.getItem(k); return v === null ? def : v; }
      catch { broken = true; }
    }
    return mem.has(k) ? mem.get(k) : def;
  }
  function set(key, value) {
    const k = String(key), v = String(value);
    mem.set(k, v);
    const s = store();
    if (!s) return false;
    try { s.setItem(k, v); mem.delete(k); return true; } catch { return false; }
  }
  function remove(key) {
    const k = String(key);
    mem.delete(k);
    const s = store();
    if (!s) return false;
    try { s.removeItem(k); return true; } catch { return false; }
  }
  function getJSON(key, def = null, validate) {
    const raw = get(key, null);
    if (raw === null || raw === undefined) return def;
    let v;
    try { v = JSON.parse(raw); } catch { return def; }
    if (typeof validate === 'function') {
      try { v = validate(v); } catch { return def; }
      if (v === undefined) return def;
    }
    return v ?? def;
  }
  function setJSON(key, value) {
    let raw;
    try { raw = JSON.stringify(value); } catch { return false; }
    return set(key, raw);
  }
  const api = { get, set, remove, getJSON, setJSON,
    /* مساحة أسماء: مفاتيح بالشكل <prefix>.<key> للتفضيلات الجديدة */
    ns(prefix) {
      const p = String(prefix) + '.';
      return { get: (k, d) => get(p + k, d), set: (k, v) => set(p + k, v), remove: (k) => remove(p + k),
        getJSON: (k, d, val) => getJSON(p + k, d, val), setJSON: (k, v) => setJSON(p + k, v) };
    },
    /* للاختبار: هل تعمل الطبقة من الذاكرة فقط؟ */
    get usingMemory() { return !store(); },
  };
  return api;
}

/* دوال تحقق شائعة */
export const isArray = (v) => (Array.isArray(v) ? v : undefined);
export const isObject = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : undefined);
export const strings = (v) => (Array.isArray(v) ? v.filter(x => typeof x === 'string') : undefined);

export const prefs = createPrefs(() => globalThis.localStorage);
export const sessionPrefs = createPrefs(() => globalThis.sessionStorage);
export default prefs;
