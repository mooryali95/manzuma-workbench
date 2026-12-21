/**
 * tests/e2e/readiness.e2e.mjs  (S5 · جاهزية التشغيل · E8/م8)
 *  (a) الأعمال اليتيمة في «الإدارة ← البيانات»: أب محذوف نهائياً (مفهوم أو محفظة مُسندة)، لا ما تحت مفهوم مؤرشف ولا ما على
 *      مستوى المجلس؛ تحديد الكل ← «أصلح المحدد» ← معاينة «سيُؤرشف 3» ← الأرشفة (لا حذف) ← «تراجع» يعيد الحال والموقوف موقوفاً.
 *  (b) «الصلاحيات ← الجاهزية»: الحكم «غير جاهز» بالعدد، جدول المستخدمين (يفقد/يكتسب) وجدول المجالس،
 *      «امنح…» يسدّ فجوة بمعاينة ثم منحة مسجّلة بالسبب، ويُعاد الحساب.
 *  (c) التفعيل وهو «غير جاهز»: تحذير وكلمة «تفعيل» مطلوبة حرفياً (الخاطئة تُرفض)، ثم المعاينة والتفعيل
 *      والسبب «على علم» في السجل، و«تراجع» يطفئه.
 *  (d) غير المالك: لا تحديد ولا «أصلح المحدد» في البيانات، ولا تبويب «الصلاحيات».
 *  (e) 390px: لا تمرير أفقي في البيانات والجاهزية. ولا أخطاء JavaScript.
 *   node tests/e2e/readiness.e2e.mjs      (يحتاج playwright)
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

/* ─── البيانات: مجلس ومحفظة، مفهوم حي (السطر الافتراضي) ومفهوم مؤرشف، وثلاثة أيتام وعمل سليم؛
       محرر بدور قديم بلا منح (يفقد عند التفعيل)، ومشاهد بمنحة مطابقة (تكافؤ) ─── */
const FIXTURE = {
  councils: [{ id: 'council_a', name_ar: 'مجلس الجاهزية', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' }],
  portfolios: [{ id: 'pf_a', key: 'a', name_ar: 'محفظة الجاهزية', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_a' }],
  concepts: [
    { id: 'k1', name: 'السطر الحي', entity_type: 'مفهوم', portfolio_id: 'pf_a', council_id: 'council_a', is_active: true, is_default_line: true },
    { id: 'k_arch', name: 'مفهوم مؤرشف', entity_type: 'مفهوم', portfolio_id: 'pf_a', council_id: 'council_a', is_active: true, status: 'archived', archived_at: '2026-10-01T00:00:00Z' }],
  products: [], initiatives: [],
  projects: [
    { id: 'w1', name: 'عمل سليم', entity_type: 'مشروع', parent_id: 'k1', is_active: true, status: 'active' },
    { id: 'h1', name: 'تحت مفهوم مؤرشف', entity_type: 'مشروع', parent_id: 'k_arch', is_active: true, status: 'active' },
    { id: 'h2', name: 'على مستوى المجلس', entity_type: 'مشروع', council_id: 'council_a', is_active: true, status: 'active' },
    { id: 'o1', name: 'يتيم محفظته محذوفة', entity_type: 'مشروع', portfolio_override_id: 'pf_gone', is_active: true, status: 'active' },
    { id: 'o2', name: 'يتيم أبوه محذوف', entity_type: 'مشروع', parent_id: 'k_gone', is_active: true, status: 'active' },
    { id: 'o3', name: 'يتيم آخر أبوه محذوف', entity_type: 'مشروع', parent_id: 'k_gone2', is_active: true, status: 'paused' }],
  project_phases: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' },
    { user_id: 'u_ed', email: 'editor@local', role: 'editor' },
    { user_id: 'u_v', email: 'viewer@local', role: 'viewer' }],
  council_access: [{ user_id: 'u_ed', council_id: 'council_a', role: 'editor' }, { user_id: 'u_v', council_id: 'council_a', role: 'viewer' }],
  grants: [{ id: 1, user_id: 'u_v', scope_type: 'council', scope_id: 'council_a', role: 'viewer', cap: null, effect: 'allow',
    expires_at: null, reason: 'بذرة', granted_by: 'local', created_at: '2026-11-02T09:00:00Z', source: 'manual' }],
  grant_seq: 1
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
const formOrder = (page) => page.$$eval('.wb-concept[data-concept-id="c1"] .wb-forms > [data-order-key]', xs => xs.map(x => x.dataset.orderKey));
const memberOrder = (page) => page.$$eval('[data-formation-id="frm1"] [data-zone="members"] [data-order-key]', xs => xs.map(x => x.dataset.orderKey.split('|')[1]));
/* السحب بالفأرة من مقبض إلى قبل الهدف (عمودي) أو قبله في ترتيب القراءة (صف ملتف، من اليمين) */
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const proj = (s, id) => (s.projects || []).find(p => p.id === id) || {};
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function sa(page) {
  console.log(`${TAG} (a) الأعمال اليتيمة: التصنيف والإصلاح المتعدد والتراجع`);
  await gotoHash(page, '#admin?tab=data');
  await page.waitForSelector('[data-dh="orphans"]', { timeout: 5000 });
  const items = await page.locator('[data-dh="orphans"] [data-orphan]').evaluateAll(els => els.map(e => [e.dataset.orphan, e.dataset.reason, e.innerText]));
  check(J(items.map(i => [i[0], i[1]])) === J([['o3', 'concept_deleted'], ['o2', 'concept_deleted'], ['o1', 'portfolio_deleted']]),
    'ثلاثة أيتام بالسبب؛ لا ما تحت المؤرشف ولا ما على مستوى المجلس', J(items.map(i => i[0] + ':' + i[1])));
  check(items.every(i => /أرشفه، أو «انقل»/.test(i[2])), 'الإصلاح المقترح');
  const chips = await page.locator('[data-dh="orphan-reasons"]').innerText();
  check(/مفهومه محذوف نهائياً\s*2/.test(chips) && /محفظته المُسندة محذوفة نهائياً\s*1/.test(chips), 'شرائح الأسباب بالعدد', short(chips));
  check(await page.locator('[data-dh="orphan-fix"]').isDisabled(), '«أصلح المحدد» معطّل بلا تحديد');
  await page.locator('[data-dh="orphan-all"]').check();
  check((await page.locator('[data-dh="orphan-fix"]').innerText()).includes('(3)'), 'تحديد الكل يعدّ 3');
  await page.locator('[data-dh="orphan-fix"]').click();
  await page.waitForSelector('.modal[data-open="true"] [data-imp="diff"]', { timeout: 3000 });
  const pv = await page.locator('[data-imp="diff"]').innerText();
  check(pv.includes('سيُؤرشف 3') && pv.includes('لا يُحذف شيء') && pv.includes('يتيم محفظته محذوفة'), 'المعاينة: الملخص والأسماء', short(pv));
  check(proj(await LS(page), 'o1').status === 'active', 'المعاينة لا تغيّر شيئاً');
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(700);
  let s = await LS(page);
  check(['o1', 'o2', 'o3'].every(id => proj(s, id).status === 'archived'), 'أُرشفت الثلاثة', J(['o1', 'o2', 'o3'].map(id => proj(s, id).status)));
  check(['o1', 'o2', 'o3', 'h1', 'h2'].every(id => proj(s, id).id && !proj(s, id).deleted_at) && proj(s, 'h1').status === 'active', 'لا حذف، والسليم لم يُمسّ');
  check(await page.locator('[data-dh="orphans"] [data-orphan]').count() === 0, 'القائمة فارغة بعد الإصلاح');
  await page.locator('.toast-undo .tu-btn').first().click();
  await page.waitForTimeout(900);
  s = await LS(page);
  check(proj(s, 'o1').status === 'active' && proj(s, 'o2').status === 'active' && proj(s, 'o3').status === 'paused', '«تراجع» يعيد الدفعة (والموقوف موقوفاً)', J(['o1', 'o2', 'o3'].map(id => proj(s, id).status)));
  check(await page.locator('[data-dh="orphans"] [data-orphan]').count() === 3, 'عادت الثلاثة إلى القائمة');
  const ov = await overflow(page); check(ov <= 0, 'البيانات بلا تمرير أفقي', `${ov}px`);
}

async function sb(page) {
  console.log(`${TAG} (b) تقرير الجاهزية وسدّ فجوة`);
  await gotoHash(page, '#admin?tab=access&sub=ready');
  await page.waitForSelector('[data-pc="verdict"]', { timeout: 5000 });
  const v = page.locator('[data-pc="verdict"]');
  check(await v.getAttribute('data-ready') === 'false' && /غير جاهز: 1 مستخدماً سيفقدون 3 صلاحية/.test(await v.innerText()), 'الحكم «غير جاهز» بالعدد', short(await v.innerText()));
  const ut = await page.locator('[data-pc="ready-users"]').innerText();
  check(ut.includes('editor@local') && !ut.includes('viewer@local'), 'جدول المستخدمين: المحرر وحده (المشاهد متكافئ)', short(ut));
  const ct = await page.locator('[data-pc="ready-councils"]').innerText();
  check(ct.includes('مجلس الجاهزية'), 'جدول المجالس بالاسم', short(ct));
  const n0 = await page.locator('[data-gap]').count();
  check(n0 === 3, '«امنح…» لكل فجوة', String(n0));
  await page.locator('[data-gap]').first().click();
  await page.waitForSelector('.modal[data-open="true"] [data-imp="diff"]', { timeout: 3000 });
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(700);
  const s = await LS(page);
  const g = (s.grants || []).find(x => x.user_id === 'u_ed');
  check(!!g && g.reason === 'سدّ فجوة جاهزية مركز الصلاحيات' && g.effect === 'allow', 'منحة مسجّلة بالسبب', J(g));
  check(await page.locator('[data-gap]').count() < n0, 'أُعيد الحساب: فجوات أقل', String(await page.locator('[data-gap]').count()));
  const ov = await overflow(page); check(ov <= 0, 'الجاهزية بلا تمرير أفقي', `${ov}px`);
  await page.locator('.toast-undo .tu-btn').first().click();
  await page.waitForTimeout(600);
  check(!((await LS(page)).grants || []).some(x => x.user_id === 'u_ed'), '«تراجع» يسحب المنحة');
}

async function sc(page) {
  console.log(`${TAG} (c) التفعيل وهو «غير جاهز»: الكلمة المكتوبة`);
  await gotoHash(page, '#admin?tab=access&sub=ready');
  await page.waitForSelector('[data-pc="switch"]', { timeout: 5000 });
  await page.locator('[data-pc="switch"]').click();
  await page.waitForSelector('.modal[data-open="true"] [data-pc="gate"]', { timeout: 3000 });
  check((await page.locator('[data-pc="gate"]').innerText()).includes('غير جاهز'), 'تحذير «غير جاهز» في نافذة التفعيل');
  await page.locator('.modal [data-name="reason"]').fill('بدء التشغيل');
  await page.locator('.modal [data-name="word"]').fill('نعم');
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(300);
  check(await page.locator('.modal[data-open="true"] [data-name="word"]').count() === 1 && !(await LS(page)).settings?.caps_enforce, 'الكلمة الخاطئة تُرفض ولا يتغيّر شيء');
  await page.locator('.modal [data-name="word"]').fill('تفعيل');
  await page.locator('#modal-confirm').click();
  await page.waitForSelector('.modal[data-open="true"] [data-imp="diff"]', { timeout: 3000 });
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(600);
  const s = await LS(page);
  check(s.settings?.caps_enforce === true && /على علم: غير جاهز/.test(s.grant_log.at(-1).reason), 'فُعّل والسبب «على علم» في السجل', short(s.grant_log.at(-1)?.reason));
  await page.locator('.toast-undo .tu-btn').first().click();
  await page.waitForTimeout(600);
  check((await LS(page)).settings?.caps_enforce === false, '«تراجع» يطفئ المفتاح');
}

async function sd(page) {
  console.log(`${TAG} (d) غير المالك`);
  const r = await page.evaluate(async () => {
    const m = await import('/js/views/admin.js');
    const { store, router } = window.__manzuma;
    const root = document.getElementById('app-root');
    m.renderAdmin(root, store, router, { tab: 'data' }, { isOwner: false, canWrite: true, canSee: () => true, user: { email: 'w@x' } });
    await new Promise(res => setTimeout(res, 300));
    return { picks: root.querySelectorAll('[data-dh="orphan-pick"]').length, fix: root.querySelectorAll('[data-dh="orphan-fix"]').length,
      list: root.querySelectorAll('[data-dh="orphans"] [data-orphan]').length, access: !!root.querySelector('a[href*="tab=access"]') };
  });
  check(r.list === 3 && !r.picks && !r.fix, 'يرى الأيتام بأسبابها ولا يصلح', J(r));
  check(!r.access, 'لا تبويب «الصلاحيات»', J(r));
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
if (failures.length) { console.error(`\nفشل فحص الجاهزية (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الجاهزية سليم.');
