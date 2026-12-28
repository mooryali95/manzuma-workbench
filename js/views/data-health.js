/**
 * views/data-health.js  (v6.61)
 * «صحة البيانات» للمالك: تشخيص فقط بلا أفعال مدمّرة في هذه المرحلة.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { dataHealth, duplicateAdvice, fixesFor } from '../data-health-model.js';
import { count } from '../ar.js';
import { dualDate } from '../dates.js';
import { councilTarget } from '../nav-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { freshStartHtml, wireFreshStart } from '../components/fresh-start.js';
import { orphanCounts, orphanOps, undoOps, orphanSummary, ORPHAN_REASONS, ORPHAN_REASON_LABEL } from '../readiness-model.js';
import { inOneOp } from '../one-op.js';

/* S5: الأعمال اليتيمة مصنفة بالسبب، مع الإصلاح المقترح، وتحديد متعدد للمالك */
function orphanHtml(rows, fixes, fixBtns) {
  const n = orphanCounts(rows);
  const chips = ORPHAN_REASONS.filter(r => n.by[r]).map(r => `<span class="dh-chip r-${attr(r)}">${esc(ORPHAN_REASON_LABEL[r])} <b class="tnum">${n.by[r]}</b></span>`).join('');
  const sug = (r) => r.fix === 'move' ? `انقل إلى «${esc(nm(r.target.name))}»` : 'أرشفه، أو «انقل» إلى مفهوم حي';
  return `<p class="dh-chips" data-dh="orphan-reasons">${chips}</p>
    ${fixes ? `<div class="dh-bulk"><label><input type="checkbox" data-dh="orphan-all"> تحديد الكل</label>
      <button type="button" class="btn sm primary" data-dh="orphan-fix" disabled>أصلح المحدد…</button></div>` : ''}
    <ul class="dh-orphans" data-dh="orphans">${rows.map(r => `<li data-orphan="${attr(r.id)}" data-reason="${attr(r.reason)}">
      ${fixes ? `<input type="checkbox" data-dh="orphan-pick" value="${attr(r.id)}" aria-label="حدّد ${attr(r.name)}">` : ''}
      <a href="#item?id=${attr(encodeURIComponent(r.id))}">${esc(nm(r.name || r.id))}</a>
      <span class="dh-reason">${esc(ORPHAN_REASON_LABEL[r.reason])}</span>
      <span class="dh-sug muted">${sug(r)}</span>${fixBtns('orphan', 'work', r.id)}</li>`).join('')}</ul>`;
}

const hrefOf = (store, id) => {
  const [v, p] = councilTarget(store, id);
  const qs = new URLSearchParams(p).toString();
  return '#' + v + (qs ? '?' + qs : '');
};

/* v6.65: الرابط القديم #data-health يُحوَّل إلى «الإدارة ← البيانات»؛ تبقى للاستدعاء المباشر */
export function renderDataHealth(root, store, router) {
  root.innerHTML = '<div class="dh-host"></div>';
  renderDataHealthPanel(root.querySelector('.dh-host'), store, router, { fixes: false });
}

/* v6.65: لوحة صحة البيانات داخل تبويب «البيانات»؛ fixes=true (المالك) تضيف أزرار الإصلاح لكل ملاحظة */
export function renderDataHealthPanel(root, store, router = null, { fixes = false } = {}) {
  const h = dataHealth(store);
  const fixBtns = (type, kind, id) => !fixes ? '' : fixesFor({ type, kind, id }).map(f =>
    ` <button type="button" class="btn sm ghost dh-fix" data-fix="${attr(f.id)}" data-kind="${attr(kind)}" data-id="${attr(id)}">${esc(f.label)}</button>`).join('');
  const link = (id, name) => `<a href="${attr(hrefOf(store, id))}">${esc(name || id)}</a>`;
  const when = (d) => d ? dualDate(d) : 'تاريخ غير معروف';
  const section = (title, n, body, advice) => `<section class="card dh-sec">
    <h3>${esc(title)} <span class="tnum">(${n})</span></h3>
    ${advice ? `<p class="muted">${esc(advice)}</p>` : ''}
    ${n ? body : '<p class="muted">لا شيء هنا — سليم.</p>'}
  </section>`;
  const nameRow = (type) => (x) => `<li>${x.kind === 'council' ? 'مجلس' : 'محفظة'}: ${x.kind === 'council' ? link(x.id, x.label) : `<a href="#portfolio?pf=${attr(encodeURIComponent(x.id))}">${esc(nm(x.name))}</a>`}${fixBtns(type, x.kind, x.id)}</li>`;

  root.innerHTML = `${fixes ? freshStartHtml(store) : ''}<section class="dh-head"><h3 class="tk-h">صحة البيانات</h3>
      <p class="muted">${fixes ? 'كل إصلاح يمر بمعاينة الأثر أو منتقي الدمج، ويُتراجع عنه.' : 'تشخيص للقراءة فقط: الإصلاح للمالك.'}</p></section>
    ${section('مجالس مكررة', h.duplicateCouncils.length, `<ul>${h.duplicateCouncils.map(g => `<li><b>${esc(duplicateAdvice(g))}</b><ul>${g.members.map(m =>
      `<li>${link(m.id, m.name)} — ${esc(count(m.portfolios, 'portfolio'))} — أُنشئ ${esc(when(m.created_at))}${fixBtns('duplicate', 'council', m.id)}</li>`).join('')}</ul></li>`).join('')}</ul>`,
      'الأسماء تُقارن بعد حذف المسافات والتطويل والتشكيل وتوحيد الألف والياء والتاء المربوطة.')}
    ${section('أسماء بحروف متباعدة', h.spacedNames.length, `<ul>${h.spacedNames.map(nameRow('spaced')).join('')}</ul>`, 'صحّح الاسم بحروف متصلة؛ غالباً له نظير مكرر.')}
    ${section('أسماء لاتينية', h.latinNames.length, `<ul>${h.latinNames.map(nameRow('latin')).join('')}</ul>`, 'أضف الاسم العربي، واجعل الإنجليزي بين قوسين.')}
    ${section('مجالس فارغة', h.emptyCouncils.length, `<ul>${h.emptyCouncils.map(m => `<li>${link(m.id, m.name)} — أُنشئ ${esc(when(m.created_at))}${fixBtns('empty', 'council', m.id)}</li>`).join('')}</ul>`, 'بلا محافظ: أرشفتها آمنة إن لم تكن قيد الإعداد.')}
    ${section('أعمال يتيمة', h.orphanItems.length, orphanHtml(h.orphanItems, fixes, fixBtns),
      'تشير إلى مفهوم أو محفظة حُذفا نهائياً (المؤرشف ليس يُتماً: أبناؤه يُخفون معه). الإصلاح: «انقل» إلى مفهوم حي، أو أرشفة جماعية تُتراجع. لا حذف تلقائياً.')}
    ${h.contractedUnlinked ? section('متعاقد بلا ربط', h.contractedUnlinked.length, `<ul data-dh="ruya-unlinked">${h.contractedUnlinked.map(i => `<li><a href="#item?id=${attr(encodeURIComponent(i.id))}&tab=finance">${esc(nm(i.name))}</a>${fixes ? ' <a class="btn sm ghost" href="#admin?tab=ruya">اربط</a>' : ''}</li>`).join('')}</ul>`,
      'أعمال متعاقدة أو في كيان له مالية، بلا ربط بمشروع في «رؤية» ولا قرار «بلا مالية».') : ''}
    <section class="card dh-sec"><h3>مشاريع بلا خطة</h3><p>${esc(count(h.itemsWithoutPlan, 'project'))} بلا خطة مربوطة.</p></section>`;
  if (fixes) wireFreshStart(root, store, () => renderDataHealthPanel(root, store, router, { fixes: true }));
  if (fixes && !root._dhWired) { root._dhWired = true; wireFixes(root, store, router); }
}

async function fixOrphans(root, store, router) {
  const picked = new Set([...root.querySelectorAll('[data-dh="orphan-pick"]:checked')].map(x => x.value));
  const rows = dataHealth(store).orphanItems.filter(r => picked.has(r.id));
  if (!rows.length) return;
  const full = store.full || store.state || {};
  const ops = orphanOps(rows, full);
  if (ops.some(o => o.fix === 'archive') && store.lifecycleEnabled === false) {
    const { toastError } = await import('../components/toast.js');
    toastError('الأرشفة تتطلب ترحيل دورة الحياة (v6_64): انقل الأعمال يدوياً بـ«انقل».');
    return;
  }
  const batch = 'orphans-' + Date.now();
  const apply = (s, o) => o.fix === 'move' ? s.actUpdate(o.table, o.id, o.patch) : s.setStatus(o.table, [o.id], o.status, { batch });
  const { confirmDiff } = await import('../components/impact-dialog.js');
  const ok = await confirmDiff({ title: 'إصلاح الأعمال اليتيمة', summary: orphanSummary(ops), confirmLabel: 'أصلح',
    items: rows.map(r => ({ head: `${r.name} · ${ORPHAN_REASON_LABEL[r.reason]}`, plus: r.fix === 'move' ? [`إلى «${r.target.name}»`] : [], minus: r.fix === 'archive' ? ['أرشفة'] : [] })),
    note: 'يُتراجع عن الدفعة كلها بنقرة واحدة.' });
  if (!ok) return;
  const again = () => renderDataHealthPanel(root, store, router, { fixes: true });
  const { toastError, toastSuccess } = await import('../components/toast.js');
  const { offerUndo } = await import('../components/undo.js');
  const done = [];
  try { await inOneOp(store, async (s) => { for (const o of ops) { await apply(s, o); done.push(o); } }); }
  catch (e) { toastError('توقّف الإصلاح: ' + (e?.message || e)); }
  try { await store.logAudit?.({ action: 'orphans_fix', entity_type: 'wb_items', entity_id: 'batch', summary_ar: `إصلاح ${done.length} عملاً يتيماً: ${orphanSummary(done)}` }); } catch { /* اختياري */ }
  again();
  if (!done.length) return;
  offerUndo(`أُصلح ${done.length} عملاً يتيماً`, async () => {
    await inOneOp(store, async (s) => { for (const u of undoOps(done)) await apply(s, u); });
    toastSuccess('تم التراجع');
  }, again);
}

function syncBulk(root) {
  const picks = [...root.querySelectorAll('[data-dh="orphan-pick"]')];
  const n = picks.filter(x => x.checked).length;
  const btn = root.querySelector('[data-dh="orphan-fix"]');
  if (btn) { btn.disabled = !n; btn.textContent = n ? `أصلح المحدد (${n})…` : 'أصلح المحدد…'; }
  const all = root.querySelector('[data-dh="orphan-all"]');
  if (all) { all.checked = !!picks.length && n === picks.length; all.indeterminate = n > 0 && n < picks.length; }
}

function wireFixes(root, store, router) {
  root.addEventListener('change', (e) => {
    if (e.target.matches('[data-dh="orphan-all"]')) root.querySelectorAll('[data-dh="orphan-pick"]').forEach(x => { x.checked = e.target.checked; });
    if (e.target.closest('[data-dh^="orphan-"]')) syncBulk(root);
  });
  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-dh="orphan-fix"]')) return fixOrphans(root, store, router);
    const b = e.target.closest('[data-fix]');
    if (!b) return;
    const { fix, kind, id } = b.dataset;
    const again = () => renderDataHealthPanel(root, store, router, { fixes: true });
    if (fix === 'merge' || fix === 'archive') {
      const { confirmImpact } = await import('../components/impact-dialog.js');
      return confirmImpact({ store, router, kind, ids: [id], action: fix, onDone: again });
    }
    /* «انقل» و«صحّح الاسم»: ورقة الإجراءات (تعديل العمل يغيّر أباه، وتعديل الكائن يصحّح اسمه) */
    const { openObjectSheet } = await import('../components/object-sheet.js');
    openObjectSheet({ store, router, kind, id, anchor: b, onDone: again });
  });
}
