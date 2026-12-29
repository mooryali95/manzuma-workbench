/**
 * components/crumbs.js  (S3، R1)
 * مكوّن المسار الوحيد: صفحات التفاصيل ترسمه بنفسها (crumbsFor)، وصفحات القوائم يرسمه الغلاف في #page-crumbs (crumbsForPage).
 *   الكيانات › الكيان › المجلس › المحفظة › المفهوم › المنتج › العمل variant: 'line' (سطر مضغوط) أو 'bar' (شريط بعنوان المستوى، صفحة العمل).
 */
import { crumbsFor, CRUMB_LEVEL } from '../crumbs-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

/* يضبطها الموجّه: حلقة لا يفتحها حساب المستخدم تصير نصاً */
let canOpen = () => true;
export const setCrumbGuard = (fn) => { canOpen = fn; };

export function crumbsHtml(list, { variant = 'line', extraClass = '', tail = '' } = {}) {
  if (!list?.length) return '';
  const bar = variant === 'bar';
  /* «المجلس التنفيذي — منظومة» بعد حلقة «منظومة»: ذيل الكيان في span يخفيه الهاتف بصرياً (css/phone.css) ويقرؤه قارئ الشاشة */
  const org = list.find(c => c.level === 'org' && !c.none)?.label, tailOf = (l) => (org && l.length > org.length + 3 && l.endsWith(` — ${org}`) ? ` — ${org}` : '');
  const name = (l) => { const t = tailOf(l); return t ? `${esc(l.slice(0, -t.length))}<span class="cr-sfx">${esc(t)}</span>` : esc(l); };
  const seg = (c) => {
    const inner = bar
      ? `<span class="cr-lv">${esc(CRUMB_LEVEL[c.level] || '')}</span><span class="cr-nm">${name(String(c.label || ''))}</span>`
      : esc(c.label);
    if (c.current) return `<li class="is-here" aria-current="page" data-cr="${attr(c.level)}">${inner}</li>`;
    if (!c.href || !canOpen(c.href)) return `<li class="cr-none" data-cr="${attr(c.level)}">${inner}</li>`;
    return `<li data-cr="${attr(c.level)}"><a href="${attr(c.href)}">${inner}</a></li>`;
  };
  return `<nav class="mw-crumbs ${bar ? 'cr-bar' : 'cr-line'} ${extraClass}" data-crumbs aria-label="المسار"><ol>${list.map(seg).join('')}${tail}</ol></nav>`;
}

/* اختصار: المسار لهدف من full */
export const crumbsOf = (store, target, opts) => crumbsHtml(crumbsFor(store?.full, target), opts);

export function crumbsEl(store, target, opts) {
  const tpl = document.createElement('div');
  tpl.innerHTML = crumbsOf(store, target, opts);
  return tpl.firstElementChild || document.createElement('span');
}
