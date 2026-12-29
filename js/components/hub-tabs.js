/**
 * components/hub-tabs.js
 * الشريط الفرعي في الغلاف (#section-tabs)، والوضع «القيادة | التشغيل» وصلاحيات التنقل.
 */

import { sectionTabs, resolveMode, MODE_PREF, LEGACY_ADVANCED_PREF } from '../nav-model.js';
import { prefs } from '../prefs.js';
import { icon } from '../icons.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { resolveLevel } from '../level-model.js';
import { effectiveParams } from '../scope.js';
import { settleEdits } from './edit-guard.js';

let access = null;
/* يضبطها الموجّه بصلاحيات الحساب (null = كل شيء ظاهر). acc: {canSee, canWrite, canPropose, restricted, isOwner} */
export const setHubAccess = (fn, acc = null) => { access = acc || (fn ? { canSee: fn, canWrite: true, canPropose: true, restricted: false } : null); };
/* Q2: الوضع «القيادة | التشغيل» يحلّ محل زر «المتقدم» (التفضيل القديم يُرحَّل إلى «التشغيل») */
export const navMode = () => resolveMode(prefs.get(MODE_PREF), prefs.get(LEGACY_ADVANCED_PREF));
export function setNavMode(mode) {
  prefs.set(MODE_PREF, resolveMode(mode));
  prefs.remove(LEGACY_ADVANCED_PREF);
  settleEdits(navMode());   /* P1b: نوافذ التعديل المفتوحة تتبع الوضع */
}
/* R2: وضع الصفحة: ما مرّره الموجّه (opts.mode) وإلا المحفوظ على الجهاز (توافق المستدعين القدامى) */
export const viewMode = (opts = null) => (opts && (opts.mode === 'lead' || opts.mode === 'ops') ? opts.mode : navMode());
export const isLeadView = (opts = null) => viewMode(opts) === 'lead';
/* P1b: صفحات التفاصيل في «القيادة» للقراءة، وزرّ واحد ظاهر يبدّل الوضع ويبقى في الصفحة (js/app.js يعالجه).
   can: من يملك التعديل فعلاً؛ فالزر لا يعد بما لا تتيحه الصلاحية */
export const FINISH_IN_OPS = 'أنجزها في التشغيل';   /* v6_115: لمن ينجز مهمة معروضة هنا ولا يعدّل الصفحة */
export const editInOpsHtml = (can, cls = 'btn primary', label = '✎ عدّل في التشغيل') => (can && isLeadView() ? `<button type="button" class="${cls}" data-to-ops>${esc(label)}</button>` : '');

/* الشريط الفرعي للصفحة الحالية (أزرار «الكيانات» الخمسة) يرسمه الغلاف فوقها. '' إن لم يكن للصفحة شريط */
export function sectionTabsHtml(store, route = location.hash.slice(1)) {
  const [view, qs = ''] = route.split('?');
  /* V2: روابط الشريط الفرعي تحمل المستوى */
  let level = null;
  try { if (store?.full && store.orgsEnabled) level = resolveLevel(view, effectiveParams(Object.fromEntries(new URLSearchParams(qs))), store.full); } catch { level = null; }
  const tabs = sectionTabs(route, { access, mode: navMode(), level, orgs: !!store?.orgsEnabled, brands: !!store?.brandsEnabled });
  if (!tabs.length) return '';
  /* short: اسم الجوال (سطر واحد بلا تمرير)، والاسم الكامل لقارئ الشاشة */
  const tabHtml = (t) => `<a class="hub-tab${t.active ? ' on' : ''}" data-tab="${attr(t.key)}" href="${attr(t.href)}"${t.active ? ' aria-current="page"' : ''}${t.short ? ` aria-label="${attr(t.label)}"` : ''} title="${attr(t.hint)}">
      <span class="hub-ic" aria-hidden="true">${icon(t.icon)}</span>
      <span class="hub-tx"><b>${t.short ? `<span class="hub-full">${esc(t.label)}</span><span class="hub-short">${esc(t.short)}</span>` : esc(t.label)}</b><small>${esc(t.hint)}</small></span>
    </a>`;
  return `<nav class="hub-tabs sec-tabs" aria-label="صفحات التبويب">${tabs.map(tabHtml).join('')}</nav>`;
}
/* يرسم الشريط في مضيفه */
export function renderSectionTabs(host, store) {
  if (host) host.innerHTML = sectionTabsHtml(store);
}

/* قبل S-1 كانت الصفحات ترسم شريط المحفظة بنفسها؛ صار الغلاف يرسمه للأقسام كلها، فهذه للتوافق ولا ترسم شيئاً */
/* شريط تبويبات أعرض من الشاشة: المفتوح منها ظاهر كاملاً */
export function revealTab(root) {
  const on = root.querySelector('.it-tab.on'), bar = on?.parentElement;
  if (!bar || bar.scrollWidth <= bar.clientWidth) return;
  const a = on.getBoundingClientRect(), b = bar.getBoundingClientRect();
  bar.scrollLeft += a.left < b.left ? a.left - b.left : a.right > b.right ? a.right - b.right : 0;
}
export function hubTabsHtml() { return ''; }
export function prependHubTabs() { /* الشريط في الغلاف (#section-tabs) */ }
