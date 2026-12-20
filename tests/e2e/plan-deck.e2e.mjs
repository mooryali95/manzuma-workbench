/**
 * tests/e2e/plan-deck.e2e.mjs  (المرحلة 1 · «خطة العام» وزرع نموذج المحفظة)
 *  (a) الهوية: العلامة بالنقاط الأربع، ورموز الألوان من لوحة العرض.
 *  (b) الزرع بعد استيراد الجدول: 11 رمزاً و5 مشاريع دول و7 مستهدفات، بمعاينة، ولا يتكرر.
 *  (c) #roadmap?view=plan: هدف العام، البطاقات السبع بحالتها (معتمد 1، مقترح 3، يُحدَّد 3)، المحافظ الثلاث
 *      («الرؤية» مساحة محفوظة)، مسار المنتجات بالرمز والموضعين، وحد الطاقة.
 *  (d) تحديث القياس في «الخطط السنوية» ينعكس على البطاقة، ومستهدف بلا رقم يُحفظ «يُحدَّد».
 *  (e) بطاقة العلامة: الرؤية والجمهور والوعد والمالك تُحفظ وتظهر.
 *  (f) التراجع عن الزرع يعيد الحال. غير المالك لا يرى الزرع.
 *  (g) 390px بلا تمرير أفقي، ولا أخطاء JavaScript.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';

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

const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', sort_order: 10, is_active: true, status: 'active' }],
  councils: [{ id: 'council_manzuma', org_id: 'org_m', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' }],
  portfolios: [
    { id: 'pf_foundation', key: 'foundation', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_manzuma' },
    { id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو', color: '#085041', bg_color: '#E1F5EE', sort_order: 20, council_id: 'council_manzuma' },
    { id: 'pf_vision', key: 'vision', name_ar: 'محفظة الرؤية', color: '#3C3489', bg_color: '#EEEDFE', sort_order: 30, council_id: 'council_manzuma' }],
  brands: [{ id: 'b_ahl', name: 'بناء الأهلية', color: '#8A6D2F', is_active: true, org_id: 'org_m' }],
  concepts: [], products: [], initiatives: [], projects: [], decisions: [], individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [], project_phases: []
};

const failures = [];
let TAG = '';
const check = (cond, msg, detail = '') => { if (cond) console.log(`  ✓ ${msg}`); else { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}${detail ? ' — ' + detail : ''}`); } return !!cond; };
const J = (x) => JSON.stringify(x);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(600); }
const psCounts = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-ps-count]')].map(e => [e.dataset.psCount, +e.textContent])));
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const confirm = async (page) => { await page.waitForSelector('[data-imp="diff"]', { timeout: 5000 }); await page.locator('#modal-confirm').click(); await page.waitForTimeout(1100); };
const snap = (page) => page.evaluate(() => { const f = window.__manzuma.store.full; const liveP = (f.projects || []).filter(x => x.is_active !== false && !x.deleted_at);
  return { codes: (f.products || []).filter(x => x.ref_code).length, projects: liveP.length, targets: (f.annual_targets || []).length, plans: (f.annual_plans || []).length }; });

async function run(page, vp) {
  TAG = `[${vp.width}px]`;
  console.log(`${TAG} (a) الهوية`);
  await page.goto(`${base}/index.html#admin?tab=plan2027`);
  await page.waitForSelector('[data-pi-apply]', { timeout: 15000 });
  check(await page.locator('.app-header .brand-mark circle').count() === 4, 'العلامة بالنقاط الأربع');
  const tok = await page.evaluate(() => { const c = getComputedStyle(document.documentElement); return ['--id-teal', '--id-gold', '--id-maroon', '--id-rose', '--brand-green'].map(k => c.getPropertyValue(k).trim().toUpperCase()); });
  check(J(tok) === J(['#005961', '#C6A755', '#962A27', '#B07F82', '#005961']), 'ألوان الهوية من الرموز', J(tok));

  console.log(`${TAG} (b) الزرع بعد الاستيراد`);
  check((await psCounts(page)).unmatched === 16, 'قبل استيراد الجدول: لا شيء يُزرع (11 رمزاً و5 دول غير مطابقة)', J(await psCounts(page)));
  await page.locator('[data-pi-apply]').click(); await confirm(page);
  const c = await psCounts(page);
  check(c.codes === 11 && c.projects === 5 && c.targets === 7 && c.unmatched === 0, 'المعاينة: 11 رمزاً، 5 دول، 7 مستهدفات', J(c));
  const before = await snap(page);
  await page.locator('[data-ps-apply]').click(); await confirm(page);
  const after = await snap(page);
  check(after.codes === 11 && after.projects === before.projects + 5 && after.targets === 7 && after.plans === 1, 'الزرع كتب الرموز والدول والمستهدفات والخطة', J(after));
  const again = await psCounts(page);
  check(again.codes + again.projects + again.targets === 0 && await page.locator('[data-ps-apply]').isDisabled(), 'لا يتكرر: لا شيء يُضاف ثانية', J(again));

  console.log(`${TAG} (c) صفحة خطة العام`);
  await gotoHash(page, '#roadmap?view=plan&year=2027');
  check(await page.locator('[data-pd="2027"]').count() === 1, 'الصفحة مرسومة');
  check(/نقل منظومة من التأسيس إلى النمو/.test(await page.locator('[data-pd-goal]').innerText()), 'هدف العام ظاهر');
  const states = await page.evaluate(() => [...document.querySelectorAll('[data-pd-target]')].map(e => e.dataset.state));
  const n = (s) => states.filter(x => x === s).length;
  check(states.length === 7 && n('approved') === 1 && n('proposed') === 3 && n('tbd') === 3, 'سبع بطاقات: معتمد 1، مقترح 3، يُحدَّد 3', J(states));
  check((await page.locator('[data-pd-target][data-state="approved"] .pd-t-goal').innerText()).trim() === '5', 'التوسع: 5 دول معتمدة');
  check((await page.locator('[data-pd-target][data-state="tbd"] .pd-t-goal').first().innerText()).trim() === '؟', 'يُحدَّد يعرض «؟»');
  const cols = await page.evaluate(() => [...document.querySelectorAll('[data-pd-col]')].map(e => e.dataset.pdCol));
  check(J(cols) === J(['founding', 'growth', 'vision']), 'المحافظ الثلاث بالترتيب', J(cols));
  check(await page.locator('[data-pd-col="vision"] .pd-reserved').count() === 1, '«الرؤية» مساحة محفوظة');
  check(await page.locator('[data-pd-col="growth"] .pd-proj [data-pd-work]').count() === 5, 'مشاريع الدول الخمس تحت النمو');
  const tr = await page.evaluate(() => [...document.querySelectorAll('[data-pd-track]')].map(e => [e.querySelector('.id-code')?.textContent, e.dataset.end]));
  check(tr.length === 11 && tr.every(([code]) => /^P\d+B?$/.test(code || '')), 'مسار 11 منتجاً برموزها', J(tr));
  check(tr.find(([code]) => code === 'P9')?.[1] === 'operate' && tr.find(([code]) => code === 'P5')?.[1] === 'build' && tr.find(([code]) => code === 'P8')?.[1] === 'design', 'موضع نهاية السنة: الأيتام تشغيل، الشرعي بناء، المنصة تصميم', J(tr));
  check(await page.locator('[data-pd-cap]').count() === 1, 'سطر حد الطاقة ظاهر');
  check(await page.locator('.pu-switch a[href^="#roadmap?pv=year"][aria-current="page"]', { hasText: 'السنة' }).count() === 1, 'Q3: «السنة» في مبدّل صفحة الخطة');
  check(await overflow(page) <= 0, 'بلا تمرير أفقي', `${await overflow(page)}px`);

  console.log(`${TAG} (d) القياس من الخطط السنوية`);
  await page.locator('[data-pd-target][data-state="approved"]').click(); await page.waitForTimeout(700);
  check(/pv=year/.test(await page.evaluate(() => location.hash)) && /ys=annual/.test(await page.evaluate(() => location.hash)), 'البطاقة تفتح الخطط السنوية (شريحة «الخطط والمستهدفات»)');
  const tid = await page.evaluate(() => window.__manzuma.store.full.annual_targets.find(t => t.title === 'التوسع').id);
  await page.locator(`[data-ap-edit="${tid}"]`).click();
  await page.waitForSelector('#modal-confirm');
  await page.locator('[data-name="q1"]').fill('2');
  await page.locator('#modal-confirm').click(); await page.waitForTimeout(900);
  await gotoHash(page, '#roadmap?view=plan&year=2027');
  check(/2/.test(await page.locator('[data-pd-target][data-state="approved"] .pd-t-foot b').innerText()), '«اليوم: 2» بعد إدخال قراءة الربع الأول');
  check(await page.locator('[data-pd-target][data-state="approved"] .pd-t-bar').count() === 1, 'شريط التحقق ظهر');

  console.log(`${TAG} (e) بطاقة العلامة`);
  await page.evaluate(() => window.__manzuma.store.actUpdate('brands', 'b_ahl', { vision: 'أن يمتلك الإنسان القدرات اللازمة لأداء أدواره', audience: 'الأيتام والشباب والموهوبون' }));
  await gotoHash(page, '#brands?b=b_ahl');
  const card = await page.locator('[data-brand-card]').innerText().catch(() => '');
  check(/الرؤية/.test(card) && /الأيتام والشباب/.test(card) && !/الوعد/.test(card), 'الحقول المكتوبة فقط تظهر في بطاقة العلامة', card.slice(0, 120));
  check(await overflow(page) <= 0, 'صفحة البراند بلا تمرير أفقي');

  console.log(`${TAG} (f) التراجع والصلاحية`);
  await gotoHash(page, '#admin?tab=plan2027');
  await page.locator('[data-ps-undo]').first().click();
  await page.locator('#modal-confirm').click(); await page.waitForTimeout(1200);
  const undone = await snap(page);
  check(undone.codes === 0 && undone.projects === before.projects && undone.targets === 0 && undone.plans === 0, 'التراجع أعاد الحال', J(undone));
  await page.evaluate(() => { const s = window.__manzuma.store; s.__auth0 = s.auth; s.auth = { ...(s.auth || {}), isOwner: false }; });
  await gotoHash(page, '#workbench'); await gotoHash(page, '#admin?tab=plan2027');
  check(!(await page.locator('[data-ps-apply]').count()), 'غير المالك لا يرى الزرع');
  await page.evaluate(() => { const s = window.__manzuma.store; s.auth = s.__auth0; });
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded')) { localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* R2: الفحص يحرّر قياس المستهدف، وهذا في «التشغيل» وحده (القيادة: هدف السنة فقط) */ sessionStorage.setItem('e2e_seeded', '1'); }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await run(page, vp);
    check(!errs.length, 'بلا أخطاء JavaScript', errs.slice(0, 3).join(' | '));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل ${failures.length}:\n` + failures.join('\n')); process.exit(1); }
console.log('\nخطة العام وزرع النموذج: كل الفحوص سليمة.');
