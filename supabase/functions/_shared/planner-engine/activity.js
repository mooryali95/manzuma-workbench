import { newId } from './ids.js';

/* ============================================================
   ENGINE/ACTIVITY — من غيّر ماذا ومتى، وما قيل عنه
   ------------------------------------------------------------
   الخطة وثيقة يتداولها فريق، والسؤال الذي يُطرَح بعد كل اجتماع:
   «من مدّد هذا البند أسبوعاً؟ ومتى؟ ولماذا؟». التطبيق كان يحفظ
   الحالة الأخيرة فقط — فالجواب غير موجود، لا لأنه سرّي بل لأنه لم
   يُسجَّل أصلاً.

   طبقتان هنا:
   ١) **أثر التدقيق**: يُشتقّ بالمقارنة لا بالاعتراض. تُقارَن لقطة
      الحفظ السابقة بالحالية، فيُسجَّل ما تغيّر فعلاً — وبهذا يُغطّى
      كل مسارات التعديل (النافذة، التحرير المباشر، السحب، الاستيراد،
      اعتماد خطة ضغط) بخطّاف واحد، بلا اعتراض عشرين موضعاً.
   ٢) **التعليقات**: نصّ يكتبه إنسان على بند بعينه، بكاتبه ووقته.

   والنسبة إلى كاتبها صادقة: البريد إن كان مسجَّلاً، و«هذا الجهاز»
   إن لم يكن. ادّعاء هوية لا يملكها التطبيق أسوأ من الاعتراف بغيابها.
   ============================================================ */

/* الحقول المرصودة وأسماؤها كما يقرؤها المستخدم — لا أسماء الحقول */
export const TRACKED = {
  name: 'الاسم',
  duration: 'المدة',
  percent: 'نسبة الإنجاز',
  milestone: 'نوع البند',
  manualStart: 'البداية اليدوية',
  scheduleMode: 'نمط الجدولة',
  constraintType: 'نوع القيد',
  constraintDate: 'تاريخ القيد',
  effortHours: 'الجهد',
  optimisticDuration: 'المدة المتفائلة',
  pessimisticDuration: 'المدة المتشائمة',
  actualStart: 'البداية الفعلية',
  actualFinish: 'النهاية الفعلية',
  actualPercent: 'الإنجاز الفعلي',
  actualCost: 'الكلفة الفعلية',
  notes: 'الملاحظات',
  resourceIds: 'الموارد',
  deps: 'السوابق'
};

export const MAX_ENTRIES_PER_TASK = 30;
export const MAX_COMMENT_LEN = 2000;

/* قيمة تُقرأ لا تُطبع: القوائم تُعدّ، والفراغ يُسمّى، والمنطق يُترجَم.

   وتُعاد **قالباً وقيمه** لا نصّاً مضموماً: `${v} مورد` يصل الشاشة
   قطعتين — «مورد» وحدها لا تُطابِق سطرها في القاموس أبداً لأن عقدة
   النصّ تحمل الرقم معها. فالقالب `'{n} مورد'` يُكتَب حرفياً ويُمرَّر
   العدد قيمةً، كما في `sayAction` عبر المحرّكات. */
export function readable(field, v){
  const say = (text, vars) => ({ text, vars });
  if (field === 'scheduleMode') return say(normalize(field, v) === 'manual' ? 'يدوي' : 'تلقائي');
  if (field === 'milestone') return say(normalize(field, v) ? 'معلَم' : 'مهمة');
  if (v == null || v === '') return say('—');
  if (field === 'resourceIds') return Array.isArray(v)
    ? (v.length ? say('{n} مورد', { n: v.length }) : say('بلا موارد')) : say('—');
  if (field === 'deps') return Array.isArray(v)
    ? (v.length ? say('{n} سابقة', { n: v.length }) : say('بلا سوابق')) : say('—');
  if (field === 'percent' || field === 'actualPercent') return say('{n}٪', { n: v });
  if (field === 'duration' || field === 'optimisticDuration' || field === 'pessimisticDuration')
    return say('{n} يوم', { n: v });
  return say(String(v));
}

/* غياب القيمة قد يكون قيمةً بذاته: حقلٌ لم يُكتَب بعدُ ونمط الجدولة
   فيه «تلقائي» ضمناً — فتسجيل «— ← تلقائي» عند أول حفظ ضجيجٌ يصف
   كتابة الحقل لا تغيّر المعنى. تُسوَّى الافتراضات قبل المقارنة. */
const DEFAULTS = { scheduleMode: 'auto', milestone: false, percent: 0, actualPercent: null };
function normalize(field, v){
  if (v === undefined || v === null || v === ''){
    return Object.prototype.hasOwnProperty.call(DEFAULTS, field) ? DEFAULTS[field] : null;
  }
  if (field === 'milestone') return !!v;
  if (field === 'percent' || field === 'actualPercent') return +v;
  return v;
}

/* مقارنة قيمتين: القوائم تُقارَن بمحتواها لا بمرجعها */
function same(field, a, b){
  if (field === 'resourceIds') return JSON.stringify([...(a||[])].sort()) === JSON.stringify([...(b||[])].sort());
  if (field === 'deps'){
    const norm = d => JSON.stringify((d||[]).map(x => `${x.id}:${x.type||'FS'}:${x.lag||0}`).sort());
    return norm(a) === norm(b);
  }
  return normalize(field, a) === normalize(field, b);
}

/* ما الذي تغيّر بين لقطتين — مصدر أثر التدقيق كلّه */
export function diffTasks(prevById, tasks){
  const out = [];
  const seen = new Set();
  (tasks || []).forEach(t => {
    seen.add(t.id);
    const prev = prevById ? prevById[t.id] : null;
    if (!prev){ out.push({ taskId: t.id, kind: 'added', name: t.name }); return; }
    Object.keys(TRACKED).forEach(field => {
      if (same(field, prev[field], t[field])) return;
      const a = readable(field, prev[field]), b = readable(field, t[field]);
      out.push({ taskId: t.id, kind: 'changed', field, label: TRACKED[field],
        from: a.text, fromVars: a.vars, to: b.text, toVars: b.vars });
    });
  });
  if (prevById){
    Object.keys(prevById).forEach(id => {
      if (!seen.has(id)) out.push({ taskId: id, kind: 'removed', name: prevById[id].name });
    });
  }
  return out;
}

/* لقطة خفيفة للمقارنة: الحقول المرصودة وحدها، لا المهمة كاملةً */
export function snapshotTasks(tasks){
  const by = {};
  (tasks || []).forEach(t => {
    const s = { name: t.name };
    Object.keys(TRACKED).forEach(f => {
      const v = t[f];
      s[f] = (f === 'resourceIds' || f === 'deps')
        ? JSON.parse(JSON.stringify(v || []))
        : (v === undefined ? null : v);
    });
    by[t.id] = s;
  });
  return by;
}

/* اسم الكاتب كما يُعرَف حقيقةً — لا كما يُتمنّى */
export function authorFrom(account){
  const a = account || {};
  return (a.kind === 'active' && a.email) ? a.email : 'هذا الجهاز';
}

/* يُلحِق ما تغيّر بسجلّ كل بند، بسقف يمنع نمو الملف بلا حدّ */
export function applyActivity(tasks, changes, opts){
  const o = opts || {};
  const at = o.at || Date.now();
  const by = o.by || 'هذا الجهاز';
  const byId = {}; tasks.forEach(t => byId[t.id] = t);
  let added = 0;
  (changes || []).forEach(c => {
    const t = byId[c.taskId]; if (!t) return;          // بند محذوف: لا سجلّ يُلحَق به
    if (c.kind !== 'changed') return;                  // الإضافة والحذف حدثا مشروع لا بند
    t.activity = t.activity || [];
    t.activity.push({ at, by, field: c.field, label: c.label,
      from: c.from, fromVars: c.fromVars, to: c.to, toVars: c.toVars });
    if (t.activity.length > MAX_ENTRIES_PER_TASK){
      t.activity = t.activity.slice(-MAX_ENTRIES_PER_TASK);
    }
    added++;
  });
  return added;
}

/* تعليق على بند: نصّ إنسان، بكاتبه ووقته */
export function addComment(task, text, opts){
  const o = opts || {};
  const body = String(text || '').trim().slice(0, MAX_COMMENT_LEN);
  if (!body) return null;
  const c = { id: newId('c'),
    at: o.at || Date.now(), by: o.by || 'هذا الجهاز', text: body };
  task.comments = task.comments || [];
  task.comments.push(c);
  return c;
}

export function removeComment(task, id){
  const before = (task.comments || []).length;
  task.comments = (task.comments || []).filter(c => c.id !== id);
  return task.comments.length !== before;
}

/* سجلّ البند مرتّباً بالأحدث، تعليقاته وتغييراته في خيط واحد —
   فالسؤال «ماذا جرى لهذا البند؟» لا يُجاب بقائمتين منفصلتين */
export function timelineOf(task){
  const items = [];
  (task.comments || []).forEach(c => items.push({ type: 'comment', at: c.at, by: c.by, text: c.text, id: c.id }));
  /* المُسجَّل قبل هذا التغيير يحمل نصّاً بلا قيم — فيمرّ كما هو:
     سجلٌّ قديم يبقى مقروءاً بلغته التي كُتب بها، ولا ينكسر سطر منه. */
  (task.activity || []).forEach(a => items.push({ type: 'change', at: a.at, by: a.by,
    label: a.label, from: a.from, fromVars: a.fromVars, to: a.to, toVars: a.toVars }));
  return items.sort((a, b) => b.at - a.at);
}
