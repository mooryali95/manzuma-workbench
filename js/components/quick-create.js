/**
 * components/quick-create.js (v6.34، أُعيد ترتيبه: العمل أولاً)
 * «＋ جديد»: مبادرة أو مشروع بطاقتان رئيسيتان، ثم «أو أضف وسماً: الخط · البراند».
 *   الخط (المفهوم) والبراند (المنتج) وسوم اختيارية للتصنيف والفرز والربط، لا مستويات إلزامية.
 *   متى طُبّق ترحيل v6_56 يُنشأ العمل بمحفظة وخط وبراند اختياريين في الوضعين (createFlatWork)،
 *   وقبله يُعرض النموذج القديم مع شرح اختيار الأب بلغة بسيطة.
 *   بعد الحفظ تُفتح صفحة العنصر الجديد مباشرة.
 */

import { CREATE_LEVELS, parentOptions } from '../item-model.js';
import { productLabel } from '../hierarchy-model.js';
import { PRIMARY_CHOICES, TAG_CHOICES, TAGS_NOTE, useWorkForm, formTitle, workPrefill } from '../quick-create-model.js';
import { icon } from '../icons.js';
import { workFields, readWork } from './work-fields.js';
import { openForm } from './modal.js';
import { toastSuccess, toastError } from './toast.js';
import { uid } from '../models.js';
import { escapeText as esc } from '../utils.js';

const TABLE = { concept: 'concepts', product: 'products', initiative: 'initiatives', project: 'projects' };
const AR = { initiative: 'مبادرة', project: 'مشروع', product: 'منتج' };
const LABEL = { concept: 'خط', product: 'براند', initiative: 'مبادرة', project: 'مشروع' };

/**
 * opts: { level?, parentId?, conceptId?, lineId? }
 *   level بلا قيمة ← تُعرض خطوة الاختيار
 *   parentId: الأب مختار مسبقاً (محفظة أو خط أو براند/منتج)
 *   conceptId: للأعمال، الخط المقترح
 */
export function openQuickCreate(store, router, opts = {}) {
  if (!store.canWrite || store.isProposer) { toastError('الإضافة للمحررين'); return; }
  if (!opts.level) return chooseLevel(store, router, opts);
  if (useWorkForm(store, opts.level)) return flatForm(store, router, opts);
  return createForm(store, router, opts);
}

/* ─── الخطوة 1 ─── */
function chooseLevel(store, router, opts) {
  const bd = document.createElement('div');
  bd.className = 'backdrop'; bd.dataset.open = 'true';
  const m = document.createElement('div');
  m.className = 'modal qc-modal'; m.dataset.open = 'true';
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'qc-t');
  /* في وضع التسطيح لا يُنشأ «براند» من هنا (البراند يُختار من قائمة البراندات) */
  const tags = TAG_CHOICES.filter(t => !store.flat || t.key === 'concept');
  m.innerHTML = `
    <div class="modal-head"><h3 id="qc-t">＋ جديد</h3><button class="btn ghost" data-x aria-label="إغلاق">✕</button></div>
    <div class="modal-body">
      <p class="qc-lead">ماذا تضيف؟</p>
      <div class="qc-grid">${PRIMARY_CHOICES.map(l => `
        <button type="button" class="qc-card" data-level="${l.key}">
          <span class="qc-ic" aria-hidden="true">${icon(l.icon)}</span>
          <b>${l.ar}</b><small>${esc(l.hint)}</small>
        </button>`).join('')}</div>
      <div class="qc-tags">
        <span>أو أضف وسماً:</span>
        ${tags.map((t, i) => `${i ? '<span aria-hidden="true">·</span>' : ''}<button type="button" class="qc-tag" data-level="${t.key}" title="${esc(t.hint)}">${t.ar}</button>`).join('')}
      </div>
      <p class="qc-path">${TAGS_NOTE}</p>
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
    openQuickCreate(store, router, { ...opts, level: c.dataset.level });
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
    const need = level === 'product' ? 'خطاً' : 'براندا (منتجاً)';
    toastError(`أضف ${need} أولاً: ${LABEL[level]} يُربط بـ${need}`);
    return openQuickCreate(store, router, { level: level === 'product' ? 'concept' : 'product' });
  }
  const concepts = new Map((state.concepts || []).map(c => [String(c.id), c]));

  const fields = [];
  if (level === 'product') {
    fields.push({ name: '_parent', label: 'الخط', type: 'select', required: true, value: parentId,
      options: [{ value: '', label: 'اختر الخط…' }, ...parents],
      help: 'البراند وسم يربط الأعمال التي تحمل الاسم نفسه؛ ويُصنَّف تحت خط.' });
    fields.push({ name: 'name', label: 'الفئة التي يخدمها', required: true, placeholder: 'مثل: الأيتام، الموهوبون',
      help: 'يُعرض «الخط · الفئة»، مثل «بناء الأهلية · الأيتام».' });
  } else if (level === 'concept') {
    fields.push({ name: 'name', label: 'اسم الخط', required: true, placeholder: 'مثل: بناء الأهلية',
      help: 'الخط وسم لتجميع الأعمال المتشابهة وفرزها، وليس مستوى إلزامياً.' });
    fields.push({ name: '_parent', label: 'المحفظة', type: 'select', value: parentId,
      options: [{ value: '', label: '— غير مصنف —' }, ...parents] });
  } else {
    fields.push({ name: 'name', label: `اسم ${L.ar}`, required: true, placeholder: 'مثل: أيتام كوسوفو' });
    /* المنتج والعميل وحالته من حقول الهيكلة نفسها، والحالة مضبوطة على المستوى المختار */
    const wf = workFields(store, conceptId, { parent_item_id: parentId, client_status: level === 'project' ? 'contracted' : 'prospect' });
    if (!wf.length) {   /* قبل ترحيل v6.29: المنتج وحده */
      fields.push({ name: '_product', label: 'البراند (المنتج)', type: 'select', required: true, value: parentId,
        options: [{ value: '', label: 'اختر البراند…' }, ...parents],
        help: 'اختر البراند الذي يُصنَّف تحته العمل؛ ومنه تُعرف المحفظة والخط تلقائياً.' });
    }
    fields.push(...wf.map(f => f.name === '_product'
      ? { ...f, label: 'البراند (المنتج)', required: true, options: [{ value: '', label: 'اختر البراند…' }, ...f.options.filter(o => o.value !== '')], help: 'اختر البراند الذي يُصنَّف تحته العمل؛ ومنه تُعرف المحفظة والخط تلقائياً.' }
      : f));
  }
  fields.push({ name: 'owner', label: 'المسؤول (اختياري)' });
  fields.push({ name: 'description', label: 'الوصف (اختياري)', type: 'textarea' });

  openForm({
    title: formTitle(level),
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
          if (!data._parent) { toastError('اختر الخط'); return false; }
          const c = concepts.get(String(data._parent));
          row = await store.actCreate('products', { id: uid('itm'), name: productLabel(c?.name, name),   /* «المفهوم · الفئة» دون تكرار اسم المفهوم */
            parent_id: data._parent, entity_type: 'منتج', owner: data.owner || null, description: data.description || null, is_active: true });
          if (row) await store.ensureProductBrand?.(row);   /* «براند جديد» يصير برانداً فعلاً */
          href = ['item', { id: row?.id }];
        } else {
          if (!data._product) { toastError('اختر البراند'); return false; }
          const work = await readWork(store, data, level);
          if (!work) return false;
          const prod = (state.products || []).find(p => String(p.id) === String(data._product));
          row = await store.actCreate(TABLE[work.kind], { id: uid('itm'), name, parent_id: prod?.parent_id || null,
            entity_type: AR[work.kind], owner: data.owner || null, description: data.description || null, is_active: true, ...work.patch });
          href = ['item', { id: row?.id }];
        }
        if (!row) return;   /* اقتراح أُرسل للمالك */
        await store.logAudit({ action: `${level}_create`, entity_type: level, entity_id: String(row.id),
          summary_ar: `إضافة ${LABEL[level]}: «${name}»` });
        toastSuccess(`أُضيف ${LABEL[level]}: ${name}`);
        router.navigate(...href);
      } catch (e) {
        if (e?.message === 'PROPOSAL_SUBMITTED') return;
        toastError('تعذّرت الإضافة: ' + (e.message || e));
        return false;
      }
    }
  });
}

/* ─── v6.56 نموذج العمل: المحفظة إلزامية، والخط والبراند وسمان اختياريان ───
   يُستعمل متى طُبّق الترحيل، في وضع التسطيح وخارجه. بلا خط يُضاف العمل إلى خط المحفظة الافتراضي «عام».
   opts.parentId: محفظة أو خط أو منتج مختار مسبقاً؛ opts.conceptId/lineId: خط مقترح */
function flatForm(store, router, { level, parentId = '', lineId = '', conceptId = '' }) {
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
  const pre = workPrefill(state, { parentId, conceptId, lineId });
  const pf0 = pre.portfolioId || (pfs.length === 1 ? pfs[0].id : '');
  const fields = [
    { name: '_pf', label: 'المحفظة', type: 'select', required: true, value: pf0,
      options: [{ value: '', label: 'اختر المحفظة…' }, ...pfs.map(p => ({ value: p.id, label: p.name_ar }))] },
    { name: 'name', label: `اسم ${L.ar}`, required: true, placeholder: 'مثل: أيتام كوسوفو' },
    { name: '_line', label: 'الخط (اختياري)', type: 'select', value: pre.lineId, options: lineOptions(pf0),
      help: 'وسم للتجميع والفرز. بلا خط يُضاف العمل إلى خط المحفظة العام.' },
    ...(brands.length ? [{ name: '_brand', label: 'البراند (اختياري)', type: 'select', value: '',
      options: [{ value: '', label: '— بلا براند —' }, ...brands.map(b => ({ value: b.id, label: b.name }))] }] : []),
    ...wf,
    { name: 'owner', label: 'المسؤول (اختياري)' },
    { name: 'description', label: 'الوصف (اختياري)', type: 'textarea' }
  ];
  openForm({
    title: formTitle(level),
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
