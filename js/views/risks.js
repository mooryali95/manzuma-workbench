/**
 * views/risks.js  (v6.74, WP12a)
 * «سجل المخاطر» (Risk register) على مستوى المحافظ كلها، بلا أي مبالغ.
 *  - النطاق (الكيان، المجلس، المحفظة، البراند، الجهة) من الرابط عبر parseScoped ويرافق التنقل
 *  - الفلترة بمكوّن واحد (filter-panel عبر filters.js) مع مفاتيح سريعة: أحمر، بلا معالجة، حان موعد مراجعته، مفتوح
 *  - تصدير CSV لما يظهر (Export CSV)
 *  - UX-4: أفعال لكل خطر: «تحويل إلى مهمة» و«تعيين مالك» و«تعليم كمعالَج». المالك وحالة المعالجة يعيشان
 *    على المهمة القائمة (لا أعمدة جديدة): مهمة مربوطة بعمل الخطر وفي سجلها risk_id
 *  - UX-5: تحديد متعدد بشريط bulk-bar المشترك، ومعاينة أثر واحدة ثم «تراجع» واحد
 *  - محجوبة بلا قدرة «المالية» (canFinance)
 * #risks?f_o=…&f_c=…&f_pf=…&rf=red,nomit&rq=نص
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { groupByEntity, homeAccessors } from '../entity-group-model.js';   /* S3 */
import { isOwnerOf, atTopLevel } from '../components/entity-groups.js';
import { parseScoped, serializeFilters, filterBarHtml, bindFilterBar } from '../filters.js';
import { riskRegister, riskCsv } from '../exec-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { riyadhToday, dualDate } from '../dates.js';
import { count } from '../ar.js';
import { toastInfo, toastFail } from '../components/toast.js';
import { openForm } from '../components/modal.js';
import { ensureOwnersList } from '../components/decisions-ui.js';
import { bulkBarHtml, bindBulkBar, runBulk } from '../components/bulk-bar.js';
import { offerUndo } from '../components/undo.js';
import { finishTask, alive } from '../task-actions.js';
import { writtenTasks } from '../task-core.js';
import { assigneeWas } from '../task-share.js';
import { undoable } from '../one-op.js';
import { downloadFile, csvBlob } from '../download.js';

const ui = { bulk: false, sel: new Set() };

/* المهمة المعالِجة للخطر: مربوطة بعمله، وفي سجلها risk_id (بلا عمود جديد) */
const riskTask = (tasks, riskId) => tasks.find(t => !t.deleted_at && (t.history || []).some(h => h && String(h.risk_id) === String(riskId))) || null;
/* للعرض: مهمتي أولاً، وإلا ما وصلني من مهمة غيري. والأفعال على ما كتبته أنا وحده */
export const riskTaskOf = (store, riskId) => riskTask(writtenTasks(store), riskId) || riskTask(store.full?.tasks || [], riskId);
const myRiskTask = (store, riskId) => riskTask(writtenTasks(store), riskId);
const treatLabel = (t) => !t ? 'بلا مهمة' : t.done ? 'معالَج' : 'قيد المعالجة';

async function convertRisk(store, r) {
  const ex = myRiskTask(store, r.id);
  if (ex) return { task: ex, created: false };
  const task = await store.taskCreate({
    title: `معالجة الخطر: ${r.title}`, link_level: 'item', link_id: r.itemId, confidence: 'confirmed',
    assignee: r.owner || null, is_new: false,
    history: [{ text: `من سجل المخاطر: ${r.title}`, risk_id: r.id }]
  });
  return { task, created: true };
}

const FLAG_LABEL = { red: 'أحمر (≥ 15)', nomit: 'أحمر بلا معالجة', due: 'حان موعد مراجعته', open: 'غير مغلق' };

export function renderRisks(root, store, router, params = {}) {
  if (!store.canFinance) {
    root.innerHTML = `<section class="rk"><header class="rk-hero"><h2 class="rk-h">سجل المخاطر <small>(Risk register)</small></h2></header>
      <p class="rk-empty" data-rk-gated>سجل المخاطر يحتاج صلاحية «المالية».</p></section>`;
    return;
  }
  const f = parseScoped(params);
  const today = riyadhToday();
  const flags = Object.fromEntries(String(params.rf || '').split(',').filter(k => k in FLAG_LABEL).map(k => [k, true]));
  const rq = String(params.rq || '');
  const keep = (st) => ({ rf: Object.keys(st.flags || {}).filter(k => st.flags[k] && k in FLAG_LABEL).join(','), rq: (st.q || '').trim() });
  let page = { q: rq, sets: {}, flags };
  const nav = (nf) => router.navigate('risks', { ...serializeFilters(nf), ...keep(page) });

  if (!store.risksEnabled) {
    root.innerHTML = `<section class="rk"><header class="rk-hero"><h2 class="rk-h">سجل المخاطر <small>(Risk register)</small></h2></header>
      <p class="rk-empty">سجل المخاطر غير مفعّل بعد في هذه القاعدة (ترحيل v6_70).</p></section>`;
    return;
  }
  const R = riskRegister(store, f, { flags, q: rq, today });
  const canAct = !!store.canWrite;
  const refresh = () => renderRisks(root, store, router, params);
  const ids = new Set(R.rows.map(r => r.id));
  for (const id of [...ui.sel]) if (!ids.has(id)) ui.sel.delete(id);
  const acts = (r) => {
    const t = riskTaskOf(store, r.id);
    return `<td class="rk-acts" data-rk-task="${attr(t ? (t.done ? 'done' : 'open') : 'none')}">
      <small class="rk-treat">${esc(treatLabel(t))}${t?.assignee ? ' · ' + esc(t.assignee) : ''}</small>
      ${canAct ? `<span class="rk-btns">${t ? '' : `<button class="btn sm" data-rk-a="task" data-id="${attr(r.id)}">تحويل إلى مهمة</button>`}
        <button class="btn sm" data-rk-a="owner" data-id="${attr(r.id)}">تعيين مالك</button>
        ${t?.done ? '' : `<button class="btn sm" data-rk-a="treat" data-id="${attr(r.id)}">تعليم كمعالَج</button>`}</span>` : ''}</td>`;
  };

  const row = (r) => `<tr class="rk-row rk-${attr(r.tone)}${r.status === 'closed' ? ' rk-closed' : ''}" data-rk="${attr(r.id)}">
    ${ui.bulk ? `<td><input type="checkbox" data-rk-sel="${attr(r.id)}" ${ui.sel.has(r.id) ? 'checked' : ''} aria-label="تحديد الخطر: ${attr(r.title)}"></td>` : ''}
    <td class="rk-score"><b class="tnum rk-badge rk-${attr(r.tone)}" title="الاحتمال ${r.likelihood} × الأثر ${r.impact}">${r.score}</b></td>
    <td class="rk-title"><span>${esc(r.title)}</span>${r.mitigation ? `<small class="rk-mit">${esc(r.mitigation)}</small>` : (r.tone === 'red' && r.status !== 'closed' ? '<small class="rk-flag">بلا معالجة</small>' : '')}</td>
    <td><a href="#item?id=${attr(r.itemId)}&tab=finance">${esc(r.item)}</a></td>
    <td class="rk-where">${esc([r.org, r.council, r.portfolio].filter(Boolean).join(' · '))}</td>
    <td>${esc(r.statusLabel)}</td>
    <td>${esc(r.owner || '—')}</td>
    <td class="rk-date${r.review_date && r.review_date <= today && r.status !== 'closed' ? ' late' : ''}">${r.review_date ? esc(dualDate(r.review_date)) : '—'}</td>
    ${acts(r)}
  </tr>`;

  /* S3 (R2): في «منظومة قيمة» المخاطر تحت كيان عملها ثم نوع محفظته، و«بلا كيان» آخراً (الترتيب داخل المجموعة كما هو) */
  const riskBodies = () => {
    if (!atTopLevel(store)) return `<tbody>${R.rows.map(row).join('')}</tbody>`;
    const A = homeAccessors(store.full);
    const works = new Map();
    for (const t of ['products', 'initiatives', 'projects']) for (const w of store.full?.[t] || []) works.set(String(w.id), w);
    const work = (id) => works.get(String(id)) || { id };
    const cols = ui.bulk ? 9 : 8;
    const owner = isOwnerOf(store);
    return groupByEntity(R.rows, r => A.councilOf(work(r.itemId)), store.full, { getPortfolio: r => A.portfolioOf(work(r.itemId)) }).map(g => `<tbody data-eg-org="${attr(g.key)}">
      <tr class="rk-grp"><th scope="rowgroup" colspan="${cols}" class="eg-org-h">${esc(nm(g.name))}${!g.org && owner ? ' <a class="eg-move" href="#build?at=setup" data-eg-move>انقل إلى كيان…</a>' : ''}</th></tr>
      ${g.kindGroups.map(k => `${k.kind ? `<tr class="rk-kind" data-eg-kind="${attr(k.kind.id)}"><th scope="rowgroup" colspan="${cols}" class="eg-kind-h">${esc(k.kind.label)}</th></tr>` : ''}${k.items.map(row).join('')}`).join('')}</tbody>`).join('');
  };
  root.innerHTML = `
    <section class="rk">
      <header class="rk-hero">
        <div>
          <h2 class="rk-h">سجل المخاطر <small>(Risk register)</small></h2>
          <p class="rk-sub">${esc(count(R.total, 'risk'))} في النطاق · ${esc(count(R.counts.red, ['خطر أحمر', 'خطران أحمران', 'مخاطر حمراء', 'خطراً أحمر']))} · ${R.counts.nomit} بلا معالجة · ${R.counts.due} حان موعد مراجعتها</p>
        </div>
        <span class="rk-tools">${canAct && R.rows.length ? `<button class="btn" id="rk-bulk" aria-pressed="${ui.bulk}">${ui.bulk ? 'إنهاء التحديد' : 'تحديد عدة مخاطر'}</button>` : ''}
        <button class="btn" id="rk-csv" ${R.rows.length ? '' : 'disabled'}>⇩ تصدير <span lang="en">(CSV)</span></button></span>
      </header>
      ${filterBarHtml(store, f, { fields: ['o', 'c', 'pf', 'b', 'e'], count: R.rows.length, total: R.total, search: false })}
      ${R.rows.length ? `<div class="rk-wrap"><table class="rk-table">
        <thead><tr>${ui.bulk ? '<th>تحديد</th>' : ''}<th>الدرجة</th><th>الخطر</th><th>العمل</th><th>الكيان · المجلس · المحفظة</th><th>الحالة</th><th>المسؤول</th><th>المراجعة</th><th>المعالجة</th></tr></thead>
        ${riskBodies()}</table></div>`
        : `<p class="rk-empty">${R.total ? 'لا مخاطر تطابق الفلتر.' : '✓ لا مخاطر مسجلة في هذا النطاق.'}</p>`}
      ${ui.bulk && R.rows.length ? bulkBarHtml({ prefix: 'rk', count: ui.sel.size, total: R.rows.length, label: 'تحديد المخاطر',
        actions: [{ key: 'task', label: 'تحويل إلى مهام' }, { key: 'treat', label: 'تعليم كمعالَجة' }] }) : ''}
    </section>`;

  bindFilterBar(root, f, (nf) => nav(nf), {
    id: 'risks', state: page, noun: 'risk', count: R.rows.length, total: R.total,
    search: { placeholder: 'بحث في الخطر أو العمل أو المسؤول…' },
    flags: Object.entries(FLAG_LABEL).map(([key, label]) => ({ key, label, count: R.counts[key], tone: key === 'open' ? '' : 'bad' })),
    onChange: (st) => { page = st; }
  });

  const byId = (id) => R.rows.find(r => r.id === id);
  root.querySelectorAll('[data-rk-a]').forEach(b => b.addEventListener('click', async () => {
    const r = byId(b.dataset.id); if (!r) return;
    const a = b.dataset.rkA;
    try {
      if (a === 'task') {
        const { task } = await convertRisk(store, r);
        refresh();
        offerUndo(`حُوّل «${r.title}» إلى مهمة`, () => store.taskRemove(task.id), refresh);
      } else if (a === 'treat') {
        const { task, created } = await convertRisk(store, r);
        const { undo } = await finishTask(store, task.id);
        refresh();
        offerUndo(`عُلِّم «${r.title}» معالَجاً`, () => created ? store.taskRemove(task.id) : undo(), refresh);
      } else if (a === 'owner') {
        ensureOwnersList(store);
        const cur = myRiskTask(store, r.id);
        openForm({ title: `مالك الخطر: ${r.title}`, confirmLabel: 'عيّن',
          fields: [{ name: 'owner', label: 'المالك', required: true, value: cur?.assignee || r.owner || '' }],
          confirm: async (d) => {
            const name = String(d.owner || '').trim(); if (!name) return false;
            try {
              const { task, created } = await convertRisk(store, r);
              const was = assigneeWas(store.full, task);
              await store.taskUpdate(task.id, { assignee: name });
              refresh();
              offerUndo(`عُيّن «${name}» مالكاً`, () => created ? store.taskRemove(task.id) : store.taskUpdate(task.id, alive(store, was)), refresh);
            } catch (err) { toastFail('التعيين', err); }
          } });
        document.querySelector('#modal-body [data-name="owner"]')?.setAttribute('list', 'dc-owners');
      }
    } catch (err) { toastFail('التحديث', err); refresh(); }
  }));

  root.querySelector('#rk-bulk')?.addEventListener('click', () => { ui.bulk = !ui.bulk; ui.sel.clear(); refresh(); });
  const bulkRun = (ids, treat) => {
    const rs = ids.map(byId).filter(Boolean);
    runBulk({ title: 'أثر التحديد', confirmLabel: 'طبّق',
      summary: `${treat ? 'تعليم' : 'تحويل'} ${rs.length} من المخاطر ${treat ? 'كمعالَجة' : 'إلى مهام'}`,
      items: [{ head: treat ? 'تُعلَّم معالَجة (مهمة منجزة)' : 'تُنشأ مهمة مربوطة بعمل الخطر', plus: rs.map(r => r.title) }],
      note: 'المالك وحالة المعالجة على المهمة نفسها.',
      undoLabel: `${treat ? 'عولجت' : 'حُوّلت'} ${rs.length} من المخاطر`,
      apply: () => undoable(store, async (s) => {
        const undo = [];
        const revert = async () => { for (const u of undo.reverse()) await u(); };
        try {
          for (const r of rs) {
            const { task, created } = await convertRisk(s, r);
            if (created) undo.push(() => s.taskRemove(task.id));
            if (treat && !task.done) {
              const f = await finishTask(s, task.id);
              if (!created) undo.push(f.undo);
            }
          }
        } catch (e) { await revert().catch(() => {}); throw e; } /* فشل جزئي: لا يبقى نصف تطبيق بلا تراجع */
        ui.bulk = false; ui.sel.clear();
        return revert;
      }),
      after: refresh });
  };
  bindBulkBar(root, { prefix: 'rk', sel: ui.sel, boxAttr: 'data-rk-sel', actions: {
    task: (ids) => bulkRun(ids, false), treat: (ids) => bulkRun(ids, true) } });

  root.querySelector('#rk-csv')?.addEventListener('click', () => {
    try {
      downloadFile(`risk-register-${today}.csv`, csvBlob(riskCsv(R.rows)), { adapter: store.adapter, what: 'risks', rows: R.rows.length });
    } catch { toastInfo('تعذّر التصدير في هذا المتصفح'); }
  });
}
