/**
 * views/desk.js (R5 «مكتب التشغيل»)
 * «اليوم» مكتب واحد بأقسام (#today?dk=today|tasks|projects|queue):
 *  اليوم (renderToday) · مهامي (renderTasks) · مشاريعي (renderMyWorks) · الطابور (renderQueue) — كلٌّ داخل جسم المكتب.
 *  العدّادات: «اليوم» = المتأخر + المعرّض من levelTally (health-model، المصدر الواحد)، و«مشاريعي» من myWorksList،
 *  و«الطابور» من queueRows و«مهامي» من openTaskCount: الدالتان اللتان ترسمان القسمين (بالنطاق وتكليفات القرارات).
 *  T2: الوضعان يمران من هنا؛ «القيادة» تقرأ أقسامه (lead-readonly.js) و«اليوم» بكثافتها.
 */
import { resolveDesk, deskCounts, deskTabs } from '../desk-model.js';
import { levelTally } from '../health-model.js';
import { resolveLevel, TOP } from '../level-model.js';
import { effectiveParams } from '../scope.js';
import { renderToday } from './today.js';
import { renderTasks, openTaskCount } from './tasks.js';
import { renderQueue, queueRows } from './queue.js';
import { renderMyWorks, myWorksList } from './my-works.js';
import { riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

export function deskModel(store, params = {}, access = null) {
  let level = TOP;
  try { if (store.orgsEnabled) level = resolveLevel('today', effectiveParams(params), store.full); } catch { level = TOP; }
  const tally = levelTally(store, { level, access, today: riyadhToday() });
  /* R5: «مهامي» و«الطابور» بالدوال نفسها التي ترسم قسميهما (النطاق f_c/الشارة وتكليفات القرارات) */
  let openTasks = null, queue = null;
  try { openTasks = openTaskCount(store, params); } catch { openTasks = null; }
  try { queue = queueRows(store, params).rows.length; } catch { queue = null; }
  let mine = null;
  try { mine = myWorksList(store).length; } catch { mine = null; }
  return { level, tally, counts: deskCounts({ tally, openTasks, myWorks: mine, queue }) };
}

export function renderDesk(root, store, router, params = {}, access = null, opts = {}) {
  const dk = resolveDesk(params);
  const { counts } = deskModel(store, params, access);
  const tabs = deskTabs(dk, counts, params, { tasksEnabled: !!store.tasksEnabled });
  const active = tabs.some(t => t.active) ? dk : 'today';
  root.innerHTML = `<div class="desk" data-desk="${attr(active)}">
    <nav class="hub-tabs desk-tabs" role="tablist" aria-label="أقسام المكتب">
      ${tabs.map(t => `<a class="hub-tab${t.active ? ' on' : ''}" role="tab" data-dk="${attr(t.key)}" aria-selected="${t.active}"${t.active ? ' aria-current="page"' : ''} href="${attr(t.href)}" title="${attr(t.hint)}">
        <span class="hub-ic" aria-hidden="true">${t.icon}</span><span class="hub-tx"><b>${esc(t.label)}${t.n != null ? ` <i class="hub-n tnum" data-desk-n="${attr(t.key)}">${t.n}</i>` : ''}</b></span></a>`).join('')}
    </nav>
    <div class="desk-body" data-desk-body="${attr(active)}"></div>
  </div>`;
  const host = root.querySelector('.desk-body');
  if (active === 'tasks') renderTasks(host, store, router, params);
  else if (active === 'projects') renderMyWorks(host, store, router);
  else if (active === 'queue') {
    renderQueue(host, store, router, params);
  } else renderToday(host, store, router, params, access, opts);
}
