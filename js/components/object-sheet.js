/**
 * components/object-sheet.js (v6.62)
 * «ورقة الإجراءات» لكائن واحد: قائمة منبثقة على سطح المكتب، وورقة سفلية على ≤640px.
 * الرأس: الاسم والمسار (المجلس › المحفظة) وعدد الأبناء. البنود من ADMIN_ACTIONS بمجموعات ثابتة الترتيب،
 * والمنطقة الخطرة أخيراً بلون --danger. لوحة المفاتيح: الأسهم وEnter وEsc، وحصر التركيز، وإعادته عند الإغلاق.
 * الأفعال الهدّامة تمر حصراً بـ confirmImpact (impact-dialog.js).
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { actionsFor, findObject, impactOf, pathOf, childrenLabel, KIND_LABEL, statusFor, inheritedReason } from '../admin-model.js';
import { STATUS_LABEL } from '../lifecycle-model.js';
import { escapeText as esc } from '../utils.js';
import { toastSuccess, toastError, toastInfo } from './toast.js';
import { guardEdit } from './edit-guard.js';

let current = null;

export function closeObjectSheet() {
  if (!current) return;
  const { el, backdrop, prevFocus, onKey } = current;
  document.removeEventListener('keydown', onKey, true);
  el.remove(); backdrop.remove();
  current = null;
  /* v6.62: إن زال العنصر السابق (لوحة الأوامر) يعود التركيز إلى المحتوى الرئيس */
  try {
    const t = prevFocus?.isConnected ? prevFocus : document.querySelector('main, #app, [role="main"]');
    if (t && !prevFocus?.isConnected && !t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
    t?.focus?.();
  } catch { /* عنصر زال */ }
}

const isMobile = () => typeof matchMedia === 'function' && matchMedia('(max-width: 640px)').matches;

export function openObjectSheet({ store, router, kind, id, anchor = null, auth = null, onDone = null }) {
  closeObjectSheet();
  const state = store.full || store.state;
  const obj = findObject(state, kind, id);
  if (!obj) { toastError('العنصر غير موجود'); return null; }
  const im = impactOf(store, kind, id);
  const groups = actionsFor(store, kind, obj, auth);
  const path = pathOf(state, kind, obj);
  const kids = childrenLabel(im);
  const mobile = isMobile();
  /* v6.64: شارة الحالة، وملاحظة الإخفاء الموروث */
  const st = statusFor(store, kind, obj);
  const badge = st.own === 'paused' ? `<span class="badge-paused">${STATUS_LABEL.paused}</span>`
    : st.own === 'archived' ? `<span class="badge-archived">${STATUS_LABEL.archived}</span>` : '';
  const inherited = st.inheritedFrom && st.effective !== st.own
    ? (st.effective === 'archived' ? inheritedReason(st) : `${STATUS_LABEL.paused} تبعاً لـ«${nm(st.inheritedFrom.name)}»`) : '';

  const backdrop = document.createElement('div');
  const anchored = !mobile && !!anchor?.getBoundingClientRect;
  /* v6.62: بلا مرساة على سطح المكتب تتوسّط الورقة الشاشة مع تعتيم الخلفية */
  backdrop.className = 'os-backdrop' + (mobile || !anchored ? ' os-dim' : '');
  const el = document.createElement('div');
  el.className = 'os-sheet' + (mobile ? ' os-bottom' : ' os-pop');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', `إجراءات ${KIND_LABEL[kind] || ''} «${im.name}»`);
  el.innerHTML = `
    <header class="os-head">
      <div class="os-kind">${esc(KIND_LABEL[kind] || '')}</div>
      <div class="os-name">${esc(nm(im.name))} ${badge}</div>
      ${inherited ? `<div class="os-inherit">${esc(inherited)}</div>` : ''}
      ${path.length ? `<div class="os-path">${path.map(esc).join(' <span aria-hidden="true">›</span> ')}</div>` : ''}
      ${kids ? `<div class="os-kids">${esc(kids)}</div>` : ''}
    </header>
    <div class="os-list" role="menu">
      ${groups.map((g, gi) => `${gi ? '<div class="os-sep" role="separator"></div>' : ''}
        <div class="os-group os-g-${g.group}" role="group">
          ${g.items.map(a => `<button type="button" role="menuitem" class="os-item${g.group === 'danger' ? ' danger' : ''}"
              data-a="${esc(a.id)}"${a.id === 'merge' ? ' data-needs-online="merge"' : ''} ${a.ok ? '' : 'aria-disabled="true"'}>
              <span class="os-ic" aria-hidden="true">${esc(a.icon || '')}</span>
              <span class="os-lbl">${esc(a.label)}</span>
              ${a.ok ? '' : `<span class="os-why">${esc(a.reason)}</span>`}
            </button>`).join('')}
        </div>`).join('')}
    </div>`;
  document.body.append(backdrop, el);

  if (!mobile && anchor?.getBoundingClientRect) {
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth || 280, h = el.offsetHeight || 300;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w));
    const top = r.bottom + 6 + h > window.innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6;
    el.style.left = left + 'px'; el.style.top = top + 'px';
  } else if (!mobile) {
    const w = el.offsetWidth || 290, h = el.offsetHeight || 300;
    el.style.left = Math.max(8, (window.innerWidth - w) / 2) + 'px';
    el.style.top = Math.max(8, (window.innerHeight - h) / 3) + 'px';
  }

  const items = () => [...el.querySelectorAll('.os-item')];
  const focusAt = (i) => { const l = items(); if (l.length) l[(i + l.length) % l.length].focus(); };
  const onKey = (e) => {
    if (!current) return;
    const l = items(), i = l.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeObjectSheet(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); focusAt(i + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusAt(i < 0 ? -1 : i - 1); }
    else if (e.key === 'Home') { e.preventDefault(); focusAt(0); }
    else if (e.key === 'End') { e.preventDefault(); focusAt(-1); }
    else if (e.key === 'Tab') {      /* حصر التركيز داخل الورقة */
      e.preventDefault(); focusAt(e.shiftKey ? i - 1 : i + 1);
    }
  };
  document.addEventListener('keydown', onKey, true);
  backdrop.addEventListener('click', closeObjectSheet);
  current = { el, backdrop, prevFocus: anchor || document.activeElement, onKey };
  guardEdit(el, { close: closeObjectSheet });

  el.addEventListener('click', (e) => {
    const b = e.target.closest('.os-item');
    if (!b) return;
    const a = groups.flatMap(g => g.items).find(x => x.id === b.dataset.a);
    if (!a) return;
    if (!a.ok) { toastInfo(a.reason); return; }
    closeObjectSheet();
    runAdminAction(a.id, { store, router, kind, obj, onDone }).catch(err => {
      if (err?.code !== 'PROPOSAL_SUBMITTED') toastError('تعذّر التنفيذ: ' + (err?.message || err));
    });
  });
  focusAt(0);
  return el;
}

/**
 * v6.80: ورقة معلومات بالغلاف نفسه (منبثقة على سطح المكتب، سفلية على ≤640px) — «لماذا يرى هذا؟».
 * html موثوق يبنيه المستدعي مهرَّباً. Esc والخلفية تغلقانها، والتركيز يعود إلى المرساة.
 */
export function openInfoSheet({ title, kicker = '', html = '', anchor = null, cls = '' }) {
  closeObjectSheet();
  const mobile = isMobile();
  const backdrop = document.createElement('div');
  backdrop.className = 'os-backdrop os-dim';
  const el = document.createElement('div');
  el.className = 'os-sheet os-info' + (mobile ? ' os-bottom' : ' os-pop') + (cls ? ' ' + cls : '');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', title);
  el.innerHTML = `<header class="os-head">${kicker ? `<div class="os-kind">${esc(kicker)}</div>` : ''}
      <div class="os-name">${esc(title)}</div>
      <button type="button" class="os-close btn ghost sm" aria-label="إغلاق">✕</button></header>
    <div class="os-body">${html}</div>`;
  document.body.append(backdrop, el);
  if (!mobile) {
    const w = el.offsetWidth || 360, h = el.offsetHeight || 300;
    el.style.left = Math.max(8, (window.innerWidth - w) / 2) + 'px';
    el.style.top = Math.max(8, (window.innerHeight - h) / 4) + 'px';
  }
  const onKey = (e) => { if (current && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeObjectSheet(); } };
  document.addEventListener('keydown', onKey, true);
  backdrop.addEventListener('click', closeObjectSheet);
  el.querySelector('.os-close').addEventListener('click', closeObjectSheet);
  current = { el, backdrop, prevFocus: anchor || document.activeElement, onKey };
  guardEdit(el, { close: closeObjectSheet });
  el.querySelector('.os-close').focus();
  return el;
}

/* تنفيذ بند: يعيد استعمال النماذج القائمة (تحميل كسول كي لا تُحمَّل الواجهات الثقيلة مبكراً) */
export async function runAdminAction(a, { store, router, kind, obj, onDone = null }) {
  const done = () => { onDone?.(); router?.refresh?.(); };
  /* v6.64: الحذف ودورة الحياة والدمج لكل الأنواع عبر «أثر الإجراء» والمتجر */
  if (['delete', 'pause', 'resume', 'archive', 'restore', 'merge'].includes(a)) {
    const { confirmImpact } = await import('./impact-dialog.js');
    return confirmImpact({ store, router, kind, ids: [obj.id], action: a, onDone: done });
  }
  /* v6.65: الترتيب خطوة لأعلى أو لأسفل بين الإخوة، بالمسار نفسه للسحب (فجوات + «تراجع») */
  if (a === 'up' || a === 'down') {
    const [{ orderSiblings }, { moveBy }, { commitOrder }] = await Promise.all([
      import('../admin-model.js'), import('../order-model.js'), import('./reorder.js')]);
    const sib = orderSiblings(store, kind, obj);
    const next = moveBy(sib.keys, sib.key, a === 'up' ? -1 : 1);
    return commitOrder(store, sib.table, sib.rows, next, { onDone: done, keyOf: sib.keyOf });
  }
  if (kind === 'member' && a === 'remove-member') {
    await store.actRemoveMember(obj.formation_id, obj.individual_id);
    toastSuccess(`أُزيل «${obj.name_ar}» من التشكيل`);
    return done();
  }
  if (a === 'copy-link') {
    const url = location.origin + location.pathname + linkHash(kind, obj);
    try { await navigator.clipboard.writeText(url); toastSuccess('نُسخ الرابط'); } catch { toastInfo(url); }
    return;
  }
  if (a === 'open') return openObj(router, kind, obj);
  if (kind === 'portfolio' && a === 'edit') {
    const { portfolioForm } = await import('../views/portfolios.js');
    return portfolioForm(store, obj, done);
  }
  if (kind === 'line') {
    const ca = await import('./concept-actions.js');
    if (a === 'edit') { const { openEditConceptModal } = await import('../views/portfolio.js'); return openEditConceptModal(store, router, obj); }
    if (a === 'move') return ca.moveConcept(store, obj, done);
  }
  if (kind === 'work' && a === 'edit') {
    const [{ itemRecord }, { openEditItemModal }] = await Promise.all([import('./item-gear.js'), import('../views/portfolio.js')]);
    return openEditItemModal(store, router, itemRecord(store, obj._tb, obj.id));
  }
  /* T4: نموذج المجلس نفسه في مكانه (كان يفتح صفحة المجالس وحدها) */
  if (kind === 'council' && a === 'edit') return (await import('../views/councils.js')).councilForm(store, router, obj);
}

function openObj(router, kind, obj) {
  if (!router) return;
  if (kind === 'portfolio') return router.navigate('portfolio', { pf: obj.id });
  if (kind === 'line') return router.navigate('concept', { id: obj.id });
  if (kind === 'work') return router.navigate('item', { id: obj.id });
  if (kind === 'council') return router.navigate('council', { id: obj.id });
  if (kind === 'brand') return router.navigate('brands', { b: obj.id });
  if (kind === 'formation' || kind === 'member') return router.navigate('workbench');
}
function linkHash(kind, obj) {
  const q = (k, v) => `?${k}=${encodeURIComponent(v)}`;
  return kind === 'portfolio' ? '#portfolio' + q('pf', obj.id) : kind === 'line' ? '#concept' + q('id', obj.id)
    : kind === 'work' ? '#item' + q('id', obj.id) : kind === 'brand' ? '#brands' + q('b', obj.id) : kind === 'formation' ? '#workbench' : kind === 'council' ? '#council' + q('id', obj.id) : '#councils?f_o=';
}
