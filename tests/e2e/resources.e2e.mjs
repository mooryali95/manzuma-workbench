/**
 * tests/e2e/resources.e2e.mjs (U2 «الموارد»): التبويبان، فلاتر الرابط وبقاؤها، «＋ مورد» خارجي، تغيير الانتماء بسبب وسجله وتراجعه،
 *  أدوار الجهة والممثل، «أين يعمل»، دمج المكرر بمعاينة وتراجع، النطاق، وسطر السجل عند التثبيت في مقعد؛ 1280 و390.
 *   node tests/e2e/resources.e2e.mjs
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
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }],
  councils: [
    { id: 'council_a', name_ar: 'مجلس الأهلية', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'org_m' },
    { id: 'council_b', name_ar: 'مجلس الأمناء', icon: '🏛', color: '#8B6914', sort_order: 20, is_active: true, status: 'active', org_id: 'org_m' }],
  portfolios: [{ id: 'pf_a', key: 'a', name_ar: 'محفظة النمو', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_a' }],
  concepts: [], products: [], initiatives: [], projects: [], tasks: [], decisions: [], item_links: [],
  individuals: [
    { id: 'ind_k', name_ar: 'خالد', affiliation: 'internal', sector: 'خاص' },
    { id: 'ind_s', name_ar: 'سارة', affiliation: 'external', sector: 'غير ربحي' },
    { id: 'ind_s2', name_ar: 'ساره', affiliation: 'external' },
    { id: 'ind_n', name_ar: 'نورة', affiliation: 'external' }],
  entities: [
    { id: 'ent_g', name_ar: 'مؤسسة الإنماء', affiliation: 'external', roles: ['donor'], sector: 'غير ربحي' },
    { id: 'ent_m', name_ar: 'وزارة الموارد', affiliation: 'internal', roles: ['government'] }],
  formations: [{ id: 'f1', name_ar: 'فريق التمويل', council_id: 'council_b', sort_order: 1 }],
  formation_members: [{ formation_id: 'f1', individual_id: 'ind_s2', sort_order: 1 }],
  formation_entities: [{ formation_id: 'f1', entity_id: 'ent_g', sort_order: 1 }],
  council_seats: [
    { id: 's1', council_id: 'council_a', seat_no: 1, individual_id: 'ind_k', status: 'confirmed', title: 'رئيس المجلس' },
    { id: 's2', council_id: 'council_a', seat_no: 2, individual_id: 'ind_s2', status: 'proposed' }],
  affiliation_log: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
/* T4: ما دون الفعل الأول في صف المقعد والمتطلب داخل «⋯» */
async function act(loc) {
  const more = loc.locator('xpath=ancestor::details[contains(@class,"gv-more")][1]');
  if (await more.count() && !await more.evaluate(d => d.open)) await more.locator('summary').click();
  await loc.click();
}
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(500); }
async function reload(page) { await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(400); }
async function closeAll(page) { for (let i = 0; i < 4; i++) { if (!(await page.locator('.modal[data-open="true"]').count())) return; await page.locator('#modal-cancel').click(); await page.waitForTimeout(250); } }
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
async function confirmModal(page) { await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(600); }
async function undo(page) { await page.locator('.toast-undo .tu-btn').last().click(); await page.waitForTimeout(700); }


const cards = (page) => page.locator('.rs-card').evaluateAll(els => els.map(e => e.innerText.replace(/\s+/g, ' ')));
const hash = (page) => page.evaluate(() => location.hash);

async function ra(page) {
  console.log(`${TAG} (a) التبويبان والفلاتر في الرابط`);
  await gotoHash(page, '#resources');
  let c = await cards(page);
  check(c.length === 4, 'أربعة أفراد', String(c.length));
  check(await page.locator('.rs-tab[aria-selected="true"][data-rt="ind"]').count() === 1, 'تبويب «الأفراد» نشط');
  const k = c.find(x => /خالد/.test(x)) || '';
  check(/داخلي/.test(k) && /مقعد واحد/.test(k), 'خالد داخلي ويعمل في مقعد', short(k));
  await page.locator('select[data-f="ra"]').selectOption('external'); await page.waitForTimeout(400);
  check(/ra=external/.test(await hash(page)), 'فلتر الانتماء في الرابط');
  check((await cards(page)).length === 3, 'ثلاثة خارجيون');
  await page.locator('input[data-f="rq"]').fill('ساره'); await page.waitForTimeout(600);
  check(/rq=/.test(await hash(page)), 'البحث في الرابط');
  check((await cards(page)).length === 2, 'البحث يطابق «سارة» و«ساره» بالتطبيع');
  await reload(page);
  check((await cards(page)).length === 2 && await page.locator('input[data-f="rq"]').inputValue() === 'ساره', 'الفلاتر باقية بعد إعادة التحميل');
  await page.locator('.rs-tab[data-rt="ent"]').click(); await page.waitForTimeout(500);
  check(/rt=ent/.test(await hash(page)) && !/rq=/.test(await hash(page)), 'تبويب «الجهات» في الرابط والفلاتر تُصفّر');
  check((await cards(page)).length === 2, 'جهتان');
  await page.locator('select[data-f="rr"]').selectOption('donor'); await page.waitForTimeout(400);
  check(/rr=donor/.test(await hash(page)) && (await cards(page)).length === 1, 'فلتر الدور');
  check(await overflow(page) <= 1, 'لا تمرير أفقي');
}

async function rb(page) {
  console.log(`${TAG} (b) «＋ مورد» بانتماء يُختار`);
  await gotoHash(page, '#resources?rt=ind');
  await page.locator('[data-add]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="name_ar"]').fill('ليلى');
  await confirmModal(page);
  check(await page.locator('.field-invalid [data-name="affiliation"]').count() === 1, 'الانتماء يُختار ولا يُفترض');
  await page.locator('[data-name="affiliation"]').selectOption('external');
  await confirmModal(page);
  const p = ((await LS(page)).individuals || []).find(x => x.name_ar === 'ليلى');
  check(p && p.affiliation === 'external', 'فرد جديد خارجي', JSON.stringify(p));
  check((await cards(page)).some(x => /ليلى/.test(x) && /خارجي/.test(x)), 'بطاقته بشارة «خارجي»');
}

async function rc(page) {
  console.log(`${TAG} (c) تغيير الانتماء بسبب، والسجل، والتراجع`);
  await gotoHash(page, '#resources?rt=ind&rid=ind_n&tab=data');
  check(await page.locator('.psn-hero').count() === 1, 'صفحة المورد');
  await page.locator('[data-aff-change]').click(); await page.waitForTimeout(300);
  await confirmModal(page);
  check(await page.locator('.modal[data-open="true"]').count() > 0, 'السبب إلزامي');
  await page.locator('[data-name="reason"]').fill('انضمت إلى الفريق');
  await confirmModal(page);
  check(/داخلي/.test(await page.locator('[data-badge]').innerText()), 'الشارة «داخلي»');
  const h = await page.locator('[data-hist] li').allInnerTexts();
  check(h.length === 1 && /انضمت إلى الفريق/.test(h[0]) && /داخلي/.test(h[0]), 'سطر في سجل الانتماء بالسبب', short(h.join('|')));
  const st = await LS(page);
  check(st.affiliation_log.length === 1 && st.individuals.find(x => x.id === 'ind_n').affiliation === 'internal', 'محفوظ في البيانات');
  await undo(page);
  const st2 = await LS(page);
  check(st2.affiliation_log.length === 0 && st2.individuals.find(x => x.id === 'ind_n').affiliation === 'external', 'التراجع يعيد «خارجي» ويحذف السطر');
  check(/خارجي/.test(await page.locator('[data-badge]').innerText()) && await page.locator('[data-hist] li').count() === 0, 'الصفحة تعكس التراجع');
}

async function rd(page) {
  console.log(`${TAG} (d) أدوار الجهة والممثل`);
  await gotoHash(page, '#resources?rt=ent&rid=ent_g');
  await page.locator('[data-role-t="partner"]').click(); await page.waitForTimeout(500);
  check(await page.locator('[data-role-t="partner"]').getAttribute('aria-pressed') === 'true', 'دور «شريك» مفعّل');
  check(JSON.stringify((await LS(page)).entities.find(e => e.id === 'ent_g').roles) === '["donor","partner"]', 'الأدوار محفوظة');
  await page.locator('[data-role-t="donor"]').click(); await page.waitForTimeout(500);
  check(JSON.stringify((await LS(page)).entities.find(e => e.id === 'ent_g').roles) === '["partner"]', 'إلغاء «مانح»');
  check(/فريق التمويل/.test(await page.locator('[data-where-sec]').innerText()), 'أين يعمل: التشكيل');
  await gotoHash(page, '#resources?rt=ind&rid=ind_k&tab=data');
  await page.locator('.psn-hero [data-person-edit]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="entity_id"]').selectOption('ent_g');
  await confirmModal(page);
  check((await LS(page)).individuals.find(x => x.id === 'ind_k').entity_id === 'ent_g', 'خالد يمثل الجهة');
  await gotoHash(page, '#resources?rt=ent&rid=ent_g');
  check(/خالد/.test(await page.locator('.rs-sec').nth(1).innerText()), 'خالد في ممثلي الجهة');
}

async function re(page) {
  console.log(`${TAG} (e) «أين يعمل» بالمقعد، ودمج المكرر بمعاينة وتراجع`);
  await gotoHash(page, '#resources?rt=ind&rid=ind_s2');
  const w = await page.locator('[data-card="seats"]').innerText();
  check(/مجلس الأهلية/.test(w) && /مقترح/.test(w), 'أين يعمل: مقعد في مجلس الأهلية', short(w));
  check(await page.locator('[data-dup]').count() === 1, 'تنبيه الاسم المشابه');
  await gotoHash(page, '#resources?rt=ind&rid=ind_s2&tab=data');
  await page.locator('[data-merge]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="into"]').selectOption('ind_s');
  await confirmModal(page);
  const msg = await page.locator('.modal[data-open="true"]').innerText().catch(() => '');
  check(/معاينة الدمج/.test(msg) && /1 مقعد/.test(msg) && /1 تشكيل/.test(msg), 'المعاينة تذكر ما سينقل', short(msg));
  await confirmModal(page);
  let st = await LS(page);
  check(st.council_seats.find(s => s.id === 's2').individual_id === 'ind_s', 'المقعد انتقل إلى «سارة»');
  check(st.formation_members.some(m => m.individual_id === 'ind_s') && !st.formation_members.some(m => m.individual_id === 'ind_s2'), 'التشكيل انتقل');
  check(!!st.individuals.find(x => x.id === 'ind_s2').deleted_at, '«ساره» إلى المحذوفات');
  check(/rid=ind_s/.test(await hash(page)), 'الصفحة على المورد الباقي');
  await undo(page);
  st = await LS(page);
  check(st.council_seats.find(s => s.id === 's2').individual_id === 'ind_s2' && !st.individuals.find(x => x.id === 'ind_s2').deleted_at
    && st.formation_members.some(m => m.individual_id === 'ind_s2') && !st.formation_members.some(m => m.individual_id === 'ind_s'), 'التراجع يعيد كل شيء');
  await closeAll(page);
}

async function rf(page) {
  console.log(`${TAG} (f) النطاق`);
  await gotoHash(page, '#resources?rt=ind&f_c=council_a');
  check(await page.locator('[data-scope-note]').count() === 1, 'ملاحظة «ضمن النطاق»');
  const c = await cards(page);
  check(c.length === 2 && c.some(x => /خالد/.test(x)) && c.some(x => /ساره/.test(x)), 'من يعمل في مجلس الأهلية فقط', short(c.join('|')));
  await gotoHash(page, '#resources?rt=ent&f_c=council_b');
  const e = await cards(page);
  check(e.length === 1 && /الإنماء/.test(e[0]), 'الجهة في تشكيل مجلس الأمناء', short(e.join('|')));
  await gotoHash(page, '#resources?rt=ind&f_c=');
  check(await page.locator('[data-scope-note]').count() === 0 && (await cards(page)).length >= 5, '«الكل» يعرض الجميع');
}

async function rg(page) {
  console.log(`${TAG} (g) التثبيت: سطر واحد لكيان المجلس، والانتماء العام كما هو`);
  await gotoHash(page, '#seats?council=council_a');
  await act(page.locator('.st-seat[data-seat="2"] [data-to="confirmed"]')); await page.waitForTimeout(700);
  const st = await LS(page);
  check(st.council_seats.find(s => s.id === 's2').status === 'confirmed' && !st.affiliation_log.some(r => r.subject_id === 'ind_s2' && !r.org_id), 'لا سطر للانتماء العام');
  check(st.affiliation_log.filter(r => r.subject_id === 'ind_s2' && r.org_id === 'org_m' && r.to_aff === 'internal').length === 1 && st.individuals.find(x => x.id === 'ind_s2').affiliation === 'external', 'وسطر واحد في كيان المجلس');
  await undo(page);
  check(!(await LS(page)).resource_orgs.some(r => r.individual_id === 'ind_s2' && !r.deleted_at) && (await LS(page)).individuals.find(x => x.id === 'ind_s2').affiliation === 'external', 'التراجع يعيد انتماء الكيان كما كان');
  check(await overflow(page) <= 1, 'لا تمرير أفقي');
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_rs')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('wb_nav_mode', 'ops');   /* T2: أفعال التعديل في «التشغيل»؛ «القيادة» تقرأ صفحاته بلا أفعال */
        sessionStorage.setItem('e2e_seeded_rs', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of [ra, rb, rc, rd, re, rf, rg]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الموارد (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الموارد سليم.');
