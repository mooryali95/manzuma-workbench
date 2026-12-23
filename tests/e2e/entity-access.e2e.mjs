/* صفحة الكيان لمن لا يرى المحافظ: لا اسم محفظة ولا عمل ولا قرار ولا مالية في أي تبويب، والكيان المحجوب لا يُذكر اسمه.
   المستخدم الكامل ضابط الفحص: الأسماء نفسها تظهر له. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const root = resolve(import.meta.dirname, '../..');
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png' };
const url = 'https://access.test', HIDE = 'سريّ';
const fixture = {
  orgs: [{ id: 'o1', name_ar: 'كيان ظاهر', kind: 'company', sort_order: 1 }, { id: 'o2', name_ar: 'كيان محجوب', kind: 'company', sort_order: 2 }],
  councils: [{ id: 'c1', name_ar: 'مجلس ظاهر', org_id: 'o1', kind: 'exec', seat_count: 2 }],
  council_kinds: [{ id: 'exec', label_ar: 'تنفيذي', sort_order: 1 }], portfolio_kinds: [{ id: 'growth', label_ar: 'نمو', sort_order: 1 }],
  portfolios: [{ id: 'p1', name_ar: 'محفظة ' + HIDE, council_id: 'c1', kind: 'growth' }],
  concepts: [{ id: 'k1', portfolio_id: 'p1', council_id: 'c1', name: 'خط ' + HIDE }],
  products: [{ id: 'pr1', parent_id: 'k1', name: 'منتج ' + HIDE, brand_id: 'b1' }], initiatives: [], projects: [{ id: 'w1', parent_id: 'k1', name: 'مشروع ' + HIDE, brand_id: 'b1', orbit_decision: 'قرار ' + HIDE, orbit_decision_since: '2026-01-01' }],
  project_phases: [{ id: 'ph', item_id: 'w1', name_ar: 'مرحلة ' + HIDE, start_date: '2025-01-01', end_date: '2025-02-01' }],
  finance: [{ id: 'f1', item_id: 'w1', contract_value: 777123 }], brands: [{ id: 'b1', name: 'براند ظاهر', org_id: 'o1', is_active: true }], brand_orgs: [{ id: 'bo', brand_id: 'b1', org_id: 'o2' }], council_seats: [], council_reqs: [], council_orgs: [], item_links: [], tasks: [], individuals: [], entities: [], decisions: []
};
const USERS = { full: ['tree', 'portfolios', 'workbench'], tree: ['tree', 'workbench'], none: ['workbench'] };
const LEAK = new RegExp(`${HIDE}|777|رؤية|قرارات معلّقة`);

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const [who, views] of Object.entries(USERS)) for (const mode of ['ops', 'lead']) {
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 760 } });
    await ctx.route('**/*', async r => {
      const u = new URL(r.request().url()), path = resolve(root, '.' + u.pathname);
      if (u.origin !== url || !path.startsWith(root + sep)) return r.abort();
      let body = await readFile(path);
      if (u.pathname === '/config.js') body = String(body).replace("BACKEND = 'supabase'", "BACKEND = 'local'");
      await r.fulfill({ body, contentType: types[extname(path)] || 'application/octet-stream' });
    });
    await ctx.addInitScript(([f, v, m]) => {
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', m);
      localStorage.setItem('mw-local-access', JSON.stringify({ role: 'viewer', views: v, all_councils: true }));
    }, [fixture, views, mode]);
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const open = async (id, extra = '') => {
      await page.goto(`${url}/index.html#org?o=${id}&f_o=${id}${extra}`); await page.reload();
      await page.locator('#app-root .og-page').waitFor();
      return page.evaluate(() => document.querySelector('#app-root').innerHTML + document.querySelector('#page-crumbs').innerHTML + document.title);
    };
    const tabs = () => page.$$eval('[data-og-tabs] [data-tab]', xs => xs.map(x => x.dataset.tab));
    for (const extra of ['', '&tab=councils', '&tab=portfolios', '&tab=portfolios&by=council', '&tab=brands', '&look=orbit', '&dr=n:late|o1']) {
      const html = await open('o1', extra);
      assert.ok(html.includes('كيان ظاهر'), `${who} ${mode} ${extra}: الاسم`);
      if (who === 'full') { if (!extra || extra === '&tab=portfolios') assert.match(html, LEAK, `${mode} ${extra}: الضابط`); continue; }
      assert.doesNotMatch(html, LEAK, `${who} ${mode} ${extra}`);
      assert.ok(!(await tabs()).some(t => t === 'overview' || t === 'portfolios'), 'لا تبويب محجوب');
      /* المسار والعنوان باسم القسم المعروض لا المطلوب */
      if (extra === '&tab=portfolios') assert.match(await page.evaluate(() => document.querySelector('#page-crumbs').textContent + document.title), /المجالس/, `${who} ${mode}: اسم القسم المعروض`);
    }
    /* بطاقة البراند: اسمه وكيانه، بلا خط ولا محفظة ولا منتج */
    for (const h of ['councils?gv=brands&f_o=', 'org?o=o1&f_o=o1&tab=brands']) {
      await page.goto(`${url}/index.html#${h}`); await page.reload(); await page.locator('[data-brand="b1"]').first().waitFor();
      const card = await page.locator('[data-brand="b1"]').first().evaluate(x => x.outerHTML);
      assert.ok(card.includes('براند ظاهر'), 'البراند باسمه');
      if (who === 'full') assert.match(card, LEAK, `${mode} ${h}: الضابط`);
      else assert.doesNotMatch(card, new RegExp(LEAK.source + '|بلا منتج|خطة|تطبيق'), `${who} ${mode} ${h}`);
      if (who === 'none') assert.ok(!card.includes('كيان محجوب'), 'ولا كيان محجوب على بطاقته');
    }
    if (who === 'none') {
      await open('o2');
      const text = await page.evaluate(() => [...document.querySelectorAll('body *')].filter(e => e.getClientRects().length && !e.children.length).map(e => e.textContent).join('\n') + document.title);
      assert.ok(text.includes('هذا الكيان غير متاح لك') && !text.includes('كيان محجوب'), 'المحجوب لا يُذكر');
      /* ولا في قائمة المستوى ولا البحث ولا رابط يحمل الكيان إلى صفحة أخرى */
      const body = () => page.evaluate(() => document.body.innerText + document.title);
      for (const h of ['today', 'today?f_o=o2']) {
        await page.goto(`${url}/index.html#${h}`); await page.reload(); await page.waitForTimeout(500);
        assert.ok(!(await page.evaluate(() => document.querySelector('#level-bar').innerHTML + document.title)).includes('كيان محجوب'), `${h}: الشريط`);
        const b = page.locator('#level-bar button').first();
        if (await b.count()) { await b.click(); await page.waitForTimeout(250); const t = await body(); assert.ok(t.includes('كيان ظاهر') && !t.includes('كيان محجوب'), `${h}: قائمة المستوى`); await page.keyboard.press('Escape'); }
      }
      await page.keyboard.press('Control+k'); await page.waitForTimeout(300); await page.keyboard.type('كيان'); await page.waitForTimeout(400);
      assert.ok((await body()).includes('كيان ظاهر') && !(await body()).includes('كيان محجوب'), 'البحث يذكر الظاهر وحده');
    }
    assert.deepEqual(errors, []);
    console.log('✓', who, mode);
    await ctx.close();
  }
} finally { await browser.close(); }
