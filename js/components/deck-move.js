/**
 * components/deck-move.js — السحب والإفلات و«انقل إلى…» في «المحفظة كاملة».
 * لا نقل جديد: الخطة من move-model، والكتابة وحداتها من move-dialog (صلاحية المجلس قبل كل كتابة، الكل أو لا شيء، «تراجع» واحد).
 */
import { wireDraggable, wireDropZone, dropLostDrag } from './drag-drop.js';
import { openInfoSheet, closeObjectSheet } from './object-sheet.js';
import { openForm } from './modal.js';
import { offerUndo } from './undo.js';
import { toastInfo } from './toast.js';
import { units, failed } from './move-dialog.js';
import { writeIn } from '../queue-actions.js';
import { runUnits, unmoved } from '../works-table-actions.js';
import { undoable } from '../one-op.js';
import { destinations, movePlan, parentsFirst, followersOf, quoted, placeOf } from '../move-model.js';
import { moveVerdict, moveFacts, stagePlan } from '../deck-move-model.js';
import { canWriteCouncil } from '../council-gate.js';
import { riyadhToday, riyadhDay } from '../dates.js';
import { uid } from '../models.js';
import { nameText as nm } from '../terms.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { count } from '../ar.js';

const S = (v) => (v == null ? '' : String(v));
const makeId = () => uid('cn');
const NO_WRITE = 'لا تملك صلاحية الكتابة في هذا المجلس';
const GUARD = 400;   /* نقرة ثانية أو Enter مستمر عقب الفتح لا يختار محفظة */
const FAR = 40;   /* انزلاق قصير بالفأرة لا ينقل شيئاً: لا إفلات قبل هذه المسافة من نقطة الالتقاط */

const targets = (store, id) => destinations(store.full, { kind: 'work', id }, c => canWriteCouncil(store, c))
  .map((o, i) => ({ ...o, i, at: Number((store.full.portfolios || []).find(p => S(p.id) === o.value)?.sort_order ?? 1e9), place: placeOf(store.full, { portfolioId: o.value }), v: moveVerdict(store.full, id, o.value, { makeId }) }))
  .sort((a, b) => a.v.why.includes('org') - b.v.why.includes('org') || a.v.why.includes('council') - b.v.why.includes('council') || a.at - b.at || a.i - b.i);   /* ترتيب الشاشة: مجلسه أولاً */

/* موطن البراند بمرحلته، ومن مجلس النقل نفسه: قد يكون المستخدم فتح مجلساً آخر قبل «تراجع». تراجعه يعيد المراحل كما كانت، ويُرفض كله إن تغيّر الموطن بعد النقل. لا UPDATE للمراحل في القاعدة (v6_103): حذف ثم إضافة */
function brandUnits(store, v, dest) {
  const b = v.brand, was = b.portfolio_id ?? null, now = Date.now();
  const { remove, add } = stagePlan(store.full, b, dest, { today: riyadhToday(), me: store.auth?.user?.id ?? null, dayOf: riyadhDay });
  const rows = add.map(([portfolio_id, started_on, reason], i) => ({ id: uid('bst'), brand_id: S(b.id), portfolio_id, started_on, reason, created_at: new Date(now + i).toISOString() }));
  const drop = (r) => store.actRemove('brand_stages', r.id), put = (r) => store.actCreate('brand_stages', { ...r }), home = (pf) => store.actUpdate('brands', b.id, { portfolio_id: pf });
  const at = (place, fn) => () => { if (!writeIn(store, place.councilId)) throw new Error(NO_WRITE); return fn(); };
  const step = (run, undo) => ({ run: at(v.plan.from, run), undo: at(v.plan.dest, undo) });
  return [
    ...remove.map(r => step(() => drop(r), () => put(r))), ...rows.map(r => step(() => put(r), () => drop(r))),
    { check: (seen) => { store.assertOnline?.('other'); unmoved(store, { table: 'brands', id: b.id, patch: { portfolio_id: S(dest) } }, seen); },
      ...step(() => home(S(dest)), () => home(was)) }];
}

/* حارس قبل المعاينة وقبل الكتابة: لا يكفي إخفاء الوجهة. يعيد نص السبب، أو null حين يجوز النقل */
function barred(store, v) {
  if (v.mode === 'none') return `«${nm(v.row.name)}» في هذه المحفظة الآن`;
  if (!canWriteCouncil(store, v.plan.from.councilId) || !canWriteCouncil(store, v.plan.dest.councilId)) return NO_WRITE;
  if (v.brand && store.online === false) return 'نقل بطاقة البراند يحتاج اتصالاً بالإنترنت';   /* المراحل لا تُكتب من طابور «دون اتصال» */
  return null;
}
/* الحكم من البيانات الآن: قد تتغير بين الالتقاط والإفلات، أو والمعاينة مفتوحة */
function judge(store, id, dest) {
  try {
    const v = moveVerdict(store.full, id, dest, { makeId }), stop = barred(store, v);
    return stop ? void toastInfo(stop) : v;
  } catch (e) { failed(e); }
}

/* also: أعمال البراند التي اختارها. الآباء أولاً فلا ينفك عمل عن أبيه، وما تركه يبقى ولو انتقل أبوه */
export async function runDeckMove(store, id, dest, also = [], done) {
  const v = judge(store, id, dest); if (!v) return;
  const name = nm(v.row.name), to = v.plan.dest.pfName, ids = [S(id), ...also.map(S)], keep = v.others.map(w => w.id).filter(w => !ids.includes(w));
  try {
    const n = also.length + followersOf(store.full, ids, dest, keep).length;
    const undo = await undoable(store, (s) => runUnits((function* () {
      for (const x of parentsFirst(s.full, ids.map(w => ({ kind: 'work', id: w })))) yield* units(s, movePlan(s.full, { ...x, dest }, { makeId, keep }), x.id === S(id) ? `نقل «${name}» إلى ${v.plan.dest.label}` : `نقل مع «${name}»`);
      if (v.homeFollows) yield* brandUnits(s, v, dest);
    })()));
    offerUndo(`نُقل «${name}»${n ? ` ومعه ${count(n, 'work')}` : ''} إلى ${to}`, undo, () => redraw(done));
  } catch (e) { failed(e, () => redraw(done)); return redraw(done); }
  lastMoved.id = S(id);
  redraw(done, id);
}

/* آخر ما نُقل: طيّته تُرسم مفتوحة حتى يطويها المستخدم (plan-deck.js)، فيُرى أين حطّ */
export const lastMoved = { id: null };

/* لا رسم فوق سحب جارٍ: نقل سابق ينتهي حفظه والمستخدم يسحب بطاقة أخرى، فينتظر الرسم نهاية السحب */
let held = null;
function redraw(done, id = null) {
  if (drag) { held = { done, ids: [...(held?.ids || []), ...(id ? [id] : [])] }; return; }
  done?.();
  if (id) landed(id);
}
function release() {
  if (drag || !held) return;
  const h = held; held = null;
  h.done?.(); h.ids.forEach(i => landed(i));
}

let byHand = false;   /* آخر طريق: سحب بالفأرة (لا تركيز بعده) أو القائمة */
/* بعد الرسم الجديد: تومض البطاقة في مكانها، ويعود إليها التركيز إن ضاع مع الرسم */
function landed(id, tries = 12) {
  setTimeout(() => {
    const b = document.querySelector(`[data-pd-move="${CSS.escape(S(id))}"]`), a = document.activeElement;
    if (!b) return void (tries && landed(id, tries - 1));
    b.closest('.pd-work').classList.add('landed');
    if (!byHand && (!a || a === document.body || a.matches('main, #app-root, [role="main"]'))) b.focus({ preventScroll: true });
  }, 60);
}

/* المحفظة بارزة، وتحتها كيانها ومجلسها */
const above = (p) => (p.portfolioId ? p.label.split(' · ').slice(0, 2).join(' · ') : p.label);
const place = (word, p) => `<small>${word}</small><b>${esc(p.pfName || 'بلا محفظة')}</b><small>${esc(above(p))}</small>`;

function ask(store, id, dest, done) {
  const v = judge(store, id, dest); if (!v) return;
  if (v.mode === 'now') return runDeckMove(store, id, dest, [], done);
  const name = nm(v.row.name), across = v.why.includes('org') ? 'إلى كيان آخر' : v.why.includes('council') ? 'إلى مجلس آخر' : '';
  openForm({ title: `انقل «${name}» ${across}`.trim(), confirmLabel: 'انقل',
    intro: `<div class="imp-preview dm-ask" data-imp="move" data-dm-why="${v.why.join(' ')}">
      <div class="dm-route"><span>${place('من', v.plan.from)}</span><i aria-hidden="true"></i><span class="to">${place('إلى', v.plan.dest)}</span></div>
      <dl class="dm-facts">${moveFacts(v).map(([k, t, d]) => `<div data-dm-fact="${k}"><dt>${esc(t)}</dt><dd>${esc(d)}</dd></div>`).join('')}</dl>
      ${v.others.length ? `<fieldset class="dm-also"><legend>أعمال أخرى لبراند «${esc(nm(v.brand.name))}» في المحفظة نفسها</legend>${v.others.map(w => `<label><input type="checkbox" data-dm-also="${attr(w.id)}" checked><span>${esc(nm(w.name))}<small data-dm-follow="${attr(w.id)}"></small></span></label>`).join('')}<small>ما تتركه يبقى في مكانه.</small></fieldset>` : ''}
      <p class="imp-note muted">«تراجع» يعيد كل ما تغيّر كما كان.</p></div>`,
    confirm: () => { if (soon(opened)) return false; void runDeckMove(store, id, dest, picked(true), done); } });
  const opened = performance.now(), box = document.querySelector('.dm-also');
  /* ما يتبع كل عمل مختار ولا يحمل البراند يُسمّى تحته، ويتبدل مع الاختيار */
  const follow = () => {
    const list = followersOf(store.full, [id, ...picked(true)], dest, picked(false));
    box.querySelectorAll('[data-dm-follow]').forEach(el => { const mine = list.filter(x => x.with === el.dataset.dmFollow); el.textContent = mine.length ? `ومعه ${quoted(mine)}` : ''; });
  };
  if (box) { box.addEventListener('change', follow); follow(); }
}
const picked = (on) => [...document.querySelectorAll('[data-dm-also]')].filter(i => i.checked === on).map(i => i.dataset.dmAlso);
const soon = (t) => performance.now() - t < GUARD;
/* Enter المضغوط يتكرر: لا يختار محفظة ولا يؤكد معاينة فُتحت تحته */
if (typeof document !== 'undefined') document.addEventListener('keydown', e => {
  if (e.repeat && e.key === 'Enter' && document.querySelector('.dm-sheet, .modal[data-open="true"] .dm-ask')) { e.preventDefault(); e.stopPropagation(); }
}, true);

/* «انقل إلى…»: الطريق نفسه بلا سحب (لمس، ولوحة مفاتيح، وقارئ شاشة) */
function openSheet(store, id, anchor, done) {
  byHand = false;
  const list = targets(store, id);
  if (!list.length) return toastInfo('لا محفظة أخرى تكتب فيها');
  const v = list[0].v, groups = new Map();
  for (const t of list) { const k = t.place.councilId || ''; (groups.get(k) || groups.set(k, []).get(k)).push(t); }
  const el = openInfoSheet({ title: `انقل «${nm(v.row.name)}» إلى…`, kicker: `الآن في ${v.plan.from.pfName || 'بلا محفظة'}`, anchor, cls: 'dm-sheet',
    html: [...groups.values()].map(g => `<h5>${esc(above(g[0].place))}</h5>${g.map(t => `<button type="button" class="dm-to" data-dm-to="${attr(t.value)}">${dot(store, t.value)}<b>${esc(t.place.pfName)}</b><small>${t.v.mode === 'now' ? 'ينتقل فوراً' : 'معاينة ثم نقل'}</small></button>`).join('')}`).join('') });
  const opened = performance.now();
  el.addEventListener('click', e => { const b = e.target.closest('[data-dm-to]'); if (!b || e.detail > 1 || soon(opened)) return; closeObjectSheet(); ask(store, id, b.dataset.dmTo, done); });
  el.addEventListener('keydown', e => {   /* الأسهم بين المحافظ، وTab يبقى داخل القائمة */
    const all = [...el.querySelectorAll('.dm-to')], i = all.indexOf(document.activeElement), stops = [el.querySelector('.os-close'), ...all];
    const to = e.key === 'ArrowDown' ? all[(i + 1) % all.length] : e.key === 'ArrowUp' ? all.at(i < 1 ? -1 : i - 1)
      : e.key === 'Tab' ? stops.at((stops.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1)) % stops.length) : null;
    if (to) { e.preventDefault(); to.focus(); }
  });
  el.querySelector('.dm-to').focus({ preventScroll: true });
}

/* النقطة بلون عمودها على الشاشة، وبلون المحفظة إن لم يكن لها عمود */
const dot = (store, id) => {
  const col = document.querySelector(`[data-pd-drop="${CSS.escape(S(id))}"]`)?.closest('.pd-col'), tone = ['gold', 'teal', 'rose', 'slate'].find(t => col?.classList.contains(t));
  const c = S((store.full.portfolios || []).find(p => S(p.id) === S(id))?.color);
  return `<span class="dm-dot ${tone || ''}"${tone ? '' : ` style="--c:${attr(/^#[0-9a-f]{3,8}$/i.test(c) ? c : 'var(--ink-3)')}"`}></span>`;
};

/** bindDeckMove(root, store, done): root جسم الصفحة الذي رُسم الآن (يُستبدل مع كل رسم فلا تتكرر المستمعات) */
export function bindDeckMove(root, store, done) {
  dropLostDrag();   /* رسم من طريق آخر أزال البطاقة المسحوبة */
  endDrag();
  root.addEventListener('click', e => { const b = e.target.closest('[data-pd-move]'); if (b) openSheet(store, b.dataset.pdMove, b, done); });
  root.addEventListener('dragover', e => {   /* ما لا يكتب فيه لا يقبل الإفلات، ولا تضيء محفظة ما دام الإفلات انزلاقاً */
    const z = e.target.closest('[data-pd-drop]');
    if (z?.dataset.dmState !== 'no' && (!drag || far(e))) return;
    e.stopPropagation(); if (z) z.dataset.dragOver = 'false';
  }, true);
  const later = (fn) => setTimeout(() => { release(); fn?.(); }, 0);   /* بعد dragend: لا نافذة أثناء السحب، ثم ما انتظر من رسم */
  const drop = (dest) => (p) => { if (p.from !== dest) later(() => { byHand = true; ask(store, p.id, dest, done); }); };
  root.querySelectorAll('[data-pd-drop]').forEach(z => wireDropZone(z, 'deck-work', drop(z.dataset.pdDrop)));
  root.querySelectorAll('.pd-work.can').forEach(li => {
    const id = li.dataset.pdWork, from = li.closest('[data-pd-drop]')?.dataset.pdDrop || '';
    wireDraggable(li, { type: 'deck-work', id, from }, { onPick: () => openSheet(store, id, li.querySelector('[data-pd-move]'), done) });
    li.addEventListener('dragstart', (e) => {
      endDrag();
      const mine = drag = { x: e.clientX + scrollX, y: e.clientY + scrollY, top: e.clientY > innerHeight / 2, over: null };
      document.addEventListener('dragend', () => { if (drag !== mine) return; const shut = mine.over?.dataset.dmState === 'no'; endDrag(); if (shut) toastInfo(NO_WRITE); later(); }, { once: true });   /* على المستند: يصل ولو أُزيلت البطاقة (dropLostDrag) */
      requestAnimationFrame(() => { if (drag === mine) startDrag(root, store, id, from, li, drop, () => later(() => openSheet(store, id, li.querySelector('[data-pd-move]'), done))); });
    });
  });
}

/* السحب الجاري: نقطة الالتقاط، وآخر محفظة تحت المؤشر، وشريط الوجهات */
let drag = null;
/* المسافة على الصفحة لا على الشاشة: التمرير والمؤشر ثابت مسافة أيضاً */
const far = (e) => !!drag && Math.hypot(e.clientX + scrollX - drag.x, e.clientY + scrollY - drag.y) >= FAR;
/* الشريط: محافظ مجلس العمل في صف واحد، و«محفظة أخرى…» للباقي. يظهر بعيداً عن المؤشر، ولا يعمل حتى يبتعد السحب */
function startDrag(root, store, id, from, li, drop, more) {
  const list = targets(store, id), ok = new Set(list.map(t => t.value)), at = drag;
  root.querySelectorAll('[data-pd-drop]').forEach(z => { z.dataset.dmState = z.dataset.pdDrop === from ? 'here' : ok.has(z.dataset.pdDrop) ? 'ready' : 'no'; });
  const near = list.filter(t => !t.v.why.includes('council')), rest = list.length - near.length;
  const el = document.createElement('div'); el.className = 'dm-strip' + (at.top ? ' top' : ''); el.setAttribute('aria-hidden', 'true');
  if (list.length) {
    el.innerHTML = `<p>أفلت «${esc(nm(list[0].v.row.name))}» في</p>${near.map(t => `<div class="dm-tile${t.v.mode === 'now' ? '' : ' ask'}" data-dm-tile="${attr(t.value)}">${dot(store, t.value)}<b>${esc(t.place.pfName)}</b><small>${t.v.mode === 'now' ? 'ينتقل فوراً' : 'معاينة أولاً'}</small></div>`).join('')}${rest ? `<div class="dm-tile ask" data-dm-more><b>محفظة أخرى…</b><small>${near.length ? 'في مجلس أو كيان آخر' : 'اختر من القائمة'}</small></div>` : ''}`;
    document.body.append(el);
    el.querySelectorAll('[data-dm-tile]').forEach(z => wireDropZone(z, 'deck-work', drop(z.dataset.dmTile)));
    el.querySelectorAll('[data-dm-more]').forEach(z => wireDropZone(z, 'deck-work', more));
  }
  at.track = (e) => {
    at.over = far(e) && e.target.closest?.('[data-pd-drop]') || null;
    if (el.classList.contains('on') || !far(e)) return;
    const r = li.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) el.classList.add('on');
  };
  document.addEventListener('dragover', at.track, true);
  at.stop = () => { document.removeEventListener('dragover', at.track, true); el.remove(); root.querySelectorAll('[data-dm-state]').forEach(z => delete z.dataset.dmState); };
}
function endDrag() { drag?.stop?.(); drag = null; }
