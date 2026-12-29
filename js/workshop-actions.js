/**
 * workshop-actions.js (W1) · أفعال «ورشة العمل الذكية» خارج Store (واجهته ثابتة: tests/store-split.test.mjs).
 * حفظ الورشة جدولاً عادياً (workshops ← wb_workshops) فيعمل دون اتصال بالطابور كبقية الكتابة.
 * الاعتماد ينشئ في المنصة ما تمثّله البطاقة، ويعيد ما أُنشئ لـ«تراجع».
 */
import { uid } from './models.js';
import { sharingOn } from './task-core.js';
import { flatWorkPlan } from './portfolio-model.js';
import { newWorkshop, patchCard, matchEntity, workshopTag } from './workshop-model.js';
import { resolveMatch } from './workshop-match-model.js';
import { addInsideOrNull, councilOrg } from './person-add.js';

const S = (v) => (v == null ? '' : String(v));
export const workshops = (store) => (store.full?.workshops || []).filter(w => !w.deleted_at);
export const workshopById = (store, id) => workshops(store).find(w => S(w.id) === S(id)) || null;
const orgName = (store, id) => S((store.full?.orgs || []).find(o => S(o.id) === S(id))?.name_ar);
export const tagOf = (store, ws) => workshopTag(ws, orgName(store, ws.org_id));
const ITEM_TABLES = ['products', 'initiatives', 'projects'];
export const findWork = (store, id) => {
  for (const t of ITEM_TABLES) { const r = (store.full?.[t] || []).find(x => S(x.id) === S(id)); if (r) return { table: t, row: r }; }
  return null;
};

export async function wsCreate(store, fields = {}) {
  if (!store.full?.features?.workshops) throw new Error('يحتاج ترحيل ورش العمل (v6_98)');
  const ws = { ...newWorkshop({ id: uid('ws'), ...fields }), ...(fields.extra || {}) };
  delete ws.extra;
  return store.actCreate('workshops', ws, `ورشة جديدة: ${ws.title}`);
}
export async function wsSave(store, ws, patch) {
  const row = await store.actUpdate('workshops', ws.id, { ...patch, updated_at: new Date().toISOString() });
  return row || { ...ws, ...patch };
}
export const wsSetCards = (store, ws, cards) => wsSave(store, ws, { cards });
/* أحدث نسخة من الورشة في المتجر: كل تعديل للبطاقات يُبنى عليها لا على نسخة مرسومة قديمة */
export const freshWs = (store, ws) => workshopById(store, ws.id) || ws;
export const wsMutate = (store, ws, fn) => { const cur = freshWs(store, ws); return wsSetCards(store, cur, fn(cur.cards || [])); };
const busy = new Set();   /* بطاقة قيد الاعتماد: نقرة مزدوجة أو فعلان متزامنان لا ينشئان سجلين */
export const wsDelete = (store, ws) => wsSave(store, ws, { deleted_at: new Date().toISOString() });

/* الملفات: التخزين عند الخادم، والنص يُقرأ في المتصفح (txt/md/vtt/srt) */
export async function wsUpload(store, ws, file) {
  store.assertOnline('other');
  if (!store.adapter?.workshopUpload) throw new Error('رفع الملفات غير متاح في هذا الوضع');
  const path = `${ws.id}/${Date.now()}-${S(file.name).replace(/[^\w.؀-ۿ-]+/g, '_').slice(-80)}`;
  await store.adapter.workshopUpload(path, file);
  return { name: S(file.name), path, size: file.size || 0, type: S(file.type) };
}
export const wsFileUrl = (store, path) => store.adapter?.workshopFileUrl ? store.adapter.workshopFileUrl(path) : null;

/* الاعتماد. opts: entities {}; works {mode:'link', itemId} | {mode:'create', table, portfolioId}; ideas = works؛
   decisions {itemId}; tasks {itemId?}؛ people (W2): المطابَق يُربط بالفرد، وإلا فرد خارجي جديد. يعيد { ws, created } */
export async function approveCard(store, ws, card, opts = {}) {
  store.assertWrite?.();
  if (busy.has(card.id)) throw new Error('الاعتماد جارٍ لهذه البطاقة');
  ws = freshWs(store, ws);
  const live = (ws.cards || []).find(c => c.id === card.id);
  if (!live) throw new Error('البطاقة لم تعد في الورشة');
  if (live.state === 'approved') throw new Error('البطاقة معتمدة سلفاً');
  card = live;
  busy.add(card.id);
  try { return await approveInner(store, ws, card, opts); } finally { busy.delete(card.id); }
}
/* W2: هدف الاعتماد للأشخاص والجهات — المطابقة المختارة (حية)، ومسحها الصريح ⇒ جديد، وإلا مطابقة الاسم (منع التكرار) */
export function matchedTarget(card, rows, kind) {
  const r = resolveMatch(card, rows, kind);
  if (r.cleared) return null;
  return r.row || matchEntity(rows.filter(x => x.status !== 'archived'), card.title);
}
async function approveInner(store, ws, card, opts) {
  const tag = tagOf(store, ws);
  /* ورشة من اجتماع MI فيها نصه، وما تنشئه يقرؤه غير المالك: لا ملاحظة ولا اقتباس ولا عنوان اجتماع. الأصل في البطاقة وworkshop_id */
  const isMi = !!ws.mi_meeting_id, notes = isMi ? {} : { notes: [card.note, tag].filter(Boolean).join('\n') };
  const created = [];
  let result = null;
  if (card.col === 'people') {
    /* personId (v6_116): من اختاره المالك جواباً عن الاسم. personNew: أُنشئ الآن في العملية نفسها */
    const m = opts.personId != null ? (store.full?.individuals || []).find(p => S(p.id) === S(opts.personId) && !p.deleted_at) : matchedTarget(card, store.full?.individuals || [], 'individual');
    if (opts.personId != null && !m) throw new Error('اختر فرداً من الموارد');
    if (m) result = { table: 'individuals', id: S(m.id), ...(opts.personNew ? {} : { linked: true }) };
    else {
      const rec = { id: uid('ind'), name_ar: card.title, ...notes,
        ...(store.full?.features?.resources ? { affiliation: 'external', affiliation_at: new Date().toISOString() } : {}) };
      const row = await addInsideOrNull(store, ws.org_id || councilOrg(store.full, ws.council_id), rec) || await store.actCreate('individuals', rec, 'فرد من ورشة');
      if (!row) throw new Error('لم يُنشأ الفرد');
      result = { table: 'individuals', id: S(row.id) }; created.push({ table: 'individuals', id: S(row.id) });
    }
  } else if (card.col === 'entities') {
    const hit = matchedTarget(card, store.full?.entities || [], 'entity');
    if (hit) result = { table: 'entities', id: S(hit.id), linked: true };
    else {
      const row = await store.actCreate('entities', { id: uid('ent'), name_ar: card.title, ...notes }, 'جهة من ورشة');
      if (!row) throw new Error('لم تُنشأ الجهة');
      result = { table: 'entities', id: S(row.id) }; created.push({ table: 'entities', id: S(row.id) });
    }
  } else if (card.col === 'works' || card.col === 'ideas') {
    if (opts.mode === 'link') {
      const w = findWork(store, opts.itemId);
      if (!w) throw new Error('اختر العمل');
      result = { table: w.table, id: S(w.row.id), linked: true };
    } else {
      const table = ['initiatives', 'projects'].includes(opts.table) ? opts.table : 'initiatives';
      const pf = (store.full?.portfolios || []).find(p => S(p.id) === S(opts.portfolioId) && !p.deleted_at);
      if (!pf) throw new Error('اختر المحفظة');
      const fp = flatWorkPlan(store.full, { portfolioId: pf.id, councilId: pf.council_id || null }, () => uid('cn'));
      if (fp.createLine) { await store.actCreate('concepts', fp.createLine, 'خط افتراضي للمحفظة'); created.push({ table: 'concepts', id: fp.createLine.id }); }
      const id = uid('itm');
      const desc = isMi ? '' : [card.note || card.quote, `📍 وُلد في ${tag}`].filter(Boolean).join('\n\n');
      const row = await store.actCreate(table, { id, name: card.title, description: desc, is_active: true, ...fp.patch,
        ...(store.full?.features?.workshopOrigin ? { workshop_id: S(ws.id) } : {}) }, 'عمل من ورشة');
      if (!row) throw new Error('لم يُنشأ العمل');
      result = { table, id }; created.push({ table, id });
    }
  } else if (card.col === 'decisions') {
    const w = findWork(store, opts.itemId);
    if (!w) throw new Error('اختر العمل الذي يُسجَّل عليه القرار');
    if (!store.decisionsEnabled) throw new Error('سجل القرارات غير مفعّل');
    const dec = await store.recordDecision(w.table, w.row, { outcome: card.title.slice(0, 500), action: null, owner: null, due: null });
    result = { table: 'decisions', id: S(dec.id), itemId: S(w.row.id) };
  } else if (card.col === 'tasks') {
    if (!store.tasksEnabled) throw new Error('المهام غير مفعّلة');
    const w = opts.itemId ? findWork(store, opts.itemId) : null;
    const t = await store.taskCreate({ title: card.title, link_level: w ? 'item' : null, link_id: w ? S(w.row.id) : null, confidence: 'confirmed',
      due_date: card.due || null, assignee: card.owner || null, source: sharingOn(store.full) ? 'workshop' : 'manual' /* قيد القاعدة قبل v6_115؛ الأصل في السجل */, ...(opts.share || {}), is_new: true, history: [{ text: tag, workshop: S(ws.id) }] });
    if (!t) throw new Error('لم تُنشأ المهمة');
    result = { table: 'tasks', id: S(t.id) }; created.push({ table: 'tasks', id: S(t.id) });
  }
  try {
    const next = await wsMutate(store, ws, (cards) => patchCard(cards, card.id, { state: 'approved', result }));
    return { ws: next, created };
  } catch (e) {
    await undoCreated(store, created).catch(() => {});
    /* القرار لا يُحذف من السجل: أعلِن ذلك كي لا يُعاد اعتماده فيتكرر */
    if (card.col === 'decisions') throw new Error(`سُجّل القرار في السجل، لكن تعذّر تعليم البطاقة معتمدة (${e?.message || e}). لا تعتمدها ثانية.`);
    throw e;
  }
}
export async function undoCreated(store, created = []) {
  for (const c of [...created].reverse()) {
    if (c.table === 'tasks') await store.taskRemove(c.id);
    else if (c.table === 'concepts') {
      /* الخط الافتراضي المُنشأ: لا يُحذف إن صار أباً لعمل آخر (اعتماد لاحق في المحفظة نفسها) */
      const kids = ITEM_TABLES.some(t => (store.full?.[t] || []).some(x => !x.deleted_at && x.is_active !== false && S(x.parent_id) === S(c.id)));
      if (!kids) await store.actRemove(c.table, c.id);
    } else await store.actRemove(c.table, c.id);
  }
}
/* «تراجع» الاعتماد: يُحذف ما أُنشئ (لا القرار: السجل لا يُحذف منه) وتعود البطاقة مقترحة */
export async function unapproveCard(store, ws, card, created = []) {
  await undoCreated(store, created);
  return wsMutate(store, ws, (cards) => patchCard(cards, card.id, { state: 'proposed', result: null }));
}
