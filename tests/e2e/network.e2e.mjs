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
  for (const [width, disabled] of [[1280, false], [390, false], [390, true]]) {
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: 720 },
      reducedMotion: width === 390 ? 'reduce' : 'no-preference' });
    const errors = [];
    let release;
    const paused = new Promise(done => { release = done; });
    await ctx.route('**/*', async r => {
      const u = new URL(r.request().url());
      const path = resolve(root, '.' + u.pathname);
      if (u.origin !== url || !path.startsWith(root + sep)) return r.abort();
      if (u.pathname === '/js/views/overview-2027.js') await paused;
      let body = await readFile(path);
      if (u.pathname === '/config.js') {
        body = String(body).replace("BACKEND = 'supabase'", "BACKEND = 'local'");
        if (disabled) body = body.replace(/(brandPaths|routeMotion|routeReturn): true/g, '$1: false');
      }
      await r.fulfill({ body, contentType: types[extname(path)] || 'application/octet-stream' });
    });
    const fixture = networkFixture();
    fixture.item_links.push({ ...fixture.item_links[0], id: 'third', role: 'serves' });
    fixture.projects.push({ ...fixture.projects[0], id: 'outside', name: 'عمل مستقل', brand_id: null });
    await ctx.addInitScript(f => {
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
      window.motion = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        if (this.id === 'app-root') window.motion.push({ duration: args[1].duration, frames: args[0] });
        return animate.apply(this, args);
      };
    }, fixture);
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url + '/index.html#brands?b=alpha');
    const direct = page.locator('[data-bj-council="founding"] a[href^="#council?id=founding"]');
    await direct.waitFor();
    assert.equal(await page.locator('[data-bj-council]').count(), disabled ? 1 : 2);
    if (!disabled) {
      const home = page.locator('[data-bj-council="home"]');
      assert.match(await home.innerText(), /عبر محفظة النمو/);
      assert.match(await home.innerText(), /الأعمال الموسومة/);
      assert.equal(await home.locator('[data-bj-unlink]').count(), 0);
      assert.equal(await home.locator('[data-bj-missing]').getAttribute('data-bj-missing'), '3');
      assert.equal(await direct.locator('[data-bj-missing]').getAttribute('data-bj-missing'), '7');
      if (process.env.NETWORK_SHOTS) {
        await page.locator('[data-bj]').screenshot({ path: process.env.NETWORK_SHOTS + '/brand-' + width + '.png', animations: 'disabled', style: '@media(max-width:700px){.main-nav{visibility:hidden}}' });
      }
      await page.locator('[data-bj-map]').click();
      await page.locator('.rl-work[data-work="work"]').waitFor();
      assert.equal(await page.locator('.rl-work').count(), 1);
      assert.equal(await page.locator('.rl-col').getAttribute('data-col'), 'origin');
      await page.goBack();
      await page.locator('[data-bj-more] > summary').click();
      const viaWork = page.locator('[data-bj-role="serves"]');
      await viaWork.focus();
      await viaWork.press('Enter');
      await page.locator('.rl-work[aria-pressed="true"]').waitFor();
      assert.equal(await page.locator('.rl-col').getAttribute('data-col'), 'host');
      assert.equal(await page.locator('select[data-f="role"]').inputValue(), 'serves');
      assert.equal(await page.locator('.rl-work').count(), 1);
      await page.goBack();
      await viaWork.waitFor();
      assert.ok(await viaWork.evaluate(el => el === document.activeElement), 'عادت المجموعة المفتوحة والرابط المختار');
      await page.locator('[data-bj-more] > summary').click();
      assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= width + 1);
    }
    /* بعد الرجوع تُعاد رسم البطاقة؛ انتظرها واثبت التركيز قبل Enter حتى لا يذهب الضغط إلى عنصر زال (سباق ظهر في CI) */
    await direct.waitFor();
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));
    await direct.focus();
    await page.waitForFunction(el => el === document.activeElement, await direct.elementHandle());
    const original = await page.evaluate(() => ({ hash: location.hash, y: scrollY }));
    await direct.press('Enter');
    await page.locator('[data-council-page="founding"]').waitFor();
    assert.equal(new URL(page.url().split('#')[1], url).searchParams.get('f_o'), 'host');
    assert.equal(await page.locator('.gv-arc-n b').innerText(), '1/8');
    await page.goBack();
    await direct.waitFor();
    assert.equal(await page.evaluate(() => location.hash), original.hash);
    if (!disabled) {
      assert.ok(await direct.evaluate(el => el === document.activeElement), 'عاد التركيز للمجلس');
      assert.ok(Math.abs((await page.evaluate(() => scrollY)) - original.y) <= 2, 'عاد التمرير');
    }
    assert.equal(await page.evaluate(() => window.motion.length > 0), width === 1280 && !disabled);
    assert.ok(await page.evaluate(() => window.motion.every(m => m.frames.every(f => Number(f.opacity ?? 1) === 1))), 'تظل النصوص كاملة التباين أثناء الانتقال');
    const requested = page.waitForRequest('**/overview-2027.js');
    await page.evaluate(() => { location.hash = 'roadmap?view=overview&year=2027'; });
    await requested;
    await page.evaluate(async () => {
      for (let step = 0; step < 9; step++) {
        const changed = new Promise(resolve => addEventListener('hashchange', resolve, { once: true }));
        location.hash = step % 2 ? 'roadmap?view=overview&year=2027' : 'brands?b=alpha';
        await changed;
      }
    });
    await direct.waitFor();
    release();
    await page.evaluate(() => import('/js/views/overview-2027.js'));
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.equal(await page.locator('.ov-year').count(), 0);
    assert.equal(await direct.count(), 1);
    await page.evaluate(() => { location.hash = 'relations?f_o=origin&f_b=alpha&f_c=home&rl_a=1'; });
    const work = page.locator('.rl-work[data-work="work"]');
    await work.click();
    assert.equal(await page.locator('.rl-work').count(), 1, 'لا يظهر عمل آخر من المحفظة نفسها عند تضييق البراند بمجلس');
    const link = page.locator('a.rl-sp[data-role="founds"]');
    await link.focus();
    assert.equal(await page.locator('.rl-destinations a').count(), 2, 'رابط للموطن وآخر للمجلس رغم تعدد الأدوار');
    assert.equal(await link.locator('[data-action]').count(), 3);
    if (!disabled && process.env.NETWORK_SHOTS) {
      await page.screenshot({ path: process.env.NETWORK_SHOTS + '/map-' + width + '.png', animations: 'disabled', fullPage: true });
    }
    assert.equal(await page.locator('.rl-col').count(), 1);
    assert.equal(await page.locator('.rl-col[data-col="host"]').count(), 0);
    const selected = new URL(page.url().split('#')[1], url).searchParams;
    assert.equal(selected.get('f_o'), 'origin');
    assert.equal(selected.get('f_b'), 'alpha');
    assert.equal(selected.get('rl_work'), 'work');
    await link.press('Enter');
    await page.locator('[data-council-page="founding"]').waitFor();
    assert.equal(new URL(page.url().split('#')[1], url).searchParams.get('f_o'), 'host');
    await page.goBack();
    await link.waitFor();
    assert.equal(await work.getAttribute('aria-pressed'), 'true');
    if (!disabled) assert.ok(await link.evaluate(el => el === document.activeElement), 'عاد التركيز للدور المختار من رابطين للمجلس نفسه');
    await page.reload();
    await link.waitFor();
    assert.equal(await work.getAttribute('aria-pressed'), 'true');
    await link.focus();
    await page.keyboard.press('Escape');
    assert.ok(await work.evaluate(el => el === document.activeElement), 'عاد التركيز إلى العمل بعد إلغاء التحديد');
    assert.equal(await work.getAttribute('aria-pressed'), 'false');
    assert.deepEqual(errors, []);
    console.log('✓', width, disabled ? 'العودة للعرض السابق' : 'المجالس والنطاق والرجوع والحركة وإلغاء استجابة متأخرة');
    await ctx.close();
  }
} finally { await browser.close(); }
