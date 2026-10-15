import { Engine } from './scheduler.js';

/* ============================================================
   ENGINE/LINKS — إنشاء الروابط والتحقق من صلاحيتها
   ------------------------------------------------------------
   رسم رابط بالسحب سريع، وسرعته خطرة: خطأٌ واحد يُنشئ تبعية دائرية
   تُفسد كل تواريخ المشروع، أو رابطاً على مهمة أب تتجاهله الجدولة
   بصمت. لذلك يُرفض الرابط *قبل* إنشائه لا بعده، بسبب مكتوب.

   أربعة موانع، كلها تُكتشَف قبل لمس البيانات:
     الربط بالنفس · مهمة أب في أحد الطرفين (الجدولة تتجاهلها)
     رابط قائم أصلاً · تبعية دائرية (تُختبَر على نسخة تجريبية)
   ============================================================ */

export function validateLink(tasks, predId, succId){
  if (!predId || !succId) return { valid: false, reason: 'رابط غير مكتمل' };
  if (predId === succId) return { valid: false, reason: 'لا يمكن ربط المهمة بنفسها' };

  const byId = {}; tasks.forEach(t => byId[t.id] = t);
  const pred = byId[predId], succ = byId[succId];
  if (!pred || !succ) return { valid: false, reason: 'مهمة غير موجودة' };

  // الجدولة تعمل على المهام الورقية فقط؛ رابط على أب يظهر ولا أثر له
  /* السبب قالبٌ ومعه قيمه — المحرك لا يعرف بلغة، والواجهة تمرّره على
     `t(نصّ, قيم)` فتُترجمه وتملأه معاً (انظر engine/text.js) */
  if (pred.isSummary) return { valid: false, reason: 'مهمة أب: «{task}» — الجدولة تتجاهل الروابط عليها', reasonVars: { task: pred.name } };
  if (succ.isSummary) return { valid: false, reason: 'مهمة أب: «{task}» — الجدولة تتجاهل الروابط عليها', reasonVars: { task: succ.name } };

  if ((succ.deps || []).some(d => d.id === predId)){
    return { valid: false, reason: '«{pred}» و«{succ}» مرتبطتان أصلاً', reasonVars: { pred: pred.name, succ: succ.name } };
  }

  // اختبار الدورة على نسخة: أرخص من اكتشافها بعد إفساد الجدول
  const trial = tasks.map(t => ({
    id: t.id,
    deps: (t.id === succId ? [...(t.deps || []), { id: predId, type: 'FS', lag: 0 }] : (t.deps || [])).map(d => ({ ...d }))
  }));
  if (Engine.detectCycles(trial).length){
    return { valid: false, reason: 'هذا الرابط يُنشئ تبعية دائرية' };
  }

  return { valid: true, pred, succ };
}

/* ينشئ الرابط بعد التحقق — يُرجع نتيجة التحقق نفسها لعرض السبب */
export function addLink(tasks, predId, succId, type, lag){
  const v = validateLink(tasks, predId, succId);
  if (!v.valid) return v;
  v.succ.deps = [...(v.succ.deps || []), { id: predId, type: type || 'FS', lag: lag || 0 }];
  return v;
}
