/**
 * push.js (v6.68) · إشعارات الدفع: الاشتراك والتفضيلات (الإدخال والإخراج)
 * القواعد في push-model.js. المفتاح العام من دالة push-send (GET)، وليس سراً.
 * المحلي (BACKEND='local'): التفضيلات في المتصفح، ولا اشتراك.
 */
import { APP, SUPABASE } from '../config.js';
import { normalizePrefs } from './push-model.js';

const KEY_CACHE = 'mi_push_pk';
const LOCAL_PREFS = 'mi_push_prefs';
/* v6.69 (SEC-1): صاحب اشتراك هذا المتصفح، كي لا يرث مستخدم تالٍ إشعارات سابقه */
const OWNER_KEY = 'mi_push_owner';
const setOwner = (uid) => { try { uid ? localStorage.setItem(OWNER_KEY, String(uid)) : localStorage.removeItem(OWNER_KEY); } catch { /* لا شيء */ } };
const getOwner = () => { try { return localStorage.getItem(OWNER_KEY); } catch { return null; } };

export const functionUrl = () => APP.push?.functionUrl || `${SUPABASE.url}/functions/v1/push-send`;

export function isSupported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}
export function isIOS() {
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}
export function isStandalone() {
  try { if (window.matchMedia('(display-mode: standalone)').matches) return true; } catch {}
  return navigator.standalone === true;
}
export const permission = () => ('Notification' in window ? Notification.permission : 'default');

export function urlB64ToUint8Array(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

export async function getPublicKey() {
  try { const k = sessionStorage.getItem(KEY_CACHE); if (k) return k; } catch {}
  const r = await fetch(functionUrl(), { headers: { apikey: SUPABASE.anon } });
  if (!r.ok) throw new Error('خدمة الإشعارات غير منشورة بعد');
  const { publicKey } = await r.json();
  if (!publicKey) throw new Error('مفتاح الإشعارات غير مضبوط في الخادم');
  try { sessionStorage.setItem(KEY_CACHE, publicKey); } catch {}
  return publicKey;
}

async function registration() {
  if (!isSupported()) return null;
  return (await navigator.serviceWorker.getRegistration()) || null;
}
export async function currentSubscription() {
  const reg = await registration();
  return reg ? reg.pushManager.getSubscription() : null;
}

export async function subscribe(client, userId = null) {
  if (!isSupported()) throw new Error('هذا المتصفح لا يدعم الإشعارات');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'الإشعارات محجوبة لهذا الموقع من إعدادات المتصفح' : 'لم يُمنح الإذن');
  const reg = (await registration()) || await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
  await navigator.serviceWorker.ready;
  const key = await getPublicKey();
  const sub = (await reg.pushManager.getSubscription())
    || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(key) });
  const j = sub.toJSON();
  const { error } = await client.rpc('wb_push_subscribe', {
    p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth, p_ua: (navigator.userAgent || '').slice(0, 300)
  });
  if (error) throw new Error('تعذّر حفظ الاشتراك: ' + error.message);
  setOwner(userId);
  return sub;
}

/* يُستدعى قبل الخروج (الدالة تحتاج رمز الدخول) */
export async function unsubscribe(client) {
  const sub = await currentSubscription().catch(() => null);
  if (!sub) return false;
  if (client) await Promise.resolve(client.rpc('wb_push_unsubscribe', { p_endpoint: sub.endpoint })).catch(() => {});
  await sub.unsubscribe().catch(() => {});
  setOwner(null);
  return true;
}

/* v6.69 (SEC-1): بعد الدخول — اشتراك متصفح لمستخدم آخر (أو مجهول الصاحب) يُلغى محلياً؛
   صفّه على الخادم يسقط بعدها (404/410 عند أول إرسال). لا يُعاد ربطه بالمستخدم الجديد دون اختياره. */
export async function reconcileOwner(userId) {
  if (!isSupported() || !userId) return false;
  const sub = await currentSubscription().catch(() => null);
  if (!sub || getOwner() === String(userId)) return false;
  await sub.unsubscribe().catch(() => {});
  setOwner(null);
  return true;
}

export async function loadPrefs(client) {
  if (!client) {
    try { return normalizePrefs(JSON.parse(localStorage.getItem(LOCAL_PREFS) || 'null')); } catch { return normalizePrefs(null); }
  }
  const { data } = await client.from('wb_push_prefs').select('types,quiet_start,quiet_end,tz').maybeSingle();
  return normalizePrefs(data);
}
export async function savePrefs(client, userId, prefs) {
  const p = normalizePrefs(prefs);
  if (!client) { try { localStorage.setItem(LOCAL_PREFS, JSON.stringify(p)); } catch {} return p; }
  const { error } = await client.from('wb_push_prefs').upsert({ user_id: userId, ...p, updated_at: new Date().toISOString() });
  if (error) throw new Error('تعذّر حفظ التفضيلات: ' + error.message);
  return p;
}

export async function sendTest(client) {
  const { data } = await client.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('سجّل الدخول أولاً');
  const r = await fetch(functionUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey: SUPABASE.anon },
    body: JSON.stringify({ mode: 'test' })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || 'تعذّر إرسال الإشعار التجريبي');
  return j;
}
