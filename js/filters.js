/**
 * filters.js  (v6.13)
 * فلترة موحّدة للشجرة والمدار والمصفوفة.
 *   داخل الفلتر الواحد: «أو» (منظومة أو رواد)
 *   بين الفلاتر:        «و»  (من هذين المجلسين، ويحمل هذا البراند)
 * الفلتر يُحفظ في الرابط فيُشارَك: f_c, f_pf, f_b, f_e, f_k, f_s, q
 */

import { pathOf, todayISO } from './tasks-model.js';
import { normalizeAr } from './tasks-match.js';
import { escapeText as esc, escapeAttr as attr } from './utils.js';

export const FIELDS = {
  c:  { param: 'f_c',  label: 'المجلس' },
  pf: { param: 'f_pf', label: 'المحفظة' },
  b:  { param: 'f_b',  label: 'البراند' },
  e:  { param: 'f_e',  label: 'الجهة' },
  k:  { param: 'f_k',  label: 'النوع' },
  s:  { param: 'f_s',  label: 'الحالة' }
};
const KINDS = [{ id: 'product', name: 'منتج' }, { id: 'initiative', name: 'مبادرة' }, { id: 'project', name: 'مشروع' }];
const STATUSES = [{ id: 'late', name: 'متأخر' }, { id: 'plan', name: 'بخطة' }, { id: 'noplan', name: 'بلا خطة' }];

export function parseFilters(params = {}) {
  const f = { q: String(params.q || '').trim() };
  for (const [k, d] of Object.entries(FIELDS)) f[k] = params[d.param] ? String(params[d.param]).split(',').filter(Boolean) : [];
  return f;
}
export function serializeFilters(f) {
  const out = {};
  for (const [k, d] of Object.entries(FIELDS)) if (f[k]?.length) out[d.param] = f[k].join(',');
  if (f.q) out.q = f.q;
  return out;
}
export const activeCount = (f) => Object.keys(FIELDS).reduce((a, k) => a + (f[k]?.length ? 1 : 0), 0) + (f.q ? 1 : 0);

/* حالة العنصر: متأخر (مرحلة متأخرة أو مهمة حرجة متأخرة في خطته)، بخطة، بلا خطة */
export function itemStatus(store, raw, today = todayISO()) {
  const sig = raw.planner_project_id ? store.planSignals?.get(String(raw.planner_project_id)) : null;
  const phases = store.idx?.phases?.get(String(raw.id)) || (store.full?.project_phases || []).filter(p => String(p.item_id) === String(raw.id));
  const lateP = phases.some(p => p.status !== 'completed' && p.end_date && p.end_date < today);
  if (lateP || (sig && sig.criticalLate > 0)) return 'late';
  return raw.planner_project_id ? 'plan' : 'noplan';
}

/* هل العقدة (عنصر) تطابق الفلتر؟ */
export function matchItem(store, H, node, f, today) {
  const chain = pathOf(H.nodes, node.key);
  if (f.c.length && !chain.some(n => n.level === 'council' && f.c.includes(String(n.id)))) return false;
  if (f.pf.length && !chain.some(n => n.level === 'portfolio' && f.pf.includes(String(n.id)))) return false;
  if (f.b.length && !chain.some(n => n.brandId && f.b.includes(String(n.brandId)))) return false;
  if (f.e.length && !chain.some(n => n.entityId && f.e.includes(String(n.entityId)))) return false;
  if (f.k.length && !f.k.includes(node.kind)) return false;
  if (f.s.length && !f.s.includes(itemStatus(store, node.raw, today))) return false;
  if (f.q) {
    const q = normalizeAr(f.q);
    if (!chain.some(n => normalizeAr(n.name).includes(q))) return false;
  }
  return true;
}

/* مطابقة صف خام بلا هرم (للمدار) عبر مفتاح العنصر */
export function rawMatcher(store, f) {
  if (!activeCount(f)) return null;
  const H = store.hierarchy;
  const today = todayISO();
  const cache = new Map();
  return (raw) => {
    const id = String(raw.id);
    if (!cache.has(id)) { const n = H.nodes.get('item:' + id); cache.set(id, n ? matchItem(store, H, n, f, today) : false); }
    return cache.get(id);
  };
}

/* خيارات كل فلتر من البيانات الفعلية (مع احترام المجالس المختارة للمحافظ) */
export function filterOptions(store, f) {
  const H = store.hierarchy;
  const councils = H.list.filter(n => n.level === 'council').map(n => ({ id: n.id, name: n.name }));
  const pfs = H.list.filter(n => n.level === 'portfolio')
    .filter(n => !f.c.length || f.c.includes(String(pathOf(H.nodes, n.key).find(x => x.level === 'council')?.id)))
    .map(n => ({ id: n.id, name: n.name, hint: pathOf(H.nodes, n.key).find(x => x.level === 'council')?.name }));
  const brands = (store.brandsEnabled ? store.brands : []).map(b => ({ id: b.id, name: b.name }));
  const used = new Set(H.list.filter(n => n.entityId).map(n => String(n.entityId)));
  const ents = (store.full?.entities || []).filter(e => used.has(String(e.id)))
    .map(e => ({ id: e.id, name: e.name_ar })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
  return { c: councils, pf: pfs, b: brands, e: ents, k: KINDS, s: STATUSES };
}

/* ─── شريط الفلترة ─────────────────────────────────────────────── */
export function filterBarHtml(store, f, { fields = ['c', 'pf', 'b', 'e', 'k', 's'], count = null, total = null, search = true } = {}) {
  const opts = filterOptions(store, f);
  const nameOf = (k, id) => opts[k].find(o => String(o.id) === String(id))?.name || id;
  const chips = fields.flatMap(k => f[k].map(id => `
    <button class="fb-chip" data-rm="${k}:${attr(id)}" aria-label="إزالة ${attr(nameOf(k, id))}">
      <small>${FIELDS[k].label}</small>${esc(nameOf(k, id))}<span aria-hidden="true">✕</span></button>`)).join('');
  return `
  <div class="fb" role="search" aria-label="فلترة">
    <div class="fb-row">
      ${fields.filter(k => opts[k].length).map(k => `
        <div class="fb-dd" data-dd="${k}">
          <button class="fb-btn${f[k].length ? ' on' : ''}" data-open="${k}" aria-haspopup="true" aria-expanded="false">
            ${FIELDS[k].label}${f[k].length ? ` <b>${f[k].length}</b>` : ''} <span aria-hidden="true">▾</span></button>
          <div class="fb-pop" hidden>
            ${opts[k].length > 7 ? `<input type="search" class="fb-search" placeholder="ابحث…" aria-label="بحث في ${FIELDS[k].label}">` : ''}
            <ul>${opts[k].map(o => `
              <li><label><input type="checkbox" value="${attr(o.id)}" ${f[k].includes(String(o.id)) ? 'checked' : ''}>
                <span>${esc(o.name)}</span>${o.hint ? `<small>${esc(o.hint)}</small>` : ''}</label></li>`).join('')}</ul>
            <footer><button class="btn sm" data-clear="${k}">مسح</button><button class="btn sm primary" data-apply="${k}">تطبيق</button></footer>
          </div>
        </div>`).join('')}
      ${search ? `<label class="fb-q"><span aria-hidden="true">🔍</span>
        <input type="search" id="fb-q" value="${attr(f.q)}" placeholder="بحث بالاسم…" aria-label="بحث بالاسم"></label>` : ''}
      ${activeCount(f) ? '<button class="fb-reset" id="fb-reset">✕ مسح الكل</button>' : ''}
      ${count != null ? `<span class="fb-count tnum">${total == null || count === total ? `${count} عنصراً` : `${count} من ${total}`}</span>` : ''}
    </div>
    ${chips ? `<div class="fb-chips">${chips}</div>` : ''}
  </div>`;
}

/* يربط الشريط: onChange(newFilters) */
export function bindFilterBar(root, f, onChange) {
  const bar = root.querySelector('.fb');
  if (!bar) return;
  const closeAll = () => bar.querySelectorAll('.fb-pop').forEach(p => { p.hidden = true; p.previousElementSibling?.setAttribute('aria-expanded', 'false'); });
  bar.querySelectorAll('[data-open]').forEach(btn => btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const pop = btn.nextElementSibling;
    const wasOpen = !pop.hidden;
    closeAll();
    if (!wasOpen) { pop.hidden = false; btn.setAttribute('aria-expanded', 'true'); pop.querySelector('.fb-search, input')?.focus(); }
  }));
  bar.querySelectorAll('.fb-pop').forEach(pop => {
    pop.addEventListener('click', (e) => e.stopPropagation());
    pop.querySelector('.fb-search')?.addEventListener('input', (e) => {
      const q = normalizeAr(e.target.value);
      pop.querySelectorAll('li').forEach(li => { li.hidden = q && !normalizeAr(li.textContent).includes(q); });
    });
  });
  const apply = (k, vals) => onChange({ ...f, [k]: vals, ...(k === 'c' ? { pf: [] } : {}) });
  bar.querySelectorAll('[data-apply]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.apply;
    apply(k, [...b.closest('.fb-pop').querySelectorAll('input[type=checkbox]:checked')].map(x => x.value));
  }));
  bar.querySelectorAll('[data-clear]').forEach(b => b.addEventListener('click', () => apply(b.dataset.clear, [])));
  bar.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => {
    const [k, id] = b.dataset.rm.split(/:(.*)/s);
    onChange({ ...f, [k]: f[k].filter(x => x !== id) });
  }));
  bar.querySelector('#fb-reset')?.addEventListener('click', () => onChange(parseFilters({})));
  const q = bar.querySelector('#fb-q');
  let t;
  const fire = () => { pendingFocus = q.selectionStart; onChange({ ...f, q: q.value.trim() }); };
  q?.addEventListener('input', () => { clearTimeout(t); t = setTimeout(fire, 350); });
  q?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(t); fire(); } });
  if (!window._fbDocBound) {
    window._fbDocBound = true;
    document.addEventListener('click', () => document.querySelectorAll('.fb-pop').forEach(p => p.hidden = true));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelectorAll('.fb-pop').forEach(p => p.hidden = true); });
  }
}

/* يعيد التركيز لحقل البحث بعد إعادة الرسم (حتى لا تنقطع الكتابة) */
let pendingFocus = null;
export function restoreSearchFocus(root) {
  if (pendingFocus == null) return;
  const q = root.querySelector('#fb-q');
  if (q) { q.focus(); try { q.setSelectionRange(pendingFocus, pendingFocus); } catch {} }
  pendingFocus = null;
}
