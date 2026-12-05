/**
 * saved-views-model.js  (N6، X9)
 * «العروض المحفوظة»: رابط الصفحة الحالي (hash) باسم يختاره المستخدم، في هذا المتصفح فقط.
 * منطق خالص بلا DOM؛ التخزين يُمرَّر (localStorage افتراضياً) وكل وصول له داخل try/catch.
 * المخزَّن غير موثوق: يُتحقق منه عند كل قراءة، ولا يُقبل إلا مسار داخلي في التطبيق نفسه
 * (يبدأ بـ# ثم اسم صفحة) — لا javascript: ولا روابط خارجية ولا وسوم.
 */

export const VIEWS_KEY = 'mi_saved_views';
export const MAX_VIEWS = 30;
export const MAX_NAME = 60;
export const MAX_HASH = 2000;

const ROUTE = /^#[a-z][a-z0-9-]{0,40}(\?[^\s#<>"'`\\]*)?$/i;

/* مسار داخلي آمن؟ يعيد الرابط منظّفاً أو null */
export function safeHash(h) {
  if (typeof h !== 'string') return null;
  const s = h.trim();
  if (!s || s.length > MAX_HASH || !ROUTE.test(s)) return null;
  let dec = s;
  try { dec = decodeURIComponent(s); } catch { return null; }
  if (/javascript:|data:|vbscript:|\/\/|[<>"'`]/i.test(dec)) return null;
  return s;
}

export function cleanName(n) {
  if (typeof n !== 'string') return '';
  return n.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
}

const sameName = (a, b) => cleanName(a).toLowerCase() === cleanName(b).toLowerCase();

/* يقرأ القائمة من نص JSON غير موثوق: يُسقط كل ما لا يصح */
export function parseViews(raw) {
  let arr;
  try { arr = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return []; }
  if (!Array.isArray(arr)) return [];
  const out = [], ids = new Set();
  for (const v of arr) {
    if (!v || typeof v !== 'object') continue;
    const id = typeof v.id === 'string' && /^[a-z0-9_-]{1,40}$/i.test(v.id) ? v.id : null;
    const name = cleanName(v.name), hash = safeHash(v.hash);
    if (!id || !name || !hash || ids.has(id) || out.some(x => sameName(x.name, name))) continue;
    ids.add(id);
    out.push({ id, name, hash, at: Number.isFinite(v.at) ? v.at : 0 });
    if (out.length >= MAX_VIEWS) break;
  }
  return out;
}

const newId = (now) => 'v' + now.toString(36) + Math.random().toString(36).slice(2, 7);

/* حفظ: الاسم نفسه يستبدل رابطه (تحديث العرض)، والأحدث أولاً */
export function addView(list, name, hash, now = Date.now()) {
  const n = cleanName(name), h = safeHash(hash);
  if (!n) return { ok: false, error: 'اكتب اسماً للعرض', list };
  if (!h) return { ok: false, error: 'لا يمكن حفظ هذه الصفحة كعرض', list };
  const old = list.find(v => sameName(v.name, n));
  const view = { id: old?.id || newId(now), name: n, hash: h, at: now };
  const rest = list.filter(v => v !== old);
  if (!old && rest.length >= MAX_VIEWS) return { ok: false, error: `الحد ${MAX_VIEWS} عرضاً؛ احذف عرضاً أولاً`, list };
  return { ok: true, replaced: !!old, view, list: [view, ...rest] };
}

export function renameView(list, id, name) {
  const n = cleanName(name);
  if (!n) return { ok: false, error: 'اكتب اسماً للعرض', list };
  if (list.some(v => v.id !== id && sameName(v.name, n))) return { ok: false, error: 'يوجد عرض بهذا الاسم', list };
  if (!list.some(v => v.id === id)) return { ok: false, error: 'العرض غير موجود', list };
  return { ok: true, list: list.map(v => v.id === id ? { ...v, name: n } : v) };
}

export function removeView(list, id) {
  const view = list.find(v => v.id === id) || null;
  return { view, list: list.filter(v => v.id !== id) };
}

/* إعادة عرض محذوف إلى موضعه (للتراجع) */
export function restoreView(list, view, index = 0) {
  if (!view || list.some(v => v.id === view.id || sameName(v.name, view.name))) return list;
  const out = [...list];
  out.splice(Math.max(0, Math.min(index, out.length)), 0, view);
  return parseViews(out);
}

/* التخزين: اختياري، وفشله لا يكسر الصفحة */
const ls = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export function loadViews(storage = ls()) {
  try { return parseViews(storage?.getItem(VIEWS_KEY) ?? '[]'); } catch { return []; }
}
export function storeViews(list, storage = ls()) {
  try { storage?.setItem(VIEWS_KEY, JSON.stringify(parseViews(list))); return true; } catch { return false; }
}
