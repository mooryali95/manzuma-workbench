/**
 * card.js (v6.119) · صفحة الجوال «بطاقاتي»: /card#<الرمز>. بلا دخول ولا مخزن المنصة ولا عامل خدمة.
 * الرمز في الذاكرة وفي عنوان الصفحة وحدهما؛ والمسودة في الجهاز بمفتاح من بصمته، لا به.
 * هنا الشبكة والأحداث والتنقل. الحساب في card-rules.js، والمسودة والإرسال مرة واحدة في card-store.js، والرسم في card-draw.js.
 */
import { SUPABASE } from '../config.js';
import { riyadhToday } from './dates.js';
import { VIEWS, altMissing, askLabel, barBox, blockNow, calmView, dayHint, errorField, fid, firstTab, goneDay, guideBox, infoOf, namesOf, otherOf, plan, planOf, stateChip, stepsBox, updateLines, weekOnly } from './card-draw.js';
import { LIMITS, cardError, cleanText, draftError, kindOf, membersInfo, newDraft, planNext, reqRows, rowError } from './card-rules.js';
import { createStore } from './card-store.js';
import { printer } from './card-print.js';

const API = SUPABASE.url + '/functions/v1/card', AGE = 60000;
const root = document.getElementById('app'), live = document.getElementById('say');
const token = location.hash.slice(1).trim();
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));
let store = null, askedAt = 0, held = null, lastNothing = null, catching = false;   /* held: قراءة وصلت وهو يكتب. catching: نافذة أخرى أرسلت ونقرأ الصفحة */
const X = { page: null, today: '', store: null, view: { v: 'list' }, ui: { tab: {}, open: {}, order: {}, was: {}, extra: {}, alt: {}, more: {} }, err: null, busy: false, fail: null, landed: '', note: '', ask: '', receipts: {}, single: false, uuid };
const $ = (id) => document.getElementById(id);
const cardOf = (id) => X.page?.cards.find(c => c.id === id) || null;
const here = () => cardOf(X.view.card);
const reqOf = (id) => here()?.reqs.find(r => r.id === id) || null;
const say = (x) => { live.textContent = ''; setTimeout(() => { live.textContent = x; }, 60); };

/* ─── الخادم ─── */
async function post(body) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 25000);
  try {
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, token }), signal: stop.signal, referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store' });
    const j = await r.json();
    return j && typeof j === 'object' && 'ok' in j ? j : { ok: false, code: 'net' };
  } catch { return { ok: false, code: 'net' }; } finally { clearTimeout(timer); }
}

/* ─── الجهاز ─── */
async function openStore() {
  let id = ''; try { id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('card:' + token)))].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join(''); } catch { /* بلا بصمة لا يُحفظ شيء */ }
  const KEY = 'mw.card2.' + id, OLD = 'mw.card.' + id, safe = (f, no) => { try { return f(); } catch { return no; } };
  store = X.store = createStore({
    uuid, read: () => id ? safe(() => localStorage.getItem(KEY), null) : null, write: (v) => !!id && safe(() => { localStorage.setItem(KEY, v); return true; }, false),
    old: () => id ? safe(() => localStorage.getItem(OLD), null) : null, erase: (k) => safe(() => localStorage.removeItem(k || OLD)),
    others: () => safe(() => Object.keys(localStorage).filter(k => /^mw\.card2?\./.test(k) && k !== KEY && k !== OLD).map(key => ({ key, raw: localStorage.getItem(key) })), []),
  });
  addEventListener('storage', (ev) => {
    if (ev.key !== KEY || !ev.newValue) return; store.merge(ev.newValue); if (!X.page) return;
    if (!X.busy) failNow('', true);
    if (store.behind()) { paint(); catchUp(); } else if (!typing() && !X.busy) render(); else paint();
  });
}
/* كل صفحة تصل تمر من هنا: تُعتمد في المسودة، ثم تُعرض */
function adopt(res) { const wrong = X.page?.wrong; store.adopt(res); take(res); if (wrong) X.page.wrong = true; }
function take(res) { X.page = res; X.today = res.today || riyadhToday(); X.single = res.cards.length === 1; askedAt = Date.now(); held = null; }
/* محاولة لم تُحسم وفيها ما لم يُرسل: تُعرض بزر الإعادة. others: طلب نافذة أخرى في الطريق ليس فشلاً، ويُسأل عنه بعد مهلته */
let wait = 0;
function failNow(text = '', others = false) {
  const t = store.trying(), out = others && t?.out; clearTimeout(wait);
  if (out) wait = setTimeout(() => { if (X.busy || !X.page) return; failNow('', true); if (typing()) paint(); else render(); }, 31000);
  const ids = t && !out ? t.ids.filter(id => store.unsent().includes(id) || lastNothing?.includes(id)) : [];
  X.fail = ids.length ? { ids, text, unsure: !t.sure } : null;
}

/* ─── الرسم ─── */
const typing = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
const put = (el, html) => { if (el && el.innerHTML !== html) { const d = document.createElement('div'); d.innerHTML = html; if (d.innerHTML !== el.innerHTML) el.replaceChildren(...d.childNodes); } };
function render({ head = false, focus = '' } = {}) {
  if (!X.page) return;
  if (X.view.card && !cardOf(X.view.card)) X.view = { v: 'list' };
  if (X.single && X.view.v === 'list') X.view = { v: 'card', card: X.page.cards[0].id };
  if (X.view.v === 'receipt' && !X.receipts[X.view.card]) X.view = { v: 'card', card: X.view.card };
  const c = here(), old = document.activeElement, id = old && root.contains(old) ? old.id : '', caret = id && typing() && old.selectionStart != null ? [old.selectionStart, old.selectionEnd] : null, y = scrollY;
  if (c && X.view.v === 'card' && !(c.id in X.ui.tab)) X.ui.tab[c.id] = firstTab(c, store.rows(c.id));
  root.innerHTML = (VIEWS[X.view.v] || VIEWS.list)(X, c);
  watch();
  if (head) { scrollTo(0, 0); root.querySelector('h1')?.focus({ preventScroll: true }); return; }
  scrollTo(0, y);
  if (focus) { reveal($(focus) || root.querySelector(focus.startsWith('.') ? focus : null)); return; }
  const el = id && $(id); if (el) { el.focus({ preventScroll: true }); if (caret && el.setSelectionRange) try { el.setSelectionRange(...caret); } catch { /* حقل يوم */ } }
}
function reveal(el) { if (!el) return; el.focus({ preventScroll: true }); const r = el.getBoundingClientRect(), b = $('bar')?.offsetHeight || 0; if (r.top < 70 || r.bottom > innerHeight - b - 12) el.scrollIntoView({ block: el.offsetHeight > innerHeight / 2 ? 'start' : 'center' }); }
/* أثناء الكتابة: الشريط والخطوات والحالات وحدها، ولا يُمس حقل ولا يقفز شيء فوقه */
function paint({ all = false } = {}) {
  if (!X.page) return;
  if (X.view.v === 'list') { put($('bar'), barBox(X, null)); return; }
  const c = X.view.v === 'card' && here(); if (!c) return;
  const now = planOf(X, c), g = typing() && now.reason === 'bad' ? { ...now, reason: 'fill', label: now.title } : now;   /* نصف كلمة ليست خطأ: لا يُقال قبل أن يترك الحقل */
  const ask = $('o-sendask'); if (ask && ask.textContent !== askLabel(X, c.id)) ask.textContent = askLabel(X, c.id);
  put($('bar'), barBox(X, g)); put($('steps'), stepsBox(X, g)); if (all || !typing()) put($('guide'), guideBox(X, g));
  for (const s of g.secs) { put(root.querySelector(`[data-state="${CSS.escape(s.key)}"]`), stateChip(s)); if (s.key === 'members') for (const r of s.reqs) { const m = membersInfo(r, reqRows(r, { entries: g.rows })), el = root.querySelector(`[data-count="${CSS.escape(r.id)}"] bdi`); if (el) el.textContent = Math.min(m.have, m.needed); } }
}
/* ما دامت لوحة الدليل في الشاشة فزرها هو الذهبي الوحيد، والشريط يبقى لما حُفظ وللإرسال */
let eye = null, size = null;
function watch() {
  eye?.disconnect(); size?.disconnect(); const bar = $('bar'), g = $('guide'); if (!bar) return;
  bar.classList.toggle('low', !!g && g.getBoundingClientRect().bottom > 60 && g.getBoundingClientRect().top < innerHeight);
  if (g) { eye = new IntersectionObserver(([e]) => bar.classList.toggle('low', e.isIntersecting), { threshold: 0.35 }); eye.observe(g); }
  size = new ResizeObserver(() => document.documentElement.style.setProperty('--bar', bar.offsetHeight + 'px')); size.observe(bar);
}
const keyboard = () => document.body.classList.toggle('typing', typing() && (visualViewport?.height ?? innerHeight) < 420);

/* ─── التنقل: الحالة في history، والرمز ليس فيها ─── */
function enter(v) { X.view = v; X.err = null; X.note = ''; X.ask = ''; X.landed = ''; if (v.v === 'card') { delete X.ui.tab[v.card]; for (const r of cardOf(v.card)?.reqs || []) { delete X.ui.open[r.id]; delete X.ui.extra[r.id]; delete X.ui.alt[r.id]; } } }
function go(v, { replace = false } = {}) { const n = (history.state?.n || 0) + (replace ? 0 : 1); enter(v); history[replace ? 'replaceState' : 'pushState']({ view: v, n }, ''); render({ head: true }); }

/* إلى القسم، وعلى أول ما ينقصه */
/* حيث يقول الدليل */
function lead(g) { if (g.reason === 'send') reveal(root.querySelector('#guide .btn')); else if (g.err) showError(g.card, g.err); else goTo(g.sec || 'week', g.req); }
function goTo(key, req = '') {
  const c = here(), s = key === 'week' ? null : infoOf(X, c).secs.find(x => x.key === key);
  if (s?.key === 'members') {
    const rows = store.rows(c.id), bad = (r) => r.entries.find(e => e.state === 'returned' && e.mine !== false && !rows[e.id]), cur = s.reqs.find(r => r.id === X.ui.tab[c.id]), lack = (r) => { const m = membersInfo(r, reqRows(r, { entries: rows })); return m.have < m.needed; }, r = s.reqs.find(bad) || s.reqs.find(x => x.id === req && lack(x)) || (cur && lack(cur) ? cur : s.reqs.find(lack)) || cur;
    X.ui.tab[c.id] = r.id; openNext(c, r, bad(r)?.id);
  }
  render();
  const box = $('s-' + key); if (!box) return;
  const one = (s?.reqs.length > 1 && req && box.querySelector(`[data-rq="${CSS.escape(req)}"]`)) || box, r0 = s?.reqs.find(r => r.id === (req || s.q?.id)), shut = r0?.kind === 'list' && !r0.needed && s.state !== 'back' && one.querySelector('[data-do="closed"][aria-pressed="false"]');
  const el = shut || [...one.querySelectorAll('input,textarea,[data-do="accept"],[data-do="tick"],[data-do="mine"],[data-do="block"],[data-do="choice"]')].find(e => e.matches('input,textarea') ? !e.value : !e.parentElement.querySelector('[aria-pressed="true"]')) || one.querySelector('input,textarea') || box.querySelector('h2');
  (one === box ? box : one.previousElementSibling || one).scrollIntoView({ block: 'start' }); el.focus({ preventScroll: true });
  const r = el.getBoundingClientRect(), b = $('bar')?.offsetHeight || 0; if (r.bottom > innerHeight - b - 8) el.scrollIntoView({ block: 'center' });
}
/* السطر التالي الفارغ يُفتح، أو لا شيء */
function openNext(c, r, id = '') {
  const { list } = namesOf(X, r, store.rows(c.id)), at = list.findIndex(e => e.id === X.ui.open[r.id]);
  X.ui.open[r.id] = id || (list.slice(at + 1).find(e => e.blank) || list.find(e => e.blank && e.id !== X.ui.open[r.id]))?.id || '';
  return X.ui.open[r.id];
}

/* ─── الإرسال ─── */
/* أول خطأ في البطاقة، ومكانه */
function errorOf(c) {
  const rows = store.rows(c.id);
  for (const r of c.reqs) if (altMissing(X, r, rows)) return { req: r.id, id: '', alt: true, text: rowError(r, { on: '' }, X.today) };
  for (const r of c.reqs) { const e = goneDay(X, r, rows); if (e) return { req: r.id, id: e.id, text: rowError(r, { on: '' }, X.today) }; }
  return cardError(c, rows, store.upd(c.id), X.today);
}
function showError(c, e) {
  if (X.view.v !== 'card' || X.view.card !== c.id) go({ v: 'card', card: c.id });
  const r = e.req && reqOf(e.req);
  if (r) {
    if (r.kind === 'members') X.ui.tab[c.id] = r.id; if (e.id) X.ui.open[r.id] = e.id;
    if (infoOf(X, c).secs.some(s => !s.n && s.reqs.includes(r))) X.ui.more.later = true;
    const f = errorField(r.kind, e.text), slot = kindOf(r.kind).one ? '' : e.id;
    X.err = { req: r.id, text: e.text, at: f && (slot || kindOf(r.kind).one) ? fid(r.id, slot, f) : '' };
    if (e.alt) X.err.at = '';
  } else X.err = { req: '', text: e.text, at: fid('', '', e.field === 'from' ? 'from' : e.field) };
  render();
  if (e.alt) { const el = root.querySelector(`[data-rq="${CSS.escape(r.id)}"] input[type="date"]`); if (el) { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', `${el.id}-h e-${r.id}`); reveal(el); } } else reveal($(X.err.at) || (r?.kind === 'decision' && root.querySelector(`[data-do="choice"][data-req="${CSS.escape(r.id)}"]`)) || $('e-' + X.err.req));
  say(e.text);
}
async function send(ids, { nothing = false } = {}) {
  if (X.busy) return;
  const wrong = () => { for (const id of ids) { const c = cardOf(id), e = c && store.unsent().includes(id) && errorOf(c); if (e) { X.busy = false; showError(c, e); return true; } } return false; };
  if (typing()) document.activeElement.blur();
  if (held) adopt(held);   /* قراءة وصلت وهو يكتب: تُعتمد قبل أن يُبنى ما يُرسل، فلا يعود جواب المكتب الأحدث إلى ما قبله */
  if (wrong()) return;
  X.busy = true; X.err = null; X.note = ''; X.fail = null; lastNothing = nothing ? ids : null; paint({ all: true }); if (X.view.v === 'list') render(); say('نرسل');
  const before = new Set(store.lost().map(x => x.id)), keys = [], got = new Set(); let res = null, stop = '';
  const open = async () => { const r = await post({ action: 'open' }); if (r.ok) adopt(r); return r; };
  const t0 = store.trying();
  if (!(t0 && !t0.sure) && (store.behind() || Date.now() - askedAt > AGE)) { const r = await open(); if (r.code === 'link') stop = 'link'; else if (r.ok && wrong()) return; res = r; }   /* صفحة قديمة: تُقرأ أولاً */
  if (t0 && !t0.sure) { keys.push(t0.key); res = await open(); if (!res.ok) stop = res.code === 'link' ? 'link' : 'net'; else if (store.trying()?.key !== t0.key) t0.ids.forEach(id => got.add(id)); }   /* المحاولة السابقة تُحسم قبل غيرها */
  for (let i = 0; i < 4 && !stop; i++) {
    const was = store.trying(), b = store.begin(ids.filter(id => !(nothing && got.has(id) && !store.unsent().includes(id))), { nothing }); if (!b) break;
    if (!keys.includes(b.key)) keys.push(b.key);
    sentAsks[b.key] = Object.fromEntries(b.body.cards.filter(c => cleanText(c.ask)).map(c => [c.id, cleanText(c.ask)]));
    res = await post({ action: 'send', ...b.body });
    if (res.ok) { const ours = store.landed(b.key, res); take(res); b.body.cards.forEach(c => got.add(c.id)); if (!ours || (was && !was.sure) || b.body.cards.some(c => c.entries?.length >= LIMITS.entries)) continue; break; }
    if (!store.failed(b.key, res.code)) { const r = await open(); if (!r.ok) { res = r; stop = r.code || 'net'; } continue; }   /* حسمتها نافذة أخرى */
    stop = res.code || 'net';
  }
  X.busy = false;
  if (!stop) { lastNothing = null; arrived([...got].filter(id => cardOf(id)), keys, before); return; }
  if (stop === 'link') { stopped(res.error); return; }
  if (stop === 'stale') { const r = await open(); X.note = 'تغيّرت بطاقاتك عند المكتب. راجعها ثم أرسل.'; if (!r.ok) failNow(); render(); reveal($('note')); return; }
  if (['contact', 'long', 'invalid'].includes(stop)) { X.note = res.error; render(); reveal($('note')); return; }
  failNow(['net', 'server'].includes(stop) ? '' : res.error || ''); render(); say('لم يصل بعد');
}
/* طلب بنص طلب ينتظر الرد لا يُسجَّل مرتين، فلا يعود بمفتاح هذا الإرسال: يُقال له إنه عندهم من قبل */
const sentAsks = {};
const askLines = (c, keys) => { const mine = (c.asks || []).filter(x => keys.includes(x.key)), again = [...new Set(keys.map(k => sentAsks[k]?.[c.id]).filter(Boolean))].filter(x => !mine.some(y => cleanText(y.text) === x));
  return [...mine.map(x => `وصل طلبك إلى المكتب: «${x.text}». المكتب هو من يغيّره`), ...again.map(x => `طلبك عند المكتب من قبل: «${x}». ينتظر الرد`)]; };
/* الإيصال من الصفحة التي عادت: ما سُجّل فعلاً، وما لم يصل باسمه وسببه */
function arrived(ids, keys, before) {
  const lost = store.lost().filter(x => !before.has(x.id));
  const cards = ids.map(id => { const c = cardOf(id), ups = c.updates.filter(u => u.mine), mine = ups.filter(u => keys.includes(u.key)), u = mine.length || 'head' in c ? mine : ups.slice(0, 1); return { id, name: c.name, lines: [...u.flatMap(updateLines), ...askLines(c, keys)], lost: lost.filter(x => x.card === id) }; });
  for (const x of lost.filter(y => !ids.includes(y.card))) { const at = cards.find(y => y.id === x.card); if (at) at.lost.push(x); else cards.push({ id: x.card, name: x.name, lines: [], lost: [x], gone: true }); }
  if (!ids.length) { X.note = lost.length ? '' : 'لا جديد يُرسل.'; render(); return; }
  X.ui.more.ask = false;
  const r = { at: X.page.sent_at || new Date().toISOString(), cards }; for (const id of ids) X.receipts[id] = r;
  if (typing()) { X.landed = ids[0]; paint(); say('وصل'); return; }   /* يكتب: لا ننقله من حقله */
  go({ v: 'receipt', card: ids[0] }); say(lost.length ? 'وصل، إلا ما هو مذكور' : 'وصلت');
}

/* ─── قراءة صامتة حين يعود إلى الصفحة: لا مؤقت، ولا تُقاطع كتابته ─── */
async function reread() {
  if (document.hidden || !X.page || X.busy || (Date.now() - askedAt <= AGE && !store.behind())) return;
  askedAt = Date.now(); const was = X.page, res = await post({ action: 'open' });
  if (X.page !== was || X.busy) return;
  if (!res.ok) { if (res.code === 'link') stopped(res.error); return; }
  held = res; settle();
}
async function catchUp() {
  if (catching || X.busy) return;
  catching = true; const was = X.page, res = await post({ action: 'open' }); catching = false;
  if (X.page !== was || X.busy) return;
  if (res.ok) { held = res; settle(); } else if (res.code === 'link') stopped(res.error); else paint();
}
function settle() {
  if (X.busy || typing()) return;
  if (X.landed) { if (held) adopt(held); go({ v: 'receipt', card: X.landed }); return; }
  if (held) { adopt(held); failNow('', true); render(); } else paint();
}
/* أُوقف الرابط: ما كتبه يبقى أمامه لينسخه */
function stopped(text) { const words = store?.text() || ''; X.page = null; root.innerHTML = calmView(text, { copy: words }); }

/* ترك حقلاً فيه ما لا يُقبل: السبب تحته، ولا يتحرك الحقل الذي انتقل إليه */
function check(id) {
  const el = $(id), c = here(), f = el?.dataset.f; if (!c || !f || X.busy || X.err || el === document.activeElement || !cleanText(el.value)) return;
  const r = el.dataset.req && reqOf(el.dataset.req), one = r && kindOf(r.kind).one, e = r ? reqRows(r, { entries: store.rows(c.id) }).filter(x => x.local && (one ? x.mine !== false : x.id === el.dataset.slot)).at(-1) : draftError({ ...newDraft(), ...store.upd(c.id), entries: {} }, X.today);
  const text = r ? e && rowError(r, e, X.today) : e?.field === f ? e.text : ''; if (!text || (r && errorField(r.kind, text) !== f)) return;
  X.err = { req: r ? r.id : '', text, at: id }; const old = document.activeElement, y = old?.getBoundingClientRect().top;
  el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', [el.getAttribute('aria-describedby'), id + '-e'].filter(Boolean).join(' ')); el.closest('.fd').insertAdjacentHTML('beforeend', `<p class="bad" id="${id}-e" role="alert"></p>`); $(id + '-e').textContent = text;
  if (typing()) scrollBy(0, old.getBoundingClientRect().top - y);
}

/* ─── الأفعال ─── */
const fixed = (r) => { if (X.err?.req === r.id) X.err = null; };
const edit = (r, slot, patch) => { fixed(r); return store.put(here().id, r, slot, patch); };
const slotOf = (r, b) => kindOf(r.kind).one ? '' : b.slot;
const copyText = async (text, el) => { try { await navigator.clipboard.writeText(text); el.textContent = 'نُسخ'; say('نُسخ'); } catch { el.insertAdjacentHTML('afterend', '<textarea class="copy" rows="4" readonly aria-label="ما كتبت"></textarea>'); const a = el.nextElementSibling; a.value = text; el.remove(); a.select(); } };
const setBlock = (patch) => { const c = here(), v = { ...blockNow(c, store.upd(c.id)), ...patch }; if (X.err && !X.err.req) X.err = null; store.note(c.id, 'block', v.block ? { block: v.block, blocker: v.block === 'yes' ? v.blocker : '', from: v.block === 'yes' ? v.from : '', with: v.block === 'yes' && !('from' in patch) ? v.with : '' } : null); };
const ACT = {
  back() { if (history.state?.n) history.back(); else go({ v: 'list' }, { replace: true }); },
  go: (b) => go({ v: b.v, ...(b.card ? { card: b.card } : {}) }),
  start(b) { go({ v: 'card', card: b.card }); lead(planOf(X, cardOf(b.card))); },
  fill: (b) => lead(planOf(X, cardOf(b.card))),
  sec: (b) => goTo(b.key),
  send: (b) => send([b.card]),
  sendall: () => send(store.unsent()),
  retry() { const ids = X.fail?.ids || []; send(ids, { nothing: ids.some(id => !store.unsent().includes(id)) }); },
  askhead() { X.ui.more.ask = !X.ui.more.ask || !!store.upd(X.view.card)?.ask; render(X.ui.more.ask ? { focus: fid('', '', 'ask') } : {}); },
  sendask() { const c = here(); if (!cleanText(store.upd(c.id)?.ask)) { X.err = { req: '', text: 'اكتب ما يحتاج تعديلاً', at: fid('', '', 'ask') }; render({ focus: X.err.at }); say(X.err.text); return; } send([c.id]); },
  nothing: (b) => send([b.card], { nothing: true }),
  askrest() { X.ask = 'rest'; render(); reveal($('ask')?.querySelector('h2')); }, noask() { X.ask = ''; render(); },
  restall() { X.ask = ''; send(weekOnly(plan(X)).map(g => g.id), { nothing: true }); },
  accept(b) { const r = reqOf(b.req); X.ui.alt[r.id] = false; fixed(r); store.accept(X.view.card, r, b.slot); render(); },
  seen: () => go({ v: 'receipt', card: X.landed }),
  alt(b) { const r = reqOf(b.req); X.ui.alt[r.id] = true; fixed(r); store.other(X.view.card, r, b.slot); render({ focus: fid(r.id, b.slot, 'on') }); },
  another(b) { X.ui.extra[b.req] = (X.ui.extra[b.req] || 0) + 1; const c = here(), r = reqOf(b.req); if (r.kind === 'dates') { render(); const all = root.querySelectorAll(`[data-rq="${CSS.escape(r.id)}"] input[type="date"]`); reveal(all[all.length - 1]); } else { const id = openNext(c, r); render({ focus: fid(r.id, id, 'name') }); } },
  mine(b) { const r = reqOf(b.req), o = otherOf(r); edit(r, '', { copy: true, ...Object.fromEntries(kindOf(r.kind).fields.filter(f => o[f]).map(f => [f, o[f]])) }); render(); reveal(root.querySelector(`[data-rq="${CSS.escape(r.id)}"] input, [data-rq="${CSS.escape(r.id)}"] textarea`)); },
  tick(b) { const r = reqOf(b.req); fixed(r); store.tick(X.view.card, r); render(); },
  choice(b) { const r = reqOf(b.req); fixed(r); store.choose(X.view.card, r, b.val, X.today); render(); },
  tab(b) { X.ui.tab[X.view.card] = b.req; render(); },
  open(b) { const r = reqOf(b.req); X.ui.open[r.id] = b.slot; render(); const el = $(fid(r.id, b.slot, 'name')) || root.querySelector('.nm.open .opt, .nm.open input'); reveal(el); },
  next(b) { const c = here(), r = reqOf(b.req), id = openNext(c, r); render(); reveal(id ? $(fid(r.id, id, 'name')) : $('r-' + b.slot)); },
  stage(b) { const c = here(), r = reqOf(b.req), v = reqRows(r, { entries: store.rows(c.id) }).find(e => e.id === b.slot); edit(r, b.slot, { stage: v?.stage === b.val ? 'named' : b.val }); render(); },
  drop(b) { const c = here(), r = reqOf(b.req); store.clear(c.id, r, slotOf(r, b)); if (X.ui.extra[r.id]) X.ui.extra[r.id]--; if (r.kind !== 'dates') { X.ui.open[r.id] = ''; } X.err = null; render(); reveal($(r.kind === 'dates' ? 'h-dates' : 'h-' + (r.kind === 'members' ? 'members' : r.id))); say('حُذف'); },
  undo(b) { const c = here(), r = reqOf(b.req); store.undo(c.id, r, b.slot); render({ focus: 'r-' + b.slot }); },
  closed(b) { const c = here(), r = reqOf(b.req), cur = Object.values(store.rows(c.id)).find(e => e.req === r.id && 'closed' in e)?.closed ?? !!r.closed; store.put(c.id, r, 'closed', { closed: !cur }); render(); },
  block(b) { setBlock({ block: b.val }); render(b.val === 'yes' ? { focus: fid('', '', 'blocker') } : {}); },
  with(b) { setBlock({ with: b.val }); render(); },
  planned() { const c = here(); store.note(c.id, 'next', planNext(c, X.today)); render({ focus: fid('', '', 'next') }); },
  gate(b) { store.note(X.view.card, 'gate', { id: b.id, on: X.today, evidence: '' }); render({ focus: fid('', '', 'gate_on') }); },
  nogate() { store.note(X.view.card, 'gate', null); X.err = null; render({ focus: 'o-gate' }); },
  copy(b, el) { const x = store.lost().find(y => y.id === b.id); if (x) copyText(x.text, el); }, copyleft: (b, el) => copyText(store.left()?.text || '', el), copyall: (b, el) => copyText(store.text(), el),
  forget(b) { store.forget(b.id); render(); say('حُذف'); },
  take() { X.note = store.take() ? '' : 'لم نستطع نقلها الآن. انسخها، أو أعد المحاولة بعد قليل.'; render(); },
  print: () => paper.print(),
  async wrong() { X.busy = true; render(); const r = await post({ action: 'send', wrong: true }); X.busy = false; if (r.ok) X.page.wrong = true; else if (r.code === 'link') { stopped(r.error); return; } else X.note = r.error || 'لم يصل البلاغ. أعد المحاولة.'; render(); },
  reopen: () => start(),
};
root.addEventListener('click', (ev) => { const b = ev.target.closest('[data-do]'); if (b && b.getAttribute('aria-disabled') !== 'true') ACT[b.dataset.do]?.(b.dataset, b); });
root.addEventListener('toggle', (ev) => { const k = ev.target.dataset?.more; if (k) X.ui.more[k] = ev.target.open; }, true);
/* كل حرف يُحفظ، ولا يُعاد الرسم أثناء الكتابة */
root.addEventListener('input', (ev) => {
  const el = ev.target, f = el.dataset.f, c = here(); if (!f || !c) return;
  if (el.dataset.req) { const r = reqOf(el.dataset.req); if (!r) return; if (f === 'on' && !el.value && X.ui.alt[r.id]) { fixed(r); store.emptied(c.id, r, el.dataset.slot); } else edit(r, slotOf(r, el.dataset), { [f]: el.value, ...(r.kind === 'dates' && f === 'on' && 'offer' in r ? { offer: el.value ? r.offer ?? '' : '' } : {}) }); } else {
    if (X.err && !X.err.req) X.err = null;
    if (f === 'blocker' || f === 'from') setBlock({ [f]: el.value }); else if (f === 'gate_on' || f === 'evidence') store.note(c.id, 'gate', { ...store.upd(c.id)?.gate, [f === 'gate_on' ? 'on' : f]: el.value }); else store.note(c.id, f, el.value);
  }
  if (el.type === 'date') { const h = $(el.id + '-h'); if (h) h.innerHTML = dayHint(el.value); }
  if (el.getAttribute('aria-invalid')) { el.removeAttribute('aria-invalid'); el.closest('.rq, .sec, .rqs')?.querySelectorAll('.bad').forEach(x => x.remove()); }
  paint();
});
root.addEventListener('keydown', (ev) => { const el = ev.target; if (ev.key !== 'Enter' || ev.isComposing || el.tagName !== 'INPUT') return; ev.preventDefault(); const all = [...(el.closest('.nm, .sec')?.querySelectorAll('input,textarea,[data-do="next"]') || [])], n = all[all.indexOf(el) + 1]; if (n) n.focus(); else el.blur(); });
root.addEventListener('focusin', keyboard); root.addEventListener('focusout', (ev) => { const id = ev.target.dataset?.f && ev.target.id; setTimeout(keyboard, 60); setTimeout(() => { settle(); if (id) check(id); }, 400); });   /* بعد النقرة التي أخرجته من الحقل */
visualViewport?.addEventListener('resize', keyboard);
addEventListener('popstate', (ev) => { if (!X.page) return; enter(ev.state?.view || { v: 'list' }); render({ head: true }); });
addEventListener('hashchange', () => { if (location.hash.slice(1).trim() !== token) location.reload(); });
addEventListener('online', () => { if (X.fail) say('عاد الاتصال. أعد الإرسال'); });
document.addEventListener('visibilitychange', reread); addEventListener('pageshow', reread);
const paper = printer({ cards: () => !X.page ? [] : (X.view.card ? [here()] : X.page.cards).filter(Boolean).map(c => ({ card: c, rows: store.rows(c.id), upd: store.upd(c.id) })), today: () => X.today, failed: (text) => { X.note = text; if (X.page) { render(); reveal($('note')); } } });

/* ─── الفتح ─── */
async function start() {
  if (!token) { root.innerHTML = calmView('افتح الرابط كما وصلك من المكتب.'); return; }
  if (!store) await openStore();
  root.innerHTML = '<p class="wait" role="status">نفتح بطاقاتك…</p>';
  const res = await post({ action: 'open' });
  if (!res.ok) { root.innerHTML = calmView(res.code === 'net' ? 'لا اتصال الآن. تأكد من الشبكة ثم أعد المحاولة.' : res.error, { retry: res.code !== 'link', copy: res.code === 'link' ? store.text() : '' }); return; }
  adopt(res); failNow(); X.view = history.state?.view || { v: 'list' }; if (X.view.v === 'receipt') X.view = { v: 'card', card: X.view.card };
  history.replaceState({ n: 0, ...history.state, view: X.view }, ''); render();
}
start();
