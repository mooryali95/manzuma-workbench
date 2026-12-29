/**
 * tests/e2e/gates.e2e.mjs  (S6 · E5 المعالم كبوابات · E7 اعتماد الخطة)
 *  (a) بوابة المعلم: اكتمال معلم ← لقطة «بوابة معلم: <الاسم>» بتاريخيه (milestone_gate)، والمرحلة العادية «بوابة مرحلة» باسمها (name_ar).
 *  (b) اعتماد مسار «محفظة النمو»: الزر للمالك، النطاق والسبب، المعاينة «سيُعتمد…»، «معتمد» للمسار وحده، لقطة المجلس
 *      «خط أساس الخطة 2027 · محفظة النمو» معتمدة خطاً، و«تراجع» يعيد «مقترح» وتبقى اللقطة.
 *  (c) اعتماد الخطة كاملة: كل المقترح معتمد وخط أساس جديد يستبدل السابق، والزر يختفي إذ لا مقترح.
 *  (d) الانزياح: معلم أُخّر 45 يوماً عن الخط ← بطاقته «انزاح 45 يوماً» وحلقة؛ ومعلم مضى موعده ← «متأخر» وحلقة حمراء؛
 *      وبطاقة «خارج التسامح» في «اليوم» تسرد المعلم (عتبة الجدول القائمة slip_days).
 *  (e) غير المالك بلا زر الاعتماد، و390px بلا تمرير أفقي. ولا أخطاء JavaScript.
 *   node tests/e2e/gates.e2e.mjs      (يحتاج playwright)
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

const NOW = '2026-11-01T08:00:00.000Z';
const ph = (id, item, name, kind, s, e, extra = {}) => ({ id, item_id: item, name_ar: name, kind, start_date: s, end_date: e, status: 'not_started', progress: 0, sort_order: 0, ...extra });
const FIXTURE = {
  councils: [{ id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' }],
  portfolios: [{ id: 'pf_g', key: 'g', name_ar: 'محفظة النمو', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: 'council_manzuma' }],
  concepts: [{ id: 'c_g', name: 'الأيتام', entity_type: 'مفهوم', portfolio_id: 'pf_g', council_id: 'council_manzuma', is_active: true, updated_at: NOW }],
  products: [
    { id: 'p_nadwa', name: 'الندوة (5 دول)', entity_type: 'منتج', parent_id: 'c_g', is_active: true, status: 'active', plan_lane: 'growth', plan_state: 'proposed', updated_at: NOW },
    { id: 'p_raed', name: 'رائد', entity_type: 'منتج', parent_id: 'c_g', is_active: true, status: 'active', plan_lane: 'foundation', plan_state: 'approved', updated_at: NOW }],
  initiatives: [
    { id: 'i_id', name: 'الهوية الرقمية', entity_type: 'مبادرة', parent_id: 'c_g', is_active: true, status: 'active', plan_lane: 'enablers', plan_state: 'proposed', updated_at: NOW }],
  projects: [], decisions: [], individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [],
  project_phases: [
    ph('n1', 'p_nadwa', 'تصميم', 'design', '2027-01-01', '2027-02-24', { plan_state: 'proposed' }),
    ph('nm1', 'p_nadwa', 'خطة الدول', null, '2027-02-27', '2027-02-27', { is_milestone: true, plan_state: 'proposed' }),
    ph('nm2', 'p_nadwa', '5 دول', null, '2027-09-04', '2027-09-04', { is_milestone: true, plan_state: 'proposed' }),
    ph('r0', 'p_raed', 'تصميم', 'design', '2026-10-01', '2026-12-31', { status: 'in_progress', plan_state: 'approved' }),
    ph('rm', 'p_raed', 'إطلاق رائد', null, '2026-11-15', '2026-11-15', { is_milestone: true, plan_state: 'approved' }),
    ph('r1', 'p_raed', 'بناء', 'build', '2027-01-01', '2027-03-31', { plan_state: 'approved' }),
    ph('d1', 'i_id', 'مستمر', 'continuous', '2027-01-01', '2027-12-31', { plan_state: 'proposed' }),
    ph('dm', 'i_id', 'الهوية الجديدة', null, '2027-05-01', '2027-05-01', { is_milestone: true, plan_state: 'proposed' })]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const SHOTS = process.env.E2E_SHOTS || '';

async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(500); }
const hashParams = (page) => page.evaluate(() => Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] || '')));
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const BOARD = '#roadmap?view=board&year=2027';
const J = (x) => JSON.stringify(x);
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const rowOf = (s, t, id) => (s[t] || []).find(r => r.id === id) || {};
const act = (page, t, id, patch) => page.evaluate(([t, id, patch]) => window.__manzuma.store.actUpdate(t, id, patch), [t, id, patch]);

async function sa(page) {
  console.log(`${TAG} (a) بوابة المعلم وبوابة المرحلة`);
  await gotoHash(page, BOARD);
  await act(page, 'project_phases', 'nm1', { status: 'completed' });
  await act(page, 'project_phases', 'n1', { status: 'in_progress' });
  await page.waitForTimeout(400);
  const s = await LS(page);
  const ms = (s.snaps || []).find(x => x.trigger_ref?.event === 'milestone_gate');
  check(ms && ms.name === 'بوابة معلم: خطة الدول' && ms.trigger_ref.planned === '2027-02-27' && /^\d{4}-\d{2}-\d{2}$/.test(ms.trigger_ref.actual || ''), 'لقطة «بوابة معلم» بالتاريخ المخطط والفعلي', J(ms && { n: ms.name, r: ms.trigger_ref }));
  const pg = (s.snaps || []).find(x => x.trigger_ref?.event === 'phase_gate');
  check(pg && pg.name === 'بوابة مرحلة: تصميم (not_started ← in_progress)', 'المرحلة العادية «بوابة مرحلة» باسمها', J(pg?.name));
}

async function approve(page, scope, reason) {
  await page.locator('[data-cb-approve]').click();
  await page.waitForSelector('.modal[data-open="true"] [data-name="scope"]', { timeout: 3000 });
  await page.selectOption('.modal [data-name="scope"]', scope);
  await page.locator('.modal [data-name="reason"]').fill(reason);
  await page.locator('#modal-confirm').click();
  await page.waitForSelector('.modal[data-open="true"] [data-imp="diff"]', { timeout: 3000 });
  const pv = await page.locator('[data-imp="diff"]').innerText();
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(900);
  return pv;
}

async function sb(page) {
  console.log(`${TAG} (b) اعتماد مسار واحد والتراجع`);
  await gotoHash(page, BOARD);
  check(await page.locator('[data-cb-approve]').count() === 1, 'زر «اعتماد الخطة…» للمالك');
  const pv = await approve(page, 'growth', 'اعتمده المجلس في اجتماعه');
  check(pv.includes('سيُعتمد عمل واحد ومرحلة واحدة ومعلمان') && pv.includes('الندوة'), 'المعاينة بالعدد والأسماء', short(pv));
  let s = await LS(page);
  check(rowOf(s, 'products', 'p_nadwa').plan_state === 'approved' && ['n1', 'nm1', 'nm2'].every(id => rowOf(s, 'project_phases', id).plan_state === 'approved'), 'المسار معتمد بمراحله ومعالمه');
  check(rowOf(s, 'initiatives', 'i_id').plan_state === 'proposed' && rowOf(s, 'project_phases', 'dm').plan_state === 'proposed', 'المسارات الأخرى باقية «مقترحة»');
  const snap = (s.snaps || []).find(x => x.name === 'خط أساس الخطة 2027 · محفظة النمو');
  const bl = (s.baselines_v2 || []).find(b => b.snap_id === snap?.id);
  check(snap && snap.scope_type === 'council' && bl?.state === 'approved' && bl.reason_code === 'council_decision', 'لقطة المجلس معتمدة خط أساس بسبب «قرار مجلس»', J({ snap: !!snap, bl: bl?.state }));
  check(await page.locator('.cb-bar.is-proposed').count() >= 1 && !(await page.locator('[data-row="p_nadwa"].is-proposed').count()), 'الإطار المتقطع زال عن المسار المعتمد');
  await page.locator('.toast-undo .tu-btn').first().click();
  await page.waitForTimeout(800);
  s = await LS(page);
  check(rowOf(s, 'products', 'p_nadwa').plan_state === 'proposed' && rowOf(s, 'project_phases', 'nm2').plan_state === 'proposed', '«تراجع» يعيد «مقترح»');
  check((s.snaps || []).some(x => x.id === snap?.id), 'اللقطة باقية في السجل');
}

async function sc(page) {
  console.log(`${TAG} (c) اعتماد الخطة كاملة`);
  await gotoHash(page, BOARD);
  const pv = await approve(page, 'all', 'اعتماد الخطة كاملة');
  check(pv.includes('سيُعتمد عملان'), 'المعاينة للخطة كاملة', short(pv));
  const s = await LS(page);
  const all = ['n1', 'nm1', 'nm2', 'd1', 'dm'].every(id => rowOf(s, 'project_phases', id).plan_state === 'approved');
  check(all && rowOf(s, 'initiatives', 'i_id').plan_state === 'approved', 'كل المقترح معتمد');
  const bls = (s.baselines_v2 || []).filter(b => b.scope_type === 'council');
  check(bls.filter(b => b.state === 'approved').length === 1 && bls.some(b => b.state === 'superseded'), 'خط جديد يستبدل السابق', J(bls.map(b => b.state)));
  await gotoHash(page, '#workbench'); await gotoHash(page, BOARD);
  check(await page.locator('[data-cb-approve]').count() === 0, 'الزر يختفي إذ لا مقترح');
}

async function sd(page) {
  console.log(`${TAG} (d) الانزياح والمتأخر و«خارج التسامح»`);
  await act(page, 'project_phases', 'nm2', { start_date: '2027-10-19', end_date: '2027-10-19' });
  await page.evaluate(() => window.__manzuma.store.loadCmp());
  await gotoHash(page, '#workbench'); await gotoHash(page, BOARD + '&z=year');
  const m = page.locator('.cb-ms[data-id="nm2"]');
  check(await m.evaluate(e => e.classList.contains('is-slip')), 'حلقة الانزياح على المعلم');
  check(/انزاح 45 يوماً/.test(await m.getAttribute('aria-label')), 'الوصف الصوتي يذكر الانزياح', await m.getAttribute('aria-label'));
  const tooltip = page.locator('#cb-card');
  const before = await page.evaluate(() => [location.hash, history.length]);
  const checkPinned = async (action) => {
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const card = await tooltip.innerText();
    check(await tooltip.isVisible() && /انزاح 45 يوماً/.test(card) && /في الخط/.test(card),
      action + ' يعرض الانزياح وتاريخ الخط', short(card));
    check(await m.getAttribute('aria-describedby') === 'cb-card' &&
      J(await page.evaluate(() => [location.hash, history.length])) === J(before),
      action + ' يحافظ على ارتباط البطاقة بالمعلم ولا يغيّر النطاق أو سجل الرجوع');
    await page.keyboard.press('Escape');
    check(!await tooltip.isVisible(), 'إغلاق البطاقة بمفتاح Escape');
  };
  if (page.viewportSize().width < 500) { await m.tap(); await checkPinned('اللمس'); }
  else { await m.click(); await checkPinned('النقر'); }
  await m.press('Enter');
  await checkPinned('مفتاح الإدخال');
  await gotoHash(page, '#roadmap?view=board&year=2026&z=year');
  const late = page.locator('.cb-ms[data-id="rm"]');
  check(await late.count() === 1 && await late.evaluate(e => e.classList.contains('is-late')) && /متأخر/.test(await late.getAttribute('aria-label')), 'المعلم الذي مضى موعده «متأخر» بحلقة حمراء');
  await gotoHash(page, '#today');
  await page.waitForSelector('[data-dash-exc]', { timeout: 8000 }).catch(() => {});
  const exc = await page.locator('[data-dash-exc]').innerText().catch(() => '');
  check(/الندوة/.test(exc) && /معلم/.test(exc) && /«5 دول» انزاح 45 يوماً/.test(exc), '«خارج التسامح» يسرد المعلم المنزاح', short(exc, 300));
  check(/«إطلاق رائد» متأخر/.test(exc), 'ويسرد المعلم المتأخر', short(exc, 300));
}

async function se(page) {
  console.log(`${TAG} (e) غير المالك و390px`);
  await act(page, 'project_phases', 'dm', { plan_state: 'proposed' });
  await gotoHash(page, '#workbench'); await gotoHash(page, BOARD);
  check(await page.locator('[data-cb-approve]').count() === 1, 'المالك يرى الزر عند وجود مقترح');
  const ov = await overflow(page); check(ov <= 0, 'اللوحة بلا تمرير أفقي', `${ov}px`);
  await page.evaluate(() => { const s = window.__manzuma.store; s.__a0 = s.auth; s.auth = { ...(s.auth || {}), isOwner: false, canWrite: true, canWriteIn: () => true }; });
  await gotoHash(page, '#workbench'); await gotoHash(page, BOARD);
  check(await page.locator('[data-cb-approve]').count() === 0, 'غير المالك بلا زر الاعتماد');
  await page.evaluate(() => { const s = window.__manzuma.store; s.auth = s.__a0; delete s.__a0; });
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, hasTouch: vp.width < 500, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* R2: الفحص يمرّن أدوات «التشغيل» (الصفحات في «القيادة» ملخص للقراءة) */
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#workbench`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    const steps = [sa, sb, sc, sd, se];
    for (const s of steps) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await page.keyboard.press('Escape').catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص المعالم والاعتماد (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص المعالم والاعتماد سليم.');
