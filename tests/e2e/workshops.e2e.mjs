/**
 * tests/e2e/workshops.e2e.mjs (W1 «ورش العمل»): الإنشاء والوسم، النص والاقتراح وملف VTT و«أضف المحدد»، النقل بالسحب و«انقل إلى» والإسقاط والحذف بتراجع،
 * الاعتماد في كل عمود (جهة موجودة بلا تكرار، جهة جديدة بتراجع، ربط بعمل، إطار إلى مشروع بـ«وُلد في»، قرار، مهمة)، الملخص، الإنهاء والمكتبة والفلاتر،
 * ورشة من اجتماع MI، دون اتصال، غير الكاتب؛ 1280 و390.
 *   node tests/e2e/workshops.e2e.mjs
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
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_c', name_ar: 'CMO', kind: 'company', sort_order: 2, is_active: true }],
  councils: [{ id: 'council_m', name_ar: 'المجلس التنفيذي', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'org_m' }],
  portfolios: [{ id: 'pf_m', key: 'm', name_ar: 'محفظة النمو', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_m' }],
  concepts: [{ id: 'dl_m', name: 'عام', entity_type: 'مفهوم', portfolio_id: 'pf_m', council_id: 'council_m', is_active: true, is_default_line: true }],
  products: [],
  initiatives: [{ id: 'i_ah', name: 'بناء الأهلية', entity_type: 'مبادرة', parent_id: 'dl_m', portfolio_override_id: 'pf_m', is_active: true, status: 'active' }],
  projects: [{ id: 'j_pl', name: 'منصة الرعاية', entity_type: 'مشروع', parent_id: 'dl_m', portfolio_override_id: 'pf_m', is_active: true, status: 'active' }],
  entities: [{ id: 'ent_x', name_ar: 'جمعية إنسان', kind: 'association' }],
  tasks: [], decisions: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }],
  mi_meetings: [{ id: 'mi_1', title: 'اجتماع الأيتام', started_at: '2026-12-01T09:00:00Z', state: 'imported', entity_key: 'org_m', summary: 'ملخص الاجتماع',
    transcript: 'نص الاجتماع', decisions: [{ text: 'اعتماد المسار' }], actions: [{ text: 'مخاطبة الوزارة', owner: 'سارة', due: '2026-12-20' }] }]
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
const ws = async (page) => ((await LS(page)).workshops || []).find(w => !w.deleted_at && w.source !== 'mi') || {};
const cardEl = (page, title) => page.locator('.ws-c', { hasText: title });
const cardOf = async (page, title) => ((await ws(page)).cards || []).find(c => c.title === title) || {};
const undo = (page) => page.locator('.toast-undo .tu-btn').last().click().then(() => page.waitForTimeout(700));

async function sa(page) {
  console.log(`${TAG} (a) القائمة والإنشاء`);
  await gotoHash(page, '#admin?tab=workbench');
  check(await page.locator('[data-adm="workshops"]').count() === 1, 'رابط «ورش العمل» في الإدارة ← الورشة');
  await gotoHash(page, '#workshops');
  check(await page.locator('[data-ws="empty"]').count() === 1, 'لا ورش بعد');
  await page.locator('[data-ws="new"]').click(); await page.waitForTimeout(300);
  await page.fill('[data-name="title"]', 'ورشة الأيتام'); await page.locator('[data-name="org_id"]').selectOption('org_m');
  await confirmModal(page); await page.waitForTimeout(400);
  check((await loc(page)).startsWith('#workshop?id='), 'تفتح الورشة بعد الإنشاء', await loc(page));
  check((await page.locator('.ws-tag').innerText()).includes('ورشة الأيتام') && (await page.locator('.ws-tag').innerText()).includes('منظومة'), 'الوسم بالاسم والتاريخ والجهة');
  check(await page.locator('[data-ws-col]').count() === 6, 'ستة أعمدة (W2: الأشخاص)');
  check(await overflow(page) <= 1, 'بلا تمرير أفقي');
}
async function sb(page) {
  console.log(`${TAG} (b) النص والاقتراح والملف`);
  const text = 'الجهات:\n- جمعية انسان\n- شركة نهر\nالمشاريع:\n- منصة الرعاية\nالأفكار:\n- صندوق منح الأيتام\nالقرارات:\n- اعتماد الشراكة\nالمهام:\n- إعداد المسودة';
  await page.fill('[data-ws="body"]', text); await page.locator('[data-ws="body"]').dispatchEvent('change'); await page.waitForTimeout(500);
  check((await ws(page)).body.includes('شركة نهر'), 'المحضر يُحفظ');
  await page.locator('[data-ws="suggest"]').click(); await confirmDiffDlg(page);
  const cards = (await ws(page)).cards || [];
  check(cards.length === 6 && cards.every(c => c.state === 'proposed'), 'ست بطاقات مقترحة', J(cards.map(c => c.title)));
  check(await page.locator('[data-ws-col="entities"] .ws-c').count() === 2, 'الجهات في عمودها');
  await page.locator('[data-ws="file"]').setInputFiles({ name: 'محضر.vtt', mimeType: 'text/vtt', buffer: Buffer.from('WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.000\nسطر من التسجيل\n') });
  await page.waitForTimeout(900);
  const w = await ws(page);
  check(w.files.length === 1 && w.body.includes('سطر من التسجيل') && !w.body.includes('-->'), 'ملف VTT يُرفق ونصه يُضاف بلا توقيت', short(w.body.slice(-80)));
  /* أضف المحدد */
  await page.evaluate(() => { const t = document.querySelector('[data-ws="body"]'); const i = t.value.indexOf('سطر من التسجيل'); t.focus(); t.setSelectionRange(i, i + 14); });
  await page.locator('[data-ws-quote="ideas"]').click(); await page.waitForTimeout(300);
  check((await page.locator('[data-name="title"]').inputValue()) === 'سطر من التسجيل', 'المحدد عنواناً للبطاقة');
  await confirmModal(page);
  check((await cardOf(page, 'سطر من التسجيل')).col === 'ideas', 'بطاقة من المحدد في الأفكار');
}
async function sc(page) {
  console.log(`${TAG} (c) النقل بالسحب و«انقل إلى»`);
  await cardEl(page, 'سطر من التسجيل').locator('[data-ws-move]').selectOption('tasks'); await page.waitForTimeout(500);
  check((await cardOf(page, 'سطر من التسجيل')).col === 'tasks', '«انقل إلى» المهام');
  if ((await page.viewportSize()).width > 800) {
    await cardEl(page, 'سطر من التسجيل').dragTo(page.locator('[data-ws-col="ideas"] .ws-cards')); await page.waitForTimeout(600);
    check((await cardOf(page, 'سطر من التسجيل')).col === 'ideas', 'السحب إلى الأفكار');
  }
  await cardEl(page, 'سطر من التسجيل').locator('[data-ws-act="drop"]').click(); await page.waitForTimeout(400);
  check((await cardOf(page, 'سطر من التسجيل')).state === 'dropped', '«أسقط»');
  await cardEl(page, 'سطر من التسجيل').locator('[data-ws-act="del"]').click(); await page.waitForTimeout(400);
  check(!(await cardOf(page, 'سطر من التسجيل')).id, 'حذف البطاقة'); await undo(page);
  check((await cardOf(page, 'سطر من التسجيل')).id, '«تراجع» يعيدها');
}
async function sd(page) {
  console.log(`${TAG} (d) الاعتماد في كل عمود`);
  const n0 = ((await LS(page)).entities || []).length;
  await cardEl(page, 'جمعية انسان').locator('[data-ws-act="approve"]').click(); await confirmDiffDlg(page);
  let s = await LS(page);
  check(s.entities.length === n0 && (await cardOf(page, 'جمعية انسان')).result?.id === 'ent_x', 'الجهة الموجودة تُربط ولا تُكرَّر');
  await cardEl(page, 'شركة نهر').locator('[data-ws-act="approve"]').click(); await confirmDiffDlg(page);
  s = await LS(page);
  const nahr = s.entities.find(e => e.name_ar === 'شركة نهر');
  check(nahr && nahr.notes.includes('ورشة الأيتام'), 'جهة جديدة موسومة بالورشة');
  await undo(page);
  check(!(await LS(page)).entities.some(e => e.name_ar === 'شركة نهر' && !e.deleted_at) && (await cardOf(page, 'شركة نهر')).state === 'proposed', '«تراجع» يزيل الجهة ويعيد البطاقة مقترحة');
  /* عمل موجود: ربط */
  await cardEl(page, 'منصة الرعاية').locator('[data-ws-act="approve"]').click(); await page.waitForTimeout(300);
  check(await page.locator('[data-name="mode"]').inputValue() === 'link', 'يقترح الربط بالعمل المشابه');
  await confirmModal(page); await confirmDiffDlg(page);
  check((await cardOf(page, 'منصة الرعاية')).result?.id === 'j_pl', 'رُبط بالعمل الموجود');
  /* إطار ← مبادرة */
  await cardEl(page, 'صندوق منح الأيتام').locator('[data-ws-act="approve"]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="mode"]').selectOption('create'); await page.locator('[data-name="table"]').selectOption('projects');
  await confirmModal(page); await confirmDiffDlg(page);
  s = await LS(page);
  const p = (s.projects || []).find(x => x.name === 'صندوق منح الأيتام');
  check(p && p.workshop_id && String(p.description).includes('وُلد في'), 'الإطار صار مشروعاً بأصله «وُلد في»', J(p && { w: p.workshop_id, d: p.description }));
  /* قرار */
  await cardEl(page, 'اعتماد الشراكة').locator('[data-ws-act="approve"]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="item"]').selectOption('i_ah'); await confirmModal(page); await confirmDiffDlg(page);
  s = await LS(page);
  check((s.decisions || []).some(d => String(d.outcome).includes('اعتماد الشراكة')), 'القرار في السجل');
  /* مهمة */
  await cardEl(page, 'إعداد المسودة').locator('[data-ws-act="approve"]').click(); await page.waitForTimeout(300);
  await confirmModal(page); await confirmDiffDlg(page);
  s = await LS(page);
  check((s.tasks || []).some(t => t.title === 'إعداد المسودة' && t.source === 'workshop' && !t.follow_council_id && (t.history || []).some(h => h.workshop)), 'المهمة في المهام، من ورشة، وخاصة بي');
  check(await page.locator('.ws-c.approved').count() === 5, 'خمس بطاقات معتمدة على اللوحة');
}
async function se(page) {
  console.log(`${TAG} (e) الملخص والإنهاء والمكتبة`);
  await page.locator('[data-ws="summary"]').click(); await page.waitForTimeout(500);
  const t = await page.locator('[data-ws="print"]').innerText();
  check(t.includes('صندوق منح الأيتام') && t.includes('مشروع جديد') && t.includes('🏷'), 'الملخص بالمخرجات والوسم', short(t));
  await page.goBack(); await page.waitForTimeout(500);
  await page.locator('[data-ws="status"]').click(); await confirmDiffDlg(page);
  check((await ws(page)).status === 'done' && await page.locator('[data-ws="body"][readonly]').count() === 1, 'انتهت الورشة وصارت للقراءة');
  await gotoHash(page, '#admin?tab=archive&sub=library');
  await page.waitForTimeout(500);
  const lib = page.locator('.lib-card', { hasText: 'ورشة الأيتام' });
  check(await lib.count() === 1 && await lib.locator('[data-lib="open"]').count() === 1, 'الورشة في «مكتبة الأرشيف» بـ«افتح الورشة»');
  await gotoHash(page, '#workshops?wst=done');
  check(await page.locator('[data-ws-card]').count() === 1, 'فلتر «منتهية» في الرابط');
  await reload(page);
  check(await page.waitForSelector('.chip.on[data-ws-st="done"]', { timeout: 8000 }).then(() => true, () => false), 'يبقى بعد التحميل');   /* انتظار الرسم بعد التحميل لا مهلة ثابتة (بطء CI) */
  check(await overflow(page) <= 1, 'بلا تمرير أفقي');
}
async function sf(page) {
  console.log(`${TAG} (f) من اجتماع MI ودون اتصال`);
  await gotoHash(page, '#workshops');
  await page.locator('[data-ws="from-mi"]').click(); await page.waitForTimeout(300); await confirmModal(page); await page.waitForTimeout(500);
  const s = await LS(page);
  const m = (s.workshops || []).find(w => w.source === 'mi');
  check(m && m.mi_meeting_id === 'mi_1' && m.cards.length === 2 && m.body === 'نص الاجتماع', 'ورشة من الاجتماع بالنص والقرار والتكليف', J(m && m.cards.map(c => c.col)));
  check((await page.locator('[data-ws-col="tasks"] .ws-c').innerText()).includes('سارة'), 'التكليف بمسؤوله');
  await page.context().setOffline(true); await page.waitForTimeout(300);
  await page.locator('[data-ws-col="tasks"] .ws-c [data-ws-move]').selectOption('ideas'); await page.waitForTimeout(600);
  check(await page.evaluate(() => (window.__manzuma.store.full.workshops || []).find(w => w.source === 'mi').cards.some(c => c.col === 'ideas')), 'دون اتصال: الترتيب يظهر فوراً');
  await page.context().setOffline(false); await page.waitForTimeout(2500);
  check(((await LS(page)).workshops || []).find(w => w.source === 'mi').cards.some(c => c.col === 'ideas'), 'بعد عودة الاتصال: يُحفظ');
}
async function sg(page) {
  console.log(`${TAG} (g) غير الكاتب`);
  const r = await page.evaluate(async () => {
    const m = await import('/js/views/workshops.js');
    const { store, router } = window.__manzuma;
    const ro = new Proxy(store, { get: (t, k) => k === 'auth' ? { isOwner: false } : k === 'canWrite' ? false : (typeof t[k] === 'function' ? t[k].bind(t) : t[k]) });
    const root = document.getElementById('app-root');
    const id = (store.full.workshops || []).find(w => w.source === 'mi').id;
    m.renderWorkshops(root, ro, router, { id });
    return { approve: root.querySelectorAll('[data-ws-act="approve"]').length, add: root.querySelectorAll('[data-ws-add]').length, status: root.querySelectorAll('[data-ws="status"]').length };
  });
  check(r.approve === 0 && r.add === 0 && r.status === 0, 'لا اعتماد ولا إضافة ولا إنهاء', J(r));
  await gotoHash(page, '#workbench');
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_ws')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('wb_nav_mode', 'ops');
        localStorage.setItem('manzuma_mi_cache_v1', JSON.stringify({ at: '2026-12-09T00:00:00Z', rows: f.mi_meetings }));
        sessionStorage.setItem('e2e_seeded_ws', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#workbench`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of [sa, sb, sc, sd, se, sf, sg]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص ورش العمل (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص ورش العمل سليم.');
