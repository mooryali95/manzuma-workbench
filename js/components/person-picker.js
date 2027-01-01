/**
 * components/person-picker.js (خطة 2027): اختيار شخص من الموارد. تُفتح والقائمة ظاهرة، والبحث يصفّيها بالاسم أو المسمى أو الكيان.
 * وتختار غير الأشخاص بالشكل نفسه (بطاقة أو مجلس أو عمل، person-give.js) حين تُعطى find.
 * يقرؤها «من يحدّثها» و«من هو؟» (card-people.js) و«رابط لشخص» (card-links.js). البحث نفسه في cards-model.js (findPeople).
 *  - لوحة المفاتيح: ↑↓ تنقّل، Enter يختار ولا يحفظ النافذة، Esc يمسح البحث ثم يرجع.
 *  - «هل هو نفسه؟» لا يجيب عنه Enter وحده: يُنتقل إليه بالسهم أو يُضغط.
 *  - عدد البطاقات للمالك وحده: غيره لا تصله كل البطاقات، فيكون العدد خطأ.
 */
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { count } from '../card-rules.js';
import { findPeople, personRow } from '../cards-model.js';
import { isCardOwner } from '../cards-actions.js';

const cardsText = (n) => (n ? count(n, 'بطاقة واحدة', 'بطاقتان', 'بطاقات', 'بطاقة') : 'بلا بطاقة');
/* من اختير: الاسم وسطره الثاني. id لشخص في الموارد، أو name وnote لاسم جديد */
export function chosenHtml(store, id, { name = '', note = '' } = {}) {
  const r = id ? personRow(store.full, id) : null, sub = r ? r.sub : note;
  return `<p class="plk-who"><b>${esc(r ? r.name : name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</p>`;
}

/**
 * personPicker(box, store, opts) يرسم في box ويعيد { typed(), focus() }
 *   tag(id)     كلمة بدل العدد، مثل «يحدّثها الآن»
 *   off(id)     لا يُختار مرة ثانية
 *   find(النص)  بدل البحث في الموارد: [{ title, list: [{ id, name, sub }] }] · ph: نص الحقل الفارغ · none: يُقال حين لا نتيجة
 *   onPick(id) · onType(النص) · onNew(الاسم): يعرض «أضف إلى الموارد» · onBack: يعرض «رجوع»
 */
export function personPicker(box, store, { id = 'plk-q', label = 'الشخص', q = '', hint = '', tag = () => '', off = () => false, find = null, ph = 'ابحث بالاسم أو المسمى أو الكيان', none = 'لا أحد بهذا الاسم في الموارد', onPick, onType, onNew, onBack }) {
  const owner = isCardOwner(store); let at = -1;
  box.innerHTML = `<div class="ppk"><div class="ppk-top"><label for="${id}">${esc(label)}</label>${onBack ? '<button type="button" class="btn plc-link" data-k="back">رجوع</button>' : ''}</div>
    <input type="text" id="${id}" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="${id}-list" maxlength="80" autocomplete="off" placeholder="${attr(ph)}" value="${attr(q)}">
    ${hint ? `<p class="plc-soft">${esc(hint)}</p>` : ''}
    <div class="ppk-list" id="${id}-list" role="listbox" tabindex="-1" aria-label="${attr(label)}"></div>
    <p class="plc-soft" role="status" data-none></p><div data-new></div></div>`;
  const root = box.firstElementChild, input = root.querySelector('input'), list = root.querySelector('.ppk-list'), rows = () => [...list.querySelectorAll('[role="option"]:not([aria-disabled])')];
  const mark = (scroll = true) => {
    const all = rows();
    for (const [i, o] of all.entries()) o.setAttribute('aria-selected', i === at);
    if (all[at]) input.setAttribute('aria-activedescendant', all[at].id); else input.removeAttribute('aria-activedescendant');
    if (scroll) all[at]?.scrollIntoView({ block: 'nearest' });
  };
  const draw = () => {
    const text = input.value.trim(), own = find?.(text), r = own ? { similar: [] } : findPeople(store.full, text); let i = 0;
    const row = (p) => { const t = tag(p.id) || (owner && !own ? cardsText(p.n) : ''), sub = p.sub || p.why || '';
      return `<div class="ppk-o" role="option" id="${id}-o${i++}" data-k="pick" data-id="${attr(p.id)}" aria-selected="false"${off(p.id) ? ' aria-disabled="true"' : ''}><b>${esc(p.name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}${t ? `<em>${esc(t)}</em>` : ''}</div>`; };
    const group = (key, title, l) => (l.length ? `<div role="group" aria-labelledby="${id}-${key}"><p class="ppk-sec" id="${id}-${key}">${title}</p>${l.map(row).join('')}</div>` : ''), n = (l) => (owner ? ` (${l.length})` : '');
    list.innerHTML = own ? own.map((g, j) => group(`g${j}`, esc(g.title), g.list)).join('') : group('sim', 'في الموارد اسم مشابه. هل هو نفسه؟', r.similar) + group('on', `على البطاقات${n(r.cards)}`, r.cards) + group('all', `من الموارد${n(r.others)}`, r.others);
    list.hidden = !i; list.scrollTop = 0; input.setAttribute('aria-expanded', String(!!i));
    root.querySelector('[data-none]').textContent = i ? '' : text ? none : 'لا أحد في الموارد بعد';
    root.querySelector('[data-new]').innerHTML = onNew && text.length > 1 ? `<button type="button" class="btn" data-k="new">${r.similar.length ? `ليس أحدهم. أضف «${esc(text)}» شخصاً جديداً` : `＋ أضف «${esc(text)}» إلى الموارد`}</button>` : '';
    at = text && !r.similar.length && rows().length ? 0 : -1; mark(false);
  };
  root.addEventListener('input', () => { draw(); onType?.(input.value.trim()); });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]'); if (!b || b.getAttribute('aria-disabled')) return;
    e.stopPropagation();
    if (b.dataset.k === 'pick') onPick(b.dataset.id);
    if (b.dataset.k === 'new') onNew(input.value.trim());
    if (b.dataset.k === 'back') onBack();
  });
  root.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === 'Escape') { if (input.value) { stop(); input.value = ''; draw(); onType?.(''); input.focus(); } else if (onBack) { stop(); onBack(); } return; }
    if (e.target !== input && e.target !== list) return;
    const all = rows(), step = { ArrowDown: 1, ArrowUp: -1, PageDown: 5, PageUp: -5 }[e.key];
    if (step) { stop(); if (all.length) { at = Math.max(0, Math.min(all.length - 1, at + step)); mark(); } }
    if (e.key === 'Enter') { stop(); if (all[at]) onPick(all[at].dataset.id); }
  });
  draw();
  /* على الجوال لوحة المفاتيح تغطي القائمة: التركيز على القائمة، والبحث بلمسة */
  return { typed: () => input.value.trim(), focus: (force = false) => (!force && !list.hidden && globalThis.matchMedia?.('(pointer: coarse)').matches ? list : input).focus() };
}
