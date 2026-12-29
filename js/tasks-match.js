/**
 * tasks-match.js  (v6.10)
 * مطابقة نص الالتقاط بأسماء الهيكل — دالة نقية بلا اعتماديات.
 * نسخة مطابقة حرفياً في supabase/functions/_shared/tasks-match.js
 * (يتحقق الاختبار من تطابق الملفين). أي تعديل هنا يُنسخ هناك.
 *
 * nodes: [{ id, level, name, aliases?:[], depth }]
 *   depth: عمق العقدة في السلسلة (الأعمق أدق)
 * القاعدة: أطول اسم مطابق يفوز؛ عند التساوي بين أكثر من عقدة
 * تُختار الأعمق ويُعلَّم الربط «غير مؤكد» مع البدائل.
 */

export function normalizeAr(s) {
  return String(s || '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/[ً-ْـ]/g, '')
    .replace(/[–—-]/g, ' ').replace(/\s+/g, ' ')
    .trim().toLowerCase();
}

export function matchText(text, nodes) {
  /* «للمكتب» = لـ + المكتب: يُفك لتطابق الأسماء المعرّفة */
  const t = ' ' + normalizeAr(text).replace(/(^| )لل/g, '$1ل ال') + ' ';
  let best = 0;
  let hits = [];
  for (const n of nodes) {
    for (const raw of [n.name, ...(n.aliases || [])]) {
      const k = normalizeAr(raw);
      if (k.length < 2 || !t.includes(k)) continue;
      if (k.length > best) { best = k.length; hits = [{ n, said: raw }]; }
      else if (k.length === best && !hits.some(h => h.n.id === n.id)) hits.push({ n, said: raw });
    }
  }
  if (!hits.length) return null;
  hits.sort((a, b) => (b.n.depth || 0) - (a.n.depth || 0));
  const top = hits[0];
  return {
    level: top.n.level,
    id: top.n.id,
    said: top.said,
    confidence: hits.length > 1 ? 'low' : 'high',
    alts: hits.length > 1 ? hits.map(h => ({ level: h.n.level, id: h.n.id })) : null
  };
}

/* يحذف بادئة «يا سيري / مهمة» واسم الجهة المذكورة من عنوان المهمة */
export function cleanTitle(text, said) {
  let s = String(text || '').trim()
    .replace(/^(يا\s*)?سيري[،,\s]*/, '')
    .replace(/^مهم[هة][\s:：،,\-–]*/, '').trim();
  if (said) {
    const esc = said.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const lam = /^ال/.test(said) ? '|لل' + esc.slice(2) : '';   /* «للمكتب الأم» */
    s = s.replace(new RegExp('^(?:(?:ل|لـ|الى|إلى|في)?\\s*' + esc + lam + ')\\s*'), '');
  }
  s = s.replace(/^[\s:：،,\-–]+/, '').trim();
  return s || String(text || '').trim();
}
