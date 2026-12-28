/**
 * components/quick-create.js (v6.34، أُعيد ترتيبه: العمل أولاً)
 * «＋ جديد»: مبادرة أو مشروع بطاقتان رئيسيتان، ثم «أو أضف وسماً: الخط · البراند».
 *   الخط (المفهوم) والبراند (المنتج) وسوم اختيارية للتصنيف والفرز والربط، لا مستويات إلزامية.
 *   متى طُبّق ترحيل v6_56 يُنشأ العمل بمحفظة وخط وبراند اختياريين في الوضعين (createFlatWork)،
 *   وقبله يُعرض النموذج القديم مع شرح اختيار الأب بلغة بسيطة.
 *   بعد الحفظ تُفتح صفحة العنصر الجديد مباشرة.
 */

import { nameText as nm } from '../terms.js';   /* اسم المجلس للعرض */
import { CREATE_LEVELS, parentOptions } from '../item-model.js';
import { productLabel } from '../hierarchy-model.js';
import { PRIMARY_CHOICES, TAG_CHOICES, TAGS_NOTE, useWorkForm, formTitle, workPrefill } from '../quick-create-model.js';
import { icon } from '../icons.js';
import { workFields, readWork } from './work-fields.js';
import { openForm } from './modal.js';
import { toastSuccess, toastError } from './toast.js';
import { offerUndo } from './undo.js';   /* P1b */
import { uid } from '../models.js';
import { escapeText as esc } from '../utils.js';
import { ownerField, ownerPatch } from '../responsible.js';

import { LINK_ROLES, parseTargetKey, linksOn } from '../links-model.js';   /* S-2 */
import { addLink } from '../links-actions.js';
import { nextOrder } from '../order-model.js';   /* v6.65 */
import { effectiveParams, hashRoute } from '../scope.js';
import { resolveLevel, OUTSIDE_VIEWS, WORK_VIEWS } from '../level-model.js';
import { portfoliosUnder, councilAccess, addPrefill, homePrefill, brandFitsPortfolio } from '../badges-model.js';   /* V3 */
import { mountTagInput } from './tag-input.js';   /* C3 */
import { tagStats, cleanTags, tagsOn } from '../tags-model.js';
import { pageContext, whereLine, levelPrefill } from '../quick-create-model.js';
import { openNewEntity } from './new-entity.js';   /* C3: «🏛 كيان جديد» */
import { isOwnerHere } from './graduation-wizard.js';
import { errorArDetail } from '../error-ar.js';
import { guardEdit } from './edit-guard.js';
import { writeIn, writeRow } from '../queue-actions.js';

/* V3: صلاحية الإضافة في مجلس المحفظة (لا المجلس الحالي): 'write' | 'propose' | null */
const accessCtx = (store) => ({ auth: store.auth, flatAvailable: !!store.flatAvailable,
  localCanWrite: store.adapter?.localCanWriteCouncil ? (c) => store.adapter.localCanWriteCouncil(c) : null });
const pfCouncil = (store, p) => (p?.council_id != null ? String(p.council_id) : String(store.councilId ?? ''));
export const pfAccess = (store, p) => councilAccess(accessCtx(store), pfCouncil(store, p));
/* هل يستطيع إضافة عمل في أي محفظة حية؟ */
function anyWorkAccess(store) {
  const pfs = (store.full?.portfolios || store.state?.portfolios || []).filter(p => !p.deleted_at && p.is_active !== false);
  return pfs.some(p => pfAccess(store, p));
}
const TABLE = { concept: 'concepts', product: 'products', initiative: 'initiatives', project: 'projects' };
const AR = { initiative: 'مبادرة', project: 'مشروع', product: 'منتج' };
const LABEL = { concept: 'خط', product: 'براند', initiative: 'مبادرة', project: 'مشروع' };

/**
 * opts: { level?, parentId?, conceptId?, lineId? }
 *   level بلا قيمة ← تُعرض خطوة الاختيار
 *   parentId: الأب مختار مسبقاً (محفظة أو خط أو براند/منتج)
 *   conceptId: للأعمال، الخط المقترح
 *   levels: المستويات المتاحة في خطوة الاختيار (الواحد يفتح نموذجه مباشرة)
 *   onCreated(row, level): بعد حفظ ناجح وحده، قبل فتح صفحته · onUndone(): بعد «تراجع» عنه
 */
export function openQuickCreate(store, router, opts = {}) {
  /* المقترِح يضيف مبادرة أو مشروعاً عبر نموذج العمل (createFlatWork يرسله اقتراحاً للمالك)؛
     الوسوم والنموذج القديم للمحررين وحدهم */
  /* V3: الوسوم والنموذج القديم بصلاحية المجلس الحالي؛ نموذج العمل بصلاحية مجلس المحفظة المختارة */
  const proposeOnly = !store.canWrite || store.isProposer;
  const worksOk = store.flatAvailable ? anyWorkAccess(store) : !proposeOnly;
  if (proposeOnly && !worksOk) { toastError('الإضافة للمحررين'); return; }
  if (proposeOnly && opts.level && !useWorkForm(store, opts.level)) { toastError('إضافة الوسوم للمحررين'); return; }
  /* C3: من صفحة مفهوم أو منتج أو عمل أو محفظة يُعبّأ «تحت ماذا؟» منها (ما لم يمرّر المستدعي أباً) */
  { const pc = pageContext(hashRoute());
    if (pc?.fromProductId && !opts.fromProductId) opts = { ...opts, fromProductId: pc.fromProductId };
    /* سياق الصفحة يُحفظ ويُترجَم بحسب المستوى المختار (levelPrefill) */
    if (pc && !opts.parentId && !opts.conceptId && !opts.lineId && !opts.prefill) opts = { ...opts, pageCtx: pc }; }
  if (opts.level && opts.pageCtx) { const { pageCtx, ...rest } = opts; opts = { ...rest, ...levelPrefill(store.full || store.state || {}, pageCtx, opts.level) }; }
  if (!opts.level && opts.levels?.length === 1) return openQuickCreate(store, router, { ...opts, level: opts.levels[0] });
  if (!opts.level) return chooseLevel(store, router, { ...opts, proposeOnly });
  if (useWorkForm(store, opts.level)) {
    if (opts.prefill || !store.full) return flatForm(store, router, opts);
    const { view, params } = hashRoute();
    const eff = effectiveParams(params);
    const level = resolveLevel(view, eff, store.full);
    const ctx = accessCtx(store);
    /* R6: على «كل المحافظ» مجلس الصفحة وسم السياق xc (مجلس واحد يُعبّأ كما كان f_c) */
    const effC = view === 'board' && params.xc ? { ...eff, f_c: params.xc } : view === 'council' && params.id ? { ...eff, f_c: params.id, f_pf: '' } : eff;   /* T4: صفحة المجلس تعبّئ مجلسها */
    const acc = { canAdd: cid => !!councilAccess(ctx, cid) };
    /* P1b: على صفحة عمل أو مفهوم أو محفظة: من موطن الصفحة وحده، ومستوى المستخدم لا يدخل */
    const prefill = WORK_VIEWS.has(view) ? homePrefill(store.full, view, params, acc)
      : addPrefill(store.full, level, OUTSIDE_VIEWS.has(view) ? {} : effC, acc);
    return flatForm(store, router, { ...opts, prefill });
  }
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
  /* levels (من صف الشجرة): ما يصح تحت ذلك الصف وحده */
  const fits = (l) => !opts.levels || opts.levels.includes(l.key), main = PRIMARY_CHOICES.filter(fits);
  const tags = opts.proposeOnly ? [] : TAG_CHOICES.filter(t => fits(t) && (!store.flat || t.key === 'concept'));
  const opener = document.activeElement;
  /* C3: «🏛 كيان جديد» للمالك وحده متى فُعّلت الكيانات */
  const entityOk = !opts.levels && !opts.proposeOnly && !!store.orgsEnabled && isOwnerHere(store);
  m.innerHTML = `
    <div class="modal-head"><h3 id="qc-t">＋ إضافة: ما هو؟</h3><button class="btn ghost" data-x aria-label="إغلاق">✕</button></div>
    <div class="modal-body">
      <p class="qc-lead">ماذا تضيف؟</p>
      <div class="qc-grid">${main.map(l => `
        <button type="button" class="qc-card" data-level="${l.key}">
          <span class="qc-ic" aria-hidden="true">${icon(l.icon)}</span>
          <b>${l.ar}</b><small>${esc(l.hint)}</small>
        </button>`).join('')}</div>
      ${entityOk ? `<p class="qc-lead">أو</p><div class="qc-grid"><button type="button" class="qc-card" data-new-entity>
          <span class="qc-ic" aria-hidden="true">🏛</span><b>كيان جديد</b><small>بقالب قياسي: 3 مجالس و3 محافظ</small></button></div>` : ''}
      ${tags.length ? `<div class="qc-tags" role="group" aria-labelledby="qc-tags-l">
        <span id="qc-tags-l">أو أضف ${TAGS_NOTE}:</span>
        ${tags.map((t, i) => `${i ? '<span aria-hidden="true">·</span>' : ''}<button type="button" class="qc-tag" data-level="${t.key}" title="${esc(t.hint)}" aria-label="${esc(`${t.ar}: ${t.hint}`)}">${t.ar}</button>`).join('')}
      </div>` : ''}
    </div>`;
  const close = (restore = true) => {
    bd.remove(); m.remove(); document.removeEventListener('keydown', onKey);
    if (restore && opener?.isConnected) opener.focus?.();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Tab') return;
    /* حبس التركيز داخل الحوار */
    const f = [...m.querySelectorAll('button:not([disabled])')];
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (!m.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener('keydown', onKey);
  bd.addEventListener('click', () => close());
  m.querySelector('[data-x]').addEventListener('click', () => close());
  m.addEventListener('click', (e) => {
    if (e.target.closest('[data-new-entity]')) { close(false); openNewEntity(store, router, { fromProductId: opts.fromProductId || '' }); return; }
    const c = e.target.closest('[data-level]');
    if (!c) return;
    close(false);
    openQuickCreate(store, router, { ...opts, level: c.dataset.level });
  });
  document.body.append(bd, m);
  guardEdit(m, { close });
  m.querySelector('[data-level]').focus();
}

/* P1b (task-08): «متعاقد» يستلزم عميلاً، فلا يكون افتراضياً: المشروع يبدأ «لم يُحدَّد» والنوع يبقى كما اختير */
const defaultStatus = (level) => (level === 'project' ? '' : 'prospect');

/* ما أنشأه الحفظ نفسه مع العمل (براند، عميل، خط المحفظة العام): هل يشير إليه سجل حي الآن؟ العمل المحذوف للتو لا يُحسب،
   وما وُسم به أو نُسب إليه بين الإضافة والتراجع (عمل، فرد، مهمة، تشكيل…) يُبقيه. أي عمود *_id في أي جدول */
export const inUse = (full, id) => Object.entries(full || {}).some(([t, rows]) => t !== 'audit_log' && Array.isArray(rows)
  && rows.some(r => r && !r.deleted_at && r.is_active !== false && Object.keys(r).some(k => k.endsWith('_id') && String(r[k] ?? '') === String(id))));

/* P1b: «تراجع» بعد الإضافة: حذف ناعم إلى «المحذوفات» (يُستعاد منها)، ثم العودة إلى حيث كان المستخدم.
   extras: ما أنشأه الحفظ نفسه [{ table, row }] (براند جديد، عميل جديد، خط المحفظة العام) فيُزال معها إن لم يستعمله شيء آخر حتى الآن؛
   والقائم الذي أُعيد استعماله لا يُمرَّر فلا يُمس.
   بلا سلة محذوفات أو لمقترِح: التنبيه وحده كما كان */
function offerUndoCreate(store, table, row, message, { extras = [], onUndone } = {}) {
  if (!store.trashEnabled || !writeRow(store, table, row.id) || store.isProposer) { toastSuccess(message); return; }
  const from = location.hash;
  offerUndo(message, async () => {
    await store.withBatch(async (s) => {   /* دفعة واحدة: تُستعاد معاً من المحذوفات */
      const enter = () => writeRow(s, table, row.id);   /* مجلس العمل نفسه، أياً كانت الصفحة الآن */
      enter(); await s.actRemove(table, row.id);
      for (const x of extras) if (x?.row && !inUse(store.full, x.row.id)) {
        /* الخط العام في المحذوفات يبقى محجوزاً بالفهرس الفريد (uq_wb_concepts_default_line)، فتُرفض أول إضافة أو نقل بعده: يُرفع علمه أولاً */
        if (x.row.is_default_line) { enter(); await s.actUpdate(x.table, x.row.id, { is_default_line: false }); }
        enter(); await s.actRemove(x.table, x.row.id);
      }
    });
    await store.logAudit({ action: 'undo_create', entity_type: table, entity_id: String(row.id), summary_ar: `تراجع عن إضافة «${row.name || ''}»` });
    if (new URLSearchParams(location.hash.split('?')[1] || '').get('id') === String(row.id)) location.hash = from || '#board';
    onUndone?.();
  });
}

/* ─── الخطوة 2 ─── */
function createForm(store, router, { level, parentId = '', conceptId = '', onCreated, onUndone }) {
  const L = CREATE_LEVELS.find(l => l.key === level);
  const state = store.state;
  const parents = parentOptions(state, level), opened = store.councilId;
  const enter = () => writeIn(store, opened);   /* المجلس الذي فُتح النموذج فيه: إعادة رسم الصفحة قد تغيّره */
  if (!parents.length && level !== 'concept') {
    /* قبل ترحيل v6_56 يحتاج الحفظ هذا الوسم تقنياً؛ لا نقفز بالمستخدم إلى إنشائه */
    toastError(level === 'product'
      ? 'لا يوجد خط بعد؛ أضف خطاً أولاً ليُنسب إليه البراند'
      : 'لا يوجد براند بعد؛ أضف براندًا لتصنيف العمل (مطلوب في هذا الإصدار حتى يُطبَّق ترحيل v6_56)');
    return;
  }
  const concepts = new Map((state.concepts || []).map(c => [String(c.id), c]));
  /* C3: معرّف ليس خياراً صالحاً في الحقل يُتجاهل */
  if (parentId && !parents.some(o => String(o.value) === String(parentId))) parentId = '';

  const fields = [];
  if (level === 'product') {
    fields.push({ name: '_parent', label: 'الخط', type: 'select', required: true, value: parentId,
      options: [{ value: '', label: 'اختر الخط…' }, ...parents],
      help: 'البراند وسم يربط الأعمال التي تحمل الاسم نفسه، ويُنسب إلى خط.' });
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
    const wf = workFields(store, conceptId, { parent_item_id: parentId, client_status: defaultStatus(level) });
    if (!wf.length) {   /* قبل ترحيل v6.29: المنتج وحده */
      fields.push({ name: '_product', label: 'البراند (المنتج)', type: 'select', required: true, value: parentId,
        options: [{ value: '', label: 'اختر البراند…' }, ...parents],
        help: 'البراند يحدد محفظة العمل وخطه في هذا الإصدار.' });
    }
    fields.push(...wf.map(f => f.name === '_product'
      ? { ...f, label: 'البراند (المنتج)', required: true, options: [{ value: '', label: 'اختر البراند…' }, ...f.options.filter(o => o.value !== '')], help: 'البراند يحدد محفظة العمل وخطه في هذا الإصدار.' }
      : f));
  }
  fields.push(ownerField(store.full));
  fields.push({ name: 'description', label: 'الوصف (اختياري)', type: 'textarea' });

  openForm({
    title: formTitle(level),
    confirmLabel: 'إضافة وفتح صفحته',
    fields,
    confirm: async (data) => {
      const name = String(data.name || '').trim();
      if (!name) return false;
      try {
        let row, href, newBrand = null, newClient = null;
        if (level === 'concept') {
          enter();
          row = await store.actCreate('concepts', { id: uid('cn'), name, description: data.description || null,
            portfolio_id: data._parent || null, is_active: true, sort_order: nextOrder((state.concepts || []).filter(c => String(c.portfolio_id) === String(data._parent || ''))) });
          href = ['concept', { id: row?.id }];
        } else if (level === 'product') {
          if (!data._parent) { toastError('اختر الخط'); return false; }
          const c = concepts.get(String(data._parent));
          enter();
          row = await store.actCreate('products', { id: uid('itm'), name: productLabel(c?.name, name),   /* «المفهوم · الفئة» دون تكرار اسم المفهوم */
            parent_id: data._parent, entity_type: 'منتج', ...ownerPatch(store.full, data.owner), description: data.description || null, is_active: true });
          const had = new Set((store.full?.brands || []).map(b => String(b.id)));
          const b = row ? await store.ensureProductBrand?.(row) : null;   /* «براند جديد» يصير برانداً فعلاً */
          if (b && !had.has(String(b.id))) newBrand = b;
          href = ['item', { id: row?.id }];
        } else {
          if (!data._product) { toastError('اختر البراند'); return false; }
          enter();   /* العميل الجديد يُكتب كذلك */
          const work = await readWork(store, data, level);
          if (!work) return false;
          newClient = work.newClient;
          const prod = (state.products || []).find(p => String(p.id) === String(data._product));
          enter();
          row = await store.actCreate(TABLE[work.kind], { id: uid('itm'), name, parent_id: prod?.parent_id || null,
            entity_type: AR[work.kind], ...ownerPatch(store.full, data.owner), description: data.description || null, is_active: true, ...work.patch });
          href = ['item', { id: row?.id }];
        }
        if (!row) return;   /* اقتراح أُرسل للمالك */
        await store.logAudit({ action: `${level}_create`, entity_type: level, entity_id: String(row.id),
          summary_ar: `إضافة ${LABEL[level]}: «${name}»` });
        offerUndoCreate(store, level === 'concept' ? 'concepts' : level === 'product' ? 'products' : TABLE[row.entity_type === AR.project ? 'project' : 'initiative'], row, `تمت إضافة ${LABEL[level]}: ${name}`, { onUndone, extras: [{ table: 'brands', row: newBrand }, { table: 'entities', row: newClient }] });
        onCreated?.(row, level);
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
function flatForm(store, router, { level, parentId = '', lineId = '', conceptId = '', prefill = null, onCreated, onUndone }) {
  const L = CREATE_LEVELS.find(l => l.key === level);
  const state = store.state;
  /* V3: «تحت ماذا؟» بالكيان ثم المجلس ثم المحفظة من كل المنصة (لا المجلس الحالي وحده)، معبّأة من المستوى */
  const lifeOk = (tb, r) => { try { return store.life ? store.life.isLive(tb, r) : !r.deleted_at; } catch { return !r.deleted_at; } };
  const orgMode = !!(store.orgsEnabled && store.full && (store.orgs || []).length);
  const src = orgMode ? store.full : state;
  const pfsAll = (src.portfolios || []).filter(p => p.is_active !== false && (!orgMode || lifeOk('portfolios', p)));
  /* V3: لا تُعرض إلا محافظ يكتب فيها المستخدم أو يقترح (بحسب مجلس كل محفظة) */
  const pfsAny = pfsAll;
  const pfsW = pfsAll.filter(p => pfAccess(store, p));
  const councilsLive = orgMode ? (store.councils || []).filter(c => !c._virtual && pfsW.some(p => String(p.council_id) === String(c.id))) : [];
  const orgsLive = orgMode ? (store.orgs || []).filter(o => councilsLive.some(c => String(c.org_id) === String(o.id))) : [];
  const pfs = pfsW;
  if (!pfsAny.length) { toastError('أضف محفظة أولاً'); return; }
  if (!pfs.length) { toastError('لا محفظة تملك الإضافة فيها'); return; }
  const lines = (src.concepts || []).filter(c => c.is_active !== false && !c.is_default_line && (!orgMode || lifeOk('concepts', c)))   /* v6.64: المؤرشف خارج الإسقاط */;
  /* v6.56: الخطوط تُصفّى بالمحفظة المختارة (وما لا محفظة له يصلح لكل محفظة)، وتُحدَّث عند تغيير المحفظة */
  const linesOf = (pf) => lines.filter(c => !pf || c.portfolio_id == null || String(c.portfolio_id) === String(pf));
  const lineOptions = (pf) => [{ value: '', label: '— بلا خط —' }, ...linesOf(pf).map(c => ({ value: c.id, label: c.name }))];
  const brands = store.brandsEnabled ? store.brands : [];
  const wf = workFields(store, '', { client_status: defaultStatus(level) }).filter(f => f.name !== '_product');
  /* V3: الأب الصريح (خط/منتج/مبادرة/مشروع) من كل البيانات، ومحفظته تغلب تعبئة المستوى وفلتر الصفحة */
  const F = store.full || state;
  const pre = workPrefill({ ...state, portfolios: pfsAny, concepts: F.concepts || state.concepts, products: F.products || state.products,
    initiatives: F.initiatives || state.initiatives, projects: F.projects || state.projects }, { parentId, conceptId, lineId, level, flat: store.flat });
  const P0 = prefill || {};
  /* الأب الصريح ذو المحفظة يغلب: لا يُستعمل كيان المستوى ولا مجلسه ولا محفظته */
  const P = pre.portfolioId ? { brandId: brandFitsPortfolio(store.full, P0.brandId, pre.portfolioId) ? P0.brandId : '' } : P0;
  const okPf = (id) => pfs.some(p => String(p.id) === String(id));
  const pfPick = (pre.portfolioId && okPf(pre.portfolioId) ? pre.portfolioId : '') || (pfs.some(p => String(p.id) === String(P.portfolioId)) ? String(P.portfolioId) : '');
  const pfRow = pfs.find(p => String(p.id) === pfPick);
  const cPick = pfRow ? String(pfRow.council_id) : (councilsLive.some(c => String(c.id) === String(P.councilId)) ? String(P.councilId) : '');
  const cRow = councilsLive.find(c => String(c.id) === cPick);
  const oPick = cRow?.org_id ? String(cRow.org_id) : (orgsLive.some(o => String(o.id) === String(P.orgId)) ? String(P.orgId) : '');
  const under = (o, c) => orgMode ? portfoliosUnder(store.full, pfs, { orgId: o, councilId: c }) : pfs;
  const pfChoices = under(oPick, cPick);
  const pf0 = pfPick || (pfChoices.length === 1 && !P.askPf ? pfChoices[0].id : '');
  const councilOptions = (o) => [{ value: '', label: o ? '— كل مجالس الكيان —' : '— كل المجالس —' }, ...councilsLive.filter(c => !o || String(c.org_id) === String(o)).map(c => ({ value: c.id, label: nm(c.name_ar) }))];
  const pfOptions = (o, c) => [{ value: '', label: 'اختر المحفظة…' }, ...under(o, c).map(p => ({ value: p.id, label: p.name_ar }))];
  const fields = [
    ...(orgMode ? [
      { name: '_org', label: 'تحت ماذا؟ الكيان', type: 'select', value: oPick,
        options: [{ value: '', label: '— كل الكيانات —' }, ...orgsLive.map(o => ({ value: o.id, label: o.name_ar }))],
        help: 'معبّأ من الصفحة أو المستوى الحالي، ويمكنك تغييره.' },
      { name: '_council', label: 'المجلس', type: 'select', value: cPick, options: councilOptions(oPick) }] : []),
    { name: '_pf', label: 'المحفظة', type: 'select', required: true, value: pf0,
      options: pfOptions(oPick, cPick) },
    { name: 'name', label: `اسم ${L.ar}`, required: true, placeholder: 'مثل: أيتام كوسوفو' },
    { name: '_line', label: 'الخط (اختياري)', type: 'select', value: pre.lineId, options: lineOptions(pf0),
      help: 'وسم للتجميع والفرز. بلا خط يُضاف العمل إلى خط المحفظة العام.' },
    ...(brands.length ? [{ name: '_brand', label: 'البراند (اختياري)', type: 'select', value: brands.some(b => String(b.id) === (pre.brandId || String(P.brandId || ''))) ? (pre.brandId || String(P.brandId || '')) : '',
      options: [{ value: '', label: '— بلا براند —' }, ...brands.map(b => ({ value: b.id, label: b.name }))] }] : []),
    ...wf,
    ownerField(store.full),
    { name: 'description', label: 'الوصف (اختياري)', type: 'textarea' },
    /* S-2: الخطوة الثالثة «هل يخدم مكاناً آخر؟» (رابط واحد هنا، والمزيد من صفحته) */
    ...(linksOn(store) && !store.isProposer ? [
      { name: '_link_to', label: 'هل يخدم مكاناً آخر؟ (اختياري)', type: 'select', value: '',
        help: 'يبقى موطنه المحفظة أعلاه، ويظهر في المكان المرتبط بشارة 🔗 دون تكرار ولا مضاعفة للمالية.',
        options: [{ value: '', label: '— لا —' },
          ...(store.full?.councils || []).filter(c => !c.deleted_at && c.is_active !== false).map(c => ({ value: 'council:' + c.id, label: '🏛 ' + nm(c.name_ar) })),
          ...(store.full?.portfolios || []).filter(p => !p.deleted_at && p.is_active !== false).map(p => ({ value: 'portfolio:' + p.id, label: '📁 ' + p.name_ar }))] },
      { name: '_link_role', label: 'دوره هناك', type: 'select', value: 'serves',
        options: Object.entries(LINK_ROLES).map(([k, r]) => ({ value: k, label: `${r.icon} ${r.ar}` })) }] : [])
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
        /* V3: بوابة المقترح بمجلس المحفظة المختارة: يُضبط المجلس الحالي عليه قبل كل كتابة (يُعاد عند الفشل)، والعميل الجديد أولها */
        const pickedPf = pfs.find(p => String(p.id) === String(data._pf));
        if (!pickedPf || !pfAccess(store, pickedPf)) { toastError('لا تملك الإضافة في هذه المحفظة'); return false; }
        const prevCouncil = store.councilId;
        const targetCouncil = pickedPf.council_id != null ? String(pickedPf.council_id) : null;
        const enter = () => { if (targetCouncil && String(store.councilId) !== targetCouncil) store.setCouncil?.(targetCouncil); };
        const restore = () => { if (String(store.councilId) !== String(prevCouncil)) store.setCouncil?.(prevCouncil); };
        let row, work;
        const had = new Set((store.full?.concepts || []).map(c => String(c.id)));   /* خط المحفظة العام يُنشأ عند الحاجة: جديد هذا الحفظ أم قائم؟ */
        try {
          if (!store.canWrite) enter();   /* العميل سجل عام: يُكتب من المجلس الحالي إن كان يكتب فيه */
          work = await readWork(store, data, level);
          if (!work) { restore(); return false; }
          enter();
          row = await store.createFlatWork(work.kind, { portfolioId: data._pf, lineId: data._line || null, brandId: data._brand || null, parentItemId: pre.parentItemId || null,
          name, ...ownerPatch(store.full, data.owner), description: data.description || null, ...work.patch,
          ...(tagsOn(store) && cleanTags(String(data._tags || '').split(',')).length ? { tags: cleanTags(String(data._tags || '').split(',')) } : {}) });
        } catch (e) { restore(); throw e; }
        if (!row) { restore(); return; }   /* اقتراح أُرسل للمالك */
        await store.logAudit({ action: `${level}_create`, entity_type: level, entity_id: String(row.id),
          summary_ar: `إضافة ${L.ar}: «${name}»` });
        const tgt = parseTargetKey(data._link_to);
        if (tgt) await addLink(store, row, tgt.kind, tgt.id, data._link_role || 'serves');
        offerUndoCreate(store, work.kind === 'project' ? 'projects' : 'initiatives', row, `تمت إضافة ${L.ar}: ${name}`, { onUndone, extras: [
          { table: 'entities', row: work.newClient },
          { table: 'concepts', row: (store.full?.concepts || []).find(c => c.is_default_line && String(c.id) === String(row.parent_id) && !had.has(String(c.id))) }] });
        onCreated?.(row, level);
        router.navigate('item', { id: row.id });
      } catch (e) {
        if (e?.message === 'PROPOSAL_SUBMITTED') return;
        toastError(errorArDetail(e, 'تعذّرت الإضافة', { owner: isOwnerHere(store) }));
        return false;
      }
    }
  });
  /* v6.56: تحديث خيارات الخط عند تغيير المحفظة، مع إبقاء الخط المختار إن بقي صالحاً */
  const pfSel = document.querySelector('#modal-body select[data-name="_pf"]');
  const lineSel = document.querySelector('#modal-body select[data-name="_line"]');
  /* C3: سطر «📍 سيُضاف إلى: …» يتبع الاختيار، والوسوم الحرة بإكمال تلقائي */
  const mbody = document.querySelector('#modal-body');
  if (mbody) {
    const where = document.createElement('p');
    where.className = 'qc-where'; where.dataset.qcWhere = ''; where.setAttribute('aria-live', 'polite');
    mbody.prepend(where);
    const nameOf = (arr, id, k = 'name') => (arr || []).find(x => String(x.id) === String(id))?.[k] || '';
    const parentName = pre.parentItemId ? nameOf([...(F.products || []), ...(F.initiatives || []), ...(F.projects || [])], pre.parentItemId) : '';
    const syncWhere = () => { where.textContent = whereLine({ parent: parentName, line: nameOf(lines, lineSel?.value), portfolio: nameOf(pfsAll, pfSel?.value, 'name_ar') }); };
    syncWhere();
    pfSel?.addEventListener('change', () => setTimeout(syncWhere));
    lineSel?.addEventListener('change', syncWhere);
    if (tagsOn(store)) {
      const wrap = document.createElement('div');
      wrap.className = 'field'; wrap.dataset.qcTags = '';
      wrap.innerHTML = '<label>وسوم حرة (اختياري)</label><div data-tagin-host></div><div class="field-help">تصنيف حر بجانب الخط والبراند؛ يُقترح من الوسوم المستعملة.</div>';
      const ownerF = mbody.querySelector('[data-name="owner"]')?.closest('.field');
      if (ownerF) ownerF.before(wrap); else mbody.append(wrap);
      mountTagInput(wrap.querySelector('[data-tagin-host]'), { name: '_tags', stats: tagStats(store.full || {}) });
    }
  }
  /* V3: الكيان يحصر المجالس، والمجلس يحصر المحافظ، مع إبقاء المختار إن بقي صالحاً */
  const orgSel = document.querySelector('#modal-body select[data-name="_org"]');
  const cSel = document.querySelector('#modal-body select[data-name="_council"]');
  const fill = (sel, opts) => {
    if (!sel) return;
    const keep = sel.value;
    sel.replaceChildren(...opts.map(o => { const op = document.createElement('option'); op.value = o.value; op.textContent = o.label; return op; }));
    sel.value = opts.some(o => String(o.value) === String(keep)) ? keep : '';
  };
  const refreshPf = () => {
    const before = pfSel?.value;
    fill(pfSel, pfOptions(orgSel?.value || '', cSel?.value || ''));
    if (pfSel && !pfSel.value) { const ch = under(orgSel?.value || '', cSel?.value || ''); if (ch.length === 1) pfSel.value = ch[0].id; }
    if (pfSel && pfSel.value !== before) pfSel.dispatchEvent(new Event('change'));
  };
  orgSel?.addEventListener('change', () => { fill(cSel, councilOptions(orgSel.value)); refreshPf(); });
  cSel?.addEventListener('change', refreshPf);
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
