/**
 * auto-refresh.js (G «سدّ فجوات الاتساق»)
 * إعادة رسم عامة بعد أي تغيّر في المتجر: اشتراك واحد مجمَّع بإطار واحد يستدعي refresh() للمسار الحالي،
 * فلا تعتمد الصفحات الأخرى (المقاعد، الورشة، الشارات) على after الخاص بالصفحة التي نُفّذ فيها الفعل.
 *  • لا رسم مكرر: إن أعادت الصفحة رسم نفسها (after أو Router.render يستبدل أبناء الجذر) بعد الإشعار وقبل الإطار، يُتخطّى.
 *  • لا يُعاد الرسم ونافذة أو ورقة (aria-modal) أو قائمة منبثقة أو حقل إدخال مركَّز أو سحب جارٍ؛ يُؤجَّل ثم يُرسم بعده.
 *  • يحفظ تمرير النافذة والحاويات الداخلية ذات المفتاح الفريد (لوحات، جداول عريضة، جانت)، والتركيز إن كان مفتاحه فريداً.
 *  • قاطع حلقة: أكثر من MAX_PER_SEC رسماً تلقائياً في الثانية ⇒ يتوقف حتى أول تفاعل من المستخدم.
 */
export const MAX_PER_SEC = 4;
const DRAG_SEL = '.is-reordering, .is-dragging, .dragging, .tl-dragging, [data-dragging]';

/* هل الواجهة مشغولة بما لا يجوز أن يُمسح برسم جديد؟ */
export function isBusy(doc = globalThis.document, { dragging = false } = {}) {
  if (!doc) return false;
  if (dragging) return true;
  const visible = (el) => el && !el.hidden && !el.closest('[hidden]') && el.getAttribute('aria-hidden') !== 'true'
    && el.dataset?.open !== 'false'
    && (typeof el.getClientRects !== 'function' || el.getClientRects().length > 0);
  for (const el of doc.querySelectorAll('[aria-modal="true"]')) if (visible(el)) return true;
  for (const el of doc.querySelectorAll('.tools-pop')) if (!el.hidden) return true;
  if (doc.querySelectorAll(DRAG_SEL).length) return true;   /* AR2: سحب جارٍ (reorder، drag-drop، الجانت) */
  return inField(doc);
}
/* المؤشر في حقل يُكتب فيه: رسمه من جديد يسرق المؤشر */
export function inField(doc = globalThis.document) {
  const a = doc?.activeElement;
  if (!a || a === doc.body) return false;
  const tag = (a.tagName || '').toLowerCase();
  if (tag === 'textarea' || tag === 'select' || a.isContentEditable) return true;
  return tag === 'input' && !['button', 'submit', 'checkbox', 'radio', 'reset', 'range', 'color', 'file'].includes(String(a.type || '').toLowerCase());
}

/* مُحدِّد للعنصر يبقى بعد إعادة الرسم (المعرّف أو أول data-*). الفرادة تُفحص عند الاستعادة */
export function focusKey(el) {
  if (!el || !el.getAttribute) return null;
  const q = (s) => String(s).replace(/["\\]/g, '\\$&');
  if (el.id) return `[id="${q(el.id)}"]`;
  for (const a of el.getAttributeNames?.() || []) {
    if (a.startsWith('data-') && a !== 'data-state') {
      const v = el.getAttribute(a);
      return v ? `[${a}="${q(v)}"]` : `[${a}]`;
    }
  }
  return null;
}
/* AR3: يعيد العنصر فقط إن طابق المفتاح عنصراً واحداً (لا قفز إلى الصف الأول) */
export function uniqueEl(scope, key) {
  if (!scope || !key) return null;
  try { const all = scope.querySelectorAll(key); return all.length === 1 ? all[0] : null; } catch { return null; }
}

/* AR4: الحاويات الداخلية المُمرَّرة ذات المفتاح الفريد */
export function saveScrollers(root) {
  const out = [];
  if (!root?.querySelectorAll) return out;
  for (const el of root.querySelectorAll('*')) {
    if (!(el.scrollTop || el.scrollLeft)) continue;
    const k = focusKey(el);
    if (k && uniqueEl(root, k) === el) out.push({ k, top: el.scrollTop, left: el.scrollLeft });
  }
  return out;
}
export function restoreScrollers(root, saved) {
  for (const s of saved || []) {
    const el = uniqueEl(root, s.k);
    if (el) { el.scrollTop = s.top; el.scrollLeft = s.left; }
  }
}

/**
 * installAutoRefresh({ store, refresh, root?, doc?, win?, raf?, now?, busy? }) → { stop, flush, pending, tripped }
 * refresh: يعيد رسم المسار الحالي (router.softRefresh).
 */
export function installAutoRefresh({ store, refresh, root = null, doc = globalThis.document, win = globalThis.window,
  raf = (globalThis.requestAnimationFrame ? (f) => globalThis.requestAnimationFrame(f) : (f) => setTimeout(f, 16)),
  now = () => globalThis.performance.now(), busy = null } = {}) {
  let scheduled = false, pending = false, rendering = false, tripped = false, poll = null, dragging = false;
  let selfDrawn = false;   /* AR1: أعادت الصفحة رسم الجذر بعد الإشعار وقبل الإطار */
  const isBusyNow = busy || (() => isBusy(doc, { dragging }));
  const stamps = [];
  const MO = globalThis.MutationObserver;
  const mo = root && MO ? new MO(() => { if (!rendering) selfDrawn = true; }) : null;
  mo?.observe(root, { childList: true });
  const run = (force = false) => {
    scheduled = false;
    mo?.takeRecords?.().length && !rendering && (selfDrawn = true);
    if (!force && selfDrawn && !pending) { selfDrawn = false; return; }
    selfDrawn = false;
    if (tripped) { pending = true; return; }
    if (isBusyNow()) { pending = true; armPoll(); return; }
    pending = false;
    const t = now();
    while (stamps.length && t - stamps[0] > 1000) stamps.shift();
    if (stamps.length >= MAX_PER_SEC) { tripped = true; pending = true; console.warn('auto-refresh: paused (render loop?)'); return; }
    stamps.push(t);
    const sx = win?.scrollX || 0, sy = win?.scrollY || 0;
    const scope = root || doc;
    const fk = focusKey(doc?.activeElement);
    const fkOk = !!fk && uniqueEl(scope, fk) === doc?.activeElement;
    const inner = saveScrollers(root);
    rendering = true;
    try { refresh(); } catch (e) { console.error('auto-refresh:', e); }
    finally { mo?.takeRecords?.(); rendering = false; }
    restoreScrollers(root, inner);
    try { if (win?.scrollTo && (win.scrollY !== sy || win.scrollX !== sx)) win.scrollTo(sx, sy); } catch {}
    if (fkOk) { const el = uniqueEl(scope, fk); if (el && doc.activeElement !== el) { try { el.focus({ preventScroll: true }); } catch {} } }
  };
  const schedule = (force = false) => { if (scheduled) return; scheduled = true; raf(() => run(force)); };
  function armPoll() {
    if (poll) return;
    poll = setInterval(() => { if (!isBusyNow()) { clearInterval(poll); poll = null; if (pending) schedule(true); } }, 300);
  }
  const onUser = () => { if (tripped) { tripped = false; stamps.length = 0; if (pending) schedule(true); } };
  const onDragStart = () => { dragging = true; };
  const onDragEnd = () => { dragging = false; };
  const L = [['pointerdown', onUser], ['keydown', onUser], ['dragstart', onDragStart], ['dragend', onDragEnd], ['drop', onDragEnd]];
  for (const [t, f] of L) doc?.addEventListener?.(t, f, true);
  const unsub = store.subscribe(() => {
    if (rendering) return;
    if (!scheduled) { mo?.takeRecords?.(); selfDrawn = false; }   /* بداية دفعة: ما قبل الإشعار لا يُحسب */
    schedule();
  });
  return {
    stop() { unsub?.(); mo?.disconnect(); if (poll) clearInterval(poll); for (const [t, f] of L) doc?.removeEventListener?.(t, f, true); },
    flush: () => run(true),
    get pending() { return pending || scheduled; },
    get tripped() { return tripped; }
  };
}
