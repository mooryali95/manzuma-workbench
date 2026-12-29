/**
 * tests/e2e/pm.e2e.mjs  (v6.74 — مسار PM)
 * فحص طرفي لمدير المشروع على مستوى العمل، بالوضع المحلي (الحساب المحلي 'local'):
 *  (1) «مشاريعي» في «المزيد» وصفحتها تعرض الأعمال المسندة (المدارة أولاً بشارة PM) بلا المحذوف.
 *  (2) مدير العمل (بلا كتابة في المجلس): يعدّل عمله، ويُرفض تعديل غيره، ويُرفض نقل عمله؛
 *      وزر «✎ تعديل» وشارة «مدير المشروع (PM)» في صفحة عمله.
 *  (3) المسؤول في بطاقة المهمة من قائمة (datalist) ويُحفظ نصه.
 *  (4) لا أخطاء JavaScript، على 1280px و390px.
 *   node tests/e2e/pm.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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

const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const FIXTURE = {
  councils: [{ id: 'council_m', name_ar: 'المجلس التنفيذي', icon: '🏛', color: '#8B6914', sort_order: 1, is_active: true, status: 'active' }],
  portfolios: [{ id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو', color: '#085041', bg_color: '#E1F5EE', sort_order: 1, council_id: 'council_m' }],
  concepts: [{ id: 'c_g', name: 'مفهوم النمو', entity_type: 'مفهوم', portfolio_id: 'pf_growth', council_id: 'council_m', is_active: true },
    { id: 'c_h', name: 'مفهوم آخر', entity_type: 'مفهوم', portfolio_id: 'pf_growth', council_id: 'council_m', is_active: true }],
  products: [{ id: 'pr_g', name: 'منتج النمو', entity_type: 'منتج', parent_id: 'c_g', is_active: true }],
  projects: [
    { id: 'p_mine', name: 'مشروع أديره', entity_type: 'مشروع', parent_id: 'c_g', parent_item_id: 'pr_g', is_active: true },
    { id: 'p_team', name: 'مشروع أعمل فيه', entity_type: 'مشروع', parent_id: 'c_g', is_active: true },
    { id: 'p_other', name: 'مشروع غيري', entity_type: 'مشروع', parent_id: 'c_g', is_active: true },
    { id: 'p_gone', name: 'مشروع محذوف', entity_type: 'مشروع', parent_id: 'c_g', is_active: true, deleted_at: '2026-01-01T00:00:00Z' }],
  initiatives: [],
  individuals: [{ id: 'ind_a', name_ar: 'سارة الأحمد', is_active: true }],
  item_members: [
    { item_id: 'p_mine', user_id: 'local', role: 'pm' },
    { item_id: 'p_team', user_id: 'local', role: 'member' },
    { item_id: 'p_gone', user_id: 'local', role: 'pm' },
    { item_id: 'p_other', user_id: 'someone', role: 'pm' }],
  tasks: [{ id: 't1', title: 'مهمة التجربة', link_level: 'item', link_id: 'p_mine', due_date: day(2), done: false, confidence: 'confirmed', source: 'manual', priority: 2, assignee: 'اسم قديم' }],
  project_phases: [{ id: 'ph1', item_id: 'p_mine', name: 'التنفيذ', start_date: day(-5), end_date: day(10), status: 'in_progress', sort_order: 0 }]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(500); }

async function s1(page) {
  console.log(`${TAG} (1) «مشاريعي»`);
  await gotoHash(page, '#today');
  const more = await page.evaluate(() => [...document.querySelectorAll('a[href="#mine"], [data-nav="mine"], [href="#mine"], .desk-tabs [data-dk="projects"]')].length);   /* R5: في «التشغيل» قسم «مشاريعي» في المكتب */
  check(more > 0, '«مشاريعي» في التنقل');
  await gotoHash(page, '#mine');
  const names = await page.$$eval('.mw-row a', xs => xs.map(x => x.textContent.trim()));
  check(JSON.stringify(names) === JSON.stringify(['مشروع أديره', 'مشروع أعمل فيه']), 'الأعمال المسندة الحية، المدارة أولاً', names.join(' | '));
  const roles = await page.$$eval('.mw-role', xs => xs.map(x => x.textContent.trim()));
  check(/PM/.test(roles[0] || ''), 'شارة «مدير المشروع (PM)» على الأول', roles.join(' | '));
  const sum = await page.locator('[data-mw-summary]').innerText();
  check(/عملان/.test(sum), 'العدّ بصيغة عربية (عملان)', short(sum));
  const scrollX = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(scrollX <= 1, 'لا تمرير أفقي', String(scrollX));
}

async function s2(page) {
  console.log(`${TAG} (2) مدير العمل يعدّل عمله وحده`);
  /* حساب «مساهم» بلا كتابة في المجلس: مرآة ما يفرضه الخادم */
  await page.evaluate(() => {
    const st = window.__manzuma.store;
    st.__auth = st.auth;
    st.auth = { user: { id: 'local' }, role: 'contributor', isOwner: false, canWrite: false, canPropose: false,
      canWriteIn: () => false, canProposeIn: () => false, canSee: () => true, allowedViews: null };
  });
  const r = await page.evaluate(async () => {
    const st = window.__manzuma.store;
    const out = {};
    try { await st.actUpdate('projects', 'p_mine', { name: 'مشروع أديره', description: 'وصف من المدير' }); out.mine = 'ok'; } catch (e) { out.mine = e.message; }
    try { await st.actUpdate('projects', 'p_other', { description: 'x' }); out.other = 'ok'; } catch (e) { out.other = 'denied'; }
    try { await st.actUpdate('projects', 'p_mine', { parent_id: 'c_h' }); out.move = 'ok'; } catch (e) { out.move = 'denied'; }
    out.desc = (st.full.projects.find(p => p.id === 'p_mine') || {}).description;
    out.canEdit = [st.canEditItem('p_mine'), st.canEditItem('p_other')];
    return out;
  });
  check(r.mine === 'ok' && r.desc === 'وصف من المدير', 'عدّل عمله', JSON.stringify(r));
  check(r.other === 'denied', 'رُفض تعديل عمل غيره');
  check(r.move === 'denied', 'رُفض نقل عمله (حقل بنيوي)');
  check(r.canEdit[0] === true && r.canEdit[1] === false, 'canEditItem صحيح');
  await gotoHash(page, '#item?id=p_mine');
  check(await page.locator('[data-a="edit"]').count() > 0, 'زر «✎ تعديل» في صفحة عمله');
  check(await page.locator('.it-pm-chip').count() > 0, 'شارة «مدير المشروع (PM)»');
  await gotoHash(page, '#item?id=p_other');
  check(await page.locator('.it-hero [data-a="edit"], [data-a="edit"]').count() === 0, 'لا «تعديل» في عمل غيره');
  await page.evaluate(() => { const st = window.__manzuma.store; st.auth = st.__auth; delete st.__auth; });
  await gotoHash(page, '#mine');
}

async function s3(page) {
  console.log(`${TAG} (3) المسؤول من قائمة في بطاقة المهمة`);
  await page.evaluate(() => localStorage.setItem('tk_view', 'timeline'));
  await page.reload(); await page.waitForSelector('#app-root > *'); await gotoHash(page, '#tasks');
  const bar = page.locator('[data-tl-bar="t1"]').first();
  if (!check(await bar.count() > 0, 'شريط المهمة في الخط الزمني')) return;
  /* الشريط في أسفل الشاشة: أسوأ موضع للبطاقة، وشريط التنقل السفلي على الجوال لا يحجب أزرارها */
  await bar.evaluate(b => { document.body.style.paddingBottom = '900px'; const nav = document.querySelector('.main-nav'), low = getComputedStyle(nav).position === 'fixed' ? nav.getBoundingClientRect().top : innerHeight;
    scrollBy({ top: b.getBoundingClientRect().bottom - low + 12, behavior: 'instant' }); b.focus({ preventScroll: true }); });
  await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  const free = await page.evaluate(() => [...document.querySelectorAll('#tl-card footer :is(button, a):not([hidden])')].map(b => { const r = b.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.bottom - 3); return b.contains(x); }));
  check(free.length > 1 && free.every(Boolean), 'أزرار البطاقة ظاهرة كلها ولو كان الشريط أسفل الشاشة', JSON.stringify(free));
  /* v6_115: المسؤول يُغيَّر في نموذج المهمة، ومعه جملة «من يراها؟» */
  const edit = page.locator('#tl-card [data-card-edit]');
  if (!check(await edit.count() > 0, 'زر التعديل في بطاقة المهمة')) return;
  await edit.click(); const who = page.locator('#modal-body [data-name="who"]'); await who.waitFor();
  check(await who.inputValue() === 'اسم قديم', 'النص القديم ظاهر كما هو');
  const list = await who.getAttribute('list'), opts = await page.$$eval(`#${list} option`, xs => xs.map(x => x.value));
  check(opts.includes('سارة الأحمد'), 'القائمة تضم الأفراد', opts.join(' | '));
  await who.fill('سارة الأحمد'); await page.waitForTimeout(150);
  check(/لن تصل إلى سارة الأحمد قبل ربط الحساب/.test(await page.locator('#modal-body [data-reach]').innerText()), 'والجملة تقول إنها لا تصل بعد');
  await page.locator('#modal-confirm').click(); await page.waitForTimeout(500);
  const a = await page.evaluate(() => window.__manzuma.store.tasks.find(t => String(t.id) === 't1')?.assignee);
  check(a === 'سارة الأحمد', 'حُفظ المسؤول', String(a));
}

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
        localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* L4: «＋ إضافة» و«مشاريعي» في «التشغيل» */
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#mine`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    await page.waitForTimeout(400);
    for (const s of [s1, s2, s3]) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    console.log(`${TAG} (4) لا أخطاء JavaScript`);
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص مدير المشروع (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص مدير المشروع سليم.');
