/**
 * views/workbench.js
 * Structure Workbench:
 *  - Left: concepts with their formations
 *  - Each formation: dropzones for individuals + entities + products
 *  - Right: pool of available individuals, entities, products
 *  - Drag from pool to formation; reorder formations, members and entities with ⋮⋮ (v6.65: components/reorder.js)
 *  - ≤640px: the two columns become tabs (التشكيلات / المجمّع)
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { wireDraggable, wireDropZone, TOUCH } from '../components/drag-drop.js';
import { openForm } from '../components/modal.js';
import { toastSuccess, toastError, toastInfo } from '../components/toast.js';
import { gearHtml, wireGears } from '../components/gear.js';
import { openObjectSheet } from '../components/object-sheet.js';   /* v6.62: ورقة الإجراءات */
import { confirmImpact } from '../components/impact-dialog.js';   /* v6.62: أثر الإجراء */
import { uid, formationKind } from '../models.js';
import { escapeText, escapeAttr, svgPerson, svgBuilding } from '../utils.js';
import { renderPool } from './workbench-pool.js';
import { wireReorderList } from '../components/reorder.js';   /* v6.65 */
import { nextOrder } from '../order-model.js';

/* v6.65: تبويب الجوال المختار (التشكيلات أو المجمّع) يبقى أثناء إعادة الرسم */
let mPane = 'forms';

export function renderWorkbench(root, store, router, params) {
  root.innerHTML = '';
  const s = store.state;

  /* ─── Breadcrumb ─── */
  const bc = document.createElement('nav');
  bc.className = 'breadcrumb';
  bc.innerHTML = `<a href="#admin?tab=workbench">الإدارة</a><span class="sep">›</span><a href="#admin?tab=workbench">الورشة</a><span class="sep">›</span><span class="current">ورشة التشكيلات</span>`;
  root.appendChild(bc);

  /* ─── Header ─── */
  const header = document.createElement('header');
  header.className = 'ws-head';
  header.innerHTML = `
    <div class="lhs">
      <h1 class="h1" style="font-size:22px;">🛠 ورشة التشكيلات</h1>
      <p class="sub">من يصنع ماذا: اسحب الأفراد والكيانات والمنتجات إلى تشكيلات كل مفهوم</p>
    </div>
    <div class="rhs">
      <a class="btn" href="#admin?tab=workbench">⚙ الإدارة ← الورشة</a>
    </div>
  `;
  root.appendChild(header);

  /* v6.35: الورشة أداة ترتيب لا صفحة عرض؛ سطر يقول ذلك ويدلّ على البديل */
  const hint = document.createElement('p');
  hint.className = 'wb-hint';
  hint.innerHTML = '<b>للترتيب بالسحب.</b> اسحب ⋮⋮ لترتيب التشكيلات وأعضائها (أو Alt+↑/↓)، واسحب من المجمّع لإضافة فرد أو كيان. اضغط أي منتج أو مبادرة أو مشروع لفتح صفحته. القوائم الكاملة في <a href="#structure">الهيكل</a>، وتحرير الكيانات والمجالس والمحافظ والوسوم في <a href="#build" data-structure-home>🧭 إعداد الهيكل</a>.';
  root.appendChild(hint);

  /* v6.65: على الجوال عمودان ← تبويبان */
  const tabs = document.createElement('div');
  tabs.className = 'wb-mtabs it-tabs';
  tabs.setAttribute('role', 'tablist');
  tabs.innerHTML = `<button type="button" class="it-tab" role="tab" data-pane="forms">التشكيلات</button><button type="button" class="it-tab" role="tab" data-pane="pool">المجمّع</button>`;
  root.appendChild(tabs);

  /* ─── Two-column workbench ─── */
  const wb = document.createElement('div');
  wb.className = 'workbench';
  const setPane = (p) => {
    mPane = p; wb.dataset.pane = p;
    tabs.querySelectorAll('[data-pane]').forEach(b => { const on = b.dataset.pane === p; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
  };
  tabs.addEventListener('click', (e) => { const b = e.target.closest('[data-pane]'); if (b) setPane(b.dataset.pane); });
  setPane(mPane);

  /* Left: concepts column */
  const conceptsCol = document.createElement('div');
  conceptsCol.className = 'wb-forms-col';   /* كان يُعيَّن في فرع «لا مفاهيم» وحده، فغاب الحصر عن العمود وعن تبويب الجوال */
  const concepts = (s.concepts || []).filter(c => c.is_active !== false);

  /* Filter by single concept if requested */
  const focusConcept = params.concept ? concepts.find(c => String(c.id) === String(params.concept)) : null;
  const conceptsToShow = focusConcept ? [focusConcept] : concepts;

  if (!conceptsToShow.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = `<div class="icon">📐</div><div class="title">لا توجد مفاهيم</div><div class="desc">أنشئ مفهوماً أولاً</div>`;
    conceptsCol.appendChild(empty);
  } else {
    conceptsToShow.forEach(c => conceptsCol.appendChild(renderConceptBlock(c, store, router, root, params)));
  }
  wb.appendChild(conceptsCol);

  /* Right: pool */
  const pool = renderPool(store, router, root);
  wb.appendChild(pool);

  root.appendChild(wb);
}

/* ─── Concept block with its formations ─── */
function renderConceptBlock(concept, store, router, viewRoot, params) {
  const block = document.createElement('section');
  block.className = 'wb-concept';
  block.dataset.conceptId = concept.id;

  const formations = store.formationsForConcept(concept.id);

  block.innerHTML = `
    <div class="wb-concept-head">
      <div class="wb-concept-name">${escapeText(nm(concept.name))}</div>
      <div style="font-size:var(--m-sm, 11px);color:var(--ink-3);">${formations.length} تشكيل · ${store.productsOfConcept(concept.id).length} منتج · ${store.projectsOfConcept(concept.id).length} مشروع</div>
    </div>
    <div class="wb-concept-body"></div>
  `;

  const body = block.querySelector('.wb-concept-body');

  /* v6.65: التشكيلات قائمة قابلة للترتيب */
  const list = document.createElement('div');
  list.className = 'wb-forms';
  formations.forEach(f => {
    list.appendChild(renderFormation(f, concept, store, router, viewRoot));
  });
  body.appendChild(list);
  if (formations.length) wireReorderList(list, { store, table: 'formations', rows: formations,
    onDone: () => renderWorkbench(viewRoot, store, router, params) });

  /* Add formation button */
  const addBtn = document.createElement('button');
  addBtn.className = 'add-formation';
  addBtn.innerHTML = `+ إضافة تشكيل جديد لـ «${escapeText(nm(concept.name))}»`;
  addBtn.addEventListener('click', () => addFormation(store, router, concept, viewRoot, params));
  body.appendChild(addBtn);

  return block;
}

/* ─── Formation card ─── */
function renderFormation(formation, concept, store, router, viewRoot) {
  const card = document.createElement('div');
  card.className = 'formation';
  card.dataset.formationId = formation.id;
  card.dataset.orderKey = formation.id;

  const memberLinks = store.memberLinks(formation.id);
  const entLinks = store.entityLinks(formation.id);
  const members = memberLinks.map(x => x.r);
  const ents = entLinks.map(x => x.r);
  const products = store.productsOfFormation(formation.id);
  const kind = formationKind(formation, store);

  card.innerHTML = `
    <div class="formation-head">
      <span class="order-slot"></span>
      <input class="formation-name" value="${escapeAttr(formation.name_ar)}" data-act="rename" data-formation-id="${formation.id}" title="اضغط لتعديل الاسم" aria-label="اسم التشكيل (قابل للتعديل)">
      <div style="display:flex;align-items:center;gap:8px;">
        <span class="formation-kind">${escapeText(kind)} · ${members.length}</span>
        ${gearHtml([
          { a: 'rename', icon: '✎', label: 'تعديل الاسم' },
          { a: 'manage', icon: '⚙', label: 'إدارة…' },
          { sep: true },
          { a: 'remove', icon: '🗑', label: 'حذف التشكيل…', danger: true }
        ], formation.name_ar, {}, { size: 'sm' })}
      </div>
    </div>
    <div class="formation-body">
      <div class="dropzone" data-zone="members">
        <span class="dropzone-label">الأفراد</span>
        <div class="dropzone-items"></div>
      </div>
      <div class="dropzone" data-zone="entities">
        <span class="dropzone-label">الكيانات</span>
        <div class="dropzone-items"></div>
      </div>
      <div class="dropzone" data-zone="products">
        <span class="dropzone-label">المنتجات/المبادرات/المشاريع</span>
        <div class="dropzone-items"></div>
      </div>
    </div>
  `;

  /* Rename */
  card.querySelector('[data-act="rename"]').addEventListener('blur', async (e) => {
    const newName = e.target.value.trim();
    if (newName && newName !== formation.name_ar) {
      try {
        await store.actUpdate('formations', formation.id, { name_ar: newName });
        await store.logAudit({ action:'formation_rename', entity_type:'formation', entity_id: formation.id, summary_ar:`إعادة تسمية: «${formation.name_ar}» → «${newName}»` });
        toastInfo('تم تحديث الاسم');
      } catch (err) { toastError('فشل: ' + err.message); }
    }
  });

  /* Delete formation */
  const rerender = () => renderWorkbench(viewRoot, store, router, {});
  wireGears(card.querySelector('.formation-head'), (a, _d, g) => {
    if (a === 'manage') openObjectSheet({ store, router, kind: 'formation', id: formation.id, anchor: g || null, onDone: rerender });
    else if (a === 'rename') { const i = card.querySelector('.formation-name'); i.focus(); i.select(); }
    else if (a === 'remove') removeFormation();
  });
  /* v6.62: حذف التشكيل يمر بأثر الإجراء: يُنفَّذ فوراً مع «تراجع» بدل نافذة التأكيد */
  function removeFormation() {
    confirmImpact({ store, router, kind: 'formation', ids: [formation.id], action: 'delete', onDone: rerender });
  }

  /* Render members */
  const membersZone = card.querySelector('[data-zone="members"]');
  const membersItems = membersZone.querySelector('.dropzone-items');
  if (members.length === 0) {
    membersItems.innerHTML = `<span class="dropzone-empty">${TOUCH ? 'اضغط مطولاً على فرد من القائمة ثم انقر هنا' : 'اسحب أفراداً من العمود الجانبي'}</span>`;
  } else {
    members.forEach(m => membersItems.appendChild(renderInd(m, formation, store, viewRoot, router)));
    /* v6.65: ترتيب الأعضاء (صفوف الربط بأسماء أفرادها لترتيب الاسم عند التساوي) */
    wireReorderList(membersItems, { store, table: 'formation_members',
      rows: memberLinks.map(x => x.l),
      onDone: () => renderWorkbench(viewRoot, store, router, {}) });
  }
  wireDropZone(membersZone, 'individual', async (payload) => {
    try {
      await store.actAddMember(formation.id, payload.id);
      await store.logAudit({ action:'formation_add_member', entity_type:'formation', entity_id: formation.id, summary_ar:`إضافة فرد للتشكيل «${formation.name_ar}»` });
      toastSuccess('تم الإضافة');
      renderWorkbench(viewRoot, store, router, {});
    } catch (e) { toastError('فشل: ' + e.message); }
  });

  /* Render entities */
  const entitiesZone = card.querySelector('[data-zone="entities"]');
  const entitiesItems = entitiesZone.querySelector('.dropzone-items');
  if (ents.length === 0) {
    entitiesItems.innerHTML = `<span class="dropzone-empty">${TOUCH ? 'اضغط مطولاً على كيان من القائمة ثم انقر هنا' : 'اسحب كياناً من العمود الجانبي'}</span>`;
  } else {
    ents.forEach(e => entitiesItems.appendChild(renderEnt(e, formation, store, viewRoot, router)));
    wireReorderList(entitiesItems, { store, table: 'formation_entities', rows: entLinks.map(x => x.l),
      onDone: () => renderWorkbench(viewRoot, store, router, {}) });
  }
  wireDropZone(entitiesZone, 'entity', async (payload) => {
    try {
      await store.actAddEntityToFormation(formation.id, payload.id);
      await store.logAudit({ action:'formation_add_entity', entity_type:'formation', entity_id: formation.id, summary_ar:`إضافة كيان للتشكيل «${formation.name_ar}»` });
      toastSuccess('تم الإضافة');
      renderWorkbench(viewRoot, store, router, {});
    } catch (e) { toastError('فشل: ' + e.message); }
  });

  /* Render products */
  const productsZone = card.querySelector('[data-zone="products"]');
  const productsItems = productsZone.querySelector('.dropzone-items');
  if (products.length === 0) {
    productsItems.innerHTML = `<span class="dropzone-empty">${TOUCH ? 'اضغط مطولاً على منتج أو مبادرة ثم انقر هنا' : 'اسحب منتجاً/مبادرة لربطه بهذا التشكيل'}</span>`;
  } else {
    products.forEach(p => productsItems.appendChild(renderProd(p, formation, store, viewRoot, router)));
  }
  wireDropZone(productsZone, 'product', async (payload) => {
    try {
      const tbl = payload.kind === 'initiative' ? 'initiatives'
                : payload.kind === 'project' ? 'projects' : 'products';
      await store.actUpdate(tbl, payload.id, { formation_id: formation.id });
      await store.logAudit({ action:'product_to_formation', entity_type:tbl.replace(/s$/,''), entity_id: payload.id, summary_ar:`ربط منتج بالتشكيل «${formation.name_ar}»` });
      toastSuccess('تم الربط');
      renderWorkbench(viewRoot, store, router, {});
    } catch (e) { toastError('فشل: ' + e.message); }
  });

  return card;
}

/* ─── Card renderers ─── */
function renderInd(ind, formation, store, viewRoot, router) {
  /* v6.65: div لا button: المقبض و⚙ عناصر تفاعلية داخله */
  const el = document.createElement('div');
  el.className = 'card-ind';
  el.tabIndex = 0;
  /* إتاحة: بطاقة قابلة للتركيز فيها أزرار → «مجموعة» مسمّاة لا عنصر تفاعلي متداخل (axe: nested-interactive) */
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', ind.name_ar || 'عضو');
  el.dataset.orderKey = `${formation.id}|${ind.id}`;
  el.innerHTML = `
    ${svgPerson()}
    ${ ind.sector ? `<span class="sector">${escapeText(ind.sector)}</span>` : '' }
    <span class="ci-name">${escapeText(nm(ind.name_ar))}</span>
    <button type="button" class="ci-gear" data-sheet title="إجراءات العضو (أعلى/أسفل/إزالة)" aria-label="إجراءات «${escapeAttr(ind.name_ar)}»">⚙</button>
    <span title="إزالة من التشكيل" data-remove role="button" tabindex="0" aria-label="إزالة من التشكيل" style="margin-right:4px;color:var(--ink-3);cursor:pointer;font-weight:700">×</span>
  `;
  wireDraggable(el, { type:'individual', id: ind.id });
  el.querySelector('[data-sheet]').addEventListener('click', (e) => {
    e.stopPropagation();
    openObjectSheet({ store, router, kind: 'member', id: `${formation.id}|${ind.id}`, anchor: e.currentTarget, onDone: () => renderWorkbench(viewRoot, store, router, {}) });
  });
  wireKeyActivate(el.querySelector('[data-remove]'));
  el.querySelector('[data-remove]').addEventListener('click', async (e) => {
    e.stopPropagation();
    try {
      await store.actRemoveMember(formation.id, ind.id);
      await store.logAudit({ action:'formation_remove_member', entity_type:'formation', entity_id: formation.id, summary_ar:`إزالة «${ind.name_ar}» من «${formation.name_ar}»` });
      renderWorkbench(viewRoot, store, router, {});
    } catch (e) { toastError('فشل: ' + e.message); }
  });
  return el;
}

function renderEnt(ent, formation, store, viewRoot, router) {
  const el = document.createElement('div');
  el.className = 'card-ent';
  el.tabIndex = 0;
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', ent.name_ar || 'جهة');
  el.dataset.orderKey = `${formation.id}|${ent.id}`;
  el.innerHTML = `
    ${svgBuilding()}
    ${ ent.kind ? `<span class="kind">${escapeText(ent.kind)}</span>` : '' }
    ${escapeText(nm(ent.name_ar))}
    <span title="إزالة" data-remove role="button" tabindex="0" aria-label="إزالة من التشكيل" style="margin-right:4px;color:var(--ink-3);cursor:pointer;font-weight:700">×</span>
  `;
  wireDraggable(el, { type:'entity', id: ent.id });
  wireKeyActivate(el.querySelector('[data-remove]'));
  el.querySelector('[data-remove]').addEventListener('click', async (e) => {
    e.stopPropagation();
    try {
      await store.actRemoveEntityFromFormation(formation.id, ent.id);
      renderWorkbench(viewRoot, store, router, {});
    } catch (e) { toastError('فشل: ' + e.message); }
  });
  return el;
}

function renderProd(prod, formation, store, viewRoot, router) {
  const isInit = prod.entity_type === 'مبادرة';
  const el = document.createElement('button');
  el.className = 'card-item';
  el.dataset.kind = isInit ? 'initiative' : 'product';
  el.style.cssText = 'border-top:2px solid var(--c2-mid);padding:7px 10px;font-size:var(--m-sm, 11.5px);text-align:right;background:#fff;display:inline-flex;align-items:center;gap:6px;';
  el.innerHTML = `${escapeText(nm(prod.name))} <span style="font-size:var(--m-sm, 10px);color:var(--ink-3);">${isInit ? 'مبادرة' : 'منتج'}</span>`;
  wireDraggable(el, { type:'product', id: prod.id, kind: isInit ? 'initiative' : 'product' });
  /* v6.33: كل عنصر يفتح صفحته (المنتج كان لا يستجيب) */
  el.title = 'افتح صفحة العنصر';
  el.addEventListener('click', (e) => {
    e.preventDefault();
    router.navigate('item', { id: prod.id });
  });
  return el;
}

/* ─── Add formation modal ─── */
function addFormation(store, router, concept, viewRoot, params) {
  openForm({
    title: `تشكيل جديد لـ «${concept.name}»`,
    fields: [
      { name:'name_ar', label:'اسم التشكيل', required:true, placeholder:'مثل: «المدربون الثلاثة»' }
    ],
    confirm: async (data) => {
      if (!data.name_ar) return false;
      try {
        await store.actCreate('formations', {
          id: uid('frm'),
          concept_id: concept.id,
          name_ar: data.name_ar,
          sort_order: nextOrder(store.formationsForConcept(concept.id))
        });
        await store.logAudit({ action:'formation_create', entity_type:'formation', summary_ar:`إنشاء تشكيل «${data.name_ar}» تحت «${concept.name}»` });
        toastSuccess('تم الإنشاء');
        renderWorkbench(viewRoot, store, router, params);
      } catch (e) { toastError('فشل: ' + e.message); }
    }
  });
}

/* ─── Right pool sidebar ─── */

/* إتاحة: عنصر بدور button ليس زراً أصلياً، فيُفعَّل بـEnter والمسافة كالزر */
function wireKeyActivate(btn) {
  btn.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); e.stopPropagation();
    btn.click();
  });
}
