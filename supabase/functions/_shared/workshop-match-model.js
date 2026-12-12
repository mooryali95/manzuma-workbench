/**
 * workshop-match-model.js (W2) · نموذج نقي لـ«التحليل التلقائي للورش» — tests/workshop-match-model.test.mjs
 * مكتفٍ بذاته (بلا استيراد) لأنه توأم في supabase/functions/_shared يستعمله workshop-analyze-core.js:
 *  - تقسيم النص الطويل قطعاً، ودمج مخرجات القطع بلا تكرار.
 *  - تنظيف بطاقات النموذج (العمود والعنوان والثقة والتاريخ).
 *  - مطابقة الأسماء بالعربية المطبَّعة مع الجهات والأفراد والأعمال ← { matchId, matchKind, score }.
 *  - منع تكرار البطاقات الجديدة مع ما في اللوحة (العمود نفسه والعنوان المطبَّع).
 */
const S = (v) => (v == null ? '' : String(v));

export const AI_COLS = ['entities', 'works', 'ideas', 'decisions', 'tasks', 'people'];
export const MAX_CHARS = 12000;          /* أقصى طول نص في الطلب الواحد إلى النموذج */
export const MIN_SCORE = 0.6;            /* أدنى درجة تُقترح بها مطابقة */

/* تطبيع عربي للمطابقة: التشكيل والتطويل، الهمزات، التاء المربوطة، الألف المقصورة، الترقيم، و«ال» في أول كل كلمة */
export function arNorm(t) {
  return S(t).toLowerCase()
    .replace(/[ً-ْـ]/g, '')
    .replace(/[إأآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/).filter(Boolean).map(w => (w.length > 3 && w.startsWith('ال') ? w.slice(2) : w)).join(' ');
}
const STOP = new Set(['شركه', 'جمعيه', 'مؤسسه', 'مشروع', 'مبادره', 'برنامج', 'منصه', 'في', 'من', 'على', 'و', 'عن', 'الى', 'الي', 'مع']);
const tokens = (n) => n.split(' ').filter(w => w.length > 1 && !STOP.has(w));

/* درجة التشابه بين اسمين 0..1: التطابق التام 1، الاحتواء بنسبة الطول، وإلا تقاطع الكلمات */
export function nameScore(a, b) {
  const x = arNorm(a), y = arNorm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  if (s.length >= 4 && (` ${l} `).includes(` ${s} `)) return Math.min(0.95, 0.6 + 0.4 * (s.length / l.length));
  const tx = tokens(x), ty = new Set(tokens(y));
  if (!tx.length || !ty.size) return 0;
  const inter = tx.filter(w => ty.has(w)).length;
  return inter ? +(0.85 * inter / Math.max(tx.length, ty.size)).toFixed(3) : 0;
}

/* مصادر المطابقة بحسب العمود */
const KIND_OF = { entities: 'entity', people: 'individual', works: 'work', ideas: 'work', decisions: 'work', tasks: 'work' };
export const matchKindOf = (col) => KIND_OF[col] || null;
const labelOf = (r) => S(r.name_ar || r.name || r.label);

/* أفضل مطابقة لبطاقة. sources: { entities, individuals, works } (المحذوف مستبعد) */
export function matchCard(card = {}, sources = {}) {
  const kind = matchKindOf(card.col);
  if (!kind) return null;
  const list = (kind === 'entity' ? sources.entities : kind === 'individual' ? sources.individuals : sources.works) || [];
  const probes = [card.title, card.entity_hint].filter(Boolean);
  let best = null;
  for (const r of live(list)) {
    const score = Math.max(...probes.map(p => Math.max(nameScore(p, r.name_ar), nameScore(p, r.name))));
    if (score >= MIN_SCORE && (!best || score > best.score)) best = { matchId: S(r.id), matchKind: kind, score: +score.toFixed(3), label: labelOf(r) };
  }
  return best;
}

export const cardKey = (c = {}) => `${c.col}|${arNorm(c.title)}`;
/* البطاقات الجديدة التي ليست في اللوحة (ولا مكررة فيما بينها) */
export function dedupeCards(fresh = [], existing = []) {
  const seen = new Set(existing.map(cardKey));
  const out = [];
  for (const c of fresh) { const k = cardKey(c); if (!arNorm(c.title) || seen.has(k)) continue; seen.add(k); out.push(c); }
  return out;
}

/* تنظيف بطاقة النموذج: عمود معروف، عنوان، ثقة 0..1، تاريخ YYYY-MM-DD */
export function cleanAiCard(r = {}) {
  const col = AI_COLS.includes(r.col) ? r.col : null;
  const title = S(r.title).replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!col || !title) return null;
  const c = Number(r.confidence);
  return { col, title, note: S(r.note).trim().slice(0, 1000), quote: S(r.quote).trim().slice(0, 1000),
    confidence: Number.isFinite(c) ? Math.max(0, Math.min(1, +c.toFixed(2))) : 0.5,
    owner: S(r.owner).trim().slice(0, 120) || null, due: /^\d{4}-\d{2}-\d{2}$/.test(S(r.due)) ? r.due : null,
    entity_hint: S(r.entity_hint).trim().slice(0, 200) || null };
}

/* دمج مخرجات القطع: تنظيف ثم إزالة المكرر بالعمود والعنوان، ويبقى الأعلى ثقة وما فيه حقول أكثر */
export function mergeChunks(chunks = []) {
  const by = new Map();
  for (const list of chunks) for (const raw of list || []) {
    const c = cleanAiCard(raw); if (!c) continue;
    const k = cardKey(c); const cur = by.get(k);
    if (!cur) { by.set(k, c); continue; }
    const hi = c.confidence > cur.confidence ? c : cur, lo = hi === c ? cur : c;
    by.set(k, { ...hi, note: hi.note || lo.note, quote: hi.quote || lo.quote, owner: hi.owner || lo.owner, due: hi.due || lo.due, entity_hint: hi.entity_hint || lo.entity_hint });
  }
  return [...by.values()];
}

/* تقسيم النص إلى قطع لا تتجاوز max، عند حدود الفقرات ثم الأسطر ثم الجمل */
export function splitText(text = '', max = MAX_CHARS) {
  const t = S(text).replace(/\r\n?/g, '\n').trim();
  if (!t) return [];
  if (t.length <= max) return [t];
  const out = []; let cur = '';
  const push = () => { if (cur.trim()) out.push(cur.trim()); cur = ''; };
  const pieces = t.split(/(\n\s*\n|\n|(?<=[.!؟?])\s+)/);
  for (const p of pieces) {
    if (!p) continue;
    if (p.length > max) { push(); for (let i = 0; i < p.length; i += max) out.push(p.slice(i, i + max)); continue; }
    if (cur.length + p.length > max) push();
    cur += p;
  }
  push();
  return out;
}

/* الوسم التلقائي «ورشة <العنوان> · <التاريخ> · <الجهة>» */
export const autoTag = (ws = {}, orgName = '') => ['ورشة ' + S(ws.title).trim(), S(ws.held_on), S(orgName)].filter(Boolean).join(' · ');

/* بطاقات اللوحة من مخرجات التحليل: مقترحة، origin 'ai'، الثقة والمطابقة والدفعة؛ بلا تكرار لما في اللوحة */
export function aiBoardCards(raw = [], { existing = [], sources = {}, batch = '', makeId = (i) => 'wc_ai_' + i } = {}) {
  const fresh = dedupeCards(mergeChunks([raw]), existing);
  const sortBase = Object.fromEntries(AI_COLS.map(k => [k, existing.filter(c => c.col === k).length]));
  return fresh.map((c, i) => {
    const m = matchCard(c, sources);
    return { id: makeId(i), col: c.col, title: c.title, note: c.note, quote: c.quote, owner: c.owner, due: c.due, state: 'proposed', result: null,
      sort: sortBase[c.col]++, origin: 'ai', confidence: c.confidence, ai_batch: batch, entity_hint: c.entity_hint,
      match: m ? { id: m.matchId, kind: m.matchKind, label: m.label, score: m.score } : null };
  });
}
/* «تراجع» آخر دفعة: تُزال بطاقاتها التي ما زالت مقترحة */
/* أحدث دفعة ما زال فيها مقترح (فيعمل التراجع على بقايا دفعة أقدم) */
export const lastBatch = (cards = []) => cards.filter(c => c.origin === 'ai' && c.ai_batch && c.state === 'proposed').map(c => c.ai_batch).sort().at(-1) || null;
/* المطابقة المخزّنة: { row } للهدف الحي، { cleared } إن مسحها المستخدم صراحة، وإلا {} (هدف محذوف أو مؤرشف = بلا مطابقة) */
export const NO_MATCH = Object.freeze({ none: true });
export function resolveMatch(card = {}, rows = [], kind) {
  if (card.match?.none) return { cleared: true };
  if (card.match?.kind !== kind) return {};
  const row = rows.find(r => S(r.id) === S(card.match.id) && !r.deleted_at && r.status !== 'archived');
  return row ? { row } : {};
}
const live = (rows) => rows.filter(r => r && !r.deleted_at && r.status !== 'archived');
export const undoBatch = (cards = [], batch) => cards.filter(c => !(c.ai_batch === batch && c.state === 'proposed'));
export const confidenceLabel = (c) => (c >= 0.8 ? 'ثقة عالية' : c >= 0.5 ? 'ثقة متوسطة' : 'ثقة منخفضة');
