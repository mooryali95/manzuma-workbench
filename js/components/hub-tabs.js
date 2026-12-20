/**
 * components/hub-tabs.js (v6.40، v6.61: ثلاثة تبويبات)
 * شريط «مساحة المحفظة» أعلى الهيكل والمحافظ ومحفظة النمو والخطة الشاملة:
 * أربع صفحات مترابطة صارت تبويبات واضحة بدل روابط متفرقة في «المزيد».
 */

import { sectionTabs, govTabs, resolveMode, MODE_PREF, LEGACY_ADVANCED_PREF } from '../nav-model.js';
import { prefs } from '../prefs.js';
import { icon } from '../icons.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { resolveLevel } from '../level-model.js';
import { effectiveParams } from '../scope.js';

let access = null;
/* يضبطها الموجّه بصلاحيات الحساب (null = كل شيء ظاهر). acc: {canSee, canWrite, canPropose, restricted, isOwner} */
export const setHubAccess = (fn, acc = null) => { access = acc || (fn ? { canSee: fn, canWrite: true, canPropose: true, restricted: false } : null); };
/* Q2: الوضع «القيادة | التشغيل» يحلّ محل زر «المتقدم» (التفضيل القديم يُرحَّل إلى «التشغيل») */
export const navMode = () => resolveMode(prefs.get(MODE_PREF), prefs.get(LEGACY_ADVANCED_PREF));
export function setNavMode(mode) {
  prefs.set(MODE_PREF, resolveMode(mode));
  prefs.remove(LEGACY_ADVANCED_PREF);
}
export const showAdvanced = () => navMode() === 'ops';   /* توافق */
/* R2: وضع الصفحة: ما مرّره الموجّه (opts.mode) وإلا المحفوظ على الجهاز (توافق المستدعين القدامى) */
export const viewMode = (opts = null) => (opts && (opts.mode === 'lead' || opts.mode === 'ops') ? opts.mode : navMode());
export const isLeadView = (opts = null) => viewMode(opts) === 'lead';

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
  const opts = { access, flat: !!store?.flat, pf: lastPf, pfName: pfRow?.name_ar || pfRow?.name || '', mode: navMode(), level };
  /* R4: «الحوكمة» في القيادة صفحة واحدة بتبويبين: المجالس (#councils) والمحافظ (#board) */
  if (opts.mode === 'lead' && (view === 'councils' || view === 'board')) {
    const g = govTabs(access, level);
    return `<nav class="hub-tabs sec-tabs gov-tabs" aria-label="الحوكمة" data-gov-tabs>
      <span class="gov-h">الحوكمة</span>
      ${g.map(t => `<a class="hub-tab${t.key === view ? ' on' : ''}" data-gov="${attr(t.key)}" href="${attr(t.href)}"${t.key === view ? ' aria-current="page"' : ''}><span class="hub-tx"><b>${esc(t.label)}</b></span></a>`).join('')}
    </nav>`;
  }
  const tabs = sectionTabs(route, opts);
  if (!tabs.length) return '';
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
  </nav>`;
}
/* يرسم الشريط في مضيفه */
export function renderSectionTabs(host, store) {
  if (!host) return;
  host.innerHTML = sectionTabsHtml(store);
}

/* قبل S-1 كانت الصفحات ترسم شريط المحفظة بنفسها؛ صار الغلاف يرسمه للأقسام كلها، فهذه للتوافق ولا ترسم شيئاً */
export function hubTabsHtml() { return ''; }
export function prependHubTabs() { /* الشريط في الغلاف (#section-tabs) */ }
