/**
 * tags-model.js (C3 «الإضافة والتصنيف»: الوسوم الحرة)
 * وسوم حرة يضيفها أي محرر على الأعمال (wb_items.tags، ترحيل v6_113)، منفصلة عن الوسوم البنيوية
 * (الخط والبراند والمحفظة) وتُعرض بلون محايد. نموذج نقي بلا DOM.
 *  • normTag: صيغة العرض (قص الأطراف، ضغط المسافات، حذف الفواصل المحجوزة : | , # في الرابط والمفتاح).
 *  • tagKey: مفتاح المطابقة (يوحّد الهمزة والألف والتاء المربوطة والياء ويحذف التشكيل والتطويل)،
 *    فـ«إدارة» و«اداره» وسم واحد، وتبقى صيغة العرض الأولى كما كُتبت.
 *  • tagStats: الوسوم المستعملة بعددها؛ العدد = الأعمال المعدودة (countedWork) كقائمة الدرج نفسها.
 *  • suggestTags: إكمال تلقائي من المستعمل.
 *  • retagPlan: خطة إعادة التسمية أو الدمج (قبل/بعد لكل عمل) للمعاينة والتراجع.
 */
import { countedWork } from './health-model.js';
import { liveWork } from './visible-works.js';

const S = (v) => (v == null ? '' : String(v));
export const TAG_MAX = 40;
/* مفعّلة بعد ترحيل v6_113 (features.tags)؛ واجهة المتجر العامة مجمّدة فلا getter عليه */
export const tagsOn = (store) => !!store?.full?.features?.tags;
export const WORK_TABLES = ['initiatives', 'projects'];

/* صيغة العرض: '' إن لم يبق شيء */
export function normTag(v) {
  return S(v).replace(/[:|,#،]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TAG_MAX).trim();
}

/* مفتاح المطابقة */
export function tagKey(v) {
  return normTag(v).toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')   /* التشكيل والتطويل */
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
}
export const sameTag = (a, b) => !!tagKey(a) && tagKey(a) === tagKey(b);

/* قائمة وسوم منظّفة بلا تكرار (بالمفتاح)، بترتيبها */
export function cleanTags(list) {
  const out = [], seen = new Set();
  for (const t of Array.isArray(list) ? list : []) {
    const d = normTag(t), k = tagKey(d);
    if (!k || seen.has(k)) continue;
    seen.add(k); out.push(d);
  }
  return out;
}
export const tagsOf = (row) => cleanTags(row?.tags);
export const hasTag = (row, tag) => tagsOf(row).some(t => sameTag(t, tag));
export const withTag = (list, tag) => cleanTags([...(list || []), tag]);
export const withoutTag = (list, tag) => cleanTags(list).filter(t => !sameTag(t, tag));

const liveWorks = (full) => WORK_TABLES.flatMap(table => (full?.[table] || []).filter(liveWork).map(raw => ({ table, raw })));

/**
 * tagStats(full) → [{ tag, key, count, used }]
 *   tag: صيغة العرض الأكثر استعمالاً (فالأسبق ظهوراً)، count: الأعمال المعدودة (كالدرج)، used: كل الأعمال الحية.
 *   الترتيب: العدد تنازلياً ثم الاسم.
 */
export function tagStats(full = {}) {
  const m = new Map();
  for (const { raw } of liveWorks(full)) {
    for (const t of tagsOf(raw)) {
      const k = tagKey(t);
      const e = m.get(k) || { key: k, forms: new Map(), count: 0, used: 0 };
      e.forms.set(t, (e.forms.get(t) || 0) + 1);
      e.used += 1;
      if (countedWork(raw)) e.count += 1;
      m.set(k, e);
    }
  }
  return [...m.values()].map(e => {
    let tag = '', best = -1;
    for (const [f, n] of e.forms) if (n > best) { tag = f; best = n; }
    return { tag, key: e.key, count: e.count, used: e.used };
  }).sort((a, b) => b.count - a.count || b.used - a.used || a.tag.localeCompare(b.tag, 'ar'));
}

/* صيغة العرض المعتمدة لوسم (من المستعمل إن وُجد) */
export function canonicalTag(full, tag) {
  const k = tagKey(tag);
  return tagStats(full).find(s => s.key === k)?.tag || normTag(tag);
}

/* اقتراحات الإكمال: ما يبدأ بالمكتوب أولاً ثم ما يحتويه، بلا الموجود */
export function suggestTags(stats = [], q = '', { exclude = [], limit = 8 } = {}) {
  const k = tagKey(q);
  const ex = new Set((exclude || []).map(tagKey));
  const pool = (stats || []).filter(s => !ex.has(s.key));
  if (!k) return pool.slice(0, limit).map(s => s.tag);
  const starts = pool.filter(s => s.key.startsWith(k));
  const inner = pool.filter(s => !s.key.startsWith(k) && s.key.includes(k));
  return [...starts, ...inner].slice(0, limit).map(s => s.tag);
}

/* الأعمال المعدودة بوسم (صفوف الدرج: المشاريع أولاً ثم المبادرات، بالاسم) */
export function worksWithTag(full = {}, tag = '') {
  const k = tagKey(tag);
  if (!k) return [];
  const by = (a, b) => S(a.raw.name).localeCompare(S(b.raw.name), 'ar');
  const pick = (table) => (full?.[table] || []).filter(liveWork).filter(countedWork)
    .filter(r => tagsOf(r).some(t => tagKey(t) === k))
    .map(raw => ({ kind: 'work', table, raw, id: S(raw.id) })).sort(by);
  return [...pick('projects'), ...pick('initiatives')];
}

/* مرشّح الرابط (tg=a,b): العمل يحمل كل الوسوم المطلوبة */
export function parseTagFilter(v) { return cleanTags(S(v).split(',')); }
export const tagFilterValue = (tags) => cleanTags(tags).join(',');
export function matchesTags(row, tags) {
  const want = cleanTags(tags).map(tagKey);
  if (!want.length) return true;
  const have = new Set(tagsOf(row).map(tagKey));
  return want.every(k => have.has(k));
}

/**
 * retagPlan(full, from, to) — إعادة التسمية (from وسم واحد) أو الدمج (from قائمة) إلى to.
 * يعيد { to, from:[…], changes:[{ table, id, name, before, after }], error } ؛ يشمل كل الأعمال الحية
 * (المغلقة والمنجزة أيضاً) فلا يبقى الاسم القديم في أي مكان.
 */
export function retagPlan(full = {}, from, to) {
  const froms = cleanTags(Array.isArray(from) ? from : [from]);
  const target = normTag(to);
  if (!froms.length) return { to: target, from: [], changes: [], error: 'اختر وسماً' };
  if (!target) return { to: target, from: froms, changes: [], error: 'اكتب الاسم الجديد' };
  const keys = new Set(froms.map(tagKey));
  if (froms.length === 1 && froms[0] === target) return { to: target, from: froms, changes: [], error: 'الاسم لم يتغير' };
  const changes = [];
  for (const { table, raw } of liveWorks(full)) {
    const before = tagsOf(raw);
    if (!before.some(t => keys.has(tagKey(t)))) continue;
    const after = cleanTags(before.map(t => (keys.has(tagKey(t)) ? target : t)));
    changes.push({ table, id: S(raw.id), name: S(raw.name), before: Array.isArray(raw.tags) ? [...raw.tags] : [], after });
  }
  return { to: target, from: froms, changes, error: changes.length ? '' : 'لا أعمال تحمل هذا الوسم' };
}
