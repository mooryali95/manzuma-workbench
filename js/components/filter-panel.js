/**
 * components/filter-panel.js  (v6.14)
 * شريط فلاتر احترافي موحّد للمدار والشجرة ومهامي والداشبورد.
 *  - بحث يتسامح مع الهمزات (بتأخير خفيف أثناء الكتابة)
 *  - مفاتيح سريعة (toggle) لأكثر الأسئلة تكراراً: «ينتظر قراراً»، «متأخرة»…
 *  - قوائم اختيار متعدد في نافذة صغيرة، تصير ورقة سفلية على الجوال
 *  - شارات الفلاتر النشطة قابلة للإزالة، وعدّاد «١٢ من ٣٠»، ومسح الكل
 * الحالة بشكل filter-model.js: { q, sets, flags }، والمكوّن يعدّلها ثم يستدعي onChange.
 * الصفحة قد تعيد رسم نفسها كاملة بعد كل تغيير؛ المكوّن يستعيد التركيز وموضع المؤشر.
 */

import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { activeCount } from '../filter-model.js';

let lastFocus = null;   /* { id, pos, at } لاستعادة التركيز بعد إعادة الرسم */
let globalBound = false;

export function renderFilterPanel(host, opts) {
  const { id, state, search, groups = [], flags = [], onChange } = opts;
  state.sets ??= {}; state.flags ??= {};
  host.classList.add('fp');
  host.setAttribute('role', 'search');
  host.dataset.fp = id;

  const groupBtn = (g) => {
    const sel = state.sets[g.key] || [];
    return `<div class="fp-group">
      <button type="button" class="fp-gbtn${sel.length ? ' on' : ''}" data-g="${attr(g.key)}" aria-haspopup="true" aria-expanded="false">
        ${esc(g.label)}${sel.length ? `<span class="fp-n tnum">${sel.length}</span>` : ''}<span class="fp-caret" aria-hidden="true">▾</span>
      </button>
      <div class="fp-pop" data-pop="${attr(g.key)}" hidden role="dialog" aria-label="${attr(g.label)}">
        <div class="fp-pop-head"><b>${esc(g.label)}</b>
          ${sel.length ? `<button type="button" class="fp-link" data-gclear="${attr(g.key)}">مسح</button>` : ''}</div>
        <ul class="fp-opts">${g.options.map(o => `
          <li><label class="fp-opt">
            <input type="checkbox" data-gk="${attr(g.key)}" value="${attr(o.value)}" ${sel.includes(String(o.value)) ? 'checked' : ''}>
            ${o.dot ? `<i class="fp-dot" style="--c:${attr(o.dot)}"></i>` : ''}
            <span>${esc(o.label)}</span>${o.count != null ? `<small class="tnum">${o.count}</small>` : ''}
          </label></li>`).join('') || '<li class="fp-none">لا خيارات</li>'}</ul>
        <button type="button" class="btn sm primary fp-done" data-done>تم</button>
      </div>
    </div>`;
  };

  const pills = [];
  for (const g of groups) for (const v of state.sets[g.key] || []) {
    const o = g.options.find(x => String(x.value) === String(v));
    if (o) pills.push(`<button type="button" class="fp-pill" data-unset="${attr(g.key)}" data-v="${attr(v)}" aria-label="إزالة ${attr(o.label)}">
      <span class="fp-pill-k">${esc(g.label)}:</span> ${esc(o.label)} <span aria-hidden="true">✕</span></button>`);
  }
  const n = activeCount(state);

  host.innerHTML = `
    <div class="fp-row">
      ${search ? `<label class="fp-search"><span aria-hidden="true">⌕</span>
        <input type="search" data-q value="${attr(state.q || '')}" placeholder="${attr(search.placeholder || 'بحث…')}" aria-label="${attr(search.placeholder || 'بحث')}"></label>` : ''}
      ${flags.length ? `<div class="fp-flags" role="group" aria-label="فلاتر سريعة">${flags.map(f => `
        <button type="button" class="fp-flag${state.flags[f.key] ? ' on' : ''}${f.tone ? ' t-' + attr(f.tone) : ''}" data-flag="${attr(f.key)}" aria-pressed="${!!state.flags[f.key]}">
          ${esc(f.label)}${f.count != null ? `<span class="tnum">${f.count}</span>` : ''}</button>`).join('')}</div>` : ''}
      ${groups.length ? `<div class="fp-groups">${groups.map(groupBtn).join('')}</div>` : ''}
      <span class="fp-tail">
        <span class="fp-count tnum" data-count aria-live="polite"></span>
        ${n ? '<button type="button" class="fp-link fp-clear" data-clear>مسح الفلاتر</button>' : ''}
      </span>
    </div>
    ${pills.length ? `<div class="fp-pills">${pills.join('')}</div>` : ''}`;

  const fire = () => onChange?.(state);

  /* البحث: تأخير خفيف ثم إعادة الرسم مع استعادة التركيز */
  const q = host.querySelector('[data-q]');
  if (q) {
    let t = null;
    q.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(() => {
        state.q = q.value;
        lastFocus = { id, pos: q.selectionStart, at: Date.now() };
        fire();
      }, 180);
    });
    if (lastFocus?.id === id && Date.now() - lastFocus.at < 1500) {
      q.focus();
      try { q.setSelectionRange(lastFocus.pos, lastFocus.pos); } catch {}
      lastFocus = null;
    }
  }

  host.querySelectorAll('[data-flag]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.flag;
    state.flags[k] = !state.flags[k];
    if (!state.flags[k]) delete state.flags[k];
    fire();
  }));

  let dirty = false;
  /* على الجوال تصير النافذة ورقة سفلية؛ تُنقل إلى body لأن حركة دخول الصفحة
     (transform) تجعل position:fixed نسبياً لحاوية الصفحة لا للشاشة */
  const pops = [...host.querySelectorAll('.fp-pop')];
  pops.forEach(p => { p._home = p.parentElement; });
  const sheet = () => window.matchMedia?.('(max-width:640px)').matches;
  const closeAll = () => pops.forEach(p => {
    p.hidden = true;
    if (p.parentElement !== p._home) p._home.appendChild(p);
    host.querySelector(`[data-g="${CSS.escape(p.dataset.pop)}"]`)?.setAttribute('aria-expanded', 'false');
  });
  host.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    if (dirty) return commit();   /* تبديل القائمة يطبّق ما اختير في السابقة أولاً */
    const pop = pops.find(p => p.dataset.pop === b.dataset.g);
    const willOpen = pop.hidden;
    closeAll();
    if (willOpen && sheet()) document.body.appendChild(pop);
    pop.hidden = !willOpen;
    b.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) pop.querySelector('input')?.focus({ preventScroll: true });
  }));
  pops.forEach(pop => pop.addEventListener('click', (e) => e.stopPropagation()));

  /* الاختيار داخل النافذة يُجمَّع ويُطبَّق عند الإغلاق، فلا تُعاد الصفحة مع كل نقرة */
  host.querySelectorAll('[data-gk]').forEach(cb => cb.addEventListener('change', () => {
    const k = cb.dataset.gk;
    const cur = new Set(state.sets[k] || []);
    cb.checked ? cur.add(cb.value) : cur.delete(cb.value);
    state.sets[k] = [...cur];
    if (!state.sets[k].length) delete state.sets[k];
    dirty = true;
  }));
  const commit = () => { closeAll(); if (dirty) { dirty = false; fire(); } };
  host.querySelectorAll('[data-done]').forEach(b => b.addEventListener('click', commit));
  host.querySelectorAll('[data-gclear]').forEach(b => b.addEventListener('click', () => {
    delete state.sets[b.dataset.gclear]; closeAll(); fire();
  }));
  host._fpCommit = commit;
  if (!globalBound) {
    globalBound = true;
    document.addEventListener('click', () => document.querySelectorAll('[data-fp]').forEach(h => h._fpCommit?.()));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') document.querySelectorAll('[data-fp]').forEach(h => h._fpCommit?.());
    });
  }

  host.querySelectorAll('[data-unset]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.unset;
    state.sets[k] = (state.sets[k] || []).filter(v => v !== b.dataset.v);
    if (!state.sets[k].length) delete state.sets[k];
    fire();
  }));
  host.querySelector('[data-clear]')?.addEventListener('click', () => {
    state.q = ''; state.sets = {}; state.flags = {};
    fire();
  });

  return {
    setCount(shown, total, noun = '') {
      const el = host.querySelector('[data-count]');
      if (!el) return;
      el.textContent = n && total != null ? `${shown} من ${total}${noun ? ' ' + noun : ''}` : (total != null ? `${total}${noun ? ' ' + noun : ''}` : '');
      el.classList.toggle('none', n > 0 && shown === 0);
    }
  };
}
