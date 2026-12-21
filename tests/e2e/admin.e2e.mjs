/**
 * tests/e2e/admin.e2e.mjs  (v6.65)
 * فحص طرفي (end to end) لمركز «الإدارة» — المرحلة 3: المركز والترتيب.
 *  (a) ترتيب التشكيلات بسحب ⋮⋮ في الورشة، ويبقى بعد إعادة التحميل.
 *  (b) ترتيب أعضاء التشكيل بالسحب، ويبقى بعد إعادة التحميل.
 *  (c) لوحة المفاتيح: Alt+↑ على مقبض عضو ← «تم الترتيب» ← يبقى بعد التحميل؛ ثم نقلة أخرى و«تراجع» يعيدها.
 *  (d) «أسفل» من ورقة المجلس في «تحرير الهيكل» (#build؛ R5: خرج من «الإدارة»، والرابط القديم #admin?tab=structure يُحوَّل إليه)، ويبقى بعد التحميل.
 *  (e) T5: «الإدارة ← الأعمال» بلا خانات وفيها «تعديل جماعي في اللوحة» ← #board (يشمل المؤرشف) ← تحديد عملين ← «أرشفة»: معاينة واحدة تسردهما ← تأكيد
 *      ← يظهران مؤرشفين بلا خانة و«الحية وحدها» تخفيهما، وفي «مؤرشف» بالإدارة ← «تراجع» يعيدهما.
 *  (f) الروابط القديمة: #portfolios?c=… و#archive?tab=trash و#data-health تنتهي إلى تبويبها في #admin بنطاقها.
 *  (g) الصلاحيات: الكاتب بلا تبويب «الحوكمة»، والمالك يراه.
 *  (h) 390×844: لا تمرير أفقي في كل تبويب ولا في الورشة (وضع التبويبين).
 *  (i) v6.80 «الصلاحيات» (الظل): شريط وضع الظل، والمصفوفة (صريحة/موروثة/لا وصول، وقائمة على 390px)، والشارح
 *      «لماذا يرى هذا؟» (ورقة سفلية على 390px، وتاريخ هجري)، والسبب مطلوب، والمعاينة قبل التطبيق، و«تراجع»،
 *      و«سجل الصلاحيات»، والتبويب للمالك وحده، ولا تمرير أفقي.
 *  ولا أخطاء JavaScript.
 *   node tests/e2e/admin.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
 * مثل lifecycle.e2e.mjs: خادم ثابت، و config.js يُقدَّم بالوضع المحلي داخل الفحص فقط.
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

/* ─── البيانات: مجلسان، خط فيه ثلاثة تشكيلات، تشكيل بثلاثة أعضاء، وعملان للتحديد ─── */
const FIXTURE = {
  councils: [
    { id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' },
    { id: 'council_smoke', name_ar: 'مجلس الفحص', icon: '🧪', color: '#085041', sort_order: 20, is_active: true, status: 'active' }],
  portfolios: [
    { id: 'pf_main', key: 'main', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_manzuma' },
    { id: 'pf_smoke', key: 'smoke', name_ar: 'محفظة الفحص', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: 'council_smoke' },
    /* محفظة يتيمة: مجلسها غير موجود — يجب أن تبقى ظاهرة في «بلا مجلس» */
    { id: 'pf_orphan', key: 'orphan', name_ar: 'محفظة يتيمة', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: 'council_gone' }],
  concepts: [{ id: 'c1', name: 'خط الورشة', entity_type: 'مفهوم', portfolio_id: 'pf_main', council_id: 'council_manzuma', is_active: true },
    { id: 'c_smoke', name: 'خط الفحص', entity_type: 'مفهوم', portfolio_id: 'pf_smoke', council_id: 'council_smoke', is_active: true }],
  products: [],
  initiatives: [],
  projects: [
    { id: 'w1', name: 'مشروع أول للتحديد', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' },
    { id: 'w2', name: 'مشروع ثانٍ للتحديد', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' },
    { id: 'w3', name: 'مشروع باقٍ', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' }],
  individuals: [{ id: 'ind_a', name_ar: 'أحمد' }, { id: 'ind_b', name_ar: 'بدر' }, { id: 'ind_c', name_ar: 'جابر' }],
  entities: [{ id: 'ent_a', name_ar: 'جهة أولى', kind: 'جهة' }, { id: 'ent_b', name_ar: 'جهة ثانية', kind: 'جهة' }],
  formations: [
    { id: 'frm1', concept_id: 'c1', name_ar: 'تشكيل الأول', sort_order: 10, council_id: 'council_manzuma' },
    { id: 'frm2', concept_id: 'c1', name_ar: 'تشكيل الثاني', sort_order: 20, council_id: 'council_manzuma' },
    { id: 'frm3', concept_id: 'c1', name_ar: 'تشكيل الثالث', sort_order: 30, council_id: 'council_manzuma' }],
  formation_members: [
    { formation_id: 'frm1', individual_id: 'ind_a', sort_order: 10 },
    { formation_id: 'frm1', individual_id: 'ind_b', sort_order: 20 },
    { formation_id: 'frm1', individual_id: 'ind_c', sort_order: 30 }],
  formation_entities: [{ formation_id: 'frm1', entity_id: 'ent_a', sort_order: 10 }, { formation_id: 'frm1', entity_id: 'ent_b', sort_order: 20 }],
  project_phases: [],
  /* v6.80: حسابات ومنحة ظل واحدة لمركز الصلاحيات (المحلي: الحساب 'local' مالك) */
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }, { user_id: 'u_pm', email: 'pm@local', role: 'viewer' }],
  grants: [{ id: 1, user_id: 'u_pm', scope_type: 'council', scope_id: 'council_manzuma', role: 'viewer', cap: null, effect: 'allow',
    expires_at: null, reason: 'بذرة الفحص', granted_by: 'local', created_at: '2026-11-02T09:00:00Z', source: 'manual' }],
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
async function dragBefore(page, handle, target, inline = false) {
  /* المقبض في وسط الشاشة (بعيداً عن حافة التمرير الآلي وعن شريط التنقل السفلي على الجوال) */
  await handle.evaluate(e => e.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(100);
  const h = await handle.boundingBox();
  if (!h) return false;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  let t = await target.boundingBox();
  const vh = page.viewportSize().height;
  /* هدف فوق الشاشة: يُمسك المؤشر قرب الحافة فيمرّر التمرير الآلي حتى يظهر */
  for (let i = 0; i < 40 && t && t.y < 60; i++) {
    await page.mouse.move(h.x + h.width / 2, 12, { steps: i ? 1 : 4 });
    await page.waitForTimeout(100);
    t = await target.boundingBox();
  }
  for (let i = 0; i < 40 && t && t.y > vh - 60; i++) {
    await page.mouse.move(h.x + h.width / 2, vh - 12, { steps: i ? 1 : 4 });
    await page.waitForTimeout(100);
    t = await target.boundingBox();
  }
  if (!t) { await page.mouse.up(); return false; }
  const tx = inline ? t.x + t.width - 4 : t.x + t.width / 2, ty = inline ? t.y + t.height / 2 : t.y + 3;
  await page.mouse.move(tx, ty, { steps: 6 });
  await page.waitForTimeout(80);
  await page.mouse.up();
  await page.waitForTimeout(400);
  return true;
}

/* ─── السيناريوهات ─────────────────────────────────────────── */
async function sa(page) {
  console.log(`${TAG} (a) ترتيب التشكيلات بالسحب`);
  await gotoHash(page, '#workbench');
  check(J(await formOrder(page)) === J(['frm1', 'frm2', 'frm3']), 'الترتيب الأولي', J(await formOrder(page)));
  const h = page.locator('.formation[data-order-key="frm3"] .drag-handle');
  if (!check(await h.count() === 1, 'مقبض ⋮⋮ على التشكيل')) return;
  check(await h.getAttribute('aria-label') === 'اسحب لإعادة الترتيب', 'وصف المقبض');
  await dragBefore(page, h, page.locator('.formation[data-order-key="frm1"]'));
  check(J(await formOrder(page)) === J(['frm3', 'frm1', 'frm2']), 'تغيّر الترتيب بعد السحب', J(await formOrder(page)));
  await reload(page, '#workbench');
  check(J(await formOrder(page)) === J(['frm3', 'frm1', 'frm2']), 'الترتيب باقٍ بعد إعادة التحميل', J(await formOrder(page)));
}

async function sb(page) {
  console.log(`${TAG} (b) ترتيب أعضاء التشكيل بالسحب`);
  await gotoHash(page, '#workbench');
  check(J(await memberOrder(page)) === J(['ind_a', 'ind_b', 'ind_c']), 'ترتيب الأعضاء الأولي', J(await memberOrder(page)));
  const zone = page.locator('[data-formation-id="frm1"] [data-zone="members"]');
  const inline = await zone.evaluate(z => { const xs = [...z.querySelectorAll('[data-order-key]')].map(x => x.getBoundingClientRect().top); return xs.length > 1 && Math.abs(xs[0] - xs[1]) < 4; });
  await dragBefore(page, zone.locator('[data-order-key="frm1|ind_c"] .drag-handle'), zone.locator('[data-order-key="frm1|ind_a"]'), inline);
  check(J(await memberOrder(page)) === J(['ind_c', 'ind_a', 'ind_b']), 'تغيّر ترتيب الأعضاء', J(await memberOrder(page)));
  await reload(page, '#workbench');
  check(J(await memberOrder(page)) === J(['ind_c', 'ind_a', 'ind_b']), 'ترتيب الأعضاء باقٍ بعد إعادة التحميل', J(await memberOrder(page)));
}

async function sc(page) {
  console.log(`${TAG} (c) لوحة المفاتيح Alt+↑ و«تراجع»`);
  await gotoHash(page, '#workbench');
  const before = await memberOrder(page);   /* ['ind_c','ind_a','ind_b'] */
  await page.locator('[data-order-key="frm1|ind_b"] .drag-handle').focus();
  await page.keyboard.press('Alt+ArrowUp');
  await page.waitForTimeout(400);
  const t = await page.locator('.toast-undo').allInnerTexts().catch(() => []);
  check(t.some(x => /تم الترتيب/.test(x) && /تراجع/.test(x)), '«تم الترتيب · تراجع» ظاهر', t.join(' | '));
  const exp = [before[0], 'ind_b', before[1]];
  check(J(await memberOrder(page)) === J(exp), 'تقدّم العضو خطوة', J(await memberOrder(page)));
  check(await page.evaluate(() => document.activeElement?.closest('[data-order-key]')?.dataset.orderKey) === 'frm1|ind_b', 'التركيز باقٍ على المقبض نفسه');
  await reload(page, '#workbench');
  check(J(await memberOrder(page)) === J(exp), 'باقٍ بعد إعادة التحميل', J(await memberOrder(page)));
  /* نقلة أخرى ثم «تراجع» */
  await page.locator('[data-order-key="frm1|ind_b"] .drag-handle').focus();
  await page.keyboard.press('Alt+ArrowDown');
  await page.waitForTimeout(300);
  check(J(await memberOrder(page)) !== J(exp), 'النقلة الثانية نُفّذت');
  await page.locator('.toast-undo .tu-btn').last().click();
  await page.waitForTimeout(500);
  check(J(await memberOrder(page)) === J(exp), '«تراجع» أعاد الترتيب', J(await memberOrder(page)));
  await reload(page, '#workbench');
  check(J(await memberOrder(page)) === J(exp), 'التراجع باقٍ بعد إعادة التحميل', J(await memberOrder(page)));
}

async function sd(page) {
  console.log(`${TAG} (d) «أسفل» من ورقة المجلس`);
  /* R5: «الهيكل» أداة تشغيل (#build)؛ الرابط القديم يُحوَّل إليها والتأكيدات نفسها هناك */
  await gotoHash(page, '#admin?tab=structure');
  check((await page.evaluate(() => location.hash)).startsWith('#build') && await page.locator('[data-ops-tool="build"]').count() === 1, '#admin?tab=structure ← #build', await page.evaluate(() => location.hash));
  const order = () => page.evaluate(() => window.__manzuma.store.councils.map(c => c.id));
  check(J(await order()) === J(['council_manzuma', 'council_smoke']), 'ترتيب المجالس الأولي', J(await order()));
  const gear = page.locator('.adm-row[data-kind="council"][data-id="council_manzuma"] [data-sheet]');
  if (!check(await gear.count() === 1, '⚙ على صف المجلس')) return;
  await gear.click();
  const down = page.locator('.os-sheet .os-item[data-a="down"]');
  if (!check(await down.count() === 1 && await down.getAttribute('aria-disabled') !== 'true', '«أسفل» متاح')) { await closeAll(page); return; }
  check(await page.locator('.os-sheet .os-item[data-a="up"]').getAttribute('aria-disabled') === 'true', '«أعلى» معطّل للأول');
  await down.click();
  await page.waitForTimeout(400);
  check(J(await order()) === J(['council_smoke', 'council_manzuma']), 'نزل المجلس خطوة', J(await order()));
  await reload(page, '#build');
  check(J(await order()) === J(['council_smoke', 'council_manzuma']), 'باقٍ بعد إعادة التحميل', J(await order()));
  const rows = await page.$$eval('.adm-councils > .adm-node .adm-row[data-kind="council"]', xs => xs.map(x => x.dataset.id));
  check(J(rows) === J(['council_smoke', 'council_manzuma']), 'القائمة بالترتيب الجديد', J(rows));
  check(await page.locator('.adm-orphans .adm-row[data-kind="portfolio"][data-id="pf_orphan"]').count() === 1, 'المحفظة اليتيمة ظاهرة في «بلا مجلس»');
}

async function se(page) {
  console.log(`${TAG} (e) T5: التعديل الجماعي في «اللوحة» وحدها ← أرشفة بمعاينة واحدة ← تراجع`);
  await gotoHash(page, '#admin?tab=works');
  await page.locator('.adm-row[data-kind="work"]').first().waitFor({ timeout: 6000 }).catch(() => {});
  check(await page.locator('[data-sel^="work:"]').count() === 0, '«الإدارة ← الأعمال» بلا خانات تحديد (الجماعي في اللوحة)');
  const link = page.locator('[data-bulk-link]');
  if (!check(await link.count() === 1 && /تعديل جماعي في اللوحة/.test(await link.innerText()), 'رابط «تعديل جماعي في اللوحة»')) return;
  check(/arch=1/.test(await link.getAttribute('href')), 'الرابط يفتح اللوحة «يشمل المؤرشف»', await link.getAttribute('href'));
  await link.click();
  await page.waitForFunction(() => location.hash.startsWith('#board'), null, { timeout: 6000 }).catch(() => {});
  const ok = await page.waitForSelector('[data-wt-sel="w1"]', { timeout: 8000 }).then(() => true, () => false);
  if (!check(ok, '#board: خانات التحديد ظاهرة', await page.evaluate(() => location.hash))) return;
  for (const id of ['w1', 'w2']) await page.locator(`[data-wt-sel="${id}"]`).check();
  const bar = page.locator('.bulk-bar[data-bulk="wt"]');
  check(await bar.isVisible(), 'شريط التحديد ظاهر');
  check(/2|عنصران/.test(await bar.locator('[data-bulk-count]').innerText()), 'العدّاد: عنصران', short(await bar.innerText()));
  await page.locator('#wt-bulk-archive').click();
  const shown = await page.waitForSelector('.modal[data-open="true"] .imp-preview', { timeout: 4000 }).then(() => true, () => false);
  if (!check(shown, 'معاينة الأثر ظهرت')) { await closeAll(page); return; }
  check(await page.locator('.modal[data-open="true"]').count() === 1, 'معاينة واحدة فقط');
  const txt = await page.locator('.modal[data-open="true"] .imp-preview').innerText();
  check(/مشروع أول للتحديد/.test(txt) && /مشروع ثانٍ للتحديد/.test(txt), 'المعاينة تسرد العملين', short(txt));
  await page.locator('#modal-confirm').evaluate(b => b.click());
  await page.waitForSelector('.modal[data-open="true"]', { state: 'detached', timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(400);
  const st = () => page.evaluate(() => ['w1', 'w2', 'w3'].map(id => window.__manzuma.store.full.projects.find(p => p.id === id)?.status || 'active'));
  check(J(await st()) === J(['archived', 'archived', 'active']), 'أُرشف العملان وحدهما', J(await st()));
  const batches = await page.evaluate(() => new Set(['w1', 'w2'].map(id => window.__manzuma.store.full.projects.find(p => p.id === id)?.archived_batch)).size);
  check(batches === 1, 'دفعة أرشفة واحدة');
  /* «يشمل المؤرشف» (arch=1): يظهران مؤرشفين للقراءة بلا خانة، والحاشية تشرح فرق العدّ */
  const archRows = await page.$$eval('[data-wt-archived]', xs => xs.map(x => x.closest('[data-wt-row]')?.dataset.wtRow || x.dataset.wtRow || ''));
  /* المراجعة: المؤرشف يُحدَّد للاستعادة والحذف، ولا يُحرَّر في السطر */
  check(await page.locator('[data-wt-archived]').count() >= 2 && await page.locator('[data-wt-archived] [data-wt-edit]').count() === 0, 'ظهرا مؤرشفين بلا تحرير في السطر', J(archRows));
  check(await page.locator('#wt-bulk-restore').count() === 1 && await page.locator('#wt-bulk-retag').count() === 1, 'في اللوحة «استعادة من الأرشيف» و«تغيير الوسم…»');
  check(await page.locator('[data-wt-basis][data-arch="1"]').count() === 1, 'حاشية الأساس تذكر المؤرشفة');
  await page.locator('[data-wt-arch="0"]').click();
  await page.waitForTimeout(500);
  check(await page.locator('[data-wt-archived]').count() === 0 && !/arch=1/.test(await page.evaluate(() => location.hash)), '«الحية وحدها» تخفي المؤرشف', await page.evaluate(() => location.hash));
  await gotoHash(page, '#admin?tab=works');
  await page.locator('.adm-seg-b[data-status="archived"]').click();
  await page.waitForTimeout(400);
  const arch = await page.$$eval('.adm-row[data-kind="work"]', xs => xs.map(x => x.dataset.id));
  check(arch.includes('w1') && arch.includes('w2'), 'ظهرا تحت «مؤرشف» في «الإدارة»', J(arch));
  const undo = page.locator('.toast-undo .tu-btn').last();
  if (!check(await undo.count() > 0, 'شريط «تراجع» باقٍ')) return;
  await undo.click();
  await page.waitForTimeout(600);
  check(J(await st()) === J(['active', 'active', 'active']), '«تراجع» أعاد العملين', J(await st()));
}

async function sf(page) {
  console.log(`${TAG} (f) الروابط القديمة`);
  const hash = () => page.evaluate(() => decodeURIComponent(location.hash));
  await gotoHash(page, '#portfolios?c=council_smoke');
  await page.waitForTimeout(200);
  check(await hash() === '#build?c=council_smoke', '#portfolios ← «تحرير الهيكل» بنطاقه (R5)', await hash());
  const chip = await page.locator('#level-bar').innerText().catch(() => '');
  check(/مجلس الفحص/.test(chip), 'شارة النطاق «مجلس الفحص»', short(chip));
  const rows = await page.$$eval('.adm-row[data-kind="portfolio"]', xs => xs.map(x => x.dataset.id));
  check(J(rows) === J(['pf_smoke']), 'القائمة محصورة بالمجلس', J(rows));
  await gotoHash(page, '#archive?tab=trash');
  check(await hash() === '#admin?tab=archive&sub=trash', '#archive?tab=trash ← المحذوفات', await hash());
  check(await page.locator('.ar-tabs .it-tab.on').innerText().then(t => /المحذوفات/.test(t)).catch(() => false), 'تبويب «المحذوفات» نشط');
  await gotoHash(page, '#data-health');
  check(await hash() === '#admin?tab=data', '#data-health ← البيانات', await hash());
  check(await page.locator('.adm-body').innerText().then(t => /صحة البيانات/.test(t)).catch(() => false), 'لوحة صحة البيانات في التبويب');
  /* زر الرجوع لا يدور على الرابط القديم */
  await gotoHash(page, '#board');
  await page.goBack(); await page.waitForTimeout(500);
  check(!/data-health/.test(await hash()), 'الرجوع لا يعيد الرابط القديم', await hash());
  await gotoHash(page, '#board?f_c=');   /* «كل المحافظ» صراحة */
}

async function sg(page) {
  console.log(`${TAG} (g) الصلاحيات: «الحوكمة» للمالك`);
  await gotoHash(page, '#admin?tab=works');   /* R5: «الإدارة» تبدأ بالأعمال */
  check(await page.locator('.adm-tabs [data-tab="governance"]').count() === 1, 'المالك يرى «الحوكمة»');
  await sj(page);
  const tabs = await page.evaluate(async () => {
    const m = await import('/js/views/admin.js');
    const { store, router } = window.__manzuma;
    m.renderAdmin(document.getElementById('app-root'), store, router, { tab: 'governance' }, { isOwner: false, canWrite: true, canSee: () => true, user: { email: 'w@x' } });
    return [...document.querySelectorAll('.adm-tabs [data-tab]')].map(a => a.dataset.tab);
  });
  check(!tabs.includes('governance'), 'الكاتب بلا «الحوكمة»', J(tabs));
  check(tabs.includes('data'), 'الكاتب يرى «البيانات»');
  check(await page.locator('.adm-tabs .hub-tab.on').getAttribute('data-tab') === 'works', 'تبويب محجوب يرجع إلى الأول (الأعمال، R5)');
  const viewer = await page.evaluate(async () => {
    const m = await import('/js/views/admin.js');
    const { store, router } = window.__manzuma;
    m.renderAdmin(document.getElementById('app-root'), store, router, { tab: 'works' }, { canSee: () => true, user: { email: 'v@x' } });
    return { tabs: [...document.querySelectorAll('.adm-tabs [data-tab]')].map(a => a.dataset.tab), ck: document.querySelectorAll('[data-sel]').length, handles: document.querySelectorAll('.drag-handle').length };
  });
  check(J(viewer.tabs) === J(['works', 'archive', 'snapshots']) &&   /* Q3: اللقطات لمن يرى المحافظ؛ R5: الهيكل والوسوم أداتان */ viewer.ck === 0, 'المشاهد: تبويبات القراءة بلا تحديد', J(viewer));
  /* R5: الأداتان للمشاهد للقراءة بالتبويبين نفسيهما (structure · tags) بلا تحديد */
  const vtool = await page.evaluate(async () => {
    const m = await import('/js/views/admin.js');
    const { store, router } = window.__manzuma;
    m.renderAdmin(document.getElementById('app-root'), store, router, { tab: 'structure' }, { canSee: () => true, user: { email: 'v@x' } }, { tool: 'build' });
    return { tabs: [...document.querySelectorAll('.adm-tabs [data-tab]')].map(a => a.dataset.tab), ck: document.querySelectorAll('[data-sel]').length, rows: document.querySelectorAll('.adm-row').length };
  });
  check(J(vtool.tabs) === J(['structure', 'tags']) && vtool.ck === 0 && vtool.rows > 0, 'المشاهد: «تحرير الهيكل» و«الوسوم» للقراءة بلا تحديد', J(vtool));
  await gotoHash(page, '#admin?tab=governance');
  check(await page.locator('.adm-body [data-gov="audit"]').count() === 1, 'تبويب «الحوكمة» يعرض أزراره');
}

async function sh(page) {
  console.log(`${TAG} (h) لا تمرير أفقي على 390px`);
  /* R5: الهيكل والوسوم في أداتيهما (#build · #tags) */
  for (const t of ['#build', '#tags', ...['works', 'workbench', 'archive', 'archive&sub=trash', 'data', 'governance'].map(x => '#admin?tab=' + x)]) {
    await gotoHash(page, t);
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(ov <= 0, `${t} بلا تمرير أفقي`, `${ov}px`);
    const rowOv = await page.$$eval('#app-root .adm-row', rs => rs.filter(r => r.scrollWidth > r.clientWidth + 1).length);
    check(rowOv === 0, `${t} صفوف لا تفيض عن عرضها`, `${rowOv} صف`);
  }
  /* v6.77: «سجل التغييرات» — السجل الموثوق (wb_audit) بتغذية مزيّفة، مرشّحات وصفحات وحجب، عند 390px */
  await gotoHash(page, '#admin?tab=governance');
  await page.evaluate(() => {
    const a = window.__manzuma.store.adapter;
    a.__auditCalls = [];
    a.listServerAudit = async (q) => {
      a.__auditCalls.push(q);
      const row = (i) => ({ id: i, at: '2026-12-01T10:00:00Z', actor: '11111111-1111-1111-1111-111111111111', actor_email: 'owner@x.y',
        table_name: 'wb_invites', row_id: 'new.person@very-long-domain-name.example.com', action: 'UPDATE',
        old_row: { role: 'viewer', token: 'SECRET-OLD' }, new_row: { role: 'editor', token: 'SECRET-NEW' }, total: 60 });
      return q.p_offset ? [row(51)] : Array.from({ length: 50 }, (_, i) => row(i + 1));
    };
  });
  await page.locator('.adm-body [data-gov="audit"]').click();
  await page.waitForSelector('#audit-modal .aud-row');
  check(await page.locator('#audit-modal .aud-tab[data-tab="server"]').getAttribute('aria-selected') === 'true', 'السجل الموثوق هو التبويب الأول');
  check(await page.locator('#audit-modal .aud-row').count() === 50, 'صفحة من 50 تغييراً');
  await page.locator('#audit-modal .aud-row summary').first().click();
  const txt = await page.locator('#audit-modal .aud-list').innerText();
  check(!txt.includes('SECRET') && txt.includes('editor'), 'الرموز محجوبة في العرض والفروق ظاهرة');
  await page.locator('#audit-modal [data-pg="1"]').click();
  await page.waitForFunction(() => document.querySelectorAll('#audit-modal .aud-row').length === 1);
  await page.selectOption('#audit-modal select[name="table"]', 'wb_user_roles');
  await page.waitForTimeout(150);
  const calls = await page.evaluate(() => window.__manzuma.store.adapter.__auditCalls);
  check(calls[1]?.p_offset === 50 && calls.at(-1).p_table === 'wb_user_roles' && calls.at(-1).p_offset === 0, 'الصفحات والمرشّح يُمرَّران ويعيد المرشّح الصفحة الأولى', J(calls.slice(-2)));
  let aov = await page.evaluate(() => { const m = document.getElementById('audit-modal'); return Math.max(document.documentElement.scrollWidth - window.innerWidth, m.scrollWidth - m.clientWidth); });
  check(aov <= 0, 'نافذة السجل بلا تمرير أفقي على 390px', `${aov}px`);
  /* v6.82 (X4): التصدير يطابق ما يظهر (صفحة واحدة بعد المرشّح) والرموز تبقى محجوبة مع BOM */
  {
    await page.waitForSelector('#audit-modal [data-aud-csv]:not([disabled])');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#audit-modal [data-aud-csv]').click()]);
    const fs = await import('node:fs');
    const csv = fs.readFileSync(await dl.path(), 'utf8');
    const shown = await page.locator('#audit-modal .aud-row').count();
    const lines = csv.replace(/^\uFEFF/, '').split('\r\n');
    check(csv.startsWith('\uFEFF') && lines[0].includes('الحقل') && lines.length - 1 === shown && !csv.includes('SECRET') && csv.includes('الدور'),
      'تصدير CSV يطابق ما يظهر والقيم المحجوبة محجوبة', `${lines.length - 1}/${shown}`);
  }
  await page.locator('#audit-modal .aud-tab[data-tab="ui"]').click();
  check(await page.locator('#audit-modal [data-pane="ui"]').isVisible() && (await page.locator('#audit-modal [data-pane="ui"] .aud-note').innerText()).includes('ليست مصدراً معتمداً'), 'ملخصات الواجهة موسومة بأنها غير معتمدة');
  await page.locator('#audit-close').click();
  await page.evaluate(() => { delete window.__manzuma.store.adapter.listServerAudit; });

  await gotoHash(page, '#workbench');
  check(await page.locator('.wb-mtabs').isVisible(), 'الورشة بتبويبين على الجوال');
  let ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(ov <= 0, '#workbench (التشكيلات) بلا تمرير أفقي', `${ov}px`);
  await page.locator('.wb-mtabs [data-pane="pool"]').click();
  await page.waitForTimeout(200);
  check(await page.locator('.pool').isVisible() && !(await page.locator('.wb-forms-col').isVisible()), 'تبويب «المجمّع» يعرض المجمّع وحده');
  ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(ov <= 0, '#workbench (المجمّع) بلا تمرير أفقي', `${ov}px`);
  await page.locator('.wb-mtabs [data-pane="forms"]').click();

  /* v6.82 (N3) — بعد فحص الورشة لأن زيارة صفحة عمل قبلها تُزيح الورشة 29px (قائم قبل هذا التغيير): تبويب «السجل» في صفحة العمل — يقرأ wb_items ويرشّح بالمعرّف، 20 ثم «المزيد» */
  {
    const iid = 'w3';
    await page.evaluate((iid) => {
      const a = window.__manzuma.store.adapter;
      a.__histCalls = [];
      const all = Array.from({ length: 90 }, (_, i) => ({ id: i, at: '2026-12-01T10:00:00Z', actor: null, actor_email: 'pm@x.y',
        table_name: 'wb_items', row_id: i % 3 === 0 ? iid : 'other', action: 'UPDATE',
        old_row: { orbit_stage: 'plan', api_key: 'SECRET-A' }, new_row: { orbit_stage: 'build', api_key: 'SECRET-B' } }));
      a.listServerAudit = async (q) => { a.__histCalls.push(q); return all.slice(q.p_offset, q.p_offset + q.p_limit).map(r => ({ ...r, total: all.length })); };
    }, iid);
    await gotoHash(page, '#item?id=' + encodeURIComponent(iid) + '&tab=history');
    await page.waitForSelector('.it-hist .aud-row');
    check(await page.locator('.it-hist .aud-row').count() === 20, 'السجل يعرض آخر 20 تغييراً للعنصر');
    await page.locator('.it-hist .aud-row summary').first().click();
    const ht = await page.locator('.it-hist').innerText();
    check(ht.includes('المرحلة') && !ht.includes('SECRET'), 'الفروق بتسميات عربية والأسرار محجوبة');
    const hc = await page.evaluate(() => window.__manzuma.store.adapter.__histCalls);
    check(hc.every(q => q.p_table === 'wb_items'), 'القراءة مقيّدة بجدول الأعمال', J(hc[0]));
    await page.locator('.it-hist [data-hist-more]').click();
    await page.waitForFunction(() => document.querySelectorAll('.it-hist .aud-row').length === 30);
    check(await page.locator('.it-hist-more').isHidden(), '«المزيد» يختفي عند نهاية السجل');
    const hov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(hov <= 0, 'تبويب السجل بلا تمرير أفقي على 390px', `${hov}px`);
    await page.evaluate(() => { const s = window.__manzuma.store; s.__auth0 = s.auth; s.auth = { ...(s.auth || {}), isOwner: false }; });
    await gotoHash(page, '#item?id=' + encodeURIComponent(iid) + '&tab=overview');
    await gotoHash(page, '#item?id=' + encodeURIComponent(iid) + '&tab=history');
    check((await page.locator('.it-hist').innerText()).includes('للمالك فقط') && await page.locator('.it-hist .aud-row').count() === 0, 'غير المالك يرى ملاحظة قصيرة لا السجل');
    await page.evaluate(() => { const s = window.__manzuma.store; s.auth = s.__auth0; delete s.__auth0; delete s.adapter.listServerAudit; });
  }

  /* v6.82 (K): wb_audit_for_row — مرشّح في الخادم بالمفتاح (p_before)، «المزيد» قابل للإعادة بعد الخطأ، والرجوع إلى المسح قبل الترحيل */
  {
    const iid = 'w3';
    await page.evaluate((iid) => {
      const a = window.__manzuma.store.adapter;
      a.__rowCalls = []; a.__failNext = false;
      const all = Array.from({ length: 30 }, (_, i) => ({ id: 500 - i, at: new Date(Date.UTC(2026, 11, 1, 10, 0, 59 - i)).toISOString(), actor: null, actor_email: 'pm@x.y',
        table_name: 'wb_items', row_id: iid, action: 'UPDATE', old_row: { orbit_stage: 'plan' }, new_row: { orbit_stage: 'build' } }));
      a.listAuditForRow = async (q) => {
        a.__rowCalls.push(q);
        if (a.__failNext) { a.__failNext = false; throw Object.assign(new Error('timeout'), { code: '57014' }); }
        return all.filter(r => r.row_id === q.p_row_id && (q.p_before == null || r.at < q.p_before || (r.at === q.p_before && r.id < q.p_before_id))).slice(0, q.p_limit);
      };
      a.listServerAudit = async () => { throw new Error('لا يُستدعى المسح مع وجود الدالة'); };
    }, iid);
    await gotoHash(page, '#item?id=' + encodeURIComponent(iid) + '&tab=overview');
    await gotoHash(page, '#item?id=' + encodeURIComponent(iid) + '&tab=history');
    await page.waitForSelector('.it-hist .aud-row');
    check(await page.locator('.it-hist .aud-row').count() === 20, 'wb_audit_for_row: الصفحة الأولى 20');
    await page.evaluate(() => { window.__manzuma.store.adapter.__failNext = true; });
    await page.locator('.it-hist [data-hist-more]').click();
    await page.waitForSelector('.it-hist-err');
    check(await page.locator('.it-hist [data-hist-more]').isEnabled() && await page.locator('.it-hist .aud-row').count() === 20, 'بعد خطأ التحميل يبقى «المزيد» متاحاً بلا تكرار');
    await page.locator('.it-hist [data-hist-more]').click();
    await page.waitForFunction(() => document.querySelectorAll('.it-hist .aud-row').length === 30);
    const rc = await page.evaluate(() => window.__manzuma.store.adapter.__rowCalls);
    check(rc.length === 3 && rc.every(q => q.p_table === 'wb_items' && q.p_row_id === iid) && rc[0].p_before === null && rc[1].p_before && rc[2].p_before === rc[1].p_before,
      'الصفحات بالمفتاح، والإعادة بالمؤشر نفسه', J(rc.map(q => q.p_before)));
    check(!(await page.locator('.it-hist-err').count()) && await page.locator('.it-hist-more').isHidden(), 'نجاح الإعادة يزيل الخطأ ويخفي «المزيد» عند النهاية');

    /* الدالة غير منشورة بعد (PGRST202) → رجوع صامت إلى المسح */
    await page.evaluate((iid) => {
      const a = window.__manzuma.store.adapter;
      a.listAuditForRow = async () => { throw Object.assign(new Error('Could not find the function public.wb_audit_for_row'), { code: 'PGRST202' }); };
      a.listServerAudit = async (q) => (q.p_offset ? [] : [{ id: 1, at: '2026-12-01T10:00:00Z', actor: null, actor_email: 'pm@x.y', table_name: 'wb_items', row_id: iid, action: 'INSERT', old_row: null, new_row: { name: 'x' }, total: 1 }]);
    }, iid);
    await gotoHash(page, '#item?id=' + encodeURIComponent(iid) + '&tab=overview');
    await gotoHash(page, '#item?id=' + encodeURIComponent(iid) + '&tab=history');
    await page.waitForSelector('.it-hist .aud-row');
    check(await page.locator('.it-hist .aud-row').count() === 1 && !(await page.locator('.it-hist-err').count()), 'قبل الترحيل: الرجوع إلى المسح دون خطأ ظاهر');
    await page.evaluate(() => { const a = window.__manzuma.store.adapter; delete a.listAuditForRow; delete a.listServerAudit; delete a.__rowCalls; delete a.__failNext; });
  }

}

async function si(page) {
  console.log(`${TAG} (i) «الصلاحيات»: المصفوفة والشارح والمعاينة والتراجع`);
  await gotoHash(page, '#admin?tab=access');
  await page.waitForSelector('.pc-host [data-cell]', { state: 'attached', timeout: 5000 });
  check((await page.locator('[data-pc="state"]').innerText()).includes('غير مفعّل') && await page.locator('[data-pc="state"]').getAttribute('data-state') === 'off', 'شريط الحالة: المركز غير مفعّل (ظل)');
  const mobile = await page.evaluate(() => innerWidth < 641);
  const box = mobile ? '.pc-list' : '.pc-matrix';
  check(await page.locator(box).isVisible() && !(await page.locator(mobile ? '.pc-matrix' : '.pc-list').isVisible()), mobile ? 'قائمة بطاقات على 390px' : 'جدول المصفوفة على سطح المكتب');
  const cell = (t, id) => page.locator(`${box} [data-cell="u_pm|${t}|${id}"]`).first();
  const cls = async (t, id) => (await cell(t, id).getAttribute('class')) || '';
  check((await cls('council', 'council_manzuma')).includes('pc-explicit'), 'منحة المجلس صريحة');
  check((await cls('portfolio', 'pf_main')).includes('pc-inherited'), 'محفظته موروثة');
  check((await cls('council', 'council_smoke')).includes('pc-none'), 'المجلس الآخر بلا وصول');
  check((await cls('platform', '')).includes('pc-none') && (await page.locator(`${box} [data-cell="local|council|council_smoke"]`).first().getAttribute('class')).includes('pc-owner'), 'المالك ★ في كل خلية');

  await cell('portfolio', 'pf_main').click();
  const sheet = page.locator('.os-info');
  await sheet.waitFor({ timeout: 3000 });
  const tx = await sheet.innerText();
  check(tx.includes('موروثة من') && tx.includes('المجلس التنفيذي لمنظومة') && tx.includes('بذرة الفحص'), 'الشارح يسرد السلسلة والسبب', short(tx));
  check(/هـ/.test(tx) && tx.includes('2026'), 'تاريخ المنحة ميلادي ثم هجري', short(tx));
  if (mobile) check(await sheet.evaluate(e => e.classList.contains('os-bottom')), 'الشارح ورقة سفلية على 390px');
  await sheet.locator('[data-pc="cap"]').selectOption('write');
  await page.waitForTimeout(200);
  check((await page.locator('.os-info [data-pc="decision"]').innerText()).includes('✘'), 'الكتابة غير ممنوحة للمشاهد');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check(!(await page.locator('.os-info').count()), 'Esc يغلق الشارح');

  await page.locator(`${box} [data-grant="u_pm"]`).first().click();
  await page.waitForSelector('.modal[data-open="true"] select[data-name="scope"]');
  await page.selectOption('.modal select[data-name="scope"]', 'council|council_smoke');
  await page.selectOption('.modal select[data-name="what"]', 'role:viewer');
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(200);
  check(await page.locator('.modal[data-open="true"] [data-name="reason"]').count() === 1, 'السبب مطلوب: النموذج يبقى مفتوحاً');
  await page.locator('.modal [data-name="reason"]').fill('مراجعة الفحص');
  await page.locator('#modal-confirm').click();
  await page.waitForSelector('.modal[data-open="true"] [data-imp="diff"]', { timeout: 3000 });
  const pv = await page.locator('[data-imp="diff"]').innerText();
  check(pv.includes('سيرى 2') && pv.includes('مجلس الفحص') && pv.includes('محفظة الفحص'), 'المعاينة تسرد الأثر قبل التطبيق', short(pv));
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')).grants.length);
  check(before === 1, 'المعاينة لا تكتب شيئاً');
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(400);
  check((await cls('council', 'council_smoke')).includes('pc-explicit'), 'بعد التطبيق: المجلس صريح');
  const st1 = await page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
  check(st1.grants.length === 2 && st1.grant_log.at(-1).reason === 'مراجعة الفحص', 'المنحة والسجل بالسبب', J(st1.grant_log?.at(-1)));
  await page.locator('.toast-undo .tu-btn').first().click();
  await page.waitForTimeout(500);
  check((await cls('council', 'council_smoke')).includes('pc-none'), '«تراجع» يعيد الخلية');
  const st2 = await page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
  check(st2.grants.length === 1 && st2.grant_log.at(-1).op === 'revoke', 'التراجع مسجّل سحباً');

  let ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(ov <= 0, '#admin?tab=access بلا تمرير أفقي', `${ov}px`);
  await gotoHash(page, '#admin?tab=access&sub=log');
  await page.waitForSelector('.pc-log li', { timeout: 3000 });
  const log = await page.locator('.pc-log').innerText();
  check((await page.locator('.pc-log li').count()) >= 2 && log.includes('السبب: مراجعة الفحص') && log.includes('سحب'), '«سجل الصلاحيات» يعرض المنح والسحب بالسبب', short(log));
  ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(ov <= 0, 'سجل الصلاحيات بلا تمرير أفقي', `${ov}px`);
  await sj(page);
  const tabs = await page.evaluate(async () => {
    const m = await import('/js/views/admin.js');
    const { store, router } = window.__manzuma;
    m.renderAdmin(document.getElementById('app-root'), store, router, { tab: 'access' }, { isOwner: false, canWrite: true, canSee: () => true, user: { email: 'w@x' } });
    return [...document.querySelectorAll('.adm-tabs [data-tab]')].map(a => a.dataset.tab);
  });
  check(!tabs.includes('access'), '«الصلاحيات» للمالك وحده', J(tabs));
  await gotoHash(page, '#admin?tab=structure');
}

async function sj(page) {
  console.log(`${TAG} (j) «تفعيل مركز الصلاحيات»: الشرط والمعاينة والسبب والتراجع`);
  await gotoHash(page, '#admin?tab=access');
  await page.waitForSelector('[data-pc="switch"]', { timeout: 5000 });
  check((await page.locator('[data-pc="switch"]').innerText()).includes('تفعيل مركز الصلاحيات'), 'زر «تفعيل مركز الصلاحيات» للمالك');
  await page.locator('[data-pc="switch"]').click();
  await page.waitForSelector('.modal[data-open="true"] [data-pc="switch-intro"]', { timeout: 3000 });
  const intro = await page.locator('[data-pc="switch-intro"]').innerText();
  check(intro.includes('check-caps-parity.sql') && intro.includes('فارغة'), 'شرط التكافؤ معروض قبل التفعيل', short(intro));
  check(intro.includes('1 فرقاً') && intro.includes('يكتسب 1'), 'ملخص الفروق من المعاينة', short(intro));
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(200);
  check(await page.locator('.modal[data-open="true"] [data-name="reason"]').count() === 1, 'السبب مطلوب للتفعيل');
  await page.locator('.modal [data-name="reason"]').fill('التكافؤ صفر في الإنتاج');
  await page.locator('#modal-confirm').click();
  await page.waitForSelector('.modal[data-open="true"] [data-imp="diff"]', { timeout: 3000 });
  const pv = await page.locator('[data-imp="diff"]').innerText();
  check(pv.includes('pm@local') && pv.includes('المجلس التنفيذي لمنظومة'), 'معاينة الأثر تسرد المستخدم والنطاق', short(pv));
  check(!(await page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')).settings?.caps_enforce)), 'المعاينة لا تشغّل شيئاً');
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(400);
  check(await page.locator('[data-pc="state"]').getAttribute('data-state') === 'on' && (await page.locator('[data-pc="state"]').innerText()).includes('مفعّل'), 'بعد التفعيل: الشريط «مفعّل»');
  const s1 = await page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
  check(s1.settings?.caps_enforce === true && s1.grant_log.at(-1).after?.caps_enforce === true && s1.grant_log.at(-1).reason === 'التكافؤ صفر في الإنتاج', 'المفتاح مشغّل ومسجّل بالسبب', J(s1.grant_log.at(-1)));
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(ov <= 0, 'شريط الحالة بلا تمرير أفقي', `${ov}px`);
  await page.locator('.toast-undo .tu-btn').first().click();
  await page.waitForTimeout(500);
  const s2 = await page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
  check(s2.settings?.caps_enforce === false && s2.grant_log.at(-1).after?.caps_enforce === false && await page.locator('[data-pc="state"]').getAttribute('data-state') === 'off', '«تراجع» يطفئ المفتاح ويسجّله', J(s2.grant_log.at(-1)));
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
    const steps = vp.width < 500 ? [sa, sb, sc, sd, se, sf, sg, sh, si] : [sa, sb, sc, sd, se, sf, sg, si];
    for (const s of steps) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    console.log(`${TAG} لا أخطاء JavaScript`);
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الإدارة والترتيب (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الإدارة والترتيب سليم.');
