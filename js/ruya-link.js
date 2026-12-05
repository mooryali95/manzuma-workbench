/**
 * ruya-link.js  (المرحلة 2: الربط بـ«رؤية»)
 * واجهة الربط وعرض الأرقام (قراءة فقط، اتجاه واحد رؤية ← الحوكمة):
 *  • renderRuyaLinkTab: تبويب «الربط بـ«رؤية»» في «الإدارة» (للمالك): الكيانات ↔ شركات رؤية، والأعمال ↔ مشاريعها،
 *    باقتراح آلي بتشابه الاسم يعتمده المالك، أو اختيار يدوي، أو «بلا مالية»؛ و«مزامنة الآن»؛ وتقرير الفروقات (التشغيل الموازي).
 *  • ruyaCardHtml: بطاقة الأرقام في تبويب المالية للعمل (من wb_fin_snapshot، لمن يملك «المالية» فقط)،
 *    بختم «المصدر: رؤية · بتاريخ …» وشارة «بيانات قديمة» بعد ساعة.
 *  • ruyaBadgeHtml: شارة الحالة 🔗 / ⏳ / — / ⚠.
 * المنطق النقي في ruya-model.js، والتواريخ من dates.js، والألوان من tokens.css (css/finance.css).
 */
import { SNAP_LABEL, isStale, isUnavailable, suggestCompany, rankProjects, parallelCsv, parallelCsvName, LINK_STATUS } from './ruya-model.js';
import { fmtSAR, FINANCE_PLACEHOLDER } from './finance-model.js';
import { dateTime, dualDate } from './dates.js';
import { escapeText as esc, escapeAttr as attr } from './utils.js';
import { toastSuccess, toastError, toastInfo } from './components/toast.js';
import { errorAr } from './error-ar.js';

const sid = (x) => String(x ?? '');
const WORK_TABLES = ['products', 'initiatives', 'projects'];
const isOwner = (store) => !store.auth || !!store.auth.isOwner;
const fmtNum = (k, v) => (v == null ? '—' : k === 'cpi' ? Number(v).toFixed(2) : fmtSAR(v));
const CARD_FIELDS = ['effective_contract_value', 'bac', 'counted_expenses', 'committed', 'collected', 'invoiced', 'outstanding', 'cpi', 'eac'];
const FLAG_LABEL = {
  no_active_baseline: 'لا خط أساس معتمد', multiple_active_baselines: 'أكثر من خط أساس نشط', no_start_date: 'بلا تاريخ بداية',
  zero_duration: 'مدة صفرية', non_sar_currency: 'عملة غير الريال', missing_in_ruya: 'غير موجود في رؤية', link_conflict: 'تعارض ربط مع رؤية', no_contract_value: 'بلا قيمة عقد',
  pending_expenses_present: 'مصروفات بانتظار الاعتماد', percent_complete_missing: 'نسبة الإنجاز غير مسجلة'
};

export function ruyaBadgeHtml(st) {
  if (!st) return '';
  return `<span class="ruya-badge" data-ruya-status="${attr(st.status)}" title="${attr(st.label)}"><b aria-hidden="true">${esc(st.badge)}</b> ${esc(st.label)}</span>`;
}

/* ختم المصدر والقِدم (now قابل للحقن في الاختبار) */
export function sourceStamp(snap, now = Date.now()) {
  if (!snap) return '';
  const stale = isStale(snap.as_of, now);
  return `<p class="ruya-src" data-ruya-src>المصدر: رؤية · بتاريخ ${esc(dateTime(snap.as_of))}
    ${stale ? '<span class="fin-chip" data-tone="amber" data-ruya-stale role="status" title="مضى أكثر من ساعة على آخر مزامنة">بيانات قديمة</span>' : ''}</p>`;
}

/* بطاقة الأرقام في تبويب المالية؛ null = لا ربط (يبقى النص البديل كما هو) */
export function ruyaCardHtml(store, item, now = Date.now()) {
  if (!store?.ruyaEnabled) return null;
  const st = store.ruyaStatus(item);
  if (!st) return null;
  const head = `<h3 class="fin-h">الأرقام المالية <small>(SAR · من رؤية)</small> ${ruyaBadgeHtml(st)}</h3>`;
  const refresh = isOwner(store) && st.status !== 'no_finance' && st.status !== 'unlinked' && st.status !== 'suggested'
    ? '<div class="fin-actions"><button class="btn sm" type="button" data-a="ruya-refresh">مزامنة الآن</button></div>' : '';
  if (st.status === 'no_finance') return `<section class="card fin-card" data-fin="ruya" data-ruya="none">${head}<p class="fin-note">هذا العمل بلا مالية.</p></section>`;
  if (st.status === 'unlinked' || st.status === 'suggested') {
    return `<section class="card fin-card fin-ph" data-fin="ruya" data-fin-placeholder>${head}
      <p class="fin-note">${esc(FINANCE_PLACEHOLDER)}${isOwner(store) ? ' — اربطه من «الإدارة ← الربط بـ«رؤية»».' : ''}</p></section>`;
  }
  if (!store.canFinance) {
    return `<section class="card fin-card" data-fin="ruya" data-ruya="masked">${head}
      <p class="fin-note">المبالغ لمن يملك صلاحية «المالية».</p></section>`;
  }
  const snap = store.finSnapshot(item.id);
  if (!snap) return `<section class="card fin-card" data-fin="ruya" data-ruya="pending">${head}<p class="fin-note">لم تصل أرقام من «رؤية» بعد.</p>${refresh}</section>`;
  if (isUnavailable(snap)) {
    const fl = snap.data_quality_flags || [];
    const why = fl.includes('non_sar_currency') ? 'عملة المشروع في «رؤية» لم تعد SAR'
      : fl.includes('link_conflict') ? '«رؤية» تربط هذا المشروع بعمل آخر؛ يُحسم الربط في الطرفين'
      : 'المشروع غير موجود في «رؤية»';
    return `<section class="card fin-card" data-fin="ruya" data-ruya="unavailable">${head}
      <p class="fin-note" data-ruya-unavailable role="status"><span class="fin-chip" data-tone="red">غير متاح</span> ${esc(why)}؛ لا تُعرض أرقام.</p>
      ${sourceStamp(snap, now)}${refresh}</section>`;
  }
  const flags = (snap.data_quality_flags || []).map(f => `<span class="fin-chip" data-tone="amber" data-flag="${attr(f)}">${esc(FLAG_LABEL[f] || f)}</span>`).join('');
  return `<section class="card fin-card" data-fin="ruya" data-ruya="amounts">${head}
    <dl class="fin-dl ruya-dl">${CARD_FIELDS.map(k => `<div data-k="${k}"><dt>${esc(SNAP_LABEL[k] || k)}</dt><dd class="tnum">${esc(fmtNum(k, snap[k]))}</dd></div>`).join('')}</dl>
    ${flags ? `<div class="fin-warns">${flags}</div>` : ''}
    ${st.status === 'gone' ? '<p class="fin-note" data-ruya-gone>⚠ المشروع غير متاح في رؤية — تبقى آخر لقطة.</p>' : ''}
    ${sourceStamp(snap, now)}${refresh}</section>`;
}

export function wireRuyaCard(el, store, redraw) {
  el.querySelector('[data-a="ruya-refresh"]')?.addEventListener('click', async (e) => {
    const b = e.currentTarget; b.disabled = true; b.setAttribute('aria-busy', 'true');
    try { const r = await store.ruyaSync('now'); toastSuccess(`حُدّثت الأرقام (${r?.n_ok ?? 0})`); }
    catch (err) { toastError(errorAr(err)); }
    b.removeAttribute('aria-busy'); b.disabled = false;
    redraw?.();
  });
}

/* ─── تبويب «الربط بـ«رؤية»» (للمالك) ─── */
function worksByOrg(store) {
  const f = store.full || {};
  const groups = new Map();
  for (const t of WORK_TABLES) for (const it of f[t] || []) {
    if (it.is_active === false || it.deleted_at || it.archived_at) continue;
    const org = store.orgOfItem(it);
    const k = org ? sid(org.id) : '';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  return groups;
}

export function renderRuyaLinkTab(el, store) {
  const draw = () => renderRuyaLinkTab(el, store);
  el.classList.add('ruya-link');
  if (!isOwner(store)) { el.innerHTML = '<p class="it-muted">الربط بـ«رؤية» للمالك وحده.</p>'; return; }
  if (!store.ruyaEnabled) { el.innerHTML = '<div class="it-empty">طبّق ترحيل v6_72_ruya_link.sql لتظهر صفحة الربط (docs/RUYA_LINK_SETUP.md).</div>'; return; }
  const cat = store.ruyaCatalog || null;
  const companies = cat?.companies || [];
  const projects = cat?.projects || [];
  const projById = new Map(projects.map(p => [sid(p.id), p]));
  const orgs = store.allOrgs || [];
  const groups = worksByOrg(store);
  const nm = (it) => it.name_ar || it.name || sid(it.id);

  const workRow = (it, org) => {
    const link = store.finLink(it.id);
    const st = store.ruyaStatus(it) || { status: 'none', badge: '', label: org?.has_finance ? '' : 'الكيان بلا مالية' };
    const pool = org?.ruya_company_id ? projects.filter(p => sid(p.company_id) === sid(org.ruya_company_id)) : projects;
    const ranked = rankProjects(nm(it), pool, 50);
    const sugg = link?.status === 'suggested' ? projById.get(sid(link.ruya_project_id)) || { id: link.ruya_project_id, name: sid(link.ruya_project_id).slice(0, 8) } : null;
    const linkedP = link?.status === 'linked' ? projById.get(sid(link.ruya_project_id)) : null;
    return `<tr data-work="${attr(it.id)}">
      <td data-th="العمل"><a href="#item?id=${attr(encodeURIComponent(it.id))}&tab=finance">${esc(nm(it))}</a></td>
      <td data-th="الحالة">${st.badge ? ruyaBadgeHtml(st) : `<small class="it-muted">${esc(st.label)}</small>`}
        ${linkedP ? `<small class="it-muted"> ← ${esc(linkedP.name)}</small>` : ''}</td>
      <td data-th="الاقتراح">${sugg ? `<span>${esc(sugg.name)} <small class="tnum" data-score>${Math.round((Number(link.score) || 0) * 100)}%</small></span>
        <button class="btn sm primary" type="button" data-act="approve" data-id="${attr(it.id)}" data-p="${attr(link.ruya_project_id)}">اعتماد</button>` : '—'}</td>
      <td data-th="اختيار يدوي">${projects.length ? `<select data-act="pick" data-id="${attr(it.id)}" aria-label="مشروع رؤية لـ ${attr(nm(it))}">
          <option value="">— اختر مشروعاً —</option>${ranked.map(p => `<option value="${attr(p.id)}" ${linkedP && sid(linkedP.id) === sid(p.id) ? 'selected' : ''}>${esc(p.name)}${p.score ? ` (${Math.round(p.score * 100)}%)` : ''}</option>`).join('')}
        </select>` : '<small class="it-muted">حمّل الكتالوج</small>'}</td>
      <td data-th="">
        <button class="btn sm ghost" type="button" data-act="nofin" data-id="${attr(it.id)}" ${link?.status === 'no_finance' ? 'disabled' : ''}>بلا مالية</button>
        ${link ? `<button class="btn sm ghost" type="button" data-act="clear" data-id="${attr(it.id)}">إلغاء</button>` : ''}</td>
    </tr>`;
  };

  const orgBlock = (org) => {
    const works = groups.get(org ? sid(org.id) : '') || [];
    if (!org && !works.length) return '';
    const comp = org?.ruya_company_id ? companies.find(c => sid(c.id) === sid(org.ruya_company_id)) : null;
    const cs = org && companies.length ? suggestCompany(org, companies, { orgs }) : null;
    return `<section class="card ruya-org" data-org="${attr(org?.id ?? '')}">
      <header class="ruya-org-h">
        <h3>${org ? esc(org.name_ar) : 'بلا كيان'} ${org ? `<small class="it-muted">${org.has_finance ? 'له مالية' : 'بلا مالية'}</small>` : ''}</h3>
        ${org ? `<div class="ruya-org-link">
          <span>${org.ruya_company_id ? `🔗 ${esc(comp?.name || 'شركة رؤية ' + sid(org.ruya_company_id).slice(0, 8))}` : '⚠ بلا شركة'}</span>
          ${cs ? `<span data-company-sugg>اقتراح: ${esc(cs.name)} <small class="tnum">${Math.round(cs.score * 100)}%</small>
            <button class="btn sm primary" type="button" data-act="org-approve" data-org="${attr(org.id)}" data-c="${attr(cs.company_id)}">اعتماد</button></span>` : ''}
          ${companies.length ? `<select data-act="org-pick" data-org="${attr(org.id)}" aria-label="شركة رؤية لـ ${attr(org.name_ar)}">
            <option value="">— شركة رؤية —</option>${companies.map(c => `<option value="${attr(c.id)}" ${sid(c.id) === sid(org.ruya_company_id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>` : ''}
        </div>` : ''}
      </header>
      ${works.length ? `<div class="fin-table-wrap"><table class="fin-table ruya-table">
        <thead><tr><th>العمل</th><th>الحالة</th><th>الاقتراح</th><th>اختيار يدوي</th><th></th></tr></thead>
        <tbody>${works.map(w => workRow(w, org)).join('')}</tbody></table></div>` : '<p class="it-muted">لا أعمال.</p>'}
    </section>`;
  };

  const par = store.ruyaParallel();
  el.innerHTML = `
    <section class="adm-sec ruya-head">
      <p class="muted">الحوكمة تملك الهوية، و«رؤية» تملك الأرقام فقط؛ القراءة باتجاه واحد. قرار المالك نهائي ولا تغيّره المزامنة.</p>
      <div class="ruya-actions">
        <button class="btn sm" type="button" data-act="catalog">⇣ تحميل كتالوج رؤية والاقتراحات</button>
        <button class="btn sm primary" type="button" data-act="sync">↻ مزامنة الآن</button>
        <button class="btn sm ghost" type="button" data-act="check">حال المزامنة</button>
      </div>
      <p class="it-muted" data-ruya-cat>${cat ? `الكتالوج: ${companies.length} شركة · ${projects.length} مشروع · ${esc(dateTime(cat.as_of))}` : 'لم يُحمَّل الكتالوج في هذه الجلسة.'}</p>
    </section>
    ${orgs.map(orgBlock).join('')}${orgBlock(null)}
    <section class="card ruya-par" data-ruya-parallel>
      <h3>تقرير الفروقات <small>(التشغيل الموازي · أسبوعان)</small></h3>
      ${!store.canFinance ? '<p class="it-muted">يحتاج صلاحية «المالية».</p>' : par.length ? `
      <p class="muted">اليدوي القديم (wb_item_finance) مقابل «رؤية». يُظلَّل الفرق فوق 5٪.</p>
      <div class="fin-table-wrap"><table class="fin-table">
        <thead><tr><th>العمل</th><th>الموازنة (يدوي)</th><th>BAC (رؤية)</th><th>الفرق</th><th>الصرف (يدوي)</th><th>المصروف (رؤية)</th><th>الفرق</th><th>الجودة</th><th>بتاريخ</th></tr></thead>
        <tbody>${par.map(r => `<tr class="${r.flag ? 'is-over' : ''}" data-par="${attr(r.item_id)}">
          <td data-th="العمل">${esc(r.name)}</td>
          <td data-th="الموازنة" class="tnum">${esc(fmtSAR(r.budget.manual))}</td><td data-th="BAC" class="tnum">${esc(fmtSAR(r.budget.ruya))}</td>
          <td data-th="الفرق" class="tnum">${r.budget.pct == null ? '—' : esc(r.budget.pct + '%')}</td>
          <td data-th="الصرف" class="tnum">${esc(fmtSAR(r.spent.manual))}</td><td data-th="المصروف" class="tnum">${esc(fmtSAR(r.spent.ruya))}</td>
          <td data-th="الفرق" class="tnum">${r.spent.pct == null ? '—' : esc(r.spent.pct + '%')}</td>
          <td data-th="الجودة">${r.quality.length ? r.quality.map(f => `<span class="fin-chip" data-tone="amber" data-flag="${attr(f)}">${esc(FLAG_LABEL[f] || f)}</span>`).join(' ') : '—'}</td>
          <td data-th="بتاريخ">${esc(dualDate(r.as_of))}${r.stale ? ' <span class="fin-chip" data-tone="amber" data-ruya-stale title="مضى أكثر من ساعة على آخر مزامنة">قديمة</span>' : ''}</td></tr>`).join('')}</tbody></table></div>
      <button class="btn sm" type="button" data-act="csv">⇩ تصدير CSV</button>` : '<p class="it-muted">لا لقطات بعد.</p>'}
    </section>`;

  /* aria-busy على الزر والقسم أثناء الطلب، ومنع النقر المزدوج */
  const busy = (b, on) => {
    el.toggleAttribute('aria-busy', on); if (on) el.setAttribute('aria-busy', 'true');
    if (b) { b.disabled = on; b.toggleAttribute('aria-busy', on); if (on) b.setAttribute('aria-busy', 'true'); }
  };
  let cur = null;
  const run = async (fn, okMsg) => {
    const b = cur; busy(b, true);
    try { const r = await fn(); if (okMsg) toastSuccess(typeof okMsg === 'function' ? okMsg(r) : okMsg); }
    catch (e) { toastError(errorAr(e)); }
    finally { busy(b, false); }
    draw();
  };
  el.onclick = async (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    if (b.getAttribute('aria-busy') === 'true') return;
    cur = b;
    const { act, id, p } = b.dataset;
    if (act === 'catalog') return run(() => store.ruyaSync('catalog'), r => `حُمّل الكتالوج · ${r?.suggestions?.length || 0} اقتراح`);
    if (act === 'sync') return run(() => store.ruyaSync('now'), r => `مُزامنة: ${r?.n_ok ?? 0} لقطة${r?.n_missing ? ` · ${r.n_missing} غير متاح` : ''}${r?.n_conflict ? ` · ${r.n_conflict} تعارض ربط` : ''}${r?.n_err ? ` · ${r.n_err} خطأ` : ''}`);
    if (act === 'check') {
      busy(b, true);
      try { const r = await store.ruyaSync('check'); toastInfo(syncStatusText(r)); }
      catch (err) { toastError(errorAr(err)); }
      finally { busy(b, false); }
      return;
    }
    if (act === 'approve') return run(() => store.setFinanceLink(id, p, 'linked'), 'اعتُمد الربط');
    if (act === 'nofin') return run(() => store.setFinanceLink(id, null, 'no_finance'), 'سُجّل «بلا مالية»');
    if (act === 'clear') return run(() => store.setFinanceLink(id, null, 'none'), 'أُلغي القرار');
    if (act === 'org-approve') return run(() => store.actUpdate('orgs', b.dataset.org, { ruya_company_id: b.dataset.c, has_finance: true }), 'رُبط الكيان');
    if (act === 'csv') {
      const blob = new Blob([parallelCsv(par)], { type: 'text/csv;charset=utf-8' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: parallelCsvName() });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  };
  el.onchange = (e) => {
    const s = e.target.closest('select[data-act]');
    if (!s) return;
    cur = s;
    if (s.dataset.act === 'pick' && s.value) return run(() => store.setFinanceLink(s.dataset.id, s.value, 'linked'), 'رُبط العمل');
    if (s.dataset.act === 'org-pick') return run(() => store.actUpdate('orgs', s.dataset.org, { ruya_company_id: s.value || null, ...(s.value ? { has_finance: true } : {}) }), 'حُفظ ربط الكيان');
  };
}

export { LINK_STATUS };

/* v6.73 (WP5): حال المزامنة نصاً عربياً وتاريخاً من dates.js، بلا رموز ✓/✗ ولا نص خطأ خام */
export function syncStatusText(r) {
  const parts = [r?.configured ? 'السر موضوع' : 'السر غير موضوع'];
  if (r?.last) {
    parts.push(`آخر مزامنة: ${dateTime(r.last.at)} (${dualDate(r.last.at)})`);
    parts.push(r.last.ok ? 'الحالة: نجحت' : `الحالة: فشلت — ${errorAr(r.last.error || '', 'سبب غير معروف')}`);
  } else parts.push('لم تُجرَ مزامنة بعد');
  return parts.join(' · ');
}
