/**
 * views/portfolio.js
 * Portfolio Detail view: shows ALL contents of one portfolio
 *  - Stats header
 *  - Filter panel (text, kind, status, ClickUp link) — v6.55: filter-panel الموحّد
 *  - Collapsible concept sections, each showing its products/initiatives/projects
 *  - Click an item → navigate to project detail or workbench
 */

import { renderFilterPanel } from '../components/filter-panel.js';
import { getFilter, saveFilter, textMatch } from '../filter-model.js';
import { openForm, confirm as confirmDialog } from '../components/modal.js';
import { toastSuccess, toastError } from '../components/toast.js';
import { offerUndoEdit, offerUndoDelete } from '../components/undo.js';
import { countsForConcept, projectStatus, uid } from '../models.js';
import { count as arN } from '../ar.js';
import { escapeText } from '../utils.js';
import { prependHubTabs } from '../components/hub-tabs.js';
import { rollupProgress, portfolioWorks, storeCtx, coverageText, pctText } from '../progress-model.js';   /* v6.58 RC-01 */
import {
  loadClickUpBridge, clickupLinkField, parseLinkChange,
  linkAuditEntry, linkBadgeHtml
} from '../components/clickup-link.js';
import { workFields, readWork } from '../components/work-fields.js';
import { deleteConceptSafely, runConceptAction, conceptGearHtml } from '../components/concept-actions.js';
import { gearHtml, wireGears } from '../components/gear.js';

const TBL_BY_KIND = { product:'products', initiative:'initiatives', project:'projects' };

const UNCAT = 'uncat';
/* v6.55: حالة الفلتر بشكل filter-model الموحّد { q, sets:{ kind, status, link } }؛ اختيار متعدد داخل المجموعة */
const pfFilter = getFilter('portfolio');

const KIND_OPTS   = [['product','منتجات'], ['initiative','مبادرات'], ['project','مشاريع']];
const STATUS_OPTS = [['not_started','لم تبدأ'], ['in_progress','جارية'], ['completed','مكتملة'], ['blocked','متعثرة']];
const LINK_OPTS   = [['linked','🔗 مرتبط'], ['unlinked','غير مرتبط']];

/* عناصر المفهوم موسومة بنوعها */
function conceptItems(store, conceptId) {
  return [
    ...store.productsOfConcept(conceptId).map(p => ({ ...p, _kind:'product' })),
    ...store.initiativesOfConcept(conceptId).map(p => ({ ...p, _kind:'initiative' })),
    ...store.projectsOfConcept(conceptId).map(p => ({ ...p, _kind:'project' }))
  ];
}
/* غير المشاريع تُعدّ «لم تبدأ» كما كان سابقاً */
const itemStatus = (store, i) => i._kind === 'project' ? projectStatus(store, i.id) : 'not_started';
const itemLink = (i) => i.linked_bot_entity_id ? 'linked' : 'unlinked';

/* مطابقة عنصر للفلتر، مع استثناء مجموعة واحدة (لحساب عدّاد خياراتها) */
function matchPf(store, i, f, skip = null) {
  const ok = (key, v) => key === skip || !(f.sets?.[key]?.length) || f.sets[key].includes(v);
  return ok('kind', i._kind) && ok('status', itemStatus(store, i)) && ok('link', itemLink(i))
    && textMatch(f.q || '', i.name);
}


export function renderPortfolioDetail(root, store, router, params) {
  root.innerHTML = '';
  prependHubTabs(root, store);   /* v6.40 */
  /* Preload ClickUp directory in the background (badges/tooltips/modals) */
  loadClickUpBridge(store).catch(() => {});
  const pfId = params.pf || UNCAT;
  const pf = (store.state.portfolios || []).find(p => p.id === pfId) || {
    id: UNCAT, name_ar:'غير مصنف', description_ar:'مفاهيم لم تُصنَّف بعد',
    color:'#888780', bg_color:'#F1ECDF'
  };

  /* ─── Breadcrumb ─── */
  const bc = document.createElement('nav');
  bc.className = 'breadcrumb';
  bc.innerHTML = `
    <a href="#portfolios">المحافظ</a>
    <span class="sep">›</span>
    <span class="current">${escapeText(pf.name_ar)}</span>
    ${pf.id !== UNCAT ? `<a class="bc-map" href="#map?key=${encodeURIComponent('portfolio:' + pf.id)}" title="أين تقع وما يتفرع منها">🗺 في الخريطة</a>` : ''}
  `;
  root.appendChild(bc);

  /* ─── Portfolio header ─── */
  const header = document.createElement('div');
  header.className = 'portfolio-header';
  header.dataset.pf = pf.id;

  const concepts = pfId === UNCAT ? store.conceptsUnassigned() : store.conceptsInPortfolio(pfId);
  const stats = computePortfolioStats(store, concepts, pfId === UNCAT ? null : pfId);

  header.innerHTML = `
    <div>
      <div class="pf-title">${escapeText(pf.name_ar)}</div>
      <div class="pf-desc">${escapeText(pf.description_ar || '')}</div>
    </div>
    <div class="kpi-strip" style="margin:0;gap:10px;flex:1;max-width:680px;">
      ${kpiSmall('المفاهيم', concepts.length)}
      ${kpiSmall('المنتجات', stats.products)}
      ${kpiSmall('المبادرات', stats.initiatives)}
      ${kpiSmall('المشاريع', stats.projects)}
      ${kpiSmall(`متوسط الإنجاز · ${coverageText(stats.coverage)}`, stats.avgProgress)}
    </div>
  `;
  root.appendChild(header);

  /* ─── Filter panel (v6.55: المكوّن الموحّد بدل filter-bar) ─── */
  const filterRoot = document.createElement('div');
  root.appendChild(filterRoot);
  const allItems = concepts.flatMap(c => conceptItems(store, c.id));
  const mountFilters = () => {
    const opts = (key, list, val) => list.map(([value, label]) => ({ value, label,
      count: allItems.filter(i => val(i) === value && matchPf(store, i, pfFilter, key)).length }));
    const fp = renderFilterPanel(filterRoot, { id: 'portfolio', state: pfFilter,
      search: { placeholder: 'بحث بالاسم...' },
      groups: [
        { key:'kind',   label:'النوع',   options: opts('kind', KIND_OPTS, i => i._kind) },
        { key:'status', label:'الحالة',  options: opts('status', STATUS_OPTS, i => itemStatus(store, i)) },
        { key:'link',   label:'ClickUp', options: opts('link', LINK_OPTS, itemLink) }
      ],
      onChange: (st) => {
        saveFilter('portfolio', st);
        mountFilters();
        renderConceptSections(sectionsRoot, store, router, concepts);
      } });
    fp.setCount(allItems.filter(i => matchPf(store, i, pfFilter)).length, allItems.length, 'عنصر');
  };

  /* ─── Concept sections ─── */
  const sectionsRoot = document.createElement('div');
  root.appendChild(sectionsRoot);

  if (!concepts.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = `
      <div class="icon">📁</div>
      <div class="title">لا توجد مفاهيم في هذه المحفظة</div>
      <div class="desc">عُد للوحة المحافظ واسحب مفهوماً إلى هنا</div>
    `;
    sectionsRoot.appendChild(empty);
    return;
  }

  mountFilters();
  renderConceptSections(sectionsRoot, store, router, concepts);

  if (params.focus) {
    setTimeout(() => {
      const sec = sectionsRoot.querySelector(`[data-concept-id="${CSS.escape(String(params.focus))}"]`);
      if (sec) sec.scrollIntoView({ behavior:'smooth', block:'center' });
    }, 100);
  }
}

function renderConceptSections(root, store, router, concepts) {
  root.innerHTML = '';

  let anyMatched = false;

  for (const c of concepts) {
    /* v6.55: الفلترة عبر matchPf (بحث يتسامح مع الهمزات + اختيار متعدد) */
    const items = conceptItems(store, c.id).filter(i => matchPf(store, i, pfFilter));
    if (items.length === 0 && pfFilter.q?.trim()) continue;

    anyMatched = true;
    const sec = document.createElement('div');
    sec.className = 'concept-section';
    sec.dataset.conceptId = c.id;
    sec.dataset.collapsed = 'false';

    const counts = countsForConcept(store, c.id);
    sec.innerHTML = `
      <div class="concept-section-head">
        <div class="lhs">
          <div class="cs-name">${escapeText(c.name)} ${linkBadgeHtml(store, c)}</div>
          <div class="cs-stats">
            <span><b>${counts.products}</b> منتج</span>
            <span><b>${counts.initiatives}</b> مبادرة</span>
            <span><b>${counts.projects}</b> مشروع</span>
            <span><b>${counts.formations}</b> تشكيل</span>
          </div>
        </div>
        <div style="display:flex; gap:6px; align-items:center;">
          <a class="btn ghost sm" href="#workbench?concept=${encodeURIComponent(c.id)}">🛠 ورشة الهيكل</a>
          <button class="btn ghost sm" data-act="add-project" data-concept-id="${c.id}">+ عنصر جديد</button>
          ${store.canWrite && !store.isProposer ? conceptGearHtml(c, store) : ''}
          <button class="toggle" aria-label="طيّ">▾</button>
        </div>
      </div>
      <div class="concept-section-body">
        <div class="items-grid"></div>
      </div>
    `;

    /* Toggle */
    const head = sec.querySelector('.concept-section-head');
    head.addEventListener('click', (e) => {
      if (e.target.closest('button.btn') || e.target.closest('a') || e.target.closest('.gear')) return;
      sec.dataset.collapsed = sec.dataset.collapsed === 'true' ? 'false' : 'true';
    });

    /* Add project/initiative */
    sec.querySelector('[data-act="add-project"]').addEventListener('click', (e) => {
      e.stopPropagation();
      openAddProjectModal(store, router, c);
    });

    /* Edit / delete concept */
    /* v6.48: ⚙ المفهوم */
    wireGears(sec.querySelector('.concept-section-head'), (a) => a === 'edit' ? openEditConceptModal(store, router, c) : runConceptAction(a, store, router, c, () => router.refresh()));

    /* Items grid */
    const grid = sec.querySelector('.items-grid');
    if (!items.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'padding:14px 8px;font-size:11px;color:var(--ink-3);text-align:center;font-style:italic';
      empty.textContent = 'لا توجد عناصر مطابقة';
      grid.appendChild(empty);
    } else {
      items.forEach(item => grid.appendChild(renderItemCard(item, store, router)));
    }

    root.appendChild(sec);
  }

  if (!anyMatched && pfFilter.q?.trim()) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = `<div class="icon">🔍</div><div class="title">لا نتائج لـ «${escapeText(pfFilter.q.trim())}»</div>`;
    root.appendChild(empty);
  }
}

function renderItemCard(item, store, router) {
  const card = document.createElement('div');
  card.className = 'card-item';
  card.dataset.kind = item._kind;

  let statusBadge = '', progressBar = '';
  /* v6.38: الحالة والتأخير للمبادرة والمشروع المربوطين بخطة فقط، ومن الخطة نفسها */
  const plan = item._kind !== 'product' ? store.planOf(item) : null;
  if (item._kind !== 'product' && !plan) {
    statusBadge = '<span class="status-pill" data-s="noplan" title="بلا خطة مربوطة: لا حكم بالتأخير">بلا خطة</span>';
  }
  if (plan) {
    const prog = Math.round(Number(plan.overall_pct) || 0);
    const H = { late: ['blocked', 'متأخرة عن خطتها'], at_risk: ['in_progress', 'معرّضة للخطر'], on_track: ['completed', 'في المسار'] };
    const [stat, label] = prog >= 100 ? ['completed', 'مكتملة'] : H[plan.health] || ['in_progress', 'بخطة'];
    statusBadge = `<span class="status-pill" data-s="${stat}">${label} · ${prog}%</span>`;
    progressBar = `
      <div style="height:3px;background:rgba(0,0,0,0.05);border-radius:2px;margin-top:8px;overflow:hidden;">
        <div style="height:100%;background:var(--good);width:${prog}%"></div>
      </div>`;
  }

  const kindLabel = { product:'📦 منتج', initiative:'🚀 مبادرة', project:'🏗 مشروع' }[item._kind] || item._kind;

  card.innerHTML = `
    <div class="head">
      <div style="flex:1;min-width:0">
        <div class="name">${escapeText(item.name)}</div>
        <div class="meta">${escapeText(item.owner || item.description || '—')}</div>
      </div>
      <div class="badges">
        <span class="kind-badge" data-kind="${item._kind}">${kindLabel}</span>
        ${statusBadge}
        ${linkBadgeHtml(store, item)}
        ${item.portfolio_override_id ? `<span class="cu-badge" style="background:#FBF3E2;color:#8A6D2F;border-color:#EBD9AE" title="منقول لمحفظة فعلية مختلفة">📍 ${escapeText(store.portfolioById(item.portfolio_override_id)?.name_ar || '')}</span>` : ''}
      </div>
    </div>
    ${progressBar}
    <div style="display:flex;justify-content:flex-end;gap:2px;margin-top:6px;">
      <button class="btn-icon sm" data-act="edit-item" title="تعديل">✎</button>
      <button class="btn-icon sm" data-act="del-item" title="حذف" style="color:var(--danger)">×</button>
    </div>
  `;

  card.querySelector('[data-act="edit-item"]').addEventListener('click', (e) => {
    e.stopPropagation();
    openEditItemModal(store, router, item);
  });
  card.querySelector('[data-act="del-item"]').addEventListener('click', (e) => {
    e.stopPropagation();
    deleteItem(store, router, item);
  });

  card.addEventListener('click', () => {
    if (item._kind) {   /* v6.33: المنتج أيضاً له صفحة */
      router.navigate('item', { id: item.id });
    } else {
      /* product → workbench focused on this concept */
      router.navigate('workbench', { concept: item.parent_id });
    }
  });

  return card;
}

export function openAddProjectModal(store, router, concept, { productId = null } = {}) {
  openForm({
    title: `إضافة ضمن «${concept.name}»`,
    fields: [
      { name:'name', label:'الاسم', required:true, placeholder:'مثل: «أيتام ألبانيا»' },
      { name:'kind', label:'النوع', type:'select', value:'مبادرة',
        options: [
          { value:'مبادرة', label:'مبادرة (عميل محتمل)' },
          { value:'مشروع',  label:'مشروع (عميل متعاقد)' },
          { value:'منتج',   label:'منتج' }
        ]
      },
      { name:'owner', label:'المالك (اختياري)' },
      { name:'description', label:'الوصف (اختياري)', type:'textarea' },
      ...workFields(store, concept.id, productId ? { parent_item_id: productId } : null)
    ],
    confirm: async (data) => {
      if (!data.name) return false;
      try {
        /* v6.29: حالة العميل تحدد النوع (محتمل ← مبادرة، متعاقد ← مشروع) */
        const KIND = { 'منتج':'product', 'مبادرة':'initiative', 'مشروع':'project' };
        const AR = { product:'منتج', initiative:'مبادرة', project:'مشروع' };
        const work = await readWork(store, data, KIND[data.kind] || 'initiative');
        if (!work) return false;
        data.kind = AR[work.kind];
        const tbl = TBL_BY_KIND[work.kind];
        const row = await store.actCreate(tbl, {
          id: uid('itm'),
          name: data.name,
          parent_id: concept.id,
          entity_type: data.kind,
          owner: data.owner || null,
          description: data.description || null,
          is_active: true,
          ...work.patch
        });
        if (!row) return;
        await store.logAudit({
          action: 'item_create',
          entity_type: tbl.replace(/s$/,''),
          entity_id: String(row.id),
          after_data: row,
          summary_ar: `إضافة ${data.kind}: «${data.name}»`
        });
        toastSuccess(`تمت إضافة ${data.kind}: ${data.name}`);
        router.refresh();
      } catch (e) {
        toastError('فشل الإنشاء: ' + e.message);
      }
    }
  });
}

/* ─── Concept edit / delete ─── */
export async function openEditConceptModal(store, router, concept) {
  await loadClickUpBridge(store).catch(() => {});
  openForm({
    title: `تعديل «${concept.name}»`,
    edit: true, confirmLabel: 'حفظ التعديلات',
    fields: [
      { name:'name', label:'الاسم', required:true, value: concept.name },
      { name:'description', label:'الوصف', type:'textarea', value: concept.description || '' },
      clickupLinkField(store, concept.linked_bot_entity_id)
    ],
    confirm: async (data) => {
      if (!data.name) return false;
      try {
        const link = parseLinkChange(concept, data.linked_bot_entity_id);
        const patch = { name: data.name, description: data.description || null, linked_bot_entity_id: link.next };
        const saved = await store.actUpdate('concepts', concept.id, patch);
        await store.logAudit({ action:'concept_update', entity_type:'concept', entity_id:String(concept.id), summary_ar:`تعديل مفهوم «${data.name}»` });
        if (link.changed) {
          await store.logAudit(linkAuditEntry('concept', { ...concept, name: data.name }, store, link.next));
        }
        if (saved) offerUndoEdit(store, 'concepts', concept, patch, data.name, () => router.refresh());
        router.refresh();
      } catch (e) { toastError('فشل: ' + e.message); }
    }
  });
}

/* v6.41: الحذف الآمن — تحذير بما في المفهوم، والأرشفة أو النقل قبل الحذف */
export function deleteConcept(store, router, concept) {
  deleteConceptSafely(store, concept, () => router.refresh());
}

/* ─── Item edit / delete ─── */
export async function openEditItemModal(store, router, item) {
  await loadClickUpBridge(store).catch(() => {});
  openForm({
    title: `تعديل «${item.name}»`,
    edit: true, confirmLabel: 'حفظ التعديلات',
    fields: [
      { name:'name', label:'الاسم', required:true, value: item.name },
      { name:'_kind', label:'النوع', type:'select', value: item._kind,
        options: [
          { value:'product',    label:'منتج' },
          { value:'initiative', label:'مبادرة' },
          { value:'project',    label:'مشروع' }
        ],
        help:'تحويل النوع ينقل العنصر بين التصنيفات — مراحل المشروع تبقى محفوظة وإن أُخفيت.' },
      { name:'owner', label:'المالك (اختياري)', value: item.owner || '' },
      { name:'description', label:'الوصف', type:'textarea', value: item.description || '' },
      { name:'portfolio_override_id', label:'المحفظة الفعلية (اختياري)', type:'select',
        value: item.portfolio_override_id ? String(item.portfolio_override_id) : '',
        options: [{ value:'', label:'— حسب المفهوم الأم (افتراضي) —' },
                  ...store.state.portfolios.map(p => ({ value:String(p.id), label:p.name_ar }))],
        help:'انقل هذا العنصر وحده لمرحلة نضج مختلفة — يبقى ابن مفهومه ويُحتسب في المحفظة المختارة.' },
      clickupLinkField(store, item.linked_bot_entity_id),
      ...(item._kind === 'product' ? [] : workFields(store, item.parent_id, item))
    ],
    confirm: async (data) => {
      if (!data.name) return false;
      try {
        /* v6.29: المنتج والعميل وحالته؛ الحالة تشتق النوع */
        const work = await readWork(store, data, data._kind || item._kind);
        if (!work) return false;
        data._kind = work.kind;
        const link = parseLinkChange(item, data.linked_bot_entity_id);
        const newPf = data.portfolio_override_id || null;
        const pfChanged = String(newPf || '') !== String(item.portfolio_override_id || '');
        const patch = { name: data.name, owner: data.owner || null, description: data.description || null,
          portfolio_override_id: newPf, linked_bot_entity_id: link.next, ...work.patch };
        const saved = await store.actUpdate(TBL_BY_KIND[item._kind], item.id, patch);
        if (work.patch.client_status === 'contracted' && item.client_status !== 'contracted') {
          await store.logAudit({ action:'item_contract', entity_type:'project', entity_id:String(item.id),
            summary_ar:`تأكّد التعاقد: «${data.name}» أصبح مشروعاً` });
        }
        if (pfChanged) {
          const pfName = newPf ? (store.portfolioById(newPf)?.name_ar || newPf) : 'حسب المفهوم الأم';
          await store.logAudit({ action:'item_portfolio_move', entity_type:item._kind, entity_id:String(item.id),
            summary_ar:`نقل «${data.name}» إلى المحفظة الفعلية: ${pfName}` });
        }
        /* تحويل النوع (v4.7) */
        if (data._kind && data._kind !== item._kind) {
          await store.convertItemKind({ ...item, name: data.name }, item._kind, data._kind);
        }
        await store.logAudit({ action:'item_update', entity_type:item._kind, entity_id:String(item.id), summary_ar:`تعديل «${data.name}»` });
        if (link.changed) {
          await store.logAudit(linkAuditEntry(item._kind, { ...item, name: data.name }, store, link.next));
        }
        /* التراجع لما لم يغيّر النوع (تحويل النوع ينقل العنصر بين الجداول) */
        if (saved && !(data._kind && data._kind !== item._kind)) offerUndoEdit(store, TBL_BY_KIND[item._kind], item, patch, data.name, () => router.refresh());
        else toastSuccess('تم التحديث');
        router.refresh();
      } catch (e) { toastError('فشل: ' + e.message); }
    }
  });
}

export function deleteItem(store, router, item) {
  /* v6.48: المنتج يُحذف مع أعماله في دفعة واحدة فيُستعادان معاً، بدل أن تبقى أعماله معلّقة */
  const works = item._kind === 'product' ? ['initiatives', 'projects'].flatMap(tb => (store.full[tb] || [])
    .filter(w => w.is_active !== false && String(w.parent_item_id) === String(item.id)).map(w => ({ ...w, _tb: tb }))) : [];
  confirmDialog({
    title: `حذف «${item.name}»`,
    message: `${works.length ? `يُحذف معه ${arN(works.length, 'work')} تحته: ${works.slice(0, 5).map(w => w.name).join('، ')}${works.length > 5 ? '…' : ''}.\n` : ''}${store.trashNote}`,
    danger: true,
    confirmLabel: works.length ? 'حذف المنتج وأعماله' : 'حذف',
    onConfirm: async () => {
      try {
        await store.withBatch(async () => {
          for (const w of works) await store.actRemove(w._tb, w.id);
          await store.actRemove(TBL_BY_KIND[item._kind], item.id);
        });
        await store.logAudit({ action:'item_remove', entity_type:item._kind, entity_id:String(item.id), summary_ar:`حذف «${item.name}»` });
        offerUndoDelete(store, TBL_BY_KIND[item._kind], item.id, item.name, () => router.refresh());
        router.refresh();
      } catch (e) { toastError('فشل: ' + e.message); }
    }
  });
}

/* ─── Helpers ─── */
function kpiSmall(label, value) {
  return `<div class="kpi" style="padding:8px 12px;">
    <div class="kpi-label" style="font-size:9px;">${escapeText(label)}</div>
    <div class="kpi-value" style="font-size:18px;">${escapeText(value)}</div>
  </div>`;
}
function computePortfolioStats(store, concepts, pfId = null) {
  const ids = new Set(concepts.map(c => String(c.id)));
  const products = (store.state.products || []).filter(p => ids.has(String(p.parent_id)) && p.is_active !== false);
  const initiatives = (store.state.initiatives || []).filter(p => ids.has(String(p.parent_id)) && p.is_active !== false);
  const projects = (store.state.projects || []).filter(p => ids.has(String(p.parent_id)) && p.is_active !== false);

  /* v6.58 (L-02/L-13): progressOf الموحّدة على أعمال المحفظة الفعلية (كما في الشجرة والمجالس)، مع التغطية */
  const roll = rollupProgress(portfolioWorks(store, pfId, concepts), storeCtx(store));
  return {
    products: products.length,
    initiatives: initiatives.length,
    projects: projects.length,
    avgProgress: pctText(roll), pct: roll.pct, coverage: roll.coverage
  };
}
