/**
 * link-picker-model.js (v6.52)
 * منطق «اربط بـ» النقي: فهرسة كل مستويات الهيكل، وبحث مرتّب يتسامح مع الهمزات والتاء المربوطة،
 * وفلترة بالمستوى (تُكتب أيضاً في أول البحث: «مشروع مهر»)، وتذكّر آخر الجهات المختارة.
 */

import { LEVEL, chain, pathOf, nodeLabel } from './tasks-model.js';
import { normalizeAr } from './tasks-match.js';
import { prefs, strings } from './prefs.js';

/* مرشحات المستوى بترتيب السلسلة؛ منظومة قيمة مع المجالس */
export const LINK_LEVELS = {
  all:        { label: 'الكل', icon: '' },
  org:        { label: 'الكيان', icon: LEVEL.org.icon, kinds: ['org'] },   /* N1 */
  council:    { label: 'المجالس', icon: LEVEL.council.icon, kinds: ['cmo', 'council'] },
  portfolio:  { label: 'المحافظ', icon: LEVEL.portfolio.icon, kinds: ['portfolio'] },
  concept:    { label: 'المفاهيم', icon: LEVEL.concept.icon, kinds: ['concept'] },
  product:    { label: 'المنتجات', icon: LEVEL.product.icon, kinds: ['product'] },
  initiative: { label: 'المبادرات', icon: LEVEL.initiative.icon, kinds: ['initiative'] },
  project:    { label: 'المشاريع', icon: LEVEL.project.icon, kinds: ['project'] },
  brand:      { label: 'البراندات', icon: LEVEL.brand.icon, kinds: ['brand'] }
};
export const levelOf = (kind) => Object.keys(LINK_LEVELS).find(k => LINK_LEVELS[k].kinds?.includes(kind)) || 'all';

/* كلمات المستوى في أول البحث: «مشروع …»، «مبادرات …»، «براند …» */
const LEVEL_WORDS = {
  org: ['كيان', 'كيانات', 'الكيان', 'الكيانات'],
  council: ['مجلس', 'مجالس', 'المجلس', 'المجالس'],
  portfolio: ['محفظه', 'محافظ', 'المحفظه', 'المحافظ'],
  concept: ['مفهوم', 'مفاهيم', 'المفهوم', 'المفاهيم'],
  product: ['منتج', 'منتجات', 'المنتج', 'المنتجات'],
  initiative: ['مبادره', 'مبادرات', 'المبادره', 'المبادرات'],
  project: ['مشروع', 'مشاريع', 'المشروع', 'المشاريع'],
  brand: ['براند', 'براندات', 'البراند', 'البراندات']
};

/** يفصل كلمة المستوى عن بقية البحث: «مشروع مهر» ← { level:'project', text:'مهر' } */
export function parseLinkQuery(q) {
  const words = normalizeAr(q).split(' ').filter(Boolean);
  if (!words.length) return { level: null, text: '' };
  const lv = Object.keys(LEVEL_WORDS).find(k => LEVEL_WORDS[k].includes(words[0]));
  /* «مجلس مهر» اسم مجلس كذلك: كلمة المستوى تُبقى في النص لتُطابق الاسم أيضاً */
  return lv ? { level: lv, text: words.slice(1).join(' '), word: words[0] } : { level: null, text: words.join(' ') };
}

/** فهرس البحث: لكل عقدة اسمها ومسارها بصيغة موحّدة */
export function linkIndex(H) {
  return H.list.map(n => {
    const path = n.level === 'brand' ? [n] : pathOf(H.nodes, n.key);
    const name = normalizeAr(n.name);
    return {
      key: n.key, node: n, level: levelOf(n.kind), depth: n.depth || 0,
      name, aliases: (n.aliases || []).map(normalizeAr),
      trail: path.slice(0, -1).map(x => nodeLabel(x)),
      hay: normalizeAr([...path.map(x => x.name), ...(n.aliases || []), LEVEL[n.kind]?.label || ''].join(' '))
    };
  });
}

/* درجة كلمة واحدة: الاسم أولاً، ثم بداية كلمة فيه، ثم أي موضع، ثم المسار */
function wordScore(e, w) {
  const names = [e.name, ...e.aliases];
  if (names.some(x => x === w)) return 100;
  if (names.some(x => x.startsWith(w))) return 70;
  if (names.some(x => x.split(' ').some(p => p.startsWith(w) || p.replace(/^ال/, '').startsWith(w)))) return 50;   /* «ميسر» ← «الميسّر» */
  if (names.some(x => x.includes(w))) return 30;
  if (e.hay.includes(w)) return 8;
  return -1;
}

/**
 * يبحث ويرتّب. opts: { level: مفتاح LINK_LEVELS، recent: [key], counts: Map(key → عدد), limit }
 * يعيد [{ ...entry, score }]؛ بلا نص: الأحدث استخداماً ثم الأكثر مهاماً ثم الأبجدية.
 */
export function searchLinks(index, q, { level = 'all', recent = [], counts = null, limit = 80 } = {}) {
  const pq = parseLinkQuery(q);
  const lv = pq.level && level === 'all' ? pq.level : level;
  const kinds = LINK_LEVELS[lv]?.kinds;
  const words = pq.text.split(' ').filter(Boolean);
  const rIdx = new Map(recent.map((k, i) => [k, i]));
  const out = [];
  for (const e of index) {
    if (kinds && !kinds.includes(e.node.kind)) continue;
    let score = 0;
    if (words.length) {
      for (const w of words) { const s = wordScore(e, w); if (s < 0) { score = -1; break; } score += s; }
      if (score < 0) continue;
    }
    if (rIdx.has(e.key)) score += 12 - Math.min(rIdx.get(e.key), 10);
    score += Math.min(counts?.get(e.key) || 0, 6) * (words.length ? 0.5 : 1);
    out.push({ ...e, score });
  }
  out.sort((a, b) => b.score - a.score || a.depth - b.depth || a.node.name.localeCompare(b.node.name, 'ar'));
  return out.slice(0, limit);
}

/** عدد المهام المفتوحة المربوطة مباشرة بكل جهة */
export function openCounts(tasks, keyOf) {
  const m = new Map();
  for (const t of tasks || []) {
    if (t.done) continue;
    const k = keyOf(t);
    if (k) m.set(k, (m.get(k) || 0) + 1);
  }
  return m;
}

/** المفاتيح التي تُفتح في الشجرة كي تظهر الجهة الحالية في مكانها */
export function openPathKeys(H, key) {
  return key ? chain(H.nodes, key).slice(0, -1).map(n => n.key) : [];
}

/** الكلمات المطابقة للتظليل: مواضع [from, to) في الاسم الأصلي */
export function markRanges(name, q) {
  const words = parseLinkQuery(q).text.split(' ').filter(w => w.length > 0);
  if (!words.length) return [];
  /* خريطة من الموضع الموحّد إلى الأصلي: الحروف المحذوفة (التشكيل) تُتخطّى */
  const src = String(name || '');
  const map = [];
  let norm = '';
  for (let i = 0; i < src.length; i++) {
    const c = normalizeAr(src[i] === ' ' ? 'x' : src[i]);
    if (src[i] === ' ') { norm += ' '; map.push(i); continue; }
    for (const ch of c) { norm += ch; map.push(i); }
  }
  const ranges = [];
  for (const w of words) {
    const at = norm.indexOf(w);
    if (at >= 0) ranges.push([map[at], map[at + w.length - 1] + 1]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  return ranges.reduce((acc, r) => { const l = acc[acc.length - 1]; l && r[0] <= l[1] ? l[1] = Math.max(l[1], r[1]) : acc.push(r); return acc; }, []);
}

/* ─── آخر الجهات المختارة (على هذا الجهاز) ─── */
const RKEY = 'tk_recent_links';
export function recentLinks() {
  return prefs.getJSON(RKEY, [], strings);
}
export function rememberLink(key) {
  if (!key) return;
  prefs.setJSON(RKEY, [key, ...recentLinks().filter(k => k !== key)].slice(0, 12));   /* التخزين المحلي اختياري */
}
