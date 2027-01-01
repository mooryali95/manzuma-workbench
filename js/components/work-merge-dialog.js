/**
 * components/work-merge-dialog.js (v6_120 «وحّد»)
 * كل ما يُرى من التوحيد: سطر «يشبه … في الخطة»، وقائمة المتشابهات، والنافذة بخطواتها الثلاث، والاختيار بالاسم، و«تراجع عن التوحيد».
 * لا حكم هنا: المتشابهات والأسباب والنصوص المعدودة من work-merge-model.js، والكتابة من work-merge-actions.js.
 * لا شيء يُوحَّد وحده، ولا قيمة تُختار مسبقاً، وما أُجيب عنه يبقى بعد كل معاينة جديدة ما دامت قيمتاه كما هما.
 */
import { answersReady, needsAnswers, pairKey, previewLines, resolveUnified, suggestions, unifiedBlock, unifiedInto, unifyOn } from '../work-merge-model.js';
import { canUnify, later, loadState, notSame, preview, undoUnify, unify } from '../work-merge-actions.js';
import { isCardOwner } from '../cards-actions.js';
import { inPlan } from '../council-board-model.js';
import { resolveHome } from '../hierarchy-model.js';
import { placeOf } from '../move-model.js';
import { responsibleOf } from '../responsible.js';
import { lifeOf } from '../lifecycle-model.js';
import { norm } from '../plan-pick.js';
import { nameText as nm } from '../terms.js';
import { dualDate, gregorian, riyadhDay, riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { prefs, isObject } from '../prefs.js';
import { count } from '../ar.js';
import { guardEdit } from './edit-guard.js';
import { editInOpsHtml, isLeadView } from './hub-tabs.js';
import { confirm as confirmDialog } from './modal.js';
import { closeObjectSheet, openInfoSheet } from './object-sheet.js';
import { toastInfo } from './toast.js';

const S = (v) => (v == null ? '' : String(v));
const TABLES = [['products', 'منتج'], ['initiatives', 'مبادرة'], ['projects', 'مشروع']];
const YEAR_ID = 'p27:year';
export const findWork = (full, id) => { for (const [t, type] of TABLES) { const row = (full?.[t] || []).find(r => S(r.id) === S(id)); if (row) return { row, type, table: t }; } return null; };
const rowOf = (full, x) => (x && typeof x === 'object' ? x : findWork(full, x)?.row) || null;
const workName = (full, x) => nm(rowOf(full, x)?.name || '');
const short = (name) => S(name).split(' · ')[0];
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []).filter(Boolean);

/* ═══ ما قُرر من قبل: يُقرأ مرة ويُحدَّث بعد كل فعل، ولا يُطلب شيء قبل v6_120 ولا لغير المالك ═══ */
const seen = { data: null, error: '', at: 0, wait: null, sig: '' };
/* ما وُحّد الآن في البيانات: إن تغيّر (نافذة أخرى، جهاز آخر) تُقرأ الحال من جديد بلا انتظار */
const sigOf = (full) => TABLES.flatMap(([t]) => (full?.[t] || []).filter(x => x.unified_into).map(x => `${x.id}>${x.unified_into}`)).sort().join();
const FRESH = 60000;
const laterMap = () => prefs.getJSON('mw-merge-later', {}, isObject) || {};
async function read(store, force = false) {
  if (seen.wait) return seen.wait;
  const sig = sigOf(store.full); force ||= sig !== seen.sig;
  seen.wait = (async () => {
    const was = JSON.stringify([seen.data, seen.error]);
    try { const r = await loadState(store, { force }); if (r?.error) seen.error = S(r.error); else if (r) { seen.data = { not: r.not || [], done: r.done || [] }; seen.error = ''; } } catch (e) { seen.error = S(e?.message || e); }
    seen.at = Date.now(); seen.sig = sig;
    return JSON.stringify([seen.data, seen.error]) !== was;
  })();
  try { return await seen.wait; } finally { seen.wait = null; }
}
const on = (store) => unifyOn(store?.full) && isCardOwner(store);
/* ما يُعرض الآن، ويُعاد الرسم مرة حين تصل القراءة بجديد. null: لا شيء لهذا المستخدم */
export function mergeNow(store, redraw) {
  if (!on(store)) return null;
  if (!seen.wait && (Date.now() - seen.at > FRESH || seen.sig !== sigOf(store.full))) read(store).then(changed => { if (changed) redraw?.(); });
  const ready = !!seen.data && !seen.error;
  return { rows: ready || (seen.data && store.online === false) ? suggestions(store.full, { not: seen.data.not, later: laterMap(), today: riyadhToday() }) : [], done: seen.data?.done || [], not: seen.data?.not || [], error: seen.error };
}
const reread = async (store) => { await read(store, true); };

/* ═══ السطور ═══ */
export const likeText = (full, s) => (s.plans?.length > 1 ? 'يشبه عملين في الخطة' : `يشبه «${short(workName(full, s.plan))}» في الخطة`);
/* تحت اسم العمل القائم في «المحفظة كاملة» */
export const rowHintHtml = (full, s) => `<span class="wm-hint" data-wm-hint><span>${esc(likeText(full, s))}</span><button type="button" class="btn sm wm-ask" data-mut data-wm-ask="${attr(s.old.id ?? s.old)}" aria-label="${attr(`${workName(full, s.old)} ${likeText(full, s)}. هل هما واحد؟`)}">هل هما واحد؟</button></span>`;
export const foldHint = (n) => (!n ? '' : ` · <span class="wm-n">${n === 1 ? 'واحد يشبه' : n === 2 ? 'اثنان يشبهان' : `${n} تشبه`} أعمال الخطة</span>`);
const sumText = (n) => (n === 1 ? 'عمل قائم واحد يشبه أعمال الخطة' : n === 2 ? 'عملان قائمان يشبهان أعمال الخطة' : `${n} ${n <= 10 ? 'أعمال قائمة تشبه' : 'عملاً قائماً يشبه'} أعمال الخطة`);
const goText = (n) => (n === 1 ? 'راجعه' : n === 2 ? 'راجعهما' : 'راجعها');
/* تحت «المحفظة كاملة». لا يُعدّ في «يحتاج قرارك» */
export function deckLineHtml(store, m, { lead = false, filtered = false } = {}) {
  if (!m) return '';
  if (m.error) return lead ? '' : `<p class="wm-line is-off" role="status" data-wm-error><span>تعذّر قراءة ما قررته من قبل</span><button type="button" class="btn sm" data-wm-retry>أعد المحاولة</button></p>`;
  const n = m.rows.length; if (!n) return '';
  const say = `<span><b>${esc(sumText(n))}</b>${filtered ? ' في كل المحافظ' : ''}</span>`;
  return `<p class="wm-line" data-wm-line="${n}">${say}${lead ? editInOpsHtml(true, 'btn sm', `${goText(n)} في «التشغيل»`) : `<button type="button" class="btn sm" data-wm-list>${goText(n)}</button>`}</p>`;
}
export function bindDeckLine(root, store, router, m, redraw) {
  root.querySelector('[data-wm-retry]')?.addEventListener('click', async (e) => { e.currentTarget.disabled = true; e.currentTarget.textContent = 'نعيد القراءة…'; await reread(store); redraw(); });
  root.querySelector('[data-wm-list]')?.addEventListener('click', (e) => openMergeList(store, router, { anchor: e.currentTarget, redraw }));
  root.querySelectorAll('[data-wm-ask]').forEach(b => b.addEventListener('click', () => { const s = m?.rows.find(x => S(x.old.id ?? x.old) === b.dataset.wmAsk); if (s) openMergeDialog(store, router, { ...pairOf(s), redraw }); }));
}
const pairOf = (s) => ({ from: S(s.old?.id ?? s.old), into: S(s.plan?.id ?? s.plan), plans: list(s.plans).map(p => S(p?.id ?? p)) });
const placeText = (full, row) => { const h = resolveHome(row, full); return h.portfolioId ? placeOf(full, { portfolioId: h.portfolioId }).label : 'بلا محفظة'; };

/* كل المتشابهات بأماكنها */
export function openMergeList(store, router, { anchor = null, redraw = () => {} } = {}) {
  const m = mergeNow(store, null), full = store.full; if (!m?.rows.length) return;
  const el = openInfoSheet({ title: sumText(m.rows.length), anchor, cls: 'wm-sheet',
    html: `<p class="wm-soft">في كل المحافظ. لا يتغيّر شيء قبل أن تعاينه وتؤكده.</p><ul class="wm-pairs">${m.rows.map(s => { const o = rowOf(full, s.old), p = rowOf(full, s.plan); return `<li><div><b>${esc(nm(o.name))}</b><small>${esc(placeText(full, o))}</small></div>
      <div class="wm-to"><span>${s.plans?.length > 1 ? 'يشبه عملين في الخطة' : `يشبه «${esc(nm(p.name))}»`}</span>${s.plans?.length > 1 ? '' : `<small>${esc(placeText(full, p))}</small>`}</div>
      <button type="button" class="btn" data-wm-ask="${attr(o.id)}" aria-label="${attr(`هل «${nm(o.name)}» و«${nm(p.name)}» عمل واحد؟`)}">هل هما واحد؟</button></li>`; }).join('')}</ul>` });
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-wm-ask]'), s = b && m.rows.find(x => S(x.old.id ?? x.old) === b.dataset.wmAsk); if (!s) return; closeObjectSheet(); openMergeDialog(store, router, { ...pairOf(s), redraw }); });
}

/* ═══ صفحة العمل: سطر التشابه، وما وُحّد فيه ═══ */
export function aboutHtml(store, item, redraw) {
  const m = mergeNow(store, redraw); if (!m) return '';
  const full = store.full, lead = isLeadView(), id = S(item.id), like = lead ? [] : m.rows.filter(s => S(s.old.id ?? s.old) === id || (!(s.plans?.length > 1) && S(s.plan?.id ?? s.plan) === id));
  const past = unifiedInto(full, id, m.done);
  if (!past.length && !like.length && !(m.error && !lead)) return '';
  return `<div class="wm-about" data-wm-about>${past.map(x => `<p class="wm-past" data-wm-past="${attr(x.from)}"><span>وُحّد فيه «${esc(nm(x.name))}» في ${esc(gregorian(riyadhDay(x.at)))}</span>${x.newest && !lead ? `<button type="button" class="btn sm" data-mut data-wm-undo="${attr(x.from)}">تراجع عن التوحيد</button>` : ''}</p>`).join('')}
    ${like.map(s => { const old = S(s.old.id ?? s.old) === id; return `<p class="wm-line"><span>${esc(old ? likeText(full, s) : `يشبهه «${workName(full, s.old)}» خارج الخطة`)}</span><button type="button" class="btn sm" data-mut data-wm-ask="${attr(s.old.id ?? s.old)}">هل هما واحد؟</button></p>`; }).join('')}
    ${m.error && !lead ? '<p class="wm-line is-off" role="status"><span>تعذّر قراءة ما قررته من قبل</span><button type="button" class="btn sm" data-wm-retry>أعد المحاولة</button></p>' : ''}</div>`;
}
export function bindAbout(root, store, router, item, redraw) {
  const box = root.querySelector('[data-wm-about]'); if (!box) return;
  const m = mergeNow(store, null);
  bindDeckLine(box, store, router, m, redraw);
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-wm-undo]'); if (!b) return; const x = unifiedInto(store.full, S(item.id), m.done).find(y => S(y.from) === b.dataset.wmUndo); if (x) askUndo(store, x, redraw); });
}
/* بند ⚙: «وحّد مع…» للقديم، و«وحّد معه…» لعمل الخطة. null إن لم يكن له */
export function gearItem(store, item) {
  if (!canUnify(store) || S(item.id) === YEAR_ID || item.unified_into || item.graduated_to_org_id) return null;
  return { a: 'unify', icon: '⇉', label: inPlan(item) ? 'وحّد معه عملاً قديماً…' : 'وحّد مع عمل في الخطة…' };
}

/* ═══ التراجع من صفحة العمل ومن الأرشيف: يسأل أولاً ═══ */
export const runOf = (from) => seen.data?.done.find(d => S(d.from) === S(from)) || null;
export const mayUndo = (store) => canUnify(store);
/* x: { from, run, name }. بلا run (لم تُقرأ الحال بعد) تُقرأ أولاً */
export async function askUndo(store, x, redraw) {
  if (!ready(store)) return;
  if (!x.run) { await reread(store); const d = runOf(x.from); if (!d) { toastInfo(seen.error ? 'تعذّر قراءة التوحيد. أعد المحاولة' : 'تراجعت عنه من قبل. حدّث الصفحة'); return; } x = { ...x, run: d.run }; }
  confirmDialog({ title: 'تراجع عن التوحيد', message: `يعود «${nm(x.name)}» كما كان، وما غيّرته بعد التوحيد يبقى.`, confirmLabel: 'تراجع عن التوحيد', danger: false,
    onConfirm: async () => { const r = await undoUnify(store, S(x.from), x.run, null); await reread(store); redraw?.(); return !(r?.busy || r?.error); } });
}
/* ما يمنع البدء يُقال قبل فتح النافذة */
function ready(store) {
  if (!canUnify(store)) return false;
  const why = store.online === false ? 'التوحيد يحتاج اتصالاً' : store.pendingWrites > 0 ? 'لديك تعديلات بانتظار الإرسال. أرسلها أو احسمها قبل التوحيد' : '';
  if (why) toastInfo(why);
  return !why;
}

/* ═══ غلاف النافذة: حبس التركيز وEsc وعودة التركيز، كمعالج التخرّج ═══ */
export function shell(cls, label, { busy = () => false, dirty = null } = {}) {
  const prev = document.activeElement, back = document.createElement('div'), m = document.createElement('div');
  back.className = 'backdrop'; back.dataset.open = 'true';
  m.className = `modal ${cls}`; m.dataset.open = 'true'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', label);
  /* الزر الذي فتحها، أو نظيره إن أُعيد رسم الصفحة تحتها */
  const twin = () => { const d = Object.entries(prev?.dataset || {}); return d.length ? [...document.querySelectorAll(prev.tagName)].find(x => d.every(([k, v]) => x.dataset[k] === v)) : null; };
  const close = () => { back.remove(); m.remove(); document.removeEventListener('keydown', key); back0(); };
  /* وإن وصلت إعادة الرسم بعد الإغلاق بلحظة فأزالت الزر: التركيز إلى نظيره، ما لم ينتقل إلى غيره */
  const back0 = () => { const to = () => (prev?.isConnected ? prev : twin())?.focus?.({ preventScroll: true }); to(); const w = new MutationObserver(() => { if (!prev?.isConnected && document.activeElement === document.body && !document.querySelector('.modal[data-open="true"]')) to(); }); w.observe(document.body, { childList: true, subtree: true }); setTimeout(() => w.disconnect(), 2000); };
  const ask = () => { if (!busy()) close(); };
  const key = (e) => {
    if (m !== [...document.querySelectorAll('.modal[data-open="true"]')].pop()) return;
    if (e.key === 'Escape') { e.preventDefault(); ask(); return; }
    if (e.key !== 'Tab') return;
    const fs = [...m.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href], summary')].filter(x => x.getClientRects().length); if (!fs.length) { e.preventDefault(); return; }
    const a = document.activeElement, out = !m.contains(a) || a.tabIndex < 0;
    if (e.shiftKey && (a === fs[0] || out)) { e.preventDefault(); fs.at(-1).focus(); } else if (!e.shiftKey && (a === fs.at(-1) || !m.contains(a))) { e.preventDefault(); fs[0].focus(); }
  };
  document.addEventListener('keydown', key); back.addEventListener('click', ask);
  document.body.append(back, m);
  guardEdit(m, { close: ask, dirty });
  return { m, close, ask };
}

/* ═══ اختيار العمل الآخر بالاسم (⚙) ═══ */
export function openMergePicker(store, router, item, { redraw = () => {} } = {}) {
  if (!ready(store)) return;
  const full = store.full, planSide = inPlan(item), life = lifeOf(full);
  const all = TABLES.flatMap(([t, type]) => (full[t] || []).filter(r => S(r.id) !== S(item.id) && S(r.id) !== YEAR_ID && !r.deleted_at && !r.unified_into && !r.graduated_to_org_id && r.is_active !== false
    && (planSide ? !inPlan(r) : inPlan(r) && life.isLive(t, r))).map(r => ({ id: S(r.id), name: nm(r.name), type, place: placeText(full, r), old: !life.isLive(t, r) })));
  const { m, close } = shell('wm-modal', 'wm-h');
  m.innerHTML = `<div class="modal-head"><h3 id="wm-h">${planSide ? 'وحّد معه عملاً قديماً' : 'وحّد مع عمل في الخطة'}</h3><button class="btn sm ghost" type="button" data-wm-x aria-label="إغلاق">✕</button></div>
    <div class="modal-body"><p class="wm-soft">«${esc(nm(item.name))}»</p><div class="field"><label for="wm-q">${planSide ? 'ابحث عن العمل القديم بالاسم' : 'ابحث في أعمال الخطة بالاسم'}</label><input id="wm-q" type="search" autocomplete="off" data-wm-q></div>
    <ul class="wm-found" data-wm-found></ul><p class="wm-soft" role="status" data-wm-none></p></div>`;
  const draw = () => {
    const q = norm(m.querySelector('[data-wm-q]').value), hit = all.filter(r => !q || norm(r.name).includes(q)), rows = hit.slice(0, 25);
    m.querySelector('[data-wm-found]').innerHTML = rows.map(r => `<li><button type="button" class="wm-opt" data-wm-pick="${attr(r.id)}"><b>${esc(r.name)}</b><small>${esc([r.type, r.place, r.old ? 'مؤرشف' : ''].filter(Boolean).join(' · '))}</small></button></li>`).join('');
    m.querySelector('[data-wm-none]').textContent = !rows.length ? 'لا عمل بهذا الاسم.' : hit.length > rows.length ? 'اكتب جزءاً من الاسم لترى غيرها.' : '';
  };
  m.addEventListener('input', draw);
  m.addEventListener('click', (e) => {
    if (e.target.closest('[data-wm-x]')) return close();
    const id = e.target.closest('[data-wm-pick]')?.dataset.wmPick; if (!id) return;
    close(); openMergeDialog(store, router, { from: planSide ? id : S(item.id), into: planSide ? S(item.id) : id, redraw, byHand: true });
  });
  draw(); m.querySelector('[data-wm-q]').focus();
}

/* ═══ النافذة ═══ */
const MORE = 220;   /* نص أطول: أربعة أسطر و«اعرض النص كاملاً» */
const COUNTS = [['tasks', 'link_id', 'task', (t) => t.link_level === 'item'], ['decisions', 'item_id', 'decision'], ['project_phases', 'item_id', 'phase'], ['risks', 'item_id', 'risk']];
function sideHtml(full, id, head) {
  const w = findWork(full, id); if (!w) return '';
  const r = w.row, ent = (full.entities || []).find(e => S(e.id) === S(r.entity_id)), who = responsibleOf(full, r);
  const n = COUNTS.map(([t, k, noun, ok = () => true]) => { const c = (full[t] || []).filter(x => S(x[k]) === S(id) && !x.deleted_at && ok(x)).length; return c ? count(c, noun) : ''; }).filter(Boolean);
  const line = (k, v) => (v ? `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>` : '');
  return `<section class="wm-side" aria-label="${attr(head)}"><p class="wm-k">${esc(head)}</p><h4>${esc(nm(r.name))}</h4><dl>${line('النوع', w.type)}${line('الجهة', ent && nm(ent.name_ar || ent.name))}${line('المكان', placeText(full, r))}${line('المسؤول', who && nm(who.name))}${line('فيه', n.join('، ') || 'لا مهام ولا قرارات بعد')}</dl></section>`;
}

export function openMergeDialog(store, router, { from, into, plans = [], redraw = () => {}, byHand = false } = {}) {
  if (!ready(store)) return;
  const full = () => store.full;
  const st = { step: plans.length > 1 ? 0 : 1, from: S(from), into: S(into), opts: { brand: false, phases: false }, pick: {}, p: null, state: 'loading', err: '', retry: null, note: '', miss: null, open: new Set(), leave: null, seen: false };
  const fresh = { pick: () => ({}), opts: () => ({ brand: false, phases: false }) }, kept = new Map();   /* kept: أجوبة كل عمل من أعمال الخطة إن رجع إلى غيره */
  const chosen = () => Object.keys(st.pick).length > 0 || st.opts.brand || st.opts.phases || [...kept.values()].some(k => Object.keys(k.pick).length || k.opts.brand || k.opts.phases);
  /* ما اختاره لا يضيع بضغطة خارج النافذة */
  const { m, close, ask } = shell('wm-modal', 'wm-h', { dirty: chosen, busy: () => {
    if (st.state === 'saving') return true;
    if (st.leave) { st.leave = null; render('keep'); return true; }
    if (chosen()) { st.leave = {}; render('leave'); return true; }
    return false;
  } });
  let turn = 0;
  const said = () => byHand && (seen.data?.not || []).some(p => pairKey(...p) === pairKey(st.from, st.into));

  /* معاينة جديدة: الجواب يبقى ما دامت قيمتاه كما كانتا */
  async function load(why = '') {
    const my = ++turn, was = st.p; st.state = 'loading'; st.err = ''; render();
    let r; try { r = await preview(store, st.from, st.into, { ...st.opts }); } catch (e) { r = { error: S(e?.message || e) }; }
    if (my !== turn || !m.isConnected) return false;
    if (!r || r.error) { st.seen = false; st.state = 'error'; st.err = S(r?.error) || 'تعذّرت قراءة العملين'; st.retry = () => load(why); render('err'); return false; }
    const all = (p) => [...(p?.ask || []), ...(p?.brand?.ask || [])], old = new Map(all(was).map(a => [a.key, a]));
    for (const k of Object.keys(st.pick)) { const a = all(r).find(x => x.key === k), b = old.get(k); if (a && b && (a.old !== b.old || a.plan !== b.plan)) delete st.pick[k]; }
    st.p = r; st.seen = true; st.state = 'ready'; st.note = why; if (why) st.step = needsAnswers(r) ? 2 : 3;
    render(why ? 'note' : 'keep'); return true;
  }
  const asks = () => [...(st.p?.ask || []), ...(st.opts.brand ? st.p?.brand?.ask || [] : [])];
  /* ما يُرسل: أجوبة الأسئلة القائمة وحدها */
  const picks = () => Object.fromEntries(asks().filter(a => st.pick[a.key]).map(a => [a.key, st.pick[a.key]]));

  const TITLE = { 0: 'أي عمل في الخطة؟', 1: 'هل هما عمل واحد؟', 2: 'أيهما الصحيح؟', 3: 'معاينة التوحيد' };
  const stepNo = () => { const two = st.p && !needsAnswers(st.p), last = two ? 2 : 3; return st.step ? `الخطوة ${two && st.step === 3 ? 2 : st.step} من ${last}` : ''; };
  function body() {
    const f = full();
    if (st.step === 0) return `<p class="wm-soft">«${esc(workName(f, st.from))}» يشبه عملين في الخطة.</p><ul class="wm-found">${plans.map(id => `<li><button type="button" class="wm-opt" data-wm-plan="${attr(id)}"><b>${esc(workName(f, id))}</b><small>${esc(placeText(f, rowOf(f, id)))}</small></button></li>`).join('')}</ul>`;
    if (st.step === 1) return `${said() ? '<p class="wm-note" role="status">قلت من قبل إنهما ليسا واحداً. تستطيع المتابعة إن تغيّر رأيك.</p>' : ''}
      <div class="wm-two">${sideHtml(f, st.into, 'في الخطة')}${sideHtml(f, st.from, 'قائم من قبل')}</div>
      ${st.p?.stop?.length ? `<div class="wm-stop" role="alert" tabindex="-1" data-wm-stop>${st.p.stop.map(x => `<p>${esc(x)}</p>`).join('')}${st.p.stop.some(x => /بيانات مالية/.test(x)) ? `<p><a href="#item?id=${attr(encodeURIComponent(st.into))}&tab=finance">مالية عمل الخطة</a> · <a href="#item?id=${attr(encodeURIComponent(st.from))}&tab=finance">مالية العمل القديم</a></p>` : ''}</div>` : '<p class="wm-soft">إن كانا عملاً واحداً بقي سجل الخطة، وانتقل إليه ما في القديم. لا يُحذف شيء، وتستطيع التراجع.</p>'}`;
    if (st.step === 2) return step2();
    return step3();
  }
  const group = (a) => `<fieldset class="wm-q${st.miss === a.key ? ' is-miss' : ''}" data-wm-ask-key="${attr(a.key)}"${st.miss === a.key ? ` aria-describedby="wm-e-${attr(a.key)}"` : ''}><legend>${esc(a.label)}</legend>
    ${a.note ? `<p class="wm-soft">${esc(a.note)}</p>` : ''}
    ${[['plan', 'من الخطة', a.plan], ['old', 'من القديم', a.old]].map(([k, where, v]) => { const long = S(v).length > MORE, key = a.key + ':' + k; return `<label class="wm-r"><input type="radio" name="wm-${attr(a.key)}" value="${k}"${st.pick[a.key] === k ? ' checked' : ''}><span><b class="${long && !st.open.has(key) ? 'wm-long' : ''}">${v ? esc(v) : 'فارغ'}</b><small>${where}</small></span></label>${long && !st.open.has(key) ? `<button type="button" class="btn sm ghost wm-full" data-wm-full="${attr(key)}">اعرض النص كاملاً</button>` : ''}`; }).join('')}
    ${st.miss === a.key ? `<p class="wm-err" id="wm-e-${attr(a.key)}" role="alert">اختر قيمة «${esc(a.label)}»</p>` : ''}</fieldset>`;
  const tick = (k, text, subs, off = '') => `<div class="wm-t"><label class="wm-r"><input type="checkbox" data-wm-opt="${k}"${st.opts[k] ? ' checked' : ''}${off ? ' disabled' : ''}><span><b>${text}</b>${subs.filter(Boolean).map(x => `<small>${x}</small>`).join('')}${off ? `<small class="wm-why">${esc(off)}</small>` : ''}</span></label></div>`;
  function step2() {
    const p = st.p, b = p.brand, ph = p.phases || {};
    const own = asks().filter(a => (p.ask || []).includes(a)), more = asks().filter(a => !own.includes(a));
    const ticks = [b && b.old && b.plan && (b.ok !== false || b.why) ? tick('brand', `وحّد براند «${esc(nameIn(b.old))}» مع براند الخطة «${esc(nameIn(b.plan))}» أيضاً`, [b.works ? `${b.works === 1 ? 'ينتقل معه' : b.works === 2 ? 'ينتقل معه' : 'تنتقل معه'} ${esc(count(b.works, 'work'))}` : ''], b.ok === false ? b.why : '') : '',
      ph.ask ? tick('phases', `انقل مراحل العمل القديم أيضاً (<span class="tnum">${ph.n}</span>)`, ['تبقى محفوظة في القديم إن لم تنقلها', p.into?.card && ph.names?.length ? `تظهر هذه المراحل لصاحب البطاقة في رابطه: ${esc(ph.names.join('، '))}` : '']) : ''].filter(Boolean);
    return `${own.length ? `<p class="wm-soft">القيمتان مختلفتان. اختر ما يبقى في السجل الموحد.</p>${own.map(group).join('')}` : ''}
      ${ticks.length ? `<div class="wm-ticks"><p class="wm-k">اختياري</p>${ticks.join('')}${more.map(group).join('')}</div>` : more.map(group).join('')}`;
  }
  const nameIn = (x) => nm(typeof x === 'object' ? x.name : x);
  function step3() {
    const L = previewLines(st.p, { ...st.opts, pick: picks() }), rows = ['stay', 'move', 'fill', 'archive', 'brand', 'phases', 'keep', 'access'].flatMap(k => list(L[k]).map(t => [k, t]));
    const line = ([k, t]) => { const i = t.indexOf(': '), head = i > 0 && i < 24 ? t.slice(0, i) : ''; return `<li data-wm-l="${k}">${head ? `<b>${esc(head)}</b><span>${esc(t.slice(i + 2))}</span>` : `<span>${esc(t)}</span>`}</li>`; };
    const mine = asks().filter(a => st.pick[a.key]);
    return `<ul class="wm-plan" data-wm-plan-lines>${rows.map(line).join('')}${mine.length ? `<li data-wm-l="pick"><b>اخترت</b><span>${mine.map(a => `${esc(a.label)}: ${esc(clip(a[st.pick[a.key]]))}`).join('<br>')}</span></li>` : ''}</ul>
      ${list(L.warn).map(t => `<p class="wm-note" data-wm-l="warn">${esc(t)}</p>`).join('')}
      <p class="wm-soft">تستطيع التراجع في أي وقت، وما تغيّره بعد التوحيد يبقى كما غيّرته.</p>`;
  }
  const clip = (t) => (S(t).length > 60 ? S(t).slice(0, 60) + '…' : S(t) || 'فارغ');
  function foot() {
    const wait = st.state !== 'ready', stop = st.p?.stop?.length, dis = wait ? ' disabled' : '', back = `<button class="btn" type="button" data-wm-back${st.state === 'loading' || st.state === 'saving' ? ' disabled' : ''}>رجوع</button>`;
    if (st.step === 0) return '<button class="btn" type="button" data-wm-x>إلغاء</button>';
    if (st.step === 1) return `${stop ? '' : `<button class="btn primary" type="button" data-wm-yes${dis}>نعم، وحّدهما</button>`}<button class="btn" type="button" data-wm-no${st.state === 'loading' ? ' disabled' : ''}>ليسا واحداً</button><button class="btn ghost" type="button" data-wm-later>لاحقاً</button>${plans.length > 1 ? back.replace(' disabled', '') : ''}`;
    if (st.step === 2) return `<button class="btn primary" type="button" data-wm-next${dis}>التالي</button>${back}<button class="btn ghost" type="button" data-wm-x>إلغاء</button>`;
    return `<button class="btn primary" type="button" data-wm-go${dis}>${st.state === 'saving' ? 'جارٍ التوحيد…' : 'وحّدهما'}</button>${back}<button class="btn ghost" type="button" data-wm-x${st.state === 'saving' ? ' disabled' : ''}>إلغاء</button>`;
  }
  /* to: أين يذهب التركيز بعد الرسم. keep: يبقى على ما كان عليه */
  function render(to = 'head') {
    const a = document.activeElement, at = m.contains(a) ? (a.name ? `[name="${CSS.escape(a.name)}"][value="${a.value}"]` : a.dataset.wmOpt ? `[data-wm-opt="${a.dataset.wmOpt}"]` : '') : '', top = m.querySelector('.modal-body')?.scrollTop || 0, step = m.dataset.wmStep;
    m.dataset.wmStep = String(st.step); m.toggleAttribute('aria-busy', st.state === 'loading' || st.state === 'saving'); if (m.hasAttribute('aria-busy')) m.setAttribute('aria-busy', 'true');
    m.innerHTML = `<div class="modal-head"><div><h3 id="wm-h" tabindex="-1">${TITLE[st.step]}</h3>${stepNo() ? `<small class="wm-step">${stepNo()}</small>` : ''}</div><button class="btn sm ghost" type="button" data-wm-x aria-label="إغلاق"${st.state === 'saving' ? ' disabled' : ''}>✕</button></div>
      <div class="modal-body"${st.step === 3 ? ' tabindex="0" role="region" aria-labelledby="wm-h"' : ''}>${st.note ? `<p class="wm-note" role="status" tabindex="-1" data-wm-note>${esc(st.note)}</p>` : ''}${body()}</div>
      ${st.leave ? '<div class="wm-state ch-leave" role="alert"><span>ما اخترته لم يُحفظ بعد.</span><span class="ch-acts"><button type="button" class="btn sm" data-wm-stay>تابع</button><button type="button" class="btn sm ghost" data-wm-leave>اتركه</button></span></div>' : ''}
      ${st.leave ? '' : st.state === 'loading' && st.step ? '<p class="wm-state" role="status">نقرأ العملين…</p>' : st.state === 'error' ? `<div class="wm-state is-err" role="alert" tabindex="-1" data-wm-err><span>${esc(st.err)}</span><button type="button" class="btn sm" data-wm-again>أعد المحاولة</button></div>` : ''}
      <div class="modal-foot wm-foot">${foot()}</div>`;
    const same = step === m.dataset.wmStep, box = m.querySelector('.modal-body'); if (same) box.scrollTop = top;
    const t = to === 'miss' ? m.querySelector('.is-miss input') : to === 'note' ? m.querySelector('[data-wm-note]') : to === 'leave' ? m.querySelector('[data-wm-stay]') : to === 'err' ? m.querySelector('[data-wm-again]') : same && at ? m.querySelector(at) : null;
    const el = t || m.querySelector('#wm-h'); el?.focus({ preventScroll: !t || to === 'keep' }); if (to === 'miss') el?.closest('fieldset')?.scrollIntoView({ block: 'nearest' });
  }

  const done = async () => { redraw(); };
  async function save() {
    st.state = 'saving'; st.err = ''; render();
    let now = true; const after = () => { if (!now) return reread(store).then(redraw); now = false; };   /* بعد «تراجع» من الرسالة: تُقرأ الحال ويُعاد الرسم */
    let r; try { r = await unify(store, st.from, st.into, { ...st.opts }, picks(), st.p.seal, after); } catch (e) { r = { error: S(e?.message || e) }; }
    if (r?.ok) { await reread(store); close(); landing(st.into); await done(); return; }
    if (r?.stale) { await load('تغيّر شيء بعد المعاينة. راجعها من جديد'); return; }
    st.state = 'error'; st.retry = save; st.err = r?.busy ? (typeof r.busy === 'string' ? r.busy : 'المنصة مشغولة الآن. أعد بعد لحظة') : S(r?.error) || 'لم نعرف هل تم. أعد المحاولة'; render('err');
  }
  m.addEventListener('click', async (e) => {
    const b = e.target.closest('button, a'); if (!b) return; const d = b.dataset;
    if (b.matches('a[href]')) { if (st.state === 'saving' || chosen()) { e.preventDefault(); ask(); if (st.leave) st.leave.to = b.getAttribute('href'); } else close(); return; }
    if ('wmX' in d) return ask();
    if ('wmStay' in d) { st.leave = null; return render(); }
    if ('wmLeave' in d) { const to = st.leave?.to; close(); if (to) location.hash = to; return; }
    st.leave = null;
    if (d.wmPlan) { const k = kept.get(d.wmPlan); kept.delete(d.wmPlan); st.into = d.wmPlan; st.pick = k?.pick || fresh.pick(); st.opts = k?.opts || fresh.opts(); st.p = k?.p || null; st.miss = null; st.note = ''; st.step = 1; return load(); }
    if ('wmAgain' in d) return st.retry?.();
    if (d.wmFull) { st.open.add(d.wmFull); return render('keep'); }
    if (m.dataset.modeLock) return;
    if ('wmYes' in d) { st.step = needsAnswers(st.p) ? 2 : 3; return render(); }
    if ('wmBack' in d) {
      st.note = ''; st.err = ''; st.retry = null; st.miss = null;
      if (st.step === 1) { turn++; kept.set(st.into, { pick: st.pick, opts: st.opts, p: st.p }); st.pick = fresh.pick(); st.opts = fresh.opts(); st.p = null; st.step = 0; st.state = 'ready'; return render(); }
      st.step = st.step === 3 && needsAnswers(st.p) ? 2 : 1;
      if (!st.seen) return load();   /* المعاينة نفسها لم تُقرأ */
      st.state = 'ready'; return render();
    }
    if ('wmLater' in d) { for (const id of plans.length > 1 ? plans : [st.into]) later(pairKey(st.from, id)); close(); toastInfo('نذكّرك به بعد أسبوع على هذا الجهاز'); return done(); }
    if ('wmNo' in d) { b.disabled = true; const r = await notSame(store, st.from, st.into, true, async () => { await reread(store); redraw(); }); if (r?.error || r?.busy || r === false) { st.state = 'error'; st.err = S(r?.error) || 'لم يُحفظ'; st.retry = () => load(); return render('err'); } await reread(store); close(); return done(); }
    if ('wmNext' in d) { const k = answersReady(activeAsk(), picks()); if (k) { st.miss = k; return render('miss'); } st.miss = null; st.note = ''; st.step = 3; return render(); }
    if ('wmGo' in d) return save();
  });
  /* أسئلة البراند تُعرض مع علامته وحدها */
  const activeAsk = () => ({ ...st.p, brand: st.p.brand && st.opts.brand ? st.p.brand : st.p.brand ? { ...st.p.brand, ask: [] } : null });
  m.addEventListener('change', (e) => {
    const t = e.target, bar = st.leave; st.leave = null;   /* تابع بلا ضغط «تابع»: السؤال يذهب، ولا يحجب القراءة ولا سببها */
    if (t.type === 'radio') { const k = t.closest('[data-wm-ask-key]').dataset.wmAskKey; st.pick[k] = t.value; if (st.miss === k) st.miss = null; else if (!bar) return; render('keep'); }
    else if (t.dataset.wmOpt) { st.opts[t.dataset.wmOpt] = t.checked; load(); }
  });
  if (st.step) load(); else { st.state = 'ready'; render(); }
}

/* بعد التوحيد: سطر العمل الموحد يومض ويأخذ التركيز */
function landing(id, tries = 25) {
  setTimeout(() => {
    const li = document.querySelector(`[data-pd-work="${CSS.escape(S(id))}"]`); if (!li) return void (tries && document.querySelector('.pd') && landing(id, tries - 1));
    for (let d = li.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
    li.classList.add('landed'); li.scrollIntoView({ block: 'center' }); li.querySelector('a')?.focus({ preventScroll: true });
  }, 80);
}

/* ═══ الروابط القديمة ═══ */
/* { params, name } لصفحة السجل الموحد بالتبويب والمستوى نفسيهما، أو null. old=1: السجل المحفوظ كما هو */
export function unifiedRoute(full, view, params = {}) {
  const key = view === 'item' || view === 'project' ? 'id' : view === 'brands' ? 'b' : '';
  /* «الشجرة»: at=item:<القديم> يقف على الموحد */
  if (params.at && unifiedKey(full, params.at) !== S(params.at)) return { params: { ...params, at: unifiedKey(full, params.at) }, name: '' };
  if (!key || !params[key] || params.old === '1') return null;
  const kind = key === 'b' ? 'brand' : 'work', id = resolveUnified(full, kind, params[key]); if (!id) return null;
  const was = kind === 'work' ? findWork(full, params[key])?.row : (full.brands || []).find(b => S(b.id) === S(params[key]));
  return { params: { ...params, [key]: id }, name: nm(was?.name || '') };
}
/* مفتاح «item:<معرّف>» أو «brand:<معرّف>» ← مفتاح السجل الموحد (الخريطة والمهام و«زرتَ مؤخراً») */
export function unifiedKey(full, key) {
  const [kind, id] = S(key).split(/:(.*)/s); if (!id || !['item', 'brand'].includes(kind)) return key;
  const to = resolveUnified(full, kind === 'brand' ? 'brand' : 'work', id); return to ? kind + ':' + to : key;
}
/* ما يمنع التوحيد استرجاعه أو حذفه يخرج من الدفعة قبل أول كتابة. { keep, left: النص أو '' } */
export function splitUnified(full, kind, ids, action) {
  const why = new Map(ids.map(id => [id, unifiedBlock(full, kind === 'line' ? 'concept' : kind, id, action)])), keep = ids.filter(id => !why.get(id)), n = ids.length - keep.length;
  return { keep, left: !n ? '' : ids.length === 1 ? why.get(ids[0]) : n === 1 ? 'تُرك واحد لأنه موحّد' : n === 2 ? 'تُرك 2 لأنهما موحّدان' : `تُرك ${n} لأنها موحّدة` };
}
/* السجل القديم كما حُفظ (من الأرشيف)، للقراءة */
export function oldRecordHtml(store, id) {
  const full = store.full, w = findWork(full, id), to = w && resolveUnified(full, 'work', id); if (!w?.row.unified_into) return '';
  const r = w.row, ph = (full.project_phases || []).filter(p => S(p.item_id) === S(id) && !p.deleted_at), line = (k, v) => (v ? `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>` : ''), ent = (full.entities || []).find(e => S(e.id) === S(r.entity_id));
  return `<section class="wm-old card" data-wm-old><p class="wm-k">السجل القديم، للقراءة</p><h1 tabindex="-1">${esc(nm(r.name))}</h1>
    <p>${to ? `وُحّد في <a href="#item?id=${attr(encodeURIComponent(to))}">«${esc(workName(full, to))}»</a>` : 'وُحّد في عمل آخر'}${r.archived_at ? ` وأُرشف في ${esc(dualDate(riyadhDay(r.archived_at)))}` : ''}. ما فيه من مهام وقرارات انتقل إلى السجل الموحد.</p>
    <dl class="wm-dl">${line('النوع', w.type)}${line('الجهة', ent && nm(ent.name_ar || ent.name))}${line('المسؤول', nm(responsibleOf(full, r)?.name || ''))}${line('الوصف', r.description)}</dl>
    ${ph.length ? `<h2>مراحله المحفوظة</h2><ul class="wm-ph">${ph.map(p => `<li><b>${esc(nm(p.name_ar))}</b><small>${esc([p.start_date, p.end_date].filter(Boolean).map(d => gregorian(d)).join(' إلى '))}</small></li>`).join('')}</ul>` : ''}
    <div class="wm-acts">${to ? `<a class="btn primary" href="#item?id=${attr(encodeURIComponent(to))}">افتح السجل الموحد</a>` : ''}<a class="btn" href="#admin?tab=archive&sub=archived">الأرشيف</a></div></section>`;
}
