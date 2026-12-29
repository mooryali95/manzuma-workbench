/**
 * components/task-pf.js (N1)
 * شارة المحفظة على المهمة (🏗/🌱/🔭 + النوع · الكيان)، ومنتقي النوع لمهام الكيان والمجلس،
 * و«مهام الكيان» في بيت الكيان. النموذج في js/task-pf-model.js.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { taskPfTag, canTaskOrg, taskOrgCtx, pfOptions, orgTasksOn, PF_OWN_LEVELS, PF_LABEL, PF_ICON, PF_DEFAULT } from '../task-pf-model.js';
import { toastFail, toastSuccess } from './toast.js';
import { finishWithToast, tooSoon, oneKey } from './task-done.js';
import { isOpenTask, levelTest, myTasks, mayEdit, mayFinish, sharingOn } from '../task-core.js';
import { fromText } from '../task-share.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { shortDate, riyadhToday } from '../dates.js';

/* N1: شارة المحفظة 🏗/🌱/🔭 + النوع · الكيان على كل مهمة */
export function pfBadge(store, t) {
  const g = taskPfTag(store.full, t);
  return `<span class="tk-pf" data-pf="${attr(g.kind)}" title="المحفظة: ${attr(nm(g.text))}"><span aria-hidden="true">${g.icon}</span> ${esc(nm(g.text))}</span>`;
}
/* N1: منتقي النوع لمهام الكيان والمجلس (لا محفظة ترث منها)؛ الافتراضي تأسيس */
export function pfCtl(store, t) {
  if (t.done || !orgTasksOn(store) || !PF_OWN_LEVELS.includes(t.link_level)) return '';
  const k = t.pf_kind || PF_DEFAULT;
  return `<label class="tk-act tk-pf-pick" title="المسار">${PF_ICON[k]} ${PF_LABEL[k]}
      <select data-pfk="${attr(t.id)}" aria-label="نوع محفظة المهمة">${pfOptions().map(o => `<option value="${o.value}"${o.value === k ? ' selected' : ''}>${o.icon} ${o.label}</option>`).join('')}</select></label>`;
}
export function bindPfCtl(root, store, refresh) {
  root.querySelectorAll('[data-pfk]').forEach(sel => sel.addEventListener('change', async () => {
    try { await store.taskUpdate(sel.dataset.pfk, { pf_kind: sel.value }); refresh(); }
    catch (err) { toastFail('تغيير المسار', err); refresh(); }
  }));
}


/* «مهام الكيان» في #org?o=…: مهامه المباشرة أولاً ثم مهام شجرته (مجالسه ومحافظه وأعماله) */
export function orgTasksHtml(store, org, { readOnly = false } = {}) {
  if (!store.tasksEnabled) return '';
  const on = orgTasksOn(store);
  const inOrg = levelTest(store.full, { orgId: org.id });
  const tree = myTasks(store).filter(t => isOpenTask(t) && inOrg(t));
  const own = tree.filter(t => t.link_level === 'org');
  const rest = tree.filter(t => t.link_level !== 'org');
  const may = !readOnly && on && canTaskOrg(taskOrgCtx(store), org.id);
  const row = (t) => `<li class="og-task" data-task="${attr(t.id)}">
      ${readOnly || !mayFinish(store, t) ? '' : `<input type="checkbox" class="tk-check" data-og-done="${attr(t.id)}" aria-label="تمّت: ${attr(t.title)}">`}
      <span class="og-task-t">${esc(t.title)}</span>
      ${t.due_date ? `<small class="it-muted tnum">${esc(shortDate(t.due_date))}</small>` : ''}
      ${pfBadge(store, t)} ${readOnly || !mayEdit(store, t) ? '' : pfCtl(store, t)}${fromText(store.full, t, store.myUserId) ? ` <small class="it-muted">${esc(fromText(store.full, t, store.myUserId))}</small>` : ''}</li>`;
  return `<section class="card og-card og-tasks" data-sec="tasks" aria-label="مهام الكيان">
    <h2>مهام الكيان <small class="tnum">${tree.length}</small></h2>
    <p class="gv-note" data-org-private>${sharingOn(store.full) ? 'هذه المهام التي كتبتها أو أُسندت إليك، على الكيان وما تحته.' : 'هذه مهامك أنت على الكيان وما تحته.'}</p>
    ${may ? `<form class="og-task-add" id="og-task-add" autocomplete="off">
      <input type="text" name="title" maxlength="300" required placeholder="مهمة على الكيان…" aria-label="مهمة جديدة على الكيان">
      <label class="og-task-pf">المسار <select name="pf" aria-label="المسار">${pfOptions().map(o => `<option value="${o.value}"${o.value === PF_DEFAULT ? ' selected' : ''}>${o.icon} ${o.label}</option>`).join('')}</select></label>
      <button class="btn sm primary" type="submit">أضف</button></form>`
      : on && !readOnly ? '<p class="it-muted" data-og-task-ro>إضافة مهمة على الكيان للمالك ولمحرري مجالسه.</p>' : ''}
    ${own.length ? `<ul class="og-task-list" data-og-own>${own.map(row).join('')}</ul>` : '<p class="it-muted">لا مهام على الكيان نفسه.</p>'}
    ${rest.length ? `<details class="og-task-tree"><summary>ومن مجالسه ومحافظه وأعماله (${rest.length})</summary>
      <ul class="og-task-list">${rest.map(row).join('')}</ul></details>` : ''}
    <p><a href="#tasks?node=${attr(encodeURIComponent('org:' + org.id))}">كل مهام الكيان ←</a></p>
  </section>`;
}
export function bindOrgTasks(root, store, org, refresh) {
  const host = root.querySelector('.og-tasks');
  if (!host) return;
  bindPfCtl(host, store, refresh);
  host.querySelector('#og-task-add')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const title = String(fd.get('title') || '').trim();
    if (!title) return;
    try {
      await store.taskCreate({ title, link_level: 'org', link_id: org.id, pf_kind: String(fd.get('pf') || PF_DEFAULT),
        due_date: riyadhToday(), confidence: 'confirmed', source: 'manual' });
      toastSuccess('أُضيفت المهمة على الكيان');
      refresh();
    } catch (err) { toastFail('حفظ المهمة', err); }
  });
  oneKey(store, host.querySelectorAll('[data-og-done]'));
  host.querySelectorAll('[data-og-done]').forEach(c => c.addEventListener('change', () => tooSoon(store, c) || finishWithToast(store, c.dataset.ogDone, refresh)));
}
