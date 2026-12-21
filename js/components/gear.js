/**
 * components/gear.js (v6.48)
 * زر ⚙ واحد لكل عنصر يجمع أفعاله (فتح، تعديل، نقل، أرشفة، حذف…) بدل صف أزرار.
 * قائمة بنمط role="menu": تُفتح بالنقر أو Enter، وتُتنقّل بالأسهم وHome/End، وEsc يغلقها ويعيد التركيز للزر.
 * موضعها ثابت (position:fixed) فلا يقصّها جدول أو بطاقة، وتنقلب لأعلى قرب أسفل الشاشة.
 * الفعل الخطر (الحذف) آخر القائمة بعد فاصل وبلون مميز.
 *
 *   gearHtml([{ a:'edit', icon:'✎', label:'تعديل' }, { sep:true }, { a:'delete', icon:'🗑', label:'حذف…', danger:true }], 'اسم العنصر', { id })
 *   wireGears(container, (action, data, gearEl) => …)   // data = dataset الزر (id, k, …)
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

let open = null;        /* { pop, btn } */
let wired = false;

/* inButton: داخل عنصر <button> (بطاقات الورشة) لا يجوز زر داخل زر، فتُرسم عناصر span بدور button */
export function gearHtml(actions, label, data = {}, { size = '', inButton = false } = {}) {
  const tag = inButton ? 'span' : 'button';
  const btnAttrs = inButton ? 'role="button" tabindex="0"' : 'type="button"';
  const items = actions.filter(Boolean);
  if (!items.some(x => x.a)) return '';
  const ds = Object.entries(data).map(([k, v]) => ` data-${k}="${attr(v)}"`).join('');
  return `<span class="gear${size ? ' gear-' + size : ''}"${ds}>
    <${tag} ${btnAttrs} class="gear-btn" aria-haspopup="menu" aria-expanded="false" title="خيارات" aria-label="خيارات «${attr(label)}»">⚙</${tag}>
    <span class="gear-pop" role="menu" aria-label="خيارات «${attr(label)}»" hidden>
      <span class="gear-title" aria-hidden="true">${esc(nm(label))}</span>
      ${items.map(x => x.sep ? '<span class="gear-sep" role="separator"></span>'
        : `<${tag} ${inButton ? '' : 'type="button" '}role="menuitem" tabindex="-1" class="gear-item${x.danger ? ' danger' : ''}" data-ga="${attr(x.a)}"${x.hint ? ` title="${attr(x.hint)}"` : ''}>
            <span class="gear-ic" aria-hidden="true">${x.icon || ''}</span><span>${esc(x.label)}</span></${tag}>`).join('')}
    </span></span>`;
}

function place(btn, pop) {
  pop.hidden = false;
  pop.style.visibility = 'hidden';
  const r = btn.getBoundingClientRect();
  const w = pop.offsetWidth, h = pop.offsetHeight;
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  /* RTL: تنفتح القائمة من حافة الزر اليمنى نحو اليسار، وتُحصر داخل الشاشة */
  const left = Math.min(Math.max(8, r.right - w), vw - w - 8);
  const below = r.bottom + 6 + h <= vh - 8 || r.top - 6 - h < 8;
  pop.style.left = left + 'px';
  pop.style.top = (below ? r.bottom + 6 : r.top - 6 - h) + 'px';
  pop.style.visibility = '';
}

export function closeGear(focusBtn = false) {
  if (!open) return;
  const { pop, btn, home } = open;
  pop.hidden = true;
  home?.appendChild(pop);   /* يعود إلى مكانه بعد نقله إلى body */
  btn.setAttribute('aria-expanded', 'false');
  btn.closest('.gear')?.classList.remove('on');
  open = null;
  if (focusBtn) btn.focus();
}

function openGear(btn) {
  if (open?.btn === btn) { closeGear(); return; }
  closeGear();
  const home = btn.closest('.gear');
  const pop = home.querySelector('.gear-pop');
  /* إلى body: أسلاف فيها transform أو overflow تقصّ position:fixed أو تزيحه */
  document.body.appendChild(pop);
  pop._gear = home;
  place(btn, pop);
  btn.setAttribute('aria-expanded', 'true');
  home.classList.add('on');
  open = { pop, btn, home };
  pop.querySelector('.gear-item')?.focus();
}

function wireGlobal() {
  if (wired) return;
  wired = true;
  document.addEventListener('click', (e) => { if (open && !open.pop.contains(e.target) && !open.btn.contains(e.target)) closeGear(); }, true);
  window.addEventListener('resize', () => closeGear());
  window.addEventListener('scroll', (e) => { if (open && !open.pop.contains(e.target)) closeGear(); }, true);
  window.addEventListener('hashchange', () => closeGear());
  /* القائمة المفتوحة في body: اختيار عنصر يُرسل لمعالج حاويته */
  document.addEventListener('click', (e) => {
    const item = e.target.closest?.('.gear-pop .gear-item');
    if (!item || !open || !open.pop.contains(item)) return;
    e.preventDefault(); e.stopPropagation();
    const gear = open.home, container = gear._container;
    closeGear(true);
    container?._gearHandler?.(item.dataset.ga, { ...gear.dataset }, gear);
  });
  document.addEventListener('keydown', (e) => {
    if (!open) return;
    const it = e.target.closest?.('.gear-item');
    if (it && it.tagName !== 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); it.click(); return; }
    const items = [...open.pop.querySelectorAll('.gear-item')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeGear(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); items[0]?.focus(); }
    else if (e.key === 'End') { e.preventDefault(); items[items.length - 1]?.focus(); }
    else if (e.key === 'Tab') closeGear();
  }, true);
}

/* يربط كل أزرار ⚙ داخل container. handler(action, dataset, gearEl) */
export function wireGears(container, handler) {
  wireGlobal();
  if (!container) return;
  /* الحاوية قد تبقى بين الرسمات (جذر التطبيق): المستمع مرة واحدة، والمعالج الأحدث دائماً */
  container._gearHandler = handler;
  if (container.dataset.gears === '1') return;
  container.dataset.gears = '1';
  container.addEventListener('click', (e) => {
    const btn = e.target.closest('.gear-btn');
    if (!btn) return;
    /* داخل رابط أو بطاقة قابلة للنقر: لا تفتح الصفحة */
    e.preventDefault(); e.stopPropagation();
    btn.closest('.gear')._container = container;
    openGear(btn);
  });
  container.addEventListener('keydown', (e) => {
    const b = e.target.closest?.('.gear-btn'), it = e.target.closest?.('.gear-item');
    if (b && e.key === 'ArrowDown') { e.preventDefault(); openGear(b); }
    /* عناصر span (داخل بطاقة زر): Enter أو مسافة تفعّلها كالأزرار */
    else if ((b || it) && b?.tagName !== 'BUTTON' && it?.tagName !== 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault(); e.stopPropagation(); (b || it).click();
    }
  });
}
