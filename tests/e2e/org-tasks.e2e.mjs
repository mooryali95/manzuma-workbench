/**
 * tests/e2e/org-tasks.e2e.mjs  (N1 «مهام الكيان ووسم المحفظة»)
 * فحص طرفي (end to end):
 *  (1) «مهام الكيان» في #org?o= : إضافة مهمة على الكيان بالافتراضي تأسيس، وشارتها «🏗 تأسيس · الكيان».
 *  (2) تغيير نوعها إلى نمو من المنتقي.
 *  (3) الشارة على كل مهمة في «مهامي» (الموروثة من المحفظة والصريحة).
 *  (4) فلتر «المحفظة» في الرابط (fs_pf) ويبقى بعد إعادة التحميل.
 *  (5) شريط المستوى بالكيان يعرض شجرة الكيان كلها (مهامه ومجالسه ومحافظه وأعماله) ويحجب كياناً آخر.
 *  (6) غير المحرر (مشاهد) لا يضيف مهمة على الكيان، والمحوّل المحلي يرفضها كالخادم.
 *  (7) مهمة الكيان المستحقة اليوم في «مهامك اليوم».
 *  (8) 390px: لا تمرير أفقي. ولا أخطاء JavaScript.
 *   node tests/e2e/org-tasks.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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
const today = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);   /* توقيت الرياض */
const C = (id, name_ar, so, org_id) => ({ id, name_ar, icon: '🏛', color: '#8B6914', sort_order: so, is_active: true, status: 'active', org_id });
const FIXTURE = {
  orgs: [{ id: 'o_a', name_ar: 'كيان ألف', kind: 'company', sort_order: 1 }, { id: 'o_b', name_ar: 'كيان باء', kind: 'company', sort_order: 2 }],
  councils: [C('c_a', 'مجلس ألف', 1, 'o_a'), C('c_b', 'مجلس باء', 2, 'o_b'), C('c_a2', 'مجلس ألف الثاني', 3, 'o_a')],
  portfolios: [
    { id: 'pf_ag', key: 'growth', kind: 'growth', name_ar: 'محفظة نمو ألف', color: '#085041', bg_color: '#E1F5EE', sort_order: 1, council_id: 'c_a' },
    { id: 'pf_bv', key: 'vision', kind: 'vision', name_ar: 'محفظة رؤية باء', color: '#3C3489', bg_color: '#EEEDFE', sort_order: 1, council_id: 'c_b' }],
  concepts: [{ id: 'k_a', name: 'خط ألف', entity_type: 'مفهوم', portfolio_id: 'pf_ag', council_id: 'c_a', is_active: true }],
  products: [], initiatives: [],
  projects: [{ id: 'p_a', name: 'مشروع ألف', entity_type: 'مشروع', parent_id: 'k_a', is_active: true }],
  tasks: [
    { id: 't_item', title: 'مهمة مشروع ألف', link_level: 'item', link_id: 'p_a', due_date: today, done: false, confidence: 'confirmed', source: 'manual', is_new: false, history: [] },
    { id: 't_pfb', title: 'مهمة محفظة باء', link_level: 'portfolio', link_id: 'pf_bv', due_date: today, done: false, confidence: 'confirmed', source: 'manual', is_new: false, history: [] }],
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
const badgeOf = (page, sel, title) => S(page, ([s, t]) => {
  const li = [...document.querySelectorAll(s)].find(x => x.innerText.includes(t));
  const b = li?.querySelector('.tk-pf');
  return b ? { pf: b.dataset.pf, text: b.innerText.trim() } : null;
}, [sel, title]);

/* ─── السيناريوهات ─────────────────────────────────────────── */
async function s1(page) {
  console.log(`${TAG} (1) مهمة على الكيان بالافتراضي تأسيس`);
  await gotoHash(page, '#org?o=o_a');
  check(await page.waitForSelector('.og-tasks #og-task-add', { timeout: 6000 }).then(() => true, () => false), '«مهام الكيان» ونموذج الإضافة ظاهران');
  check(await page.locator('#og-task-add select[name=pf]').inputValue() === 'founding', 'المنتقي افتراضه تأسيس');
  await page.locator('#og-task-add input[name=title]').fill('مهمة الكيان الأولى');
  await page.locator('#og-task-add button[type=submit]').click();
  await page.waitForTimeout(700);
  const b = await badgeOf(page, '[data-og-own] .og-task', 'مهمة الكيان الأولى');
  /* T3: داخل نطاق «كيان ألف» تُحذف لاحقته من الشارة؛ في «مهامي» بالقمة تبقى (s3) */
  check(b?.pf === 'founding' && /🏗/.test(b.text) && /تأسيس/.test(b.text) && !/كيان ألف/.test(b.text), 'الشارة «🏗 تأسيس» بلا لاحقة الكيان داخل نطاقه', JSON.stringify(b));
  const row = await S(page, () => window.__mw.store.tasks.find(t => t.title === 'مهمة الكيان الأولى'));
  check(row?.link_level === 'org' && row.link_id === 'o_a' && row.pf_kind === 'founding', 'المحفوظ: link_level=org و pf_kind=founding', JSON.stringify(row && { l: row.link_level, i: row.link_id, k: row.pf_kind }));
  const tree = await page.locator('.og-task-tree summary').innerText().catch(() => '');
  check(/\(1\)/.test(tree), 'شجرة الكيان: مهمة مشروعه ضمن «ومن مجالسه…»', tree);
}

async function s2(page) {
  console.log(`${TAG} (2) تغيير النوع إلى نمو`);
  const id = await S(page, () => window.__mw.store.tasks.find(t => t.title === 'مهمة الكيان الأولى')?.id);
  await page.locator(`[data-og-own] select[data-pfk="${id}"]`).selectOption('growth');
  await page.waitForTimeout(700);
  const b = await badgeOf(page, '[data-og-own] .og-task', 'مهمة الكيان الأولى');
  check(b?.pf === 'growth' && /🌱/.test(b.text) && /نمو/.test(b.text) && !/كيان ألف/.test(b.text), 'الشارة صارت «🌱 نمو» (بلا لاحقة داخل الكيان)', JSON.stringify(b));
}

async function s3(page) {
  console.log(`${TAG} (3) الشارة في «مهامي»`);
  await gotoHash(page, '#tasks?f_o=');   /* «الكل» صريحاً: شريط المستوى يتذكر الكيان المزار */
  await page.waitForSelector('.tk-row', { timeout: 6000 });
  const a = await badgeOf(page, '.tk-row', 'مهمة الكيان الأولى');
  const i = await badgeOf(page, '.tk-row', 'مهمة مشروع ألف');
  const v = await badgeOf(page, '.tk-row', 'مهمة محفظة باء');
  const want = TAG.includes('390') ? 'founding' : 'growth';
  check(a?.pf === want && /كيان ألف/.test(a.text), `مهمة الكيان: ${want} · كيان ألف`, JSON.stringify(a));
  check(i?.pf === 'growth' && /نمو · كيان ألف/.test(i.text), 'مهمة العمل ترث نمو من محفظتها', JSON.stringify(i));
  check(v?.pf === 'vision' && /رؤية · كيان باء/.test(v.text), 'مهمة المحفظة: رؤية · كيان باء', JSON.stringify(v));
  const all = await S(page, () => [...document.querySelectorAll('.tk-row')].every(r => r.querySelector('.tk-pf')));
  check(all, 'كل صف مهمة يحمل شارة المحفظة');
}

async function s4(page) {
  console.log(`${TAG} (4) فلتر «المحفظة» ويبقى بعد التحميل`);
  await page.locator('#tk-filters [data-g="pf"]').click();
  await page.locator('#tk-filters input[data-gk="pf"][value="vision"]').check();
  await page.waitForTimeout(500);
  await page.locator('[data-pop="pf"] [data-done]').click();
  await page.waitForTimeout(400);
  const hash = await S(page, () => location.hash);
  check(/fs_pf=vision/.test(hash), 'الفلتر في الرابط (fs_pf=vision)', hash);
  const titles = () => S(page, () => [...document.querySelectorAll('.tk-row .tk-title')].map(x => x.innerText));
  let t = await titles();
  check(t.length === 1 && /محفظة باء/.test(t[0]), 'رؤية وحدها: مهمة محفظة باء', t.join('، '));
  await reload(page);
  t = await titles();
  check(t.length === 1 && /محفظة باء/.test(t[0]) && /fs_pf=vision/.test(await S(page, () => location.hash)), 'الفلتر باقٍ بعد إعادة التحميل', t.join('، '));
}

async function s5(page) {
  console.log(`${TAG} (5) شريط المستوى بالكيان يعرض شجرته كلها`);
  await gotoHash(page, '#tasks?f_o=o_a');
  await page.waitForSelector('.tk-row', { timeout: 6000 });
  const t = await S(page, () => [...document.querySelectorAll('.tk-row .tk-title')].map(x => x.innerText).sort());
  check(t.length === 2 && t.some(x => /الكيان الأولى/.test(x)) && t.some(x => /مشروع ألف/.test(x)), 'كيان ألف: مهمته ومهمة مشروعه', t.join('، '));
  check(!t.some(x => /محفظة باء/.test(x)), 'لا مهام كيان باء');
  /* مهمة منظومة قيمة ظاهرة تحت نطاق الكيان، ومهمة كيان باء محجوبة تحت مجالس كيان ألف */
  await S(page, async () => {
    const s = window.__mw.store;
    await s.taskCreate({ title: 'مهمة منظومة قيمة', link_level: 'cmo', link_id: null, due_date: null });
    await s.taskCreate({ title: 'مهمة كيان باء', link_level: 'org', link_id: 'o_b', due_date: null });
  });
  await gotoHash(page, '#tasks?f_o=o_a');
  const tc = await S(page, () => [...document.querySelectorAll('.tk-row .tk-title')].map(x => x.innerText));
  check(tc.some(x => /منظومة قيمة/.test(x)) && !tc.some(x => /كيان باء/.test(x)), 'منظومة قيمة ظاهرة تحت نطاق الكيان، وكيان باء لا', tc.join('، '));
  await gotoHash(page, '#tasks?f_o=&f_c=c_a,c_a2');
  const tm = await S(page, () => [...document.querySelectorAll('.tk-row .tk-title')].map(x => x.innerText));
  check(tm.some(x => /الكيان الأولى/.test(x)) && !tm.some(x => /كيان باء/.test(x)), 'f_c=c_a,c_a2: مهمة كيان ألف ظاهرة ومهمة كيان باء محجوبة', tm.join('، '));
  await S(page, async () => { const s = window.__mw.store; for (const t of s.tasks.filter(t => /منظومة قيمة|كيان باء/.test(t.title))) await s.taskRemove(t.id); });
  await gotoHash(page, '#tasks?node=org%3Ao_b&f_o=');
  const t2 = await S(page, () => [...document.querySelectorAll('.tk-row .tk-title')].map(x => x.innerText));
  check(t2.length === 1 && /محفظة باء/.test(t2[0]), 'نطاق #tasks?node=org:o_b: شجرة كيان باء', t2.join('، '));
}

async function s7(page) {
  console.log(`${TAG} (7) مهمة الكيان المستحقة اليوم في «مهامك اليوم»`);
  const r = await S(page, async () => {
    const m = await import('/js/components/cockpit.js');
    const s = window.__mw.store;
    const id = String(s.tasks.find(t => t.title === 'مهمة الكيان الأولى')?.id);
    const has = (lv) => { const x = m.cockpitModel(s, {}, lv); return { in: x.needs.all.some(n => n.type === 'task' && n.ref === id), eq: x.counts.need === x.pulse.need.length }; };
    return { top: has({ orgId: null, brandId: null }), a: has({ orgId: 'o_a', brandId: null }), b: has({ orgId: 'o_b', brandId: null }) };
  });
  check(r.top.in && r.a.in, 'تظهر في القمة وفي مستوى كيانها', JSON.stringify(r));
  check(!r.b.in, 'ولا تظهر في مستوى كيان آخر');
  check(r.top.eq && r.a.eq && r.b.eq, 'العدد = طول القائمة (L5)');
}

async function s6(page) {
  console.log(`${TAG} (6) المشاهد لا يضيف مهمة على الكيان`);
  await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'viewer', rows: [{ org_id: 'o_a', role: null }], all_councils: false })));
  await reload(page, '#org?o=o_a');
  await page.waitForSelector('.og-tasks', { timeout: 6000 }).catch(() => {});
  check(await page.locator('#og-task-add').count() === 0, 'لا نموذج إضافة للمشاهد');
  check(await page.locator('[data-og-task-ro]').count() === 1, 'سطر «للمالك ولمحرري مجالسه»');
  const err = await S(page, async () => {
    try { await window.__mw.store.taskCreate({ title: 'محاولة', link_level: 'org', link_id: 'o_a' }); return ''; } catch (e) { return String(e.message || e); }
  });
  check(/صلاحية/.test(err), 'المحوّل المحلي يرفض الكتابة كالخادم', err);
  await page.evaluate(() => localStorage.removeItem('mw-local-access'));
  await reload(page, '#org?o=o_a');
}

async function s8(page) {
  console.log(`${TAG} (8) 390px: لا تمرير أفقي`);
  for (const h of ['#org?o=o_a', '#tasks?f_o=', '#tasks?f_o=&fs_pf=founding']) {
    await gotoHash(page, h);
    await page.waitForTimeout(300);
    check(await noHScroll(page), `لا تمرير أفقي في ${h}`);
  }
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}]`;
    console.log(`\n${TAG} ─────────`);
    const ctx = await browser.newContext({ viewport: vp, locale: 'ar' });
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* R2: الفحص يمرّن أدوات «التشغيل» (الصفحات في «القيادة» ملخص للقراءة) */
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#tasks`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    const steps = vp.width === 390 ? [s1, s3, s8] : [s1, s2, s3, s4, s5, s7, s6];
    for (const s of steps) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    else ok('لا أخطاء JavaScript');
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص مهام الكيان (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص مهام الكيان سليم.');
