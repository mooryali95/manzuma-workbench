/**
 * views/compare.js  (v6.86، م2 «المقارنة وآلة الزمن» — docs/BASELINE_CONCEPT.md §5–§6)
 *  - #snapshot?snap=<id>        قراءة تاريخية: شجرة اللقطة كما كانت، بشريط ثابت «تعرض لقطة …» ولا كتابة
 *  - #compare?cmp=<a>..<b>      المقارنة: b لقطة أو live (الحالي). ملخّص ＋/−/●/↪ لكل نوع، زحف النطاق،
 *                               حفر بالمسار (at=) مرتّب بالمساهمة، «قبل ← بعد» للحقول، وشبح غانت (الخط تحت الحالي)
 *  - المقارنة بالبصمة بين لقطتين؛ ومع الحالي بحقول LIVE_FIELDS (diffMembers). ما لا يُعرف «—» (مبدأ الأمانة)
 *  - v6.88 (م4): قسم «الانحراف» (views/variance.js): الاستثناءات وSPI(t) والمؤشرات المالية المقنّعة
 *  - v6.90 (م6): تصدير CSV وطباعة (PDF) بختم: بصمة كل طرف ووقته ووقت التصدير بالتاريخين، بلا مبالغ
 *  - التواريخ من dates.js، الألوان من tokens.css (--diff-*)، والرمز النصي مع اللون دائماً
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { buildMembers, diffMembers, scheduleVariance, scopeCreep, drillGroups, parseCmp, cmpParam,
  DIFF_KINDS, DIFF_MARK, DIFF_LABEL, ENTITY_LABEL, SNAP_SCOPE_LABEL } from '../baseline-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { dualDate, stampTime, riyadhDay } from '../dates.js';
import { count } from '../ar.js';
import { toastFail } from '../components/toast.js';
import { loadVariance, bindVariance } from './variance.js';   /* v6.88: م4 */
import { exportStamp, compareCsv, compareCsvName } from '../snap-export-model.js';   /* v6.90: م6 */

const LIVE = 'live';
const ENT_ORDER = ['org', 'council', 'portfolio', 'concept', 'item', 'phase'];
const nameOfRow = (r) => (r?.data?.name_ar ?? r?.data?.name ?? r?.row_id ?? '');
const show = (v) => (v == null || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const dayStr = (n) => (n == null ? '—' : n === 0 ? 'في موعده' : n > 0 ? `تأخر ${count(n, ['يوم', 'يومان', 'أيام', 'يوماً'])}` : `أبكر ${count(-n, ['يوم', 'يومان', 'أيام', 'يوماً'])}`);

async function headOf(ad, id) {
  const list = await ad.listSnapshots({});
  return list.find(s => String(s.id) === String(id)) || null;
}
function stale(root, el) { return !root.isConnected || !el.isConnected; }
function failBody(body, msg, e) { body.removeAttribute('aria-busy'); body.innerHTML = `<p class="rk-empty">${esc(msg)}</p>`; if (e) toastFail(msg, e); }

/* ─── القراءة التاريخية ─── */
export function renderSnapshotView(root, store, router, params = {}) {
  const ad = store.adapter;
  const id = params.snap;
  root.innerHTML = `<section class="snp snp-past"><div class="snp-body" aria-live="polite" aria-busy="true"><p class="rk-empty">جارٍ التحميل…</p></div></section>`;
  const body = root.querySelector('.snp-body');
  if (!id || typeof ad?.getSnapshotRows !== 'function') { failBody(body, 'اختر لقطة من «اللقطات».'); return; }
  Promise.all([headOf(ad, id), ad.getSnapshotRows(id)]).then(([head, rows]) => {
    if (stale(root, body)) return;
    if (!head) { failBody(body, 'اللقطة غير موجودة أو غير مسموحة.'); return; }
    body.removeAttribute('aria-busy');
    body.innerHTML = `${bannerHtml(head)}
      <h2 class="rk-h">${esc(nm(head.name))}</h2>
      <p class="rk-sub">${esc(SNAP_SCOPE_LABEL[head.scope_type] || head.scope_type)} · ${esc(count(rows.length, ['عنصر', 'عنصران', 'عناصر', 'عنصراً']))} · قراءة فقط</p>
      <ul class="snp-tree" aria-label="محتوى اللقطة">${rows.map(r => {
        const depth = String(r.path || '').split('/').length - 1;
        const x = [r.status, r.progress != null ? `${r.progress}%` : null, r.end_date ? `ينتهي ${dualDate(r.end_date)}` : null].filter(Boolean).join(' · ');
        return `<li class="snp-node" style="--d:${Math.min(depth, 6)}"><span class="snp-ent">${esc(ENTITY_LABEL[r.entity] || r.entity)}</span>
          <b>${esc(nameOfRow(r))}</b>${x ? `<span class="snp-x">${esc(x)}</span>` : ''}</li>`;
      }).join('')}</ul>`;
  }).catch(e => { if (!stale(root, body)) failBody(body, 'تعذّر فتح اللقطة.', e); });
}

function bannerHtml(head) {
  return `<div class="snp-banner" role="status">
    <span>تعرض لقطة «${esc(nm(head.name))}» · <time datetime="${attr(head.taken_at)}">${esc(dualDate(riyadhDay(head.taken_at)))}</time></span>
    <span class="snp-banner-acts"><a class="btn sm" href="#snapshots">عودة للحالي</a>
    <a class="btn sm primary" href="#compare?cmp=${attr(encodeURIComponent(cmpParam(head.id, LIVE)))}">قارن بالحالي</a></span></div>`;
}

/* ─── المقارنة ─── */
export function renderCompare(root, store, router, params = {}) {
  const ad = store.adapter;
  const pair = parseCmp(params.cmp);
  const at = params.at || '';
  const go = (p) => router.navigate('compare', p);
  root.innerHTML = `<section class="snp cmp">
    <header class="rk-hero"><div><h2 class="rk-h">المقارنة <small>(Compare)</small></h2>
      <p class="rk-sub">«أ» الأقدم (الخط أو لقطة) و«ب» الأحدث (لقطة أو الحالي).</p></div></header>
    <div class="cmp-body" aria-live="polite" aria-busy="true"><p class="rk-empty">جارٍ التحميل…</p></div></section>`;
  const body = root.querySelector('.cmp-body');
  if (typeof ad?.listSnapshots !== 'function') { failBody(body, 'اللقطات غير متاحة في هذا الوضع.'); return; }

  ad.listSnapshots({}).then(async (list) => {
    if (stale(root, body)) return;
    const a = pair && list.find(s => String(s.id) === pair.a);
    const bIsLive = pair?.b === LIVE;
    const b = pair && !bIsLive ? list.find(s => String(s.id) === pair.b) : null;
    const scoped = a ? list.filter(s => s.scope_type === a.scope_type && s.scope_id === a.scope_id) : list;
    const pick = pickersHtml(list, scoped, pair);
    if (!a || (!bIsLive && !b)) {
      body.removeAttribute('aria-busy');
      body.innerHTML = pick + `<p class="rk-empty">${list.length ? 'اختر لقطتين للمقارنة، أو لقطة والحالي.' : 'لا لقطات بعد. التقط لقطة من «اللقطات» أولاً.'}</p>`;
      bindPickers(body, go);
      return;
    }
    const [ra, rb] = await Promise.all([ad.getSnapshotRows(a.id),
      bIsLive ? Promise.resolve(buildMembers(store.full || {}, a.scope_type, a.scope_id, { defaultCouncil: 'council_manzuma' }) || [])
              : ad.getSnapshotRows(b.id)]);
    if (stale(root, body)) return;
    const { rows, summary } = diffMembers(ra, rb, { live: bIsLive });
    const sv = scheduleVariance(ra, rb);
    const baseItems = ra.filter(r => r.entity === 'item').length;
    const varHtml = await loadVariance({ store, a, b, bIsLive, ra, rb, sv }).catch(() => '');
    if (stale(root, body)) return;
    body.removeAttribute('aria-busy');
    body.innerHTML = pick + `<p class="cmp-sides">«أ» ${esc(nm(a.name))} · ${esc(stampTime(a.taken_at))} ← «ب» ${bIsLive ? 'الحالي' : `${esc(nm(b.name))} · ${esc(stampTime(b.taken_at))}`}</p>`
      + summaryHtml(summary, scopeCreep(summary, baseItems))
      + drillHtml(rows, at, ra, rb, pair)
      + toolsHtml()
      + varHtml
      + ganttHtml(sv)
      + stampHtml({ a, b, bIsLive });
    bindPickers(body, go);
    bindExport(body, { a, b, bIsLive, rows, sv });
    bindVariance(body, store, () => renderCompare(root, store, router, params));
    body.querySelectorAll('[data-cmp-at]').forEach(el => el.addEventListener('click', (ev) => {
      ev.preventDefault();
      go({ cmp: cmpParam(pair.a, pair.b), at: el.dataset.cmpAt || undefined });
    }));
  }).catch(e => { if (!stale(root, body)) failBody(body, 'تعذّرت المقارنة.', e); });
}

function optHtml(s, sel) {
  return `<option value="${attr(s.id)}"${sel ? ' selected' : ''}>${esc(nm(s.name))} · ${esc(stampTime(s.taken_at))}</option>`;
}
function pickersHtml(list, scoped, pair) {
  return `<form class="cmp-pick" data-cmp-form>
    <label>«أ» <select data-cmp="a"><option value="">اختر لقطة</option>${list.map(s => optHtml(s, pair?.a === String(s.id))).join('')}</select></label>
    <label>«ب» <select data-cmp="b"><option value="live"${pair?.b === LIVE ? ' selected' : ''}>الحالي</option>${scoped.map(s => optHtml(s, pair?.b === String(s.id))).join('')}</select></label>
    <button type="button" class="btn sm" data-cmp="swap" aria-label="تبديل «أ» و«ب»">⇄ تبديل</button>
    <button type="submit" class="btn sm primary">قارن</button></form>`;
}
function bindPickers(body, go) {
  const f = body.querySelector('[data-cmp-form]');
  if (!f) return;
  const A = f.querySelector('[data-cmp="a"]'), B = f.querySelector('[data-cmp="b"]');
  f.addEventListener('submit', (ev) => { ev.preventDefault(); if (A.value) go({ cmp: cmpParam(A.value, B.value || LIVE) }); });
  f.querySelector('[data-cmp="swap"]').addEventListener('click', () => {
    if (!A.value || !B.value || B.value === LIVE) return;
    go({ cmp: cmpParam(B.value, A.value) });
  });
}

function badge(kind, n) {
  return `<span class="df df-${kind}"><span aria-hidden="true">${DIFF_MARK[kind]}</span> ${esc(DIFF_LABEL[kind])} ${n}</span>`;
}
function summaryHtml(summary, creep) {
  const t = summary.total;
  const ents = ENT_ORDER.filter(e => summary[e]);
  return `<div class="cmp-cards">${DIFF_KINDS.map(k => `<div class="cmp-card df-${k}" data-cmp-total="${k}">
      <span class="cmp-n">${t[k]}</span><span>${DIFF_MARK[k]} ${esc(DIFF_LABEL[k])}</span></div>`).join('')}
      <div class="cmp-card"><span class="cmp-n">${creep == null ? '—' : `${creep}%`}</span><span>زحف النطاق</span></div></div>
    ${ents.length ? `<table class="rk-table cmp-table"><caption>الفروق حسب النوع</caption>
      <thead><tr><th scope="col">النوع</th>${DIFF_KINDS.map(k => `<th scope="col">${DIFF_MARK[k]} ${esc(DIFF_LABEL[k])}</th>`).join('')}</tr></thead>
      <tbody>${ents.map(e => `<tr data-cmp-ent="${attr(e)}"><th scope="row">${esc(ENTITY_LABEL[e] || e)}</th>${DIFF_KINDS.map(k => `<td>${summary[e][k]}</td>`).join('')}</tr>`).join('')}</tbody></table>`
      : '<p class="rk-empty">لا فروق: الطرفان متطابقان.</p>'}`;
}

function drillHtml(rows, at, ra, rb, pair) {
  if (!rows.length) return '';
  const names = new Map([...ra, ...rb].map(m => [`${m.entity}:${m.row_id}`, nameOfRow(m)]));
  const label = (key) => { const [e] = key.split(':'); return `${ENTITY_LABEL[e] || e}: ${names.get(key) || key.slice(key.indexOf(':') + 1)}`; };
  const crumbs = at ? at.split('/') : [];
  const groups = drillGroups(rows, at);
  const leaf = at ? rows.filter(r => r.path === at) : [];
  return `<section class="cmp-drill"><h3 class="snp-month">الحفر</h3>
    <nav class="cmp-crumbs" aria-label="مسار الحفر"><a href="#" data-cmp-at="">الكل</a>${crumbs.map((c, i) => ` › <a href="#" data-cmp-at="${attr(crumbs.slice(0, i + 1).join('/'))}">${esc(label(c))}</a>`).join('')}</nav>
    ${leaf.length ? `<ul class="cmp-fields">${leaf.map(r => `<li>${badge(r.kind, '')}${r.fields.map(f => `<div class="cmp-f"><b>${esc(f.field)}</b>: <span class="cmp-old">${esc(show(f.old))}</span> ← <span class="cmp-new">${esc(show(f.new))}</span></div>`).join('')}</li>`).join('')}</ul>` : ''}
    ${groups.length ? `<ul class="cmp-groups">${groups.map(g => `<li><a href="#" data-cmp-at="${attr(g.path)}">${esc(label(g.key))}</a>
      <span class="cmp-gk">${DIFF_KINDS.filter(k => g.kinds[k]).map(k => badge(k, g.kinds[k])).join(' ')}</span></li>`).join('')}</ul>` : ''}
    ${!groups.length && !leaf.length ? '<p class="rk-empty">لا فروق تحت هذه العقدة.</p>' : ''}
  </section>`;
}

/* شبح غانت: شريط الخط (أ) شفافاً تحت شريط «ب»، على محور مشترك بالنسب المئوية (لا تمرير أفقي) */
function ganttHtml(sv) {
  const rows = sv.filter(r => (r.base.start || r.base.end) && (r.cur.start || r.cur.end));
  if (!rows.length) return '<section class="cmp-gantt"><h3 class="snp-month">الجدول</h3><p class="rk-empty">لا تواريخ كافية للمقارنة الزمنية (—).</p></section>';
  const ds = rows.flatMap(r => [r.base.start, r.base.end, r.cur.start, r.cur.end]).filter(Boolean).sort();
  const t0 = Date.parse(ds[0] + 'T00:00:00Z'), t1 = Date.parse(ds.at(-1) + 'T00:00:00Z');
  const span = Math.max(1, t1 - t0);
  const pos = (d) => ((Date.parse(d + 'T00:00:00Z') - t0) / span) * 100;
  const bar = (s, e, cls) => { const x = pos(s || e), y = pos(e || s); return `<span class="${cls}" style="inset-inline-start:${x.toFixed(2)}%;width:${Math.max(1, y - x).toFixed(2)}%"></span>`; };
  return `<section class="cmp-gantt"><h3 class="snp-month">الجدول (شبح الخط تحت الحالي)</h3>
    <ul class="gh-list">${rows.map(r => `<li class="gh-row" data-gh="${attr(r.key)}">
      <div class="gh-name"><b>${esc(nm(r.name || r.row_id))}</b> <span class="gh-var${r.finish_var > 0 ? ' late' : ''}">${esc(dayStr(r.finish_var))}</span></div>
      <div class="gh-track" aria-hidden="true">${bar(r.base.start, r.base.end, 'gh-ghost')}${bar(r.cur.start, r.cur.end, 'gh-bar')}</div>
      <span class="sr-only">الخط ${esc(show(r.base.start))} إلى ${esc(show(r.base.end))}؛ الحالي ${esc(show(r.cur.start))} إلى ${esc(show(r.cur.end))}</span></li>`).join('')}</ul></section>`;
}

/* ─── v6.90 (م6): التصدير بالختم ─── */
function toolsHtml() {
  return `<div class="cmp-tools" role="group" aria-label="تصدير المقارنة">
    <button type="button" class="btn sm" data-cmp-export="csv">⇩ تصدير CSV</button>
    <button type="button" class="btn sm" data-cmp-export="print">طباعة / PDF</button></div>`;
}
function stampHtml(ctx, now = new Date()) {
  return `<footer class="cmp-stamp" data-cmp-stamp aria-label="ختم التصدير"><h3 class="snp-month">ختم التصدير</h3>
    <dl>${exportStamp({ ...ctx, now }).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${/SHA-256/.test(k) ? `<code>${esc(v)}</code>` : esc(v)}</dd></div>`).join('')}</dl></footer>`;
}
function bindExport(body, ctx) {
  body.querySelector('[data-cmp-export="csv"]')?.addEventListener('click', () => {
    const now = new Date();
    const blob = new Blob([compareCsv({ ...ctx, now })], { type: 'text/csv;charset=utf-8' });
    const el = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: compareCsvName(ctx.a, ctx.b, ctx.bIsLive, now) });
    document.body.appendChild(el); el.click(); el.remove();
    setTimeout(() => URL.revokeObjectURL(el.href), 1000);
  });
  body.querySelector('[data-cmp-export="print"]')?.addEventListener('click', () => {
    const st = body.querySelector('[data-cmp-stamp]');
    if (st) st.outerHTML = stampHtml(ctx, new Date());   /* وقت التصدير = لحظة الطباعة */
    window.print();
  });
}
