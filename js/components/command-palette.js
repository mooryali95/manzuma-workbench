/**
 * components/command-palette.js (v6.2، v6.41)
 * بحث سريع شامل عبر كل المجالس: Ctrl+K أو ⌘K أو «/».
 * يبحث في المجالس والمحافظ والمفاهيم والمشاريع والمبادرات والمنتجات،
 * ويقفز للنتيجة مع تبديل المجلس تلقائياً. لوحة مفاتيح كاملة (↑ ↓ Enter Esc).
 * v6.41: الصفحات والبراندات والأوامر في البحث نفسه، و«زرتَ مؤخراً» عند فتحه فارغاً،
 *        واختصارات g ثم حرف الصفحة (g s الهيكل، g b البراندات، g r الخطة الشاملة…).
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { escapeText } from '../utils.js';
import { SHORTCUTS, shortcutTarget, councilTarget } from '../nav-model.js';
import { loadViews } from '../saved-views-model.js';
import { openView } from './filter-panel.js';
import { visibleOrg } from './board-context.js';
import { buildAdminIndex, rankAdmin, parseAdminQuery, childrenText, ADMIN_WORD, OPEN_CENTER } from '../palette-admin-model.js';
import { prefs, strings } from '../prefs.js';
import { unifiedKey } from './work-merge-dialog.js';   /* v6_120 */

const RECENT_KEY = 'manzuma.recent';
let access = null;
/* يضبطها الموجّه بصلاحيات الحساب (null = كل شيء ظاهر) */
export const setPaletteAccess = (a) => { access = a || null; };

/* يحفظ آخر العناصر المفتوحة (عنصر، مفهوم، محفظة، براند) لتظهر أولاً عند فتح البحث */
export function rememberVisit(view, params = {}) {
  const ref = view === 'item' && params.id ? 'item:' + params.id
    : view === 'concept' && params.id ? 'concept:' + params.id
    : view === 'portfolio' && params.pf && params.pf !== 'uncat' ? 'portfolio:' + params.pf
    : view === 'brands' && params.b ? 'brand:' + params.b : '';
  if (!ref) return;
  const list = prefs.getJSON(RECENT_KEY, [], strings).filter(x => x !== ref);
  prefs.setJSON(RECENT_KEY, [ref, ...list].slice(0, 8));   /* التخزين المحلي اختياري */
}
function recentRefs() {
  return prefs.getJSON(RECENT_KEY, [], strings);
}

const KIND = {
  org:        { icon:'🏢', label:'كيان' },   /* v6.71 */
  council:    { icon:'🏛', label:'مجلس' },
  portfolio:  { icon:'🗂', label:'محفظة' },
  concept:    { icon:'💡', label:'مفهوم' },
  product:    { icon:'📦', label:'منتج' },
  initiative: { icon:'🚀', label:'مبادرة' },
  project:    { icon:'🏗', label:'مشروع' },
  brand:      { icon:'◆',  label:'براند' },
  page:       { icon:'↗',  label:'صفحة' },
  view:       { icon:'★',  label:'عرض محفوظ' },   /* X9 */
  action:     { icon:'＋', label:'أمر' }
};
const norm = (s) => String(s ?? '').toLowerCase()
  .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ً-ْ]/g, '');

let el = null, store = null, router = null, entries = [], hits = [], sel = 0;

export function initCommandPalette(_store, _router) {
  store = _store; router = _router;
  if (window._cmdkBound) return;
  window._cmdkBound = true;
  /* تفويض: زر البحث في الترويسة قد يُعاد رسمه */
  document.addEventListener('click', (e) => { if (e.target.closest('#btn-search')) openPalette(); });
  let gAt = 0;   /* v6.41: g ثم حرف خلال ثانية ونصف */
  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable;
    if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); openPalette(); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.modal[data-open="true"]')) return;
    if (e.key === '/') { e.preventDefault(); openPalette(); return; }
    if (gAt && Date.now() - gAt < 1500) {
      gAt = 0;
      const href = shortcutTarget(e.code?.startsWith('Key') ? e.code.slice(3) : e.key, access);
      if (href) { e.preventDefault(); closePalette(); location.hash = href; }
      return;
    }
    if (e.key === 'g' || e.key === 'G' || e.code === 'KeyG') gAt = Date.now();
  });
}

/* الصفحات والأوامر: تُبحث بأسمائها، ويظهر اختصار كل صفحة بجانبها */
function pagesIndex() {
  const see = (k) => !access || access.canSee(k);
  const hub = see('tree') || see('portfolios');
  const pages = SHORTCUTS.filter(s => shortcutTarget(s.keys.slice(2), access))
    .map(s => ({ kind: 'page', name: s.label, sub: '', hint: s.keys, href: s.href }));
  /* ما لا اختصار له: أزرار «الكيانات» وأدواتها */
  pages.push({ kind: 'page', name: 'كل المجالس', sub: 'الكيانات · المجالس بنوعها', href: '#councils?gv=councils&f_o=' });
  if (see('portfolios')) pages.push({ kind: 'page', name: 'الأعمال', sub: 'جدول أعمال المحافظ', href: '#board' });
  if (see('portfolios') && store.canFinance !== false) pages.push({ kind: 'page', name: 'المخاطر', sub: 'سجل مخاطر الأعمال', href: '#risks' });
  if (store.full?.features?.councilReqs) pages.push({ kind: 'page', name: 'قوالب المتطلبات', sub: 'متطلبات كل نوع مجلس', href: '#reqs?tpl=1' });
  if (hub && see('tree')) pages.push({ kind: 'page', name: 'الشجرة', sub: 'الكيانات · كل كيان بما تحته', href: '#councils?gv=tree&f_o=' });
  /* T5: أوضاع الخريطة الثلاثة بأسمائها */
  if (hub) pages.push({ kind: 'page', name: 'خريطة العلاقات', sub: 'الخريطة · الأعمال المشتركة بين الكيانات', href: '#map?mt=rel' },
    { kind: 'page', name: 'شبكة الكيانات', sub: 'الخريطة · الكيانات ومجالسها ومحافظها وأعمالها', href: '#map?mt=graph' });
  if (hub) for (const [name, h] of [['الأعمال المتأخرة', 'late'], ['الأعمال المعرّضة للخطر', 'risk'], ['الأعمال بلا خطة', 'noplan']]) {
    pages.push({ kind: 'page', name, sub: 'قائمة الملخص بالحكم الواحد', href: '#structure?fh=' + h + '&f_o=' });
  }
  /* v6.51: «خريطة » ثم اسم أي عنصر: أين يقع وما يتفرع منه */
  if (hub) pages.push({ kind: 'action', icon: '🗺', name: 'أين يقع…', sub: 'اكتب اسم أي مجلس أو محفظة أو مفهوم أو عمل لتراه في الخريطة', run: () => setQuery('خريطة ') });
  /* v6.65: مركز «الإدارة» بتبويباته */
  if (hub) pages.push({ kind: 'page', name: 'إعداد الهيكل', sub: 'الكيانات والمجالس والمحافظ والوسوم والبراندات وترتيبها', href: '#build' },
    { kind: 'page', name: 'الأرشيف', sub: 'كل ما أُرشف', href: '#admin?tab=archive&sub=archived' },
    { kind: 'page', name: 'المحذوفات', sub: 'استعادة ما حُذف خلال 30 أو 90 يوماً', href: '#admin?tab=archive&sub=trash' });
  if (!access || access.canWrite) {
    /* v6.62: «إدارة…» بدل «حذف…» و«تعديل…»: يفتح ورقة الكائن ولا ينفّذ شيئاً مباشرة */
    pages.push({ kind: 'action', icon: '⚙', name: 'إدارة…', sub: 'اكتب اسم مجلس أو محفظة أو خط أو براند أو عمل', run: () => setQuery(ADMIN_WORD + ' ') });
    pages.push({ kind: 'action', icon: '＋', name: 'إنشاء…', sub: 'بالنطاق الحالي أباً', hint: 'c', run: () => window.dispatchEvent(new Event('manzuma:quick-create')) });
    pages.push({ kind: 'action', name: 'إضافة جديد', sub: 'مفهوم، منتج، مبادرة، مشروع، مهمة', run: () => document.getElementById('btn-new')?.click() });
    if (hub && see('portfolios')) pages.push({ kind: 'action', name: 'محفظة جديدة', sub: 'من «إعداد الهيكل»', href: '#build?new=1' });
    if (hub) pages.push({ kind: 'action', name: 'اختر البراندات من المنتجات', sub: 'قائمة اختيار', href: '#brands?pick=1' });
  }
  return pages;
}

function buildIndex() {
  const out = [];
  for (const c of store.councils) {
    const s = store.scopeFor(c.id);
    const sub = `${c.icon || '🏛'} ${nm(c.name_ar)}`;
    out.push({ kind:'council', name:c.name_ar, sub:'', council:c.id, go:councilTarget(store, c.id, store.auth), ref:'council:' + c.id });
    for (const p of s.portfolios || []) out.push({ kind:'portfolio', name:p.name_ar, sub, council:c.id, go:['portfolio', { pf:p.id }], id:p.id, tb:'portfolios' });
    const conceptPf = new Map();
    for (const k of s.concepts || []) {
      if (k.is_active === false) continue;
      conceptPf.set(String(k.id), k.portfolio_id || 'uncat');
      out.push({ kind:'concept', name:k.name || k.name_ar, sub, council:c.id,
        go:['concept', { id:k.id }], id:k.id, tb:'concepts' });   /* v6.41: صفحة المفهوم */
    }
    for (const [tb, kind] of [['products','product'], ['initiatives','initiative'], ['projects','project']]) {
      for (const i of s[tb] || []) {
        if (i.is_active === false) continue;
        const go = ['item', { id: i.id }];   /* v6.33: صفحة موحّدة لكل عنصر */
        out.push({ kind, name:i.name, sub, council:c.id, go, id:i.id, tb });
      }
    }
  }
  for (const o of (store.orgsEnabled ? store.orgs.filter(x => visibleOrg(store, x.id)) : [])) {   /* v6.71 */
    out.push({ kind:'org', name:o.name_ar, sub:'كيان', council:null, go:['org', { o:o.id, f_o:o.id }], ref:'org:' + o.id });
  }
  for (const b of (store.brands || [])) {
    out.push({ kind:'brand', name:b.name, sub:'', council:null, go:['brands', { b:b.id }], ref:'brand:' + b.id });
  }
  for (const x of out) if (!x.ref) {
    const [view, p] = x.go;
    x.ref = view === 'item' ? 'item:' + p.id : x.kind === 'concept' ? 'concept:' + p.id : x.kind === 'portfolio' ? 'portfolio:' + p.pf : '';
  }
  /* X9: العروض المحفوظة في هذا المتصفح (مُتحقَّق منها عند القراءة) تُفتح برابطها نفسه */
  const views = loadViews().map(v => ({ kind: 'view', name: v.name, sub: 'عرض محفوظ', href: v.hash, view: true }));
  return [...out, ...views, ...pagesIndex()].filter(x => x.name).map(x => ({ ...x, key: norm(x.name) }));
}

function ensure() {
  if (el) return;
  el = document.createElement('div');
  el.className = 'cmdk-backdrop';
  el.hidden = true;
  el.innerHTML = `
    <div class="cmdk" role="dialog" aria-modal="true" aria-label="بحث سريع">
      <input class="cmdk-input" type="search" placeholder="اذهب إلى… مشروع، مفهوم، محفظة، براند، صفحة" aria-label="بحث">
      <div class="cmdk-list" role="listbox"></div>
      <div class="cmdk-foot"><span><kbd>↑</kbd><kbd>↓</kbd> تنقّل · <kbd>Enter</kbd> فتح · <kbd>Esc</kbd> إغلاق</span>
        <span class="cmdk-g">انتقال مباشر: <kbd>g</kbd> ثم <kbd>s</kbd> الهيكل · <kbd>b</kbd> البراندات · <kbd>r</kbd> الخطة الشاملة</span></div>
    </div>`;
  document.body.appendChild(el);
  const input = el.querySelector('.cmdk-input');
  el.addEventListener('mousedown', (e) => { if (e.target === el) closePalette(); });
  input.addEventListener('input', () => { sel = 0; draw(input.value); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, hits.length - 1); mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); mark(); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(hits[sel]); }
  });
  /* P1b (mob-09): Esc من أي عنصر في النافذة، والتنقل بـTab محصور فيها */
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePalette(); return; }
    if (e.key !== 'Tab') return;
    const f = [...el.querySelectorAll('input, button, a[href]')].filter(x => !x.disabled && x.getClientRects().length);
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  el.querySelector('.cmdk-list').addEventListener('mousedown', (e) => { if (e.target.closest('[data-toggle]')) e.preventDefault(); });
  el.querySelector('.cmdk-list').addEventListener('click', (e) => {
    if (e.target.closest('[data-center]')) { closePalette(); return; }   /* v6.65: «افتح مركز الإدارة» */
    if (e.target.closest('[data-toggle="all"]')) { adminAll = !adminAll; sel = 0; draw(input.value); input.focus(); return; }
    const row = e.target.closest('[data-i]');
    if (row) pick(hits[+row.dataset.i]);
  });
}

export function openPalette() {
  if (!store?.full) return;
  ensure();
  entries = buildIndex();
  rememberOpener();
  el.hidden = false;
  const input = el.querySelector('.cmdk-input');
  input.value = ''; sel = 0; draw('');
  setTimeout(() => input.focus(), 0);
}

/* P1b: التركيز يعود إلى الزر الذي فتح البحث (والقائمة المغلقة ← زرّها)؛ الترويسة قد يُعاد رسمها فيُبحث عنه بمعرّفه */
let opener = null, openerId = '';
function rememberOpener() {
  if (!el.hidden) return;
  const a = document.activeElement;
  opener = a && a !== document.body ? (a.closest('#tools-pop') ? document.getElementById('btn-tools') : a) : null;
  openerId = opener?.id || '';
}
function closePalette(restore = true) {
  if (!el || el.hidden) return;
  el.hidden = true;
  if (!restore) return;
  const t = opener?.isConnected && opener.getClientRects().length ? opener : document.getElementById(openerId || 'btn-search');
  t?.focus();
}

/* v6.62: وضع «إدارة» يحل محل «حذف» و«تعديل»؛ «خريطة» كما هو */
const MODES = [{ key: 'admin', word: ADMIN_WORD, icon: '⚙' }, { key: 'map', word: 'خريطة', icon: '🗺', open: true }];
let adminAll = false;   /* v6.62: «كل المجالس» بدل المجلس الحالي */
function modeOf(q) {
  const t = q.trimStart();
  for (const m of MODES) if (t === m.word || t.startsWith(m.word + ' ')) return { ...m, rest: t.slice(m.word.length) };
  return null;
}
/* من قائمة الأدوات: يفتح البحث على وضع الإدارة (أي وضع قديم يؤدي إليه) */
export function openManage() {
  if (!store?.full) return;
  ensure(); entries = buildIndex();
  setQuery(ADMIN_WORD + ' ');
}
function setQuery(v) {
  ensure(); rememberOpener(); el.hidden = false;
  const input = el.querySelector('.cmdk-input');
  input.value = v; sel = 0; draw(v);
  setTimeout(() => { input.focus(); input.setSelectionRange(v.length, v.length); }, 0);
}

function drawAdmin(rest) {
  const { kind, text } = parseAdminQuery(rest);
  const groups = rankAdmin(buildAdminIndex(store.full), { text, kind, councilId: store.councilId, allCouncils: adminAll });
  hits = groups.flatMap(g => g.items.map(x => ({ ...x, mode: 'admin' })));
  const starts = new Map(); let n = 0;
  for (const g of groups) { starts.set(n, g); n += g.items.length; }
  const list = el.querySelector('.cmdk-list');
  list.innerHTML = `<div class="cmdk-group">⚙ اختر ما تريد إدارته
      <button type="button" class="chip cmdk-toggle" data-toggle="all" aria-pressed="${adminAll}">${adminAll ? 'كل المجالس' : 'المجلس الحالي'}</button>
      <a class="chip cmdk-center" href="${OPEN_CENTER.href}" data-center>${OPEN_CENTER.label}</a></div>`
    + (hits.length ? hits.map((h, i) => {
      const g = starts.get(i);
      const ch = childrenText(h);
      return `${g ? `<div class="cmdk-group">${escapeText(g.heading)}${g.total > g.items.length ? ` · ${g.items.length}/${g.total}` : ''}</div>` : ''}
      <div class="cmdk-row k-${h.kind}${i === sel ? ' on' : ''}" role="option" data-i="${i}" aria-selected="${i === sel}">
        <span class="cmdk-ico">⚙</span>
        <span class="cmdk-name">${escapeText(nm(h.name))}${h.status === 'paused' ? ' <span class="badge-paused">موقوف</span>' : h.status === 'archived' ? ' <span class="badge-archived">مؤرشف</span>' : ''}</span>
        <span class="cmdk-kind">${escapeText(ch)}</span>
        <span class="cmdk-sub">${escapeText(h.path.join(' › '))}</span>
      </div>`; }).join('')
      : '<div class="cmdk-empty">لا نتائج — جرّب «كل المجالس» أو بادئة مثل «محفظة:»</div>');
}

function draw(q) {
  const m0 = modeOf(q);
  const mode = m0 && (m0.open || !access || access.canWrite) ? m0 : null;
  if (mode?.key === 'admin') return drawAdmin(mode.rest);
  if (mode) {
    const nq = norm(mode.rest.trim()), cur = store.councilId;
    hits = entries.filter(x => x.ref && x.kind !== 'brand' && (!nq || x.key.includes(nq)))
      .sort((a, b) => ((a.council ?? cur) === cur ? 0 : 1) - ((b.council ?? cur) === cur ? 0 : 1) || a.name.length - b.name.length)
      .slice(0, 30).map(x => ({ ...x, mode: mode.key }));
    const list = el.querySelector('.cmdk-list');
    list.innerHTML = `<div class="cmdk-group">${mode.icon} اختر ما تريد أن ترى موقعه وفروعه</div>` + (hits.length ? hits.map((h, i) => `
      <div class="cmdk-row k-${h.kind}${i === sel ? ' on' : ''}" role="option" data-i="${i}" aria-selected="${i === sel}">
        <span class="cmdk-ico">${mode.icon}</span>
        <span class="cmdk-name">${escapeText(nm(h.name))}</span>
        <span class="cmdk-kind">${KIND[h.kind].icon} ${KIND[h.kind].label}</span>
        ${h.sub ? `<span class="cmdk-sub">${escapeText(h.sub)}</span>` : '<span></span>'}
      </div>`).join('') : '<div class="cmdk-empty">لا نتائج</div>');
    return;
  }
  const nq = norm(q.trim());
  const cur = store.councilId;
  let groups = null;
  if (!nq) {
    /* فارغ: زرتَ مؤخراً، ثم الصفحات والأوامر */
    const byRef = new Map(entries.filter(x => x.ref).map(x => [x.ref, x]));
    const recent = [...new Set(recentRefs().map(r => unifiedKey(store.full, r)))].map(r => byRef.get(r)).filter(Boolean).slice(0, 5);
    const views = entries.filter(x => x.kind === 'view').slice(0, 8);
    const pages = entries.filter(x => x.kind === 'page' || x.kind === 'action');
    hits = [...recent, ...views, ...pages];
    groups = new Map([[0, recent.length ? 'زرتَ مؤخراً' : ''], [recent.length + views.length, 'انتقال سريع']]);
    if (views.length) groups.set(recent.length, 'العروض المحفوظة');
  } else {
    hits = entries
      .map(x => ({ x, i: x.key.indexOf(nq) }))
      .filter(r => r.i > -1)
      .sort((a, b) => (a.i === 0 ? 0 : 1) - (b.i === 0 ? 0 : 1)
        || ((a.x.council ?? cur) === cur ? 0 : 1) - ((b.x.council ?? cur) === cur ? 0 : 1)
        || a.x.name.length - b.x.name.length)
      .slice(0, 30).map(r => r.x);
  }
  const list = el.querySelector('.cmdk-list');
  list.innerHTML = hits.length ? hits.map((h, i) => `
    ${groups?.get(i) ? `<div class="cmdk-group">${escapeText(groups.get(i))}</div>` : ''}
    <div class="cmdk-row k-${h.kind}${i === sel ? ' on' : ''}" role="option" data-i="${i}" aria-selected="${i === sel}">
      <span class="cmdk-ico">${h.icon || KIND[h.kind].icon}</span>
      <span class="cmdk-name">${escapeText(nm(h.name))}</span>
      ${h.hint ? `<span class="cmdk-keys">${h.hint.split(' ').map(k => `<kbd>${k}</kbd>`).join('')}</span>` : `<span class="cmdk-kind">${KIND[h.kind].label}</span>`}
      ${h.sub ? `<span class="cmdk-sub">${escapeText(h.sub)}</span>` : '<span></span>'}
    </div>`).join('') : '<div class="cmdk-empty">لا نتائج</div>';
}

function mark() {
  el.querySelectorAll('.cmdk-row').forEach((r, i) => {
    r.classList.toggle('on', i === sel);
    r.setAttribute('aria-selected', String(i === sel));
    if (i === sel) r.scrollIntoView({ block: 'nearest' });
  });
}

function pick(h) {
  if (!h) return;
  closePalette();
  if (h.run) return h.run();
  if (h.mode === 'map') { location.hash = '#map?key=' + encodeURIComponent(h.ref); return; }
  if (h.mode === 'admin') return manage(h);
  if (h.view) { openView(h.href); return; }
  if (h.href) { location.hash = h.href; return; }
  if (h.council) store.setCouncil(h.council);
  const [view, params] = h.go;
  const before = location.hash;
  router.navigate(view, params);
  if (location.hash === before) router.refresh();   /* نفس المسار: أعد الرسم للمجلس الجديد */
}

/* v6.62: يفتح ورقة الكائن فقط؛ الإجراءات وتأكيدها داخل الورقة */
async function manage(h) {
  if (h.council && h.council !== String(store.councilId) && h.kind !== 'brand') {
    const c = (store.councils || []).find(x => String(x.id) === h.council);
    if (c) store.setCouncil(c.id);
  }
  const { openObjectSheet } = await import('./object-sheet.js');
  openObjectSheet({ store, router, kind: h.kind, id: h.id });
}
