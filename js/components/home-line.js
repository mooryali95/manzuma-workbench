/**
 * components/home-line.js (S-2، v6.117)
 * سطر واحد أعلى صفحة العمل: «📍 يعيش في: المحفظة · المجلس — 🔗 يؤسس لـ: … · يخدم: …»
 * مع «＋ ربط» (منتقي الشجرة ثم الدور) و«×» لفكّ رابط، وكلاهما بـ«تراجع».
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { homeOf, linksOf, linkedInto, LINK_ROLES, ROLE_KEYS } from '../links-model.js';
import { canLink, removeLink } from '../links-actions.js';
import { openLinkSearch } from './link-search.js';
import { isLeadView } from './hub-tabs.js';   /* C3: «＋ ربط» بالبحث وأزرار الدور */
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

export function homeLineHtml(full, item, { editable = false } = {}) {
  const home = homeOf(full, item);
  const links = linksOf(full, item.id);
  const groups = ROLE_KEYS.map(r => [r, links.filter(l => l.role === r)]).filter(([, ls]) => ls.length);
  return `
    <span class="hl-home">📍 يعيش في: ${home.href ? `<a href="${attr(home.href)}">${esc(home.label)}</a>` : esc(home.label)}</span>
    ${groups.map(([r, ls]) => `<span class="hl-group" data-role="${attr(r)}"><span class="hl-sep" aria-hidden="true">—</span> 🔗 ${esc(LINK_ROLES[r].ar)}:
      ${ls.map(l => `<span class="hl-link"><a href="${attr(l.href)}">${esc(nm(l.name))}</a>${editable
        ? `<button type="button" class="hl-x" data-unlink="${attr(l.id)}" aria-label="فكّ الرابط مع ${attr(l.name)}" title="فكّ الرابط">×</button>` : ''}</span>`).join('<span aria-hidden="true">، </span>')}</span>`).join('')}
    ${(() => { const inc = linkedInto(full, 'item', item.id);   /* C3: الطرف الآخر يرى الرابط فوراً */
      return inc.length ? `<span class="hl-group" data-incoming><span class="hl-sep" aria-hidden="true">—</span> ↩ مرتبط به: ${inc.map(r => `<a href="#item?id=${attr(encodeURIComponent(r.id))}">${esc(nm(r.name))}</a> <small>(${esc(r.roles.map(x => x.role_ar).join('، '))})</small>`).join('<span aria-hidden="true">، </span>')}</span>` : ''; })()}
    ${editable ? '<button type="button" class="btn ghost sm hl-add" data-link-add>＋ ربط</button>' : ''}`;
}

export function renderHomeLine(el, store, item) {
  const draw = () => {
    const live = store.full ? (['initiatives', 'projects', 'products'].map(t => (store.full[t] || []).find(r => String(r.id) === String(item.id))).find(Boolean) || item) : item;
    const editable = canLink(store, live) && !isLeadView();   /* C3: «القيادة» بلا أدوات تحرير */
    el.innerHTML = homeLineHtml(store.full, live, { editable });
    el.querySelectorAll('[data-unlink]').forEach(b => b.addEventListener('click', () => {
      const link = (store.full.item_links || []).find(l => String(l.id) === b.dataset.unlink);
      if (link) removeLink(store, link, { after: draw });
    }));
    el.querySelector('[data-link-add]')?.addEventListener('click', () => openLinkSearch(store, live, { after: draw }));
  };
  draw();
}
