/**
 * components/hub-tabs.js (v6.40، v6.61: ثلاثة تبويبات)
 * شريط «مساحة المحفظة» أعلى الهيكل والمحافظ ومحفظة النمو والخطة الشاملة:
 * أربع صفحات مترابطة صارت تبويبات واضحة بدل روابط متفرقة في «المزيد».
 */

import { sectionTabs, hiddenAdvanced } from '../nav-model.js';
import { prefs } from '../prefs.js';
import { icon } from '../icons.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { resolveLevel } from '../level-model.js';
import { effectiveParams } from '../scope.js';

let access = null;
/* يضبطها الموجّه بصلاحيات الحساب (null = كل شيء ظاهر). acc: {canSee, canWrite, canPropose, restricted, isOwner} */
export const setHubAccess = (fn, acc = null) => { access = acc || (fn ? { canSee: fn, canWrite: true, canPropose: true, restricted: false } : null); };
const ADV = 'wb_nav_advanced';
export const showAdvanced = () => prefs.get(ADV) === '1';

/* v6.61: آخر محفظة في النطاق: تبقى تبويباً أثناء التنقل بين «المحفظة» و«الخطة»،
   وتسقط عند «كل المحافظ» (النطاق صار الكل) */
let lastPf = '';
/* S-1: شريط تبويبات القسم الحالي (يرسمه الغلاف فوق الصفحة لكل الأقسام). '' إن لم يكن للمسار قسم بتبويبات */
export function sectionTabsHtml(store, route = location.hash.slice(1)) {
  const [view, qs = ''] = route.split('?');
  const params = new URLSearchParams(qs);
  const rpf = (view === 'roadmap' ? params.get('f_pf') : null) ?? params.get('pf') ?? '';
  if ((view === 'portfolio' || view === 'roadmap') && rpf) lastPf = rpf;
  else if (view === 'board' || (view === 'roadmap' && !rpf)) lastPf = '';
  const pfRow = lastPf ? (store?.full?.portfolios || store?.state?.portfolios || []).find(p => String(p.id) === String(lastPf)) : null;
  if (lastPf && !pfRow) lastPf = '';
  /* V2: روابط الشريط الفرعي تحمل المستوى (f_o/f_b) */
  let level = null;
  try { if (store?.full && store.orgsEnabled) level = resolveLevel(view, effectiveParams(Object.fromEntries(new URLSearchParams(qs))), store.full); } catch { level = null; }
  const opts = { access, flat: !!store?.flat, pf: lastPf, pfName: pfRow?.name_ar || pfRow?.name || '', advanced: showAdvanced(), level };
  const tabs = sectionTabs(route, opts);
  if (!tabs.length) return '';
  const more = hiddenAdvanced(route, { ...opts, advanced: false });
  /* على الجوال الشريط يُمرَّر أفقياً: أظهر التبويب الحالي بعد الرسم */
  requestAnimationFrame(() => {
    const on = document.querySelector('#section-tabs .hub-tab.on'), bar = on?.parentElement;
    if (!on || !bar || bar.scrollWidth <= bar.clientWidth) return;
    const a = on.getBoundingClientRect(), b = bar.getBoundingClientRect();
    if (a.left < b.left) bar.scrollLeft -= b.left - a.left + 6;
    else if (a.right > b.right) bar.scrollLeft += a.right - b.right + 6;
  });
  return `<nav class="hub-tabs sec-tabs" aria-label="صفحات التبويب">
    ${tabs.map(t => `<a class="hub-tab${t.active ? ' on' : ''}" data-tab="${attr(t.key)}" href="${attr(t.href)}"${t.active ? ' aria-current="page"' : ''} title="${attr(t.hint)}">
      <span class="hub-ic" aria-hidden="true">${icon(t.icon)}</span>
      <span class="hub-tx"><b>${esc(t.label)}</b><small>${esc(t.hint)}</small></span>
    </a>`).join('')}
    ${more || showAdvanced() ? `<button type="button" class="hub-tab minor sec-adv" data-sec="advanced" aria-pressed="${showAdvanced()}">
      <span class="hub-tx"><b>${showAdvanced() ? 'إخفاء المتقدم' : `المتقدم (${more})`}</b></span></button>` : ''}
  </nav>`;
}
/* يرسم الشريط في مضيفه ويربط زر «المتقدم» */
export function renderSectionTabs(host, store) {
  if (!host) return;
  host.innerHTML = sectionTabsHtml(store);
  host.querySelector('[data-sec="advanced"]')?.addEventListener('click', () => {
    prefs.set(ADV, showAdvanced() ? '' : '1');
    renderSectionTabs(host, store);
  });
}

/* قبل S-1 كانت الصفحات ترسم شريط المحفظة بنفسها؛ صار الغلاف يرسمه للأقسام كلها، فهذه للتوافق ولا ترسم شيئاً */
export function hubTabsHtml() { return ''; }
export function prependHubTabs() { /* الشريط في الغلاف (#section-tabs) */ }
