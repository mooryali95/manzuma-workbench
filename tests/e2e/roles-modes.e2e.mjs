/**
 * tests/e2e/roles-modes.e2e.mjs (L3 «الصلاحيات في الوضعين»): مصفوفة 5 أدوار × وضعين (القيادة/التشغيل).
 * المبدأ: الصلاحية أولاً ثم الوضع؛ والوضع ليس صلاحية. لكل خانة:
 *  التبويبات الظاهرة (= navForMode بالصلاحية نفسها)، عدد «متأخر» في لوحة القيادة = مؤشر «متأخر» في #board للنطاق نفسه،
 *  لا أزرار فعل لغير المحرر، «للمتابعة» للمشاهد، «يحتاج قرارك» = القابل للفعل وحده، بلا مبالغ بلا «المالية»،
 *  ولا بيانات محافظ بلا صلاحية «المحافظ». ثم مرور 390px لدور واحد.
 *   node tests/e2e/roles-modes.e2e.mjs
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
import { navForMode } from '../../js/nav-model.js';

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

const TODAY = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const day = (n) => new Date(Date.parse(TODAY + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
const council = (id, name, org, kind) => ({ id, name_ar: name, icon: '🏛', sort_order: 10, is_active: true, status: 'active', org_id: org, kind, seat_count: 2 });
const work = (id, name, concept) => ({ id, name, entity_type: 'مشروع', parent_id: concept, is_active: true, status: 'active' });
const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_c', name_ar: 'CMO', kind: 'company', sort_order: 2, is_active: true }],
  councils: [council('c_me', 'المجلس التنفيذي لمنظومة', 'org_m', 'exec'), council('c_ce', 'المجلس التنفيذي لـCMO', 'org_c', 'exec')],
  portfolios: [{ id: 'pf_mg', key: 'g', name_ar: 'محفظة النمو', sort_order: 1, council_id: 'c_me', kind: 'growth' },
    { id: 'pf_cg', key: 'cg', name_ar: 'محفظة نمو CMO', sort_order: 2, council_id: 'c_ce', kind: 'growth' }],
  concepts: [{ id: 'k_mg', name: 'مفهوم النمو', entity_type: 'مفهوم', portfolio_id: 'pf_mg', council_id: 'c_me', is_active: true },
    { id: 'k_cg', name: 'مفهوم نمو CMO', entity_type: 'مفهوم', portfolio_id: 'pf_cg', council_id: 'c_ce', is_active: true }],
  products: [], initiatives: [],
  projects: [work('w_late', 'منصة البيانات', 'k_mg'), work('w_ok', 'برنامج الشراكات', 'k_mg'), work('w_cmo', 'حملة CMO', 'k_cg'), work('w_cmo2', 'هوية CMO', 'k_cg')],
  project_phases: [
    { id: 'ph_late', item_id: 'w_late', name_ar: 'البناء', start_date: day(-60), end_date: day(-12), status: 'in_progress', sort_order: 1 },
    { id: 'ph_cmo', item_id: 'w_cmo', name_ar: 'الإطلاق', start_date: day(-40), end_date: day(-8), status: 'in_progress', sort_order: 1 },
    { id: 'ph_ok', item_id: 'w_ok', name_ar: 'التشغيل', start_date: day(-10), end_date: day(90), status: 'in_progress', sort_order: 1 },
    { id: 'ph_ok2', item_id: 'w_cmo2', name_ar: 'التصميم', start_date: day(-10), end_date: day(60), status: 'in_progress', sort_order: 1 }],
  brands: [], entities: [], decisions: [], tasks: [], annual_plans: [], annual_targets: [], mi_meetings: [],
  individuals: [{ id: 'ind_k', name_ar: 'خالد', affiliation: 'internal' }],
  council_seats: [{ id: 's1', council_id: 'c_me', seat_no: 1, individual_id: 'ind_k', status: 'confirmed' }],
  council_reqs: [{ id: 'r1', council_id: 'c_me', title: 'الميثاق أو اللائحة', status: 'pending', sort_order: 10 },
    { id: 'r2', council_id: 'c_ce', title: 'الميثاق أو اللائحة', status: 'pending', sort_order: 10 }],
  risks: [{ id: 'rk1', item_id: 'w_late', title: 'تأخر المورد', likelihood: 4, impact: 4, score: 16, status: 'open' }],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};

/* الأدوار الخمسة: access = mw-local-access (null = مالك)، fin = mw-local-finance، pf = يرى «المحافظ» */
const ROLES = [
  { key: 'owner', acc: null, fin: true, pf: true, writer: 'all' },
  { key: 'editor', acc: { role: 'editor', rows: [{ council_id: 'c_ce', role: 'editor' }, { council_id: 'c_me', role: 'viewer' }] }, fin: true, pf: true, writer: 'c_ce' },
  { key: 'proposer', acc: { role: 'contributor', all_councils: true, rows: [], views: ['tree', 'workbench'] }, fin: true, pf: false, writer: 'none' },
  { key: 'viewer', acc: { role: 'viewer', all_councils: true, rows: [] }, fin: true, pf: true, writer: 'none' },
  { key: 'nofin', acc: { role: 'editor', all_councils: true, rows: [] }, fin: false, pf: true, writer: 'all' }
];
const MONEY = /(ر\.س|ريال|SAR|﷼)/;

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(700); }
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const shownTabs = (page) => page.$$eval('.main-nav .nav-link[data-nav]', xs => xs.filter(x => !x.hidden && x.offsetParent !== null).map(x => x.dataset.nav).join(','));
const navTabs = (page) => page.$$eval('.main-nav .nav-link[data-nav]', xs => xs.filter(x => !x.hidden).map(x => x.dataset.nav).join(','));

async function seed(page, role, mode) {
  await page.evaluate(({ acc, fin, mode }) => {
    if (acc) localStorage.setItem('mw-local-access', JSON.stringify(acc)); else localStorage.removeItem('mw-local-access');
    localStorage.setItem('mw-local-finance', fin ? '1' : '0');
    localStorage.setItem('wb_nav_mode', mode);
  }, { acc: role.acc, fin: role.fin, mode });
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForTimeout(600);
}
/* الصلاحية كما يبنيها التطبيق من mw-local-access (guardAuth): null بلا views */
const accessOf = (role) => role.acc && Array.isArray(role.acc.views)
  ? { canSee: k => role.acc.views.includes(k), canWrite: ['owner', 'editor'].includes(role.acc.role), canPropose: false, restricted: true, isOwner: false } : null;

async function home(page) {
  await gotoHash(page, '#home?f_o=');
  await page.waitForSelector('[data-cockpit]', { timeout: 8000 });
}

async function cell(page, role, mode) {
  TAG = `[${role.key}·${mode}]`;
  console.log(TAG);
  await seed(page, role, mode);
  await home(page);
  /* التبويبات: الصلاحية أولاً ثم الوضع */
  const want = navForMode(mode, accessOf(role), 'home').tabs.map(t => t.key).join(',');
  check(await navTabs(page) === want, 'التبويبات الظاهرة = الصلاحية ثم الوضع', `${await navTabs(page)} ≠ ${want}`);

  /* R2: «القيادة» ملخص تنفيذي: «يحتاج قرارك» سبعة على الأكثر والفعل الوحيد «اعتمد»، بلا «للمتابعة» (الطابور والتشغيل لهما)؛
     فطبقة الأدوار (فعل/متابعة) تُفحص في «التشغيل» حيث القمرة كاملة، وفي «القيادة» يُفحص أن لا فعل لغير المحرر وأن العدد صادق */
  let acts = [], follows = [];
  if (mode === 'lead') {
    const rows = await page.$$eval('[data-exec-need]', xs => xs.map(x => ({ t: x.dataset.ckNeed, act: !!x.querySelector('[data-ck-act]') })));
    const count = await page.locator('[data-ck-count]').count() ? Number((await page.locator('[data-ck-count]').innerText()).trim()) : 0;
    check(rows.length <= 7 && count >= rows.length, 'القيادة: «يحتاج قرارك» ≤ 7 والعدد الكامل ظاهر', `${rows.length} / ${count}`);
    check(rows.every(r => !r.act || r.t === 'approval'), 'القيادة: الفعل الوحيد «اعتمد»', rows.map(r => r.t).join(','));
    if (role.writer === 'none') check(await page.locator('[data-ck-act]').count() === 0, 'غير المحرر: لا أزرار فعل');
    acts = rows;
  } else {
    acts = await page.$$eval('.ck-need:not(.follow)', xs => xs.map(x => ({ t: x.dataset.ckNeed, act: !!x.querySelector('[data-ck-act]'), title: x.querySelector('.ck-need-title')?.textContent || '' })));
    follows = await page.$$eval('[data-ck-follow]', xs => xs.map(x => ({ t: x.dataset.ckNeed, act: !!x.querySelector('[data-ck-act]'), title: x.querySelector('.ck-need-title')?.textContent || '' })));
    check(follows.every(f => !f.act), '«للمتابعة» بلا زر فعل');
    const count = await page.locator('[data-ck-count]').count() ? Number((await page.locator('[data-ck-count]').innerText()).trim()) : 0;
    check(count === acts.length, '«يحتاج قرارك» = القابل للفعل وحده', `${count} ≠ ${acts.length}`);
    const fc = await page.locator('[data-ck-follow-count]').count() ? Number((await page.locator('[data-ck-follow-count]').innerText()).trim()) : 0;
    check(fc === follows.length, 'عدد «للمتابعة» = صفوفها', `${fc} ≠ ${follows.length}`);

    if (role.writer === 'none') {
      check(await page.locator('[data-ck-act]').count() === 0, 'غير المحرر: لا أزرار فعل', acts.map(a => a.t).join(','));
      check(follows.length > 0 && await page.locator('[data-ck-follow-group]').count() === 1, '«للمتابعة» ظاهرة', follows.map(f => f.t).join(','));
    } else if (role.writer === 'c_ce') {
      check(acts.some(a => a.title === 'حملة CMO') && !acts.some(a => a.title === 'منصة البيانات'), 'المحرر: فعل في مجلسه وحده', short(acts.map(a => a.title).join('|')));
      check(follows.some(f => f.title === 'منصة البيانات' && f.t === 'late'), 'المرئي غير المكتوب «للمتابعة» لا مخفي', short(follows.map(f => f.title).join('|')));
    } else {
      check(follows.length === 0 && acts.some(a => a.t === 'late' && a.act), 'الكاتب: كل شيء بزر فعل، ولا «للمتابعة»', short(follows.map(f => f.title).join('|')));
    }
  }

  const homeText = await page.locator('#app-root').innerText();
  if (!role.fin) {
    check(!MONEY.test(homeText) && await page.locator('[data-ck-risk]').count() === 0, 'بلا «المالية»: لا مبالغ ولا خطر أحمر في نظرة');
  }

  if (role.pf) {
    const ckLate = Number(await page.locator('[data-ck-late]').getAttribute('data-ck-late'));
    const rows = [...acts, ...follows].filter(n => n.t === 'late').length;
    if (mode === 'ops') check(ckLate === rows, '«متأخر» في اللوحة = صفوف «متأخر» (فعل + متابعة)', `${ckLate} ≠ ${rows}`);
    else check(ckLate === Number(await page.locator('[data-exec-num="late"]').getAttribute('data-n')), 'القيادة: «متأخر» الكبير = عدّ المحافظ');
    await gotoHash(page, '#board?f_o=');
    await page.waitForSelector('.bd-kpi.late b', { timeout: 8000 });
    const bd = Number((await page.locator('.bd-kpi.late b').innerText()).trim());
    check(bd === ckLate && ckLate > 0, '«متأخر» في نظرة = مؤشر #board للنطاق نفسه', `نظرة ${ckLate} · المحافظ ${bd}`);
    if (!role.fin) check(!MONEY.test(await page.locator('#app-root').innerText()), 'بلا «المالية»: لا مبالغ في #board');
  } else {
    check(await page.locator('[data-ck-layer="kinds"]').count() === 0 && await page.locator('[data-ck-kind]').count() === 0, 'بلا «المحافظ»: لا بطاقات محافظ');
    check(![...acts, ...follows].some(n => n.t === 'late' || n.t === 'milestone_late') && !/منصة البيانات|حملة CMO/.test(homeText), 'بلا «المحافظ»: لا أعمال ولا متأخر مشتق');
    check(await page.locator('[data-ck-late]').count() === 0, 'بلا «المحافظ»: لا عدد مشتق منها');
    await gotoHash(page, '#board?f_o=');
    check(await page.locator('.bd-kpi').count() === 0, 'بلا «المحافظ»: #board محجوب', await page.evaluate(() => location.hash));
  }
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const narrow = vp.width < 500;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_rm')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        sessionStorage.setItem('e2e_seeded_rm', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ')}`); await ctx.close(); continue; }
    const plan = narrow ? [[ROLES.find(r => r.key === 'viewer'), 'lead'], [ROLES.find(r => r.key === 'viewer'), 'ops']]   /* R2: «للمتابعة» على 390px في «التشغيل» */ : ROLES.flatMap(r => [[r, 'lead'], [r, 'ops']]);
    for (const [r, mode] of plan) {
      try { await cell(page, r, mode); } catch (e) { fail(`استثناء ${short(e.message, 300)}`); }
      if (narrow) {
        TAG = `[390px·${r.key}]`;
        await home(page);
        check(await overflow(page) <= 1, 'لا تمرير أفقي', await overflow(page));
        /* R2: «للمتابعة» في قمرة «التشغيل»؛ ملخص «القيادة» بلا مجموعة متابعة */
        if (mode === 'ops') check(await page.locator('[data-ck-follow-group]').isVisible(), '«للمتابعة» ظاهرة على 390px');
      }
    }
    TAG = `[${vp.width}px]`;
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الأدوار في الوضعين (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الأدوار في الوضعين سليم.');
