/**
 * components/context-bar.js (R3 «شريط السياق»)
 * تحت شريط المستوى في الصفحات المشتركة (نظرة، المحافظ، المجالس، الخطة، اليوم) وفي الوضعين، ظاهر دائماً:
 *   - رقاقة الفترة (per=): الربع الحالي افتراضياً، وزر «2027» بنقرة واحدة، والأرباع والشهر ودورات المجالس (إن وُجدت).
 *   - رقاقات الوسوم: نوع المحفظة، المجلس، الحالة، نوع العمل — بمكوّن الفلترة الواحد filter-panel.
 *   - ✕ يمسح السياق كله، وسطر ملخص «الربع الرابع 2026 · نمو · متأخر».
 * القراءة مسموحة في «القيادة»، فالشريط فلتر قراءة لا كتابة فيه.
 * على 390px يمرّ الشريط أفقياً داخل نفسه وحده، لا الصفحة.
 * العقد: renderContextBar(host, { show, full, ctx, onChange(nextCtx) })، وbindContextTags(onTag) لشارات البطاقات [data-cx-tag="k:growth"].
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { renderFilterPanel } from './filter-panel.js';
import { TAGS, TAG_KEYS, periodOptions, ctxRange, ctxSummary, tagCount } from '../context-model.js';
import { currentPer } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const S = (v) => (v == null ? '' : String(v));

function councilOptions(full) {
  return (full?.councils || []).filter(c => c && !c.deleted_at && !c.archived_at && !c._virtual)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map(c => ({ id: S(c.id), name: nm(c.name_ar || c.name || S(c.id)) }));
}

/* P1a: صفحات الحكم بلا شريط: شارة الفترة والوسوم التي حُسبت بها أرقام الصفحة، و✕ يعيدها إلى الربع الحالي بلا وسوم */
const chipHtml = (ctx, full, now) => `<p class="cx-sum" data-cx-chip data-per="${attr(ctxRange(ctx, full, now).key)}" role="note">🗓 أرقام الصفحة لفترة: <span data-cx-summary>${esc(ctxSummary(ctx, full, now))}</span>${
  tagCount(ctx) + (ctx.per ? 1 : 0) ? ' <button type="button" class="cx-clear" data-cx-clear aria-label="مسح السياق كله والعودة إلى الربع الحالي">✕</button>' : ''}</p>`;
/* مجلس الصفحة (f_c، أو صفحة المجلس نفسها) وxc (وسم المجلس) يتقاطعان؛ إن لم يلتقيا يُنبَّه صراحة بدل نتيجة فارغة صامتة */
const clashHtml = (ctx, pageCouncils) => { const xc = ctx.tags?.c || [];
  return xc.length && pageCouncils.length && !xc.some(id => pageCouncils.includes(String(id)))
    ? '<p class="cx-note" data-cx-clash role="status">وسم المجلس لا يلتقي بمجلس الصفحة، فالنتيجة فارغة. <button type="button" class="fp-link" data-cx-clash-fix>أسقط وسم المجلس</button></p>' : ''; };
const dropCouncilTag = (ctx) => ({ ...ctx, tags: { ...ctx.tags, c: [] } });
export function renderContextBar(host, { show = false, chip = false, full = {}, ctx = { per: '', tags: {} }, onChange, pageCouncils = [] } = {}) {
  if (!host) return;
  host.hidden = !show && !chip;
  if (!show && chip) {
    host.innerHTML = chipHtml(ctx, full, Date.now()) + clashHtml(ctx, pageCouncils);
    host.querySelector('[data-cx-clash-fix]')?.addEventListener('click', () => onChange?.(dropCouncilTag(ctx)));
    host.querySelector('[data-cx-clear]')?.addEventListener('click', () => onChange?.({ per: '', tags: {} }));
    return;
  }
  if (!show) { host.replaceChildren(); return; }
  const now = Date.now();
  const range = ctxRange(ctx, full, now);
  const per = range.key;
  const opts = periodOptions(full, now);
  const isY = per === 'y2027';
  const n = tagCount(ctx) + (ctx.per ? 1 : 0);
  host.innerHTML = `<div class="cx" data-cx data-per="${attr(per)}" role="region" aria-label="شريط السياق">
    <div class="cx-scroll" data-cx-scroll>
      <label class="cx-per">
        <span class="sr-only">الفترة</span>
        <span aria-hidden="true">🗓</span>
        <select class="cx-per-sel" data-cx-per aria-label="الفترة">
          ${opts.map(o => `<option value="${attr(o.id)}"${o.id === per ? ' selected' : ''}>${esc(o.label)}${o.id === currentPer(now) ? ' (الحالي)' : ''}</option>`).join('')}
        </select>
      </label>
      <button type="button" class="cx-chip${isY ? ' on' : ''}" data-cx-y2027 aria-pressed="${isY}">2027</button>
      <div class="cx-tags" data-cx-tags></div>
      ${n ? '<button type="button" class="cx-clear" data-cx-clear aria-label="مسح السياق كله والعودة إلى الربع الحالي">✕</button>' : ''}
    </div>
    <p class="cx-sum" data-cx-summary aria-live="polite">${esc(ctxSummary(ctx, full, now))}</p>
    ${clashHtml(ctx, pageCouncils)}
  </div>`;

  const fire = (next) => onChange?.(next);
  host.querySelector('[data-cx-per]').addEventListener('change', (e) => {
    const v = e.target.value;
    fire({ ...ctx, per: v === currentPer(now) ? '' : v });
  });
  host.querySelector('[data-cx-y2027]').addEventListener('click', () => fire({ ...ctx, per: isY ? '' : 'y2027' }));
  host.querySelector('[data-cx-clash-fix]')?.addEventListener('click', () => fire(dropCouncilTag(ctx)));
  host.querySelector('[data-cx-clear]')?.addEventListener('click', () => fire({ per: '', tags: {} }));

  /* الوسوم بمكوّن الفلترة الواحد (مجموعات اختيار متعدد، تصير ورقة سفلية على الجوال) */
  const groups = TAG_KEYS.map(k => ({
    key: k, label: TAGS[k].label,
    options: (k === 'c' ? councilOptions(full) : TAGS[k].options).map(o => ({ value: o.id, label: o.name }))
  })).filter(g => g.options.length);
  const state = { q: '', sets: Object.fromEntries(TAG_KEYS.map(k => [k, [...(ctx.tags?.[k] || [])]]).filter(([, v]) => v.length)), flags: {} };
  renderFilterPanel(host.querySelector('[data-cx-tags]'), {
    id: 'context', state, groups, flags: [], search: null,
    onChange: (st) => fire({ ...ctx, tags: Object.fromEntries(TAG_KEYS.map(k => [k, [...(st.sets?.[k] || [])]])) })
  });
}

/* شارات البطاقات (نوع المحفظة، المجلس، الحالة، النوع) أزرار تضبط الرقاقة المطابقة */
export function cxTagHtml(key, value, label, extraClass = '') {
  if (!value || !TAGS[key]) return '';
  return `<button type="button" class="cx-tagb${extraClass ? ' ' + attr(extraClass) : ''}" data-cx-tag="${attr(key + ':' + value)}" aria-label="${attr(`صفِّ بـ${TAGS[key].label}: ${nm(label)}`)}">${esc(nm(label))}</button>`;
}
let tagHandler = null;
export function bindContextTags(onTag) {
  const first = !tagHandler;
  tagHandler = onTag;
  if (!first) return;
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-cx-tag]');
    if (!b || !tagHandler) return;
    e.preventDefault(); e.stopPropagation();
    const [k, ...rest] = S(b.dataset.cxTag).split(':');
    tagHandler(k, rest.join(':'));
  }, true);
}
