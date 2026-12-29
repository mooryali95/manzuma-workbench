/**
 * components/mi-inbox.js · «📥 الوارد من MI» داخل «الإدارة ← الأرشيف والمحذوفات» (المالك وحده)
 * القائمة بحالاتها (جديد / مستورد / متجاهَل)، وفلاتر في الرابط (mq/me/ms/mf/mt، وmid لاجتماع واحد)، والقارئ و«استماع»،
 * و«استورد…» بالجهة والربط بمعاينة و«تراجع»، و«تجاهل»/«أرجِع» والتحديد المتعدد،
 * وبعد الاستيراد: اعتماد القرارات المقترحة (على عمل) والتكليفات (إلى المهام).
 * دون اتصال: القراءة من المحفوظ، والأفعال تُرفض برسالة (لا تُجدول).
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { openForm, fieldError } from './modal.js';
import { homeChoices, worksWithin, PICK_PF } from '../home-choices.js';   /* P1b */
import { resolveHome } from '../hierarchy-model.js';
import { confirmDiff } from './impact-dialog.js';
import { shareInModal } from './share-field.js';
import { toastError, toastSuccess, toastInfo, navSeq } from './toast.js';
import { offerUndo } from './undo.js';
import { dualDate, dateTime } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { MI_STATES, GENERAL, miParams, miQuery, miEntities, miBadge, defaultEntity, entityName, filterMi, miCounts, durationAr, pending } from '../mi-model.js';
import { nameText } from '../person-names-model.js';
import { miClearCache, miCached, miCacheAt, miRefresh, miDetail, miAudio, miImport, miSetState, miUndoImport, miApproveDecision, miUndoActions, miPushEntities } from '../mi-actions.js';
import { namesNow, namesOrBlank, namesPhase, namesOn, ensureNames, openNames, approveMiActions, ownerIn, openCount, NOT_KEPT } from '../person-names-actions.js';   /* v6_116 */
import { miNamesHtml, bindMiNames, NAMES_SETUP } from './person-names.js';
import { readerHtml } from './library-panel.js';
import { inOneOp } from '../one-op.js';
import { isOwner } from '../person-model.js';

let landed = -1;
let synced = false;   /* مزامنة واحدة عند أول فتح في الجلسة، ثم «تحديث» */

const S = (v) => (v == null ? '' : String(v));
const live = (r) => r && !r.deleted_at && r.status !== 'archived';
function works(full = {}) {
  const out = [];
  for (const tb of ['projects', 'initiatives', 'products']) for (const r of full[tb] || []) if (live(r)) out.push({ value: S(r.id), label: S(r.name || r.name_ar), tb });
  return out.sort((a, b) => a.label.localeCompare(b.label, 'ar'));
}
const councilsOf = (full, org) => (full.councils || []).filter(c => live(c) && (!org || org === GENERAL || S(c.org_id) === S(org)));
const portfoliosOf = (full, council) => (full.portfolios || []).filter(p => live(p) && (!council || S(p.council_id) === S(council)));
const nameOf = (rows, id) => S(rows.find(r => S(r.id) === S(id))?.name || rows.find(r => S(r.id) === S(id))?.name_ar);

export function renderMiInbox(panel, store, router, params = {}, scope = {}) {
  const full = store.full || {};
  if (!isOwner(store)) { miClearCache(); panel.innerHTML = '<div class="tk-empty" data-mi="denied">الوارد من MI للمالك وحده.</div>'; return; }
  if (!store.adapter?.miCall) { panel.innerHTML = '<div class="tk-empty">اجتماعات MI غير متاحة في هذا الوضع.</div>'; return; }
  const f = miParams(params);
  const all = miCached();
  const counts = miCounts(all);
  const rows = filterMi(all, f, full);
  if (f.mid && rows[0]) f.state = rows[0].state || 'new';   /* اجتماع واحد: تبويب حالته */
  openNames(store, () => router.softRefresh?.());
  const now = namesNow(store);
  const ents = miEntities(full);
  const online = store.online;
  const at = miCacheAt();
  const go = (patch) => router.navigate('workshops', { ...scope, sub: 'mi', ...miQuery({ ...f, mid: '', ...patch }) })   /* N4: في قسم «الورش» */;
  const again = () => {
    renderMiInbox(panel, store, router, params, scope);
    const n = document.querySelector('[data-tab="mi"] .hub-n'); if (n) n.textContent = String(miCounts(miCached()).new);
    const w = document.querySelector('[data-tab="names"] .hub-n'); if (w) w.textContent = String(openCount(store));
  };
  const toggle = (arr, v) => arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v];
  const active = f.q || f.entities.length || f.from || f.to;

  panel.innerHTML = `
    <div class="mi-head">
      <p class="tk-sub mi-lead">اجتماعاتك المسجّلة في MI تصل هنا. اختر ما يُعدّ ورشة أو اجتماع مجلس فـ«استورده» إلى جهته، وتجاهل الباقي. لا يدخل شيء إلى المنصة إلا باختيارك.</p>
      <div class="mi-tools">
        <span class="muted mi-at" data-mi="at">${online ? '' : '<b class="mi-off" role="status">دون اتصال · </b>'}${at ? `آخر تحديث ${esc(dateTime(at))}` : 'لم يُحدَّث بعد'}</span>
        <button type="button" class="btn sm" data-mi="refresh" ${online ? '' : 'disabled'}>↻ تحديث</button>
        <button type="button" class="btn sm ghost" data-mi="entities" ${online ? '' : 'disabled'} title="يرسل أسماء الكيانات وأعمالها إلى MI ليقترح الجهة بدقة">أرسل الكيانات إلى MI</button>
      </div>
    </div>
    <div class="it-tabs mi-states" role="tablist" aria-label="الحالة">${Object.entries(MI_STATES).map(([k, l]) =>
      `<button type="button" class="it-tab${f.state === k ? ' on' : ''}" role="tab" aria-selected="${f.state === k}" data-mi-state="${k}">${esc(l)} <i class="hub-n tnum">${counts[k]}</i></button>`).join('')}</div>
    <div class="lib-bar mi-bar">
      <label class="sx-search lib-search"><span aria-hidden="true">🔍</span><input type="search" data-mi="q" placeholder="ابحث في العناوين والملخصات" value="${attr(f.q)}" aria-label="ابحث في الاجتماعات"></label>
      <div class="lib-chips" role="group" aria-label="الجهة">${ents.map(e => `<button type="button" class="chip${f.entities.includes(e.key) ? ' on' : ''}" aria-pressed="${f.entities.includes(e.key)}" data-mi-ent="${attr(e.key)}">${esc(nm(e.name))}</button>`).join('')}</div>
      <div class="lib-dates"><label>من <input type="date" data-mi="from" value="${attr(f.from)}"></label><label>إلى <input type="date" data-mi="to" value="${attr(f.to)}"></label></div>
      <span class="lib-count muted" data-mi="count">${f.mid ? 'اجتماع واحد · <button type="button" class="wp-link" data-mi="show-all">اعرض الكل</button>' : `${rows.length} من ${counts[f.state]}`}</span>
      ${active ? '<button type="button" class="btn sm ghost" data-mi="clear">مسح</button>' : ''}
    </div>
    ${namesPhase(store) === 'off' ? `<p class="muted pn-setup" data-names="off">${NAMES_SETUP}</p>` : ''}
    ${f.state === 'new' && rows.length && !f.mid ? `<div class="lib-bulk"><label><input type="checkbox" data-mi="all"> تحديد الكل</label>
      <button type="button" class="btn sm" data-mi="ignore-many" disabled>تجاهل المحدد</button></div>` : ''}
    <div class="mi-list">${!all.length ? `<div class="tk-empty" data-mi="empty">${online ? 'لا اجتماعات بعد. اضغط «تحديث» لجلب اجتماعاتك من MI.' : 'لا اجتماعات محفوظة على هذا الجهاز.'}</div>`
      : !rows.length && f.mid ? '<div class="tk-empty" data-mi="gone">هذا الاجتماع ليس في القائمة. <button type="button" class="wp-link" data-mi="show-all">اعرض الكل</button></div>'
      : !rows.length ? `<div class="tk-empty">لا اجتماع ${esc(MI_STATES[f.state])} يطابق الفلاتر.</div>`
      : rows.map(r => cardHtml(r, full, online, { store, now })).join('')}</div>`;
  bindMiNames(panel, store, now, again);
  /* رابط اجتماع واحد: بطاقته أمامك، مرة لكل تنقل */
  if (f.mid && rows[0] && landed !== navSeq()) {
    landed = navSeq();
    requestAnimationFrame(() => document.querySelector('.mi-card')?.scrollIntoView({ block: 'start' }));
  }
  panel.querySelectorAll('[data-mi="show-all"]').forEach(b => b.addEventListener('click', () => go({})));

  /* الفلاتر */
  const qi = panel.querySelector('[data-mi="q"]');
  let t; qi?.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => {
    const pos = qi.selectionStart; go({ q: qi.value });
    setTimeout(() => { const n = document.querySelector('[data-mi="q"]'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 0);
  }, 300); });
  panel.querySelectorAll('[data-mi-state]').forEach(b => b.addEventListener('click', () => go({ state: b.dataset.miState })));
  panel.querySelectorAll('[data-mi-ent]').forEach(b => b.addEventListener('click', () => go({ entities: toggle(f.entities, b.dataset.miEnt) })));
  panel.querySelector('[data-mi="from"]')?.addEventListener('change', (e) => go({ from: e.target.value }));
  panel.querySelector('[data-mi="to"]')?.addEventListener('change', (e) => go({ to: e.target.value }));
  panel.querySelector('[data-mi="clear"]')?.addEventListener('click', () => go({ q: '', entities: [], from: '', to: '' }));

  const refresh = async (sync = true) => {
    try {
      const r = await miRefresh(store, { sync });
      if (r.syncError) toastError('تعذّر جلب الجديد من MI: ' + r.syncError + ' (المعروض هو المحفوظ)');
      else if (sync && r.added) toastSuccess(`وصل ${r.added} اجتماع جديد`);
    } catch (e) { toastError(e?.message || String(e)); }
    if (panel.isConnected) again();
  };
  panel.querySelector('[data-mi="refresh"]')?.addEventListener('click', () => refresh(true));
  panel.querySelector('[data-mi="entities"]')?.addEventListener('click', async () => {
    try { await miPushEntities(store); toastSuccess(`أُرسلت ${ents.length} جهة إلى MI`); } catch (e) { toastError(e?.message || String(e)); }
  });
  if (!synced && online) { synced = true; refresh(true); }

  /* التحديد المتعدد (الجديد) */
  const sync = () => {
    const picks = [...panel.querySelectorAll('[data-mi="pick"]')], n = picks.filter(x => x.checked).length;
    const b = panel.querySelector('[data-mi="ignore-many"]');
    if (b) { b.disabled = !n; b.textContent = n ? `تجاهل المحدد (${n})` : 'تجاهل المحدد'; }
    const a = panel.querySelector('[data-mi="all"]');
    if (a) { a.checked = !!picks.length && n === picks.length; a.indeterminate = n > 0 && n < picks.length; }
  };
  panel.querySelector('[data-mi="all"]')?.addEventListener('change', (e) => { panel.querySelectorAll('[data-mi="pick"]').forEach(x => { x.checked = e.target.checked; }); sync(); });
  panel.querySelectorAll('[data-mi="pick"]').forEach(x => x.addEventListener('change', sync));
  const byId = (id) => miCached().find(r => S(r.id) === S(id));
  panel.querySelector('[data-mi="ignore-many"]')?.addEventListener('click', async () => {
    const list = [...panel.querySelectorAll('[data-mi="pick"]:checked')].map(x => byId(x.value)).filter(Boolean);
    const ok = await confirmDiff({ title: 'تجاهل الاجتماعات', summary: `سيُتجاهَل ${list.length} اجتماع ولا يدخل المنصة. تستطيع إرجاعه من «متجاهَل».`,
      items: list.map(r => ({ head: r.title, minus: ['جديد'], plus: ['متجاهَل'] })), confirmLabel: 'تجاهل' });
    if (!ok) return;
    const done = [];
    await inOneOp(store, async (s) => { for (const r of list) { try { await miSetState(s, r, 'ignored'); done.push(r); } catch (e) { toastError(e?.message || String(e)); break; } } });
    again();
    if (done.length) offerUndo(`تُجوهل ${done.length} اجتماع`, () => inOneOp(store, async (s) => { for (const r of done) await miSetState(s, byId(r.id) || r, 'new'); }), again);
  });

  /* أفعال البطاقة */
  panel.querySelectorAll('[data-mi-act]').forEach(b => b.addEventListener('click', () => {
    const r = byId(b.dataset.id); if (!r) return;
    const act = b.dataset.miAct;
    if (act === 'import') return importFlow(store, r, () => {
      /* v6_116: بعد الاستيراد إلى بطاقته وأسئلتها؛ وبلا الميزة كما كان */
      if (namesOn(store) && byId(r.id)?.state === 'imported') router.navigate('workshops', { ...scope, sub: 'mi', mid: S(r.id) }); else again();
    }, again);
    if (act === 'ignore') return setState(store, r, 'ignored', again);
    if (act === 'restore') return setState(store, r, 'new', again);
    if (act === 'unimport') return unimport(store, r, again);
    if (act === 'listen') return listen(store, r, b);
    if (act === 'decide') return decide(store, r, Number(b.dataset.i), again);
    if (act === 'tasks') return approveTasks(store, r, panel, again);
    if (act === 'workshop') return import('../views/workshops.js').then(m => m.createFromMi(store, router, r)).catch(e => toastError(e?.message || String(e)));
  }));
  panel.querySelectorAll('details[data-mi="reader"]').forEach(d => d.addEventListener('toggle', async () => {
    if (!d.open || d.dataset.loaded) return;
    const r = byId(d.dataset.id); const body = d.querySelector('[data-mi="doc"]');
    if (r.state === 'imported') { d.dataset.loaded = '1'; return; }
    body.innerHTML = '<p class="muted">يُحمَّل…</p>';
    try { const det = await miDetail(store, r.id); d.dataset.loaded = '1'; body.innerHTML = detailHtml(det); }
    catch (e) { body.innerHTML = `<p class="muted">${esc(e?.message || String(e))}</p>`; }
  }));
}

function badgeHtml(r, full) {
  if (r.state === 'imported') return `<span class="mi-badge sure" data-mi="badge">${esc(entityName(full, r.entity_key))}</span>`;
  const b = miBadge(r, full);
  return `<span class="mi-badge ${b.kind}" data-mi="badge"${b.reason ? ` title="${attr(`السبب: ${b.reason}`)}"` : ''}>${esc(b.label)}</span>`;
}
function detailHtml(d = {}) {
  return `${d.summary ? `<h6>الملخص</h6>${readerHtml(d.summary)}` : ''}
    ${(d.decisions || []).length ? `<h6>القرارات المذكورة</h6><ul>${d.decisions.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul>` : ''}
    ${(d.actions || []).length ? `<h6>التكليفات المذكورة</h6><ul>${d.actions.map(x => `<li>${esc(x.text)}${x.owner ? ` · ${esc(x.owner)}` : ''}${x.due ? ` · ${esc(dualDate(x.due))}` : ''}</li>`).join('')}</ul>` : ''}
    ${(d.participants || []).length ? `<h6>الحضور</h6><p>${esc(d.participants.join('، '))}</p>` : ''}
    ${d.transcript ? `<details class="mi-tr"><summary>النص الكامل</summary>${readerHtml(d.transcript)}</details>` : ''}
    ${!d.summary && !(d.decisions || []).length && !d.transcript ? '<p class="muted">لا ملخص لهذا الاجتماع بعد.</p>' : ''}`;
}
function cardHtml(r, full, online, names) {
  const off = online ? '' : 'disabled';
  const meta = [r.started_at ? dualDate(r.started_at) : '', durationAr(r.duration_min), r.provider].filter(Boolean).join(' · ');
  const p = r.state === 'imported' ? pending(r) : null;
  const where = r.state === 'imported' ? [nm(nameOf(full.councils || [], r.council_id)), nameOf(full.portfolios || [], r.portfolio_id),
    nameOf([...(full.projects || []), ...(full.initiatives || []), ...(full.products || [])], r.item_id)].filter(Boolean).join(' · ') : '';
  return `<article class="lib-card mi-card" data-mi-card="${attr(r.id)}" data-state="${attr(r.state || 'new')}">
    <header class="lib-card-h">${(r.state || 'new') === 'new' ? `<input type="checkbox" data-mi="pick" value="${attr(r.id)}" aria-label="حدّد ${attr(r.title)}">` : ''}
      <h5 tabindex="-1">${esc(r.title || 'اجتماع بلا عنوان')}</h5>${badgeHtml(r, full)}</header>
    <p class="lib-meta muted">${esc(meta)}${r.has_summary ? '' : ' · <span class="mi-nosum">بلا ملخص بعد</span>'}</p>
    ${where ? `<p class="lib-meta mi-where">🔗 ${esc(where)}</p>` : ''}
    ${(r.summary_preview || r.summary) ? `<p class="lib-ex">${esc(S(r.summary_preview || r.summary).slice(0, 220))}</p>` : ''}
    <details class="lib-reader" data-mi="reader" data-id="${attr(r.id)}"><summary>اقرأ</summary><div class="lib-doc" data-mi="doc">${r.state === 'imported' ? detailHtml(r) : ''}</div></details>
    ${p ? miNamesHtml(names.store, names.now, r) + proposalsHtml(r, p, online, names.now) : ''}
    <div class="mi-acts">
      <button type="button" class="btn sm ghost" data-mi-act="listen" data-id="${attr(r.id)}" ${off}>🎧 استماع</button>
      ${(r.state || 'new') === 'new' ? `<button type="button" class="btn sm primary" data-mi-act="import" data-id="${attr(r.id)}" ${off}>استورد…</button>
        <button type="button" class="btn sm" data-mi-act="ignore" data-id="${attr(r.id)}" ${off}>تجاهل</button>` : ''}
      ${r.state === 'ignored' ? `<button type="button" class="btn sm" data-mi-act="restore" data-id="${attr(r.id)}" ${off}>أرجِع إلى الوارد</button>` : ''}
      ${r.state === 'imported' && full.features?.workshops ? `<button type="button" class="btn sm" data-mi-act="workshop" data-id="${attr(r.id)}">🧩 افتح كورشة</button>` : ''}
      ${r.state === 'imported' ? `<button type="button" class="btn sm ghost" data-mi-act="unimport" data-id="${attr(r.id)}" ${off}>أرجِع إلى الوارد</button>` : ''}
    </div>
  </article>`;
}
/* المنفّذ: الفرد المربوط وما ورد به، وإلا الاسم كما ورد */
function ownerText(now, r, a) {
  if (!a.owner) return '';
  const o = now ? ownerIn(now, `mi:${r.id}`, a.owner) : null;
  return o?.person ? (o.heard === o.person.name_ar ? nm(o.heard) : `${nm(o.person.name_ar)} (ورد «${o.heard}»)`) : nameText(a.owner);
}
function proposalsHtml(r, p, online, now) {
  const off = online ? '' : 'disabled';
  if (!p.decisions.length && !p.actions.length) return '';
  const openA = p.actions.filter(a => !a.done);
  return `<div class="mi-props" data-mi="props">
    ${p.decisions.length ? `<h6>قرارات مقترحة</h6><ul class="mi-plist">${p.decisions.map(d => `<li data-mi-dec="${d.i}">${esc(d.text)}
      ${d.done ? '<span class="mi-done">✓ في سجل القرارات</span>' : `<button type="button" class="btn sm" data-mi-act="decide" data-id="${attr(r.id)}" data-i="${d.i}" ${off}>اعتمد…</button>`}</li>`).join('')}</ul>` : ''}
    ${p.actions.length ? `<h6>تكليفات مقترحة</h6><ul class="mi-plist">${p.actions.map(a => `<li data-mi-task="${a.i}">${a.done ? '<span class="mi-done">✓ في المهام</span>' : `<input type="checkbox" data-mi="tpick" value="${a.i}" checked aria-label="اختر التكليف">`}
      ${esc(a.text)}${a.owner ? ` · ${esc(ownerText(now, r, a))}` : ''}${a.due ? ` · ${esc(dualDate(a.due))}` : ''}</li>`).join('')}</ul>
      ${openA.length ? `<button type="button" class="btn sm primary" data-mi-act="tasks" data-id="${attr(r.id)}" ${off}>اعتمد المحدد إلى المهام</button>` : ''}` : ''}
  </div>`;
}

async function setState(store, r, state, again) {
  try { await miSetState(store, r, state); } catch (e) { toastError(e?.message || String(e)); return; }
  again();
  offerUndo(state === 'ignored' ? `تُجوهل «${r.title}»` : `أُرجع «${r.title}» إلى الوارد`, async () => {
    await miSetState(store, miCached().find(x => S(x.id) === S(r.id)) || r, state === 'ignored' ? 'new' : 'ignored');
  }, again);
}
async function unimport(store, r, again) {
  const ok = await confirmDiff({ title: 'إرجاع إلى الوارد', summary: 'يعود الاجتماع «جديداً» وتُفكّ جهته وربطه. القرارات والمهام التي اعتمدتها منه تبقى في أماكنها.',
    items: [{ head: r.title, minus: ['مستورد'], plus: ['جديد'] }], confirmLabel: 'أرجِع' });
  if (!ok) return;
  try { await miUndoImport(store, r); toastInfo('أُرجع إلى الوارد'); } catch (e) { toastError(e?.message || String(e)); }
  again();
}
async function listen(store, r, btn) {
  try {
    const url = await miAudio(store, r.id);
    if (!url) { toastInfo('لا تسجيل صوتي لهذا الاجتماع'); return; }
    const card = btn.closest('.mi-card');
    card.querySelector('audio')?.remove();
    btn.insertAdjacentHTML('afterend', `<audio controls preload="none" src="${attr(url)}" aria-label="تسجيل ${attr(r.title)}"></audio>`);
  } catch (e) { toastError(e?.message || String(e)); }
}

function importFlow(store, r, landed, again) {
  const full = store.full || {};
  const ents = miEntities(full);
  const def = defaultEntity(r, full);
  const all = works(full);
  /* P1b (task-12): المجالس والأعمال من الجهة المختارة وحدها، والمحفظة من المجلس المختار */
  const orgOf = (ent) => (ent && ent !== GENERAL ? ent : null);
  const councilOpts = (ent) => [{ value: '', label: '— بلا —' }, ...(ent ? councilsOf(full, ent) : []).map(c => ({ value: S(c.id), label: [orgOf(ent) ? '' : entityName(full, c.org_id), nm(c.name || c.name_ar)].filter(Boolean).join(' · ') }))];
  const workOpts = (ent) => [{ value: '', label: '— بلا —' }, ...(ent ? worksWithin(full, all, { orgId: orgOf(ent) }) : [])];
  const pfOpts = (council) => council ? homeChoices(full, portfoliosOf(full, council).map(p => ({ value: S(p.id), label: S(p.name || p.name_ar) })), { councilId: council })
    : { value: '', fits: [], options: [{ value: '', label: '— بلا مجلس —' }] };
  openForm({ title: `استيراد «${r.title}»`, confirmLabel: 'معاينة…',
    intro: '<p class="muted">يُحفظ الاجتماع كاملاً (الملخص والقرارات والتكليفات والنص) في جهته، ويظهر في «🎙 الاجتماعات» بالمكتبة. القرارات والتكليفات تبقى مقترحة حتى تعتمدها.</p>',
    fields: [
      { name: 'ent', label: 'الجهة', type: 'select', value: def || '', required: true, options: [{ value: '', label: '— اختر —' }, ...ents.map(e => ({ value: e.key, label: e.name }))] },
      { name: 'council', label: 'المجلس (اختياري: يُعرض ملخصه في وضع الاجتماع)', type: 'select', value: '', options: councilOpts(def),
        help: 'مجالس الجهة المختارة وحدها.' },
      { name: 'pf', label: 'المحفظة (مع المجلس)', type: 'select', value: '', options: pfOpts('').options },
      { name: 'item', label: 'العمل المرتبط (اختياري: تُسجَّل عليه القرارات)', type: 'select', value: '', options: workOpts(def), help: 'أعمال الجهة المختارة وحدها.' }
    ],
    confirm: (d) => {
      if (!d.ent) { toastError('اختر الجهة'); return false; }
      if (d.council && !d.pf && pfOpts(d.council).fits.length > 1) { if (!fieldError('pf', 'في المجلس أكثر من محفظة: اختر واحدة')) toastError(PICK_PF); return false; }
      setTimeout(() => runImport(store, r, d, landed, again), 60); return true;
    } });
  const sel = (n) => document.querySelector(`#modal-body select[data-name="${n}"]`);
  const fill = (el, { options, value = '' }) => {
    if (!el) return;
    const keep = el.value;
    el.replaceChildren(...options.map(o => new Option(o.label, o.value)));
    el.value = options.some(o => o.value === keep && keep) ? keep : value;
  };
  const syncPf = () => fill(sel('pf'), pfOpts(sel('council')?.value));
  sel('ent')?.addEventListener('change', (e) => {
    fill(sel('council'), { options: councilOpts(e.target.value) });
    fill(sel('item'), { options: workOpts(e.target.value) });
    syncPf();
  });
  sel('council')?.addEventListener('change', syncPf);
}
async function runImport(store, r, d, landed, again) {
  const full = store.full || {};
  const c = (full.councils || []).find(x => S(x.id) === S(d.council));
  const pf = c ? portfoliosOf(full, c.id).find(p => S(p.id) === S(d.pf)) : null;
  const ok = await confirmDiff({ title: 'معاينة الاستيراد', confirmLabel: 'استورد',
    summary: `سيُستورد «${r.title}» إلى ${entityName(full, d.ent)}${c ? ` · ${nm(c.name || c.name_ar)}` : ''}${pf ? ` · ${pf.name || pf.name_ar}` : ''}. ويُبلَّغ MI بأنه «مستورد».`,
    items: [{ head: r.title, minus: ['جديد'], plus: ['مستورد', entityName(full, d.ent), ...(d.item ? [works(full).find(w => w.value === d.item)?.label || ''] : [])].filter(Boolean) }] });
  if (!ok) return;
  try { await miImport(store, r, { entity: d.ent, councilId: c ? S(c.id) : null, portfolioId: pf ? S(pf.id) : null, itemId: d.item || null }); }
  catch (e) { toastError(e?.message || String(e)); return; }
  landed();
  offerUndo(`استُورد «${r.title}»`, async () => { await miUndoImport(store, r); }, again);
}

function decide(store, r, i, again) {
  const full = store.full || {};
  /* P1b: أعمال جهة الاجتماع أولاً ثم بقية الأعمال الحية (والعمل المرتبط منها)، ولا يُختار أول عمل نيابة عنك */
  const all = works(full);
  const near = worksWithin(full, all, { orgId: r.entity_key && r.entity_key !== GENERAL ? S(r.entity_key) : null });
  const linked = all.find(w => w.value === S(r.item_id)) || null;
  /* ما هو خارج جهة الاجتماع يُسمّى كيانه، فلا يُختار سهواً */
  const orgOfWork = (w) => { const c = resolveHome((full[w.tb] || []).find(x => S(x.id) === w.value), full).councilId; return S((full.councils || []).find(x => S(x.id) === S(c))?.org_id); };
  const wk = [...new Set([...near, ...(linked ? [linked] : []), ...all])]
    .map(w => { if (near.includes(w)) return w; const o = orgOfWork(w); return o ? { ...w, label: `${w.label} · ${entityName(full, o)}` } : w; });
  if (!wk.length) { toastError('لا عمل حياً يُسجَّل عليه القرار'); return; }
  const d = pending(r).decisions[i];
  openForm({ title: 'اعتماد قرار من الاجتماع', confirmLabel: 'معاينة…',
    intro: `<p class="mi-quote">«${esc(d.text)}»</p><p class="muted">يُسجَّل في سجل القرارات على العمل المختار (السجل لا يُحذف منه؛ يُصحَّح بـ«تصحيح»).</p>`,
    fields: [{ name: 'item', label: 'على أي عمل؟', type: 'select', value: linked ? linked.value : near.length === 1 ? near[0].value : wk.length === 1 ? wk[0].value : '', options: [{ value: '', label: 'اختر العمل…' }, ...wk], required: true }],
    confirm: (v) => { setTimeout(async () => {
      const w = wk.find(x => x.value === v.item);
      const ok = await confirmDiff({ title: 'معاينة القرار', summary: `سيُسجَّل قرار واحد على «${w.label}».`, items: [{ head: w.label, plus: [d.text] }], confirmLabel: 'اعتمد' });
      if (!ok) return;
      const item = (full[w.tb] || []).find(x => S(x.id) === w.value);
      try { await miApproveDecision(store, r, i, item); toastSuccess('سُجّل القرار'); } catch (e) { toastError(e?.message || String(e)); }
      again();
    }, 60); return true; } });
}
/* قبل الاعتماد: مجلس لا يقرأ اسماً لم يؤكَّد */
export const unsureNote = (names) => (names.length ? `أسماء لم تؤكدها: ${names.map(n => `«${n}»`).join('، ')}. إن اخترت مجلساً فلن يظهر له الاسم.` : '');
async function approveTasks(store, r, panel, again) {
  const card = panel.querySelector(`[data-mi-card="${CSS.escape(S(r.id))}"]`);
  const idxs = [...card.querySelectorAll('[data-mi="tpick"]:checked')].map(x => Number(x.value));
  if (!idxs.length) { toastInfo('اختر تكليفاً واحداً على الأقل'); return; }
  await ensureNames(store, { fresh: true });   /* إن تعذّر مضى الاعتماد بآخر ما عُرف */
  const p = pending(r).actions.filter(a => idxs.includes(a.i)), now = namesOrBlank(store);
  const own = p.map(a => (now ? ownerIn(now, `mi:${r.id}`, a.owner) : null)), unsure = [...new Set(own.flatMap(o => o?.unconfirmed || []))];
  const same = own.length && own.every(o => o?.person && o.person.id === own[0]?.person?.id) ? own[0].person : null;   /* «أرسلها إلى…» حين تصح على الكل وحده */
  const wait = confirmDiff({ title: 'معاينة التكليفات', summary: `ستُضاف ${p.length} مهمة${r.item_id ? ' مرتبطة بالعمل' : ''}.`,
    items: p.map(a => ({ head: a.text, plus: [ownerText(now, r, a), a.due && dualDate(a.due)].filter(Boolean) })), confirmLabel: 'أضف إلى المهام',
    note: unsureNote(unsure) });
  const sf = shareInModal(store, () => ({ ...(r.item_id ? { link_level: 'item', link_id: S(r.item_id) } : {}), ...(same ? { assignee: same.name_ar, assignee_individual_id: S(same.id) } : {}) }));
  if (!(await wait)) return;
  let res;
  try { res = await approveMiActions(store, r, idxs, r.item_id || null, sf?.patch() || {}); }
  catch (e) { toastError(e?.message || String(e)); res = e?.created?.length ? { row: e.row, created: e.created, kept: e.kept } : null; if (!res) { again(); return; } }
  again();
  if (res.created.length) offerUndo(`أُضيفت ${res.created.length} مهمة${res.kept === false ? `.${NOT_KEPT}` : ''}`, async () => { await miUndoActions(store, res.row, res.created); }, again);
}
