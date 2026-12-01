/**
 * components/quick-create.js (v6.34)
 * «＋ جديد»: إضافة موحّدة لأي مستوى من مكان واحد.
 *   الخطوة 1: اختر المستوى (مفهوم، منتج، مبادرة، مشروع)
 *   الخطوة 2: الاسم والأب المناسب وحده (المحفظة للمفهوم، المفهوم للمنتج، المنتج للعمل)
 *            وللعمل: العميل وحالته
 *   بعد الحفظ تُفتح صفحة العنصر الجديد مباشرة.
 */

import { CREATE_LEVELS, parentOptions } from '../item-model.js';
import { productLabel } from '../hierarchy-model.js';
import { workFields, readWork } from './work-fields.js';
import { openForm } from './modal.js';
import { toastSuccess, toastError } from './toast.js';
import { uid } from '../models.js';
import { escapeText as esc } from '../utils.js';

const TABLE = { concept: 'concepts', product: 'products', initiative: 'initiatives', project: 'projects' };
const AR = { initiative: 'مبادرة', project: 'مشروع', product: 'منتج' };

/**
 * opts: { level?, parentId?, conceptId? }
 *   level بلا قيمة ← تُعرض خطوة اختيار المستوى
 *   parentId: الأب مختار مسبقاً (محفظة أو مفهوم أو منتج بحسب المستوى)
 *   conceptId: للأعمال، يقدّم منتجات هذا المفهوم أولاً
 */
export function openQuickCreate(store, router, opts = {}) {
  if (!store.canWrite || store.isProposer) { toastError('الإضافة للمحررين'); return; }
  if (!opts.level) return chooseLevel(store, router, opts);
  /* v6.56: في وضع التسطيح تُنشأ المبادرة والمشروع بمحفظة وخط وبراند */
  if (store.flat && (opts.level === 'initiative' || opts.level === 'project')) return flatForm(store, router, opts);
  return createForm(store, router, opts);
}

/* ─── الخطوة 1 ─── */
function chooseLevel(store, router, opts) {
  const bd = document.createElement('div');
  bd.className = 'backdrop'; bd.dataset.open = 'true';
  const m = document.createElement('div');
  m.className = 'modal qc-modal'; m.dataset.open = 'true';
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'qc-t');
  m.innerHTML = `
    <div class="modal-head"><h3 id="qc-t">＋ جديد</h3><button class="btn ghost" data-x aria-label="إغلاق">✕</button></div>
    <div class="modal-body">
      <p class="qc-lead">ماذا تضيف؟</p>
      <div class="qc-grid">${CREATE_LEVELS.filter(l => !store.flat || l.key === 'initiative' || l.key === 'project').map(l => `
        <button type="button" class="qc-card" data-level="${l.key}">
          <span class="qc-ic" aria-hidden="true">${l.icon}</span>
          <b>${l.ar}</b><small>${esc(l.hint)}</small>
        </button>`).join('')}</div>
      <p class="qc-path" aria-hidden="true">${store.flat ? '▤ محفظة ← 🚀 مبادرة أو 🏗 مشروع' : '💡 مفهوم ← 📦 منتج ← 🚀 مبادرة أو 🏗 مشروع'}</p>
    </div>`;
  const close = () => { bd.remove(); m.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  bd.addEventListener('click', close);
  m.querySelector('[data-x]').addEventListener('click', close);
  m.addEventListener('click', (e) => {
    const c = e.target.closest('[data-level]');
    if (!c) return;
    close();
    createForm(store, router, { ...opts, level: c.dataset.level });
  });
  document.body.append(bd, m);
  m.querySelector('[data-level]').focus();
}

/* ─── الخطوة 2 ─── */
function createForm(store, router, { level, parentId = '', conceptId = '' }) {
  const L = CREATE_LEVELS.find(l => l.key === level);
  const state = store.state;
  const isWork = level === 'initiative' || level === 'project';
  const parents = parentOptions(state, level);
  if (!parents.length && level !== 'concept') {
    const need = level === 'product' ? 'مفهوماً' : 'منتجاً';
    toastError(`أضف ${need} أولاً: ${L.ar} يتبع ${need}`);
    return openQuickCreate(store, router, { level: level === 'product' ? 'concept' : 'product' });
  }
  const concepts = new Map((state.concepts || []).map(c => [String(c.id), c]));

  const fields = [];
  if (level === 'product') {
    fields.push({ name: '_parent', label: 'المفهوم', type: 'select', required: true, value: parentId,
      options: [{ value: '', label: 'اختر المفهوم…' }, ...parents] });
    fields.push({ name: 'name', label: 'الفئة التي يخدمها', required: true, placeholder: 'مثل: الأيتام، الموهوبون',
      help: 'يُعرض «المفهوم · الفئة»، مثل «بناء الأهلية · الأيتام».' });
  } else if (level === 'concept') {
    fields.push({ name: 'name', label: 'اسم المفهوم', required: true, placeholder: 'مثل: بناء الأهلية' });
    fields.push({ name: '_parent', label: 'المحفظة', type: 'select', value: parentId,
      options: [{ value: '', label: '— غير مصنف —' }, ...parents] });
  } else {
    fields.push({ name: 'name', label: `اسم ${L.ar}`, required: true, placeholder: 'مثل: أيتام كوسوفو' });
    /* المنتج والعميل وحالته من حقول الهيكلة نفسها، والحالة مضبوطة على المستوى المختار */
    const wf = workFields(store, conceptId, { parent_item_id: parentId, client_status: level === 'project' ? 'contracted' : 'prospect' });
    if (!wf.length) {   /* قبل ترحيل v6.29: المنتج وحده */
      fields.push({ name: '_product', label: 'المنتج', type: 'select', required: true, value: parentId,
        options: [{ value: '', label: 'اختر المنتج…' }, ...parents] });
    }
    fields.push(...wf.map(f => f.name === '_product'
      ? { ...f, label: 'المنتج', required: true, options: [{ value: '', label: 'اختر المنتج…' }, ...f.options.filter(o => o.value !== '')], help: 'المبادرة والمشروع يتبعان منتجاً.' }
      : f));
  }
  fields.push({ name: 'owner', label: 'المسؤول (اختياري)' });
  fields.push({ name: 'description', label: 'الوصف (اختياري)', type: 'textarea' });

  openForm({
    title: `${L.icon} ${L.ar} جديد${level === 'initiative' ? 'ة' : ''}`,
    confirmLabel: 'إضافة وفتح صفحته',
    fields,
    confirm: async (data) => {
      const name = String(data.name || '').trim();
      if (!name) return false;
      try {
        let row, href;
        if (level === 'concept') {
          row = await store.actCreate('concepts', { id: uid('cn'), name, description: data.description || null,
            portfolio_id: data._parent || null, is_active: true, sort_order: (state.concepts || []).length });
          href = ['concept', { id: row?.id }];
        } else if (level === 'product') {
          if (!data._parent) { toastError('اختر المفهوم'); return false; }
          const c = concepts.get(String(data._parent));
          row = await store.actCreate('products', { id: uid('itm'), name: productLabel(c?.name, name),   /* «المفهوم · الفئة» دون تكرار اسم المفهوم */
            parent_id: data._parent, entity_type: 'منتج', owner: data.owner || null, description: data.description || null, is_active: true });
          href = ['item', { id: row?.id }];
        } else {
          if (!data._product) { toastError('اختر المنتج'); return false; }
          const work = await readWork(store, data, level);
          if (!work) return false;
          const prod = (state.products || []).find(p => String(p.id) === String(data._product));
          row = await store.actCreate(TABLE[work.kind], { id: uid('itm'), name, parent_id: prod?.parent_id || null,
            entity_type: AR[work.kind], owner: data.owner || null, description: data.description || null, is_active: true, ...work.patch });
          href = ['item', { id: row?.id }];
        }
        if (!row) return;   /* اقتراح أُرسل للمالك */
        await store.logAudit({ action: `${level}_create`, entity_type: level, entity_id: String(row.id),
          summary_ar: `إضافة ${L.ar}: «${name}»` });
        toastSuccess(`أُضيف ${L.ar}: ${name}`);
        router.navigate(...href);
      } catch (e) {
        if (e?.message === 'PROPOSAL_SUBMITTED') return;
        toastError('تعذّرت الإضافة: ' + (e.message || e));
        return false;
      }
    }
  });
}

/* ─── v6.56 «التسطيح»: المحفظة إلزامية، والخط والبراند وسمان اختياريان ───
   opts.parentId: محفظة مختارة مسبقاً؛ opts.lineId: خط مختار مسبقاً */
function flatForm(store, router, { level, parentId = '', lineId = '' }) {
  const L = CREATE_LEVELS.find(l => l.key === level);
  const state = store.state;
  const pfs = (state.portfolios || []).filter(p => p.is_active !== false);
  if (!pfs.length) { toastError('أضف محفظة أولاً'); return; }
  const lines = (state.concepts || []).filter(c => c.is_active !== false && !c.archived_at && !c.is_default_line);
  /* v6.56: الخطوط تُصفّى بالمحفظة المختارة (وما لا محفظة له يصلح لكل محفظة)، وتُحدَّث عند تغيير المحفظة */
  const linesOf = (pf) => lines.filter(c => !pf || c.portfolio_id == null || String(c.portfolio_id) === String(pf));
  const lineOptions = (pf) => [{ value: '', label: '— بلا خط —' }, ...linesOf(pf).map(c => ({ value: c.id, label: c.name }))];
  const brands = store.brandsEnabled ? store.brands : [];
  const wf = workFields(store, '', { client_status: level === 'project' ? 'contracted' : 'prospect' }).filter(f => f.name !== '_product');
  const pf0 = parentId || (pfs.length === 1 ? pfs[0].id : '');
  const fields = [
    { name: 'name', label: `اسم ${L.ar}`, required: true, placeholder: 'مثل: أيتام كوسوفو' },
    { name: '_pf', label: 'المحفظة', type: 'select', required: true, value: pf0,
      options: [{ value: '', label: 'اختر المحفظة…' }, ...pfs.map(p => ({ value: p.id, label: p.name_ar }))] },
    { name: '_line', label: 'الخط (اختياري)', type: 'select', value: lineId, options: lineOptions(pf0) },
    ...(brands.length ? [{ name: '_brand', label: 'البراند (اختياري)', type: 'select', value: '',
      options: [{ value: '', label: '— بلا براند —' }, ...brands.map(b => ({ value: b.id, label: b.name }))] }] : []),
    ...wf,
    { name: 'owner', label: 'المسؤول (اختياري)' },
    { name: 'description', label: 'الوصف (اختياري)', type: 'textarea' }
  ];
  openForm({
    title: `${L.icon} ${L.ar} جديد${level === 'initiative' ? 'ة' : ''}`,
    confirmLabel: 'إضافة وفتح صفحته',
    fields,
    confirm: async (data) => {
      const name = String(data.name || '').trim();
      if (!name) return false;
      if (!data._pf) { toastError('اختر المحفظة'); return false; }
      try {
        const work = await readWork(store, data, level);
        if (!work) return false;
        const row = await store.createFlatWork(work.kind, { portfolioId: data._pf, lineId: data._line || null, brandId: data._brand || null,
          name, owner: data.owner || null, description: data.description || null, ...work.patch });
        if (!row) return;   /* اقتراح أُرسل للمالك */
        await store.logAudit({ action: `${level}_create`, entity_type: level, entity_id: String(row.id),
          summary_ar: `إضافة ${L.ar}: «${name}»` });
        toastSuccess(`أُضيف ${L.ar}: ${name}`);
        router.navigate('item', { id: row.id });
      } catch (e) {
        if (e?.message === 'PROPOSAL_SUBMITTED') return;
        toastError('تعذّرت الإضافة: ' + (e.message || e));
        return false;
      }
    }
  });
  /* v6.56: تحديث خيارات الخط عند تغيير المحفظة، مع إبقاء الخط المختار إن بقي صالحاً */
  const pfSel = document.querySelector('#modal-body select[data-name="_pf"]');
  const lineSel = document.querySelector('#modal-body select[data-name="_line"]');
  pfSel?.addEventListener('change', () => {
    if (!lineSel) return;
    const keep = lineSel.value;
    lineSel.replaceChildren(...lineOptions(pfSel.value).map(o => {
      const op = document.createElement('option');
      op.value = o.value; op.textContent = o.label;
      return op;
    }));
    lineSel.value = linesOf(pfSel.value).some(c => String(c.id) === String(keep)) ? keep : '';
  });
}
