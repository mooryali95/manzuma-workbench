/**
 * components/governance-ui.js (سير الحوكمة)
 *  - renderAuditTab: «السجل» في مركز الإدارة (للمالك) فوق wb_audit: فلترة بالجدول والفعل والفاعل والمدى والنص، وتصدير CSV.
 *    استثناء موثّق في CLAUDE.md: مركز الإدارة قائمة صيانة، فالفلترة محلية للتبويب لا عبر filter-panel.
 *  - renderAgendaPanel: جدول أعمال الاجتماع ومحضره من القرارات المنتظرة لكل مجلس (قابل للطباعة).
 *  - notifyDecisionChanges: إشعار «أُبطل القرار / صُحّح القرار» منذ آخر اطلاع (علامة محلية لهذا الجهاز).
 * المنطق كله في governance-model.js (مختبر).
 */
import { filterAudit, normalizeAudit, auditSummary, auditCsv, agendaFor, agendaText, decisionNotices,
  AUDIT_ACTIONS, AUDIT_ACTION_LABEL, AUDIT_TABLE_LABEL, AUDIT_PAGE } from '../governance-model.js';
import { dualDate, riyadhToday } from '../dates.js';
import { count } from '../ar.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { toastInfo, toastError, toast } from './toast.js';

const sid = (x) => String(x ?? '');
const when = (iso) => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? `${dualDate(d)} · ${String(iso).slice(11, 16)}` : '—'; };

/* ─── «السجل» ─── */
const fState = { table: '', action: '', actor: '', from: '', to: '', q: '' };

export async function renderAuditTab(host, store) {
  if (!host) return;
  host.innerHTML = '<section class="adm-sec gv-audit"><p class="gv-muted">جارٍ تحميل السجل…</p></section>';
  let raw = [];
  const load = async () => {
    try {
      raw = typeof store.adapter?.listAudit === 'function'
        ? await store.adapter.listAudit({ table: fState.table, action: fState.action, from: fState.from, to: fState.to, limit: AUDIT_PAGE })
        : (store.state?.audit_log || []);
    } catch (e) { raw = []; toastError('تعذّر تحميل السجل: ' + (e?.message || e)); }
  };
  await load();
  const draw = () => {
    const rows = filterAudit(raw.map(normalizeAudit), fState);
    const sum = auditSummary(rows);
    const opt = (v, l, cur) => `<option value="${attr(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`;
    host.innerHTML = `
    <section class="adm-sec gv-audit">
      <h3 class="adm-h">📜 السجل <small class="gv-muted">(Audit log)</small></h3>
      <form class="gv-filters" role="search" aria-label="فلترة السجل">
        <label>الجدول<select name="table">${opt('', 'الكل', fState.table)}${Object.entries(AUDIT_TABLE_LABEL).map(([k, l]) => opt(k, l, fState.table)).join('')}</select></label>
        <label>الفعل<select name="action">${opt('', 'الكل', fState.action)}${AUDIT_ACTIONS.map(a => opt(a, AUDIT_ACTION_LABEL[a], fState.action)).join('')}</select></label>
        <label>الفاعل<input name="actor" type="search" value="${attr(fState.actor)}" placeholder="بريد أو معرّف"></label>
        <label>من<input name="from" type="date" value="${attr(fState.from)}"></label>
        <label>إلى<input name="to" type="date" value="${attr(fState.to)}"></label>
        <label class="gv-q">بحث<input name="q" type="search" value="${attr(fState.q)}" placeholder="اسم أو معرّف أو حقل"></label>
        <div class="gv-acts">
          <button type="button" class="btn sm" data-gv="reset">مسح</button>
          <button type="button" class="btn primary sm" data-gv="csv"${rows.length ? '' : ' disabled'}>⇩ تصدير (CSV)</button>
        </div>
      </form>
      <p class="gv-sum tnum" aria-live="polite">${count(sum.total, 'record')} · ${AUDIT_ACTION_LABEL.INSERT} ${sum.INSERT} · ${AUDIT_ACTION_LABEL.UPDATE} ${sum.UPDATE} · ${AUDIT_ACTION_LABEL.DELETE} ${sum.DELETE}${raw.length >= AUDIT_PAGE ? ` · أحدث ${AUDIT_PAGE} فقط؛ ضيّق المدى للأقدم` : ''}</p>
      ${rows.length ? `<div class="gv-table-wrap"><table class="gv-table">
        <thead><tr><th>الوقت</th><th>الفاعل</th><th>الجدول</th><th>الفعل</th><th>العنصر</th><th>الحقول</th></tr></thead>
        <tbody>${rows.slice(0, 300).map(r => `<tr class="gv-a-${r.action.toLowerCase()}">
          <td class="tnum">${esc(when(r.at))}</td><td class="gv-actor">${esc(r.actor || '—')}</td>
          <td>${esc(AUDIT_TABLE_LABEL[r.table] || r.table || '—')}</td>
          <td><span class="gv-act">${esc(AUDIT_ACTION_LABEL[r.action])}</span></td>
          <td>${esc(r.name || r.rowId || '—')}</td><td class="gv-changed">${esc(r.changed.join('، '))}</td></tr>`).join('')}</tbody>
      </table></div>` : '<p class="gv-empty">لا صفوف تطابق الفلترة.</p>'}
    </section>`;
    const form = host.querySelector('.gv-filters');
    const serverKeys = new Set(['table', 'action', 'from', 'to']);
    form.addEventListener('change', async (e) => {
      const el = e.target; if (!el?.name) return;
      fState[el.name] = el.value;
      if (serverKeys.has(el.name)) await load();
      draw();
    });
    form.addEventListener('input', (e) => {
      const el = e.target; if (el?.name !== 'q' && el?.name !== 'actor') return;
      fState[el.name] = el.value;
      clearTimeout(form._t); form._t = setTimeout(() => { draw(); host.querySelector(`[name="${el.name}"]`)?.focus(); }, 250);
    });
    form.addEventListener('submit', (e) => e.preventDefault());
    host.querySelector('[data-gv="reset"]').addEventListener('click', async () => { Object.keys(fState).forEach(k => { fState[k] = ''; }); await load(); draw(); });
    host.querySelector('[data-gv="csv"]').addEventListener('click', () => download(`manzuma-audit-${riyadhToday()}.csv`, auditCsv(rows), 'text/csv;charset=utf-8'));
  };
  draw();
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ─── جدول الأعمال والمحضر ─── */
export function renderAgendaPanel(host, store, councilId = '') {
  if (!host) return;
  const full = store.full || store.state || {};
  const councils = (store.allCouncils || store.councils || full.councils || []).filter(c => !c.deleted_at && c.is_active !== false);
  let cid = sid(councilId || '');
  const draw = () => {
    const a = agendaFor(full, cid);
    const council = councils.find(c => sid(c.id) === cid);
    const title = council ? `مجلس «${council.name_ar || council.name}»` : 'كل المجالس';
    host.innerHTML = `
      <h3 class="adm-h">🗒 جدول الأعمال والمحضر <small class="gv-muted">(Agenda)</small></h3>
      <div class="gv-agenda-bar">
        <label>المجلس<select class="gv-council">
          <option value="">كل المجالس</option>
          ${councils.map(c => `<option value="${attr(c.id)}"${sid(c.id) === cid ? ' selected' : ''}>${esc(c.name_ar || c.name)}</option>`).join('')}
        </select></label>
        <button type="button" class="btn sm" data-ag="copy">نسخ النص</button>
        <button type="button" class="btn primary sm" data-ag="print"${a.pending.length || a.followUp.length ? '' : ' disabled'}>🖨 طباعة</button>
      </div>
      <article class="gv-agenda" aria-label="جدول أعمال ${attr(title)}">
        <header><b>جدول أعمال ${esc(title)}</b><span class="gv-muted">${esc(dualDate(new Date()))}</span></header>
        <h4>أولاً: قرارات مطلوبة (${a.pending.length})</h4>
        ${a.pending.length ? `<ol>${a.pending.map(p => `<li><a href="#item?id=${encodeURIComponent(p.id)}">${esc(p.name)}</a>: ${esc(p.question)}<div class="gv-line">القرار:</div></li>`).join('')}</ol>` : '<p class="gv-empty">لا قرارات منتظرة.</p>'}
        <h4>ثانياً: متابعة التكليفات (${a.followUp.length})</h4>
        ${a.followUp.length ? `<ol>${a.followUp.map(d => `<li>${d.itemName ? esc(d.itemName) + ': ' : ''}${esc(d.action)}${d.action_owner ? ` <small>(${esc(d.action_owner)})</small>` : ''} <span class="gv-due gv-${d.state}">${esc(d.action_due || 'بلا موعد')}</span></li>`).join('')}</ol>` : '<p class="gv-empty">لا تكليفات مفتوحة.</p>'}
      </article>`;
    host.querySelector('.gv-council').addEventListener('change', (e) => { cid = e.target.value; draw(); });
    const text = () => agendaText({ title, date: dualDate(new Date()), pending: a.pending, followUp: a.followUp });
    host.querySelector('[data-ag="copy"]').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(text()); toastInfo('نُسخ جدول الأعمال'); } catch { toastError('تعذّر النسخ'); }
    });
    host.querySelector('[data-ag="print"]').addEventListener('click', () => {
      document.body.classList.add('gv-printing');
      const done = () => { document.body.classList.remove('gv-printing'); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      window.print();
      setTimeout(done, 1500);
    });
  };
  draw();
}

/* ─── إشعارات الإبطال والتصحيح ─── */
const SEEN = 'manzuma.decisionNoticesSeen';
export function notifyDecisionChanges(store) {
  const ds = store?.decisions || store?.full?.decisions;
  if (!Array.isArray(ds) || !ds.length) return [];
  let since = null;
  try { since = localStorage.getItem(SEEN); } catch {}
  const now = new Date().toISOString();
  if (!since) { try { localStorage.setItem(SEEN, now); } catch {} return []; }   /* أول مرة: لا إغراق بالقديم */
  const list = decisionNotices(ds, since, store.auth?.user?.email || '');
  if (list.length) {
    const head = list[0].text + (list.length > 1 ? ` (+${list.length - 1})` : '');
    toast(head, 'info', 7000, { key: 'decision-notices' });
  }
  try { localStorage.setItem(SEEN, now); } catch {}
  return list;
}
