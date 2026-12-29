/**
 * views/home.js — «الملخص» #home[?f_o=<كيان>&f_b=<براند>] في كل مستوى: قمرة القيادة في «التشغيل»، والملخص التنفيذي في «القيادة».
 *  الكيانات نفسها في صفحتها (#councils)، ومنها رابط واحد هنا. و«منظور» في القمة وحدها؛ ومنظور الكيان في صفحته.
 */
import { cockpitModel, cockpitHtml, bindCockpit, queueHref } from '../components/cockpit.js';
import { execSummaryHtml } from '../components/exec-summary.js';
import { mountStudio } from '../components/overview-studio.js';
import { isLeadView } from '../components/hub-tabs.js';
import { arrivedLine } from '../components/task-arrived.js';
import { resolveLevel, TOP } from '../level-model.js';
import { effectiveParams } from '../scope.js';

export function renderHome(root, store, router, params = {}, access = {}, opts = {}) {
  const lead = isLeadView(opts), level = store.orgsEnabled ? resolveLevel('home', effectiveParams(params), store.full || {}) : TOP;
  const m = cockpitModel(store, params, { orgId: level.orgId, brandId: level.brandId });
  const all = !store.orgsEnabled ? '' : '<p class="hm-links"><a class="btn sm" href="#councils?f_o=" data-home-entities>الكيانات ←</a></p>';
  root.innerHTML = `${arrivedLine(store)}${lead ? execSummaryHtml(m, { queueHref: queueHref(m) }) : cockpitHtml(m)}${all}
    ${lead || level.orgId ? '' : '<section class="hm-page" data-home-page></section>'}`;
  if (lead) return;
  bindCockpit(root);
  if (!level.orgId) mountStudio(root, store, router, params, null, access);
}
