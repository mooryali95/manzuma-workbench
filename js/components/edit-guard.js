/**
 * edit-guard.js (P1b)
 * نوافذ التعديل المفتوحة حين يتبدّل الوضع (المفتاح، «رجوع» يعيد «القيادة»، أو تبويب آخر):
 *  • إلى «القيادة»: ما لم يُكتب فيه شيء يُغلق؛ وما فيه كتابة يبقى كما هو مقفلاً (أزرار الحفظ معطّلة) وفيه زر العودة إلى «التشغيل».
 *  • إلى «التشغيل»: يُفك القفل ويُحفظ كالمعتاد.
 * كل نافذة تسجّل نفسها عند فتحها (guardEdit). والمنع الحقيقي في بوابة الكتابة (write-gate.js)؛ هذا يمنع فقدان المكتوب وزراً لا يعمل.
 */
const open = new Map();   /* العنصر ← { close, dirty, typed } */
const alive = (el) => el.isConnected && (!el.classList.contains('modal') || el.dataset.open === 'true');

export function guardEdit(el, { close, dirty = null } = {}) {
  if (!el) return;
  const known = open.get(el);
  if (!known) {
    const mark = () => { const g = open.get(el); if (g) g.typed = true; };
    el.addEventListener('input', mark);
    el.addEventListener('change', mark);
  }
  unlock(el);
  open.set(el, { close, dirty: dirty || known?.dirty || null, typed: false });
  for (const k of open.keys()) if (k !== el && !k.isConnected) open.delete(k);
}
/* قفل نافذة فيها كتابة: لا حفظ حتى يعود المستخدم إلى «التشغيل» */
function lock(el) {
  if (el.dataset.modeLock) return;
  el.dataset.modeLock = '1';
  el.querySelectorAll('.btn.primary, .btn.danger, [data-lock]').forEach(b => { if (!b.disabled) { b.disabled = true; b.dataset.lockedBy = 'mode'; } });
  const note = document.createElement('div');
  note.className = 'mode-lock-note'; note.setAttribute('role', 'status');
  note.innerHTML = '<span>أنت الآن في «القيادة»: ما كتبته باقٍ هنا ولم يُحفظ.</span> <button type="button" class="btn sm" data-to-ops>عد إلى «التشغيل»</button>';
  (el.querySelector('.modal-body, .os-body, .pe-body, .pp-body') || el).prepend(note);
}
function unlock(el) {
  if (!el.dataset.modeLock) return;
  delete el.dataset.modeLock;
  el.querySelectorAll('[data-locked-by="mode"]').forEach(b => { b.disabled = false; delete b.dataset.lockedBy; });
  el.querySelector('.mode-lock-note')?.remove();
}
/* يُستدعى مع كل تبديل للوضع. يعيد عدد النوافذ التي بقيت مقفلة */
export function settleEdits(mode) {
  let locked = 0;
  for (const [el, g] of [...open]) {
    if (!alive(el)) { if (!el.isConnected) open.delete(el); continue; }
    if (mode !== 'lead') { unlock(el); continue; }
    if (g.dirty ? g.dirty() : g.typed) { lock(el); locked++; } else g.close?.();
  }
  return locked;
}
