/**
 * components/reorder.js (v6.65)
 * إعادة الترتيب بالسحب وبلوحة المفاتيح لقائمة واحدة (مجالس، محافظ، خطوط، براندات، تشكيلات، أعضاء التشكيل وكياناته).
 *  • مقبض «⋮⋮» (.drag-handle) على كل صف [data-order-key]؛ أحداث المؤشر على المقبض وحده فلا يُعطَّل تمرير الصفحة
 *    (touch-action:none على المقبض فقط).
 *  • الفأرة: السحب فوراً. اللمس: بعد ضغط مطوّل 300ms (يُلغى إن تحرك الإصبع أكثر من 8px قبل المؤقت).
 *  • أثناء السحب: خط إدراج (.reorder-line) وتمرير آلي قرب حواف الحاوية أو الشاشة (48px)، وEsc يلغي.
 *  • لوحة المفاتيح: Alt+↑/↓ على الصف أو المقبض (لا تُعكس الأسهم في القوائم العمودية بالعربية).
 *  • الحفظ: commitOrder ← gappedPatch ← store.actReorder (تفاؤلي، استدعاء واحد) ← «تم الترتيب · تراجع».
 * منفصل عن drag-drop.js (النقل من المجمّع إلى التشكيل) كي لا يتعارضا.
 */

import { gappedPatch, snapshot, moveBy, reorder, keyOfTable, canReorder, withHiddenSiblings } from '../order-model.js';
import { toastUndo, toastInfo } from './toast.js';
import { softFail } from '../soft-fail.js';

const LONG_PRESS = 300, SLOP = 8, EDGE = 48;

/* الصلاحية المختصرة من المتجر: الكتابة في المجلس الحالي (المقترح لا يرتّب) */
export function reorderAuth(store) {
  const a = store?.auth;
  if (!a) return null;
  return { isOwner: !!a.isOwner, canWrite: !!store.canWrite && !store.isProposer, canPropose: !!store.isProposer };
}

/* يكتب الترتيب الجديد ويعرض «تراجع». rows: صفوف المجموعة الحالية؛ newIds: مفاتيحها بالترتيب الجديد */
export async function commitOrder(store, table, rows, newIds, { onDone = null, focusKey = null, keyOf = null } = {}) {
  const kf = keyOf || keyOfTable(table);
  /* الإخوة المخفيون (موقوف/خارج النطاق) يُبقون مواضعهم النسبية فلا يتعادلون مع المرئي بعد إعادة الترقيم */
  ({ rows, newIds } = withHiddenSiblings(table, rows, newIds, store?.full?.[table], kf));
  const patch = gappedPatch(rows, newIds, kf);
  if (!patch.length) return false;
  const changed = new Set(patch.map(p => p.key));
  const before = snapshot(rows, kf).filter(p => changed.has(p.key));
  await store.actReorder(table, patch, { before });
  const refresh = () => { onDone?.(); if (focusKey) refocus(table, focusKey); };
  refresh();
  toastUndo('تم الترتيب', async () => { await store.actReorder(table, before, { audit: false }); refresh(); });
  return true;
}

function refocus(table, key) {
  const go = () => {
    const sel = `[data-order-table="${cssEsc(table)}"] [data-order-key="${cssEsc(key)}"]`;
    const row = document.querySelector(sel);
    (row?.querySelector('.drag-handle') || row)?.focus?.({ preventScroll: false });
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(go)); else go();
}
const cssEsc = (s) => (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/["\\]/g, '\\$&');

export const handleHtml = (ok = true, reason = '') =>
  `<span class="drag-handle" role="button" tabindex="0" aria-label="اسحب لإعادة الترتيب" title="${ok ? 'اسحب لإعادة الترتيب، أو Alt+↑/↓' : reason}"${ok ? '' : ' aria-disabled="true"'}>⋮⋮</span>`;

function scrollParent(el) {
  for (let p = el?.parentElement; p && p !== document.body; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/**
 * wireReorderList(listEl, { store, table, rows, keyOf, onDone })
 * listEl: حاوية فيها صفوف [data-order-key] (أبناء مباشرون أو أحفاد). rows: صفوف البيانات بالترتيب نفسه.
 * يضيف المقبض إلى .order-slot داخل الصف إن وُجد، وإلا في أوله.
 */
export function wireReorderList(listEl, { store, table, rows = [], keyOf = null, onDone = null, auth = undefined } = {}) {
  if (!listEl) return;
  const kf = keyOf || keyOfTable(table);
  const perm = canReorder(auth === undefined ? reorderAuth(store) : auth, table);
  listEl.dataset.orderTable = table;
  const rowEls = () => [...listEl.querySelectorAll('[data-order-key]')].filter(r => r.closest('[data-order-table]') === listEl);
  const ids = () => rowEls().map(r => r.dataset.orderKey);
  /* الخانة الخاصة بالصف نفسه (لا خانة صف متداخل داخله، كالمحافظ تحت المجلس) */
  const own = (r, sel) => [...r.querySelectorAll(sel)].find(x => x.closest('[data-order-key]') === r);
  for (const r of rowEls()) {
    if (own(r, '.drag-handle')) continue;
    const slot = own(r, '.order-slot') || r;
    slot.insertAdjacentHTML('afterbegin', handleHtml(perm.ok, perm.reason));
  }
  if (rowEls().length < 2 && perm.ok) rowEls().forEach(r => r.querySelector('.drag-handle')?.setAttribute('data-alone', '1'));

  const commit = (newIds, focusKey) => commitOrder(store, table, rows, newIds, { onDone, focusKey, keyOf: kf }).catch(softFail('reorder:83'));

  /* ─── لوحة المفاتيح ─── */
  listEl.addEventListener('keydown', (e) => {
    const row = e.target.closest?.('[data-order-key]');
    if (!row || row.closest('[data-order-table]') !== listEl) return;
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault(); e.stopPropagation();
      if (!perm.ok) { toastInfo(perm.reason); return; }
      const k = row.dataset.orderKey;
      const next = moveBy(ids(), k, e.key === 'ArrowUp' ? -1 : 1);
      if (next.join('\n') !== ids().join('\n')) commit(next, k);
    }
  });

  /* ─── المؤشر ─── */
  listEl.addEventListener('click', (e) => {
    const h = e.target.closest?.('.drag-handle');
    if (!h) return;
    e.preventDefault(); e.stopPropagation();
    if (!perm.ok) toastInfo(perm.reason);
  }, true);
  if (!perm.ok) return;

  /* بطاقات الورشة قابلة للسحب إلى التشكيلات (drag-drop.js): المقبض لا يبدأ ذلك السحب ولا التقاط اللمس */
  listEl.addEventListener('touchstart', (e) => { if (e.target.closest?.('.drag-handle')) e.stopPropagation(); }, { capture: true, passive: true });
  listEl.addEventListener('dragstart', (e) => { if (listEl.classList.contains('is-reordering') || e.target.closest?.('.drag-handle')) e.preventDefault(); }, true);

  listEl.addEventListener('pointerdown', (e) => {
    const h = e.target.closest?.('.drag-handle');
    if (!h || h.closest('[data-order-table]') !== listEl) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const row = h.closest('[data-order-key]');
    if (!row) return;
    e.preventDefault();
    /* السحب الأصلي (HTML5) للبطاقة يُعطَّل ما دام المقبض مضغوطاً */
    const drag = row.getAttribute('draggable');
    if (drag !== null) {
      row.setAttribute('draggable', 'false');
      const back = () => { row.setAttribute('draggable', drag); document.removeEventListener('pointerup', back, true); document.removeEventListener('pointercancel', back, true); };
      document.addEventListener('pointerup', back, true);
      document.addEventListener('pointercancel', back, true);
    }
    const sx = e.clientX, sy = e.clientY;
    let timer = null;
    if (e.pointerType === 'mouse') start(e, h, row);
    else {
      const move = (ev) => { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > SLOP) cancel(); };
      const cancel = () => { clearTimeout(timer); h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', cancel); h.removeEventListener('pointercancel', cancel); };
      h.addEventListener('pointermove', move);
      h.addEventListener('pointerup', cancel);
      h.addEventListener('pointercancel', cancel);
      timer = setTimeout(() => { cancel(); try { navigator.vibrate?.(10); } catch {} start(e, h, row); }, LONG_PRESS);
    }
  });

  function start(e0, h, row) {
    const key = row.dataset.orderKey;
    const all = rowEls();
    const line = document.createElement('div');
    line.className = 'reorder-line';
    line.setAttribute('aria-hidden', 'true');
    document.body.appendChild(line);
    row.classList.add('is-dragging');
    listEl.classList.add('is-reordering');
    try { h.setPointerCapture(e0.pointerId); } catch {}
    const sc = scrollParent(listEl);
    let y = e0.clientY, x = e0.clientX, target = all.indexOf(row), raf = 0, done = false;

    /* قائمة عمودية أو صفوف ملتفّة (بطاقات الأعضاء): الموضع بترتيب القراءة، وخط الإدراج أفقي أو عمودي */
    const rtl = getComputedStyle(listEl).direction === 'rtl';
    const place = () => {
      const others = rowEls().filter(r => r !== row);
      const rects = others.map(r => r.getBoundingClientRect());
      const inline = rects.some((b, i) => i && Math.abs(b.top - rects[i - 1].top) < 4);
      let idx = others.length;
      for (let i = 0; i < others.length; i++) {
        const b = rects[i];
        if (!inline) { if (y < b.top + b.height / 2) { idx = i; break; } continue; }
        if (y < b.top) { idx = i; break; }
        if (y <= b.bottom && (rtl ? x > b.left + b.width / 2 : x < b.left + b.width / 2)) { idx = i; break; }
      }
      target = idx;
      const hasRef = !!others[idx];
      const b = (hasRef ? rects[idx] : rects[rects.length - 1]) || row.getBoundingClientRect();
      if (inline) {
        const edge = hasRef ? (rtl ? b.right + 1 : b.left - 3) : (rtl ? b.left - 3 : b.right + 1);
        line.style.top = Math.round(b.top) + 'px'; line.style.left = Math.round(edge) + 'px';
        line.style.width = '2px'; line.style.height = Math.round(b.height) + 'px';
      } else {
        line.style.top = Math.round(hasRef ? b.top - 2 : b.bottom + 1) + 'px';
        line.style.left = Math.round(b.left) + 'px';
        line.style.width = Math.round(b.width) + 'px'; line.style.height = '';
      }
    };
    const tick = () => {
      if (done) return;
      const vh = window.innerHeight;
      let dy = 0;
      if (sc) {
        const b = sc.getBoundingClientRect();
        if (y < b.top + EDGE) dy = -Math.ceil((b.top + EDGE - y) / 4);
        else if (y > b.bottom - EDGE) dy = Math.ceil((y - (b.bottom - EDGE)) / 4);
        if (dy) sc.scrollTop += dy;
      }
      if (!dy) {
        if (y < EDGE) dy = -Math.ceil((EDGE - y) / 4);
        else if (y > vh - EDGE) dy = Math.ceil((y - (vh - EDGE)) / 4);
        if (dy) window.scrollBy(0, dy);
      }
      if (dy) place();
      raf = requestAnimationFrame(tick);
    };
    const onMove = (ev) => { y = ev.clientY; x = ev.clientX; place(); };
    const finish = (commitIt) => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      h.removeEventListener('pointermove', onMove);
      h.removeEventListener('pointerup', onUp);
      h.removeEventListener('pointercancel', onCancel);
      document.removeEventListener('keydown', onKey, true);
      line.remove();
      row.classList.remove('is-dragging');
      listEl.classList.remove('is-reordering');
      if (!commitIt) return;
      const next = reorder(ids(), key, target);
      if (next.join('\n') !== ids().join('\n')) commit(next, key);
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); finish(false); } };
    h.addEventListener('pointermove', onMove);
    h.addEventListener('pointerup', onUp);
    h.addEventListener('pointercancel', onCancel);
    document.addEventListener('keydown', onKey, true);
    place();
    raf = requestAnimationFrame(tick);
  }
}
