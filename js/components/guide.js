/**
 * components/guide.js  (v6.23)
 * «دليل سريع»: صفحة واحدة للعضو بحسب دوره، تشرح المهام الخمس الأساسية.
 * يُفتح من قائمة الأدوات، ونسخته المكتوبة في docs/MEMBER_GUIDE.md.
 */

import { guideFor } from '../guide-model.js';
import { escapeText as esc } from '../utils.js';

const ID = 'guide';

export function openGuide(auth) {
  const g = guideFor(auth?.role || null);
  const m = mount();
  m.querySelector('.gd-body').innerHTML = `
    <p class="gd-lead">${esc(g.lead)}</p>
    <ol class="gd-steps">${g.steps.map(s => `
      <li class="gd-step">
        <span class="gd-ico" aria-hidden="true">${s.icon}</span>
        <span class="gd-main"><b>${esc(s.title)}</b><span>${esc(s.how)}</span></span>
        ${s.href ? `<a class="btn ghost gd-go" href="${s.href}" data-close>افتح</a>` : ''}
      </li>`).join('')}</ol>
    <p class="gd-note">${esc(g.note)}</p>`;
  m.querySelectorAll('.gd-go').forEach(a => a.addEventListener('click', close));
  open(m);
  m.querySelector('[data-x]')?.focus();
}

/* ─── الإطار ─── */
function mount() {
  let m = document.getElementById(ID + '-modal');
  if (m) return m;
  const bd = document.createElement('div');
  bd.className = 'backdrop'; bd.id = ID + '-backdrop';
  bd.addEventListener('click', close);
  document.body.appendChild(bd);
  m = document.createElement('div');
  m.className = 'modal gd-modal'; m.id = ID + '-modal';
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'gd-title');
  m.innerHTML = `
    <div class="modal-head"><h3 id="gd-title">📘 دليل سريع</h3>
      <button class="btn ghost" data-x aria-label="إغلاق">✕</button></div>
    <div class="modal-body gd-body"></div>`;
  document.body.appendChild(m);
  m.querySelector('[data-x]').addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && m.dataset.open === 'true') close(); });
  return m;
}
function open(m) { m.dataset.open = 'true'; document.getElementById(ID + '-backdrop').dataset.open = 'true'; }
function close() {
  const m = document.getElementById(ID + '-modal'); if (m) m.dataset.open = 'false';
  const bd = document.getElementById(ID + '-backdrop'); if (bd) bd.dataset.open = 'false';
}
