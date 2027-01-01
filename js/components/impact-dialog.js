/**
 * components/impact-dialog.js (v6.62، v6.64)
 * «أثر الإجراء»: المسار الوحيد لكل فعل هدّام أو مغيّر للحالة من أي مدخل.
 *  • الإيقاف والاستئناف والاستعادة من الأرشيف تُنفَّذ فوراً، ثم شريط «تراجع» لثماني ثوانٍ (toastUndo).
 *  • الأرشفة فوراً إن لم يكن للكائن أبناء، وإلا معاينة أولاً. تُكتب الصفوف المحددة وحدها (archived_batch واحد)،
 *    والأبناء يُخفون بالتوريث ويعودون بالاستعادة.
 *  • الحذف: ما يُستعاد وليس له أبناء يُنفَّذ فوراً؛ غيره معاينة بما سيتأثر وبدائل بطاقات بترتيب ثابت:
 *    أوقف ← أرشف (مستحسن إن كان له أبناء أو تاريخ) ← انقل المحتوى إلى… ← احذف الكل. المحجوب يبقى معطّلاً بسببه.
 *  • دمج المجلس (للمالك): منتقي المجلس الهدف وكتابة اسم المصدر تأكيداً، ثم store.mergeCouncils.
 */

import { nameText as nm, fixCouncilName } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { openForm } from './modal.js';
import { toastUndo, toastSuccess, toastError, toastInfo } from './toast.js';
import { escapeText as esc } from '../utils.js';
import { impactOf, impactSummary, runsImmediately, alternativesFor, moveTargets, deleteSteps,
  findObject, authOf, OWNER_ONLY_DELETE, OWNER_REASON, tableOf } from '../admin-model.js';
import { ownStatus } from '../lifecycle-model.js';
import { count, verb } from '../ar.js';
import { writeRow } from '../queue-actions.js';
import { inOneOp } from '../one-op.js';
import { sharingOn } from '../task-core.js';
import { splitUnified } from './work-merge-dialog.js';   /* v6_120 */
import { checkUnified } from '../work-merge-model.js';

const SEAT_ENDS = 'ومن ثبّته مقعد فيه وحده ينتهي انتماؤه الداخلي.';

/* «3 محافظ» لا «3 محفظة»: المعدود بصيغته الصحيحة */
const many = (n, kind) => count(n, kind, { zero: false });

const UNCAT = '__uncat';
const ALT = {
  pause:   { icon: '⏸', title: 'أوقف', hint: 'يبقى ظاهراً بشارة «موقوف» ويخرج من مؤشرات التأخر' },
  archive: { icon: '🗄', title: 'أرشِف بدل الحذف', hint: 'يغيب عن العرض ويبقى كاملاً في الأرشيف، ويعود بأبنائه عند الاستعادة' },
  move:    { icon: '⇄', title: 'انقل المحتوى إلى…', hint: 'يبقى المحتوى في الوجهة، ثم يُحذف العنصر وحده' },
  merge:   { icon: '⇉', title: 'انقل المحتوى إلى مجلس آخر (دمج)…', hint: 'تنتقل محافظه وخطوطه وقراراته إلى المجلس الهدف، ثم يُنقل إلى المحذوفات' },
  all:     { icon: '🗑', title: 'احذف الكل في دفعة واحدة', hint: 'يُستعاد الكل معاً من المحذوفات' }
};
const VERB = { archive: 'أُرشف', pause: 'أُوقف', resume: 'استُؤنف', restore: 'استُعيد من الأرشيف' };
const ACTIONS = new Set(['delete', 'archive', 'pause', 'resume', 'restore', 'merge']);
const ARCH_TABLES = ['councils', 'portfolios', 'concepts', 'products', 'initiatives', 'projects', 'brands', 'formations'];

export async function confirmImpact({ store, router = null, kind, ids, action = 'delete', onDone = null }) {
  if (!ACTIONS.has(action)) throw new Error('فعل غير معروف: ' + action);
  const full = store.full || store.state;
  let objs = (ids || []).map(id => findObject(full, kind, id)).filter(Boolean);
  if (!objs.length) { toastError('العنصر غير موجود'); return false; }
  /* v6_120: الموحّد لا يُستعاد ولا يُحذف ولا تتغيّر حالته من هنا، فيخرج قبل أول كتابة ولا تقف الدفعة في منتصفها */
  if (action !== 'merge') {
    const { keep, left } = splitUnified(full, kind, objs.map(o => o.id), action);
    if (left) toastInfo(left);
    if (!keep.length) return false;
    objs = objs.filter(o => keep.includes(o.id));
  }
  const a = authOf(store);
  if (action === 'merge') {
    if (!a.owner) { toastError(OWNER_REASON); return false; }
    return mergePicker(store, objs[0], onDone);
  }
  if (action === 'delete' && OWNER_ONLY_DELETE.has(kind) && !a.owner) { toastError(OWNER_REASON); return false; }
  const ims = objs.map(o => impactOf(store, kind, o.id));
  /* v6.65: الدفعة (أكثر من عنصر) تُعاين أولاً للأرشفة والحذف: معاينة واحدة تجمع الكل، ودفعة واحدة */
  const batchPreview = objs.length > 1 && (action === 'archive' || action === 'delete');
  if (!batchPreview && ims.every(im => runsImmediately(im, action))) {
    if (action === 'delete') await execute(store, kind, objs, ims, { mode: 'all' });
    else await setState(store, kind, objs, action);
    onDone?.();
    return true;
  }
  return preview(store, kind, objs, ims, action, onDone);
}

/* الحالة المخزّنة لكل كائن قبل الفعل */
function snapshot(store, kind, objs) {
  const tb = tableOf(kind, objs[0]);
  return { tb, rows: objs.map(o => ({ id: o.id, status: ownStatus((store.full?.[tb] || []).find(r => String(r.id) === String(o.id)) || o) })) };
}
/* يعيد كل صف تغيّرت حالته (لم يكن على «to» أصلاً) إلى ما كان عليه */
async function revert(store, { tb, rows }, to) {
  const by = new Map();
  for (const r of rows) if (r.status !== to && r.status !== 'archived') { if (!by.has(r.status)) by.set(r.status, []); by.get(r.status).push(r.id); }
  await inOneOp(store, async (s) => { for (const [st, ids] of by) { writeRow(s, tb, ids[0]); await s.setStatus(tb, ids, st); } });
}

/* الإيقاف/الاستئناف/الأرشفة/الاستعادة عبر المتجر، ثم «تراجع» بالعكس (الأرشفة تُستعاد بدفعتها) */
async function setState(store, kind, objs, action) {
  const ids = objs.map(o => o.id);
  const own = tableOf(kind, objs[0]), enter = () => writeRow(store, own, ids[0]);   /* مجلس الكائن نفسه قبل كل كتابة، تنفيذاً و«تراجعاً» */
  enter();
  const label = objs.length === 1 ? `«${fixCouncilName(objs[0].name_ar || objs[0].name)}»` : many(objs.length, kind);
  if (action === 'archive') {
    const batch = await store.archive(kind, ids);
    toastUndo(`${VERB.archive} ${label}`, () => { enter(); return store.restoreArchived(batch, kind); });
    return batch;
  }
  if (action === 'pause') {
    /* التراجع يعيد ما تغيّر وحده، كلٌّ إلى حالته السابقة */
    const prev = snapshot(store, kind, objs);
    await store.pause(kind, ids);
    toastUndo(`${VERB.pause} ${label}`, () => revert(store, prev, 'paused'));
    return null;
  }
  if (action === 'resume') {
    const prev = snapshot(store, kind, objs);
    await store.resume(kind, ids);
    toastUndo(`${VERB.resume} ${label}`, () => revert(store, prev, 'active'));
    return null;
  }
  /* restore: كل ما أُرشف معه في الدفعة نفسها، والتراجع يعيد أرشفتها بالدفعة ذاتها */
  const tb = tableOf(kind, objs[0]);
  const rows = objs.map(o => ({ ...((store.full?.[tb] || []).find(r => String(r.id) === String(o.id)) || o), _tb: tb }));
  const batches = [...new Set(rows.map(r => r.archived_batch).filter(Boolean))];
  const before = batches.flatMap(b => ARCH_TABLES.flatMap(t => (store.full?.[t] || [])
    .filter(r => r.archived_batch === b).map(r => ({ tb: t, id: r.id, batch: b }))));
  await inOneOp(store, async (s) => {
    for (const b of batches) { enter(); await s.restoreArchived(b, kind); }
    for (const r of rows.filter(r => !r.archived_batch)) { enter(); await s.restoreArchived(r, kind); }
  });
  const n = Math.max(before.length, rows.length);
  toastUndo(`${VERB.restore} ${label}${n > rows.length ? ` مع ${count(n - rows.length, 'item')} ${verb(n - rows.length, ['أُرشف معه', 'أُرشفا معه', 'أُرشفت معه'])}` : ''}`, async () => {
    enter();
    if (!before.length) return store.archive(kind, ids);
    const by = new Map();
    for (const x of before) { const k = x.tb + '|' + x.batch; if (!by.has(k)) by.set(k, { tb: x.tb, batch: x.batch, ids: [] }); by.get(k).ids.push(x.id); }
    await inOneOp(store, async (s) => { for (const g of by.values()) { enter(); await s.setStatus(g.tb, g.ids, 'archived', { batch: g.batch }); } });
  });
  return null;
}

function preview(store, kind, objs, ims, action, onDone) {
  const single = objs.length === 1;
  const obj = objs[0], im = ims[0];
  const alts = action === 'archive' ? [{ id: 'archive', ok: true, reason: '', recommended: true }]
    : single ? alternativesFor(store, kind, obj, im) : [{ id: 'all', ok: true, reason: '' }];
  const targets = single && alts.some(x => x.id === 'move' && !x.merge) ? moveTargets(store.full || store.state, kind, obj.id) : [];
  /* بطاقة «انقل» بلا وجهة تبقى معطّلة بسببها */
  const cards = alts.map(x => x.id === 'move' && !x.merge && !targets.length ? { ...x, ok: false, reason: 'لا وجهة متاحة' } : x);
  const usable = cards.filter(x => x.ok);
  if (!usable.length) { toastError(cards.find(x => x.id === 'all')?.reason || cards[0]?.reason || 'لا بديل متاح لهذا العنصر'); return false; }
  const summary = ims.map(impactSummary).filter(Boolean).join(' · ');
  const notes = [...new Set(ims.flatMap(i => i.notes))];
  const kids = ims.flatMap(i => i.children);
  const label = single ? `«${im.name}»` : many(objs.length, kind);
  const def = (usable.find(x => x.recommended) || usable[0]).id;
  const html = cards.map(x => {
    const A = ALT[x.merge ? 'merge' : x.id];
    return `<label class="imp-card${x.id === 'all' ? ' danger' : ''}${x.ok ? '' : ' is-off'}" data-alt="${x.id}">
      <input type="radio" name="imp-alt" value="${x.id}"${x.id === def ? ' checked' : ''}${x.ok ? '' : ' disabled'}>
      <span class="imp-ic" aria-hidden="true">${A.icon}</span>
      <span class="imp-tx"><b>${esc(A.title)}${x.recommended && x.ok ? ' <em class="imp-rec">مستحسن</em>' : ''}</b>
        <small>${esc(x.ok ? A.hint : x.reason)}</small></span>
    </label>`;
  }).join('');
  /* v6.65: في الدفعة تُسرد العناصر المحددة نفسها */
  const shown = single ? kids : objs.map(o => ({ name: o.name_ar || o.name || '' }));
  const list = shown.slice(0, 8).map(c => `<li>${esc(nm(c.name))}</li>`).join('') + (shown.length > 8 ? `<li class="more">و${shown.length - 8} غيرها</li>` : '');
  const archiving = action === 'archive';
  /* v6_115: القاعدة تنهي الانتماء الآلي مع حذف المجلس أو دمجه */
  if (!archiving && kind === 'council' && sharingOn(store.full)) notes.push(SEAT_ENDS);
  const shownNotes = archiving ? ['يُخفى الأبناء تبعاً له دون تغيير حالاتهم، ويعودون كما كانوا عند استعادته.'] : notes;
  openForm({
    title: `أثر ${archiving ? 'أرشفة' : 'حذف'} ${label}`,
    danger: !archiving,
    intro: `<div class="imp" role="alert">
        ${!single ? `<p class="imp-sum"><b>${archiving ? 'ستُؤرشف معاً' : 'ستُحذف معاً'} (${esc(label)}):</b>${summary ? ` ومعها ${esc(summary)}` : ''}</p>`
          : summary ? `<p class="imp-sum"><b>${archiving ? 'سيغيب معه:' : 'سيتأثر:'}</b> ${esc(summary)}</p>` : '<p class="imp-sum">لا شيء تحته.</p>'}
        ${list ? `<ul class="imp-list">${list}</ul>` : ''}
        ${shownNotes.map(n => `<p class="imp-note">${esc(n)}</p>`).join('')}
        ${cards.length > 1 ? `<div class="imp-alts" role="radiogroup" aria-label="ما يحدث للمحتوى">${html}</div>` : ''}
      </div>`,
    fields: targets.length ? [{ name: 'target', label: 'الوجهة (عند النقل)', type: 'select',
      value: targets[0].id ?? UNCAT, options: targets.map(t => ({ value: t.id ?? UNCAT, label: t.label })) }] : [],
    confirmLabel: archiving ? 'أرشِف' : 'نفّذ',
    confirm: async (d) => {
      const mode = document.querySelector('input[name="imp-alt"]:checked')?.value || def;
      const target = d.target === UNCAT ? null : (d.target ?? null);
      try {
        if (mode === 'archive' || mode === 'pause') await setState(store, kind, objs, mode);
        else if (mode === 'move' && kind === 'council') { setTimeout(() => mergePicker(store, obj, onDone), 0); return; }
        else await execute(store, kind, objs, ims, { mode, target });
        onDone?.();
      } catch (e) { if (e?.code !== 'PROPOSAL_SUBMITTED') toastError('فشل التنفيذ: ' + (e?.message || e)); return false; }
    }
  });
  return true;
}

/* دمج مجلس (للمالك): الهدف من المجالس الحية عدا المصدر، وكتابة اسم المصدر تأكيداً */
export function mergePicker(store, src, onDone = null) {
  const name = fixCouncilName(src.name_ar || src.name);   /* يُكتب للتأكيد كما يُعرض، ويُقبل الاسم المخزّن أيضاً */
  const targets = (store.councils || []).filter(c => String(c.id) !== String(src.id) && ownStatus(c) !== 'archived');
  if (!targets.length) { toastError('لا مجلس آخر للدمج فيه'); return false; }
  const im = impactOf(store, 'council', src.id);
  openForm({
    title: `دمج «${name}» في مجلس آخر`,
    danger: true,
    intro: `<div class="imp" role="alert">
        <p class="imp-sum"><b>ينتقل:</b> ${esc(impactSummary(im) || 'لا محتوى')}، وقرارات المجلس وصلاحيات الوصول إليه.</p>
        <p class="imp-note">ثم ينتقل «${esc(name)}» إلى المحذوفات ويُستعاد خلال ${esc(count(im.retentionDays, 'day'))}${im.purgeDate ? ` (حتى ${esc(im.purgeDate)})` : ''}، ويبقى المحتوى في الهدف.</p>
        ${sharingOn(store.full) ? `<p class="imp-note">وينتقل ما يتابعه إلى المجلس الهدف. ${SEAT_ENDS}</p>` : ''}
        <p class="imp-note">الروابط القديمة إلى هذا المجلس تعرض «كل المجالس».</p>
      </div>`,
    fields: [
      { name: 'dst', label: 'المجلس الهدف', type: 'select', value: targets[0].id, options: targets.map(c => ({ value: c.id, label: nm(c.name_ar) || c.id })) },
      { name: 'confirm_name', label: `اكتب «${name}» للتأكيد`, type: 'text', value: '' }
    ],
    confirmLabel: 'ادمج',
    confirm: async (d) => {
      if (fixCouncilName(d.confirm_name).trim() !== name.trim()) { toastError('الاسم المكتوب لا يطابق اسم المجلس'); return false; }
      try {
        const n = await store.mergeCouncils(src.id, d.dst);
        const dst = targets.find(c => String(c.id) === String(d.dst));
        toastSuccess(`دُمج «${name}» في «${fixCouncilName(dst?.name_ar)}» (نُقل ${count(n, 'record', { zero: false })})، والمصدر في المحذوفات`);
        onDone?.();
      } catch (e) { toastError('تعذّر الدمج: ' + (e?.message || e)); return false; }
    }
  });
  return true;
}

/* التنفيذ في دفعة واحدة، ثم «تراجع» يستعيد الدفعة كلها */
async function execute(store, kind, objs, ims, { mode = 'all', target = null }) {
  const full = store.full || store.state;
  const plans = objs.map(o => deleteSteps(full, kind, o.id, { mode, target, flat: !!store.flat,
    councilId: store.councilsEnabled ? (o.council_id || store.councilId) : null }));
  checkUnified(full, plans.flatMap(p => [...p.updates, ...p.removes.map(r => ({ ...r, op: 'remove' }))]));
  await store.withBatch(async (s) => {
    for (const p of plans) {
      for (const u of p.updates) await s.actUpdate(u.table, u.id, u.patch);
      for (const r of p.removes) await s.actRemove(r.table, r.id);
    }
  });
  const label = objs.length === 1 ? `«${ims[0].name}»` : many(objs.length, kind);
  await store.logAudit?.({ action: `${kind}_remove`, entity_type: kind, entity_id: objs.length === 1 ? String(objs[0].id) : null,
    summary_ar: `حذف ${label}${mode === 'move' ? ' بعد نقل محتواه' : ''}` });
  const seatsToo = async () => { if (kind === 'council' && sharingOn(store.full)) await store.reload().catch(() => {}); };   /* الانتماء والمتابعة تكتبهما القاعدة */
  await seatsToo();
  const last = plans[0].removes[plans[0].removes.length - 1];
  if (!ims.every(i => i.restorable)) { toastSuccess(`حُذف ${label}`); return; }
  const moved = mode === 'move' ? '، ويبقى المحتوى المنقول في وجهته' : '';
  toastUndo(`حُذف ${label} إلى المحذوفات${moved}`, async () => {
    const entry = (store.full?.trash || []).find(t => t._tb === last.table && String(t.id) === String(last.id));
    if (!entry) throw new Error('لم يُعثر عليه في المحذوفات');
    await store.restoreTrash(entry);
    await seatsToo();
  });
}

/**
 * v6.80: معاينة فرق قبل التطبيق (مركز الصلاحيات). لا تنفّذ شيئاً: تعيد true عند التأكيد.
 *  items: [{ head, plus: [نص], minus: [نص] }] — كل النصوص تُهرَّب هنا.
 */
/* R5: fields (اختياري) حقول تُطلب داخل المعاينة نفسها (مثل المُسنَد إليه)؛ عندها تعيد قيمها بدل true */
export function confirmDiff({ title = 'أثر التغيير', head = '', summary = '', items = [], note = '', confirmLabel = 'طبّق', danger = false, fields = [] }) {
  const list = items.length ? `<ul class="imp-diff">${items.map(it => `<li><b>${esc(it.head)}</b>
      ${(it.plus || []).length ? `<span class="imp-plus">＋ ${it.plus.map(esc).join('، ')}</span>` : ''}
      ${(it.minus || []).length ? `<span class="imp-minus">－ ${it.minus.map(esc).join('، ')}</span>` : ''}</li>`).join('')}</ul>`
    : '<p class="muted">لا يتغيّر شيء في القدرات الفعلية.</p>';
  return new Promise((resolve) => {
    let done = false;
    const fin = (v) => { if (!done) { done = true; resolve(v); } };
    openForm({ title, confirmLabel, danger,
      intro: `<div class="imp-preview" data-imp="diff">${head ? `<p class="imp-sum"><b data-imp-head>${esc(head)}</b></p>` : ''}${summary ? `<p class="imp-sum">${esc(summary)}</p>` : ''}${list}${note ? `<p class="imp-note muted">${esc(note)}</p>` : ''}</div>`,
      fields, confirm: (d) => fin(fields.length ? (d || {}) : true), cancel: () => fin(false) });
  });
}
