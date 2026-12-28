/**
 * activity-log.js — «سجل المنصة» (#admin?tab=log): من فعل ماذا، ومتى، وأين. للمالك وحده (تفرضه القاعدة).
 * رسم وأحداث فقط؛ الجمل والشجرة والرابط والفترات في js/activity-log-model.js.
 * ثلاثة عروض: شجرة المكان مع الخط الزمني، والخط الزمني وحده، وحسب الشخص.
 * ذاكرة على مستوى الوحدة بمفتاح الرابط: إعادة الرسم (تعديل زميل) والرجوع من صفحة عمل يعيدان ما حُمّل وما فُتح كما كان.
 * السمات data-lg وحدها: ليست من سمات التعديل التي تُخفى في «القيادة» (js/lead-readonly.js).
 */
import * as M from '../activity-log-model.js';
import { auditQuery } from '../audit-model.js';
import { count, agree } from '../ar.js';
import { dualDate, gregorian, clockTime, dateTime, riyadhToday, riyadhDay, addDays } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { fixCouncilName } from '../terms.js';
import { sessionPrefs, isObject } from '../prefs.js';
import { focusKey, uniqueEl } from '../auto-refresh.js';
import { downloadFile, csvBlob } from '../download.js';
import { renderFilterPanel } from './filter-panel.js';
import { toastSuccess, toastInfo, toastError } from './toast.js';

const PAGE = 50, OP_PAGE = 100, CSV_PAGE = 200, LONG = 160, TREE_KEY = 'wb_log_tree';
const S = (v) => String(v ?? '');

/* ═══ ذاكرة الوحدة ═══ */
const cache = new Map();         /* مفتاح الحالة ← { lines, end, summary, open, ops, people, base, fresh, err } */
const roster = new Map();        /* أشخاص رُئيوا في أي ملخص أو في قائمة المستخدمين: خيارات المرشّح لا تنقص بالترشيح */
let usersAsked = false, legacy = false, lastTree = null, seq = 0, inflight = null, ui = null, sheet = null, typing = null, exporting = -1;   /* exporting: عدد ما جُمع للتصدير، أو -1 */

const dataKey = (st) => JSON.stringify([riyadhToday(), M.stateParams({ ...st, view: 'tree' }), legacy]);
const treeKey = (st) => dataKey({ ...st, node: null, item: '' });
function entryOf(st) {
  const k = dataKey(st);
  let e = cache.get(k);
  if (e) cache.delete(k);
  else e = { lines: null, end: false, summary: null, open: new Set(), ops: new Map(), people: new Map(), base: null, fresh: false, err: null, sumErr: null, older: '' };
  cache.set(k, e);
  if (cache.size > 12) cache.delete(cache.keys().next().value);
  return e;
}
const openTree = () => sessionPrefs.getJSON(TREE_KEY, {}, isObject);

/* ═══ الدخول ═══ */
export function renderActivityLog(host, store, { router = null, params = {} } = {}) {
  closeSheet(false);
  clearTimeout(typing);
  const st = M.parseState(params);
  ui = { host, store, router, st, a: store.adapter || {}, full: store.full || store.state || {} };
  M.useKinds({ portfolio: store.portfolioKinds, council: store.councilKinds, relation: ui.full.brand_relation_kinds }); M.useRefs(ui.full);   /* أنواع أضافها المالك بأسمائها */
  host.innerHTML = `<div class="lg-page" data-lg-view="${st.view}">
    <header class="lg-head"><div><h3 class="lg-title" id="lg-title">سجل المنصة</h3><p class="lg-subtitle">من فعل ماذا، ومتى، وأين. للمالك وحده.</p></div><div class="lg-segs"></div></header>
    <div class="lg-tools"></div><div class="lg-notes"></div><div class="lg-content"></div>
    <footer class="lg-foot"></footer><p class="sr-only lg-live" role="status"></p></div>`;
  const page = host.firstElementChild;
  page.addEventListener('click', onClick);
  page.addEventListener('keydown', onKey);
  page.addEventListener('change', onChange);
  page.addEventListener('focusout', (ev) => { const i = ev.target; if (i.dataset?.v && i.value !== i.dataset.v) i.value = i.dataset.v; });   /* تاريخ ناقص أو خارج المدى: يعود المطبَّق */
  if (store.online === false || ui.a.offline) return plain('السجل يحتاج اتصالاً بالخادم.', { retry: true });
  if (typeof ui.a.auditSummary !== 'function') return localMode();
  draw();
  load();
}
const el = (sel) => ui?.host.querySelector(sel);
const live = (t) => { const p = el('.lg-live'); if (p) p.textContent = t; };
const mounted = (u) => u === ui && u.host.isConnected;
/* ما زال هذا المرشّح معروضاً؟ ولو أُعيد رسم الصفحة (تعديل زميل) أثناء الانتظار */
const shown = (e) => ui.host.isConnected && !!ui.st && entryOf(ui.st) === e;

/* رسم جزء مع بقاء التركيز على العنصر نفسه */
function paint(box, html) {
  if (!box) return;
  const key = box.contains(document.activeElement) ? focusKey(document.activeElement) : null;
  box.innerHTML = html;
  if (key) uniqueEl(box, key)?.focus({ preventScroll: true });
}

function plain(text, { retry = false, extra = '' } = {}) {
  paint(el('.lg-content'), `<div class="lg-card lg-state" role="status"><p>${esc(text)}</p>${extra}${retry ? '<button type="button" class="btn" data-lg="retry">أعد المحاولة</button>' : ''}</div>`);
}

/* ═══ الوضع المحلي: ملخصات هذا الجهاز ═══ */
function localMode() {
  const rows = [...(ui.store.state?.audit_log || [])].filter(r => r?.summary_ar).sort((a, b) => S(b.created_at).localeCompare(S(a.created_at))).slice(0, 50);
  const note = 'السجل الموثوق يعمل مع الخادم فقط. هذه ملخصات سجّلها التطبيق على هذا الجهاز.';
  paint(el('.lg-content'), `<p class="lg-note">${note}</p><section class="lg-card">${rows.length
    ? `<ol class="lg-local">${rows.map(r => `<li><span>${esc(fixCouncilName(r.summary_ar))}</span><time>${esc(dateTime(r.created_at))}</time></li>`).join('')}</ol>`
    : '<p class="lg-empty">لا ملخصات بعد.</p>'}</section>`);
}

/* ═══ الحالة والرابط ═══ */
function go(patch) {
  const { router } = ui;
  const st = ui.st = { ...ui.st, ...patch };
  const keep = Object.fromEntries(Object.entries(router?.currentRoute?.params || {}).filter(([k]) => !M.LOG_PARAMS.includes(k) && k !== 'tab' && k !== 'at'));
  const params = { ...keep, tab: 'log', ...M.stateParams(st) };
  const hash = '#admin?' + Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  if (hash !== location.hash) history.replaceState(history.state, '', hash);
  if (router) router.currentRoute = { view: 'admin', params };   /* وإلا أعاد router.refresh() المعاملات القديمة */
  const page = el('.lg-page');
  if (page) page.dataset.lgView = st.view;
  draw();
  load();
}
const NO_FILTERS = { who: [], ev: [], q: '', node: null, item: '' };

/* ═══ التحميل: الأسطر والملخص معاً، والأسطر تُرسم أولاً. لكلٍّ علم خطئه: err للأسطر وsumErr للأعداد ═══ */
const LOAD_ERR = 'تعذّر تحميل السجل.', COUNT_ERR = 'تعذّر تحميل الأعداد.';
async function load({ force = false } = {}) {
  const u = ui, st = u.st, e = entryOf(st), my = ++seq;
  inflight?.abort();
  const ctl = inflight = new AbortController();
  const stale = () => my !== seq || !mounted(u);
  if (force) Object.assign(e, { lines: null, end: false, older: '', ops: new Map(), people: new Map(), fresh: false, err: null, sumErr: null, open: new Set([...e.open].filter(k => k.startsWith('who:'))) });
  askUsers(u);
  if (legacy) return loadLegacy(e, st, stale);
  const f = M.filterOf(st), opt = { signal: ctl.signal };
  const needLines = !e.lines && st.view !== 'who';
  const again = e.sumErr;
  if (needLines) e.err = null;
  if (!e.summary) e.sumErr = null;
  if (needLines || !e.summary) live('جارٍ تحميل السجل…');
  if (force || needLines || again) drawContent();
  const fail = (flag) => (x) => {
    if (stale()) return;
    if (M.notApplied(x)) { legacy = true; ctl.abort(); draw(); load(); return; }
    if (flag === 'sumErr' && e.summary) return;   /* ملخص هادئ فشل وعندنا ما يُعرض: يبقى المعروض */
    console.warn('activity-log:', x?.message || x);
    e[flag] = true; drawContent(); live(e.err || st.view === 'who' ? LOAD_ERR : COUNT_ERR);
  };
  const lines = !needLines ? null : u.a.auditLines(f, null, { limit: PAGE, ...opt }).then(rows => {
    if (stale()) return;
    e.lines = rows; e.end = rows.length < PAGE; e.err = null;
    drawContent(); live(e.sumErr ? COUNT_ERR : '');
  });
  const summary = u.a.auditSummary(f, opt).then(s => {
    if (stale()) return;
    const first = !e.summary || force || needLines;
    /* أعداد وصلت بعد إعادة المحاولة والأسطر أقدم منها: ما فاتها يُعرض بزر «أحداث جديدة» */
    if (first) { e.base = s.total; if (!needLines && e.lines && (s.people || []).some(p => p.last > S(e.lines[0]?.at))) e.fresh = true; }
    else if (s.total !== e.base) e.fresh = true;
    e.summary = s; e.sumErr = null;
    lastTree = { key: treeKey(st), summary: s };
    for (const p of s.people || []) roster.set(M.personKey(p), { ...p });
    draw(); if (sheet) syncSheet();
    live(e.err ? LOAD_ERR : first ? count(s.total, 'event') : '');
    if (st.view === 'who') for (const k of e.open) if (k.startsWith('who:') && !e.people.has(k.slice(4))) loadPerson(k.slice(4));
  });
  await Promise.all([lines?.catch(fail('err')), summary.catch(fail('sumErr'))]);
}
/* أسماء من لم يفعل شيئاً في الفترة أيضاً، مرة في الجلسة */
function askUsers(u) {
  if (usersAsked || typeof u.a.listUsers !== 'function') return;
  usersAsked = true;
  Promise.resolve().then(() => u.a.listUsers()).then(rows => {
    for (const r of rows || []) if (r?.user_id && !roster.has(r.user_id)) roster.set(r.user_id, { actor: r.user_id, who: r.email, person: null, owner: r.role === 'owner' });
    if (ui?.host?.isConnected && el('.lg-fp')) { drawPanel(); drawContent(); }   /* وإن أُعيد رسم الصفحة أثناء الطلب. قد يظهر مالك ثانٍ: «المالك» يصير بريداً */
  }).catch(e => { usersAsked = false; console.warn('activity-log users:', e?.message || e); });
}

/* قبل تطبيق v6_114: قائمة السجل السابق بالفترة والشخص وحدهما */
const legacyArgs = (st, offset) => { const d = M.periodDays(st); return { ...auditQuery({ actor: st.who.find(x => x !== 'system'), ...d }, 0, PAGE), p_offset: offset }; };
const legacyCards = (u, rows) => rows.map(r => M.cardFromList(r, { full: u.full, email: (id) => roster.get(id)?.who || null }));
async function loadLegacy(e, st, stale) {
  if (e.lines) return;
  const u = ui;
  e.err = null; drawContent(); live('جارٍ تحميل السجل…');
  try {
    const rows = await u.a.listServerAudit(legacyArgs(st, 0));
    if (stale()) return;
    e.lines = legacyCards(u, rows); e.end = rows.length < PAGE;
  } catch (x) { if (stale()) return; console.warn('activity-log:', x?.message || x); e.err = true; }
  live(e.err ? LOAD_ERR : ''); drawContent();
}

/* «حمّل أقدم»: للقائمة، ولأسطر شخص. الخطأ يبقي الزر */
async function older(who = '') {
  const u = ui, st = u.st, e = entryOf(st), box = who ? e.people.get(who) : e;
  if (!box?.lines || box.older === 'busy') return;
  box.older = 'busy'; drawContent();
  const was = box.lines, last = was[was.length - 1], had = was.length;
  try {
    const rows = legacy ? legacyCards(u, await u.a.listServerAudit(legacyArgs(st, had)))
      : await u.a.auditLines(M.filterOf(who ? { ...st, who: [who] } : st), { at: last.at, id: last.cur_id }, { limit: PAGE });
    if (box.lines !== was) return;   /* «أحداث جديدة، اعرضها» بدأت القائمة من جديد */
    const seen = new Set(was.map(l => l.op));
    box.lines = [...box.lines, ...rows.filter(l => !seen.has(l.op))];
    box.end = rows.length < PAGE; box.older = '';
  } catch (x) { if (box.lines !== was) return; console.warn('activity-log:', x?.message || x); box.older = 'err'; }
  if (!shown(e)) return;
  drawContent();
  if (box.older === 'err') { live(LOAD_ERR); return; }
  /* الزر غاب أو انتقل: التركيز على أول سطر جديد */
  const next = box.lines[had];
  if (next && (document.activeElement === document.body || document.activeElement?.dataset?.lg?.startsWith('older'))) el(`[data-lg="line:${CSS.escape(S(next.id))}"]`)?.focus({ preventScroll: true });
  live(next ? count(box.lines.length - had, 'record') : '');
}

/* ═══ الرسم ═══ */
function draw() { drawSegs(); drawTools(); drawPanel(); drawContent(); }

function drawSegs() {
  const { st } = ui;
  paint(el('.lg-segs'), legacy ? '' : `<div class="lg-seg" role="group" aria-label="طريقة العرض">${M.VIEWS.map(([k, l]) => `<button type="button" data-lg="view:${k}" aria-pressed="${st.view === k}">${l}</button>`).join('')}</div>`);
}
function drawTools() {
  const { st } = ui, box = el('.lg-tools');
  if (!box.firstChild) box.innerHTML = '<div class="lg-pers"><div class="lg-seg lg-per" role="group" aria-label="الفترة"></div><div class="lg-dates"></div></div><div class="lg-fp"></div><div class="lg-acts"></div>';
  const [per, dates] = box.firstChild.children, today = riyadhToday();
  paint(per, M.PERIODS.map(([k, l]) => `<button type="button" data-lg="per:${k}" aria-pressed="${st.per === k}">${l}</button>`).join(''));
  /* حقلا التاريخ يبقيان نفسهما ما بقيت الفترة مخصصة: إعادة رسمهما أثناء الكتابة تُضيع الجزء المكتوب */
  if (st.per !== 'custom') dates.textContent = '';
  else if (!dates.firstChild) dates.innerHTML = [['from', 'من'], ['to', 'إلى']].map(([k, l]) => `<label>${l} <input type="date" data-lg="${k}" min="${M.LOG_START}"></label>`).join('');
  for (const i of dates.querySelectorAll('input')) {
    if (i.max !== today) i.max = today;   /* الكتابة في السمة نفسها تعيد الحقل إلى جزئه الأول */
    const v = st[i.dataset.lg];
    if (i.dataset.v !== v) i.value = i.dataset.v = v;
  }
  drawExport();
}
function drawExport() {
  const box = el('.lg-acts'), on = exporting >= 0;
  paint(box, legacy ? '' : `<button type="button" class="btn" data-lg="export"${on ? ' aria-disabled="true"' : ''}>${on ? `جارٍ التصدير… <span class="tnum">${exporting.toLocaleString('en-US')}</span>` : 'تصدير (CSV لبرنامج Excel)'}</button>`);
}
/* كل أحداث المرشّح الحالي (لا المعروض وحده) بصفحات، صف لكل حقل، وأقصاه 5,000 حدث */
async function exportCsv() {
  if (exporting >= 0) return;
  const { a, st, store } = ui, f = M.filterOf(st), ctx = context(), cards = [];
  exporting = 0; drawExport(); live('جارٍ التصدير…');
  try {
    for (let more = true; more && cards.length < M.EXPORT_CAP + 1;) {
      const last = cards.at(-1), rows = await a.auditEvents(f, null, last ? { at: last.at, id: last.id } : null, { limit: CSV_PAGE });
      cards.push(...rows); more = rows.length === CSV_PAGE;
      exporting = Math.min(cards.length, M.EXPORT_CAP); drawExport();
    }
    const capped = cards.length > M.EXPORT_CAP, out = cards.slice(0, M.EXPORT_CAP);
    if (!out.length) toastInfo('لا أحداث للتصدير بهذه الفلاتر');
    else {
      const d = M.periodDays(st);
      downloadFile(`manzuma-log-${d.from}_${d.to}.csv`, csvBlob(M.csvText(out, ctx)), { adapter: store.adapter, what: 'activity_log', rows: out.length });
      if (capped) toastInfo(M.CAP_MESSAGE); else toastSuccess(`صُدّر السجل: ${count(out.length, 'event')}`);
      live(capped ? M.CAP_MESSAGE : '');
    }
  } catch (x) { console.warn('activity-log export:', x?.message || x); toastError('تعذّر التصدير، تحقّق من الاتصال وأعد المحاولة'); live(''); }
  exporting = -1;
  if (ui.host.isConnected) drawExport();
}

function context() {
  const s = lastTree?.summary, owners = [...roster.values()].filter(p => p.owner && p.actor).length;
  ui.councils ??= (() => {
    const org = new Map((ui.full.orgs || []).map(o => [S(o.id), o.name_ar || o.name || '']));
    return (ui.full.councils || []).filter(c => c?.id).map(c => [S(c.id), [c.name_ar || c.name || '', org.get(S(c.org_id)) || '']]);
  })();
  return { ...M.contextOf(s, ui.councils), multiOwner: owners > 1 };
}
function drawPanel() {
  const { st } = ui, host = el('.lg-fp');
  if (!host) return;
  const input = host.querySelector('[data-q]'), busy = document.activeElement === input && !!input;
  /* لا يُعاد رسمه وقائمة مفتوحة أو كتابة لم تُطبَّق بعد */
  if (document.querySelector('.fp-pop:not([hidden])') || (busy && input.value.trim() !== S(st.q).trim())) return;
  const at = busy ? [input.selectionStart, input.selectionEnd] : null, focus = !busy && host.contains(document.activeElement) ? focusKey(document.activeElement) : null;
  const ctx = context(), now = new Map((entryOf(st).summary?.people || []).map(p => [M.personKey(p), p.n]));
  const people = [...roster.entries()].filter(([k]) => !legacy || k !== 'system')
    .map(([k, p]) => ({ value: k, label: M.personFull(p, ctx), count: legacy ? null : now.get(k) ?? (st.who.length ? null : 0) }))
    .sort((a, b) => (b.count || 0) - (a.count || 0) || a.label.localeCompare(b.label, 'ar'));
  for (const id of st.who) if (!roster.has(id)) people.push({ value: id, label: id === 'system' ? 'النظام' : 'حساب محذوف' });
  const groups = [{ key: 'who', label: st.who.length ? 'الأشخاص' : 'كل الأشخاص', options: people }];
  if (!legacy) groups.push({ key: 'ev', label: st.ev.length ? 'الأفعال' : 'كل الأفعال', options: Object.entries(M.EVS).map(([k, v]) => ({ value: k, label: v.label })) });
  renderFilterPanel(host, {
    id: 'activity-log', groups, search: legacy ? null : { placeholder: 'ابحث باسم عمل أو شخص' },
    state: { q: st.q, sets: { ...(st.who.length ? { who: [...st.who] } : {}), ...(st.ev.length ? { ev: [...st.ev] } : {}) }, flags: {} },
    onChange: (s) => {
      const who = s.sets.who || [], ev = s.sets.ev || [], q = S(s.q);
      const same = String(who) === String(ui.st.who) && String(ev) === String(ui.st.ev);
      clearTimeout(typing);
      const apply = () => go({ who: legacy ? who.slice(-1) : who, ev, q: q.slice(0, 80) });
      if (same && q && q !== ui.st.q) { const u = ui; typing = setTimeout(() => { if (mounted(u)) apply(); }, 320); }   /* مع 180 في اللوحة = نصف ثانية */
      else apply();
    }
  });
  if (at) { const i = host.querySelector('[data-q]'); i?.focus({ preventScroll: true }); try { i?.setSelectionRange(...at); } catch { /* النوع لا يدعمه */ } }
  else if (focus) uniqueEl(host, focus)?.focus({ preventScroll: true });
}

/* ملاحظات فوق المحتوى */
const SIGNIN_NOTE = 'يُسجَّل الدخول عند كتابة كلمة المرور أو مفتاح المرور أو فتح رابط الدخول. من بقي مسجّلاً على جهازه لا يظهر له دخول جديد.';
function drawNotes(e) {
  const { st, full } = ui, s = e.summary, notes = [];
  if (legacy) notes.push('هذه القائمة من السجل السابق: بعض الجداول فقط، وبلا شجرة ولا مكان، إلى أن يُطبَّق تحديث قاعدة البيانات.');
  else {
    if (st.ev.includes('signin')) notes.push(SIGNIN_NOTE);
    if (s?.since && M.periodDays(st).from < riyadhDay(s.since)) notes.push(`بدأ تسجيل المهام والمراحل والمخاطر والموارد وغيرها في ${gregorian(riyadhDay(s.since))}. ما قبله تغييرات الأعمال والمجالس والصلاحيات والقرارات فقط.`);
    if (s?.partial > 0) notes.push(`${count(s.partial, 'event')} ${agree(s.partial, ['حُفظ', 'حُفظا', 'حُفظت'])} بلا تفاصيل في آخر 30 يوماً.`);
    if (s?.lost > 0) notes.push(`${count(s.lost, 'event')} ${agree(s.lost, ['لم يُحفظ', 'لم يُحفظا', 'لم تُحفظ'])} في السجل. حُفظت التغييرات نفسها، والسبب في سجل قاعدة البيانات.`);
  }
  const places = legacy ? [] : M.placeMatches(M.queryOf(st), full);
  paint(el('.lg-notes'), notes.map(t => `<p class="lg-note">${esc(t)}</p>`).join('')
    + (places.length ? `<p class="lg-places"><span>اعرض كل ما حدث في:</span> ${places.map(p => `<button type="button" class="lg-chipbtn" data-lg="place:${attr(M.encodeNode(p.node))}">${esc(p.label)}</button>`).join('')}</p>` : ''));
  paint(el('.lg-foot'), `<p>تعديلات الخطط في المخطِّط لها سجلها في صفحة الخطة. وما كُتب دون اتصال يظهر بوقت وصوله إلى الخادم. والدخول والتصدير يرسلهما التطبيق، ولا تتحقق منهما قاعدة البيانات.</p><p>${SIGNIN_NOTE}</p>`);
}

const countErr = (button) => `<p class="lg-empty">${COUNT_ERR}${button ? ' <button type="button" class="lg-link" data-lg="retry-counts">أعد المحاولة</button>' : ''}</p>`;
function drawContent() {
  const { st } = ui, e = entryOf(st), box = el('.lg-content');
  if (!box) return;
  drawNotes(e);
  const tree = st.view === 'tree' && !legacy ? treeOf() : null;
  /* الأقسام ثابتة، فلا تُفقد الشجرة تمريرها حين تتغير الأسطر */
  if (box.dataset.mode !== (tree ? 'tree' : 'one') || !box.querySelector('.lg-main')) {
    box.dataset.mode = tree ? 'tree' : 'one';
    box.innerHTML = `${tree ? '<aside class="lg-card lg-side" data-lg-side aria-label="أين حدث؟"></aside>' : ''}<section class="lg-main" tabindex="-1" aria-label="${st.view === 'who' && !legacy ? 'حسب الشخص' : 'الأحداث'}"></section>`;
  }
  if (tree) { const side = el('.lg-side'); paint(side, `<h4 class="lg-side-h">أين حدث؟</h4>${tree.old && e.sumErr ? countErr(!e.err) : tree.root ? treeHtml(tree) : '<p class="lg-empty">جارٍ التحميل…</p>'}`); side.setAttribute('aria-busy', String(tree.old && !e.sumErr)); }
  paint(el('.lg-main'), mainHtml(e, tree));
}

/* ═══ الشجرة ═══ */
const TABLE_KEY = { wb_orgs: 'orgs', wb_councils: 'councils', wb_portfolios: 'portfolios' };
function look(table, id) {
  const f = ui.full, k = S(id), lists = TABLE_KEY[table] ? [TABLE_KEY[table]] : table === 'wb_items' ? ['products', 'initiatives', 'projects'] : [];
  if ((f.trash || []).some(t => S(t.id) === k && (lists.includes(t._tb) || (table === 'wb_items' && t._tb === 'items')))) return { deleted: true };
  for (const tb of lists) { const r = (f[tb] || []).find(x => S(x.id) === k); if (r) return r.deleted_at ? { deleted: true } : { ...r, tb }; }
  return null;
}
/* تُبنى مرة لكل ملخص ورسم */
const rootOf = () => (ui.tree?.of === lastTree.summary ? ui.tree : (ui.tree = { of: lastTree.summary, root: M.buildTree(lastTree.summary, { isDeleted: (t, id) => !!look(t, id)?.deleted }) })).root;
function treeOf() {
  if (!lastTree) return { root: null, old: true };
  const root = rootOf();
  return { root, path: M.findPath(root, ui.st.item ? null : ui.st.node), old: lastTree.key !== treeKey(ui.st), saved: openTree() };
}
/* old: الشجرة لفترة سابقة حتى يصل الملخص، فأسماؤها بلا أعدادها */
/* مفتوح افتراضاً: الجذر والكيانات، والمختار وما فوقه */
const isOpen = (t, n) => (n.key in t.saved ? !!t.saved[n.key] : n.type === 'root' || n.type === 'wb_orgs' || (t.path || []).includes(n));
function treeHtml(t) {
  const sel = ui.st.item || (ui.st.node && !t.path) ? null : t.path[t.path.length - 1];
  const row = (n, level) => {
    const kids = n.kids.length > 0, open = kids && isOpen(t, n), on = n === sel;
    return `<li role="treeitem" aria-level="${level}" aria-selected="${on}"${kids ? ` aria-expanded="${open}"` : ''} tabindex="${on || (!sel && level === 1) ? 0 : -1}" data-lg="node:${attr(n.key)}" aria-label="${attr(`${n.label}${n.deleted ? '، محذوف' : ''}${t.old ? '' : `، ${count(n.n, 'event')}`}`)}">
      <div class="lg-row" style="--lv:${Math.max(level - 2, 0)}"><span class="lg-caret"${kids ? ` data-lg="fold:${attr(n.key)}"` : ''} aria-hidden="true">${kids ? (open ? '▾' : '◂') : ''}</span><span class="lg-name">${esc(n.label)}</span>${n.deleted ? '<span class="lg-del">محذوف</span>' : ''}${t.old ? '' : `<span class="lg-n tnum">${n.n.toLocaleString('en-US')}</span>`}</div>
      ${open ? `<ul role="group">${n.kids.map(k => row(k, level + 1)).join('')}</ul>` : ''}</li>`;
  };
  return `<ul class="lg-tree" role="tree" aria-label="أين حدث؟">${row(t.root, 1)}</ul>`;
}
function fold(key, want) {
  const t = treeOf(), saved = openTree();
  if (!t.root) return;
  const n = M.findPath(t.root, M.decodeNode(key))?.at(-1);
  if (!n?.kids.length) return;
  saved[n.key] = (want ?? !isOpen(t, n)) ? 1 : 0;
  sessionPrefs.setJSON(TREE_KEY, saved);
  redrawTree();
}
function redrawTree() {
  if (sheet) paint(sheet.querySelector('.lg-sheet-b'), treeHtml(treeOf()));
  else drawContent();
}
/* وصل الملخص والورقة مفتوحة: الأعداد الجديدة، والتركيز يبقى داخلها ولو ذهب صفه */
function syncSheet() {
  redrawTree();
  if (!sheet.contains(document.activeElement)) (sheet.querySelector('[role="treeitem"][tabindex="0"]') || sheet.querySelector('button')).focus({ preventScroll: true });
}
function select(key) {
  const node = key ? M.decodeNode(key) : null;
  if (key) { const saved = openTree(); saved[key] = 1; sessionPrefs.setJSON(TREE_KEY, saved); }
  const back = !!sheet;
  if (back) closeSheet(false);
  go({ node, item: '' });
  if (back) el('[data-lg="sheet"]')?.focus({ preventScroll: true });
}
const nameIn = (table, id) => lastTree?.summary?.names?.[`${table}:${id}`] || (() => { const r = look(table, id); return r?.name_ar || r?.name; })();
/* اسم المكان المختار، ولو لم يكن في الشجرة الحالية */
function placeLabel(node) {
  if (!node) return 'المنصة كلها';
  const hit = lastTree && M.findPath(rootOf(), node)?.at(-1);
  if (hit?.node) return node.b === 'access' && hit.key !== 'access' ? `الصلاحيات: ${hit.label}` : hit.label;
  for (const [k, t] of [['w', 'wb_items'], ['p', 'wb_portfolios'], ['c', 'wb_councils'], ['o', 'wb_orgs']]) if (node[k]) return (node.b === 'access' ? 'الصلاحيات: ' : '') + fixCouncilName(nameIn(t, node[k]) || M.LOST_REF);
  return M.BRANCH_LABEL[node.b] || 'مكان آخر';
}

/* ورقة الشجرة على الجوال: حوار حقيقي يحبس التركيز ويعيده */
function openSheet() {
  closeSheet(false);
  const from = document.activeElement;
  sheet = document.createElement('div');
  sheet.className = 'lg-sheet';
  sheet.innerHTML = `<div class="lg-scrim" data-lg="close-sheet-bg"></div><div class="lg-sheet-p" role="dialog" aria-modal="true" aria-labelledby="lg-sheet-h" tabindex="-1">
    <header><h4 id="lg-sheet-h">أين حدث؟</h4><button type="button" class="btn ghost" data-lg="close-sheet" aria-label="إغلاق">✕</button></header><div class="lg-sheet-b">${treeHtml(treeOf())}</div></div>`;
  sheet._from = from;
  sheet.addEventListener('click', onClick);
  sheet.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSheet(); return; }
    if (e.key === 'Tab') {
      const f = [...sheet.querySelectorAll('button, [role="treeitem"][tabindex="0"]')], i = f.indexOf(document.activeElement);
      e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus();
      return;
    }
    onKey(e);
  });
  document.body.appendChild(sheet);
  document.body.classList.add('lg-locked');
  window.addEventListener('hashchange', closeOnLeave);
  (sheet.querySelector('[role="treeitem"][tabindex="0"]') || sheet.querySelector('button')).focus({ preventScroll: true });
}
const closeOnLeave = () => closeSheet(false);
function closeSheet(back = true) {
  if (!sheet) return;
  const s = sheet; sheet = null;
  s.remove();
  document.body.classList.remove('lg-locked');
  window.removeEventListener('hashchange', closeOnLeave);
  if (back) (s._from?.isConnected ? s._from : el('[data-lg="sheet"]'))?.focus({ preventScroll: true });
}

/* ═══ المحتوى ═══ */
function mainHtml(e, tree) {
  const { st } = ui, total = tree?.old || st.item ? null : tree?.path?.at(-1)?.n;
  const top = [];
  if (tree) top.push(`<button type="button" class="lg-where" data-lg="sheet" aria-haspopup="dialog"${tree.root ? '' : ' disabled'}><span>أين حدث؟ <b>${esc(st.item ? 'اختر مكاناً' : placeLabel(st.node))}</b>${total != null ? ` (<span class="tnum">${total.toLocaleString('en-US')}</span>)` : ''}</span><span aria-hidden="true">▾</span></button>`);
  const chips = [];
  if (st.item) chips.push(['item', `العمل: ${fixCouncilName(nameIn('wb_items', st.item) || e.lines?.map(l => (l.item === st.item ? l.place?.[3] : '')).find(Boolean) || 'عمل واحد')}`]);
  else if (st.node && (st.view !== 'tree' || (tree?.root && !tree.path)) && !legacy) chips.push(['node', `المكان: ${placeLabel(st.node)}`]);
  if (chips.length) top.push(`<p class="lg-chips">${chips.map(([k, t]) => `<button type="button" class="lg-chipbtn on" data-lg="drop:${k}" aria-label="${attr(`إزالة ${t}`)}">${esc(t)} <span aria-hidden="true">✕</span></button>`).join('')}</p>`);
  const c = st.node?.b === 'place' && st.node.c && !('p' in st.node) ? st.node.c : null;
  const n = c && !st.item ? M.accessCount(lastTree?.summary, c) : 0;
  if (tree && n) top.push(`<button type="button" class="lg-side-note" data-lg="access:${attr(c)}">${esc(M.accessNote(n))} <span aria-hidden="true">←</span></button>`);
  if (st.node?.w && !st.item) top.push(`<button type="button" class="lg-side-note" data-lg="all-of:${attr(st.node.w)}">كل ما حدث لهذا العمل <span aria-hidden="true">←</span></button>`);
  const fresh = e.fresh ? '<div class="lg-fresh"><button type="button" class="btn primary" data-lg="fresh">أحداث جديدة، اعرضها</button></div>' : '';
  /* الأسطر وصلت وأعدادها تعذّرت: السطر الهادئ هنا، وعلى الشاشة الواسعة في عمود الشجرة إن كان الخطأ فيها */
  if (e.sumErr && !e.err && !e.summary && st.view !== 'who') top.push(`<div class="lg-cnt"${tree?.old ? ' data-side' : ''}>${countErr(true)}</div>`);
  return `${top.length ? `<div class="lg-top">${top.join('')}</div>` : ''}${fresh}${bodyHtml(e)}`;
}
const wait = '<div class="lg-card lg-state"><p>جارٍ تحميل السجل…</p></div>';
const failed = '<div class="lg-card lg-state"><p>تعذّر تحميل السجل.</p><button type="button" class="btn" data-lg="retry">أعد المحاولة</button></div>';
function bodyHtml(e) {
  const { st } = ui;
  if (st.view === 'who' && !legacy) return !e.summary ? (e.sumErr ? failed : wait) : e.summary.people?.length ? peopleHtml(e) : noneHtml();
  if (!e.lines) return e.err ? failed : wait;
  return e.lines.length ? daysHtml(e.lines, e, { days: e.summary?.days }) + olderHtml(e) : noneHtml();
}
function noneHtml() {
  const { st } = ui, search = !!M.queryOf(st) || st.ev.length > 0, clear = M.hasFilters(st) ? '<button type="button" class="btn" data-lg="clear">امسح الفلاتر</button>' : '';
  const wide = st.per === 'custom' && st.from <= M.LOG_START;
  return search && !legacy
    ? `<div class="lg-card lg-state"><p>${st.per === '7' ? 'لا نتيجة في آخر 7 أيام.' : 'لا نتيجة في هذه الفترة.'}</p><div class="lg-btns">${wide ? '' : '<button type="button" class="btn primary" data-lg="everywhere">ابحث في كل السجل</button>'}${clear}</div></div>`
    : `<div class="lg-card lg-state"><p>لا أحداث بهذه الفلاتر في هذه الفترة.</p>${clear}</div>`;
}
const olderHtml = (box, who = '') => (box.end ? '' : `<div class="lg-older">${box.older === 'err' ? '<p>تعذّر تحميل السجل.</p>' : ''}<button type="button" class="btn" data-lg="older:${attr(who)}"${box.older === 'busy' ? ' aria-disabled="true"' : ''}>${box.older === 'busy' ? 'جارٍ تحميل السجل…' : 'حمّل أقدم'}</button></div>`);

/* الأيام والأسطر */
const HINT = 'الأعداد أحداث، والعملية الواحدة سطر واحد.';
const dayHead = (d, n, first) => `<header class="lg-day-h"><h4>${esc(dualDate(d, { weekday: true }))}</h4>${n ? `<span class="tnum">${count(n, 'event')}</span>` : ''}${first && !legacy ? `<p>${HINT}</p>` : ''}</header>`;
const daysHtml = (lines, e, { days = null, hint = true, person = true } = {}) => M.groupDays(lines).map((g, i) => `<article class="lg-card lg-day">${dayHead(g.day, days?.[g.day], hint && i === 0)}
  <ol class="lg-lines">${g.lines.map(l => lineHtml(l, e, person)).join('')}</ol></article>`).join('');
const chip = (c) => { const v = M.evOf(c.ev); return `<span class="lg-chip" data-tone="${v.tone}">${esc(v.label)}</span>`; };
const cid = (s) => 'lg-' + S(s).replace(/[^A-Za-z0-9_-]/g, '-');
/* كل جزء معزول الاتجاه: بريد يتلوه عدد كان يعكس الترتيب */
const parts = (xs) => xs.map(x => `<bdi>${esc(x)}</bdi>`).join(' · ');
function lineHtml(l, e, person) {
  const ctx = context(), d = M.describe(l, ctx), open = e.open.has(S(l.id)), id = cid(l.id);
  const sub = [...(person ? [M.personName(l, ctx)] : []), ...M.subParts(l, ctx)];
  return `<li class="lg-line" data-tone="${M.evOf(l.ev).tone}"><button type="button" class="lg-line-b" data-lg="line:${attr(l.id)}" aria-expanded="${open}"${open ? ` aria-controls="${id}"` : ''} aria-label="${attr(M.lineLabel(l, ctx))}">
    <span class="lg-t">${chip(l)}<b>${esc(d.title)}</b></span><time class="lg-time tnum">${esc(clockTime(l.at))}</time>${sub.length ? `<span class="lg-s">${parts(sub)}</span>` : ''}</button>
    ${open ? `<div class="lg-more" id="${id}">${moreHtml(l, e, ctx)}</div>` : ''}</li>`;
}

/* ═══ التفصيل ═══ */
function moreHtml(l, e, ctx) {
  const op = e.ops.get(S(l.id));
  if ((Number(l.n_all) || 1) < 2) return eventHtml(op?.events?.[0] || l, S(l.id), e, ctx);
  if (!op || (op.busy && !op.events)) return '<p class="lg-empty">جارٍ التحميل…</p>';
  if (op.err && !op.events) return `<p class="lg-empty">تعذّر تحميل التفاصيل. <button type="button" class="lg-link" data-lg="op-more:${attr(l.id)}">أعد المحاولة</button></p>`;
  const part = Number(l.n) < Number(l.n_all), hit = part ? op.events.filter(c => M.cardMatches(c, ui.st)) : op.events;
  const shown = op.whole || !hit.length ? op.events : hit, rows = [...shown].sort((a, b) => (b.id === l.id) - (a.id === l.id));
  const btns = [];
  if (shown !== op.events && shown.length < Number(l.n_all)) btns.push(`<button type="button" class="btn sm" data-lg="op-all:${attr(l.id)}">اعرض العملية كاملة</button>`);
  else if (!op.end) btns.push(`<button type="button" class="btn sm" data-lg="op-more:${attr(l.id)}"${op.busy ? ' aria-disabled="true"' : ''}>${op.busy ? 'جارٍ التحميل…' : 'حمّل بقية العملية'}</button>`);
  return `<ul class="lg-op">${rows.map(c => {
    const k = `${l.id}/${c.id}`, open = e.open.has(k), d = M.describe({ ...c, n: 1 }, ctx), id = cid(k), sub = M.subParts({ ...c, n: 1, n_all: 1 }, ctx);
    return `<li><button type="button" class="lg-op-b" data-lg="ev:${attr(k)}" aria-expanded="${open}"${open ? ` aria-controls="${id}"` : ''} aria-label="${attr([d.full, ...sub].join('، '))}">${chip(c)}<span><b>${esc(d.title)}</b>${sub.length ? `<small>${parts(sub)}</small>` : ''}</span></button>
      ${open ? `<div class="lg-op-m" id="${id}">${eventHtml(c, k, e, ctx)}</div>` : ''}</li>`;
  }).join('')}</ul>${op.err ? '<p class="lg-empty">تعذّر تحميل التفاصيل.</p>' : ''}${btns.length ? `<p class="lg-btns">${btns.join('')}</p>` : ''}`;
}
function eventHtml(c, key, e, ctx) {
  const d = M.describe({ ...c, n: 1 }, ctx);
  if (c.hidden) return '<p class="lg-empty">مهمة خاصة بصاحبها: يظهر من ومتى ونوع الفعل فقط.</p>';
  const rows = M.diffRows(c), added = c.action !== 'UPDATE' && c.action !== 'DELETE', one = added || c.action === 'DELETE';
  const value = (r, text, tag) => {
    const clip = (text.length > LONG || r.cut && text.endsWith('…')) && !e.open.has(`${key}#${r.key}`);
    return `<${tag} dir="auto">${esc(clip ? text.slice(0, LONG).trimEnd().replace(/…$/, '') + '…' : text)}</${tag}>`;
  };
  const table = rows.length ? `<table class="lg-diff${one ? ' two' : ''}" role="table"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">الحقل</th>${one ? '<th role="columnheader" scope="col">القيمة</th>' : '<th role="columnheader" scope="col">قبل</th><th role="columnheader" scope="col">بعد</th>'}</tr></thead><tbody role="rowgroup">${rows.map(r => {
    const full = `${key}#${r.key}`, long = !r.withheld && (r.cut || r.before.length > LONG || r.after.length > LONG), all = e.open.has(full);
    const got = key.includes('/') || e.ops.get(key)?.events;   /* السطر يحمل أول 200 حرف، والتفصيل يحمل 20,000 */
    const more = !long ? '' : all ? (!r.cut ? '' : got ? '<small>عُرض أول النص فقط.</small>' : `<small>${e.ops.get(key)?.err ? 'تعذّر تحميل النص كاملاً.' : 'جارٍ التحميل…'}</small>`)
      : `<button type="button" class="lg-link" data-lg="text:${attr(full)}">عرض النص كاملاً</button>`;
    const cells = r.withheld ? `<td role="cell"${one ? '' : ' colspan="2"'} class="lg-held">${M.WITHHELD_TEXT}</td>`
      : one ? `<td role="cell">${value(r, added ? r.after : r.before, added ? 'strong' : 'del')}${more}</td>`
        : `<td role="cell" data-h="قبل">${value(r, r.before, 'del')}</td><td role="cell" data-h="بعد">${value(r, r.after, 'strong')}${more}</td>`;
    return `<tr role="row"><th role="rowheader" scope="row">${esc(r.label)}</th>${cells}</tr>`;
  }).join('')}</tbody></table>` : `<p class="lg-empty">${c.err ? 'حُفظ هذا الحدث بلا تفاصيل.' : 'لا حقول تغيّرت غير ما في السطر.'}</p>`;
  return `${table}${d.tail ? `<p class="lg-tail">${esc(d.tail)}</p>` : ''}${endHtml(c)}`;
}
const HREF = { wb_items: (id) => `#item?id=${encodeURIComponent(id)}`, wb_councils: (id) => `#council?id=${encodeURIComponent(id)}`, wb_portfolios: (id) => `#portfolio?pf=${encodeURIComponent(id)}`, wb_orgs: (id) => `#org?o=${encodeURIComponent(id)}` };
function endHtml(c) {
  const end = M.endOf(c, look);
  if (!end) return '';
  if (end.kind === 'trash') return '<p class="lg-end"><a data-lg="go" href="#admin?tab=archive&amp;sub=trash">في المحذوفات</a></p>';
  if (end.kind === 'gone') return '<p class="lg-end"><span>حُذف نهائياً</span></p>';
  const row = look(end.table, end.id), info = row?.tb && end.table === 'wb_items' ? ui.store.life?.info?.(row.tb, row) : null;
  const under = info?.effective === 'archived' && info.inheritedFrom?.name ? `<span>العمل مخفي لأن «${esc(fixCouncilName(info.inheritedFrom.name))}» مؤرشف</span>` : '';
  return `<p class="lg-end"><a data-lg="go" href="${attr(HREF[end.table](end.id))}">${M.OPEN_LABEL[end.table]}</a>${under}</p>`;
}
/* أحداث العملية من القاعدة: 100 ثم البقية */
async function loadOp(id) {
  const u = ui, st = u.st, e = entryOf(st), l = findLine(e, id);
  if (!l) return;
  const op = e.ops.get(id) || { events: null, end: false };
  if (op.busy) return;
  Object.assign(op, { busy: true, err: false });
  e.ops.set(id, op); drawContent();
  try {
    /* عملية كبيرة وبعضها فقط هنا: تُجلب صفحاتها حتى يكتمل ما يطابق المكان المختار، ثم تُرسم */
    const part = Number(l.n) < Number(l.n_all), limit = part ? CSV_PAGE : OP_PAGE, got = [...(op.events || [])];
    for (let more = true; more;) {
      const last = got.at(-1), rows = await u.a.auditEvents(M.filterOf(st), l.op, last ? { at: last.at, id: last.id } : null, { limit });
      got.push(...rows); op.end = rows.length < limit || got.length >= Number(l.n_all);
      more = part && !op.end && got.filter(c => M.cardMatches(c, st)).length < Number(l.n);
    }
    op.events = got;
  } catch (x) { console.warn('activity-log:', x?.message || x); op.err = true; }
  op.busy = false;
  if (shown(e)) drawContent();
}
const findLine = (e, id) => [e, ...e.people.values()].flatMap(b => b.lines || []).find(l => S(l.id) === id);

/* ═══ حسب الشخص ═══ */
const whenLabel = (at) => { const d = riyadhDay(at), t = riyadhToday(); return `${d === t ? 'اليوم' : d === addDays(t, -1) ? 'أمس' : gregorian(d, { year: d.slice(0, 4) !== t.slice(0, 4) })} ${clockTime(at)}`; };
function peopleHtml(e) {
  const ctx = context(), max = Math.max(...e.summary.people.map(p => p.n));
  return `<p class="lg-hint">${HINT}</p><ul class="lg-people">${e.summary.people.map(p => {
    const k = M.personKey(p), open = e.open.has(`who:${k}`), box = e.people.get(k), name = M.personFull(p, ctx);
    const body = !open ? '' : `<div class="lg-person-m" id="${cid('p-' + k)}">${box?.lines ? daysHtml(box.lines, e, { hint: false, person: false }) + olderHtml(box, k) : box?.older === 'err' ? `<p class="lg-empty">تعذّر تحميل السجل. <button type="button" class="lg-link" data-lg="who-again:${attr(k)}">أعد المحاولة</button></p>` : '<p class="lg-empty">جارٍ تحميل السجل…</p>'}</div>`;
    return `<li class="lg-card lg-person"><button type="button" data-lg="who:${attr(k)}" aria-expanded="${open}"${open ? ` aria-controls="${cid('p-' + k)}"` : ''}>
      <span class="lg-av" aria-hidden="true">${esc(name.replace(/^ال/, '').trim().charAt(0))}</span><span class="lg-person-t"><b>${esc(name)}</b><span class="lg-s">${count(p.n, 'event')} · آخرها ${esc(whenLabel(p.last))}</span><i class="lg-bar" aria-hidden="true" style="--w:${Math.max(2, Math.round((p.n / max) * 100))}%"></i></span><span class="lg-caret" aria-hidden="true">${open ? '▾' : '◂'}</span></button>${body}</li>`;
  }).join('')}</ul>`;
}
async function loadPerson(k) {
  const u = ui, st = u.st, e = entryOf(st);
  if (e.people.get(k)?.lines) return;
  const box = { lines: null, end: false, older: '' };
  e.people.set(k, box); drawContent();
  try { const rows = await u.a.auditLines(M.filterOf({ ...st, who: [k] }), null, { limit: PAGE }); box.lines = rows; box.end = rows.length < PAGE; }
  catch (x) { console.warn('activity-log:', x?.message || x); box.older = 'err'; }
  if (shown(e)) { drawContent(); live(box.older === 'err' ? LOAD_ERR : ''); }
}

/* ═══ الأفعال ═══ */
function onClick(ev) {
  const t = ev.target.closest('[data-lg]');
  if (!t || t.disabled || t.getAttribute('aria-disabled') === 'true') return;
  const at = t.dataset.lg.indexOf(':'), act = at < 0 ? t.dataset.lg : t.dataset.lg.slice(0, at), arg = at < 0 ? '' : t.dataset.lg.slice(at + 1);
  const e = ui.st && entryOf(ui.st), flip = (k) => { const on = !e.open.has(k); if (on) e.open.add(k); else e.open.delete(k); drawContent(); return on; };
  const run = {
    view: () => go({ view: arg }),
    per: () => { if (arg === 'custom') { const d = M.periodDays(ui.st); go({ per: 'custom', from: d.from, to: d.to }); } else go({ per: arg, from: '', to: '' }); },
    node: () => select(arg), fold: () => fold(arg), sheet: openSheet, 'close-sheet': () => closeSheet(), 'close-sheet-bg': () => closeSheet(),
    place: () => { clearTimeout(typing); const q = el('.lg-fp [data-q]'); if (q) q.value = ''; go({ node: M.decodeNode(arg), item: '', q: '' }); },
    access: () => go({ node: { b: 'access', c: arg }, item: '' }), 'all-of': () => go({ item: arg, node: null }),
    drop: () => go(arg === 'item' ? { item: '' } : { node: null }),
    clear: () => go({ ...NO_FILTERS }), everywhere: () => go({ per: 'custom', from: M.LOG_START, to: riyadhToday() }),
    retry: () => (el('.lg-tools')?.firstChild ? load({ force: true }) : renderActivityLog(ui.host, ui.store, { router: ui.router, params: ui.router?.currentRoute?.params || {} })),
    'retry-counts': () => { el('.lg-main')?.focus({ preventScroll: true }); load(); },
    export: exportCsv,
    fresh: () => { load({ force: true }); el('.lg-main')?.scrollIntoView({ block: 'start' }); },
    older: () => older(arg),
    line: () => { if (flip(arg)) { const l = findLine(e, arg); if (Number(l?.n_all) > 1 && !e.ops.get(arg)?.events) loadOp(arg); } },
    ev: () => flip(arg), 'op-more': () => loadOp(arg), 'op-all': () => { e.ops.get(arg).whole = true; drawContent(); },
    text: () => { const id = arg.slice(0, arg.lastIndexOf('#')); flip(arg); const l = findLine(e, id); if (l?.cut?.length && !e.ops.get(id)) loadOp(id); },
    who: () => { if (flip(`who:${arg}`)) loadPerson(arg); }, 'who-again': () => { e.people.delete(arg); loadPerson(arg); }
  }[act];
  if (!run) return;   /* رابط عادي */
  ev.preventDefault();
  run();
  /* الزر المضغوط اختفى مع الرسم: التركيز على القائمة لا على أول الصفحة */
  if (document.activeElement === document.body) el('.lg-main')?.focus({ preventScroll: true });
}
function onChange(ev) {
  const k = ev.target.dataset?.lg;
  if (k !== 'from' && k !== 'to') return;
  const v = ev.target.value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v) && v >= M.LOG_START && v <= riyadhToday()) { ev.target.dataset.v = v; go({ [k]: v }); }
}
/* لوحة المفاتيح في الشجرة كما في components/governance-tree.js: العربية، فاليسار إلى الداخل */
let typed = '', typedAt = 0;
function onKey(ev) {
  const li = ev.target;
  if (li.getAttribute?.('role') !== 'treeitem' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const tree = li.closest('[role="tree"]'), list = [...tree.querySelectorAll('[role="treeitem"]')], i = list.indexOf(li), open = li.getAttribute('aria-expanded'), key = li.dataset.lg.slice(5);
  const to = (x) => { if (!x) return; list.forEach(y => { y.tabIndex = y === x ? 0 : -1; }); x.focus({ preventScroll: true }); x.firstElementChild.scrollIntoView({ block: 'nearest' }); };
  const act = {
    ArrowDown: () => to(list[i + 1]), ArrowUp: () => to(list[i - 1]), Home: () => to(list[0]), End: () => to(list.at(-1)),
    ArrowLeft: () => (open === 'false' ? foldAt(key, true) : open === 'true' && to(li.querySelector('[role="treeitem"]'))),
    ArrowRight: () => (open === 'true' ? foldAt(key, false) : to(li.parentElement.closest('[role="treeitem"]'))),
    Enter: () => select(key), ' ': () => (open ? foldAt(key) : select(key))
  }[ev.key];
  if (act) { ev.preventDefault(); act(); return; }
  if (ev.key.length !== 1) return;
  typed = Date.now() - typedAt < 700 ? typed + ev.key : ev.key; typedAt = Date.now();
  to([...list.slice(i + (typed.length > 1 ? 0 : 1)), ...list.slice(0, i + 1)].find(x => x.querySelector('.lg-name').textContent.startsWith(typed)));
}
/* بعد الطي يبقى التركيز على الصف نفسه ويبقى وحده في ترتيب Tab */
function foldAt(key, want) {
  fold(key, want);
  const box = sheet || el('.lg-side'), li = box && uniqueEl(box, `[data-lg="node:${key.replace(/["\\]/g, '\\$&')}"]`);
  if (!li) return;
  box.querySelectorAll('[role="treeitem"]').forEach(y => { y.tabIndex = y === li ? 0 : -1; });
  li.focus({ preventScroll: true });
}
