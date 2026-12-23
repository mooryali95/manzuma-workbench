/**
 * components/entity-bar.js  (T4 «الكيان في الأعلى»)
 * اسم الكيان ملتصق أعلى الهاتف (≤640px، css/components.css): رابط واحد إلى صفحة الكيان.
 * في صفحة الكيان نفسها (own) لا يظهر إلا حين يخرج عنوانها من الشاشة، فلا يُقرأ الاسم مرتين.
 */
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

let seen = null, offline = null, last = null;

/* شريط «دون اتصال» ملتصق فوقه: ارتفاعه يُقاس ما دام في الصفحة */
function trackOffline() {
  const bar = document.querySelector('.offline-bar');
  if (!bar || offline?.bar === bar || !window.ResizeObserver) return;
  offline?.ro.disconnect();
  const ro = new ResizeObserver(() => document.body.style.setProperty('--offline-h', bar.isConnected ? bar.offsetHeight + 'px' : '0px'));
  ro.observe(bar);
  offline = { bar, ro };
}

/**
 * syncEntityBar({ org: {id, name}|null, own, open }) بعد كل رسم.
 * own: الصفحة صفحة هذا الكيان؛ open: يفتحها حساب المستخدم (وإلا نص).
 */
export function syncEntityBar({ org = null, own = false, open = true } = {}) {
  last = { org, own, open };
  const el = document.getElementById('entity-bar');
  if (!el) return;
  seen?.forEach(o => o.disconnect()); seen = null;
  trackOffline();
  const show = (on) => {
    if (own) el.dataset.over = on ? 'on' : 'off'; else delete el.dataset.over;
    document.body.toggleAttribute('data-ent-bar', !!org && on);
  };
  el.hidden = !org;
  if (!org) { el.innerHTML = ''; show(false); return; }
  const id = encodeURIComponent(org.id);
  el.innerHTML = open ? `<a href="#org?o=${id}&amp;f_o=${id}" data-entity-bar="${attr(org.id)}">${esc(org.name)}</a>` : `<span data-entity-bar="${attr(org.id)}">${esc(org.name)}</span>`;
  /* في صفحة الكيان الاسم يعيد إلى أعلاها */
  if (own) el.firstElementChild.addEventListener('click', (e) => { e.preventDefault(); window.scrollTo({ top: 0 }); });
  /* عنوان مرسوم فعلاً؛ وبلا عنوان يبقى الاسم ظاهراً */
  const h = own && window.IntersectionObserver ? [...document.querySelectorAll('#app-root [data-org-name], #app-root h1')].find(x => x.getClientRects().length) : null;
  if (!h) { own = false; show(true); return; }
  show(false);
  /* ويختفي ما دامت التبويبات تمر تحته، فلا يغطي أزرارها */
  let past = false, under = false;
  const nav = document.querySelector('#app-root [data-og-tabs]'), top = parseFloat(getComputedStyle(document.body).getPropertyValue('--offline-h')) || 0;
  const watch = (x, fn, opts) => { const o = new IntersectionObserver(([e]) => { if (h.isConnected) { fn(e); show(past && !under); } }, opts); o.observe(x); return o; };
  seen = [watch(h, e => { past = !e.isIntersecting && e.boundingClientRect.top < 0; })];
  if (nav) seen.push(watch(nav, e => { under = e.isIntersecting; }, { rootMargin: `0px 0px ${Math.ceil(top) + 44 - window.innerHeight}px 0px` }));
}
/* صفحة الكيان أعادت رسم نفسها (بحث أو فلتر) بلا موجّه: عنوانها عنصر جديد يُراقَب من جديد */
export const refreshEntityBar = () => { if (last?.own) syncEntityBar(last); };
