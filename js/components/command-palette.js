/**
 * components/command-palette.js (v6.2)
 * بحث سريع شامل عبر كل المجالس: Ctrl+K أو ⌘K أو «/».
 * يبحث في المجالس والمحافظ والمفاهيم والمشاريع والمبادرات والمنتجات،
 * ويقفز للنتيجة مع تبديل المجلس تلقائياً. لوحة مفاتيح كاملة (↑ ↓ Enter Esc).
 */

import { escapeText } from '../utils.js';

const KIND = {
  council:    { icon:'🏛', label:'مجلس' },
  portfolio:  { icon:'🗂', label:'محفظة' },
  concept:    { icon:'💡', label:'مفهوم' },
  product:    { icon:'📦', label:'منتج' },
  initiative: { icon:'🚀', label:'مبادرة' },
  project:    { icon:'🏗', label:'مشروع' },
  page:       { icon:'↗',  label:'صفحة' }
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
  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable;
    if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); openPalette(); }
    else if (e.key === '/' && !typing) { e.preventDefault(); openPalette(); }
  });
}

/* v6.41: الصفحات والتصفيات الأكثر استعمالاً، تظهر أولاً قبل الكتابة */
const PAGES = [
  ['🗓 الخطة الشاملة', 'جانت المحفظة كلها', 'roadmap', {}],
  ['🔴 المتأخرة عن خطتها', 'الخطة الشاملة مصفّاة', 'roadmap', { h: 'late' }],
  ['🟠 المعرّضة للخطر', 'الخطة الشاملة مصفّاة', 'roadmap', { h: 'at_risk' }],
  ['⚪ الأعمال بلا خطة', 'الخطة الشاملة مصفّاة', 'roadmap', { h: 'noplan' }],
  ['🧭 الهيكل', 'المفاهيم والمنتجات والأعمال', 'structure', {}],
  ['🗂 المحافظ', 'كل المحافظ ومفاهيمها', 'portfolios', {}],
  ['🌱 محفظة النمو', 'المفاهيم في طور التوسع', 'portfolio', { pf: 'growth' }],
  ['☀ اليوم', 'ما يحتاجك اليوم', 'today', {}],
  ['✓ مهامي', 'مهامك المفتوحة', 'tasks', {}]
];

function buildIndex() {
  const out = [];
  const pfs = store.state?.portfolios || [];
  const growth = pfs.find(p => p.key === 'growth') || pfs.find(p => /النمو/.test(p.name_ar || ''));
  for (const [name, sub, view, params] of PAGES) {
    if (params.pf === 'growth' && !growth) continue;
    out.push({ kind: 'page', name, sub, council: null, go: [view, params.pf === 'growth' ? { pf: growth.id } : params] });
  }
  for (const c of store.councils) {
    const s = store.scopeFor(c.id);
    const sub = `${c.icon || '🏛'} ${c.name_ar}`;
    out.push({ kind:'council', name:c.name_ar, sub:'', council:c.id, go:['tree', {}] });
    for (const p of s.portfolios || []) out.push({ kind:'portfolio', name:p.name_ar, sub, council:c.id, go:['portfolio', { pf:p.id }] });
    const conceptPf = new Map();
    for (const k of s.concepts || []) {
      if (k.is_active === false) continue;
      conceptPf.set(String(k.id), k.portfolio_id || 'uncat');
      out.push({ kind:'concept', name:k.name || k.name_ar, sub, council:c.id,
        go:['concept', { id:k.id }] });   /* v6.41: صفحة المفهوم */
    }
    for (const [tb, kind] of [['products','product'], ['initiatives','initiative'], ['projects','project']]) {
      for (const i of s[tb] || []) {
        if (i.is_active === false) continue;
        const go = ['item', { id: i.id }];   /* v6.33: صفحة موحّدة لكل عنصر */
        out.push({ kind, name:i.name, sub, council:c.id, go });
      }
    }
  }
  return out.filter(x => x.name).map(x => ({ ...x, key: norm(x.name) }));
}

function ensure() {
  if (el) return;
  el = document.createElement('div');
  el.className = 'cmdk-backdrop';
  el.hidden = true;
  el.innerHTML = `
    <div class="cmdk" role="dialog" aria-modal="true" aria-label="بحث سريع">
      <input class="cmdk-input" type="search" placeholder="ابحث في كل المجالس: مشروع، مفهوم، محفظة…" aria-label="بحث">
      <div class="cmdk-list" role="listbox"></div>
      <div class="cmdk-foot"><kbd>↑</kbd><kbd>↓</kbd> تنقّل · <kbd>Enter</kbd> فتح · <kbd>Esc</kbd> إغلاق</div>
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

function draw(q) {
  const nq = norm(q.trim());
  const cur = store.councilId;
  if (!nq) {
    hits = [...entries.filter(x => x.kind === 'page'),
      ...entries.filter(x => x.kind === 'council' || (x.council === cur && (x.kind === 'project' || x.kind === 'portfolio'))).slice(0, 8)];
  } else {
    hits = entries
      .map(x => ({ x, i: x.key.indexOf(nq) }))
      .filter(r => r.i > -1)
      .sort((a, b) => (a.i === 0 ? 0 : 1) - (b.i === 0 ? 0 : 1)
        || (a.x.council === cur ? 0 : 1) - (b.x.council === cur ? 0 : 1)
        || a.x.name.length - b.x.name.length)
      .slice(0, 30).map(r => r.x);
  }
  const list = el.querySelector('.cmdk-list');
  list.innerHTML = hits.length ? hits.map((h, i) => `
    <div class="cmdk-row${i === sel ? ' on' : ''}" role="option" data-i="${i}" aria-selected="${i === sel}">
      <span class="cmdk-ico">${KIND[h.kind].icon}</span>
      <span class="cmdk-name">${escapeText(h.name)}</span>
      <span class="cmdk-kind">${KIND[h.kind].label}</span>
      ${h.sub ? `<span class="cmdk-sub">${escapeText(h.sub)}</span>` : ''}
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
  if (h.council) store.setCouncil(h.council);
  const [view, params] = h.go;
  const before = location.hash;
  router.navigate(view, params);
  if (location.hash === before) router.refresh();   /* نفس المسار: أعد الرسم للمجلس الجديد */
}
