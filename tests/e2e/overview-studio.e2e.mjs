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
  for (const width of [1280, 390]) for (const plan of [true, false]) {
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
      }
      await r.fulfill({ body, contentType: types[extname(path)] || 'application/octet-stream' });
    });
    const fixture = networkFixture();
    if (plan) {
      fixture.portfolios.push({ id:'pf2', name_ar:'محفظة أخرى', council_id:'home', key:'vision' });
      fixture.concepts.push({ id:'line2', portfolio_id:'pf2', council_id:'home', name:'الخط الآخر' });
      fixture.projects[0].plan_lane = 'growth';
      fixture.projects.push(
        { id:'missing', parent_id:'idea', name:'مشروع بلا مسار', plan_state:'proposed' },
        { id:'other-work', parent_id:'line2', name:'مشروع محفظة ثانية' });
      fixture.project_phases = [{ id:'phase', item_id:'work', start_date:'2027-01-01', end_date:'2027-03-01', name_ar:'بداية' }];
    }
    await ctx.addInitScript(f => {
      if (!localStorage.getItem('manzuma_wb_v4')) localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* R2: الفحص يمرّن أدوات «التشغيل» (الصفحات في «القيادة» ملخص للقراءة) */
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
      if (plan) {
        const original = fixture;
        await checkAnnual({ page, $, go, fits, stored, confirm });
        await page.evaluate(snapshot=>localStorage.setItem('manzuma_wb_v4',JSON.stringify(snapshot)),original);
        await page.reload();
        await checkPlan({ page, $, go, fits, stored, confirm });
        assert.deepEqual(errors, []);
        console.log('✓', width, 'المشروعان نفسهما في النظرة واللوحة والتصدير والجدول والشجرة');
        continue;
      }
      await go('home?f_o=');
      await $('.vs-stage').waitFor();
      await fits();
      const shot=async label=>{if(process.env.SHOTS) {await page.waitForTimeout(420);await page.screenshot({path:'/tmp/vs-'+label+width+'.png'});}};
      await shot('home');
      await go('councils?f_o=');
      const shared = $('[data-entity=host] [data-shared]');
      if (await shared.isVisible()) await shared.click(); else await go('org?o=host&f_o=host&look=network');   /* الهاتف: الصف بلا سطر المشترك، ومنظوره في صفحة الكيان */
      await $('[data-incoming=work]').waitFor();
      assert.equal(await $('[data-incoming]').count(),1);
      assert.match(await $('[data-incoming=work]').innerText(),/كيان المحفظة/);
      await $('[data-focus=c]').selectOption('other');
      await page.waitForURL(/f_c=other/);
      await $('[data-scene] .vs-empty').waitFor();
      assert.equal(await $('[data-incoming]').count(),0);
      await go('home?f_o=');
      await $('.hm-page .vs-stage').waitFor();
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
      await $('.vs-org a[href*="#council?id=founding"]').first().waitFor();
      await fits();
      await $('.vs-tools a[href*="look=tasks"]').click();
      await $('[data-scene] [data-add-step=task]').click();
      await $('[data-name=title]').fill('تحقق من التنفيذ');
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
      assert.match(await $('[data-tf-link]').innerText(),/مشروع التجربة/);   /* v6_115: نموذج المهمة الواحد، والعمل مختار مسبقاً */
      assert.match(await $('#modal-body [data-reach]').innerText(),/تراها أنت وحدك/);
      await $('[data-name=title]').fill('متابعة المشروع');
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

async function checkPlan({ page, $, go, fits, stored, confirm }) {
  const expected = ['missing', 'work'];
  const params = () => new URLSearchParams(page.url().split('?')[1]);
  const ids = async (selector, key) => {
    await $(selector).first().waitFor();
    return $(selector).evaluateAll((rows, k) => rows.map(n => n.dataset[k]).sort(), key);
  };
  const gantt = async () => {
    assert.deepEqual(await ids('.rm-row.lv-project', 'rmKey'), expected.map(id => 'w:' + id));
    assert.equal(params().get('f_pf'), 'growth');
    assert.equal(params().has('pf'), false);
    await fits();
  };
  await go('home?f_o=&f_c=other&f_pf=growth');
  await $('.vs-empty').first().waitFor();
  assert.equal(await $('[data-focus=c]').inputValue(), 'other');
  assert.equal(await $('[data-focus=p] option:checked').innerText(), 'غير متاح في هذا النطاق');
  assert.equal(await $('.vs-branch,.vs-work').count(), 0);
  await fits();
  await $('.vs-filters a').click();
  await page.waitForURL(u=>!u.hash.includes('f_c=other'));
  await $('[data-focus=p]').selectOption('growth');
  await $('.og-page .vs-stage').waitFor();
  await $('[data-executive]').click();
  await $('[data-part=work]').click();
  await $('[data-x-work]').first().waitFor();
  assert.deepEqual(await ids('[data-x-work]','xWork'),expected);
  await fits();
  for(const part of ['goals','brands','boards','links','dates','action','tasks','brief']) {
    await $('[data-part='+part+']').click();
    await $('[data-part='+part+'][aria-current]').waitFor();
    await fits();
    assert.equal(params().get('f_pf'),'growth');
  }
  await go('home?f_o=');
  await $('[data-focus=p]').selectOption('growth');
  await $('.og-page .vs-stage').waitFor();
  await $('.vs-cta a[href*="view=overview"]').click();
  assert.deepEqual(await ids('[data-work]', 'work'), expected);
  const counts = await $('[data-plan-counts]').innerText();
  assert.match(counts, /المشاريع 2/);
  await $('.ov-banner a').click();
  await $('.cb-grid').waitFor();
  assert.equal(await $('[data-plan-counts]').innerText(), counts);
  assert.deepEqual(await ids('.cb-row', 'rowId'), expected);
  assert.equal(await $('[data-cb-approve]').count(), 0);
  const [dl] = await Promise.all([page.waitForEvent('download'), $('[data-cb-csv]').click()]);
  const csv = await readFile(await dl.path(), 'utf8');
  assert.match(csv, /بلا مسار,مشروع بلا مسار,عمل بلا مراحل/);
  assert.match(csv, /المشروع التجريبي,مرحلة/);
  assert.doesNotMatch(csv, /مشروع محفظة ثانية/);
  assert.deepEqual(csv.trim().split('\r\n').slice(-2).map(row => row.split(',').at(-1)).sort(), expected);
  await $('.cb-mode a[data-pv="gantt"]').click();   /* Q3: المبدّل الثلاثي (السنة · اللوحة · الجانت) */
  await gantt();
  assert.equal(await $('[data-plan-counts]').innerText(), counts);
  await $('.rm-search input').fill('التجريبي');
  await page.waitForURL(u => new URLSearchParams(u.hash.split('?')[1]).get('rq') === 'التجريبي');
  assert.deepEqual(await ids('.rm-row.lv-project', 'rmKey'), ['w:work']);
  assert.equal(params().get('f_pf'), 'growth');
  await page.reload();
  assert.deepEqual(await ids('.rm-row.lv-project', 'rmKey'), ['w:work']);
  assert.equal(await $('.rm-search input').inputValue(), 'التجريبي');
  await $('.rm-search input').fill('');
  await page.waitForURL(u => !new URLSearchParams(u.hash.split('?')[1]).has('rq'));
  await gantt();
  await $('.cb-mode a[data-pv="board"]').click();
  assert.deepEqual(await ids('.cb-row', 'rowId'), expected);
  await $('[data-overview]').click();
  await $('[data-missing]').click();
  assert.deepEqual(await ids('.cb-row', 'rowId'), ['missing']);
  await $('[data-assign-lane=missing]').click();
  await $('#modal-body select[data-name=lane]').selectOption('enablers');
  await confirm();
  const work = (await stored()).projects.find(p => p.id === 'missing');
  assert.equal(work.plan_lane, 'enablers');
  assert.equal(work.plan_state, 'proposed');
  assert.equal(work.parent_id, 'idea');
  assert.ok(!work.portfolio_override_id);
  await go('roadmap?view=board&f_o=origin&f_pf=growth');
  await $('[data-lane=enablers] [data-row-id=missing]').waitFor();
  assert.deepEqual(await ids('.cb-row', 'rowId'), expected);
  await go('map?mt=tree&f_o=origin&f_pf=growth');
  /* T4: الرابط القديم إلى تبويب «الشجرة» في صفحة الكيان، بالمحفظة نفسها */
  await $('[data-gt-all]').click();
  await $('[data-gt][data-type="project"]').first().waitFor();
  assert.deepEqual(await $('[data-gt][data-type="project"] > .gt-row .gt-name a').evaluateAll(rows =>
    rows.map(n => new URLSearchParams(n.hash.split('?')[1]).get('id')).sort()), expected);
  await go('roadmap?pf=growth');
  await gantt();
  await go('roadmap?pf=pf2&f_pf=growth&f_o=origin');
  await page.waitForURL(u => !u.hash.includes('?pf='));
  await gantt();
  await go('roadmap?pv=gantt&f_pf=growth&f_b=alpha&f_o=origin');   /* Q3: #roadmap المجرد صار «السنة»؛ الجانت pv=gantt */
  await page.waitForFunction(() => document.querySelectorAll('.rm-row.lv-project').length === 1);
  assert.deepEqual(await ids('.rm-row.lv-project', 'rmKey'), ['w:work']);
  await go('roadmap?view=board&f_o=origin&f_pf=growth,pf2');
  assert.deepEqual(await ids('.cb-row', 'rowId'), ['missing','other-work','work']);
  await $('.cb-mode a[data-pv="gantt"]').click();   /* Q3: المبدّل الثلاثي (السنة · اللوحة · الجانت) */
  assert.deepEqual(await ids('.rm-row.lv-project', 'rmKey'), ['w:missing','w:other-work','w:work']);
  await go('org?o=origin&f_o=origin&f_pf=growth,pf2&look=tree');
  await $('.vs-branch').first().waitFor();
  assert.equal(await $('.vs-pf .vs-work').count(), 3);
  await $('.vs-cta a[href*="view=overview"]').click();
  assert.deepEqual(await ids('[data-work]', 'work'), ['missing','other-work','work']);
  await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({
    role:'viewer', views:['portfolios'], rows:[{ council_id:'home', role:'viewer' }], all_councils:false
  })));
  await page.reload();
  await $('.ov-year').waitFor();
  await $('.ov-banner a').click();
  await $('.cb-grid').waitFor();
  assert.equal(await $('[data-lane=unassigned] [data-row-id=other-work]').count(), 1);
  assert.equal(await $('[data-cb-approve],[data-assign-lane]').count(), 0);
  await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({ role:'viewer', views:['portfolios'], rows:[] })));
  await page.reload();
  await $('[data-cb-count]').waitFor();
  assert.equal(await $('.cb-row').count(), 0);
  assert.equal(await $('[data-cb-csv]').isDisabled(), true);
}

async function checkAnnual({ page, $, go, fits, stored, confirm }) {
  const route='roadmap?view=annual&year=2031&f_o=';
  const scope=k=>'[data-ap-scope="'+k+'"] ';
  await go('roadmap?view=overview&year=2027&f_o=');
  await $('.ov-year a[href*="view=annual"]').click();
  await $('.ap h2').filter({hasText:'2027'}).waitFor();
  await go(route);
  for (const k of ['o:origin','p:growth','c:founding']) {
    await $(scope(k)+'[data-ap-plan]').click();
    await $('[data-name=purpose]').fill('خطة اختبار '+k);
    await confirm();
    await $(scope(k)+'[data-ap-add]').waitFor();
  }
  await $(scope('o:origin')+'[data-ap-add]').click();
  for (const [k,v] of Object.entries({title:'مؤشر الاختبار',unit:'وحدة',goal:'20',q1:'0'}))
    await $('[data-name='+k+']').fill(v);
  await $('[data-name=item_id]').selectOption('work');
  await confirm();
  await $('[data-ap-edit]').waitFor();
  const id=(await stored()).annual_targets[0].id;
  for (const k of ['p:growth','c:founding']) {
    await $(scope(k)+'[data-ap-link]').click();
    await $('[data-name=target]').selectOption(id);
    await confirm();
    await $(scope(k)+'[data-ap-unlink]').waitFor();
  }
  /* ينتظر استقرار إعادة الرسم بعد آخر ربط: العدّ الفوري قد يقع بين مسح الجسم وإعادة رسمه */
  await page.waitForFunction(() => document.querySelectorAll('[data-ap-target]').length === 3, null, { timeout: 15000 });
  assert.equal(await $('[data-ap-target]').count(),3);
  assert.equal(await $('.ap dd').nth(1).innerText(),'1');
  await $('[data-ap-edit]').click();
  await $('[data-name=q2]').fill('10');
  await confirm();
  await page.reload();
  await $('[data-ap-target]').first().waitFor();
  assert.equal(await $('[data-ap-target]').filter({hasText:'50٪'}).count(),3);
  await fits();
  await go('roadmap?view=executive&year=2031&f_o=');
  await $('[data-x-org=origin]').click();
  await page.waitForURL(u=>u.hash.includes('f_o=origin'));
  await $('[data-part=goals]').click();
  await $('[data-x-target]').first().waitFor();
  assert.equal(await $('[data-x-target]').count(),1);
  assert.match(await $('[data-x-target]').innerText(),/50٪/);
  await fits();
  await go(route);
  await $(scope('c:founding')+' [data-ap-focus]').click();
  await page.waitForFunction(()=>document.querySelectorAll('[data-ap-target]').length===1);
  assert.equal(await $('[data-ap-edit]').count(),0);
  await $('[data-ap-source]').click();
  await $('[data-ap-edit]').waitFor();
  await go(route+'&f_c=founding');
  await $('[data-ap-unlink]').click();
  await $('[data-ap-target]').waitFor({state:'detached'});
  assert.equal((await stored()).annual_targets.length,1);
  console.log('✓ خطة سنوية ومؤشر واحد بين كيان ومحفظة ومجلس في كيان آخر');
  await go('roadmap?view=formation&year=2031&f_o=');
  const founding='[data-found-card="c:founding"] ';
  const other='[data-found-card="c:other"] ';
  const host='[data-found-card="o:host"] ';
  await $(founding+'[data-found-detach]').waitFor();
  assert.match(await $(founding).innerText(),/المشروع التجريبي/);
  assert.match(await $(founding).innerText(),/1 \/ 8/);
  assert.match(await $(founding).innerText(),/خطة اختبار c:founding/);
  await $(other+'[data-found-attach]').click();
  await $('[data-name=source]').selectOption('work');
  await confirm();
  await $(other+'[data-found-detach]').waitFor();
  await $(host+'[data-found-attach]').click();
  await $('[data-name=source]').selectOption('home');
  await confirm();
  await page.reload();
  await $(host+'[data-found-detach]').waitFor();
  await fits();
  assert.equal((await stored()).projects.find(w=>w.id==='work').parent_id,'idea');
  await $(other+'[data-found-detach]').click();
  await confirm();
  await $(other+'[data-found-detach]').waitFor({state:'detached'});
  /* البطاقات تُعاد رسماً بعد فك الرابط؛ انتظر بطاقة المجلس المؤسِّس قبل العدّ (سباق ظهر في CI) */
  /* انتظر الحال النهائية بعد كل إعادات الرسم (لا أول ظهور عابر): زر فك المؤسِّس موجود ومستقر 300ms */
  await page.waitForFunction(sel => { const n = document.querySelectorAll(sel).length; const w = window; if (n !== 1) { w.__fdStable = 0; return false; } w.__fdStable = (w.__fdStable || 0) + 1; return w.__fdStable >= 3; }, founding+'[data-found-detach]', { polling: 100, timeout: 10000 });
  assert.equal(await $(founding+'[data-found-detach]').count(),1);
  await $(other+'[data-found-project]').click();
  await $('[data-name=name]').fill('اختبار التأسيس الجديد');
  await $('[data-name=pf]').selectOption('pf2');
  await confirm();
  await $(other+'[data-found-detach]').waitFor();
  const saved=await stored();
  const created=saved.projects.find(w=>w.name==='اختبار التأسيس الجديد');
  assert.equal(saved.concepts.find(c=>c.id===created.parent_id).portfolio_id,'pf2');
  assert.ok(saved.item_links.some(l=>l.role==='founds' && l.item_id===created.id && l.target_id==='other'));
  await $(founding+'[data-found-sponsor]').click();
  await $(scope('c:home')+'[data-ap-plan]').click();
  await $('[data-name=purpose]').fill('خطة المجلس المؤسس');
  await confirm();
  await $(scope('c:home')+'[data-ap-add]').click();
  assert.equal(await $('[data-name=item_id]').inputValue(),'work');
  await $('#modal-cancel').click();
  await go('roadmap?view=formation&year=2031&f_o=');
  await $(founding+'a[href*="view=annual"]:not([data-found-sponsor])').click();
  await $(scope('c:founding')+'[data-ap-plan]').waitFor();
  assert.equal(new URLSearchParams(page.url().split('?')[1]).get('year'),'2031');
  console.log('✓ مشروع التأسيس والمجلس المؤسّس وفتح خطة المجلس المستقلة');
  await go('roadmap?view=annual&year=2032&f_o=');
  await $('.ap h2').filter({hasText:'2032'}).waitFor();
  assert.equal(await $('[data-ap-target]').count(),0);
  await go('roadmap?view=formation&year=2032&f_o=');
  await $('[data-found-org]').click();
  await $('[data-org-name]').fill('كيان اختبار التأسيس');
  await $('[data-empty]').click();
  await $('[data-preview]').click();
  await $('[data-commit]').click();
  await $('[data-found-card] h3').filter({hasText:'كيان اختبار التأسيس'}).waitFor();
  const org=(await stored()).orgs.find(o=>o.name_ar==='كيان اختبار التأسيس');
  await $('[data-found-council]').click();
  assert.equal(await $('[data-name=org_id]').inputValue(),org.id);
  await $('[data-name=name_ar]').fill('مجلس اختبار التأسيس');
  await confirm();
  await $('[data-found-card] h3').filter({hasText:'مجلس اختبار التأسيس'}).waitFor();
  assert.equal((await stored()).councils.find(c=>c.name_ar==='مجلس اختبار التأسيس').org_id,org.id);
  await fits();
  console.log('✓ تأسيس كيان ومجلس تابع من صفحة الخطة');
}
