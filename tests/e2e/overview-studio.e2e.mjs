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
    await ctx.addInitScript(f => {
      if (!localStorage.getItem('manzuma_wb_v4')) localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
    }, fixture);
    const page = await ctx.newPage();
    page.setDefaultTimeout(25000);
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
      await go('home?f_o=');
      await $('.vs-stage').waitFor();
      await fits();
      const shot=async label=>{if(process.env.SHOTS) {await page.waitForTimeout(420);await page.screenshot({path:'/tmp/vs-'+label+width+'.png'});}};
      await shot('home');
      await $('.vs-tools a[href*="look=tree"]').click();
      await $('[data-drop-o="origin"]').waitFor();
      await fits();
      await page.locator(".vs-grid").scrollIntoViewIfNeeded(); await shot('tree');
      if(width>400) await $('[data-move][data-id="home"]').dragTo($('[data-drop-o="host"]'), {targetPosition:{x:28,y:34}});
      else await $('[data-move][data-id="home"]').click();
      const dest=$('[data-name=dest]');
      if(width===390) await dest.selectOption('host');
      assert.equal(await dest.inputValue(),'host');
      assert.equal((await stored()).councils.find(c=>c.id==='home').org_id,'origin');
      await $('#modal-cancel').click();
      if(await $('#modal-cancel.confirm-discard').count())await $('#modal-cancel').click();
      await $('.modal[data-open="true"]').waitFor({state:'hidden'});
      await $('[data-focus=p]').selectOption('growth');
      await page.waitForURL(/f_pf=growth/);
      await $('.og-page .vs').waitFor();
      assert.equal(await $('[data-focus=c]').inputValue(),'home');
      assert.equal(await $('.vs-branch').count(),1);
      await $('.vs-tools a[href*="look=orbit"]').click();
      await $('.vs .ob-title').waitFor();
      await fits();
      await shot('orbit');
      await page.reload();
      await $('.vs .ob-title').waitFor();
      assert.equal(await $('[data-focus=p]').inputValue(),'growth');
      await $('#level-bar [data-lv-home]').click();
      await page.waitForURL(/#home.*look=orbit/);
      await $('.hm-page .vs .ob-title').waitFor();
      assert.equal(await $('[data-focus=p]').inputValue(),'');
      await page.goBack();
      await $('.og-page .vs .ob-title').waitFor();
      assert.equal(await $('[data-focus=p]').inputValue(),'growth');
      await $('.vs-tools a[href*="look=network"]').click();
      await $('.vs-org a[href*="council=founding"]').first().waitFor();
      await fits();
      await $('.vs-tools a[href*="look=tasks"]').click();
      await $('[data-scene] [data-add-step=task]').click();
      await $('[data-name=name]').fill('تحقق من التنفيذ');
      await confirm();
      assert.equal((await stored()).tasks[0].link_id,'growth');
      const download=page.waitForEvent('download');
      await $('[data-export-tasks]').click();
      const exported=JSON.parse(await readFile(await (await download).path(),'utf8'));
      assert.equal(exported.tasks[0].link_id,'growth');
      await $('[data-build]').click();
      await $('[data-journey] [data-add-step=portfolio]').click();
      assert.equal(await $('[data-name=council_id]').inputValue(),'home');
      await $('[data-name=name_ar]').fill('محفظة إضافية');
      await confirm();
      const added=(await stored()).portfolios.find(p=>p.name_ar==='محفظة إضافية');
      assert.equal(added.council_id,'home');
      await page.waitForURL(u=>u.hash.includes('f_pf='+added.id));
      await $('.vs-grid [data-move][data-id="'+added.id+'"]').waitFor();
      assert.equal(await $('[data-focus=p]').inputValue(),added.id);
      for (const [step,label] of [['brand','براند التجربة'],['project','مشروع التجربة']]) {
        if(!await $('[data-journey]').isVisible()) await $('[data-build]').click();
        await $('[data-add-step="'+step+'"]').click();
        await $('[data-name=name]').fill(label);
        if(step==='project')assert.equal(await $('[data-name=brand] option:checked').innerText(),'براند التجربة');
        await confirm();
      }
      const created=await stored();
      const brand=created.brands.find(b=>b.name==='براند التجربة');
      assert.equal(brand.org_id,'origin');
      assert.equal(brand.portfolio_id,added.id);
      const project=created.projects.find(w=>w.name==='مشروع التجربة');
      assert.equal(project.brand_id,brand.id);
      await $('[data-journey] [data-add-step=task]').click();
      assert.equal(await $('[data-name=node]').inputValue(),'item:'+project.id);
      await $('[data-name=name]').fill('متابعة المشروع');
      await confirm();
      assert.equal((await stored()).tasks.find(t=>t.title==='متابعة المشروع').link_id,project.id);
      await go('home?f_o=&f_c=&f_pf=');
      await $('.hm-page [data-build]').waitFor();
      if(!await $('[data-journey]').isVisible())await $('[data-build]').click();
      await $('[data-add-step=council]').click();
      await $('[data-name=name_ar]').fill('مجلس عام');
      await $('[data-name=org_id]').selectOption('__general');
      await confirm();
      const general=(await stored()).councils.find(c=>c.name_ar==='مجلس عام');
      assert.equal(general.org_id,null);
      await page.waitForURL(u=>u.hash.includes('f_c='+general.id));
      await $('.vs-branch [data-move][data-id="'+general.id+'"]').waitFor();
      await go('home?look=tree&f_o=');
      await $('[data-move][data-id="growth"]').click();
      await $('[data-name=dest]').selectOption('founding');
      await confirm();
      const moved=await stored();
      assert.equal(moved.portfolios.find(r=>r.id==='growth').council_id,'founding');
      assert.equal(moved.concepts.find(r=>r.id==='idea').council_id,'founding');
      await $('.toast-undo .tu-btn').last().click();
      await page.waitForFunction(()=>JSON.parse(localStorage.getItem('manzuma_wb_v4')).portfolios.find(p=>p.id==='growth').council_id==='home');
      assert.equal((await stored()).concepts.find(r=>r.id==='idea').council_id,'home');
      if(!await $('[data-journey]').isVisible()) await $('[data-build]').click();
      await $('[data-add-step=org]').click();
      await $('[data-org-name]').fill('كيان التجربة');
      await $('[data-empty]').click();
      await $('[data-preview]').click();
      await $('[data-commit]').click();
      await $('.og-page .vs-stage h2').filter({hasText:'كيان التجربة'}).waitFor();
      await $('[data-add-step=council]').click();
      const org=(await stored()).orgs.find(o=>o.name_ar==='كيان التجربة');
      assert.equal(await $('[data-name=org_id]').inputValue(),org.id);
      await $('[data-name=name_ar]').fill('مجلس التجربة');
      await confirm();
      const council=(await stored()).councils.find(c=>c.name_ar==='مجلس التجربة');
      assert.equal(council.org_id,org.id);
      await page.waitForURL(u=>u.hash.includes('f_c='+council.id));
      await $('[data-add-step=portfolio]').click();
      assert.equal(await $('[data-name=council_id]').inputValue(),council.id);
      await $('#modal-cancel').click();
      await page.evaluate(()=>localStorage.setItem('mw-local-access',JSON.stringify({role:'viewer',views:['portfolios']})));
      await go('home?look=tree&f_o=');
      await page.reload();
      await $('.hm-page .vs-tools').waitFor();
      assert.equal(await $('.vs-tools [href*="look=tree"],[data-drop-o],[data-build]').count(),0);
      await fits();
      assert.deepEqual(errors, []);
      console.log('✓',width,'المناظير والنطاق والنقل والإضافة والمهمة');
    } catch (e) {
      console.error(errors, page.url(), (await page.locator('body').innerText()).slice(-570));
      throw e;
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }
