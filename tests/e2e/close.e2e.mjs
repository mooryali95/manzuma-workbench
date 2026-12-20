/**
 * tests/e2e/close.e2e.mjs  (C1 «إغلاق المشروع»)
 * فحص طرفي بالوضع المحلي، والمخطِّط مزيّف داخل الصفحة (planData + loadPlanForEdit/savePlanOps):
 *  (1) إغلاق عمل غير مربوط ← «مكتمل ✓» (close_sync=local) ← «تراجع» يمسح الحقول.
 *  (2) عمل مربوط بصلاحية تعديل: الخيار مؤشَّر بمهامه ← تُرسل عمليات percent=100 ← close_sync=synced.
 *  (3) مربوط بلا صلاحية: pending_planner ورسالة الفرق، وشارة «بانتظار المخطِّط ⚠»، وعنصر «فرق مع المخطِّط» في الطابور.
 *  (4) تعارض من plan-edit: لا إغلاق صامت؛ «أغلق هنا وعلّمه بانتظار المخطِّط».
 *  (5) «جاهز للإغلاق» في الطابور، وفعله «أغلق» يفتح الورقة.
 *  (6) «أعد فتح».
 *  (7) «وضع القيادة» يخفي الزر.
 *  (8) 390px بلا تمرير أفقي، ولا أخطاء JavaScript.
 *   node tests/e2e/close.e2e.mjs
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
const P = (id, name, plan = null) => ({ id, name, entity_type: 'مشروع', parent_id: 'c_m', is_active: true, status: 'active', ...(plan ? { planner_project_id: plan } : {}) });
const FIXTURE = {
  councils: [{ id: 'council_m', name_ar: 'المجلس التنفيذي', icon: '🏛', color: '#8B6914', sort_order: 1, is_active: true, status: 'active' }],
  portfolios: [{ id: 'pf_m', key: 'm', name_ar: 'محفظة الإغلاق', color: '#085041', bg_color: '#E1F5EE', sort_order: 1, council_id: 'council_m' }],
  concepts: [{ id: 'c_m', name: 'مفهوم الإغلاق', entity_type: 'مفهوم', portfolio_id: 'pf_m', council_id: 'council_m', is_active: true }],
  products: [],
  projects: [P('p_free', 'مشروع بلا خطة'), P('p_link', 'مشروع مربوط', 'plan_a'), P('p_norole', 'مشروع بلا صلاحية', 'plan_b'),
    P('p_conf', 'مشروع التعارض', 'plan_c'), P('p_ready', 'مشروع جاهز', 'plan_d'),
    P('p_unt', 'مشروع إلغاء الخيار', 'plan_e'), P('p_retry', 'مشروع إعادة المحاولة', 'plan_f'), P('p_unk', 'مشروع خطة مجهولة', 'plan_g')],
  initiatives: [],
  project_phases: ['p_free', 'p_link', 'p_norole', 'p_conf', 'p_ready', 'p_unt', 'p_retry', 'p_unk'].map((id, i) => ({ id: 'ph_' + id, item_id: id, name: 'التنفيذ', start_date: day(-10), end_date: day(30 + i), status: 'in_progress', sort_order: 0 }))
};
const TASKS = (pcts) => pcts.map((p, i) => ({ id: 't' + (i + 1), name: 'مهمة ' + (i + 1), level: 0, percent: p, start: day(-5), finish: day(20), duration: 5 }));
const PLANS = { plan_a: TASKS([100, 30, 0]), plan_b: TASKS([50, 100]), plan_c: TASKS([20]), plan_d: TASKS([100, 100]), plan_e: TASKS([10, 20]), plan_f: TASKS([0, 0, 50]), plan_g: TASKS([100]) };

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);

async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(500); }
/* المخطِّط المزيّف: البيانات المحمّلة ودالتا plan-edit؛ العمليات المرسلة في window.__planOps */
async function fakePlanner(page) {
  await page.evaluate((plans) => {
    const s = window.__manzuma.store;
    window.__planOps = [];
    s.planData = new Map(Object.entries(plans).map(([k, v]) => [k, { tasks: v.map(t => ({ ...t })) }]));
    s._planDataAt = Date.now() + 1e9;
    s.plans = new Map(Object.keys(plans).map(k => [k, { id: k, name: 'خطة ' + k, overall_pct: 50 }]));
    s.adapter.loadPlanForEdit = async (id) => {
      if (id === 'plan_g') return { ok: false, error: 'تعذّر' };
      const role = id === 'plan_b' ? 'view' : 'edit';
      return { ok: true, plan: { id, name: 'خطة ' + id, updated: 'u1' }, role, canEdit: role !== 'view', note: role === 'view' ? 'صلاحيتك في هذه الخطة قراءة فقط في المخطِّط' : '',
        tasks: (s.planData.get(id)?.tasks || []).map(t => ({ ...t, deps: [] })) };
    };
    s.adapter.savePlanOps = async (id, base, ops) => {
      window.__planOps.push({ id, base, ops });
      if (id === 'plan_c') return { ok: false, conflicts: [{ id: 't1', task: 'مهمة 1', field: 'percent', mine: 100, theirs: 60 }], tasks: [], updated: 'u2' };
      const d = s.planData.get(id);
      for (const o of ops) { const t = d.tasks.find(x => x.id === o.id); if (t) t[o.field] = o.value; }
      s.planData = new Map(s.planData);
      return { ok: true, updated: 'u2', tasks: d.tasks };
    };
    s.emit?.();
  }, PLANS);
}
/* فشل الإغلاق المحلي مرة واحدة (لاختبار إعادة المحاولة) */
const failNextUpdate = (page) => page.evaluate(() => {
  const s = window.__manzuma.store, orig = s.actUpdate.bind(s);
  s.actUpdate = async (...a) => { s.actUpdate = orig; throw new Error('فشل محلي مصطنع'); };
});
const row = (page, id) => page.evaluate(id => { const r = (window.__manzuma.store.full.projects || []).find(x => x.id === id); return r ? { closed_at: r.closed_at || null, close_sync: r.close_sync || null, close_note: r.close_note || null } : null; }, id);
async function openSheet(page, id) {
  await gotoHash(page, '#item?id=' + id);
  const b = page.locator('[data-a="close-work"]').first();
  if (!(await b.count())) return false;
  await b.click();
  return page.waitForSelector('.cw-sheet [data-cw-confirm]:not([disabled]), .cw-sheet [data-cw-failed]', { timeout: 4000 }).then(() => true, () => false);
}
const badge = (page) => page.locator('.it-hero [data-close-badge]').first().getAttribute('data-close-badge').catch(() => null);
async function clearToasts(page) { await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove())); }

async function s1(page) {
  console.log(`${TAG} (1) إغلاق عمل غير مربوط ثم «تراجع»`);
  if (!check(await openSheet(page, 'p_free'), 'الورقة فُتحت')) return;
  check(await page.locator('.cw-sheet [data-cw-local]').count() === 1, 'الورقة: «لا خطة مربوطة»');
  check(await page.locator('.cw-sheet [data-cw-day]').inputValue() === await page.evaluate(() => window.__manzuma.store && new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date())), 'تاريخ الإغلاق اليوم افتراضياً');
  check(/هـ|\d{4}/.test(await page.locator('.cw-sheet [data-cw-dual]').innerText()), 'التاريخ بالميلادي والهجري');
  await page.locator('.cw-sheet [data-cw-note]').fill('سُلّم للعميل');
  await clearToasts(page);
  await page.locator('.cw-sheet [data-cw-confirm]').click();
  await page.waitForTimeout(500);
  const r = await row(page, 'p_free');
  check(!!r?.closed_at && r.close_sync === 'local' && r.close_note === 'سُلّم للعميل', 'أُغلق محلياً close_sync=local بالملاحظة', JSON.stringify(r));
  check(await badge(page) === 'closed', 'الشارة «مكتمل ✓»');
  check(await page.locator('[data-a="reopen-work"]').count() === 1 && await page.locator('[data-a="close-work"]').count() === 0, 'الزر صار «أعد فتح»');
  const undo = page.locator('.toast-undo .tu-btn').first();
  if (check(await undo.count() > 0, '«تراجع» معروض')) {
    await undo.click(); await page.waitForTimeout(600);
    const r2 = await row(page, 'p_free');
    check(!r2.closed_at && !r2.close_sync && !r2.close_note, '«تراجع» مسح حقول الإغلاق', JSON.stringify(r2));
  }
}

async function s2(page) {
  console.log(`${TAG} (2) مربوط بصلاحية: إكمال المهام في المخطِّط`);
  if (!check(await openSheet(page, 'p_link'), 'الورقة فُتحت')) return;
  const box = page.locator('.cw-sheet [data-cw-planner]');
  check(await box.count() === 1 && await box.isChecked(), '«أكمل المهام المفتوحة في المخطِّط أيضاً» مؤشَّر افتراضياً');
  const listed = await page.locator('.cw-sheet [data-cw-task]').evaluateAll(xs => xs.map(x => x.dataset.cwTask));
  check(listed.join(',') === 't2,t3', 'المهام المفتوحة مسرودة', listed.join(','));
  await clearToasts(page);
  await page.locator('.cw-sheet [data-cw-confirm]').click();
  await page.waitForTimeout(700);
  const sent = await page.evaluate(() => window.__planOps.filter(x => x.id === 'plan_a'));
  const ops = sent[0]?.ops || [];
  check(sent.length === 1 && ops.length === 2 && ops.every(o => o.op === 'set' && o.field === 'percent' && o.value === 100) && ops.map(o => o.id).join(',') === 't2,t3' && sent[0].base === 'u1',
    'أُرسلت عمليات percent=100 للمهمتين المفتوحتين (بالأساس u1)', JSON.stringify(sent));
  const r = await row(page, 'p_link');
  check(!!r?.closed_at && r.close_sync === 'synced', 'أُغلق close_sync=synced', JSON.stringify(r));
  check(await badge(page) === 'closed', 'الشارة «مكتمل ✓»');
  const t = (await page.locator('.toast-undo').allInnerTexts()).join(' ');
  check(/التراجع لا يعيدها/.test(t), 'رسالة «تراجع» تنبّه أنه لا يعيد نسب المخطِّط', short(t));
}

async function s3(page) {
  console.log(`${TAG} (3) مربوط بلا صلاحية ← بانتظار المخطِّط`);
  if (!check(await openSheet(page, 'p_norole'), 'الورقة فُتحت')) return;
  check(await page.locator('.cw-sheet [data-cw-planner]').count() === 0, 'لا خيار كتابة في المخطِّط بلا صلاحية');
  check(/سيظهر كفرق حتى تُغلق مهامه في المخطِّط/.test(await page.locator('.cw-sheet [data-cw-pending-note]').innerText().catch(() => '')), 'رسالة الفرق');
  await page.locator('.cw-sheet [data-cw-confirm]').click();
  await page.waitForTimeout(600);
  const r = await row(page, 'p_norole');
  check(r?.close_sync === 'pending_planner' && !!r.closed_at, 'close_sync=pending_planner', JSON.stringify(r));
  check(!(await page.evaluate(() => window.__planOps.some(x => x.id === 'plan_b'))), 'لا كتابة في المخطِّط');
  check(await badge(page) === 'closed_pending', 'الشارة «مكتمل · بانتظار المخطِّط ⚠»');
  await gotoHash(page, '#queue');
  const q = page.locator('[data-queue-row="close-gap:p_norole"]');
  check(await q.count() === 1, '«فرق مع المخطِّط» في الطابور', short(await page.locator('.q-list').innerText().catch(() => '')));
  if (await q.count()) {
    const acts = await q.locator('a.ck-act').allInnerTexts();
    check(acts.some(a => /افتح في المخطِّط/.test(a)) && acts.some(a => /أعد فتح هنا/.test(a)), 'فعلاه: «افتح في المخطِّط» و«أعد فتح هنا»', acts.join(' | '));
  }
  check(await page.locator('[data-queue-row="close-gap:p_link"], [data-queue-row^="late:p_link"]').count() === 0, 'المغلق المتزامن خارج الطابور');
}

async function s4(page) {
  console.log(`${TAG} (4) تعارض من plan-edit: لا إغلاق صامت`);
  if (!check(await openSheet(page, 'p_conf'), 'الورقة فُتحت')) return;
  await page.locator('.cw-sheet [data-cw-confirm]').click();
  const shown = await page.waitForSelector('.cw-sheet [data-cw-failed]', { timeout: 3000 }).then(() => true, () => false);
  check(shown, 'رسالة التعارض ظاهرة', short(await page.locator('.cw-sheet').innerText().catch(() => '')));
  check(!(await row(page, 'p_conf')).closed_at, 'لم يُغلق بعد');
  const pend = page.locator('.cw-sheet [data-cw-pending]');
  if (check(await pend.count() === 1, '«أغلق هنا وعلّمه بانتظار المخطِّط» معروض')) {
    await pend.click(); await page.waitForTimeout(600);
    check((await row(page, 'p_conf')).close_sync === 'pending_planner', 'بعد الاختيار: pending_planner');
  }
}

async function s5(page) {
  console.log(`${TAG} (5) «جاهز للإغلاق»`);
  await gotoHash(page, '#queue');
  const q = page.locator('[data-queue-row="close-ready:p_ready"]');
  if (!check(await q.count() === 1, '«جاهز للإغلاق» في الطابور', short(await page.locator('.q-page').innerText().catch(() => '')))) return;
  await q.locator('a.ck-act', { hasText: 'أغلق' }).first().click();
  const opened = await page.waitForSelector('.cw-sheet', { timeout: 4000 }).then(() => true, () => false);
  check(opened, 'فعل «أغلق» فتح ورقة الإغلاق في صفحة العمل');
  check(!/act=/.test(await page.evaluate(() => location.hash)), 'الفعل أُزيل من الرابط');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  check(await badge(page) === 'ready', 'شارة «جاهز للإغلاق» في رأس العمل');
}

async function s6(page) {
  console.log(`${TAG} (6) «أعد فتح»`);
  await gotoHash(page, '#item?id=p_link');
  const b = page.locator('[data-a="reopen-work"]');
  if (!check(await b.count() === 1, 'زر «أعد فتح» على المغلق')) return;
  await b.click(); await page.waitForTimeout(600);
  check(!(await row(page, 'p_link')).closed_at, 'أُعيد فتحه');
  check(await page.locator('[data-a="close-work"]').count() === 1, 'عاد زر «✅ أغلق المشروع»');
}

async function s10(page) {
  console.log(`${TAG} (10) الخيار يبقى كما اختاره المستخدم بعد فشل الإغلاق المحلي`);
  if (!check(await openSheet(page, 'p_unt'), 'الورقة فُتحت')) return;
  const btn = page.locator('.cw-sheet [data-cw-confirm]');
  check(/أغلق وأكمل 2 مهام في المخطِّط/.test(await btn.innerText()), 'الزر يصرّح بالكتابة في المخطِّط', await btn.innerText());
  await page.locator('.cw-sheet [data-cw-planner]').uncheck();
  check((await btn.innerText()).trim() === '✅ أغلق', 'بعد الإلغاء: «✅ أغلق»', await btn.innerText());
  await failNextUpdate(page);
  await btn.click(); await page.waitForTimeout(500);
  check(!(await page.locator('.cw-sheet [data-cw-planner]').isChecked()), 'الخيار بقي غير مؤشَّر بعد الفشل');
  await page.locator('.cw-sheet [data-cw-confirm]').click(); await page.waitForTimeout(600);
  check((await row(page, 'p_unt')).close_sync === 'pending_planner', 'أُغلق pending_planner');
  check(!(await page.evaluate(() => window.__planOps.some(x => x.id === 'plan_e'))), 'لا كتابة في المخطِّط');
}

async function s11(page) {
  console.log(`${TAG} (11) حُفظ في المخطِّط ثم فشل الإغلاق هنا: إعادة المحاولة محلياً فقط`);
  if (!check(await openSheet(page, 'p_retry'), 'الورقة فُتحت')) return;
  await failNextUpdate(page);
  await page.locator('.cw-sheet [data-cw-confirm]').click(); await page.waitForTimeout(700);
  check(/أُكملت المهام في المخطِّط، لكن تعذّر الإغلاق هنا — أعد المحاولة/.test(await page.locator('.cw-sheet [data-cw-written]').innerText().catch(() => '')), 'رسالة «أُكملت … أعد المحاولة»');
  check(!(await row(page, 'p_retry')).closed_at, 'لم يُغلق بعد');
  await page.locator('.cw-sheet [data-cw-confirm]').click(); await page.waitForTimeout(600);
  const n = await page.evaluate(() => window.__planOps.filter(x => x.id === 'plan_f').length);
  check(n === 1, 'العمليات أُرسلت مرة واحدة فقط', String(n));
  check((await row(page, 'p_retry')).close_sync === 'synced', 'أُغلق synced');
}

async function s12(page) {
  console.log(`${TAG} (12) تعذّرت قراءة الخطة ← لا «متزامن»`);
  if (!check(await openSheet(page, 'p_unk'), 'الورقة فُتحت')) return;
  check(await page.locator('.cw-sheet [data-cw-unknown]').count() === 1 && await page.locator('.cw-sheet [data-cw-alldone]').count() === 0, '«تعذّرت قراءة الخطة» بدل «لا مهام مفتوحة ✓»');
  await page.locator('.cw-sheet [data-cw-confirm]').click(); await page.waitForTimeout(600);
  check((await row(page, 'p_unk')).close_sync === 'pending_planner', 'pending_planner لا synced');
}

async function s13(page) {
  console.log(`${TAG} (13) «القيادة»: فعل الطابور يُرفض برسالة`);
  await page.evaluate(() => localStorage.setItem('wb_nav_mode', 'lead'));
  await gotoHash(page, '#item?id=p_free&act=close');
  await page.waitForTimeout(300);
  check(await page.locator('.cw-sheet').count() === 0, 'لا ورقة إغلاق');
  check((await page.locator('.toast').allInnerTexts()).some(t => /القيادة/.test(t)), 'رسالة توضّح السبب');
  await page.evaluate(() => localStorage.setItem('wb_nav_mode', 'ops'));
}

async function s9(page) {
  console.log(`${TAG} (9) المكتملة مطوية في قائمة المحفظة وجدول الأعمال`);
  await gotoHash(page, '#portfolio?pf=pf_m');
  const sec = page.locator('[data-closed-section]').first();
  check(await sec.count() === 1 && Number(await sec.getAttribute('data-n')) >= 2, 'قسم «المكتملة (n)» في المحفظة', await sec.getAttribute('data-n').catch(() => ''));
  check(await sec.evaluate(x => !x.open).catch(() => false), 'القسم مطوي افتراضياً');
  check(await page.locator('.ph-list a[href="#item?id=p_norole"]').count() === 0, 'المغلق خارج «كل الأعمال»');
}

async function s7(page) {
  console.log(`${TAG} (7) «وضع القيادة» يخفي الزر`);
  await page.evaluate(() => localStorage.setItem('wb_nav_mode', 'lead'));
  await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await gotoHash(page, '#item?id=p_free');
  check(await page.locator('.it-hero').count() === 1, 'صفحة العمل مرسومة');
  check(await page.locator('[data-a="close-work"], [data-a="reopen-work"]').count() === 0, 'لا زر إغلاق في «القيادة»');
  await page.evaluate(() => localStorage.setItem('wb_nav_mode', 'ops'));
  await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 });
}

async function s8(page, vp) {
  if (vp.width > 400) return;
  console.log(`${TAG} (8) 390px بلا تمرير أفقي`);
  for (const h of ['#item?id=p_norole', '#queue', '#portfolio?pf=pf_m']) {
    await gotoHash(page, h);
    const d = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(d <= 0, `${h} بلا تمرير أفقي`, String(d));
  }
  if (await openSheet(page, 'p_free')) {
    const d = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(d <= 0, 'ورقة الإغلاق بلا تمرير أفقي', String(d));
    await page.keyboard.press('Escape');
  }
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
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('wb_nav_mode', 'ops');
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    page.on('popup', p => p.close().catch(() => {}));
    await page.goto(`${base}/index.html#board`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    await fakePlanner(page);
    for (const s of [s1, s2, s3, s4, s5, s6, s10, s11, s12, s13, s9, s8, s7]) {
      try { await s(page, vp); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); await page.keyboard.press('Escape').catch(() => {}); }
    }
    console.log(`${TAG} لا أخطاء JavaScript`);
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الإغلاق (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الإغلاق سليم.');
