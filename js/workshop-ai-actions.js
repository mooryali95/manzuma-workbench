/**
 * workshop-ai-actions.js (W2) · «✨ حلّل»: التحليل التلقائي للورشة خارج Store (واجهته ثابتة).
 * الفحص (probe) يحدد ظهور الزر؛ التحليل بالزر وحده ← بطاقات مقترحة origin 'ai' بدفعة ai_batch؛ «تراجع» يزيل مقترحات آخر دفعة.
 */
import { uid } from './models.js';
import { aiBoardCards, lastBatch, undoBatch } from './workshop-match-model.js';
import { patchCard } from './workshop-model.js';
import { freshWs, wsMutate } from './workshop-actions.js';

const S = (v) => (v == null ? '' : String(v));
let probe = null;   /* جواب ناجح فقط يُحفظ (لا فشل ولا دون اتصال)؛ يُعاد بـ resetAiProbe عند تغيّر الدخول */
export const resetAiProbe = () => { probe = null; };
export async function aiProbe(store) {
  if (!store.adapter?.workshopAnalyze) return false;
  if (probe !== null) return probe;
  if (store.online === false) return false;
  try {
    const r = await store.adapter.workshopAnalyze({ probe: true });
    if (r?.ok === false || r?.failed) return false;
    probe = !!r?.enabled;
    return probe;
  } catch { return false; }
}

const live = (rows) => (rows || []).filter(r => !r.deleted_at && r.status !== 'archived');
export { NO_MATCH } from './workshop-match-model.js';
export function matchSources(full = {}) {
  return { entities: live(full.entities), individuals: live(full.individuals),
    works: ['projects', 'initiatives', 'products'].flatMap(t => live(full[t]).filter(r => r.is_active !== false).map(r => ({ id: r.id, name: r.name || r.name_ar }))) };
}

/* يحلّل ويُنزل البطاقات ← { ws, added, batch } */
export async function aiAnalyze(store, ws) {
  store.assertWrite?.();
  store.assertOnline('other');
  if (!store.adapter?.workshopAnalyze) throw new Error('التحليل غير متاح في هذا الوضع');
  const out = await store.adapter.workshopAnalyze({ workshop_id: S(ws.id) });
  const chunks = out?.chunks || 1, failed = out?.failed_chunks || 0;
  const batch = 'aib_' + Date.now().toString(36);
  let added = 0;
  const next = await wsMutate(store, ws, (cards) => {
    const fresh = aiBoardCards(out?.cards || [], { existing: cards, sources: matchSources(store.full), batch, makeId: () => uid('wc') });
    added = fresh.length;
    return [...cards, ...fresh];
  });
  return { ws: next, added, batch, chunks, failed };
}
export const aiLastBatch = (ws) => lastBatch(ws?.cards || []);
export async function aiUndo(store, ws, batch = aiLastBatch(freshWs(store, ws))) {
  if (!batch) return { ws, removed: 0 };
  let removed = 0;
  const next = await wsMutate(store, ws, (cards) => { const k = undoBatch(cards, batch); removed = cards.length - k.length; return k; });
  return { ws: next, removed };
}
/* تغيير المطابقة أو مسحها (match = null) */
/* بلا مطابقة صريحة: { none:true } ⇒ تُنشأ جديدة عند الاعتماد */
export const aiSetMatch = (store, ws, cardId, match) => wsMutate(store, ws, (cards) => patchCard(cards, cardId, { match: match || { none: true } }));
