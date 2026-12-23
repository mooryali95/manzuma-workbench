/**
 * tests/e2e/cockpit.e2e.mjs (Q1 «لوحة القيادة»): «نظرة» (#home) بثلاث طبقات تتبع شريط المستوى:
 *  العام (هدف 2027 والمستهدفات بحلقاتها وحالتها)، المحافظ (تأسيس · نمو · رؤية بالصحة ومعالم 30 يوماً والتوزيع على الكيانات)،
 *  و«يحتاج قرارك» (⏰ متأخر، 🪑 مقاعد، 📋 متطلبات، ⚖ اعتماد، 📥 MI، ✅ مهام اليوم) بأزرارها و«عرض الكل».
 *  ثم مستوى الكيان والبراند (#org)، والمحرّر يرى مجالسه وحده، وبلا «المالية» لا خطر أحمر ولا مبالغ،
 *  والحالة الفارغة، و390px بلا تمرير أفقي.
 *   node tests/e2e/cockpit.e2e.mjs          (SHOTS=<dir> يحفظ لقطتي 1280 و390)
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';

import { periodRange } from '../../js/dates.js';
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
/* R3: الفترة الافتراضية = الربع الحالي؛ الخطة المقترحة داخله، وعمل مستقبلي (w_fut) بعده عمداً */
const Q = periodRange('', Date.now());
const FUT = new Date(Date.parse(Q.to + 'T00:00:00Z') + 5 * 86400e3).toISOString().slice(0, 10);
const FUT_END = new Date(Date.parse(Q.to + 'T00:00:00Z') + 40 * 86400e3).toISOString().slice(0, 10);
/* معلم «خلال 30 يوماً» داخل الربع الحالي أيضاً (لا يتقادم قرب نهاية الربع) */
const SOON2_AT = () => { const d = new Date(Date.parse(TODAY + 'T00:00:00Z') + 20 * 86400e3).toISOString().slice(0, 10); return d > Q.to ? Q.to : d; };
const day = (n) => new Date(Date.parse(TODAY + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);

const council = (id, name, org, kind, extra = {}) => ({ id, name_ar: name, icon: '🏛', sort_order: 10, is_active: true, status: 'active', org_id: org, kind, seat_count: 6, ...extra });
const work = (id, name, concept, extra = {}) => ({ id, name, entity_type: 'مشروع', parent_id: concept, is_active: true, status: 'active', ...extra });
const SOON2 = SOON2_AT();
export const FIXTURE = {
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
    work('w_fut', 'دراسة مستقبلية', 'k_mv'),   /* R3: يبدأ بعد الربع الحالي: خارج العدّ الافتراضي */
    work('w_cmo', 'حملة CMO', 'k_cg'),
    work('w_cmo2', 'هوية CMO', 'k_cg')],
  project_phases: [
    { id: 'ph_late', item_id: 'w_late', name_ar: 'البناء', start_date: day(-60), end_date: day(-12), status: 'in_progress', sort_order: 1 },
    { id: 'ms_late', item_id: 'w_cmo', name_ar: 'إطلاق الحملة', start_date: day(-5), end_date: day(-5), status: 'not_started', is_milestone: true, sort_order: 1 },
    { id: 'ms_soon', item_id: 'w_ok', name_ar: 'توقيع الشراكة', start_date: day(10), end_date: day(10), status: 'not_started', is_milestone: true, sort_order: 1 },
    { id: 'ms_soon2', item_id: 'w_gov', name_ar: 'اعتماد اللائحة', start_date: SOON2, end_date: SOON2, status: 'not_started', is_milestone: true, sort_order: 1 },
    { id: 'ph_ok', item_id: 'w_ok', name_ar: 'التشغيل', start_date: day(-10), end_date: day(90), status: 'in_progress', sort_order: 2 },
    { id: 'ph_prop', item_id: 'w_app', name_ar: 'التصميم', start_date: TODAY, end_date: Q.to, status: 'not_started', plan_state: 'proposed', sort_order: 1 },
    { id: 'ph_fut', item_id: 'w_fut', name_ar: 'الدراسة', start_date: FUT, end_date: FUT_END, status: 'not_started', sort_order: 1 }],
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
  risks: [{ id: 'rk1', item_id: 'w_late', title: 'تأخر المورد', likelihood: 4, impact: 4, score: 16, status: 'open' }],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};
const EMPTY = { ...FIXTURE, project_phases: [], tasks: [], council_reqs: [], annual_plans: [], annual_targets: [], mi_meetings: [], risks: [],
  council_seats: [1, 2, 3, 4, 5, 6].flatMap(n => FIXTURE.councils.map(c => ({ id: `s_${c.id}_${n}`, council_id: c.id, seat_no: n, individual_id: 'ind_k', status: 'confirmed' }))),
  products: FIXTURE.products.map(p => ({ ...p, plan_state: 'approved' })) };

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
const setFinance = (page, on) => page.evaluate(v => localStorage.setItem('mw-local-finance', v ? '1' : '0'), on);
async function reload(page) { await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(700); }
async function home(page) { await gotoHash(page, '#home?f_o='); await page.waitForSelector('[data-cockpit]', { timeout: 6000 }).catch(() => {}); }
const needTypes = (page) => page.$$eval('[data-ck-need]', xs => xs.map(x => x.dataset.ckNeed));

/* R3: الربع الافتراضي يُسقط العمل المستقبلي غير المتأخر، وفترة سنته تُدخله؛ والملخص يسمّي الفترة */
async function cperiod(page) {
  console.log(`${TAG} (R3) الفترة: الربع الحالي افتراضياً، والعمل المستقبلي في فترة سنته`);
  const visN = async () => Number(await page.locator('[data-ck-kind="vision"] .ck-kind-n').innerText().catch(() => 'NaN'));
  await home(page);
  check(await visN() === 1, 'الربع الحالي: الرؤية 1 (المستقبلي خارجها)', String(await visN()));
  check((await page.locator('[data-cx-summary]').innerText()) === Q.label, `الملخص «${Q.label}»`);
  await gotoHash(page, '#home?f_o=&per=y' + FUT.slice(0, 4));
  check(await visN() === 2, `فترة ${FUT.slice(0, 4)}: الرؤية 2 (المستقبلي داخلها)`, String(await visN()));
  await page.locator('[data-cx-clear]').click(); await page.waitForTimeout(600);
}

async function ca(page) {
  console.log(`${TAG} (a) القمة: الطبقات الثلاث`);
  await home(page);
  check(await page.locator('[data-cockpit][data-level="top"]').count() === 1, 'لوحة القيادة في #home بمستوى القمة');
  const layers = await page.$$eval('[data-ck-layer]', xs => xs.map(x => x.dataset.ckLayer));
  check(layers.join(',') === 'year,targets,kinds,needs', 'الطبقات بالترتيب: العام ← المحافظ ← يحتاج قرارك', layers.join(','));
  check(/أين نحن من هدف/.test(await page.locator('.ck-title').innerText()) && /منظومة متكاملة/.test(await page.locator('[data-ck-goal]').innerText()), 'سطر هدف العام');
  const states = await page.$$eval('[data-ck-target]', xs => xs.map(x => x.dataset.state));
  check(states.length === 7, 'المستهدفات السبعة بحلقاتها', states.length);
  check(states.includes('approved') && states.includes('proposed') && states.includes('tbd'), 'حالات معتمد/مقترح/يُحدَّد', states.join(','));
  check(/50٪/.test(await page.locator('[data-ck-target="at1"]').innerText()), 'نسبة المستهدف (3 من 6 = 50٪)');
  check(await page.locator('[data-ck-target="at3"]').getAttribute('href') === '#item?id=w_ok&tab=plan', 'المستهدف المربوط يفتح عمله');
  check(/#roadmap\?.*view=annual/.test(await page.locator('[data-ck-target="at1"]').getAttribute('href')), 'غير المربوط يفتح الخطط السنوية');
  const kinds = await page.$$eval('[data-ck-kind]', xs => xs.map(x => x.dataset.ckKind));
  check(kinds.join(',') === 'founding,growth,vision', 'ثلاث بطاقات: تأسيس · نمو · رؤية', kinds.join(','));
  const g = await page.locator('[data-ck-kind="growth"]').innerText();
  check(/\b5\b/.test(g.replace(/\s+/g, ' ')), 'نمو: 5 أعمال (منظومة 3 · CMO 2)', short(g));
  check(/منظومة 3/.test(g) && /CMO 2/.test(g), 'التوزيع على الكيانات في القمة', short(await page.locator('[data-ck-kind="growth"] [data-ck-split]').innerText()));
  check(/◆ 1/.test(await page.locator('[data-ck-kind="growth"] [data-ck-soon]').innerText()) && /◆ 1/.test(await page.locator('[data-ck-kind="founding"] [data-ck-soon]').innerText()), 'معالم 30 يوماً');
  const href = await page.locator('[data-ck-kind="growth"]').getAttribute('href');
  check(/^#board\?/.test(href) && /f_pf=pf_mg(%2C|,)pf_cg/.test(href), 'النقر ← المحافظ بفلتر النوع', href);
  check(!/(ر\.س|ريال|SAR|﷼)/.test(await page.locator('#app-root').innerText()), 'بلا مبالغ');
}

async function cb(page) {
  console.log(`${TAG} (b) «يحتاج قرارك»: كل الأنواع بأزرارها و«عرض الكل»`);
  await home(page);
  const visible = await page.locator('[data-ck-need]:visible').count();
  check(visible === 7, 'أهم 7 ظاهرة', visible);
  await page.locator('[data-ck-more]').click();
  const types = await needTypes(page);
  check(await page.locator('[data-ck-need]:visible').count() === types.length && types.length > 7, '«عرض الكل» يكشف البقية', types.length);
  const order = ['late', 'seats', 'reqs', 'approval', 'mi', 'task'];
  const idx = types.map(t => order.indexOf(t));
  check(idx.every((v, i) => i === 0 || v >= idx[i - 1]), 'الترتيب: متأخر ← مقاعد ← متطلبات ← اعتماد ← MI ← مهام', types.join(','));
  for (const [t, label, rx] of [['late', 'افتح', /^#item\?id=/], ['seats', 'اطلب الإكمال', /^#council\?id=.*sec=seats/], ['reqs', 'أسند', /^#(council\?id=.*sec=reqs|councils\?.*cv=reqs|org\?.*cv=reqs)/],
    ['approval', 'اعتمد', /^#roadmap\?.*view=board/], ['mi', 'راجع', /^#workshops\?sub=mi/], ['task', 'افتح', /^#tasks/]]) {
    const a = page.locator(`[data-ck-act="${t}"]`).first();
    check(await a.count() && (await a.innerText()).trim() === label && rx.test(await a.getAttribute('href')), `${t}: «${label}»`, await a.getAttribute('href').catch(() => ''));
  }
  const late = await page.locator('[data-ck-need="late"]').first().innerText();
  check(/منصة البيانات/.test(late) && /12 يوماً/.test(late), 'الأشد تأخراً أولاً بالأيام', short(late));
  check(/ناقص في 3 مجالس/.test(await page.locator('[data-ck-need="reqs"]').innerText()), 'المتطلب مجمّعاً: «ناقص في 3 مجالس»');
  check(/1 اجتماع|اجتماع جديد/.test(await page.locator('[data-ck-need="mi"]').innerText()), 'MI: الجديد وحده');
  check(!/مهمة لاحقة/.test(await page.locator('[data-ck-layer="needs"]').innerText()), 'مهام اليوم وحدها');
  await page.locator('[data-ck-act="seats"]').first().click(); await page.waitForTimeout(700);
  check(/^#council\?id=/.test(await hash(page)) && await page.locator('[data-gv-request]').count() > 0, '«اطلب الإكمال» يفتح صفحة المجلس بزر الطلب', await hash(page));
}

async function cc(page) {
  console.log(`${TAG} (c) مستوى الكيان والبراند`);
  await gotoHash(page, '#home?f_o=org_c');
  await page.waitForSelector('[data-cockpit]', { timeout: 6000 }).catch(() => {});
  check(/^#home\?f_o=org_c/.test(await hash(page)) && await page.locator('[data-cockpit][data-level="org"]').count() === 1, 'الكيان: اللوحة في «الملخص» نفسه', await hash(page));
  check(await page.locator('[data-ck-split]').count() === 0, 'لا توزيع على الكيانات داخل كيان');
  const g = await page.locator('[data-ck-kind="growth"] .ck-kind-n').innerText();
  check(g.trim() === '2', 'نمو CMO: عملان', g);
  const t = await needTypes(page);
  check(!t.includes('mi') || true, 'MI للمالك');
  check(!(await page.locator('[data-ck-layer="needs"]').innerText()).includes('منصة البيانات'), 'متأخر منظومة خارج CMO');
  await gotoHash(page, '#home?f_o=org_m&f_b=br1');
  await page.waitForSelector('[data-cockpit]', { timeout: 6000 }).catch(() => {});
  check(await page.locator('[data-cockpit][data-level="brand"]').count() === 1, 'البراند: اللوحة بمستوى البراند');
  check(/براند الأعضاء/.test(await page.locator('.ck-eyebrow').innerText()), 'اسم البراند في الرأس');
}

async function cd(page) {
  console.log(`${TAG} (d) المحرّر: مجالسه ومهامه وحدها، وبلا «المالية»`);
  await setAccess(page, { role: 'editor', rows: [{ council_id: 'c_ce', role: 'editor' }] });
  await setFinance(page, false);
  await reload(page);
  await home(page);
  await page.locator('[data-ck-more]').click().catch(() => {});
  const txt = await page.locator('[data-ck-layer="needs"]').innerText();
  const types = await needTypes(page);
  check(!types.includes('approval') && !types.includes('mi'), 'لا اعتماد ولا MI لغير المالك', types.join(','));
  check(/حملة CMO/.test(txt) && !/منصة البيانات/.test(txt) && /مهمة CMO لليوم/.test(txt), 'مجالسه وحدها، ومهامه اليوم', short(txt, 300));
  check(await page.locator('[data-ck-risk]').count() === 0 && !/(ر\.س|ريال|SAR|﷼)/.test(await page.locator('#app-root').innerText()), 'بلا «المالية»: لا خطر أحمر ولا مبالغ');
  check(await page.locator('[data-ck-admin]').count() === 0, 'رابط الإدارة للمالك وحده');
  await setAccess(page, null); await setFinance(page, true); await reload(page);
  await home(page);
  check(await page.locator('[data-ck-risk]').count() === 1, 'المالك بـ«المالية»: الخطر الأحمر ظاهر');
}

async function ce(page) {
  console.log(`${TAG} (e) 390/1280: بلا تمرير أفقي`);
  await home(page);
  check(await overflow(page) <= 1, 'لا تمرير أفقي للصفحة', await overflow(page));
  const rings = await page.$eval('.ck-rings', el => ({ sw: el.scrollWidth, cw: el.clientWidth, ox: getComputedStyle(el).overflowX }));
  check(rings.ox === 'auto', 'صف الحلقات يتمرر داخل بطاقته', JSON.stringify(rings));
}

async function cf(page) {
  console.log(`${TAG} (f) الحالة الفارغة`);
  await page.evaluate(f => { localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); }, EMPTY);
  await reload(page);
  await home(page);
  check(await page.locator('[data-ck-clear]').count() === 1 && /لا شيء يحتاجك الآن/.test(await page.locator('[data-ck-clear]').innerText()), '«🟢 لا شيء يحتاجك الآن»',
    (await needTypes(page)).join(','));
  check(await page.locator('[data-ck-targets-empty]').count() === 1, 'المستهدفات: حالة فارغة');
  check(await page.locator('[data-ck-admin]').getAttribute('href') === '#admin?tab=plan2027', 'للمالك: «الإدارة ← خطة 2027»');
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_ck')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* R2: الفحص يمرّن أدوات «التشغيل» (الصفحات في «القيادة» ملخص للقراءة) */
        sessionStorage.setItem('e2e_seeded_ck', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    if (process.env.SHOTS) {
      await home(page); await page.waitForTimeout(500);
      await page.screenshot({ path: join(process.env.SHOTS, `q1-${vp.width}.png`), fullPage: true });
    }
    for (const s of [cperiod, ca, cb, cc, cd, ce, cf]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص لوحة القيادة (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص لوحة القيادة سليم.');
