/**
 * components/concept-actions.js (v6.41)
 * إدارة المفهوم من مكان واحد: نقله إلى محفظة أخرى، وإعادة تشكيله (نقل محتواه أو بعضه إلى مفهوم آخر)،
 * وأرشفته واستعادته، وحذفه بتحذير يعرض ما فيه ويقترح الأرشفة أو النقل قبل الحذف.
 */

import { openForm, confirm as confirmDialog } from './modal.js';
import { toastSuccess, toastError, toastInfo } from './toast.js';
import { offerUndoDelete } from './undo.js';
import { conceptContents, conceptSummary, reshapePlan } from '../concept-model.js';
import { escapeText as esc } from '../utils.js';
import { gearHtml } from './gear.js';

const UNCAT = 'uncat';
const pfName = (store, id) => (store.state.portfolios || []).find(p => String(p.id) === String(id))?.name_ar || 'غير مصنف';
const contentsOf = (store, concept) => conceptContents(store.full, concept.id);
const fail = (what) => (e) => { if (e?.code !== 'PROPOSAL_SUBMITTED') toastError(`فشل ${what}: ` + (e?.message || e)); };

/* قائمة العناصر في نافذة التحذير */
function listHtml(c) {
  const icon = { product: '📦', initiative: '🚀', project: '🏗' };
  const rows = c.items.slice(0, 10).map(i => `<li>${icon[i._kind]} ${esc(i.name)}</li>`).join('')
    + (c.items.length > 10 ? `<li class="more">و${c.items.length - 10} غيرها</li>` : '');
  return rows ? `<ul class="pf-del-list">${rows}</ul>` : '';
}

/* ─── نقل إلى محفظة ─── */
export function moveConcept(store, concept, done) {
  const pfs = (store.state.portfolios || []).filter(p => String(p.id) !== String(concept.portfolio_id))
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  const options = [...pfs.map(p => ({ value: p.id, label: p.name_ar })), ...(concept.portfolio_id ? [{ value: UNCAT, label: 'غير مصنف' }] : [])];
  if (!options.length) { toastInfo('لا محفظة أخرى في هذا المجلس لينقل إليها. أنشئ محفظة أولاً'); return; }
  const c = contentsOf(store, concept);
  openForm({
    title: `نقل «${concept.name}»`,
    intro: `<p class="ca-note">من «${esc(pfName(store, concept.portfolio_id))}». ينتقل معه محتواه كله: ${esc(conceptSummary(c))}.</p>`,
    fields: [{ name: 'pf', label: 'إلى المحفظة', type: 'select', value: options[0]?.value, options }],
    confirmLabel: 'انقل المفهوم',
    confirm: async (d) => {
      const to = d.pf === UNCAT ? null : d.pf;
      try {
        const patch = to == null && store.councilsEnabled ? { portfolio_id: null, council_id: concept.council_id || store.councilId } : { portfolio_id: to };
        await store.actUpdate('concepts', concept.id, patch, `نقل «${concept.name}» إلى ${pfName(store, to)}`);
        await store.logAudit({ action: 'concept_portfolio_change', entity_type: 'concept', entity_id: String(concept.id),
          before_data: { portfolio_id: concept.portfolio_id || null }, after_data: { portfolio_id: to },
          summary_ar: `«${concept.name}» → ${pfName(store, to)}` });
        toastSuccess(`نُقل «${concept.name}» إلى ${pfName(store, to)}`);
        done?.();
      } catch (e) { fail('النقل')(e); }
    }
  });
}

/* ─── إعادة التشكيل: نقل المحتوى (كله أو بعضه) إلى مفهوم آخر ─── */
export function reshapeConcept(store, concept, done) {
  const c = contentsOf(store, concept);
  if (!c.total && !c.formations.length) { toastInfo('المفهوم فارغ: لا شيء يُنقل منه'); return; }
  const targets = (store.state.concepts || []).filter(x => x.is_active !== false && String(x.id) !== String(concept.id))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
  if (!targets.length) { toastInfo('لا مفهوم آخر في هذا المجلس لينقل إليه'); return; }
  const icon = { product: '📦', initiative: '🚀', project: '🏗' };
  openForm({
    title: `إعادة تشكيل «${concept.name}»`,
    intro: `<p class="ca-note">انقل محتوى المفهوم أو بعضه إلى مفهوم آخر. المنتج ينتقل بأعماله، والعمل المنقول وحده يُفك عن منتجه.</p>`,
    fields: [
      { name: 'target', label: 'إلى المفهوم', type: 'select', value: targets[0].id,
        options: targets.map(t => ({ value: t.id, label: `${t.name} · ${pfName(store, t.portfolio_id)}` })) },
      { name: 'items', label: 'ما يُنقل', type: 'checks', value: c.items.map(i => String(i.id)),
        options: c.items.map(i => ({ value: String(i.id), label: `${icon[i._kind]} ${i.name}` })) },
      { name: 'after', label: 'ثم المفهوم الحالي', type: 'select', value: 'keep', options: [
        { value: 'keep', label: 'أبقِه كما هو' },
        ...(store.conceptArchiveEnabled && !concept.archived_at ? [{ value: 'archive', label: 'أرشِفه (إن فرغ)' }] : []),
        { value: 'delete', label: 'احذفه (إن فرغ)' } ] }
    ],
    confirmLabel: 'انقل',
    confirm: async (d) => {
      const all = d.items.length === c.items.length;   /* reshapePlan ينقل التشكيلات أيضاً إن انتقل كل شيء */
      if (!d.items.length && !c.formations.length) { toastError('اختر ما يُنقل'); return false; }
      const target = targets.find(t => String(t.id) === String(d.target));
      try {
        const steps = reshapePlan(store.full, concept.id, d.target, all ? null : d.items);
        for (const x of steps) await store.actUpdate(x.table, x.id, x.patch);
        await store.logAudit({ action: 'concept_reshape', entity_type: 'concept', entity_id: String(concept.id),
          after_data: { target: d.target, moved: steps.map(x => x.id) },
          summary_ar: `إعادة تشكيل «${concept.name}»: نقل ${steps.length} إلى «${target?.name}»` });
        const left = contentsOf(store, concept);
        if (d.after !== 'keep' && left.total) toastInfo('بقي في المفهوم محتوى، فأُبقي كما هو');
        else if (d.after === 'archive') await setArchived(store, concept, true);
        else if (d.after === 'delete') {
          await store.actRemove('concepts', concept.id);
          await store.logAudit({ action: 'concept_remove', entity_type: 'concept', entity_id: String(concept.id), summary_ar: `حذف مفهوم «${concept.name}» بعد نقل محتواه` });
        }
        toastSuccess(`نُقل ${steps.length} إلى «${target?.name}»`);
        done?.(d.after !== 'keep' && !left.total ? 'gone' : null);
      } catch (e) { fail('إعادة التشكيل')(e); }
    }
  });
}

/* ─── الأرشفة والاستعادة ─── */
async function setArchived(store, concept, on) {
  const user = store.auth?.user?.email || null;
  await store.actUpdate('concepts', concept.id, on ? { archived_at: new Date().toISOString(), archived_by: user } : { archived_at: null, archived_by: null },
    on ? `أرشفة «${concept.name}»` : `استعادة «${concept.name}» من الأرشيف`);
  await store.logAudit({ action: on ? 'concept_archive' : 'concept_unarchive', entity_type: 'concept', entity_id: String(concept.id),
    summary_ar: on ? `أرشفة مفهوم «${concept.name}»` : `استعادة مفهوم «${concept.name}» من الأرشيف` });
}
export function archiveConcept(store, concept, done) {
  if (!store.conceptArchiveEnabled) { toastInfo('الأرشفة تحتاج ترحيل v6_41_brands_archive.sql'); return; }
  const c = contentsOf(store, concept);
  confirmDialog({
    title: `أرشفة «${concept.name}»`,
    message: `يغيب المفهوم ومحتواه (${conceptSummary(c)}) عن الهيكل والمحافظ والخطة الشاملة، ويبقى كاملاً في «🗄 الأرشيف».\nتستعيده من هناك متى شئت.`,
    confirmLabel: '🗄 أرشِف',
    onConfirm: async () => {
      try { await setArchived(store, concept, true); toastSuccess(`أُرشف «${concept.name}». تجده في 🗄 الأرشيف`); done?.('gone'); }
      catch (e) { fail('الأرشفة')(e); }
    }
  });
}
export async function unarchiveConcept(store, concept, done) {
  try { await setArchived(store, concept, false); toastSuccess(`استُعيد «${concept.name}»`); done?.(); }
  catch (e) { fail('الاستعادة')(e); }
}

/* ─── الحذف: فوراً إن كان فارغاً، وإلا تحذير بما فيه وخيارات ─── */
export function deleteConceptSafely(store, concept, done) {
  const c = contentsOf(store, concept);
  /* دفعة واحدة: المفهوم وأعماله يُستعادان معاً من المحذوفات */
  const remove = (withItems) => store.withBatch(async () => {
    if (withItems) for (const i of c.items) await store.actRemove(i._tb, i.id);
    await store.actRemove('concepts', concept.id);
    await store.logAudit({ action: 'concept_remove', entity_type: 'concept', entity_id: String(concept.id),
      summary_ar: withItems ? `حذف مفهوم «${concept.name}» مع ${conceptSummary(c)}` : `حذف مفهوم «${concept.name}»` });
  });
  if (!c.total) {
    confirmDialog({
      title: `حذف «${concept.name}»`,
      message: `المفهوم فارغ: لا منتجات ولا أعمال فيه.${c.formations.length ? `\nتشكيلاته (${c.formations.length}) تُخفى معه.` : ''}\n${store.trashNote}`,
      confirmLabel: 'حذف المفهوم', danger: true,
      onConfirm: async () => { try { await remove(false); offerUndoDelete(store, 'concepts', concept.id, concept.name, () => done?.()); done?.('gone'); } catch (e) { fail('الحذف')(e); } }
    });
    return;
  }
  const targets = (store.state.concepts || []).filter(x => x.is_active !== false && String(x.id) !== String(concept.id))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
  const actions = [
    ...(store.conceptArchiveEnabled && !concept.archived_at ? [{ value: 'archive', label: '🗄 أرشِفه بدل الحذف (مستحسن، قابل للاستعادة)' }] : []),
    ...(targets.length ? [{ value: 'move', label: '⇄ انقل محتواه إلى مفهوم آخر ثم احذفه' }] : []),
    { value: 'all', label: '🗑 احذفه مع كل محتواه' }
  ];
  openForm({
    title: `حذف «${concept.name}»`,
    danger: true,
    intro: `<div class="pf-del-warn" role="alert"><b>⚠ المفهوم ليس فارغاً</b>
      <p>فيه ${esc(conceptSummary(c))}. اختر ما يحدث لمحتواه.</p>${listHtml(c)}
      ${store.trashEnabled ? `<p class="sm">ما يُحذف ${esc(store.trashNote.replace(/^ينتقل/, 'ينتقل كله'))}</p>` : ''}</div>`,
    fields: [
      { name: 'action', label: 'المحتوى', type: 'select', value: actions[0].value, options: actions },
      ...(targets.length ? [{ name: 'target', label: 'المفهوم الوجهة (عند النقل)', type: 'select', value: targets[0].id,
        options: targets.map(t => ({ value: t.id, label: `${t.name} · ${pfName(store, t.portfolio_id)}` })) }] : []),
      { name: 'confirm_name', label: `للتأكيد اكتب اسم المفهوم: ${concept.name}`, required: true, placeholder: concept.name }
    ],
    confirmLabel: 'تنفيذ',
    confirm: async (d) => {
      if (String(d.confirm_name || '').trim() !== String(concept.name).trim()) { toastError('الاسم لا يطابق اسم المفهوم'); return false; }
      try {
        if (d.action === 'archive') { await setArchived(store, concept, true); toastSuccess(`أُرشف «${concept.name}» بدل حذفه`); }
        else if (d.action === 'move') {
          for (const x of reshapePlan(store.full, concept.id, d.target)) await store.actUpdate(x.table, x.id, x.patch);
          await remove(false);
          toastSuccess(`نُقل المحتوى وحُذف «${concept.name}»`);
        } else { await remove(true); offerUndoDelete(store, 'concepts', concept.id, concept.name, () => done?.()); }
        done?.('gone');
      } catch (e) { fail('الحذف')(e); }
    }
  });
}

/* ─── v6.48: ⚙ المفهوم: كل أفعاله في قائمة واحدة، والحذف آخرها ─── */
export function conceptGearHtml(concept, store, { open = true, edit = true } = {}) {
  return gearHtml([
    open && { a: 'open', icon: '↗', label: 'فتح المفهوم' },
    edit && { a: 'edit', icon: '✎', label: 'تعديل الاسم والوصف' },
    { a: 'move', icon: '🗂', label: 'نقل إلى محفظة أخرى…' },
    { a: 'reshape', icon: '⇄', label: 'إعادة التشكيل…', hint: 'نقل محتواه أو بعضه إلى مفهوم آخر' },
    store?.conceptArchiveEnabled && !concept.archived_at && { a: 'archive', icon: '🗄', label: 'أرشفة' },
    { sep: true },
    { a: 'delete', icon: '🗑', label: 'حذف…', danger: true }
  ], concept.name, { id: concept.id, k: 'concept' });
}

/* ─── قائمة ⋯ لبطاقة المفهوم ─── */
export function conceptMenuHtml(label) {
  return `<div class="pf-menu ca-menu">
    <button class="btn-icon sm pf-menu-btn" type="button" aria-haspopup="true" aria-expanded="false" aria-label="خيارات ${esc(label)}">⋯</button>
    <div class="pf-menu-pop" hidden>
      <button type="button" data-ca="open">↗ فتح المفهوم</button>
      <button type="button" data-ca="move">🗂 نقل إلى محفظة…</button>
      <button type="button" data-ca="reshape">⇄ إعادة التشكيل…</button>
      <button type="button" data-ca="archive">🗄 أرشفة</button>
      <button type="button" data-ca="delete" class="danger">🗑 حذف…</button>
    </div></div>`;
}
export function runConceptAction(a, store, router, concept, done) {
  if (a === 'open') router.navigate('concept', { id: concept.id });
  else if (a === 'move') moveConcept(store, concept, done);
  else if (a === 'reshape') reshapeConcept(store, concept, done);
  else if (a === 'archive') archiveConcept(store, concept, done);
  else if (a === 'delete') deleteConceptSafely(store, concept, done);
}
