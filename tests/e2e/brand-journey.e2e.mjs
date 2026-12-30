/**
 * tests/e2e/brand-journey.e2e.mjs (U5 «البراند تحت الكيان ورحلته»): علاقات متعددة بالكيانات (إضافة وتغيير وإزالة و«تراجع»)،
 *  «انقل إلى مرحلة…» بمعاينة: البراند وحده ثم مع أعماله، و«تراجع» يعيد الكل، سجل المراحل بالتاريخين، سطر «يُؤسَّس في»،
 *  ربط مجلس بالبراند بقوس المقاعد وسطر المتطلبات، براندات «بيت الكيان» بنوع العلاقة، شارة البراند في منظور المجالس (lb=1)،
 *  القارئ بلا أفعال، الرفض دون اتصال، بلا مبالغ؛ 1280 و390 بلا تمرير أفقي ولا أخطاء.
 *   node tests/e2e/brand-journey.e2e.mjs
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

const SHOTS = process.env.SHOTS || '';
const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_r', name_ar: 'رواد', kind: 'company', sort_order: 2, is_active: true },
    { id: 'org_s', name_ar: 'سكينة', kind: 'nonprofit', sort_order: 3, is_active: true }],
  councils: [
    { id: 'council_a', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'org_m', kind: 'exec' },
    { id: 'council_b', name_ar: 'مجلس رواد', icon: '🏛', color: '#8B6914', sort_order: 20, is_active: true, status: 'active', org_id: 'org_r', kind: 'exec', brand_id: 'b2' },
    { id: 'council_c', name_ar: 'مجلس أمناء البناء', icon: '🏛', color: '#8B6914', sort_order: 30, is_active: true, status: 'active', org_id: 'org_m', kind: 'founding', seat_count: 2 }],
  portfolios: [
    { id: 'pf_a', key: 'a', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_a' },
    { id: 'pf_b', key: 'b', name_ar: 'محفظة النمو', color: '#085041', bg_color: '#E1F5EE', sort_order: 20, council_id: 'council_b' }],
  concepts: [{ id: 'k_a', name: 'خط البناء', entity_type: 'مفهوم', portfolio_id: 'pf_a', council_id: 'council_a', is_active: true }],
  products: [{ id: 'w_origin', name: 'بناء الأهلية', entity_type: 'منتج', parent_id: 'k_a', brand_id: 'b1', is_active: true, status: 'active' }],
  initiatives: [
    { id: 'w_ini', name: 'مبادرة البناء', entity_type: 'مبادرة', parent_id: 'k_a', brand_id: 'b1', is_active: true, status: 'active' },
    { id: 'w_out', name: 'تطبيق النمو', entity_type: 'مبادرة', parent_id: 'k_a', brand_id: 'b1', portfolio_override_id: 'pf_b', is_active: true, status: 'active' }],
  projects: [], entities: [], tasks: [], decisions: [],
  brands: [{ id: 'b1', name: 'بناء الأهلية', color: '#8A6D2F', org_id: 'org_m', is_active: true, sort_order: 1 }, { id: 'b2', name: 'رواد الأعمال', color: '#163A2C', org_id: 'org_r', is_active: true, sort_order: 2 }],
  item_links: [{ id: 'lk1', item_id: 'w_ini', target_kind: 'portfolio', target_id: 'pf_b', target_council_id: 'council_b', role: 'founds' }],
  individuals: [{ id: 'ind_s', name_ar: 'سارة', affiliation: 'internal' }],
  council_seats: [{ id: 's1', council_id: 'council_c', seat_no: 1, individual_id: 'ind_s', status: 'confirmed' }],
  council_reqs: [{ id: 'q1', council_id: 'council_c', title: 'الميثاق', status: 'done', sort_order: 10 }, { id: 'q2', council_id: 'council_c', title: 'الخطة', status: 'pending', sort_order: 20 }],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};
const B = '#brands?b=b1';
const brand = async (page) => (await LS(page)).brands.find(b => b.id === 'b1');
const rels = async (page) => ((await LS(page)).brand_orgs || []).filter(r => r.brand_id === 'b1' && !r.deleted_at);
const stages = async (page) => ((await LS(page)).brand_stages || []).filter(s => s.brand_id === 'b1');
const work = async (page, id) => { const s = await LS(page); return [...s.products, ...s.initiatives].find(w => w.id === id); };

async function ja(page) {
  console.log(`${TAG} (a) شريط الرحلة و«يُؤسَّس في»`);
  await gotoHash(page, B);
  check(await page.locator('[data-bj]').count() === 1, 'قسم الرحلة ظاهر');
  check(/محفظة التأسيس/.test(await page.locator('[data-born]').innerText()) && /محفظة التأسيس/.test(await page.locator('[data-now]').innerText()), 'نشأ والآن من موطن المنتج الأصل');
  check(/محفظة النمو/.test(await page.locator('[data-founds]').innerText()), '«يُؤسَّس في» من رابط «يؤسس لـ»');
  check(await page.locator('[data-rel="org_m"] .kind-chip').innerText().then(t => /الكيان الأساس/.test(t)), 'الكيان الأساس أولاً');
  check(await overflow(page) <= 1, 'لا تمرير أفقي');
}

async function jb(page) {
  console.log(`${TAG} (b) علاقات متعددة: إضافة وتغيير وإزالة وتراجع`);
  await page.locator('[data-rel-org]').selectOption('org_r');
  await page.locator('[data-rel-kindnew]').selectOption('partner');
  await page.locator('[data-rel-add]').click(); await page.waitForTimeout(500);
  check((await rels(page)).some(r => r.org_id === 'org_r' && r.relation_kind === 'partner'), 'أُضيفت «شريك» مع رواد');
  await page.locator('[data-rel-org]').selectOption('org_s');
  await page.locator('[data-rel-kindnew]').selectOption('powered_by');
  await page.locator('[data-rel-add]').click(); await page.waitForTimeout(500);
  check((await rels(page)).length === 2 && await page.locator('.bj-rel').count() === 3, 'علاقتان مع الأساس');
  await page.locator('[data-rel="org_r"] [data-rel-kind]').selectOption('joint'); await page.waitForTimeout(500);
  check((await rels(page)).find(r => r.org_id === 'org_r')?.relation_kind === 'joint', 'تغيير النوع إلى «مشروع مشترك»');
  await page.locator('[data-rel="org_s"] [data-rel-del]').click(); await page.waitForTimeout(500);
  check(!(await rels(page)).some(r => r.org_id === 'org_s'), 'إزالة العلاقة');
  await undo(page);
  check((await rels(page)).find(r => r.org_id === 'org_s')?.relation_kind === 'powered_by' && await page.locator('[data-rel="org_s"]').count() === 1, 'التراجع يعيدها بنوعها');
}

async function openMove(page, pf, reason) {
  await page.locator('[data-bj-move]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="pf"]').selectOption(pf); await page.waitForTimeout(200);
  await page.locator('[data-name="reason"]').fill(reason);
}

async function jc(page) {
  console.log(`${TAG} (c) النقل: البراند وحده، ثم التراجع`);
  await openMove(page, 'pf_b', 'نضج البراند');
  const pv = await page.locator('[data-bj-preview]').innerText();
  check(/يُنقل البراند وحده/.test(pv) && /محفظة التأسيس/.test(pv) && /محفظة النمو/.test(pv), 'المعاينة: من ← إلى والبراند وحده', short(pv));
  check(await page.locator('[data-bj-work]').count() === 2 && await page.locator('[data-bj-work]:disabled').count() === 2, 'أعمال الموطن مسرودة ومعطلة حتى «انقل أعماله أيضاً»');
  check(/تطبيق النمو/.test(pv), 'العمل خارج الموطن «يبقى في مكانه»');
  await confirmModal(page);
  check((await brand(page)).portfolio_id === 'pf_b', 'موطن البراند الجديد');
  const st = await stages(page);
  check(st.length === 2 && st.some(s => s.reason === 'نشأ' && s.portfolio_id === 'pf_a'), 'أول نقل ينشئ «نشأ» من الموطن السابق', JSON.stringify(st));
  check(!(await work(page, 'w_ini')).portfolio_override_id && !(await work(page, 'w_origin')).portfolio_override_id, 'الأعمال لم تُنقل');
  check(/محفظة النمو/.test(await page.locator('[data-now]').innerText()) && /محفظة التأسيس/.test(await page.locator('[data-born]').innerText()), 'الشريط: نشأ ← الآن');
  await undo(page);
  check(!(await brand(page)).portfolio_id && (await stages(page)).length === 0, 'التراجع يعيد الموطن ويحذف المراحل');
}

async function jd(page) {
  console.log(`${TAG} (d) النقل مع الأعمال، والتراجع، ثم سجل المراحل بالتاريخين`);
  await openMove(page, 'pf_b', 'انتقال كامل');
  const was = JSON.stringify([await work(page, 'w_ini'), await work(page, 'w_origin')].map(w => [w.parent_id ?? null, w.portfolio_override_id ?? null, w.parent_item_id ?? null]));
  await page.locator('[data-bj-with]').check(); await page.waitForTimeout(100);
  check(await page.locator('[data-bj-work]:disabled').count() === 0, '«انقل أعماله أيضاً» يفعّل الاختيار');
  await confirmModal(page);
  const at = (id) => page.evaluate(async (id) => { const { resolveHome } = await import('/js/hierarchy-model.js'); const f = window.__manzuma.store.full; const w = [...f.products, ...f.initiatives, ...f.projects].find(x => x.id === id); return [w.parent_id ?? null, w.portfolio_override_id ?? null, resolveHome(w, f).portfolioId, f.concepts.find(c => c.id === w.parent_id)?.council_id ?? null]; }, id);
  const now = [await at('w_ini'), await at('w_origin')];
  check(now.every(x => x[2] === 'pf_b'), 'الأعمال نُقلت بالموطن الفعلي', JSON.stringify(now));
  check(now.every(x => x[3] === 'council_b'), 'ومفهومها في مجلس الوجهة: لا خط لها في المجلس القديم', JSON.stringify(now));
  check((await work(page, 'w_out')).portfolio_override_id === 'pf_b', 'العمل خارج الموطن لم يُمس');
  await undo(page);
  check(JSON.stringify([await work(page, 'w_ini'), await work(page, 'w_origin')].map(w => [w.parent_id ?? null, w.portfolio_override_id ?? null, w.parent_item_id ?? null])) === was && !(await brand(page)).portfolio_id, 'التراجع يعيد الأعمال والبراند');
  /* عمل تركه المستخدم يبقى ولو انتقل أبوه، وما يتبع ولا يحمل البراند يُسمّى */
  await page.evaluate(async () => { const s = window.__manzuma.store; await s.actUpdate('initiatives', 'w_ini', { parent_item_id: 'w_origin', portfolio_override_id: 'pf_a' });
    await s.actCreate('initiatives', { id: 'w_tag', name: 'حملة تعريف', entity_type: 'مبادرة', parent_id: 'k_a', parent_item_id: 'w_origin', brand_id: 'b2', is_active: true, status: 'active' }); });
  await page.waitForTimeout(500);
  await openMove(page, 'pf_b', 'بعض الأعمال'); await page.locator('[data-bj-with]').check();
  check(/حملة تعريف/.test(await page.locator('[data-bj-preview]').innerText()), 'ما يتبع ولا يحمل البراند يُسمّى في المعاينة');
  await page.locator('[data-bj-work="w_ini"]').uncheck();
  if (SHOTS) await page.screenshot({ path: SHOTS + `/16-brand-page-follow-${page.viewportSize().width}.png` });
  await confirmModal(page);
  const mix = [(await at('w_ini'))[2], (await at('w_origin'))[2], (await at('w_tag'))[2]];
  check(JSON.stringify(mix) === JSON.stringify(['pf_a', 'pf_b', 'pf_b']), 'المتروك بقي في محفظته، وأبوه وما يتبعه انتقلا', JSON.stringify(mix));
  await undo(page); check((await at('w_origin'))[2] === 'pf_a' && (await at('w_tag'))[2] === 'pf_a', 'التراجع يعيد الكل');
  await page.evaluate(async () => { const s = window.__manzuma.store; await s.actUpdate('initiatives', 'w_ini', { parent_item_id: null, portfolio_override_id: null }); await s.actRemove('initiatives', 'w_tag'); }); await page.waitForTimeout(500);
  await openMove(page, 'pf_b', 'نضج البراند');
  await confirmModal(page);
  const li = page.locator('[data-stage]');
  check(await li.count() === 2, 'سجل المراحل: مرحلتان');
  const t = await page.locator('[data-stage][data-current="1"] [data-date]').innerText();
  check(/\d{4}/.test(t) && /هـ/.test(t), 'التاريخ ميلادي ثم هجري', t);
  check(/نضج البراند/.test(await page.locator('[data-stage][data-current="1"]').innerText()), 'السبب ظاهر');
  check(await overflow(page) <= 1, 'لا تمرير أفقي');
}

async function je(page) {
  console.log(`${TAG} (e) ربط مجلس بالبراند بالمقاعد والمتطلبات`);
  await page.locator('[data-bj-link]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="council"]').selectOption('council_c');
  await confirmModal(page);
  check((await LS(page)).councils.find(c => c.id === 'council_c')?.brand_id === 'b1', 'brand_id على المجلس');
  const row = page.locator('[data-bj-council="council_c"]');
  check(await row.locator('svg.st-arc').count() === 1, 'قوس المقاعد المصغّر');
  check(/المقاعد 1\/2 · المتطلبات 1\/2/.test(await row.locator('[data-bj-line]').innerText()), 'سطر المقاعد والمتطلبات', await row.locator('[data-bj-line]').innerText());
  await row.locator('[data-bj-unlink]').click(); await page.waitForTimeout(500);
  check(!(await LS(page)).councils.find(c => c.id === 'council_c')?.brand_id, 'فكّ المجلس');
  await undo(page);
  check((await LS(page)).councils.find(c => c.id === 'council_c')?.brand_id === 'b1', 'التراجع يعيد الربط');
  await page.locator('[data-bj-link]').click(); await page.waitForTimeout(300);
  check(/مرتبط بـ«رواد الأعمال»/.test(await page.locator('[data-name="council"] option[value="council_b"]').innerText()), 'المجلس المرتبط ببراند آخر موسوم');
  await page.locator('[data-name="council"]').selectOption('council_b');
  await confirmModal(page); await page.waitForTimeout(200);
  check((await LS(page)).councils.find(c => c.id === 'council_b')?.brand_id === 'b2' && await page.locator('.modal[data-open="true"]').count() === 1, 'يطلب تأكيداً قبل نقل الربط');
  await confirmModal(page);
  check((await LS(page)).councils.find(c => c.id === 'council_b')?.brand_id === 'b1', 'بعد التأكيد يُربط هنا');
  await undo(page);
  check((await LS(page)).councils.find(c => c.id === 'council_b')?.brand_id === 'b2', 'التراجع يعيده لبرانده');
}

async function jf(page) {
  console.log(`${TAG} (f) «بيت الكيان» ومنظور المجالس`);
  await gotoHash(page, '#org?o=org_r&f_o=org_r&tab=brands');
  const g = page.locator('[data-bgroup="joint"]');
  check(await g.count() === 1 && /بناء الأهلية/.test(await g.innerText()) && /مشروع مشترك/.test(await g.innerText()), 'رواد: البراند تحت «مشروع مشترك»');
  await gotoHash(page, '#org?o=org_m&f_o=org_m&tab=brands');
  check(/بناء الأهلية/.test(await page.locator('[data-bgroup="primary"]').innerText()), 'منظومة: تحت «الكيان الأساس»');
  check(await overflow(page) <= 1, 'لا تمرير أفقي');
  await gotoHash(page, '#lenses?lv=council&lb=1&f_o=');
  check(/^#councils\?gv=councils/.test(await page.evaluate(() => location.hash)), 'المنظور القديم ← «كل المجالس»', await page.evaluate(() => location.hash));
  check(/بناء الأهلية/.test(await page.locator('.cc-card[data-cc="council_c"]').innerText().catch(() => '')), 'شارة البراند على المجلس');
  check(await overflow(page) <= 1, 'لا تمرير أفقي');
}

async function jg(page) {
  console.log(`${TAG} (g) بلا مبالغ، والرفض دون اتصال، والقارئ`);
  await gotoHash(page, B);
  check(!/ر\.س|SAR|﷼|ريال/.test(await page.locator('[data-bj]').innerText()), 'بلا مبالغ');
  const before = (await rels(page)).length;
  await page.context().setOffline(true); await page.evaluate(() => window.dispatchEvent(new Event('offline'))); await page.waitForTimeout(300);
  await page.locator('[data-rel="org_r"] [data-rel-del]').click(); await page.waitForTimeout(500);
  check((await rels(page)).length === before, 'دون اتصال: لا تُزال العلاقة');
  await page.locator('[data-bj-move]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="pf"]').selectOption('pf_a'); await page.locator('[data-name="reason"]').fill('رجوع');
  await confirmModal(page);
  check((await brand(page)).portfolio_id === 'pf_b', 'دون اتصال: النقل مرفوض');
  await closeAll(page);
  await page.context().setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online'))); await page.waitForTimeout(500);
  await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'viewer', rows: [], all_councils: true })));
  await reload(page);
  await gotoHash(page, B);
  check(await page.locator('[data-bj-strip]').count() === 1 && await page.locator('[data-stage]').count() === 2, 'القارئ يرى الرحلة');
  check(!(await page.locator('[data-bj-move],[data-rel-add],[data-rel-del],[data-rel-kind],[data-bj-link],[data-bj-unlink],[data-kind-add]').count()), 'بلا أفعال كتابة');
  await page.evaluate(() => localStorage.removeItem('mw-local-access'));
  await reload(page);
}

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(500); }
async function reload(page) { await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(400); }
async function closeAll(page) { for (let i = 0; i < 4; i++) { if (!(await page.locator('.modal[data-open="true"]').count())) return; await page.locator('#modal-cancel').click(); await page.waitForTimeout(250); } }
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
async function confirmModal(page) { await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(700); }
async function undo(page) { await page.locator('.toast-undo .tu-btn').last().click(); await page.waitForTimeout(700); }

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_bj')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* R2: الفحص يمرّن أدوات «التشغيل» (الصفحات في «القيادة» ملخص للقراءة) */
        sessionStorage.setItem('e2e_seeded_bj', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::|ERR_INTERNET_DISCONNECTED/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of [ja, jb, jc, jd, je, jf, jg]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص رحلة البراند (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص رحلة البراند سليم.');
