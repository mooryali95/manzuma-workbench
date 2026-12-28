/* صف من السجل الموثوق (wb_audit) لتبويب «السجل» في صفحة العمل (js/views/item.js).
 * سجل المنصة كلها في components/activity-log.js. المنطق النقي في js/audit-model.js. */
import { ACTION_LABEL, PERMISSION_TABLES, labeledDiff, tableLabel, actorLabel } from '../audit-model.js';
import { dateTime } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

export function auditRowHtml(r, { showTable = true } = {}) {
  const lines = labeledDiff(r);
  const perm = PERMISSION_TABLES.has(r.table_name);
  return `<details class="aud-row${perm ? ' is-perm' : ''}">
    <summary>
      <span class="aud-act aud-${String(r.action).toLowerCase()}">${esc(ACTION_LABEL[r.action] || r.action)}</span>
      ${showTable ? `<span class="aud-tbl">${esc(tableLabel(r.table_name))}</span>
      <span class="aud-rid" dir="ltr">${esc(r.row_id || '')}</span>` : ''}
      <span class="aud-meta">${esc(actorLabel(r))} · ${esc(dateTime(r.at))}</span>
    </summary>
    ${lines.length ? `<table class="aud-diff"><thead><tr><th>الحقل</th><th>قبل</th><th>بعد</th></tr></thead><tbody>
      ${lines.map(([k, l, a, b]) => `<tr><td title="${attr(k)}">${esc(l)}</td><td dir="auto">${esc(a)}</td><td dir="auto">${esc(b)}</td></tr>`).join('')}
    </tbody></table>` : '<div class="aud-empty">لا فروق ظاهرة</div>'}
  </details>`;
}
