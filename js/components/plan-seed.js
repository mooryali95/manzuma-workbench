/**
 * components/plan-seed.js  (المرحلة 1 · زرع نموذج المحفظة)
 * القسم الثاني في تبويب «خطة 2027» (للمالك وحده): بعد استيراد الجدول الزمني يكتب الرمز الثابت على كل بطاقة،
 * وينشئ مشاريع الدول الخمس تحت برنامج الأيتام، وخطة السنة بهدفها ومستهدفاتها السبعة بحالة اعتمادها.
 * معاينة قبل التنفيذ، ولا يُكتب فوق شيء قائم، وتراجع بالدفعة. المنطق في plan-seed-model.js.
 */
import { inOneOp } from '../one-op.js';
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { SEED_2027 } from '../plan-2027-seed.js';
import { seedPreview, seedSummary, seedOps, seedUndoOps, seedBatches, SEED_STATUS, SEED_PREFIX } from '../plan-seed-model.js';
import { TARGET_STATES } from '../plan-deck-model.js';
import { runBulk } from './bulk-bar.js';
import { confirmDiff } from './impact-dialog.js';
import { checkUnified } from '../work-merge-model.js';   /* v6_120 */
import { toastSuccess, toastError } from './toast.js';
import { riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const isOwner = (store) => !store.auth || !!store.auth.isOwner;
const uidBatch = () => `${SEED_PREFIX}${riyadhToday().replace(/-/g, '')}_${Math.random().toString(36).slice(2, 7)}`;
const makeId = (p) => `${p}_${Math.random().toString(36).slice(2, 10)}`;
const ST = { add: 'new', exists: 'matched', unmatched: 'unmatched' };   /* ألوان شارات الاستيراد القائمة */

const run = (store, ops) => inOneOp(store, (s) => runOps(s, ops));   /* عملية واحدة في السجل */
async function runOps(store, ops) {
  checkUnified(store.full, ops);
  for (const o of ops) {
    if (o.op === 'create') await store.actCreate(o.table, o.record);
    else if (o.op === 'update') await store.actUpdate(o.table, o.id, o.patch);
    else if (o.op === 'remove') await store.actRemove(o.table, o.id);
  }
}
const undoBatch = (store, batch) => store.withBatch((s) => run(s, seedUndoOps(store.full, batch)));
const row = (head, x) => `<li class="pi-row" data-ps-status="${x.status}"><div class="pi-h"><b>${head}</b>
  <span class="pi-st" data-st="${ST[x.status]}">${SEED_STATUS[x.status]}</span><small class="muted">${esc(x.reason)}</small></div></li>`;

export function renderPlanSeed(el, store, { onChange } = {}) {
  const draw = () => renderPlanSeed(el, store, { onChange });
  el.classList.add('plan-import', 'plan-seed');
  if (!isOwner(store)) { el.innerHTML = ''; return; }
  const full = store.full || {};
  if (!full.features?.planDeck || !full.features?.annual) {
    el.innerHTML = '<section class="pi-head"><h3>نموذج المحفظة 2027</h3><p class="muted" role="status">يحتاج ترحيل قاعدة البيانات v6_109 (الرمز الثابت وحالة المستهدف) بعد ترحيل الخطط السنوية.</p></section>';
    return;
  }
  const pv = seedPreview(SEED_2027, full, { orgOfCouncil: (id) => store.orgOf?.(id) || null });
  const s = seedSummary(pv);
  const batches = seedBatches(full);
  el.innerHTML = `
    <section class="pi-head">
      <h3>نموذج المحفظة 2027</h3>
      <p class="muted">${esc(SEED_2027.source)}. الرمز الثابت لكل بطاقة، ومشاريع الدول الخمس، وهدف العام ومستهدفاته. المعلومات استدلالية: برنامج الأيتام وحده «معتمد»، وما سواه «مقترح» أو «يُحدَّد».</p>
      <ul class="pi-sum" role="list">
        <li data-st="new"><b class="tnum" data-ps-count="codes">${s.codes}</b> رمزاً</li>
        <li data-st="new"><b class="tnum" data-ps-count="projects">${s.projects}</b> مشروع دولة</li>
        <li data-st="new"><b class="tnum" data-ps-count="targets">${s.targets}</b> مستهدفاً</li>
        <li data-st="unmatched"><b class="tnum" data-ps-count="unmatched">${s.unmatched}</b> غير مطابق</li>
      </ul>
      <p class="pi-actions"><button type="button" class="btn primary sm" data-ps-apply${s.total ? '' : ' disabled'}>ازرع ${s.total} عنصراً…</button>
        <a class="btn sm" href="#roadmap?view=plan&amp;year=${SEED_2027.year}">افتح خطة ${SEED_2027.year} ←</a></p>
    </section>
    ${batches.length ? `<section class="pi-batches"><h4>دفعات سابقة</h4><ul role="list">${batches.map(b => `<li data-ps-batch="${attr(b.batch)}">
      <span>${esc(b.batch)} · ${b.codes} رمزاً · ${b.projects} مشروعاً · ${b.targets} مستهدفاً</span>
      <button type="button" class="btn sm ghost" data-ps-undo="${attr(b.batch)}">تراجع عن الزرع…</button></li>`).join('')}</ul></section>` : ''}
    <section class="pi-group" data-ps-group="codes"><h4>الرموز الثابتة (${pv.codes.length})</h4>
      <ul class="pi-list" role="list">${pv.codes.map(c => row(`<span class="id-code" dir="ltr">${esc(c.code)}</span>${esc(nm(c.name))}`, c)).join('')}</ul></section>
    <section class="pi-group" data-ps-group="projects"><h4>مشاريع الدول (${pv.projects.length})</h4>
      <ul class="pi-list" role="list">${pv.projects.map(p => row(`<span class="id-code" dir="ltr">${esc(p.code)}</span>${esc(nm(p.name))}`, p)).join('')}</ul></section>
    <section class="pi-group" data-ps-group="targets"><h4>خطة ${SEED_2027.year} · ${esc(pv.plan.scopeName)} (${pv.plan.status === 'add' ? 'تُنشأ' : 'قائمة، يبقى هدفها'})</h4>
      <ul class="pi-list" role="list">${pv.targets.map(t => row(`${esc(t.title)} · <span dir="ltr">${t.goal == null ? '؟' : esc(String(t.goal))}</span> ${esc(t.unit)}
        <span class="id-pill ${TARGET_STATES[t.state].tone}">${TARGET_STATES[t.state].label}</span>`, t)).join('')}</ul></section>`;

  el.querySelector('[data-ps-apply]')?.addEventListener('click', async () => {
    const batch = uidBatch();
    const ops = seedOps(SEED_2027, pv, { batch, makeId });
    const pick = (list, f) => list.filter(x => x.status === 'add').map(f);
    await runBulk({
      title: 'زرع نموذج المحفظة 2027', confirmLabel: 'ازرع',
      summary: `${s.codes} رمزاً، و${s.projects} مشروع دولة، و${s.targets} مستهدفاً${s.plan ? '، وخطة السنة' : ''} · لا يُكتب فوق شيء قائم`,
      items: [...pick(pv.codes, c => ({ head: `${c.code} · ${c.name}`, plus: ['رمز ثابت'] })),
        ...pick(pv.projects, p => ({ head: `${p.code} · ${p.name}`, plus: ['مشروع مقترح', 'معلم الإطلاق'] })),
        ...pick(pv.targets, t => ({ head: t.title, plus: [TARGET_STATES[t.state].label] }))],
      note: s.unmatched ? `لا يُمسّ: ${s.unmatched} غير مطابق.` : '',
      apply: async () => {
        await run(store, ops);
        toastSuccess(`زُرع ${s.total} عنصراً`);
        return () => undoBatch(store, batch);
      },
      undoLabel: 'تراجع عن الزرع',
      after: () => { onChange?.(); draw(); }
    });
  });

  el.querySelectorAll('[data-ps-undo]').forEach(b => b.addEventListener('click', async () => {
    const batch = b.dataset.psUndo;
    const ops = seedUndoOps(full, batch);
    const n = (t, op) => ops.filter(o => o.table === t && (!op || o.op === op)).length;
    const ok = await confirmDiff({ title: 'التراجع عن الزرع', confirmLabel: 'تراجع', danger: true,
      summary: `${n('projects', 'remove')} مشروعاً ينتقل إلى المحذوفات، و${ops.filter(o => o.op === 'update' && o.patch?.ref_code === null).length} رمزاً يُمحى، و${n('annual_targets')} مستهدفاً يُحذف.`,
      items: [], note: 'المستهدف المرتبط بخطة أخرى يبقى، والأعمال نفسها لا تُمسّ.' });
    if (!ok) return;
    try { await undoBatch(store, batch); toastSuccess('تم التراجع عن الزرع'); }
    catch (e) { toastError('فشل: ' + (e?.message || e)); }
    onChange?.(); draw();
  }));
}
