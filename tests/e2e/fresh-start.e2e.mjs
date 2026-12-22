/**
 * tests/e2e/fresh-start.e2e.mjs  (H0 · البداية الجديدة ومكتبة الأرشيف)
 *  (a) «الإدارة ← البيانات»: بطاقة البداية الجديدة بالملخص؛ الكلمة الخاطئة تُرفض؛ «ابدأ من جديد» ← معاينة ← لقطة مرجعية
 *      لكل مجلس + أرشفة المحتوى بدفعة fresh-<اليوم> (لا حذف)، والهيكل (الكيانات والمجالس والمحافظ والخط الافتراضي) باقٍ.
 *  (b) «📚 مكتبة الأرشيف»: البطاقات بالكيان ثم النوع، الفلاتر في الرابط وبقاؤها بعد التحميل، القارئ بالنص كما كُتب،
 *      «استورد…» إلى محفظة في كيان آخر بالمراحل والمهام: نسخة جديدة بـimported_from والأصل باقٍ في المكتبة، وشارة «مستورد»،
 *      و«تراجع» يحذف النسخة.
 *  (c) «استرجع كل شيء» يعيد الدفعة كاملة.
 *  (d) غير المالك لا يرى البطاقة؛ 390px بلا تمرير أفقي؛ ولا أخطاء JavaScript.
 *   node tests/e2e/fresh-start.e2e.mjs      (يحتاج playwright)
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

/* ─── البيانات: كيانان (منظومة وCMO) بمجلس ومحفظة لكلٍّ، ومفهوم ورشة بمبادرة، ومشروع بمراحل ومهمة ─── */
const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_c', name_ar: 'CMO', kind: 'company', sort_order: 2, is_active: true }],
  councils: [{ id: 'council_m', name_ar: 'المجلس التنفيذي', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'org_m' },
    { id: 'council_c', name_ar: 'المجلس التأسيسي', icon: '🏛', color: '#085041', sort_order: 20, is_active: true, status: 'active', org_id: 'org_c' }],
  portfolios: [{ id: 'pf_m', key: 'm', name_ar: 'محفظة النمو', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_m' },
    /* P1b: محفظتان في مجلس واحد: الاستيراد يسأل ولا يختار الأولى */
    { id: 'pf_m2', key: 'm2', name_ar: 'محفظة الرؤية', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 15, council_id: 'council_m' },
    { id: 'pf_c', key: 'c', name_ar: 'محفظة التأسيس', color: '#085041', bg_color: '#E1F5EE', sort_order: 20, council_id: 'council_c' }],
  concepts: [
    { id: 'dl_m', name: 'عام', entity_type: 'مفهوم', portfolio_id: 'pf_m', council_id: 'council_m', is_active: true, is_default_line: true },
    { id: 'k_ws', name: 'ورشة الأيتام', entity_type: 'مفهوم', portfolio_id: 'pf_m', council_id: 'council_m', is_active: true, status: 'active',
      description: 'مخرجات ورشة الأيتام\n\n- بناء الأهلية\n- الشراكات مع الجمعيات' }],
  products: [],
  initiatives: [{ id: 'i_ah', name: 'بناء الأهلية', entity_type: 'مبادرة', parent_id: 'k_ws', is_active: true, status: 'active', description: 'مبادرة لبناء أهلية الأيتام' }],
  projects: [{ id: 'j_pl', name: 'منصة الرعاية', entity_type: 'مشروع', parent_id: 'dl_m', portfolio_override_id: 'pf_m', is_active: true, status: 'active', description: 'مشروع منصة الرعاية' }],
  project_phases: [{ id: 'ph1', item_id: 'j_pl', name_ar: 'التحليل', start_date: '2027-01-05', end_date: '2027-02-10', status: 'completed', progress: 100, sort_order: 1 },
    { id: 'ph2', item_id: 'j_pl', name_ar: 'الإطلاق', is_milestone: true, start_date: '2027-03-01', end_date: '2027-03-01', status: 'not_started', sort_order: 2 }],
  tasks: [{ id: 't1', title: 'تواصل مع الجمعية', link_level: 'item', link_id: 'j_pl', done: false, confidence: 'confirmed', source: 'manual', is_new: false, history: [] }],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};

/* ─── أدوات ────────────────────────────────────────────────── */
const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const J = (x) => JSON.stringify(x);

async function gotoHash(page, h) {
  await page.evaluate(x => { location.hash = x; }, h);
  await page.waitForTimeout(500);
}
async function reload(page, h) {
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  if (h) await gotoHash(page, h);
  await page.waitForTimeout(300);
}
async function closeAll(page) {
  for (let i = 0; i < 3; i++) {
    if (!(await page.locator('.os-sheet, .modal[data-open="true"]').count())) return;
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  }
}
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const row = (s, tb, id) => (s[tb] || []).find(p => p.id === id) || {};
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const ARCH = [['concepts', 'k_ws'], ['initiatives', 'i_ah'], ['projects', 'j_pl']];

async function sa(page) {
  console.log(`${TAG} (a) البداية الجديدة: الحفظ المرجعي والتفريغ`);
  await gotoHash(page, '#admin?tab=data');
  await page.waitForSelector('[data-fs="card"]', { timeout: 5000 });
  const sum = await page.locator('[data-fs="summary"]').innerText();
  check(/مفهوم/.test(sum) && /2 أعمال/.test(sum) && /لا يُحذف شيء/.test(sum), 'الملخص بالأعداد', short(sum));
  await page.locator('[data-fs="start"]').click();
  await page.waitForSelector('.modal[data-open="true"]', { timeout: 3000 });
  await page.locator('.modal[data-open="true"] [data-name="word"]').fill('ابدأ');
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(400);
  check(await page.locator('.modal[data-open="true"]').count() === 1 && row(await LS(page), 'projects', 'j_pl').status === 'active', 'الكلمة الخاطئة تُرفض ولا يتغيّر شيء');
  await page.locator('.modal[data-open="true"] [data-name="word"]').fill('ابدأ من جديد');
  await page.locator('#modal-confirm').click();
  await page.waitForSelector('.modal[data-open="true"] [data-imp="diff"]', { timeout: 3000 });
  const pv = await page.locator('[data-imp="diff"]').innerText();
  check(/تبقى كما هي/.test(pv) && /لا يُحذف شيء/.test(pv), 'المعاينة: ما يُؤرشف وما يبقى', short(pv));
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(1800);
  const s = await LS(page);
  const batch = row(s, 'projects', 'j_pl').archived_batch;
  check(/^fresh-\d{4}-\d{2}-\d{2}$/.test(batch || ''), 'دفعة fresh-<اليوم>', String(batch));
  check(ARCH.every(([t, id]) => row(s, t, id).status === 'archived' && row(s, t, id).archived_batch === batch && !row(s, t, id).deleted_at), 'أُرشف المحتوى كله بالدفعة نفسها، بلا حذف');
  check(row(s, 'concepts', 'dl_m').status !== 'archived' && (s.portfolios || []).length === 3 && (s.councils || []).every(c => c.status === 'active') && (s.orgs || []).length === 2, 'الهيكل باقٍ: الكيانات والمجالس والمحافظ والخط الافتراضي');
  check((s.phase_kinds === undefined || true) && (s.project_phases || []).length === 2 && (s.tasks || []).length === 1, 'المراحل والمهام محفوظة (تُخفى مع أعمالها)');
  const refs = (s.snaps || []).filter(x => /مرجع ما قبل البداية الجديدة/.test(x.name));
  check(refs.length === 2 && new Set(refs.map(r => r.scope_id)).size === 2, 'لقطة مرجعية لكل مجلس', String(refs.length));
  const live = await page.evaluate(() => { const st = window.__manzuma.store; return ['initiatives', 'projects'].reduce((a, t) => a + (st.state[t] || []).length, 0); });
  check(live === 0, 'المساحة فارغة من الأعمال', String(live));
  check(await page.locator('[data-fs="batches"] [data-fs="restore"]').count() === 1, '«استرجع كل شيء» ظاهر بأيام التراجع');
  check(await page.locator('[data-fs="start"]').isDisabled(), 'لا شيء آخر للتفريغ');
}

async function sb(page) {
  console.log(`${TAG} (b) مكتبة الأرشيف: الفلاتر والقارئ والاستيراد والتراجع`);
  await gotoHash(page, '#admin?tab=archive&sub=library');
  await page.waitForSelector('[data-lib-card]', { timeout: 5000 });
  const cards = await page.locator('[data-lib-card]').evaluateAll(els => els.map(e => e.dataset.libCard));
  check(J(cards.slice().sort()) === J(['concepts:k_ws', 'initiatives:i_ah', 'projects:j_pl']), 'ثلاث بطاقات', J(cards));
  const groups = await page.locator('[data-lib-org-group]').evaluateAll(els => els.map(e => e.dataset.libOrgGroup));
  check(J(groups) === J(['org_m']), 'مجمّعة بالكيان', J(groups));
  const kinds = await page.locator('[data-lib-kind-group]').evaluateAll(els => els.map(e => e.dataset.libKindGroup));
  check(J(kinds) === J(['concept', 'initiative', 'project']), 'ثم بالنوع', J(kinds));
  await page.locator('[data-lib-kind="project"]').click();
  await page.waitForTimeout(500);
  check(page.url().includes('lk=project') && await page.locator('[data-lib-card]').count() === 1, 'فلتر النوع في الرابط', page.url());
  await reload(page);
  await page.waitForSelector('[data-lib-card]', { timeout: 5000 });
  check(await page.locator('[data-lib-card]').count() === 1 && await page.locator('[data-lib-kind="project"]').getAttribute('aria-pressed') === 'true', 'الفلتر باقٍ بعد التحميل');
  await page.locator('[data-lib="clear"]').click();
  await page.waitForTimeout(500);
  await page.locator('[data-lib="q"]').fill('الاهليه');
  await page.waitForTimeout(900);
  const q = await page.locator('[data-lib-card]').evaluateAll(els => els.map(e => e.dataset.libCard));
  check(q.includes('initiatives:i_ah') && q.includes('concepts:k_ws') && !q.includes('projects:j_pl'), 'البحث يطبّع الهمزة والتاء ويبحث في النص', J(q));
  await page.locator('[data-lib="clear"]').click();
  await page.waitForTimeout(500);
  const ws = page.locator('[data-lib-card="concepts:k_ws"]');
  await ws.locator('summary').click();
  const doc = await ws.locator('[data-lib="doc"]').innerHTML();
  check(/<li>بناء الأهلية<\/li>/.test(doc) && /<p>مخرجات ورشة الأيتام<\/p>/.test(doc), 'القارئ: الفقرات والنقاط كما كُتبت', short(doc, 300));
  /* الاستيراد إلى CMO بالمراحل والمهام */
  await page.locator('[data-lib-card="projects:j_pl"] [data-lib="import"]').click();
  await page.waitForSelector('.modal[data-open="true"] [data-name="pf"]', { timeout: 3000 });
  /* P1b: الأصل من «منظومة» وفيها محفظتان: «اختر المحفظة…» إلزامية، ومحافظ كيانه أولاً */
  const pfSel = page.locator('.modal[data-open="true"] [data-name="pf"]');
  const pfOpts = () => pfSel.locator('option').evaluateAll(xs => xs.map(x => x.value));
  check(await pfSel.inputValue() === '' && (await pfOpts()).slice(0, 3).sort().join() === ',pf_m,pf_m2' && (await pfOpts()).at(-1) === 'pf_c', 'أكثر من محفظة تصلح: الاختيار لك، ومحافظ كيان الأصل أولاً', J(await pfOpts()));
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(300);
  check(await pfSel.getAttribute('aria-invalid') === 'true' && await page.locator('[data-imp="diff"]').count() === 0, 'بلا محفظة: يُرفض والخطأ على الحقل');
  await pfSel.selectOption('pf_c');
  const tasksBox = page.locator('.modal[data-open="true"] [data-checks="take"] input[value="tasks"]');
  await tasksBox.check();
  await page.locator('#modal-confirm').click();
  await page.waitForSelector('.modal[data-open="true"] [data-imp="diff"]', { timeout: 3000 });
  const ipv = await page.locator('[data-imp="diff"]').innerText();
  check(/سيُنشأ 1 عمل و2 مرحلة و1 مهمة/.test(ipv) && /CMO/.test(ipv), 'معاينة الاستيراد', short(ipv));
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(1200);
  let s = await LS(page);
  const copy = (s.projects || []).find(p => p.imported_from === 'projects:j_pl' && !p.deleted_at);
  check(!!copy && copy.status !== 'archived' && copy.name === 'منصة الرعاية' && copy.portfolio_override_id === 'pf_c', 'نسخة جديدة في محفظة CMO بأصلها', J(copy && { st: copy.status, pf: copy.portfolio_override_id }));
  check(row(s, 'projects', 'j_pl').status === 'archived', 'الأصل باقٍ في الأرشيف');
  const ph = (s.project_phases || []).filter(p => copy && p.item_id === copy.id);
  check(ph.length === 2 && ph.every(p => p.status === 'not_started'), 'المراحل نُسخت وعادت «لم يبدأ»', J(ph.map(p => p.status)));
  const tk = (s.tasks || []).filter(t => copy && t.link_id === copy.id);
  check(tk.length === 1 && tk[0].done === false, 'المهمة نُسخت غير منجزة');
  check(await page.locator('[data-lib-card="projects:j_pl"]').count() === 1, 'البطاقة ما زالت في المكتبة');
  await gotoHash(page, `#item?id=${copy?.id}`);
  check(await page.locator('[data-imported]').count() === 1, 'شارة «مستورد من الأرشيف» في صفحة العمل');
  await gotoHash(page, '#admin?tab=archive&sub=library');
  await page.waitForSelector('[data-lib-card]', { timeout: 5000 });
  /* استيراد ثانٍ ثم «تراجع» */
  await page.locator('[data-lib-card="initiatives:i_ah"] [data-lib="import"]').click();
  await page.waitForSelector('.modal[data-open="true"] [data-name="pf"]', { timeout: 3000 });
  check(await pfSel.inputValue() === '', 'والمبادرة تحت مفهوم: الاختيار لك أيضاً');
  await pfSel.selectOption('pf_m');
  await page.locator('#modal-confirm').click();
  await page.waitForSelector('.modal[data-open="true"] [data-imp="diff"]', { timeout: 3000 });
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(1000);
  s = await LS(page);
  const c2 = (s.initiatives || []).find(p => p.imported_from === 'initiatives:i_ah' && !p.deleted_at);
  check(!!c2, 'استُورد الثاني');
  await page.locator('.toast-undo .tu-btn').last().click();
  await page.waitForTimeout(900);
  s = await LS(page);
  check(!(s.initiatives || []).some(p => p.imported_from === 'initiatives:i_ah' && !p.deleted_at), '«تراجع» يحذف النسخة');
  /* P1b: أصل من CMO (محفظة واحدة) ← محفظته مختارة؛ وأصول من كيانين معاً ← الاختيار لك */
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('manzuma_wb_v4')); d.projects.push({ id: 'j_c', name: 'أرشيف المكتب', entity_type: 'مشروع', portfolio_override_id: 'pf_c', is_active: true, status: 'archived' }); localStorage.setItem('manzuma_wb_v4', JSON.stringify(d)); });
  await reload(page);
  const dismiss = async () => { await page.locator('#modal-cancel').click(); await page.waitForTimeout(300); };
  await page.locator('[data-lib-card="projects:j_c"] [data-lib="import"]').click();
  await pfSel.waitFor({ timeout: 3000 });
  check(await pfSel.inputValue() === 'pf_c', 'محفظة واحدة في كيان الأصل: مختارة', await pfSel.inputValue());
  await dismiss();
  for (const k of ['projects:j_c', 'projects:j_pl']) await page.locator(`[data-lib="pick"][value="${k}"]`).check();
  await page.locator('[data-lib="import-many"]').click();
  await pfSel.waitFor({ timeout: 3000 });
  check(await pfSel.inputValue() === '', 'أصول من كيانين: لا ترجيح', await pfSel.inputValue());
  await dismiss();
  const ov = await overflow(page); check(ov <= 0, 'المكتبة بلا تمرير أفقي', `${ov}px`);
}

async function sc(page) {
  console.log(`${TAG} (c) استرجع كل شيء`);
  await gotoHash(page, '#admin?tab=data');
  await page.waitForSelector('[data-fs="restore"]', { timeout: 5000 });
  await page.locator('[data-fs="restore"]').click();
  await page.waitForSelector('.modal[data-open="true"] [data-imp="diff"]', { timeout: 3000 });
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(1200);
  const s = await LS(page);
  check(ARCH.every(([t, id]) => row(s, t, id).status === 'active'), 'عاد المحتوى كله نشطاً', J(ARCH.map(([t, id]) => row(s, t, id).status)));
  check((s.projects || []).some(p => p.imported_from === 'projects:j_pl' && !p.deleted_at), 'المستورد بعد البداية يبقى');
  check(await page.locator('[data-fs="batches"]').count() === 0, 'لا دفعات باقية');
  const ov = await overflow(page); check(ov <= 0, 'البيانات بلا تمرير أفقي', `${ov}px`);
}

async function sd(page) {
  console.log(`${TAG} (d) غير المالك`);
  const r = await page.evaluate(async () => {
    const m = await import('/js/views/admin.js');
    const { store, router } = window.__manzuma;
    const root = document.getElementById('app-root');
    m.renderAdmin(root, store, router, { tab: 'data' }, { isOwner: false, canWrite: true, canSee: () => true, user: { email: 'w@x' } });
    await new Promise(res => setTimeout(res, 300));
    return { card: root.querySelectorAll('[data-fs="card"]').length };
  });
  check(r.card === 0, 'لا بطاقة «البداية الجديدة»', J(r));
  await gotoHash(page, '#workbench');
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
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('wb_nav_mode', 'ops');   /* T2: أفعال التعديل في «التشغيل»؛ «القيادة» تقرأ صفحاته بلا أفعال */
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#workbench`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of [sa, sb, sc, sd]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص البداية الجديدة (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص البداية الجديدة والمكتبة سليم.');
