/**
 * components/command-palette.js (v6.2، v6.41)
 * بحث سريع شامل عبر كل المجالس: Ctrl+K أو ⌘K أو «/».
 * يبحث في المجالس والمحافظ والمفاهيم والمشاريع والمبادرات والمنتجات،
 * ويقفز للنتيجة مع تبديل المجلس تلقائياً. لوحة مفاتيح كاملة (↑ ↓ Enter Esc).
 * v6.41: الصفحات والبراندات والأوامر في البحث نفسه، و«زرتَ مؤخراً» عند فتحه فارغاً،
 *        واختصارات g ثم حرف الصفحة (g s الهيكل، g b البراندات، g r الخطة الشاملة…).
 */

import { escapeText } from '../utils.js';
import { SHORTCUTS, shortcutTarget } from '../nav-model.js';
import { councilTarget } from '../nav-model.js';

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
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter(x => x !== ref);
    localStorage.setItem(RECENT_KEY, JSON.stringify([ref, ...list].slice(0, 8)));
  } catch { /* التخزين المحلي اختياري */ }
}
function recentRefs() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { return []; }
}

const KIND = {
  council:    { icon:'🏛', label:'مجلس' },
  portfolio:  { icon:'🗂', label:'محفظة' },
  concept:    { icon:'💡', label:'مفهوم' },
  product:    { icon:'📦', label:'منتج' },
  initiative: { icon:'🚀', label:'مبادرة' },
  project:    { icon:'🏗', label:'مشروع' },
  brand:      { icon:'◆',  label:'براند' },
  page:       { icon:'↗',  label:'صفحة' },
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
  if (hub && see('tree')) pages.push({ kind: 'page', name: 'الشجرة الكبرى', sub: '', href: '#tree?mode=big' });
  if (hub) for (const [name, h] of [['المتأخرة عن خطتها', 'late'], ['المعرّضة للخطر', 'at_risk'], ['الأعمال بلا خطة', 'noplan']]) {
    pages.push({ kind: 'page', name, sub: 'الخطة الشاملة مصفّاة', href: '#roadmap?h=' + h });
  }
  /* v6.51: «خريطة » ثم اسم أي عنصر: أين يقع وما يتفرع منه */
  if (hub) pages.push({ kind: 'action', icon: '🗺', name: 'أين يقع…', sub: 'اكتب اسم أي مجلس أو محفظة أو مفهوم أو عمل لتراه في الخريطة', run: () => setQuery('خريطة ') });
  if (hub) pages.push({ kind: 'page', name: 'الأرشيف', sub: 'المفاهيم المؤرشفة', href: '#archive?tab=archived' },
    { kind: 'page', name: 'المحذوفات', sub: 'استعادة ما حُذف خلال 30 أو 90 يوماً', href: '#archive?tab=trash' });
  if (!access || access.canWrite) {
    /* v6.50: الحذف والتعديل من البحث: «حذف » أو «تعديل » ثم اسم أي محفظة أو مفهوم أو عنصر */
    pages.push({ kind: 'action', icon: '🗑', name: 'حذف…', sub: 'اكتب اسم المحفظة أو المفهوم أو المشروع', run: () => setQuery('حذف ') },
      { kind: 'action', icon: '✎', name: 'تعديل…', sub: 'اكتب اسم ما تريد تعديله', run: () => setQuery('تعديل ') });
    pages.push({ kind: 'action', name: 'إضافة جديد', sub: 'مفهوم، منتج، مبادرة، مشروع، مهمة', run: () => document.getElementById('btn-new')?.click() });
    if (hub && see('portfolios')) pages.push({ kind: 'action', name: 'محفظة جديدة', sub: 'من صفحة المحافظ', href: '#portfolios?new=1' });
    if (hub) pages.push({ kind: 'action', name: 'اختر البراندات من المنتجات', sub: 'قائمة اختيار', href: '#brands?pick=1' });
  }
  return pages;
}

function buildIndex() {
  const out = [];
  for (const c of store.councils) {
    const s = store.scopeFor(c.id);
    const sub = `${c.icon || '🏛'} ${c.name_ar}`;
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
  for (const b of (store.brands || [])) {
    out.push({ kind:'brand', name:b.name, sub:'', council:null, go:['brands', { b:b.id }], ref:'brand:' + b.id });
  }
  for (const x of out) if (!x.ref) {
    const [view, p] = x.go;
    x.ref = view === 'item' ? 'item:' + p.id : x.kind === 'concept' ? 'concept:' + p.id : x.kind === 'portfolio' ? 'portfolio:' + p.pf : '';
  }
  return [...out, ...pagesIndex()].filter(x => x.name).map(x => ({ ...x, key: norm(x.name) }));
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
    else if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
  });
  el.querySelector('.cmdk-list').addEventListener('click', (e) => {
    const row = e.target.closest('[data-i]');
    if (row) pick(hits[+row.dataset.i]);
  });
}

export function openPalette() {
  if (!store?.full) return;
  ensure();
  entries = buildIndex();
  el.hidden = false;
  const input = el.querySelector('.cmdk-input');
  input.value = ''; sel = 0; draw('');
  setTimeout(() => input.focus(), 0);
}

function closePalette() { if (el) el.hidden = true; }

const MODES = [{ key: 'delete', word: 'حذف', icon: '🗑' }, { key: 'edit', word: 'تعديل', icon: '✎' }, { key: 'map', word: 'خريطة', icon: '🗺', open: true }];
function modeOf(q) {
  const t = q.trimStart();
  for (const m of MODES) if (t === m.word || t.startsWith(m.word + ' ')) return { ...m, rest: t.slice(m.word.length) };
  return null;
}
/* من قائمة الأدوات: يفتح البحث على وضع الحذف أو التعديل */
export function openManage(mode) {
  if (!store?.full) return;
  ensure(); entries = buildIndex();
  setQuery(mode === 'delete' ? 'حذف ' : 'تعديل ');
}
function setQuery(v) {
  ensure(); el.hidden = false;
  const input = el.querySelector('.cmdk-input');
  input.value = v; sel = 0; draw(v);
  setTimeout(() => { input.focus(); input.setSelectionRange(v.length, v.length); }, 0);
}

function draw(q) {
  const m0 = modeOf(q);
  const mode = m0 && (m0.open || !access || access.canWrite) ? m0 : null;
  if (mode) {
    const nq = norm(mode.rest.trim()), cur = store.councilId;
    const ok = mode.key === 'map' ? (x) => x.ref && x.kind !== 'brand' : (x) => x.tb;
    hits = entries.filter(x => ok(x) && (!nq || x.key.includes(nq)))
      .sort((a, b) => ((a.council ?? cur) === cur ? 0 : 1) - ((b.council ?? cur) === cur ? 0 : 1) || a.name.length - b.name.length)
      .slice(0, 30).map(x => ({ ...x, mode: mode.key }));
    const list = el.querySelector('.cmdk-list');
    const title = { delete: 'اختر ما تريد حذفه (يذهب إلى المحذوفات ويمكن استعادته)', edit: 'اختر ما تريد تعديله', map: 'اختر ما تريد أن ترى موقعه وفروعه' }[mode.key];
    list.innerHTML = `<div class="cmdk-group">${mode.icon} ${title}</div>` + (hits.length ? hits.map((h, i) => `
      <div class="cmdk-row k-${h.kind}${mode.key === 'delete' ? ' cmdk-danger' : ''}${i === sel ? ' on' : ''}" role="option" data-i="${i}" aria-selected="${i === sel}">
        <span class="cmdk-ico">${mode.icon}</span>
        <span class="cmdk-name">${escapeText(h.name)}</span>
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
    const recent = recentRefs().map(r => byRef.get(r)).filter(Boolean).slice(0, 5);
    const pages = entries.filter(x => x.kind === 'page' || x.kind === 'action');
    hits = [...recent, ...pages];
    groups = new Map([[0, recent.length ? 'زرتَ مؤخراً' : ''], [recent.length, 'انتقال سريع']]);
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
      <span class="cmdk-name">${escapeText(h.name)}</span>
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
  if (h.mode) return manage(h);
  if (h.href) { location.hash = h.href; return; }
  if (h.council) store.setCouncil(h.council);
  const [view, params] = h.go;
  const before = location.hash;
  router.navigate(view, params);
  if (location.hash === before) router.refresh();   /* نفس المسار: أعد الرسم للمجلس الجديد */
}

/* v6.50: ينفّذ الحذف أو التعديل بنوافذ التأكيد نفسها التي في الصفحات */
async function manage(h) {
  if (h.council && h.council !== store.councilId) store.setCouncil(h.council);
  const done = () => router.refresh();
  const row = (store.full?.[h.tb] || []).find(r => String(r.id) === String(h.id));
  if (!row) return;
  if (h.tb === 'portfolios') {
    const { deletePortfolio, portfolioForm } = await import('../views/portfolios.js');
    return h.mode === 'delete' ? deletePortfolio(store, row, done) : portfolioForm(store, row, done);
  }
  if (h.tb === 'concepts') {
    const [{ deleteConceptSafely }, { openEditConceptModal }] = await Promise.all([import('./concept-actions.js'), import('../views/portfolio.js')]);
    return h.mode === 'delete' ? deleteConceptSafely(store, row, done) : openEditConceptModal(store, router, row);
  }
  const { runItemAction } = await import('./item-gear.js');
  runItemAction(h.mode, store, router, h.tb, h.id);
}
