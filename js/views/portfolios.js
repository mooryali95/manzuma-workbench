/**
 * views/portfolios.js
 * Top-level kanban view: 4 columns (3 portfolios + Uncategorized).
 * Drag concepts between columns to assign portfolio.
 */

import { wireDraggable, wireDropZone, TOUCH } from '../components/drag-drop.js';
import { toastSuccess, toastError } from '../components/toast.js';
import { offerUndoDelete, offerUndoEdit } from '../components/undo.js';
import { openForm, confirm as confirmDialog } from '../components/modal.js';
import { linkBadgeHtml } from '../components/clickup-link.js';
import { countsForConcept, uid } from '../models.js';
import { escapeText, escapeAttr, timeAgo } from '../utils.js';
import { prependHubTabs } from '../components/hub-tabs.js';
import { portfolioContents, contentsSummary, deletionPlan } from '../portfolio-model.js';
import { growthPortfolio } from '../nav-model.js';
import { rollupProgress, portfolioWorks, storeCtx, coverageText, pctText } from '../progress-model.js';   /* v6.58 RC-01 */
import { count as arN } from '../ar.js';
import { conceptGearHtml, runConceptAction } from '../components/concept-actions.js';
import { gearHtml, wireGears } from '../components/gear.js';
import { openEditConceptModal } from './portfolio.js';

const UNCAT = 'uncat';

export function renderPortfolios(root, store, router, params = {}) {
  root.innerHTML = '';
  prependHubTabs(root, store);   /* v6.40 */
  const s = store.state;
  const canWrite = store.canWrite;
  /* الإدارة (حذف، نقل، إعادة تشكيل) سلسلة كتابات لا تُقترح خطوةً خطوة، فهي للمحرر وحده */
  const canManage = canWrite && !store.isProposer;
  const rerender = () => renderPortfolios(root, store, router);
  closeMenusOnOutsideClick();

  const portfolios = (s.portfolios || []).slice().sort((a,b) => (a.sort_order||0) - (b.sort_order||0));
  const allPfs = [...portfolios, { id:UNCAT, name_ar:'غير مصنف', description_ar:'مفاهيم لم تُصنَّف بعد', color:'#888780', bg_color:'#F1ECDF' }];

  /* ─── KPIs ─── */
  const kpiStrip = document.createElement('section');
  kpiStrip.className = 'kpi-strip';
  const stats = computeStats(s, store, portfolios);
  kpiStrip.innerHTML = `
    ${kpiCard('المحافظ', portfolios.length)}
    ${kpiCard('المفاهيم', stats.concepts)}
    ${kpiCard('المنتجات', stats.products)}
    ${kpiCard('المبادرات', stats.initiatives)}
    ${kpiCard('المشاريع', stats.projects)}
    ${kpiCard(`متوسط الإنجاز · ${coverageText(stats.coverage)}`, stats.avgProgress)}
  `;
  root.appendChild(kpiStrip);

  /* ─── Baseline strip ─── */
  const baseline = (s.baselines || [])[0];
  const bl = document.createElement('div');
  bl.className = 'baseline-strip' + (baseline ? '' : ' no-baseline');
  if (baseline) {
    const ago = timeAgo(baseline.created_at);
    bl.innerHTML = `
      <span>🎯 آخر خط أساس: ${escapeText(baseline.name)} · ${ago}</span>
      <span class="changes" id="bl-changes-count">— تغييرات</span>
    `;
  } else {
    bl.innerHTML = `<span>لم يُثبَّت خط أساس بعد</span><span style="font-size:10px">ثبّته من «⚙ أدوات» لتتبع التغييرات منذ تلك اللحظة</span>`;
  }
  root.appendChild(bl);

  /* Live change count vs latest baseline (snapshot hydrated at boot) */
  if (baseline && store.baseline) {
    const n = store.diffFromBaseline().length;
    const cEl = bl.querySelector('#bl-changes-count');
    if (cEl) cEl.textContent = n === 0 ? 'لا تغييرات منذ التثبيت' : `${arN(n, ['تغيير', 'تغييران', 'تغييرات', 'تغييراً'])} منذ التثبيت`;
  }

  /* ─── v6.41: إدارة المحافظ (إنشاء، تعديل، حذف آمن) ─── */
  if (canWrite) {
    const bar = document.createElement('div');
    bar.className = 'pf-manage';
    bar.innerHTML = `<span class="pf-manage-tx">اسحب المفاهيم بين المحافظ. ⚙ على رأس كل محفظة وبطاقة يجمع التعديل والنقل والأرشفة والحذف، وما يُحذف تجده في «🗄 الأرشيف ← المحذوفات».</span>
      <button class="btn sm primary" type="button" data-pfa="new">＋ محفظة جديدة</button>`;
    bar.querySelector('[data-pfa="new"]').addEventListener('click', () => portfolioForm(store, null, rerender));
    root.appendChild(bar);
  }

  /* ─── Kanban ─── */
  const kanban = document.createElement('section');
  kanban.className = 'kanban';

  allPfs.forEach(pf => {
    const col = document.createElement('div');
    col.className = 'column';
    col.dataset.pf = pf.id;

    const conceptsHere = pf.id === UNCAT ? store.conceptsUnassigned() : store.conceptsInPortfolio(pf.id);

    const manage = canManage && pf.id !== UNCAT;
    col.innerHTML = `
      <div class="column-head"${pf.color && !['pf_foundation', 'pf_growth', 'pf_zero_one', UNCAT].includes(pf.id) ? ` style="color:${escapeAttr(pf.color)};border-bottom-color:${escapeAttr(pf.color)}"` : ''}>
        <div class="pf-name">${escapeText(pf.name_ar)}</div>
        <div class="pf-count">${arN(conceptsHere.length, 'concept')}</div>
        ${manage ? gearHtml([
          { a: 'pf-open', icon: '↗', label: 'فتح المحفظة' },
          { a: 'pf-edit', icon: '✎', label: 'تعديل الاسم واللون' },
          { a: 'pf-concept', icon: '＋', label: 'مفهوم جديد فيها' },
          { sep: true },
          { a: 'pf-del', icon: '🗑', label: 'حذف المحفظة…', danger: true }
        ], pf.name_ar, { id: pf.id }, { size: 'sm' }) : ''}
      </div>
      <div class="column-body" data-body="${pf.id}"></div>
    `;
    if (manage) {   /* v6.48: ⚙ واحد على رأس العمود يجمع أفعال المحفظة */
      wireGears(col.querySelector('.column-head'), (a) => {
        if (a === 'pf-open') router.navigate('portfolio', { pf: pf.id });
        else if (a === 'pf-edit') portfolioForm(store, pf, rerender);
        else if (a === 'pf-concept') openAddConceptModal(store, router, pf, root);
        else if (a === 'pf-del') deletePortfolio(store, pf, rerender);
      });
    }

    const body = col.querySelector('[data-body]');
    if (conceptsHere.length === 0) {
      const hint = document.createElement('div');
      hint.className = 'dropzone-hint';
      hint.textContent = pf.id === UNCAT ? 'لا توجد مفاهيم غير مصنفة' : (TOUCH ? 'اضغط مطولاً على مفهوم ثم انقر هنا' : 'اسحب مفهوماً هنا');
      body.appendChild(hint);
    } else {
      conceptsHere.forEach(c => body.appendChild(renderConceptCard(c, store, router, canManage, rerender)));
    }

    /* Wire the column as a drop zone */
    wireDropZone(col, 'concept', async (payload) => {
      const newPfId = pf.id === UNCAT ? null : pf.id;
      const concept = (store.state.concepts || []).find(c => String(c.id) === String(payload.id));
      if (!concept) return;
      if (concept.portfolio_id === newPfId) return;

      const before = concept.portfolio_id;
      try {
        await store.actUpdate('concepts', concept.id, { portfolio_id: newPfId });
        await store.logAudit({
          action: 'concept_portfolio_change',
          entity_type:'concept', entity_id: String(concept.id),
          before_data:{ portfolio_id: before },
          after_data: { portfolio_id: newPfId },
          summary_ar: `«${concept.name}» → ${pf.name_ar}`
        });
        toastSuccess(`تم نقل «${concept.name}» إلى ${pf.name_ar}`);
        renderPortfolios(root, store, router);
      } catch (e) {
        toastError('فشل النقل: ' + e.message);
      }
    });

    /* Add-concept button */
    const addBtn = document.createElement('button');
    addBtn.className = 'btn-add';
    addBtn.style.cssText = 'width:100%;margin-top:10px;justify-content:center;padding:8px;';
    addBtn.textContent = '+ مفهوم جديد';
    addBtn.addEventListener('click', () => openAddConceptModal(store, router, pf, root));
    col.appendChild(addBtn);

    kanban.appendChild(col);
  });

  root.appendChild(kanban);

  if (params.new && canWrite) {          /* من البحث السريع: «محفظة جديدة» */
    history.replaceState(null, '', '#portfolios');
    portfolioForm(store, null, rerender);
  }
}

/* ─── v6.41: إنشاء محفظة أو تعديلها ─── */
const PF_COLORS = [
  { value: '#163A2C', bg: '#E4EDE7', label: 'أخضر' }, { value: '#8A6D2F', bg: '#F4ECDA', label: 'ذهبي' },
  { value: '#1F4E79', bg: '#E2EBF4', label: 'أزرق' }, { value: '#3C3489', bg: '#E9E7F5', label: 'بنفسجي' },
  { value: '#8A2C2C', bg: '#F5E3E3', label: 'عنابي' }, { value: '#5F5E5A', bg: '#ECEAE4', label: 'رمادي' }
];
export function portfolioForm(store, pf, done) {
  openForm({
    title: pf ? `تعديل «${pf.name_ar}»` : 'محفظة جديدة',
    fields: [
      { name: 'name_ar', label: 'اسم المحفظة', required: true, value: pf?.name_ar || '', placeholder: 'مثل: محفظة الابتكار' },
      { name: 'description_ar', label: 'الوصف (اختياري)', type: 'textarea', value: pf?.description_ar || '' },
      { name: 'color', label: 'اللون', type: 'select', value: pf?.color || PF_COLORS[0].value, options: PF_COLORS }
    ],
    confirmLabel: pf ? 'حفظ التعديلات' : 'إنشاء المحفظة',
    edit: !!pf,
    confirm: async (d) => {
      const name = d.name_ar?.trim();
      if (!name) return false;
      const bg = PF_COLORS.find(c => c.value === d.color)?.bg || null;
      try {
        if (pf) {
          const patch = { name_ar: name, description_ar: d.description_ar || null, color: d.color, bg_color: bg };
          const saved = await store.actUpdate('portfolios', pf.id, patch, `تعديل محفظة «${pf.name_ar}»`);
          if (saved) offerUndoEdit(store, 'portfolios', pf, patch, name, done);
          await store.logAudit({ action: 'portfolio_update', entity_type: 'portfolio', entity_id: String(pf.id), summary_ar: `تعديل محفظة «${name}»` });
        } else {
          const n = (store.state.portfolios || []).length;
          const row = await store.actCreate('portfolios', { id: uid('pf'), name_ar: name, description_ar: d.description_ar || null,
            color: d.color, bg_color: bg, sort_order: n + 1 }, `محفظة جديدة «${name}»`);
          if (!row) return;
          await store.logAudit({ action: 'portfolio_create', entity_type: 'portfolio', entity_id: String(row.id), summary_ar: `إنشاء محفظة «${name}»` });
        }
        if (!pf) toastSuccess(`أُنشئت «${name}»`);
        done();
      } catch (e) { if (e.code !== 'PROPOSAL_SUBMITTED') toastError('فشل الحفظ: ' + e.message); }
    }
  });
}

/* ─── v6.41: حذف المحفظة — فوراً إن كانت فارغة، وإلا تحذير بما فيها ونقله قبل الحذف ─── */
export function deletePortfolio(store, pf, done) {
  const st = store.state;
  /* من الكل لا من المعروض: المفاهيم المؤرشفة تُنقل أيضاً كي لا تبقى معلّقة بمحفظة محذوفة */
  const all = store.full || st;
  const c = portfolioContents(all, pf.id, { flat: store.flat });
  const isGrowth = growthPortfolio(st.portfolios)?.id === pf.id;
  const run = async (target) => {
    const steps = deletionPlan(all, pf.id, target, { flat: store.flat, councilId: store.councilsEnabled ? (pf.council_id || store.councilId) : null });
    for (const x of steps) await store.actUpdate(x.table, x.id, x.patch);
    await store.actRemove('portfolios', pf.id);
    const dest = target ? (st.portfolios || []).find(p => p.id === target)?.name_ar : 'غير مصنف';
    await store.logAudit({ action: 'portfolio_remove', entity_type: 'portfolio', entity_id: String(pf.id),
      before_data: { name_ar: pf.name_ar }, after_data: c.empty ? null : { moved_to: target, concepts: c.concepts.map(x => x.id) },
      summary_ar: c.empty ? `حذف محفظة «${pf.name_ar}» (فارغة)` : `حذف محفظة «${pf.name_ar}» ونقل ${contentsSummary(c)} إلى «${dest}»` });
    if (c.empty) offerUndoDelete(store, 'portfolios', pf.id, pf.name_ar, done);
    else toastSuccess(`حُذفت «${pf.name_ar}» ونُقل محتواها إلى «${dest}». تستعيدها فارغة من المحذوفات`);
    done();
  };
  if (c.empty) {
    confirmDialog({
      title: `حذف «${pf.name_ar}»`,
      message: `المحفظة فارغة: لا مفاهيم ولا عناصر فيها.${isGrowth ? '\nهي «محفظة النمو»، فسيختفي تبويبها من مساحة المحفظة.' : ''}\n${store.trashNote}`,
      confirmLabel: 'حذف المحفظة', danger: true,
      onConfirm: () => run(null).catch(e => toastError('فشل الحذف: ' + e.message))
    });
    return;
  }
  const others = (st.portfolios || []).filter(p => p.id !== pf.id).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  const names = c.concepts.slice(0, 8).map(x => `<li>💡 ${escapeText(x.name)}</li>`).join('')
    + (c.concepts.length > 8 ? `<li class="more">و${c.concepts.length - 8} غيرها</li>` : '');
  openForm({
    title: `حذف «${pf.name_ar}»`,
    danger: true,
    intro: `<div class="pf-del-warn" role="alert">
        <b>⚠ المحفظة ليست فارغة</b>
        <p>فيها ${escapeText(contentsSummary(c))}. لن يُحذف شيء منها: يُنقل كله إلى الوجهة التي تختارها، ثم تُحذف المحفظة.</p>
        ${names ? `<ul class="pf-del-list">${names}</ul>` : ''}
        ${c.overrides.length ? '<p class="sm">العناصر المُسندة إليها بالتجاوز تعود إلى محفظة مفهومها.</p>' : ''}
        ${isGrowth ? '<p class="sm">هي «محفظة النمو»، فسيختفي تبويبها من مساحة المحفظة.</p>' : ''}
        <p class="sm">المحفظة نفسها ${escapeText(store.trashNote.replace(/^ينتقل/, 'تنتقل'))}</p>
      </div>`,
    fields: [
      { name: 'target', label: 'انقل المحتوى إلى', type: 'select', value: others[0]?.id || UNCAT,
        options: [...others.map(p => ({ value: p.id, label: p.name_ar })), { value: UNCAT, label: 'غير مصنف' }] },
      { name: 'confirm_name', label: `للتأكيد اكتب اسم المحفظة: ${pf.name_ar}`, required: true, placeholder: pf.name_ar }
    ],
    confirmLabel: 'انقل المحتوى واحذف المحفظة',
    confirm: async (d) => {
      if (String(d.confirm_name || '').trim() !== String(pf.name_ar).trim()) {
        toastError('الاسم لا يطابق اسم المحفظة'); return false;
      }
      try { await run(d.target === UNCAT ? null : d.target); }
      catch (e) { toastError('فشل الحذف: ' + e.message); done(); }
    }
  });
}

/* قائمة ⋯ واحدة مفتوحة: نقرة خارجها تغلقها. مستمع واحد للمستند لا مستمع لكل بطاقة في كل رسم */
let menusWired = false;
function closeMenusOnOutsideClick() {
  if (menusWired) return;
  menusWired = true;
  document.addEventListener('click', (e) => {
    document.querySelectorAll('.pf-menu-pop:not([hidden])').forEach(pop => {
      if (pop.closest('.pf-menu')?.contains(e.target)) return;
      pop.hidden = true;
      pop.closest('.pf-menu')?.querySelector('.pf-menu-btn')?.setAttribute('aria-expanded', 'false');
    });
  });
}

function renderConceptCard(concept, store, router, canWrite = false, rerender = () => {}) {
  const card = document.createElement('div');
  card.className = 'concept-card';
  card.dataset.conceptId = concept.id;

  const counts = countsForConcept(store, concept.id);
  card.innerHTML = `
    <div class="cc-head">
      <div class="cc-name">${escapeText(concept.name)}</div>
      ${linkBadgeHtml(store, concept)}
      ${canWrite ? conceptGearHtml(concept, store) : ''}
    </div>
    <div class="cc-stats">
      <span><b>${counts.formations}</b> تشكيل</span>
      <span><b>${counts.products}</b> منتج</span>
      <span><b>${counts.initiatives}</b> مبادرة</span>
      <span><b>${counts.projects}</b> مشروع</span>
    </div>
  `;

  wireDraggable(card, { type:'concept', id: String(concept.id) });

  /* v6.48: ⚙ المفهوم (فتح، تعديل، نقل، إعادة تشكيل، أرشفة، حذف) */
  wireGears(card, (a) => a === 'edit' ? openEditConceptModal(store, router, concept) : runConceptAction(a, store, router, concept, rerender));
  card.addEventListener('click', (e) => {
    if (e.target.closest('.gear')) return;
    router.navigate('concept', { id: concept.id });   /* v6.41: صفحة المفهوم مباشرة */
  });
  return card;
}

export function renderAuditList(root, log) {
  root.innerHTML = '';
  if (!log.length) {
    root.innerHTML = '<div style="font-size:11px;color:var(--ink-4);padding:8px 0">لا توجد تغييرات بعد</div>';
    return;
  }
  log.slice(0, 12).forEach(e => {
    const row = document.createElement('div');
    row.className = 'change-row';
    const iconClass = e.action?.includes('create') ? 'add'
                   : e.action?.includes('remove') ? 'del'
                   : e.action?.includes('portfolio') ? 'move'
                   : 'edit';
    const iconSym = iconClass === 'add' ? '+' : iconClass === 'del' ? '−' : iconClass === 'move' ? '↗' : '✎';
    row.innerHTML = `
      <span class="icon ${iconClass}">${iconSym}</span>
      <span class="summary">${escapeText(e.summary_ar || e.action || '—')}</span>
      <span class="ago">${timeAgo(e.created_at)}</span>
    `;
    root.appendChild(row);
  });
}

/* ─── Helpers ─── */
function kpiCard(label, value) {
  return `<div class="kpi"><div class="kpi-label">${escapeText(label)}</div><div class="kpi-value">${escapeText(value)}</div></div>`;
}
function computeStats(s, store, portfolios = []) {
  const projects = (s.projects || []).filter(p => p.is_active !== false);
  /* v6.58 (L-02/L-13): أعمال المحافظ كلها كما تعدّها الشجرة، عبر progressOf الموحّدة، مع التغطية */
  const works = portfolios.flatMap(pf => portfolioWorks(store, pf.id));
  const roll = rollupProgress(works, storeCtx(store));
  return {
    concepts: (s.concepts||[]).filter(x => x.is_active !== false).length,
    products: (s.products||[]).filter(x => x.is_active !== false).length,
    initiatives: (s.initiatives||[]).filter(x => x.is_active !== false).length,
    projects: projects.length,
    avgProgress: pctText(roll), pct: roll.pct, coverage: roll.coverage
  };
}

/* ─── Add concept modal ─── */
function openAddConceptModal(store, router, pf, root) {
  const isUncat = pf.id === 'uncat';
  openForm({
    title: isUncat ? 'مفهوم جديد (غير مصنف)' : `مفهوم جديد في «${pf.name_ar}»`,
    fields: [
      { name:'name', label:'اسم المفهوم', required:true, placeholder:'مثل: «بناء الأهلية»' },
      { name:'description', label:'الوصف (اختياري)', type:'textarea' }
    ],
    confirm: async (data) => {
      if (!data.name) return false;
      try {
        const row = await store.actCreate('concepts', {
          id: uid('cn'),
          name: data.name,
          description: data.description || null,
          portfolio_id: isUncat ? null : pf.id,
          is_active: true,
          sort_order: (store.state.concepts || []).length
        });
        await store.logAudit({
          action:'concept_create', entity_type:'concept', entity_id:String(row.id),
          summary_ar:`إنشاء مفهوم «${data.name}»`
        });
        toastSuccess(`أُنشئ «${data.name}»`);
        renderPortfolios(root, store, router);
      } catch (e) { toastError('فشل الإنشاء: ' + e.message); }
    }
  });
}

