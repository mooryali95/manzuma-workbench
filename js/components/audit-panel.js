/* v6.77: محتوى نافذة «سجل التغييرات» بتبويبين:
 *  ١) «السجل الموثوق» — wb_audit من الخادم (يكتبه مشغّل القاعدة، لا تزوّره الواجهة)، بمرشّحات وصفحات.
 *  ٢) «ملخصات الواجهة» — wb_audit_log (نصوص تكتبها الواجهة؛ للاطلاع لا للإثبات).
 * المنطق النقي في js/audit-model.js. */
import { AUDIT_TABLES, AUDIT_PAGE, ACTION_LABEL, PERMISSION_TABLES, auditQuery, pageInfo, labeledDiff, tableLabel, actorLabel, auditCsv } from '../audit-model.js';
import { renderAuditList } from '../views/portfolios.js';
import { dateTime, riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { friendlyError, toastInfo } from './toast.js';
import { softFail } from '../soft-fail.js';

export function renderAuditPanel(root, { adapter, localLog = [], isOwner = true }) {
  /* القاعدة تفرض «المالك فقط»؛ نخفيه هنا أيضاً كي لا يرى غير المالك خطأً بدل ملخصاته */
  const server = isOwner && typeof adapter?.listServerAudit === 'function';
  const st = { tab: server ? 'server' : 'ui', f: {}, page: 0, users: null, seq: 0, rows: [] };

  root.innerHTML = `
    <div class="aud-tabs" role="tablist">
      <button type="button" role="tab" class="aud-tab" data-tab="server">🔒 السجل الموثوق (الخادم)</button>
      <button type="button" role="tab" class="aud-tab" data-tab="ui">📝 ملخصات الواجهة</button>
    </div>
    <div class="aud-pane" data-pane="server">
      <p class="aud-note">المصدر المعتمد: يكتبه مشغّل قاعدة البيانات عند كل تغيير، ولا تستطيع الواجهة تعديله. الرموز والأسرار محجوبة.</p>
      <form class="aud-filters" autocomplete="off">
        <label>الجدول<select name="table"><option value="">الكل</option>
          ${AUDIT_TABLES.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></label>
        <label>المستخدم<select name="actor"><option value="">الكل</option></select></label>
        <label>من<input type="date" name="from"></label>
        <label>إلى<input type="date" name="to"></label>
      </form>
      <div class="aud-list" aria-live="polite"></div>
      <div class="aud-pager">
        <button type="button" class="btn" data-pg="-1">→ الأحدث</button>
        <span class="aud-pinfo"></span>
        <button type="button" class="btn" data-pg="1">الأقدم ←</button>
      </div>
      <div class="aud-export"><button type="button" class="btn" data-aud-csv disabled title="يصدّر ما يظهر في هذه الصفحة بالمرشّحات الحالية، والقيم المحجوبة تبقى محجوبة">⬇ تصدير ما يظهر (CSV)</button></div>
    </div>
    <div class="aud-pane" data-pane="ui">
      <p class="aud-note">ملخصات نصية تكتبها الواجهة (wb_audit_log) للاطلاع السريع؛ ليست مصدراً معتمداً للإثبات.</p>
      <div class="changes-list aud-ui-list"></div>
    </div>`;

  const list = root.querySelector('.aud-list');
  const form = root.querySelector('.aud-filters');
  const pinfo = root.querySelector('.aud-pinfo');
  const [prev, next] = root.querySelectorAll('[data-pg]');
  const csvBtn = root.querySelector('[data-aud-csv]');
  renderAuditList(root.querySelector('.aud-ui-list'), localLog);

  function setTab(t) {
    st.tab = t;
    root.querySelectorAll('.aud-tab').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
    root.querySelectorAll('.aud-pane').forEach(p => { p.hidden = p.dataset.pane !== t; });
    if (t === 'server') load();
  }
  root.querySelectorAll('.aud-tab').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));

  if (!server) {
    root.querySelector('[data-tab="server"]').disabled = true;
    root.querySelector('[data-pane="server"]').innerHTML = `<p class="aud-note">${isOwner ? 'السجل الموثوق متاح مع الخادم فقط.' : 'السجل الموثوق متاح للمالك فقط.'}</p>`;
    setTab('ui');
    return;
  }

  /* المستخدمون للمرشّح (اختياري: إن فشل يبقى «الكل») */
  if (typeof adapter.listUsers === 'function') {
    Promise.resolve().then(() => adapter.listUsers()).then(us => {
      const sel = form.elements.actor;
      for (const u of us || []) {
        if (!u?.user_id) continue;
        const o = document.createElement('option');
        o.value = u.user_id; o.textContent = u.email || u.user_id;
        sel.appendChild(o);
      }
    }).catch(softFail('audit-panel:75'));
  }

  form.addEventListener('change', () => {
    st.f = Object.fromEntries(new FormData(form));
    st.page = 0;
    load();
  });
  prev.addEventListener('click', () => { if (st.page > 0) { st.page--; load(); } });
  next.addEventListener('click', () => { st.page++; load(); });
  /* v6.82 (X4): تصدير ما يظهر بالضبط (الصفحة والمرشّحات الحالية) بنمط riskCsv */
  csvBtn.addEventListener('click', () => {
    if (!st.rows.length) return;
    try {
      const blob = new Blob([auditCsv(st.rows)], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `audit-${riyadhToday()}-p${st.page + 1}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch { toastInfo('تعذّر التصدير في هذا المتصفح'); }
  });

  async function load() {
    const my = ++st.seq;
    list.innerHTML = '<div class="aud-empty">جارٍ التحميل…</div>';
    prev.disabled = next.disabled = csvBtn.disabled = true;
    st.rows = [];
    let rows;
    try { rows = await adapter.listServerAudit(auditQuery(st.f, st.page, AUDIT_PAGE)); }
    catch (e) {
      if (my !== st.seq) return;
      list.innerHTML = `<div class="aud-empty">تعذّر تحميل السجل: ${esc(friendlyError(e?.message || e))}</div>`;
      pinfo.textContent = '';
      return;
    }
    if (my !== st.seq) return;   /* ردّ قديم بعد تغيير المرشّح */
    const pi = pageInfo(rows, st.page, AUDIT_PAGE);
    prev.disabled = !pi.hasPrev; next.disabled = !pi.hasNext;
    pinfo.textContent = pi.total ? `${pi.page + 1} / ${pi.pages} · ${pi.total} تغيير` : '';
    if (!rows.length) { list.innerHTML = '<div class="aud-empty">لا توجد تغييرات مطابقة</div>'; return; }
    st.rows = rows;
    csvBtn.disabled = false;
    list.innerHTML = rows.map(auditRowHtml).join('');
  }

  setTab('server');
}

/* صف سجل واحد — مشترك مع تبويب «السجل» في صفحة العمل (js/views/item.js) */
export function auditRowHtml(r, { showTable = true } = {}) {
  const lines = labeledDiff(r);
  const perm = PERMISSION_TABLES.has(r.table_name);
  return `<details class="aud-row${perm ? ' is-perm' : ''}">
    <summary>
      <span class="aud-act aud-${String(r.action).toLowerCase()}">${esc(ACTION_LABEL[r.action] || r.action)}</span>
      ${showTable ? `<span class="aud-tbl">${esc(tableLabel(r.table_name))}</span>
      <span class="aud-rid" dir="ltr">${esc(r.row_id || '')}</span>` : ''}
      <span class="aud-meta">${esc(actorLabel(r))} · ${esc(dateTime(r.at))}</span>
    </summary>
    ${lines.length ? `<table class="aud-diff"><thead><tr><th>الحقل</th><th>قبل</th><th>بعد</th></tr></thead><tbody>
      ${lines.map(([k, l, a, b]) => `<tr><td title="${attr(k)}">${esc(l)}</td><td dir="auto">${esc(a)}</td><td dir="auto">${esc(b)}</td></tr>`).join('')}
    </tbody></table>` : '<div class="aud-empty">لا فروق ظاهرة</div>'}
  </details>`;
}
