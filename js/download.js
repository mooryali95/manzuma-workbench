/**
 * download.js — تنزيل ملف من المتصفح في موضع واحد، ويُسجَّل في «سجل المنصة» متى ذُكر المحوّل ورمز الملف.
 * rows: عدد السجلات في الملف إن عُرف.
 */
import { noteExport } from './app-events.js';

export function downloadFile(name, blob, { adapter = null, what = '', rows = null } = {}) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  if (what) noteExport(adapter, what, name.endsWith('.json') ? 'json' : 'csv', rows);
}
export const csvBlob = (text) => new Blob([text], { type: 'text/csv;charset=utf-8' });
export const jsonBlob = (value) => new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
