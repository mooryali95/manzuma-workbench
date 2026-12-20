/**
 * views/board.js  (v6.56 · v6.61)
 * v6.61: العرض الافتراضي «صفوف» (صف لكل محفظة، الأسوأ أولاً، المثبّتة ★ في الأعلى، تجميع بالمجلس اختياري)
 *   ورقائق المجالس تضبط f_c، والمصفوفة عرض ثانٍ «صفوف | مصفوفة» على الحاسوب فقط.
 *   #board?v=matrix&gc=1  — v: العرض، gc: التجميع بالمجلس.
 * «كل المحافظ»: نظرة واحدة على كل المحافظ الظاهرة.
 *   رأس بمؤشرات (المبادرات والمشاريع النشطة · المتأخر · المعرّض للخطر · التغطية بخطط)
 *   ثم مصفوفة: الصفوف محافظ تحت مجالسها، والأعمدة الخطوط (lineId) أو البراندات (brandOf)
 *   كل خلية: العدد + حلقة صحة من healthOfItem. النقر على خلية يعرض بطاقاتها أسفل المصفوفة.
 *   #board?g=line|brand&cell=PF|COL  + فلاتر الشريط الموحّد (f_c, f_pf, f_b, f_e, f_k, f_s, q)
 * يعمل في الوضعين: المسطّح وغيره (المحفظة تُقرأ من السلسلة الظاهرة pathOf في الحالتين).
 */

import { groupByEntity, entityLabeler, isTopLevel } from '../entity-group-model.js';   /* S3 */
import { entityGroupsHtml, isOwnerOf } from '../components/entity-groups.js';
import { resolveKind } from '../kind-model.js';
import { applyLevel, resolveLevel, portfoliosTitle } from '../level-model.js';   /* S2 · R1 */
import { effectiveParams } from '../scope.js';
import { portfolioFinance, groupByItem, valueCostPoints, quadrantOf, QUADRANTS, fmtPct, fmtSAR, LEVELS, AMOUNTS_ENABLED, FINANCE_PLACEHOLDER, withoutAmounts } from '../finance-model.js';   /* v6.70 */
import { todayISO, LEVEL, pathOf } from '../tasks-model.js';
import { HEALTH_LABEL } from '../health-model.js';
import { boardModel, cellTone, rowsModel, NONE, ORDER, DUE_DAYS, GROUP_BY, groupRows, orgKindMatrix } from '../board-model.js';
import { getPinned } from '../scope-model.js';
import { count } from '../ar.js';
import { parseScoped, rememberScope, serializeFilters, activeCount, filterBarHtml, bindFilterBar } from '../filters.js';
import { prependHubTabs, isLeadView } from '../components/hub-tabs.js';
import { dualDate, pageDate } from '../dates.js';
import { workBadgesFor } from '../components/work-badges.js';
import { cxTagHtml } from '../components/context-bar.js';   /* R3 */   /* V3 */
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

/* v6.61: النموذج نُقل إلى board-model.js؛ يُعاد تصديره هنا للتوافق */
export { boardModel, cellTone } from '../board-model.js';

/* ─── الرسم ───────────────────────────────────────────────────── */
const isNarrow = () => { try { return !!globalThis.matchMedia?.('(max-width: 640px)').matches; } catch { return false; } };

/* شريط صحة مكدّس (عرض كل جزء بنسبته) */
function healthBar(h, total, cls = '') {
  if (!total) return `<span class="bd-bar empty ${cls}" aria-hidden="true"></span>`;
  const lab = ORDER.filter(k => h[k]).map(k => `${HEALTH_LABEL[k]} ${h[k]}`).join('، ');
  return `<span class="bd-bar ${cls}" role="img" aria-label="${attr(lab)}" title="${attr(lab)}">${ORDER.filter(k => h[k]).map(k =>
    `<i class="${k}" style="flex:${h[k]}"></i>`).join('')}</span>`;
}

/* v6.70: أعمدة اختيارية (في الرابط: cols=spend,red,value) */
/* v6.71: عمود الصرف٪ (مشتق من المبالغ) يغيب حتى الربط برؤية */
const FIN_COLS = [...(AMOUNTS_ENABLED ? [['spend', 'الصرف٪']] : []), ['red', 'مخاطر حمراء'], ['value', 'القيمة']];
const colsOf = (params) => new Set(String(params.cols || '').split(',').filter(k => FIN_COLS.some(([c]) => c === k)));

import { leadTallyLine } from '../exec-summary-model.js';
import { renderWorksTable } from '../components/works-table.js';   /* R5 */

export function renderBoard(root, store, router, params = {}, opts = {}) {
  const lead = isLeadView(opts);   /* R2: «القيادة» بطاقات وملخص بلا أدوات؛ «التشغيل» الأدوات كاملة */
  const f = parseScoped(params);
  const view = params.v === 'value' ? 'value' : params.v === 'xmatrix' ? 'xmatrix' : params.v === 'matrix' && !isNarrow() ? 'matrix' : 'rows';
  /* v6.71: تجميع الصفوف بالكيان أو نوع المجلس أو نوع المحفظة (g=org|ckind|pkind) */
  const gby = store.orgsEnabled && GROUP_BY[params.g] ? params.g : '';
  const gc = params.gc === '1' && !gby;
  const today = todayISO();
  const cols = colsOf(params);
  const finOn = store.financeEnabled || store.risksEnabled;
  const keep = () => ({ v: view === 'rows' ? '' : view, gc: gc ? '1' : '', g: params.g === 'brand' ? 'brand' : gby, cols: [...cols].join(',') });
  const nav = (nf, extra = {}) => router.navigate('board', { ...serializeFilters(nf), ...keep(), ...extra });

  const pinned = getPinned({ portfolios: store.full?.portfolios || [] });
  const R = rowsModel(store, f, { pinned, groupByCouncil: gc, today });
  const t = R.total;

  /* الرأس: شريط صحة إجمالي ومؤشرات */
  const kpiHtml = `<div class="bd-agg">${healthBar(t, t.n, 'big')}
    <div class="bd-legend">${ORDER.map(h => `<span><i class="bd-dot ${h}"></i>${HEALTH_LABEL[h]} <b class="tnum">${t[h] ?? 0}</b></span>`).join('')}</div></div>
  <div class="bd-kpis" data-one-works="${t.n}" data-one-late="${t.late}" data-one-at_risk="${t.at_risk}">
    <div class="bd-kpi"><b class="tnum">${t.portfolios}</b><span>المحافظ</span><small>${count(t.n, 'work')} قيد التنفيذ${t.loose ? ` · ${t.loose} بلا محفظة` : ''}</small></div>
    <div class="bd-kpi late"><b class="tnum">${t.late}</b><span>${HEALTH_LABEL.late}</span></div>
    <div class="bd-kpi"><b class="tnum">${t.coverage == null ? '—' : t.coverage + '٪'}</b><span>التغطية</span><small>بخطة في المخطِّط</small></div>
    <div class="bd-kpi"><b class="tnum">${t.due}</b><span>مستحق خلال ${DUE_DAYS} يوماً</span></div>
    <div class="bd-kpi dec"><b class="tnum">${t.decisions}</b><span>قرارات منتظرة</span><small>على الأعمال</small></div>
  </div>`;

  /* رقائق المجالس: اختيار واحد يضبط f_c */
  const selC = f.c.length === 1 && !f._cFromO ? f.c[0] : null;
  /* S2: الرقائق داخل المستوى (applyLevel)، ولا رقاقة لمجلس من كيان آخر */
  const lvData = store.orgsEnabled ? applyLevel(store.full, resolveLevel('board', effectiveParams(params), store.full)) : null;
  const chipCouncils = R.councils.filter(c => !lvData || lvData.has(c.id));
  const chips = chipCouncils.length || selC ? `<div class="bd-chiprow" role="group" aria-label="المجلس">
    <button type="button" class="bd-cchip${!selC ? ' on' : ''}" data-c="" aria-pressed="${!selC}">الكل</button>
    ${chipCouncils.filter(c => c.id).map(c => `<button type="button" class="bd-cchip${selC === c.id ? ' on' : ''}" data-c="${attr(c.id)}" aria-pressed="${selC === c.id}">${c.color ? `<i class="bd-dot" style="background:${attr(c.color)}"></i>` : ''}${esc(c.name)} <small class="tnum">${c.n}</small></button>`).join('')}
  </div>` : '';

  const tools = `<div class="bd-tools">
    <div class="bd-group bd-views" role="group" aria-label="العرض">
      <button type="button" class="bd-g${view === 'rows' ? ' on' : ''}" data-v="rows" aria-pressed="${view === 'rows'}">صفوف</button>
      <button type="button" class="bd-g${view === 'matrix' ? ' on' : ''}" data-v="matrix" aria-pressed="${view === 'matrix'}">مصفوفة</button>
      ${store.orgsEnabled ? '<a class="bd-g" href="#lenses?lv=pf" data-compare-link>مقارنة الكيانات</a>' : ''}
      ${finOn ? `<button type="button" class="bd-g${view === 'value' ? ' on' : ''}" data-v="value" aria-pressed="${view === 'value'}">مصفوفة القيمة مقابل التكلفة</button>` : ''}
    </div>
    ${view === 'rows' ? `<label class="bd-gc"><input type="checkbox" class="bd-gc-in"${gc ? ' checked' : ''}> تجميع بالمجلس</label>` : ''}
    ${view === 'rows' && store.orgsEnabled ? `<label class="bd-gc bd-gby">تجميع حسب:
      <select class="bd-gby-in" aria-label="تجميع حسب"><option value="">—</option>${Object.entries(GROUP_BY).filter(([k]) => k !== 'ckind').map(([k, l]) => `<option value="${k}"${gby === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>${store.orgsEnabled ? ' <a class="bd-gc" href="#lenses?lv=council" data-ckind-link>المجالس بالنوع ←</a>' : ''}` : ''}
    ${view === 'rows' && finOn ? `<div class="bd-cols" role="group" aria-label="أعمدة إضافية">${FIN_COLS.map(([k, l]) =>
      `<label class="bd-gc"><input type="checkbox" data-col="${k}"${cols.has(k) ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</div>` : ''}
  </div>`;

  /* v6.70: المالية لكل صف (المبالغ لمن يملك «المالية» فقط) */
  const finIdx = store.financeIndex, riskIdx = groupByItem(store.full?.risks || []);
  const finOf = (r) => withoutAmounts(portfolioFinance(r.works || [], finIdx, riskIdx, { canFinance: store.canFinance }));
  const finCells = (r) => {
    if (!cols.size) return '';
    const F = finOf(r);
    return `${cols.has('spend') ? `<span class="bd-r-fin tnum" data-col="spend"><em>الصرف٪</em>${esc(fmtPct(F.pct))}</span>` : ''}
      ${cols.has('red') ? `<span class="bd-r-fin tnum${F.redRisks ? ' on' : ''}" data-col="red"><em>مخاطر حمراء</em>${F.redRisks}</span>` : ''}
      ${cols.has('value') ? `<span class="bd-r-fin" data-col="value"><em>القيمة</em>${AMOUNTS_ENABLED && store.canFinance && F.valueAmount ? esc(fmtSAR(F.valueAmount)) : (F.valueLevels.high ? esc(LEVELS.high) + ' ' + F.valueLevels.high : '—')}</span>` : ''}`;
  };

  let body;
  if (view === 'value') body = valueMatrixHtml(store, R.rows.flatMap(r => r.works || []), finIdx);
  else if (view === 'matrix') body = matrixHtml(store, f, params, today);
  else if (view === 'xmatrix') body = orgMatrixHtml(store, R.rows);
  else if (!R.rows.length) body = `<div class="bd-empty"><p>لا محافظ ${activeCount(f) ? 'تطابق الفلاتر' : 'ظاهرة في هذا النطاق'}.</p><small>غيّر المجلس أو امسح البحث.</small></div>`;
  else {
    /* S3 (R3): «نمو · منظومة» حين يتكرر اسم المحفظة في أكثر من كيان (في القمة) */
    const lab = isTopLevel(store, 'board', params, effectiveParams(params)) ? entityLabeler(R.rows.filter(r => !r.synthetic), r => r.name, r => r.councilId, store.full) : null;
    const nameOf = (r) => (lab && !r.synthetic ? lab(r) : r.name);
    const rowHtml = (r) => `<div class="bd-li" role="listitem"><a class="bd-row${r.synthetic ? ' loose' : ''}" href="${attr(r.href)}"${r.synthetic ? ' title="أعمال تحت المجلس أو مفهوم بلا محفظة — تُفتح في الشجرة الكبرى"' : ''}>
      <span class="bd-r-name">${r.pinned ? '<span class="bd-star" aria-label="مثبّتة">★</span>' : ''}<i class="bd-dot" style="${r.color ? `background:${attr(r.color)}` : ''}"></i><b>${esc(nameOf(r))}</b>${gc ? '' : `<small>${esc(r.councilName)}</small>`}</span>
      <span class="bd-r-health">${healthBar(r.health, r.n)}<small class="tnum">${r.n}</small></span>
      <span class="bd-r-late tnum${r.late ? ' on' : ''}" title="${HEALTH_LABEL.late}"><em>${HEALTH_LABEL.late}</em>${r.late}</span>
      <span class="bd-r-cov tnum" title="تغطية الخطط"><em>التغطية</em>${r.coverage == null ? '—' : r.coverage + '٪'}</span>
      <span class="bd-r-due tnum" title="مستحق خلال ${DUE_DAYS} يوماً"><em>مستحق</em>${r.due}</span>
      <span class="bd-r-dec tnum${r.decisions ? ' on' : ''}" title="قرارات منتظرة"><em>قرارات</em>${r.decisions}</span>
      <span class="bd-r-upd"><em>آخر تحديث</em>${r.updated ? esc(dualDate(r.updated, { year: false })) : '—'}</span>
      ${finCells(r)}
    </a></div>`;
    const head = `<div class="bd-rhead" aria-hidden="true"><span>المحفظة</span><span>الصحة</span><span>${HEALTH_LABEL.late}</span><span>التغطية</span><span>مستحق ${DUE_DAYS} يوماً</span><span>قرارات</span><span>آخر تحديث</span>${FIN_COLS.filter(([k]) => cols.has(k)).map(([, l]) => `<span>${esc(l)}</span>`).join('')}</div>`;
    const list = (rows) => `<div class="bd-rows" role="list">${rows.map(rowHtml).join('')}</div>`;
    const groups = gby ? groupRows(store, R.rows, gby) : R.groups;
    /* S3 (R2): في «منظومة قيمة» بلا تجميع صريح: الكيان ثم نوع المحفظة، و«بلا كيان» آخراً */
    const top = !gby && !gc && isTopLevel(store, 'board', params, effectiveParams(params));
    const pfRow = (id) => (store.full?.portfolios || []).find(p => String(p.id) === String(id));
    const LOOSE_KIND = '_loose';   /* صفوف «بلا محفظة» في دلوها لا تحت «بلا نوع» */
    const eg = top ? groupByEntity(R.rows, r => r.councilId, store.full, { extraKinds: [{ id: LOOSE_KIND, label: 'أعمال بلا محفظة' }], getKind: (r, c) => r.synthetic ? LOOSE_KIND : resolveKind('portfolio', pfRow(r.id), { kinds: store.full?.portfolio_kinds || [], council: c }) }) : null;
    body = `<div class="bd-rowsbox" data-fincols="${cols.size}"${gby ? ` data-gby="${gby}"` : ''}${eg ? ' data-gby="entity"' : ''}>${head}${eg
      ? entityGroupsHtml(eg, (rows) => list(rows), { isOwner: isOwnerOf(store) })
      : groups
      ? groups.map(g => `<h2 class="bd-ghead">${esc(g.name)} <small class="tnum">${g.rows.length}</small></h2>${list(g.rows)}`).join('')
      : list(R.rows)}</div>`;
  }

  if (lead) {
    /* R2: «القيادة»: ملخص المستوى وبطاقة لكل محفظة (للقراءة): لا مبدّل عرض ولا خانات ولا فلاتر ولا أعمدة */
    const cards = R.rows.filter(r => !r.synthetic);
    root.innerHTML = `<section class="bd-page lead-page" data-lead-page="board">
    <header class="bd-head">
      <div><h1>${esc(store.orgsEnabled ? portfoliosTitle(store.full, resolveLevel('board', effectiveParams(params), store.full)) : 'كل المحافظ')}</h1><p class="bd-date">${esc(pageDate(today))}</p></div>
    </header>
    <p class="lead-summary" data-lead-summary>${esc(leadTallyLine(t))}</p>
    ${kpiHtml}
    ${cards.length ? `<ul class="lead-cards">${cards.map(r => `<li><a class="lead-card" href="${attr(r.href)}" data-lead-card="${attr(r.id)}" data-dr="${attr('pf:' + r.id)}">
      <span class="lead-card-head"><b>${esc(r.name)}</b><small>${esc(r.councilName || '')}</small></span>
      ${healthBar(r.health, r.n)}
      <span class="lead-card-facts tnum">${count(r.n, 'work')} · ${HEALTH_LABEL.late} ${r.late} · قرارات ${r.decisions}</span>
    </a></li>`).join('')}</ul>` : '<div class="bd-empty"><p>لا محافظ ظاهرة في هذا النطاق.</p></div>'}
  </section>`;
    prependHubTabs(root, store);
    return;
  }
  root.innerHTML = `<section class="bd-page">
    <header class="bd-head">
      <div><h1>${esc(store.orgsEnabled ? portfoliosTitle(store.full, resolveLevel('board', effectiveParams(params), store.full)) : 'كل المحافظ')}</h1><p class="bd-date">${esc(pageDate(today))}</p></div>
      ${tools}
    </header>
    ${kpiHtml}
    ${chips}
    ${filterBarHtml(store, f, { fields: view === 'matrix' ? ['o', 'c', 'pf', 'b', 'e'] : ['o', 'b', 'e'], count: R.rows.length, total: null })}
    ${view === 'rows' ? '<div class="wt-host" data-wt-host></div><h2 class="wt-h bd-pf-h">المحافظ</h2>' : ''}
    ${body}
  </section>`;
  prependHubTabs(root, store);
  /* R5 «مكتب التشغيل»: جدول الأعمال القابل للتحرير (التشغيل وحده؛ «القيادة» عادت أعلاه) */
  { const wh = root.querySelector('[data-wt-host]'); if (wh) renderWorksTable(wh, store, router, params); }

  bindFilterBar(root, f, (nf) => nav(nf));
  root.querySelectorAll('.bd-cchip').forEach(b => b.addEventListener('click', () => {
    const c = b.dataset.c;
    const nc = c && selC !== c ? [c] : [];
    /* «الكل» يمحو النطاق المحفوظ كي لا يُستعاد؛ والمحفظة من مجلس آخر تُسقط */
    const pfIn = (id) => { const n = store.hierarchy.nodes.get('portfolio:' + id); return n && pathOf(store.hierarchy.nodes, n.key).some(x => x.level === 'council' && nc.includes(String(x.id))); };
    /* S2: الرقائق فلتر داخل المستوى: الكيان والبراند يبقيان (المستوى لا يتغيّر إلا من الشريط) */
    const nf = { ...f, c: nc, pf: nc.length ? f.pf.filter(pfIn) : [] };
    if (f._cFromO) delete nf._cFromO;
    rememberScope(nf);
    nav(nf);
  }));
  root.querySelectorAll('.bd-views .bd-g').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.v !== view) nav(f, { v: ['matrix', 'value', 'xmatrix'].includes(b.dataset.v) ? b.dataset.v : '', cell: '', g: b.dataset.v === 'matrix' ? '' : gby });
  }));
  root.querySelectorAll('[data-col]').forEach(c => c.tagName === 'INPUT' && c.addEventListener('change', () => {
    const next = new Set(cols); c.checked ? next.add(c.dataset.col) : next.delete(c.dataset.col);
    nav(f, { cols: [...next].join(',') });
  }));
  root.querySelector('.bd-gc-in')?.addEventListener('change', (e) => nav(f, { gc: e.target.checked ? '1' : '', g: '' }));
  root.querySelector('.bd-gby-in')?.addEventListener('change', (e) => nav(f, { g: e.target.value, gc: '' }));
  if (view === 'matrix') bindMatrix(root, router, f, params, keep);
}

/* ─── v6.71: المقارنة الأفقية — الكيانات × أنواع المحافظ (مثل «كل محافظ النمو»)، الخلية صحة ─── */
function orgMatrixHtml(store, rows) {
  const M = orgKindMatrix(store, rows);
  if (!M.rows.length || !M.cols.length) return '<div class="bd-empty"><p>لا كيانات بعد.</p><small>رتّب الهيكل من «الإدارة ← الهيكل ← معالج الهيكل».</small></div>';
  const head = `<tr><th scope="col" class="bd-corner">الكيان</th>${M.cols.map(c => `<th scope="col" data-kind="${attr(c.id)}">${c.color ? `<i class="bd-dot kind-${attr(c.color)}"></i>` : ''}محافظ ${esc(c.name)}</th>`).join('')}</tr>`;
  const body = M.rows.map(r => `<tr data-org="${attr(r.id)}"><th scope="row"><a href="${r.id.startsWith('_') ? '#board' : '#org?o=' + attr(encodeURIComponent(r.id))}">${esc(r.name)}</a></th>${M.cols.map(c => {
    const x = r.cells.get(c.id);
    if (!x) return `<td class="xm-cell is-empty" data-cell="${attr(c.id)}">—</td>`;
    const lab = `${HEALTH_LABEL[x.dot] || ''}${x.score != null ? ` · ${x.score}٪ على المسار` : ''} · ${count(x.n, 'work')}`;
    return `<td class="xm-cell" data-cell="${attr(c.id)}" data-dot="${attr(x.dot)}" title="${attr(x.pfs.map(p => p.name).join('، '))}">
      <a href="${x.pfs.length === 1 ? '#portfolio?pf=' + attr(encodeURIComponent(x.pfs[0].id)) : '#board?' + attr(new URLSearchParams({ ...(r.id.startsWith('_') ? {} : { f_o: r.id }), f_pf: x.pfs.map(p => p.id).join(',') }))}" aria-label="${attr(r.name + ' · ' + c.name + ': ' + lab)}">
        <i class="bd-hdot ${attr(x.dot)}" aria-hidden="true"></i><b class="tnum">${x.score == null ? '—' : x.score + '٪'}</b><small class="tnum">${x.n}</small></a></td>`;
  }).join('')}</tr>`).join('');
  return `<section class="xm card" aria-label="مقارنة الكيانات بأنواع المحافظ">
    <h2 class="vm-h">مقارنة الكيانات <small>(Entities × portfolio kinds)</small></h2>
    <div class="xm-wrap"><table class="xm-table">${head}${body}</table></div>
    <p class="vm-note">الخلية: أسوأ حالة صحة، ونسبة الأعمال على المسار، وعدد الأعمال.</p>
  </section>`;
}

/* ─── v6.70: مصفوفة القيمة مقابل التكلفة (SVG، المحور الأفقي من اليمين: تكلفة أعلى إلى اليسار) ─── */
function valueMatrixHtml(store, works, finIdx) {
  /* v6.71: محور التكلفة من المبالغ، ومصدرها «رؤية» */
  if (!AMOUNTS_ENABLED) return `<div class="bd-empty" data-fin-placeholder><p>مصفوفة القيمة مقابل التكلفة تحتاج الأرقام المالية.</p><small>${esc(FINANCE_PLACEHOLDER)}</small></div>`;
  const pts = valueCostPoints(works, finIdx, { canFinance: store.canFinance });
  if (!pts.length) return '<div class="bd-empty"><p>لا أعمال لها ميزانية أو قيمة في هذا النطاق.</p><small>تُضاف من تبويب «المالية والمخاطر» في صفحة العمل.</small></div>';
  const W = 600, H = 400, P = 40;
  const x = (p) => W - P - p.nx * (W - 2 * P);   /* RTL: التكلفة تزيد نحو اليسار */
  const y = (p) => H - P - p.ny * (H - 2 * P);
  const q = (k, tx, ty, anchor) => `<text class="vm-q" x="${tx}" y="${ty}" text-anchor="${anchor}">${esc(QUADRANTS[k])}</text>`;
  const dots = pts.map(p => `<a href="#item?id=${attr(encodeURIComponent(p.id))}"><circle class="vm-dot" data-q="${quadrantOf(p)}" cx="${x(p).toFixed(1)}" cy="${y(p).toFixed(1)}" r="7"><title>${esc(p.name)} · ${esc(QUADRANTS[quadrantOf(p)])}</title></circle></a>`).join('');
  return `<section class="vm card" aria-label="مصفوفة القيمة مقابل التكلفة">
    <h2 class="vm-h">مصفوفة القيمة مقابل التكلفة <small>(Value vs cost)</small></h2>
    <svg class="vm-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${attr(pts.length + ' نقطة')}" preserveAspectRatio="xMidYMid meet">
      <rect class="vm-bg" x="${P}" y="${P}" width="${W - 2 * P}" height="${H - 2 * P}"></rect>
      <line class="vm-mid" x1="${W / 2}" y1="${P}" x2="${W / 2}" y2="${H - P}"></line>
      <line class="vm-mid" x1="${P}" y1="${H / 2}" x2="${W - P}" y2="${H / 2}"></line>
      ${q('quick', W - P - 8, P + 18, 'end')}${q('strategic', P + 8, P + 18, 'start')}${q('rethink', W - P - 8, H - P - 8, 'end')}${q('avoid', P + 8, H - P - 8, 'start')}
      <text class="vm-axis" x="${W / 2}" y="${H - 10}" text-anchor="middle">التكلفة ${store.canFinance ? '(الميزانية)' : '(الصرف٪)'} ←</text>
      <text class="vm-axis" x="${W - 12}" y="${H / 2}" text-anchor="middle" transform="rotate(-90 ${W - 12} ${H / 2})">القيمة ↑</text>
      ${dots}
    </svg>
    <p class="vm-note">${esc(count(pts.length, 'work'))} · القيمة النوعية (عالٍ/متوسط/منخفض) والمبلغ يُرتّبان على المحور نفسه.</p>
  </section>`;
}

/* ─── المصفوفة (العرض الثاني، كما كانت في v6.56) ─────────────────── */
function matrixHtml(store, f, params, today) {
  const lvQs = (f.o?.length === 1 ? "&f_o=" + encodeURIComponent(f.o[0]) : "") + (f.b?.length === 1 ? "&f_b=" + encodeURIComponent(f.b[0]) : "");   /* S2: الرابط يحمل المستوى */
  const group = params.g === 'brand' ? 'brand' : 'line';
  const M = boardModel(store, f, group, today);
  const [selPf, selCol] = String(params.cell || '').split('|');
  const toggle = `<div class="bd-group" role="group" aria-label="تجميع حسب">
    <span>تجميع حسب:</span>
    <button type="button" class="bd-g bd-mg${group === 'line' ? ' on' : ''}" data-g="line" aria-pressed="${group === 'line'}">الخط</button>
    <button type="button" class="bd-g bd-mg${group === 'brand' ? ' on' : ''}" data-g="brand" aria-pressed="${group === 'brand'}">البراند</button>
  </div>`;
  if (!M.councils.length) return toggle + `<div class="bd-empty"><p>لا محافظ ظاهرة في هذا النطاق.</p><small>غيّر المجلس أو المحفظة من شريط الفلترة.</small></div>`;
  const ring = (c) => {
    const deg = (h) => Math.round(360 * c[h] / c.n);
    let acc = 0;
    const stops = ORDER.map(h => { const a = acc; acc += deg(h); return `var(--bd-${h}) ${a}deg ${acc}deg`; }).join(',');
    return `<span class="bd-ring" style="background:conic-gradient(${stops})" aria-hidden="true"></span>`;
  };
  const head = `<tr><th scope="col" class="bd-corner">المحفظة</th>${M.cols.map(c =>
    `<th scope="col"${c.key === NONE ? ' class="bd-none"' : ''}>${c.color ? `<i class="bd-dot" style="background:${attr(c.color)}"></i>` : ''}${esc(c.name)}${c.isDefault ? ' <small>(افتراضي)</small>' : ''}</th>`).join('')}<th scope="col">المجموع</th></tr>`;
  const rows = M.councils.map(cg => `
    <tr class="bd-council"><th colspan="${M.cols.length + 2}" scope="rowgroup">${esc(cg.name)}</th></tr>
    ${cg.rows.map(r => `<tr>
      <th scope="row"${r.pf.synthetic ? ' class="bd-loose"' : ''}><a href="${r.pf.synthetic ? attr('#tree?mode=big' + lvQs + (r.pf.councilId ? '&f_c=' + encodeURIComponent(r.pf.councilId) : '')) : '#portfolio?pf=' + attr(encodeURIComponent(r.pf.id))}">${esc(r.pf.name)}</a></th>
      ${M.cols.map(c => {
        const cell = r.cells.get(c.key);
        if (!cell) return '<td class="bd-cell empty">·</td>';
        const on = String(r.pf.id) === selPf && c.key === selCol;
        const lab = `${r.pf.name} · ${c.name}: ${cell.n}، ${ORDER.filter(h => cell[h]).map(h => `${HEALTH_LABEL[h]} ${cell[h]}`).join('، ')}`;
        return `<td class="bd-cell ${cellTone(cell)}${on ? ' on' : ''}"><button type="button" data-cell="${attr(r.pf.id + '|' + c.key)}" aria-pressed="${on}" title="${attr(lab)}" aria-label="${attr(lab)}">${ring(cell)}<b class="tnum">${cell.n}</b></button></td>`;
      }).join('')}
      <td class="bd-total tnum">${r.total || '—'}</td>
    </tr>`).join('')}`).join('');
  const matrix = !M.items.length
    ? `<div class="bd-empty"><p>لا مبادرات ولا مشاريع ${activeCount(f) ? 'تطابق الفلاتر' : 'في هذه المحافظ بعد'}.</p></div>`
    : `<div class="bd-scroll" tabindex="0" role="region" aria-label="مصفوفة المحافظ"><table class="bd-matrix">${head}${rows}</table></div>`;
  return toggle + matrix + cardsHtml(store, M, selPf, selCol, group);
}

function bindMatrix(root, router, f, params, keep) {
  const go = (extra) => router.navigate('board', { ...serializeFilters(f), ...keep(), ...extra });
  root.querySelectorAll('.bd-mg').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.g !== (params.g === 'brand' ? 'brand' : 'line')) go({ g: b.dataset.g === 'brand' ? 'brand' : '', cell: '' });
  }));
  root.querySelectorAll('.bd-cell button').forEach(b => b.addEventListener('click', () => {
    const same = b.dataset.cell === params.cell;
    go({ cell: same ? '' : b.dataset.cell });
    if (!same) requestAnimationFrame(() => root.querySelector('.bd-cards')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }));
  root.querySelector('.bd-clear')?.addEventListener('click', () => go({ cell: '' }));
}

/* بطاقات الخلية المختارة: المبادرة ومشاريعها شريطاً مضغوطاً، ووسوم الخط والبراند */
function cardsHtml(store, M, selPf, selCol, group) {
  if (!selPf) return `<p class="bd-hint">اختر خلية لعرض مبادراتها ومشاريعها.</p>`;
  const list = M.items.filter(x => String(x.pf.id) === selPf && x.col === selCol);
  const col = M.cols.find(c => c.key === selCol);
  const pfName = list[0]?.pf.name || store.hierarchy.nodes.get('portfolio:' + selPf)?.name || '';
  const head = `<div class="bd-cards-head"><h2>${esc(pfName)} · ${esc(col?.name || '')} <small class="tnum">(${list.length})</small></h2>
    <button type="button" class="btn btn-ghost btn-sm bd-clear">إغلاق</button></div>`;
  if (!list.length) return `<section class="bd-cards">${head}<div class="bd-empty"><p>لا عناصر في هذه الخلية.</p></div></section>`;
  const brands = new Map((store.brands || []).map(b => [String(b.id), b]));
  const inCell = new Set(list.map(x => x.node.key));
  const chips = (it) => {
    const n = it.node, b = it.brandId != null ? brands.get(String(it.brandId)) : null;
    return `${n.lineName ? `<span class="bd-chip line">الخط: ${esc(n.lineName)}</span>` : ''}${b ? `<span class="bd-chip brand" style="--chip:${attr(b.color || 'var(--ink-3)')}"><i class="bd-dot" style="background:var(--chip)"></i>${esc(b.name)}</span>` : ''}`;
  };
  /* R3: النوع والحالة شارتان تضبطان رقاقة السياق (النوع/الحالة صارا في شريط السياق وحده) */
  const badge = (h) => h === 'noplan' ? `<span class="bd-badge ${h}">${HEALTH_LABEL[h]}</span>` : cxTagHtml('s', h, HEALTH_LABEL[h], h === 'paused' ? 'badge-paused' : 'bd-badge ' + h);
  /* المشاريع التي أبوها مبادرة في الخلية نفسها تُعرض داخلها */
  const children = new Map();
  for (const it of list) {
    if (it.node.kind === 'project' && inCell.has(it.node.parentKey)) {
      if (!children.has(it.node.parentKey)) children.set(it.node.parentKey, []);
      children.get(it.node.parentKey).push(it);
    }
  }
  const tops = list.filter(it => !(it.node.kind === 'project' && inCell.has(it.node.parentKey)))
    .sort((a, b) => ORDER.indexOf(a.health) - ORDER.indexOf(b.health) || String(a.node.name).localeCompare(String(b.node.name), 'ar'));
  const cards = tops.map(it => {
    const kids = children.get(it.node.key) || [];
    return `<article class="bd-card ${it.health}">
      <div class="bd-card-top">${cxTagHtml('t', it.node.kind, LEVEL[it.node.kind]?.label || '', 'bd-kind') || `<span class="bd-kind">${esc(LEVEL[it.node.kind]?.label || '')}</span>`}${badge(it.health)}</div>
      <a class="bd-card-title" href="#item?id=${attr(encodeURIComponent(it.node.id))}">${esc(it.node.name)}</a>
      <div class="bd-chips">${workBadgesFor(store.full, it.node.id)}${chips(it)}</div>
      ${kids.length ? `<div class="bd-strip" aria-label="المشاريع">${kids.map(k =>
        `<a class="bd-proj ${k.health}" href="#item?id=${attr(encodeURIComponent(k.node.id))}" title="${attr(HEALTH_LABEL[k.health])}"><i class="bd-dot ${k.health}"></i>${esc(k.node.name)}</a>`).join('')}</div>` : ''}
    </article>`;
  }).join('');
  return `<section class="bd-cards" aria-live="polite">${head}<div class="bd-grid">${cards}</div></section>`;
}
