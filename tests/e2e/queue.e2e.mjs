/**
 * tests/e2e/queue.e2e.mjs (L6 «التشغيل»): «الطابور» (#queue) = «يحتاج قرارك» كاملاً بلا حد —
 *  صفوفه = رقم «ينتظر قراري» بالمستوى والصلاحية، والفلاتر (النوع qk، المجلس f_c، البحث qq) في الرابط وتبقى بعد التحميل،
 *  وفعل جماعي بمعاينة ← تطبيق ← «تراجع» واحد يعيد الدفعة، وما لا يُكتب فيه لا يُحدَّد و«للمتابعة» منفصل،
 *  ودون اتصال يُرفض الفعل الجماعي، وأدوات «التشغيل» مجمّعة (متابعة · بناء · صيانة) و«القيادة» كما هي،
 *  وتغيّر المستوى يُسقط f_c/f_pf غير المتسقة؛ 1280 و390 بلا تمرير أفقي.
 *   node tests/e2e/queue.e2e.mjs        (SHOTS=<dir> يحفظ l6-queue-1280.png وl6-queue-390.png وl6-tools-1280.png)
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

/* التواريخ نسبية إلى «اليوم» بتوقيت الرياض فلا يتقادم الفحص */
const TODAY = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const day = (n) => new Date(Date.parse(TODAY + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);

const council = (id, name, org, kind, extra = {}) => ({ id, name_ar: name, icon: '🏛', sort_order: 10, is_active: true, status: 'active', org_id: org, kind, seat_count: 6, ...extra });
const work = (id, name, concept, extra = {}) => ({ id, name, entity_type: 'مشروع', parent_id: concept, is_active: true, status: 'active', ...extra });
const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_c', name_ar: 'CMO', kind: 'company', sort_order: 2, is_active: true }],
  councils: [
    council('c_mf', 'مجلس تأسيس منظومة', 'org_m', 'founding'),
    council('c_me', 'المجلس التنفيذي لمنظومة', 'org_m', 'exec'),
    council('c_mt', 'مجلس أمناء منظومة', 'org_m', 'trustees'),
    council('c_ce', 'المجلس التنفيذي لـCMO', 'org_c', 'exec')],
  portfolios: [
    { id: 'pf_mf', key: 'f', name_ar: 'محفظة التأسيس', sort_order: 1, council_id: 'c_mf', kind: 'founding' },
    { id: 'pf_mg', key: 'g', name_ar: 'محفظة النمو', sort_order: 2, council_id: 'c_me', kind: 'growth' },
    { id: 'pf_mv', key: 'v', name_ar: 'محفظة الرؤية', sort_order: 3, council_id: 'c_mt', kind: 'vision' },
    { id: 'pf_cg', key: 'cg', name_ar: 'محفظة نمو CMO', sort_order: 4, council_id: 'c_ce', kind: 'growth' }],
  concepts: [
    { id: 'k_mf', name: 'مفهوم التأسيس', entity_type: 'مفهوم', portfolio_id: 'pf_mf', council_id: 'c_mf', is_active: true },
    { id: 'k_mg', name: 'مفهوم النمو', entity_type: 'مفهوم', portfolio_id: 'pf_mg', council_id: 'c_me', is_active: true },
    { id: 'k_mv', name: 'مفهوم الرؤية', entity_type: 'مفهوم', portfolio_id: 'pf_mv', council_id: 'c_mt', is_active: true },
    { id: 'k_cg', name: 'مفهوم نمو CMO', entity_type: 'مفهوم', portfolio_id: 'pf_cg', council_id: 'c_ce', is_active: true }],
  products: [{ id: 'w_app', name: 'تطبيق الأعضاء', entity_type: 'منتج', parent_id: 'k_mg', is_active: true, plan_lane: 'growth', plan_state: 'proposed', brand_id: 'br1' }],
  initiatives: [],
  projects: [
    work('w_gov', 'حوكمة التأسيس', 'k_mf'),
    work('w_late', 'منصة البيانات', 'k_mg', { plan_lane: 'growth', plan_state: 'approved' }),
    work('w_ok', 'برنامج الشراكات', 'k_mg'),
    work('w_vis', 'استشراف 2030', 'k_mv'),
    work('w_cmo', 'حملة CMO', 'k_cg'),
    work('w_cmo2', 'هوية CMO', 'k_cg')],
  project_phases: [
    { id: 'ph_late', item_id: 'w_late', name_ar: 'البناء', start_date: day(-60), end_date: day(-12), status: 'in_progress', sort_order: 1 },
    { id: 'ms_late', item_id: 'w_cmo', name_ar: 'إطلاق الحملة', start_date: day(-5), end_date: day(-5), status: 'not_started', is_milestone: true, sort_order: 1 },
    { id: 'ms_soon', item_id: 'w_ok', name_ar: 'توقيع الشراكة', start_date: day(10), end_date: day(10), status: 'not_started', is_milestone: true, sort_order: 1 },
    { id: 'ms_soon2', item_id: 'w_gov', name_ar: 'اعتماد اللائحة', start_date: day(20), end_date: day(20), status: 'not_started', is_milestone: true, sort_order: 1 },
    { id: 'ms_open', item_id: 'w_ok', name_ar: 'معلم بلا نهاية', start_date: day(-3), status: 'not_started', is_milestone: true, sort_order: 3 },
    { id: 'ph_c2', item_id: 'w_cmo2', name_ar: 'التنفيذ', start_date: day(-10), end_date: day(60), status: 'in_progress', sort_order: 1 },
    { id: 'ph_ok', item_id: 'w_ok', name_ar: 'التشغيل', start_date: day(-10), end_date: day(90), status: 'in_progress', sort_order: 2 },
    { id: 'ph_prop', item_id: 'w_app', name_ar: 'التصميم', start_date: '2027-01-10', end_date: '2027-03-30', status: 'not_started', plan_state: 'proposed', sort_order: 1 }],
  brands: [{ id: 'br1', name: 'براند الأعضاء', org_id: 'org_m', is_active: true }],
  entities: [], decisions: [],
  tasks: [
    { id: 't_today', title: 'مراجعة عرض الشراكة', link_level: 'council', link_id: 'c_me', due_date: TODAY, done: false, priority: 3, created_at: TODAY },
    { id: 't_cmo', title: 'مهمة CMO لليوم', link_level: 'council', link_id: 'c_ce', due_date: TODAY, done: false, created_at: TODAY },
    { id: 't_later', title: 'مهمة لاحقة', link_level: 'council', link_id: 'c_me', due_date: day(5), done: false, created_at: TODAY }],
  individuals: [{ id: 'ind_k', name_ar: 'خالد', affiliation: 'internal' }],
  council_seats: [{ id: 's1', council_id: 'c_me', seat_no: 1, individual_id: 'ind_k', status: 'confirmed' }],
  council_reqs: [
    { id: 'r1', council_id: 'c_mf', title: 'الميثاق أو اللائحة', status: 'pending', sort_order: 10 },
    { id: 'r2', council_id: 'c_me', title: 'الميثاق أو اللائحة', status: 'pending', sort_order: 10 },
    { id: 'r3', council_id: 'c_ce', title: 'الميثاق أو اللائحة', status: 'pending', due_on: day(-3), sort_order: 10 },
    { id: 'r4', council_id: 'c_mt', title: 'الميثاق أو اللائحة', status: 'done', sort_order: 10 }],
  annual_plans: [{ id: 'ap_all', year: 2027, purpose: 'منظومة متكاملة تُطلق نموها وتثبّت تأسيسها في 2027' }],
  annual_targets: [
    { id: 'at1', year: 2027, plan_id: 'ap_all', title: 'منتجات في التشغيل', unit: 'منتج', goal: 6, q1: 3, state: 'approved', sort_order: 1 },
    { id: 'at2', year: 2027, plan_id: 'ap_all', title: 'مجالس مكتملة', unit: 'مجلس', goal: 4, q1: 1, state: 'approved', sort_order: 2 },
    { id: 'at3', year: 2027, plan_id: 'ap_all', title: 'شراكات موقعة', unit: 'شراكة', goal: 10, q1: 7, state: 'proposed', sort_order: 3, item_id: 'w_ok' },
    { id: 'at4', year: 2027, plan_id: 'ap_all', title: 'رضا الأعضاء', unit: '%', goal: 85, q1: 62, state: 'approved', sort_order: 4 },
    { id: 'at5', year: 2027, plan_id: 'ap_all', title: 'إيراد متكرر', unit: 'عقد', goal: 12, q1: 2, state: 'proposed', sort_order: 5 },
    { id: 'at6', year: 2027, plan_id: 'ap_all', title: 'براندات مطلقة', unit: 'براند', goal: 3, state: 'proposed', sort_order: 6 },
    { id: 'at7', year: 2027, plan_id: 'ap_all', title: 'مؤشر الأثر', unit: 'نقطة', goal: null, state: 'tbd', sort_order: 7 }],
  mi_meetings: [{ id: 'mi1', title: 'اجتماع مجلس النمو', state: 'new', started_at: TODAY + 'T09:00:00Z', decisions: [], actions: [], participants: [], applied: {} },
    { id: 'mi2', title: 'اجتماع قديم', state: 'imported', started_at: day(-9) + 'T09:00:00Z', decisions: [], actions: [], participants: [], applied: {} }],
  /* L5: خطر أحمر بلا معالجة على عملين «على المسار» ← «معرّض للخطر» (أحدهما في CMO) */
  risks: [{ id: 'rk1', item_id: 'w_late', title: 'تأخر المورد', likelihood: 4, impact: 4, score: 16, status: 'open' },
    { id: 'rk2', item_id: 'w_ok', title: 'انسحاب شريك', likelihood: 4, impact: 4, score: 16, status: 'open' },
    { id: 'rk3', item_id: 'w_cmo2', title: 'تأخر الموافقة', likelihood: 5, impact: 4, score: 20, status: 'open' }],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const hash = (page) => page.evaluate(() => decodeURIComponent(location.hash));
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(700); }
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const setAccess = (page, acc) => page.evaluate(a => { if (a) localStorage.setItem('mw-local-access', JSON.stringify(a)); else localStorage.removeItem('mw-local-access'); }, acc);
async function reload(page) { await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(700); }
async function queue(page, h = '#queue?f_o=') { await gotoHash(page, h); await page.waitForSelector('[data-queue]', { timeout: 8000 }).catch(() => {}); }
const needN = async (page, h = '#home?f_o=') => { await gotoHash(page, h); await page.waitForSelector('[data-ck-stat="need"]', { timeout: 6000 }).catch(() => {}); return Number(await page.locator('[data-ck-stat="need"]').getAttribute('data-n')); };
const rowTypes = (page) => page.$$eval('[data-queue-row]', xs => xs.map(x => x.dataset.queueType));
const tasksOf = (page) => page.evaluate(() => (JSON.parse(localStorage.getItem('manzuma_wb_v4') || '{}').tasks || []).filter(t => !t.deleted_at));
async function setMode(page, mode) { await page.evaluate(m => localStorage.setItem('wb_nav_mode', m), mode); await reload(page); }

async function qa(page) {
  console.log(`${TAG} (a) صفوف الطابور = «ينتظر قراري»، ورابط «الطابور ←»`);
  for (const [h, qh] of [['#home?f_o=', '#queue?f_o='], ['#home?f_o=org_c', '#queue?f_o=org_c'], ['#home?f_o=org_m', '#queue?f_o=org_m']]) {
    const n = await needN(page, h);
    const link = await page.locator('[data-ck-queue]').getAttribute('href').catch(() => '');
    /* R3: الرابط يحمل سياق «نظرة» (الفترة الفعلية) فيعدّ الطابور بها؛ والمستوى كما هو */
    check(link.replace(/&per=[^&]*/, '') === qh, `رابط «الطابور ←» بالمستوى (${qh})`, link);
    await queue(page, link);
    const rows = await page.locator('[data-queue-row]').count();
    const head = Number(await page.locator('[data-queue-count]').innerText().catch(() => '-1'));
    check(rows === n && head === n && n > 0, `${qh}: ${rows} صفاً = «ينتظر قراري» ${n}`, `head=${head}`);
  }
  await needN(page);
  await page.locator('[data-ck-queue]').click(); await page.waitForSelector('[data-queue]', { timeout: 6000 }).catch(() => {});
  check(/^#today\?dk=queue/.test(await hash(page)) && await page.locator('[data-queue]').count() === 1, 'النقر على «الطابور ←» يفتح الطابور (T2: قسم المكتب في الوضعين)', await hash(page));
  check(await page.locator('[data-ck-stat="need"]').count() === 0, 'الطابور صفحة مستقلة');
  const acts = await page.$$eval('[data-queue-row] [data-q-act]', xs => xs.map(a => a.getAttribute('href')));
  check(acts.length && acts.every(Boolean), 'لكل صف زر فعله المباشر');
  check(await page.locator('[data-q-ctx]').count() > 0, 'السياق: الكيان › المجلس');
  check(await page.locator('[data-q-when]').count() > 0, 'الموعد بالتاريخين (dates.js)', await page.locator('[data-q-when]').first().innerText().catch(() => ''));
  check(!/(ر\.س|ريال|SAR|﷼)/.test(await page.locator('[data-queue]').innerText()), 'بلا مبالغ');
  check(await overflow(page) <= 1, 'بلا تمرير أفقي', await overflow(page));
}

async function qb(page) {
  console.log(`${TAG} (b) الفلاتر في الرابط وتبقى بعد إعادة التحميل`);
  await queue(page, '#queue?f_o=&qk=reqs');
  let t = await rowTypes(page);
  check(t.length && t.every(x => x === 'reqs'), 'النوع: المتطلبات وحدها', t.join(','));
  await reload(page);
  t = await rowTypes(page);
  check(/qk=reqs/.test(await hash(page)) && t.length && t.every(x => x === 'reqs'), 'النوع باقٍ بعد التحميل', await hash(page));
  check(await page.locator('[data-queue-filtered]').count() === 1, 'شارة «من … بالفلتر»');
  await queue(page, '#queue?f_o=org_m&f_c=c_me');
  await reload(page);
  const cs = await page.$$eval('[data-queue-row] [data-q-ctx]', xs => xs.map(x => x.textContent));
  check(/f_c=c_me/.test(await hash(page)) && cs.length && cs.every(c => /المجلس التنفيذي لمنظومة|مجالس|مجلسان/.test(c)), 'المجلس f_c باقٍ ويصفّي', short(cs.join(' | ')));
  await queue(page, '#queue?f_o=&qq=' + encodeURIComponent('الميثاق'));
  await reload(page);
  t = await rowTypes(page);
  check(t.length >= 1 && t.every(x => x === 'reqs'), 'البحث qq باقٍ ويصفّي', t.join(','));
  /* من الواجهة: البحث يكتب qq في الرابط */
  await queue(page, '#queue?f_o=');
  const box = page.locator('.fb-host input[type="search"]').first();
  if (await box.count()) {
    await box.fill('مهمة'); await page.waitForTimeout(900);
    check(/qq=مهمة/.test(await hash(page)), 'البحث من الشريط يُكتب في الرابط', await hash(page));
  } else fail('لا حقل بحث في شريط الفلاتر');
  await queue(page, '#queue?f_o=');
}

async function qc(page) {
  console.log(`${TAG} (c) فعل جماعي: معاينة ← تطبيق ← «تراجع» يعيد الدفعة`);
  /* T2: الأفعال الجماعية في «التشغيل»؛ «القيادة» تقرأ الطابور بلا تحديد (تُفحص في qf) */
  await setMode(page, 'ops');
  await queue(page, '#queue?f_o=');
  const selTypes = await page.$$eval('[data-queue-selectable]', xs => xs.map(x => x.dataset.queueType));
  check(!selTypes.includes('late') && !selTypes.includes('milestone_late') && !selTypes.includes('approval'), 'المتأخر والمعلم والاعتماد غير قابلة للتحديد', selTypes.join(','));
  check(selTypes.includes('seats') && selTypes.includes('reqs') && selTypes.includes('task'), 'المقاعد والمتطلبات والمهام قابلة للتحديد', selTypes.join(','));
  const before = await tasksOf(page);
  for (const k of ['seats', 'reqs', 'task']) await page.locator(`[data-queue-selectable][data-queue-type="${k}"] [data-q-sel]`).first().check();
  check(/3 محددة/.test(await page.locator('[data-bulk-count]').innerText()), 'العدد 3 محددة');
  await page.locator('#q-bulk-apply').click();
  await page.waitForSelector('#modal-confirm', { timeout: 4000 }).catch(() => {});
  const pv = await page.locator('[data-imp="diff"]').innerText().catch(() => '');
  check(/سيُنشأ \d+ مهام/.test(pv) && /سيُنجز: مهمة واحدة/.test(pv), 'المعاينة: «سيُنشأ … مهام» و«سيُنجز: مهمة واحدة»', short(pv, 300));
  await page.locator('#modal-confirm').click(); await page.waitForTimeout(1000);
  const after = await tasksOf(page);
  const made = after.length - before.length;
  const doneNow = after.filter(t => t.done).length - before.filter(t => t.done).length;
  check(made >= 2 && doneNow === 1, `طُبّق: أُنشئت ${made} مهام وأُنجزت مهمة`, `made=${made} done=${doneNow}`);
  const reqLinked = await page.evaluate(() => (JSON.parse(localStorage.getItem('manzuma_wb_v4')).council_reqs || []).filter(r => r.task_id).length);
  check(reqLinked >= 1, 'المتطلب صار مسنداً بمهمة', reqLinked);
  const undo = page.locator('.toast-undo .tu-btn').last();
  check(await undo.count() === 1, '«تراجع» واحد للدفعة');
  await undo.click(); await page.waitForTimeout(1200);
  const back = await tasksOf(page);
  const reqAfter = await page.evaluate(() => (JSON.parse(localStorage.getItem('manzuma_wb_v4')).council_reqs || []).filter(r => r.task_id).length);
  check(back.length === before.length && back.filter(t => t.done).length === before.filter(t => t.done).length && reqAfter === 0,
    '«تراجع» أعاد الدفعة كلها (المهام والإنجاز والمتطلبات)', `${back.length}/${before.length} req=${reqAfter}`);
  await queue(page, '#queue?f_o=');
  check(await overflow(page) <= 1, 'بلا تمرير أفقي بعد الفعل', await overflow(page));
}

async function qd(page) {
  console.log(`${TAG} (d) ما لا يُكتب فيه لا يُحدَّد`);
  await setAccess(page, { role: 'editor', rows: [{ council_id: 'c_ce', role: 'editor' }, { council_id: 'c_me', role: 'viewer' }] });
  await reload(page);
  const n = await needN(page);
  await queue(page, '#queue?f_o=');
  check(await page.locator('[data-queue-row]').count() === n, 'المحرر: صفوف الطابور = «ينتظر قراري»', n);
  check(await page.locator('[data-queue-follow]').count() === 1, 'قسم «للمتابعة» منفصل قابل للطي');
  check(await page.locator('[data-queue-follow] [data-q-sel]').count() === 0, '«للمتابعة» بلا مربعات تحديد');
  const bad = await page.$$eval('[data-queue-row]:not([data-queue-selectable]) [data-q-sel]', xs => xs.length);
  check(bad === 0, 'غير القابل للتحديد بلا مربع');
  await setAccess(page, { role: 'viewer', rows: [], all_councils: true });
  await reload(page);
  await queue(page, '#queue?f_o=');
  const vt = await page.$$eval('[data-queue-selectable]', xs => xs.map(x => x.dataset.queueType));
  check(vt.every(t => t === 'task'), 'المشاهد: مهامه وحدها قابلة للتحديد', vt.join(','));
  const fl = await page.$$eval('[data-queue-follow-row]', xs => xs.map(x => x.dataset.queueType));
  check(fl.includes('reqs') || fl.includes('seats') || fl.includes('late'), 'المشاهد: البقية «للمتابعة»', fl.join(','));
  await setAccess(page, null); await reload(page);
}

async function qe(page, ctx) {
  console.log(`${TAG} (e) دون اتصال: الفعل الجماعي يُرفض برسالة`);
  await queue(page, '#queue?f_o=');
  const before = await tasksOf(page);
  await ctx.setOffline(true); await page.waitForTimeout(400);
  await page.locator('[data-queue-selectable][data-queue-type="task"] [data-q-sel]').first().check();
  await page.locator('#q-bulk-apply').click(); await page.waitForTimeout(600);
  const toastTx = await page.locator('.toast').allInnerTexts().then(x => x.join(' | '));
  check(/تحتاج اتصالاً/.test(toastTx), 'رسالة واضحة: يحتاج اتصالاً', short(toastTx));
  check(await page.locator('#modal-confirm').isVisible().catch(() => false) === false, 'بلا معاينة ولا تطبيق');
  check((await tasksOf(page)).filter(t => t.done).length === before.filter(t => t.done).length, 'لم يتغير شيء');
  await ctx.setOffline(false); await page.waitForTimeout(400);
  await reload(page);
}

async function qf(page) {
  console.log(`${TAG} (f) أدوات «التشغيل» مجمّعة، و«القيادة» كما هي`);
  await setMode(page, 'ops');
  await queue(page, '#queue?f_o=');
  const btn = page.locator('#btn-tools');
  check(await btn.isVisible(), 'قائمة ⚙ ظاهرة في التشغيل');
  await btn.click(); await page.waitForTimeout(300);
  const heads = await page.$$eval('#optools-pop [data-optools-group]', xs => xs.map(x => x.textContent.trim()));
  check(heads.join(',') === 'متابعة,بناء,صيانة', 'ثلاث مجموعات: متابعة · بناء · صيانة', heads.join(','));
  const keys = await page.$$eval('#optools-pop [data-optool]', xs => xs.map(x => x.dataset.optool));
  /* T5: «خريطة العلاقات» وضع في «الخريطة»، و«الوسوم» قسم في «إعداد الهيكل» (build) */
  for (const k of ['today', 'tasks', 'queue', 'matrix', 'orbit', 'risks', 'structure', 'build', 'map', 'gantt', 'workshops', 'admin', 'snapshots', 'plan2027', 'mi'])
    if (!keys.includes(k)) fail(`بند «${k}» غائب من الأدوات`);
  for (const k of ['relations', 'tags']) if (keys.includes(k)) fail(`بند «${k}» مكرر في الأدوات (صار داخل بيته)`);
  check(await page.locator('#optools-pop [data-optool="queue"][aria-current="page"]').count() === 1, 'البند الحالي مُبرز');
  check(await overflow(page) <= 1, 'القائمة بلا تمرير أفقي', await overflow(page));
  await page.locator('#optools-pop [data-optool="structure"]').click(); await page.waitForTimeout(700);
  check(/^#structure/.test(await hash(page)), 'البند ينقل إلى صفحته', await hash(page));
  check(await page.locator('#tools-pop').isHidden(), 'القائمة تُغلق بعد التنقل');
  await gotoHash(page, '#today');
  /* R5: «اليوم» في «التشغيل» مكتب بأقسامه؛ «الطابور» قسم فيه (#today?dk=queue) لا رابط في شريط فرعي */
  const strip = await page.$$eval('.desk-tabs a[data-dk]', xs => xs.map(a => a.getAttribute('href') || ''));
  check(strip.some(h => h.startsWith('#today?dk=queue')), '«الطابور» في أقسام «اليوم» بالتشغيل', strip.join(','));
  await setMode(page, 'lead');
  await gotoHash(page, '#home?f_o=');
  check(await page.$$eval('#tools-pop [data-optool]', xs => xs.length && xs.every(x => ['structure', 'build', 'map', 'orbit', 'matrix'].includes(x.dataset.optool))), 'القيادة: «الأدوات» صفحات قراءة وحدها');
  const tabs = await page.$$eval('.main-nav .nav-link', xs => xs.filter(x => !x.hidden).map(x => x.dataset.nav));
  check(tabs.join(',') === 'today,overview,councils,resources,plan', 'T2: القيادة بالتبويبات نفسها («اليوم» أولاً)', tabs.join(','));
  await queue(page, '#queue?f_o=');
  check(await page.locator('#ops-banner').count() === 0 && /^#today\?dk=queue/.test(await hash(page)), 'الطابور في القيادة قسم المكتب نفسه بلا شريط «صفحة تشغيل»', await hash(page));
  check(await page.locator('[data-queue-row]').count() > 0, 'القيادة: صفوف الطابور تُقرأ');
  check(await page.$$eval('[data-q-sel], [data-q-close-all]', xs => xs.filter(x => x.offsetParent !== null).length) === 0, 'القيادة: بلا تحديد ولا «أغلق الكل» (قراءة)');
}

async function qg(page) {
  console.log(`${TAG} (g) تغيّر المستوى يُسقط f_c/f_pf غير المتسقة`);
  await setMode(page, 'ops');
  for (const h of ['#board?f_o=org_m&f_c=c_me', '#board?f_o=org_m&f_pf=pf_mg']) {
    await gotoHash(page, h);
    const d = page.locator('#level-bar .lv-drop[data-from="top"]');
    if (await d.isVisible()) { await d.click(); }
    else { await page.locator('#level-bar [data-lv-more]').click(); }
    await page.waitForSelector('.lv-menu .lv-mi', { timeout: 3000 }).catch(() => {});
    await page.locator('.lv-menu .lv-mi', { hasText: 'CMO' }).first().click(); await page.waitForTimeout(800);
    const hh = await hash(page);
    /* R6: f_c على «كل المحافظ» صار وسم xc؛ وسم مجلس منظومة يسقط أيضاً عند الانتقال إلى CMO */
    check(/f_o=org_c/.test(hh) && !/(f_c|xc)=c_me/.test(hh) && !/f_pf=pf_mg/.test(hh), `${h} ← CMO: يسقط فلتر منظومة`, hh);
  }
  /* إيجابي: المجلس المتسق يبقى (منظومة ← براند الأعضاء، وc_me من نطاقه) */
  await gotoHash(page, '#board?f_o=org_m&f_c=c_me');
  const bd = page.locator('#level-bar .lv-drop[data-from="org"]');
  if (await bd.isVisible()) await bd.click(); else await page.locator('#level-bar [data-lv-more]').click();
  await page.waitForSelector('.lv-menu .lv-mi', { timeout: 3000 }).catch(() => {});
  await page.locator('.lv-menu .lv-mi', { hasText: 'براند الأعضاء' }).first().click(); await page.waitForTimeout(800);
  const kh = await hash(page);
  check(/f_b=br1/.test(kh) && /xc=c_me/.test(kh), 'منظومة ← براند الأعضاء: المجلس المتسق c_me يبقى (وسم xc، R6)', kh);
  await setMode(page, 'lead');
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_l6')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('wb_nav_mode', 'lead');
        sessionStorage.setItem('e2e_seeded_l6', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|ERR_INTERNET_DISCONNECTED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of [qa, qb, qc, qd, qe, qf, qg]) {
      try { await s(page, ctx); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    if (process.env.SHOTS) {
      await setMode(page, 'ops');
      await queue(page, '#queue?f_o=');
      await page.locator('[data-queue-selectable] [data-q-sel]').first().check().catch(() => {});
      await page.waitForTimeout(300);
      await page.screenshot({ path: join(process.env.SHOTS, `l6-queue-${vp.width}.png`), fullPage: vp.width < 600 });
      if (vp.width > 600) {
        await page.locator('#btn-tools').click(); await page.waitForTimeout(300);
        await page.screenshot({ path: join(process.env.SHOTS, 'l6-tools-1280.png') });
        await page.keyboard.press('Escape');
      }
      await setMode(page, 'lead');
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الطابور (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الطابور سليم.');
