/**
 * components/plan-import.js  (S2 — docs/ROADMAP_2027.md، E2)
 * تبويب «خطة 2027» في «الإدارة» (للمالك وحده): يطابق صفوف «الجدول الزمني 2027» بما في المنظومة،
 * ويعرض المعاينة (مطابَق، جديد، غير مطابق، متخطّى)، وينفّذ بنقرة بعد تأكيد الأثر، ويتراجع بنقرة (فوراً أو لاحقاً بالدفعة).
 * كل ما يُنشأ «مقترح للنقاش». لا يُكتب فوق مراحل قائمة، ولا يُنشأ مجلس. المنطق في plan-import-model.js.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { PLAN_2027 } from '../plan-2027-data.js';
import { matchPlan, summary, buildOps, undoOps, batchesOf, STATUS_LABEL, spanDates, dayOf } from '../plan-import-model.js';
import { PHASE_KINDS } from '../phase-kind.js';
import { inOneOp } from '../one-op.js';
import { runBulk } from './bulk-bar.js';
import { confirmDiff } from './impact-dialog.js';
import { checkUnified } from '../work-merge-model.js';   /* v6_120 */
import { toastSuccess, toastError } from './toast.js';
import { dualDate, riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const isOwner = (store) => !store.auth || !!store.auth.isOwner;
const ORDER = ['new', 'matched', 'unmatched', 'skipped'];
const force = new Set();   /* قرار المالك في الصفوف الملتبسة (للجلسة) */
const uidBatch = () => `imp_${riyadhToday().replace(/-/g, '')}_${Math.random().toString(36).slice(2, 7)}`;
const makeId = (p) => `${p}_${Math.random().toString(36).slice(2, 10)}`;

const run = (store, ops) => inOneOp(store, (s) => runOps(s, ops));   /* عملية واحدة في السجل */
async function runOps(store, ops) {
  checkUnified(store.full, ops);
  const done = [];
  for (const o of ops) {
    if (o.op === 'create') { await store.actCreate(o.table, o.record); done.push(o); }
    else if (o.op === 'update') { await store.actUpdate(o.table, o.id, o.patch); done.push(o); }
    else if (o.op === 'remove') { await store.actRemove(o.table, o.id); done.push(o); }
  }
  return done.length;
}
const undoBatch = (store, batch) => store.withBatch((s) => run(s, undoOps(store.full, batch)));

function rowHtml(m) {
  const segs = (m.row.segs || []).map(([k, f, t]) => { const d = spanDates(PLAN_2027.year, f, t);
    return `<span class="ph-kind" data-kind="${attr(k)}" style="--phk:var(${PHASE_KINDS[k]?.token || '--line'})" title="${attr(`${dualDate(d.start_date)} ← ${dualDate(d.end_date)}`)}">${esc(PHASE_KINDS[k]?.label || k)}</span>`; }).join('');
  const ms = (m.row.ms || []).map(([at, l]) => `<span class="pi-ms" title="${attr(dualDate(dayOf(PLAN_2027.year, at)))}">◆ ${esc(l)}</span>`).join('');
  const pick = m.ambiguous ? `<label class="pi-force"><input type="checkbox" data-force="${attr(m.row.name)}"${force.has(m.row.name) ? ' checked' : ''}> أنشئه جديداً</label>` : '';
  return `<li class="pi-row" data-pi-status="${m.status}"><div class="pi-h"><b>${esc(nm(m.row.name))}</b>
    <span class="pi-st" data-st="${m.status}">${STATUS_LABEL[m.status]}</span><small class="muted">${esc(m.reason)}</small>${pick}</div>
    <div class="pi-segs">${segs}${ms}</div></li>`;
}

export function renderPlanImport(el, store, { onChange } = {}) {
  const draw = () => renderPlanImport(el, store, { onChange });
  el.classList.add('plan-import');
  if (!isOwner(store)) { el.innerHTML = '<p class="it-muted">استيراد الخطة للمالك وحده.</p>'; return; }
  const full = store.full || {};
  const matches = matchPlan(PLAN_2027, full, { force, phasesOf: (id) => store.manualPhasesOf?.(id) || [] });
  const s = summary(matches);
  const batches = batchesOf(full);
  const groups = ORDER.map(st => ({ st, list: matches.filter(m => m.status === st) })).filter(g => g.list.length);
  el.innerHTML = `
    <section class="pi-head">
      <h3>استيراد «الجدول الزمني 2027»</h3>
      <p class="muted">${esc(PLAN_2027.source)} · ${matches.length} صفاً في ${PLAN_2027.lanes.length} مسارات. كل ما يُنشأ موسوم «مقترح للنقاش»، ولا يُكتب فوق مراحل قائمة، ولا يُنشأ مجلس.</p>
      <ul class="pi-sum" role="list">
        ${ORDER.map(st => `<li data-st="${st}"><b class="tnum" data-pi-count="${st}">${s[st]}</b> ${STATUS_LABEL[st]}</li>`).join('')}
        <li><b class="tnum" data-pi-count="phases">${s.phases}</b> مرحلة</li><li><b class="tnum" data-pi-count="milestones">${s.milestones}</b> معلماً</li>
      </ul>
      <p class="pi-actions"><button type="button" class="btn primary sm" data-pi-apply${s.new + s.matched ? '' : ' disabled'}>استيراد ${s.new + s.matched} صفاً…</button></p>
    </section>
    ${batches.length ? `<section class="pi-batches"><h4>استيرادات سابقة</h4><ul role="list">${batches.map(b => `<li data-pi-batch="${attr(b.batch)}">
      <span>${esc(b.batch)} · ${b.phases} مرحلة ومعلماً · ${b.items} عملاً منشأً</span>
      <button type="button" class="btn sm ghost" data-pi-undo="${attr(b.batch)}">تراجع عن الاستيراد…</button></li>`).join('')}</ul></section>` : ''}
    ${groups.map(g => `<section class="pi-group" data-pi-group="${g.st}"><h4>${STATUS_LABEL[g.st]} (${g.list.length})</h4>
      <ul class="pi-list" role="list">${g.list.map(rowHtml).join('')}</ul></section>`).join('')}`;

  el.querySelectorAll('[data-force]').forEach(cb => cb.addEventListener('change', () => {
    cb.checked ? force.add(cb.dataset.force) : force.delete(cb.dataset.force); draw(); }));

  el.querySelector('[data-pi-apply]')?.addEventListener('click', async () => {
    const batch = uidBatch();
    const ops = buildOps(matches, full, { year: PLAN_2027.year, batch, makeId });
    const take = matches.filter(m => m.status === 'new' || m.status === 'matched');
    await runBulk({
      title: 'استيراد خطة 2027', confirmLabel: 'استورد',
      summary: `${s.new} عملاً جديداً، و${s.matched} مطابَقاً، و${s.phases} مرحلة، و${s.milestones} معلماً · «مقترح للنقاش»`,
      items: take.map(m => ({ head: m.row.name, plus: [`${STATUS_LABEL[m.status]}`, `${(m.row.segs || []).length} مراحل`, ...((m.row.ms || []).length ? [`${m.row.ms.length} معالم`] : [])] })),
      note: s.unmatched || s.skipped ? `لا يُمسّ: ${s.unmatched} غير مطابق و${s.skipped} متخطّى.` : '',
      apply: async () => {
        await run(store, ops);
        toastSuccess(`استُورد ${take.length} صفاً`);
        return () => undoBatch(store, batch);
      },
      undoLabel: 'تراجع عن الاستيراد',
      after: () => { onChange?.(); draw(); }
    });
  });

  el.querySelectorAll('[data-pi-undo]').forEach(b => b.addEventListener('click', async () => {
    const batch = b.dataset.piUndo;
    const ops = undoOps(full, batch);
    const ok = await confirmDiff({ title: 'التراجع عن الاستيراد', confirmLabel: 'تراجع', danger: true,
      summary: `${ops.filter(o => o.table === 'project_phases').length} مرحلة ومعلماً تُحذف، و${ops.filter(o => o.op === 'remove' && o.table !== 'project_phases').length} عملاً منشأً ينتقل إلى المحذوفات.`,
      items: [], note: 'الأعمال المطابَقة تبقى كما كانت.' });
    if (!ok) return;
    try { await undoBatch(store, batch); toastSuccess('تم التراجع عن الاستيراد'); }
    catch (e) { toastError('فشل: ' + (e?.message || e)); }
    onChange?.(); draw();
  }));
}
