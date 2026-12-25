/**
 * tests/e2e/trust.e2e.mjs  (P1a «الثقة: حكم واحد ورقم يفتح قائمته»)
 * البذرة: tests/fixtures/one-source-seed.mjs + عمل متأخر بمرحلة فائتة منذ 5 أيام، ومنجز، ومغلق، ومؤرشف، وعمل بلا خطة، واجتماعا MI.
 *  (1) حكم واحد: جملة #home و#councils (وصفحة الكيان) و#orbit و#matrix و#board بالنبرة والعدد نفسيهما، والكيان كذلك؛ ولا «بلا اختناق»؛
 *      و«على المسار» مع متأخر لا تُقال إلا وعدد المتأخر في الجملة نفسها.
 *  (2) المتأخر يشرح نفسه: #item (في الوضعين) ودرج «القيادة» بالشارة والسبب نفسه الذي في الطابور، والمرحلة المتأخرة موسومة،
 *      و«الخطوة التالية» تعالج التأخير أولاً؛ والمنجز 100% بلا «اربط خطته»؛ والمؤرشف باسمه وحاله وطريقه لا «غير موجود».
 *  (3) كل رقم صحة في #today (الخانات ولوحة المؤشرات) و#home يفتح قائمة بعدده بالضبط، وليست #matrix.
 *  (4) الكمية نفسها بالرقم نفسه: «كل المحافظ» و#orbit و#matrix و#roadmap (أو حاشية «س = ص ± …»)، ومجموع الكيانات.
 *  (5) فلتر المجلس في شريط السياق: الكيان خارج الفلتر «خارج الفلتر» بلا حكم ولا أرقام، والحكم المصفّى يسمّي نفسه.
 *  (6) «المجلس الأمناء» لا يظهر. و390px بلا تمرير أفقي، ولا أخطاء JavaScript.
 *  (7) كل رقم صحة في #home و#today و#councils = صفوف قائمته تحت xt وxk وxc، على القمة والكيان والمجلس.
 *  (8) حكم الكيان نفسه في «الكيانات» وملخصه وصفحته و#matrix و#orbit مع أعمال تبدأ في فترة لاحقة، والفترة مكتوبة على الصفحة بلا شريط،
 *      وكل حكم مصفّى «ضمن الفلتر» باسم الكيان. (9) شريط كيانات «اليوم» «خارج الفلتر»، وبطاقة المجلس تعدّ قرار المنتج.
 *  (10) عمل موقوف بلا خطة في كل أوضاع الخريطة. (11) مجلس واحد بلا «المحافظ»: لا «0» ولا «لا عمل متأخر» ولا رابط لصفحة محجوبة.
 *   node tests/e2e/trust.e2e.mjs      (يحتاج playwright)
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
import { oneSourceSeed } from '../fixtures/one-source-seed.mjs';

const ROOT = normalize(join(import.meta.dirname, '..', '..'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const p = normalize(join(ROOT, path.endsWith('/') ? path + 'index.html' : path));
  if (p !== ROOT && !p.startsWith(ROOT + sep)) { res.writeHead(403).end(); return; }
  try {
    let body = await readFile(p);
    if (path === '/config.js') body = String(body).replace(/BACKEND\s*=\s*'supabase'/, "BACKEND = 'local'");
    res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const TODAY = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);   /* يوم الرياض */
const day = (n) => new Date(Date.parse(TODAY + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
const F = oneSourceSeed(TODAY);
const work = (id, name, o = {}) => F.projects.push({ id, name, entity_type: 'مشروع', parent_id: 'k_m_exec', is_active: true, status: 'active', plan_lane: 'growth', plan_state: 'approved', ...o });
work('w_late5', 'بناء الأهلية');
F.project_phases.push({ id: 'ph_late5', item_id: 'w_late5', name_ar: 'التأسيس القانوني', start_date: day(-90), end_date: day(-5), status: 'in_progress', sort_order: 1 });
work('w_bare', 'مشروع بلا خطة');
work('w_done', 'مشروع مكتمل', { status: 'completed' });
work('w_closed', 'مشروع مغلق', { closed_at: day(-3) + 'T09:00:00Z', close_sync: 'local' });
F.project_phases.push({ id: 'ph_closed', item_id: 'w_closed', name_ar: 'البناء', start_date: day(-90), end_date: day(-20), status: 'in_progress', sort_order: 1 });
work('w_arch', 'مشروع في الأرشيف', { status: 'archived', archived_at: day(-6) });
work('w_cancel', 'مشروع ملغى', { status: 'cancelled' });
work('w_del', 'مشروع محذوف', { deleted_at: day(-1) + 'T09:00:00Z' });
/* ثلاثة أعمال تبدأ بعد الربع الحالي في CMO: خارج الفترة الافتراضية في كل صفحة، فلا يتبدل حكم الكيان بين صفحة وأخرى */
for (const i of [1, 2, 3]) {
  work('w_next' + i, 'مشروع السنة القادمة ' + i, { parent_id: 'k_c_exec' });
  F.project_phases.push({ id: 'ph_next' + i, item_id: 'w_next' + i, name_ar: 'الإعداد', start_date: day(100), end_date: day(180), status: 'not_started', sort_order: 1 });
}
/* قرار على منتج: يدخل «قرارات» بطاقة مجلسه كما يدخل الرقم الأعلى */
{ const p = F.products.find(x => /^w_m_exec/.test(x.id)) || F.products[0]; p.orbit_decision = 'اعتماد النسخة'; F.DEC_COUNCIL = 'c_' + p.id.split('_').slice(1, 3).join('_'); }
const DEC_COUNCIL = F.DEC_COUNCIL; delete F.DEC_COUNCIL;
F.mi_meetings = [1, 2].map(i => ({ id: 'mi' + i, title: 'اجتماع ' + i, state: 'new', started_at: day(-i) + 'T09:00:00Z', decisions: [], actions: [], participants: [], applied: {} }));

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const check = (cond, msg, detail = '') => (cond ? console.log(`  ✓ ${msg}`) : fail(msg + (detail !== '' ? ` — ${detail}` : '')), !!cond);
async function go(page, h) { await page.evaluate(v => { location.hash = v; }, h); await page.waitForTimeout(750); }
const text = (page, sel) => page.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/\s+/g, ' ').trim(), sel);
const attrOf = (page, sel, a) => page.evaluate(([s, a]) => document.querySelector(s)?.getAttribute(a) ?? null, [sel, a]);
const LV = (o) => 'f_o=' + (o || '');
/* الصفحات التي تنطق حكماً: محدِّد الجملة */
const VERDICTS = { '#home': '[data-ck-verdict], [data-exec-verdict], [data-exec-block="verdict"] h2, [data-exec-block="verdict"]', '#councils': '.db-verdict [data-verdict]', '#orbit': '.ob-verdict [data-verdict]', '#matrix': '.mx-one [data-verdict]' };

/* حكم الكيان في صفحته: الاسم في الرأس والجملة تحته */
const ORG_SAY = '.og-top';

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  /* TRUST_PART=ctx يشغّل أقسام السياق والحجب وحدها أثناء التطوير */
  if (process.env.TRUST_PART !== 'ctx') for (const mode of ['lead', 'ops']) for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    TAG = `[${mode} ${vp.width}]`;
    console.log(`\n— ${mode} · ${vp.width}px —`);
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(([f, m]) => { if (!sessionStorage.getItem('s')) { localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', m); sessionStorage.setItem('s', '1'); } }, [F, mode]);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.goto(`${base}/index.html#home`);
    if (!await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false)) { fail('التطبيق لم يقلع'); await ctx.close(); continue; }
    await page.waitForTimeout(800);

    /* الرقم المرجعي: أرقام «الملخص» */
    const nums = async (o) => { await go(page, '#home?' + LV(o)); return page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-ck-stat]')].map(a => [a.dataset.ckStat, { n: Number(a.dataset.n), href: a.getAttribute('href') }]))); };
    const REF = {};

    /* (1) حكم واحد */
    console.log('(1) حكم واحد');
    for (const o of ['', 'org_m']) {
      REF[o] = await nums(o);
      const late = REF[o].late.n;
      check(late > 0, `${o || 'القمة'}: في البذرة متأخر (${late})`);
      const said = {};
      for (const [h, sel] of Object.entries(VERDICTS)) {
        const org = o && h === '#councils';
        await go(page, org ? `#org?o=${o}&${LV(o)}` : `${h}?${LV(o)}`);
        const t = await text(page, org ? '.og-verdict' : sel);
        said[h] = /تحتاج تدخلك|يحتاج تدخلك/.test(t) ? 'red' : /على المسار/.test(t) ? 'ok' : '';
        check(new RegExp(`(^|\\D)${late} (أعمال متأخرة|عملاً متأخراً)`).test(t), `${o || 'القمة'} ${h}: الجملة تذكر المتأخر نفسه (${late})`, t.slice(0, 120));
        const all = await text(page, '#app-root');
        check(!/بلا اختناق|يتحرك بلا/.test(all), `${o || 'القمة'} ${h}: لا جملة مطمئنة مستقلة`);
      }
      check(new Set(Object.values(said)).size === 1 && said['#home'], `${o || 'القمة'}: الرأس نفسه في كل الصفحات`, JSON.stringify(said));
    }
    /* كل صفحة: «على المسار» جملةً مع متأخر لا تُقال إلا ومعها عدده */
    for (const h of ['#home', '#councils', '#org?o=org_m&f_o=org_m', '#board', '#orbit', '#today', '#portfolio?pf=pf_m_exec']) {
      await go(page, h + (h.includes('?') ? '' : '?f_o='));
      const bad = await page.evaluate(() => [...document.querySelectorAll('[data-verdict], [data-entity-verdict], [data-ck-verdict]')].map(e => e.innerText.replace(/\s+/g, ' ')).filter(t => /على المسار، بلا/.test(t)));
      const cards = await page.evaluate(() => [...document.querySelectorAll('[data-entity]')].map(c => ({ t: c.querySelector('[data-entity-verdict]')?.title || '', late: Number(c.querySelector('[data-entity-num="late"]')?.dataset.n || 0) })).filter(c => c.t));
      check(!bad.length || h === '#councils', `${h}: لا حكم «بلا أعمال متأخرة» والمتأخر أكبر من صفر`, bad[0]);
      if (h === '#councils') check(cards.length >= 4 && cards.every(c => !c.late || /متأخر/.test(c.t)), '«الكيانات»: كل صف فيه متأخر تذكره جملته', JSON.stringify(cards.find(c => c.late && !/متأخر/.test(c.t)) || cards.length));
    }

    /* (2) المتأخر يشرح نفسه */
    console.log('(2) المتأخر يشرح نفسه');
    const WHY = 'متأخر 5 أيام: مرحلة «التأسيس القانوني» لم تكتمل';
    await go(page, '#item?id=w_late5');
    check(await attrOf(page, '[data-work-verdict]', 'data-work-verdict') === 'late' && (await text(page, '[data-verdict-reason]')) === WHY, 'صفحة العمل: الشارة والسبب', await text(page, '[data-work-verdict]'));
    const steps = await page.evaluate(() => [...document.querySelectorAll('.it-next')].map(x => x.innerText.replace(/\s+/g, ' ')));
    check(/التأسيس القانوني/.test(steps[0] || '') && !/اربط/.test(steps[0] || ''), '«الخطوة التالية» تعالج التأخير أولاً', steps.join(' | ').slice(0, 160));
    await go(page, '#item?id=w_late5&tab=plan');
    check(/متأخرة 5 أيام/.test(await text(page, '[data-phase-late]')), 'تبويب الخطة: المرحلة الفائتة موسومة بمدتها', await text(page, '[data-phase-late]'));
    check(!/\d{4}-\d\d-\d\d/.test(await text(page, '#phase-rows')) && /هـ/.test(await text(page, '#phase-rows')), 'تبويب الخطة: تواريخ المراحل ميلادي ثم هجري', (await text(page, '#phase-rows')).slice(0, 120));
    check(await page.locator('.gantt-row .row-bar[data-late]').count() === 1 && !/\d{4}-\d\d-\d\d/.test(await text(page, '.gantt-chart')), 'الجانت: شريط المرحلة الفائتة ملوّن وبلا تواريخ خام');
    await go(page, '#queue?f_o=org_m');
    const q = await text(page, '[data-queue-row="late:w_late5"]');
    check(q.replace(/[·\s]+/g, ' ').includes('5 أيام: مرحلة «التأسيس القانوني» لم تكتمل'), 'الطابور: السبب نفسه', q.slice(0, 160));
    if (mode === 'lead') {
      await go(page, '#home?f_o=org_m&dr=' + encodeURIComponent('w:w_late5'));
      check((await text(page, '[data-dd-work] [data-verdict-reason]')) === WHY, 'درج القيادة: السبب نفسه', await text(page, '[data-dd-work]'));
    }
    for (const id of ['w_done', 'w_closed']) {
      await go(page, '#item?id=' + id);
      const t = await text(page, '#app-root');
      check(await attrOf(page, '[data-work-verdict]', 'data-work-verdict') === 'done' && /100%/.test(await text(page, '.it-ring')) && !/اربط هذا العمل|الخطوة التالية/.test(t), `${id}: يُقرأ منجزاً (100% بلا خطوة تالية)`, await text(page, '[data-work-verdict]'));
    }
    await go(page, '#item?id=w_arch');
    check(await attrOf(page, '[data-work-gone]', 'data-work-gone') === 'archived' && !/غير موجود/.test(await text(page, '#app-root')) && /#admin\?tab=archive/.test(await attrOf(page, '[data-gone-open]', 'href') || ''), 'المؤرشف: حاله وطريق إليه', await text(page, '#app-root'));
    await go(page, '#item?id=w_del');
    check(await attrOf(page, '[data-work-gone]', 'data-work-gone') === 'deleted' && /sub=trash/.test(await attrOf(page, '[data-gone-open]', 'href') || ''), 'المحذوف: باسمه وطريقه إلى المحذوفات', (await text(page, '#app-root')).slice(0, 120));
    await go(page, '#item?id=w_cancel');
    { const t = await text(page, '#app-root'); check(await attrOf(page, '[data-work-verdict]', 'data-work-verdict') === 'cancelled' && !/100%|منجز|مكتمل/.test(await text(page, '.it-hero')) && !/اربط هذا العمل/.test(t), 'الملغى «ملغى» محايد بلا 100% ولا «منجز»', (await text(page, '.it-hero')).slice(0, 200)); }
    await go(page, '#item?id=nope');
    check(/غير موجود/.test(await text(page, '#app-root')), 'ما لا وجود له يبقى «غير موجود»');

    /* (3) كل رقم صحة يفتح قائمة بعدده */
    console.log('(3) كل رقم يفتح قائمته');
    for (const o of ['', 'org_m']) {
      const list = [];
      for (const [k, x] of Object.entries(REF[o])) if (k !== 'need' || mode === 'ops') list.push([`#home ${k}`, x.n, x.href]);
      await go(page, '#today?' + LV(o));
      const tiles = await page.evaluate(() => [...document.querySelectorAll('.td-h-tile')].map(a => [`#today ${a.dataset.one}`, Number(a.dataset.n), a.getAttribute('href')])
        .concat([...document.querySelectorAll('[data-dash="late"], [data-dash="at_risk"]')].map(a => [`#today اللوحة ${a.dataset.dash}`, Number(a.querySelector('b').textContent), a.getAttribute('href')])));
      check(tiles.filter(t => !t[0].includes('اللوحة')).length === 4, `${o || 'القمة'}: خانات الصحة الأربع في «اليوم»`, tiles.length);
      const of = Object.fromEntries(tiles.map(t => [t[0], t[1]]));
      check(of['#today late'] === REF[o].late.n && of['#today at_risk'] === REF[o].risk.n, `${o || 'القمة'}: متأخر ومعرّض «اليوم» = «الملخص»`, JSON.stringify(of));
      if (!o || o === 'org_m') check(of['#today noplan'] === 1, `${o || 'القمة'}: «بلا خطة» لا تعدّ ما له مراحل يدوية`, of['#today noplan']);
      for (const [name, n, href] of [...list, ...tiles]) {
        if (!check(/^#structure\?fh=/.test(href || ''), `${o || 'القمة'} ${name}: يفتح قائمة الأعمال لا المصفوفة`, href)) continue;
        await go(page, href);
        const rows = await page.locator('[data-pulse-row]').count();
        check(rows === n && Number(await attrOf(page, '[data-pulse-list]', 'data-n')) === n, `${o || 'القمة'} ${name}: ${n} = صفوف القائمة`, rows);
      }
    }

    /* (4) الكمية نفسها بالرقم نفسه */
    console.log('(4) الرقم نفسه في كل صفحة');
    const LATE = REF[''].late.n;
    await go(page, '#councils?gv=pf&f_o=');
    const lens = await page.evaluate(() => [...document.querySelectorAll('[data-pf-works] summary .pl-late, [data-pf-works] summary .eb-late')].reduce((a, x) => a + Number(x.textContent.replace(/\D/g, '') || 0), 0) + document.querySelectorAll('.pl-loose:not([data-pl-direct]) [data-work] [data-h="late"]').length);
    check(lens === LATE, `«كل المحافظ»: مجموع المتأخر في المحافظ = الأعمال المتأخرة (${LATE})`, String(lens));
    await go(page, '#matrix?f_o=');
    const mx = await page.evaluate(() => [...document.querySelectorAll('[data-mx-late]')].map(x => Number(x.dataset.mxLate || x.textContent)));
    check(mx.length && mx.reduce((a, b) => a + b, 0) === LATE, `#matrix: مجموع «أعمال متأخرة» = ${LATE}`, mx.join('+'));
    const basisOk = (chips, shown, base) => shown === base || chips.some(t => new RegExp(`^${shown} = ${base} `).test(t));
    const chipsOf = () => page.evaluate(() => [...document.querySelectorAll('[data-kpi-basis]')].map(x => x.textContent.trim()));
    const WORKS = Number(await (async () => { await go(page, '#home?f_o='); return attrOf(page, '[data-one-works]', 'data-one-works'); })());
    for (const pv of ['board', 'gantt']) {
      await go(page, `#roadmap?pv=${pv}&f_o=`); await page.waitForTimeout(400);
      const shown = await page.evaluate(() => Number(document.querySelector('[data-cb-count]')?.textContent.match(/من (\d+)/)?.[1] || document.querySelector('.rm-chip[data-h=""] b')?.textContent || 0));
      check(shown > 0 && basisOk(await chipsOf(), shown, WORKS), `#roadmap ${pv}: ${shown} مقابل ${WORKS} بحاشية`, (await chipsOf()).join(' | '));
      if (pv === 'gantt') { const n = Number(await text(page, '.rm-chip[data-h="late"] b')); check(basisOk(await chipsOf(), n, LATE), `الجانت: المتأخر ${n} مقابل ${LATE} بحاشية`, (await chipsOf()).join(' | ')); }
    }
    await go(page, '#orbit?f_o=');
    const oc = await chipsOf();
    check(oc.some(t => new RegExp(`= ${WORKS} `).test(t)) && oc.some(t => new RegExp(`= ${LATE} `).test(t)), '#orbit: حاشيتا الأعمال والمتأخر', oc.join(' | '));
    await go(page, '#councils?f_o=');
    const ent = await page.evaluate(() => [...document.querySelectorAll('[data-entity]')].reduce((a, c) => { for (const k of ['late', 'risk', 'need']) a[k] += Number(c.querySelector(`[data-entity-num="${k}"]`)?.dataset.n || 0); return a; }, { late: 0, risk: 0, need: 0 }));
    check(ent.late === LATE && ent.risk === REF[''].risk.n, '#entities: مجموع المتأخر والمعرّض = الملخص', JSON.stringify(ent));
    check(ent.need === REF[''].need.n || (await chipsOf()).some(t => t.includes(`${ent.need} = ${REF[''].need.n} `)), `#entities: مجموع «يحتاج انتباهك» (${ent.need}) مشروح مقابل ${REF[''].need.n}`, (await chipsOf()).join(' | '));

    /* (5) فلتر المجلس في شريط السياق */
    console.log('(5) فلتر المجلس');
    await go(page, '#councils?f_o=&xc=c_c_exec');
    const cards = await page.evaluate(() => [...document.querySelectorAll('[data-entity]:not(#no-org)')].map(c => ({ id: c.dataset.entity, out: c.hasAttribute('data-outside'), v: c.querySelector('[data-entity-verdict]').innerText, n: c.querySelectorAll('[data-entity-num]').length })));
    check(cards.filter(c => !c.out).map(c => c.id).join() === 'org_c', 'الكيان المختار وحده داخل الفلتر', JSON.stringify(cards.map(c => [c.id, c.out])));
    check(cards.filter(c => c.out).length && cards.filter(c => c.out).every(c => /خارج الفلتر/.test(c.v) && !/على المسار/.test(c.v) && !c.n), 'خارج الفلتر: بلا حكم ولا أرقام');
    check(await page.locator('[data-cx-unfiltered]').count() >= 1, 'ما لا يصفّيه الفلتر مسمّى');
    await go(page, '#home?f_o=&xc=c_c_exec');
    check(/ضمن الفلتر/.test(await text(page, VERDICTS['#home'])), 'الحكم المصفّى يقول «ضمن الفلتر»', await text(page, VERDICTS['#home']));
    for (const [k, x] of Object.entries(await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-ck-stat]')].map(a => [a.dataset.ckStat, { n: Number(a.dataset.n), href: a.getAttribute('href') }]))))) {
      if (k === 'need' && mode === 'lead') continue;
      await go(page, x.href);
      const rows = await page.locator('[data-pulse-row]').count();
      check(rows === x.n, `بالفلتر: «${k}» ${x.n} = صفوف قائمته`, rows);
    }
    await go(page, '#home?f_o=&xc=&xk=&xs=&xt=&per=');
    await page.evaluate(() => { localStorage.removeItem('mi_ctx'); sessionStorage.removeItem('mi_ctx_tab'); });

    /* (6) الأسماء والعرض */
    console.log('(6) الأسماء والعرض');
    for (const h of ['#home', '#today', '#today?dk=queue', '#councils', '#councils?gv=councils&f_o=', '#councils?gv=pf&f_o=', '#councils?gv=brands&f_o=', '#councils?gv=tree&f_o=', '#org?o=org_m&f_o=org_m', '#orbit', '#matrix', '#resources', '#map?mt=rel', '#map?mt=graph', '#admin?tab=works', '#roadmap?pv=gantt', '#item?id=w_late5', '#item?id=w_arch', '#structure?fh=ok&f_o=']) {
      await go(page, h);
      const t = await page.evaluate(() => document.body.innerText);
      check(!/المجلس الأمناء/.test(t), `${h}: «مجلس الأمناء»`, (t.match(/.{0,30}المجلس الأمناء.{0,20}/) || [''])[0]);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(over <= 1, `${h}: بلا تمرير أفقي`, over);
    }
    check(!errs.length, 'لا أخطاء JavaScript', errs.slice(0, 2).join(' | '));
    await ctx.close();
  }

  /* ───────── مراجعة P1a: السياق واحد، والحجب صامت، والموقوف لا يُسقط صفحة ───────── */
  const boot = async (mode, vp, access = null) => {
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(([f, m, a]) => { if (!sessionStorage.getItem('s')) { localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', m); if (a) localStorage.setItem('mw-local-access', JSON.stringify(a)); sessionStorage.setItem('s', '1'); } }, [F, mode, access]);
    const page = await ctx.newPage(), errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && /lazy view|TypeError/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#home`);
    await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(800);
    return { ctx, page, errs };
  };
  const tone = (t) => /تحتاج تدخلك|يحتاج تدخلك/.test(t) ? 'red' : /على المسار/.test(t) ? 'ok' : /لا أعمال|غير متاح/.test(t) ? 'none' : '';
  const lateIn = (t) => /عمل واحد متأخر|عمل متأخر/.test(t) ? 1 : /عملين متأخرين|عملان متأخران/.test(t) ? 2 : Number((t.match(/(\d+) (?:أعمال متأخرة|عملاً متأخراً)/) || [0, 0])[1]);
  /* كل رقم صحة في الصفحة وما يفتحه */
  const numbersOn = (page) => page.evaluate(() => {
    const out = [];
    for (const a of document.querySelectorAll('[data-ck-stat]')) if (a.dataset.ckStat !== 'need') out.push([a.dataset.ckStat, Number(a.dataset.n), a.getAttribute('href')]);
    for (const a of document.querySelectorAll('.td-h-tile')) out.push([a.dataset.one, Number(a.dataset.n), a.getAttribute('href')]);
    for (const a of document.querySelectorAll('[data-dash="late"], [data-dash="at_risk"]')) out.push(['اللوحة ' + a.dataset.dash, Number(a.querySelector('b').textContent), a.getAttribute('href')]);
    for (const a of document.querySelectorAll('.cn-num[data-one="late"], .cn-num[data-one="at_risk"]')) if (a.dataset.n !== '0') out.push(['الكيانات ' + a.dataset.one, Number(a.dataset.n), a.querySelector('a').getAttribute('href')]);
    for (const a of document.querySelectorAll('[data-entity-num="late"], [data-entity-num="risk"]')) if (a.dataset.n !== '0') out.push(['الكيان ' + a.dataset.entityNum, Number(a.dataset.n), a.getAttribute('href')]);
    return out;
  });
  for (const mode of ['lead', 'ops']) {
    TAG = `[سياق ${mode}]`; console.log(`\n— السياق المشترك · ${mode} —`);
    const { ctx, page, errs } = await boot(mode, { width: 1280, height: 900 });

    console.log('(7) الرقم = قائمته تحت كل فلتر');
    for (const f of ['xt=project', 'xk=growth', 'xc=c_m_exec']) for (const lv of ['f_o=', 'f_o=org_m', 'f_o=org_m&f_c=c_m_exec']) for (const h of ['#home', '#today', '#councils']) {
      const url = `${h}?${lv}&${f}`;
      await go(page, url);
      const nums = await numbersOn(page);
      if (h !== '#councils') check(nums.length >= 2, `${url}: أرقام الصحة ظاهرة`, nums.length);
      const bad = [];
      for (const [k, n, href] of nums) {
        await go(page, href);
        const rows = await page.locator('[data-pulse-row]').count();
        if (rows !== n) bad.push(`${k}: ${n} يفتح ${rows}`);
      }
      check(!bad.length, `${url}: ${nums.length} أرقام = صفوف قوائمها`, bad.join(' | '));
    }

    const clear = async () => { await go(page, '#admin'); await page.evaluate(() => { localStorage.removeItem('mi_ctx'); sessionStorage.removeItem('mi_ctx_tab'); }); };
    await clear();
    console.log('(8) حكم الكيان نفسه في كل صفحة، والسنة القادمة خارج الفترة');
    for (const f of ['', '&xt=project']) {
      const said = {};
      await go(page, '#councils?f_o=' + f);
      /* الصف يعرض رأس الحكم والأرقام بجانبه، وجملته كاملة في التلميح */
      said['#councils'] = await page.locator('[data-entity="org_c"] [data-entity-verdict]').getAttribute('title');
      if (f) check(/ضمن الفلتر/.test(await text(page, '[data-entity="org_c"] [data-entity-verdict]')), 'والصف يقولها ظاهرة');
      for (const [h, sel] of [['#home?f_o=org_c', VERDICTS['#home']], ['#org?o=org_c', ORG_SAY], ['#matrix?f_o=org_c', VERDICTS['#matrix']], ['#orbit?f_o=org_c', VERDICTS['#orbit']]]) {
        await go(page, h + f); said[h] = await text(page, sel);
        if (/org|matrix|orbit/.test(h.split('?')[0])) check(await page.locator('#ctx-bar:not([hidden]) [data-cx-summary]').count() === 1, `${h}${f}: الفترة مكتوبة على الصفحة`);
      }
      const ts = Object.values(said).map(t => tone(t) + ':' + lateIn(t));
      check(new Set(ts).size === 1 && !ts[0].startsWith(':'), `CMO${f}: الحكم والمتأخر نفسهما في ${ts.length} صفحات (${ts[0]})`, JSON.stringify(said));
      check(Object.values(said).every(t => /CMO/.test(t)), `CMO${f}: الجملة تسمّي الكيان`, JSON.stringify(said));
      if (f) check(Object.entries(said).every(([, t]) => /ضمن الفلتر/.test(t)), `CMO${f}: كل حكم مصفّى يقول «ضمن الفلتر»`, JSON.stringify(said));
    }
    await go(page, '#councils?f_o=org_m&f_c=c_m_exec&xt=project');
    /* T4: المجلس الواحد يفتح صفحته: جملتها هي الحكم */
    check(/ضمن الفلتر/.test(await text(page, '[data-gv-say]')), 'حكم المجلس المضيَّق المصفّى يقول «ضمن الفلتر»', await text(page, '[data-gv-say]'));
    /* السياق المحفوظ يلازم الصفحة بلا شريط */
    await go(page, '#home?f_o=&xt=project'); await go(page, '#matrix?f_o=org_c');
    check(/ضمن الفلتر/.test(await text(page, VERDICTS['#matrix'])), 'السياق المحفوظ يحكم #matrix أيضاً');
    await page.click('[data-cx-clear]', { timeout: 3000 }).catch(() => fail('لا زر ✕ على شارة الفترة')); await page.waitForTimeout(700);
    check(!/ضمن الفلتر/.test(await text(page, VERDICTS['#matrix'])), '✕ على شارة الفترة يعيد الافتراضي');

    console.log('(9) شريط الكيانات وبطاقة المجلس');
    await go(page, '#today?f_o=&xc=c_m_exec');
    const strip = await page.evaluate(() => [...document.querySelectorAll('.td-org')].map(a => ({ id: a.dataset.org, out: a.hasAttribute('data-outside'), t: a.innerText.replace(/\s+/g, ' ') })));
    if (strip.length) {
      check(strip.filter(o => !o.out).map(o => o.id).join() === 'org_m' && strip.filter(o => o.out).every(o => /خارج الفلتر/.test(o.t) && !/على المسار|متأخر/.test(o.t)), '#today: كيان خارج الفلتر بلا حكم', JSON.stringify(strip));
      await go(page, '#today?f_o=&xt=project');
      const sum = await page.evaluate(() => ({ strip: [...document.querySelectorAll('.td-org')].map(a => a.innerText), late: Number(document.querySelector('.td-h-tile[data-one="late"]').dataset.n) }));
      check(sum.strip.reduce((a, t) => a + lateIn(t), 0) === sum.late, `#today: مجموع الكيانات = خانة المتأخر (${sum.late})`, JSON.stringify(sum));
    } else check(mode === 'lead', '#today: شريط الكيانات');
    await clear();
    { await go(page, '#councils?gv=councils&f_o='); const card = await text(page, `.cc-card[data-cc="${DEC_COUNCIL}"] .cc-meet`); check(/1 قرار معلّق/.test(card), 'بطاقة المجلس تعدّ قرار المنتج', card); }
    await go(page, '#portfolio?pf=pf_c_exec');
    check(/متأخر \d+ (يوماً|أيام): (مرحلة|معلم) «/.test(await text(page, '#app-root')), 'صفحة المحفظة: سبب التأخر من مصدر الطابور');

    console.log('(10) الموقوف لا يُسقط الخريطة');
    for (const h of ['#map?mt=tree&f_o=org_m&f_c=c_m_exec', '#map?mt=graph&f_o=org_m', '#map?mt=rel&f_o=org_m', '#map?mt=net&f_o=org_m', '#map?key=item:w_m_exec_paused', '#map?key=concept:k_m_exec', '#item?id=w_m_exec_paused']) {
      errs.length = 0; await go(page, h); await page.waitForTimeout(400);
      const t = await text(page, '#app-root');
      check(!errs.length && t.length > 40 && !/undefined/.test(t), `${h}: تُرسم بلا خطأ ولا undefined`, errs[0] || t.slice(0, 80));
      if (h.includes('mt=tree')) { await page.locator('[data-gt-all]').click(); check(await page.locator('[data-tree] [data-gt]').count() > 3, 'الشجرة: عقدها ظاهرة', await page.locator('[data-tree] [data-gt]').count()); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', errs[0]);
    await ctx.close();
  }

  for (const views of [['workbench'], ['tree', 'workbench']]) for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    TAG = `[محجوب ${views.join('+')} ${vp.width}]`; console.log(`\n(11) مجلس واحد بلا «المحافظ» · ${views.join('+')} · ${vp.width}px`);
    const { ctx, page, errs } = await boot('ops', vp, { role: 'viewer', rows: [{ council_id: 'c_m_exec', role: 'viewer' }], views });
    for (const h of ['#home', '#today', '#councils', '#councils?gv=councils&f_o=', '#orbit', '#matrix', '#org?o=org_m', '#org?o=org_m&f_o=org_m&tab=councils']) {
      await go(page, h);
      const t = await text(page, '#app-root');
      check(!/لا عمل متأخر|بلا أعمال متأخرة|لا أعمال في هذا النطاق|✓ لا قرارات معلّقة/.test(t), `${h}: لا يُقال «لا متأخر» عمّا حُجب`, (t.match(/.{0,50}(لا عمل متأخر|بلا أعمال متأخرة|لا أعمال في هذا النطاق).{0,30}/) || [''])[0]);
      const v = await page.evaluate(() => [...document.querySelectorAll('[data-verdict], [data-entity-verdict], [data-ck-verdict]')].map(e => e.innerText.replace(/\s+/g, ' ')).filter(x => /على المسار|تدخلك/.test(x)));
      check(!v.length, `${h}: لا حكم على محجوب`, v[0]);
      const zero = await page.evaluate(() => [...document.querySelectorAll('[data-dash="late"], [data-dash="at_risk"], [data-ck-stat="late"], [data-ck-stat="risk"], [data-entity-num="late"], .td-h-tile, [data-go="late"]')].filter(e => /^\s*0/.test(e.innerText) || e.dataset.n === '0').map(e => e.innerText.replace(/\s+/g, ' ')));
      check(!zero.length, `${h}: لا «0» زائفة`, zero.join(' | '));
      for (const href of await page.evaluate(() => [...new Set([...document.querySelectorAll('#app-root a[data-dash], #app-root a[data-ck-stat], #app-root .td-h-tile')].map(a => a.getAttribute('href')))])) {
        await go(page, href);
        const at = await page.evaluate(() => location.hash);
        check(at.split('?')[0] === href.split('?')[0], `${h}: ${href} يفتح صفحة متاحة`, at);
      }
    }
    check(!errs.length, 'لا أخطاء JavaScript', errs[0]);
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
if (failures.length) { console.log(`\n✗ ${failures.length} فشل:\n` + failures.join('\n')); process.exit(1); }
console.log('\n✓ trust: كل الفحوص نجحت');
