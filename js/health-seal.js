/**
 * health-seal.js  (v6.105، م7 — docs/BASELINE_CONCEPT.md §14)
 * ختم حكم الصحة (itemHealthStatus) في اللقطة، ثم أسهم «متأخر» و«معرّض للخطر» في «لوحة المؤشرات».
 *
 * لماذا في العميل: الحكم يُحسب من الخطة وإشارات Planner والمراحل (health-model.js)، وهذه لا يعيد الخادم بناءها
 * بأمانة. فيختمه العميل مرة واحدة لكل لقطة خلال 36 ساعة من التقاطها (wb_snap_seal_health)، بعد تحميل الخطط،
 * ويُسجَّل وقت الختم صراحة. لقطة بلا ختم تبقى «بلا حكم مختوم»؛ لا تعبئة بأثر رجعي ولا تخمين.
 *
 * الدوال النقية (verdictRows هنا، وprevMap وcountHealthWas في trend-model.js) مختبرة في tests/health-seal.test.mjs.
 */

import { healthOfItem } from './health-model.js';
import { planSignals } from './orbit-model.js';
import { riyadhToday } from './dates.js';
import { WEEK_MS, prevMap } from './trend-model.js';
export { prevMap, countHealthWas } from './trend-model.js';

export const HEALTH_RULE = 'h2';            /* إصدار قاعدة الحكم (APP.health)؛ يُرفع إن تغيّرت القاعدة. h2 (P3): الخطة العامة تحكم المنتج والمبادرة */
/* يوم إطلاق القاعدة h2 (بتوقيت الرياض): يُضبط عند الإصدار. ما خُتم قبله بالقاعدة h1 لا يُقارن به عمل مربوط بالمخطِّط تحكمه خطته العامة.
   حدّ معروف: متصفح لم يحدّث نسخته قد يختم بعده بالقاعدة h1، والخادم لا يعيد القاعدة مع الختم؛ علاجه ترحيل لاحق */
export const HEALTH_RULE_RELEASE_DAY = '2026-12-28';
export const SEAL_WINDOW_MS = 36 * 3600e3;  /* مرآة شرط الخادم */
export const PREV_DAYS = 2;                 /* نافذة البحث عن ختم قبل أسبوع: ±يومان */
export const SEALABLE = ['late', 'at_risk'];

/* أحكام أعمال اللقطة: [{ item_id, verdict }]؛ العمل غير الموجود حياً يُترك (لا حكم له الآن) */
export function verdictRows(members = [], rawOf = () => null, verdictOf = () => null) {
  const out = [], seen = new Set();
  for (const m of members) {
    if (m?.entity && m.entity !== 'item') continue;
    const id = String(m?.row_id ?? '');
    if (!id || seen.has(id)) continue;
    const raw = rawOf(id);
    if (!raw) continue;
    const v = verdictOf(raw);
    if (!v) continue;
    seen.add(id);
    out.push({ item_id: id, verdict: v });
  }
  return out;
}

const itemsIndex = (store) => new Map(['products', 'initiatives', 'projects']
  .flatMap(t => store?.full?.[t] || []).map(r => [String(r.id), r]));

/* الحكم كما تعرضه اللوحة: بعد تحميل الخطط وبياناتها وإشاراتها (وإلا خُتم «بلا خطة» زوراً) */
async function prepare(store) {
  const tries = [];
  if (!store?.plans?.size && typeof store?.loadPlans === 'function') tries.push(store.loadPlans());
  if (typeof store?.loadPlanData === 'function') tries.push(store.loadPlanData());
  if (typeof store?.loadPlanSignals === 'function') tries.push(store.loadPlanSignals(planSignals));
  await Promise.allSettled(tries);
}

/* ختم لقطة واحدة؛ يعيد نتيجة الخادم أو null إن لم يدعم المحوّل الختم */
export async function sealSnapshot(store, snapId) {
  const ad = store?.adapter;
  if (typeof ad?.sealSnapHealth !== 'function' || typeof ad?.getSnapshotRows !== 'function' || !snapId) return null;
  const members = await ad.getSnapshotRows(snapId, ['item']);
  await prepare(store);
  const today = riyadhToday();
  const raw = itemsIndex(store);
  const rows = verdictRows(members, (id) => raw.get(id), (r) => healthOfItem(store, r, today));
  return ad.sealSnapHealth(snapId, rows, HEALTH_RULE);
}

const tried = new Set();   /* مرة واحدة لكل لقطة في الجلسة */

/* بعد الإقلاع: يختم لقطات المجلس الحالي الحديثة غير المختومة (الدورية والحدثية تُلتقط في الخادم بلا عميل) */
export async function autoSeal(store, { now = Date.now() } = {}) {
  const ad = store?.adapter;
  if (!store?.canWrite || typeof ad?.listSnapshots !== 'function' || typeof ad?.sealSnapHealth !== 'function') return 0;
  if (store.online === false) return 0;
  let list = [];
  try { list = await ad.listSnapshots({ scope_type: 'council', scope_id: store.councilId, limit: 10 }); } catch { return 0; }
  let n = 0;
  for (const h of list || []) {
    if (!h?.id || tried.has(h.id) || h.kind === 'migrated') continue;
    const t = Date.parse(h.taken_at);
    if (!Number.isFinite(t) || now - t > SEAL_WINDOW_MS - 60e3) continue;
    tried.add(h.id);
    try { const r = await sealSnapshot(store, h.id); if (r?.sealed) n++; } catch (e) { console.warn('health seal skipped:', e?.message || e); }
  }
  return n;
}

/* الحكم السابق (قبل أسبوع ±يومين) لكل المجالس المرئية ← store.healthPrev؛ بلا دعم أو خطأ ← null فلا سهم */
export async function loadHealthPrev(store, { now = Date.now() } = {}) {
  const ad = store?.adapter;
  if (typeof ad?.listHealthPrev !== 'function') { store.healthPrev = null; return null; }
  try {
    const rows = await ad.listHealthPrev(new Date(now - WEEK_MS).toISOString(), PREV_DAYS);
    store.healthPrev = prevMap(rows, Date.parse(HEALTH_RULE_RELEASE_DAY + 'T00:00:00+03:00'));
  } catch (e) {
    console.warn('health trend unavailable:', e?.message || e);
    store.healthPrev = null;
  }
  store.emit?.();
  if (store.healthPrev && typeof window !== 'undefined') window.dispatchEvent(new Event('manzuma:baseline-data'));
  return store.healthPrev;
}
