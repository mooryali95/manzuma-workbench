/**
 * components/timeline-drag.js (v6.44)
 * سحب أشرطة الجداول الزمنية بمؤشر واحد للفأرة واللمس والقلم، وبلوحة المفاتيح.
 * عام عن قصد: يصلح لخط المهام الزمني ولأي جانت آخر (مراحل الخطة مثلاً).
 *
 * العلامات في DOM:
 *   [data-tl-bar="ID"]            شريط قابل للسحب (يحرّكه كله)
 *   [data-tl-handle="start|end"]  مقبض داخل الشريط لتغيير طرف واحد
 *   [data-tl-chip="ID"]           عنصر بلا تاريخ يُسحب إلى مسار ليُجدول
 *   [data-tl-track="ID?"]         مسار أفقي يقبل الإفلات (عرضه days × px)
 *
 * wireTimelineDrag(scroller, {
 *   px,                       عرض اليوم بالبكسل
 *   onPreview(id, mode, delta)  أثناء السحب (delta بالأيام، موجب = لاحقاً)
 *   onCommit(id, mode, delta)   عند الإفلات بتغيير فعلي
 *   onCancel(id)                Esc أو إفلات بلا تغيير
 *   onClick(id, el)             نقرة بلا سحب
 *   onDropChip(id, dayIndex, track)  إفلات عنصر بلا تاريخ على يوم
 *   onChipOver(id, dayIndex|null, x, y)  أثناء سحب العنصر: اليوم تحت المؤشر لمعاينته
 *   onKey(id, mode, delta)      أسهم لوحة المفاتيح على شريط مركّز
 * }) → { destroy }
 *
 * الاتجاه من dir الحاوية: في RTL يجري الزمن من اليمين لليسار، فالسحب يساراً = لاحقاً.
 */

const THRESHOLD = 4;      /* بكسل قبل أن تُعدّ الحركة سحباً */
const EDGE = 48;          /* قرب الحافة الذي يبدأ عنده التمرير التلقائي */

export function wireTimelineDrag(scroller, opts) {
  const rtl = getComputedStyle(scroller).direction === 'rtl';
  const sign = rtl ? -1 : 1;
  let s = null;   /* حالة السحب الجارية */
  let raf = 0;

  function down(e) {
    if (e.button !== undefined && e.button !== 0) return;
    const chip = e.target.closest('[data-tl-chip]');
    const bar = chip ? null : e.target.closest('[data-tl-bar]');
    if (!bar && !chip) return;
    const handle = e.target.closest('[data-tl-handle]');
    s = {
      el: bar || chip, chip: !!chip, id: (bar || chip).dataset[chip ? 'tlChip' : 'tlBar'],
      mode: handle?.dataset.tlHandle || 'move', x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
      scroll0: scroller.scrollLeft, started: false, delta: 0, pid: e.pointerId, ghost: null
    };
    s.el.setPointerCapture?.(e.pointerId);
  }

  function start() {
    s.started = true;
    document.body.classList.add('tl-dragging', `tl-drag-${s.mode}`);
    s.el.classList.add('is-dragging');
    if (s.chip) {
      const r = s.el.getBoundingClientRect();
      s.ghost = s.el.cloneNode(true);
      s.ghost.className += ' tl-ghost';
      s.ghost.removeAttribute('data-tl-chip');
      s.ghost.style.width = r.width + 'px';
      s.dx = s.x0 - r.left; s.dy = s.y0 - r.top;
      document.body.appendChild(s.ghost);
    }
    tick();
  }

  function move(e) {
    if (!s || e.pointerId !== s.pid) return;
    s.x = e.clientX; s.y = e.clientY;
    if (!s.started) {
      if (Math.hypot(s.x - s.x0, s.y - s.y0) < THRESHOLD) return;
      start();
    }
    e.preventDefault();
    update();
  }

  function trackUnder() {
    if (s.ghost) s.ghost.style.visibility = 'hidden';
    const t = document.elementFromPoint(s.x, s.y)?.closest('[data-tl-track]');
    if (s.ghost) s.ghost.style.visibility = '';
    return t && scroller.contains(t) ? t : null;
  }

  function update() {
    if (s.chip) {
      s.ghost.style.transform = `translate(${s.x - s.dx}px, ${s.y - s.dy}px)`;
      const t = trackUnder();
      scroller.querySelectorAll('.tl-drop-on').forEach(x => x !== t && x.classList.remove('tl-drop-on'));
      t?.classList.add('tl-drop-on');
      opts.onChipOver?.(s.id, t ? dayIn(t, s.x) : null, s.x, s.y);
      return;
    }
    /* موضع المؤشر في المحتوى = clientX + scrollLeft، فالتمرير التلقائي يُحتسب */
    const d = Math.round(((s.x - s.x0) + (scroller.scrollLeft - s.scroll0)) * sign / opts.px);
    if (d !== s.delta) { s.delta = d; opts.onPreview?.(s.id, s.mode, d); }
  }

  const dayIn = (t, x) => {
    const r = t.getBoundingClientRect();
    return Math.max(0, Math.floor((rtl ? r.right - x : x - r.left) / opts.px));
  };

  /* تمرير تلقائي عند الاقتراب من حافة الحاوية (العنصر المسحوب من الدُرج: من داخلها فقط) */
  function tick() {
    cancelAnimationFrame(raf);
    if (!s?.started) return;
    const r = scroller.getBoundingClientRect();
    if (s.chip && (s.x < r.left || s.x > r.right || s.y < r.top || s.y > r.bottom)) { raf = requestAnimationFrame(tick); return; }
    let v = 0;
    if (s.x < r.left + EDGE) v = -Math.ceil((r.left + EDGE - s.x) / 6);
    else if (s.x > r.right - EDGE) v = Math.ceil((s.x - (r.right - EDGE)) / 6);
    if (v) { scroller.scrollLeft += v; update(); }
    raf = requestAnimationFrame(tick);
  }

  function end(commit) {
    if (!s) return;
    const st = s; s = null;
    cancelAnimationFrame(raf);
    document.body.classList.remove('tl-dragging', `tl-drag-${st.mode}`);
    st.el.classList.remove('is-dragging');
    st.ghost?.remove();
    scroller.querySelectorAll('.tl-drop-on').forEach(x => x.classList.remove('tl-drop-on'));
    if (!st.started) { if (commit) opts.onClick?.(st.id, st.el); return; }
    /* نقرة تلي السحب لا تفتح شيئاً */
    st.el.addEventListener('click', (ev) => { ev.stopPropagation(); ev.preventDefault(); }, { capture: true, once: true });
    if (st.chip) {
      s = st; const t = commit ? trackUnder() : null; s = null;
      opts.onChipOver?.(st.id, null);
      if (t) opts.onDropChip?.(st.id, dayIn(t, st.x), t);
      return;
    }
    if (commit && st.delta) opts.onCommit?.(st.id, st.mode, st.delta);
    else opts.onCancel?.(st.id);
  }

  const up = (e) => { if (s && e.pointerId === s.pid) end(true); };
  const cancel = (e) => { if (s && e.pointerId === s.pid) end(false); };
  const esc = (e) => { if (e.key === 'Escape' && s) { e.preventDefault(); end(false); } };

  /* لوحة المفاتيح: ←/→ تحريك يوم، Shift تغيّر النهاية، Alt تغيّر البداية؛ الاتجاه البصري يُحترم */
  function key(e) {
    const bar = e.target.closest?.('[data-tl-bar]');
    if (!bar || !opts.onKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const vis = e.key === 'ArrowRight' ? 1 : -1;
    const step = (e.ctrlKey || e.metaKey) ? 7 : 1;
    opts.onKey(bar.dataset.tlBar, e.shiftKey ? 'end' : e.altKey ? 'start' : 'move', vis * sign * step);
  }

  scroller.addEventListener('pointerdown', down);
  scroller.addEventListener('pointermove', move);
  scroller.addEventListener('pointerup', up);
  scroller.addEventListener('pointercancel', cancel);
  scroller.addEventListener('keydown', key);
  document.addEventListener('keydown', esc);
  /* السحب من خارج الحاوية (عنصر بلا تاريخ في الدُرج) */
  const outer = opts.chipHost;
  outer?.addEventListener('pointerdown', down);
  outer?.addEventListener('pointermove', move);
  outer?.addEventListener('pointerup', up);
  outer?.addEventListener('pointercancel', cancel);

  return {
    destroy() {
      end(false);
      scroller.removeEventListener('pointerdown', down);
      scroller.removeEventListener('pointermove', move);
      scroller.removeEventListener('pointerup', up);
      scroller.removeEventListener('pointercancel', cancel);
      scroller.removeEventListener('keydown', key);
      document.removeEventListener('keydown', esc);
      outer?.removeEventListener('pointerdown', down);
      outer?.removeEventListener('pointermove', move);
      outer?.removeEventListener('pointerup', up);
      outer?.removeEventListener('pointercancel', cancel);
    }
  };
}
