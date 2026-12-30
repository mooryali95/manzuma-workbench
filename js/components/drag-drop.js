/**
 * components/drag-drop.js
 * Lightweight drag-and-drop wiring using HTML5 DnD API.
 *
 * Usage:
 *   - Call wireDraggable(el, payload) on each draggable card
 *   - Call wireDropZone(el, acceptedTypes, onDrop) on each drop zone
 *   - payload is an object { type, id, source } available in onDrop
 *
 * خيار onPick(payload, el): الضغط المطوّل يستدعيه بدل «الالتقاط» (كورقة «انقل إلى…»)، ويُعطَّل السحب الأصلي أثناء اللمس.
 *
 * v6.16.1: اللمس. السحب الأصلي لا يعمل على الجوال، فالضغط المطوّل على أي
 * عنصر قابل للسحب «يلتقطه»، فتتوهج الوجهات المقبولة، والنقر على إحداها يُفلته
 * فيها. النقر في أي مكان آخر أو Esc يلغي. النقرة القصيرة تبقى كما هي.
 */

import { toastInfo } from './toast.js';

/* جهاز لمسي أساساً: تتغير نصوص الإرشاد */
export const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;

let currentDrag = null, dragEl = null;
const zones = new Set();           /* { el, types, onDrop } */
let picked = null;                 /* { payload, el } */
const LONG_PRESS_MS = 450;

const prune = () => zones.forEach(z => { if (!z.el.isConnected) zones.delete(z); });   /* لا عند التسجيل: الوجهة تُسجَّل قبل إلحاقها */

function clearPick() {
  if (!picked) return;
  picked.el.classList.remove('dd-picked');
  zones.forEach(z => { delete z.el.dataset.dropReady; });
  document.body.classList.remove('dd-picking');
  picked = null;
  hint?.remove(); hint = null;
}

let hint = null;
function pick(el, payload) {
  clearPick();
  prune();
  const ready = [...zones].filter(z => z.types.includes(payload.type));
  if (!ready.length) return;
  picked = { payload, el };
  el.classList.add('dd-picked');
  ready.forEach(z => { z.el.dataset.dropReady = 'true'; });
  document.body.classList.add('dd-picking');
  hint = document.createElement('div');
  hint.className = 'dd-hint'; hint.setAttribute('role', 'status');
  hint.innerHTML = '<span>اختر الوجهة المضيئة</span><button type="button" class="btn sm">إلغاء</button>';
  hint.querySelector('button').addEventListener('click', clearPick);
  document.body.appendChild(hint);
  navigator.vibrate?.(15);
}

/* نقرة واحدة على مستوى المستند: إفلات في وجهة مضيئة أو إلغاء */
if (typeof document !== 'undefined') document.addEventListener('click', (e) => {
  if (!picked) return;
  if (hint?.contains(e.target)) return;
  const z = [...zones].find(z => z.el.dataset.dropReady === 'true' && z.el.contains(e.target));
  e.preventDefault(); e.stopPropagation();
  const payload = picked.payload;
  clearPick();
  if (z) { try { z.onDrop(payload, e); } catch (err) { console.error('drop handler', err); } }
}, true);
if (typeof document !== 'undefined') document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && picked) clearPick(); });

/* رسمٌ أزال العنصر المسحوب: المتصفح لا يرسل له dragend، فيبقى «سحب جارٍ» يوقف التحديث الحي. يُلغى هنا ويُقال */
export function dropLostDrag() {
  if (!dragEl || dragEl.isConnected) return;
  const lost = !!currentDrag;
  currentDrag = dragEl = null;
  document.dispatchEvent(new Event('dragend'));
  if (lost) toastInfo('أُعيد رسم الصفحة فأُلغي السحب. اسحب مرة أخرى');
}
if (typeof document !== 'undefined') for (const t of ['dragover', 'pointermove', 'pointerdown', 'keydown']) document.addEventListener(t, dropLostDrag, true);

export function wireDraggable(el, payload, { onPick = null } = {}) {
  el.draggable = true;
  /* ضغط مطوّل باللمس = التقاط */
  let timer = null, sx = 0, sy = 0;
  const cancel = () => { clearTimeout(timer); timer = null; };
  el.addEventListener('touchstart', (e) => {
    const t = e.touches[0]; sx = t.clientX; sy = t.clientY;
    cancel();
    if (onPick) el.draggable = false;   /* بعض أجهزة اللمس تبدأ سحباً أصلياً مع الضغط المطوّل فوق القائمة */
    timer = setTimeout(() => { timer = null; el.dataset.ddJustPicked = '1'; if (onPick) onPick(payload, el); else pick(el, payload); }, LONG_PRESS_MS);
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    const t = e.touches[0];
    if (Math.abs(t.clientX - sx) > 10 || Math.abs(t.clientY - sy) > 10) cancel();
  }, { passive: true });
  el.addEventListener('touchcancel', () => { cancel(); el.draggable = true; delete el.dataset.ddJustPicked; });
  el.addEventListener('touchend', (e) => {
    cancel(); el.draggable = true;
    /* النقرة التي تلي الالتقاط لا تُحتسب إفلاتاً ولا فتحاً */
    if (el.dataset.ddJustPicked) { e.preventDefault(); delete el.dataset.ddJustPicked; }
  });
  el.addEventListener('contextmenu', (e) => { if (picked?.el === el || el.dataset.ddJustPicked) e.preventDefault(); });
  el.addEventListener('dragstart', (e) => {
    prune();
    currentDrag = payload; dragEl = el;
    el.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', JSON.stringify(payload)); } catch {}
  });
  el.addEventListener('dragend', () => {
    el.classList.remove('dragging');
    currentDrag = dragEl = null;
    document.querySelectorAll('[data-drag-over="true"], [data-drag-invalid="true"]').forEach(z => {
      z.dataset.dragOver = 'false';
      z.dataset.dragInvalid = 'false';
    });
  });
}

export function wireDropZone(el, acceptedTypes, onDrop) {
  const types = Array.isArray(acceptedTypes) ? acceptedTypes : [acceptedTypes];
  /* سجل الوجهات للّمس. الوجهة تُسجَّل قبل إلحاقها بالصفحة، فالتنظيف عند الالتقاط */
  zones.add({ el, types, onDrop });

  el.addEventListener('dragover', (e) => {
    if (!currentDrag) return;
    if (!types.includes(currentDrag.type)) {
      el.dataset.dragInvalid = 'true';
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    el.dataset.dragOver = 'true';
  });

  el.addEventListener('dragleave', (e) => {
    /* only reset when leaving the element itself (not children) */
    if (e.target !== el && el.contains(e.relatedTarget)) return;
    el.dataset.dragOver = 'false';
    el.dataset.dragInvalid = 'false';
  });

  el.addEventListener('drop', (e) => {
    if (!currentDrag) return;
    e.preventDefault();
    el.dataset.dragOver = 'false';
    el.dataset.dragInvalid = 'false';
    if (!types.includes(currentDrag.type)) return;
    const payload = currentDrag;
    currentDrag = null;
    try { onDrop(payload, e); } catch (err) { console.error('drop handler', err); }
  });
}

export function getCurrentDrag() {
  return currentDrag;
}
