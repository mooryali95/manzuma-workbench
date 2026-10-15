/**
 * plan-ops.js (v6.41) · تعديل خطة المخطِّط من اللوحة — دوال نقية
 *
 * اللوحة لا ترسل الخطة كاملة، بل **عمليات**: «غيّر مدة البند t7 من 5 إلى 8»،
 * «أضف بنداً بعد t3»، «احذف t9». فتُطبَّق على أحدث نسخة في المخطِّط لحظة الحفظ،
 * ولا يُمحى ما كتبه غيرنا في بنود أو حقول لم نلمسها.
 *
 * وكل تغيير حقل يحمل القيمة التي رآها المستخدم (`from`). إن وجدنا في المخطِّط
 * قيمة أخرى فقد غيّرها غيرنا بيننا: هذا تعارض، ولا يُكتب شيء، ويُعرض على
 * المستخدم ليقرّر. ما غيّره الطرفان إلى القيمة نفسها ليس تعارضاً.
 *
 * السجل يُكتب بصيغة المخطِّط (activity.js)، فيظهر التعديل في لوحة
 * «ما الذي تغيّر» داخل المخطِّط باسم صاحبه.
 */
import { Engine } from './planner-engine/scheduler.js';
import { snapshotTasks, diffTasks, applyActivity, addComment, MAX_COMMENT_LEN } from './planner-engine/activity.js';
import { summarizePlan } from './planner-engine/planSummary.js';
import { pctOf } from './planner-engine/progress.js';

/* الحقول التي تُعدَّل من اللوحة ونوع كل منها */
export const EDITABLE = Object.freeze({
  name: 'text', duration: 'days', percent: 'pct', milestone: 'bool', level: 'level',
  manualStart: 'date', actualStart: 'date', actualFinish: 'date', notes: 'note', deps: 'deps'
});
export const FIELD_AR = Object.freeze({
  name: 'الاسم', duration: 'المدة', percent: 'نسبة الإنجاز', milestone: 'نوع البند', level: 'المستوى',
  manualStart: 'البداية', actualStart: 'البداية الفعلية', actualFinish: 'النهاية الفعلية',
  notes: 'الملاحظات', deps: 'السوابق'
});
const DATE_FIELDS = new Set(['manualStart', 'duration', 'deps']);   /* ممنوعة على المعلَم المقفل */
const DEP_TYPES = new Set(['FS', 'SS', 'FF', 'SF']);
export const MAX_OPS = 300;
const MAX_TASKS = 3000;

const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v));
const int = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : NaN);

/* القيمة كما تُخزَّن في المخطِّط، أو خطأ بالعربية */
export function cleanValue(field, v) {
  const kind = EDITABLE[field];
  if (!kind) return { error: `الحقل «${field}» لا يُعدَّل من اللوحة` };
  switch (kind) {
    case 'text': {
      const s = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
      return s ? { value: s } : { error: 'اسم البند لا يكون فارغاً' };
    }
    case 'note': return { value: String(v ?? '').slice(0, 5000) };
    case 'days': {
      const n = int(v);
      return n >= 0 && n <= 3650 ? { value: n } : { error: 'المدة عدد أيام بين 0 و3650' };
    }
    case 'pct': {
      const n = int(v);
      return n >= 0 && n <= 100 ? { value: n } : { error: 'نسبة الإنجاز بين 0 و100' };
    }
    case 'bool': return { value: !!v };
    case 'level': {
      const n = int(v);
      return n >= 0 && n <= 12 ? { value: n } : { error: 'مستوى غير صالح' };
    }
    case 'date':
      if (v === null || v === '' || v === undefined) return { value: null };
      return isDate(v) ? { value: v } : { error: 'تاريخ غير صالح' };
    case 'deps': {
      if (!Array.isArray(v)) return { error: 'السوابق قائمة' };
      const out = [], seen = new Set();
      for (const d of v.slice(0, 50)) {
        const id = String(d?.id ?? d ?? '');
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const type = String(d?.type || 'FS').toUpperCase();
        const lag = int(d?.lag ?? 0);
        if (!DEP_TYPES.has(type)) return { error: 'نوع تبعية غير معروف' };
        if (!(lag >= -365 && lag <= 365)) return { error: 'التأخير بين −365 و365 يوماً' };
        out.push({ id, type, lag });
      }
      return { value: out };
    }
  }
  return { error: 'حقل غير معروف' };
}

/* مقارنة بالمعنى لا بالمرجع: الغياب والافتراضي سواء */
function canon(field, v) {
  const kind = EDITABLE[field];
  if (kind === 'deps') return JSON.stringify((v || []).map(d => `${d.id}:${String(d.type || 'FS').toUpperCase()}:${Number(d.lag) || 0}`).sort());
  if (kind === 'bool') return String(!!v);
  if (kind === 'pct' || kind === 'days' || kind === 'level') return String(Number(v) || 0);
  if (kind === 'note') return String(v ?? '');
  return v === undefined || v === null || v === '' ? '' : String(v);
}
export const sameValue = (field, a, b) => canon(field, a) === canon(field, b);

/* البند وما تحته (بالمستويات) */
function blockEnd(tasks, i) {
  const lv = tasks[i].level || 0;
  let j = i + 1;
  while (j < tasks.length && (tasks[j].level || 0) > lv) j++;
  return j;
}

function nextUid(doc) {
  let mx = Number(doc.uid) || 1;
  for (const t of doc.tasks) { const m = /^t(\d+)$/.exec(String(t.id)); if (m) mx = Math.max(mx, Number(m[1]) + 1); }
  return mx;
}

/**
 * applyOps(doc, ops, { by, at }) ← { doc, changes, conflicts, errors, added, removed }
 * doc لا يُمَسّ؛ تُعاد نسخة جديدة. إن وُجد خطأ أو تعارض فلا تُكتب النسخة.
 */
export function applyOps(doc0, ops, ctx = {}) {
  const doc = structuredClone(doc0 || {});
  doc.tasks = Array.isArray(doc.tasks) ? doc.tasks.filter(Boolean) : [];
  const by = ctx.by || 'لوحة DASH';
  const at = ctx.at || Date.now();
  const errors = [], conflicts = [], added = [], removed = [];
  const refs = new Map();
  const rid = (id) => (id == null ? id : refs.get(String(id)) ?? String(id));
  const idx = (id) => doc.tasks.findIndex(t => String(t.id) === rid(id));
  const prev = snapshotTasks(doc.tasks);
  const name0 = new Map(doc.tasks.map(t => [String(t.id), t.name]));
  let uid = nextUid(doc);
  const comments = [];

  if (!Array.isArray(ops) || !ops.length) return { doc: doc0, changes: [], conflicts, errors: ['لا تعديلات'], added, removed };
  if (ops.length > MAX_OPS) return { doc: doc0, changes: [], conflicts, errors: [`التعديلات أكثر من ${MAX_OPS} في حفظ واحد`], added, removed };

  const guard = (t, field) => {
    if (t.link && t.link.planId) return 'بند مربوط بخطة أخرى، يُعدَّل من خطته';
    if (field && DATE_FIELDS.has(field) && t.milestone && t.lock && t.lock.date) return `المعلَم «${t.name}» مقفل على موعده في المخطِّط`;
    return null;
  };

  for (const op of ops) {
    const kind = op?.op;
    if (kind === 'set') {
      const i = idx(op.id);
      if (i < 0) { errors.push('بند لم يعد موجوداً في المخطِّط (حُذف هناك)'); continue; }
      const t = doc.tasks[i];
      const g = guard(t, op.field); if (g) { errors.push(g); continue; }
      const c = cleanValue(op.field, op.value);
      if (c.error) { errors.push(`${t.name}: ${c.error}`); continue; }
      let value = c.value;
      if (op.field === 'deps') value = value.map(d => ({ ...d, id: rid(d.id) }));
      if ('from' in op && !String(op.id).startsWith('new-')) {
        const from = op.field === 'deps' && Array.isArray(op.from) ? op.from.map(d => ({ ...d, id: rid(d.id) })) : op.from;
        if (!sameValue(op.field, t[op.field], from) && !sameValue(op.field, t[op.field], value)) {
          conflicts.push({ id: String(t.id), task: t.name, field: op.field, label: FIELD_AR[op.field],
            mine: value, theirs: t[op.field] ?? null });
          continue;
        }
      }
      if (op.field === 'duration' && t.milestone) continue;
      t[op.field] = value;
      if (op.field === 'milestone' && value) t.duration = 0;
      if (op.field === 'milestone' && !value && !(Number(t.duration) > 0)) t.duration = 1;
      if (op.field === 'manualStart') t.scheduleMode = value ? (t.scheduleMode || 'auto') : t.scheduleMode;
    } else if (kind === 'add') {
      if (doc.tasks.length >= MAX_TASKS) { errors.push('الخطة بلغت الحد الأعلى للبنود'); continue; }
      const nm = cleanValue('name', op.name ?? 'مهمة جديدة');
      if (nm.error) { errors.push(nm.error); continue; }
      const milestone = !!op.milestone;
      const dur = milestone ? 0 : cleanValue('duration', op.duration ?? 1).value ?? 1;
      const id = 't' + (uid++);
      if (op.ref) refs.set(String(op.ref), id);
      let at = doc.tasks.length, level = 0;
      if (op.after != null && op.after !== '') {
        const a = idx(op.after);
        if (a < 0) { errors.push('موضع الإضافة لم يعد موجوداً'); continue; }
        at = op.child ? a + 1 : blockEnd(doc.tasks, a);
        level = (doc.tasks[a].level || 0) + (op.child ? 1 : 0);
      } else if (op.first) at = 0;
      if (Number.isFinite(Number(op.level))) level = Math.max(0, Math.min(12, int(op.level)));
      doc.tasks.splice(at, 0, { id, name: nm.value, duration: dur, level, percent: 0, milestone, deps: [], resourceIds: [] });
      added.push(nm.value);
    } else if (kind === 'remove') {
      const i = idx(op.id);
      if (i < 0) continue;                              /* حُذف أصلاً */
      const g = guard(doc.tasks[i]); if (g) { errors.push(g); continue; }
      const end = blockEnd(doc.tasks, i);
      const gone = doc.tasks.splice(i, end - i);
      const ids = new Set(gone.map(t => String(t.id)));
      gone.forEach(t => removed.push(t.name));
      doc.tasks.forEach(t => { if (t.deps?.some(d => ids.has(String(d.id)))) t.deps = t.deps.filter(d => !ids.has(String(d.id))); });
    } else if (kind === 'move') {
      const i = idx(op.id);
      if (i < 0) { errors.push('بند لم يعد موجوداً في المخطِّط'); continue; }
      const g = guard(doc.tasks[i]); if (g) { errors.push(g); continue; }
      const end = blockEnd(doc.tasks, i);
      const block = doc.tasks.splice(i, end - i);
      const ids = new Set(block.map(t => String(t.id)));
      let to = 0;
      if (op.after != null && op.after !== '') {
        if (ids.has(rid(op.after))) { doc.tasks.splice(i, 0, ...block); errors.push('لا يُنقل بند تحت نفسه'); continue; }
        const a = idx(op.after);
        if (a < 0) { doc.tasks.splice(i, 0, ...block); errors.push('موضع النقل لم يعد موجوداً'); continue; }
        to = op.child ? a + 1 : blockEnd(doc.tasks, a);
      }
      if (Number.isFinite(Number(op.level))) {
        const delta = int(op.level) - (block[0].level || 0);
        block.forEach(t => { t.level = Math.max(0, (t.level || 0) + delta); });
      }
      doc.tasks.splice(to, 0, ...block);
    } else if (kind === 'comment') {
      const i = idx(op.id);
      if (i < 0) { errors.push('بند لم يعد موجوداً في المخطِّط'); continue; }
      const text = String(op.text || '').trim();
      if (!text) continue;
      comments.push({ task: doc.tasks[i], text: text.slice(0, MAX_COMMENT_LEN) });
    } else {
      errors.push('عملية غير معروفة');
    }
  }

  /* سلامة البنية بعد كل العمليات */
  doc.tasks.forEach((t, i) => {
    const lv = t.level || 0;
    const max = i === 0 ? 0 : (doc.tasks[i - 1].level || 0) + 1;
    if (lv > max) t.level = max;                         /* لا قفزة في المستويات: تُسوّى بصمت */
  });
  const isSum = (i) => !!(doc.tasks[i + 1] && (doc.tasks[i + 1].level || 0) > (doc.tasks[i].level || 0));
  const ids = new Set(doc.tasks.map(t => String(t.id)));
  const sumIds = new Set(doc.tasks.filter((_, i) => isSum(i)).map(t => String(t.id)));
  doc.tasks.forEach((t, i) => {
    if (!t.deps?.length) return;
    t.deps = t.deps.filter(d => ids.has(String(d.id)) && String(d.id) !== String(t.id));
    if (t.deps.some(d => sumIds.has(String(d.id))) || (isSum(i) && t.deps.length && touchedDeps(ops, t.id, refs)))
      errors.push(`«${t.name}»: لا تُربط السوابق بمهمة أب، فالجدولة تتجاهلها`);
  });
  if (!errors.length && Engine.detectCycles(doc.tasks.map(t => ({ id: t.id, deps: (t.deps || []).map(d => ({ ...d })) }))).length)
    errors.push('السوابق تُنشئ تبعية دائرية');

  if (errors.length || conflicts.length) return { doc: doc0, changes: [], conflicts, errors: [...new Set(errors)], added, removed };

  doc.uid = uid;
  const changes = diffTasks(prev, doc.tasks).map(c => ({ ...c, name: c.name || name0.get(String(c.taskId)) || doc.tasks.find(t => String(t.id) === String(c.taskId))?.name }));
  applyActivity(doc.tasks, changes, { at, by });
  for (const c of comments) addComment(c.task, c.text, { at, by });
  doc.updated = at;
  return { doc, changes, conflicts, errors, added, removed, comments: comments.length, refs: Object.fromEntries(refs) };
}

function touchedDeps(ops, id, refs) {
  return ops.some(o => o?.op === 'set' && o.field === 'deps' && (refs.get(String(o.id)) ?? String(o.id)) === String(id));
}

/* ملخص عربي قصير لسجل اللوحة */
export function describeChanges(r) {
  const parts = [];
  const by = new Map();
  for (const c of r.changes || []) {
    if (c.kind !== 'changed') continue;
    const k = c.name || c.taskId;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(c.label);
  }
  for (const [k, labels] of [...by].slice(0, 4)) parts.push(`«${k}»: ${[...new Set(labels)].join('، ')}`);
  if (by.size > 4) parts.push(`و${by.size - 4} بنود أخرى`);
  if (r.added?.length) parts.push(`أُضيف ${r.added.length === 1 ? `«${r.added[0]}»` : `${r.added.length} بنود`}`);
  if (r.removed?.length) parts.push(`حُذف ${r.removed.length === 1 ? `«${r.removed[0]}»` : `${r.removed.length} بنود`}`);
  if (r.comments) parts.push(r.comments === 1 ? 'تعليق' : `${r.comments} تعليقات`);
  return parts.join(' · ') || 'بلا تغيير فعلي';
}

const iso = (d) => (d ? Engine.fmtISO(d) : null);

/* الخطة كما تُعرض في محرر اللوحة: بتواريخ محرك المخطِّط نفسه */
export function viewOf(doc) {
  const tasks = (doc?.tasks || []).filter(Boolean).map(t => ({ ...t, deps: (t.deps || []).map(d => ({ ...d })) }));
  if (tasks.length) {
    const cal = doc.calendar || { weekendDays: [5, 6], holidays: [] };
    Engine.configureCalendar(cal);
    Engine.schedule(tasks, new Date(doc.projectStart || Date.now()), cal);
  }
  return tasks.map(t => ({
    id: String(t.id), name: t.name || '', level: t.level || 0, duration: Number(t.duration) || 0,
    percent: Math.round(t.isSummary ? pctOf(t) : Number(t.percent) || 0), milestone: !!t.milestone, isSummary: !!t.isSummary,
    start: iso(t._start), finish: iso(t._finish), critical: !!t._critical,
    manualStart: t.manualStart || null, actualStart: t.actualStart || null, actualFinish: t.actualFinish || null,
    notes: t.notes || '', deps: (t.deps || []).map(d => ({ id: String(d.id), type: d.type || 'FS', lag: Number(d.lag) || 0 })),
    linked: !!(t.link && t.link.planId), locked: !!(t.milestone && t.lock && t.lock.date),
    comments: (t.comments || []).length,
    last: (t.activity || []).slice(-1).map(a => ({ at: a.at, by: a.by, label: a.label }))[0] || null
  }));
}

export { summarizePlan };
