/**
 * components/link-picker.js (v6.52)
 * «اربط بـ»: منتقي جهة بأسلوب لوحة الأوامر لأي مستوى في الهيكل.
 *  - بحث فوري يتسامح مع الهمزات والتاء المربوطة، بالاسم أو بأي جزء من المسار، مع تظليل المطابق
 *  - شرائح المستوى (مجالس، محافظ، مفاهيم، منتجات، مبادرات، مشاريع، براندات) بأعدادها،
 *    أو كلمة المستوى في أول البحث: «مشروع مهر»
 *  - فارغاً: الحالية، ثم الأخيرة (ما اخترته وما زرته)، ثم شجرة الهيكل قابلة للطيّ ومفتوحة على الحالية
 *  - لوحة مفاتيح كاملة: ↑↓ تنقّل، ←→ طيّ وفتح، Enter ربط، Esc إغلاق؛ وعلى الجوال لوح سفلي
 *
 * openLinkPicker(store, { title, current, count, onPick(key), onClose(), tasks })
 *   current: مفتاح الجهة الحالية (يُعلَّم ويُفتح عليه)
 *   tasks:   المهام لعدّ المفتوح في كل جهة (افتراضياً مهامي)
 */

import { LEVEL, taskKey, nodeLabel } from '../tasks-model.js';
import { LINK_LEVELS, levelOf, linkIndex, searchLinks, openCounts, openPathKeys, markRanges, recentLinks, rememberLink, parseLinkQuery } from '../link-picker-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { prefs, isArray } from '../prefs.js';
import { myTasks } from '../task-core.js';

const VISITS = 'manzuma.recent';   /* ما زرته من البحث العام (command-palette) */
const visits = () => prefs.getJSON(VISITS, [], isArray);
const ui = { level: 'all', open: null };   /* الشرائح والطيّ يُتذكّران خلال الجلسة */

function marked(name, q) {
  const r = markRanges(name, q);
  if (!r.length) return esc(name);
  let out = '', at = 0;
  for (const [a, b] of r) { out += esc(name.slice(at, a)) + '<mark>' + esc(name.slice(a, b)) + '</mark>'; at = b; }
  return out + esc(name.slice(at));
}

export function openLinkPicker(store, { title = 'اربط بـ', current = null, count = 1, onPick, onClose, tasks = null } = {}) {
  document.getElementById('lp')?.remove();
  const H = store.hierarchy;
  const index = linkIndex(H);
  const byKey = new Map(index.map(e => [e.key, e]));
  const counts = openCounts(tasks || myTasks(store), taskKey);
  const recent = [...new Set([...recentLinks(), ...visits()])].filter(k => byKey.has(k));
  const levelCount = Object.fromEntries(Object.keys(LINK_LEVELS).map(k => [k, k === 'all' ? index.length : index.filter(e => e.level === k).length]));

  /* الشجرة: أبناء كل عقدة مرتبة أبجدياً، والبراندات وحدها في آخرها */
  const kids = new Map();
  for (const e of index) {
    if (e.node.level === 'brand') continue;
    const p = e.node.parentKey || '';
    (kids.get(p) || kids.set(p, []).get(p)).push(e);
  }
  for (const l of kids.values()) l.sort((a, b) => a.node.name.localeCompare(b.node.name, 'ar'));
  /* المفتوح افتراضياً: الجذر والمجالس (فتظهر المحافظ)، ومسار الجهة الحالية */
  ui.open ??= new Set(['cmo:cmo', ...index.filter(e => e.node.level === 'council').map(e => e.key)]);
  for (const k of openPathKeys(H, current)) ui.open.add(k);

  const wrap = document.createElement('div');
  wrap.id = 'lp';
  wrap.className = 'lp-wrap';
  wrap.innerHTML = `
    <div class="lp" role="dialog" aria-modal="true" aria-labelledby="lp-t">
      <header class="lp-head">
        <div><h3 id="lp-t">${esc(title)}</h3>
          ${count > 1 ? `<small>${count} مهام</small>` : current && byKey.has(current) ? `<small>الحالية: ${esc(nodeLabel(byKey.get(current).node))}</small>` : ''}</div>
        <button type="button" class="btn-icon sm" data-close aria-label="إغلاق">✕</button>
      </header>
      <label class="lp-search"><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M13 13l4 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
        <input type="search" id="lp-q" placeholder="ابحث باسم المجلس أو المحفظة أو المبادرة أو المشروع…" autocomplete="off"
          role="combobox" aria-expanded="true" aria-controls="lp-list" aria-autocomplete="list">
      </label>
      <div class="lp-levels" role="tablist" aria-label="المستوى">
        ${Object.entries(LINK_LEVELS).filter(([k]) => levelCount[k]).map(([k, l]) => `
          <button type="button" role="tab" class="lp-lv" data-lv="${k}" aria-selected="false">${l.icon ? `<i aria-hidden="true">${l.icon}</i>` : ''}${esc(l.label)}<span>${levelCount[k]}</span></button>`).join('')}
      </div>
      <ul class="lp-list" id="lp-list" role="listbox" aria-label="الجهات"></ul>
      <footer class="lp-foot"><span><kbd>↑</kbd><kbd>↓</kbd> تنقّل</span><span><kbd>←</kbd><kbd>→</kbd> طيّ وفتح</span><span><kbd>Enter</kbd> اربط</span><span><kbd>Esc</kbd> إغلاق</span></footer>
    </div>`;
  document.body.appendChild(wrap);
  const list = wrap.querySelector('#lp-list');
  const q = wrap.querySelector('#lp-q');
  let active = 0;

  const row = (e, { depth = null, q: qq = '', hasKids = false, tag = '' } = {}) => {
    const n = e.node;
    const isCur = e.key === current;
    const c = counts.get(e.key);
    const lvl = LEVEL[n.kind]?.label || '';
    return `
      <li role="option" class="lp-opt${isCur ? ' is-cur' : ''}${depth != null ? ' is-tree' : ''}" data-key="${attr(e.key)}" aria-selected="false"
        ${depth != null ? `style="--d:${depth}" aria-level="${depth + 1}"${hasKids ? ` aria-expanded="${ui.open.has(e.key)}"` : ''}` : ''}>
        ${depth != null ? (hasKids ? `<button type="button" class="lp-fold" data-fold="${attr(e.key)}" tabindex="-1" aria-label="${ui.open.has(e.key) ? 'طيّ' : 'فتح'}"><i aria-hidden="true">▾</i></button>` : '<span class="lp-fold is-leaf"></span>') : ''}
        <span class="lp-ic k-${attr(n.kind)}" aria-hidden="true">${LEVEL[n.kind]?.icon || '●'}</span>
        <span class="lp-tx">
          <b>${marked(n.name, qq)}</b>
          ${depth == null && e.trail.length ? `<small>${e.trail.map(esc).join(' › ')}</small>` : ''}
        </span>
        ${tag ? `<em class="lp-tag">${tag}</em>` : ''}
        ${isCur ? '<em class="lp-tag cur">الحالية</em>' : ''}
        ${c ? `<span class="lp-cnt" title="مهام مفتوحة هنا">${c}</span>` : ''}
        <span class="lp-lvl">${esc(lvl)}</span>
      </li>`;
  };

  const draw = () => {
    const text = q.value.trim();
    const pq = parseLinkQuery(text);
    const lv = pq.level && ui.level === 'all' ? pq.level : ui.level;
    wrap.querySelectorAll('[data-lv]').forEach(b => {
      const on = b.dataset.lv === lv;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', on);
    });
    let html = '';
    if (!pq.text && lv === 'all') {
      /* فارغ: الحالية والأخيرة ثم الشجرة */
      const rec = recent.filter(k => k !== current).slice(0, 5);
      if (current && byKey.has(current)) html += `<li class="lp-sec" role="presentation">الحالية</li>${row(byKey.get(current))}`;
      if (rec.length) html += `<li class="lp-sec" role="presentation">الأخيرة</li>${rec.map(k => row(byKey.get(k))).join('')}`;
      html += '<li class="lp-sec" role="presentation">الهيكل</li>';
      const walk = (p, d) => (kids.get(p) || []).map(e => {
        const has = kids.has(e.key);
        return row(e, { depth: d, hasKids: has }) + (has && ui.open.has(e.key) ? walk(e.key, d + 1) : '');
      }).join('');
      html += walk('', 0);
      const brands = index.filter(e => e.level === 'brand');
      if (brands.length) html += `<li class="lp-sec" role="presentation">البراندات <small>وسم عابر للهيكل</small></li>${brands.map(e => row(e)).join('')}`;
    } else {
      const res = searchLinks(index, text, { level: ui.level, recent, counts });
      html = res.length ? (pq.level && ui.level === 'all' ? `<li class="lp-sec" role="presentation">${esc(LINK_LEVELS[pq.level].label)}${pq.text ? ` · «${esc(pq.text)}»` : ''}</li>` : '')
        + res.map(e => row(e, { q: text })).join('')
        : `<li class="lp-empty" role="presentation">لا جهة تطابق «${esc(text)}»${ui.level !== 'all' ? ` في ${esc(LINK_LEVELS[ui.level].label)}. <button type="button" class="fp-link" data-lv-all>ابحث في الكل</button>` : ''}</li>`;
    }
    list.innerHTML = html;
    const opts = list.querySelectorAll('.lp-opt');
    /* النشط: الحالية إن ظهرت أولاً بلا بحث، وإلا أول نتيجة */
    active = Math.min(active, Math.max(0, opts.length - 1));
    mark(false);
  };

  const opts = () => [...list.querySelectorAll('.lp-opt')];
  const mark = (scroll = true) => {
    const all = opts();
    all.forEach((o, i) => { const on = i === active; o.classList.toggle('is-act', on); o.setAttribute('aria-selected', on); o.id = on ? 'lp-act' : ''; });
    q.setAttribute('aria-activedescendant', all[active] ? 'lp-act' : '');
    if (scroll) all[active]?.scrollIntoView({ block: 'nearest' });
  };

  const close = () => { if (!wrap.isConnected) return; wrap.remove(); document.removeEventListener('keydown', onKey, true); window.removeEventListener('hashchange', close); onClose?.(); };
  const pick = (key) => {
    if (!key || !byKey.has(key)) return;
    rememberLink(key);
    onPick?.(key);
    close();
  };
  const fold = (key, open) => {
    if (!kids.has(key)) return false;
    const now = open ?? !ui.open.has(key);
    if (now === ui.open.has(key)) return false;
    now ? ui.open.add(key) : ui.open.delete(key);
    const keyAt = opts()[active]?.dataset.key;
    draw();
    const i = opts().findIndex(o => o.dataset.key === keyAt);
    if (i >= 0) { active = i; mark(); }
    return true;
  };

  function onKey(e) {
    if (!wrap.isConnected) return;
    const all = opts();
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(all.length - 1, active + 1); mark(); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); mark(); return; }
    if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); active = Math.max(0, Math.min(all.length - 1, active + (e.key === 'PageDown' ? 8 : -8))); mark(); return; }
    /* الحدث للمنتقي وحده: onPick قد يفتح نافذة، ولو أكمل الحدث طريقه لأكّدتها modal.js قبل أن تُقرأ */
    if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); pick(all[active]?.dataset.key); return; }
    /* الأسهم الأفقية في الشجرة فقط وحين يكون البحث فارغاً (وإلا فهي لتحريك المؤشر في النص) */
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !q.value) {
      const o = all[active];
      if (!o?.classList.contains('is-tree')) return;
      /* RTL: السهم الأيسر يدخل (يفتح)، والأيمن يخرج (يطوي أو يصعد للأب) */
      const inward = e.key === 'ArrowLeft';
      e.preventDefault();
      const key = o.dataset.key;
      if (inward) { if (!fold(key, true) && kids.has(key)) { active++; mark(); } }
      else if (!fold(key, false)) {
        const parent = byKey.get(key)?.node.parentKey;
        const i = all.findIndex(x => x.dataset.key === parent && x.classList.contains('is-tree'));
        if (i >= 0) { active = i; mark(); }
      }
    }
  }
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('hashchange', close);

  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) return close();
    const lvb = e.target.closest('[data-lv]');
    if (lvb) {
      const pq = parseLinkQuery(q.value);
      ui.level = lvb.dataset.lv;
      if (pq.level) q.value = pq.text;   /* الشريحة تحلّ محل كلمة المستوى المكتوبة */
      active = 0; draw(); q.focus(); return;
    }
    if (e.target.closest('[data-lv-all]')) { ui.level = 'all'; active = 0; draw(); q.focus(); return; }
    const f = e.target.closest('[data-fold]');
    if (f) { e.stopPropagation(); fold(f.dataset.fold); q.focus(); return; }
    const o = e.target.closest('.lp-opt');
    if (o) pick(o.dataset.key);
  });
  list.addEventListener('pointermove', (e) => {
    const o = e.target.closest('.lp-opt');
    const i = o ? opts().indexOf(o) : -1;
    if (i >= 0 && i !== active) { active = i; mark(false); }
  });
  q.addEventListener('input', () => { active = 0; draw(); });

  if (ui.level !== 'all' && !levelCount[ui.level]) ui.level = 'all';
  draw();
  /* على الجهاز اللمسي لا تُفتح لوحة المفاتيح تلقائياً فتغطي القائمة */
  if (!matchMedia?.('(pointer: coarse)').matches) q.focus();
  else wrap.querySelector('.lp').focus?.();
  /* إن كانت الحالية في الشجرة فاجعلها النشطة */
  const curIdx = opts().findIndex(o => o.dataset.key === current && o.classList.contains('is-tree'));
  if (curIdx >= 0 && !recent.length) { active = curIdx; mark(); }
  return { close };
}

/** يحوّل مفتاح الجهة إلى حقلي الربط في المهمة */
export function linkFields(store, key) {
  const n = key && store.hierarchy.nodes.get(key);
  return n ? { link_level: n.level, link_id: n.id } : { link_level: null, link_id: null };
}

export { levelOf };
