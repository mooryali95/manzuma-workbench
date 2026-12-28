/**
 * tests/e2e/consistency.e2e.mjs (G «سدّ فجوات الاتساق»): تغيير على صفحة ينعكس على الأخرى بلا إعادة تحميل
 *  (الموارد ← المقاعد ← الورشة، التثبيت وإلغاؤه ← الموارد وسجل الانتماء، «تراجع» بعد التنقل، شارة المحذوفات)،
 *  وإعادة الرسم التلقائية بعد تغيير من خارج الصفحة، ورفض سطر السجل (خطّاف محلي mw-reject-insert) يبقي التغيير بخطأ دائم،
 *  والانتماء الفارغ «غير محدد»؛ 1280 و390.
 *   node tests/e2e/consistency.e2e.mjs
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



const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }],
  councils: [{ id: 'council_a', name_ar: 'مجلس الأهلية', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'org_m' }],
  portfolios: [{ id: 'pf_a', key: 'a', name_ar: 'محفظة النمو', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_a' }],
  concepts: [], products: [], initiatives: [], projects: [], tasks: [], decisions: [], item_links: [],
  individuals: [
    { id: 'ind_k', name_ar: 'خالد', affiliation: 'internal' },
    { id: 'ind_s', name_ar: 'سارة', affiliation: 'external' },
    { id: 'ind_w', name_ar: 'وليد', affiliation: 'external', affiliation_at: '2026-12-01T00:00:00Z' },
    { id: 'ind_u', name_ar: 'نورة' },
    { id: 'ind_x', name_ar: 'زياد', affiliation: 'external' }],
  entities: [],
  formations: [], formation_members: [], formation_entities: [],
  council_seats: [
    { id: 's1', council_id: 'council_a', seat_no: 1, individual_id: 'ind_k', status: 'confirmed', title: 'رئيس المجلس' },
    { id: 's2', council_id: 'council_a', seat_no: 2, individual_id: 'ind_s', status: 'proposed' },
    { id: 's3', council_id: 'council_a', seat_no: 3, individual_id: 'ind_w', status: 'proposed' }],
  affiliation_log: [],
  workshops: [{ id: 'ws1', title: 'ورشة الاتساق', held_on: '2026-12-01', org_id: 'org_m', council_id: null, status: 'draft', source: 'manual', summary: '', body: '', files: [],
    cards: [{ id: 'c1', col: 'people', title: 'وليد', note: '', quote: '', owner: null, due: null, state: 'approved', result: { table: 'individuals', id: 'ind_w', linked: false }, sort: 0 }] }],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};
const hash = (page) => page.evaluate(() => location.hash);
const indOf = async (page, id) => (await LS(page)).individuals.find(p => p.id === id);
const logOf = async (page, id) => ((await LS(page)).affiliation_log || []).filter(r => r.subject_id === id);
const seatOf = async (page, id) => (await LS(page)).council_seats.find(s => s.id === id);
const storeDo = (page, fn, ...a) => page.evaluate(([f, args]) => (new Function('store', ...args.map((_, i) => 'a' + i), f))(window.__manzuma.store, ...args), [fn, a]);
async function changeAff(page, to, reason, extra = {}) {
  await page.locator('[data-aff-change]').click(); await page.waitForTimeout(300);
  if (to) await page.locator('.modal [data-name="to"], .modal select[name="to"]').first().selectOption(to);
  await page.locator('.modal [data-name="reason"], .modal input[name="reason"]').first().fill(reason);
  for (const [k, v] of Object.entries(extra)) await page.locator(`.modal [data-name="${k}"], .modal select[name="${k}"]`).first().selectOption(v);
  await confirmModal(page);
}

async function ca(page) {
  console.log(`${TAG} (a) الانتماء الفارغ «غير محدد» في كل مكان`);
  await gotoHash(page, '#resources');
  const u = await page.locator('.rs-card[data-rid="ind_u"]').innerText();
  check(/غير محدد/.test(u) && !/خارجي/.test(u), 'بطاقة القائمة: «غير محدد» لا «خارجي»', short(u));
  check(await page.locator('select[data-f="ra"] option[value="unset"]').count() === 1, 'خيار المرشّح «غير محدد»');
  await page.locator('select[data-f="ra"]').selectOption('unset'); await page.waitForTimeout(400);
  const ids = await page.locator('.rs-card').evaluateAll(els => els.map(e => e.dataset.rid));
  check(ids.length === 1 && ids[0] === 'ind_u', 'المرشّح «غير محدد» يحصر الفارغ', ids.join(','));
  await page.locator('select[data-f="ra"]').selectOption('external'); await page.waitForTimeout(400);
  check(!(await page.locator('.rs-card[data-rid="ind_u"]').count()), 'الفارغ ليس في «خارجي»');
  await gotoHash(page, '#resources?rt=ind&rid=ind_u&tab=data');
  check(/غير محدد/.test(await page.locator('[data-badge]').innerText()), 'صفحة الفرد: «غير محدد»');
  await page.locator('[data-aff-change]').click(); await page.waitForTimeout(300);
  check(/غير محدد/.test(await page.locator('[data-aff-now]').innerText()), 'النموذج: «الآن: غير محدد»');
  const sel = await page.locator('.modal [data-name="to"], .modal select[name="to"]').first().inputValue();
  check(sel === 'internal', 'النموذج من الفارغ يقترح «داخلي»', sel);
  await closeAll(page);
  await gotoHash(page, '#seats?council=council_a');
  await page.locator('[data-fill]').first().click(); await page.waitForTimeout(300);
  const opts = await page.locator('.modal select').first().evaluate(s => [...s.options].map(o => o.textContent));
  check(opts.some(o => /نورة · غير محدد/.test(o)), 'منتقي المقعد: «نورة · غير محدد»', opts.join('|'));
  await closeAll(page);
}

async function cb(page) {
  console.log(`${TAG} (b) الموارد ← المقاعد ← الورشة بلا إعادة تحميل، والإعادة التلقائية`);
  await gotoHash(page, '#workshop?id=ws1');
  check(/فرد جديد \(خارجي\)/.test(await page.locator('#app-root').innerText()), 'بطاقة الورشة من السجل الحي: (خارجي)');
  await gotoHash(page, '#resources?rt=ind&rid=ind_w&tab=data');
  await page.evaluate(() => { const r = window.__manzuma.router; window.__sr = 0; if (!r.__w) { const o = r.softRefresh.bind(r); r.softRefresh = () => { window.__sr++; o(); }; r.__w = 1; } });
  await changeAff(page, 'internal', 'انضم إلى الفريق');
  check(await page.evaluate(() => window.__sr) === 0, 'AR1: الحفظ بـafter لا يرسم الصفحة مرة ثانية تلقائياً', String(await page.evaluate(() => window.__sr)));
  check((await indOf(page, 'ind_w')).affiliation === 'internal', 'حُفظ داخلياً');
  check(/داخلي/.test(await page.locator('[data-badge]').innerText()), 'الشارة «داخلي»');
  await gotoHash(page, '#seats?council=council_a');
  const s3 = await page.locator('.st-seat, [data-seat-no="3"], [role="listitem"]').filter({ hasText: 'وليد' }).first().innerText();
  check(/غير محدد/.test(s3), 'لا ننسخ التصنيف العام إلى الكيان', short(s3));
  await gotoHash(page, '#workshop?id=ws1');
  const w = await page.locator('#app-root').innerText();
  check(/فرد جديد \(داخلي\)/.test(w) && !/فرد خارجي جديد/.test(w), 'الورشة: «فرد جديد (داخلي)»', short(w.match(/فرد[^\n]{0,40}/)?.[0]));
  /* تغيير من خارج الصفحة (كمزامنة أو مكوّن آخر): تُعاد رسم الصفحة الحالية تلقائياً */
  await storeDo(page, "return store.actUpdate('individuals', 'ind_w', { affiliation: 'external' })");
  await page.waitForTimeout(500);
  check(/فرد جديد \(خارجي\)/.test(await page.locator('#app-root').innerText()), 'الورشة تتحدث تلقائياً بعد تغيير خارجي');
  await gotoHash(page, '#seats?council=council_a');
  await storeDo(page, "return store.actUpdate('individuals', 'ind_w', { affiliation: 'internal' })");
  await page.waitForTimeout(500);
  const s3b = await page.locator('[role="listitem"]').filter({ hasText: 'وليد' }).first().innerText();
  check(/غير محدد/.test(s3b), 'يبقى تصنيف الكيان مستقلاً', short(s3b));
}

async function cc(page) {
  console.log(`${TAG} (c) التثبيت وإلغاؤه ← الموارد وسجل الانتماء`);
  await gotoHash(page, '#seats?council=council_a');
  await act(page.locator('[role="listitem"]').filter({ hasText: 'سارة' }).locator('[data-to="confirmed"]').first()); await page.waitForTimeout(700);
  check((await indOf(page, 'ind_s')).affiliation === 'external', 'التثبيت لا يغيّر الانتماء العام');
  check(/داخلي/.test(await page.locator('[role="listitem"]').filter({ hasText: 'سارة' }).first().innerText()), 'وصار داخلياً في كيان المجلس (v6_115)');
  await gotoHash(page, '#resources?rt=ind&rid=ind_s&tab=data');
  check(/خارجي/.test(await page.locator('[data-badge]').innerText()), 'المورد بقي خارجياً');
  await gotoHash(page, '#seats?council=council_a');
  await act(page.locator('[role="listitem"]').filter({ hasText: 'سارة' }).locator('[data-to="invited"]').first()); await page.waitForTimeout(400);
  check(!await page.locator('.modal[data-open=true]').count(), 'إلغاء التثبيت لا يقترح تغيير صفة الشخص');

  check((await seatOf(page, 's2')).status === 'invited' && (await indOf(page, 'ind_s')).affiliation === 'external', 'المقعد «مدعو» والفرد خارجي');
  const lg = await logOf(page, 'ind_s');
  check(!lg.some(r => !r.org_id && /مقعد/.test(r.reason || '')), 'لا قيد للانتماء العام عند تغيير المقعد');
  check(lg.filter(r => r.org_id === 'org_m').map(r => r.to_aff ?? '—').join() === 'internal,—', 'وفي كيان المجلس: داخلي مع التثبيت، ثم انتهى مع انتهائه', lg.map(r => `${r.org_id}:${r.to_aff}`).join());
  await gotoHash(page, '#resources?rt=ind&rid=ind_s&tab=data');
  check(/خارجي/.test(await page.locator('[data-badge]').innerText()), 'الموارد: سارة «خارجي»');
  console.log(TAG, 'تعديل الانتماء العام مستقل عن المقعد');
  await gotoHash(page, '#resources?rt=ind&rid=ind_k&tab=data');
  await page.locator('[data-aff-change]').click(); await page.waitForTimeout(300);
  check(!await page.locator('[data-name=seats]').count(), 'لا تُعدل المقاعد من الانتماء العام');
  await closeAll(page);
  await changeAff(page, 'external', 'انتهى التعاقد');
  check((await indOf(page, 'ind_k')).affiliation === 'external' && (await seatOf(page, 's1')).status === 'confirmed', 'التصنيف خارجي والمقعد مؤكد');
  await undo(page);
  check((await indOf(page, 'ind_k')).affiliation === 'internal' && (await seatOf(page, 's1')).status === 'confirmed', 'التراجع يعيدهما');
}

async function cd(page) {
  console.log(`${TAG} (d) «تراجع» بعد مغادرة الصفحة، وتراجع لا يكتب فوق تغيير لاحق`);
  await gotoHash(page, '#resources?rt=ind&rid=ind_x&tab=data&f_o=&f_c=');
  await changeAff(page, 'internal', 'انضم');
  await gotoHash(page, '#seats?council=council_a');
  await undo(page);
  check(/^#council\?id=council_a/.test(await hash(page)), 'الرابط ما زال المقاعد', await hash(page));
  check(await page.locator('.st-seats').count() === 1 && !(await page.locator('.rs-hero-one, .psn-hero').count()), 'الصفحة الحالية هي المقاعد (لا رسم لصفحة المورد القديمة)');
  check((await indOf(page, 'ind_x')).affiliation === 'external', 'التراجع أعاد «خارجي»');
  /* تثبيت ثم تغيير يدوي ثم تراجع التثبيت: لا يكتب فوق اليدوي */
  await act(page.locator('[role="listitem"]').filter({ hasText: 'وليد' }).locator('[data-to="proposed"], [data-to="invited"]').first()).catch(() => {});
  await page.waitForTimeout(400); await closeAll(page);
  await storeDo(page, "return store.actUpdate('individuals', 'ind_w', { affiliation: 'external', affiliation_at: null })");
  await page.waitForTimeout(300);
  await act(page.locator('[role="listitem"]').filter({ hasText: 'وليد' }).locator('[data-to="confirmed"]').first()); await page.waitForTimeout(700);
  check((await indOf(page, 'ind_w')).affiliation === 'external', 'وليد احتفظ بتصنيفه');
  await storeDo(page, "return store.actUpdate('individuals', 'ind_w', { affiliation: 'external', affiliation_at: '2026-12-20T00:00:00Z' })");
  await page.waitForTimeout(300);
  await undo(page);
  check((await indOf(page, 'ind_w')).affiliation === 'external' && (await indOf(page, 'ind_w')).affiliation_at === '2026-12-20T00:00:00Z', 'تراجع التثبيت لم يكتب فوق التغيير اليدوي');
}

async function ch(page) {
  console.log(`${TAG} (h) سحب جارٍ يؤجل الرسم التلقائي (AR2)`);
  await gotoHash(page, '#seats?council=council_a');
  await page.evaluate(() => document.querySelector('.st-seats').classList.add('is-reordering'));
  await storeDo(page, "return store.actUpdate('individuals', 'ind_x', { affiliation: 'internal' })");
  await page.waitForTimeout(400);
  check(await page.evaluate(() => !!document.querySelector('.st-seats.is-reordering')), 'الجذر لم يُعَد رسمه أثناء السحب');
  await page.evaluate(() => document.querySelector('.st-seats').classList.remove('is-reordering'));
  await page.waitForTimeout(800);
  check(await page.evaluate(() => !document.querySelector('.st-seats.is-reordering')), 'رُسم بعد انتهاء السحب');
  await storeDo(page, "return store.actUpdate('individuals', 'ind_x', { affiliation: 'external' })");
  await page.waitForTimeout(400);
}

async function ce(page) {
  console.log(`${TAG} (e) شارة «المحذوفات» تتحدث`);
  const badge = () => page.evaluate(() => { const b = document.getElementById('trash-badge'); return b ? { n: b.textContent, hidden: b.hidden } : null; });
  const before = await badge();
  check(!!before, 'للبند معرّف شارة', JSON.stringify(before));
  await storeDo(page, "return store.actRemove('individuals', 'ind_u')");
  await page.waitForTimeout(400);
  const n = await page.evaluate(() => window.__manzuma.store.trash().length);
  const after = await badge();
  check(after && Number(after.n || 0) === n && (n ? !after.hidden : after.hidden), 'الشارة = عدد المحذوفات بعد الحذف', JSON.stringify({ after, n }));
}

async function cf(page) {
  console.log(`${TAG} (f) رفض سطر السجل: التغيير يبقى بخطأ دائم ظاهر`);
  await page.evaluate(() => localStorage.setItem('mw-reject-insert', 'affiliation_log'));
  await gotoHash(page, '#resources?rt=ind&rid=ind_s&tab=data');
  const n0 = (await logOf(page, 'ind_s')).length;
  await changeAff(page, 'internal', 'اختبار الرفض');
  check((await indOf(page, 'ind_s')).affiliation === 'internal', 'الانتماء بقي «داخلي» (لا إرجاع صامت)');
  check((await logOf(page, 'ind_s')).length === n0, 'لا سطر سجل (رُفض)');
  if (process.env.E2E_DEBUG) console.log(await page.evaluate(() => [document.querySelector('.toast-container')?.outerHTML, JSON.stringify(window.__manzuma.store.full.features)]));
  await page.waitForTimeout(5000);
  const st = page.locator('.toast-sticky');
  check(await st.count() >= 1 && /سجل الانتماء/.test(await st.last().innerText()), 'خطأ دائم ظاهر بعد 5 ثوانٍ', short(await st.last().innerText().catch(() => '')));
  check(/داخلي/.test(await page.locator('[data-badge]').innerText()), 'الشارة «داخلي»');
  await st.last().locator('button').click();
  await page.evaluate(() => localStorage.removeItem('mw-reject-insert'));
}

async function cg(page) {
  console.log(`${TAG} (g) لا تمرير أفقي`);
  for (const h of ['#resources', '#seats?council=council_a', '#workshop?id=ws1']) {
    await gotoHash(page, h);
    check(await overflow(page) <= 1, `بلا تمرير أفقي ${h}`);
  }
}
const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
/* T4: ما دون الفعل الأول في صف المقعد والمتطلب داخل «⋯» */
async function act(loc) {
  const more = loc.locator('xpath=ancestor::details[contains(@class,"gv-more")][1]');
  if (await more.count() && !await more.evaluate(d => d.open)) await more.locator('summary').click();
  await loc.click();
}
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(500); }
async function reload(page) { await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(400); }
async function closeAll(page) { for (let i = 0; i < 4; i++) { if (!(await page.locator('.modal[data-open="true"]').count())) return; await page.locator('#modal-cancel').click(); await page.waitForTimeout(250); } }
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
async function confirmModal(page) { await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(600); }
async function undo(page) { await page.locator('.toast-undo .tu-btn').last().click(); await page.waitForTimeout(700); }


const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of (process.env.ONLY ? [{ width: 1280, height: 800 }] : [{ width: 1280, height: 800 }, { width: 390, height: 844 }])) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_cs')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('wb_nav_mode', 'ops');   /* T2: أفعال التعديل في «التشغيل»؛ «القيادة» تقرأ صفحاته بلا أفعال */
        sessionStorage.setItem('e2e_seeded_cs', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of (process.env.ONLY ? [eval(process.env.ONLY)] : [ca, cb, cc, cd, ch, ce, cf, cg])) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الاتساق (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الاتساق سليم.');
