/**
 * review-model.js  (v6.56)
 * «تحتاج مراجعة» في مهامي: دوال خالصة بلا DOM.
 *  - مهمة مفتوحة ثقتها منخفضة، أو لها بدائل (alts)، أو بلا ربط والتُقطت بسيري/الصورة
 *  - الترتيب: المنخفضة الثقة أولاً، ثم الأحدث أولاً
 */

const MAX_ALTS = 3;

/* مفتاح عقدة البديل بصيغة taskKey: «level:id»، ومنظومة قيمة «cmo:cmo» */
export function altKey(a) {
  if (!a || !a.level) return null;
  return a.level === 'cmo' ? 'cmo:cmo' : `${a.level}:${a.id}`;
}

/* أسباب المراجعة لمهمة واحدة (فارغة = لا تحتاج) */
export function reviewReasons(t) {
  if (!t || t.done) return [];
  const r = [];
  if (t.confidence === 'low') r.push('low');
  if (Array.isArray(t.alts) && t.alts.length) r.push('alts');
  if (!t.link_level && (t.source === 'siri' || t.source === 'photo')) r.push('unlinked');
  return r;
}

export const needsReview = (t) => reviewReasons(t).length > 0;

/* حتى ثلاثة بدائل فريدة، بلا الربط الحالي؛ has(key) اختياري لاستبعاد ما لم يعد موجوداً */
export function reviewAlts(t, has = null) {
  const cur = t?.link_level ? altKey({ level: t.link_level, id: t.link_id }) : null;
  const seen = new Set();
  const out = [];
  for (const a of Array.isArray(t?.alts) ? t.alts : []) {
    const k = altKey(a);
    if (!k || k === cur || seen.has(k) || (has && !has(k))) continue;
    seen.add(k);
    out.push({ ...a, key: k });
    if (out.length >= MAX_ALTS) break;
  }
  return out;
}

const stamp = (t) => String(t.created_at || t.captured_at || '');

export function reviewQueue(tasks) {
  return (tasks || []).filter(needsReview).sort((a, b) => {
    const la = a.confidence === 'low' ? 0 : 1, lb = b.confidence === 'low' ? 0 : 1;
    if (la !== lb) return la - lb;
    const sa = stamp(a), sb = stamp(b);
    return sa === sb ? String(b.id).localeCompare(String(a.id)) : (sa < sb ? 1 : -1);
  });
}
