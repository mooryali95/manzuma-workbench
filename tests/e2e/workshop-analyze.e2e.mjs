/**
 * tests/e2e/workshop-analyze.e2e.mjs (W2 «التحليل التلقائي للورش») بمحلّل مزيّف في الوضع المحلي (بلا شبكة):
 * الزر مخفي بلا المفتاح وظاهر به؛ «✨ حلّل» يُنزل بطاقات مقترحة في أعمدتها (والأشخاص) بالاقتباس والثقة؛ شارة المطابقة وتغييرها ومسحها؛
 * الاعتماد (الشخص غير المطابق فرد خارجي جديد، والمطابق يُربط، والجهة المطابقة تُربط)؛ «تراجع» آخر دفعة؛ إعادة التحليل بلا تكرار؛
 * غير الكاتب بلا زر؛ دون اتصال معطّل برسالة؛ 1280 و390 بلا تمرير أفقي.
 *   node tests/e2e/workshop-analyze.e2e.mjs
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

const BODY = 'حضرت جمعية إنسان وشركة نهر.\nنناقش مشروع منصة الرعاية.\nفكرة صندوق الوقف.\nقرر الحضور اعتماد الخطة.\nيتولى سالم إعداد التقرير قبل 2026-12-30.\nتحدث الأستاذ خالد العتيبي والمهندسة نورة القحطاني.';
const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }],
  councils: [{ id: 'council_m', name_ar: 'المجلس التنفيذي', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'org_m' }],
  portfolios: [{ id: 'pf_m', key: 'm', name_ar: 'محفظة النمو', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_m' }],
  concepts: [{ id: 'dl_m', name: 'عام', entity_type: 'مفهوم', portfolio_id: 'pf_m', council_id: 'council_m', is_active: true, is_default_line: true }],
  products: [],
  initiatives: [{ id: 'i_ah', name: 'بناء الأهلية', entity_type: 'مبادرة', parent_id: 'dl_m', portfolio_override_id: 'pf_m', is_active: true, status: 'active' }],
  projects: [{ id: 'j_pl', name: 'منصة الرعاية', entity_type: 'مشروع', parent_id: 'dl_m', portfolio_override_id: 'pf_m', is_active: true, status: 'active' }],
  entities: [{ id: 'ent_x', name_ar: 'جمعية إنسان', kind: 'association' }, { id: 'ent_n', name_ar: 'شركة نهر', kind: 'company' }],
  individuals: [{ id: 'ind_k', name_ar: 'خالد العتيبي', affiliation: 'internal' }],
  tasks: [], decisions: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }],
  workshops: [{ id: 'ws_ai', title: 'ورشة الأيتام', held_on: '2026-12-01', org_id: 'org_m', council_id: null, status: 'draft', source: 'manual', summary: '', body: BODY, files: [], cards: [] }]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const J = (x) => JSON.stringify(x);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(500); }
async function reload(page) { await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(400); }
async function closeAll(page) { for (let i = 0; i < 3; i++) { if (!(await page.locator('.os-sheet, .modal[data-open="true"]').count())) return; await page.keyboard.press('Escape'); await page.waitForTimeout(200); } }
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const loc = (page) => page.evaluate(() => decodeURIComponent(location.hash));
async function confirmModal(page) { await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(500); }
async function confirmDiffDlg(page) { await page.waitForSelector('[data-imp="diff"]', { timeout: 5000 }); await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(700); }
const ws = async (page) => ((await LS(page)).workshops || []).find(w => w.id === 'ws_ai') || {};
const cardEl = (page, title) => page.locator('.ws-c', { hasText: title });
const cardOf = async (page, title) => ((await ws(page)).cards || []).find(c => c.title === title) || {};
const undo = (page) => page.locator('.toast-undo .tu-btn').last().click().then(() => page.waitForTimeout(700));

const aiCards = async (page) => ((await ws(page)).cards || []).filter(c => c.origin === 'ai');
const byTitle = (page, title) => page.locator('.ws-c').filter({ has: page.locator('h4', { hasText: title }) });
const btn = (page) => page.locator('[data-ws="analyze"]');
async function analyze(page) { await btn(page).click(); await page.waitForTimeout(900); }

async function sa(page) {
  console.log(`${TAG} (a) الزر بالمفتاح وبدونه`);
  await gotoHash(page, '#workshop?id=ws_ai'); await page.waitForTimeout(400);
  check(await page.locator('[data-ws-col]').count() === 6 && await page.locator('[data-ws-col="people"]').count() === 1, 'ستة أعمدة منها «الأشخاص»');
  check(await btn(page).count() === 0, 'بلا المفتاح: لا زر «حلّل»');
  await page.evaluate(() => localStorage.setItem('manzuma_ws_ai', '1'));
  await reload(page); await gotoHash(page, '#workshop?id=ws_ai');
  check(await page.waitForSelector('[data-ws="analyze"]', { timeout: 5000 }).then(() => true, () => false), 'بالمفتاح: الزر ظاهر');
}
async function sb(page) {
  console.log(`${TAG} (b) التحليل`);
  await analyze(page);
  const cards = await aiCards(page);
  const cols = Object.fromEntries(['entities', 'works', 'ideas', 'decisions', 'tasks', 'people'].map(k => [k, cards.filter(c => c.col === k).length]));
  check(cards.length === 8 && cards.every(c => c.state === 'proposed' && c.ai_batch && typeof c.confidence === 'number'), 'ثماني بطاقات مقترحة بالدفعة والثقة', J(cols));
  check(cols.people === 2 && cols.entities === 2 && cols.tasks === 1, 'كل بطاقة في عمودها (والأشخاص)', J(cols));
  const pc = byTitle(page, 'نورة القحطاني');
  check(await pc.locator('.ws-ai').count() === 1 && (await pc.locator('.ws-q').innerText()).includes('المهندسة نورة'), 'بطاقة الشخص بالثقة والاقتباس');
  const t = cards.find(c => c.col === 'tasks');
  check(t.owner === 'سالم' && t.due === '2026-12-30', 'المهمة بمسؤولها وتاريخها', J(t));
  check(await byTitle(page, 'جمعية إنسان').locator('.ws-match.on').count() === 1, 'شارة «مطابق لـ…» على الجهة الموجودة');
  check((await page.locator('[data-ws="ai-undo"]').innerText()).includes('8'), '«تراجع عن التحليل» بعدد الدفعة');
}
async function sc(page) {
  console.log(`${TAG} (c) تغيير المطابقة ومسحها`);
  const card = () => byTitle(page, 'منصة الرعاية');
  check((await card().locator('.ws-match').innerText()).includes('منصة الرعاية'), 'العمل مطابق للموجود');
  await card().locator('[data-ws-act="match"]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="m"]').selectOption('i_ah'); await confirmModal(page);
  check((await cardOf(page, 'منصة الرعاية')).match?.id === 'i_ah' && (await card().locator('.ws-match').innerText()).includes('بناء الأهلية'), 'غُيّرت المطابقة');
  await card().locator('[data-ws-act="match"]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="m"]').selectOption(''); await confirmModal(page);
  check((await cardOf(page, 'منصة الرعاية')).match?.none === true && (await card().locator('.ws-match').innerText()).includes('ستُنشأ جديدة'), 'مُسحت المطابقة صراحة');
}
/* v6_116: المالك يُسأل عن الشخص؛ والمطابق اقتراح لا جواب */
const answer = async (page, act) => { await page.locator(`[data-pn-ask] [data-pn-act="${act}"]`).click(); await page.waitForTimeout(500); if (act === 'new') { await page.locator('#modal-confirm').click(); await page.waitForTimeout(500); } };
async function sd(page) {
  console.log(`${TAG} (d) الاعتماد`);
  const n0 = ((await LS(page)).individuals || []).length;
  await byTitle(page, 'نورة القحطاني').locator('[data-ws-act="approve"]').click(); await answer(page, 'new');
  let s = await LS(page);
  const nora = (s.individuals || []).find(p => p.name_ar === 'نورة القحطاني');
  check(nora && nora.affiliation === 'external' && String(nora.notes).includes('ورشة الأيتام'), 'الشخص غير المطابق فرد خارجي جديد موسوم', J(nora));
  check((await cardOf(page, 'نورة القحطاني')).result?.id === nora?.id, 'البطاقة مرتبطة بالفرد الجديد');
  await byTitle(page, 'خالد العتيبي').locator('[data-ws-act="approve"]').click(); await answer(page, 'pick');
  s = await LS(page);
  check(s.individuals.length === n0 + 1 && (await cardOf(page, 'خالد العتيبي')).result?.id === 'ind_k', 'الشخص المطابق يُربط ولا يُكرَّر');
  const ne = s.entities.length;
  await byTitle(page, 'شركة نهر').locator('[data-ws-act="approve"]').click(); await confirmDiffDlg(page);
  s = await LS(page);
  check(s.entities.length === ne && (await cardOf(page, 'شركة نهر')).result?.id === 'ent_n', 'الجهة المطابقة تُربط');
  /* المسح الصريح للمطابقة ⇒ جديدة رغم تطابق الاسم */
  await byTitle(page, 'جمعية إنسان').locator('[data-ws-act="match"]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="m"]').selectOption(''); await confirmModal(page);
  check((await cardOf(page, 'جمعية إنسان')).match?.none === true && (await byTitle(page, 'جمعية إنسان').locator('.ws-match').innerText()).includes('ستُنشأ جديدة'), 'بلا مطابقة صراحة: الشارة «ستُنشأ جديدة»');
  await byTitle(page, 'جمعية إنسان').locator('[data-ws-act="approve"]').click();
  await page.waitForSelector('[data-imp="diff"]', { timeout: 5000 });
  check((await page.locator('.modal[data-open="true"]').last().innerText()).includes('جهة جديدة'), 'المعاينة تقول «جهة جديدة»');
  await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(700);
  s = await LS(page);
  const dup = s.entities.filter(e => e.name_ar === 'جمعية إنسان' && !e.deleted_at);
  check(dup.length === 2 && (await cardOf(page, 'جمعية إنسان')).result?.id !== 'ent_x', 'أُنشئت جهة جديدة بعد المسح الصريح');
}
async function se(page) {
  console.log(`${TAG} (e) التراجع وإعادة التحليل`);
  await page.locator('[data-ws="ai-undo"]').click(); await page.waitForTimeout(700);
  let cards = await aiCards(page);
  check(cards.length === 4 && cards.every(c => c.state === 'approved'), '«تراجع» يزيل مقترحات الدفعة ويبقي المعتمد', J(cards.map(c => c.title)));
  await analyze(page);
  cards = await aiCards(page);
  check(cards.length === 8, 'إعادة التحليل تعيد المزال فقط', String(cards.length));
  await analyze(page);
  check((await aiCards(page)).length === 8, 'تحليل ثالث بلا تكرار');
}
async function sf(page) {
  console.log(`${TAG} (f) غير الكاتب ودون اتصال`);
  const r = await page.evaluate(async () => {
    const m = await import('/js/views/workshops.js');
    const { store, router } = window.__manzuma;
    const ro = new Proxy(store, { get: (t, k) => k === 'auth' ? { isOwner: false } : k === 'canWrite' ? false : (typeof t[k] === 'function' ? t[k].bind(t) : t[k]) });
    const root = document.getElementById('app-root');
    m.renderWorkshops(root, ro, router, { id: 'ws_ai' });
    await new Promise(res => setTimeout(res, 300));
    return { analyze: root.querySelectorAll('[data-ws="analyze"]').length, match: root.querySelectorAll('[data-ws-act="match"]').length };
  });
  check(r.analyze === 0 && r.match === 0, 'غير الكاتب: لا زر ولا تغيير مطابقة', J(r));
  await gotoHash(page, '#workbench'); await gotoHash(page, '#workshop?id=ws_ai');
  await page.context().setOffline(true); await page.waitForTimeout(500);
  check(await btn(page).isDisabled() && (await page.locator('[data-ws="ai-off"]').innerText()).includes('دون اتصال'), 'دون اتصال: الزر معطّل برسالة واضحة');
  await page.context().setOffline(false); await page.waitForTimeout(800);
  check(!(await btn(page).isDisabled()), 'بعد عودة الاتصال: يعمل');
  const ov = await overflow(page);
  check(ov <= 1, 'بلا تمرير أفقي', ov > 1 ? await page.evaluate(() => [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().left < -1 || e.getBoundingClientRect().right > innerWidth + 1).slice(0, 4).map(e => e.className + ':' + e.textContent.slice(0, 30)).join(' | ')) : '');
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_wsa')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('wb_nav_mode', 'ops');   /* T2: أفعال التعديل في «التشغيل»؛ «القيادة» تقرأ صفحاته بلا أفعال */
        sessionStorage.setItem('e2e_seeded_wsa', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#workbench`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of [sa, sb, sc, sd, se, sf]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص تحليل الورش (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص تحليل الورش سليم.');
