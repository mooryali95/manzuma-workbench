/**
 * components/hub-tabs.js (v6.40، v6.61: ثلاثة تبويبات)
 * شريط «مساحة المحفظة» أعلى الهيكل والمحافظ ومحفظة النمو والخطة الشاملة:
 * أربع صفحات مترابطة صارت تبويبات واضحة بدل روابط متفرقة في «المزيد».
 */

import { sectionTabs, resolveMode, MODE_PREF, LEGACY_ADVANCED_PREF } from '../nav-model.js';
import { prefs } from '../prefs.js';
import { icon } from '../icons.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { resolveLevel, portfolioScopeParams } from '../level-model.js';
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
export const showAdvanced = () => navMode() === 'ops';   /* توافق */
/* R2: وضع الصفحة: ما مرّره الموجّه (opts.mode) وإلا المحفوظ على الجهاز (توافق المستدعين القدامى) */
export const viewMode = (opts = null) => (opts && (opts.mode === 'lead' || opts.mode === 'ops') ? opts.mode : navMode());
export const isLeadView = (opts = null) => viewMode(opts) === 'lead';
/* P1b: صفحات التفاصيل في «القيادة» للقراءة، وزرّ واحد ظاهر يبدّل الوضع ويبقى في الصفحة (js/app.js يعالجه).
   can: من يملك التعديل فعلاً؛ فالزر لا يعد بما لا تتيحه الصلاحية */
export const editInOpsHtml = (can, cls = 'btn primary') => (can && isLeadView() ? `<button type="button" class="${cls}" data-to-ops>✎ عدّل في التشغيل</button>` : '');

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
  const opts = { access, flat: !!store?.flat, pf: lastPf, pfName: pfRow?.name_ar || pfRow?.name || '', mode: navMode(), level,
    pfScope: view === 'portfolio' && level && params.get('pf') ? portfolioScopeParams(store.full, params.get('pf'), level) : null };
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
  /* T5: التبويبات الظاهرة (أربعة على الأكثر في «المحافظ») ثم «المزيد ▾» لبقية الصفحات؛ لا اسم مقصوص (الشريط يلتف) */
  const shown = tabs.filter(t => !t.more), more = tabs.filter(t => t.more);
  const moreOn = more.some(t => t.current);
  const tabHtml = (t) => `<a class="hub-tab${t.active ? ' on' : ''}" data-tab="${attr(t.key)}" href="${attr(t.href)}"${t.current ? ' aria-current="page"' : ''} title="${attr(t.hint)}">
      <span class="hub-ic" aria-hidden="true">${icon(t.icon)}</span>
      <span class="hub-tx"><b>${esc(t.label)}</b><small>${esc(t.hint)}</small></span>
    </a>`;
  return `<nav class="hub-tabs sec-tabs" aria-label="صفحات التبويب" data-sec-n="${shown.length}">
    ${shown.map(tabHtml).join('')}
    ${more.length ? `<details class="hub-more" data-hub-more${moreOn ? ' data-on' : ''}>
      <summary class="hub-tab hub-more-btn" aria-label="المزيد من الصفحات: ${attr(more.map(t => t.label).join('، '))}"><span class="hub-tx"><b>المزيد <span aria-hidden="true">▾</span></b></span></summary>
      <ul class="hub-more-menu">${more.map(t => `<li><a class="hub-more-a${t.current ? ' on' : ''}" data-tab="${attr(t.key)}" href="${attr(t.href)}"${t.current ? ' aria-current="page"' : ''}>
        <span class="hub-ic" aria-hidden="true">${icon(t.icon)}</span><span><b>${esc(t.label)}</b><small>${esc(t.hint)}</small></span></a></li>`).join('')}</ul>
    </details>` : ''}
  </nav>`;
}
/* يرسم الشريط في مضيفه */
let moreOff = null;
export function renderSectionTabs(host, store) {
  if (!host) return;
  moreOff?.(); moreOff = null;
  host.innerHTML = sectionTabsHtml(store);
  /* T5: «المزيد ▾» قائمة روابط عادية (ul/li، دور الرابط باقٍ)؛ تُغلق بالنقر خارجها أو Esc أو Tab خارجها، وباختيار بند */
  const d = host.querySelector('[data-hub-more]');
  if (!d) return;
  const close = (e) => { if (!d.isConnected) { off(); return; } if (!e || !d.contains(e.target)) d.open = false; };
  const key = (e) => { if (e.key === 'Escape' && d.open) { d.open = false; d.querySelector('summary')?.focus(); } };
  const off = moreOff = () => { document.removeEventListener('click', close, true); document.removeEventListener('keydown', key); };
  document.addEventListener('click', close, true);
  document.addEventListener('keydown', key);
  d.querySelectorAll('.hub-more-a').forEach(a => a.addEventListener('click', () => { d.open = false; }));
  /* ومغادرة القائمة بـTab (التركيز خارجها) تغلقها كذلك */
  d.addEventListener('focusout', (e) => { if (d.open && !(e.relatedTarget && d.contains(e.relatedTarget))) d.open = false; });
}

/* قبل S-1 كانت الصفحات ترسم شريط المحفظة بنفسها؛ صار الغلاف يرسمه للأقسام كلها، فهذه للتوافق ولا ترسم شيئاً */
export function hubTabsHtml() { return ''; }
export function prependHubTabs() { /* الشريط في الغلاف (#section-tabs) */ }
