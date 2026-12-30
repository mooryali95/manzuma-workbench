/**
 * tests/e2e/plan-approval.e2e.mjs  (S4 «اعتماد الخطة من اليوم»)
 * الطريق كاملاً بلمس الجوال 390 وبالحاسب، في «التشغيل» و«القيادة»:
 *  (a) «اليوم» ← «خطة السنة بانتظار الاعتماد» ← قائمة المجالس المنتظرة بأسمائها وأعدادها (المعتمد ليس فيها)، بالسنة نفسها،
 *      أمام العين، وجملة واحدة عمّا لا يدخل الاعتماد (بلا مسار) وهو غير محسوب.
 *  (b) اختيار مجلس ← «✓ اعتماد الخطة…» في الشاشة ← معاينة واعتماد ← لقطة وخط أساس لذلك المجلس وحده ← «تراجع» يعيد المقترح والقائمة.
 *  (c) بقي مجلس واحد ← البطاقة تفتح لوحته مباشرة بالزر. اعتماده يُخفي البطاقة، ولو بقي عمل بلا مسار.
 *  (d) الصفحة ممنوعة من الكتابة في «القيادة» ← الزر «انتقل إلى التشغيل لتعتمد» يبدّل الوضع ويبقى المكان. وغير المالك بلا قائمة ولا زر.
 *   node tests/e2e/plan-approval.e2e.mjs      (يحتاج playwright)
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
const C = (id, name, org, n) => ({ id, name_ar: name, icon: '🏛', color: '#8B6914', sort_order: n, is_active: true, status: 'active', org_id: org });
const chain = (k, c) => ({ pf: { id: `pf_${k}`, key: k, name_ar: `محفظة ${k}`, color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: c },
  co: { id: `k_${k}`, name: `مفهوم ${k}`, entity_type: 'مفهوم', portfolio_id: `pf_${k}`, council_id: c, is_active: true, updated_at: NOW } });
const W = (id, name, k, lane, state) => ({ id, name, entity_type: 'مشروع', parent_id: `k_${k}`, is_active: true, status: 'active', plan_lane: lane, plan_state: state, updated_at: NOW });
const ph = (id, item, s, e, extra = {}) => ({ id, item_id: item, name_ar: id, start_date: s, end_date: e, status: 'not_started', progress: 0, sort_order: 0, plan_state: 'proposed', ...extra });
const chains = [chain('a', 'c_a'), chain('b', 'c_b'), chain('d', 'c_d')];
const FIXTURE = {
  orgs: [{ id: 'o1', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }, { id: 'o2', name_ar: 'الأهلية للأيتام', kind: 'company', sort_order: 2, is_active: true }],
  councils: [C('c_a', 'المجلس التنفيذي', 'o1', 10), C('c_b', 'المجلس التأسيسي', 'o2', 20), C('c_d', 'مجلس الأمناء', 'o2', 30)],
  portfolios: chains.map(x => x.pf), concepts: chains.map(x => x.co), products: [], initiatives: [],
  projects: [W('w_a', 'عمل النمو', 'a', 'growth', 'proposed'), { ...W('w_b', 'عمل التأسيس', 'b', null, 'proposed'), card_type: 'brand' }  /* بطاقة خطة: تُعتمد بلا مسار */,
    W('w_d', 'عمل معتمد', 'd', 'enablers', 'approved'), W('w_x', 'عمل بلا مسار', 'd', null, 'proposed')],
  project_phases: [ph('pa', 'w_a', '2027-01-01', '2027-03-31'), ph('ma', 'w_a', '2027-04-01', '2027-04-01', { is_milestone: true }),
    ph('pa28', 'w_a', '2028-01-01', '2028-03-31'), ph('pb', 'w_b', '2027-02-01', '2027-05-01')],
  decisions: [], individuals: [], entities: [], formations: [], formation_members: [], formation_entities: []
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 260) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const gotoHash = async (page, h) => { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(600); };
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const rowOf = (s, t, id) => (s[t] || []).find(r => r.id === id) || {};
const params = (page) => page.evaluate(() => Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] || '')));
const mode = (page) => page.evaluate(() => localStorage.getItem('wb_nav_mode'));
/* العنصر في الشاشة ولا يغطيه شيء (الشريط السفلي أو الترويسة) */
const seen = (page, sel) => page.evaluate(q => {
  const e = document.querySelector(q); if (!e) return false;
  const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return r.top >= 0 && r.bottom <= innerHeight && !!h && (e === h || e.contains(h));
}, sel);
const card = '[data-td-plan-dec]';
const openCard = async (page) => { await gotoHash(page, '#today?f_o='); await page.locator(card).click(); await page.waitForTimeout(700); };

let formSays = '';
async function preview(page, reason) {
  await page.locator('[data-cb-approve]').click();
  await page.waitForSelector('.modal[data-open="true"] [data-name="scope"]', { timeout: 3000 });
  formSays = short(await page.locator('.modal[data-open="true"]').innerText(), 2000);
  await page.locator('.modal [data-name="reason"]').fill(reason);
  await page.locator('#modal-confirm').click();
  await page.waitForSelector('.modal[data-open="true"] [data-imp="diff"]', { timeout: 3000 });
  return page.locator('[data-imp="diff"]').innerText();
}
async function approve(page, reason) {
  const pv = await preview(page, reason);
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(1000);
  return pv;
}

async function run(page, md) {
  console.log(`${TAG} (a) من «اليوم» إلى القائمة`);
  await openCard(page);
  let p = await params(page);
  check(p.pv === 'board' && p.year === '2027' && !p.ap, 'البطاقة تفتح اللوحة بالسنة 2027', JSON.stringify(p));
  const rows = await page.locator('[data-cb-wait-c]').evaluateAll(a => a.map(x => [x.dataset.cbWaitC, x.innerText.replace(/\s+/g, ' ').trim()]));
  check(rows.length === 2 && rows[0][0] === 'c_a' && rows[1][0] === 'c_b', 'المجلسان المنتظران وحدهما، والمعتمد ليس في القائمة', JSON.stringify(rows));
  check(/المجلس التنفيذي/.test(rows[0]?.[1]) && /منظومة/.test(rows[0]?.[1]) && /عمل واحد ومرحلة واحدة ومعلم واحد/.test(rows[0]?.[1]), 'الاسم بكيانه والعدد لسنة 2027 وحدها (مرحلة 2028 خارجها)', rows[0]?.[1]);
  check(/الأهلية للأيتام/.test(rows[1]?.[1]) && /عمل واحد ومرحلة واحدة/.test(rows[1]?.[1]), 'والمجلس الثاني باسم كيانه وعدده', rows[1]?.[1]);
  const wait = short(await page.locator('[data-cb-wait]').innerText());
  check(/خطة 2027 بانتظار الاعتماد في مجلسين/.test(wait), 'العنوان بالسنة والعدد', wait);
  check(await page.locator('[data-cb-wait-blocked]').count() === 1 && /عمل مقترح واحد لا يدخل الاعتماد بعد/.test(wait), 'جملة واحدة عمّا هو بلا مسار، ولم يُحسب منتظراً', wait);
  check(await page.locator('[data-cb-approve]').count() === 0, 'لا زر اعتماد قبل اختيار المجلس');
  check(await seen(page, '[data-cb-wait-c="c_a"]'), 'القائمة أمام العين عند الوصول');

  /* وسم المجلس في شريط السياق يحصر القائمة كما يحصر البطاقة، والمحفظة الواحدة تكفي اختياراً لمجلسها */
  await gotoHash(page, '#roadmap?view=board&year=2027&f_o=&xc=c_b,c_d');
  const tagged = await page.locator('[data-cb-wait-c]').evaluateAll(a => a.map(x => x.dataset.cbWaitC));
  check(!tagged.includes('c_a') && !/في مجلسين/.test(await page.locator('#app-root').innerText()), 'بوسم مجلسين: القائمة لا تعدّ مجلساً خارج الوسم', JSON.stringify(tagged));
  /* ووسم مجلس معتمد وحده: لا زر يعتمد خطة مجلس غيره، والمنتظر خارج الوسم يُقال ورابطه يعيد القائمة */
  await gotoHash(page, '#roadmap?view=board&year=2027&f_o=&xc=c_d');
  check(await page.locator('[data-cb-approve], .cb-hero [data-to-ops], [data-cb-wait-c]').count() === 0, 'بوسم مجلس لا ينتظر: لا زر اعتماد لمجلس آخر');
  const hid = page.locator('[data-cb-wait-hidden]');
  check(await hid.count() === 1 && /مجلسان ينتظران الاعتماد خارج وسم المجلس المختار/.test(await hid.innerText()), 'ويُقال إن مجلسين ينتظران خارج الوسم');
  await hid.locator('a').click(); await page.waitForTimeout(700);
  check(await page.locator('[data-cb-wait-c]').count() === 2 && !(await params(page)).xc && await page.locator('[data-cb-wait-hidden]').count() === 0, 'ورابطه يفتح القائمة كاملة بلا الوسم', JSON.stringify(await params(page)));
  await gotoHash(page, '#home?f_o=&per=');   /* يزيل الوسم */
  await gotoHash(page, '#roadmap?view=board&year=2027&f_o=&f_pf=pf_a');
  check(await page.locator('[data-cb-approve]').count() === 1 && await page.locator('[data-cb-wait-c]').count() === 0, 'فلتر محفظة واحدة وحده: زر الاعتماد ظاهر بلا قائمة');
  await openCard(page);

  console.log(`${TAG} (b) اختيار مجلس واعتماده والتراجع`);
  await page.locator('[data-cb-wait-c="c_b"]').click(); await page.waitForTimeout(700);
  p = await params(page);
  check(p.f_c === 'c_b' && p.year === '2027' && await seen(page, '[data-cb-approve]'), 'زر «✓ اعتماد الخطة…» ظاهر في مجلسه بالسنة نفسها', JSON.stringify(p));
  const pv = await approve(page, 'اعتمده المجلس');
  check(pv.includes('عمل التأسيس') && !pv.includes('عمل النمو'), 'المعاينة لهذا المجلس وحده', short(pv));
  check(/المجلس التأسيسي/.test(formSays) && /الأهلية للأيتام/.test(formSays) && /المجلس التأسيسي/.test(pv) && /الأهلية للأيتام/.test(pv) && !/المجلس التنفيذي/.test(formSays + pv), 'النموذج والمعاينة يسمّيان المجلس وكيانه', formSays.slice(0, 160) + ' ‖ ' + short(pv));
  check(pv.includes('سيُعتمد عمل واحد ومرحلة واحدة.') && !/أيضاً/.test(pv), 'بعدد عربي سليم', short(pv));
  let s = await LS(page);
  check(rowOf(s, 'projects', 'w_b').plan_state === 'approved' && rowOf(s, 'project_phases', 'pb').plan_state === 'approved' && rowOf(s, 'projects', 'w_a').plan_state === 'proposed', 'اعتُمد هذا المجلس وحده');
  const snap = (s.snaps || []).find(x => x.name === 'خط أساس الخطة 2027 · الخطة كاملة');
  const bl = (s.baselines_v2 || []).find(b => b.snap_id === snap?.id);
  check(snap?.scope_type === 'council' && snap.scope_id === 'c_b' && bl?.state === 'approved' && bl.scope_id === 'c_b', 'اللقطة وخط الأساس المعتمد للمجلس نفسه', JSON.stringify({ s: snap?.scope_id, b: bl?.state }));
  check(await page.locator('[data-cb-approve]').count() === 0 && await mode(page) === md, 'الزر اختفى والوضع كما هو');
  await page.locator('.toast-undo .tu-btn').first().click(); await page.waitForTimeout(900);
  s = await LS(page);
  check(rowOf(s, 'projects', 'w_b').plan_state === 'proposed' && rowOf(s, 'project_phases', 'pb').plan_state === 'proposed', '«تراجع» يعيد «مقترح»');
  await openCard(page);
  check(await page.locator('[data-cb-wait-c]').count() === 2, 'والقائمة تعود بالمجلسين');
  await page.locator('[data-cb-wait-c="c_b"]').click(); await page.waitForTimeout(700);
  await approve(page, 'اعتمده المجلس ثانية');

  console.log(`${TAG} (c) المجلس الأخير مباشرة ثم تختفي البطاقة`);
  await openCard(page);
  p = await params(page);
  check(p.f_c === 'c_a' && p.year === '2027' && await seen(page, '[data-cb-approve]') && await page.locator('[data-cb-wait-c]').count() === 0, 'مجلس واحد ينتظر: لوحته مباشرة وفيها الزر', JSON.stringify(p));
  const pvA = await approve(page, 'اعتمده المجلس');
  check(/المجلس التنفيذي/.test(formSays) && /المجلس التنفيذي/.test(pvA), 'وكذلك المجلس الأخير باسمه', short(pvA));
  s = await LS(page);
  check(['w_a', 'w_b'].every(id => rowOf(s, 'projects', id).plan_state === 'approved') && rowOf(s, 'project_phases', 'pa28').plan_state === 'proposed', 'كل المنتظر معتمد، ومرحلة 2028 باقية مقترحة');
  check((s.baselines_v2 || []).some(b => b.scope_id === 'c_a' && b.state === 'approved'), 'وخط أساس للمجلس التنفيذي');
  await gotoHash(page, '#today?f_o=');
  check(await page.locator(card).count() === 0, 'البطاقة تختفي، والعمل بلا مسار لا يبقيها');
  await gotoHash(page, '#home?f_o=');
  check(!/بانتظار الاعتماد/.test(await page.locator('#app-root').innerText()), 'و«الملخص» بلا خطة منتظرة');
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check(ov <= 0, 'بلا تمرير أفقي', `${ov}px`);
}

async function guard(page, md) {
  console.log(`${TAG} (d) بوابة الكتابة وغير المالك`);
  const act = (id, st) => page.evaluate(([i, x]) => window.__manzuma.store.actUpdate('projects', i, { plan_state: x }), [id, st]);
  await act('w_a', 'proposed'); await page.waitForTimeout(400);
  if (md === 'ops') {
    /* أكثر من 40 مرحلة: المعاينة تقول كم بقي مما سيُعتمد ولم يُسمَّ */
    await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('manzuma_wb_v4'));
      for (let i = 0; i < 61; i++) d.project_phases.push({ id: 'z' + i, item_id: 'w_a', name_ar: 'مرحلة ' + i, start_date: '2027-05-01', end_date: '2027-06-01', status: 'not_started', progress: 0, sort_order: i, plan_state: 'proposed', is_milestone: i === 60 });
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(d)); });
    await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 });
    await openCard(page);
    const pv = short(await preview(page, 'معاينة فقط'), 9000);
    check(/سيُعتمد عمل واحد و60 مرحلة ومعلم واحد/.test(pv) && /ومعها أيضاً 20 مرحلة ومعلم واحد/.test(pv), 'أكثر من 40 مرحلة: سطر أخير بما بقي', pv.slice(0, 120) + ' … ' + pv.slice(-220));
    await page.locator('#modal-cancel').click(); await page.waitForTimeout(400);
  }
  if (md === 'lead') {
    /* الصفحة للقراءة في «القيادة»: بوابة تمنع هذه اللوحة كما تمنع صفحات التشغيل */
    await page.evaluate(async () => { const g = await import('./js/write-gate.js'); g.setWriteGate(() => localStorage.getItem('wb_nav_mode') === 'lead' && location.hash.startsWith('#roadmap')); });
    await openCard(page);
    const b = page.locator('.cb-hero [data-to-ops]');
    check(await b.count() === 1 && short(await b.innerText()) === 'انتقل إلى التشغيل لتعتمد' && await page.locator('[data-cb-approve]').count() === 0, 'الكتابة ممنوعة هنا ← الزر «انتقل إلى التشغيل لتعتمد»');
    await b.click(); await page.waitForTimeout(800);
    const p = await params(page);
    check(await mode(page) === 'ops' && p.f_c === 'c_a' && p.year === '2027' && await page.locator('[data-cb-approve]').count() === 1, 'ضغطة تبدّل الوضع وتبقى في المجلس والسنة والزر جاهز', JSON.stringify(p));
  }
  await page.evaluate(() => { const s = window.__manzuma.store; s.auth = { ...(s.auth || {}), isOwner: false, canWrite: true, canWriteIn: () => true }; });
  await gotoHash(page, '#workbench'); await gotoHash(page, '#roadmap?view=board&year=2027&f_o=');
  check(await page.locator('[data-cb-approve], [data-cb-wait]').count() === 0, 'غير المالك بلا قائمة ولا زر');
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const [w, md] of [[390, 'ops'], [390, 'lead'], [1280, 'ops'], [1280, 'lead']]) {
    TAG = `[${w}px ${md === 'lead' ? 'القيادة' : 'التشغيل'}]`;
    const phone = w < 500;
    const ctx = await browser.newContext({ viewport: { width: w, height: phone ? 844 : 800 }, hasTouch: phone, isMobile: phone, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(([f, m]) => {
      if (sessionStorage.getItem('e2e_seeded')) return;
      localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', m); sessionStorage.setItem('e2e_seeded', '1');
    }, [FIXTURE, md]);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of [run, guard]) {
      try { await s(page, md); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 1500)}`); await page.keyboard.press('Escape').catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص اعتماد الخطة من «اليوم» (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص اعتماد الخطة من «اليوم» سليم.');
