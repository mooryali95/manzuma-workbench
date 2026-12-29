/**
 * tests/e2e/mi-meetings.e2e.mjs  (اجتماعات MI ← اللوحة، بتغذية MI مزيّفة في الوضع المحلي)
 *  (a) «📥 الوارد من MI»: المزامنة عند الفتح، البطاقات بشاراتها (مؤكد / «· مقترح» / «بلا تصنيف»)، العدّ بالحالة.
 *  (b) الفلاتر في الرابط (mq/me/ms/mf/mt) وبقاؤها بعد التحميل، و«مسح».
 *  (c) القارئ يجلب التفاصيل عند الفتح، و«استماع» يضع مشغّل الصوت.
 *  (d) «استورد…» بالجهة المقترحة افتراضاً والمجلس والعمل ← معاينة ← «مستورد» وack إلى MI، و«تراجع» يعيده «جديداً».
 *  (e) بعد الاستيراد: اعتماد القرار على العمل (سجل القرارات)، والتكليفات إلى المهام بمعاينة و«تراجع»؛
 *      والاجتماع في «🎙 الاجتماعات» بالمكتبة، وشريحة «📥 ملخص اجتماع MI» في وضع الاجتماع للمجلس.
 *  (f) التحديد المتعدد و«تجاهل المحدد» ثم «أرجِع»؛ ودون اتصال: القراءة من المحفوظ والأفعال معطّلة.
 *  (g) غير المالك لا يرى التبويب ولا المحتوى؛ 390px بلا تمرير أفقي؛ ولا أخطاء JavaScript.
 *   node tests/e2e/mi-meetings.e2e.mjs      (يحتاج playwright)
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

/* ─── البيانات (من فحص H0): كيانان (منظومة وCMO) بمجلس ومحفظة لكلٍّ، ومفهوم ورشة بمبادرة، ومشروع بمراحل ومهمة ─── */
const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_c', name_ar: 'CMO', kind: 'company', sort_order: 2, is_active: true }],
  councils: [{ id: 'council_m', name_ar: 'المجلس التنفيذي', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'org_m' },
    { id: 'council_c', name_ar: 'المجلس التأسيسي', icon: '🏛', color: '#085041', sort_order: 20, is_active: true, status: 'active', org_id: 'org_c' }],
  portfolios: [{ id: 'pf_m', key: 'm', name_ar: 'محفظة النمو', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_m' },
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
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }],
  decisions: [],
  /* تغذية MI المزيّفة (التفاصيل كاملة)؛ mi_meetings تُملأ بالمزامنة */
  mi_feed: [
    { id: 'mi_1', title: 'ورشة الأيتام — الجلسة الأولى', started_at: '2026-12-01T09:00:00Z', duration_min: 75, provider: 'Zoom', has_summary: true,
      suggested_entity: { key: 'org_m', confidence: 0.8 }, summary_preview: 'نقاش بناء الأهلية والشراكات',
      summary: 'نوقشت مبادرة بناء الأهلية للأيتام.\n\n- الشراكة مع جمعية إنسان\n- مجلس أمناء لـCMO',
      decisions: [{ text: 'اعتماد مسار بناء الأهلية ضمن محفظة النمو' }],
      actions: [{ text: 'مخاطبة جمعية إنسان', owner: 'سارة', due: '2026-12-20' }, { text: 'مسودة لائحة مجلس الأمناء', owner: 'خالد' }],
      participants: ['عمر', 'سارة', 'خالد'], transcript: 'عمر: نبدأ بالأهلية…', audio_url: 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=' },
    { id: 'mi_2', title: 'اجتماع المجلس التأسيسي CMO', started_at: '2026-12-03T12:00:00Z', duration_min: 40, provider: 'Meet', has_summary: true,
      suggested_entity: { key: 'org_c', confidence: 1 }, summary_preview: 'تشكيل المجلس', summary: 'تشكيل المجلس التأسيسي.' },
    { id: 'mi_3', title: 'مكالمة عابرة', started_at: '2026-12-05T08:00:00Z', duration_min: 10, has_summary: false }
  ]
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
const MI = '#admin?tab=archive&sub=mi';
const card = (page, id) => page.locator(`[data-mi-card="${id}"]`);
const acks = async (page) => (await LS(page)).mi_acks || [];
const miRow = async (page, id) => ((await LS(page)).mi_meetings || []).find(r => r.id === id) || {};
async function confirmModal(page) { await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(400); }
async function confirmDiffDlg(page) { await page.waitForSelector('[data-imp="diff"]', { timeout: 5000 }); await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(600); }

async function sa(page) {
  console.log(`${TAG} (a) الوارد والمزامنة والشارات`);
  await gotoHash(page, MI);
  await page.waitForSelector('[data-mi-card="mi_3"]', { timeout: 5000 });
  check(await page.locator('.mi-card').count() === 3, 'ثلاثة اجتماعات جديدة بعد المزامنة');
  check((await card(page, 'mi_1').locator('[data-mi="badge"]').innerText()).includes('منظومة · مقترح'), 'شارة «منظومة · مقترح» (ثقة 0.8)');
  check((await card(page, 'mi_2').locator('[data-mi="badge"]').innerText()).trim() === 'CMO', 'شارة «CMO» مؤكدة');
  check((await card(page, 'mi_3').locator('[data-mi="badge"]').innerText()).includes('بلا تصنيف'), 'شارة «بلا تصنيف»');
  check((await page.locator('[data-tab="mi"]').innerText()).includes('3'), 'عدد الجديد في التبويب');
  check(await overflow(page) <= 1, 'بلا تمرير أفقي');
}
async function sb(page) {
  console.log(`${TAG} (b) الفلاتر في الرابط`);
  await page.locator('[data-mi-ent="org_c"]').click(); await page.waitForTimeout(400);
  check((await location(page)).includes('me=org_c') && await page.locator('.mi-card').count() === 1, 'فلتر الجهة في الرابط', await location(page));
  await reload(page);
  check(await page.locator('.mi-card').count() === 1 && await page.locator('[data-mi-ent="org_c"][aria-pressed="true"]').count() === 1, 'يبقى بعد التحميل');
  await page.locator('[data-mi="clear"]').click(); await page.waitForTimeout(400);
  await page.fill('[data-mi="q"]', 'عابرة'); await page.waitForTimeout(900);
  check(await page.locator('.mi-card').count() === 1 && (await location(page)).includes('mq='), 'البحث في الرابط');
  await page.locator('[data-mi="clear"]').click(); await page.waitForTimeout(400);
  check(await page.locator('.mi-card').count() === 3, '«مسح» يعيد الكل');
}
const location = (page) => page.evaluate(() => decodeURIComponent(location.hash));
async function sc(page) {
  console.log(`${TAG} (c) القارئ والاستماع`);
  const c1 = card(page, 'mi_1');
  await c1.locator('[data-mi="reader"] summary').click(); await page.waitForTimeout(500);
  const doc = await c1.locator('[data-mi="doc"]').innerText();
  check(doc.includes('جمعية إنسان') && doc.includes('مخاطبة جمعية إنسان'), 'القارئ يعرض الملخص والتكليفات', short(doc));
  await c1.locator('[data-mi-act="listen"]').click(); await page.waitForTimeout(400);
  check(await c1.locator('audio').count() === 1, 'مشغّل الصوت');
}
async function sd(page) {
  console.log(`${TAG} (d) الاستيراد والتراجع`);
  await card(page, 'mi_1').locator('[data-mi-act="import"]').click(); await page.waitForTimeout(400);
  const sel = page.locator('[data-name="ent"]');
  check(await sel.inputValue() === 'org_m', 'الجهة المقترحة مختارة افتراضاً');
  await page.locator('[data-name="council"]').selectOption('council_m');
  await page.locator('[data-name="item"]').selectOption('j_pl');
  await confirmModal(page);
  check(await page.locator('[data-imp="diff"]').count() > 0, 'معاينة قبل الاستيراد');
  await confirmDiffDlg(page);
  let r = await miRow(page, 'mi_1');
  check(r.state === 'imported' && r.entity_key === 'org_m' && r.council_id === 'council_m' && r.item_id === 'j_pl' && r.actions?.length === 2, 'مستورد بجهته وربطه وتفاصيله', J({ s: r.state, e: r.entity_key }));
  check((await acks(page)).some(a => a.id === 'mi_1' && a.state === 'imported' && a.entity === 'org_m'), 'MI أُبلغ (ack imported)');
  await page.locator('.toast-undo .tu-btn').last().click(); await page.waitForTimeout(700);
  r = await miRow(page, 'mi_1');
  check(r.state === 'new' && !r.entity_key && (await acks(page)).at(-1).state === 'new', '«تراجع» يعيده جديداً ويُبلغ MI');
  /* إعادة الاستيراد للخطوات التالية */
  await card(page, 'mi_1').locator('[data-mi-act="import"]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="council"]').selectOption('council_m');
  await page.locator('[data-name="item"]').selectOption('j_pl');
  await confirmModal(page); await confirmDiffDlg(page);
  check((await miRow(page, 'mi_1')).state === 'imported', 'أُعيد الاستيراد');
}
async function se(page) {
  console.log(`${TAG} (e) القرارات والتكليفات والمكتبة ووضع الاجتماع`);
  await gotoHash(page, MI + '&ms=imported');
  const c1 = card(page, 'mi_1');
  check(await c1.count() === 1 && (await c1.locator('.mi-where').innerText()).includes('منصة الرعاية'), 'المستورد بربطه');
  await c1.locator('[data-mi-act="decide"]').click(); await page.waitForTimeout(300);
  check(await page.locator('[data-name="item"]').inputValue() === 'j_pl', 'العمل المرتبط مختار افتراضاً');
  await confirmModal(page); await page.waitForTimeout(200); await confirmDiffDlg(page);
  let s = await LS(page);
  check((s.decisions || []).some(d => d.item_id === 'j_pl' && d.outcome.includes('بناء الأهلية')), 'القرار في سجل القرارات على العمل');
  check(await card(page, 'mi_1').locator('[data-mi-dec="0"] .mi-done').count() === 1, '«✓ في سجل القرارات»');
  const t0 = (s.tasks || []).length;
  await card(page, 'mi_1').locator('[data-mi-act="tasks"]').click(); await page.waitForTimeout(300);
  await confirmDiffDlg(page);
  s = await LS(page);
  const made = (s.tasks || []).filter(t => t.source === 'mi' && !t.follow_council_id && (t.history || []).some(h => h.mi_meeting));   /* v6_115: القاعدة تقبل المصدر 'mi'، وتُحفظ خاصة */
  check(s.tasks.length === t0 + 2 && made.every(t => t.link_id === 'j_pl') && made.some(t => t.assignee === 'سارة' && t.due_date === '2026-12-20'), 'التكليفان مهمتان مرتبطتان بالمسؤول والتاريخ', J(made.map(t => t.title)));
  await page.locator('.toast-undo .tu-btn').last().click(); await page.waitForTimeout(700);
  s = await LS(page);
  check(s.tasks.length === t0 && !Object.keys((await miRow(page, 'mi_1')).applied?.a || {}).length, '«تراجع» يحذف المهمتين ويعيدهما مقترحتين');
  await gotoHash(page, '#admin?tab=archive&sub=library&lk=meeting');
  check(await page.locator('[data-lib-card="mi:mi_1"]').count() === 1 && await page.locator('[data-lib-card="mi:mi_1"] [data-lib="import"]').count() === 0, 'في «🎙 الاجتماعات» بالمكتبة للقراءة');
  await gotoHash(page, '#orbit?c=council_m&meet=1'); await page.waitForTimeout(600);
  let found = false;
  for (let i = 0; i < 15 && !found; i++) { found = await page.locator('[data-mt="mi"]').count() > 0; if (!found) { await page.locator('.mt [data-next]').click().catch(() => {}); await page.waitForTimeout(150); } }
  check(found && (await page.locator('[data-mt="mi"]').innerText()).includes('بناء الأهلية'), 'شريحة «📥 ملخص اجتماع MI» في وضع الاجتماع');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300); await closeAll(page);
}
async function sf(page) {
  console.log(`${TAG} (f) التجاهل المتعدد والإرجاع ودون اتصال`);
  await gotoHash(page, MI);
  await page.locator('[data-mi="all"]').check(); await page.waitForTimeout(200);
  await page.locator('[data-mi="ignore-many"]').click(); await page.waitForTimeout(300);
  await confirmDiffDlg(page);
  check((await miRow(page, 'mi_2')).state === 'ignored' && (await miRow(page, 'mi_3')).state === 'ignored', 'تُجوهل المحدد');
  await gotoHash(page, MI + '&ms=ignored');
  await card(page, 'mi_3').locator('[data-mi-act="restore"]').click(); await page.waitForTimeout(500);
  check((await miRow(page, 'mi_3')).state === 'new', '«أرجِع إلى الوارد»');
  await page.context().setOffline(true); await page.waitForTimeout(300);
  await gotoHash(page, MI);
  check(await card(page, 'mi_3').count() === 1 && await card(page, 'mi_3').locator('[data-mi-act="import"]').isDisabled(), 'دون اتصال: القراءة من المحفوظ والاستيراد معطّل');
  check(await page.locator('[data-mi="refresh"]').isDisabled() && (await page.locator('[data-mi="at"]').innerText()).includes('دون اتصال'), '«تحديث» معطّل ومُعلَن');
  await page.context().setOffline(false); await page.waitForTimeout(300);
  check(await overflow(page) <= 1, 'بلا تمرير أفقي');
}
async function sg(page) {
  console.log(`${TAG} (g) غير المالك`);
  const r = await page.evaluate(async () => {
    /* N4: «الوارد من MI» صار في «الورش» (#workshops?sub=mi)؛ غير المالك على المسار الجديد */
    const m = await import('/js/views/workshops.js');
    const { store, router } = window.__manzuma;
    const root = document.getElementById('app-root');
    const auth = store.auth;
    store.auth = { isOwner: false, canWrite: true, canSee: () => true, user: { email: 'w@x' } };
    try { m.renderWorkshops(root, store, router, { sub: 'mi' }); } finally { store.auth = auth; }
    await new Promise(res => setTimeout(res, 300));
    return { tab: root.querySelectorAll('[data-tab="mi"]').length, cards: root.querySelectorAll('.mi-card').length, denied: root.querySelectorAll('[data-mi="denied"]').length };
  });
  check(r.tab === 0 && r.cards === 0 && r.denied === 1, 'غير المالك على #workshops?sub=mi: «للمالك وحده» بلا تبويب ولا اجتماعات', J(r));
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
      if (!sessionStorage.getItem('e2e_seeded_mi')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('wb_nav_mode', 'ops');   /* T2: أفعال التعديل في «التشغيل»؛ «القيادة» تقرأ صفحاته بلا أفعال */
        sessionStorage.setItem('e2e_seeded_mi', '1');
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
if (failures.length) { console.error(`\nفشل فحص اجتماعات MI (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص اجتماعات MI سليم.');
