/**
 * components/journey-strip.js  (N4 «شريط الرحلة»)
 * سطر واحد قابل للنقر على صفحة العمل والمنتج والكيان المتخرّج، من buildJourney (journey-model.js).
 * nav بعنوان للإتاحة، وكل خطوة رابط. يُخفي ما لا يقرؤه المستخدم: الورش (workbench)، الوارد من MI (المالك)، المهام.
 * لا يُرسم شيء إن قلّت الخطوات عن اثنتين (لا رحلة تُروى).
 */
import { buildJourney } from '../journey-model.js';
import { miCached } from '../mi-actions.js';
import { dualDate } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

export function journeyCan(store) {
  const a = store?.auth || null;
  const owner = !a || !!a.isOwner;
  const seesWs = !a || (a.canSee?.('workbench') ?? true);
  return (st) => {
    if (st.key === 'workshop') return seesWs;
    if (st.key === 'meeting') return owner;
    if (st.key === 'tasks') return store?.tasksEnabled !== false;
    return true;
  };
}

export function journeySteps(store, ref) {
  let mi = [];
  try { if (!store?.auth || store.auth.isOwner) mi = miCached() || []; } catch { mi = []; }
  return buildJourney(store?.full || {}, ref, { mi, can: journeyCan(store), me: store?.myUserId });
}

/* التاريخ في السطر للمنشأ والإنجاز فقط (يبقى السطر قصيراً)؛ الباقي في صفحته */
const DATED = new Set(['workshop', 'meeting', 'done']);

export function journeyStripHtml(steps, { label = 'رحلة العمل' } = {}) {
  if (!steps || steps.length < 2) return '';
  return `<nav class="jr-strip" aria-label="${attr(label)}" data-journey>
    <ol class="jr-list">${steps.map(s => `<li class="jr-step" data-j="${attr(s.key)}"${s.inherited ? ' data-inherited' : ''}>
      <a class="jr-link" href="${attr(s.href)}"${s.current ? ' aria-current="page"' : ''}${s.inherited ? ' title="موروث من المنتج"' : ''}><span aria-hidden="true">${s.icon}</span> <span class="jr-lbl">${esc(s.label)}</span>${s.date && DATED.has(s.key) ? ` <span class="jr-date tnum">· ${esc(dualDate(s.date))}</span>` : ''}${s.inherited ? ' <small class="jr-inh">(من المنتج)</small>' : ''}</a>
    </li>`).join('')}</ol>
  </nav>`;
}

export const journeyStrip = (store, ref, opts) => journeyStripHtml(journeySteps(store, ref), opts);
