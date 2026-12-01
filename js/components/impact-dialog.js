/**
 * components/impact-dialog.js (v6.62)
 * «أثر الإجراء»: المسار الوحيد لكل فعل هدّام (حذف إلى المحذوفات) من أي مدخل.
 *  • ما يُستعاد وليس له أبناء يُنفَّذ فوراً، ثم شريط «تراجع» لثماني ثوانٍ (toastUndo).
 *  • ما له أبناء أو لا يُستعاد: معاينة بما سيتأثر (بصيغ ar.js) وبدائل كبطاقات
 *    (أرشِف إن أمكن، انقل المحتوى إلى… بمنتقي الوجهة، احذف الكل)، ثم التنفيذ ثم «تراجع».
 *  • كل عملية في دفعة واحدة (withBatch) فيُستعاد الكل معاً.
 */

import { openForm } from './modal.js';
import { toastUndo, toastSuccess, toastError } from './toast.js';
import { escapeText as esc } from '../utils.js';
import { impactOf, impactSummary, runsImmediately, alternativesFor, moveTargets, deleteSteps,
  findObject, KIND_LABEL, authOf, OWNER_ONLY_DELETE, OWNER_REASON } from '../admin-model.js';

const UNCAT = '__uncat';
const ALT = {
  archive: { icon: '🗄', title: 'أرشِف بدل الحذف', hint: 'مستحسن: يغيب عن العرض ويبقى كاملاً في الأرشيف' },
  move:    { icon: '⇄', title: 'انقل المحتوى إلى…', hint: 'يبقى المحتوى في الوجهة، ثم يُحذف العنصر وحده' },
  all:     { icon: '🗑', title: 'احذف الكل في دفعة واحدة', hint: 'يُستعاد الكل معاً من المحذوفات' }
};

export async function confirmImpact({ store, router = null, kind, ids, action = 'delete', onDone = null }) {
  if (action !== 'delete') throw new Error('فعل غير معروف: ' + action);
  const full = store.full || store.state;
  const objs = (ids || []).map(id => findObject(full, kind, id)).filter(Boolean);
  if (!objs.length) { toastError('العنصر غير موجود'); return false; }
  const a = authOf(store);
  if (OWNER_ONLY_DELETE.has(kind) && !a.owner) { toastError(OWNER_REASON); return false; }
  const ims = objs.map(o => impactOf(store, kind, o.id));
  if (ims.every(runsImmediately)) {
    await execute(store, kind, objs, ims, { mode: 'all' });
    onDone?.();
    return true;
  }
  return preview(store, kind, objs, ims, onDone);
}

function preview(store, kind, objs, ims, onDone) {
  const single = objs.length === 1;
  const obj = objs[0], im = ims[0];
  const alts = single ? alternativesFor(store, kind, obj, im) : ['all'];
  const targets = single && alts.includes('move') ? moveTargets(store.full || store.state, kind, obj.id) : [];
  const usable = alts.filter(x => x !== 'move' || targets.length);
  if (!usable.length) { toastError('لا بديل متاح لهذا العنصر'); return false; }
  const summary = ims.map(impactSummary).filter(Boolean).join(' · ');
  const notes = [...new Set(ims.flatMap(i => i.notes))];
  const kids = ims.flatMap(i => i.children);
  const label = single ? `«${im.name}»` : `${objs.length} ${KIND_LABEL[kind] || ''}`;
  const def = usable[0];
  const cards = usable.map(k => `<label class="imp-card${k === 'all' ? ' danger' : ''}">
      <input type="radio" name="imp-alt" value="${k}"${k === def ? ' checked' : ''}>
      <span class="imp-ic" aria-hidden="true">${ALT[k].icon}</span>
      <span class="imp-tx"><b>${esc(ALT[k].title)}</b><small>${esc(ALT[k].hint)}</small></span>
    </label>`).join('');
  const list = kids.slice(0, 8).map(c => `<li>${esc(c.name)}</li>`).join('') + (kids.length > 8 ? `<li class="more">و${kids.length - 8} غيرها</li>` : '');
  openForm({
    title: `أثر حذف ${label}`,
    danger: true,
    intro: `<div class="imp" role="alert">
        ${summary ? `<p class="imp-sum"><b>سيتأثر:</b> ${esc(summary)}</p>` : '<p class="imp-sum">لا شيء تحته.</p>'}
        ${list ? `<ul class="imp-list">${list}</ul>` : ''}
        ${notes.map(n => `<p class="imp-note">${esc(n)}</p>`).join('')}
        <div class="imp-alts" role="radiogroup" aria-label="ما يحدث للمحتوى">${cards}</div>
      </div>`,
    fields: targets.length ? [{ name: 'target', label: 'الوجهة (عند النقل)', type: 'select',
      value: targets[0].id ?? UNCAT, options: targets.map(t => ({ value: t.id ?? UNCAT, label: t.label })) }] : [],
    confirmLabel: 'نفّذ',
    confirm: async (d) => {
      const mode = document.querySelector('input[name="imp-alt"]:checked')?.value || def;
      const target = d.target === UNCAT ? null : (d.target ?? null);
      try {
        if (mode === 'archive') await archiveLine(store, obj);
        else await execute(store, kind, objs, ims, { mode, target });
        onDone?.();
      } catch (e) { if (e?.code !== 'PROPOSAL_SUBMITTED') toastError('فشل التنفيذ: ' + (e?.message || e)); return false; }
    }
  });
  return true;
}

/* التنفيذ في دفعة واحدة، ثم «تراجع» يستعيد الدفعة كلها */
async function execute(store, kind, objs, ims, { mode = 'all', target = null }) {
  const full = store.full || store.state;
  const plans = objs.map(o => deleteSteps(full, kind, o.id, { mode, target, flat: !!store.flat,
    councilId: store.councilsEnabled ? (o.council_id || store.councilId) : null }));
  await store.withBatch(async () => {
    for (const p of plans) {
      for (const u of p.updates) await store.actUpdate(u.table, u.id, u.patch);
      for (const r of p.removes) await store.actRemove(r.table, r.id);
    }
  });
  const label = objs.length === 1 ? `«${ims[0].name}»` : `${objs.length} ${KIND_LABEL[kind] || ''}`;
  await store.logAudit?.({ action: `${kind}_remove`, entity_type: kind, entity_id: objs.length === 1 ? String(objs[0].id) : null,
    summary_ar: `حذف ${label}${mode === 'move' ? ' بعد نقل محتواه' : ''}` });
  const last = plans[0].removes[plans[0].removes.length - 1];
  if (!ims.every(i => i.restorable)) { toastSuccess(`حُذف ${label}`); return; }
  const moved = mode === 'move' ? '، ويبقى المحتوى المنقول في وجهته' : '';
  toastUndo(`حُذف ${label} إلى المحذوفات${moved}`, async () => {
    const entry = (store.full?.trash || []).find(t => t._tb === last.table && String(t.id) === String(last.id));
    if (!entry) throw new Error('لم يُعثر عليه في المحذوفات');
    await store.restoreTrash(entry);
  });
}

async function archiveLine(store, obj) {
  const user = store.auth?.user?.email || null;
  await store.actUpdate('concepts', obj.id, { archived_at: new Date().toISOString(), archived_by: user }, `أرشفة «${obj.name}»`);
  await store.logAudit?.({ action: 'concept_archive', entity_type: 'concept', entity_id: String(obj.id), summary_ar: `أرشفة «${obj.name}» بدل حذفه` });
  toastUndo(`أُرشف «${obj.name}»`, async () => {
    await store.actUpdate('concepts', obj.id, { archived_at: null, archived_by: null }, `استعادة «${obj.name}»`);
  });
}
