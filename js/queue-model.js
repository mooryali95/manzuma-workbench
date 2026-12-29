/**
 * queue-model.js (L6 «التشغيل»: «الطابور»)
 * «يحتاج قرارك» كاملاً بلا حد: الصفوف نفسها من buildCockpit(...).needs.all (مصدر واحد)، فعدد الطابور
 * بلا فلاتر = «ينتظر قراري» في «نظرة». فوقها: الفلاتر (النوع، المجلس، البحث)، والقابل للتحديد، وخطة الفعل
 * الجماعي ومعاينتها («سيُنشأ 3 مهام…»)، وخطة «تراجع» واحدة تعيد الدفعة كلها.
 * نموذج نقي: لا DOM ولا متجر؛ التنفيذ في views/queue.js. بلا مبالغ مالية.
 */
import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { NEED_TYPES } from './cockpit-model.js';
import { reqsOf, reqTaskTitle } from './reqs-model.js';
import { completionTaskRec, openCompletionTask } from './seats-model.js';
import { count } from './ar.js';
import { normalizeAr } from './tasks-match.js';

const S = (v) => (v == null ? '' : String(v));
const nameOf = (r) => r?.name_ar || r?.name || '';

/* الأنواع بترتيب «يحتاج قرارك» */
export const QUEUE_KINDS = Object.keys(NEED_TYPES).sort((a, b) => NEED_TYPES[a].rank - NEED_TYPES[b].rank);
export const isQueueKind = (k) => QUEUE_KINDS.includes(S(k));

/* الأفعال الجماعية الآمنة وحدها (لها «تراجع» كامل). المتأخر والمعلم والاعتماد: فعل فردي بصفحته */
/* صيغ العدد من ar.js (واحد · اثنان · 3–10 · 11+) */
const TASKS = ['مهمة', 'مهمتان', 'مهام', 'مهمة'];
const MEETINGS = ['اجتماع', 'اجتماعان', 'اجتماعات', 'اجتماعاً'];
const WORKS = ['عمل', 'عملان', 'أعمال', 'عملاً'];
export const BULK = {
  reqs:  { verb: 'أسند', head: (n) => `سيُنشأ للمتطلبات: ${count(n, TASKS)} إسناد` },
  seats: { verb: 'اطلب الإكمال', head: (n) => `سيُنشأ «أكمل المقاعد»: ${count(n, TASKS)}` },
  task:  { verb: 'أنجز', head: (n) => `سيُنجز: ${count(n, TASKS)}` },
  mi:    { verb: 'تجاهل', head: (n) => `سيُتجاهل من MI: ${count(n, MEETINGS)}` },
  /* D1: إغلاق رسمي هنا فقط (closed_at)، بلا كتابة في المخطِّط؛ «تراجع» يمسح حقول الإغلاق */
  close_formal: { verb: 'أغلق', head: (n) => `سيُغلق رسمياً: ${count(n, WORKS)} (هنا فقط، لا كتابة في المخطِّط)` }
};
export const hasBulk = (type) => Object.prototype.hasOwnProperty.call(BULK, S(type));

/* الفلاتر من الرابط: qk (الأنواع، مفصولة بفواصل) وqq (البحث). المجلس f_c عبر parseScoped، والكيان شريط المستوى */
export function parseQueue(params = {}) {
  const k = S(params.qk).split(',').filter(isQueueKind);
  return { k: [...new Set(k)], q: S(params.qq).trim() };
}
export function serializeQueue({ k = [], q = '' } = {}) {
  const out = {};
  const ks = (k || []).filter(isQueueKind);
  if (ks.length) out.qk = ks.join(',');
  if (S(q).trim()) out.qq = S(q).trim();
  return out;
}

/* السياق: «الكيان › المجلس» (أو «الكيان › N مجالس»)؛ بلا مجلس ← '' */
export function contextOf(full = {}, cids = []) {
  const cs = (cids || []).map(id => (full.councils || []).find(c => S(c.id) === S(id))).filter(Boolean);
  if (!cs.length) return '';
  const orgName = (c) => nameOf((full.orgs || []).find(o => S(o.id) === S(c.org_id)));
  const orgs = [...new Set(cs.map(orgName).filter(Boolean))];
  const org = orgs.length === 1 ? orgs[0] : orgs.length > 1 ? count(orgs.length, 'org') : '';
  const council = cs.length === 1 ? fixCouncilName(nameOf(cs[0])) : count(cs.length, 'council');
  return [org, council].filter(Boolean).join(' › ');
}

/* تصفية الصفوف: kinds (فارغ = الكل)، councils (مصفوفة معرّفات؛ فارغة = الكل)، q (نص) */
export function filterRows(rows = [], { k = [], c = [], q = '' } = {}, full = {}) {
  const kinds = new Set((k || []).map(S)), cs = new Set((c || []).map(S));
  const nq = normalizeAr(S(q).trim());
  return rows.filter(r => {
    if (kinds.size && !kinds.has(S(r.type))) return false;
    if (cs.size && !(r.cids || []).some(id => cs.has(S(id)))) return false;
    if (nq && !normalizeAr([r.title, r.sub, r.label, contextOf(full, r.cids)].join(' ')).includes(nq)) return false;
    return true;
  });
}

/* عدّ كل نوع في الصفوف (لشارات الفلتر) */
export function kindCounts(rows = []) {
  const out = Object.fromEntries(QUEUE_KINDS.map(k => [k, 0]));
  for (const r of rows) if (out[r.type] != null) out[r.type]++;
  return out;
}

/* قابل للتحديد؟ ما يُتابَع فقط لا يُحدَّد، ولا ما بلا فعل جماعي، ثم صلاحية كل صف:
   can: { tasks (المهام مفعّلة)، writeIn(cid) (الكتابة في مجلس الصف نفسه، كـmay(cid) في القمرة)، mi (المالك ومحوّل MI) } */
export function isSelectable(row, can = {}) {
  if (!row || row.follow || !hasBulk(row.type)) return false;
  if (row.type === 'task') return !!can.tasks && !!row.ref;
  if (row.type === 'reqs' || row.type === 'seats') {
    const w = typeof can.writeIn === 'function' ? can.writeIn : () => false;
    return !!can.tasks && (row.cids || []).length > 0 && row.cids.every(cid => !!w(S(cid)));
  }
  if (row.type === 'mi') return !!can.mi && (row.ids || []).length > 0;
  if (row.type === 'close_formal') return !!can.close && !!row.ref;   /* D1: المالك والمحرر (canCloseWork في row.follow) */
  return false;
}

/**
 * bulkPlan(full, rows, opts) → { ops, items, summary, counts, empty }
 *  ops: [{ op:'reqTask', councilId, reqId, task }, { op:'seatTask', councilId, task }, { op:'taskDone', id, title },
 *        { op:'miIgnore', id, title }]
 *  items: للمعاينة [{ head, plus:[نص] }] ؛ opts: { today, miRows }
 *  لا تكرار: متطلب بمهمة مفتوحة، أو مجلس بمهمة «أكمل المقاعد» مفتوحة، لا يُنشأ له جديد.
 */
export function bulkPlan(full = {}, rows = [], { today = '', miRows = [], closeAt = '', closeBy = '' } = {}) {
  const ops = [];
  const councils = new Map((full.councils || []).map(c => [S(c.id), c]));
  const openTasks = (full.tasks || []).filter(t => !t.deleted_at && !t.done);
  const seenReq = new Set(), seenSeat = new Set(), seenTask = new Set(), seenMi = new Set(), seenClose = new Set();
  for (const r of rows) {
    if (r.type === 'reqs') {
      for (const cid of r.cids || []) {
        const c = councils.get(S(cid));
        if (!c) continue;
        for (const q of reqsOf(full, c, today)) {
          if (S(q.title).trim() !== S(r.ref ?? r.title).trim() || q.status === 'done' || q.status === 'na' || q.taskOpen) continue;
          if (seenReq.has(S(q.id))) continue;
          seenReq.add(S(q.id));
          ops.push({ op: 'reqTask', councilId: S(c.id), reqId: S(q.id), title: `${q.title} · ${fixCouncilName(nameOf(c))}`,
            task: { title: reqTaskTitle(c, q), link_level: 'council', link_id: S(c.id), due_date: q.row?.due_on || null } });
        }
      }
    } else if (r.type === 'seats') {
      for (const cid of r.cids || []) {
        const c = councils.get(S(cid));
        if (!c || seenSeat.has(S(cid))) continue;
        seenSeat.add(S(cid));
        if (openCompletionTask(full, c)) continue;   /* المحمول نفسه في صفحة المقاعد وrequestCompletion */
        ops.push({ op: 'seatTask', councilId: S(c.id), title: fixCouncilName(nameOf(c)), task: completionTaskRec(full, c) });
      }
    } else if (r.type === 'task') {
      if (!r.ref || seenTask.has(S(r.ref))) continue;
      const t = openTasks.find(x => S(x.id) === S(r.ref));
      if (!t) continue;
      seenTask.add(S(r.ref));
      ops.push({ op: 'taskDone', id: S(t.id), title: S(t.title) });
    } else if (r.type === 'mi') {
      /* المعرّفات المعدودة في الصف عند الرسم وحدها (لا كل «جديد» لحظة النقر)، وما تغيّرت حاله منذئذٍ يُسقط */
      const byId = new Map((miRows || []).map(m => [S(m.id), m]));
      for (const id of r.ids || []) {
        const m = byId.get(S(id));
        if (seenMi.has(S(id)) || (m && (m.deleted_at || (m.state || 'new') !== 'new'))) continue;
        seenMi.add(S(id));
        ops.push({ op: 'miIgnore', id: S(id), title: S(m?.title) || 'اجتماع' });
      }
    } else if (r.type === 'close_formal') {
      /* ما زال «مكتمل» بلا closed_at لحظة النقر؛ ما أُغلق منذئذٍ يُسقط */
      const tb = r.tb === 'initiatives' ? 'initiatives' : 'projects';
      const w = (full[tb] || []).find(x => S(x.id) === S(r.ref));
      if (!w || seenClose.has(S(r.ref)) || w.closed_at || S(w.status).toLowerCase() !== 'completed') continue;
      seenClose.add(S(r.ref));
      ops.push({ op: 'closeFormal', table: tb, id: S(w.id), title: nameOf(w),
        patch: { closed_at: closeAt || (today ? `${today}T12:00:00+03:00` : new Date().toISOString()), closed_by: S(closeBy).slice(0, 200) || null,
          close_note: 'إغلاق رسمي لعمل مكتمل (تنظيف السجل)', close_sync: 'local' } });
    }
  }
  const KIND_OF = { reqTask: 'reqs', seatTask: 'seats', taskDone: 'task', miIgnore: 'mi', closeFormal: 'close_formal' };
  const counts = { reqs: 0, seats: 0, task: 0, mi: 0, close_formal: 0 };
  for (const o of ops) counts[KIND_OF[o.op]]++;
  const items = Object.entries(counts).filter(([, n]) => n)
    .map(([k, n]) => ({ head: BULK[k].head(n), plus: ops.filter(o => KIND_OF[o.op] === k).map(o => o.title) }));
  const created = counts.reqs + counts.seats;
  const parts = [];
  if (created) parts.push(`سيُنشأ ${count(created, TASKS)}`);
  if (counts.task) parts.push(`يُنجز ${count(counts.task, TASKS)}`);
  if (counts.mi) parts.push(`يُتجاهل ${count(counts.mi, MEETINGS)} من MI`);
  if (counts.close_formal) parts.push(`يُغلق رسمياً ${count(counts.close_formal, WORKS)}`);
  return { ops, items, counts, empty: !ops.length, summary: parts.length ? parts.join(' و') + '…' : 'لا شيء يُطبَّق: المحدد مُسنَد أو منجز بالفعل.' };
}

/**
 * undoPlan(done) → خطوات العكس بالترتيب المعكوس (آخر ما طُبّق يُعكس أولاً).
 *  done: [{ op, taskId?, reqId?, before?, id? }] كما سجّله المنفّذ بعد كل خطوة ناجحة.
 *  الخطوات: { undo:'removeTask', id } · { undo:'restoreReq', id, before } · { undo:'taskOpen', id, before?, nextId? } · { undo:'miState', id, state:'new' }
 */
export function undoPlan(done = []) {
  const steps = [];
  for (const d of [...done].reverse()) {
    if (d.op === 'reqTask') {
      if (d.reqId && d.before) steps.push({ undo: 'restoreReq', id: S(d.reqId), before: d.before });
      if (d.taskId) steps.push({ undo: 'removeTask', id: S(d.taskId) });
    } else if (d.op === 'seatTask') { if (d.taskId) steps.push({ undo: 'removeTask', id: S(d.taskId) }); }
    else if (d.op === 'taskDone') steps.push({ undo: 'taskOpen', id: S(d.id), ...(d.before ? { before: d.before } : {}), ...(d.nextId !== undefined ? { nextId: d.nextId && S(d.nextId) } : {}) });   /* التالية للمتكررة تُحذف معه؛ وnull: لا تالية أنشأها هذا الفعل */
    else if (d.op === 'miIgnore') steps.push({ undo: 'miState', id: S(d.id), state: 'new' });
    else if (d.op === 'closeFormal') steps.push({ undo: 'reopen', table: d.table, id: S(d.id) });
  }
  return steps;
}
