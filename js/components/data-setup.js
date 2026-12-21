/**
 * components/data-setup.js (S4 «ترتيب بياناتك»)
 * داخل «الإدارة ← الهيكل» (للمالك وحده): ثلاث بطاقات، كلٌّ بمعاينة ثم دفعة واحدة مع «تراجع»، ولا حذف:
 *  • «مجالس بلا كيان»: تحديد متعدد ← «انقل إلى كيان…» (كيان قائم أو جديد يُنشأ في الدفعة نفسها).
 *  • «أصلح الأنواع»: الأنواع المخزّنة باسم بديل ← المفاتيح القياسية.
 *  • «أصلح الكل»: الأعمال بالشكل القديم (parent_id ← منتج) ← الشكل الحديث الذي يتوقعه resolveHome.
 * النموذج في js/data-setup-model.js. دون اتصال: يُرفض قبل أي كتابة (assertOnline('setup')).
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { councilsWithoutOrg, portfoliosOf, planMove, kindFixes, kindOps, workShapeFixes, workOps } from '../data-setup-model.js';
import { kindLabel } from '../kind-model.js';
import { uid } from '../models.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { confirm } from './modal.js';
import { toastSuccess, toastError, toastUndo } from './toast.js';

const NEW = '__new__';

export function renderDataSetup(host, store, { onChange = () => {} } = {}) {
  if (!host || !store.orgsEnabled) return;
  const st = { sel: new Set(), target: '', newName: '' };
  const refresh = () => { draw(); onChange(); };
  const run = async (ops, audit, msg, undoMsg) => {
    try {
      const res = await store.applySetupOps(ops, audit);
      st.sel.clear(); st.newName = '';
      refresh();
      if (res) toastUndo(msg, async () => {
        try { await store.undoStructure(res); toastSuccess(undoMsg); refresh(); }
        catch (e) { toastError('تعذّر التراجع: ' + e.message); }
      });
    } catch (e) { toastError('تعذّر التطبيق: ' + e.message); refresh(); }
  };

  const draw = () => {
    const full = store.full;
    const councils = councilsWithoutOrg(full);
    const live = new Set(councils.map(c => String(c.id)));
    for (const id of [...st.sel]) if (!live.has(id)) st.sel.delete(id);
    const orgs = store.allOrgs;
    if (st.target && st.target !== NEW && !orgs.some(o => String(o.id) === st.target)) st.target = '';
    const kinds = kindFixes(full), works = workShapeFixes(full);
    const pfN = (c) => portfoliosOf(full, [c.id]).length;
    const kl = (f) => kindLabel(f.table === 'councils' ? 'council' : 'portfolio', f.to, f.table === 'councils' ? store.councilKinds : store.portfolioKinds) || f.to;
    host.innerHTML = `
    <section class="card og-card ds-card" data-ds="councils" aria-label="مجالس بلا كيان">
      <header class="og-head"><h3>🗂 مجالس بلا كيان <small class="tnum" data-ds-n>${councils.length}</small></h3></header>
      ${councils.length ? `
      <p class="it-muted">حدّد المجالس ثم انقلها إلى كيان. محافظ المجلس تتبعه (كيان المحفظة من مجلسها).</p>
      <label class="ds-all"><input type="checkbox" data-ds-all${st.sel.size === councils.length ? ' checked' : ''}> تحديد الكل</label>
      <ul class="ds-list">${councils.map(c => `<li><label><input type="checkbox" data-ds-c="${attr(c.id)}"${st.sel.has(String(c.id)) ? ' checked' : ''}>
        ${esc(c.icon || '🏛')} ${esc(nm(c.name_ar))} <small class="it-muted tnum">${pfN(c)} محفظة</small></label></li>`).join('')}</ul>
      <div class="ds-move">
        <label>الكيان <select data-ds-target aria-label="الكيان الهدف">
          <option value="">— اختر —</option>
          ${orgs.map(o => `<option value="${attr(o.id)}"${String(o.id) === st.target ? ' selected' : ''}>${esc(nm(o.name_ar))}</option>`).join('')}
          <option value="${NEW}"${st.target === NEW ? ' selected' : ''}>＋ كيان جديد…</option></select></label>
        ${st.target === NEW ? `<label>اسم الكيان <input type="text" data-ds-new value="${attr(st.newName)}" placeholder="مثل: منظومة"></label>` : ''}
        <button type="button" class="btn sm primary" data-ds-move${st.sel.size ? '' : ' disabled'}>انقل إلى كيان…</button>
      </div>` : '<p class="it-muted" data-ds-done>كل مجلس مربوط بكيان.</p>'}
    </section>

    <section class="card og-card ds-card" data-ds="kinds" aria-label="الأنواع">
      <header class="og-head"><h3>🏷 الأنواع <small class="tnum">${kinds.length}</small></h3>
        ${kinds.length ? '<button type="button" class="btn sm" data-ds-kinds>أصلح الأنواع</button>' : ''}</header>
      ${kinds.length ? `<ul class="ds-list">${kinds.map(f => `<li data-ds-kind="${attr(f.table + ':' + f.id)}">${esc(nm(f.name))} <small class="it-muted"><span dir="ltr">${esc(f.from)}</span> ← ${esc(kl(f))}</small></li>`).join('')}</ul>`
        : '<p class="it-muted" data-ds-done>كل الأنواع بمفاتيحها القياسية.</p>'}
    </section>

    <section class="card og-card ds-card" data-ds="works" aria-label="شكل الأعمال">
      <header class="og-head"><h3>🧩 شكل الأعمال <small class="tnum">${works.length}</small></h3>
        ${works.length ? '<button type="button" class="btn sm" data-ds-works>أصلح الكل</button>' : ''}</header>
      ${works.length ? `<p class="it-muted">أعمال تشير مباشرة إلى منتج (الشكل القديم): تُنقل إلى «المفهوم ← المنتج» دون تغيير موطنها، ولا يُحذف شيء.</p>
        <ul class="ds-list">${works.map(f => `<li data-ds-work="${attr(f.id)}">${esc(nm(f.name))} <small class="it-muted">← ${esc(f.product)}</small></li>`).join('')}</ul>`
        : '<p class="it-muted" data-ds-done>كل الأعمال بالشكل الحديث.</p>'}
    </section>`;
    wire(councils, kinds, works);
  };

  const wire = (councils, kinds, works) => {
    /* التحديد في مكانه: لا إعادة رسم فلا يضيع التركيز */
    const syncSel = () => {
      const all = host.querySelector('[data-ds-all]');
      if (all) all.checked = councils.length > 0 && st.sel.size === councils.length;
      host.querySelectorAll('[data-ds-c]').forEach(b => { b.checked = st.sel.has(b.dataset.dsC); });
      const mv = host.querySelector('[data-ds-move]');
      if (mv) mv.disabled = !st.sel.size;
    };
    host.querySelectorAll('[data-ds-c]').forEach(b => b.addEventListener('change', () => {
      if (b.checked) st.sel.add(b.dataset.dsC); else st.sel.delete(b.dataset.dsC);
      syncSel();
    }));
    host.querySelector('[data-ds-all]')?.addEventListener('change', (e) => {
      st.sel = e.target.checked ? new Set(councils.map(c => String(c.id))) : new Set(); syncSel();
    });
    host.querySelector('[data-ds-target]')?.addEventListener('change', (e) => {
      st.target = e.target.value; draw();
      (st.target === NEW ? host.querySelector('[data-ds-new]') : host.querySelector('[data-ds-target]'))?.focus();
    });
    host.querySelector('[data-ds-new]')?.addEventListener('input', (e) => { st.newName = e.target.value; });
    host.querySelector('[data-ds-move]')?.addEventListener('click', () => {
      const plan = planMove(store.full, [...st.sel], st.target === NEW ? { newOrg: { id: uid('org'), name_ar: st.newName } } : { orgId: st.target });
      if (plan.error) { toastError(plan.error); return; }
      confirm({ title: 'انقل إلى كيان', message: `${plan.text}.\nلا يُحذف شيء، ويمكنك «تراجع».`, confirmLabel: 'انقل',
        onConfirm: () => run(plan.ops, 'setup_move_councils', plan.text.replace('سيُنقل', 'نُقل'), 'تُراجع عن النقل') });
    });
    host.querySelector('[data-ds-kinds]')?.addEventListener('click', () => {
      confirm({ title: 'أصلح الأنواع', message: `سيُكتب المفتاح القياسي لـ${kinds.length} صف (${kinds.map(f => f.from + ' ← ' + f.to).join('، ')}).\nلا يُحذف شيء، ويمكنك «تراجع».`,
        confirmLabel: 'أصلح', onConfirm: () => run(kindOps(kinds), 'setup_fix_kinds', `أُصلح ${kinds.length} نوع`, 'تُراجع عن إصلاح الأنواع') });
    });
    host.querySelector('[data-ds-works]')?.addEventListener('click', () => {
      confirm({ title: 'أصلح شكل الأعمال', message: `سيُنقل ${works.length} عمل إلى الشكل الحديث (المفهوم ← المنتج) دون تغيير موطنه.\nلا يُحذف شيء، ويمكنك «تراجع».`,
        confirmLabel: 'أصلح الكل', onConfirm: () => run(workOps(works), 'setup_fix_works', `أُصلح شكل ${works.length} عمل`, 'تُراجع عن إصلاح الأعمال') });
    });
  };
  draw();
}
