/**
 * components/work-badges.js (V3)
 * مكوّن الشارات الواحد لكل عمل حيث تُسرد الأعمال: نوع المحفظة، والمجلس، و🔗 الكيانات المرتبطة.
 * أزرار حقيقية (لا تُوضع داخل رابط) بوسم aria، وتلتف على 390px.
 *   - المحفظة ← فلتر الصفحة f_pf (المستوى والتبويب كما هما، ورقاقة «فلتر الصفحة» تظهر).
 *   - المجلس ← فلتر الصفحة f_c.
 *   - 🔗 كيان ← ينقل المستوى إليه بمساعد V1 نفسه (التنبيه «انتقلت إلى…» والرابط).
 * العقد: workBadgesHtml(full, item, { skip? }) نص HTML، وbindWorkBadges({ onFilter(which,id), onLevel(orgId) }) مرة واحدة.
 */
import { workBadges } from '../badges-model.js';
import { findWorkRow } from '../links-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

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
    out.push(`<button type="button" class="wbg wbg-c" data-wbg="c" data-id="${attr(c.id)}" title="${attr('المجلس: ' + c.name)}" aria-label="${attr('صفِّ بالمجلس: ' + c.name)}"><span aria-hidden="true">🏛</span> ${esc(c.name)}</button>`);
  }
  if (!skip.includes('link')) for (const l of B.links) {
    out.push(`<button type="button" class="wbg wbg-link" data-wbg="link" data-org="${attr(l.orgId)}" title="${attr(l.title)}" aria-label="${attr(`انتقل إلى ${l.name} (${l.roles.join('، ')})`)}"><span aria-hidden="true">🔗</span> ${esc(l.name)}</button>`);
  }
  return out.length ? `<span class="wbg-row" role="group" aria-label="شارات العمل">${out.join('')}</span>` : '';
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
