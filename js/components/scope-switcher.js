/**
 * components/scope-switcher.js (v6.60، v6.61: كل المجالس + مثبّتة مدمجة أسفل القائمة)
 * «مبدّل الشارة» (المفهوم §3): لوحة منبثقة على الحاسوب (≥641px) وورقة سفلية على الجوال (≤640px).
 * النموذج من js/scope-model.js ويُحسب مرة لكل فتح؛ البحث يعيد الحساب بتأخير 80ms.
 * دعم الوصول: combobox + listbox مع aria-activedescendant، ↑↓ Home End Enter Esc،
 * الورقة role=dialog aria-modal مع حصر التركيز، والتركيز يعود إلى الشارة عند الإغلاق.
 * العقد: openScopeSwitcher({ store, router, anchor, access, onClose }) و closeScopeSwitcher().
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { scopeModel, getPinned, togglePin, getRecent, pushRecent } from '../scope-model.js';
import { setScope, currentScope as scopeNow } from '../scope.js';
import { dropContextCouncil } from '../filters.js';   /* R6 */   /* U1: الكتابة الوحيدة للنطاق (تتابع تنازلي ويُحفظ) */
import { count, verb } from '../ar.js';
import { icon } from '../icons.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { HEALTH_LABEL } from '../health-model.js';

const MAX_ROWS = 200;
let S = null;   /* الحالة المفتوحة الوحيدة */

const isSheet = () => typeof matchMedia === 'function' && matchMedia('(max-width: 640px)').matches;
/* v6.60: الصفة تطابق المعدود (مشروعان متأخران، 3 مشاريع متأخرة) */
const LATE_F = ['مشروع متأخر', 'مشروعان متأخران', 'مشاريع متأخرة', 'مشروعاً متأخراً'];
const ACTIVE_F = ['مشروع نشط', 'مشروعان نشطان', 'مشاريع نشطة', 'مشروعاً نشطاً'];
const lateLabel = (n) => count(n, LATE_F);

/* U1: نفس مصدر الشارة (الرابط ثم المحفوظ) */
function currentScope() {
  const sc = scopeNow(S?.store);
  return { pf: sc.pfId || null, council: sc.councilIds?.length === 1 ? sc.councilIds[0] : null, org: sc.orgId || null };
}

function healthBar(h) {
  const total = h.late + h.at_risk + h.on_track + h.noplan;
  if (!total) return '<span class="ss-bar ss-bar-empty" aria-hidden="true"></span>';
  const seg = (k) => h[k] ? `<i class="ss-seg ${k}" style="flex:${h[k]}"></i>` : '';
  const tip = ['late', 'at_risk', 'on_track', 'noplan'].filter(k => h[k]).map(k => `${HEALTH_LABEL[k]}: ${h[k]}`).join(' · ');
  return `<span class="ss-bar" title="${attr(tip)}" aria-hidden="true">${seg('late')}${seg('at_risk')}${seg('on_track')}${seg('noplan')}</span>`;
}

/* ─── الرسم ─────────────────────────────────────────────────── */
function pfRow(r, idx, group) {
  const id = `ss-o-${idx}`;
  return `<li class="ss-row ss-pf${r.current ? ' is-current' : ''}" role="option" id="${id}" aria-selected="false"${r.current ? ' aria-current="true"' : ''}
      data-act="pf" data-id="${attr(r.id)}" data-group="${group}">
    <i class="ss-dot" style="background:${attr(r.color || 'var(--ink-4)')}" aria-hidden="true"></i>
    <span class="ss-name">${esc(nm(r.name))}${group !== 'council' && r.councilName ? `<small>${esc(nm(r.councilName))}</small>` : ''}</span>
    ${r.paused ? '<span class="badge-paused">موقوف</span>' : ''}
    ${healthBar(r.health)}
    ${r.late ? `<span class="ss-late" title="${attr(lateLabel(r.late))}">${r.late}</span>` : ''}
    <span class="ss-active" title="${attr(count(r.active, ACTIVE_F))}">${r.active}</span>
    ${r.current ? '<span class="ss-check" aria-hidden="true">✓</span><span class="sr-only">(الحالية)</span>' : ''}
    ${r.pinned ? '<span class="sr-only">(مثبّتة)</span>' : ''}
    <span class="ss-star${r.pinned ? ' on' : ''}" data-pin="${attr(r.id)}" aria-hidden="true"
      title="${r.pinned ? 'إلغاء التثبيت (Ctrl+Enter)' : 'تثبيت (Ctrl+Enter)'}">${r.pinned ? '★' : '☆'}</span>
  </li>`;
}

function render() {
  const m = S.model;
  const q = S.query.trim();
  let i = 0, rows = 0;
  const out = [];
  const take = () => rows++ < MAX_ROWS;

  /* v6.71: المسار بأربعة مستويات: المجموعة ← الكيان ← المجلس ← المحفظة */
  if (S.trailEl) S.trailEl.innerHTML = m.trail.map((t, k) => `${k ? '<span class="ss-sep" aria-hidden="true">←</span>' : ''}<button type="button" class="ss-crumb${k === m.trail.length - 1 ? ' is-current' : ''}" data-crumb="${t.level}" data-id="${attr(t.id || '')}"${k === m.trail.length - 1 ? ' aria-current="true"' : ''}>${esc(nm(t.name))}</button>`).join('');
  if (!q) {
    out.push(`<li class="ss-row ss-all" role="option" id="ss-o-${i++}" aria-selected="false" data-act="all">
      <span class="ss-ic" aria-hidden="true">${icon('board')}</span>
      <span class="ss-name">كل المحافظ <small>${esc([count(m.allPortfolios.councils, ['مجلس', 'مجلسان', 'مجالس', 'مجلساً']), count(m.allPortfolios.count, 'portfolio') + (m.allPortfolios.paused ? ` (منها ${count(m.allPortfolios.paused, 'portfolio')} ${verb(m.allPortfolios.paused, ['موقوفة', 'موقوفتان', 'موقوفة'])})` : ''), count(m.allPortfolios.works, ['عمل', 'عملان', 'أعمال', 'عملاً'])].join(' · '))}</small></span>
      ${m.allPortfolios.late ? `<span class="ss-late">${m.allPortfolios.late}</span><small class="ss-sum">${esc(lateLabel(m.allPortfolios.late))}</small>` : ''}
      <span class="ss-go" aria-hidden="true">←</span></li>`);
    if (m.dataWarnings.length) {
      out.push(`<li class="ss-row ss-warn" role="option" id="ss-o-${i++}" aria-selected="false" data-act="warn">
        <span class="ss-name">تنبيه بيانات (${m.dataWarnings.length})<small>${esc(m.dataWarnings.slice(0, 2).map(w => w.label).join(' · '))}</small></span>
        <span class="ss-go" aria-hidden="true">←</span></li>`);
    }
    if (m.recent.length) {
      out.push(`<li class="ss-h" role="presentation">الأخيرة</li>`);
      m.recent.forEach(r => take() && out.push(pfRow(r, i++, 'recent')));
    }
    if (m.orgs.length) {
      out.push(`<li class="ss-h" role="presentation">الكيانات <small>${esc(count(m.orgs.length, 'org'))}</small></li>`);
      for (const o of m.orgs) {
        out.push(`<li class="ss-row ss-org${o.current ? ' is-current' : ''}" role="option" id="ss-o-${i++}" aria-selected="false"${o.current ? ' aria-current="true"' : ''} data-act="org" data-id="${attr(o.id)}">
          <span class="ss-ic" aria-hidden="true">${icon('org')}</span>
          <span class="ss-name">${esc(nm(o.name))}<small>${esc(count(o.councils, ['مجلس', 'مجلسان', 'مجالس', 'مجلساً']))}</small></span>
          ${o.late ? `<span class="ss-late" title="${attr(lateLabel(o.late))}">${o.late}</span>` : ''}
          ${o.current ? '<span class="ss-check" aria-hidden="true">✓</span><span class="sr-only">(الحالي)</span>' : ''}
          <a class="ss-home" href="#org?o=${attr(encodeURIComponent(o.id))}" data-home="${attr(o.id)}">بيت الكيان</a></li>`);
      }
    }
    const curOrg = m.orgs.find(o => o.current);
    const shownCouncils = m.councils.filter(c => !curOrg || c.orgId === curOrg.id);
    out.push(`<li class="ss-h" role="presentation">المجالس <small>${esc(count(shownCouncils.length, ['مجلس', 'مجلسان', 'مجالس', 'مجلساً']))}</small></li>`);
    for (const c of shownCouncils) {
      const has = c.portfolios.length > 0;
      const open = has && (S.open.has(c.id) ? S.open.get(c.id) : c.open);
      const works = count(c.works, ['عمل', 'عملان', 'أعمال', 'عملاً']);
      /* v6.61: المجلس بلا محافظ يظهر بسطر خافت بدل إخفائه */
      const sub = has ? `${count(c.pfCount, 'portfolio')} · ${works}` : (c.empty ? 'لا محافظ ولا أعمال' : `لا محافظ — ${works}`);
      out.push(`<li class="ss-row ss-council${has ? '' : ' ss-nopf'}${c.current ? ' is-current' : ''}" role="option" id="ss-o-${i++}" aria-selected="false"${has ? ` aria-expanded="${open}"` : ''}${c.current ? ' aria-current="true"' : ''} data-act="council" data-id="${attr(c.id)}">
        ${has ? `<span class="ss-chev${open ? ' open' : ''}" data-toggle="${attr(c.id)}" aria-hidden="true">‹</span>` : '<span class="ss-chev ss-chev-none" aria-hidden="true"></span>'}
        <span class="ss-name">${c.icon ? `<span aria-hidden="true">${esc(c.icon)}</span> ` : ''}${esc(nm(c.name))}<small>${esc(sub)}</small></span>
        ${has ? '' : healthBar(c.loose.health)}
        ${c.late ? `<span class="ss-late" title="${attr(lateLabel(c.late))}">${c.late}</span>` : ''}
        ${c.current ? '<span class="ss-check" aria-hidden="true">✓</span><span class="sr-only">(الحالي)</span>' : ''}</li>`);
      if (open) c.portfolios.forEach(r => take() && out.push(pfRow(r, i++, 'council')));
    }
    /* v6.61: المثبّتة صف مدمج صغير أسفل المجالس، ويختفي حين لا يوجد تثبيت */
    if (m.pinned.length) {
      out.push(`<li role="presentation" class="ss-pins"><span class="ss-pins-h" aria-hidden="true">★ المثبّتة</span>${m.pinned.slice(0, 9).map(r =>
        `<button type="button" tabindex="-1" class="ss-chip${r.current ? ' is-current' : ''}" role="option" id="ss-o-${i++}" aria-selected="false" data-act="pf" data-id="${attr(r.id)}" aria-label="${attr(r.name + ' (مثبّتة)')}">
          <i class="ss-dot" style="background:${attr(r.color || 'var(--ink-4)')}" aria-hidden="true"></i>${esc(nm(r.name))}${r.late ? `<span class="ss-late">${r.late}</span>` : ''}</button>`).join('')}</li>`);
    }
  } else {
    const pfs = m.portfolios, cs = m.councils, ps = m.projects;
    if (pfs.length) {
      out.push(`<li class="ss-h" role="presentation">المحافظ</li>`);
      pfs.forEach(r => take() && out.push(pfRow(r, i++, 'search')));
    }
    if (m.orgs.length) {
      out.push(`<li class="ss-h" role="presentation">الكيانات</li>`);
      m.orgs.forEach(o => take() && out.push(`<li class="ss-row ss-org" role="option" id="ss-o-${i++}" aria-selected="false" data-act="org" data-id="${attr(o.id)}">
        <span class="ss-name">${esc(nm(o.name))}</span><span class="ss-go" aria-hidden="true">←</span></li>`));
    }
    const nq = cs.filter(c => c.name);
    if (nq.length) {
      out.push(`<li class="ss-h" role="presentation">المجالس</li>`);
      nq.forEach(c => take() && out.push(`<li class="ss-row ss-council" role="option" id="ss-o-${i++}" aria-selected="false" data-act="council" data-id="${attr(c.id)}">
        <span class="ss-name">${esc(nm(c.name))}<small>${esc(count(c.portfolios.length, 'portfolio'))}</small></span>${c.late ? `<span class="ss-late">${c.late}</span>` : ''}<span class="ss-go" aria-hidden="true">←</span></li>`));
    }
    if (ps.length) {
      out.push(`<li class="ss-h" role="presentation">المشاريع</li>`);
      ps.forEach(p => take() && out.push(`<li class="ss-row ss-proj" role="option" id="ss-o-${i++}" aria-selected="false" data-act="item" data-id="${attr(p.id)}">
        <i class="ss-hdot ${p.health}" title="${attr(HEALTH_LABEL[p.health] || '')}" aria-hidden="true"></i>
        <span class="ss-name">${esc(nm(p.name))}<small>${esc([p.councilName, p.pfName].filter(Boolean).join(' › '))}</small></span></li>`));
    }
    if (!pfs.length && !nq.length && !ps.length && !m.orgs.length) out.push(`<li class="ss-empty" role="presentation">لا نتائج — جرّب اسم المجلس</li>`);
  }
  S.list.innerHTML = out.join('');
  S.options = [...S.list.querySelectorAll('[role="option"]')];
  setActive(Math.min(S.active, S.options.length - 1), false);
  /* v6.60: إعلان عدد النتائج لقارئ الشاشة أثناء البحث */
  if (S.status) S.status.textContent = q ? (S.options.length ? count(S.options.length, ['نتيجة', 'نتيجتان', 'نتائج', 'نتيجة']) : 'لا نتائج') : '';
}

function setActive(n, scroll = true) {
  S.options.forEach(o => { o.classList.remove('is-active'); o.setAttribute('aria-selected', 'false'); });
  S.active = n;
  const o = S.options[n];
  if (!o) { S.input.removeAttribute('aria-activedescendant'); return; }
  o.classList.add('is-active'); o.setAttribute('aria-selected', 'true');
  S.input.setAttribute('aria-activedescendant', o.id);
  if (scroll) o.scrollIntoView?.({ block: 'nearest' });
}

function recompute() {
  const cur = currentScope();
  S.model = scopeModel(S.store, { pinned: getPinned(),
    recent: getRecent(), query: S.query, currentPf: cur.pf, currentCouncil: cur.council, currentOrg: cur.org, access: S.access });
}

/* ─── الأفعال ─────────────────────────────────────────────────── */
function go(fn) {
  /* في الورقة: نرجع حالة التاريخ المدفوعة أولاً ثم ننتقل، كي لا يبتلع «الرجوع» الانتقال */
  if (S?.pushed) { S.pending = fn; history.back(); return; }
  closeScopeSwitcher(); fn();
}

function activate(el) {
  if (!el) return;
  const act = el.dataset.act, id = el.dataset.id, r = S.router, st = S.store;   /* go() يُغلق المبدّل (S=null) قبل التنفيذ */
  const nav = (view, params) => r?.navigate ? r.navigate(view, params) : (location.hash = view + (params ? '?' + new URLSearchParams(params) : ''));
  if (act === 'pf') { pushRecent(id); setScope(st, { pf: [id] }); go(() => nav('portfolio', { pf: id })); }
  /* R6: على «كل المحافظ» فلتر المجلس وسم السياق xc؛ «الكل» والكيان يسقطانه كما يسقطان مجلس النطاق */
  else if (act === 'all') { dropContextCouncil(); go(() => nav('board', setScope(st, {}))); }   /* «الكل» صريح يمسح المحفوظ */
  else if (act === 'council') go(() => nav('board', setScope(st, { c: [id] })));
  else if (act === 'org') { dropContextCouncil(); go(() => nav('board', setScope(st, { o: [id] }))); }   /* الكيان يمسح المجلس والمحفظة */
  else if (act === 'item') go(() => nav('item', { id }));
  else if (act === 'warn') go(() => nav('councils'));
}

function toggleCouncil(id) {
  const c = S.model.councils.find(x => x.id === id);
  const open = S.open.has(id) ? S.open.get(id) : !!c?.open;
  S.open.set(id, !open);
  render();
}

/* v6.60: التثبيت بلوحة المفاتيح (Ctrl/⌘+Enter) مع إعلان */
function pinActive() {
  const o = S.options[S.active];
  if (o?.dataset.act !== 'pf') return;
  const id = o.dataset.id;
  const next = togglePin(id, { portfolios: S.store.full?.portfolios || [], access: S.access });
  recompute(); render();
  const k = S.options.findIndex(x => x.dataset.act === 'pf' && x.dataset.id === id);
  if (k >= 0) setActive(k);
  if (S.status) S.status.textContent = next.includes(id) ? 'ثُبّتت' : 'أُلغي التثبيت';
}

function onKey(e) {
  if (!S || e.defaultPrevented) return;
  const n = S.options.length;
  if (e.key === 'ArrowDown') { e.preventDefault(); setActive(n ? (S.active + 1) % n : 0); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(n ? (S.active - 1 + n) % n : 0); }
  else if (e.key === 'Home' && !S.input.value) { e.preventDefault(); setActive(0); }
  else if (e.key === 'End' && !S.input.value) { e.preventDefault(); setActive(n - 1); }
  else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); pinActive(); }
  else if (e.key === 'Enter') { e.preventDefault(); activate(S.options[S.active]); }
  else if (e.key === 'Escape') { e.preventDefault(); closeScopeSwitcher(); }
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && S.options[S.active]?.dataset.act === 'council' && !S.query) {
    /* RTL: ← يفتح المجلس و→ يطويه */
    const id = S.options[S.active].dataset.id;
    const c = S.model.councils.find(x => x.id === id);
    const open = S.open.has(id) ? S.open.get(id) : !!c?.open;
    if ((e.key === 'ArrowLeft') !== open) { e.preventDefault(); toggleCouncil(id); }
  }
  else if (e.key === 'Tab' && !S.sheet) {
    /* v6.60: في اللوحة المنبثقة يغلق Tab اللوحة ويعيد التركيز إلى الشارة (لا يضيع المكان) */
    e.preventDefault();
    closeScopeSwitcher({ focus: true });
  }
  else if (e.key === 'Tab' && S.sheet) {
    /* حصر التركيز داخل الورقة */
    const f = [...S.root.querySelectorAll('input,button:not([tabindex="-1"])')];
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
}

function position() {
  if (S.sheet || !S.anchor?.getBoundingClientRect) return;
  const r = S.anchor.getBoundingClientRect();
  const w = Math.min(460, innerWidth - 16);
  /* RTL: الحافة اليمنى للوحة تحت الحافة اليمنى للشارة، دون الخروج من الشاشة */
  const right = Math.max(8, Math.min(innerWidth - r.right, innerWidth - w - 8));
  Object.assign(S.panel.style, { top: `${Math.round(r.bottom + 6)}px`, right: `${Math.round(right)}px`, width: `${w}px` });
}

/* ─── الفتح والإغلاق ───────────────────────────────────────────── */
export function openScopeSwitcher({ store, router, anchor = null, access = null, onClose = null } = {}) {
  if (S) { closeScopeSwitcher(); return; }
  const sheet = isSheet();
  const root = document.createElement('div');
  root.className = `ss-root ${sheet ? 'ss-sheet-mode' : 'ss-pop-mode'}`;
  root.innerHTML = `
    <div class="ss-backdrop" data-close></div>
    <div class="ss-panel" ${sheet ? 'role="dialog" aria-modal="true"' : 'role="group"'} aria-label="تبديل النطاق">
      ${sheet ? '<div class="ss-handle" aria-hidden="true"><span></span></div>' : ''}
      <div class="ss-search">
        <input type="search" class="ss-input" role="combobox" aria-expanded="true" aria-controls="ss-list" aria-autocomplete="list"
          placeholder="ابحث عن محفظة أو مجلس أو مشروع" aria-describedby="ss-hint" aria-label="بحث في المحافظ والمجالس والمشاريع" autocomplete="off">
        ${sheet ? '<button type="button" class="ss-close" data-close aria-label="إغلاق">✕</button>' : ''}
      </div>
      <nav class="ss-trail" aria-label="مستويات النطاق: المجموعة ← الكيان ← المجلس ← المحفظة"></nav>
      <ul class="ss-list" id="ss-list" role="listbox" aria-label="النطاقات"><li class="ss-skel" role="presentation"></li><li class="ss-skel" role="presentation"></li></ul>
      <div class="ss-foot" id="ss-hint">↑↓ للتنقل · Enter للفتح · Ctrl+Enter للتثبيت · ثبّت ★ لتصل أسرع</div>
      <div class="sr-only" role="status" aria-live="polite"></div>
    </div>`;
  document.body.appendChild(root);
  S = { store, router, anchor, access, onClose, sheet, root, panel: root.querySelector('.ss-panel'),
        input: root.querySelector('.ss-input'), trailEl: root.querySelector('.ss-trail'), status: root.querySelector('[role="status"]'), list: root.querySelector('.ss-list'),
        query: '', active: 0, options: [], open: new Map(), timer: 0, pushed: false, pending: null };
  anchor?.setAttribute?.('aria-expanded', 'true');
  position();

  recompute(); render();

  S.input.addEventListener('input', () => {
    clearTimeout(S.timer);
    S.timer = setTimeout(() => { if (!S) return; S.query = S.input.value; S.active = 0; recompute(); render(); }, 80);
  });
  S.input.addEventListener('keydown', onKey);
  root.addEventListener('keydown', (e) => { if (!S || e.target === S.input) return; onKey(e); });
  /* v6.60: خروج التركيز من اللوحة والشارة يغلق اللوحة المنبثقة */
  root.addEventListener('focusout', (e) => {
    if (!S || S.sheet) return;
    const to = e.relatedTarget;
    if (to && !root.contains(to) && !anchor?.contains?.(to)) closeScopeSwitcher({ focus: false });
  });
  root.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-close]')) { closeScopeSwitcher(); return; }
    const pin = t.closest('[data-pin]');
    if (pin) {
      e.stopPropagation();
      const next = togglePin(pin.dataset.pin, { portfolios: store.full?.portfolios || [], access });
      recompute(); render(); S.status.textContent = next.includes(pin.dataset.pin) ? 'ثُبّتت' : 'أُلغي التثبيت';
      S.input.focus(); return;
    }
    const cr = t.closest('[data-crumb]');
    if (cr) {
      e.stopPropagation();
      const lv = cr.dataset.crumb, cid = cr.dataset.id;
      const nav = (view, params) => router?.navigate ? router.navigate(view, params) : (location.hash = view + (params ? '?' + new URLSearchParams(params) : ''));
      if (lv === 'group') go(() => nav('board', setScope(store, {})));
      else if (lv === 'org') go(() => nav('board', setScope(store, { o: [cid] })));   /* نفس وجهة صف الكيان */
      else if (lv === 'council') go(() => nav('board', setScope(store, { c: [cid] })));
      else if (lv === 'portfolio') go(() => nav('portfolio', { pf: cid }));
      return;
    }
    const home = t.closest('[data-home]');   /* v6.71: «بيت الكيان» رابط ثانوي في صف الكيان */
    if (home) {
      e.preventDefault(); e.stopPropagation();
      const id = home.dataset.home;
      go(() => router?.navigate ? router.navigate('org', { o: id }) : (location.hash = 'org?o=' + encodeURIComponent(id)));
      return;
    }
    const tg = t.closest('[data-toggle]');
    if (tg) { e.stopPropagation(); toggleCouncil(tg.dataset.toggle); return; }
    const opt = t.closest('[role="option"]');
    if (opt) activate(opt);
  });
  S.list.addEventListener('mousemove', (e) => {
    const o = e.target.closest('[role="option"]');
    const k = o ? S.options.indexOf(o) : -1;
    if (k >= 0 && k !== S.active) setActive(k, false);
  });

  S.onDocDown = (e) => { if (!S.sheet && !S.panel.contains(e.target) && !anchor?.contains?.(e.target)) closeScopeSwitcher(); };
  S.onResize = () => position();
  S.onPop = () => {
    if (!S) return;
    S.pushed = false;
    const fn = S.pending;
    closeScopeSwitcher();
    fn?.();
  };
  document.addEventListener('pointerdown', S.onDocDown, true);
  addEventListener('resize', S.onResize);
  if (sheet) {
    /* زر الرجوع يغلق الورقة */
    try { history.pushState({ scopeSheet: 1 }, ''); S.pushed = true; } catch {}
    addEventListener('popstate', S.onPop);
    bindSwipe();
  }
  requestAnimationFrame(() => { root.classList.add('is-open'); S?.input.focus(); });
}

function bindSwipe() {
  let y0 = null, dy = 0;
  const panel = S.panel;
  const down = (e) => { if (e.target.closest('.ss-handle') || (S.list.scrollTop <= 0 && e.target.closest('.ss-search'))) { y0 = e.clientY; dy = 0; panel.style.transition = 'none'; } };
  const move = (e) => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); panel.style.transform = `translateY(${dy}px)`; };
  const up = () => {
    if (y0 == null) return;
    y0 = null; panel.style.transition = ''; panel.style.transform = '';
    if (dy > 90) closeScopeSwitcher();
  };
  panel.addEventListener('pointerdown', down);
  panel.addEventListener('pointermove', move);
  panel.addEventListener('pointerup', up);
  panel.addEventListener('pointercancel', up);
}

export function closeScopeSwitcher({ focus = true } = {}) {
  if (!S) return;
  const s = S;
  S = null;
  clearTimeout(s.timer);
  document.removeEventListener('pointerdown', s.onDocDown, true);
  removeEventListener('resize', s.onResize);
  removeEventListener('popstate', s.onPop);
  if (s.pushed) { try { history.back(); } catch {} }
  s.root.classList.remove('is-open');
  setTimeout(() => s.root.remove(), 180);
  s.anchor?.setAttribute?.('aria-expanded', 'false');
  if (focus) {
    s.anchor?.focus?.();
    /* v6.60: الانتقال قد يعيد رسم الشارة؛ نعيد التركيز إلى الشارة الجديدة */
    setTimeout(() => {
      if (s.anchor?.isConnected) return;
      const a = document.getElementById('app-title');
      a?.setAttribute('aria-expanded', 'false'); a?.focus?.();
    }, 0);
  }
  s.onClose?.();
}

export const isScopeSwitcherOpen = () => !!S;
