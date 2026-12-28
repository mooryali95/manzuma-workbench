/**
 * components/task-arrived.js (v6_115): سطر «وصلتك مهمتان ← مهامي» في «الملخص» و«اليوم»، حتى تُعرض في «مهامي» على هذا الجهاز.
 * لا إشعار في هذه المرحلة، ولا يعد به نص. '' بلا الترحيل.
 */
import { arrived } from '../task-share.js';
import { count } from '../ar.js';
import { escapeText as esc } from '../utils.js';

export function arrivedLine(store) {
  const n = store.tasksEnabled ? arrived(store).length : 0;
  return n ? `<p class="tk-arrived"><a href="#tasks" data-arrived="${n}">${n === 1 ? 'وصلتك مهمة' : `وصلتك ${esc(count(n, 'task'))}`} ← مهامي</a></p>` : '';
}
