/**
 * offline.js (v6.32)
 * القراءة دون اتصال: آخر بيانات حُمِّلت تُحفظ على هذا الجهاز (IndexedDB)،
 * وعند انقطاع الشبكة تُفتح المنصة منها للقراءة فقط مع شريط يذكر عمرها.
 *
 * • النسخة لمستخدم واحد: تُمسح عند تسجيل الخروج، ولا تُفتح لمستخدم آخر.
 * • الكتابة دون اتصال: OfflineAuth يسمح بها للمالك والمحرر، وSnapshotAdapter يرمي خطأ شبكة
 *   فيحفظها OutboxAdapter في الطابور (outbox.js) وتُرسل عند عودة الاتصال.
 * • الدوال النقية (snapshotFrom، snapshotUsable، ageAr) مختبرة في tests/offline.test.mjs.
 */

import { stampTime } from './dates.js';
import { maskFinanceAll } from './finance-model.js';
import { AuthManager } from './auth.js';
import { DataAdapter } from './data/adapter.js';

const DB = 'manzuma-offline', STORE = 'snap', KEY = 'last';
export const SNAPSHOT_VERSION = 1;
export const MAX_AGE_DAYS = 30;   /* أقدم من ذلك لا يُعرض: الأفضل رسالة صريحة من بيانات مضللة */

/* ─── دوال نقية ─── */

/* لقطة قابلة للحفظ من حال المتجر والمصادقة (نسخ عميقة عبر JSON، بلا دوال) */
export function snapshotFrom(store, auth, now = Date.now()) {
  if (!auth?.user || !store?.full) return null;
  return JSON.parse(JSON.stringify({
    v: SNAPSHOT_VERSION, at: now,
    user: { id: auth.user.id, email: auth.user.email },
    role: auth.role, allowedViews: auth.allowedViews ?? null, councilRows: auth.councilRows || [],
    canFinance: !!auth.canFinance,   /* v6.70 */
    /* v6.70: المبالغ لا تُحفظ على الجهاز لمن لا يملك «المالية» (المتجر يحملها محجوبة أصلاً؛ هذا دفاع إضافي) */
    data: auth.canFinance ? store.full : { ...store.full, finance: maskFinanceAll(store.full.finance || []) },
    plans: [...(store.plans || new Map())],
    planData: [...(store.planData || new Map())]
  }));
}

/* هل تصلح اللقطة لهذا المستخدم الآن؟ userId null = أي مستخدم (حين تعذّرت استعادة الجلسة دون اتصال) */
export function snapshotUsable(snap, userId = null, now = Date.now()) {
  if (!snap || snap.v !== SNAPSHOT_VERSION || !snap.data || !snap.user?.id) return false;
  if (userId && snap.user.id !== userId) return false;
  if (!['owner', 'editor', 'contributor', 'viewer'].includes(snap.role)) return false;
  return now - snap.at <= MAX_AGE_DAYS * 86400000;
}

export function ageAr(at, now = Date.now()) {
  const m = Math.max(0, Math.floor((now - at) / 60000));
  if (m < 1) return 'الآن';
  if (m < 60) return m === 1 ? 'قبل دقيقة' : m === 2 ? 'قبل دقيقتين' : `قبل ${m} ${m <= 10 ? 'دقائق' : 'دقيقة'}`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? 'قبل ساعة' : h === 2 ? 'قبل ساعتين' : `قبل ${h} ${h <= 10 ? 'ساعات' : 'ساعة'}`;
  const d = Math.round(h / 24);
  return d === 1 ? 'قبل يوم' : d === 2 ? 'قبل يومين' : `قبل ${d} ${d <= 10 ? 'أيام' : 'يوماً'}`;
}

/* ─── التخزين (IndexedDB؛ كل خطأ صامت: التخزين تحسين لا شرط) ─── */

function open() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no idb'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function tx(mode, fn) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req?.result);
      t.onerror = () => reject(t.error);
    });
  } finally { db.close(); }
}

/* طابع شريط النسخة المحفوظة عبر dates.js: «اليوم 3:12 م» أو الميلادي ثم الهجري ثم الساعة */
export function stampAr(at, now = Date.now()) { return stampTime(at, now); }

/* v6.43.1: الحفظ بعد كل تغيير (مؤجّل قليلاً كي يُجمع)، لا كل 5 دقائق فقط؛ فالنسخة لا تتأخر عن آخر ما رآه المستخدم */
export function autoSnapshot(store, auth, delay = 5000) {
  let t = null;
  const save = () => { clearTimeout(t); t = null; return saveSnapshot(store, auth); };
  const later = () => { clearTimeout(t); t = setTimeout(save, delay); };
  const off = store.subscribe(later);
  later();
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  window.addEventListener('pagehide', save);
  setInterval(() => { if (!document.hidden) save(); }, 300000);
  return { save, off };
}

/* v6.43.1: يطلب من المتصفح ألا يمسح النسخة المحفوظة ومخزن المنصة عند ضيق المساحة */
export async function persistStorage() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); }
  catch { /* تحسين لا شرط */ }
}

export async function saveSnapshot(store, auth) {
  try {
    /* R9: تغيّر canFinance أثناء الجلسة (سُحبت «المالية») → مسح كامل قبل حفظ النسخة المحجوبة */
    if (auth && !auth.canFinance && auth._savedFinance) await wipeDeviceData();
    const snap = snapshotFrom(store, auth);
    if (snap) { await tx('readwrite', s => s.put(snap, KEY)); if (auth) auth._savedFinance = !!snap.canFinance; }
  } catch (e) { console.warn('offline snapshot skipped:', e.message); }
}
export async function loadSnapshot() {
  try { return (await tx('readonly', s => s.get(KEY))) || null; } catch { return null; }
}
export async function clearSnapshot() {
  try { await tx('readwrite', s => s.delete(KEY)); } catch { /* لا شيء */ }
}

/* ─── R9 (SEC-2/SEC-3): مسح بيانات الجهاز ─── */

/* هل يجب مسح اللقطة المحفوظة لهذا المستخدم الآن؟ مستخدم آخر، أو سُحبت منه «المالية» بعد حفظها */
export function snapshotStale(snap, auth) {
  if (!snap) return false;
  if (!auth?.user) return true;
  if (snap.user?.id && String(snap.user.id) !== String(auth.user.id)) return true;
  return !!snap.canFinance && !auth.canFinance;
}

/* يُفرغ من مخزن عامل الخدمة كل ما ليس ملفاً ثابتاً (sw.js: wipe-data)، ومخازن البيانات mi-data* مباشرة */
export async function wipeSwData() {
  try {
    if (typeof caches !== 'undefined') {
      for (const k of await caches.keys()) if (k.startsWith('mi-data')) await caches.delete(k);
    }
  } catch { /* لا شيء */ }
  try {
    const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : null;
    const ctl = sw?.controller || (await sw?.getRegistration?.())?.active;
    ctl?.postMessage({ type: 'wipe-data' });
  } catch { /* لا شيء */ }
}

/* النسخة دون اتصال + مخزن بيانات عامل الخدمة (الخروج، وتغيّر canFinance) */
export async function wipeDeviceData() {
  try { localStorage.removeItem('manzuma_mi_cache_v1'); } catch { /* محجوب */ }   /* اجتماعات MI: نصوص للمالك وحده */
  await clearSnapshot();
  await wipeSwData();
}

/* بعد الدخول: لقطة مستخدم آخر أو لقطة فيها أرقام لمن سُحبت منه «المالية» تُمسح فوراً، لا عند الحفظ التالي */
export async function reconcileSnapshot(auth) {
  const snap = await loadSnapshot();
  if (snapshotStale(snap, auth)) { await wipeDeviceData(); return true; }
  return false;
}

/* ─── المصادقة والبيانات دون اتصال ─── */

/* الدور والصفحات كما كانت؛ الكتابة للمالك والمحرر (تُطابَر)، والاقتراح موقوف، وأدوات المالك مخفية */
export class OfflineAuth extends AuthManager {
  constructor(snap) {
    super(null);
    this.user = snap.user;
    this.role = snap.role;
    this.allowedViews = snap.allowedViews;
    this.councilRows = snap.councilRows || [];
    this.finance = !!snap.canFinance;   /* v6.70 */
    this.offline = true;
  }
  get canWrite()   { return this.role === 'owner' || this.role === 'editor'; }
  get canPropose() { return false; }
  get isOwner()    { return false; }
  canWriteIn(councilId) {
    if (!this.canWrite) return false;
    if (this.role === 'owner' || !this.councilRows.length) return true;
    const r = this.councilRows.find(x => String(x.council_id) === String(councilId));
    return !r || !r.role || r.role === 'owner' || r.role === 'editor';
  }
  canProposeIn()   { return false; }
  async signOut()  { await wipeDeviceData(); this.user = null; this.role = null; this.finance = false; }
  onChange()       { /* لا أحداث دون اتصال */ }
}

/* خطأ من صنف الشبكة: OutboxAdapter يحفظ الكتابة في الطابور بدل رفضها */
const OFF = () => { throw Object.assign(new TypeError('Failed to fetch — غير متصل: يُحفظ التعديل حتى يعود الاتصال'), { status: 0 }); };
export class SnapshotAdapter extends DataAdapter {
  constructor(snap) {
    super();
    this.snap = snap;
    this.planMap = new Map(snap.planData || []);
    this.offline = true;
  }
  async init() { return true; }
  async loadAll() { return JSON.parse(JSON.stringify(this.snap.data)); }
  async listPlans() { return (this.snap.plans || []).map(([, p]) => p); }
  async getPlans(ids) { return new Map(ids.map(String).filter(i => this.planMap.has(i)).map(i => [i, this.planMap.get(i)])); }
  async getPlan(id) { return this.planMap.get(String(id)) || null; }
  async create() { OFF(); }
  async update() { OFF(); }
  async remove() { OFF(); }
  async upsertOrder() { OFF(); }
  async saveFinance() { OFF(); }
  async addMember() { OFF(); }
  async removeMember() { OFF(); }
  async addFormationEntity() { OFF(); }
  async removeFormationEntity() { OFF(); }
  async recordDecision() { OFF(); }
  async fetchRow() { OFF(); }
  async logAudit() { return null; }
}
