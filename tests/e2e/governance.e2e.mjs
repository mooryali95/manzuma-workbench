/* فحص القراءة والاسترجاع على جهازين، مع عزل الطلبات داخل سياق الاختبار. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';
import { networkFixture } from '../fixtures/network.mjs';

const root = resolve(import.meta.dirname, '../..');
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png' };
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const url = 'https://network.test';
try {
  for (const [width, disabled] of [[1280, false], [390, false]]) {
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: 720 },
      reducedMotion: width === 390 ? 'reduce' : 'no-preference' });
    const errors = [];
    await ctx.route('**/*', async r => {
      const u = new URL(r.request().url());
      const path = resolve(root, '.' + u.pathname);
      if (u.origin !== url || !path.startsWith(root + sep)) return r.abort();
      let body = await readFile(path);
      if (u.pathname === '/config.js') {
        body = String(body).replace("BACKEND = 'supabase'", "BACKEND = 'local'");
        if (disabled) body = body.replace(/(brandPaths|routeMotion|routeReturn): true/g, '$1: false');
      }
      await r.fulfill({ body, contentType: types[extname(path)] || 'application/octet-stream' });
    });
    const fixture = networkFixture();
    fixture.individuals.push({ id: 'twin', name_ar: fixture.individuals[0].name_ar, affiliation: 'internal' });
    fixture.resource_orgs = [
      { id:'ra', org_id:'origin', individual_id:'person', affiliation:'internal', capacity:1 },
      { id:'rb', org_id:'host', individual_id:'person', affiliation:'external', capacity:2 }
    ];
    await ctx.addInitScript(f => {
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* R2: الفحص يمرّن أدوات «التشغيل» (الصفحات في «القيادة» ملخص للقراءة) */
    }, fixture);
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', e => errors.push(e.message));
    const go = route => page.goto(url + '/index.html#' + route);
    const $ = selector => page.locator(selector);
    const confirm = async () => {
      await $('#modal-confirm').click();
      await $('.modal[data-open="true"]').waitFor({ state:'hidden' });
    };
    const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
    try {
      await go('resources?rt=ind&f_o=&f_c=');
      await $('.rs-card[data-rid="person"]').waitFor();
      await fits();
      assert.ok(await $('.rs-f select, .rs-f input').evaluateAll(nodes => nodes.every(n => n.offsetHeight >= 44)));
      assert.deepEqual((await $('.rs-card .rs-id bdi').allTextContents()).sort(), ['person', 'twin']);
      assert.match(await $('.rs-card[data-rid="person"]').innerText(), /مقعد واحد من 2/);
      await $('select[data-f=rc]').selectOption('home');
      await $('select[data-f=rcap]').selectOption('full');
      assert.equal(await $('.rs-card').count(),1);
      assert.match(await $('.rs-card').innerText(),/داخلي/);
      await $('select[data-f=rc]').selectOption('founding');
      assert.equal(await $('.rs-card').count(),0);
      await $('select[data-f=rcap]').selectOption('available');
      assert.match(await $('.rs-card').innerText(),/خارجي/);
      await $('.rs-card').click();
      await $('[data-tab=data]').click();   /* v6_115: الانتماء والسعة في «البيانات والسجل» */
      await $('[data-member="host"]').click();
      await $('.pf-modal .field-more > summary').click(); await $('[data-name="cap:host"]').fill('3');
      await confirm();
      assert.equal((await stored()).resource_orgs.find(r => r.id === 'rb').capacity, 3);
      await $('[data-assign-person]').click();
      await $('[data-name=title]').fill('تكليف فريد');
      await confirm();
      assert.equal((await stored()).tasks[0].assignee_individual_id, 'person');
      await go('resources?rt=ind&rid=twin&f_o=&f_c=');
      await $('[data-rid="twin"][class*=hero]').waitFor();
      assert.doesNotMatch(await $('[data-panel]').innerText(),/تكليف فريد/);
      await go('council?id=home&sec=terms');
      // Immediate interaction must survive the delayed initial focus of the form.
      const keptFocus = await $('[data-plan-term]').evaluate(async button => {
        button.click();
        const input = document.querySelector('[data-name=seat_count]');
        input.focus();
        await new Promise(resolve => setTimeout(resolve, 150));
        return document.activeElement === input;
      });
      assert.ok(keptFocus);
      await $('[data-name=seat_count]').fill('6');
      await $('[data-name=delegation]').fill('مراجعة الخطة');
      await confirm();
      assert.equal((await stored()).council_terms.find(t => t.state === 'planned').seat_count, 6);
      await $('[data-plan-term]').click();
      await $('[data-name=seat_count]').fill('8');
      await confirm();
      assert.equal((await stored()).council_terms.find(t => t.state === 'planned').seat_count, 8);
      assert.match(await $('[data-next-term]').innerText(), /8 مقاعد/);
      assert.equal(await $('.st-seat').count(),4);
      await $('[data-start-term]').click();
      await confirm();
      await $('[data-past-term]').waitFor();
      assert.match(await $('[data-past-term]').innerText(), /مثبت 1/);
      assert.equal(await $('.st-seat').count(),8);
      assert.equal(await $('.st-seat[data-state="vacant"] [data-fill]').count(), 8);   /* T4: النواقص في الرأس وعلى الصفوف */
      await fits();
      await go('admin?tab=structure');
      await $('[data-review-homes]').click();
      assert.match(await $('[data-review-result]').innerText(),/مقارنة محلية/);
      await $('[data-start-builder]').click();
      await $('[data-org-name]').fill('كيان اختبار');
      await $('[data-row-add]').click();
      await $('[data-row="3"] [data-field=existing]').selectOption('founding');
      await $('[data-pause]').click();
      await page.reload();
      await $('[data-start-builder]').click();
      assert.equal(await $('[data-org-name]').inputValue(),'كيان اختبار');
      assert.equal(await $('[data-row]').count(),4);
      await fits();
      await $('[data-preview]').click();
      await $('[data-commit]').waitFor();
      assert.equal((await stored()).orgs.length,2);
      await $('[data-commit]').click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')).council_orgs?.length === 1);
      const data = await stored();
      assert.equal(data.councils.length,6);
      assert.equal(data.councils.find(c => c.id === 'founding').org_id,'host');
      const newOrg = data.council_orgs[0].org_id;
      await go('org?o=' + newOrg + '&f_o=' + newOrg + '&tab=councils');   /* المجالس المرتبطة في تبويب «المجالس» */
      await $('[data-associated] a').click();
      await $('[data-council-page="founding"]').waitFor();
      assert.match(page.url(),/#council\?id=founding/);
      await page.goBack();
      await $('[data-associated]').waitFor();
      await $('[data-bind-council]').click();
      await $('[data-name=cid]').selectOption('home');
      await confirm();
      assert.equal(await $('[data-associated] a').count(), 2);
      await $('[data-detach]').last().click();
      await confirm();
      assert.equal(await $('[data-associated] a').count(), 1);
      assert.equal((await stored()).councils.find(c => c.id === 'home').org_id, 'origin');
      await fits();
      assert.deepEqual(errors, []);
      console.log('✓', width, 'السعة والتكليف والدورة والبناء والاستئناف والرجوع');
    } catch (e) {
      console.error(errors, page.url(), (await page.locator('body').innerText()).slice(-570));
      throw e;
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }
