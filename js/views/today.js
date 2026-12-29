/**
 * views/today.js  (v6.17)
 * «اليوم»: الصفحة الأولى لصاحب القرار.
 *  - جملة واحدة تلخص ما يحتاجه الآن
 *  - «ابدأ بهذا»: القرارات المعلّقة ثم المهام المتأخرة ثم مهام اليوم
 *  - حال كل مجلس بسطر، الأحوج للانتباه أولاً
 *  - تعريف قصير بالتطبيق للمستخدم الجديد (يُخفى بعد «فهمت»)
 * v6.56: لوحة قرار بثلاثة أقسام: «ينتظر قرارك» ← «أين الاختناق» ← «من ينزلق»،
 *        و«مهامي اليوم» قسم أصغر منفصل أسفلها لا يختلط بالقرارات.
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { applyStages } from '../orbit-config.js';
import { buildOrbit, daysAr, planSignals } from '../orbit-model.js';
import { buildToday, greeting, countAr, decisionHref, healthHref,
  isoWeek, trendOf, rollWeekSnap, weekSnapKey,
  bottlenecks, portfolioHealth, rankPortfolios, coverageText, portfolioHref } from '../today-model.js';
import { seesPortfolios } from '../visible-works.js';
import { HEALTH_RULE } from '../health-seal.js';
import { verdictOf, verdictFn, HEALTH_LABEL, levelTally, worksAtLevel, worksInCouncils, verdictTally } from '../health-model.js';
import { activeFilter, taskInPeriod, isDefaultCtx, ctxHref, taggedCouncils } from '../context-model.js';   /* R3 */   /* R1: مصدر الأرقام الواحد */
import { resolveLevel, applyLevel, brandWorks, nameAtLevel, TOP } from '../level-model.js';   /* R1: «اليوم» بالمستوى */
import { levelTest, myTasks, mayEdit, mayFinish, sharingOn } from '../task-core.js';
import { arrivedLine } from '../components/task-arrived.js';
import { resolveHome } from '../hierarchy-model.js';
import { effectiveParams } from '../scope.js';
import { openBrief } from '../components/brief.js';
import { taskKey, pathOf, nodeLabel, todayISO } from '../tasks-model.js';
import { finishWithToast, reopenWithToast, tooSoon, oneKey } from '../components/task-done.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { pageDate, riyadhToday, riyadhDay, dayDiff } from '../dates.js';
import { count, verb } from '../ar.js';
import { orgStrip } from '../exec-model.js';   /* v6.74 (WP12a) */
import { orgHref } from '../created-by-model.js';
import { parseScoped } from '../filters.js';
import { dashTiles, scopeLabel, readDashOpen, writeDashOpen } from '../dash-model.js';   /* X1: لوحة المؤشرات */
import { prefs } from '../prefs.js';
import { trendA11y } from '../trend-model.js';   /* X3: اتجاه أسبوعي */
import { softFail } from '../soft-fail.js';
import { scopeCouncilIds, councilInScope } from '../scope.js';   /* النطاق: بطاقات المجالس ضمن النطاق */
import { icon } from '../icons.js';
import { isLeadView, viewMode } from '../components/hub-tabs.js';   /* R2 */
import { leadTallyLine, EXEC_NEED_MAX } from '../exec-summary-model.js';
import { scopeKpis, namedOrbit, orbitKeep } from '../components/scope-kpis.js';   /* T1 */
import { unfilteredNote } from '../components/cockpit.js';
import { glossaryHtml } from '../components/kpi-glossary.js';
import { JUDGE_NOTE } from '../kpi-model.js';

const WELCOME_KEY = 'mi_welcome_done';
const welcomeDone = () => prefs.get(WELCOME_KEY) === '1';
const markWelcome = () => { prefs.set(WELCOME_KEY, '1'); };   /* محجوب: يُتذكّر للجلسة فقط */
/* TODO(X7، المسار M): لقطة الأسبوع وطي «لوحة المؤشرات» أدناه ما زالت تستعمل localStorage مباشرة؛ تُنقل إلى js/prefs.js بعد دمج المسار M */

/* R1: صيغة التاريخ الواحدة (pageDate: يوم الرياض بالسنة) كنظرة وكل المحافظ والخطة */
function dateLine(now = Date.now()) {
  return pageDate(riyadhToday(now));
}

function lateBy(d) {
  /* v6.58 (D-13): فرق أيام تقويمية بيوم الرياض */
  const diff = dayDiff(riyadhDay(d), riyadhToday());
  return diff === 1 ? 'منذ أمس' : `متأخرة ${daysAr(diff)}`;
}

function whereOf(store, t) {
  const key = taskKey(t);
  if (!key) return '';
  const p = pathOf(store.hierarchy.nodes, key);
  return p.length ? nodeLabel(p[p.length - 1]) : '';
}

function focusRow(store, f, lead = false) {
  if (f.kind === 'decision') {
    const it = f.item;
    return `<li class="td-row">
      <span class="td-mark td-mark-decision" aria-hidden="true">◆</span>
      <a class="td-body" href="${attr(decisionHref(it))}">
        <span class="td-title">${esc(it.decision)}${it.lateFlag ? ' <span class="td-flag">متأخر</span>' : ''}</span>
        <span class="td-meta">${esc(nm(it.name))}${it.council ? ` · ${esc(nm(it.council.name_ar))}` : ''}</span>
      </a>
      <span class="td-when">${it.decisionDays ? 'منذ ' + esc(daysAr(it.decisionDays)) : 'اليوم'}</span>
    </li>`;
  }
  if (f.kind === 'unsure') {
    return `<li class="td-row td-row-unsure">
      <span class="td-mark" aria-hidden="true">?</span>
      <a class="td-body" href="#tasks">
        <span class="td-title">${esc(`${count(f.count, 'capture')} ${verb(f.count, ['يحتاج تأكيد جهته', 'يحتاجان تأكيد جهتيهما', 'تحتاج تأكيد جهاتها'])}`)}</span>
        <span class="td-meta">راجعه في مهامي ليُربط بمكانه الصحيح</span>
      </a>
    </li>`;
  }
  const t = f.task;
  const where = whereOf(store, t);
  return `<li class="td-row">
    ${lead ? '<span class="td-mark" aria-hidden="true">•</span>' : `<input type="checkbox" class="tk-check" data-done="${attr(t.id)}" aria-label="تمّت: ${attr(t.title)}" ${store.canWrite || (sharingOn(store.full) && mayFinish(store, t)) ? '' : 'disabled'}>`}
    <a class="td-body" href="#tasks">
      <span class="td-title">${esc(t.title)}${t.assignee ? `<span class="tk-assignee">← ${esc(t.assignee)}</span>` : ''}</span>
      ${where ? `<span class="td-meta">${esc(where)}</span>` : ''}
    </a>
    <span class="td-when${f.kind === 'overdue' ? ' late' : ''}">${f.kind === 'overdue' ? esc(lateBy(t.due_date)) : 'اليوم'}</span>
  </li>`;
}

function councilCard(c) {
  return `<a class="td-council td-${c.tone}" href="#council?id=${attr(encodeURIComponent(c.id))}"${c.color ? ` style="--cc:${attr(c.color)}"` : ''}>
    <span class="td-c-icon" aria-hidden="true">${esc(c.icon)}</span>
    <span class="td-c-body">
      <span class="td-c-name">${esc(nm(c.name))}</span>
      <span class="td-c-facts">${c.facts.map(esc).join(' · ')}</span>
    </span>
    <span class="td-c-open tnum" title="أعمال مفتوحة">${c.open}</span>
  </a>`;
}

function welcomeHtml() {
  return `<section class="td-welcome" aria-label="تعريف بالمنصة">
    <div class="td-w-head">
      <h3>أهلاً بك في منظومة المجالس</h3>
      <button class="btn primary" id="td-welcome-ok">فهمت</button>
    </div>
    <ol class="td-steps">
      <li><b>اليوم</b><span>تبدأ هنا كل مرة: ما ينتظر قرارك وما تأخر من مهامك.</span></li>
      <li><b>المدار</b><span>كل عمل في محطته، وأين يقف العمل ولماذا.</span></li>
      <li><b>مهامي</b><span>اكتب المهمة بجملة واحدة، وتُربط بجهتها تلقائياً.</span></li>
    </ol>
  </section>`;
}

/* v6.39: شريط صحة الأعمال: ما يحتاج تدخلاً أولاً، وكل خانة تفتح الخطة الشاملة */
/* v6.57: لقطة الأسبوع لكل جهاز؛ أي خطأ في التخزين (خاص/محجوب) يُسقط السهم لا الصفحة */
/* R1: لقطة الأسبوع لكل مستوى (القمة تبقى على المفتاح القديم للتوافق) فلا يقارن السهم بين نطاقين */
function weekTrend(level, counts) {
  const key = weekSnapKey(level);
  let stored = null;
  try { stored = JSON.parse(localStorage.getItem(key) || 'null'); } catch { stored = null; }
  const { snaps, prev } = rollWeekSnap(stored, counts, isoWeek(new Date()), HEALTH_RULE);
  try { localStorage.setItem(key, JSON.stringify(snaps)); } catch { /* لا تخزين: بلا اتجاه لاحقاً */ }
  return (key) => trendOf(prev, { counts }, key);
}
/* v6.57: سهم الاتجاه مع بديل نصي لقارئ الشاشة */
function trendHtml(t) {
  if (!t || t.dir === 'same') return '';
  return `<i class="td-trend ${t.good ? 'good' : 'bad'}" title="${attr(t.text)}"><span aria-hidden="true">${t.dir === 'up' ? '↑' : '↓'}</span><span class="sr-only">${esc(t.text)}</span></i>`;
}

function healthHtml(h, level = {}, trend = () => null) {
  if (!h.total) return '';
  /* P1a: كل خانة تفتح قائمة أعمالها بالحكم والمستوى والسياق نفسه (#structure?fh=…)، فعدد الصفوف = الرقم */
  const tile = (n, label, tone, hint, h) => `<a class="td-h-tile ${tone}${n ? '' : ' zero'}" data-one="${attr(h)}" data-n="${n}" href="${attr(healthHref(h, level))}" title="${esc(hint)}">
    <b class="tnum">${n}${trendHtml(trend(h))}</b><span>${label}</span></a>`;
  return `<section class="td-health" aria-label="صحة الأعمال المفتوحة" data-one-works="${h.total}">
    ${tile(h.late, 'متأخر', 'bad', 'مرحلة أو معلم فات موعده، أو مهمة حرجة متأخرة في المخطِّط. ' + JUDGE_NOTE, 'late')}
    ${tile(h.risk, 'معرّض للخطر', 'warn', 'تحتاج متابعة قبل أن تتأخر', 'at_risk')}
    ${tile(h.ok, 'على المسار', 'good', 'لا تحتاج تدخلاً', 'on_track')}
    ${tile(h.noPlan, 'بلا خطة', 'muted', 'اربطها بخطة لتُتابَع زمنياً', 'noplan')}
  </section>`;
}

/* v6.74 (WP12a): شريط الكيانات للمالك: صحة كل كيان، المتأخر، والقرارات المنتظرة (بلا مبالغ) */
function orgStripHtml(rows) {
  if (!rows.length) return '';
  return `<section class="td-orgs" aria-label="الكيانات (Entities)">${rows.map(o => {
    const facts = [];
    if (o.outside) return `<a class="td-org muted" href="${attr(ctxHref(orgHref(o.id)))}" data-org="${attr(o.id)}" data-outside><b>${esc(nm(o.name))}</b><span class="td-org-facts"><span>خارج الفلتر</span></span></a>`;
    if (o.late) facts.push(`<span class="bad">${esc(count(o.late, ['عمل متأخر', 'عملان متأخران', 'أعمال متأخرة', 'عملاً متأخراً']))}</span>`);
    if (o.atRisk) facts.push(`<span class="warn">${esc(count(o.atRisk, ['عمل معرّض للخطر', 'عملان معرّضان للخطر', 'أعمال معرّضة للخطر', 'عملاً معرّضاً للخطر']))}</span>`);
    if (o.decisions) facts.push(`<span class="warn">${esc(count(o.decisions, ['قرار معلّق', 'قراران معلّقان', 'قرارات معلّقة', 'قراراً معلّقاً']))}</span>`);
    if (o.red) facts.push(`<span class="bad">${esc(count(o.red, ['خطر أحمر', 'خطران أحمران', 'مخاطر حمراء', 'خطراً أحمر']))}</span>`);
    if (!facts.length) facts.push(o.works ? `<span>${HEALTH_LABEL.on_track}</span>` : '<span>بلا أعمال</span>');
    return `<a class="td-org ${attr(o.tone)}" href="${attr(ctxHref(orgHref(o.id)))}" data-org="${attr(o.id)}">
      <b>${esc(nm(o.name))}</b>
      <span class="td-org-facts">${facts.join('')}<span class="tnum">${esc(count(o.councils, 'council'))}</span></span>
    </a>`;
  }).join('')}</section>`;
}

/* X1: «لوحة المؤشرات» قسم قابل للطي أعلى «اليوم»؛ كل رقم رابط إلى الصفحة المفلترة التي تعطيه. بلا مبالغ */
function dashHtml(store, f, today, opts) {
  const tiles = dashTiles(store, f, { today, ...opts });
  if (!tiles.length) return '';
  let open = true;
  try { open = readDashOpen(localStorage); } catch { open = true; }
  return `<details class="td-dash" id="td-dash"${open ? ' open' : ''}>
    <summary class="td-dash-sum"><span class="td-dash-h">لوحة المؤشرات</span><span class="td-dash-scope">${esc(scopeLabel(store, f))}</span></summary>
    <div class="td-dash-grid">${tiles.map(t => `<a class="td-dash-tile ${attr(t.tone)}${t.n ? '' : ' zero'}" href="${attr(t.href)}" data-dash="${attr(t.key)}">
      <b class="tnum">${esc(String(t.n))}</b><span>${esc(t.label)}</span>${dashTrendHtml(t.trend)}</a>`).join('')}</div>
    ${store.cmp?.councilId === store.councilId ? '<div class="td-exc-host" data-dash-exc-host></div>' : ''}
  </details>`;
}

/* X3: سهم وفرق عن الأسبوع الماضي؛ اللون بدلالة المؤشر (تحسّن/تراجع)، والنص الكامل لقارئ الشاشة. بلا بيانات ← لا شيء */
function dashTrendHtml(tr) {
  if (!tr) return '';
  return `<small class="td-dash-trend ${attr(tr.tone)}" data-trend="${attr(tr.dir)}"><span aria-hidden="true">${esc(tr.text)}</span><span class="sr-only">${esc(trendA11y(tr))}</span></small>`;
}

/* v6.56: «أين الاختناق»: جملة العنق لكل مجلس، تظهر دائماً */
function neckHtml(lines) {
  if (!lines.length) return '';
  return `<section class="td-sec" aria-labelledby="td-neck-h">
    <h3 class="td-sh" id="td-neck-h">أين الاختناق <a class="td-sh-link" href="#orbit">المدار ←</a></h3>
    <ul class="td-necks">${lines.map(l => `<li><a class="td-neck${l.days ? '' : ' calm'}" href="#orbit?c=${attr(l.id)}">
      <span class="td-c-icon" aria-hidden="true">${esc(l.icon)}</span>
      <span class="td-c-body"><span class="td-c-name">${esc(nm(l.name))}</span><span class="td-c-facts">${esc(l.sentence)}</span></span>
    </a></li>`).join('')}</ul>
  </section>`;
}

/* v6.56: «من ينزلق»: أحوج خمس محافظ للانتباه بالصحة الموحدة */
function slipHtml(store, works) {
  if (!works?.length) return '';
  const today = todayISO(), full = store.full || {};
  /* R1: أعمال المستوى المعدودة (منتجات ومبادرات ومشاريع) بالحكم الواحد، لا أعمال المدار وحدها */
  const pfs = new Map((full.portfolios || []).map(p => [String(p.id), p]));
  const cs = new Map((full.councils || []).map(c => [String(c.id), c]));
  const rows = works.map(w => { const h = resolveHome(w, full);
    return { portfolio: h.portfolioId != null ? pfs.get(String(h.portfolioId)) : null, council: h.councilId != null ? cs.get(String(h.councilId)) || null : null, health: verdictOf(store, w, today) }; })
    .filter(r => r.portfolio);
  const top = rankPortfolios(portfolioHealth(rows));
  return `<section class="td-sec" aria-labelledby="td-slip-h">
    <h3 class="td-sh" id="td-slip-h">من ينزلق <a class="td-sh-link" href="#board">الأعمال ←</a></h3>
    ${top.length ? `<ul class="td-list">${top.map(p => {
      const facts = [];
      if (p.late) facts.push(`${p.late} ${HEALTH_LABEL.late}`);
      if (p.at_risk) facts.push(`${p.at_risk} ${HEALTH_LABEL.at_risk}`);
      return `<li class="td-row">
        <span class="td-mark td-slip-${p.late ? 'bad' : p.at_risk ? 'warn' : 'muted'}" aria-hidden="true">●</span>
        <a class="td-body" href="${attr(portfolioHref(p))}">
          <span class="td-title">${esc(nm(p.name))}</span>
          <span class="td-meta">${esc([...facts, p.council?.name_ar && nm(p.council.name_ar)].filter(Boolean).join(' · ') || 'لا تأخر')}</span>
        </a>
        <span class="td-when tnum" title="ما له خطة من الإجمالي">${esc(coverageText(p))}</span>
      </li>`;
    }).join('')}</ul>` : '<p class="td-clear">✓ كل المحافظ في مسارها وكلها بخطط.</p>'}
  </section>`;
}

/* مهام الصفحة: بالمستوى وفترة شريط السياق (R3) */
function tasksOfLevel(store, level) {
  const range = activeFilter()?.range || null;
  if (!store.tasksEnabled) return [];
  const inLv = levelTest(store.full, level);   /* والبراند يشمل مهام مجالس أعماله كالطابور */
  return myTasks(store).filter(t => inLv(t) && taskInPeriod(t, range));
}
/* P1a: عدّاد تبويب «اليوم» = ما تعرضه الصفحة: المهام المتأخرة ومهام اليوم (null = المهام غير مفعّلة) */
export function dueTaskCount(store, level) {
  if (!store.tasksEnabled) return null;
  const c = buildToday({ wrote: (t) => mayEdit(store, t), tasks: tasksOfLevel(store, level), isOwner: false }).counts;
  return c.overdue + c.today;
}

/* القرارات كلها بعدد الرقم؛ وما زاد على الحد تحت «الباقي» */
function decisionsList(rows, max) {
  const ul = (xs) => `<ul class="td-list">${xs.map(d => `<li class="td-row" data-td-decision="${attr(d.id)}"><a href="${attr(d.href)}">${esc(d.title)}</a><small class="it-muted"> · ${esc(d.sub)}</small></li>`).join('')}</ul>`;
  const rest = rows.slice(max);
  return ul(rows.slice(0, max)) + (rest.length ? `<details class="cn-more" data-td-dec-rest><summary>الباقي <b class="tnum">${rest.length}</b></summary>${ul(rest)}</details>` : '');
}

export function renderToday(root, store, router, params = {}, access = null, opts = {}) {
  const lead = isLeadView(opts);   /* R2: «القيادة» للحكم: قراءة بلا خانات ولا أدوات؛ «التشغيل» مكتب العمل */
  const isOwner = !store.auth || store.auth.isOwner;
  applyStages(store.full?.orbit_stages);
  /* R1: «اليوم» بالمستوى المختار (f_o/f_b): المجالس والمهام والأرقام؛ المهام بقاعدة levelTest (منظومة قيمة وبلا ربط في كل مستوى) */
  let level = TOP;
  try { if (store.orgsEnabled) level = resolveLevel('today', effectiveParams(params), store.full); } catch { level = TOP; }
  const L = applyLevel(store.full || {}, level);
  const inBrand = brandWorks(store.full, level);   /* مستوى البراند: أعماله وحدها في سطور المجالس كما في البلاطات */
  const councils = L.top ? store.councils : store.councils.filter(c => L.has(c.id));
  const levelTasks = tasksOfLevel(store, level);
  const vo = { verdictOf: verdictFn(store, todayISO()) };   /* L1: الحكم الموحّد على أعمال المدار */
  const all = councils.length ? namedOrbit(buildOrbit(store, { type: 'all', councilIds: councils.map(c => c.id) }, Date.now(), orbitKeep(inBrand), vo)) : null;
  /* P1a: المتأخر في سطر كل مجلس بالحكم الواحد على أعماله المعدودة (بما فيها المنتجات) */
  const hidden = !seesPortfolios(access);   /* بلا «المحافظ»: لا يُقال «لا عمل متأخر» عن أعمال محجوبة */
  const tallyIn = (id) => { const t = verdictTally(store, worksInCouncils(store, [id], { access, level }), todayISO()); return { late: t.late, works: t.n }; };
  const named = (c) => inBrand ? { ...c, name_ar: nameAtLevel(store.full, level, c.name_ar) } : c;   /* سطر المجلس لا يحمل حكم البراند باسمه وحده */
  const perCouncil = councils.length > 1
    ? councils.map(c => ({ council: named(c), ...tallyIn(c.id), model: namedOrbit(buildOrbit(store, { type: 'council', councilId: c.id }, Date.now(), orbitKeep(inBrand), vo)), hidden }))
    : [];
  /* النطاق أعلى اليمين: بطاقات المجالس و«عنق الزجاجة» تقتصر على مجالس النطاق */
  const scopeIds = scopeCouncilIds(store), inTag = taggedCouncils();
  const perCouncilInScope = perCouncil.filter(x => councilInScope(store, x.council.id, scopeIds) && (!inTag || inTag.has(String(x.council.id))));   /* P1a: مجلس خارج وسم المجلس لا يُعرض «على المسار» */
  /* T1: «قرارات معلّقة» تعريف واحد (kpi-model): القائمة نفسها التي عدّتها القمرة (أعمال حية بما فيها المنتجات)
     + الخطة بانتظار الاعتماد للمالك وحده (تقرره القمرة)؛ الرقم = طول القائمة في كل الصفحات */
  const K = scopeKpis(store, params);
  const decisions = K?.m?.decisions?.rows || [];
  const planDec = K?.decisionParts.plans || 0;
  const decN = K?.pendingDecisions || 0;
  const planHref = K?.m?.decisions?.planHref || '#roadmap?view=board';
  const m = buildToday({ wrote: (t) => mayEdit(store, t), tasks: levelTasks, all, councils: perCouncilInScope, isOwner, pending: decN, hidden });
  /* v6.56: القرارات كاملة بقسمها، والمهام الشخصية وحدها في «مهامي اليوم» */
  /* v6.56: قاعدة تأخر واحدة في الصفحة: healthOfItem للخانات وعلم القرار و«من ينزلق» */
  const todayStr = todayISO();
  const tm = isOwner ? buildToday({ wrote: (t) => mayEdit(store, t), tasks: levelTasks, isOwner: false }) : m;
  const mine = tm.focus;
  /* v6.57: عدّ هذا الأسبوع (الخانات + القرارات المعلقة) يُحفظ ويُقارن بالأسبوع الماضي */
  /* R1: العدّاد الواحد للمستوى (levelTally) كنظرة وكل المحافظ والمجالس */
  const lt = levelTally(store, { level, access, today: todayStr });
  const hw = { late: lt.late, risk: lt.at_risk, ok: lt.on_track, noPlan: lt.noplan, total: lt.n };   /* الموقوف يُعدّ عملاً كنظرة وكل المحافظ والمجالس */
  const lvWorks = worksAtLevel(store, level, access);
  /* R3: الاتجاه الأسبوعي يُختم ويُقارن على السياق الافتراضي وحده */
  const trend = isDefaultCtx(activeFilter()?.ctx) && (hw.total || decN)
    ? weekTrend(level, { late: hw.late, at_risk: hw.risk, on_track: hw.ok, noplan: hw.noPlan, decisions: decN })
    : () => null;
  const necks = bottlenecks(perCouncil.length ? perCouncilInScope : (all && councils[0] ? [{ council: named(councils[0]), model: all, ...tallyIn(councils[0].id), hidden }] : []));

  root.innerHTML = `
    <section class="td${lead ? ' lead-page' : ''}"${lead ? ' data-lead-page="today"' : ''}>
      <header class="td-hero">
        <div class="td-hero-copy">
          <p class="td-date">${icon('roadmap')} ${esc(dateLine())}</p>
          <h2 class="td-h">${esc(greeting())}</h2>
          <p class="td-headline" role="status">${esc(m.headline)}</p>
          ${lead ? `<p class="lead-summary" data-lead-summary>${esc(leadTallyLine(lt))}</p>` : ''}
          ${glossaryHtml()}
        </div>
        ${lead ? '' : `<div class="td-hero-actions">
          <a class="btn td-tasks-link" href="#tasks">${icon('tasks')} مهامي</a>
          ${all?.items.length ? `<button class="btn td-brief" id="td-brief" type="button">${icon('board')} الموجز الأسبوعي</button>` : ''}
        </div>`}
      </header>
      ${arrivedLine(store)}
      ${unfilteredNote('فلتر الشريط العلوي يصفّي الأعمال وأرقامها؛ ومهامك هنا والمخاطر للمستوى كله.')}

      ${welcomeDone() || lead ? '' : welcomeHtml()}

      <div class="td-priorities${isOwner ? ' td-priorities-split' : ''}">
        ${decN || isOwner ? `<section class="td-sec td-decide" aria-labelledby="td-dec-h">
          <h3 class="td-sh" id="td-dec-h">قرارات معلّقة ${decN ? `<span class="tnum td-dec-n" data-one-decisions="${decN}">${decN}${trendHtml(trend('decisions'))}</span>` : ''}</h3>
          ${planDec ? `<p class="td-plan-dec"><a href="${attr(planHref)}" data-td-plan-dec>⚖ خطة السنة بانتظار الاعتماد ←</a></p>` : ''}
          ${decisions.length ? decisionsList(decisions, lead ? EXEC_NEED_MAX : decisions.length)
            : planDec ? '' : hidden ? '<p class="it-muted" data-td-hidden>قرارات الأعمال غير متاحة لحسابك.</p>' : '<p class="td-clear">✓ لا قرارات معلّقة.</p>'}
        </section>` : ''}

        <section class="td-sec td-mine" aria-labelledby="td-focus-h">
          <h3 class="td-sh" id="td-focus-h">مهامي اليوم</h3>
          ${!mine.length ? `<p class="td-clear">✓ لا مهام متأخرة ولا مهام لليوم.</p>`
            : `<ul class="td-list">${mine.map(f => focusRow(store, f, lead)).join('')}</ul>
               ${tm.more ? `<a class="td-more" href="#tasks" aria-label="${attr(`و${countAr(tm.more, ['بند آخر', 'بندان آخران', 'بنود أخرى', 'بنداً آخر'])} في مهامي`)}"><b class="tnum">+${tm.more}</b> في مهامي ←</a>` : ''}`}
        </section>
      </div>

      ${all && !lead ? dashHtml(store, parseScoped(params), todayStr, { access, plans: planDec, planHref }) : ''}

      ${healthHtml(hw, level, trend)}

      ${isOwner && L.top ? orgStripHtml(orgStrip(store, { today: todayStr })) : ''}

      ${lead ? '' : neckHtml(necks)}

      ${lead ? '' : slipHtml(store, lvWorks)}

      ${m.councils.length ? `
      <section class="td-sec" aria-labelledby="td-c-h">
        <h3 class="td-sh" id="td-c-h">المجالس <a class="td-sh-link" href="#councils?gv=councils&f_o=">كل المجالس ←</a></h3>
        <div class="td-councils">${m.councils.map(councilCard).join('')}</div>
      </section>` : ''}

      ${lead ? '' : `<nav class="td-jump" aria-label="انتقال سريع">
        <a href="#orbit">🪐 افتح المدار</a>
        <a href="#roadmap">🗓 الخطة الشاملة</a>
        <a href="#structure">🧭 الهيكل</a>
        ${store.risksEnabled ? '<a href="#risks">⚠ سجل المخاطر</a>' : ''}
      </nav>`}
    </section>`;

  root.querySelector('#td-brief')?.addEventListener('click', () => openBrief(store, { type: 'all' }, councils.length > 1 ? 'كل المجالس' : (councils[0]?.name_ar || '')));
  const excHost = root.querySelector('[data-dash-exc-host]');   /* v6.105 (م7): «خارج التسامح» يُحمَّل عند وجود خط ساري */
  if (excHost) import('./council-exc.js').then(m => m.fillCouncilExc(excHost, store)).catch(e => console.warn('council exceptions skipped:', e?.message || e));
  root.querySelector('#td-dash')?.addEventListener('toggle', (e) => {
    try { writeDashOpen(localStorage, e.target.open); } catch { /* التخزين محجوب */ }
  });
  root.querySelector('#td-welcome-ok')?.addEventListener('click', () => {
    markWelcome();
    root.querySelector('.td-welcome')?.remove();
  });
  oneKey(store, root.querySelectorAll('[data-done]'));
  root.querySelectorAll('[data-done]').forEach(c => c.addEventListener('change', async () => {
    const again = () => router.refresh();
    if (!tooSoon(store, c)) await (c.checked ? finishWithToast(store, c.dataset.done, again) : reopenWithToast(store, c.dataset.done, again, { before: { is_new: false } }));
  }));

  /* أيام الوقوف تتدقق بإشارات الخطط: تُجلب مرة ثم يعاد الرسم إن بقي المستخدم هنا */
  const td0 = root.querySelector('.td'), mode0 = lead ? 'lead' : 'ops';
  store.loadPlanSignals?.(planSignals).then(fresh => {
    /* R2: الوضع الحالي لا المرسوم: إن تبدّل الوضع أو أُعيد رسم الصفحة منذئذ فلا رسم متأخر بالخيارات القديمة */
    if (fresh && root.isConnected && root.querySelector('.td') === td0 && viewMode() === mode0 && (location.hash || '#today').startsWith('#today')) {
      renderToday(root, store, router, params, access, { ...opts, mode: mode0 });
    }
  }).catch(softFail('today:304'));
}
