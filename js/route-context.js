/* نحفظ الإحداثيات ومفتاح العنصر في الذاكرة فقط. كل عودة تعيد رسم البيانات بعد حراسة المسار. */
import { focusKey, uniqueEl, restoreScrollers } from './auto-refresh.js';

const REGIONS = ['.rm-wrap', '.mx-scroll', '.ln-scroll', '.bd-scroll', '.rel-scroll', '[data-route-scroll]'];

function rememberPosition(root) {
  const active = document.activeElement;
  const href = root.contains(active) && active.matches('a[href^="#"]') && active.getAttribute('href');
  const key = root.contains(active) ? focusKey(active) : null;
  const focus = href ? 'a[href="' + CSS.escape(href) + '"]' + (key || '') : key;
  const scroll = [];
  for (const k of REGIONS) {
    const el = uniqueEl(root, k);
    if (el) scroll.push({ k, left: el.scrollLeft, top: el.scrollTop });
  }
  return { x: window.scrollX, y: window.scrollY, scroll, focus };
}

export function routeContext(root, options = {}) {
  let entry = null, lastKey = null, animation = null;
  const saved = new Map();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (options.routeReturn) history.scrollRestoration = 'manual';
  const stop = () => { animation?.cancel(); animation = null; };
  reduced.addEventListener?.('change', stop);

  return {
    /* key: الصفحة، ومعها زر «الكيانات» أو تبويب الكيان: تبديله صفحة جديدة تبدأ من أعلاها */
    begin(key) {
      stop();
      let position;
      if (options.routeReturn) {
        const id = history.state?.mwEntry ?? crypto.randomUUID?.() ?? String(performance.now());
        if (!history.state?.mwEntry) history.replaceState({ ...history.state, mwEntry: id }, '');
        if (entry && entry !== id) {
          saved.set(entry, rememberPosition(root));
          if (saved.size > 40) saved.delete(saved.keys().next().value);
        }
        if (entry !== id) position = saved.get(id);
        entry = id;
      }
      const changed = lastKey !== null && key !== lastKey;
      lastKey = key;
      return () => {
        if (position) {
          restoreScrollers(root, position.scroll);
          const target = uniqueEl(root, position.focus);
          const more = target?.closest('details[data-bj-more]');
          if (more) more.open = true;
          target?.focus({ preventScroll: true });
          window.scrollTo({ left: position.x, top: position.y, behavior: 'instant' });
        } else if (changed && options.routeReturn) {
          window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        }
        if (!changed || !options.routeMotion || reduced.matches || !root.animate) return;
        const style = getComputedStyle(document.documentElement);
        const duration = parseFloat(style.getPropertyValue('--motion-med')) || 200;
        /* لا نخفّض عتامة الصفحة أثناء التنقل حتى يظل تباين النص مقروءاً طوال الحركة. */
        animation = root.animate([
          { transform: 'translateY(' + (position ? '-4px' : '4px') + ')' },
          { transform: 'translateY(0)' }
        ], { duration, easing: style.getPropertyValue('--easing').trim() || 'ease-out' });
      };
    }
  };
}
