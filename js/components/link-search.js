/**
 * components/link-search.js (C3 «＋ ربط» أوضح في صفحة العمل)
 * حوار واحد: بحث بالاسم في الأعمال والمجالس والمحافظ (linkCandidates)، ثم زر الدور:
 * يخدم · يؤسس لـ · يشارك في · يعتمد على. الرابط بـaddLink نفسه (التحقق والسجل و«تراجع»)،
 * ويظهر في الطرفين فوراً (سطر الموطن هنا، و«↩ مرتبط به» في صفحة العمل الهدف، وقسم «🔗 مرتبطة» في المحفظة).
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { linkCandidates, LINK_ROLES, linkProblem } from '../links-model.js';
import { addLink } from '../links-actions.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { guardEdit } from './edit-guard.js';

const ROLE_ORDER = ['serves', 'founds', 'shares', 'depends'];

export function openLinkSearch(store, item, { after } = {}) {
  const full = store.full || {};
  const gov = !!full.features?.governance;
  const st = { q: '', pick: null };
  const back = document.createElement('div'); back.className = 'backdrop'; back.dataset.open = 'true';
  const m = document.createElement('div');
  m.className = 'modal ls-modal'; m.dataset.open = 'true'; m.dataset.linkSearch = '';
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'ls-title');
  const prevFocus = document.activeElement;
  const close = () => { back.remove(); m.remove(); document.removeEventListener('keydown', onKey); if (prevFocus?.isConnected) prevFocus.focus?.(); };
  const onKey = (e) => {
    if (m !== [...document.querySelectorAll('.modal[data-open="true"]')].pop()) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const fs = [...m.querySelectorAll('button:not([disabled]), input')];
    if (!fs.length) return;
    const first = fs[0], last = fs[fs.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (document.activeElement === last || !m.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener('keydown', onKey);
  back.addEventListener('click', close);
  m.innerHTML = `<div class="modal-head"><h3 id="ls-title">＋ ربط «${esc(nm(item.name || ''))}»</h3><button class="btn sm ghost" type="button" data-ls-x aria-label="إغلاق">✕</button></div>
    <div class="modal-body">
      <div class="field"><label for="ls-q">ابحث بالاسم: عمل أو مجلس أو محفظة</label><input id="ls-q" type="search" autocomplete="off" data-ls-q placeholder="اكتب جزءاً من الاسم…"></div>
      <ul class="ls-list" data-ls-list role="listbox" aria-label="النتائج"></ul>
      <p class="it-muted" data-ls-picked aria-live="polite">اختر الهدف ثم الدور.</p>
      <div class="ls-roles" role="group" aria-label="الدور">${ROLE_ORDER.map(r => `<button type="button" class="btn" data-ls-role="${r}" disabled>${LINK_ROLES[r].icon} ${esc(LINK_ROLES[r].ar)}</button>`).join('')}</div>
      ${gov ? '<div class="field"><label for="ls-until">ينتهي الارتباط مع بداية هذا اليوم (اختياري)</label><input id="ls-until" type="date" data-ls-until></div>' : ''}
      <p class="it-muted">الموطن لا يتغير؛ يظهر العمل في المكان المرتبط بشارة 🔗، والمالية تبقى في موطنه.</p>
    </div>`;
  document.body.append(back, m);
  guardEdit(m, { close: () => close() });
  const list = m.querySelector('[data-ls-list]');
  const picked = m.querySelector('[data-ls-picked]');
  const draw = () => {
    const rows = linkCandidates(full, st.q, { item, limit: 25 });
    list.innerHTML = rows.length ? rows.map(r => `<li><button type="button" class="ls-opt${st.pick?.key === r.key ? ' on' : ''}" role="option" aria-selected="${st.pick?.key === r.key}" data-ls-key="${attr(r.key)}">
      <span aria-hidden="true">${r.icon}</span> <b>${esc(nm(r.name))}</b> <small>${esc(r.sub)}</small></button></li>`).join('')
      : '<li class="it-muted" data-ls-empty>لا نتائج.</li>';
    list._rows = rows;
  };
  const syncRoles = () => {
    m.querySelectorAll('[data-ls-role]').forEach(b => {
      const why = st.pick ? linkProblem(full, item, st.pick.kind, st.pick.id, b.dataset.lsRole) : 'اختر الهدف';
      b.disabled = !!why; b.title = why || '';
    });
    picked.textContent = st.pick ? `الهدف: ${st.pick.icon} ${st.pick.name} — اختر الدور` : 'اختر الهدف ثم الدور.';
  };
  m.querySelectorAll('[data-ls-x]').forEach(b => b.addEventListener('click', close));
  m.querySelector('[data-ls-q]').addEventListener('input', (e) => { st.q = e.target.value; draw(); });
  list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ls-key]');
    if (!b) return;
    st.pick = (list._rows || []).find(r => r.key === b.dataset.lsKey) || null;
    draw(); syncRoles();
  });
  m.querySelectorAll('[data-ls-role]').forEach(b => b.addEventListener('click', async () => {
    if (!st.pick) return;
    const until = m.querySelector('[data-ls-until]')?.value || null;
    const row = await addLink(store, item, st.pick.kind, st.pick.id, b.dataset.lsRole, { after, valid_until: until });
    if (row) close();
  }));
  draw(); syncRoles();
  m.querySelector('[data-ls-q]').focus();
}
