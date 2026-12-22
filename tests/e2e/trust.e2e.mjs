/**
 * tests/e2e/trust.e2e.mjs  (P1a «الثقة: حكم واحد ورقم يفتح قائمته»)
 * البذرة: tests/fixtures/one-source-seed.mjs + عمل متأخر بمرحلة فائتة منذ 5 أيام، ومنجز، ومغلق، ومؤرشف، وعمل بلا خطة، واجتماعا MI.
 *  (1) حكم واحد: جملة #home و#councils و#orbit و#matrix و#board بالنبرة والعدد نفسيهما، والكيان كذلك؛ ولا «بلا اختناق»؛
 *      و«على المسار» مع متأخر لا تُقال إلا وعدد المتأخر في الجملة نفسها.
 *  (2) المتأخر يشرح نفسه: #item (في الوضعين) ودرج «القيادة» بالشارة والسبب نفسه الذي في الطابور، والمرحلة المتأخرة موسومة،
 *      و«الخطوة التالية» تعالج التأخير أولاً؛ والمنجز 100% بلا «اربط خطته»؛ والمؤرشف باسمه وحاله وطريقه لا «غير موجود».
 *  (3) كل رقم صحة في #today (الخانات ولوحة المؤشرات) و#home يفتح قائمة بعدده بالضبط، وليست #matrix.
 *  (4) الكمية نفسها بالرقم نفسه: #lenses و#orbit و#matrix و#roadmap (أو حاشية «س = ص ± …»)، ومجموع الكيانات.
 *  (5) فلتر المجلس في شريط السياق: الكيان خارج الفلتر «خارج الفلتر» بلا حكم ولا أرقام، والحكم المصفّى يسمّي نفسه.
 *  (6) «المجلس الأمناء» لا يظهر. و390px بلا تمرير أفقي، ولا أخطاء JavaScript.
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

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const mode of ['lead', 'ops']) for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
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
        if (h !== '#home') await go(page, `${h}?${LV(o)}`);
        else await go(page, o ? `#org?o=${o}` : '#home?f_o=');
        const t = await text(page, sel);
        said[h] = /تحتاج تدخلك|يحتاج تدخلك/.test(t) ? 'red' : /على المسار/.test(t) ? 'ok' : '';
        check(new RegExp(`(^|\\D)${late} (أعمال متأخرة|عملاً متأخراً)`).test(t), `${o || 'القمة'} ${h}: الجملة تذكر المتأخر نفسه (${late})`, t.slice(0, 120));
        const all = await text(page, '#app-root');
        check(!/بلا اختناق|يتحرك بلا/.test(all), `${o || 'القمة'} ${h}: لا جملة مطمئنة مستقلة`);
      }
      check(new Set(Object.values(said)).size === 1 && said['#home'], `${o || 'القمة'}: الرأس نفسه في كل الصفحات`, JSON.stringify(said));
    }
    /* كل صفحة: «على المسار» جملةً مع متأخر لا تُقال إلا ومعها عدده */
    for (const h of ['#home', '#entities', '#councils', '#board', '#orbit', '#today', '#portfolio?pf=pf_m_exec']) {
      await go(page, h + (h.includes('?') ? '' : '?f_o='));
      const bad = await page.evaluate(() => [...document.querySelectorAll('[data-verdict], [data-entity-verdict], [data-ck-verdict]')].map(e => e.innerText.replace(/\s+/g, ' ')).filter(t => /على المسار، بلا/.test(t)));
      const cards = await page.evaluate(() => [...document.querySelectorAll('[data-entity]')].map(c => ({ t: c.querySelector('[data-entity-verdict]')?.innerText || '', late: Number(c.querySelector('[data-entity-num="late"]')?.dataset.n || 0) })));
      check(!bad.length || h === '#entities', `${h}: لا حكم «بلا أعمال متأخرة» والمتأخر أكبر من صفر`, bad[0]);
      if (h === '#entities') check(cards.length >= 4 && cards.every(c => !c.late || /متأخر/.test(c.t)), '#entities: كل بطاقة فيها متأخر تذكره جملتها', JSON.stringify(cards.find(c => c.late && !/متأخر/.test(c.t)) || cards.length));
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
    await go(page, '#lenses?lv=pf&f_o=');
    const lens = await page.evaluate(() => { const n = (q) => [...document.querySelectorAll(q)].reduce((a, x) => a + Number(x.textContent.replace(/\D/g, '') || 0), 0); return { all: n('#app-root .ln-late'), foot: n('#app-root tr[data-total] .ln-late') }; });
    check(lens.foot === LATE && lens.all === 2 * LATE, `#lenses: المجموع ⚠ = مجموع الخلايا = الأعمال المتأخرة (${LATE})`, JSON.stringify(lens));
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
    await go(page, '#entities?f_o=');
    const ent = await page.evaluate(() => [...document.querySelectorAll('[data-entity]')].reduce((a, c) => { for (const k of ['late', 'risk', 'need']) a[k] += Number(c.querySelector(`[data-entity-num="${k}"]`)?.dataset.n || 0); return a; }, { late: 0, risk: 0, need: 0 }));
    check(ent.late === LATE && ent.risk === REF[''].risk.n, '#entities: مجموع المتأخر والمعرّض = الملخص', JSON.stringify(ent));
    check(ent.need === REF[''].need.n || (await chipsOf()).some(t => t.includes(`${ent.need} = ${REF[''].need.n} `)), `#entities: مجموع «يحتاج انتباهك» (${ent.need}) مشروح مقابل ${REF[''].need.n}`, (await chipsOf()).join(' | '));

    /* (5) فلتر المجلس في شريط السياق */
    console.log('(5) فلتر المجلس');
    await go(page, '#entities?f_o=&xc=c_c_exec');
    const cards = await page.evaluate(() => [...document.querySelectorAll('[data-entity]')].map(c => ({ id: c.dataset.entity, out: c.hasAttribute('data-outside'), v: c.querySelector('[data-entity-verdict]').innerText, n: c.querySelectorAll('[data-entity-num]').length })));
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
    await page.evaluate(() => localStorage.removeItem('mi_ctx'));

    /* (6) الأسماء والعرض */
    console.log('(6) الأسماء والعرض');
    for (const h of ['#home', '#today', '#today?dk=queue', '#councils', '#orbit', '#matrix', '#entities', '#resources', '#map?mt=rel', '#map?mt=graph', '#admin?tab=works', '#roadmap?pv=gantt', '#item?id=w_late5', '#item?id=w_arch', '#structure?fh=ok&f_o=']) {
      await go(page, h);
      const t = await page.evaluate(() => document.body.innerText);
      check(!/المجلس الأمناء/.test(t), `${h}: «مجلس الأمناء»`, (t.match(/.{0,30}المجلس الأمناء.{0,20}/) || [''])[0]);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(over <= 1, `${h}: بلا تمرير أفقي`, over);
    }
    check(!errs.length, 'لا أخطاء JavaScript', errs.slice(0, 2).join(' | '));
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
if (failures.length) { console.log(`\n✗ ${failures.length} فشل:\n` + failures.join('\n')); process.exit(1); }
console.log('\n✓ trust: كل الفحوص نجحت');
