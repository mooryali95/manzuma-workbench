/**
 * views/portfolio.js
 * Portfolio Detail view: shows ALL contents of one portfolio
 *  - Stats header
 *  - Filter panel (text, kind, status, ClickUp link) — v6.55: filter-panel الموحّد
 *  - Collapsible concept sections, each showing its products/initiatives/projects
 *  - Click an item → navigate to project detail or workbench
 */

import { portfolioLine } from '../cards-model.js';
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { closedSectionHtml } from '../components/close-work.js';   /* C1 */
import { fmtSAR, fmtPct, LEVELS, AMOUNTS_ENABLED, FINANCE_PLACEHOLDER } from '../finance-model.js';   /* v6.70 */
import { barHtml } from '../components/finance-tab.js';
import { renderFilterPanel } from '../components/filter-panel.js';
import { getFilter, syncFilter, saveFilter, textMatch } from '../filter-model.js';
import { openForm } from '../components/modal.js';
import { toastSuccess, toastError } from '../components/toast.js';
import { offerUndoEdit, offerUndoConvert } from '../components/undo.js';
import { countsForConcept, projectStatus, uid } from '../models.js';
import { count as arN } from '../ar.js';
import { escapeText } from '../utils.js';
import { workBadgesHtml, workBadgesFor } from '../components/work-badges.js';   /* V3 */
import { prependHubTabs, isLeadView, editInOpsHtml } from '../components/hub-tabs.js';
import { coverageText } from '../progress-model.js';   /* v6.58 RC-01 */
import {
  loadClickUpBridge, clickupLinkField, parseLinkChange,
  linkAuditEntry, linkBadgeHtml
} from '../components/clickup-link.js';
import { workFields, readWork } from '../components/work-fields.js';
import { deleteConceptSafely, runConceptAction, conceptGearHtml } from '../components/concept-actions.js';
import { wireGears } from '../components/gear.js';
import { ITEM_KIND_AR } from '../labels.js';
import { openObjectSheet } from '../components/object-sheet.js';   /* v6.62: ورقة الإجراءات */
import { confirmImpact } from '../components/impact-dialog.js';   /* v6.62: أثر الإجراء */
/* v6.61: «بيت المحفظة» */
import { crumbsOf, crumbsHtml } from '../components/crumbs.js';   /* S3 */
import { crumbsFor, uncatCrumbs } from '../crumbs-model.js';
import { portfolioHome, neighbors, filterItems, groupItems } from '../portfolio-home-model.js';
import { getPinned, togglePin } from '../scope-model.js';
import { HEALTH_LABEL, verdictOf } from '../health-model.js';
import { dualDate, riyadhToday } from '../dates.js';
import { icon } from '../icons.js';
import { escapeAttr } from '../utils.js';
import { sharingOn } from '../task-core.js';
import { openTaskForm } from '../components/task-form.js';
import { ownerField, ownerPatch, responsibleName } from '../responsible.js';
const DUE_DAYS = 14;   /* v6.61: نافذة «مستحق خلال» — مصدر واحد للنموذج والنص */
import { decideFormHtml, bindDecideForm } from '../components/decisions-ui.js';
import { prefs } from '../prefs.js';
import { doneState } from '../components/work-verdict.js';
import { activeFilter, isTagged } from '../context-model.js';
import { softFail } from '../soft-fail.js';
import { linkedInto, linksOn } from '../links-model.js';   /* S-2 */
/* S-2: «🔗 مرتبطة من أماكن أخرى» — خارج العدّ والصحة والمالية (المالية في الموطن وحده) */
export function linkedSectionHtml(store, kind, id) {
  if (!linksOn(store)) return '';
  const rows = linkedInto(store.full, kind, id);
  if (!rows.length) return '';
  return `<section class="ph-linked" aria-labelledby="ph-linked-h" data-linked>
      <h3 id="ph-linked-h">🔗 مرتبطة من أماكن أخرى <span class="tnum">${rows.length}</span></h3>
      <p class="ph-empty">تعمل هنا وموطنها في مكان آخر؛ لا تدخل في العدّ ولا في المالية.</p>
      <ul class="ph-rows" role="list">${rows.map(r => `<li><a class="ph-row" href="#item?id=${escapeAttr(encodeURIComponent(r.id))}">
        <span class="ph-row-name"><b>${escapeText(nm(r.name))}</b>
          <span class="ph-tags">${r.roles.map(x => `<span class="ph-tag">🔗 ${escapeText(x.role_ar)}</span>`).join('')}<span class="ph-tag">📍 ${escapeText(r.home.label)}</span></span></span></a>${workBadgesHtml(store.full, r.row)}</li>`).join('')}</ul>
    </section>`;
}
import { conceptItems, itemLink, computePortfolioStats } from '../portfolio-model.js';   /* CC-4 */
import { drillAttrs } from '../drill-model.js';   /* C2 */
import { effectiveParams, hashRoute } from '../scope.js';
import { urlLevel, portfolioScopeParams } from '../level-model.js';

/* P1b: رابط من بيت المحفظة إلى صفحة مفلترة بها، بالقاعدة نفسها لتبويبات القسم (portfolioScopeParams) */
const pfHref = (store, view, pfId) => `#${view}?${new URLSearchParams(portfolioScopeParams(store.full, pfId,
  store.orgsEnabled ? urlLevel('portfolio', effectiveParams(hashRoute().params), store.full) : {}))}`;

const TBL_BY_KIND = { product:'products', initiative:'initiatives', project:'projects' };

const UNCAT = 'uncat';
/* v6.55: حالة الفلتر بشكل filter-model الموحّد { q, sets:{ kind, status, link } }؛ اختيار متعدد داخل المجموعة */
const pfFilter = getFilter('portfolio');

const KIND_OPTS   = [['product','منتجات'], ['initiative','مبادرات'], ['project','مشاريع']];
const STATUS_OPTS = [['not_started','لم تبدأ'], ['in_progress','جارية'], ['completed','مكتملة'], ['blocked','متعثرة']];
const LINK_OPTS   = [['linked','🔗 مرتبط'], ['unlinked','غير مرتبط']];

/* غير المشاريع تُعدّ «لم تبدأ» كما كان سابقاً */
const itemStatus = (store, i) => i._kind === 'project' ? projectStatus(store, i.id) : 'not_started';

/* مطابقة عنصر للفلتر، مع استثناء مجموعة واحدة (لحساب عدّاد خياراتها) */
function matchPf(store, i, f, skip = null) {
  const ok = (key, v) => key === skip || !(f.sets?.[key]?.length) || f.sets[key].includes(v);
  return ok('kind', i._kind) && ok('status', itemStatus(store, i)) && ok('link', itemLink(i))
    && textMatch(f.q || '', i.name);
}


/* v6.61: «بيت المحفظة» افتراضياً؛ الإدارة القديمة كما هي خلف «إدارة ⚙» (manage=1) و«غير مصنف» */
/* S3: «غير مصنف» بلا كيان: الكيانات › كل المحافظ › غير مصنف */
export function renderPortfolioDetail(root, store, router, params = {}) {
  const pf = params.pf && params.pf !== UNCAT ? (store.full?.portfolios || store.state.portfolios || []).find(p => String(p.id) === String(params.pf)) : null;
  /* P1b: «الإدارة» تحرير كلها، فـ«القيادة» تعرض بيت المحفظة ولو كان الرابط manage=1 */
  if (!pf || ((params.manage === '1' || params.focus) && !isLeadView())) return renderPortfolioManage(root, store, router, params);
  return renderPortfolioHome(root, store, router, params);
}

/* v6.61: واجهة إدارة المحفظة السابقة دون تغيير في قدراتها (المفاهيم، السحب، ClickUp، التعديل) */
export function renderPortfolioManage(root, store, router, params) {
  syncFilter('portfolio');   /* الفلاتر من الرابط */
  root.innerHTML = '';
  prependHubTabs(root, store);   /* v6.40 */
  /* Preload ClickUp directory in the background (badges/tooltips/modals) */
  loadClickUpBridge(store).catch(softFail('portfolio:87'));
  const pfId = params.pf || UNCAT;
  const pf = (store.full?.portfolios || store.state.portfolios || []).find(p => p.id === pfId) || {
    id: UNCAT, name_ar:'غير مصنف', description_ar:'مفاهيم لم تُصنَّف بعد',
    color:'#888780', bg_color:'#F1ECDF'
  };

  /* ─── Breadcrumb ─── */
  const bc = document.createElement('div');   /* حاوية لا معلم: المسار نفسه nav */
  bc.className = 'breadcrumb';
  const mapTail = pf.id !== UNCAT ? `<li class="cr-tail"><a class="bc-map" href="#map?key=${encodeURIComponent('portfolio:' + pf.id)}" title="أين تقع وما يتفرع منها">🗺 في الخريطة</a></li>` : '';
  bc.innerHTML = pf.id !== UNCAT
    ? crumbsHtml([...crumbsFor(store.full, { kind: 'portfolio', id: pf.id }).map(c => c.current ? { ...c, current: false, href: `#portfolio?pf=${encodeURIComponent(pf.id)}` } : c), { level: 'portfolio', label: 'إدارة ⚙', current: true }], { tail: mapTail })
    : crumbsHtml(uncatCrumbs(pf.name_ar));
  root.appendChild(bc);

  /* ─── Portfolio header ─── */
  const header = document.createElement('div');
  header.className = 'portfolio-header';
  header.dataset.pf = pf.id;

  const concepts = pfId === UNCAT ? store.conceptsUnassigned() : store.conceptsInPortfolio(pfId);
  const stats = computePortfolioStats(store, concepts, pfId === UNCAT ? null : pfId);

  header.innerHTML = `
    <div>
      <div class="pf-title">${escapeText(nm(pf.name_ar))}</div>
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
    fp.setCount(allItems.filter(i => matchPf(store, i, pfFilter)).length, allItems.length, 'item');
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
          <div class="cs-name">${escapeText(nm(c.name))} ${linkBadgeHtml(store, c)}</div>
          <div class="cs-stats">
            <span><b>${counts.products}</b> منتج</span>
            <span><b>${counts.initiatives}</b> مبادرة</span>
            <span><b>${counts.projects}</b> مشروع</span>
            <span><b>${counts.formations}</b> تشكيل</span>
          </div>
        </div>
        <div style="display:flex; gap:6px; align-items:center;">
          <a class="btn ghost sm" href="#workbench?concept=${encodeURIComponent(c.id)}">🛠 ورشة الهيكل</a>
          <button class="btn ghost sm" data-mut data-act="add-project" data-concept-id="${c.id}">+ عنصر جديد</button>
          ${store.canWrite && !store.isProposer && !isLeadView() ? conceptGearHtml(c, store) : ''}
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
    wireGears(sec.querySelector('.concept-section-head'), (a, _d, g) => a === 'edit' ? openEditConceptModal(store, router, c) : runConceptAction(a, store, router, c, () => router.refresh(), g));

    /* Items grid */
    const grid = sec.querySelector('.items-grid');
    if (!items.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'padding:14px 8px;font-size:var(--m-sm, 11px);color:var(--ink-3);text-align:center;font-style:italic';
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
  /* P1a: الحكم الواحد (verdictOf)، لا صحة المخطِّط وحدها؛ والمراحل اليدوية ليست «بلا خطة» */
  const over = doneState(item);
  const vk = over ? over.key : verdictOf(store, item);
  const PILL = { late: 'blocked', at_risk: 'in_progress', on_track: 'completed', done: 'completed', paused: 'in_progress', noplan: 'noplan', cancelled: 'not_started' };
  const label = over ? over.label.replace(' ✓', '') : HEALTH_LABEL[vk];
  if (!plan) statusBadge = `<span class="status-pill" data-s="${PILL[vk]}">${label}</span>`;
  if (plan) {
    const prog = Math.round(Number(plan.overall_pct) || 0);
    statusBadge = `<span class="status-pill" data-s="${PILL[vk]}">${label} · ${prog}%</span>`;
    progressBar = `
      <div style="height:3px;background:rgba(0,0,0,0.05);border-radius:2px;margin-top:8px;overflow:hidden;">
        <div style="height:100%;background:var(--good);width:${prog}%"></div>
      </div>`;
  }

  const kindLabel = { product:'📦 منتج', initiative:'🚀 مبادرة', project:'🏗 مشروع' }[item._kind] || 'عمل';

  card.innerHTML = `
    <div class="head">
      <div style="flex:1;min-width:0">
        <div class="name">${escapeText(nm(item.name))}</div>
        <div class="meta">${escapeText(responsibleName(store.full, item, item.owner) || item.description || '—')}</div>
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
      <button class="btn-icon sm" data-mut data-act="edit-item" title="تعديل">✎</button>
    </div>
  `;

  card.querySelector('[data-act="edit-item"]').addEventListener('click', (e) => {
    e.stopPropagation();
    openEditItemModal(store, router, item);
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
      ownerField(store.full),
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
          ...ownerPatch(store.full, data.owner),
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
  await loadClickUpBridge(store).catch(softFail('portfolio:371'));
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
  await loadClickUpBridge(store).catch(softFail('portfolio:404'));
  const lead = item.orbit_owner || item.owner || '';   /* P3: المسؤول كما تعرضه الترويسة؛ وتغييره يغيّر مسؤول المدار أيضاً */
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
      ownerField(store.full, item, { value: lead }),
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
        const who = sharingOn(store.full) ? ownerPatch(store.full, data.owner, item) : data.owner === lead ? {} : { owner: data.owner || null, ...(item.orbit_owner ? { orbit_owner: data.owner || null } : {}) };
        const patch = { name: data.name, ...who, description: data.description || null,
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
        else if (saved) {
          /* P1b (nav-10): تحويل النوع يُعاد مع القيم السابقة لما تغيّر معه */
          const was = Object.fromEntries(Object.keys(patch).filter(k => JSON.stringify(item[k] ?? null) !== JSON.stringify(patch[k] ?? null)).map(k => [k, item[k] ?? null]));
          offerUndoConvert(store, { before: item, from: item._kind, to: data._kind, was,
            message: `حُوّل «${data.name}» إلى ${{ product: 'منتج', initiative: 'مبادرة', project: 'مشروع' }[data._kind] || 'نوع آخر'}`, after: () => router.refresh() });
        }
        else toastSuccess('تم التحديث');
        router.refresh();
      } catch (e) { toastError('فشل: ' + e.message); }
    }
  });
}

/* v6.62: الحذف يمر حصراً بأثر الإجراء: ما لا أبناء له يُنفَّذ فوراً مع «تراجع»، والمنتج بأعماله يُعاين أولاً */
export function deleteItem(store, router, item) {
  return confirmImpact({ store, router, kind: 'work', ids: [item.id], action: 'delete', onDone: () => router.refresh?.() });
}

/* ─── Helpers ─── */
function kpiSmall(label, value) {
  return `<div class="kpi" style="padding:8px 12px;">
    <div class="kpi-label" style="font-size:var(--m-sm, 9px);">${escapeText(label)}</div>
    <div class="kpi-value" style="font-size:18px;">${escapeText(value)}</div>
  </div>`;
}


/* ═══════════════ v6.61: «بيت المحفظة» (المفهوم §4) ═══════════════
   المسار ▾ والأشقاء ‹ ›، رأس بلون المحفظة مع ★ و«إدارة ⚙»، شريط الصحة، ستة مؤشرات،
   «يحتاج تدخلك»، ثم «كل المشاريع» بالفلتر الموحّد و«جمّع حسب». */
const phFilter = getFilter('portfolio-home');
const HEALTH_KEYS = ['late', 'at_risk', 'on_track', 'noplan'];
const H_SHORT = { late: 'متأخر', at_risk: 'معرّض', on_track: 'على المسار', noplan: 'بلا خطة', paused: 'موقوف' };
const KIND_AR = ITEM_KIND_AR;   /* T1: المنتج كان «undefined» */
const GROUP_KEY = 'mi_pfh_group';
const readGroup = () => prefs.get(GROUP_KEY) || 'none';
const writeGroup = (v) => { prefs.set(GROUP_KEY, v); };
const shortDual = (d) => (d ? dualDate(d) : '—');

/* v6.70: ثلاث بطاقات: الميزانية والصرف، المخاطر الحمراء، القيمة المتوقعة */
function financeCardsHtml(F, store, pfId) {
  if (!F || (!store.financeEnabled && !store.risksEnabled)) return '';
  const esc = escapeText;
  if (!F.hasData) return '<p class="ph-fin-empty">لا بيانات مالية أو مخاطر بعد لهذه المحفظة. تُضاف من تبويب «المالية والمخاطر» في صفحة كل عمل.</p>';
  const canFin = store.canFinance;
  const lv = F.valueLevels;
  return `<div class="ph-fin" role="group" aria-label="المالية والمخاطر">
    ${AMOUNTS_ENABLED ? `<div class="ph-fin-card" data-card="budget">
      <span class="ph-fin-h">الميزانية والصرف</span>
      <b class="tnum">${esc(fmtPct(F.pct))}</b>
      ${barHtml(F.pct)}
      <small>${canFin && F.budget ? `${esc(fmtSAR(F.spent))} من ${esc(fmtSAR(F.budget))}` : 'نسبة الصرف من الميزانية'}</small>
    </div>` : `<div class="ph-fin-card fin-ph" data-card="budget" data-fin-placeholder>
      <span class="ph-fin-h">الميزانية والصرف</span>
      <small>${esc(FINANCE_PLACEHOLDER)}</small>
    </div>`}
    <a class="ph-fin-card" data-card="risks" href="#portfolio?pf=${escapeAttr(encodeURIComponent(pfId))}&h=at_risk" data-tone="${F.redRisks ? 'red' : 'ok'}">
      <span class="ph-fin-h">مخاطر حمراء</span>
      <b class="tnum" data-red-count>${F.redRisks}</b>
      <small>${F.redRisks ? 'مفتوحة بدرجة ≥ 15' : 'لا مخاطر حمراء مفتوحة'}</small>
    </a>
    <div class="ph-fin-card" data-card="value">
      <span class="ph-fin-h">القيمة المتوقعة</span>
      ${AMOUNTS_ENABLED && canFin && F.valueAmount ? `<b class="tnum">${esc(fmtSAR(F.valueAmount))}</b>`
        : lv.high + lv.medium + lv.low ? `<b data-value-head>${esc(arN(lv.high, 'work'))} بقيمة عالية</b>` : '<b>—</b>'}
      <small>${Object.entries(LEVELS).map(([k, l]) => `${esc(l)} ${lv[k]}`).join(' · ')}</small>
    </div>
  </div>`;
}

export function renderPortfolioHome(root, store, router, params = {}) {
  syncFilter('portfolio-home');
  const today = riyadhToday();
  const m = portfolioHome(store, params.pf, { today, dueDays: DUE_DAYS });
  const pf = m.portfolio;
  const pfId = String(pf.id);
  const access = store.auth || null;
  const allPfs = store.full?.portfolios || store.state?.portfolios || [];
  const writer = store.canWrite && !store.isProposer;
  const esc = escapeText, attr = escapeAttr;

  root.innerHTML = '';
  prependHubTabs(root, store);
  const host = document.createElement('section');
  host.className = 'ph';
  root.appendChild(host);

  const { prev, next } = neighbors(m.siblings, pfId);
  const pinned = () => getPinned({ portfolios: allPfs, access }).includes(pfId);
  const name = pf.name_ar || pf.name || '';
  const PHK = m.health.paused ? [...HEALTH_KEYS, 'paused'] : HEALTH_KEYS;   /* P1a: الموقوف يُعدّ في «أعمال نشطة» فيظهر هنا */
  const total = PHK.reduce((a, k) => a + m.health[k], 0);
  const K = m.kpis;

  const kpi = (label, val, tone = '', hint = '') => `<div class="ph-kpi${tone ? ' t-' + tone : ''}"${hint ? ` title="${attr(hint)}"` : ''}>
      <b class="tnum">${val}</b><span>${esc(label)}</span></div>`;

  host.innerHTML = `
    ${pfId !== UNCAT ? crumbsOf(store, { kind: 'portfolio', id: pfId }) : crumbsHtml(uncatCrumbs(name))}
    <nav class="ph-bc" aria-label="محافظ المجلس">
      <details class="ph-menu"><summary>${esc(name)} <span aria-hidden="true">▾</span></summary>
        <ul role="list">${m.siblings.map(s => `<li><a href="#portfolio?pf=${attr(encodeURIComponent(s.id))}"${s.id === pfId ? ' aria-current="true"' : ''}>${esc(nm(s.name))}${s.late ? ` <span class="ph-late tnum">${s.late}</span>` : ''}</a></li>`).join('')}</ul></details>
      ${prev ? `<span class="ph-step">
        <a class="btn ghost sm" href="#portfolio?pf=${attr(encodeURIComponent(prev.id))}" title="السابقة: ${attr(prev.name)}" aria-label="المحفظة السابقة">‹</a>
        <a class="btn ghost sm" href="#portfolio?pf=${attr(encodeURIComponent(next.id))}" title="التالية: ${attr(next.name)}" aria-label="المحفظة التالية">›</a></span>` : ''}
    </nav>

    <header class="ph-head" style="--ph-c:${attr(pf.color || 'var(--brand-green)')}">
      <div class="ph-title">
        <h2>${esc(name)}</h2>
        ${pf.owner ? `<span class="ph-owner">المالك: ${esc(pf.owner)}</span>` : ''}
      </div>
      <div class="ph-actions">
        <button type="button" class="btn ghost sm ph-pin" data-pin aria-pressed="${pinned()}" title="تثبيت في المبدّل">${pinned() ? '★' : '☆'}</button>
        ${isLeadView() ? editInOpsHtml(writer, 'btn sm') : `<a class="btn sm" href="#portfolio?pf=${attr(encodeURIComponent(pfId))}&manage=1">إدارة ⚙</a>`}
        ${pfId !== UNCAT && !isLeadView() ? `<button type="button" class="btn-icon sm" data-ph-sheet aria-haspopup="menu" aria-label="إدارة «${attr(name)}»" title="إدارة…">⚙</button>` : ''}
      </div>
    </header>

    <div class="ph-health" role="group" aria-label="الصحة">
      ${total ? `<div class="ph-bar">${PHK.filter(k => m.health[k]).map(k => `<button type="button" class="ph-seg h-${k}" style="flex-grow:${m.health[k]}" data-h="${k}" aria-pressed="false" aria-label="${attr(HEALTH_LABEL[k])}: ${m.health[k]}"></button>`).join('')}</div>` : ''}
      <div class="ph-legend">${PHK.map(k => `<button type="button" class="ph-lg h-${k}" data-h="${k}" aria-pressed="false"><i aria-hidden="true"></i>${H_SHORT[k]} <b class="tnum">${m.health[k]}</b></button>`).join('<span class="ph-dot" aria-hidden="true">·</span>')}</div>
    </div>

    <div class="ph-kpis">
      ${pfId !== UNCAT ? `<button type="button" class="ph-kpi is-drill" ${drillAttrs('portfolio', pfId, 'active', K.active)}><b class="tnum">${K.active}</b><span>أعمال نشطة</span></button>` : kpi('أعمال نشطة', K.active)}
      ${kpi('متأخر', K.late, K.late ? 'late' : '')}
      ${kpi('معرّض للخطر', K.atRisk, K.atRisk ? 'risk' : '')}
      ${kpi('تغطية الخطط', K.coverage == null ? '—' : K.coverage + '٪', '', `بخطة ${K.coverageOf.withPlan} من ${K.coverageOf.total}`)}
      ${kpi(`مستحق خلال ${arN(DUE_DAYS, 'day')}`, K.due14)}
      ${kpi('قرارات معلّقة', K.decisions, K.decisions ? 'decision' : '')}
    </div>
    ${m.outside ? `<p class="it-muted" data-ph-outside="${m.outside}">${esc(arN(m.outside, 'work'))} من المحفظة خارج الفترة أو الفلتر المعروض أعلى الصفحة؛ والمالية والمخاطر للمحفظة كلها.${isTagged() || activeFilter()?.ctx?.per === 'y2027' ? '' : ` <a href="#portfolio?pf=${attr(encodeURIComponent(pfId))}&per=y2027">اعرض 2027 ←</a>`}</p>` : ''}
    ${financeCardsHtml(m.finance, store, pfId)}

    <section class="ph-exc" aria-labelledby="ph-exc-h">
      <h3 id="ph-exc-h">يحتاج تدخلك${m.exceptions.length ? ` <span class="tnum">${m.exceptions.length}</span>` : ''}</h3>
      ${m.exceptions.length ? `<ul class="ph-exc-list" role="list">${m.exceptions.map(e => `
        <li class="ph-exc-row k-${e.kind}" data-id="${attr(e.id)}">
          <a class="ph-exc-main" href="#item?id=${attr(encodeURIComponent(e.id))}">
            <b>${esc(nm(e.name))}</b><span class="ph-reason">${esc(e.reason)}</span></a>
          <span class="ph-exc-meta"><span title="الموعد">${esc(shortDual(e.due))}</span><span title="المسؤول">${esc(e.owner || '—')}</span></span>
          <span class="ph-exc-btns">
            ${writer && store.tasksEnabled ? `<button type="button" class="btn sm" data-assign="${attr(e.id)}">تكليف</button>` : ''}
            ${writer && store.decisionsEnabled ? `<button type="button" class="btn sm" data-decide="${attr(e.id)}">قرار</button>` : ''}
          </span>
          <div class="ph-decide" hidden></div>
        </li>`).join('')}</ul>` : '<p class="ph-empty">لا شيء يحتاج تدخلك الآن.</p>'}
    </section>

    <nav class="ph-links" aria-label="روابط">
      <a href="${attr(pfHref(store, 'roadmap', pfId))}">${icon('roadmap')} الخطة الشاملة</a>
      <a href="${attr(pfHref(store, 'structure', pfId))}">${icon('structure')} هيكل هذه المحفظة</a>
      <a href="#map?key=${attr(encodeURIComponent('portfolio:' + pfId))}">${icon('map')} الخريطة</a>
    </nav>

    <section class="ph-all" aria-labelledby="ph-all-h">
      <div class="ph-all-head">
        <h3 id="ph-all-h">كل الأعمال</h3>
        <div class="ph-group" role="group" aria-label="جمّع حسب">جمّع حسب:
          ${[['none', 'لا شيء'], ['line', 'الخط'], ['brand', 'البراند']].map(([v, l]) => `<button type="button" class="ph-gbtn" data-group="${v}">${l}</button>`).join('')}
        </div>
      </div>
      <div class="ph-fp"></div>
      <div class="ph-list"></div>
      ${closedSectionHtml(store, m.closed || [])}
    </section>
    ${linkedSectionHtml(store, 'portfolio', pfId)}`;

  /* ★ التثبيت (على الجهاز) */
  /* v6.62: ⚙ رأس المحفظة يفتح ورقة الإجراءات */
  host.querySelector('[data-ph-sheet]')?.addEventListener('click', (e) => {
    openObjectSheet({ store, router, kind: 'portfolio', id: pfId, anchor: e.currentTarget, onDone: () => router.refresh() });
  });
  host.querySelector('[data-pin]')?.addEventListener('click', (e) => {
    togglePin(pfId, { portfolios: allPfs, access });
    const on = pinned();
    e.currentTarget.textContent = on ? '★' : '☆';
    e.currentTarget.setAttribute('aria-pressed', String(on));
    toastSuccess(on ? 'ثُبّتت المحفظة' : 'أُزيل التثبيت');
  });

  /* «كل المشاريع» */
  const fpHost = host.querySelector('.ph-fp');
  const listHost = host.querySelector('.ph-list');
  let groupBy = readGroup();
  const match = (i, f, skip = null) => {
    const sets = { ...(f.sets || {}) };
    if (skip) delete sets[skip];
    return filterItems([i], { sets }).length > 0 && textMatch(f.q || '', i.name, i.lineName, i.brandName);
  };
  const opts = (key, list, val) => list.map(([value, label]) => ({ value, label,
    count: m.items.filter(i => String(val(i) ?? '') === value && match(i, phFilter, key)).length }));
  const uniq = (get) => [...new Map(m.items.filter(i => get(i)[0]).map(i => [get(i)[0], get(i)])).values()];
  const lines = uniq(i => [i.lineId, i.lineName]);
  const brands = uniq(i => [i.brandId, i.brandName]);

  const updateLine = (id) => { const u = portfolioLine(store.full, id); return u ? `<p class="ph-upd" data-upd="${attr(id)}">${esc(u.text)}${u.blocker ? ` · <b>${esc(u.blocker)}</b>` : ''}</p>` : ''; };   /* v6_118 */
  const rowHtml = (i) => `<li><a class="ph-row h-${i.health}" href="#item?id=${attr(encodeURIComponent(i.id))}">
      <span class="ph-hdot" title="${attr(HEALTH_LABEL[i.health] || '')}" aria-label="${attr(HEALTH_LABEL[i.health] || '')}"></span>
      <span class="ph-row-name"><b>${esc(nm(i.name))}</b>
        <span class="ph-tags"><span class="ph-tag">${KIND_AR[i.kind] || 'عمل'}</span>${i.lineName ? `<span class="ph-tag">${esc(i.lineName)}</span>` : ''}${i.brandName ? `<span class="ph-tag">${esc(i.brandName)}</span>` : ''}${i.decision ? '<span class="ph-tag t-decision">ينتظر قراراً</span>' : ''}</span></span>
      <span class="ph-row-meta"><span>${esc(shortDual(i.due))}</span><span>${esc(i.owner || '')}</span></span></a>${workBadgesFor(store.full, i.id, { skip: ['pf'] })}${updateLine(i.id)}</li>`;

  const drawList = () => {
    const shown = m.items.filter(i => match(i, phFilter));
    const groups = groupItems(shown, groupBy);
    listHost.innerHTML = shown.length ? groups.map(g => `
      ${g.label ? `<h4 class="ph-gh">${esc(g.label)} <span class="tnum">${g.items.length}</span></h4>` : ''}
      <ul class="ph-rows" role="list">${g.items.map(rowHtml).join('')}</ul>`).join('')
      : `<p class="ph-empty">${m.items.length ? 'لا مشاريع مطابقة للفلتر.' : 'لا أعمال في هذه المحفظة بعد.'}</p>`;
    host.querySelectorAll('[data-group]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.group === groupBy)));
    return shown.length;
  };
  const mountFilters = () => {
    const fp = renderFilterPanel(fpHost, { id: 'portfolio-home', state: phFilter,
      search: { placeholder: 'بحث في أعمال المحفظة...' },
      groups: [
        { key: 'kind', label: 'النوع', options: opts('kind', [['project', 'مشاريع'], ['initiative', 'مبادرات']], i => i.kind) },
        { key: 'health', label: 'الصحة', options: opts('health', PHK.map(k => [k, HEALTH_LABEL[k]]), i => i.health) },
        ...(lines.length ? [{ key: 'line', label: 'الخط', options: opts('line', lines, i => i.lineId) }] : []),
        ...(brands.length ? [{ key: 'brand', label: 'البراند', options: opts('brand', brands, i => i.brandId) }] : [])
      ],
      onChange: (st) => { saveFilter('portfolio-home', st); mountFilters(); } });
    fp.setCount(drawList(), m.items.length, 'work');
  };
  mountFilters();

  host.querySelectorAll('[data-group]').forEach(b => b.addEventListener('click', () => {
    groupBy = b.dataset.group; writeGroup(groupBy); drawList();
  }));
  /* v6.61: حالة الضغط لأزرار فلتر الصحة */
  const syncH = () => { const cur = phFilter.sets?.health || []; host.querySelectorAll('[data-h]').forEach(b => b.setAttribute('aria-pressed', String(cur.length === 1 && cur[0] === b.dataset.h))); };
  syncH();
  /* النقر على جزء من شريط الصحة يرشّح القائمة */
  host.querySelectorAll('[data-h]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.h;
    const cur = phFilter.sets?.health || [];
    phFilter.sets = { ...(phFilter.sets || {}), health: cur.length === 1 && cur[0] === k ? [] : [k] };
    saveFilter('portfolio-home', phFilter);
    mountFilters(); syncH();
    host.querySelector('.ph-all')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));

  /* «تكليف»: مهمة مربوطة بالعنصر عبر store.taskCreate (كما في مهامي) */
  const byId = new Map(m.items.map(i => [i.id, i]));
  host.querySelectorAll('[data-assign]').forEach(b => b.addEventListener('click', () => {
    const it = byId.get(b.dataset.assign);
    if (!it) return;
    if (sharingOn(store.full)) return void openTaskForm(store, { title: `تكليف · ${it.name}`, name: `متابعة: ${it.name}`, who: it.owner || '', due: today, link: { link_level: 'item', link_id: it.id }, fixed: true, after: () => router.refresh() });
    openForm({ title: `تكليف · ${it.name}`, confirmLabel: 'إضافة المهمة', fields: [
      { name: 'title', label: 'المهمة', required: true, value: `متابعة: ${it.name}` },
      { name: 'assignee', label: 'المسؤول', value: it.owner || '', help: 'تبقى المهمة في قائمتك، ولا تصل إلى المسؤول تلقائياً.' },
      { name: 'due', label: 'الموعد', type: 'date', value: today }
    ], confirm: async (d) => {
      try {
        await store.taskCreate({ title: String(d.title || '').trim(), link_level: 'item', link_id: it.id, confidence: 'confirmed',
          due_date: d.due || null, assignee: String(d.assignee || '').trim() || null, source: 'manual' });
        toastSuccess('أُضيف التكليف إلى المهام');
      } catch (err) { toastError('فشل: ' + (err?.message || err)); return false; }
    } });
  }));
  /* «قرار»: نموذج القرار نفسه في المدار (decisions-ui) */
  host.querySelectorAll('[data-decide]').forEach(b => b.addEventListener('click', () => {
    const it = byId.get(b.dataset.decide);
    const box = b.closest('li')?.querySelector('.ph-decide');
    if (!it || !box) return;
    if (!box.hidden) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = decideFormHtml(it.decision);
    bindDecideForm(box.querySelector('[data-decide]'), store, { tb: it.tb, raw: it.raw, name: it.name }, {
      onDone: () => router.refresh(),
      onCancel: () => { box.hidden = true; box.innerHTML = ''; }
    });
  }));
}
