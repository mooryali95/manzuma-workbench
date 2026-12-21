/**
 * components/work-badges.js (V3)
 * مكوّن الشارات الواحد لكل عمل حيث تُسرد الأعمال: نوع المحفظة، والمجلس، و🔗 الكيانات المرتبطة.
 * أزرار حقيقية (لا تُوضع داخل رابط) بوسم aria، وتلتف على 390px.
 *   - المحفظة ← فلتر الصفحة f_pf (المستوى والتبويب كما هما، ورقاقة «فلتر الصفحة» تظهر).
 *   - المجلس ← فلتر الصفحة f_c.
 *   - 🔗 كيان ← ينقل المستوى إليه بمساعد V1 نفسه (التنبيه «انتقلت إلى…» والرابط).
 * العقد: workBadgesHtml(full, item, { skip? }) نص HTML، وbindWorkBadges({ onFilter(which,id), onLevel(orgId) }) مرة واحدة.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { workBadges } from '../badges-model.js';
import { findWorkRow } from '../links-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { tagsOf, tagStats, tagKey } from '../tags-model.js';   /* C3 */
import { listDr } from '../drill-model.js';

/* C3: عدّ الوسوم مرة لكل نسخة بيانات (العدد = صفوف درج c:tag:…:works) */
const statsCache = new WeakMap();
function tagCountOf(full, tag) {
  if (!full || typeof full !== 'object') return 0;
  let m = statsCache.get(full);
  if (!m) {   /* صالح لدورة رسم واحدة: البيانات تُعدَّل في مكانها فيُمسح بعدها */
    m = new Map(tagStats(full).map(t => [t.key, t.count])); statsCache.set(full, m);
    setTimeout(() => statsCache.delete(full), 0);
  }
  return m.get(tagKey(tag)) || 0;
}
/* C3: الوسوم الحرة شارات محايدة منفصلة عن البنيوية؛ النقر يفتح درج «الأعمال بهذا الوسم» */
export function freeTagsHtml(full, item) {
  const tags = tagsOf(item);
  if (!tags.length) return '';
  return `<span class="wbg-row wbg-tags" role="group" aria-label="وسوم حرة">${tags.map(t => {
    const n = tagCountOf(full, t);
    return `<button type="button" class="wbg wbg-tag" data-tag="${attr(t)}" data-dr="${attr(listDr('tag', t, 'works'))}" data-drill-n="${n}" aria-haspopup="dialog" aria-label="${attr(`الوسم ${t}: ${n} عمل — اعرض الأعمال`)}"><span aria-hidden="true">#</span>${esc(t)}</button>`;
  }).join('')}</span>`;
}

/* skip: مجموعة ما لا يُعرض ('pf' | 'c' | 'link')، مثل المجلس داخل صفحة المجلس نفسه */
export function workBadgesHtml(full, item, { skip = [] } = {}) {
  const B = workBadges(full, item);
  const out = [];
  if (B.portfolio && !skip.includes('pf')) {
    const p = B.portfolio;
    const text = p.label ? `${p.icon ? p.icon + ' ' : ''}${p.label}` : p.name;
    out.push(`<button type="button" class="wbg wbg-pf" data-wbg="pf" data-id="${attr(p.id)}" data-kind="${attr(p.kind)}" title="${attr('المحفظة: ' + p.name)}" aria-label="${attr(`صفِّ بالمحفظة: ${p.name}${p.label ? ' (' + p.label + ')' : ''}`)}">${esc(text)}</button>`);
  }
  if (B.council && !skip.includes('c')) {
    const c = B.council;
    out.push(`<button type="button" class="wbg wbg-c" data-wbg="c" data-id="${attr(c.id)}" title="${attr('المجلس: ' + c.name)}" aria-label="${attr('صفِّ بالمجلس: ' + c.name)}"><span aria-hidden="true">🏛</span> ${esc(nm(c.name))}</button>`);
  }
  if (!skip.includes('link')) for (const l of B.links) {
    out.push(`<button type="button" class="wbg wbg-link" data-wbg="link" data-org="${attr(l.orgId)}" title="${attr(l.title)}" aria-label="${attr(`انتقل إلى ${l.name} (${l.roles.join('، ')})`)}"><span aria-hidden="true">🔗</span> ${esc(nm(l.name))}</button>`);
  }
  const free = skip.includes('tag') ? '' : freeTagsHtml(full, item);
  return (out.length ? `<span class="wbg-row" role="group" aria-label="شارات العمل">${out.join('')}</span>` : '') + free;
}

/* بالمعرّف: يبحث عن صف العمل في full (منتج أو مبادرة أو مشروع) */
export const workBadgesFor = (full, id, opts) => { const w = findWorkRow(full, id); return w ? workBadgesHtml(full, w.row, opts) : ''; };

let handlers = null;
export function bindWorkBadges(h) {
  const first = !handlers;
  handlers = h;
  if (!first) return;
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-wbg]');
    if (!b || !handlers) return;
    e.preventDefault(); e.stopPropagation();
    const k = b.dataset.wbg;
    if (k === 'link') handlers.onLevel?.(b.dataset.org);
    else handlers.onFilter?.(k, b.dataset.id);
  }, true);   /* طور الالتقاط: يسبق نقر الصف المحيط */
}
