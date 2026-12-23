/**
 * tests/e2e/entity-everywhere.e2e.mjs  (S3 «الكيان في كل مكان»)
 * بيانات: كيانان (منظومة، CMO) لكل منهما مجالس تأسيسي/تنفيذي/أمناء ومحافظ تأسيس/نمو/رؤية، ومجلس «Mahr» بلا كيان.
 *  (1) في «منظومة قيمة» كل قائمة مجمّعة بالكيان بترتيبه ثم بالنوع بترتيب ثابت، و«بلا كيان» آخراً مع «انقل إلى كيان…» للمالك:
 *      المحافظ (#board)، الهيكل (#structure)، المجالس، المقاعد، المدار، المصفوفة، لوحة المجلس، المخاطر، المتطلبات، المنظورات، البراندات.
 *  (2) داخل كيان (f_o) لا تجميع بالكيان.
 *  (3) المسار الموحّد على صفحات العمل والمنتج والمفهوم والمحفظة والمجلس والبراند: الكيانات › الكيان › …، و«بلا كيان» لمجلس بلا كيان.
 *  (4) «نمو · منظومة» و«نمو · CMO» حين يتكرر اسم المحفظة في القمة.
 *  (5) 390px: لا تمرير أفقي. ولا أخطاء JavaScript.
 *   node tests/e2e/entity-everywhere.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي؛ DUMP=1 يطبع نص الصفحات)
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

/* ─── البيانات ─────────────────────────────────────────────── */
const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const C = (id, name_ar, so, org_id, kind) => ({ id, name_ar, icon: '🏛', color: '#8B6914', sort_order: so, is_active: true, status: 'active', org_id, kind, seat_count: 2 });
const PF = (id, name_ar, kind, council_id, so) => ({ id, key: id, name_ar, kind, color: '#8B6914', bg_color: '#FBF5E4', sort_order: so, council_id });
const F = {
  /* CMO أولاً في المصفوفة وsort_order يجعل منظومة أولاً: الترتيب من sort_order لا من ترتيب الصفوف */
  orgs: [{ id: 'o2', name_ar: 'CMO', kind: 'company', sort_order: 2, is_active: true }, { id: 'o1', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true },
    { id: 'o9', name_ar: 'كيان محذوف', kind: 'company', sort_order: 0, is_active: true, deleted_at: '2026-01-01T00:00:00Z' }],
  brands: [{ id: 'b1', name: 'ملكة', org_id: 'o1', is_active: true }, { id: 'b2', name: 'الأهلية', org_id: 'o2', is_active: true },
    { id: 'b3', name: 'براند مرتبط', org_id: 'o9', is_active: true }],
  brand_orgs: [{ id: 'bo3', brand_id: 'b3', org_id: 'o1', relation_kind: 'partner', sort_order: 1 }],
  councils: [], portfolios: [], concepts: [], products: [], initiatives: [], projects: [], project_phases: [], risks: [],
  council_seats: [], council_reqs: [], item_links: [], entities: [], tasks: [], decisions: [], individuals: [{ id: 'ind1', name_ar: 'سارة', affiliation: 'internal' }],
  formations: [], formation_members: [], formation_entities: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};
let so = 1;
/* CMO قبل منظومة في الإدخال أيضاً، ونوع المجلس بترتيب معكوس */
for (const o of [{ id: 'o2', n: 'CMO' }, { id: 'o1', n: 'منظومة' }]) {
  for (const [k, l] of [['trustees', 'أمناء'], ['exec', 'تنفيذي'], ['founding', 'تأسيسي']]) F.councils.push(C(`c_${o.id}_${k}`, `المجلس ال${l} لـ${o.n}`, so++, o.id, k));
  const ce = `c_${o.id}_exec`;
  for (const [k, l] of [['vision', 'رؤية'], ['growth', 'نمو'], ['founding', 'تأسيس']]) {
    const id = `pf_${o.id}_${k}`;
    F.portfolios.push(PF(id, l, k, ce, so++));
    F.concepts.push({ id: `k_${id}`, name: `مفهوم ${l} ${o.n}`, entity_type: 'مفهوم', portfolio_id: id, council_id: ce, is_active: true });
    F.products.push({ id: `pr_${id}`, name: `منتج ${l} ${o.n}`, entity_type: 'منتج', parent_id: `k_${id}`, is_active: true, status: 'active', brand_id: o.id === 'o1' ? 'b1' : 'b2' });
    F.projects.push({ id: `w_${id}`, name: `مشروع ${l} ${o.n}`, entity_type: 'مشروع', parent_id: `k_${id}`, parent_item_id: `pr_${id}`, is_active: true, status: 'active', orbit_stage: 'build', orbit_decision: 'اعتماد', plan_lane: k === 'growth' ? 'growth' : 'foundation' });
    F.project_phases.push({ id: `ph27_${id}`, item_id: `w_${id}`, name: 'الإطلاق', start_date: '2027-02-01', end_date: '2027-05-01', status: 'not_started', sort_order: 1 });
    F.project_phases.push({ id: `ph_${id}`, item_id: `w_${id}`, name: 'التنفيذ', start_date: day(-40), end_date: day(-5), status: 'in_progress', sort_order: 0 });
    F.risks.push({ id: `r_${id}`, item_id: `w_${id}`, title: `خطر ${l} ${o.n}`, likelihood: 4, impact: 4, score: 16, status: 'open' });
  }
  for (const k of ['trustees', 'exec', 'founding']) {
    F.council_seats.push({ id: `s_${o.id}_${k}`, council_id: `c_${o.id}_${k}`, seat_no: 1, individual_id: 'ind1', status: 'confirmed' });
    F.council_reqs.push({ id: `rq_${o.id}_${k}`, council_id: `c_${o.id}_${k}`, template_id: null, title: 'الميثاق أو اللائحة', status: 'pending', sort_order: 10 });
  }
}
/* مجلس بلا كيان (أول ترتيب ليثبت أن «بلا كيان» آخراً رغم ذلك) */
F.councils.unshift(C('c_mahr', 'Mahr', 0, null, 'exec'));
F.portfolios.push(PF('pf_mahr', 'نمو', 'growth', 'c_mahr', 0));
F.concepts.push({ id: 'k_mahr', name: 'مفهوم Mahr', entity_type: 'مفهوم', portfolio_id: 'pf_mahr', council_id: 'c_mahr', is_active: true });
F.projects.push({ id: 'w_mahr', name: 'مشروع Mahr', entity_type: 'مشروع', parent_id: 'k_mahr', is_active: true, status: 'active', orbit_stage: 'build', orbit_decision: 'اعتماد', plan_lane: 'growth' });
F.project_phases.push({ id: 'ph27_mahr', item_id: 'w_mahr', name: 'الإطلاق', start_date: '2027-02-01', end_date: '2027-05-01', status: 'not_started', sort_order: 1 });
F.project_phases.push({ id: 'ph_mahr', item_id: 'w_mahr', name: 'التنفيذ', start_date: day(-40), end_date: day(-5), status: 'in_progress', sort_order: 0 });
F.risks.push({ id: 'r_mahr', item_id: 'w_mahr', title: 'خطر Mahr', likelihood: 4, impact: 4, score: 16, status: 'open' });
F.council_seats.push({ id: 's_mahr', council_id: 'c_mahr', seat_no: 1, individual_id: 'ind1', status: 'confirmed' });
F.council_reqs.push({ id: 'rq_mahr', council_id: 'c_mahr', template_id: null, title: 'الميثاق أو اللائحة', status: 'pending', sort_order: 10 });

/* ─── أدوات ────────────────────────────────────────────────── */
const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 240) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
async function gotoHash(page, h) {
  await page.evaluate(x => { location.hash = x; }, h);
  await page.waitForTimeout(700);
}
/* ترتيب مجموعات الكيان وأنواع كل مجموعة كما في الصفحة */
const groupsOf = (page, scope = '#app-root') => page.evaluate((sc) => [...document.querySelectorAll(`${sc} [data-eg-org]`)].filter(el => el.offsetParent || el.getClientRects().length || getComputedStyle(el).display === 'contents')
  .map(el => ({ org: el.dataset.egOrg, kinds: [...el.querySelectorAll('[data-eg-kind]')].map(k => k.dataset.egKind), move: !!el.querySelector('[data-eg-move]'),
    head: el.querySelector('.eg-org-h')?.textContent.trim() || '' })), scope);
const hScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);

/* الصفحات في القمة: [الاسم، الرابط، نوع التجميع، القائمة المتوقعة للأنواع في منظومة] */
const PK = ['founding', 'growth', 'vision'];
const CK = ['founding', 'exec', 'trustees'];
const PAGES = [
  ['المحافظ', '#board', PK],
  ['الهيكل', '#structure?tab=project', PK],
  ['المدار', '#orbit', null],
  ['المصفوفة', '#matrix', null],
  ['لوحة المجلس', '#roadmap?view=board', null, '.cb-lane[data-lane="growth"]'],
  ['المخاطر', '#risks', null],
  ['المتطلبات', '#reqs', CK],
  ['البراندات', '#brands', null]
];

async function sTop(page) {
  console.log(`${TAG} (1) التجميع بالكيان ثم النوع في «منظومة قيمة»`);
  for (const [name, hash, kinds, scope] of PAGES) {
    await gotoHash(page, hash.includes('?') ? hash + '&f_o=' : hash + '?f_o=');
    if (process.env.DUMP) console.log(name, short(await page.locator('#app-root').innerText(), 1500));
    const g = await groupsOf(page, scope ? `#app-root ${scope}` : '#app-root');
    const orgs = g.map(x => x.org);
    if (!check(orgs.length >= 2, `${name}: مجموعات بالكيان`, JSON.stringify(orgs))) continue;
    check(orgs[0] === 'o1' && orgs[1] === 'o2', `${name}: منظومة ثم CMO (بترتيب الكيانات)`, orgs.join('،'));
    if (orgs.includes('_no_org')) {
      check(orgs.at(-1) === '_no_org', `${name}: «بلا كيان» آخراً`, orgs.join('،'));
      check(g.at(-1).move, `${name}: «انقل إلى كيان…» للمالك في «بلا كيان»`);
    }
    if (kinds) check(JSON.stringify(g[0].kinds) === JSON.stringify(kinds), `${name}: الأنواع بالترتيب الثابت`, g[0].kinds.join('،'));
    check(!(await hScroll(page)), `${name}: لا تمرير أفقي`);
  }
}

/* «الكيانات» (بيت المجالس والمقاعد والمنظورات القديمة): صف لكل كيان بترتيبه، والأنواع بترتيب ثابت داخله */
async function sEntities(page) {
  console.log(`${TAG} (1ب) «الكيانات»: صف لكل كيان بأنواعه`);
  for (const h of ['#councils?f_o=', '#entities?f_o=']) {
    await gotoHash(page, h);
    const g = await page.$$eval('[data-entity]', xs => xs.map(x => ({ org: x.dataset.entity, move: !!x.querySelector('[data-eg-move]'), slots: [...x.querySelectorAll('[data-slot]')].map(y => y.dataset.slot), kinds: [...x.querySelectorAll('[data-pkind]')].map(y => y.dataset.pkind) })));
    check(g[0]?.org === 'o1' && g[1]?.org === 'o2', `${h}: منظومة ثم CMO (بترتيب الكيانات)`, g.map(x => x.org).join('،'));
    check(g.length > 2 && g.at(-1).org === '_no_org' && g.at(-1).move, `${h}: «بلا كيان» آخراً ومعه «انقل إلى كيان…» للمالك`, JSON.stringify(g.at(-1)));
    check(CK.every((k, i) => g[0].slots.indexOf(k) >= 0 && (!i || g[0].slots.indexOf(k) > g[0].slots.indexOf(CK[i - 1]))), `${h}: أنواع المجالس بترتيبها`, g[0].slots.join('،'));
    check(JSON.stringify(g[0].kinds.slice(0, 3)) === JSON.stringify(PK), `${h}: أنواع المحافظ بترتيبها`, g[0].kinds.join('،'));
    check(!(await hScroll(page)), `${h}: لا تمرير أفقي`);
  }
}

async function sInside(page) {
  console.log(`${TAG} (2) داخل كيان: لا تجميع بالكيان`);
  for (const [name, hash] of PAGES) {
    await gotoHash(page, hash.includes('?') ? hash + '&f_o=o1' : hash + '?f_o=o1');
    const g = await groupsOf(page);
    check(g.length === 0, `${name}: بلا مجموعات كيان داخل منظومة`, JSON.stringify(g.map(x => x.org)));
  }
  await gotoHash(page, '#board?f_o=');
}

async function sLabels(page) {
  console.log(`${TAG} (4) «نمو · منظومة» في القمة`);
  await gotoHash(page, '#board?f_o=');
  const txt = await page.locator('.bd-rowsbox').innerText().catch(() => '');
  check(/نمو · منظومة/.test(txt) && /نمو · CMO/.test(txt) && /نمو · بلا كيان/.test(txt), 'أسماء «نمو» بكيانها', short(txt));
  await gotoHash(page, '#board?f_o=o1');
  const in1 = await page.locator('.bd-rowsbox').innerText().catch(() => '');
  check(!/(تأسيس|نمو|رؤية) · (منظومة|CMO|بلا كيان)/.test(in1) && /نمو/.test(in1), 'داخل الكيان بلا لاحقة (والزوج «نمو · ‹المجلس›» مسموح)', short(in1));
  await gotoHash(page, '#board?f_o=');
}

const crumbText = (page) => page.locator('[data-crumbs]').first().innerText().then(t => t.replace(/\s+/g, ' ').trim(), () => '');
async function sCrumbs(page) {
  console.log(`${TAG} (3) المسار الموحّد`);
  const cases = [
    ['العمل', '#item?id=w_pf_o1_growth', ['الكيانات', 'منظومة', 'المجلس التنفيذي لـمنظومة', 'نمو', 'مفهوم نمو منظومة', 'منتج نمو منظومة', 'مشروع نمو منظومة']],
    ['المنتج', '#item?id=pr_pf_o2_vision', ['الكيانات', 'CMO', 'المجلس', 'رؤية', 'مفهوم رؤية CMO', 'منتج رؤية CMO']],
    ['المفهوم', '#concept?id=k_pf_o1_founding', ['الكيانات', 'منظومة', 'المجلس', 'تأسيس', 'مفهوم تأسيس منظومة']],
    ['المحفظة', '#portfolio?pf=pf_o2_growth', ['الكيانات', 'CMO', 'المجلس التنفيذي لـCMO', 'نمو']],
    ['غير مصنف', '#portfolio?pf=uncat', ['الكيانات', 'كل المحافظ']],
    ['المجلس', '#seats?council=c_o1_exec', ['الكيانات', 'منظومة', 'المجلس التنفيذي لـمنظومة']],
    ['البراند', '#brands?b=b2', ['الكيانات', 'CMO', 'الأهلية']],
    ['بلا كيان', '#item?id=w_mahr', ['الكيانات', 'بلا كيان', 'نمو', 'مفهوم Mahr', 'مشروع Mahr']]
  ];
  for (const [name, hash, parts] of cases) {
    await gotoHash(page, hash);
    const t = await crumbText(page);
    let at = -1, okOrder = true;
    for (const p of parts) { const i = t.indexOf(p, at + 1); if (i <= at) { okOrder = false; break; } at = i; }
    check(okOrder, `${name}: ${parts.join(' › ')}`, t);
  }
  /* البراند بكيان أساس محذوف يقع تحت كيانه المرتبط الحي لا «بلا كيان» */
  await gotoHash(page, '#brands?f_o=');
  check(/براند مرتبط/.test(await page.locator('[data-eg-org="o1"]').innerText().catch(() => '')), 'البراند ذو الكيان الأساس المحذوف تحت كيانه المرتبط الحي');
  /* الحلقات تضبط المستوى */
  await gotoHash(page, '#item?id=w_pf_o1_growth');
  const hrefs = await page.$$eval('[data-crumbs] a', as => as.map(a => a.getAttribute('href')));
  check(hrefs[0] === '#councils?f_o=' && /f_o=o1/.test(hrefs[1] || ''), 'روابط المسار تضبط المستوى', hrefs.join(' '));
  await gotoHash(page, '#item?id=w_mahr');
  check(await page.locator('[data-crumbs] [data-cr="org"] a').getAttribute('href').catch(() => '') === '#councils?f_o=&at=none', '«بلا كيان» يفتح «الكيانات» حيث قسمه');
  check(!(await hScroll(page)), 'صفحة العمل: لا تمرير أفقي');
  await gotoHash(page, '#board?f_o=');
}

/* ─── التشغيل ──────────────────────────────────────────────── */
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* R2: الفحص يمرّن أدوات «التشغيل» (الصفحات في «القيادة» ملخص للقراءة) */
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, F);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#board`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    const steps = vp.width === 390 ? [sTop, sEntities, sCrumbs] : [sTop, sEntities, sInside, sLabels, sCrumbs];
    for (const s of steps) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    else ok('لا أخطاء JavaScript');
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص «الكيان في كل مكان» (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص «الكيان في كل مكان» سليم.');
