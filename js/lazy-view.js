/* v6.74 (الأداء): تحميل كسول للصفحات الثقيلة قليلة الاستعمال (الخريطة، الجانت، الهيكلة، الإدارة).
   الوحدة تُجلب مرة وتُخزَّن؛ وإن تغيّر المسار قبل وصولها لا تُرسم (رمز المسار token). */
const cache = new Map();
let seq = 0;

export function currentToken() { return seq; }
export function nextToken() { return ++seq; }

export function loadView(key, loader) {
  if (!cache.has(key)) {
    const p = Promise.resolve().then(loader);
    p.catch(() => cache.delete(key));   /* فشل الشبكة لا يُخزَّن: المحاولة التالية تعيد الجلب */
    cache.set(key, p);
  }
  return cache.get(key);
}

/* يرسم الصفحة عبر الوحدة المحمّلة إن بقي المسار نفسه؛ يعيد true إن رُسمت */
export async function renderLazy(key, loader, pick, args, { token = seq, onError } = {}) {
  try {
    const mod = await loadView(key, loader);
    if (token !== seq) return false;
    mod[pick](...args);
    return true;
  } catch (e) {
    if (token === seq) onError?.(e);
    return false;
  }
}

export function _resetLazy() { cache.clear(); seq = 0; }
