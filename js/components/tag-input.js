/**
 * components/tag-input.js (C3 «الإضافة والتصنيف»)
 * إدخال الوسوم الحرة: رقاقات بزر إزالة، وحقل كتابة بإكمال تلقائي من الوسوم المستعملة (suggestTags).
 *  • Enter أو «،» أو «,» يضيف المكتوب؛ Backspace في حقل فارغ يزيل آخر رقاقة.
 *  • القيمة الحالية في حقل مخفي (data-name) بالفاصلة، فيقرأها openForm كسائر الحقول.
 * العقد: mountTagInput(host, { name?, value:[], stats:[], label, onChange(tags) }) → { get(), set(tags) }
 */
import { cleanTags, withTag, withoutTag, suggestTags, normTag } from '../tags-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

let seq = 0;
export function mountTagInput(host, { name = '', value = [], stats = [], label = 'الوسوم الحرة', onChange = null } = {}) {
  if (!host) return null;
  let tags = cleanTags(value);
  const id = 'tagin-' + (++seq);
  host.innerHTML = `<div class="tagin" data-tagin>
    <span class="tagin-chips" data-tagin-chips></span>
    <input type="text" id="${id}" data-tagin-in maxlength="40" autocomplete="off" placeholder="أضف وسماً…" aria-label="${attr(label)}: اكتب ثم Enter">
    ${name ? `<input type="hidden" data-name="${attr(name)}" value="">` : ''}
    <div class="tagin-sug" data-tagin-sug role="group" aria-label="وسوم مستعملة"></div>
  </div>`;
  const chips = host.querySelector('[data-tagin-chips]');
  const inp = host.querySelector('[data-tagin-in]');
  const hid = host.querySelector('input[type=hidden]');
  const sug = host.querySelector('[data-tagin-sug]');
  const draw = () => {
    chips.innerHTML = tags.map(t => `<span class="tagin-chip" data-tagin-chip="${attr(t)}">${esc(t)}<button type="button" data-tagin-x="${attr(t)}" aria-label="${attr('أزل الوسم ' + t)}">✕</button></span>`).join('');
    if (hid) hid.value = tags.join(',');
    const list = suggestTags(stats, inp.value, { exclude: tags, limit: 6 });
    sug.innerHTML = list.map(t => `<button type="button" data-tagin-sug-item="${attr(t)}">＋ ${esc(t)}</button>`).join('');
  };
  const commit = (next) => { tags = cleanTags(next); draw(); onChange?.(tags); };
  const addTyped = () => { const t = normTag(inp.value); if (!t) return false; inp.value = ''; commit(withTag(tags, t)); return true; };
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === '،') { if (inp.value.trim()) { e.preventDefault(); e.stopPropagation(); addTyped(); } }
    else if (e.key === 'Backspace' && !inp.value && tags.length) commit(tags.slice(0, -1));
  });
  inp.addEventListener('input', draw);
  /* النقر على اقتراح أو زر إزالة لا يُفقد التركيز (فلا يُضاف المكتوب جزئياً قبل الاقتراح) */
  host.addEventListener('mousedown', (e) => { if (e.target.closest('[data-tagin-sug-item], [data-tagin-x]')) e.preventDefault(); });
  inp.addEventListener('blur', (e) => { if (host.contains(e.relatedTarget)) return; if (inp.value.trim()) addTyped(); });
  host.addEventListener('click', (e) => {
    const x = e.target.closest('[data-tagin-x]');
    if (x) { commit(withoutTag(tags, x.dataset.taginX)); inp.focus(); return; }
    const s = e.target.closest('[data-tagin-sug-item]');
    if (s) { inp.value = ''; commit(withTag(tags, s.dataset.taginSugItem)); inp.focus(); }
  });
  draw();
  return { get: () => [...tags], set: (t) => { tags = cleanTags(t); draw(); } };
}
