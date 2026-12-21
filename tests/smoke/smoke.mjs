/**
 * tests/smoke/smoke.mjs  (v6.54)
 * فحص متصفح: يفتح التطبيق في الوضع المحلي ويمرّ على كل صفحة على الحاسوب والجوال،
 * ويفشل عند أي خطأ JavaScript (مثل تعريف مكرر بعد دمج)، أو صفحة فارغة، أو تمرير أفقي.
 *   node tests/smoke/smoke.mjs        (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
 * الإنتاج يعمل على supabase؛ الفحص يقدّم config.js بالوضع المحلي دون تعديل الملف.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
import { GUIDES, NAV_KEYS } from '../../js/empty-guide-model.js';
/* N5: مسار كل مفتاح تنقل حين لا يطابق اسمه */
const EMPTY_ROUTE = { hub: 'board', admin: 'admin?tab=works', tree: 'tree?mode=big', overview: 'home', plan: 'roadmap?pv=board' };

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

/* بيانات صغيرة: مجلسان، والمشروع والمفهوم في المجلس الثاني (يختبر فتحهما من مجلس آخر) */
const FIXTURE = {
  councils: [
    { id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 1, is_active: true, status: 'active' },
    { id: 'council_smoke', name_ar: 'مجلس الفحص', icon: '🧪', color: '#085041', sort_order: 2, is_active: true, status: 'active' }],
  portfolios: [
    { id: 'pf_foundation', key: 'foundation', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 1, council_id: 'council_manzuma' },
    { id: 'pf_smoke', key: 'smoke', name_ar: 'محفظة الفحص', color: '#085041', bg_color: '#E1F5EE', sort_order: 1, council_id: 'council_smoke', status: 'active' },
    /* v6.64: محفظة مؤرشفة (تغيب عن الصفحات وتظهر في الأرشيف) */
    { id: 'pf_arch', key: 'arch', name_ar: 'محفظة مؤرشفة', color: '#3C3489', bg_color: '#EEEDFE', sort_order: 2, council_id: 'council_smoke', status: 'archived', archived_at: '2026-11-01T00:00:00Z', archived_batch: 'arc_smoke' }],
  concepts: [{ id: 'c_smoke', name: 'مفهوم الفحص', entity_type: 'مفهوم', portfolio_id: 'pf_smoke', council_id: 'council_smoke', is_active: true }],
  products: [{ id: 'pr_smoke', name: 'منتج الفحص', entity_type: 'منتج', parent_id: 'c_smoke', is_active: true }],
  projects: [{ id: 'p_smoke', name: 'مشروع الفحص', entity_type: 'مشروع', parent_id: 'c_smoke', is_active: true, status: 'active' },
    { id: 'p_paused', name: 'مشروع موقوف', entity_type: 'مشروع', parent_id: 'c_smoke', is_active: true, status: 'paused' }],
  /* v6.65: تشكيلات بأعضاء مرتّبين وكيان (الورشة وتبويب «الورشة» في الإدارة) */
  individuals: [{ id: 'ind_a', name_ar: 'أحمد' }, { id: 'ind_b', name_ar: 'بدر' }],
  entities: [{ id: 'ent_a', name_ar: 'جهة الفحص', kind: 'جهة' }],
  formations: [{ id: 'frm_a', concept_id: 'c_smoke', name_ar: 'تشكيل أول', sort_order: 10 }, { id: 'frm_b', concept_id: 'c_smoke', name_ar: 'تشكيل ثانٍ', sort_order: 20 }],
  formation_members: [{ formation_id: 'frm_a', individual_id: 'ind_a', sort_order: 20 }, { formation_id: 'frm_a', individual_id: 'ind_b', sort_order: 10 }],
  formation_entities: [{ formation_id: 'frm_a', entity_id: 'ent_a', sort_order: 10 }],
  /* v6.70: صف مالي وخطر أحمر (يكشف التعريف المكرر بعد الدمج في مسارات المالية) */
  finance: [{ item_id: 'p_smoke', budget: 100000, spent: 85000, value_kind: 'level', value_level: 'high', currency: 'SAR' }],
  risks: [{ id: 'rk_smoke', item_id: 'p_smoke', title: 'خطر الفحص', likelihood: 4, impact: 4, score: 16, status: 'open' }],
  /* المرحلة 2: عمل مربوط بـ«رؤية» بلقطة أقدم من ساعة (شارة «بيانات قديمة»، والمبلغ يُحجب بلا «المالية») */
  fin_links: [{ item_id: 'p_smoke', ruya_project_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', status: 'linked' }],
  fin_snapshot: [{ item_id: 'p_smoke', ruya_project_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', currency: 'SAR', bac: 7777777, counted_expenses: 1234567,
    data_quality_flags: [], computed_at: '2026-01-01T00:00:00Z', as_of: '2026-01-01T00:00:00Z' }]
};
const ROUTES = ['today', 'tasks', 'orbit', 'councils', 'board', 'board?g=brand', 'map', 'structure', 'portfolios', 'portfolio?pf=pf_foundation',
  'roadmap', 'brands', 'archive', 'archive?tab=trash', 'matrix', 'matrix?arch=1', 'tree', 'tree?mode=big', 'tree?mode=big&arch=1', 'orbit?arch=1', 'tree?mode=cards', 'workbench',
  'item?id=p_smoke', 'item?id=p_smoke&tab=finance', 'board?v=value', 'board?cols=spend,red,value', 'project?id=p_smoke', 'item?id=pr_smoke', 'concept?id=c_smoke',
  /* v6.65: مركز «الإدارة» بتبويباته السبعة، والروابط القديمة تنتهي إليه */
  ...['structure', 'tags', 'works', 'workbench', 'archive', 'archive&sub=trash', 'data', 'governance', 'ruya'].map(t => 'admin?tab=' + t), 'admin?tab=structure&c=council_smoke', 'data-health'];
/* v6.65: الروابط القديمة تُحوَّل (replace) إلى #admin */
/* R5: «الهيكل» خرج من «الإدارة» إلى #build (#portfolios ← #admin?tab=structure ← #build) */
const MUST_HASH = { portfolios: '#build', archive: '#admin?tab=archive', 'archive?tab=trash': '#admin?tab=archive&sub=trash', 'data-health': '#admin?tab=data' };
const MUST_SHOW = { 'admin?tab=ruya': 'تحميل كتالوج رؤية', 'item?id=p_smoke&tab=finance': 'بيانات قديمة', 'admin?tab=structure': 'الهيكل', 'admin?tab=works': 'الإدارة', 'admin?tab=workbench': 'تشكيل أول', tree: 'الشجرة الكبرى', 'tree?mode=big': 'الشجرة الكبرى', board: 'كل المحافظ', 'board?g=brand': 'كل المحافظ', 'item?id=p_smoke': 'مشروع الفحص', 'project?id=p_smoke': 'مشروع الفحص', 'concept?id=c_smoke': 'مفهوم الفحص' };

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const failures = [];
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());   /* لا شبكة خارجية: فحص ثابت في CI */
    await ctx.addInitScript(f => {
      if (!localStorage.getItem('manzuma_wb_v4')) localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
    }, FIXTURE);
    const page = await ctx.newPage();
    let errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { failures.push(`[${vp.width}px] التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); break; }
    for (const r of ROUTES) {
      errs = [];
      if (r.startsWith('item') || r.startsWith('project') || r.startsWith('concept')) {
        await page.evaluate(() => { location.hash = '#orbit?c=council_manzuma'; });   /* ابدأ من المجلس الآخر */
        await page.waitForTimeout(300);
      }
      await page.evaluate(h => { location.hash = h; }, r);
      await page.waitForTimeout(900);
      const text = (await page.locator('#app-root').innerText().catch(() => '')).trim();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      const tag = `[${vp.width}px] #${r}`;
      const bad = [];
      if (errs.length) bad.push(errs.join(' | '));
      if (text.length < 10) bad.push('الصفحة فارغة');
      if (MUST_SHOW[r] && !text.includes(MUST_SHOW[r])) bad.push(`لم يظهر «${MUST_SHOW[r]}»`);
      if (overflow > 4) bad.push(`تمرير أفقي ${overflow}px`);
      { const raw = text.match(/\b(w|pf|council|org)_[a-z0-9_]+\b|\bundefined\b|\bnull\b|\bNaN\b/); if (raw) bad.push(`نص خام «${raw[0]}» (T1: معرّف داخلي أو undefined)`); }
      if (MUST_HASH[r]) { const h = await page.evaluate(() => decodeURIComponent(location.hash)); if (!h.startsWith(MUST_HASH[r])) bad.push(`لم يُحوَّل إلى ${MUST_HASH[r]} (${h})`); }
      if (bad.length) failures.push(`${tag}: ${bad.join(' · ')}`);
      console.log(`${bad.length ? '✗' : '✓'} ${tag}`);
    }
    /* المرحلة 2: مستخدم بلا «المالية» لا يرى مبالغ «رؤية»، وشارة الربط باقية */
    {
      errs = [];
      const tag = `[${vp.width}px] رؤية بلا «المالية»`;
      const bad = [];
      await page.evaluate(() => localStorage.setItem('mw-local-finance', '0'));
      await page.reload();
      await page.waitForSelector('#app-root > *', { timeout: 15000 }).catch(() => {});
      await page.evaluate(() => { location.hash = '#item?id=p_smoke&tab=finance'; });
      await page.waitForTimeout(900);
      const text = await page.locator('#app-root').innerText().catch(() => '');
      if (/7[,٬]?777[,٬]?777|1[,٬]?234[,٬]?567/.test(text)) bad.push('مبلغ «رؤية» ظاهر');
      if (await page.locator('[data-ruya-chip]').count() !== 1) bad.push('شارة الربط غائبة');
      await page.evaluate(() => localStorage.setItem('mw-local-finance', '1'));
      await page.reload();
      await page.waitForSelector('#app-root > *', { timeout: 15000 }).catch(() => {});
      if (errs.length) bad.push(errs.join(' | '));
      if (bad.length) failures.push(`${tag}: ${bad.join(' · ')}`);
      console.log(`${bad.length ? '✗' : '✓'} ${tag}`);
    }
    /* v6.68: نافذة «الإشعارات» من قائمة الحساب (لا خدمة دفع في الفحص: تُفحص الواجهة وحدها) */
    {
      errs = [];
      const tag = `[${vp.width}px] الإشعارات`;
      const bad = [];
      try {
        await page.evaluate(() => { location.hash = '#today'; });
        await page.waitForTimeout(500);
        await page.click('#btn-account');
        await page.click('#btn-push');
        await page.waitForSelector('#push-modal[data-open="true"] .push-status', { timeout: 5000 });
        const st = await page.evaluate(() => {
          const m = document.getElementById('push-modal');
          return { head: m.querySelector('#push-title')?.textContent || '', types: m.querySelectorAll('input[name="type"]').length,
            qs: m.querySelector('[name="quiet_start"]')?.value, qe: m.querySelector('[name="quiet_end"]')?.value,
            status: (m.querySelector('.push-status')?.textContent || '').trim() };
        });
        if (!st.head.includes('الإشعارات')) bad.push('العنوان غائب');
        if (st.types !== 8) bad.push(`أنواع الإشعار ${st.types} بدل 8 (المالك: + fin_stale)`);
        if (st.qs !== '22:00' || st.qe !== '07:00') bad.push(`ساعات الهدوء ${st.qs}–${st.qe}`);
        if (!st.status) bad.push('سطر الحالة فارغ');
        await page.click('#push-modal [data-close]');
        const closed = await page.evaluate(() => document.getElementById('push-modal').dataset.open === 'false');
        if (!closed) bad.push('لم تُغلق النافذة');
      } catch (e) { bad.push(e.message); }
      if (errs.length) bad.push(errs.join(' | '));
      if (bad.length) failures.push(`${tag}: ${bad.join(' · ')}`);
      console.log(`${bad.length ? '✗' : '✓'} ${tag}`);
    }
    await ctx.close();
  }
  /* v6.57: خطوة دون اتصال — سياق مستقل يسمح بعامل الخدمة، ينتظر اكتمال التخزين ثم يقطع الشبكة ويعيد التحميل */
  {
    const tag = '[offline] #today';
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'allow' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!localStorage.getItem('manzuma_wb_v4')) localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    const bad = [];
    try {
      await page.goto(`${base}/index.html#today`);
      await page.waitForSelector('#app-root > *', { timeout: 15000 });
      /* app.js لا يسجّل العامل إلا مع supabase؛ في الوضع المحلي يسجّله الفحص بنفسه بالخيارات نفسها */
      const reg = await page.evaluate(() => 'serviceWorker' in navigator
        ? navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(() => Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise(r => setTimeout(() => r(false), 15000))]), () => false)
        : false);
      if (!reg) bad.push('عامل الخدمة لم يسجَّل');
      else {
        /* انتظر حتى يحوي مخزن mi-<VERSION> ملفات الإقلاع (حتى 20 ثانية) */
        const cached = await page.waitForFunction(async () => {
          for (const k of await caches.keys()) {
            if (!k.startsWith('mi-')) continue;
            const urls = (await (await caches.open(k)).keys()).map(r => new URL(r.url).pathname);
            if (urls.some(p => p.endsWith('/index.html') || p === '/') && urls.some(p => p.endsWith('.js'))) return true;
          }
          return false;
        }, null, { timeout: 20000, polling: 500 }).then(() => true, () => false);
        if (!cached) bad.push('لم يكتمل التخزين خلال 20 ثانية');
        else {
          /* انتظر أن يتحكم العامل بالصفحة كي يمرّ إعادة التحميل عبره */
          await page.evaluate(() => navigator.serviceWorker.controller || new Promise(r => {
            navigator.serviceWorker.addEventListener('controllerchange', () => r(true), { once: true });
            setTimeout(() => r(false), 5000);
          }));
          errs.length = 0;
          await ctx.setOffline(true);
          await page.reload();
          const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
          await page.waitForTimeout(900);
          const text = (await page.locator('#app-root').innerText().catch(() => '')).trim();
          if (!booted || text.length < 10) bad.push('التطبيق لم يقلع دون اتصال');
          if (errs.length) bad.push(errs.join(' | '));
        }
      }
    } catch (e) { bad.push(e.message); }
    if (bad.length) failures.push(`${tag}: ${bad.join(' · ')}`);
    console.log(`${bad.length ? '✗' : '✓'} ${tag}`);
    await ctx.close();
  }
  /* N5: بيانات محلية فارغة ← كل صفحة في nav-model تعرض دليلها (جملة + أول فعل + زر)، بلا تمرير أفقي */
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(() => {
      if (!localStorage.getItem('manzuma_wb_v4')) localStorage.setItem('manzuma_wb_v4', '{}');
      localStorage.setItem('mi_welcome_done', '1');
    });
    const page = await ctx.newPage();
    let errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.goto(`${base}/index.html#today`);
    await page.waitForSelector('#app-root > *', { timeout: 15000 }).catch(() => {});
    for (const key of NAV_KEYS) {
      errs = [];
      const tag = `[${vp.width}px] فارغة #${EMPTY_ROUTE[key] || key}`;
      const bad = [];
      await page.evaluate(h => { location.hash = h; }, EMPTY_ROUTE[key] || key);
      await page.waitForTimeout(700);
      const g = await page.evaluate(() => {
        const el = document.querySelector('[data-empty-guide]');
        return el ? { key: el.dataset.emptyGuide, text: el.innerText, btn: el.querySelectorAll('button, a.btn').length } : null;
      });
      if (!g) bad.push('الدليل غائب');
      else {
        if (g.key !== key) bad.push(`دليل «${g.key}» بدل «${key}»`);
        if (!g.text.includes(GUIDES[key].text) || !g.text.includes(GUIDES[key].first)) bad.push('نص الدليل ناقص');
        if (g.btn !== 1) bad.push('الزر غائب');
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 4) bad.push(`تمرير أفقي ${overflow}px`);
      if (errs.length) bad.push(errs.join(' | '));
      if (bad.length) failures.push(`${tag}: ${bad.join(' · ')}`);
      console.log(`${bad.length ? '✗' : '✓'} ${tag}`);
    }
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error('\nفشل الفحص:\n' + failures.join('\n')); process.exit(1); }
console.log('\nكل الصفحات سليمة.');
