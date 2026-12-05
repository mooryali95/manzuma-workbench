/**
 * components/move-panel.js (WP10)
 * «الإدارة ← الهيكل» (للمالك): نقل ذري بالجملة — الأعمال بين الخطوط/المحافظ، والخطوط بين المحافظ،
 * والمحافظ بين المجالس، والمجالس بين الكيانات. الخطوات: النوع ← التحديد ← الهدف ← معاينة الأثر ← تأكيد، ثم «تراجع».
 * المنطق في move-model.js (نقي)، والتطبيق في store.bulkMove (wb_bulk_move على الخادم).
 */

import { MOVE_KINDS, ITEM_TABLES, impactLines } from '../move-model.js';
import { lifeOf } from '../lifecycle-model.js';
import { count } from '../ar.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { toastSuccess, toastError, toastUndo } from './toast.js';

const nm = (r) => r?.name_ar || r?.name || '—';
const live = (full, tb) => { const L = lifeOf(full); return (full?.[tb] || []).filter(r => L.isLive(tb, r)); };

/* المصادر والأهداف لكل نوع (الحي فقط؛ المؤرشف يُستعاد أولاً) */
export function moveOptions(full, kind) {
  const pfName = (id) => nm((full?.portfolios || []).find(p => String(p.id) === String(id)));
  const cnName = (id) => nm((full?.councils || []).find(c => String(c.id) === String(id)));
  if (kind === 'works') return {
    sources: ITEM_TABLES.flatMap(tb => live(full, tb).map(w => ({ id: w.id, label: nm(w), hint: pfName(w.portfolio_override_id) }))),
    targets: [
      ...live(full, 'portfolios').map(p => ({ id: p.id, label: `${nm(p)} (المحفظة — الخط العام)`, table: 'portfolios' })),
      ...live(full, 'concepts').filter(c => !c.is_default_line).map(c => ({ id: c.id, label: `${nm(c)} ← ${pfName(c.portfolio_id)}`, table: 'concepts' }))
    ] };
  if (kind === 'lines') return {
    sources: live(full, 'concepts').filter(c => !c.is_default_line).map(c => ({ id: c.id, label: nm(c), hint: pfName(c.portfolio_id) })),
    targets: live(full, 'portfolios').map(p => ({ id: p.id, label: `${nm(p)} ← ${cnName(p.council_id)}`, table: 'portfolios' })) };
  if (kind === 'portfolios') return {
    sources: live(full, 'portfolios').map(p => ({ id: p.id, label: nm(p), hint: cnName(p.council_id) })),
    targets: live(full, 'councils').filter(c => !c._virtual).map(c => ({ id: c.id, label: nm(c), table: 'councils' })) };
  return {
    sources: live(full, 'councils').filter(c => !c._virtual).map(c => ({ id: c.id, label: nm(c),
      hint: nm((full?.orgs || []).find(o => String(o.id) === String(c.org_id))) })),
    targets: live(full, 'orgs').map(o => ({ id: o.id, label: nm(o), table: 'orgs' })) };
}

export function renderMovePanel(host, store, { onChange = () => {} } = {}) {
  if (!host) return;
  const st = { kind: 'works', sel: new Set(), target: '', plan: null, q: '' };
  const draw = () => {
    const { sources, targets } = moveOptions(store.full, st.kind);
    const q = st.q.trim();
    const shown = q ? sources.filter(s => s.label.includes(q) || String(s.hint || '').includes(q)) : sources;
    const plan = st.plan;
    host.innerHTML = `
    <section class="card og-card adm-move" data-sec="move" aria-label="النقل في الهيكل">
      <header class="og-head"><h3>⇄ النقل في الهيكل <small>(Bulk move)</small></h3></header>
      <p class="it-muted">نقل ذري: يُطبَّق كله أو لا شيء، مع معاينة الأثر قبل التأكيد و«تراجع» بعده. المؤرشف لا يُنقل ولا يُنقل إليه.</p>
      <div class="mv-kinds" role="radiogroup" aria-label="نوع النقل">
        ${Object.entries(MOVE_KINDS).map(([k, v]) => `<button type="button" class="btn sm${k === st.kind ? ' primary' : ' ghost'}" role="radio" aria-checked="${k === st.kind}" data-mv-kind="${k}">${esc(v.label)}</button>`).join('')}
      </div>
      <input type="search" class="mv-q" data-mv-q placeholder="بحث" aria-label="بحث في العناصر" value="${attr(st.q)}">
      <ul class="mv-list" data-mv-list>
        ${shown.length ? shown.map(s => `<li><label><input type="checkbox" data-mv-id="${attr(s.id)}"${st.sel.has(String(s.id)) ? ' checked' : ''}>
          ${esc(s.label)}${s.hint ? ` <small class="it-muted">${esc(s.hint)}</small>` : ''}</label></li>`).join('') : '<li class="it-muted">لا عناصر</li>'}
      </ul>
      <label class="mv-target">إلى ${esc(MOVE_KINDS[st.kind].targetNoun)}:
        <select data-mv-target aria-label="الهدف"><option value="">— اختر —</option>
          ${targets.map(t => `<option value="${attr(t.table + '|' + t.id)}"${st.target === t.table + '|' + t.id ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}
        </select></label>
      <div class="acc-actions"><small class="it-muted" data-mv-count>${esc(count(st.sel.size, 'item'))} محدد</small><span class="acc-spacer"></span>
        <button type="button" class="btn" data-mv-preview${st.sel.size && st.target ? '' : ' disabled'}>معاينة الأثر</button></div>
      ${plan ? previewHtml(plan) : ''}
    </section>`;
    wire();
  };
  const previewHtml = (plan) => plan.ok ? `<div class="mv-preview" data-mv-plan role="status">
      <p><strong>${esc(count(plan.moved.length, MOVE_KINDS[st.kind].noun))}</strong> إلى «${esc(plan.target.name)}»</p>
      <ul>${impactLines(plan, count).map(l => `<li>${esc(l)}</li>`).join('')}</ul>
      ${plan.warnings.map(w => `<p class="mv-warn">${esc(w)}</p>`).join('')}
      ${plan.skipped.length ? `<p class="it-muted" data-mv-skipped>يُتخطّى ${esc(count(plan.skipped.length, 'item'))}: ${esc([...new Set(plan.skipped.map(s => s.reason))].join('، '))}</p>` : ''}
      <div class="acc-actions"><span class="acc-spacer"></span>
        <button type="button" class="btn" data-mv-cancel>إلغاء</button>
        <button type="button" class="btn primary" data-mv-apply>تأكيد النقل</button></div></div>`
    : `<p class="mv-warn" data-mv-error role="alert">${esc(plan.errors[0])}</p>`;

  const wire = () => {
    host.querySelectorAll('[data-mv-kind]').forEach(b => b.addEventListener('click', () => {
      st.kind = b.dataset.mvKind; st.sel.clear(); st.target = ''; st.plan = null; draw();
    }));
    host.querySelector('[data-mv-q]')?.addEventListener('change', (e) => { st.q = e.target.value; draw(); });
    host.querySelectorAll('[data-mv-id]').forEach(c => c.addEventListener('change', () => {
      if (c.checked) st.sel.add(c.dataset.mvId); else st.sel.delete(c.dataset.mvId);
      st.plan = null; draw();
    }));
    host.querySelector('[data-mv-target]')?.addEventListener('change', (e) => { st.target = e.target.value; st.plan = null; draw(); });
    host.querySelector('[data-mv-preview]')?.addEventListener('click', () => {
      const [table, id] = st.target.split('|');
      st.plan = store.previewMove(st.kind, [...st.sel], { table, id });
      draw();
    });
    host.querySelector('[data-mv-cancel]')?.addEventListener('click', () => { st.plan = null; draw(); });
    host.querySelector('[data-mv-apply]')?.addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      const [table, id] = st.target.split('|');
      try {
        const res = await store.bulkMove(st.kind, [...st.sel], { table, id });
        const n = res.plan.moved.length, noun = MOVE_KINDS[st.kind].noun;
        st.sel.clear(); st.plan = null; draw(); onChange();
        toastUndo(`نُقل ${count(n, noun)} إلى «${res.plan.target.name}»`, async () => {
          try { await store.undoMove(res); toastSuccess('تُراجع عن النقل'); draw(); onChange(); }
          catch (err) { toastError('تعذّر التراجع: ' + err.message); }
        });
      } catch (err) { toastError('تعذّر النقل: ' + err.message); st.plan = null; draw(); }
    });
  };
  draw();
}
