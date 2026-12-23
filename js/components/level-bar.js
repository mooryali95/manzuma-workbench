/**
 * components/level-bar.js (V1 «شريط المستوى»)
 * بجوار الشعار: «📍 منظومة قيمة ▾ › <كيان> ▾ › <براند> ▾» و«× عودة إلى منظومة قيمة» داخل الكيان.
 * هو أداة النطاق الوحيدة، ويعكس موطن الصفحة الحالية.
 * بلا كيانات: «منظومة قيمة» ودعوة لطيفة «أنشئ أول كيان» / «رتّب المجالس في كيانات» إلى معالج الهيكل (setup).
 * كل فتات (crumb) يعود إلى مستواه، وكل ▾ يفتح قائمة: تحت «منظومة قيمة» الكيانات، وتحت الكيان براندات الكيان
 * (org_id أو wb_brand_orgs)، وتحت البراند براندات الكيان نفسه للتبديل.
 * فلتر الصفحة (مجلس أو محفظة) يظهر بعد الشريط رقاقةً صغيرة بـ✕، وليس مستوى.
 * لوحة المفاتيح: Enter/Space/↓ يفتح، ↑↓ Home End للتنقل، Enter للاختيار، Esc يغلق ويعيد التركيز.
 * على 390px: أيقونة الجذر 📍 واسم المستوى الحالي؛ النقر على أيهما يفتح ورقة سفلية بالمستويات الثلاثة.
 * العقد: renderLevelBar(el, { full, level, view, outside, filter, setup:{text,href}|null, onPick(level), onClearFilter() }).
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { levelTrail, orgsList, brandsOfOrg, TOP_NAME } from '../level-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

let menu = null;   /* القائمة المفتوحة الوحيدة */
let focusNext = null;   /* بعد اختيار مستوى: التركيز على فتاته بعد إعادة الرسم */

function closeMenu(focusBack = true) {
  if (!menu) return;
  const { el, btn, onDoc, onKey, backdrop, overflow } = menu;
  menu = null;
  el.remove();
  if (backdrop) { backdrop.remove(); document.body.style.overflow = overflow; }
  document.removeEventListener('pointerdown', onDoc, true);
  document.removeEventListener('keydown', onKey, true);
  btn?.setAttribute('aria-expanded', 'false');
  if (focusBack) btn?.focus();
}
export const closeLevelMenu = () => closeMenu(false);

const narrow = () => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 640px)').matches;

function openMenu(btn, items, label, onPick, { sheet = false } = {}) {
  closeMenu(false);
  const el = document.createElement('div');
  el.className = 'lv-menu' + (sheet ? ' is-sheet' : '');
  /* الورقة السفلية حوار مشروط (aria-modal) يضم القائمة؛ القائمة العادية menu مباشرة */
  el.setAttribute('role', sheet ? 'dialog' : 'menu');
  el.setAttribute('aria-label', label);
  if (sheet) el.setAttribute('aria-modal', 'true');
  const inner = items.length
    ? items.map((it, i) => it.head
      ? `<div class="lv-mh" role="presentation">${esc(it.head)}</div>`
      : `<button type="button" role="menuitemradio" class="lv-mi${it.current ? ' is-current' : ''}" aria-checked="${it.current ? 'true' : 'false'}" tabindex="-1" data-i="${i}">${it.dot ? `<i class="lv-dot" style="background:${attr(it.dot)}" aria-hidden="true"></i>` : ''}<span>${esc(nm(it.name))}</span>${it.hint ? `<small>${esc(it.hint)}</small>` : ''}</button>`).join('')
    : '<div class="lv-mh" role="presentation">لا عناصر</div>';
  el.innerHTML = sheet ? `<div role="menu" aria-label="${attr(label)}">${inner}</div>` : inner;
  let backdrop = null, overflow = '';
  if (sheet) {
    backdrop = document.createElement('div');
    backdrop.className = 'lv-backdrop';
    backdrop.setAttribute('aria-hidden', 'true');
    document.body.appendChild(backdrop);
    overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';   /* قفل تمرير الصفحة خلف الورقة */
  }
  document.body.appendChild(el);
  if (!sheet) {
    const r = btn.getBoundingClientRect();
    const w = Math.min(280, window.innerWidth - 16);
    el.style.width = w + 'px';
    el.style.top = Math.round(r.bottom + 4 + window.scrollY) + 'px';
    /* RTL: محاذاة الحافة اليمنى للزر، داخل الشاشة */
    const right = Math.max(8, Math.min(window.innerWidth - r.right, window.innerWidth - w - 8));
    el.style.right = Math.round(right) + 'px';
  }
  const opts = [...el.querySelectorAll('.lv-mi')];
  const focusAt = (n) => { if (!opts.length) return; const k = (n + opts.length) % opts.length; opts[k].focus(); };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('.lv-mi');
    if (!b) return;
    const it = items[Number(b.dataset.i)];
    closeMenu(false);
    onPick(it);
  });
  const onKey = (e) => {
    if (!menu) return;
    const i = opts.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); focusAt(i + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusAt(i < 0 ? -1 : i - 1); }
    else if (e.key === 'Home') { e.preventDefault(); focusAt(0); }
    else if (e.key === 'End') { e.preventDefault(); focusAt(-1); }
    else if (e.key === 'Tab') {
      e.preventDefault();
      if (sheet) focusAt(e.shiftKey ? (i < 0 ? -1 : i - 1) : i + 1);   /* الورقة: التركيز يدور داخلها */
      else closeMenu(true);   /* القائمة: التركيز يعود إلى الزر لا يضيع */
    }
  };
  /* النقر على الزر نفسه (أو داخله) يتركه لمستمع النقر فيُغلق بالتبديل */
  const onDoc = (e) => { if (!el.contains(e.target) && !btn.contains(e.target)) closeMenu(false); };
  document.addEventListener('pointerdown', onDoc, true);
  document.addEventListener('keydown', onKey, true);
  btn.setAttribute('aria-expanded', 'true');
  menu = { el, btn, onDoc, onKey, backdrop, overflow };
  const cur = opts.findIndex(o => o.classList.contains('is-current'));
  focusAt(cur >= 0 ? cur : 0);
}

/* بنود القائمة لكل مستوى */
function itemsFor(kind, full, level, orgs) {
  if (kind === 'top') {
    return [{ name: TOP_NAME, hint: 'كل الكيانات', level: { orgId: null, brandId: null }, current: !level.orgId },
      ...(orgs.length ? [{ head: 'الكيانات' }] : []),
      ...orgs.map(o => ({ name: o.name, level: { orgId: o.id, brandId: null }, current: level.orgId === o.id && !level.brandId }))];
  }
  const brands = brandsOfOrg(full, level.orgId);
  return [{ name: 'كل الكيان', hint: 'بلا براند', level: { orgId: level.orgId, brandId: null }, current: !level.brandId },
    ...(brands.length ? [{ head: 'البراندات' }] : []),
    ...brands.map(b => ({ name: b.name, dot: b.color, hint: b.primary ? '' : 'مرتبط', level: { orgId: level.orgId, brandId: b.id }, current: level.brandId === b.id }))];
}

/* الورقة السفلية (390px): المستويات الثلاثة معاً */
function sheetItems(full, level, orgs) {
  const out = [{ head: 'المستوى' }, { name: TOP_NAME, hint: 'كل الكيانات', level: { orgId: null, brandId: null }, current: !level.orgId }];
  if (orgs.length) out.push({ head: 'الكيانات' }, ...orgs.map(o => ({ name: o.name, level: { orgId: o.id, brandId: null }, current: level.orgId === o.id && !level.brandId })));
  if (level.orgId) {
    const brands = brandsOfOrg(full, level.orgId);
    if (brands.length) out.push({ head: 'البراندات' }, ...brands.map(b => ({ name: b.name, dot: b.color, hint: b.primary ? '' : 'مرتبط', level: { orgId: level.orgId, brandId: b.id }, current: level.brandId === b.id })));
  }
  return out;
}

/* canOrg: كيان لا يراه الحساب لا يُذكر في القائمة ولا الورقة */
export function renderLevelBar(el, { full, level, view = '', outside = '', filter = null, setup = null, canOrg = () => true, onPick, onClearFilter } = {}) {
  if (!el) return;
  const orgs = orgsList(full).filter(o => canOrg(o.id));
  const trail = levelTrail(full, level || {});
  /* S2: تحديث تلقائي بالمستوى نفسه لا يغلق قائمة أو ورقة مفتوحة */
  const sig = JSON.stringify([trail.map(t => t.id), filter?.text || '', setup?.text || '', outside || '', orgs.map(o => o.id + o.name), level?.orgId ? brandsOfOrg(full, level.orgId).map(b => b.id + b.name) : []]);
  if (menu && el.contains(menu.btn) && el.dataset.sig === sig) return;
  closeMenu(false);
  el.dataset.sig = sig;
  const last = trail.length - 1;
  const hasBrands = (lv) => brandsOfOrg(full, lv).length > 0;
  const crumb = (t, k) => {
    const isLast = k === last;
    /* ▾: تحت «منظومة قيمة» الكيانات دائماً؛ تحت الكيان والبراند البراندات إن وُجدت */
    const menuKind = t.level === 'top' ? 'top' : (hasBrands(level.orgId) ? 'brand' : '');
    const showDrop = t.level === 'top' ? orgs.length > 0 : !!menuKind;
    return `<li class="lv-li${isLast ? ' is-last' : ''}" data-level="${t.level}">
      ${k ? '<span class="lv-sep" aria-hidden="true">›</span>' : ''}
      <button type="button" class="lv-crumb" data-lv-crumb="${t.level}" data-id="${attr(t.id || '')}"${isLast ? ' aria-current="location"' : ''}>${esc(nm(t.name))}</button>
      ${showDrop ? `<button type="button" class="lv-drop" data-lv-menu="${menuKind}" data-from="${t.level}" aria-haspopup="menu" aria-expanded="false" aria-label="${attr(t.level === 'top' ? 'اختر الكيان' : 'اختر البراند')}"><span aria-hidden="true">▾</span></button>` : ''}
    </li>`;
  };
  el.dataset.depth = String(last);
  el.dataset.outside = outside ? '1' : '';
  const cur = trail[last];
  el.innerHTML = `<span class="lv-pin" aria-hidden="true">📍</span>
    <button type="button" class="lv-more" data-lv-more aria-haspopup="menu" aria-expanded="false" aria-label="المستوى الحالي: ${attr(cur.name)} — اختر المستوى"><span aria-hidden="true">📍</span></button>
    <ol class="lv-trail" aria-label="مسار المستوى">${trail.map(crumb).join('')}</ol>
    ${level?.orgId ? `<button type="button" class="lv-home" data-lv-home>× عودة إلى ${esc(TOP_NAME)}</button>` : ''}
    ${setup ? `<a class="lv-setup" data-lv-setup href="${attr(setup.href)}">＋ ${esc(setup.text)}</a>` : ''}
    ${filter ? `<span class="lv-filter" data-kind="${attr(filter.kind || '')}"><span class="lv-ftag">فلتر الصفحة:</span> <span class="lv-fname">${esc(filter.text)}</span><button type="button" class="scope-x" data-scope-x aria-label="إزالة فلتر الصفحة (${attr(filter.text)})" title="إزالة الفلتر">✕</button></span>` : ''}
    ${outside ? `<span class="lv-note">${esc(outside)}</span>` : ''}`;
  el.setAttribute('aria-label', 'المستوى: ' + trail.map(t => t.name).join(' › '));
  const openSheet = (b) => {
    if (menu?.btn === b) { closeMenu(true); return; }
    openMenu(b, sheetItems(full, level || {}, orgs), 'اختر المستوى', (it) => pick(onPick, it.level), { sheet: true });
  };
  el.querySelectorAll('[data-lv-crumb]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.lvCrumb;
    if (b.getAttribute('aria-current')) { if (narrow()) openSheet(b); return; }
    if (k === 'top') pick(onPick, { orgId: null, brandId: null });
    else if (k === 'org') pick(onPick, { orgId: level.orgId, brandId: null });
  }));
  el.querySelectorAll('[data-lv-menu]').forEach(b => {
    const open = () => {
      if (menu?.btn === b) { closeMenu(true); return; }
      const kind = b.dataset.lvMenu;
      openMenu(b, itemsFor(kind, full, level || {}, orgs), kind === 'top' ? 'الكيانات' : 'البراندات', (it) => pick(onPick, it.level));
    };
    b.addEventListener('click', open);
    b.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); open(); } });
  });
  el.querySelector('[data-lv-more]')?.addEventListener('click', (e) => openSheet(e.currentTarget));
  el.querySelector('[data-lv-home]')?.addEventListener('click', () => pick(onPick, { orgId: null, brandId: null }));
  el.querySelector('[data-scope-x]')?.addEventListener('click', () => { focusNext = 'last'; onClearFilter?.(); });
  if (focusNext) {
    focusNext = null;
    const target = [...el.querySelectorAll('.lv-crumb')].find(b => b.getClientRects().length && b.hasAttribute('aria-current'));
    target?.focus({ preventScroll: true });
  }
}
/* يُستدعى قبل الانتقال حين يختار المستخدم من الشريط */
const pick = (fn, lv) => { focusNext = 'last'; fn?.(lv); };
