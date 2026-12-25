/**
 * components/filter-panel.js  (v6.14)
 * شريط فلاتر احترافي موحّد للمدار والشجرة ومهامي والداشبورد.
 *  - بحث يتسامح مع الهمزات (بتأخير خفيف أثناء الكتابة)
 *  - مفاتيح سريعة (toggle) لأكثر الأسئلة تكراراً: «ينتظر قراراً»، «متأخرة»…
 *  - قوائم اختيار متعدد في نافذة صغيرة، تصير ورقة سفلية على الجوال
 *  - شارات الفلاتر النشطة قابلة للإزالة، وعدّاد «١٢ من ٣٠»، ومسح الكل
 * الحالة بشكل filter-model.js: { q, sets, flags }، والمكوّن يعدّلها ثم يستدعي onChange.
 *  - مجموعة chip:true بلا قائمة: قيمتها من رابط قديم، وتُعرض شارة تُزال فقط
 * الصفحة قد تعيد رسم نفسها كاملة بعد كل تغيير؛ المكوّن يستعيد التركيز وموضع المؤشر.
 * N6: «مسح الفلاتر» يُبقي مفاتيح النطاق (scopeKeys: الكيان، المجلس، المحفظة، البراند، الجهة)،
 *     و«العروض» تحفظ رابط الصفحة الحالي باسم في هذا المتصفح (saved-views-model.js) وتفتحه وتعيد تسميته وتحذفه.
 */

import { NOUNS, beside } from '../ar.js';
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { activeCount } from '../filter-model.js';
import { loadViews, storeViews, addView, renameView, removeView, restoreView, safeHash } from '../saved-views-model.js';
import { toastSuccess, toastWarn, toastUndo } from './toast.js';

let lastFocus = null;   /* { id, pos, at } لاستعادة التركيز بعد إعادة الرسم */
let focusGroup = null;   /* P1b: زر الفلتر الذي يعود إليه التركيز بعد Esc */
let globalBound = false;

export function renderFilterPanel(host, opts) {
  const { id, state, search, groups = [], flags = [], onChange, scopeKeys = [] } = opts;
  state.sets ??= {}; state.flags ??= {};
  /* نافذة نُقلت إلى body (ورقة الجوال) ثم أُعيد رسم الشريط قبل إغلاقها: لا تبقى يتيمة فوق الصفحة */
  document.querySelectorAll('body > .fp-pop').forEach(p => { if (p._owner === id || !p._home?.isConnected) p.remove(); });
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
            <span>${esc(nm(o.label))}</span>${o.count != null ? `<small class="tnum">${o.count}</small>` : ''}
          </label></li>`).join('') || '<li class="fp-none">لا خيارات</li>'}</ul>
        <button type="button" class="btn sm primary fp-done" data-done>تم</button>
      </div>
    </div>`;
  };

  const pills = [];
  for (const g of groups) for (const v of state.sets[g.key] || []) {
    const o = g.options.find(x => String(x.value) === String(v));
    if (o) pills.push(`<button type="button" class="fp-pill" data-unset="${attr(g.key)}" data-v="${attr(v)}" aria-label="إزالة ${attr(nm(o.label))}">
      <span class="fp-pill-k">${esc(g.label)}:</span> ${esc(nm(o.label))} <span aria-hidden="true">✕</span></button>`);
  }
  const n = activeCount(state);
  const isScope = (k) => scopeKeys.includes(k);
  /* ما يمسحه «مسح الفلاتر»: كل شيء عدا النطاق */
  const nFilters = activeCount({ q: state.q, flags: state.flags,
    sets: Object.fromEntries(Object.entries(state.sets).filter(([k]) => !isScope(k))) });
  const viewsBtn = `<div class="fp-group fp-views">
      <button type="button" class="fp-gbtn" data-g="__views" aria-haspopup="true" aria-expanded="false">العروض<span class="fp-caret" aria-hidden="true">▾</span></button>
      <div class="fp-pop fp-vpop" data-pop="__views" hidden role="dialog" aria-label="العروض المحفوظة">
        <form class="fp-vsave" data-vsave>
          <label class="fp-vlbl" for="fp-vname-${attr(id)}">حفظ كعرض</label>
          <div class="fp-vrow"><input id="fp-vname-${attr(id)}" class="fp-vname" data-vname maxlength="60" placeholder="اسم العرض، مثل: المتأخر في النمو" autocomplete="off">
          <button type="submit" class="btn sm primary">حفظ</button></div>
          <small class="fp-vhint">يحفظ الرابط الحالي بفلاتره في هذا المتصفح فقط</small>
        </form>
        <div class="fp-pop-head"><b>العروض المحفوظة</b></div>
        <ul class="fp-vlist" data-vlist></ul>
      </div>
    </div>`;

  host.innerHTML = `
    <div class="fp-row">
      ${search ? `<label class="fp-search"><span aria-hidden="true">⌕</span>
        <input type="search" data-q value="${attr(state.q || '')}" placeholder="${attr(search.placeholder || 'بحث…')}" aria-label="${attr(search.placeholder || 'بحث')}"></label>` : ''}
      ${flags.length ? `<div class="fp-flags" role="group" aria-label="فلاتر سريعة">${flags.map(f => `
        <button type="button" class="fp-flag${state.flags[f.key] ? ' on' : ''}${f.tone ? ' t-' + attr(f.tone) : ''}" data-flag="${attr(f.key)}" aria-pressed="${!!state.flags[f.key]}">
          ${esc(f.label)}${f.count != null ? `<span class="tnum">${f.count}</span>` : ''}</button>`).join('')}</div>` : ''}
      ${groups.some(g => !g.chip) ? `<div class="fp-groups">${groups.filter(g => !g.chip).map(groupBtn).join('')}</div>` : ''}
      <span class="fp-tail">
        <span class="fp-count tnum" data-count aria-live="polite"></span>
        ${nFilters ? '<button type="button" class="fp-link fp-clear" data-clear>مسح الفلاتر</button>' : ''}
        ${viewsBtn}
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
  pops.forEach(p => { p._home = p.parentElement; p._owner = id; });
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
    if (willOpen && pop.dataset.pop === '__views') drawViews(pop);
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
  /* P1b (mob-09): Esc يعيد التركيز إلى زر الفلتر الفاتح، ولو أعاد التطبيق رسم الصفحة (focusGroup أدناه) */
  host._fpEsc = () => {
    const g = pops.find(p => !p.hidden)?.dataset.pop;
    if (g) focusGroup = { id, g, at: Date.now() };
    commit();
    if (g) host.querySelector(`[data-g="${CSS.escape(g)}"]`)?.focus();
  };
  if (focusGroup?.id === id && Date.now() - focusGroup.at < 1500) host.querySelector(`[data-g="${CSS.escape(focusGroup.g)}"]`)?.focus({ preventScroll: true });
  host.querySelectorAll('[data-done]').forEach(b => b.addEventListener('click', commit));
  host.querySelectorAll('[data-gclear]').forEach(b => b.addEventListener('click', () => {
    delete state.sets[b.dataset.gclear]; closeAll(); fire();
  }));
  host._fpCommit = commit;
  if (!globalBound) {
    globalBound = true;
    document.addEventListener('click', () => document.querySelectorAll('[data-fp]').forEach(h => h._fpCommit?.()));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') document.querySelectorAll('[data-fp]').forEach(h => (h._fpEsc || h._fpCommit)?.());
    });
  }

  host.querySelectorAll('[data-unset]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.unset;
    state.sets[k] = (state.sets[k] || []).filter(v => v !== b.dataset.v);
    if (!state.sets[k].length) delete state.sets[k];
    fire();
  }));
  host.querySelector('[data-clear]')?.addEventListener('click', () => {
    state.q = ''; state.flags = {};
    state.sets = Object.fromEntries(Object.entries(state.sets).filter(([k, v]) => isScope(k) && v?.length));
    fire();
  });

  /* ─── العروض المحفوظة ─── */
  const vpop = pops.find(p => p.dataset.pop === '__views');
  vpop?.querySelector('[data-vsave]').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = vpop.querySelector('[data-vname]');
    const r = addView(loadViews(), inp.value, location.hash);
    if (!r.ok) { toastWarn(r.error); inp.focus(); return; }
    if (!storeViews(r.list)) { toastWarn('تعذّر الحفظ في هذا المتصفح'); return; }
    inp.value = '';
    toastSuccess(r.replaced ? `حُدّث العرض «${r.view.name}»` : `حُفظ العرض «${r.view.name}»`);
    drawViews(vpop);
  });
  vpop?.querySelector('[data-vlist]').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const vid = b.closest('[data-vid]').dataset.vid;
    const list = loadViews();
    const v = list.find(x => x.id === vid);
    if (!v) { drawViews(vpop); return; }
    if (b.dataset.act === 'open') return openView(v.hash);
    if (b.dataset.act === 'ren') return drawViews(vpop, vid);
    if (b.dataset.act === 'del') {
      const idx = list.indexOf(v);
      storeViews(removeView(list, vid).list);
      drawViews(vpop);
      toastUndo(`حُذف العرض «${v.name}»`, () => { storeViews(restoreView(loadViews(), v, idx)); if (!vpop.hidden) drawViews(vpop); });
    }
  });
  vpop?.querySelector('[data-vlist]').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target.closest('[data-vren]');
    const r = renameView(loadViews(), f.dataset.vren, f.querySelector('input').value);
    if (!r.ok) { toastWarn(r.error); return; }
    storeViews(r.list); drawViews(vpop);
  });
  vpop?.querySelector('[data-vlist]').addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && e.target.closest('[data-vren]')) { e.stopPropagation(); drawViews(vpop); }
  });

  return {
    setCount(shown, total, noun = '') {   /* noun: نص، أو صيغ العدد [مفرد، مثنى، جمع، تمييز] من ar.js */
      const el = host.querySelector('[data-count]');
      if (!el) return;
      const tx = noun ? ' ' + (NOUNS[noun] || Array.isArray(noun) ? beside(total, noun) : noun) : '';
      el.textContent = total == null ? '' : n ? `${shown} من ${total}${tx}` : `${total}${tx}`;
      el.classList.toggle('none', n > 0 && shown === 0);
    }
  };
}

/* يرسم قائمة العروض؛ editId: العرض الذي يُعاد تسميته الآن */
function drawViews(pop, editId = null) {
  const ul = pop.querySelector('[data-vlist]');
  const list = loadViews();
  const cur = location.hash;
  ul.innerHTML = list.length ? list.map(v => v.id === editId ? `
    <li data-vid="${attr(v.id)}"><form class="fp-vrow" data-vren="${attr(v.id)}">
      <input class="fp-vname" maxlength="60" value="${attr(v.name)}" aria-label="الاسم الجديد">
      <button type="submit" class="btn sm primary">حفظ</button></form></li>` : `
    <li class="fp-vitem${v.hash === cur ? ' on' : ''}" data-vid="${attr(v.id)}">
      <button type="button" class="fp-vopen" data-act="open" title="${attr(v.hash)}">${esc(nm(v.name))}${v.hash === cur ? ' <small>(الحالي)</small>' : ''}</button>
      <button type="button" class="fp-link" data-act="ren" aria-label="إعادة تسمية ${attr(v.name)}">تسمية</button>
      <button type="button" class="fp-link fp-vdel" data-act="del" aria-label="حذف ${attr(v.name)}">حذف</button>
    </li>`).join('') : '<li class="fp-none">لا عروض محفوظة بعد. اضبط الفلاتر ثم احفظها باسم.</li>';
  if (editId) { const i = ul.querySelector('[data-vren] input'); i?.focus(); i?.select(); }
}

/* يفتح العرض بالرابط نفسه تماماً، وبعد التحقق منه (المخزَّن غير موثوق) */
export function openView(hash) {
  const h = safeHash(hash);
  if (!h) { toastWarn('رابط العرض غير صالح'); return false; }
  document.querySelectorAll('[data-fp]').forEach(x => x._fpCommit?.());
  if (location.hash === h) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = h;
  return true;
}
