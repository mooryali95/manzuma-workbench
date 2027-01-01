/**
 * components/free-tags.js (C3 «وسوم حرة» في صفحة #tags)
 * الوسم وعدده (رقم يفتح درج c:tag:<وسم>:works بالعدد نفسه)، وللمالك وحده «إعادة تسمية…» و«دمج…»:
 * معاينة (confirmDiff) بكل عمل يتغيّر، ثم التطبيق عبر store.actUpdate (يعمل دون اتصال بالطابور)،
 * ثم «تراجع» واحد يعيد كل الأعمال لوسومها السابقة.
 */
import { tagStats, retagPlan, tagsOn } from '../tags-model.js';
import { listDr } from '../drill-model.js';
import { isOwnerHere } from './graduation-wizard.js';
import { confirmDiff } from './impact-dialog.js';
import { openForm } from './modal.js';
import { errorArDetail } from '../error-ar.js';

/* خطوة الإدخال قبل المعاينة: يعيد القيم أو null */
const ask = (title, intro, fields) => new Promise((resolve) => {
  let done = false;
  const fin = (v) => { if (!done) { done = true; resolve(v); } };
  openForm({ title, intro, fields, confirmLabel: 'معاينة', confirm: (d) => { const v = d || {}; done = true; setTimeout(() => resolve(v), 0); }   /* بعد إغلاق هذا النموذج تُفتح المعاينة */, cancel: () => fin(null) });
});
import { offerUndo } from './undo.js';
import { toastError, toastInfo } from './toast.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { inOneOp } from '../one-op.js';
import { checkUnified } from '../work-merge-model.js';   /* v6_120 */

export function freeTagsSectionHtml(store) {
  if (!tagsOn(store)) return '';
  const stats = tagStats(store.full || {});
  const owner = isOwnerHere(store) && store.canWrite !== false;
  return `<section class="adm-sec" data-free-tags aria-labelledby="ft-h">
    <h3 class="adm-h" id="ft-h">وسوم حرة <i class="hub-n tnum">${stats.length}</i></h3>
    <p class="it-muted">تصنيف حر يضيفه أي محرر على الأعمال، منفصل عن الخطوط والبراندات.${owner ? ' إعادة التسمية والدمج للمالك.' : ''}</p>
    ${stats.length ? `<ul class="ft-list">${stats.map(t => `<li class="ft-row" data-ft="${attr(t.tag)}">
      <button type="button" class="wbg wbg-tag" data-dr="${attr(listDr('tag', t.tag, 'works'))}" data-drill-n="${t.count}" aria-haspopup="dialog" aria-label="${attr(`الوسم ${t.tag}: ${t.count} عمل — اعرض الأعمال`)}"><span aria-hidden="true">#</span>${esc(t.tag)}</button>
      <span class="ft-n tnum" data-ft-count="${t.count}">${t.count} عمل معدود${t.used !== t.count ? ` · ${t.used} إجمالاً` : ''}</span>
      ${owner ? `<span class="ft-act"><button type="button" class="btn sm ghost" data-ft-rename="${attr(t.tag)}">✎ إعادة تسمية…</button>${stats.length > 1 ? `<button type="button" class="btn sm ghost" data-ft-merge="${attr(t.tag)}">⇄ دمج…</button>` : ''}</span>` : ''}
    </li>`).join('')}</ul>` : '<p class="it-muted" data-ft-empty>لا وسوم حرة بعد. أضفها من صفحة العمل أو عند الإضافة.</p>'}
  </section>`;
}

async function applyPlan(store, plan, label, after) {
  if (!plan.changes.length) { toastInfo(plan.error || 'لا تغيير'); return; }
  const res = await confirmDiff({ title: `معاينة: ${label}`, summary: `${label}: ${plan.changes.length} ${plan.changes.length === 1 ? 'عمل' : 'أعمال'}`,
    items: plan.changes.map(c => ({ head: c.name, minus: c.before.filter(t => !c.after.includes(t)), plus: c.after.filter(t => !c.before.includes(t)) })),
    note: '«تراجع» واحد يعيد الوسوم كلها.', confirmLabel: 'طبّق' });
  if (!res) return;
  const done = [];
  try {
    await inOneOp(store, async (s) => { for (const c of plan.changes) { await s.actUpdate(c.table, c.id, { tags: c.after }, `وسم: ${label}`); done.push(c); } });
    await store.logAudit?.({ action: 'tags_retag', entity_type: 'settings', summary_ar: `${label} (${done.length})` });
  } catch (e) {
    if (e?.code !== 'PROPOSAL_SUBMITTED') toastError(errorArDetail(e, 'تعذّر التطبيق', { owner: isOwnerHere(store) }));
  }
  if (done.length) offerUndo(`${label} · ${done.length}`, () => inOneOp(store, async (s) => {
    checkUnified(s.full, done.map(c => ({ table: c.table, id: c.id, patch: { tags: c.before } })));
    for (const c of done.slice().reverse()) await s.actUpdate(c.table, c.id, { tags: c.before });
  }), after);
  after?.();
}

export function bindFreeTags(host, store, after) {
  if (!host) return;
  host.querySelectorAll('[data-ft-rename]').forEach(b => b.addEventListener('click', async () => {
    if (!isOwnerHere(store)) { toastError('إعادة التسمية للمالك'); return; }
    const from = b.dataset.ftRename;
    const res = await ask(`إعادة تسمية «${from}»`, '<p>الاسم الجديد يحل محل القديم في كل الأعمال.</p>', [{ name: 'to', label: 'الاسم الجديد', required: true, value: from }]);
    if (!res) return;
    const plan = retagPlan(store.full || {}, from, res.to);
    if (plan.error && !plan.changes.length) { toastError(plan.error); return; }
    await applyPlan(store, plan, `إعادة تسمية «${from}» إلى «${plan.to}»`, after);
  }));
  host.querySelectorAll('[data-ft-merge]').forEach(b => b.addEventListener('click', async () => {
    if (!isOwnerHere(store)) { toastError('الدمج للمالك'); return; }
    const from = b.dataset.ftMerge;
    const others = tagStats(store.full || {}).filter(t => t.tag !== from);
    const res = await ask(`دمج «${from}»`, '<p>يختفي هذا الوسم ويحل محله الوسم المختار.</p>',
      [{ name: 'to', label: 'ادمجه في', type: 'select', required: true, value: others[0]?.tag || '', options: others.map(t => ({ value: t.tag, label: `${t.tag} (${t.count})` })) }]);
    if (!res || !res.to) return;
    const plan = retagPlan(store.full || {}, [from, res.to], res.to);
    await applyPlan(store, plan, `دمج «${from}» في «${res.to}»`, after);
  }));
}
