/**
 * views/admin.js (v6.65)
 * «الإدارة» — المرحلة 3: مركز واحد بتبويبات (#admin?tab=…):
 *   الهيكل · الوسوم · الأعمال · الورشة · الأرشيف والمحذوفات · البيانات · الحوكمة والربط والصلاحيات (للمالك).
 * النطاق (المجلس والمحفظة والبراند والجهة) في الرابط ويرافق التبويبات. الحالة (status=) في الرابط، والبحث محلي للتبويب.
 * كل صف: تحديد، ⋮⋮ (حيث يصح الترتيب ولمن يكتب)، الاسم، المسار، شارة الحالة، عدد الأبناء، ⚙ (ورقة الإجراءات).
 * التحديد المتعدد يُظهر شريطاً عائماً؛ كل فعل هدّام يمر بـ confirmImpact مرة واحدة لكل نوع (معاينة واحدة ودفعة واحدة).
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { freeTagsSectionHtml, bindFreeTags } from '../components/free-tags.js';   /* C3 */
import { maintTabs, toolTabs, resolveMaintTab, TOOL_TABS, rowsFor, countsFor, bulkActions, adminHref, roleOf,
  ORDERABLE_TABS, LIST_TABS, MAIN_KIND, KIND_NOUN, STATUS_FILTERS } from '../admin-tabs-model.js';
import { STATUS_LABEL } from '../lifecycle-model.js';
import { parseScoped } from '../filters.js';
import { count } from '../ar.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { openObjectSheet } from '../components/object-sheet.js';
import { confirmImpact } from '../components/impact-dialog.js';
import { runMoves } from '../components/move-dialog.js';
import { wireReorderList, reorderAuth } from '../components/reorder.js';
import { canReorder } from '../order-model.js';
import { openForm } from '../components/modal.js';
import { toastSuccess, toastError, toastInfo } from '../components/toast.js';
import { renderArchivePanel } from './archive.js';
import { renderDataHealthPanel } from './data-health.js';
import { scopeKpis } from '../components/scope-kpis.js';   /* T1 */
import { basisNote } from '../kpi-model.js';
import { basisChip } from '../components/kpi-glossary.js';
import { viewAccess } from '../components/cockpit.js';
import { seesPortfolios } from '../visible-works.js';
import { isDone as isDoneWork } from '../health-model.js';
import { exportBackup, importBackup, pinBaseline, toggleFlat, govOpeners } from '../components/data-tools.js';
import { inOneOp } from '../one-op.js';

/* حالة الوحدة: التحديد (kind:id) والبحث لكل تبويب */
const sel = new Map();          /* key → { kind, id, table } */
let selTab = '';
const qBy = {};
let logMod = null;   /* «سجل المنصة» بعد أول تحميل: يُرسم متزامناً، فيبقى موضع الصفحة عند إعادة الرسم والرجوع */

const sid = (x) => String(x ?? '');
const STATUS_SEG = [['', 'الكل'], ...STATUS_FILTERS.map(s => [s, STATUS_LABEL[s]])];
const badge = (st) => st === 'paused' ? `<span class="badge-paused">${STATUS_LABEL.paused}</span>`
  : st === 'archived' ? `<span class="badge-archived">${STATUS_LABEL.archived}</span>` : '';
const openHref = (r) => r.kind === 'portfolio' ? `#portfolio?pf=${encodeURIComponent(r.id)}` : r.kind === 'line' ? `#concept?id=${encodeURIComponent(r.id)}`
  : r.kind === 'work' ? `#item?id=${encodeURIComponent(r.id)}` : r.kind === 'brand' ? `#brands?b=${encodeURIComponent(r.id)}` : r.kind === 'formation' ? '#workbench' : r.kind === 'council' ? `#council?id=${encodeURIComponent(r.id)}` : '#councils?f_o=';

/* Q3: تبويب رابط (اللقطات) يحمل نطاق الصفحة f_* */
const scopeQs = (params = {}) => { const q = new URLSearchParams(); for (const k of ['c', 'f_o', 'f_c', 'f_pf', 'f_b', 'f_e']) if (params[k]) q.set(k, params[k]); const s = q.toString(); return s ? '?' + s : ''; };

/* R5: opts.tool = 'build' | 'tags' — التبويب أداة تشغيل خارج «الإدارة» (#build · #tags) بالمحتوى نفسه */
export function renderAdmin(root, store, router, params = {}, authOverride, opts = {}) {
  const tool = opts?.tool === 'build' || opts?.tool === 'tags' ? opts.tool : '';
  const auth = authOverride !== undefined ? authOverride : (store.auth || null);
  const role = roleOf(auth);
  /* الكتابة الفعلية: دور الحساب وصلاحيته في المجلس الحالي */
  const writable = role.write && (authOverride !== undefined || !store.auth || (store.canWrite && !store.isProposer));
  const tabs = tool ? toolTabs(auth) : maintTabs(auth);
  /* دون اتصال تُخفى تبويبات المالك (OfflineAuth.isOwner = false): رابط السجل يقول السبب بدل أن يفتح تبويباً آخر */
  const offLog = !tool && params.tab === 'log' && !!auth?.offline && auth.role === 'owner';
  const tab = tool ? (tool === 'build' ? 'structure' : 'tags') : offLog ? 'log' : resolveMaintTab(params.tab, auth);
  if (selTab !== tab) { sel.clear(); selTab = tab; }
  parseScoped(params);   /* يحفظ النطاق الصريح ليرافق التنقل */
  const councilId = sid(params.c || params.council || '');
  const status = STATUS_FILTERS.includes(params.status) ? params.status : '';
  const full = store.full || store.state || {};
  const rerender = () => renderAdmin(root, store, router, params, authOverride, opts);
  const routeOf = tool || 'admin';

  const badgeN = (t) => {
    if (LIST_TABS.has(t.key)) return countsFor(full, t.key, councilId, MAIN_KIND[t.key]).total;
    if (t.key === 'archive') return (store.archived?.().length || 0) + (store.trash?.().length || 0);
    return null;
  };
  const council = councilId ? (store.allCouncils || store.councils || []).find(c => sid(c.id) === councilId) : null;

  root.innerHTML = `
    <section class="tk-hero adm-hero">
      <div><h2 class="tk-h">${tool ? '🧭 إعداد الهيكل' : '⚙ الإدارة'}</h2>
        <p class="tk-sub">${council ? `مجلس «${esc(nm(council.name_ar))}» · ` : ''}${tool === 'build' ? 'بيت واحد لتحرير الهيكل: الكيانات والمجالس والمحافظ وترتيبها ومعالج الهيكل، ثم الوسوم والبراندات.' : tool === 'tags' ? 'بيت واحد لتحرير الهيكل: الوسوم (الخطوط) والبراندات والوسوم الحرة وترتيبها.' : 'الصيانة: الأعمال والورشة والأرشيف والبيانات والحوكمة.'}${role.write ? '' : ' (للقراءة)'}</p></div>
      ${tool ? '' : `<a class="btn sm" href="${attr(TOOL_TABS.structure + scopeQs(params))}" data-structure-home>🧭 إعداد الهيكل ←</a>`}
    </section>
    <nav class="hub-tabs adm-tabs" role="tablist" aria-label="${tool ? 'أقسام إعداد الهيكل' : 'تبويبات الإدارة'}"${tool ? ` data-ops-tool="${tool}"` : ''}>
      ${tabs.map(t => { const n = badgeN(t); return `<a class="hub-tab${t.key === tab ? ' on' : ''}" role="tab" data-tab="${t.key}" aria-selected="${t.key === tab}"${t.key === tab ? ' aria-current="page"' : ''}
        href="${attr(t.href ? t.href + scopeQs(params) : adminHref(t.key, params))}"><span class="hub-ic" aria-hidden="true">${t.icon}</span><span class="hub-tx"><b>${esc(t.label)}${n != null ? ` <i class="hub-n tnum">${n}</i>` : ''}</b></span></a>`; }).join('')}
    </nav>
    <div class="adm-body" data-tab="${tab}"></div>
    <div class="bulk-bar" role="region" aria-label="العناصر المحددة" hidden></div>`;
  /* التبويب المختار يظهر في شريطه أفقياً فقط: scrollIntoView كان يرفع الصفحة كلها بعد كل إعادة رسم */
  requestAnimationFrame(() => {
    const on = root.querySelector('.adm-tabs .hub-tab.on'), strip = on?.parentElement;
    if (!on) return;
    const t = on.getBoundingClientRect(), n = strip.getBoundingClientRect();
    strip.scrollLeft += t.left < n.left ? t.left - n.left : t.right > n.right ? t.right - n.right : 0;
  });

  const body = root.querySelector('.adm-body');
  /* T5: من لا يفتح «اللوحة» (#board: صلاحية «المحافظ») يبقى جماعيّ الأعمال هنا كما كان، ولا رابط ميت إليها */
  const boardOk = seesPortfolios(viewAccess(store));
  const ctx = { root, body, store, router, params, auth, role, writable, councilId, status, full, rerender, tab, routeOf, boardOk };
  if (LIST_TABS.has(tab)) listTab(ctx);
  else if (tab === 'archive') renderArchivePanel(body, store, router, { ...params, sub: params.sub || 'archived' }, auth);
  else if (tab === 'data') dataTab(ctx);
  else if (tab === 'governance') governanceTab(ctx);
  else if (tab === 'log') {
    const show = (m) => m.renderActivityLog(body, store, { router, params });
    if (logMod) show(logMod); else import('../components/activity-log.js').then(m => { logMod = m; if (body.isConnected) show(m); });
  }
  else if (tab === 'ruya') import('../ruya-link.js').then(m => m.renderRuyaLinkTab(body, store));
  else if (tab === 'plan2027') {   /* الجدول الزمني ثم نموذج المحفظة (الرموز والدول والمستهدفات)، وكلٌّ يعيد رسم الآخر */
    body.innerHTML = '<div data-plan-import></div><div data-plan-seed></div>';
    const a = body.querySelector('[data-plan-import]'), b = body.querySelector('[data-plan-seed]');
    Promise.all([import('../components/plan-import.js'), import('../components/plan-seed.js')]).then(([m, sd]) => {
      const seed = () => sd.renderPlanSeed(b, store, { onChange: () => m.renderPlanImport(a, store, { onChange: seed }) });
      m.renderPlanImport(a, store, { onChange: seed }); seed();
    });
  }
  else if (tab === 'access') import('../components/perm-center.js').then(m => m.renderPermCenter(body, store, { params }));

  /* S5: روابط عميقة #admin?tab=…&at=<مرساة> (المرساة #adm-<at>) */
  { const at = params.at; if (at && !(tab === 'structure' && at === 'setup')) requestAnimationFrame(() => focusAnchor(root, at)); }
  delete params.at;   /* S5: مرة واحدة — إعادة الرسم (rerender) لا تعيد التمرير */
  if (tab === 'structure' && params.new && writable) {   /* من البحث السريع: «محفظة جديدة» */
    const { new: _n, ...rest } = params;
    try { history.replaceState(history.state, '', tool ? TOOL_TABS.structure + scopeQs(rest) : adminHref('structure', rest)); } catch {}
    import('./portfolios.js').then(m => m.portfolioForm(store, null, rerender));
  }
}

/* S5: يمرّر إلى المرساة ويركّز عليها (لقارئ الشاشة ولوحة المفاتيح) */
function focusAnchor(root, at) {
  if (!at || !/^[a-z0-9-]{1,32}$/.test(String(at))) return;
  const el = root?.querySelector?.('#adm-' + at);
  if (!el) return;
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  el.setAttribute('data-anchored', '');
  el.scrollIntoView?.({ block: 'start' });
  try { el.focus({ preventScroll: true }); } catch {}
  /* مرة واحدة: تُزال at من الرابط فلا تعيد كل إعادة رسم التمرير وسرقة التركيز */
  try {
    const [v, qs = ''] = location.hash.slice(1).split('?');
    const q = new URLSearchParams(qs);
    if (q.has('at')) { q.delete('at'); const r = q.toString(); history.replaceState(history.state, '', location.pathname + location.search + '#' + v + (r ? '?' + r : '')); }
  } catch {}
}

/* T1: قائمة الصيانة تعدّ المنجز والمغلق أيضاً؛ حاشية تشرح الفرق عن «الأعمال» في الملخص (المحدِّد الواحد) */
function worksNote({ tab, councilId, store, full, params }, c) {
  if (tab !== 'works' || councilId) return '';
  const K = scopeKpis(store, params || {});
  if (!K) return '';
  const done = ['projects', 'products', 'initiatives'].reduce((n, tb) => n + (full?.[tb] || []).filter(x => !x.deleted_at && x.is_active !== false && isDoneWork(x)).length, 0);
  /* T5: والمؤرشفة (يعرضها جدول «الأعمال» بـ«يشمل المؤرشف») */
  return ' ' + basisChip(basisNote(c.total, K.works, [{ n: done, label: 'منجزة أو مغلقة' }, { n: c.archived || 0, label: 'مؤرشفة' }], 'الأعمال'));
}

/* T5 «بيت واحد لكل وظيفة»: التعديل الجماعي للأعمال في جدول «الأعمال» (#board) وحده؛ هنا رابط إليه.
   «يشمل المؤرشف» هناك يشرح الفرق بين عدد هذه القائمة (كل الحالات) وعدد الجدول (الحية وحدها) */
export function bulkOnBoardHref(params = {}) {
  const q = new URLSearchParams();
  const put = (k, v) => { if (v != null && v !== '') q.set(k, String(v)); };
  put('f_o', params.f_o); put('f_b', params.f_b);
  /* نطاق «الإدارة» يرافق الرابط: المجلس (c/council/f_c) ← f_c (تحوّله اللوحة إلى وسم xc)، والمحفظة ← f_pf */
  put('f_c', params.f_c || params.c || params.council);
  put('f_pf', params.f_pf || params.pf);
  q.set('arch', '1');
  return '#board?' + q.toString();
}
/* data-mut: في «القيادة» تُقرأ «الإدارة» بلا أفعال تعديل، واللوحة هناك للقراءة، فلا يُعرض الرابط */
function bulkOnBoardHtml(params, writable) {
  return `<p class="adm-bulk-home" data-bulk-home data-mut><a class="btn sm" href="${attr(bulkOnBoardHref(params))}" data-bulk-link>☑ تعديل جماعي في اللوحة</a>
    <small class="muted">${writable ? 'التحديد المتعدد (نقل، حالة، إسناد، تغيير الوسم، أرشفة، استعادة، حذف) في جدول «الأعمال» وحده؛ وفيه «يشمل المؤرشف» يشرح فرق العدد.' : 'جدول «الأعمال» يعرض الحية، و«يشمل المؤرشف» فيه يشرح فرق العدد.'}</small></p>`;
}

/* ─── التبويبات ذات القوائم ─── */
function listTab(ctx) {
  const { body, store, tab, writable, status, councilId, full, params } = ctx;
  const q = qBy[tab] || '';
  const c = countsFor(full, tab, councilId, MAIN_KIND[tab]);
  const segN = { '': c.total, active: c.active, paused: c.paused, archived: c.archived };
  const noun = KIND_NOUN[MAIN_KIND[tab]];
  const summary = `${count(c.total, noun)}${c.paused ? ` · ${count(c.paused, noun)} موقوفة` : ''}${c.archived ? ` · ${c.archived} ${STATUS_LABEL.archived}` : ''}`;
  body.innerHTML = `
    <div class="adm-tools">
      <input type="search" class="adm-q" value="${attr(q)}" placeholder="ابحث في «${esc(TAB_LABEL[tab])}»" aria-label="بحث في التبويب">
      <div class="adm-seg" role="group" aria-label="الحالة">
        ${STATUS_SEG.map(([k, l]) => `<button type="button" class="adm-seg-b${k === status ? ' on' : ''}" data-status="${k}" aria-pressed="${k === status}">${esc(l)} <i class="tnum">${segN[k] ?? 0}</i></button>`).join('')}
      </div>
      ${writable ? newButtons(tab) : ''}
    </div>
    <p class="adm-sum muted">${esc(summary)}${worksNote(ctx, c)}</p>
    ${tab === 'works' && ctx.boardOk ? bulkOnBoardHtml(params, writable) : ''}
    ${tab === 'structure' && writable ? '<p class="adm-extra"><button type="button" class="btn sm ghost" data-structure>🧭 الهيكلة والعملاء…</button></p>' : ''}
    ${tab === 'workbench' ? workbenchSummary(store, params) : ''}
    ${tab === 'structure' && writable && (!ctx.auth || ctx.auth.isOwner) ? '<div class="adm-setup-host og-page" id="adm-setup" tabindex="-1" data-ds-host></div><div class="adm-orgs-host og-page"></div>' : ''}
    <div class="adm-list-host"></div>`;

  const host = body.querySelector('.adm-list-host');
  const draw = () => drawList(ctx, host);
  draw();
  /* v6.71: الكيانات والأنواع ومعالج الهيكل (للمالك) */
  const oh = body.querySelector('.adm-orgs-host');
  /* S4: تحديث مشترك: القائمة والكيانات و«ترتيب بياناتك» معاً بعد أي تغيير في أيٍّ منها */
  const sh = body.querySelector('.adm-setup-host');
  const refreshAll = () => {
    draw();
    if (oh) import('../components/org-admin.js').then(m => m.renderOrgAdmin(oh, store, { onChange: refreshAll }));
    if (sh) import('../components/data-setup.js').then(m => m.renderDataSetup(sh, store, { onChange: refreshAll }));
  };
  if (oh) import('../components/org-admin.js').then(m => m.renderOrgAdmin(oh, store, { onChange: refreshAll }));
  const at0 = params.at;
  if (sh) import('../components/data-setup.js').then(m => { m.renderDataSetup(sh, store, { onChange: refreshAll }); focusAnchor(ctx.root, at0); });
  let t = null;
  body.querySelector('.adm-q').addEventListener('input', (e) => {
    clearTimeout(t);
    t = setTimeout(() => { qBy[tab] = e.target.value; draw(); }, 150);
  });
  body.querySelectorAll('[data-status]').forEach(b => b.addEventListener('click', () => {
    if (ctx.routeOf !== 'admin') { const { tab: _t, ...rest } = params; ctx.router.navigate(ctx.routeOf, { ...rest, status: b.dataset.status || '' }); }
    else ctx.router.navigate('admin', { ...params, tab, status: b.dataset.status || '' });
  }));
  body.querySelectorAll('[data-new]').forEach(b => b.addEventListener('click', () => createNew(ctx, b.dataset.new)));
  body.querySelector('[data-structure]')?.addEventListener('click', async () => {
    const { openStructure } = await import('../components/structure.js');
    openStructure(store, { onChange: () => ctx.rerender() });
  });
}
const TAB_LABEL = { structure: 'الهيكل', tags: 'الوسوم', works: 'الأعمال', workbench: 'الورشة' };

function newButtons(tab) {
  if (tab === 'structure') return '<button type="button" class="btn sm" data-new="council">＋ مجلس</button><button type="button" class="btn primary sm" data-new="portfolio">＋ محفظة</button>';
  if (tab === 'tags') return '<button type="button" class="btn primary sm" data-new="tag">＋ جديد</button>';
  if (tab === 'works') return '<button type="button" class="btn primary sm" data-new="work">＋ جديد</button>';
  if (tab === 'workbench') return '<a class="btn primary sm" href="#workbench">＋ تشكيل (في الورشة)</a>';
  return '';
}
async function createNew(ctx, what) {
  const { store, router, rerender } = ctx;
  if (what === 'council') { const m = await import('./councils.js'); return m.councilForm(store, router); }
  if (what === 'portfolio') { const m = await import('./portfolios.js'); return m.portfolioForm(store, null, rerender); }
  const { openQuickCreate } = await import('../components/quick-create.js');
  return openQuickCreate(store, router);
}

function workbenchSummary(store, params) {
  const s = store.state || {};
  const scope = adminHref('x', params).split('?')[1]?.replace(/^tab=x&?/, '') || '';
  return `<div class="adm-wb-sum">
    <span>${esc(count((s.formations || []).length, 'formation'))}</span> ·
    <span>${esc(count((s.formation_members || []).length, 'member'))}</span> ·
    <span>${esc(count((s.formation_entities || []).length, 'entity'))}</span>
    <a class="btn sm" href="#workbench${scope ? '?' + attr(scope) : ''}">🛠 افتح الورشة ←</a>
    <a class="btn sm" href="#workshops" data-adm="workshops">🧩 ورش العمل ←</a></div>`;
}

/* القائمة: صفوف بنوعها، ومجموعات قابلة للترتيب حين لا بحث ولا تصفية بالحالة */
function drawList(ctx, host) {
  const { store, tab, writable, status, councilId, full, auth } = ctx;
  const q = qBy[tab] || '';
  const rows = rowsFor(full, tab, { q, status, councilId });
  const orderOk = ORDERABLE_TABS.has(tab) && !q && !status && writable && canReorder(authOverrideOr(store, auth, ctx), 'councils').ok;
  const rowHtml = (r, orderable) => `
    <div class="adm-row${sel.has(r.kind + ':' + r.id) ? ' is-sel' : ''}" data-kind="${r.kind}" data-id="${attr(r.id)}"${orderable ? ` data-order-key="${attr(r.id)}"` : ''}>
      <span class="order-slot"></span>
      ${writable && (tab !== 'works' || !ctx.boardOk) ? `<label class="adm-ck"><input type="checkbox" data-sel="${attr(r.kind + ':' + r.id)}" data-table="${attr(r.table)}"${sel.has(r.kind + ':' + r.id) ? ' checked' : ''} aria-label="حدد «${attr(nm(r.name))}»"></label>` : ''}
      <span class="adm-main">
        <a class="adm-name" href="${attr(openHref(r))}">${esc(nm(r.name))}</a> ${badge(r.status)}
        ${r.path.length ? `<small class="adm-path">${r.path.map(x => esc(nm(x))).join(' › ')}</small>` : ''}
      </span>
      ${r.noun ? `<span class="adm-kids tnum">${esc(count(r.children, r.noun))}</span>` : '<span class="adm-kids"></span>'}
      <button type="button" class="gear-btn adm-gear" data-sheet aria-label="إجراءات «${attr(nm(r.name))}»" title="إجراءات">⚙</button>
    </div>`;
  const empty = (msg) => `<div class="tk-empty">${esc(msg)}</div>`;
  const lists = [];   /* [{ el selector, table, rows }] */
  let html = '';

  if (tab === 'structure') {
    const councils = rows.filter(r => r.kind === 'council');
    const pfs = rows.filter(r => r.kind === 'portfolio');
    const cIds = new Set(councils.map(c => sid(c.id)));
    /* محافظ بلا مجلس حي (فارغ أو محذوف أو مؤرشف) تظهر في «بلا مجلس» فلا تضيع بعد تحويل #portfolios إلى هنا */
    const orphans = pfs.filter(p => !cIds.has(p.parent));
    const oGroups = new Map();
    for (const p of orphans) { const k = p.parent || ''; if (!oGroups.has(k)) oGroups.set(k, []); oGroups.get(k).push(p); }
    const councilsHtml = councils.length ? `<div class="adm-list adm-councils" data-list="councils">${councils.map(cr => {
      const kids = pfs.filter(p => p.parent === sid(cr.id));
      const head = rowHtml(cr, orderOk);
      return `<section class="adm-node"${!orderOk ? '' : ` data-order-key="${attr(cr.id)}"`}>
        ${head.replace(` data-order-key="${attr(cr.id)}"`, '')}
        ${kids.length ? `<div class="adm-list adm-sub" data-list="pf:${attr(cr.id)}">${kids.map(p => rowHtml(p, orderOk)).join('')}</div>` : ''}
      </section>`;
    }).join('')}</div>` : '';
    const orphansHtml = orphans.length ? `<section class="adm-sec adm-orphans"><h3 class="adm-h">${councils.length ? 'بلا مجلس' : 'المحافظ'} <i class="hub-n tnum">${esc(count(orphans.length, 'portfolio'))}</i></h3>
      ${[...oGroups].map(([k, ps]) => `<div class="adm-list adm-sub" data-list="pfo:${attr(k)}">${ps.map(p => rowHtml(p, orderOk)).join('')}</div>`).join('')}</section>` : '';
    html = (councilsHtml || orphansHtml) ? councilsHtml + orphansHtml : empty(q ? 'لا نتائج بهذا البحث' : 'لا مجالس ولا محافظ هنا');
    if (orderOk && councils.length > 1) lists.push({ sel: '[data-list="councils"]', table: 'councils', rows: councils.map(r => r.row) });
    if (orderOk) for (const cr of councils) {
      const kids = pfs.filter(p => p.parent === sid(cr.id));
      if (kids.length > 1) lists.push({ sel: `[data-list="pf:${cssEsc(cr.id)}"]`, table: 'portfolios', rows: kids.map(r => r.row) });
    }
    if (orderOk) for (const [k, ps] of oGroups) if (ps.length > 1) lists.push({ sel: `[data-list="pfo:${cssEsc(k)}"]`, table: 'portfolios', rows: ps.map(r => r.row) });
  } else if (tab === 'tags') {
    const lines = rows.filter(r => r.kind === 'line'), brands = rows.filter(r => r.kind === 'brand');
    const groups = new Map();
    for (const l of lines) { const k = l.parent || '—'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(l); }
    const pfName = (id) => { const p = (full.portfolios || []).find(x => sid(x.id) === id); return p ? (p.name_ar || p.name) : 'غير مصنف'; };
    html = `<section class="adm-sec"><h3 class="adm-h">الخطوط <i class="hub-n tnum">${esc(count(lines.length, 'line'))}</i></h3>
      ${lines.length ? [...groups].map(([pf, ls]) => `<div class="adm-group"><h4 class="adm-gh">${esc(pfName(pf))}</h4>
        <div class="adm-list" data-list="ln:${attr(pf)}">${ls.map(l => rowHtml(l, orderOk)).join('')}</div></div>`).join('') : empty('لا خطوط')}
      </section>
      <section class="adm-sec"><h3 class="adm-h">البراندات <i class="hub-n tnum">${esc(count(brands.length, 'brand'))}</i></h3>
      ${brands.length ? `<div class="adm-list" data-list="brands">${brands.map(b => rowHtml(b, orderOk)).join('')}</div>` : empty('لا براندات')}</section>
      ${freeTagsSectionHtml(store)}`;
    if (orderOk) {
      for (const [pf, ls] of groups) if (ls.length > 1) lists.push({ sel: `[data-list="ln:${cssEsc(pf)}"]`, table: 'concepts', rows: ls.map(r => r.row) });
      if (brands.length > 1) lists.push({ sel: '[data-list="brands"]', table: 'brands', rows: brands.map(r => r.row) });
    }
  } else if (tab === 'works') {
    html = rows.length ? `<div class="adm-list" data-list="works">${rows.map(r => rowHtml(r, false)).join('')}</div>` : empty(q ? 'لا نتائج بهذا البحث' : 'لا أعمال');
  } else if (tab === 'workbench') {
    const groups = new Map();
    for (const f of rows) { const k = f.parent || '—'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }
    const cName = (id) => { const c = (full.concepts || []).find(x => sid(x.id) === id); return c ? (c.name || c.name_ar) : '—'; };
    html = rows.length ? [...groups].map(([cid, fs]) => `<div class="adm-group"><h4 class="adm-gh">${esc(cName(cid))}</h4>
      <div class="adm-list" data-list="fm:${attr(cid)}">${fs.map(f => rowHtml(f, orderOk)).join('')}</div></div>`).join('') : empty('لا تشكيلات');
    if (orderOk) for (const [cid, fs] of groups) if (fs.length > 1) lists.push({ sel: `[data-list="fm:${cssEsc(cid)}"]`, table: 'formations', rows: fs.map(r => r.row) });
  }
  host.innerHTML = html;
  if (tab === 'tags') bindFreeTags(host.querySelector('[data-free-tags]'), store, ctx.rerender);   /* C3 */
  for (const l of lists) {
    const el = host.querySelector(l.sel);
    if (el) wireReorderList(el, { store, table: l.table, rows: l.rows, onDone: ctx.rerender, auth: authOverrideOr(store, auth, ctx) });
  }
  wireRows(ctx, host);
  syncBulk(ctx);
}
const cssEsc = (s) => (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/["\\]/g, '\\$&');
/* صلاحية الترتيب: صريحة (للفحص) أو من المتجر */
function authOverrideOr(store, auth, ctx) {
  if (ctx.writable && auth && auth !== store.auth) return { isOwner: !!auth.isOwner, canWrite: true };
  return reorderAuth(store);
}

function wireRows(ctx, host) {
  const { store, router } = ctx;
  host.addEventListener('click', (e) => {
    const g = e.target.closest('[data-sheet]');
    if (g) {
      const row = g.closest('.adm-row');
      openObjectSheet({ store, router, kind: row.dataset.kind, id: row.dataset.id, anchor: g, auth: ctx.auth === store.auth ? null : ctx.auth, onDone: ctx.rerender });
    }
  });
  host.addEventListener('change', (e) => {
    const ck = e.target.closest('[data-sel]');
    if (!ck) return;
    const [kind, ...rest] = ck.dataset.sel.split(':');
    const key = ck.dataset.sel;
    if (ck.checked) sel.set(key, { kind, id: rest.join(':'), table: ck.dataset.table }); else sel.delete(key);
    ck.closest('.adm-row')?.classList.toggle('is-sel', ck.checked);
    syncBulk(ctx);
  });
  /* ضغط مطوّل باللمس على الصف يقلب تحديده */
  let timer = null, sx = 0, sy = 0;
  host.addEventListener('touchstart', (e) => {
    const row = e.target.closest('.adm-row');
    if (!row || e.target.closest('a,button,input,.drag-handle')) return;
    const t = e.touches[0]; sx = t.clientX; sy = t.clientY;
    timer = setTimeout(() => {
      const ck = row.querySelector('[data-sel]');
      if (ck) { ck.checked = !ck.checked; ck.dispatchEvent(new Event('change', { bubbles: true })); try { navigator.vibrate?.(10); } catch {} }
    }, 300);
  }, { passive: true });
  host.addEventListener('touchmove', (e) => { const t = e.touches[0]; if (Math.hypot(t.clientX - sx, t.clientY - sy) > 8) clearTimeout(timer); }, { passive: true });
  host.addEventListener('touchend', () => clearTimeout(timer));
}

/* ─── شريط التحديد ─── */
function syncBulk(ctx) {
  const bar = ctx.root.querySelector('.bulk-bar');
  if (!bar) return;
  const n = sel.size;
  if (!n || !ctx.writable) { bar.hidden = true; bar.innerHTML = ''; return; }
  /* «نقل إلى…» للخطوط والأعمال وحدها (البراندات والمجالس لا تُنقل إلى محفظة) */
  const movable = [...sel.values()].some(v => v.kind === 'line' || v.kind === 'work');
  const acts = bulkActions(ctx.tab, ctx.auth).filter(a => a.id !== 'move' || movable);
  bar.hidden = false;
  bar.innerHTML = `<b class="bulk-n">محدد: ${esc(count(n, 'item'))}</b>
    <span class="bulk-acts">${acts.map(a => `<button type="button" class="btn sm${a.danger ? ' danger' : ''}" data-bulk="${a.id}">${a.icon} ${esc(a.label)}</button>`).join('')}
    <button type="button" class="btn sm ghost" data-bulk="clear">إلغاء التحديد</button></span>`;
  bar.querySelectorAll('[data-bulk]').forEach(b => b.addEventListener('click', () => runBulk(ctx, b.dataset.bulk)));
}

/* المجموعات بالنوع (والجدول للأعمال: الدفعة تُكتب على جدول واحد) */
function selGroups() {
  const g = new Map();
  for (const v of sel.values()) {
    const k = v.kind === 'work' ? `work:${v.table}` : v.kind;
    if (!g.has(k)) g.set(k, { kind: v.kind, table: v.table, ids: [] });
    g.get(k).ids.push(v.id);
  }
  return [...g.values()];
}

async function runBulk(ctx, id) {
  const { store, router } = ctx;
  if (id === 'clear') { sel.clear(); return ctx.rerender(); }
  const groups = selGroups();
  const after = () => { sel.clear(); ctx.rerender(); };
  if (['archive', 'pause', 'delete'].includes(id)) {
    for (const g of groups) {
      /* معاينة واحدة لكل نوع، بالتتابع */
      await new Promise((resolve) => {
        Promise.resolve(confirmImpact({ store, router, kind: g.kind, ids: g.ids, action: id, onDone: () => { resolve(); } }))
          .then(shown => { if (shown === false) resolve(); else if (!document.querySelector('.modal[data-open="true"]')) resolve(); else waitModal().then(resolve); })
          .catch(e => { toastError('تعذّر التنفيذ: ' + (e?.message || e)); resolve(); });
      });
    }
    return after();
  }
  if (id === 'move') return bulkMove(ctx, groups, after);
  if (id === 'retag') return bulkRetag(ctx, groups, after);
}
/* انتظار إغلاق نافذة المعاينة (تأكيد أو إلغاء) */
function waitModal() {
  return new Promise((resolve) => {
    const tick = () => document.querySelector('.modal[data-open="true"]') ? setTimeout(tick, 150) : resolve();
    setTimeout(tick, 150);
  });
}

/* نقل الأعمال إلى محفظة (المحفظة الفعلية)، أو الخطوط إلى محفظة */
function bulkMove(ctx, groups, after) {
  const { store } = ctx;
  const pfs = (store.full.portfolios || []).filter(p => !p.deleted_at && p.is_active !== false);
  if (!pfs.length) { toastInfo('لا محافظ للنقل إليها'); return; }
  openForm({
    title: 'نقل المحدد إلى محفظة',
    confirmLabel: 'انقل',
    fields: [{ name: 'pf', label: 'المحفظة', type: 'select', required: true, value: String(pfs[0].id),
      options: pfs.map(p => ({ value: String(p.id), label: p.name_ar || p.name })) }],
    confirm: async (d) => {
      /* خطة النقل الواحدة: الخط بمجلسه وأعماله، والعمل بما تحته */
      const all = groups.flatMap(g => g.ids.map(id => ({ kind: { line: 'concept', work: 'work' }[g.kind], id })));
      const fit = all.filter(x => x.kind), skipped = all.length - fit.length;
      if (fit.length && !await runMoves(store, fit, d.pf, ctx.rerender)) return false;
      if (skipped) toastInfo(`لم يُنقل ${count(skipped, 'item')}: النقل إلى محفظة للخطوط والأعمال فقط`);
      after();
    }
  });
}
/* تغيير وسم «الخط» لأعمال محددة */
function bulkRetag(ctx, groups, after) {
  const { store } = ctx;
  const lines = (store.full.concepts || []).filter(c => !c.deleted_at && c.is_active !== false);
  const works = groups.filter(g => g.kind === 'work');
  if (!works.length) { toastInfo('حدد عملاً واحداً على الأقل'); return; }
  if (!lines.length) { toastInfo('لا خطوط في هذا المجلس لنقل الأعمال إليها'); return; }
  openForm({
    title: 'تغيير الخط للأعمال المحددة',
    confirmLabel: 'غيّر',
    fields: [{ name: 'line', label: 'الخط', type: 'select', required: true, value: String(lines[0].id),
      options: lines.map(l => ({ value: String(l.id), label: l.name || l.name_ar })) }],
    confirm: async (d) => {
      try {
        let n = 0;
        await inOneOp(store, async (s) => { for (const g of works) for (const id of g.ids) { await s.actUpdate(g.table, id, { parent_id: d.line }); n++; } });
        toastSuccess(`غُيّر خط ${count(n, 'work')}`);
        after();
      } catch (e) { if (e?.code !== 'PROPOSAL_SUBMITTED') toastError('تعذّر التغيير: ' + (e?.message || e)); return false; }
    }
  });
}

/* ─── البيانات ─── */
function dataTab(ctx) {
  const { body, store, router, role, writable } = ctx;
  body.innerHTML = `
    <section class="adm-sec adm-data">
      <h3 class="adm-h">النسخ الاحتياطية وخط الأساس</h3>
      <div class="adm-btns">
        <button type="button" class="btn" id="adm-export">⇩ تصدير نسخة احتياطية</button>
        ${writable ? '<button type="button" class="btn" id="adm-import">⇪ استيراد نسخة احتياطية</button>' : ''}
        ${writable ? '<button type="button" class="btn" id="adm-baseline">🎯 خطوط الأساس واللقطات</button>' : ''}
      </div>
    </section>
    <section class="adm-sec dh-host"></section>`;
  body.querySelector('#adm-export')?.addEventListener('click', () => exportBackup(store));
  body.querySelector('#adm-import')?.addEventListener('click', () => importBackup(store, router));
  body.querySelector('#adm-baseline')?.addEventListener('click', () => pinBaseline(store, router));
  renderDataHealthPanel(body.querySelector('.dh-host'), store, router, { fixes: role.owner });
}

/* ─── الحوكمة (للمالك) ─── */
function governanceTab(ctx) {
  const { body, store, rerender } = ctx;
  const btn = (id, label, hint) => `<button type="button" class="adm-gov-b" data-gov="${id}"><b>${label}</b><small>${esc(hint)}</small></button>`;
  body.innerHTML = `
    <section class="adm-sec">
      <div class="adm-gov">
        ${btn('proposals', '📥 المقترحات', 'اعتماد أو رفض ما اقترحه المساهمون')}
        <a class="adm-gov-b" href="#admin?tab=log" data-gov-log><b>📜 سجل المنصة</b><small>من فعل ماذا، ومتى، وأين</small></a>
        ${btn('users', '👥 الصلاحيات', 'الأدوار والصفحات المسموحة لكل حساب')}
        ${btn('briefMail', '✉ الموجز بالبريد', 'إرسال الموجز وجدولته')}
        ${btn('reports', '🩺 الأخطاء والملاحظات', 'بلاغات المستخدمين وأخطاء الواجهة')}
      </div>
    </section>
    ${store.flatAvailable ? `<section class="adm-sec adm-flat">
      <label class="adm-switch"><span><b>المحفظة المسطّحة</b><small>المفهوم والمنتج وسمان على الأعمال بدل مستويين في الهيكل (للجميع)</small></span>
      <button type="button" role="switch" class="sw" id="adm-flat" aria-checked="${!!store.flat}"><span class="sw-knob"></span></button></label>
    </section>` : ''}`;
  body.querySelectorAll('[data-gov]').forEach(b => b.addEventListener('click', () => {
    const fn = govOpeners[b.dataset.gov];
    if (typeof fn === 'function') fn(); else toastInfo('غير متاح في هذا الوضع');
  }));
  body.querySelector('#adm-flat')?.addEventListener('click', () => toggleFlat(store, rerender));
}
