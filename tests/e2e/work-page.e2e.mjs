/**
 * tests/e2e/work-page.e2e.mjs  (P3 «صفحة المنتج والمبادرة والمهام الموحدة»)
 *  (1) حالة المالك (المخطِّط 9%، سبعة مواعيد فائتة، لا مراحل، أربع مبادرات بلا خطة، لا مهام): «المتأخر 7» وأول اسم متأخر في الشاشة الأولى،
 *      و«الجاهز» يفسّر الـ9%، و«أظهر الباقي» في مكانه، ولا تمرير أفقي.
 *  (2) سطر المهمة: Enter يضيف وتبقى الكتابة، والمهمة ظاهرة في «المتبقي»، والإنجاز و«تراجع» وإعادة التحميل.
 *  (3) إعادة الرسم التلقائية لا تمسح المسودة ولا تطوي ما فُتح ولا تُضيّع التركيز.
 *  (4) المرحلة والمعلم على مبادرة: النموذج القصير، والإتمام و«تراجع»، والمعلم يسأل، والمراحل باقية بعد وصول خطة المخطِّط.
 *  (5) تبدّل الحاكم: أول مرحلة مفتوحة على عمل مربوط متأخر، ثم إتمامها.
 *  (6) المشروع: مهامك عليه، ومتأخرات خطته بأسمائها.
 *  (7) الروابط القديمة وأسماء التبويبات. (8) الصلاحيات والقيادة. (9) دون اتصال. (10) axe ولوحة المفاتيح.
 *   node tests/e2e/work-page.e2e.mjs      (يحتاج playwright و axe-core؛ PW_CHROMIUM لمسار متصفح محلي)
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { createRequire } from 'node:module';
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
const AXE_PATH = createRequire(import.meta.url).resolve('axe-core/axe.min.js', { paths: [ROOT, process.cwd()] });

const day = (d) => new Date(Date.now() + 3 * 3600e3 + d * 864e5).toISOString().slice(0, 10);
const NOW = new Date().toISOString();
const work = (id, name, type, x = {}) => ({ id, name, entity_type: type, parent_id: 'k', is_active: true, status: 'active', updated_at: NOW, ...x });
const FIXTURE = {
  councils: [{ id: 'cm', name_ar: 'المجلس التنفيذي', is_active: true, status: 'active', sort_order: 1 }, { id: 'c2', name_ar: 'مجلس آخر', is_active: true, status: 'active', sort_order: 2 }],
  portfolios: [{ id: 'pf', key: 'growth', name_ar: 'محفظة النمو', council_id: 'cm', sort_order: 1 }],
  concepts: [{ id: 'k', name: 'مفهوم', entity_type: 'مفهوم', portfolio_id: 'pf', council_id: 'cm', is_active: true, updated_at: NOW }],
  products: [work('pr', 'تأهيل القيادات الناشئة', 'منتج', { planner_project_id: 'P9' })],
  initiatives: [...['الشركاء', 'التدريب', 'المحتوى', 'الأثر'].map((n, i) => work('in' + i, 'مبادرة ' + n, 'مبادرة', { parent_item_id: 'pr' })),
    work('ie', 'مبادرة الاستقطاب', 'مبادرة'), work('il', 'مبادرة مربوطة', 'مبادرة', { planner_project_id: 'P8' })],
  projects: [work('pj', 'تنفيذ الدفعة', 'مشروع', { planner_project_id: 'P7' })],
  tasks: [], project_phases: [], decisions: [], individuals: [{ id: 'ind1', name_ar: 'سارة الأحمد' }], entities: [], formations: [], formation_members: [], formation_entities: [],
  item_members: [{ item_id: 'pj', user_id: 'local', role: 'pm' }]
};
const LATE = [269, 238, 207, 176, 145, 117, 86], NAMES = ['دراسة السوق', 'اعتماد الميزانية', 'عقد المدرّبين', 'تجهيز المنصة', 'حقيبة البرنامج', 'إطلاق التسجيل', 'التشغيل التجريبي'];
const pt = (id, name, end, percent, x = {}) => ({ id, name, level: 0, wbs: id, start: day(end - 30), finish: day(end), duration: 30, percent, critical: false, ...x });
const PLANS = [
  ['P9', { id: 'P9', name: 'خطة المنتج', tasks: NAMES.map((n, i) => pt('t' + i, n, -LATE[i], i ? 0 : 63)) }, 9],
  ['P8', { id: 'P8', name: 'خطة المبادرة', tasks: [pt('a1', 'كتابة المنهج', -20, 30), pt('a2', 'اختيار المدارس', -6, 0)] }, 15],
  ['P7', { id: 'P7', name: 'خطة الدفعة', tasks: [pt('b1', 'تسجيل المشاركين', -12, 60, { owner: 'خالد' }), pt('b2', 'التنفيذ', 40, 0)] }, 30]];

/* ─── أدوات ─── */
const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const J = (x) => JSON.stringify(x);
const T = (page, sel) => page.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/\s+/g, ' ').trim(), sel);
const N = (page, slot) => page.locator(`[data-slot="${slot}"] [data-wp-n]`).first().getAttribute('data-wp-n');
const top = (page, sel) => page.evaluate(s => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? [Math.round(r.top), Math.round(r.bottom)] : null; }, sel);
const over = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const focusAttr = (page) => page.evaluate(() => { const a = document.activeElement; return a && a !== document.body ? [...a.attributes].filter(x => x.name.startsWith('data-')).map(x => `${x.name}=${x.value}`)[0] || a.tagName : 'body'; });
const LS = (page, tb) => page.evaluate(t => JSON.parse(localStorage.getItem('manzuma_wb_v4'))[t] || [], tb);
const btn = (page, name) => page.getByRole('button', { name, exact: true });
async function until(page, fn, arg, ms = 5000) { return page.waitForFunction(fn, arg, { timeout: ms, polling: 60 }).then(() => true, () => false); }
const seen = (page, text, sel = '#app-root') => until(page, ([t, s]) => (document.querySelector(s)?.innerText || '').replace(/\s+/g, ' ').includes(t), [text, sel]);
const toast = (page, text) => until(page, t => [...document.querySelectorAll('.toast')].some(x => x.innerText.replace(/\s+/g, ' ').includes(t)), text);
const undo = async (page) => { await page.locator('.toast button').filter({ hasText: 'تراجع' }).last().click(); await page.waitForTimeout(350); };
async function go(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(450); }
async function plans(page) {
  await page.evaluate(pl => {
    const s = window.__manzuma.store;
    s.planData = new Map(pl.map(([k, v]) => [k, v])); s.plans = new Map(pl.map(([k, v, p]) => [k, { id: k, name: v.name, overall_pct: p }]));
    s._planPhases = new Map(); s._planDataAt = Date.now() + 1e9; s.emit();
  }, PLANS);
  await page.waitForTimeout(250);
}
async function open(browser, { w, h, mode = 'ops', seed = {}, hash = '#item?id=pr', withPlans = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', timezoneId: 'Asia/Riyadh' });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(([f, m]) => {
    if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', m); sessionStorage.setItem('seeded', '1'); }
  }, [{ ...FIXTURE, ...seed }, mode]);
  const page = await ctx.newPage();
  page.on('pageerror', e => fail('خطأ JavaScript: ' + e.message));
  await page.goto(`${base}/index.html${hash}`);
  await page.waitForSelector('.it-hero', { timeout: 15000 });
  if (withPlans) await plans(page);
  return { ctx, page };
}
async function reload(page) { await page.reload(); await page.waitForSelector('.it-hero', { timeout: 15000 }); await plans(page); }
/* حساب بدور: مرآة ما يفرضه الخادم */
const asRole = (page, role, writes = []) => page.evaluate(([role, writes]) => {
  const s = window.__manzuma.store, w = (c) => writes.includes(String(c));
  window.__proposals = [];
  s.adapter.createProposal = async (p) => { window.__proposals.push(p); };
  s.auth = { user: { id: 'local' }, role, isOwner: false, get canWrite() { return w(s.councilId); }, get canPropose() { return role === 'contributor'; },
    canWriteIn: w, canProposeIn: (c) => role === 'contributor' && String(c) === 'cm', canSee: () => true, allowedViews: null };
  document.body.dataset.wbRole = role;
  s.emit(); window.__manzuma.router.refresh();
}, [role, writes]).then(() => page.waitForTimeout(300));
async function addStage(page, name, end) {
  await page.locator('[data-wp-stage="phase"]').first().click();
  await page.locator('#modal-body [data-name="name_ar"]').fill(name);
  await page.locator('#modal-body [data-name="end_date"]').fill(end);
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(450);
}

/* ─── (1) ─── */
async function ownerCase(page, { w, limit, lead }) {
  console.log(`${TAG} (1) حالة المالك`);
  check(await N(page, 'late') === '7' && await N(page, 'left') === '4' && await N(page, 'ready') === '0', 'الأعداد: 7 متأخرة و4 متبقية و0 جاهزة', J([await N(page, 'late'), await N(page, 'left'), await N(page, 'ready')]));
  check((await T(page, '[data-work-verdict]')) === 'متأخر انتهى موعد خطته قبل 86 يوماً', 'الحكم بجملة قصيرة', await T(page, '[data-work-verdict]'));
  const first = await top(page, '[data-slot="late"] .wp-row'), third = await top(page, '[data-slot="late"] .wp-row:nth-child(3)');
  check(first && first[1] < limit - 30, `أول اسم متأخر فوق ${limit}px بهامش`, J(first));
  check(third && third[1] < limit, `وثالث الأسماء كذلك`, J(third));
  check(/مهمة: دراسة السوق متأخرة 269 يوماً/.test(await T(page, '[data-slot="late"] .wp-row')), 'بالاسم والمدة', await T(page, '[data-slot="late"] .wp-row'));
  check(await over(page) <= 0, 'لا تمرير أفقي', String(await over(page)));
  const order = await page.$$eval('[data-slot]', xs => xs.map(x => x.dataset.slot).join());
  check(order === (w <= 760 ? 'late,left,ready' : 'ready,left,late'), 'ترتيب القوائم في الصفحة نفسها', order);
  if (w <= 760) { check(await page.locator('[data-slot][open]').count() === 1, 'الجوال: الأولى مفتوحة وحدها'); await page.locator('[data-wp-sum="ready"]').click(); await page.locator('[data-wp-sum="left"]').click(); }
  check((await T(page, '[data-slot="ready"]')).includes('لا مهمة مكتملة في المخطِّط بعد؛ والـ9% إنجاز جزئي.'), '«الجاهز» يفسّر الـ9%', await T(page, '[data-slot="ready"]'));
  if (w <= 760) {
    check(!(await T(page, '[data-slot="left"]')).includes('مبادرة الأثر'), 'الرابعة مطوية على 390');
    await page.locator('[data-slot="left"] [data-wp-all]').click();
    check((await T(page, '[data-slot="left"]')).includes('مبادرة الأثر') && /#item\?id=pr/.test(page.url()), '«أظهر الباقي» يكشفها في مكانها');
  }
  const heroBtns = await page.$$eval('.it-hero button, .it-hero a.btn', xs => xs.filter(x => x.offsetParent).map(x => x.innerText.trim()));
  if (lead) {
    check(await page.locator('.wp-add, [data-wt-tick], [data-wp-edit], [data-wp-stage], [data-wt-edit]').count() === 0, 'القيادة: لا سطر إضافة ولا خانة ولا زر تعديل');
    check(heroBtns.filter(t => /عدّل في التشغيل/.test(t)).length === 1, 'القيادة: زر واحد «عدّل في التشغيل»', J(heroBtns));
  }
}
/* ─── (2) و(3) ─── */
async function tasks(page, w) {
  console.log(`${TAG} (2) سطر المهمة`);
  const inp = page.locator('[data-wp-title]');
  await inp.fill('مراجعة العقد'); await inp.press('Enter');
  check(await seen(page, 'مهمة: مراجعة العقد', '[data-slot="left"]'), 'المهمة ظاهرة في «المتبقي»', await T(page, '[data-slot="left"]'));
  check(await focusAttr(page) === 'data-wp-title=' && await inp.inputValue() === '', 'الحقل فارغ والتركيز فيه', await focusAttr(page));
  check(await page.locator('[data-slot="left"] [data-wt-tick^="task:"]').count() === 1, 'ومعها خانتها');
  await page.keyboard.type('دعوة الشركاء');
  check(await page.locator('.wp-add-more').isVisible(), 'المسؤول والموعد يظهران بعد الكتابة');
  await page.locator('[data-wp-who]').fill('سارة الأحمد');
  check((await T(page, '[data-wp-private]')).includes('ولن تصل المهمة إلى سارة الأحمد'), 'السطر يقول إنها لا تصل إليه', await T(page, '[data-wp-private]'));
  await page.locator('[data-wp-due]').fill(day(5)); await page.locator('[data-wp-due]').press('Enter');
  check(await seen(page, 'مهمة: دعوة الشركاء', '[data-slot="left"]') && await focusAttr(page) === 'data-wp-title=', 'الثانية بموعدها ومسؤولها، والتركيز عاد إلى الحقل', await focusAttr(page));
  check(await N(page, 'left') === '6' && (await page.locator('[data-slot="left"] .wp-row').count()) >= 3, 'العدد 6');
  const id = (await LS(page, 'tasks')).find(t => t.title === 'مراجعة العقد')?.id;
  await page.locator(`[data-wt-tick="task:${id}"]`).click();
  check(await toast(page, 'أُنجزت «مراجعة العقد»') && await until(page, () => document.querySelector('[data-slot="ready"] [data-wp-n]')?.dataset.wpN === '1'), 'الإنجاز: تنبيه وانتقال إلى «الجاهز»', await N(page, 'ready'));
  await page.waitForTimeout(200);
  check(/^data-wt-tick=task:|^data-wp-sum=/.test(await focusAttr(page)), 'التركيز انتقل إلى الخانة التالية', await focusAttr(page));
  await undo(page);
  check(await N(page, 'ready') === '0' && await N(page, 'left') === '6', '«تراجع» يعيدها');
  await reload(page);
  const rows = (await LS(page, 'tasks')).filter(t => !t.done).map(t => t.title);
  check(rows.length === 2 && await N(page, 'left') === '6', 'وبعد إعادة التحميل كما هي', J(rows));

  console.log(`${TAG} (3) إعادة الرسم التلقائية`);
  if (w <= 760) await page.locator('[data-wp-sum="left"]').click();
  await page.locator('[data-wp-title]').fill('مسودة لم تُرسل');
  await page.locator(`[data-wt-tick="task:${id}"]`).click();
  await toast(page, 'أُنجزت'); await page.waitForTimeout(1200);
  check(await page.locator('[data-wp-title]').inputValue() === 'مسودة لم تُرسل', 'المسودة باقية');
  check(await page.locator('[data-slot="left"]').evaluate(d => d.open), 'القائمة المفتوحة باقية');
  check(await focusAttr(page) !== 'body', 'التركيز على عنصر حقيقي', await focusAttr(page));
  await page.locator('[data-wp-title]').press('Escape');
  check(await page.locator('[data-wp-title]').inputValue() === '' && !(await page.locator('.wp-add-more').isVisible()), 'Escape يمسحها ويطوي الصف الثاني');
}
/* ─── (4) و(5) ─── */
async function stages(page) {
  console.log(`${TAG} (4) المرحلة والمعلم على مبادرة`);
  await go(page, '#item?id=ie');
  check((await T(page, '[data-wp-empty]')).includes('لا خطة ولا مهام بعد'), 'مبادرة بلا شيء: كتلة واحدة', await T(page, '[data-wp-empty]'));
  await page.locator('[data-wp-stage="phase"]').first().click();
  const f = (n) => page.locator(`#modal-body [data-name="${n}"]`);
  check(await f('end_date').inputValue() === '' && await f('kind').isVisible() === false, 'النموذج القصير: النهاية فارغة والباقي مطوي');
  await f('name_ar').fill('التصميم'); await page.locator('#modal-confirm').click(); await page.waitForTimeout(200);
  check((await LS(page, 'project_phases')).length === 0, 'لا حفظ بلا تاريخ نهاية');
  await f('end_date').fill(day(20)); await page.locator('#modal-confirm').click(); await page.waitForTimeout(450);
  const s = (await LS(page, 'project_phases'))[0] || {};
  check(s.start_date === day(0) && s.end_date === day(20), 'البداية الفارغة حُفظت اليوم', J([s.start_date, s.end_date]));
  await go(page, '#item?id=ie&tab=plan');
  await page.locator('[data-wp-stage="milestone"]').click();
  await f('name_ar').fill('الإطلاق'); await f('end_date').fill(day(30)); await page.locator('#modal-confirm').click(); await page.waitForTimeout(450);
  const m = (await LS(page, 'project_phases')).find(p => p.is_milestone) || {};
  check(m.start_date === day(30) && m.end_date === day(30), 'المعلم تاريخ واحد', J(m));
  check(/0 من 2/.test(await T(page, '.it-ring')) && /في الخطة العامة/.test(await T(page, '.it-ring')), 'الخاتم «0 من 2 في الخطة العامة»', await T(page, '.it-ring'));
  await page.evaluate(id => window.__manzuma.store.actUpdate('project_phases', id, { status: 'in_progress', progress: 40 }), s.id); await page.waitForTimeout(400);
  await page.locator(`[data-wt-tick="phase:${s.id}"]`).click();
  check(await toast(page, 'اكتملت مرحلة «التصميم»'), 'إتمام المرحلة بتنبيهه');
  let row = (await LS(page, 'project_phases')).find(p => p.id === s.id);
  check(row.status === 'completed' && row.progress === 100, 'مكتملة 100%');
  await undo(page);
  row = (await LS(page, 'project_phases')).find(p => p.id === s.id);
  check(row.status === 'in_progress' && row.progress === 40, '«تراجع» يعيد الحالة والنسبة', J([row.status, row.progress]));
  await page.locator(`[data-wt-tick="phase:${m.id}"]`).click(); await page.waitForTimeout(250);
  check((await T(page, '.modal[data-open="true"]')).includes('هل تحقّق معلم «الإطلاق»؟') && (await LS(page, 'project_phases')).find(p => p.id === m.id).status !== 'completed', 'المعلم يسأل قبل الكتابة');
  await btn(page, 'نعم، تحقّق').click();
  check(await toast(page, 'تحقّق معلم «الإطلاق»') && (await LS(page, 'project_phases')).find(p => p.id === m.id).status === 'completed', 'وبعد التأكيد يُسجَّل');
}
async function judge(page) {
  console.log(`${TAG} (5) تبدّل الحاكم`);
  await go(page, '#item?id=il');
  check(/متأخر/.test(await T(page, '[data-work-verdict]')) && /15%/.test(await T(page, '.it-ring')), 'المخطِّط يحكم: متأخر و15%', await T(page, '.it-hero'));
  await go(page, '#item?id=il&tab=plan');
  await page.locator('[data-wp-stage="phase"]').first().click();
  check(await page.locator('[data-judge-help]').count() === 1, 'النموذج يقول إن الحكم سيتبدل');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  await addStage(page, 'الإعداد', day(25));
  check(await toast(page, 'صار الحكم من الخطة العامة، وتأخر المخطِّط باقٍ في سطره.'), 'التنبيه يقول من صار يحكم');
  check(/على المسار/.test(await T(page, '[data-work-verdict]')) && /0 من 1/.test(await T(page, '.it-ring')) && (await T(page, '[data-planner-line]')) === 'المخطِّط: 15% · متأخر', 'الحكم من الخطة العامة، والخاتم 0 من 1، وسطر المخطِّط', await T(page, '.it-hero'));
  await go(page, '#item?id=il');
  check(await N(page, 'late') === '2' && (await T(page, '[data-wp-note]')).includes('الحكم أعلاه من مراحل الخطة العامة') && (await T(page, '[data-slot="late"]')).includes('كتابة المنهج'), 'متأخر المخطِّط باقٍ بأسمائه وبسطر يفسّر', await T(page, '[data-slot="late"]'));
  const id = (await LS(page, 'project_phases')).find(p => p.item_id === 'il').id;
  if (!(await page.locator('[data-slot="left"]').evaluate(d => d.open))) await page.locator('[data-wp-sum="left"]').click();
  await page.locator(`[data-wt-tick="phase:${id}"]`).click();
  check(await toast(page, 'عاد الحكم إلى خطة المخطِّط') && /متأخر/.test(await T(page, '[data-work-verdict]')) && await page.locator('[data-planner-line]').count() === 0, 'إتمام المرحلة الوحيدة يعيد الحكم إلى المخطِّط', await T(page, '.it-hero'));
  /* التبعية: مراحل الخطة العامة وحدها رغم وصول خطة المخطِّط */
  await go(page, '#item?id=il&tab=plan');
  check((await T(page, '#phase-rows')).includes('الإعداد'), 'المراحل باقية بعد وصول خطة المخطِّط');
  await page.locator('[data-wp-stage="phase"]').first().click(); await page.locator('.field-more summary').click();
  const opts = await page.$$eval('#modal-body [data-name="depends_on_phase_id"] option', xs => xs.map(x => x.value));
  check(opts.length === 2 && opts[1] === id, '«تعتمد على» من الخطة العامة لا من المخطِّط', J(opts));
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
}
/* ─── (6) و(7) ─── */
async function project(page) {
  console.log(`${TAG} (6) المشروع`);
  await go(page, '#item?id=pj');
  check(/متأخر في خطة المخطِّط · 1/.test(await T(page, '[data-wp-plan-late]')) && /تسجيل المشاركين متأخرة 12 يوماً · خالد/.test(await T(page, '[data-wp-plan-late]')), 'متأخرات خطته بأسمائها', await T(page, '[data-wp-plan-late]'));
  await page.locator('[data-wp-title]').fill('محضر الاستلام'); await page.locator('[data-wp-title]').press('Enter');
  check(await seen(page, 'محضر الاستلام', '[data-wp-mine]'), 'إضافة مهمة من «نظرة»');
  await page.locator('[data-wp-mine] [data-wt-tick]').first().click();
  check(await toast(page, 'أُنجزت «محضر الاستلام»') && await seen(page, 'المنجزة (1)', '[data-wp-mine]'), 'وإنجازها', await T(page, '[data-wp-mine]'));
  check(await page.locator('[data-slot]').count() === 0 && await page.locator('.it-open-planner').count() === 1, 'لا قوائم ثلاث، و«فتح في المخطِّط» باقٍ');
}
async function links(page) {
  console.log(`${TAG} (7) الروابط القديمة`);
  const at = async (h) => { await go(page, h); return (await T(page, '.it-tab.on')).replace(/ \d+$/, ''); };
  const want = { plan: 'المهام والخطة', finance: 'المزيد: المالية والمخاطر', history: 'المزيد: السجل', decisions: 'القرارات', works: 'الأعمال', more: 'المزيد: المالية والمخاطر', tasks: 'المهام والخطة', zzz: 'نظرة' };
  for (const [k, v] of Object.entries(want)) { const t = await at(`#item?id=pr&tab=${k}`); check(t === v, `tab=${k} ← «${v}»`, t); }
  check(await at('#item?id=pj&tab=tasks') === 'نظرة' && await at('#item?id=pj&tab=plan') === 'الخطة والجدول الزمني', 'المشروع: tasks ← «نظرة»، وplan كما كان');
  check(await page.locator('.it-tab').count() === 4, 'المشروع بأربعة تبويبات');
  await go(page, '#item?id=pr&tab=plan');
  check(/7 متأخر/.test(await T(page, '[data-wp-line]')) && await page.locator('[data-slot]').count() === 0, 'بقية التبويبات: سطر واحد بالأعداد', await T(page, '[data-wp-line]'));
  await go(page, '#project?id=pj'); check((await T(page, '.it-title')) === 'تنفيذ الدفعة', '#project?id= يفتح صفحة العمل', await T(page, '.it-title'));
  await go(page, '#item?id=ie&act=close'); check(await page.locator('.cw-sheet').count() === 1 && !/act=/.test(page.url()), 'act=close يفتح ورقة الإغلاق مرة');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  await go(page, '#item?id=ie&act=reopen'); check(await toast(page, 'العمل مفتوح بالفعل'), 'act=reopen يُجاب');
}
/* ─── (8) ─── */
async function roles(browser, w, h) {
  console.log(`${TAG} (8) الصلاحيات`);
  const seed = { project_phases: [{ id: 's1', item_id: 'ie', name_ar: 'التصميم', start_date: day(-5), end_date: day(10), status: 'in_progress', progress: 10, sort_order: 0 }],
    tasks: [{ id: 't1', title: 'مهمتي', link_level: 'item', link_id: 'ie', owner_id: 'local', done: false, source: 'manual', confidence: 'confirmed', created_at: NOW }],
    decisions: [{ id: 'd1', item_id: 'ie', council_id: 'cm', outcome: 'قرار', action: 'رفع التقرير', action_due: day(-3), decided_at: NOW, updated_at: NOW }] };
  const { ctx, page } = await open(browser, { w, h, seed, hash: '#item?id=ie&tab=plan' });
  const has = async () => ({ task: await page.locator('[data-wt-tick="task:t1"]').count(), stage: await page.locator('[data-wt-tick="phase:s1"]').count(), add: await page.locator('[data-wp-stage]').count(), edit: await page.locator('[data-wp-edit]').count(), del: await page.locator('[data-wp-del]').count() });
  check(J(await has()) === J({ task: 1, stage: 1, add: 2, edit: 1, del: 1 }), 'المالك: كل شيء', J(await has()));
  await asRole(page, 'viewer');
  check(J(await has()) === J({ task: 1, stage: 0, add: 0, edit: 0, del: 0 }), 'القارئ: مهامه وحدها بلا أزرار مراحل', J(await has()));
  await page.locator('[data-wt-tick="task:t1"]').click();
  check(await toast(page, 'أُنجزت «مهمتي»'), 'والقارئ ينجز مهمته'); await undo(page);
  check(await page.locator('[data-wt-edit]').first().isVisible(), 'و«عدّل» و«احذف» ظاهران له');
  await go(page, '#item?id=ie');
  check(await page.locator('[data-wt-tick^="action:"]').count() === 0 && /تكليف: رفع التقرير/.test(await T(page, '[data-slot="late"]')), 'التكليف يُقرأ بلا خانة', await T(page, '[data-slot="late"]'));
  await go(page, '#item?id=ie&tab=plan');
  await asRole(page, 'editor', ['c2']);
  await page.evaluate(() => { const s = window.__manzuma.store; s.setCouncil('c2'); window.__manzuma.router.refresh(); }); await page.waitForTimeout(300);
  check((await has()).stage === 0 && (await has()).add === 0, 'محرر مجلس آخر: لا أزرار مراحل', J(await has()));
  await asRole(page, 'contributor');
  check(J(await has()) === J({ task: 1, stage: 0, add: 2, edit: 1, del: 0 }), 'المقترِح: يضيف ويعدّل ولا يُتم ولا يحذف', J(await has()));
  await addStage(page, 'مقترحة', day(12));
  const sent = await page.evaluate(() => window.__proposals.map(p => `${p.op}:${p.target_table}`));
  check(sent.join() === 'create:wb_project_phases' && await toast(page, 'أُرسل تعديلك كمقترح') && !(await T(page, 'body')).includes('فشل'), 'الإضافة تصير مقترحاً بلا «فشل»', J(sent));
  check(await page.locator('.modal[data-open="true"]').count() === 0, 'والنافذة أُغلقت');
  await page.locator('[data-wp-edit]').first().click(); await page.locator('#modal-body [data-name="name_ar"]').fill('التصميم 2'); await page.locator('#modal-confirm').click(); await page.waitForTimeout(400);
  check((await page.evaluate(() => window.__proposals.length)) === 2 && (await LS(page, 'project_phases')).length === 1, 'والتعديل كذلك، والبيانات لم تتغير');
  await page.evaluate(() => { const s = window.__manzuma.store; s.auth = { ...s.auth, role: 'contributor', canPropose: false, canProposeIn: () => false, canWrite: false }; });
  await go(page, '#item?id=pj');
  check(await page.locator('.it-chips .it-pm-chip').count() === 1, 'شارة مدير المشروع بين الشارات');
  await ctx.close();
  /* التكليف: خانته تكتب في مجلس العمل و«تراجع» يعيده */
  const o = await open(browser, { w, h, seed, hash: '#item?id=ie' });
  await o.page.locator('[data-wt-tick="action:d1"]').click();
  check(await toast(o.page, 'أُنجز التكليف') && !!(await LS(o.page, 'decisions'))[0].action_done_at, 'المالك: التكليف يُنجز من الصفحة');
  await undo(o.page); check(!(await LS(o.page, 'decisions'))[0].action_done_at, 'و«تراجع» يعيده');
  await o.ctx.close();
}
/* ─── (9) ─── */
async function offline(browser, w, h) {
  console.log(`${TAG} (9) دون اتصال`);
  const { ctx, page } = await open(browser, { w, h, hash: '#item?id=ie&tab=plan' });
  await ctx.setOffline(true); await page.evaluate(() => window.dispatchEvent(new Event('offline'))); await page.waitForTimeout(200);
  await page.locator('[data-wp-title]').fill('مهمة بلا اتصال'); await page.locator('[data-wp-title]').press('Enter');
  check(await seen(page, 'مهمة بلا اتصال', '[data-wp-mine]') && (await LS(page, 'tasks')).length === 0, 'المهمة ظاهرة ولم تصل الخادم');
  await page.locator('[data-wp-mine] [data-wt-tick]').first().click(); await toast(page, 'أُنجزت'); await undo(page);
  await addStage(page, 'مرحلة بلا اتصال', day(15));
  check(await seen(page, 'مرحلة بلا اتصال', '#phase-rows'), 'والمرحلة ظاهرة');
  await ctx.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await until(page, () => { const s = JSON.parse(localStorage.getItem('manzuma_wb_v4')); return (s.tasks || []).length && (s.project_phases || []).length; }, null, 10000);
  await page.waitForTimeout(600);
  const t = await LS(page, 'tasks'), s = await LS(page, 'project_phases');
  check(t.length === 1 && !t[0].done && s.length === 1, 'بعد العودة: نسخة واحدة من كل منهما، والمهمة مفتوحة', J([t.length, t[0]?.done, s.length]));
  await ctx.close();
}
/* ─── (10) ─── */
async function axe(page, sel) {
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: AXE_PATH });
  return page.evaluate(s => window.axe.run(s || document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], resultTypes: ['violations'] }).then(r => r.violations.map(x => `${x.id}: ${x.nodes[0].target}`)), sel);
}
async function a11y(page, hashes) {
  for (const h of hashes) {
    await go(page, h);
    await until(page, () => !document.querySelector('.toast'), null, 12000);   /* إشعار يتلاشى ليس حالة تُقاس؛ والإشعار الثابت يُفحص في keyboard */
    const v = await axe(page);
    check(!v.length, `axe ${h}`, v.join(' | ').slice(0, 300));
    check(await over(page) <= 0, `${h}: لا تمرير أفقي`, String(await over(page)));
  }
}
async function smallTargets(page) {
  const bad = await page.evaluate(() => [...document.querySelectorAll('.wp-slots summary, .wp-tick, .wp-more, .wp-ico, .wp-link, .wp-add input, .wp-add button, .wp-card .btn, .wp-line a')].filter(e => e.offsetParent).map(e => [e.className || e.tagName, Math.round(e.getBoundingClientRect().height)]).filter(x => x[1] < 44));
  check(!bad.length, 'أهداف اللمس 44px', J(bad.slice(0, 5)));
}
async function keyboard(page) {
  console.log(`${TAG} (10) بلوحة المفاتيح وحدها`);
  await go(page, '#item?id=ie&tab=plan');
  await page.locator('[data-wp-title]').focus(); await page.keyboard.type('بالمفاتيح'); await page.keyboard.press('Enter');
  await seen(page, 'بالمفاتيح', '[data-wp-mine]');
  let hit = false;
  for (let i = 0; i < 25 && !hit; i++) { await page.keyboard.press('Tab'); hit = /^data-wt-tick=task:/.test(await focusAttr(page)); }
  check(hit, 'Tab يصل إلى خانة المهمة', await focusAttr(page));
  const label = await page.evaluate(() => document.activeElement.getAttribute('aria-label'));
  check(label === 'أنجزت: مهمة «بالمفاتيح»', 'باسمها لقارئ الشاشة', label);
  await page.keyboard.press('Space');
  check(await toast(page, 'أُنجزت «بالمفاتيح»'), 'Space ينجزها'); await page.waitForTimeout(300);
  check(await focusAttr(page) !== 'body', 'والتركيز لا يضيع', await focusAttr(page));
  const v = await axe(page, '.toast-undo');
  check(!v.length, 'axe: تنبيه «تراجع»', v.join(' | '));
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const [w, h, limit] of [[390, 844, 779], [1280, 900, 900]]) {
    TAG = `[${w}px]`;
    let o = await open(browser, { w, h });
    await ownerCase(o.page, { w, limit });
    await reload(o.page);
    await tasks(o.page, w);
    await stages(o.page); await judge(o.page); await project(o.page); await links(o.page);
    console.log(`${TAG} (10) الإتاحة في التشغيل`);
    const P = ['#item?id=pr', '#item?id=pr&tab=plan', '#item?id=pr&tab=finance', '#item?id=il', '#item?id=il&tab=plan', '#item?id=pj'];
    await a11y(o.page, P); await go(o.page, '#item?id=il&tab=plan'); await smallTargets(o.page); await go(o.page, '#item?id=pr'); await smallTargets(o.page);
    await keyboard(o.page);
    await o.ctx.close();
    TAG = `[${w}px القيادة]`;
    o = await open(browser, { w, h, mode: 'lead' });
    await ownerCase(o.page, { w, limit, lead: true });
    await a11y(o.page, P);
    await o.ctx.close();
    TAG = `[${w}px]`;
    await roles(browser, w, h); await offline(browser, w, h);
  }
} catch (e) { fail('توقف الفحص: ' + e.message); console.error(e); }
await browser.close(); server.close();
console.log(failures.length ? `\nFAIL (${failures.length})\n` + failures.join('\n') : '\nPASS work-page.e2e');
process.exit(failures.length ? 1 : 0);
