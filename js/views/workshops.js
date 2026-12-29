/**
 * views/workshops.js (W1) · «ورش العمل»: #workshops (القائمة) و#workshop?id= (الورشة)
 * الورشة: المصدر (النص الملصوق، الملفات، أو اجتماع MI مستورد) ← لوحة بستة أعمدة تُرتَّب بالسحب أو «انقل إلى»
 * ← الاعتماد ينشئ في المنصة (جهة، عمل، قرار، مهمة) بمعاينة و«تراجع» ← الملخص للطباعة.
 * لا يدخل شيء المنصة إلا بالاعتماد. W2: «✨ حلّل» (بمفتاح Anthropic في الخادم) يُنزل بطاقات مقترحة بثقتها واقتباسها ومطابقتها.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { openForm, fieldError } from '../components/modal.js';
import { confirmDiff } from '../components/impact-dialog.js';
import { shareInModal } from '../components/share-field.js';
import { toastError, toastSuccess, toastInfo } from '../components/toast.js';
import { revealTab } from '../components/hub-tabs.js';
import { isOwner } from '../person-model.js';
import { offerUndo } from '../components/undo.js';
import { wireDraggable, wireDropZone, TOUCH } from '../components/drag-drop.js';
import { dualDate, riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { uid } from '../models.js';
import { count } from '../ar.js';
import { affLabel } from '../resources-model.js';   /* G */
import { targetOptions, readerHtml } from '../components/library-panel.js';
import { homeChoices, worksWithin } from '../home-choices.js';   /* P1b */
import { WS_COLS, COL_KEYS, colOf, CARD_STATES, newCard, cardsIn, moveCard, patchCard, addCard, removeCard, wsCounts,
  fromMiMeeting, suggestFromText, matchWork, summaryText, filterWorkshops, TEXT_EXT, cleanTranscript } from '../workshop-model.js';
import { workshops, workshopById, wsCreate, wsSave, wsMutate, wsDelete, wsUpload, wsFileUrl, approveCard, unapproveCard, tagOf, matchedTarget } from '../workshop-actions.js';
import { miCached } from '../mi-actions.js';
import { miCounts } from '../mi-model.js';   /* N4 */
import { renderMiInbox, unsureNote } from '../components/mi-inbox.js';   /* N4 */
import { renderNamesPanel, askCardPerson } from '../components/person-names.js';   /* v6_116 */
import { namesOn, openCount, openNames, ensureNames, namesNow, namesOrBlank, cardQuestion, ownerIn, eventKeyOf, approvePersonCard, approveTaskCard, decisionOf, NOT_KEPT } from '../person-names-actions.js';
import { aiProbe, aiAnalyze, aiUndo, aiSetMatch, aiLastBatch, matchSources } from '../workshop-ai-actions.js';
import { matchKindOf, confidenceLabel } from '../workshop-match-model.js';
import { currentScope, scopeCouncilIds, councilInScope } from '../scope.js';
import { noteExport } from '../app-events.js';

const S = (v) => (v == null ? '' : String(v));
const srcOpen = new Map();   /* حال لوحة المصدر لكل ورشة عبر إعادة الرسم */
const canEdit = (store) => !store.auth || (store.canWrite && !store.isProposer);
const orgOpts = (full) => [{ value: '', label: '— بلا —' }, ...(full.orgs || []).filter(o => !o.deleted_at && o.is_active !== false).map(o => ({ value: S(o.id), label: S(o.name_ar) }))];
const orgName = (full, id) => S((full.orgs || []).find(o => S(o.id) === S(id))?.name_ar);
const liveWorks = (full) => ['projects', 'initiatives', 'products'].flatMap(t => (full[t] || []).filter(r => !r.deleted_at && r.status !== 'archived').map(r => ({ value: S(r.id), label: S(r.name || r.name_ar), tb: t })))
  .sort((a, b) => a.label.localeCompare(b.label, 'ar'));
const crumbs = (extra = '') => `<nav class="breadcrumb"><a href="#admin?tab=workbench">الأدوات</a><span class="sep">›</span><a href="#workbench">الورشة</a><span class="sep">›</span>${extra ? `<a href="#workshops">ورش العمل</a><span class="sep">›</span><span class="current">${esc(extra)}</span>` : '<span class="current">ورش العمل</span>'}</nav>`;

/* الورشة في النطاق: بمجلسها إن وُجد، وإلا بجهتها (كيان النطاق أو كيانات مجالسه)؛ بلا مجلس ولا جهة ⇒ ظاهرة */
function wsInScope(store, w, scope) {
  const ids = scopeCouncilIds(store, scope);
  if (!ids.length) return true;
  if (w.council_id) return councilInScope(store, w.council_id, ids);
  if (!w.org_id) return true;
  if (scope.orgId) return S(w.org_id) === S(scope.orgId);
  return ids.some(id => S(store.orgOf?.(id)?.id ?? (store.councils || []).find(c => S(c.id) === id)?.org_id) === S(w.org_id));
}

/* N4: «📥 الوارد من MI» تبويب في قسم «الورش» (كان في مكتبة الأرشيف) — للمالك وحده */
const miOn = (store) => isOwner(store) && !!store.adapter?.miCall;
function wsTabs(store, tab) {
  if (!miOn(store)) return '';
  return `<div class="it-tabs ws-tabs" role="tablist" aria-label="الورش">
    <button type="button" class="it-tab${tab === 'list' ? ' on' : ''}" role="tab" aria-selected="${tab === 'list'}" data-tab="list">🧩 ورش العمل</button>
    <button type="button" class="it-tab${tab === 'mi' ? ' on' : ''}" role="tab" aria-selected="${tab === 'mi'}" data-tab="mi">📥 الوارد من MI <i class="hub-n tnum">${miCounts(miCached()).new}</i></button>
    ${namesOn(store) ? `<button type="button" class="it-tab${tab === 'names' ? ' on' : ''}" role="tab" aria-selected="${tab === 'names'}" data-tab="names">👤 أسماء بلا مورد <i class="hub-n tnum">${openCount(store)}</i></button>` : ''}
  </div>`;
}
function bindWsTabs(root, router, scope) {
  root.querySelectorAll('.ws-tabs [data-tab]').forEach(b => b.addEventListener('click', () =>
    router.navigate('workshops', b.dataset.tab === 'list' ? { ...scope } : { ...scope, sub: b.dataset.tab })));
}
const MI_SCOPE = ['c', 'council', 'pf', 'brand', 'entity'];
function renderMiTab(root, store, router, params) {
  const scope = {};
  for (const k of MI_SCOPE) if (params[k]) scope[k] = params[k];
  root.innerHTML = `${crumbs('الوارد من MI')}
    <header class="app-header ws-head"><div class="lhs"><h1>📥 الوارد من MI</h1></div></header>
    ${wsTabs(store, 'mi')}<div class="ws-mi-panel"></div>`;
  bindWsTabs(root, router, scope);
  const panel = root.querySelector('.ws-mi-panel');
  if (!isOwner(store)) { panel.innerHTML = '<div class="tk-empty" data-mi="denied">الوارد من MI للمالك وحده.</div>'; return; }
  renderMiInbox(panel, store, router, params, scope);
  revealTab(root);   /* أخيراً: يقيس الصفحة، وقياسها فارغة يعيدها إلى أعلاها */
}

/* v6_116: «أسماء بلا مورد»: للمالك وحده */
function renderNamesTab(root, store, router, params) {
  const scope = {}, again = () => router.softRefresh();
  for (const k of MI_SCOPE) if (params[k]) scope[k] = params[k];
  root.innerHTML = `${crumbs('أسماء بلا مورد')}
    <header class="app-header ws-head"><div class="lhs"><h1>👤 أسماء بلا مورد</h1></div></header>
    ${wsTabs(store, 'names')}<div class="ws-names-panel"></div>`;
  bindWsTabs(root, router, scope);
  renderNamesPanel(root.querySelector('.ws-names-panel'), store, again);
  revealTab(root);
}

export function renderWorkshops(root, store, router, params = {}) {
  openNames(store, () => router.softRefresh());
  if (params.sub === 'names' && !params.id) return renderNamesTab(root, store, router, params);
  if (params.sub === 'mi' && !params.id) return renderMiTab(root, store, router, params);
  if (!store.full?.features?.workshops) {
    root.innerHTML = `${crumbs()}<div class="tk-setup">لتفعيل ورش العمل طبّق ترحيل <code>v6_98_workshops.sql</code> ثم أعد التحميل.</div>`;
    return;
  }
  if (params.id) return renderOne(root, store, router, params);
  const full = store.full;
  const f = { q: S(params.wq), org: S(params.wo), status: S(params.wst) };
  const scope = currentScope(store);
  const all = workshops(store).filter(w => wsInScope(store, w, scope));
  const rows = filterWorkshops(all, f);
  const go = (patch) => { const p = { wq: f.q, wo: f.org, wst: f.status, ...patch }; for (const k of Object.keys(p)) if (!p[k]) delete p[k]; router.navigate('workshops', p); };
  const mis = isOwner(store) ? miCached().filter(r => r.state === 'imported') : [];
  root.innerHTML = `${crumbs()}
    <header class="app-header ws-head"><div class="lhs"><h1>🧩 ورش العمل</h1>
      <p class="tk-sub">ابدأ ورشة، الصق محضرها أو أرفق ملفاتها، ثم رتّب ما ذُكر في ستة أعمدة واعتمد ما يدخل المنصة.</p></div>
      <div class="rhs">${canEdit(store) ? `<button class="btn primary" data-ws="new">＋ ورشة جديدة</button>
        ${mis.length ? '<button class="btn" data-ws="from-mi">📥 من اجتماع MI…</button>' : ''}` : ''}</div></header>
    ${wsTabs(store, 'list')}
    <div class="lib-bar ws-bar">
      <label class="sx-search lib-search"><span aria-hidden="true">🔍</span><input type="search" data-ws="q" placeholder="ابحث في الورش وبطاقاتها" value="${attr(f.q)}" aria-label="ابحث في الورش"></label>
      <label class="ws-sel">الجهة <select data-ws="org">${orgOpts(full).map(o => `<option value="${attr(o.value)}"${o.value === f.org ? ' selected' : ''}>${esc(o.value ? o.label : 'الكل')}</option>`).join('')}</select></label>
      <div class="lib-chips" role="group" aria-label="الحالة">${[['', 'الكل'], ['draft', 'جارية'], ['done', 'منتهية']].map(([k, l]) => `<button type="button" class="chip${f.status === k ? ' on' : ''}" aria-pressed="${f.status === k}" data-ws-st="${k}">${l}</button>`).join('')}</div>
      <span class="lib-count muted">${rows.length} من ${all.length}</span>
    </div>${scope.label?.kind && scope.label.kind !== 'all' ? `<p class="muted ws-scope-note">ضمن النطاق: ${esc(S(scope.label.text).replace(/^●\s*/, ''))}</p>` : ''}
    <div class="ws-grid">${!all.length ? '<div class="tk-empty" data-ws="empty">لا ورش بعد. ابدأ أول ورشة.</div>'
      : !rows.length ? '<div class="tk-empty">لا ورشة تطابق البحث.</div>'
      : rows.map(w => { const c = wsCounts(w); return `<a class="lib-card ws-card" href="#workshop?id=${attr(encodeURIComponent(w.id))}" data-ws-card="${attr(w.id)}">
        <header class="lib-card-h"><h5>${esc(w.title)}</h5><span class="ws-st ${w.status}">${w.status === 'done' ? 'منتهية' : 'جارية'}</span></header>
        <p class="lib-meta muted">${esc([w.held_on ? dualDate(w.held_on) : '', orgName(full, w.org_id), w.source === 'mi' ? '📥 من MI' : ''].filter(Boolean).join(' · '))}</p>
        <p class="lib-counts tnum">${WS_COLS.filter(k => c[k.key]).map(k => `${k.icon} ${c[k.key]}`).join(' · ') || 'بلا بطاقات بعد'}${c.approved ? ` · ✓ ${c.approved} معتمدة` : ''}</p></a>`; }).join('')}</div>`;
  const qi = root.querySelector('[data-ws="q"]');
  let t; qi?.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { const pos = qi.selectionStart; go({ wq: qi.value });
    setTimeout(() => { const n = document.querySelector('[data-ws="q"]'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 0); }, 300); });
  root.querySelector('[data-ws="org"]')?.addEventListener('change', (e) => go({ wo: e.target.value }));
  root.querySelectorAll('[data-ws-st]').forEach(b => b.addEventListener('click', () => go({ wst: b.dataset.wsSt })));
  root.querySelector('[data-ws="new"]')?.addEventListener('click', () => newFlow(store, router));
  bindWsTabs(root, router, {});
  revealTab(root);
  root.querySelector('[data-ws="from-mi"]')?.addEventListener('click', () => fromMiFlow(store, router, mis));
}

function newFlow(store, router) {
  const full = store.full;
  openForm({ title: 'ورشة جديدة', confirmLabel: 'ابدأ',
    fields: [{ name: 'title', label: 'العنوان', required: true, placeholder: 'مثل: ورشة الأيتام — الجلسة الأولى' },
      { name: 'held_on', label: 'التاريخ', type: 'date', value: riyadhToday() },
      { name: 'org_id', label: 'الجهة (الكيان)', type: 'select', value: '', options: orgOpts(full) }],
    confirm: (d) => { if (!S(d.title).trim()) return false; setTimeout(async () => {
      try { const ws = await wsCreate(store, d); router.navigate('workshop', { id: ws.id }); } catch (e) { toastError(e?.message || String(e)); }
    }, 60); return true; } });
}
export async function createFromMi(store, router, row) {
  const had = workshops(store).find(w => w.mi_meeting_id && String(w.mi_meeting_id) === String(row.id));
  if (had) { router.navigate('workshop', { id: had.id }); return had; }
  const seed = fromMiMeeting(row, () => uid('wc'));
  const org = row.entity_key && row.entity_key !== 'general' ? row.entity_key : null;
  const ws = await wsCreate(store, { title: seed.title, held_on: seed.held_on, org_id: org, council_id: row.council_id || null, source: 'mi',
    extra: { mi_meeting_id: seed.mi_meeting_id, summary: seed.summary, body: seed.body, cards: seed.cards } });
  router.navigate('workshop', { id: ws.id });
  return ws;
}
function fromMiFlow(store, router, mis) {
  openForm({ title: 'ورشة من اجتماع MI', confirmLabel: 'أنشئ الورشة',
    intro: '<p class="muted">يُنقل الملخص والنص، وتنزل القرارات والتكليفات بطاقاتٍ مقترحة في عموديها.</p>',
    fields: [{ name: 'mi', label: 'الاجتماع المستورد', type: 'select', required: true, value: S(mis[0]?.id), options: mis.map(r => ({ value: S(r.id), label: `${r.title}${r.started_at ? ' · ' + S(r.started_at).slice(0, 10) : ''}` })) }],
    confirm: (d) => { setTimeout(async () => {
      try { await createFromMi(store, router, mis.find(r => S(r.id) === d.mi)); } catch (e) { toastError(e?.message || String(e)); }
    }, 60); return true; } });
}

/* ─── الورشة ─── */
function renderOne(root, store, router, params) {
  const full = store.full;
  let ws = workshopById(store, params.id);
  if (!ws) { root.innerHTML = `${crumbs('غير موجودة')}<div class="tk-empty">الورشة غير موجودة أو حُذفت. <a href="#workshops">ورش العمل</a></div>`; return; }
  if (params.view === 'summary') return renderSummary(root, store, router, ws);
  const edit = canEdit(store) && ws.status !== 'done';
  const again = () => renderOne(root, store, router, params);
  const c = wsCounts(ws);
  const tag = tagOf(store, ws);
  root.innerHTML = `${crumbs(ws.title)}
    <header class="app-header ws-head"><div class="lhs"><h1>🧩 ${esc(ws.title)}</h1>
      <p class="tk-sub" data-ws="meta">${esc([ws.held_on ? dualDate(ws.held_on) : 'بلا تاريخ', orgName(full, ws.org_id) || 'بلا جهة', ws.source === 'mi' ? '📥 من اجتماع MI' : ''].filter(Boolean).join(' · '))}
        · <span class="ws-st ${ws.status}">${ws.status === 'done' ? 'منتهية' : 'جارية'}</span></p>
      <p class="ws-tag" title="${ws.mi_meeting_id ? 'ورشة من اجتماع MI: ما يولد منها لا يحمل اسمها' : 'يُختم على كل ما يولد من الورشة'}">🏷 ${esc(tag)}</p></div>
      <div class="rhs ws-acts">
        ${edit ? '<span class="ws-ai-slot" data-ws="ai-slot"></span>' : ''}
        <a class="btn sm" href="#workshop?id=${attr(encodeURIComponent(ws.id))}&view=summary" data-ws="summary">📄 الملخص</a>
        ${canEdit(store) ? `${edit ? '<button class="btn sm" data-ws="meta-edit">✎ البيانات</button>' : ''}
          <button class="btn sm ${ws.status === 'done' ? '' : 'primary'}" data-ws="status">${ws.status === 'done' ? '↺ أعد فتحها' : '✓ أنهِ الورشة'}</button>
          <button class="btn sm ghost" data-ws="delete">حذف</button>` : ''}
      </div></header>
    <section class="ws-src" aria-label="المصدر">
      <details class="ws-src-d" data-ws="src"${(srcOpen.get(ws.id) ?? !(ws.body || ws.summary)) ? ' open' : ''}><summary>📝 المصدر: المحضر والملفات ${ws.body ? `<i class="muted">(${ws.body.length.toLocaleString('ar-SA')} حرف)</i>` : ''}</summary>
        <label class="ws-lbl">الملخص<textarea data-ws="summary-t" rows="3" ${edit ? '' : 'readonly'} placeholder="ملخص الورشة في أسطر">${esc(ws.summary)}</textarea></label>
        <label class="ws-lbl">المحضر أو النص الكامل<textarea data-ws="body" rows="8" ${edit ? '' : 'readonly'} placeholder="الصق هنا محضر الورشة أو نص التسجيل. ظلّل جملة ثم اختر عمودها لتنزل بطاقة.">${esc(ws.body)}</textarea></label>
        ${edit ? `<div class="ws-sel-bar" role="group" aria-label="أضف المحدد إلى">ظلّل نصاً ثم أضفه إلى: ${WS_COLS.map(k => `<button type="button" class="btn sm" data-ws-quote="${k.key}">${k.icon} ${esc(k.label)}</button>`).join('')}
          <button type="button" class="btn sm ghost" data-ws="suggest" title="النقاط تحت عناوين مثل «الجهات:» و«القرارات:» تنزل في أعمدتها">✨ اقترح من النقاط</button></div>` : ''}
        <div class="ws-files"><h6>الملفات</h6>
          ${(ws.files || []).length ? `<ul>${ws.files.map((f, i) => `<li><button type="button" class="linklike" data-ws-file="${i}">📎 ${esc(nm(f.name))}</button> <span class="muted">${Math.max(1, Math.round((f.size || 0) / 1024))} ك.ب</span></li>`).join('')}</ul>` : '<p class="muted">لا ملفات.</p>'}
          ${edit ? `<label class="btn sm ws-up">⬆ أرفق ملفاً<input type="file" data-ws="file" multiple accept=".txt,.md,.vtt,.srt,.pdf,.doc,.docx,audio/*,video/*" hidden></label>
            <p class="muted ws-hint">ملفات النص والترجمة (txt · md · vtt · srt) يُضاف نصها إلى المحضر تلقائياً. الصوت والـPDF يُحفظان مرجعاً؛ لتحليل التسجيل استورد الاجتماع من MI.</p>` : ''}
        </div>
      </details>
    </section>
    <p class="ws-sum muted" data-ws="counts">${c.total} بطاقة · ✓ ${c.approved} معتمدة · ${c.proposed} مقترحة${TOUCH ? ' · اضغط مطوّلاً على بطاقة ثم اختر عمودها' : ''}</p>
    <div class="ws-board" data-ws="board">${WS_COLS.map(k => colHtml(k, ws, full, edit)).join('')}</div>`;

  wireAi(root, store, () => ws, (n) => { ws = n; }, again);
  root.querySelector('[data-ws="src"]')?.addEventListener('toggle', (e) => srcOpen.set(ws.id, e.target.open));
  /* الحفظ */
  const save = async (patch, msg) => {
    try { ws = await wsSave(store, ws, patch); if (msg) toastSuccess(msg); } catch (e) { toastError(e?.message || String(e)); }
  };
  /* fn(cards) ← cards: يُطبَّق على أحدث نسخة في المتجر (لا على المرسومة) */
  const setCards = async (fn) => { try { ws = await wsMutate(store, ws, fn); } catch (e) { toastError(e?.message || String(e)); } again(); };
  root.querySelector('[data-ws="body"]')?.addEventListener('change', (e) => save({ body: e.target.value }));
  root.querySelector('[data-ws="summary-t"]')?.addEventListener('change', (e) => save({ summary: e.target.value }));
  root.querySelector('[data-ws="status"]')?.addEventListener('click', async () => {
    const done = ws.status !== 'done';
    if (done && wsCounts(ws).proposed) {
      const ok = await confirmDiff({ title: 'إنهاء الورشة', summary: `بقيت ${wsCounts(ws).proposed} بطاقة مقترحة لم تُعتمد. تبقى في الورشة مرجعاً، ويمكنك إعادة فتحها لاحقاً.`, confirmLabel: 'أنهِ الورشة' });
      if (!ok) return;
    }
    await save({ status: done ? 'done' : 'draft' }, done ? 'انتهت الورشة' : 'أُعيد فتح الورشة'); again();
  });
  root.querySelector('[data-ws="delete"]')?.addEventListener('click', async () => {
    const ok = await confirmDiff({ title: 'حذف الورشة', summary: `تُحذف الورشة «${ws.title}» وبطاقاتها. ما اعتُمد منها يبقى في المنصة.`, confirmLabel: 'احذف', danger: true });
    if (!ok) return;
    try { await wsDelete(store, ws); } catch (e) { toastError(e?.message || String(e)); return; }
    router.navigate('workshops', {});
    offerUndo(`حُذفت «${ws.title}»`, async () => { await wsSave(store, ws, { deleted_at: null }); }, () => router.navigate('workshop', { id: ws.id }));
  });
  root.querySelector('[data-ws="meta-edit"]')?.addEventListener('click', () => openForm({ title: 'بيانات الورشة', confirmLabel: 'احفظ',
    fields: [{ name: 'title', label: 'العنوان', required: true, value: ws.title }, { name: 'held_on', label: 'التاريخ', type: 'date', value: S(ws.held_on) },
      { name: 'org_id', label: 'الجهة (الكيان)', type: 'select', value: S(ws.org_id), options: orgOpts(full) }],
    confirm: (d) => { if (!S(d.title).trim()) return false; setTimeout(async () => { await save({ title: d.title.trim(), held_on: d.held_on || null, org_id: d.org_id || null }); again(); }, 60); return true; } }));
  root.querySelectorAll('[data-ws-file]').forEach(b => b.addEventListener('click', async () => {
    try { const url = await wsFileUrl(store, ws.files[Number(b.dataset.wsFile)].path); if (url) window.open(url, '_blank', 'noopener'); else toastInfo('الملف غير متاح على هذا الجهاز'); }
    catch (e) { toastError(e?.message || String(e)); }
  }));
  root.querySelector('[data-ws="file"]')?.addEventListener('change', async (e) => {
    const files = [...e.target.files]; let body = ws.body; const meta = [...(ws.files || [])]; const n0 = meta.length;
    for (const f of files) {
      try {
        const up = await wsUpload(store, ws, f);   /* الرفع أولاً: إن فشل لا يُضاف نصه وحده */
        if (TEXT_EXT.test(f.name)) body = [body, `── ${f.name} ──`, cleanTranscript(f.name, await f.text())].filter(Boolean).join('\n\n');
        meta.push(up);
      } catch (err) { toastError(`${f.name}: ${err?.message || err}`); }
    }
    await save({ files: meta, body, source: ws.source === 'manual' && files.length ? 'file' : ws.source }, meta.length > n0 ? `أُرفق ${meta.length - n0} ملف` : '');
    again();
  });
  root.querySelectorAll('[data-ws-quote]').forEach(b => b.addEventListener('click', () => {
    const ta = root.querySelector('[data-ws="body"]');
    const q = ta ? ta.value.slice(ta.selectionStart, ta.selectionEnd).trim() : '';
    cardForm(store, ws, b.dataset.wsQuote, { quote: q }, setCards);
  }));
  root.querySelector('[data-ws="suggest"]')?.addEventListener('click', async () => {
    const text = root.querySelector('[data-ws="body"]')?.value || ws.body;
    const sug = suggestFromText([ws.summary, text].join('\n'), ws.cards, () => uid('wc'));
    if (!sug.length) { toastInfo('لم أجد نقاطاً جديدة. اكتب النقاط بـ«- » تحت عناوين مثل «الجهات:» و«القرارات:».'); return; }
    const ok = await confirmDiff({ title: 'اقتراح من النقاط', summary: `ستنزل ${sug.length} بطاقة مقترحة. لا يدخل شيء المنصة قبل اعتمادها.`,
      items: WS_COLS.filter(k => sug.some(s => s.col === k.key)).map(k => ({ head: `${k.icon} ${k.label}`, plus: sug.filter(s => s.col === k.key).map(s => s.title) })), confirmLabel: 'أنزلها' });
    if (!ok) return;
    await setCards((cards) => { for (const s of sug) cards = addCard(cards, s); return cards; });
  });

  /* اللوحة */
  root.querySelectorAll('[data-ws-add]').forEach(b => b.addEventListener('click', () => cardForm(store, ws, b.dataset.wsAdd, {}, setCards)));
  root.querySelectorAll('[data-ws-col]').forEach(zone => { if (edit) wireDropZone(zone, ['ws-card'], (p, e) => {
    const before = e?.target?.closest?.('[data-ws-c]')?.dataset.wsC || null;
    setCards((cards) => { try { return moveCard(cards, p.id, zone.dataset.wsCol, before !== p.id ? before : null); } catch (err) { toastError(err.message); return cards; } });
  }); });
  root.querySelectorAll('[data-ws-c]').forEach(el => {
    const card = ws.cards.find(x => x.id === el.dataset.wsC);
    if (edit && card.state !== 'approved') wireDraggable(el, { type: 'ws-card', id: card.id });
  });
  root.querySelectorAll('[data-ws-move]').forEach(sel => sel.addEventListener('change', () => {
    setCards((cards) => { try { return moveCard(cards, sel.dataset.wsMove, sel.value); } catch (err) { toastError(err.message); return cards; } });
  }));
  root.querySelectorAll('[data-ws-act]').forEach(b => b.addEventListener('click', () => {
    const card = ws.cards.find(x => x.id === b.dataset.id);
    const act = b.dataset.wsAct;
    if (act === 'edit') return cardForm(store, ws, card.col, card, setCards);
    if (act === 'drop') return setCards((cards) => patchCard(cards, card.id, { state: 'dropped' }));
    if (act === 'restore') return setCards((cards) => patchCard(cards, card.id, { state: 'proposed' }));
    if (act === 'del') { setCards((cards) => removeCard(cards, card.id)); offerUndo('حُذفت البطاقة', async () => { ws = await wsMutate(store, ws, (cards) => cards.some(c => c.id === card.id) ? cards : [...cards, card]); }, again); return; }
    if (act === 'approve') { b.disabled = true; setTimeout(() => { b.disabled = false; }, 1500); return approveFlow(store, router, ws, card, again, (n) => { ws = n; }); }
    if (act === 'open') return openResult(router, card);
    if (act === 'match') return matchForm(store, ws, card, setCards);
  }));
}

function colHtml(k, ws, full, edit) {
  const cards = cardsIn(ws.cards || [], k.key);
  return `<section class="ws-col" data-ws-col="${k.key}" aria-label="${attr(k.label)}">
    <header class="ws-col-h"><h3>${k.icon} ${esc(k.label)} <i class="hub-n tnum">${cards.filter(c => c.state !== 'dropped').length}</i></h3>
      ${edit ? `<button type="button" class="btn sm ghost" data-ws-add="${k.key}" aria-label="أضف بطاقة إلى ${attr(k.label)}">＋</button>` : ''}</header>
    <p class="ws-col-hint muted">${esc(k.hint)}</p>
    <div class="ws-cards">${cards.map(c => cardHtml(c, full, edit)).join('') || '<p class="ws-empty muted">اسحب بطاقة إلى هنا أو أضف واحدة.</p>'}</div>
  </section>`;
}
function resultLabel(c, full) {
  const r = c.result; if (!r) return '';
  if (r.table === 'entities') return `${r.linked ? '🔗 الجهة الموجودة' : '＋ جهة جديدة'}: ${S((full.entities || []).find(e => S(e.id) === r.id)?.name_ar) || c.title}`;
  if (r.table === 'decisions') return `⚖️ في سجل القرارات${r.itemId ? ' على «' + S(['projects', 'initiatives', 'products'].flatMap(t => full[t] || []).find(x => S(x.id) === r.itemId)?.name) + '»' : ''}`;
  if (r.table === 'tasks') return '✅ في المهام';
  if (r.table === 'individuals') {
    /* G: الانتماء من السجل الحي (قد صار داخلياً بعد الاعتماد)، لا نص ثابت */
    const p = (full.individuals || []).find(x => S(x.id) === r.id);
    return `${r.linked ? '🔗 الفرد الموجود' : '👤 فرد جديد'}${p ? ` (${affLabel(p.affiliation)})` : ''}: ${S(p?.name_ar) || c.title}`;
  }
  const w = ['projects', 'initiatives', 'products'].flatMap(t => full[t] || []).find(x => S(x.id) === r.id);
  return `${r.linked ? '🔗 مرتبط بـ' : r.table === 'projects' ? '🏗 مشروع جديد:' : '🚀 مبادرة جديدة:'} «${S(w?.name) || c.title}»`;
}
function cardHtml(c, full, edit) {
  const other = COL_KEYS.filter(k => k !== c.col);
  return `<article class="ws-c ${c.state}" data-ws-c="${attr(c.id)}" tabindex="0" aria-label="${attr(c.title)}">
    <h4>${esc(c.title)}</h4>
    ${c.note ? `<p class="ws-note">${esc(c.note)}</p>` : ''}
    ${c.quote && c.quote !== c.title ? `<blockquote class="ws-q">«${esc(c.quote.slice(0, 240))}»</blockquote>` : ''}
    ${aiHtml(c, edit)}
    ${c.owner || c.due ? `<p class="ws-meta muted">${esc([c.owner, c.due ? dualDate(c.due) : ''].filter(Boolean).join(' · '))}</p>` : ''}
    <p class="ws-state"><span class="ws-chip ${c.state}">${CARD_STATES[c.state]}</span>${c.state === 'approved' ? ` <button type="button" class="linklike" data-ws-act="open" data-id="${attr(c.id)}">${esc(resultLabel(c, full))}</button>` : ''}</p>
    ${edit ? `<div class="ws-c-acts">
      ${c.state === 'proposed' ? `<button type="button" class="btn sm primary" data-ws-act="approve" data-id="${attr(c.id)}">اعتمد…</button>
        <select class="ws-move" data-ws-move="${attr(c.id)}" aria-label="انقل «${attr(c.title)}» إلى"><option value="${c.col}">انقل إلى…</option>${other.map(k => `<option value="${k}">${colOf(k).icon} ${esc(colOf(k).label)}</option>`).join('')}</select>
        <button type="button" class="btn sm ghost" data-ws-act="edit" data-id="${attr(c.id)}" aria-label="عدّل">✎</button>
        <button type="button" class="btn sm ghost" data-ws-act="drop" data-id="${attr(c.id)}">أسقط</button>` : ''}
      ${c.state === 'dropped' ? `<button type="button" class="btn sm ghost" data-ws-act="restore" data-id="${attr(c.id)}">أعِدها</button>
        <button type="button" class="btn sm ghost" data-ws-act="del" data-id="${attr(c.id)}" aria-label="احذف">🗑</button>` : ''}
    </div>` : ''}
  </article>`;
}
function openResult(router, c) {
  const r = c.result; if (!r) return;
  if (['projects', 'initiatives', 'products'].includes(r.table)) router.navigate('item', { id: r.id });
  else if (r.table === 'decisions' && r.itemId) router.navigate('item', { id: r.itemId });
  else if (r.table === 'tasks') router.navigate('tasks', {});
  else if (r.table === 'entities') router.navigate('workbench', {});
  else if (r.table === 'individuals') router.navigate('resources', {});
}

function cardForm(store, ws, col, card = {}, setCards) {
  const isNew = !card.id;
  const k = colOf(col);
  openForm({ title: isNew ? `بطاقة في «${k.label}»` : 'تعديل البطاقة', confirmLabel: isNew ? 'أضف' : 'احفظ',
    intro: card.quote ? `<blockquote class="ws-q">«${esc(card.quote.slice(0, 400))}»</blockquote>` : '',
    fields: [{ name: 'title', label: 'العنوان', required: true, value: card.title || (card.quote || '').slice(0, 120) },
      { name: 'note', label: 'ملاحظة', type: 'textarea', value: card.note || '' },
      ...(col === 'tasks' ? [{ name: 'owner', label: 'المسؤول', value: card.owner || '' }, { name: 'due', label: 'التاريخ', type: 'date', value: card.due || '' }] : [])],
    confirm: (d) => {
      if (!S(d.title).trim()) return false;
      try {
        const nc = isNew ? newCard(col, { id: uid('wc'), title: d.title, note: d.note, quote: card.quote, owner: d.owner, due: d.due }) : null;
        const patch = { title: S(d.title).trim(), note: S(d.note).trim(), ...(col === 'tasks' ? { owner: d.owner || null, due: d.due || null } : {}) };
        setTimeout(() => setCards((cards) => nc ? addCard(cards, nc) : patchCard(cards, card.id, patch)), 30);
      } catch (e) { toastError(e.message); return false; }
      return true;
    } });
}

async function approveFlow(store, router, ws, card, again, setWs) {
  if (card.col === 'people' || card.col === 'tasks') await ensureNames(store, { fresh: true });
  const full = store.full, isMi = !!ws.mi_meeting_id;   /* ما يولد من اجتماع MI لا يحمل اسم الورشة (workshop-actions.js) */
  const works = liveWorks(full);
  /* P1b (task-03): الموطن والاقتراح من كيان الورشة ومجلسها، ولا يُختار أول عمل أو محفظة في القائمة */
  const at = { orgId: ws.org_id || null, councilId: ws.council_id || null };
  const near = worksWithin(full, works, { orgId: at.orgId });
  const run = async (opts, preview) => {
    const wait = confirmDiff({ title: 'معاينة الاعتماد', summary: preview.summary, items: preview.items || [], note: preview.note || '', confirmLabel: 'اعتمد' });
    const who = card.col === 'tasks' && namesOn(store) ? ownerIn(namesNow(store), eventKeyOf(ws), card.owner).person : null;
    const sf = card.col === 'tasks' ? shareInModal(store, () => ({ ...(opts.itemId ? { link_level: 'item', link_id: S(opts.itemId) } : {}), assignee: who?.name_ar || card.owner || null, ...(who ? { assignee_individual_id: S(who.id) } : {}) })) : null;
    if (!(await wait)) return;
    let res;
    try { res = card.col === 'tasks' ? await approveTaskCard(store, ws, card, opts, sf?.patch() || {}) : await approveCard(store, ws, card, opts); } catch (e) { toastError(e?.message || String(e)); return; }
    setWs(res.ws); again();
    const msg = card.col === 'decisions' ? 'سُجّل القرار (السجل لا يُحذف منه؛ يُصحَّح بـ«تصحيح»)' : `اعتُمدت البطاقة${res.kept === false ? `.${NOT_KEPT}` : ''}`;
    if (card.col === 'decisions') toastSuccess(msg);
    else offerUndo(msg, async () => { setWs(await unapproveCard(store, res.ws, card, res.created)); }, again);
  };
  if (card.col === 'people') {
    const q = cardQuestion(store, ws, card), linked = q?.x.state === 'linked' ? q.now.people.find(p => S(p.id) === S(q.x.row.individual_id)) : null;
    if (q) {
      const pick = linked ? (await confirmDiff({ title: 'معاينة الاعتماد', summary: `«${card.title}» في الموارد هو «${linked.name_ar}» كما أكدت، فيُربط به ولا يُكرَّر.`,
        items: [{ head: card.title, plus: [linked.name_ar] }], confirmLabel: 'اعتمد' }) ? { personId: linked.id } : null) : await askCardPerson(store, q, card);
      if (!pick) return;
      let res;
      try { res = await approvePersonCard(store, ws, card, { ...pick, was: decisionOf(q.x) }); } catch (e) { toastError(e?.message || String(e)); return; }
      setWs(res.ws); again();
      return offerUndo(!res.linked ? 'اعتُمدت البطاقة، ولم يُحفظ الاسم. اربطه من «أسماء بلا مورد».'
        : `اعتُمدت البطاقة، ورُبط «${card.title}» بـ«${res.person.name_ar}»${res.moved ? `، ${res.moved === 2 ? 'وانتقلت مهمتان' : `وانتقلت ${count(res.moved, 'task')}`} إلى ملفه` : ''}.`, async () => { setWs(await res.undo(store)); }, again);
    }
    const hit = matchedTarget(card, full.individuals || [], 'individual');
    return run({}, hit ? { summary: `«${card.title}» موجود في الموارد باسم «${hit.name_ar}»، فيُربط به ولا يُكرَّر.` }
      : { summary: `سيُضاف فرد خارجي جديد «${card.title}» إلى الموارد${isMi ? '' : '، موسوماً بالورشة'}.`, items: [{ head: card.title, plus: ['فرد خارجي جديد'] }] });
  }
  if (card.col === 'entities') {
    const hit = matchedTarget(card, full.entities || [], 'entity');
    return run({}, hit ? { summary: `«${card.title}» موجودة في الجهات باسم «${hit.name_ar}»، فتُربط بها ولا تُكرَّر.` }
      : { summary: `ستُضاف جهة جديدة «${card.title}» إلى الجهات (مجمّع الورشة)${isMi ? '' : '، موسومة بالورشة'}.`, items: [{ head: card.title, plus: ['جهة جديدة'] }] });
  }
  if (card.col === 'tasks' || card.col === 'decisions') {
    const guess = aiWork(card, works) || matchWork(near.map(w => ({ id: w.value, name: w.label })), card.title);
    if (card.col === 'decisions' && !works.length) { toastError('لا عمل حياً يُسجَّل عليه القرار'); return; }
    const now = card.col === 'tasks' ? namesOrBlank(store) : null, own = now ? ownerIn(now, eventKeyOf(ws), card.owner) : null;
    const unsure = own && !own.person && !own.unconfirmed.length && S(card.owner).trim() ? [S(card.owner).trim()] : own?.unconfirmed || [];   /* نص بلا اسم (بريد): لا يظهر لمجلس */
    const owner = own?.person ? (own.heard === own.person.name_ar ? own.heard : `${own.person.name_ar} (ورد «${own.heard}»)`) : card.owner;
    return openForm({ title: card.col === 'tasks' ? 'اعتماد مهمة' : 'اعتماد قرار', confirmLabel: 'معاينة…',
      intro: `<p class="ws-q">«${esc(card.title)}»</p>`,
      fields: [{ name: 'item', label: card.col === 'tasks' ? 'العمل المرتبط (اختياري)' : 'على أي عمل؟', type: 'select', required: card.col === 'decisions',
        value: S(guess?.id || ''), options: [{ value: '', label: card.col === 'tasks' ? '— بلا —' : 'اختر العمل…' }, ...works] }],
      confirm: (d) => { setTimeout(() => run({ itemId: d.item || null }, { summary: card.col === 'tasks'
        ? `ستُضاف مهمة «${card.title}»${d.item ? ` مرتبطة بـ«${works.find(w => w.value === d.item)?.label}»` : ''}${owner ? ` للمسؤول ${owner}` : ''}.`
        : `سيُسجَّل القرار على «${works.find(w => w.value === d.item)?.label}».`, note: unsureNote(unsure) }), 60); return true; } });
  }
  /* الأعمال والأفكار: اربط بالموجود أو أنشئ مبادرة/مشروعاً */
  const pfs = targetOptions(full);
  const home = homeChoices(full, pfs, at);
  const guess = aiWork(card, works) || matchWork(near.map(w => ({ id: w.value, name: w.label })), card.title);
  openForm({ title: card.col === 'ideas' ? 'حوّل الإطار إلى عمل' : 'اعتماد عمل', confirmLabel: 'معاينة…',
    intro: `<p class="ws-q">«${esc(card.title)}»</p>${guess ? `<p class="muted">يشبه عملاً موجوداً: «${esc(nm(guess.name))}».</p>` : ''}`,
    fields: [{ name: 'mode', label: 'ماذا تريد؟', type: 'select', value: guess && card.col === 'works' ? 'link' : 'create',
        options: [{ value: 'create', label: 'أنشئ عملاً جديداً' }, ...(works.length ? [{ value: 'link', label: 'اربط بعمل موجود' }] : [])] },
      { name: 'table', label: 'النوع (للجديد)', type: 'select', value: 'initiatives', options: [{ value: 'initiatives', label: '🚀 مبادرة: إطار وخطة تنفيذية' }, { value: 'projects', label: '🏗 مشروع: جدول زمني وحزم عمل' }] },
      { name: 'pf', label: 'تحت ماذا؟ (الكيان · المجلس · المحفظة)', type: 'select', value: home.value, options: home.options,
        help: orgName(full, ws.org_id) ? `محافظ «${orgName(full, ws.org_id)}» (كيان الورشة) أولاً.` : 'الورشة بلا كيان: اختر المحفظة بنفسك.' },
      ...(works.length ? [{ name: 'item', label: 'العمل الموجود (للربط)', type: 'select', value: S(guess?.id || ''), options: [{ value: '', label: 'اختر العمل…' }, ...works] }] : [])],
    confirm: (d) => {
      if (d.mode === 'create' && !d.pf) { if (!fieldError('pf', 'اختر المحفظة التي يُنشأ فيها العمل')) toastError('اختر المحفظة'); return false; }
      if (d.mode === 'link' && !d.item) { if (!fieldError('item', 'اختر العمل الذي تُربط به البطاقة')) toastError('اختر العمل'); return false; }
      const where = pfs.find(p => p.value === d.pf)?.label;
      setTimeout(() => run(d.mode === 'link' ? { mode: 'link', itemId: d.item } : { mode: 'create', table: d.table, portfolioId: d.pf },
        d.mode === 'link' ? { summary: `تُربط البطاقة بالعمل «${works.find(w => w.value === d.item)?.label}» ولا يُنشأ جديد.` }
          : { summary: `ستُنشأ ${d.table === 'projects' ? 'مشروعاً' : 'مبادرة'} «${card.title}» في ${where}${isMi ? '' : `، وتحمل «📍 وُلد في ${tagOf(store, ws)}»`}.`,
            items: [{ head: card.title, plus: [d.table === 'projects' ? 'مشروع جديد' : 'مبادرة جديدة', where] }] }), 60);
      return true;
    } });
}

/* ─── W2: التحليل التلقائي ─── */
const aiWork = (card, works) => card.match?.kind === 'work' ? (w => w && { id: w.value, name: w.label })(works.find(w => w.value === S(card.match.id))) : null;
const pct = (c) => `${Math.round((Number(c) || 0) * 100)}٪`;
function aiHtml(c, edit) {
  if (c.origin !== 'ai') return '';
  const kind = matchKindOf(c.col);
  const chip = c.match?.none ? '🚫 بلا مطابقة: ستُنشأ جديدة' : c.match ? `🔗 مطابق لـ«${esc(c.match.label)}»` : '🔗 طابِق…';
  const canPick = edit && c.state === 'proposed' && kind;
  return `<p class="ws-ai-row"><span class="ws-ai" data-ws-conf="${attr(c.confidence)}" title="${attr(confidenceLabel(c.confidence))}">✨ ${pct(c.confidence)}<span class="sr-only"> ${esc(confidenceLabel(c.confidence))}</span></span>
    ${canPick ? `<button type="button" class="ws-match${c.match && !c.match.none ? ' on' : ''}" data-ws-act="match" data-id="${attr(c.id)}" aria-label="${attr(c.match?.label ? 'غيّر المطابقة: ' + c.match.label : 'اختر مطابقة')}">${chip}</button>`
      : c.match ? `<span class="ws-match${c.match.none ? '' : ' on'}">${chip}</span>` : ''}</p>`;
}
function matchForm(store, ws, card, setCards) {
  const kind = matchKindOf(card.col);
  const src = matchSources(store.full);
  const list = kind === 'entity' ? src.entities : kind === 'individual' ? src.individuals : src.works;
  const opts = list.map(r => ({ value: S(r.id), label: S(r.name_ar || r.name) })).filter(o => o.label).sort((a, b) => a.label.localeCompare(b.label, 'ar'));
  openForm({ title: 'المطابقة', confirmLabel: 'احفظ',
    intro: `<p class="ws-q">«${esc(card.title)}»</p><p class="muted">اختر ما يطابق البطاقة في المنصة، أو «بلا مطابقة» لتُنشأ جديدة عند الاعتماد.</p>`,
    fields: [{ name: 'm', label: kind === 'entity' ? 'الجهة' : kind === 'individual' ? 'الفرد' : 'العمل', type: 'select', value: S(card.match?.none ? '' : card.match?.id || ''),
      options: [{ value: '', label: '— بلا مطابقة —' }, ...opts] }],
    confirm: (d) => {
      const o = opts.find(x => x.value === d.m);
      setTimeout(async () => { try { await aiSetMatch(store, ws, card.id, o ? { id: o.value, kind, label: o.label, score: 1 } : { none: true }); } catch (e) { toastError(e?.message || String(e)); } setCards((c) => c); }, 30);
      return true;
    } });
}
/* الزر: يظهر بعد الفحص (المفتاح مضبوط) لمن يكتب؛ دون اتصال معطّل برسالة واضحة */
function wireAi(root, store, getWs, setWs, again) {
  const slot = root.querySelector('[data-ws="ai-slot"]');
  if (!slot) return;
  const fill = (enabled) => {
    if (!slot.isConnected) return false;
    if (!enabled) { slot.innerHTML = ''; return true; }
    const online = store.online !== false;
    const batch = aiLastBatch(getWs());
    const undoN = batch ? (getWs().cards || []).filter(c => c.ai_batch === batch && c.state === 'proposed').length : 0;
    slot.innerHTML = `<button type="button" class="btn sm primary" data-ws="analyze"${online ? '' : ' disabled aria-describedby="ws-ai-off"'}>✨ حلّل</button>
      ${undoN ? `<button type="button" class="btn sm ghost" data-ws="ai-undo" title="يزيل مقترحات آخر تحليل التي لم تُعتمد">↶ تراجع عن التحليل (${undoN})</button>` : ''}
      ${online ? '' : '<span class="ws-ai-off muted" id="ws-ai-off" data-ws="ai-off">دون اتصال: التحليل يحتاج الشبكة</span>'}`;
    slot.querySelector('[data-ws="analyze"]')?.addEventListener('click', async (e) => {
      const b = e.currentTarget; b.disabled = true; b.setAttribute('aria-busy', 'true'); b.textContent = '⏳ يحلّل…';
      try {
        const body = root.querySelector('[data-ws="body"]');
        if (body && body.value !== S(getWs().body)) setWs(await wsSave(store, getWs(), { body: body.value }));
        const r = await aiAnalyze(store, getWs());
        setWs(r.ws);
        if (r.failed) toastInfo(`حُلّل ${r.chunks - r.failed} من ${r.chunks} أجزاء؛ تعذّر الباقي (ردّ مقطوع أو غير صالح).`);
        if (r.added) toastSuccess(`نزلت ${r.added} بطاقة مقترحة من التحليل. لا يدخل شيء المنصة قبل اعتمادها.`);
        else toastInfo('لا جديد: كل ما وجده التحليل موجود في اللوحة.');
      } catch (err) { toastError(err?.message || String(err)); }
      again();
    });
    slot.querySelector('[data-ws="ai-undo"]')?.addEventListener('click', async () => {
      try { const r = await aiUndo(store, getWs()); setWs(r.ws); toastSuccess(`أُزيلت ${r.removed} بطاقة مقترحة من آخر تحليل`); } catch (err) { toastError(err?.message || String(err)); }
      again();
    });
    return true;
  };
  /* المستمع دائماً: عند عودة الاتصال يُعاد الفحص (الفاشل لا يُحفظ) */
  const re = () => { if (!slot.isConnected) { removeEventListener('online', re); removeEventListener('offline', re); return; } aiProbe(store).then(fill); };
  addEventListener('online', re); addEventListener('offline', re);
  aiProbe(store).then(fill);
}

/* ─── الملخص (للطباعة والنسخ) ─── */
function renderSummary(root, store, router, ws) {
  const full = store.full;
  const name = (c) => resultLabel(c, full);
  const c = wsCounts(ws);
  root.innerHTML = `${crumbs(ws.title)}
    <article class="ws-print" data-ws="print">
      <header><h1>ملخص ورشة: ${esc(ws.title)}</h1>
        <p class="muted">${esc([ws.held_on ? dualDate(ws.held_on) : '', orgName(full, ws.org_id)].filter(Boolean).join(' · '))} · ${c.total} بطاقة، ${c.approved} معتمدة</p></header>
      ${ws.summary ? `<section><h2>الملخص</h2>${readerHtml(ws.summary)}</section>` : ''}
      ${WS_COLS.map(k => { const cards = cardsIn(ws.cards || [], k.key).filter(x => x.state !== 'dropped'); return cards.length ? `<section><h2>${k.icon} ${esc(k.label)} (${cards.length})</h2><ul>
        ${cards.map(x => `<li><b>${esc(x.title)}</b>${x.state === 'approved' ? ` <span class="ws-chip approved">${esc(name(x))}</span>` : ' <span class="ws-chip proposed">مقترحة</span>'}${x.note ? `<br><span class="muted">${esc(x.note)}</span>` : ''}</li>`).join('')}</ul></section>` : ''; }).join('')}
      ${(ws.files || []).length ? `<section><h2>الملفات</h2><ul>${ws.files.map(f => `<li>📎 ${esc(nm(f.name))}</li>`).join('')}</ul></section>` : ''}
      <footer class="muted">🏷 ${esc(tagOf(store, ws))}</footer>
    </article>
    <div class="ws-print-acts no-print"><button class="btn primary" data-ws="print-btn">🖨 اطبع</button>
      <button class="btn" data-ws="copy">📋 انسخ نصاً</button>
      <a class="btn ghost" href="#workshop?id=${attr(encodeURIComponent(ws.id))}">← عودة إلى الورشة</a></div>`;
  root.querySelector('[data-ws="print-btn"]').addEventListener('click', () => { noteExport(store.adapter, 'workshop', 'print'); window.print(); });
  root.querySelector('[data-ws="copy"]').addEventListener('click', async (e) => {
    const text = summaryText(ws, { orgName: orgName(full, ws.org_id), date: ws.held_on ? dualDate(ws.held_on) : '', resultName: name });
    try { await navigator.clipboard.writeText(text); e.target.textContent = '✓ نُسخ'; } catch { toastInfo('تعذّر النسخ'); }
  });
}
