import { resolveHome } from '../hierarchy-model.js';
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { workBadgesHtml } from '../components/work-badges.js';
import { cxTagHtml } from '../components/context-bar.js';   /* R3: شارة المجلس تضبط رقاقة السياق */
/**
 * views/councils.js  (v6.1)
 * صفحة المجالس: المستوى الأعلى فوق كل المجالس التنفيذية.
 *  - مؤشرات موحّدة عبر كل المجالس (محفظة المحافظ)
 *  - بطاقة لكل مجلس: الإنجاز، الحجم، الصحة، توزيع المحافظ
 *  - أبرز المخاطر عبر المجالس (العناصر ذات المراحل المتأخرة)
 * الدخول لمجلس يبدّل نطاق التطبيق كله إليه (الشجرة، المحافظ، الورشة).
 */

import { entityGroupsHtml, isOwnerOf, atTopLevel } from '../components/entity-groups.js';
import { ownStatus, STATUS_LABEL } from '../lifecycle-model.js';
import { openForm } from '../components/modal.js';
import { toastSuccess, toastError } from '../components/toast.js';
import { uid } from '../models.js';
import { escapeText, escapeAttr } from '../utils.js';
import { followUp } from '../decisions-model.js';
import { scopeHealth, latePhases } from '../metrics.js';
import { buildOrbit, flowSentence, planSignals } from '../orbit-model.js';
import { verdictFn, verdictOf, verdictTally, worksInCouncils, withHidden } from '../health-model.js';   /* R1: مصدر الأرقام الواحد */
import { taskInOrgScope } from '../task-pf-model.js';   /* R1: «مهامي» بالمستوى */
import { completionNote } from '../completion-sync.js';
import { renderFilterPanel } from '../components/filter-panel.js';
import { getFilter, syncFilter, saveFilter, pageFilterParams, sortCouncils, parseHash } from '../filter-model.js';
import { todayISO } from '../tasks-model.js';
import { pageDate, riyadhToday } from '../dates.js';
import { rollupProgress, progressOf, storeCtx, coverageText, pctText } from '../progress-model.js';   /* v6.58 RC-01 */
import { count, beside } from '../ar.js';
import { healthListHref } from '../dash-model.js';
import { parseScoped, serializeFilters } from '../filters.js';
import { activeFilter, taggedCouncils } from '../context-model.js';
import { seesPortfolios } from '../visible-works.js';
import { openObjectSheet } from '../components/object-sheet.js';
import { wireReorderList, reorderAuth } from '../components/reorder.js';   /* v6.65 */
import { nextOrder, canReorder } from '../order-model.js';   /* v6.62: ⚙ المجلس ← ورقة الإجراءات */
import { incomingCouncilCounts, linksOn } from '../links-model.js';   /* S-2 */
import { seatsOn } from '../seats-model.js';   /* U3 */
import { reqsOn } from '../reqs-model.js';   /* U4 */
import { prefs } from '../prefs.js';
import { isLeadView } from '../components/hub-tabs.js';   /* R2 */
import { leadTallyLine } from '../exec-summary-model.js';
import { currentScope, scopeCouncilIds, councilInScope, effectiveParams } from '../scope.js';   /* النطاق أعلى اليمين */
import { resolveLevel, TOP, nameAtLevel, brandWorks } from '../level-model.js';
import { buildCouncilCards, groupingOf, GROUPINGS, CARD_STATUS } from '../council-card-model.js';   /* Q4 */
import { councilCardHtml, groupSummaryHtml } from '../components/council-card.js';
import { requestCardCompletion, scheduleMeeting, canActOn } from '../council-card-actions.js';
import { scopeKpis, scopeVerdict, verdictLine, namedOrbit, orbitKeep } from '../components/scope-kpis.js';   /* T1 */
import { basisNote, isPendingDecision } from '../kpi-model.js';
import { basisChip, glossaryHtml } from '../components/kpi-glossary.js';
import { isDone as isDoneWork } from '../health-model.js';

const ITEM_TABLES = ['products', 'initiatives', 'projects'];
const today = () => riyadhToday();   /* v6.58: يوم الرياض لا يوم الجهاز */
const cnFilter = getFilter('councils');   /* v6.14 */
let cnSort = prefs.get('cn_sort') || 'risk';

const COLORS = [
  { value:'#8B6914', label:'ذهبي' },  { value:'#085041', label:'أخضر' },
  { value:'#3C3489', label:'بنفسجي' }, { value:'#8A2C2C', label:'عنابي' },
  { value:'#1F4E79', label:'أزرق' },  { value:'#4A4640', label:'رمادي' }
];
const ICONS = ['🏛','🎯','📣','💼','🧭','⚙','🌱','🛡','📈','🤝'];

/* ─── الحسابات ───────────────────────────────────────────────────── */
/* inBrand: على مستوى البراند تُعدّ أعماله وحدها، ومعها ما يحملها من محافظ ومفاهيم؛ فأرقام البطاقة والجملة والقائمة لشيء واحد */
function councilStats(store, council, pfId, inBrand = null, brandId = null) {
  const s = { ...store.scopeFor(council.id) };
  if (inBrand) {
    for (const tb of ITEM_TABLES) s[tb] = (s[tb] || []).filter(inBrand);
    const homes = ITEM_TABLES.flatMap(tb => s[tb].map(it => resolveHome(it, store.full)));
    const cs = new Set(homes.map(h => String(h.conceptId ?? '')));
    s.concepts = (s.concepts || []).filter(c => cs.has(String(c.id)) || String(c.brand_id ?? '') === String(brandId));
    const ps = new Set([...homes.map(h => String(h.portfolioId ?? '')), ...s.concepts.map(c => String(c.portfolio_id ?? ''))]);
    s.portfolios = (s.portfolios || []).filter(p => ps.has(String(p.id)));
  }
  if (pfId) {
    s.portfolios = (s.portfolios || []).filter(p => String(p.id) === String(pfId));
    for (const tb of ITEM_TABLES) s[tb] = (s[tb] || []).filter(it => resolveHome(it, store.full).portfolioId === String(pfId));
    s.concepts = (s.concepts || []).filter(c => String(c.portfolio_id) === String(pfId));
  }
  const t = today();
  const phasesBy = new Map();
  for (const p of s.project_phases || []) {
    const k = String(p.item_id);
    (phasesBy.get(k) || phasesBy.set(k, []).get(k)).push(p);
  }
  const items = ITEM_TABLES.flatMap(tb =>
    (s[tb] || []).filter(i => i.is_active !== false).map(i => ({ ...i, _tb: tb })));
  /* v6.58 (L-02/L-13): الإنجاز من progressOf الموحّدة (الأعمال فقط، موزوناً بالمدة، وما بلا خطة خارج المقام) */
  const ctx = storeCtx(store, t);
  /* P1a: الإنجاز والمراحل المتأخرة وأبرز المخاطر بفترة شريط السياق ووسومه كالحكم؛ وعدد الهيكل (items) كامل */
  const cx = activeFilter();
  const live = cx ? items.filter(cx) : items;
  const roll = rollupProgress(live, ctx);
  let overdue = 0, blocked = 0, done = 0;
  const risks = [];
  for (const it of live) {
    const ph = phasesBy.get(String(it.id)) || [];
    /* v6.69 (PMO-3): الموقوف لا يُعدّ في التأخر والتعثّر والمخاطر (كالمدار) */
    if (!ph.length || store.life?.isPaused?.(it._tb, it)) continue;
    const prog = progressOf(it, ctx).pct;
    const late = latePhases(ph, t).length;   /* v6.75: من metrics.js */
    overdue += late;
    if (ph.some(p => p.status === 'blocked')) blocked++;
    if (ph.every(p => p.status === 'completed')) done++;
    if (late) risks.push({ item: it, late, prog, council });
  }
  /* v6.7: ما ينتظر المجلس في اجتماعه */
  const pending = items.filter(i => (i._tb === 'projects' || i._tb === 'initiatives') && String(i.orbit_decision || '').trim()).length;
  /* v6.69 (PMO-4): تكليفات الأعمال الحية فقط، كالمدار والموجز */
  const fu = followUp(s.decisions || [], items.map(i => i.id));
  const pfs = (s.portfolios || []).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const pfCount = (pf) => (s.concepts || []).filter(c => String(c.portfolio_id) === String(pf.id) && c.is_active !== false).length;
  return {
    portfolios: pfs.map(pf => ({ pf, n: pfCount(pf) })),
    concepts: (s.concepts || []).filter(c => c.is_active !== false).length,
    products: (s.products || []).filter(i => i.is_active !== false).length,
    initiatives: (s.initiatives || []).filter(i => i.is_active !== false).length,
    projects: (s.projects || []).filter(i => i.is_active !== false).length,
    items: items.length,
    avg: roll.pct ?? 0, pct: roll.pct, coverage: roll.coverage, all: items, live,
    tracked: roll.coverage.withPlan, overdue, blocked, done, risks,
    pending, actionsOpen: fu.open.length, actionsLate: fu.overdue
  };
}

/* v6.75 (DM-01/DM-02): صحة المجلس وعدّاد تأخره من metrics.js — العدّاد نفسه في المدار والموجز */
const health = (st) => scopeHealth({ late: st.late || 0, blocked: st.blocked, overWip: st.overWip, tracked: st.tracked });

/* ─── الرسم (v6.14: لوحة قيادة) ─────────────────────────────────
   الترتيب من السؤال إلى التفصيل: جملة الحكم ← ما يحتاج انتباهك الآن
   ← أربعة مؤشرات ← المجالس (فلترة وترتيب) ← أبرز المخاطر. */
export function renderCouncils(root, store, router, access = null, opts = {}) {
  const lead = isLeadView(opts);   /* R2: «القيادة» بطاقات وملخص بلا أدوات؛ «التشغيل» الأدوات كاملة */
  syncFilter('councils');   /* الفلاتر من الرابط (fq/fs_/ff) */
  const scope = currentScope(store);
  const scopeIds = scopeCouncilIds(store, scope);
  const scoped = scopeIds.length > 0;
  const councils = scoped ? store.councils.filter(c => councilInScope(store, c.id, scopeIds)) : store.councils;
  const isOwner = !store.auth || store.auth.isOwner;
  const inTag = taggedCouncils();
  const { params } = parseHash(location.hash);
  let level = TOP;
  try { if (store.orgsEnabled) level = resolveLevel('councils', effectiveParams(params), store.full); } catch { level = TOP; }
  const inBrand = brandWorks(store.full, level);   /* مستوى البراند: أعماله وحدها في كل رقم */
  const hidden = !seesPortfolios(access);   /* P1a: بلا «المحافظ» الأعمال محجوبة: لا حكم ولا «0 متأخر» */
  const om = namedOrbit(buildOrbit(store, { type: 'all', councilIds: councils.map(c => c.id), portfolioId: scope.pfId }, Date.now(), orbitKeep(inBrand), { verdictOf: verdictFn(store) }));   /* L1: «متأخر» من الحكم الموحّد؛ P1a: وبسياق الشريط */
  const orbitBy = new Map(om.sectors.map(sc => [sc.id, sc]));
  const rows = councils.map(c => {
    const st = councilStats(store, c, scope.pfId, inBrand, level.brandId);
    const sec = orbitBy.get(c.id);
    const its = om.items.filter(i => i.council?.id === c.id);
    st.open = sec?.open || 0; st.wip = sec?.wip || 0; st.overWip = !!sec && sec.open > sec.wip;
    /* P1a: قرارات المجلس بتعريف kpi-model على أعماله المعدودة (منها المنتجات)، لا أعمال المدار وحدها */
    const cw = worksInCouncils(store, [c.id], { pfId: scope.pfId, access, level });
    st.hidden = hidden;
    st.decisions = hidden ? its.filter(i => i.decision).length : cw.filter(isPendingDecision).length;
    st.critical = its.reduce((a, i) => a + (i.criticalLate || 0), 0);
    /* R1: «متأخر» المجلس من عدّاد الحكم الواحد على أعماله (منتجات ومبادرات ومشاريع) كنظرة وكل المحافظ */
    st.late = verdictTally(store, cw, today()).late;
    return { c, st, h: health(st) };
  });
  const sum = (k) => rows.reduce((a, r) => a + r.st[k], 0);
  /* R1: أعمال النطاق وعدّاد حكمها: الأرقام نفسها في «نظرة» و«كل المحافظ» و«اليوم» */
  const scopeWorks = worksInCouncils(store, councils.map(c => c.id), { pfId: scope.pfId, access, level });
  const tally = withHidden(verdictTally(store, scopeWorks, today()), access);
  /* T1: المحدِّد الواحد؛ القرارات الرسمية = على الأعمال (المدار) + الخطة بانتظار الاعتماد */
  const K = scopeKpis(store, params);
  /* P1a: جملة الحكم الواحدة: حكم المستوى كالملخص، ونطاق المجلس أو المحفظة من العدّاد الواحد */
  const narrowed = !!scope.pfId || !!scope.councilId || (scoped && !scope.orgId && !scope.brandId);
  const ofBrand = brandWorks(store.full, level) ? nameAtLevel(store.full, level, '').replace(/ في $/, '') + ': ' : '';   /* أرقام بطاقة المجلس للبراند وحده: تسمّيه */
  const V = K && !narrowed ? K.verdict : scopeVerdict(store, councils.map(c => c.id), { pfId: scope.pfId, access, today: today(), level,
    name: nameAtLevel(store.full, level, councils.length === 1 && !scope.pfId ? councils[0].name_ar : scope.label?.text ? String(scope.label.text).replace(/^●\s*/, '') : 'المنظومة') });
  const decN = narrowed ? (hidden ? om.decisions.length : V.decisions) : K ? K.pendingDecisions : om.decisions.length;   /* T1: تعريف واحد (kpi-model)؛ P1a: ونطاق المجلس أو المحفظة بأعماله وحدها */
  const decW = narrowed ? decN : K?.decisionParts.works || 0, decP = narrowed ? 0 : K?.decisionParts.plans || 0;
  const structN = sum('items'), pfN = rows.reduce((a, r) => a + r.st.portfolios.length, 0);
  const doneN = rows.reduce((a, r) => a + r.st.all.filter(isDoneWork).length, 0);
  const structNote = K && !hidden ? basisNote(structN, tally.n, [{ n: doneN, label: 'منجزة أو مغلقة' }, { n: structN - doneN - tally.n, label: 'خارج الفترة أو الفلتر' }], 'الأعمال') : null;
  const firstLate = scopeWorks.find(w => verdictOf(store, w, today()) === 'late');
  /* v6.58: إنجاز الكل من الدالة نفسها على كل الأعمال (لا متوسط المتوسطات) */
  const rollAll = rollupProgress(rows.flatMap(r => r.st.live), storeCtx(store, today()));
  const avgAll = pctText(rollAll);
  const canWrite = store.canWrite && store.councilsEnabled;

  /* ما يحتاج انتباهك: كل بطاقة تفتح مكانها بالفلتر المناسب */
  const t0 = todayISO();
  /* R1: «مهامي» بالمستوى (taskInOrgScope: منظومة قيمة وبلا ربط ظاهرة في كل مستوى) */
  const myOpen = store.tasksEnabled ? store.tasks.filter(t => !t.done && t.link_level && taskInOrgScope(store.full, t, level)) : [];
  const myLate = myOpen.filter(t => t.due_date && t.due_date < t0).length;
  const myToday = myOpen.filter(t => t.due_date === t0).length;
  const critical = sum('critical');
  const attention = [
    { key: 'decision', n: decN, label: isOwner ? 'قرارات معلّقة' : 'قرارات معلّقة على منظومة قيمة', tone: 'decision',
      sub: decW ? `${decW} على الأعمال${decP ? ' + خطة بانتظار الاعتماد' : ''}` : decN ? 'خطة بانتظار الاعتماد' : 'لا قرارات معلّقة', go: narrowed ? 'decisions' : 'today' },
    { key: 'late', n: tally.late, label: beside(tally.late, ['عمل متأخر', 'عملان متأخران', 'أعمال متأخرة', 'عملاً متأخراً']), tone: 'danger',
      sub: tally.late ? `منها «${trimText(firstLate?.name || firstLate?.name_ar || '', 26)}»` : (tally.noplan ? `${count(tally.noplan, 'work')} بلا خطة ولا مراحل: لا حكم بالتأخير` : 'لا عمل متأخر'), go: 'late' },
    { key: 'critical', n: critical, label: 'مهام حرجة متأخرة في الخطط', tone: 'danger',
      sub: critical ? 'على المسار الحرج في المخطِّط' : (store.planSignals || !store.adapter.getPlans ? 'المسار الحرج سليم' : 'جارٍ قراءة الخطط…'), go: 'orbit' },
    ...(store.tasksEnabled ? [{ key: 'tasks', n: myLate + myToday, label: 'مهامي اليوم والمتأخرة', tone: myLate ? 'danger' : 'warn',
      sub: myLate ? `${myLate} متأخرة · ${myToday} اليوم` : (myToday ? `${myToday} لليوم` : 'لا شيء لليوم'), go: 'tasks' }] : [])
  ].filter(a => !hidden || !['decision', 'late'].includes(a.key));   /* P1a: المحجوب لا يُعرض صفراً ولا يُربط بصفحة لا يفتحها */
  const verdictHere = hidden ? `<small class="vd-flow">${escapeText(flowSentence(om, isOwner))}</small>` : verdictLine(V, flowSentence(om, isOwner));

  /* Q4: بطاقة واحدة لكل مجلس (council-card-model)؛ الترتيب من الفرز، والبحث والحالة والتجميع في النموذج */
  const grouping = groupingOf(params);
  const sorted = sortCouncils(rows, cnSort);
  const rowBy = new Map(rows.map(r => [String(r.c.id), r]));
  const cm = buildCouncilCards(store.full, { councils: sorted.map(r => r.c), level, today: today(),
    seatsOn: seatsOn(store), reqsOn: reqsOn(store), group: grouping, byEntity: store.orgsEnabled && !!store.orgs.length && atTopLevel(store) && !(canWrite && cnSort === 'order'),
    q: cnFilter.q, status: cnFilter.sets.cs || [] });
  const visible = cm.cards.map(c => rowBy.get(c.id)).filter(Boolean);
  /* v6.65: مقبض الترتيب للكاتب في فرز «الترتيب» وبلا تصفية (الترتيب يخص القائمة كاملة) */
  const orderable = canWrite && cnSort === 'order' && grouping === 'org' && !scoped && visible.length === rows.length && visible.length > 1 && canReorder(reorderAuth(store), 'councils').ok;
  const visIds = new Set(visible.map(r => r.c.id));
  const risks = rows.filter(r => visIds.has(r.c.id)).flatMap(r => r.st.risks)
    .sort((a, b) => b.late - a.late || a.prog - b.prog).slice(0, 8);
  const cardOf = new Map(cm.all.map(c => [c.id, c]));
  const toggleHref = (g) => { const p = { ...params }; if (g === 'org') delete p.cg; else p.cg = g;
    const qs = new URLSearchParams(p).toString(); return '#councils' + (qs ? '?' + qs : ''); };
  const dateStr = pageDate();   /* R1: صيغة التاريخ الواحدة (dates.js) */

  if (lead) {
    /* R2: «القيادة»: الحكم والملخص وبطاقة قراءة لكل مجلس؛ لا فرز ولا تجميع ولا فلاتر ولا ترتيب ولا «+ مجلس جديد» */
    root.innerHTML = `<section class="lead-page" data-lead-page="councils">
    <section class="db-hero">
      <div class="db-hero-text">
        <p class="db-date">${escapeText(dateStr)}</p>
        <h2 class="cn-title">المجالس</h2>
        <p class="db-verdict" role="status">${verdictHere}</p>
      </div>
    </section>
    <p class="lead-summary" data-lead-summary>${escapeText(leadTallyLine(tally))}</p>
    ${hidden ? '' : `<section class="kpi-strip cn-kpis db-kpis">
      ${kpi('أعمال', tally.n, '', 'works')}
      ${kpi('متأخر', tally.late, tally.late ? 'danger' : '', 'late')}
      ${kpi('معرّض للخطر', tally.at_risk, tally.at_risk ? 'warn' : '', 'at_risk')}
      ${kpi('قرارات معلّقة', decN, decN ? 'decision' : '', 'decisions')}
    </section>`}
    ${glossaryHtml()}
    ${visible.length ? `<ul class="lead-cards">${visible.map(r => { const cc = cardOf.get(String(r.c.id)); return `<li><a class="lead-card" href="${escapeAttr(cc?.hrefs.open || '#council?id=' + encodeURIComponent(r.c.id))}" data-lead-card="${escapeAttr(r.c.id)}">
      <span class="lead-card-head"><b>${escapeText(r.c.icon || '🏛')} ${escapeText(nm(r.c.name_ar || ''))}</b><small>${escapeText(nm(cc?.org?.name || ''))}</small></span>
      <span class="lead-card-facts tnum">${escapeText(count(r.st.portfolios.length, 'portfolio'))}${hidden ? '' : inTag && !inTag.has(String(r.c.id)) ? ' · خارج الفلتر' : ` · ${escapeText(ofBrand)}متأخر ${r.st.late} · قرارات ${r.st.decisions}`}</span>
    </a></li>`; }).join('')}</ul>` : '<div class="cn-empty idle">لا مجالس في هذا النطاق.</div>'}
    </section>`;
    return;
  }
  root.innerHTML = `
    <section class="db-hero">
      <div class="db-hero-text">
        <p class="db-date">${escapeText(dateStr)}</p>
        <h2 class="cn-title">المجالس</h2>
        <p class="db-verdict" role="status">${verdictHere}</p>
      </div>
      <div class="db-hero-actions">
        <a class="btn sm" href="#orbit">🪐 المدار</a>
        ${canWrite && isOwner ? '<button class="btn sm primary" id="cn-add">+ مجلس جديد</button>' : ''}
      </div>
    </section>

    <section class="db-attn" aria-label="يحتاج انتباهك الآن">
      ${attention.map(a => `
        <button class="db-tile ${a.n ? 't-' + a.tone : 'calm'}" data-go="${a.go}" data-flag="${a.key}" data-n="${a.n}">
          <span class="db-tile-n tnum">${a.n ? a.n : '✓'}</span>
          <span class="db-tile-l">${escapeText(a.label)}</span>
          <span class="db-tile-s">${escapeText(a.sub)}</span>
        </button>`).join('')}
    </section>

    <section class="kpi-strip cn-kpis db-kpis">
      ${hidden ? '' : kpi('أعمال', tally.n, '', 'works') + kpi('معرّض للخطر', tally.at_risk, tally.at_risk ? 'warn' : '', 'at_risk')}
      ${kpi(`متوسط الإنجاز (${coverageText(rollAll.coverage)})`, avgAll)}
      ${kpi('مراحل ومعالم متأخرة (لا أعمال)', sum('overdue'), sum('overdue') ? 'danger' : '')}
      ${kpi('مجالس تجاوزت حدّ العمل الجاري', rows.filter(r => r.st.overWip).length, rows.some(r => r.st.overWip) ? 'danger' : '')}
    </section>
    <p class="db-structure tnum">
      <span><b>${councils.length}</b> ${beside(councils.length, 'council')}</span><span><b>${pfN}</b> ${beside(pfN, 'portfolio')}</span>
      <span><b>${sum('concepts')}</b> ${beside(sum('concepts'), 'concept')}</span><span><b>${sum('products')}</b> ${beside(sum('products'), 'product')}</span>
      <span><b>${sum('initiatives')}</b> ${beside(sum('initiatives'), 'initiative')}</span><span><b>${sum('projects')}</b> ${beside(sum('projects'), 'project')}</span>
      ${basisChip(structNote)}
    </p>
    ${scoped && scope.label?.text ? `<p class="cn-note">ضمن النطاق: ${escapeText(String(scope.label.text).replace(/^●\s*/, ''))}</p>` : ''}

    <section class="db-section">
      <header class="db-sec-head">
        <h3 class="cn-h3">المجالس</h3>
        <div class="db-sort" role="group" aria-label="الترتيب">
          ${[['risk', 'الأشد أولاً'], ['progress', 'الإنجاز'], ['name', 'الاسم'], ['order', 'الترتيب']].map(([k, l]) =>
            `<button class="db-sort-btn${cnSort === k ? ' on' : ''}" data-sort="${k}" aria-pressed="${cnSort === k}">${l}</button>`).join('')}
        </div>
      </header>
      <div class="cc-bar-tools">
        <div class="db-sort" role="group" aria-label="التجميع">
          ${Object.entries(GROUPINGS).map(([k, l]) => `<a class="db-sort-btn${grouping === k ? ' on' : ''}" data-cg="${k}" href="${escapeAttr(toggleHref(k))}"${grouping === k ? ' aria-current="true"' : ''}>${l}</a>`).join('')}
        </div>
      </div>
      <div id="cn-filters"></div>
      <div class="cn-grid">
        ${cardsHtml(store, cm, rowBy, canWrite, orderable)
          || '<div class="cn-empty idle">لا مجالس تطابق الفلاتر.</div>'}
      </div>
    </section>

    ${archivedCouncilsHtml(store, canWrite)}
    ${!store.councilsEnabled ? `
      <p class="cn-note">لإضافة مجالس جديدة طبّق ترحيل قاعدة البيانات <code>supabase/migrations/v6_1_councils.sql</code> مرة واحدة.</p>` : ''}

    <section class="cn-risks">
      <h3 class="cn-h3">أبرز المخاطر${visible.length < rows.length ? ' في المجالس المعروضة' : ' عبر المجالس'}</h3>
      ${risks.length ? `<div class="cn-risk-list">${risks.map(r => riskHtml(r, store.full)).join('')}</div>`
        : '<div class="cn-empty">لا مراحل متأخرة ✓</div>'}
    </section>
  `;

  const host = root.querySelector('#cn-filters');
  if (host) {
    /* Q4: حالة البطاقة (fs_cs) والبحث (fq) في الرابط عبر مكوّن الفلترة الواحد */
    renderFilterPanel(host, { id: 'councils', state: cnFilter,
      search: { placeholder: 'ابحث باسم المجلس أو كيانه أو نوعه…' },
      flags: [],
      groups: [{ key: 'cs', label: 'الحالة', options: Object.values(CARD_STATUS)
        .map(st => ({ value: st.key, label: st.ar, count: cm.counts[st.key] })).filter(o => o.count || (cnFilter.sets.cs || []).includes(o.value)) }],
      onChange: (st) => { saveFilter('councils', st); renderCouncils(root, store, router, access, opts); }
    }).setCount(visible.length, cm.total, 'مجلس');
  }
  if (orderable) wireReorderList(root.querySelector('.cn-grid'), { store, table: 'councils', rows: store.councils.filter(c => !c._virtual),
    onDone: () => renderCouncils(root, store, router, access, opts) });
  root.querySelectorAll('[data-sort]').forEach(b => b.addEventListener('click', () => {
    cnSort = b.dataset.sort;
    prefs.set('cn_sort', cnSort);
    renderCouncils(root, store, router, access, opts);
  }));
  root.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.go === 'today') return router.navigate('today', {});   /* T1: قائمة «قرارات معلّقة» الواحدة */
    if (b.dataset.go === 'decisions') return router.navigate('orbit', serializeFilters(parseScoped(parseHash(location.hash).params || {})));   /* P1a: نطاق المجلس: قراراته في مداره */
    if (b.dataset.go === 'late') { location.hash = healthListHref('late', parseScoped(parseHash(location.hash).params || {})); return; }   /* P1a: قائمة المتأخر نفسها */
    if (b.dataset.go === 'tasks') {
      return router.navigate('tasks', pageFilterParams({ sets: { due: ['overdue', 'today'] } }));
    }
    /* يفتح المدار مفلتراً على السؤال نفسه */
    router.navigate('orbit', pageFilterParams({ flags: { [b.dataset.flag]: true } }));
  }));

  /* إشارات الخطط (المهام الحرجة) تُجلب مرة في الخلفية ثم يُعاد الرسم */
  store.loadPlanSignals(planSignals).then(fresh => {
    if (fresh && root.isConnected && root.querySelector('.db-attn') && (location.hash || '#councils').startsWith('#councils')) {
      renderCouncils(root, store, router, access, opts);
    }
  });

  /* T4: فتح المجلس = صفحته (#council?id=) */
  const enter = (id, view = 'council') => {
    if (view === 'council') return router.navigate('council', { id });
    store.setCouncil(id);
    if (view === 'admin') return router.navigate('build', { c: id });   /* v6.65؛ R5؛ T5: «إعداد الهيكل» */
    router.navigate(view);
  };
  root.querySelectorAll('[data-enter]').forEach(el =>
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-enter]') !== el || e.target.closest('[data-edit],[data-sheet],[data-cc-request],[data-cc-schedule],[data-meeting],a')) return;
      enter(el.dataset.enter, el.dataset.view || 'council');
    }));
  root.querySelectorAll('.cn-card').forEach(el =>
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target === el) enter(el.dataset.enter);
    }));
  root.querySelectorAll('[data-risk]').forEach(el =>
    el.addEventListener('click', () => {
      store.setCouncil(el.dataset.council);
      if (el.dataset.tb) router.navigate('item', { id: el.dataset.risk });
      else enter(el.dataset.council);
    }));
  root.querySelectorAll('[data-meeting]').forEach(el =>
    el.addEventListener('click', (e) => { e.stopPropagation(); router.navigate('meeting', { c: el.dataset.meeting }); }));
  /* Q4: «اطلب الإكمال» و«جدولة» */
  const again = () => { if (root.isConnected) renderCouncils(root, store, router, access, opts); };
  root.querySelectorAll('[data-cc-request]').forEach(el => el.addEventListener('click', (e) => {
    e.stopPropagation();
    const c = cardOf.get(el.dataset.ccRequest);
    if (c) requestCardCompletion(store, c, { after: again });
  }));
  root.querySelectorAll('[data-cc-schedule]').forEach(el => el.addEventListener('click', (e) => {
    e.stopPropagation();
    const c = cardOf.get(el.dataset.ccSchedule);
    if (c) scheduleMeeting(store, c, { after: again });
  }));
  root.querySelector('#cn-add')?.addEventListener('click', () => councilForm(store, router));
  root.querySelectorAll('[data-edit]').forEach(el =>
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const c = councils.find(x => x.id === el.dataset.edit);
      if (c) councilForm(store, router, c);
    }));
  /* v6.62: ⚙ المجلس يفتح ورقة الإجراءات (الحذف للمالك عبر أثر الإجراء) */
  root.querySelectorAll('[data-sheet]').forEach(el =>
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      openObjectSheet({ store, router, kind: 'council', id: el.dataset.sheet, anchor: el, onDone: () => router.refresh() });
    }));
}

/* v6.64: المجالس المؤرشفة خارج اللوحة؛ تظهر هنا بشارتها وتُستعاد أو تُحذف من ورقة إجراءاتها */
function archivedCouncilsHtml(store, canWrite) {
  const list = (store.allCouncils || []).filter(c => ownStatus(c) === 'archived');
  if (!list.length) return '';
  return `<section class="cn-archived">
      <h3 class="cn-h3">المجالس المؤرشفة <i class="hub-n tnum">${list.length}</i></h3>
      <ul class="cn-arch-list">${list.map(c => `<li class="cn-arch-row">
        <span>${escapeText(c.icon || '🏛')} ${escapeText(nm(c.name_ar || c.id))} <span class="badge-archived">مؤرشف</span></span>
        ${canWrite ? `<button class="btn-icon sm" type="button" data-sheet="${escapeAttr(c.id)}" aria-haspopup="menu" aria-label="إدارة «${escapeAttr(c.name_ar)}»" title="إدارة…">⚙</button>` : ''}
      </li>`).join('')}</ul>
    </section>`;
}

const trimText = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));

function kpi(label, value, tone = '', one = '') {
  return `<div class="kpi ${tone}"${one ? ` data-one="${escapeAttr(one)}"` : ''}><div class="kpi-label">${escapeText(label)}</div><div class="kpi-value tnum">${escapeText(String(value))}</div></div>`;
}

/* Q4: البطاقة الموحدة؛ بالكيان (رؤوس الكيانات في القمة) أو بالنوع، وملخص فوق كل مجموعة */
function cardsHtml(store, cm, rowBy, canWrite, orderable) {
  const linked = linksOn(store) ? incomingCouncilCounts(store.full) : new Map();
  const card = (cc) => {
    const r = rowBy.get(cc.id);
    if (!r) return '';
    return councilCardHtml(cc, { can: canWrite && canActOn(store, r.c), current: r.c.id === store.councilId, color: r.c.color || '',
      extra: linkedHtml(linked.get(String(r.c.id))) + (r.c._virtual ? '' : `<p class="cn-desc cx-tagrow">${cxTagHtml('c', String(r.c.id), r.c.name_ar || String(r.c.id))}</p>`) + (ownStatus(r.c) === 'paused' ? `<p class="cn-desc"><span class="badge-paused">${STATUS_LABEL.paused}</span></p>` : ''),
      tools: (canWrite && !r.c._virtual ? `<button class="btn-icon sm" data-edit="${escapeAttr(r.c.id)}" aria-label="تعديل المجلس" title="تعديل">✎</button>
        <button class="btn-icon sm" type="button" data-sheet="${escapeAttr(r.c.id)}" aria-haspopup="menu" aria-label="إدارة «${escapeAttr(r.c.name_ar)}»" title="إدارة…">⚙</button>` : '')
        + (orderable ? `<span class="order-slot"></span>` : '') })
      .replace('<article class="cn-card', orderable ? `<article data-order-key="${escapeAttr(r.c.id)}" class="cn-card` : '<article class="cn-card');
  };
  if (!cm.groups.length) return '';
  if (cm.grouping === 'type') return cm.groups.map(g => `<section class="cc-group" data-cc-group="${escapeAttr(g.key)}">
      <h4 class="cc-group-h">${escapeText(nm(g.name))} <small class="tnum">${g.cards.length}</small></h4>${groupSummaryHtml(g.summary)}${g.cards.map(card).join('')}</section>`).join('');
  if (cm.groups[0].kindGroups) {
    const byKey = new Map(cm.groups.map(g => [g.key, g]));
    const html = entityGroupsHtml(cm.groups.map(g => ({ org: g.org, key: g.key, name: g.name, kindGroups: g.kindGroups })),
      (items) => items.map(card).join(''), { isOwner: isOwnerOf(store), orgTag: 'h4', kindTag: 'h5', cls: 'cn-eg' });
    /* الملخص بعد رأس كل كيان */
    return html.replace(/(<section class="eg-org[^"]*" data-eg-org="([^"]*)">[\s\S]*?<\/h4>)/g, (m, head, key) => {
      const g = byKey.get(key.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      return head + (g ? groupSummaryHtml(g.summary) : '');
    });
  }
  return groupSummaryHtml(cm.groups[0].summary) + cm.groups[0].cards.map(card).join('');
}
const linkedHtml = (n) => n ? `<p class="cn-desc" data-linked-n="${n}" title="أعمال موطنها في مكان آخر وتعمل لهذا المجلس">🔗 ${n} ${n === 1 ? 'عمل مرتبط' : 'أعمال مرتبطة'} من خارجه</p>` : '';

function riskHtml(r, full) {
  return `
    <div class="cn-risk-entry"><button class="cn-risk" data-risk="${escapeAttr(r.item.id)}" data-tb="${r.item._tb}" data-council="${escapeAttr(r.council.id)}">
      <span class="cn-risk-council" style="--cn:${escapeAttr(r.council.color || '#8B6914')}">${escapeText(r.council.icon || '🏛')} ${escapeText(nm(r.council.name_ar))}</span>
      <span class="cn-risk-name">${escapeText(nm(r.item.name || r.item.name_ar || ''))}</span>
      <span class="cn-risk-meta tnum">${r.prog}% · <b>${r.late} متأخرة</b></span>
    </button>${workBadgesHtml(full, r.item)}</div>`;
}

export function councilForm(store, router, c = null, orgId = currentScope(store).orgId, onCreated) {
  const place = c ? c.org_id || '__general' : orgId || '';
  openForm({
    title: c ? `تعديل «${c.name_ar}»` : 'مجلس تنفيذي جديد',
    confirmLabel: c ? 'حفظ' : 'إنشاء',
    fields: [
      { name:'name_ar', label:'اسم المجلس', required:true, value:c?.name_ar || '', placeholder:'مثل: المجلس التنفيذي لمهر' },
      { name:'description_ar', label:'الوصف', type:'textarea', value:c?.description_ar || '' },
      { name:'icon', label:'الأيقونة', type:'select', value:c?.icon || '🏛', options:ICONS },
      { name:'color', label:'اللون', type:'select', value:c?.color || COLORS[0].value, options:COLORS },
      { name:'wip_limit', label:'حدّ العمل الجاري (أقصى عدد مبادرات مفتوحة)', type:'number', min:1, max:30,
        value:c?.wip_limit ?? 5, help:'تجاوزه يحمّر طرف المجلس في طوق المدار' },
      /* v6.71: الكيان ونوع المجلس (للمالك؛ القوائم من الإدارة) */
      ...(store.orgsEnabled && (!store.auth || store.auth.isOwner) ? [
        ...(store.full.features?.councilSeats ? [{ name:'seat_count', label:'عدد المقاعد', type:'number', min:1, max:30, value:c?.seat_count ?? 6 }] : []),
        ...(store.full.features?.brandJourney ? [{ name:'brand_id', label:'البراند المرتبط', type:'select', value:c?.brand_id || '',
          options:[{ value:'', label:'بلا براند' }, ...(store.brands || []).map(b => ({ value:b.id, label:b.name }))] }] : []),
        { name:'org_id', label:'الكيان المالك', type:'select', required:true, value:place, options:[{ value:'', label:'اختر الكيان أو النطاق العام' }, { value:'__general', label:'عام · منظومة قيمة' }, ...store.orgs.map(o => ({ value:o.id, label:o.name_ar }))] },
        { name:'kind', label:'نوع المجلس', type:'select', value:c?.kind || '', options:[{ value:'', label:'—' }, ...store.councilKinds.map(k => ({ value:k.id, label:k.label_ar }))] }
      ] : [])
    ],
    confirm: async (d) => {
      if (!d.name_ar?.trim()) return false;
      if ('seat_count' in d && (!Number.isInteger(+d.seat_count) || +d.seat_count < 1 || +d.seat_count > 30)) { toastError('عدد المقاعد بين ١ و٣٠'); return false; }
      const rec = {
        ...('seat_count' in d ? { seat_count: +d.seat_count } : {}),
        ...('brand_id' in d ? { brand_id: d.brand_id || null } : {}),
        name_ar: d.name_ar.trim(), description_ar: d.description_ar || null,
        icon: d.icon, color: d.color,
        /* v6.65: الترتيب بالسحب أو «أعلى/أسفل»؛ الجديد في الآخر */
        ...(c ? {} : { sort_order: nextOrder(store.allCouncils || store.councils) }),
        wip_limit: Math.min(30, Math.max(1, Number(d.wip_limit) || 5)),
        ...('org_id' in d ? { org_id: d.org_id === '__general' ? null : d.org_id, kind: d.kind || null } : {})
      };
      if ('org_id' in d && d.org_id !== '__general' && !store.orgs.some(o=>o.id===d.org_id)) return false;
      let created;
      try {
        if (c) {
          await store.actUpdate('councils', c.id, rec, `تعديل المجلس «${rec.name_ar}»`);
        } else {
          created = await store.actCreate('councils', { id: uid('council'), ...rec }, `إنشاء المجلس «${rec.name_ar}»`);
        }
        await store.logAudit({ action: c ? 'council_update' : 'council_create', entity_type:'council',
          summary_ar: `${c ? 'تعديل' : 'إنشاء'} المجلس «${rec.name_ar}»` });
        toastSuccess(c ? 'تم الحفظ' + await completionNote(store, c) : 'أُنشئ المجلس');   /* عدد المقاعد يغيّر مهمة الإكمال */
        if (created && onCreated) onCreated(created); else router.refresh();
      } catch (e) {
        if (e.code === 'PROPOSAL_SUBMITTED') return;
        toastError('فشل: ' + e.message);
        return false;
      }
    }
  });
}
