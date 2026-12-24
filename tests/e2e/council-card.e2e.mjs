/**
 * tests/e2e/council-card.e2e.mjs (Q4 «بطاقة المجلس الموحدة» في #councils?gv=councils)
 *  محتوى البطاقة (الرأس، قوس المقاعد وسطره، المتطلبات وأول ناقص والمتأخر، الاجتماع القادم، الحالة)،
 *  «كل المجالس» بالنوع وملخص المجموعة، وبالكيان في «الكيانات» وصفحة الكيان (cg القديم يُحوَّل)، فلاتر الحالة والبحث في الرابط وبقاؤها بعد التحميل،
 *  «اطلب الإكمال» بمعاينة ومهمة واحدة و«تراجع» (ودون اتصال يُرفض)، «جدولة» الاجتماع و«تراجع»،
 *  الروابط القديمة (cq/cs، #seats، #reqs، #lenses?lv=council)، و«القيادة» بمدخل واحد؛ 1280 و390 بلا تمرير أفقي.
 *   node tests/e2e/council-card.e2e.mjs
 *   لقطات: SHOTS=<مجلد> node tests/e2e/council-card.e2e.mjs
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

const PREFIX = 'اجتماع المجلس: ';
const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true },
    { id: 'org_c', name_ar: 'CMO', kind: 'company', sort_order: 2, is_active: true }],
  councils: [
    { id: 'council_a', name_ar: 'مجلس الأهلية', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'org_m', kind: 'exec' },
    { id: 'council_b', name_ar: 'مجلس الأمناء', icon: '🛡', color: '#085041', sort_order: 20, is_active: true, status: 'active', org_id: 'org_m', kind: 'trustees', seat_count: 2 },
    { id: 'council_c', name_ar: 'مجلس رواد', icon: '🧭', color: '#3C3489', sort_order: 30, is_active: true, status: 'active', org_id: 'org_c', kind: 'exec' }],
  portfolios: [{ id: 'pf_a', key: 'a', name_ar: 'محفظة النمو', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_a' }],
  concepts: [], products: [], initiatives: [],
  projects: [{ id: 'w_a', name: 'مشروع بقرار', portfolio_id: 'pf_a', orbit_decision: 'اعتماد النطاق', is_active: true }],
  entities: [], decisions: [], item_links: [],
  tasks: [{ id: 'mt_a', title: PREFIX + 'مجلس الأهلية', link_level: 'council', link_id: 'council_a', due_date: '2099-03-15', done: false }],
  individuals: [{ id: 'ind_s', name_ar: 'سارة', affiliation: 'external' }, { id: 'ind_k', name_ar: 'خالد', affiliation: 'internal' },
    { id: 'ind_n', name_ar: 'نورة', affiliation: 'external' }],
  council_seats: [
    { id: 's1', council_id: 'council_a', seat_no: 1, individual_id: 'ind_k', status: 'confirmed' },
    { id: 's2', council_id: 'council_a', seat_no: 2, individual_id: 'ind_s', status: 'confirmed' },
    { id: 's3', council_id: 'council_a', seat_no: 3, individual_id: 'ind_n', status: 'confirmed' },
    { id: 's4', council_id: 'council_a', seat_no: 4, individual_id: 'ind_s', status: 'proposed' },
    { id: 'b1', council_id: 'council_b', seat_no: 1, individual_id: 'ind_k', status: 'confirmed' },
    { id: 'b2', council_id: 'council_b', seat_no: 2, individual_id: 'ind_s', status: 'confirmed' },
    { id: 'c1', council_id: 'council_c', seat_no: 1, individual_id: 'ind_n', status: 'invited' }],
  council_reqs: [
    { id: 'ra1', council_id: 'council_a', title: 'الميثاق أو اللائحة', status: 'pending', sort_order: 10 },
    { id: 'ra2', council_id: 'council_a', title: 'تعيين أمين السر', status: 'done', sort_order: 20 },
    { id: 'rb1', council_id: 'council_b', title: 'الميثاق أو اللائحة', status: 'done', sort_order: 10 },
    { id: 'rc1', council_id: 'council_c', title: 'الميثاق أو اللائحة', status: 'doing', due_on: '2020-01-01', sort_order: 10 },
    { id: 'rc2', council_id: 'council_c', title: 'الاجتماع الأول', status: 'pending', sort_order: 20 }],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(600); }
async function reload(page) { await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(600); }
async function closeAll(page) { for (let i = 0; i < 4; i++) { if (!(await page.locator('.modal[data-open="true"]').count())) return; await page.locator('#modal-cancel').click(); await page.waitForTimeout(250); } }
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const hashOf = (page) => page.evaluate(() => decodeURIComponent(location.hash));
const card = (page, id) => page.locator(`.cc-card[data-cc="${id}"]`);
const cardText = (page, id) => card(page, id).innerText().then(t => t.replace(/\s+/g, ' '), () => '');
async function undo(page) { await page.locator('.toast-undo .tu-btn').last().click(); await page.waitForTimeout(800); }
const clearToasts = (page) => page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `q4-${name}.png`), fullPage: true }); };

async function sa(page) {
  console.log(`${TAG} (a) محتوى البطاقة`);
  await gotoHash(page, '#councils?gv=councils&f_o=');
  check(await page.locator('.cc-card').count() === 3, 'بطاقة لكل مجلس', String(await page.locator('.cc-card').count()));
  const a = await cardText(page, 'council_a');
  check(/مجلس الأهلية/.test(a) && /تنفيذي/.test(a) && /منظومة/.test(a), 'الرأس: الاسم والنوع والكيان', short(a, 160));
  check(await card(page, 'council_a').locator('.st-arc .st-dot').count() === 6, 'قوس بستة مقاعد (الافتراضي)');
  check(await card(page, 'council_b').locator('.st-arc .st-dot').count() === 2, 'قوس بعدد المقاعد المضبوط (2)');
  check(/مثبت 3 · مقترح 1 · شاغر 2/.test(a), 'سطر «مثبت 3 · مقترح 1 · شاغر 2»', short(a, 300));
  check(/المتطلبات 1\/2/.test(a) && /الناقص أولاً: الميثاق أو اللائحة/.test(a), 'المتطلبات 1/2 وأول ناقص', short(a, 300));
  check(/الاجتماع القادم/.test(a) && /2099/.test(a) && /1 قرار معلّق/.test(a), 'الاجتماع القادم بتاريخه والقرارات المعلقة', short(a, 400));
  check(await card(page, 'council_a').getAttribute('data-cc-status') === 'needs' && /يحتاج إكمال/.test(a), 'الحالة «يحتاج إكمال»');
  const c = await cardText(page, 'council_c');
  check(await card(page, 'council_c').getAttribute('data-cc-status') === 'late' && /⚠ 1 متأخر/.test(c), 'متطلب متأخر ← «متأخر»', short(c, 300));
  check(/لا اجتماع مجدول/.test(c) && await card(page, 'council_c').locator('[data-cc-schedule]').count() === 1, '«لا اجتماع مجدول» وزر «جدولة»');
  check(await card(page, 'council_b').getAttribute('data-cc-status') === 'complete' && await card(page, 'council_b').locator('[data-cc-request]').count() === 0,
    'المكتمل بلا «اطلب الإكمال»');
  for (const sel of ['[data-meeting]', '[data-cc-open]', '[data-seats]', '[data-reqs]']) check(await card(page, 'council_a').locator(sel).count() >= 1, `فعل ${sel}`);
  check(await overflow(page) <= 1, 'لا تمرير أفقي');
}

async function sb(page) {
  console.log(`${TAG} (b) التجميع بالكيان وبالنوع والملخص`);
  /* بالكيان: كان تجميعاً في هذه الصفحة (cg=org)، وبيته الآن «الكيانات» بترتيبها، وتبويب «المجالس» في صفحة الكيان بملخصه */
  await gotoHash(page, '#councils?f_o=');
  const orgs = await page.$$eval('[data-entity]', xs => xs.map(x => x.dataset.entity));
  check(orgs.join(',') === 'org_m,org_c', 'بالكيان: منظومة ثم CMO', orgs.join(','));
  await gotoHash(page, '#org?o=org_m&f_o=org_m&tab=councils');
  check(await page.locator('.cc-card').count() === 2, 'تبويب «المجالس»: مجلسا الكيان وحدهما', String(await page.locator('.cc-card').count()));
  const sums = await page.locator('[data-cc-gsum]').allInnerTexts();
  check(sums.length === 1 && /2/.test(sums[0]) && /الميثاق أو اللائحة ناقص في 1 من 2/.test(sums[0].replace(/\s+/g, ' ')), 'ملخص الكيان: العدد والأكثر نقصاً', short(sums.join(' | '), 300));
  await shot(page, `org-${TAG.replace(/\D/g, '')}`);
  for (const cg of ['type', 'org']) {
    await gotoHash(page, `#councils?cg=${cg}`);
    check(!/cg=/.test(await hashOf(page)) && (cg === 'org' || /gv=councils/.test(await hashOf(page))), `الرابط القديم cg=${cg} يفتح صفحته بلا cg`, await hashOf(page));
  }
  await gotoHash(page, '#councils?gv=councils&f_o=');
  const groups = await page.$$eval('[data-cc-group]', xs => xs.map(x => x.dataset.ccGroup));
  check(groups.join(',') === 'exec,trustees', 'بالنوع: تنفيذي ثم أمناء', groups.join(','));
  const ex = await page.locator('[data-cc-group="exec"] [data-cc-gsum]').innerText().catch(() => '');
  check(/الميثاق أو اللائحة ناقص في 2 من 2/.test(ex.replace(/\s+/g, ' ')), 'ملخص النوع', short(ex));
  check(await page.locator('[data-eg-org]').count() === 0, 'لا رؤوس كيان في «بالنوع»');
  /* السطر الثاني يضيف ولا يعيد: «مجلس الأمناء» بلا رقاقة «أمناء»، والكيان باقٍ */
  const sub = await card(page, 'council_b').locator('.cc-sub').innerText().catch(() => '');
  check(!/أمناء/.test(sub) && /منظومة/.test(sub), 'السطر الثاني بلا ما قاله الاسم', short(sub));
  await shot(page, `type-${TAG.replace(/\D/g, '')}`);
  await reload(page);
  check(await page.locator('[data-cc-group]').count() === 2, 'التجميع باقٍ بعد التحميل');
  check(await overflow(page) <= 1, 'لا تمرير أفقي');
}

async function sc(page) {
  console.log(`${TAG} (c) فلاتر الحالة والبحث في الرابط`);
  await gotoHash(page, '#councils?f_o=&cs=late');
  check(/fs_cs=late/.test(await hashOf(page)) && !/[?&]cs=/.test(await hashOf(page)), 'cs= القديم ← fs_cs', await hashOf(page));
  check(await page.locator('.cc-card').count() === 1 && await card(page, 'council_c').count() === 1, 'حالة «متأخر» وحدها');
  await reload(page);
  check(await page.locator('.cc-card').count() === 1 && /fs_cs=late/.test(await hashOf(page)), 'الحالة باقية بعد التحميل');
  await gotoHash(page, '#councils?f_o=&cq=' + encodeURIComponent('الأمناء'));
  check(/fq=الأمناء/.test(await hashOf(page)), 'cq= ← fq', await hashOf(page));
  check(await page.locator('.cc-card').count() === 1 && await card(page, 'council_b').count() === 1, 'البحث بالاسم');
  await gotoHash(page, '#councils?gv=councils&f_o=');
  const inp = page.locator('.fp input[data-q]').first();
  await inp.fill('CMO');
  await page.waitForFunction(() => decodeURIComponent(location.hash).includes('fq=CMO'), null, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(500);
  check(await page.locator('.cc-card').count() === 1 && await card(page, 'council_c').count() === 1, 'البحث باسم الكيان');
  await reload(page);
  check(/fq=CMO/.test(await hashOf(page)) && await page.locator('.cc-card').count() === 1, 'البحث باقٍ بعد التحميل');
  await gotoHash(page, '#councils?gv=councils&f_o=');
}

async function sd(page) {
  console.log(`${TAG} (d) «اطلب الإكمال»: معاينة ومهمة واحدة و«تراجع»`);
  await gotoHash(page, '#councils?gv=councils&f_o=');
  const before = ((await LS(page)).tasks || []).length;
  await card(page, 'council_a').locator('[data-cc-request]').click(); await page.waitForTimeout(400);
  const prev = await page.locator('[data-imp="diff"]').innerText().catch(() => '');
  check(/المقاعد \(3\)/.test(prev) && /المتطلبات \(1\)/.test(prev) && /الميثاق أو اللائحة/.test(prev), 'المعاينة: المقاعد والمتطلبات الناقصة', short(prev, 300));
  await page.locator('#modal-cancel').click(); await page.waitForTimeout(300);
  check(((await LS(page)).tasks || []).length === before, 'الإلغاء لا ينشئ شيئاً');
  await card(page, 'council_a').locator('[data-cc-request]').click(); await page.waitForTimeout(400);
  await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(800);
  const made = ((await LS(page)).tasks || []).filter(t => /^أكمل مجلس «مجلس الأهلية»/.test(t.title || '') && !t.deleted_at);
  check(made.length === 1 && made[0].link_id === 'council_a' && /المقعد 4: مقترح/.test(made[0].title) && /الميثاق/.test(made[0].title),
    'مهمة واحدة بالمقاعد والمتطلبات', short(made[0]?.title, 200));
  await undo(page);
  const left = ((await LS(page)).tasks || []).filter(t => /^أكمل مجلس «مجلس الأهلية»/.test(t.title || '') && !t.deleted_at);
  check(left.length === 0, '«تراجع» يحذف المهمة');
  /* دون اتصال: يُرفض */
  await clearToasts(page);
  await page.context().setOffline(true); await page.waitForTimeout(400);
  await card(page, 'council_a').locator('[data-cc-request]').click(); await page.waitForTimeout(500);
  const toasts = await page.$$eval('.toast', xs => xs.map(x => x.textContent).join(' | '));
  check(!(await page.locator('.modal[data-open="true"] [data-imp="diff"]').count()) && /يحتاج الاتصال/.test(toasts), 'دون اتصال: رفض بلا معاينة', short(toasts));
  await closeAll(page);
  await page.context().setOffline(false); await page.waitForTimeout(400);
  await clearToasts(page);
  /* تكرار الطلب بعد تغيّر النواقص (متطلب صار متأخراً): مهمة مفتوحة واحدة يُحدَّث عنوانها */
  const openOf = async () => ((await LS(page)).tasks || []).filter(t => /^أكمل مجلس «مجلس الأهلية»/.test(t.title || '') && !t.deleted_at && !t.done);
  await card(page, 'council_a').locator('[data-cc-request]').click(); await page.waitForTimeout(400);
  await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(800);
  check((await openOf()).length === 1, 'الطلب الأول: مهمة واحدة');
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('manzuma_wb_v4')); d.council_reqs.find(r => r.id === 'ra1').due_on = '2020-01-01'; localStorage.setItem('manzuma_wb_v4', JSON.stringify(d)); });
  await reload(page);
  await gotoHash(page, '#councils?gv=councils&f_o=');
  await card(page, 'council_a').locator('[data-cc-request]').click(); await page.waitForTimeout(900);
  const again = await openOf();
  check(again.length === 1 && /\(متأخر\)/.test(again[0].title), 'الطلب الثاني يحدّث المفتوحة لا ينشئ ثانية', short(again.map(t => t.title).join(' | '), 300));
  await undo(page);
  const back = await openOf();
  check(back.length === 1 && !/\(متأخر\)/.test(back[0].title), '«تراجع» يعيد العنوان السابق');
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('manzuma_wb_v4')); d.council_reqs.find(r => r.id === 'ra1').due_on = null;
    d.tasks = d.tasks.filter(t => !/^أكمل مجلس/.test(t.title || '')); localStorage.setItem('manzuma_wb_v4', JSON.stringify(d)); });
  await reload(page);
  await clearToasts(page);
}

async function se(page) {
  console.log(`${TAG} (e) «جدولة» الاجتماع و«تراجع»`);
  await gotoHash(page, '#councils?gv=councils&f_o=');
  await card(page, 'council_c').locator('[data-cc-schedule]').click(); await page.waitForTimeout(400);
  await page.locator('.modal[data-open="true"] input[type="date"]').fill('2099-06-20');
  await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(900);
  const t = ((await LS(page)).tasks || []).find(x => x.link_id === 'council_c' && (x.title || '').startsWith(PREFIX) && !x.deleted_at);
  check(t && t.due_date === '2099-06-20', 'الموعد مهمة اجتماع على المجلس', JSON.stringify(t || null));
  const c = await cardText(page, 'council_c');
  check(/الاجتماع القادم/.test(c) && /2099/.test(c) && !/لا اجتماع مجدول/.test(c), 'البطاقة تعرض الموعد', short(c, 300));
  await undo(page);
  check(/لا اجتماع مجدول/.test(await cardText(page, 'council_c')), '«تراجع» يعيد «لا اجتماع مجدول»');
  await card(page, 'council_a').locator('[data-meeting]').click(); await page.waitForTimeout(800);
  check(/^#(meeting|orbit)/.test(await hashOf(page)), '«وضع الاجتماع» يفتح الاجتماع', await hashOf(page));
  await closeAll(page);
  await page.keyboard.press('Escape').catch(() => {});
}

async function sf(page) {
  console.log(`${TAG} (f) الروابط القديمة والتنقل`);
  for (const [h, to, sel, n] of [['#seats?f_o=', /^#councils\?.*gv=councils/, '.cc-card [data-cc-seats]', 3], ['#seats?council=council_a', /^#council\?id=council_a.*sec=seats/, '.st-seat', 6],
    ['#reqs?f_o=', /^#councils\?.*cv=reqs/, '[data-lens="org"]', 1], ['#reqs?council=council_a', /^#council\?id=council_a.*sec=reqs/, '[data-gv-sec="reqs"] [data-req]', 2],
    ['#lenses?lv=council&f_o=', /^#councils\?.*gv=councils/, '.cc-card', 3], ['#orbit', /^#orbit/, '#app-root > *', 1]]) {
    await gotoHash(page, h);
    check(to.test(await hashOf(page)) && await page.locator(sel).count() >= n, `${h} ← بيته الجديد بمحتواه`, `${await hashOf(page)} ${await page.locator(sel).count()}`);
  }
  await gotoHash(page, '#councils?gv=councils&f_o=');
  await card(page, 'council_a').locator('[data-seats]').click(); await page.waitForTimeout(600);
  check(/^#council\?id=council_a.*sec=seats/.test(await hashOf(page)), 'قوس البطاقة يفتح مقاعد المجلس', await hashOf(page));
  await gotoHash(page, '#councils?gv=councils&f_o=');
  await card(page, 'council_a').locator('[data-reqs]').click(); await page.waitForTimeout(600);
  check(/^#council\?id=council_a.*sec=reqs/.test(await hashOf(page)), 'شريط المتطلبات يفتح متطلبات المجلس', await hashOf(page));
  /* T2: «المجالس» في «القيادة» بالوجهة والشريط الفرعي نفسيهما في «التشغيل»؛ البطاقة للقراءة */
  await gotoHash(page, '#councils?gv=councils&f_o=');
  const opsSub = await page.$$eval('#section-tabs a.hub-tab[data-tab]', xs => xs.map(x => x.dataset.tab).join(','));
  await page.evaluate(() => localStorage.setItem('wb_nav_mode', 'lead'));
  await reload(page);
  await gotoHash(page, '#councils?gv=councils&f_o=');
  const leadSub = await page.$$eval('#section-tabs a.hub-tab[data-tab]', xs => xs.map(x => x.dataset.tab).join(','));
  check(leadSub === opsSub && leadSub === 'entities,councils,pf,brands,tree', '«القيادة»: الشريط الفرعي نفسه في المجالس', `${leadSub} ≠ ${opsSub}`);
  check(await page.locator('[data-gov-tabs]').count() === 0, 'لا تبويبا «الحوكمة» (اسم واحد: الكيانات)');
  const href = await page.locator('.main-nav .nav-link[data-nav="councils"]').getAttribute('href');
  check(/^#councils/.test(href || ''), 'تبويب «الكيانات» في القمة ← #councils', href);
  /* «كل المجالس» في «القيادة» البطاقة نفسها للقراءة: تفتح المجلس، بلا أفعال تعديل */
  check(await page.locator('[data-cc-request], [data-cc-schedule], [data-add-council]').count() === 0 && await page.locator('.cc-card').count() === 3, '«القيادة»: البطاقات بلا أفعال تعديل');
  await card(page, 'council_a').locator('[data-cc-open]').click(); await page.waitForTimeout(600);
  check(/^#council\?id=council_a/.test(await hashOf(page)), '«افتح المجلس» يفتح صفحته', await hashOf(page));
  await gotoHash(page, '#councils?gv=councils&f_o=');
  check(await overflow(page) <= 1, 'لا تمرير أفقي');
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', deviceScaleFactor: SHOTS ? 2 : 1 });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_cc')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('wb_nav_mode', 'ops');   /* R2: البطاقة الموحّدة بأدواتها في «التشغيل»؛ «القيادة» تُفحص أدناه */
        sessionStorage.setItem('e2e_seeded_cc', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|ERR_INTERNET_DISCONNECTED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of [sa, sb, sc, sd, se, sf]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص بطاقة المجلس (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص بطاقة المجلس الموحدة سليم.');
