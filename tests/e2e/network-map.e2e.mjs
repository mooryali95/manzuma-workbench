/**
 * tests/e2e/network-map.e2e.mjs  (N2 «خريطة الشبكة»، #map?mt=graph)
 *  (1) سطر الملخص بالأعداد (كيان · مجلس · محفظة · عمل · مهام مفتوحة ومتأخرة · روابط)، وعدّ مهام الكيان مع مهمة المجلس.
 *  (2) الضغط على بطاقة يفتح صفحتها.
 *  (3) الفلاتر (pk/f_c/nt/nq) في الرابط وتبقى بعد إعادة التحميل.
 *  (4) تغيير المستوى (f_o) يعيد بناء الشبكة.
 *  (5) الطيّ محفوظ بعد إعادة التحميل.
 *  (6) لوحة المفاتيح: ↓ و← و→ تنقل التركيز، والمرور يضيء المسار.
 *  (7) المفتاح في الخريطة («شبكة الكيانات» وضع فيها، T5) وتبويب «الخريطة» نشط في شريط القسم.
 *  (8) 390px: مخطط عمودي بلا تمرير أفقي ولا خطوط.
 *  (9) «أعمال مشتركة» رقم واحد لكل كيان في صفّه بـ«الكيانات» وفي ملخص الشبكة وفي منظور «الروابط»؛ وداخل الكيان
 *      الطرف الخارجي باهت باسم كيانه، خارج العدّ، ويفتح صفحته (بذرة one-source ورابط عابر من منظومة إلى CMO).
 * (10) المستخدم المحصور بكيان: لا طرف ولا رابط ولا اسم من كيان لا يراه، والرقم نفسه في المواضع الثلاثة.
 *   node tests/e2e/network-map.e2e.mjs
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

/* ─── البيانات ─────────────────────────────────────────────── */
const today = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
const C = (id, name_ar, kind, org_id) => ({ id, name_ar, kind, icon: '🏛', color: '#8B6914', sort_order: 1, is_active: true, status: 'active', org_id });
const T = (id, link_level, link_id, due_date = null, done = false) => ({ id, title: 'مهمة ' + id, link_level, link_id, due_date, done, confidence: 'confirmed', source: 'manual', is_new: false, history: [] });
const FIXTURE = {
  orgs: [{ id: 'o_a', name_ar: 'كيان ألف', kind: 'company', sort_order: 1 }, { id: 'o_b', name_ar: 'كيان باء', kind: 'company', sort_order: 2 }],
  councils: [C('c_ax', 'تنفيذي ألف', 'exec', 'o_a'), C('c_af', 'تأسيسي ألف', 'founding', 'o_a'), C('c_b', 'أمناء باء', 'trustees', 'o_b')],
  portfolios: [
    { id: 'pf_ag', key: 'growth', kind: 'growth', name_ar: 'محفظة نمو ألف', sort_order: 1, council_id: 'c_ax' },
    { id: 'pf_af', key: 'founding', kind: 'founding', name_ar: 'محفظة تأسيس ألف', sort_order: 2, council_id: 'c_af' },
    { id: 'pf_bv', key: 'vision', kind: 'vision', name_ar: 'محفظة رؤية باء', sort_order: 1, council_id: 'c_b' }],
  concepts: [], products: [], initiatives: [],
  projects: [
    { id: 'p_a', name: 'مشروع ألف', entity_type: 'مشروع', portfolio_id: 'pf_ag', is_active: true },
    { id: 'p_a2', name: 'مشروع تأسيس', entity_type: 'مشروع', portfolio_id: 'pf_af', is_active: true },
    { id: 'p_b', name: 'مشروع باء', entity_type: 'مشروع', portfolio_id: 'pf_bv', is_active: true }],
  item_links: [{ id: 'l1', item_id: 'p_a', target_kind: 'portfolio', target_id: 'pf_bv', role: 'serves', created_at: '2026-01-01' }],
  tasks: [T('t_org', 'org', 'o_a', '2026-01-05'), T('t_c', 'council', 'c_ax'), T('t_pa', 'item', 'p_a', today), T('t_done', 'item', 'p_a', null, true), T('t_b', 'portfolio', 'pf_bv', '2026-02-01')],
  features: { itemLinks: true, orgTasks: true },
  individuals: [], entities: [], formations: [], formation_members: [], formation_entities: []
};

/* ─── أدوات ────────────────────────────────────────────────── */
const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(600); }
async function reload(page, h) {
  if (h) await page.evaluate(x => { location.hash = x; }, h);
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForTimeout(700);
}
const S = (page, fn, arg) => page.evaluate(fn, arg);
const noHScroll = (page) => S(page, () => document.documentElement.scrollWidth <= window.innerWidth + 1);
const sum = (page) => page.locator('[data-nm-sum]').innerText();
const tasksOf = (page, id) => S(page, i => { const e = document.querySelector(`[data-nm="${i}"] [data-nm-tasks]`); return e ? [+e.dataset.nmTasks, +e.dataset.nmLate] : null; }, id);

async function s1(page) {
  console.log(`${TAG} (1) الملخص والأعداد`);
  await gotoHash(page, '#map?mt=graph&f_o=');
  check(await page.waitForSelector('[data-nm-root] [data-nm="org:o_a"]', { timeout: 6000 }).then(() => true, () => false), 'الشبكة مرسومة بالكيانات');
  const s = await sum(page);
  check(s.includes('2 كيان · 3 مجلس · 3 محفظة · 3 عمل · 4 مهمة مفتوحة (2 متأخرة) · أعمال مشتركة 1 · روابط 1'), 'سطر الملخص', s);
  check(JSON.stringify(await tasksOf(page, 'org:o_a')) === '[3,1]', 'الكيان: مهمته ومهمة مجلسه ومهمة عمله', JSON.stringify(await tasksOf(page, 'org:o_a')));
  check(JSON.stringify(await tasksOf(page, 'council:c_ax')) === '[2,0]', 'المجلس: مهمته ومهمة عمل محفظته');
  const order = await S(page, () => [...document.querySelectorAll('[data-nm-org="o_a"] .nm-councils [data-nm]')].map(e => e.dataset.nm));
  check(order.join() === 'council:c_af,council:c_ax', 'المجالس بترتيب النوع (تأسيسي ثم تنفيذي)', order.join());
  check(await page.locator('[data-nm="kind:o_a:growth"]').count() === 1, 'مجموعة «نمو» تحت الكيان');
}

async function s2(page) {
  console.log(`${TAG} (2) الضغط يفتح الصفحة`);
  await gotoHash(page, '#map?mt=graph&f_o=');
  await page.locator('[data-nm="item:p_b"]').click();
  await page.waitForTimeout(600);
  check(/#item\?id=p_b/.test(await page.evaluate(() => location.hash)), 'بطاقة العمل تفتح #item');
  await gotoHash(page, '#map?mt=graph&f_o=');
  check((await page.locator('[data-nm="portfolio:pf_ag"]').getAttribute('href')) === '#portfolio?pf=pf_ag', 'المحفظة إلى #portfolio');
  check((await page.locator('[data-nm="org:o_a"]').getAttribute('href')).startsWith('#org?o=o_a'), 'الكيان إلى #org');
}

async function s3(page) {
  console.log(`${TAG} (3) الفلاتر في الرابط`);
  await gotoHash(page, '#map?mt=graph&f_o=');
  await page.locator('select[data-nf="pk"]').selectOption('growth');
  await page.waitForTimeout(600);
  check(/pk=growth/.test(await page.evaluate(() => location.hash)), 'pk في الرابط');
  check(await page.locator('[data-nm="item:p_b"]').count() === 0 && await page.locator('[data-nm="item:p_a"]').count() === 1, 'النوع يحصر المحافظ والأعمال');
  await page.locator('input[data-nf="nt"]').uncheck();
  await page.waitForTimeout(600);
  await reload(page);
  check(await page.locator('select[data-nf="pk"]').inputValue() === 'growth', 'pk باقٍ بعد التحميل');
  check(await page.locator('[data-nm-tasks]').count() === 0 && !(await sum(page)).includes('مهمة'), 'nt=0 يخفي المهام بعد التحميل');
  await gotoHash(page, '#map?mt=graph&f_o=&nq=' + encodeURIComponent('باء'));
  check(await page.locator('[data-nm="item:p_b"]').count() === 1 && await page.locator('[data-nm="item:p_a2"]').count() === 0, 'البحث nq');
  await gotoHash(page, '#map?mt=graph&f_o=&f_c=c_b');
  check(await page.locator('[data-nm="org:o_a"]').count() === 0 && await page.locator('select[data-nf="f_c"]').inputValue() === 'c_b', 'فلتر المجلس f_c');
}

async function s4(page) {
  console.log(`${TAG} (4) تغيير المستوى يعيد البناء`);
  await gotoHash(page, '#map?mt=graph&f_o=o_b');
  await page.waitForTimeout(300);
  const s = await sum(page);
  check(await page.locator('[data-nm="org:o_a"]').count() === 0 && /^1 كيان · 1 مجلس · 1 محفظة · 1 عمل/.test(s.trim()), 'مستوى الكيان باء', s);
  await gotoHash(page, '#map?mt=graph&f_o=');
  check(await page.locator('[data-nm="org:o_a"]').count() === 1, 'العودة إلى القمة');
}

async function s5(page) {
  console.log(`${TAG} (5) الطيّ محفوظ`);
  await gotoHash(page, '#map?mt=graph&f_o=');
  await page.locator('[data-fold="org:o_b"]').click();
  await reload(page);
  check(await page.locator('[data-fold="org:o_b"]').getAttribute('aria-expanded') === 'false' && !(await page.locator('[data-nm="item:p_b"]').isVisible()), 'الكيان مطوي بعد التحميل');
  await page.locator('[data-fold="org:o_b"]').click();
  await page.waitForTimeout(200);
  check(await page.locator('[data-nm="item:p_b"]').isVisible(), 'والفتح يعيده');
}

async function s6(page) {
  console.log(`${TAG} (6) لوحة المفاتيح والإضاءة`);
  await gotoHash(page, '#map?mt=graph&f_o=');
  await page.locator('[data-nm="org:o_a"]').focus();
  await page.keyboard.press('ArrowDown');
  const a = await S(page, () => document.activeElement?.dataset?.nm);
  check(a === 'council:c_af', '↓ إلى البطاقة التالية', a);
  await page.keyboard.press('ArrowRight');
  check(await S(page, () => document.activeElement?.dataset?.nm) === 'org:o_a', '→ إلى الأصل');
  await page.keyboard.press('ArrowLeft');
  check(await S(page, () => document.activeElement?.dataset?.nm) === 'council:c_af', '← إلى أول فرع');
  await page.locator('[data-nm="item:p_a"]').hover();
  const lit = await S(page, () => ({ dim: document.querySelector('[data-nm-root]').classList.contains('is-dim'), on: [...document.querySelectorAll('.nm-card.is-on')].map(e => e.dataset.nm) }));
  check(lit.dim && lit.on.includes('portfolio:pf_bv') && lit.on.includes('org:o_a') && !lit.on.includes('item:p_a2'), 'المرور يضيء المسار والرابط العابر', JSON.stringify(lit));
  const ed = await page.locator('.nm-e-link.is-cross[data-role="serves"]').count();
  check(ed === 1, 'خط الرابط المتقطع العابر للكيانات بلون دوره', String(ed));
  const lbl = await page.locator('[data-nm="item:p_a"]').getAttribute('aria-label');
  check(/مشروع ألف/.test(lbl) && /مهام/.test(lbl), 'aria-label بالاسم والمهام', lbl);
}

async function s7(page) {
  console.log(`${TAG} (7) المفتاح وشريط القسم`);
  await gotoHash(page, '#map?f_o=');
  await page.waitForSelector('.mp-mt [data-mt="graph"]', { timeout: 6000 }).catch(() => {});
  await page.locator('.mp-mt [data-mt="graph"]').click();
  await page.waitForTimeout(700);
  check(await page.locator('[data-nm-root]').count() === 1 && await page.locator('.mp-mt [data-mt="graph"][aria-current="true"]').count() === 1, 'مفتاح «🕸 شبكة الكيانات» في الخريطة');
  /* T5: «شبكة الكيانات» وضع في «الخريطة» (لا تبويب منفصل): اسمها مميّز، و«الخريطة» نشط في شريط القسم */
  check((await page.locator('.mp-mt [data-mt="graph"]').innerText()).includes('شبكة الكيانات'), 'الوضع باسمه «شبكة الكيانات»');
  check(await page.locator('.main-nav .nav-link.active[data-nav="councils"]').count() === 1 && await page.locator('#tools-pop [data-optool="map"]').count() === 1 && await page.locator('[data-optool="netmap"], #section-tabs [data-tab]').count() === 0, '«الخريطة» بند واحد في ⚙ ولا بند «الشبكة» منفصل');
}

async function s8(page) {
  console.log(`${TAG} (8) 390px: مخطط عمودي`);
  await gotoHash(page, '#map?mt=graph&f_o=');
  await page.waitForTimeout(300);
  check(await noHScroll(page), 'لا تمرير أفقي');
  check(await page.locator('.nm-svg path').count() === 0, 'بلا خطوط على الجوال (شارة 🔗)');
  const col = await S(page, () => { const a = document.querySelector('[data-nm="org:o_a"]').getBoundingClientRect(), b = document.querySelector('[data-nm="council:c_af"]').getBoundingClientRect(); return b.top > a.bottom - 1; });
  check(col, 'المجالس تحت الكيان (متدرج)');
}

/* ─── (9)+(10) الرقم الواحد والطرف الخارجي ─── */
const LINKED = oneSourceSeed(today);
LINKED.item_links.push({ id: 'lk4', item_id: 'w_m_exec_ok', target_kind: 'portfolio', target_id: 'pf_c_exec', target_council_id: 'c_c_exec', role: 'serves' });
/* رقم «أعمال مشتركة» للكيان في مواضعه الثلاثة */
async function sharedAt(page, o) {
  await gotoHash(page, '#councils?f_o=');
  const row = await S(page, i => (document.querySelector(`[data-entity="${i}"]`) ? Number(document.querySelector(`[data-entity="${i}"] [data-shared]`)?.dataset.shared || 0) : null), o);
  await gotoHash(page, `#org?o=${o}&f_o=${o}&look=network`);
  await page.waitForSelector('[data-scene]', { timeout: 6000, state: 'attached' }).catch(() => {});
  const look = await page.locator('[data-scene] [data-incoming]').count();
  await gotoHash(page, `#map?mt=graph&f_o=${o}`);
  await page.waitForSelector('[data-nm-sum]', { timeout: 6000 });
  return { row, look, net: Number((await sum(page)).match(/أعمال مشتركة (\d+)/)?.[1] ?? -1) };
}
async function s9(page, mobile) {
  console.log(`${TAG} (9) «أعمال مشتركة» رقم واحد، والطرف الخارجي باهت`);
  for (const [o, n] of [['org_m', 2], ['org_c', 2], ['org_a', 0], ['org_q', 0]]) {
    const r = await sharedAt(page, o);
    check(r.row === n && r.look === n && r.net === n, `${o}: ${n} في الصفّ والمنظور والشبكة`, JSON.stringify(r));
  }
  await gotoHash(page, '#map?mt=graph&f_o=org_m');
  const s = await sum(page);
  check(/1 كيان · 3 مجلس · 3 محفظة · 10 عمل/.test(s) && s.includes('روابط 3 (وارد 2، صادر 1، داخلي 0)'), 'الروابط باتجاهها، والطرف الخارجي خارج أعداد الكيان', s);
  const out = await S(page, () => [...document.querySelectorAll('[data-nm-out] [data-nm]')].map(e => ({ id: e.dataset.nm, at: e.querySelector('.nm-sub').textContent, href: e.getAttribute('href'), aria: e.getAttribute('aria-label'), dot: !!e.querySelector('.nm-dot') })));
  check(out.length === 3 && out.every(x => !x.dot && x.aria.startsWith('خارج النطاق')), 'ثلاثة أطراف بلا حكم', JSON.stringify(out));
  check(out.find(x => x.id === 'out:portfolio:pf_c_exec')?.at.startsWith('CMO') && out.find(x => x.id === 'out:project:w_a_exec_ok')?.at.startsWith('الأهلية للأيتام'), 'كل طرف باسم كيانه', JSON.stringify(out.map(x => x.at)));
  check(await page.locator('.nm-e-link').count() === (mobile ? 0 : 3), mobile ? 'بلا خطوط على الجوال' : 'والخطوط الثلاثة مرسومة');
  check(await noHScroll(page), 'لا تمرير أفقي');
  if (!mobile) {
    await page.locator('[data-nm="out:portfolio:pf_c_exec"]').focus();
    const lit = await S(page, () => [...document.querySelectorAll('.nm-card.is-on')].map(e => e.dataset.nm));
    check(lit.includes('item:w_m_exec_ok'), 'التركيز على الطرف يضيء عمله', lit.join());
  }
  await page.locator('[data-nm="out:project:w_a_exec_ok"]').click();
  await page.waitForTimeout(600);
  check(/#item\?id=w_a_exec_ok/.test(await page.evaluate(() => location.hash)), 'والضغط يفتح صفحته');
  await gotoHash(page, '#map?mt=graph&f_o=');
  check(await page.locator('[data-nm-out]').count() === 0 && /أعمال مشتركة 4 · روابط 4$/.test((await sum(page)).trim()), 'في القمة لا طرف خارجي', await sum(page));
}
async function s10(page) {
  console.log(`${TAG} (10) المحصور بمنظومة لا يرى طرفاً من كيان محجوب`);
  const r = await sharedAt(page, 'org_m');
  check(r.row === 0 && r.look === 0 && r.net === 0, 'الرقم نفسه (0) في المواضع الثلاثة', JSON.stringify(r));
  const t = await S(page, () => document.querySelector('#app-root').innerHTML);
  check((await page.locator('[data-nm="org:org_m"]').count()) === 1 && (await sum(page)).includes('روابط 0') && !/data-nm-out|CMO|ملكة|الأهلية للأيتام/.test(t), 'لا اسم ولا طرف من كيان لا يراه', short(t.match(/.{40}(CMO|ملكة|الأهلية للأيتام).{40}/)?.[0]));
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}]`;
    console.log(`\n${TAG} ─────────`);
    const ctx = await browser.newContext({ viewport: vp, locale: 'ar', deviceScaleFactor: process.env.NET_SHOTS ? 2 : 1 });
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('wb_nav_mode', 'ops');
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#map?mt=graph`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    const steps = vp.width === 390 ? [s1, s8, s5] : [s1, s2, s3, s4, s5, s6, s7];
    for (const s of steps) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    if (process.env.NET_SHOTS) {
      await gotoHash(page, '#map?mt=graph&f_o=');
      await page.screenshot({ path: `${process.env.NET_SHOTS}/n2-net-${vp.width}.png`, fullPage: vp.width === 390 });
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    else ok('لا أخطاء JavaScript');
    await ctx.close();
    for (const [step, access] of [[s9, null], [s10, { role: 'viewer', rows: [{ org_id: 'org_m', role: 'viewer' }] }]]) {
      const c2 = await browser.newContext({ viewport: vp, locale: 'ar' });
      await c2.addInitScript(([f, a]) => {
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1');
        if (a) localStorage.setItem('mw-local-access', JSON.stringify(a));
      }, [LINKED, access]);
      const p2 = await c2.newPage(), e2 = [];
      p2.on('pageerror', e => e2.push(e.message));
      await p2.goto(`${base}/index.html#councils?f_o=`);
      await p2.waitForSelector('#app-root > *', { timeout: 15000 });
      await p2.waitForTimeout(500);
      try { await step(p2, vp.width === 390); } catch (e) { fail(`${step.name}: استثناء ${short(e.message, 300)}`); }
      if (process.env.NET_SHOTS && step === s9) { await gotoHash(p2, '#map?mt=graph&f_o=org_m'); await p2.screenshot({ path: `${process.env.NET_SHOTS}/out-${vp.width}.png`, fullPage: true }); }
      check(!e2.length, 'لا أخطاء JavaScript', short(e2.join(' | ')));
      await c2.close();
    }
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص خريطة الشبكة (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص خريطة الشبكة سليم.');
