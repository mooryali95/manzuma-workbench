/**
 * views/my-works.js  (v6.74 — مسار PM)
 * «مشاريعي»: الأعمال التي يديرها الحساب (مدير المشروع PM) أو هو عضو في فريقها.
 * المصدر واحد: wb_item_members عبر store.myWorks() (الحية فقط بحسب دورة الحياة).
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { count } from '../ar.js';
import { dualDate } from '../dates.js';
import { ROLE_LABEL } from '../pm-model.js';
import { currentScope, scopeCouncilIds, hashRoute } from '../scope.js';   /* U1 */
import { itemPortfolio } from '../links-model.js';   /* V3: فلتر المحفظة */
import { workBadgesHtml } from '../components/work-badges.js';   /* V3 */
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const KIND = { products: 'منتج', initiatives: 'مبادرة', projects: 'مشروع' };

/* R5: قائمة «مشاريعي» بنطاقها — المصدر الواحد لصفحتها ولعدّاد قسمها في «مكتب التشغيل» */
export function myWorksList(store, scope = currentScope(store)) {
  const ids = scopeCouncilIds(store, scope);
  const pf = String(hashRoute().params?.f_pf || '').split(',').filter(Boolean);
  return store.myWorks().filter(({ item }) => {
    if (!ids.length) return true;
    const c = store.councilOfNode('item:' + item.id);
    return c == null || ids.includes(String(c));
  }).filter(({ item }) => {
    /* V3: شارة المحفظة (f_pf) تحصر الأعمال بمحفظتها، لا بمجلسها وحده */
    return !pf.length || pf.includes(String(itemPortfolio(store.full, item) ?? ''));
  });
}

export function renderMyWorks(root, store) {
  /* U1: الأعمال التي مجلسها خارج نطاق الشارة تُخفى */
  const scope = currentScope(store);
  const list = myWorksList(store, scope);
  const note = scope.label?.kind !== 'all' ? `<p class="muted" data-mw-scope>ضمن النطاق: ${esc(String(scope.label.text || '').replace(/^●\s*/, ''))}</p>` : '';
  const pms = list.filter(x => x.role === 'pm').length;
  const row = ({ item, role }) => `<li class="mw-row" data-item="${attr(item.id)}">
      <a href="#item?id=${attr(encodeURIComponent(item.id))}">${esc(nm(item.name || item.id))}</a>
      <span class="mw-kind">${esc(KIND[item._tb] || item.entity_type || '')}${item.updated_at ? ' · حُدّث ' + esc(dualDate(item.updated_at)) : ''}</span>
      ${workBadgesHtml(store.full, item)}
      <span class="chip mw-role">${esc(ROLE_LABEL[role] || role)}</span>
    </li>`;
  root.innerHTML = `<section class="card mw-page" data-mw-n="${list.length}">
    <h2 class="tk-h">مشاريعي</h2>${note}
    <p class="muted" data-mw-summary>${list.length
      ? `${esc(count(list.length, 'work'))}، تدير منها ${esc(count(pms, 'work', { zero: false }))} بصفتك مدير المشروع (PM).`
      : 'لا أعمال مسندة إليك بعد. يسندها المالك أو من يكتب في المجلس من «الصلاحيات».'}</p>
    ${list.length ? `<ul class="mw-list">${list.map(row).join('')}</ul>` : ''}
  </section>`;
}
