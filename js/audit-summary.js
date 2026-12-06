/**
 * audit-summary.js
 * بناء نص summary_ar لسجل التدقيق — دوال نقية بلا حالة (نُقلت من store.js دون تغيير في الناتج).
 */
import { STATUS_VERB, ITEM_KIND_AR } from './labels.js';
import { STATUS_LABEL } from './lifecycle-model.js';
import { count } from './ar.js';

export const flatPortfolioSummary = (on) => on ? 'تفعيل تسطيح المحافظ' : 'إيقاف تسطيح المحافظ';

export const reorderSummary = (n) => `إعادة ترتيب (${n})`;

export const convertSummary = (name, oldKind, newKind) => `تحويل «${name}»: ${ITEM_KIND_AR[oldKind]} ← ${ITEM_KIND_AR[newKind]}`;

export function statusSummary(status, names, n) {
  return `${STATUS_VERB[status]} ${n === 1 ? `«${names[0] || ''}»` : `${n} عناصر`} (${STATUS_LABEL[status]})`;
}

export const mergeSummary = (srcName, dstName, moved) => `دمج «${srcName}» في «${dstName}» (نُقل ${count(moved, 'record')})`;

export const trashRestoreSummary = (name, n) => `استعادة «${name}» من المحذوفات${n > 1 ? ` مع ${n - 1} حُذفت معه` : ''}`;

export const trashPurgeSummary = (names) => names.length === 1 ? `حذف «${names[0]}» نهائياً` : `حذف ${names.length} عناصر من المحذوفات نهائياً`;

export const autoPurgeSummary = (done, days) => `حذف نهائي تلقائي لـ ${done} من المحذوفات بعد ${days} يوماً`;

export const retentionSummary = (days) => `مدة الاحتفاظ بالمحذوفات: ${days} يوماً`;
