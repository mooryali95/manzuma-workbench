/**
 * tests/e2e/one-language.e2e.mjs  (T3 «لغة واحدة»، الوضع المحلي)
 * البذرة: tests/fixtures/one-source-seed.mjs — أسماء مخزنة بالخطأ القديم «المجلس الأمناء — ‹الكيان›» ولاحقة الكيان «— ‹الكيان›».
 *  (1) لا «المجلس الأمناء» في أي صفحة (يُصحَّح عند العرض إلى «مجلس الأمناء» بلا ترحيل).
 *  (2) داخل نطاق «منظومة» لا لاحقة «— منظومة»، وفي القمة تبقى لتمييز الكيانات.
 *  (3) «المسارات» (تأسيس/نمو/رؤية) لا «المحافظ» في ملخص الأنواع، والأعداد بمعدودها «3 مسارات · N محفظة».
 *  (4) الزوج «‹المسار› · ‹المجلس›» على صفوف المحافظ وبطاقاتها وبطاقات المجالس وجدول الأعمال.
 *  (6) aria-label بطاقة المجلس = الاسم الظاهر. (7) النص الحر وقيم النماذج حرفية في نموذج التعديل وبعد الحفظ.
 *  (5) 390px: لا تمرير أفقي، ولا أخطاء JavaScript.
 *  (8) كل الصفحات ولوحة الأوامر، وكل المجالس مخزّنة بالخطأ (ومنها المؤرشف والمحذوف وبلا كيان): لا «المجلس الأمناء» في
 *      النص، ولا عنوان المتصفح، ولا أي سمة (title وaria-label وخيارات القوائم…). قيم النماذج وحدها مستثناة: تعرض المخزّن.
 *   node tests/e2e/one-language.e2e.mjs      (يحتاج playwright)
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
import { oneSourceSeed } from '../fixtures/one-source-seed.mjs';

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

const TODAY = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);   /* يوم الرياض */
const F = oneSourceSeed(TODAY);

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 240) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const hScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
async function go(page, h, fo) {
  const x = fo == null ? h : h + (h.includes('?') ? '&' : '?') + 'f_o=' + fo;
  await page.evaluate(v => { location.hash = v; }, x);
  await page.waitForTimeout(800);
}
const bodyText = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
const texts = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim()), sel);
const around = (s, rx) => { const m = s.match(new RegExp('.{0,60}' + rx.source + '.{0,40}')); return m ? m[0] : ''; };

const PAGES = ['#home', '#board', '#councils', '#councils?gv=councils', '#councils?gv=pf', '#councils?gv=brands', '#org?o=org_m', '#org?o=org_m&tab=councils', '#councils?gv=tree', '#org?o=org_m&tab=portfolios', '#org?o=org_m&tab=tree', '#map', '#today', '#tasks', '#structure'];
const TYPO = /المجلس ال[أا]مناء/;
const SUFFIX = /— منظومة(?! قيمة)/;

/* (8) بذرة أوسع: كل مجلس باسم خاطئ، وما يطبع اسم مجلس (مقاعد ومتطلبات وروابط وبراند ومخاطر ولقطة وورشة ومنح) */
function everyCouncilMisnamed() {
  const G = oneSourceSeed(TODAY), at = TODAY + 'T00:00:00Z';
  const org = (id) => G.orgs.find(o => o.id === id)?.name_ar;
  for (const c of G.councils) c.name_ar = 'المجلس الأمناء — ' + org(c.org_id);
  const council = (id, name, more) => ({ id, name_ar: name, icon: '🏛', sort_order: 99, is_active: true, status: 'active', kind: 'trustees', ...more });
  G.councils.push(council('c_none', 'المجلس الأمناء العام'), council('c_arch', 'المجلس الأمناء القديم', { org_id: 'org_m', status: 'archived', archived_at: at }),
    council('c_del', 'المجلس الأمناء المحذوف', { org_id: 'org_m', deleted_at: at }));
  G.projects.push({ id: 'w_direct', name: 'عمل على المجلس', council_id: 'c_m_trustees', is_active: true, status: 'active' },
    { id: 'w_arch', name: 'عمل مؤرشف', parent_id: 'k_m_trustees', is_active: true, status: 'archived', archived_at: at },
    { id: 'w_orphan', name: 'عمل يتيم', council_id: 'c_del', is_active: true });
  Object.assign(G.projects.find(x => x.id === 'w_m_exec_ok'), { orbit_decision: 'قرار', orbit_decision_since: '2026-11-01' });
  G.brands.push({ id: 'br_t', name: 'براند', org_id: 'org_m', portfolio_id: 'pf_m_trustees', is_active: true });
  G.councils.find(c => c.id === 'c_m_exec').brand_id = 'br_t';
  G.features = { ...G.features, itemLinks: true };
  G.item_links = [...(G.item_links || []), { id: 'l_1', item_id: 'w_m_exec_ok', target_kind: 'council', target_id: 'c_c_trustees', role: 'serves' },
    { id: 'l_2', item_id: 'w_c_exec_ok', target_kind: 'council', target_id: 'c_m_trustees', role: 'shares' }];
  G.council_seats = [{ id: 's1', council_id: 'c_m_trustees', seat_no: 1, individual_id: null, status: 'vacant' }];
  G.council_reqs = [{ id: 'r1', council_id: 'c_m_trustees', title: 'لائحة', status: 'open', due_date: '2026-01-01' }];
  G.risks = [{ id: 'rk1', item_id: 'w_direct', title: 'خطر', likelihood: 5, impact: 5, status: 'open', created_at: at }];
  G.workshops = [{ id: 'ws', title: 'ورشة', held_on: TODAY, org_id: 'org_m', council_id: 'c_m_trustees', status: 'draft', source: 'manual', files: [], cards: [] }];
  G.users = [{ user_id: 'local', email: 'owner@local', role: 'owner' }, { user_id: 'u2', email: 'pm@local', role: 'viewer' }];
  G.grants = [{ id: 1, user_id: 'u2', scope_type: 'council', scope_id: 'c_m_trustees', role: 'viewer', cap: null, effect: 'allow', granted_by: 'local', created_at: at, source: 'manual' }];
  G.grant_seq = 1;
  G.user_councils = [{ user_id: 'u2', council_id: 'c_m_trustees', role: 'viewer' }];
  G.snaps = [{ id: 'sn0', batch_id: 'sn0', scope_type: 'council', scope_id: 'c_m_trustees', council_id: 'c_m_trustees', kind: 'manual', name: 'لقطة', taken_at: '2026-11-01T09:00:00Z', taken_by: 'local', schema_ver: 1, row_count: 0, bytes: 0, rollup: { method: 'count', items: 1, phases: 0, phases_done: 0, phases_late: 0, max_end: null, children: [] }, fin_included: false, content_hash: 'a'.repeat(64), prev_hash: null }];
  G.snap_members = []; G.snap_blobs = {};
  return G;
}
const EVERY_PAGE = ['#home?look=tree', '#home?look=grid', '#home?look=orbit', '#home?look=network', '#org?o=org_m&look=network', '#org?o=org_m&look=cards&f_c=c_m_trustees', '#org?o=org_m&tab=councils',
  '#councils?f_o=', '#councils?gv=councils&f_o=', '#councils?gv=councils&cv=reqs&f_o=', '#councils?gv=pf&f_o=', '#council?id=c_m_trustees', '#council?id=c_none',
  '#portfolio?pf=pf_m_trustees', '#concept?id=k_m_trustees', '#item?id=w_m_exec_ok', '#item?id=w_direct', '#board?f_o=', '#board?per=m&xc=c_m_trustees', '#today?f_o=', '#today?dk=queue&f_o=', '#tasks?f_o=',
  '#map?f_o=', '#map?mt=tree&f_o=', '#councils?gv=tree&f_o=', '#org?o=org_m&tab=tree', '#councils?gv=tree&f_o=&at=council:c_m_trustees', '#map?mt=graph&f_o=', '#map?mt=graph&f_o=org_m', '#map?mt=rel&f_o=', '#orbit?f_o=', '#orbit?c=c_m_trustees', '#matrix?f_o=', '#matrix?c=c_m_trustees', '#brands?b=br_t', '#risks?f_o=',
  '#resources?f_c=c_m_trustees', '#structure?f_o=', '#roadmap?pv=board&f_c=c_m_trustees', '#roadmap?pv=year&f_o=', '#roadmap?view=executive&year=2027&f_o=', '#roadmap?view=overview&year=2027&f_o=',
  '#build', '#workshops?f_c=c_m_trustees', '#snapshots?f_c=c_m_trustees', '#compare?cmp=sn0..live', '#admin?tab=archive&sub=archived', '#admin?tab=archive&sub=trash', '#admin?tab=archive&sub=library', '#admin?tab=data', '#admin?tab=access', '#admin?tab=access&sub=ready'];
/* أين يُطبع الاسم خطأً: النص (والمطوي منه)، وعنوان المتصفح، وكل سمة؛ value لحقول النماذج مستثناة */
const typoIn = (page) => page.evaluate((rx) => {
  const R = new RegExp(rx), out = [], tag = (e) => e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/)[0] : '');
  if (R.test(document.title)) out.push('document.title');
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) if (R.test(w.currentNode.data) && !['SCRIPT', 'STYLE', 'TEXTAREA'].includes(w.currentNode.parentElement.tagName)) out.push(tag(w.currentNode.parentElement));
  for (const e of document.querySelectorAll('body *')) for (const a of e.attributes) if (R.test(a.value) && !(a.name === 'value' && e.matches('input'))) out.push(`${tag(e)}[${a.name}]`);
  return [...new Set(out)];
}, 'المجلس\\s+ال[أا]مناء');

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const [vp, mode] of [[{ width: 1280, height: 900 }, 'ops'], [{ width: 390, height: 844 }, 'lead']]) {
    TAG = `[${vp.width}·${mode}]`;
    console.log(`\n— ${vp.width}px · ${mode} —`);
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(([f, m]) => { if (!sessionStorage.getItem('s')) { localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', m); sessionStorage.setItem('s', '1'); } }, [F, mode]);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.goto(`${base}/index.html#home`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail('التطبيق لم يقلع'); await ctx.close(); continue; }
    await page.waitForTimeout(600);

    /* (1)+(2) */
    const typoAt = [], sufAt = [];
    let topSuffix = false;
    for (const h of PAGES) {
      await go(page, h, '');
      const top = await bodyText(page);
      if (TYPO.test(top)) typoAt.push(`${h}@القمة: ${around(top, TYPO)}`);
      if (SUFFIX.test(top)) topSuffix = true;
      await go(page, h, 'org_m');
      const inM = await bodyText(page);
      if (TYPO.test(inM)) typoAt.push(`${h}@منظومة: ${around(inM, TYPO)}`);
      if (SUFFIX.test(inM)) sufAt.push(`${h}: ${around(inM, SUFFIX)}`);
    }
    check(!typoAt.length, 'لا «المجلس الأمناء» في أي صفحة', short(typoAt.join(' | '), 500));
    check(!sufAt.length, 'داخل «منظومة» لا لاحقة «— منظومة»', short(sufAt.join(' | '), 500));
    check(topSuffix, 'في القمة تبقى اللاحقة لتمييز الكيانات');
    await go(page, '#org?o=org_m&tab=councils', 'org_m');
    check(/مجلس الأمناء/.test(await bodyText(page)), '«مجلس الأمناء» يظهر مصحّحاً');

    /* (3) المسارات بمعدودها */
    await go(page, '#home', '');
    const kh = (await texts(page, '#ck-kinds-h, #ex-kinds-h'))[0] || '';
    check(kh.startsWith('المسارات'), 'ملخص الأنواع بعنوان «المسارات»', kh);
    const cl = (await texts(page, '[data-terms-counts]'))[0] || '';
    check(/^3 مسارات · \d+ (محفظة|محافظ)$/.test(cl), 'العدد بمعدوده «3 مسارات · N محفظة»', cl);
    check(!/^المحافظ\b/.test(kh), 'لا «المحافظ» عنواناً للمسارات');

    /* (4) الزوج */
    await go(page, '#board', 'org_m');
    const pairs = await texts(page, '[data-track-council]');
    check(pairs.some(p => p === 'نمو · المجلس التنفيذي'), 'صف/بطاقة المحفظة: «نمو · المجلس التنفيذي»', short(pairs.join(' | ')));
    check(pairs.some(p => p === 'رؤية · مجلس الأمناء'), '«رؤية · مجلس الأمناء» مصحّحاً وبلا لاحقة', short(pairs.join(' | ')));
    await go(page, '#councils?gv=councils', '');
    const cc = await page.$$eval('.cc-card', xs => xs.map(x => [x.querySelector('.cc-name').textContent.trim(), x.querySelector('.cc-sub')?.textContent.trim() || '']));
    check(cc.length && cc.every(([n, s]) => !s.split('·').some(t => t.trim() && n.includes(t.trim()))), 'بطاقة المجلس: سطرها الثاني لا يعيد ما في الاسم', short(JSON.stringify(cc)));

    /* (6) الاسم للعرض وحده: aria-label بطاقة المجلس = الاسم الظاهر */
    if (mode === 'ops') {
    await go(page, '#org?o=org_m&tab=councils', 'org_m');
    const ar = await page.evaluate(() => { const a = document.querySelector('[data-cc="c_m_trustees"]'); return a ? [a.getAttribute('aria-label'), a.querySelector('.cc-name')?.textContent.trim()] : null; });
    check(ar && ar[0] === ar[1] && ar[1] === 'مجلس الأمناء', 'aria-label بطاقة المجلس يطابق الاسم الظاهر', JSON.stringify(ar));
    }
    /* (7) النص الحر وقيم النماذج حرفية: الوصف يبقى كما كُتب في النموذج وبعد الحفظ */
    if (mode === 'ops') {
      const TXT = 'قرار المجلس الأمناء — منظومة، ثم يُرفع (منظومة) — منظومة';
      await page.evaluate((t) => window.__mw.store.actUpdate('councils', 'c_m_trustees', { description_ar: t }, 'اختبار'), TXT);
      await go(page, '#org?o=org_m&tab=councils', 'org_m');
      await page.locator('[data-edit="c_m_trustees"]').first().click();
      await page.waitForSelector('textarea[data-name="description_ar"]', { timeout: 5000 }).catch(() => {});
      const form = await page.evaluate(() => [document.querySelector('textarea[data-name="description_ar"]')?.value, document.querySelector('input[data-name="name_ar"]')?.value]);
      check(form[0] === TXT, 'الوصف حرفي في نموذج التعديل', JSON.stringify(form[0]));
      check(form[1] === 'المجلس الأمناء — منظومة', 'اسم المجلس في النموذج كما خُزّن (لا تعديل صامت)', JSON.stringify(form[1]));
      await page.locator('#modal-confirm').click();
      await page.waitForTimeout(700);
      const saved = await page.evaluate(() => { const c = window.__mw.store.full.councils.find(x => x.id === 'c_m_trustees'); return [c.description_ar, c.name_ar]; });
      check(saved[0] === TXT && saved[1] === 'المجلس الأمناء — منظومة', 'بعد الحفظ: الوصف والاسم المخزنان بلا تغيير', JSON.stringify(saved));
    }

    /* (5) */
    if (vp.width === 390) for (const h of ['#home', '#board', '#org?o=org_m', '#org?o=org_m&tab=councils']) { await go(page, h, 'org_m'); check(!(await hScroll(page)), `${h}: لا تمرير أفقي`); }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    else ok('لا أخطاء JavaScript');
    await ctx.close();

    /* (8) */
    {
      const wide = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
      await wide.route(u => !u.href.startsWith(base), r => r.abort());
      await wide.addInitScript(([f, m]) => { if (!sessionStorage.getItem('s')) { localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', m); sessionStorage.setItem('s', '1'); } }, [everyCouncilMisnamed(), mode]);
      const p = await wide.newPage(), bad = [], errs = [];
      p.on('pageerror', e => errs.push(e.message));
      await p.goto(`${base}/index.html#home?f_o=`);
      await p.waitForSelector('#app-root > *', { timeout: 15000 });
      await p.waitForTimeout(500);
      const scan = async (at) => { const x = await typoIn(p); if (x.length) bad.push(`${at}: ${x.join('، ')}`); };
      await scan('#home');
      let named = 0;
      for (const h of EVERY_PAGE) {
        await p.evaluate(v => { location.hash = v; }, h);
        await p.waitForTimeout(450);
        await scan(h);
        if (/مجلس الأمناء/.test(await p.evaluate(() => document.body.textContent))) named++;
      }
      if (mode === 'ops') {   /* نموذج تعديل المجلس: عنوانه بالاسم المصحَّح، وحقله بالمخزّن كما هو */
        await p.evaluate(() => { location.hash = '#councils?gv=councils&f_o='; });
        await p.waitForTimeout(600);
        await p.evaluate(() => document.querySelector('[data-edit="c_m_trustees"]')?.click());
        const field = p.locator('input[data-name="name_ar"]').first();
        await field.waitFor({ timeout: 4000 }).catch(() => {});
        check(/المجلس الأمناء/.test(await field.inputValue().catch(() => '')), 'نموذج تعديل المجلس فُتح وحقله بالاسم المخزّن');
        await scan('نموذج تعديل المجلس');
        await p.reload(); await p.waitForSelector('#app-root > *', { timeout: 15000 });
      }
      await p.evaluate(() => { location.hash = '#home?f_o='; });
      await p.waitForTimeout(400);
      await p.keyboard.press('Control+k');
      for (const q of ['أمناء', 'محفظة']) { await p.keyboard.press('Control+a'); await p.keyboard.type(q); await p.waitForTimeout(350); await scan(`لوحة الأوامر «${q}»`); }
      check(named > EVERY_PAGE.length / 2, 'الصفحات المفحوصة تعرض مجالس فعلاً', `${named} من ${EVERY_PAGE.length}`);
      check(!bad.length, `${EVERY_PAGE.length} صفحة ولوحة الأوامر: لا «المجلس الأمناء» في نص ولا عنوان ولا سمة`, bad.slice(0, 12).join(' | '));
      check(!errs.length, 'ولا أخطاء JavaScript فيها', short(errs.join(' | '), 400));
      await wide.close();
    }
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص «لغة واحدة» (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص «لغة واحدة» سليم.');
