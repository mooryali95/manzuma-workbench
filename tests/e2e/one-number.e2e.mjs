/**
 * tests/e2e/one-number.e2e.mjs  (T1 «مصدر واحد لكل رقم، ومعه مسرد»)
 * البذرة: tests/fixtures/one-source-seed.mjs + قرار منتظر على عمل، وعمل بخطة مقترحة (خطة بانتظار الاعتماد)، وعمل منجز.
 *  (1) «يحتاج انتباهك» (حجم الطابور) في الملخص = عدد #queue = صف الكيان في «الكيانات» (#councils)، في القمة والكيان، بالوضعين.
 *  (2) «قرارات معلّقة» (الرسمية وحدها) الرقم نفسه في #home و#board و#councils و#today، وأصغر من الطابور.
 *  (3) الأعمال والتغطية: #board = #home؛ وحيث يختلف الأساس (#orbit، #admin الأعمال) حاشية «س = ص ± …» بتلميح وaria.
 *  (4) المسرد «ⓘ ما معنى هذا الرقم؟» يفتح تعريفات عربية من مصدر واحد، ويُغلق.
 *  (5) لا معرّفات داخلية (w_/pf_/council_/org_) ولا undefined/null/NaN في النص المعروض.
 *  (6) 390px: لا تمرير أفقي والمسرد مفتوح. ولا أخطاء JavaScript.
 *   node tests/e2e/one-number.e2e.mjs      (يحتاج playwright)
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
const AXE_PATH = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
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
const F = oneSourceSeed(TODAY);
F.projects.find(r => r.id === 'w_m_exec_ok').orbit_decision = 'اعتماد الميزانية';
F.projects.push({ id: 'w_m_proposed', name: 'مشروع مقترح (منظومة)', entity_type: 'مشروع', parent_id: 'k_m_exec', is_active: true, status: 'active', plan_lane: 'growth', plan_state: 'proposed' });
F.project_phases.push({ id: 'ph_w_m_proposed', item_id: 'w_m_proposed', name_ar: 'التصميم', start_date: TODAY, end_date: '2027-03-01', status: 'not_started', sort_order: 1 });
F.projects.push({ id: 'w_m_done2', name: 'مشروع منجز (منظومة)', entity_type: 'مشروع', parent_id: 'k_m_founding', is_active: true, status: 'completed', plan_lane: 'founding' });

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const hScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
async function go(page, h, fo) {
  const x = fo == null ? h : h + (h.includes('?') ? '&' : '?') + 'f_o=' + fo;
  await page.evaluate(v => { location.hash = v; }, x);
  await page.waitForTimeout(800);
}
const attrNum = (page, sel, a = 'data-n') => page.evaluate(([s, a]) => { const el = document.querySelector(s); return el ? Number(el.getAttribute(a)) : null; }, [sel, a]);
const textNum = (page, sel) => page.evaluate(s => { const el = document.querySelector(s); return el ? Number(el.textContent.trim()) : null; }, sel);
const RAW = /\b(w|pf|council|org)_[a-z0-9_]+\b|\bundefined\b|\bnull\b|\bNaN\b/;
const rawHit = (page) => page.evaluate((src) => { const t = document.querySelector('#app-root')?.innerText || ''; const m = t.match(new RegExp(src)); return m ? t.slice(Math.max(0, m.index - 40), m.index + 40) : ''; }, RAW.source);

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
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail('التطبيق لم يقلع'); await ctx.close(); continue; }
    await page.waitForTimeout(800);
    const needSel = mode === 'lead' ? '[data-exec-num="need"]' : '[data-ck-stat="need"]';

    for (const fo of [null, 'org_m']) {
      const lv = fo ? 'الكيان' : 'القمة';
      await go(page, '#home', fo);
      const need = await attrNum(page, needSel);
      const dec = await attrNum(page, '[data-kpi-decisions]');
      const works = await attrNum(page, '[data-one-works]', 'data-one-works');
      const needLabel = await page.evaluate(s => document.querySelector(s)?.textContent || '', needSel);
      check(/يحتاج انتباهك/.test(needLabel) && !/ينتظر قراري/.test(needLabel), `${lv}: الطابور بعنوان «يحتاج انتباهك»`, needLabel.trim());
      const href = await page.evaluate(s => document.querySelector(s)?.getAttribute('href') || '', needSel);
      /* القيادة: الرقم يفتح الطابور؛ التشغيل: قائمة صفوفه نفسها (#structure?fh=need)، والطابور من «الطابور ←» */
      check(mode === 'lead' ? href.startsWith('#queue') : href.startsWith('#structure?fh=need'), `${lv}: «يحتاج انتباهك» يفتح الطابور/قائمته`, href);
      check(dec >= 1 && need > dec, `${lv}: «قرارات معلّقة» (${dec}) رسمية وأصغر من الطابور (${need})`);
      await go(page, '#queue', fo);
      check(await textNum(page, '[data-queue-count]') === need, `${lv}: عدد #queue = «يحتاج انتباهك» (${need})`, String(await textNum(page, '[data-queue-count]')));
      await go(page, '#board', fo);
      check(await attrNum(page, '[data-one-decisions]', 'data-one-decisions') === dec, `${lv}: قرارات #board = الملخص (${dec})`, String(await attrNum(page, '[data-one-decisions]', 'data-one-decisions')));
      check(await attrNum(page, '.bd-kpis', 'data-one-works') === works, `${lv}: أعمال #board = الملخص (${works})`);
      const cov = await page.evaluate(() => document.querySelector('[data-one-coverage]')?.getAttribute('data-one-coverage'));
      check(Number(cov) > 0, `${lv}: التغطية ليست 0٪ والأعمال بمراحل`, cov);
      await go(page, fo ? `#org?o=${fo}` : '#councils', fo || '');
      const cDec = await attrNum(page, fo ? '[data-sec="decisions"]' : '.cn-num[data-one="decisions"]');
      check(cDec === dec, `${lv}: قرارات ${fo ? 'صفحة الكيان' : '«الكيانات»'} = الملخص (${dec})`, String(cDec));
      await go(page, '#today', fo);
      check(await attrNum(page, '[data-one-decisions]', 'data-one-decisions') === dec, `${lv}: قرارات #today = الملخص (${dec})`, String(await attrNum(page, '[data-one-decisions]', 'data-one-decisions')));
      check((await page.evaluate(() => document.querySelector('.td-h')?.textContent || '')).trim() !== '' &&
        await page.evaluate(() => { const h = document.querySelector('.td-h'); const hero = document.querySelector('.td-hero'); return !!h && getComputedStyle(h).color !== getComputedStyle(hero).borderTopColor; }),
        `${lv}: عنوان «اليوم» بلون فاتح لا تيل على تيل`);
      await go(page, '#orbit', fo);
      check(await attrNum(page, '#ob-decisions [data-one-decisions]', 'data-one-decisions') === dec, `${lv}: قرارات #orbit = الملخص (${dec})`, String(await attrNum(page, '#ob-decisions [data-one-decisions]', 'data-one-decisions')));
      const chip = await page.evaluate(() => { const c = document.querySelector('.ob-kpis ~ [data-kpi-basis], [data-kpi-basis]'); return c ? { t: c.textContent, aria: c.getAttribute('aria-label') || '', title: c.getAttribute('title') || '' } : null; });
      check(!!chip && new RegExp(`= ${works} `).test(chip.t) && chip.title && chip.aria, `${lv}: #orbit حاشية الأساس المختلف بتلميح وaria`, chip ? chip.t : 'لا حاشية');
      {
        await go(page, '#entities?f_o=');   /* القديم ← #councils */
        if (fo) {
          const card = await attrNum(page, `[data-entity="${fo}"] [data-entity-num="need"]`);
          check(card === need, `${lv}: صف الكيان في «الكيانات» (#councils) = «يحتاج انتباهك» في ملخصه (${need})`, String(card));
        }
      }
    }

    /* الإدارة: قائمة الصيانة تعدّ المنجز ← حاشية */
    if (mode === 'ops' && vp.width === 1280) {
      await go(page, '#admin?tab=works');
      const t = await page.evaluate(() => document.querySelector('.adm-sum [data-kpi-basis]')?.textContent || '');
      check(/= \d+ \+ \d+ منجزة أو مغلقة/.test(t), '#admin الأعمال: حاشية «المنجزة أو المغلقة»', t);
    }

    /* axe على الحواشي والمسرد حيث تظهر (#board بفلتر، #orbit، #councils، #admin) */
    if (vp.width === 1280) for (const h of ['#board?f_k=project', '#orbit', '#councils', '#admin?tab=works', '#home']) {
      await go(page, h);
      if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: AXE_PATH });
      const v = await page.evaluate(async () => {
        const inc = [...document.querySelectorAll('[data-kpi-basis], [data-kpi-glossary], [data-kpi-decisions]')];
        if (!inc.length) return null;
        const r = await window.axe.run(inc, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } });
        return r.violations.map(x => x.id);
      });
      if (v !== null) check(!v.length, `${h}: axe بلا مخالفات على الحاشية والمسرد`, v.join(','));
    }

    /* المسرد */
    await go(page, '#home');
    const gl = page.locator('[data-kpi-glossary]').first();
    await gl.locator('summary').click();
    const open = await gl.evaluate(d => d.open && d.querySelector('dl').getBoundingClientRect().height > 0);
    const defs = await gl.evaluate(d => [...d.querySelectorAll('[data-kpi-def]')].map(x => x.dataset.kpiDef));
    check(open && defs.includes('needsAttention') && defs.includes('pendingDecisions') && defs.includes('coverage'), 'المسرد «ما معنى هذا الرقم؟» يفتح بالتعريفات', defs.join(','));
    if (vp.width === 390) check(!(await hScroll(page)), '390px: لا تمرير أفقي والمسرد مفتوح');
    await gl.locator('summary').click();
    check(!(await gl.evaluate(d => d.open)), 'المسرد يُغلق');

    /* لا معرّفات خام */
    for (const h of ['#home', '#board', '#councils', '#today', '#tasks', '#queue', '#orbit', '#portfolio?pf=pf_m_exec', '#councils?gv=councils&f_o=', '#councils?gv=pf&f_o=', '#org?o=org_m&f_o=org_m']) {
      await go(page, h);
      const hit = await rawHit(page);
      check(!hit, `${h}: لا معرّف داخلي ولا undefined`, hit);
      if (vp.width === 390 && !hit) { if (await hScroll(page)) fail(`${h}: تمرير أفقي على 390px`); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', errs.slice(0, 2).join(' | '));
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
if (failures.length) { console.log(`\n✗ ${failures.length} فشل:\n` + failures.join('\n')); process.exit(1); }
console.log('\n✓ one-number: كل الفحوص نجحت');
