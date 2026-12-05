/**
 * views/my-works.js  (v6.74 — مسار PM)
 * «مشاريعي»: الأعمال التي يديرها الحساب (مدير المشروع PM) أو هو عضو في فريقها.
 * المصدر واحد: wb_item_members عبر store.myWorks() (الحية فقط بحسب دورة الحياة).
 */
import { count } from '../ar.js';
import { dualDate } from '../dates.js';
import { ROLE_LABEL } from '../pm-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const KIND = { products: 'منتج', initiatives: 'مبادرة', projects: 'مشروع' };

export function renderMyWorks(root, store) {
  const list = store.myWorks();
  const pms = list.filter(x => x.role === 'pm').length;
  const row = ({ item, role }) => `<li class="mw-row" data-item="${attr(item.id)}">
      <a href="#item?id=${attr(encodeURIComponent(item.id))}">${esc(item.name || item.id)}</a>
      <span class="mw-kind">${esc(KIND[item._tb] || item.entity_type || '')}${item.updated_at ? ' · حُدّث ' + esc(dualDate(item.updated_at)) : ''}</span>
      <span class="chip mw-role">${esc(ROLE_LABEL[role] || role)}</span>
    </li>`;
  root.innerHTML = `<section class="card mw-page">
    <h2 class="tk-h">مشاريعي</h2>
    <p class="muted" data-mw-summary>${list.length
      ? `${esc(count(list.length, 'work'))}، تدير منها ${esc(count(pms, 'work', { zero: false }))} بصفتك مدير المشروع (PM).`
      : 'لا أعمال مسندة إليك بعد. يسندها المالك أو من يكتب في المجلس من «الصلاحيات».'}</p>
    ${list.length ? `<ul class="mw-list">${list.map(row).join('')}</ul>` : ''}
  </section>`;
}
