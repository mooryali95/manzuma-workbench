/**
 * components/structure.js  (v6.29)
 * «🧭 الهيكلة والعملاء» للمحررين:
 *  • ضبط الهيكلة: ما يخالف «مفهوم ← منتج ← مبادرة أو مشروع» مع إصلاح بنقرة.
 *  • العملاء: قائمة الجهات بمبادراتها (محتمل) ومشاريعها (متعاقد)، إضافة وتعديل.
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { hierarchyIssues, clientSummary, productOptions, matchClient, CLIENT_STATUS, KIND_OF_STATUS } from '../hierarchy-model.js';
import { clientFields, clientsEnabled } from './work-fields.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { openForm } from './modal.js';
import { toastSuccess, toastError } from './toast.js';
import { offerUndoConvert } from './undo.js';   /* P1b */
import { uid } from '../models.js';

const ID = 'st';
const TBL = { initiative: 'initiatives', project: 'projects' };
const KIND_AR = { initiative: 'مبادرة', project: 'مشروع' };

export function openStructure(store, { tab = 'issues', onChange } = {}) {
  const m = mount();
  const body = m.querySelector('.st-body');
  open(m);
  m.querySelector('[data-x]').focus();
  if (!clientsEnabled(store)) {
    body.innerHTML = `<div class="bm-setup"><b>خطوة إعداد واحدة</b><p>شغّل <code>supabase/migrations/v6_29_structure_clients.sql</code> في محرر SQL في Supabase، ثم أعد تحميل الصفحة.</p></div>`;
    return;
  }
  let q = '';
  const full = () => store.full || store.state;
  const concepts = () => new Map((full().concepts || []).map(c => [String(c.id), c]));

  const where = (w) => esc(concepts().get(String(w.parent_id))?.name || 'بلا مفهوم');
  const productSel = (w) => {
    const opts = productOptions(full(), w.parent_id);
    return `<select class="st-sel" data-fix-product="${attr(w.id)}" data-kind="${w._kind}" aria-label="اختر منتج «${attr(w.name)}»">
      <option value="">اختر المنتج…</option>${opts.map(p => `<option value="${attr(p.id)}">${esc(p.label)}</option>`).join('')}</select>`;
  };
  const clientSel = (w) => {
    const ents = [...(store.state.entities || [])].sort((a, b) => String(a.name_ar).localeCompare(String(b.name_ar), 'ar'));
    return `<select class="st-sel" data-fix-client="${attr(w.id)}" data-kind="${w._kind}" aria-label="اختر عميل «${attr(w.name)}»">
      <option value="">اختر العميل…</option>${ents.map(e => `<option value="${attr(e.id)}">${esc(nm(e.name_ar))}</option>`).join('')}</select>`;
  };
  const row = (w, ctl) => `<li class="st-row"><span class="st-name"><b>${esc(nm(w.name))}</b><small>${KIND_AR[w._kind] || 'منتج'} · ${where(w)}</small></span>${ctl}</li>`;
  const section = (title, hint, list, ctl) => list.length ? `
    <section class="st-sec"><h4>${title} <small>${list.length}</small></h4><p class="bm-note">${hint}</p>
      <ul class="st-list">${list.map(w => row(w, ctl(w))).join('')}</ul></section>` : '';

  const renderIssues = () => {
    const is = hierarchyIssues(full());
    if (!is.total) return `<p class="st-ok">✓ الهيكلة مضبوطة: كل مبادرة ومشروع تحت منتج، ولكلٍّ عميل، والأنواع توافق حالة العميل.</p>
      <p class="bm-note">يمكن الآن فرض القاعدة في القاعدة نفسها: آخر ملف <code>v6_29_structure_clients.sql</code>.</p>`;
    return `<p class="bm-note">${is.total} بنداً يحتاج ضبطاً. كل إصلاح يُحفظ فوراً ويُسجَّل.</p>` +
      section('بلا منتج', 'المبادرة والمشروع يتبعان منتجاً. اختر المنتج.', is.noProduct, productSel) +
      section('منتج من مفهوم آخر', 'العمل في مفهوم ومنتجه في مفهوم آخر. اختر منتجاً من مفهومه، أو انقل العمل.', is.crossConcept, productSel) +
      section('بلا عميل', 'لكل مبادرة عميل محتمل، ولكل مشروع عميل متعاقد.', is.noClient, clientSel) +
      section('النوع لا يوافق حالة العميل', 'الحالة تحدد النوع: محتمل ← مبادرة، متعاقد ← مشروع.', is.mismatch,
        (w) => `<button class="btn sm" data-fix-kind="${attr(w.id)}" data-kind="${w._kind}">اجعله ${KIND_AR[KIND_OF_STATUS[w.client_status]]}</button>`) +
      section('منتج باسم مفهومه', 'سمِّ المنتج بالفئة، مثل «الأيتام»، فيظهر «المفهوم · الأيتام».', is.sameName.map(p => ({ ...p, _kind: 'product' })),
        (p) => `<button class="btn sm" data-rename="${attr(p.id)}">إعادة تسمية</button>`);
  };

  const renderClients = () => {
    const list = clientSummary(matchClient(store.state.entities || [], q), full());
    return `<div class="st-tools"><input type="search" class="st-q" placeholder="ابحث عن عميل" value="${attr(q)}" aria-label="ابحث عن عميل">
        <button class="btn primary sm" data-add-client>+ عميل جديد</button></div>
      ${list.length ? `<ul class="st-list">${list.map(({ entity: e, initiatives, projects }) => `
        <li class="st-client">
          <div class="st-name"><b>${esc(nm(e.name_ar))}</b><small>${esc([e.sector, e.contact].filter(Boolean).join(' · ') || '—')}</small></div>
          <div class="st-counts"><span class="oc-chip" title="مبادرات (عميل محتمل)">🚀 ${initiatives.length}</span><span class="oc-chip good" title="مشاريع (متعاقد)">🏗 ${projects.length}</span></div>
          <button class="btn sm ghost" data-edit-client="${attr(e.id)}" aria-label="تعديل ${attr(e.name_ar)}">تعديل</button>
          ${initiatives.length + projects.length ? `<details><summary>الأعمال</summary><ul class="st-works">${[...projects, ...initiatives].map(w =>
            `<li>${w._kind === 'project' ? '🏗' : '🚀'} ${esc(nm(w.name))} <small>${CLIENT_STATUS[w.client_status] || ''}</small></li>`).join('')}</ul></details>` : ''}
        </li>`).join('')}</ul>` : '<p class="bm-note">لا عملاء بعد.</p>'}`;
  };

  const render = () => {
    const n = hierarchyIssues(full()).total;
    body.innerHTML = `
      <div class="rp-tabs" role="tablist">
        <button class="chip" role="tab" data-tab="issues" data-active="${tab === 'issues'}" aria-selected="${tab === 'issues'}">ضبط الهيكلة <small>${n}</small></button>
        <button class="chip" role="tab" data-tab="clients" data-active="${tab === 'clients'}" aria-selected="${tab === 'clients'}">العملاء <small>${(store.state.entities || []).length}</small></button>
      </div>
      <div class="st-panel">${tab === 'issues' ? renderIssues() : renderClients()}</div>`;
  };
  render();

  const findWork = (id, kind) => (full()[TBL[kind] || 'products'] || []).find(r => String(r.id) === String(id));
  const save = async (kind, id, patch, summary) => {
    try {
      await store.actUpdate(TBL[kind] || 'products', id, patch);
      await store.logAudit({ action: 'item_structure', entity_type: kind, entity_id: String(id), summary_ar: summary });
      onChange?.();
      render();
    } catch (e) { if (e?.message !== 'PROPOSAL_SUBMITTED') toastError(e.message || 'تعذّر الحفظ'); else render(); }
  };

  body.onchange = async (e) => {
    const t = e.target;
    if (t.dataset.fixProduct && t.value) {
      const w = findWork(t.dataset.fixProduct, t.dataset.kind);
      const p = productOptions(full(), w?.parent_id).find(x => x.id === t.value);
      await save(t.dataset.kind, t.dataset.fixProduct, { parent_item_id: t.value }, `ربط «${w?.name}» بالمنتج «${p?.label}»`);
    } else if (t.dataset.fixClient && t.value) {
      const w = findWork(t.dataset.fixClient, t.dataset.kind);
      const status = w?.client_status || (t.dataset.kind === 'project' ? 'contracted' : 'prospect');
      const ent = (store.state.entities || []).find(x => String(x.id) === t.value);
      await save(t.dataset.kind, t.dataset.fixClient, { entity_id: t.value, client_status: status }, `عميل «${w?.name}»: ${ent?.name_ar}`);
    }
  };
  body.oninput = (e) => {
    if (!e.target.classList.contains('st-q')) return;
    q = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const inp = body.querySelector('.st-q'); inp.focus(); inp.setSelectionRange(pos, pos);
  };
  body.onclick = async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.tab) { tab = t.dataset.tab; render(); return; }
    if (t.dataset.fixKind) {
      const w = findWork(t.dataset.fixKind, t.dataset.kind);
      const to = KIND_OF_STATUS[w.client_status];
      t.disabled = true;
      try { const from = t.dataset.kind, before = { ...w }; await store.convertItemKind(w, from, to); onChange?.(); render();
        offerUndoConvert(store, { before, from, to, message: `حُوّل «${w.name || ''}» إلى ${to === 'project' ? 'مشروع' : 'مبادرة'}`, after: () => { onChange?.(); render(); } }); }
      catch (err) { t.disabled = false; toastError(err.message || 'تعذّر التحويل'); }
      return;
    }
    if (t.dataset.rename) {
      const p = (full().products || []).find(r => String(r.id) === t.dataset.rename);
      const c = concepts().get(String(p?.parent_id));
      openForm({ title: `إعادة تسمية «${p.name}»`, confirmLabel: 'حفظ',
        fields: [{ name: 'name', label: 'الفئة التي يخدمها المنتج', required: true, placeholder: 'مثل: الأيتام',
          help: `يُحفظ «${c?.name || ''} · الفئة» ويظهر هكذا في الشجرة.` }],
        confirm: async ({ name }) => {
          if (!name) return false;
          const full = `${c?.name || ''} · ${name.trim()}`.replace(/^ · /, '');
          await save('product', p.id, { name: full }, `إعادة تسمية المنتج «${p.name}» إلى «${full}»`);
          openStructure(store, { tab, onChange });
        } });
      return;
    }
    if (t.dataset.addClient !== undefined || t.dataset.editClient) {
      const ent = t.dataset.editClient ? (store.state.entities || []).find(x => String(x.id) === t.dataset.editClient) : null;
      openForm({ title: ent ? `تعديل «${ent.name_ar}»` : 'عميل جديد', fields: clientFields(ent),
        confirm: async (d) => {
          if (!d.name_ar) return false;
          const rec = { name_ar: d.name_ar.trim(), sector: d.sector || null, contact: d.contact || null, notes: d.notes || null };
          try {
            if (ent) await store.actUpdate('entities', ent.id, rec);
            else await store.actCreate('entities', { id: uid('ent'), kind: 'عميل', ...rec });
            await store.logAudit({ action: ent ? 'entity_update' : 'entity_create', entity_type: 'entity',
              summary_ar: `${ent ? 'تعديل' : 'إضافة'} عميل: «${rec.name_ar}»` });
            toastSuccess(ent ? 'تم التعديل' : 'أُضيف العميل');
            onChange?.();
          } catch (err) { if (err?.message !== 'PROPOSAL_SUBMITTED') { toastError(err.message || 'تعذّر الحفظ'); return false; } }
          openStructure(store, { tab: 'clients', onChange });
        } });
    }
  };
}

function mount() {
  let m = document.getElementById(ID + '-modal');
  if (m) return m;
  const bd = document.createElement('div');
  bd.className = 'backdrop'; bd.id = ID + '-backdrop';
  bd.addEventListener('click', close);
  document.body.appendChild(bd);
  m = document.createElement('div');
  m.className = 'modal bm-modal st-modal'; m.id = ID + '-modal';
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'st-title');
  m.innerHTML = `
    <div class="modal-head"><h3 id="st-title">🧭 الهيكلة والعملاء</h3>
      <button class="btn ghost" data-x aria-label="إغلاق">✕</button></div>
    <div class="modal-body st-body"></div>`;
  document.body.appendChild(m);
  m.querySelector('[data-x]').addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && m.dataset.open === 'true') close(); });
  return m;
}
function open(m) { m.dataset.open = 'true'; document.getElementById(ID + '-backdrop').dataset.open = 'true'; }
function close() {
  const m = document.getElementById(ID + '-modal'); if (m) m.dataset.open = 'false';
  const bd = document.getElementById(ID + '-backdrop'); if (bd) bd.dataset.open = 'false';
}
