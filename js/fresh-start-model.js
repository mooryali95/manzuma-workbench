/**
 * fresh-start-model.js (H0)
 * «البداية الجديدة»: أرشفة كل المحتوى في دفعة واحدة (لا حذف)، ويبقى الهيكل: الكيانات والمجالس والمحافظ
 * والخطوط الافتراضية والمستخدمون والصلاحيات والوسوم. المهام والمراحل والمخاطر تتبع أعمالها بالتوريث.
 * التراجع: استعادة الدفعة كاملة (store.restoreArchived) خلال UNDO_DAYS.
 */
import { ITEM_TABLES } from './tasks-model.js';
import { ownStatus, lifeOf } from './lifecycle-model.js';

export const FRESH_WORD = 'ابدأ من جديد';
export const FRESH_PREFIX = 'fresh-';
export const UNDO_DAYS = 30;

const S = (v) => String(v ?? '');
const live = (r) => !!r && !r.deleted_at && ownStatus(r) !== 'archived';

/* الحي بالحالة الفعلية (الموروثة): ما أُخفي لأن أباه مؤرشف يبقى على دفعته الأصلية، فيعود معها */
export function freshPlan(full = {}, { tasks: mine = full.tasks } = {}) {
  const L = lifeOf(full);
  const isLive = (t) => (r) => live(r) && L.isLive(t, r);
  const concepts = (full.concepts || []).filter(c => isLive('concepts')(c) && !c.is_default_line);
  const items = Object.fromEntries(ITEM_TABLES.map(t => [t, (full[t] || []).filter(isLive(t))]));
  const iIds = new Set(ITEM_TABLES.flatMap(t => items[t].map(r => S(r.id))));
  const phases = (full.project_phases || []).filter(p => !p.deleted_at && iIds.has(S(p.item_id))).length;
  const tasks = (mine || []).filter(t => !t.done && t.link_level === 'item' && iIds.has(S(t.link_id))).length;
  const risks = (full.risks || []).filter(r => !r.deleted_at && iIds.has(S(r.item_id))).length;
  const counts = { concepts: concepts.length, products: items.products.length, initiatives: items.initiatives.length,
    projects: items.projects.length, works: iIds.size, phases, tasks, risks };
  return { concepts, items, counts, empty: !concepts.length && !iIds.size };
}

const nOf = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export function freshSummary(plan) {
  const c = plan?.counts;
  if (!c || plan.empty) return 'لا محتوى لأرشفته؛ المساحة فارغة أصلاً.';
  const main = [c.concepts && nOf(c.concepts, 'مفهوم', 'مفاهيم'), c.works && nOf(c.works, 'عمل', 'أعمال')].filter(Boolean).join(' و');
  const tail = [c.phases && nOf(c.phases, 'مرحلة', 'مراحل'), c.tasks && nOf(c.tasks, 'مهمة مفتوحة', 'مهام مفتوحة'), c.risks && nOf(c.risks, 'خطر', 'مخاطر')].filter(Boolean);
  return `سيُؤرشف ${main}${tail.length ? ` (وتُخفى معها ${tail.join(' و')})` : ''} · لا يُحذف شيء.`;
}

/* العمليات: جدول ← معرّفات، بترتيب ثابت */
export function freshOps(plan) {
  const out = [];
  if (plan?.concepts?.length) out.push({ table: 'concepts', ids: plan.concepts.map(r => r.id) });
  for (const t of ITEM_TABLES) if (plan?.items?.[t]?.length) out.push({ table: t, ids: plan.items[t].map(r => r.id) });
  return out;
}

export const confirmFresh = (s) => String(s ?? '').trim().replace(/\s+/g, ' ') === FRESH_WORD;

/* معرّف الدفعة: fresh-<اليوم>، وإن تكرر في اليوم نفسه يُلحق رقم */
export function freshBatchId(full = {}, today) {
  const used = new Set(freshBatches(full, today).map(b => b.batch));
  let id = FRESH_PREFIX + today, n = 2;
  while (used.has(id)) id = `${FRESH_PREFIX}${today}-${n++}`;
  return id;
}

const dayNum = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
/* الدفعات الباقية في الأرشيف: الأحدث أولاً، بعددها وأيام التراجع الباقية */
export function freshBatches(full = {}, today) {
  const by = new Map();
  for (const t of ['concepts', ...ITEM_TABLES]) for (const r of full[t] || []) {
    const b = r.archived_batch;
    if (!b || !String(b).startsWith(FRESH_PREFIX) || r.deleted_at || ownStatus(r) !== 'archived') continue;
    const e = by.get(b) || { batch: b, date: String(r.archived_at || b.slice(FRESH_PREFIX.length)).slice(0, 10), n: 0 };
    e.n++; by.set(b, e);
  }
  return [...by.values()].map(e => ({ ...e, daysLeft: Math.max(0, UNDO_DAYS - (dayNum(today) - dayNum(e.date))) }))
    .sort((a, b) => b.batch.localeCompare(a.batch));
}
