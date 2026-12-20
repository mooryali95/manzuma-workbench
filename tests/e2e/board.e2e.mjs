/**
 * tests/e2e/board.e2e.mjs  (S3 · لوحة المجلس)
 * فحص طرفي لـ#roadmap?view=board&year=2027:
 *  (a) المسارات الأربعة والصفوف بمراحلها الملوّنة ومعالمها ◆، والمقترح بإطار متقطع.
 *  (b) الفلترة: فلتر المسار من filter-panel يُكتب في الرابط ويبقى بعد إعادة التحميل؛ ومفتاح القراءة يبدّل النوع.
 *  (c) البطاقة عند التركيز والضغط: الاسم والتاريخان (ميلادي ثم هجري) والإنجاز، وEscape يخفيها.
 *  (d) الأسهم تنتقل بين الأشرطة، واسم الصف يفتح العمل على تبويب «الخطة».
 *  (e) المقياس: السنة ↔ الربع والتنقل بين الأرباع في الرابط.
 *  (f) طيّ المسار يبقى بعد إعادة التحميل، ومبدّل الوضع في الجانت.
 *  (g) 390px: ربع واحد افتراضياً ولا تمرير أفقي للصفحة. ولا أخطاء JavaScript.
 *  (h) S4 نسخة المجلس: الطباعة من عرض الربع تطبع السنة كاملة بالمسارات مفتوحة، والختم بالنطاق والفلاتر والتاريخين،
 *      وأسماء المعالم، ثم تعود الصفحة كما كانت؛ و18 صفاً (عدد الخطة) في صفحة PDF واحدة 16:9.
 *  (i) S4 تصدير CSV: ملف بـBOM، يطابق الفلتر، بلا مبالغ، وسطر مستقل لكل عمل بلا مراحل.
 */
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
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

const NOW = '2026-11-01T08:00:00.000Z';
const ph = (id, item, name, kind, s, e, extra = {}) => ({ id, item_id: item, name_ar: name, kind, start_date: s, end_date: e, status: 'not_started', progress: 0, sort_order: 0, ...extra });
const FIXTURE = {
  councils: [{ id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' }],
  portfolios: [
    { id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: 'council_manzuma' },
    { id: 'pf_foundation', key: 'foundation', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 20, council_id: 'council_manzuma' }],
  concepts: [
    { id: 'c_g', name: 'الأيتام', entity_type: 'مفهوم', portfolio_id: 'pf_growth', council_id: 'council_manzuma', is_active: true, updated_at: NOW },
    { id: 'c_f', name: 'الموهوب', entity_type: 'مفهوم', portfolio_id: 'pf_foundation', council_id: 'council_manzuma', is_active: true, updated_at: NOW }],
  products: [
    { id: 'p_nadwa', name: 'الندوة (5 دول)', entity_type: 'منتج', parent_id: 'c_g', is_active: true, status: 'active', plan_lane: 'growth', plan_state: 'proposed', updated_at: NOW },
    { id: 'p_raed', name: 'رائد', entity_type: 'منتج', parent_id: 'c_f', is_active: true, status: 'active', plan_lane: 'foundation', plan_state: 'approved', updated_at: NOW },
    { id: 'p_off', name: 'ينتظر التصنيف', entity_type: 'منتج', parent_id: 'c_f', is_active: true, status: 'active', updated_at: NOW }],
  initiatives: [
    { id: 'i_hikma', name: 'مجلس الحكمة', entity_type: 'مبادرة', parent_id: 'c_f', is_active: true, status: 'active', plan_lane: 'councils', plan_state: 'proposed', updated_at: NOW },
    { id: 'i_id', name: 'الهوية والظهور الرقمي', entity_type: 'مبادرة', parent_id: 'c_f', is_active: true, status: 'active', plan_lane: 'enablers', plan_state: 'approved', updated_at: NOW }],
  projects: [], decisions: [], individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [],
  project_phases: [
    ph('n1', 'p_nadwa', 'تصميم', 'design', '2027-01-01', '2027-02-24', { plan_state: 'proposed', progress: 30 }),
    ph('n2', 'p_nadwa', 'بناء', 'build', '2027-03-01', '2027-04-30', { plan_state: 'proposed' }),
    ph('n3', 'p_nadwa', 'تشغيل', 'operate', '2027-05-05', '2027-12-31', { plan_state: 'proposed' }),
    ph('nm1', 'p_nadwa', 'خطة الدول', null, '2027-02-27', '2027-02-27', { is_milestone: true, plan_state: 'proposed' }),
    ph('nm2', 'p_nadwa', '5 دول', null, '2027-09-04', '2027-09-04', { is_milestone: true, plan_state: 'proposed' }),
    ph('r1', 'p_raed', 'بناء', 'build', '2027-01-01', '2027-02-27', { status: 'in_progress', progress: 60 }),
    ph('r2', 'p_raed', 'تشغيل', 'operate', '2027-03-08', '2027-12-31'),
    ph('h1', 'i_hikma', 'CMO', 'cmo', '2027-04-01', '2027-05-30', { plan_state: 'proposed' }),
    ph('h2', 'i_hikma', 'EMO', 'emo', '2027-08-04', '2027-10-31', { plan_state: 'proposed' }),
    ph('d1', 'i_id', 'مستمر', 'continuous', '2027-01-01', '2027-12-31'),
    ph('o1', 'p_off', 'بناء', 'build', '2027-01-01', '2027-03-01')]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const SHOTS = process.env.E2E_SHOTS || '';

async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(500); }
const hashParams = (page) => page.evaluate(() => Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] || '')));
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const BOARD = '#roadmap?view=board&year=2027';

async function sh(page) {
  console.log(`${TAG} (h) نسخة المجلس (الطباعة)`);
  await gotoHash(page, BOARD + '&z=quarter&qt=2&bs=proposed');
  await page.locator('[data-fold="growth"]').click(); await page.waitForTimeout(300);
  await page.evaluate(() => { window.__printSnap = null; window.print = () => {
    const r = document.getElementById('app-root');
    window.__printSnap = { pageCss: document.getElementById('cb-page-style')?.textContent || '', printing: document.body.classList.contains('cb-printing'), zoom: r.querySelector('.cb-wrap')?.dataset.zoom,
      ps: r.style.getPropertyValue('--cb-ps'), rows: r.querySelectorAll('.cb-row').length, msl: r.querySelectorAll('.cb-ms-lbl').length,
      head: r.querySelector('[data-cb-stamp]')?.innerText || '', headShown: getComputedStyle(r.querySelector('[data-cb-stamp]')).display !== 'none',
      filters: getComputedStyle(r.querySelector('.fb-host') || document.body).display };
    setTimeout(() => window.dispatchEvent(new Event('afterprint')), 50);
  }; });
  await page.locator('[data-cb-print]').click();
  await page.waitForTimeout(400);
  const p = await page.evaluate(() => window.__printSnap);
  check(p && p.printing, 'زر «نسخة المجلس» يطبع', JSON.stringify(p));
  check(/338\.67mm 190\.5mm/.test(p?.pageCss) && !(await page.locator('#cb-page-style').count()), 'مقاس 16:9 وقت الطباعة وحدها');
  check(p?.zoom === 'year', 'الطباعة من الربع تطبع السنة كاملة', p?.zoom);
  check(p?.rows === 2, 'المسار المطويّ مفتوح في الطباعة، والفلتر محفوظ (مقترح = 2)', String(p?.rows));
  check(p?.msl === 2 && p?.headShown && p?.filters === 'none', 'أسماء المعالم والختم ظاهران، والفلاتر مخفية');
  check(/المجلس/.test(p?.head) && /الاعتماد: مقترح/.test(p?.head) && /2 من 5/.test(p?.head) && /14\d\d/.test(p?.head), 'الختم: النطاق والفلاتر والعدد والتاريخ الهجري', short(p?.head));
  check(Number(p?.ps) > 0 && Number(p?.ps) <= 1, 'مقياس الصفحة محسوب', p?.ps);
  check(await page.locator('.cb-wrap[data-zoom="quarter"]').count() === 1 && !(await page.evaluate(() => document.body.classList.contains('cb-printing'))), 'الصفحة عادت إلى الربع بعد الطباعة');
  check((await hashParams(page)).qt === '2', 'الرابط لم يتغير');
  check(await page.evaluate(() => document.activeElement?.hasAttribute('data-cb-print')), 'التركيز يعود إلى زر الطباعة');
  await page.locator('[data-fold="growth"]').click(); await page.waitForTimeout(300);

  /* 18 صفاً كالخطة الحقيقية ← صفحة PDF واحدة 16:9 */
  await page.evaluate(async () => {
    const s = window.__manzuma.store;
    for (let i = 0; i < 13; i++) {
      await s.actCreate('initiatives', { id: 'x' + i, name: 'صف إضافي ' + (i + 1), entity_type: 'مبادرة', parent_id: 'c_f', is_active: true, status: 'active', plan_lane: ['growth', 'foundation', 'councils', 'enablers'][i % 4] });
      await s.actCreate('project_phases', { id: 'xp' + i, item_id: 'x' + i, name_ar: 'بناء', kind: 'build', start_date: '2027-02-01', end_date: '2027-06-30', status: 'not_started', progress: 0, sort_order: 0 });
      await s.actCreate('project_phases', { id: 'xm' + i, item_id: 'x' + i, name_ar: 'معلم ' + i, is_milestone: true, start_date: '2027-07-01', end_date: '2027-07-01', status: 'not_started', progress: 0, sort_order: 1 });
    }
  });
  await gotoHash(page, '#workbench'); await gotoHash(page, BOARD + '&z=year');
  check(await page.locator('.cb-row').count() === 18, '18 صفاً على اللوحة', String(await page.locator('.cb-row').count()));
  await page.evaluate(() => { window.print = () => { const r = document.getElementById('app-root'); window.__ps = r.style.getPropertyValue('--cb-ps'); window.__multi = r.classList.contains('cb-print-multi'); setTimeout(() => window.dispatchEvent(new Event('afterprint')), 50); }; });
  await page.locator('[data-cb-print]').click(); await page.waitForTimeout(300);
  const ps = await page.evaluate(() => ({ ps: window.__ps, multi: window.__multi }));
  check(!ps.multi && Number(ps.ps) >= 0.6, '18 صفاً تتسع لصفحة واحدة', JSON.stringify(ps));
  if (page.viewportSize().width > 500) {
    await page.evaluate((v) => { document.body.classList.add('cb-printing'); const st = document.createElement('style'); st.id = 'cb-page-style'; st.textContent = '@page{size:338.67mm 190.5mm;margin:7mm}'; document.head.appendChild(st); const r = document.getElementById('app-root'); r.classList.add('cb-print-root'); r.style.setProperty('--cb-ps', v); }, ps.ps);
    await page.emulateMedia({ media: 'print' });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/board-print.png`, fullPage: true });
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    const box = pdf.toString('latin1').match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/);
    check(pages === 1, 'PDF: صفحة واحدة', String(pages));
    check(box && Math.abs(Number(box[1]) / Number(box[2]) - 16 / 9) < 0.01, 'PDF: الصفحة 16:9', box ? `${box[1]}×${box[2]}` : 'بلا MediaBox');
    if (SHOTS) await writeFile(`${SHOTS}/board-print.pdf`, pdf);
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => { document.body.classList.remove('cb-printing'); document.getElementById('cb-page-style')?.remove(); const r = document.getElementById('app-root'); r.classList.remove('cb-print-root'); r.style.removeProperty('--cb-ps'); });
  }
  await page.evaluate(async () => { const s = window.__manzuma.store; for (let i = 0; i < 13; i++) { await s.actRemove('project_phases', 'xp' + i); await s.actRemove('project_phases', 'xm' + i); await s.actRemove('initiatives', 'x' + i); } });
}

async function si(page) {
  console.log(`${TAG} (i) تصدير CSV`);
  await gotoHash(page, BOARD + '&z=year&bl=growth,enablers');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-cb-csv]').click()]);
  check(/^council-board-2027-\d{4}-\d{2}-\d{2}\.csv$/.test(dl.suggestedFilename()), 'اسم الملف', dl.suggestedFilename());
  const txt = await readFile(await dl.path(), 'utf8');
  check(txt.charCodeAt(0) === 0xFEFF, 'BOM لفتحه في Excel');
  const lines = txt.slice(1).split('\r\n');
  const hi = lines.findIndex(l => l.startsWith('المسار,العمل'));
  const data = lines.slice(hi + 1).filter(Boolean);
  check(hi > 0 && /المسار: محفظة النمو، الممكنات/.test(txt.slice(0, 2000)), 'الختم أعلى الملف بالفلتر');
  check(data.length === 6, '6 أسطر: 3 مراحل ومعلمان للندوة ومرحلة للهوية', String(data.length));
  check(data.every(l => /^(محفظة النمو|الممكنات),/.test(l)), 'يطابق فلتر المسار');
  check(data.filter(l => l.includes('معلم ◆')).length === 2, 'المعالم مصدّرة');
  check(!/مبلغ|ميزانية|ريال|المالية/.test(txt), 'بلا مبالغ');
}

async function overview(page) {
  await gotoHash(page, BOARD + '&f_pf=pf_foundation');
  await page.locator('[data-overview]').click({ timeout: 4000 });
  await page.waitForSelector('.ov-group', { timeout: 4000 });
  check(await page.locator('.ov-group tbody tr').count() === 4, 'المصفوفة تلتزم بالمحفظة وتشمل العمل خارج المسارات');
  check(await page.locator('[data-work="p_off"]').count() === 1, 'منتج بلا مسار');
  check(await page.locator('[data-work="p_nadwa"]').count() === 0, 'لا تسريب من المحفظة الأخرى');
  check(await overflow(page) <= 0, 'المصفوفة بلا تمرير أفقي');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/overview-' + page.viewportSize().width + '.png' });
  await page.locator('.ov-banner a').click();
  await page.waitForSelector('.cb-grid', { timeout: 4000 });
  check((await hashParams(page)).f_pf === 'pf_foundation', 'يبقى النطاق بعد العودة للوحة');
  check(await page.locator('.cb-row').count() === 4, 'اللوحة تعرض معرّفات المصفوفة نفسها');
  check(await page.locator('[data-lane="unassigned"] [data-row-id="p_off"]').count() === 1, 'صف بلا مسار مستقل');
  await gotoHash(page, BOARD + '&f_c=');
}

async function sa(page) {
  console.log(`${TAG} (a) المسارات والصفوف`);
  await gotoHash(page, BOARD + '&z=year');
  const lanes = await page.$$eval('.cb-lane', ls => ls.map(l => l.dataset.lane));
  check(lanes.join() === 'growth,foundation,councils,enablers,unassigned', 'المسارات الأربعة ثم بلا مسار', lanes.join());
  check(await page.locator('.cb-row').count() === 5, 'كل الأعمال بما فيها غير المصنف', String(await page.locator('.cb-row').count()));
  check(await page.locator('.cb-bar').count() === 9, '9 مراحل', String(await page.locator('.cb-bar').count()));
  check(await page.locator('.cb-ms').count() === 2, 'معلمان ◆');
  check(await page.locator('.cb-bar.is-proposed').count() === 5, 'المقترح بإطار متقطع (5)');
  check(await page.locator('.cb-row[data-row-id="p_nadwa"] .cb-prop').count() === 1, 'شارة «مقترح» على الصف');
  check(/5 من 5/.test(await page.locator('[data-cb-count]').innerText()), 'العدّ «5 من 5»');
  const kinds = await page.$$eval('.cb-bar', bs => [...new Set(bs.map(b => b.dataset.kind))].sort().join());
  check(kinds === 'build,cmo,continuous,design,emo,operate', 'الأنواع الستة ملوّنة', kinds);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/board-${page.viewportSize().width}.png`, fullPage: true });
}

async function sb(page) {
  console.log(`${TAG} (b) الفلترة`);
  await gotoHash(page, BOARD + '&z=year');
  await page.locator('.fp-gbtn[data-g="bl"]').click();
  await page.locator('input[data-gk="bl"][value="growth"]').check();
  await page.waitForTimeout(400);
  await page.locator('[data-done]:visible').first().click().catch(() => {});
  await page.waitForTimeout(500);
  let hp = await hashParams(page);
  check(hp.bl === 'growth' && hp.pv === 'board', 'فلتر المسار في الرابط (Q3: pv)', JSON.stringify(hp));
  check(await page.locator('.cb-lane').count() === 1 && await page.locator('.cb-row').count() === 1, 'مسار النمو وحده ظاهر');
  await page.reload(); await page.waitForSelector('#app-root > *'); await page.waitForTimeout(700);
  check(await page.locator('.cb-lane').count() === 1, 'الفلتر يبقى بعد إعادة التحميل');
  await gotoHash(page, BOARD + '&z=year');
  await page.locator('[data-kind-toggle="design"]').click();
  await page.waitForTimeout(500);
  hp = await hashParams(page);
  check(hp.bk && !hp.bk.split(',').includes('design') && hp.bk.split(',').includes('build'), 'مفتاح القراءة يخفي «تصميم» ويكتبه في الرابط', hp.bk);
  check(await page.locator('.cb-bar[data-kind="design"]').count() === 0 && await page.locator('.cb-bar').count() === 8, 'أشرطة التصميم اختفت');
  check(await page.locator('[data-kind-toggle="design"]').getAttribute('aria-pressed') === 'false', 'الزر يعلن حالته (aria-pressed)');
  await page.locator('[data-kind-toggle="design"]').click();
  await page.waitForTimeout(500);
  check(!(await hashParams(page)).bk, 'إعادة إظهاره تمسح الفلتر');
  await gotoHash(page, BOARD + '&z=year&bs=approved');
  check(await page.locator('.cb-row').count() === 2, 'فلتر «معتمد» من الرابط');
}

async function sc(page) {
  console.log(`${TAG} (c) البطاقة`);
  await gotoHash(page, BOARD + '&z=year');
  const bar = page.locator('.cb-bar[data-id="r1"]');
  await bar.focus();
  await page.waitForTimeout(200);
  const card = page.locator('#cb-card');
  check(await card.isVisible(), 'البطاقة تظهر عند التركيز');
  const t = await card.innerText();
  check(/رائد/.test(t) && /بناء/.test(t) && /60%/.test(t) && /قيد التنفيذ/.test(t), 'البطاقة: العمل والنوع والإنجاز والحالة', short(t));
  check(/2027/.test(t) && /14\d\d/.test(t), 'التاريخان ميلادي وهجري', short(t));
  check(await bar.getAttribute('aria-describedby') === 'cb-card', 'الشريط موصول بالبطاقة (aria-describedby)');
  await page.keyboard.press('Escape');
  check(!(await card.isVisible()), 'Escape يخفي البطاقة');
  await page.locator('.cb-ms[data-id="nm1"]').click();
  await page.waitForTimeout(200);
  check(/خطة الدول/.test(await card.innerText()), 'الضغط على المعلم يعرض اسمه');
  await page.locator('.cb-hero').click();
  await page.waitForTimeout(150);
  check(!(await card.isVisible()), 'الضغط خارجها يغلقها');
  const cb = await card.boundingBox().catch(() => null);
  check(!cb || cb.x >= 0, 'البطاقة داخل الشاشة');
}

async function sd(page) {
  console.log(`${TAG} (d) لوحة المفاتيح والتنقل`);
  await gotoHash(page, BOARD + '&z=year');
  await page.locator('.cb-bar[data-id="n1"]').focus();
  await page.keyboard.press('ArrowLeft');   /* RTL: اليسار = الزمن التالي */
  let id = await page.evaluate(() => document.activeElement?.dataset.id);
  check(id === 'nm1', 'السهم ينتقل إلى ما بعده زمنياً (المعلم)', id);
  await page.keyboard.press('ArrowDown');
  id = await page.evaluate(() => document.activeElement?.closest('.cb-row')?.dataset.rowId);
  check(id === 'p_raed', 'السهم للأسفل ينتقل إلى الصف التالي', id);
  await page.keyboard.press('End');
  id = await page.evaluate(() => document.activeElement?.dataset.id);
  check(id === 'r2', 'End إلى آخر شريط في الصف', id);
  await page.locator('.cb-row[data-row-id="p_raed"] .cb-nm').click();
  await page.waitForTimeout(500);
  check(await page.evaluate(() => location.hash) === '#item?id=p_raed&tab=plan&f_o=', 'اسم الصف يفتح العمل على «الخطة»', await page.evaluate(() => location.hash));
}

async function se(page) {
  console.log(`${TAG} (e) المقياس`);
  await gotoHash(page, BOARD + '&z=year');
  await page.locator('[data-zoom="quarter"]').click();
  await page.waitForTimeout(500);
  let hp = await hashParams(page);
  check(hp.z === 'quarter' && hp.qt === '1', 'الربع الأول (اليوم قبل 2027)', JSON.stringify(hp));
  check(await page.locator('.cb-ms-axis span').count() === 3, 'ثلاثة أشهر في الربع');
  await page.locator('[data-q="2"]').click();
  await page.waitForTimeout(500);
  hp = await hashParams(page);
  check(hp.qt === '2', 'التالي ← الربع الثاني');
  check(await page.locator('.cb-ms').count() === 0 && await page.locator('.cb-bar[data-id="h1"]').count() === 1, 'الربع الثاني: CMO ظاهر ولا معالم');
  check(await page.locator('.cb-bar.clip-s').count() >= 1, 'المرحلة الممتدة من الربع السابق مقصوصة الحافة');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/board-q-${page.viewportSize().width}.png`, fullPage: true });
  await page.locator('[data-zoom="year"]').click();
  await page.waitForTimeout(500);
  check((await hashParams(page)).z === 'year', 'العودة إلى السنة');
}

async function sf(page) {
  console.log(`${TAG} (f) الطيّ والمبدّل`);
  await gotoHash(page, BOARD + '&z=year');
  await page.locator('[data-fold="councils"]').click();
  await page.waitForTimeout(300);
  check(await page.locator('[data-fold="councils"]').getAttribute('aria-expanded') === 'false' && await page.locator('.cb-row').count() === 4, 'طيّ «المجالس»');
  await page.reload(); await page.waitForSelector('#app-root > *'); await page.waitForTimeout(700);
  check(await page.locator('.cb-row').count() === 4, 'الطيّ يبقى بعد إعادة التحميل');
  await page.locator('[data-fold="councils"]').click();
  await page.waitForTimeout(300);
  check(await page.locator('.cb-row').count() === 5, 'الفتح يعيده');
  await gotoHash(page, '#roadmap?pv=gantt');   /* Q3: المبدّل في ترويسة «الخطة» الموحدة (pv) */
  check(await page.locator('.cb-mode a[href^="#roadmap?pv=board"]').count() === 1, 'الجانت فيه مبدّل «لوحة المجلس»');
  await page.locator('.cb-mode a[href^="#roadmap?pv=board"]').click();
  await page.waitForTimeout(600);
  check(await page.locator('.cb-grid').count() === 1, 'المبدّل يفتح اللوحة');
}

async function sg(page) {
  console.log(`${TAG} (g) الجوال`);
  await gotoHash(page, BOARD);
  check(await page.locator('.cb-wrap[data-zoom="quarter"]').count() === 1, 'ربع واحد افتراضياً على 390px');
  check(await overflow(page) <= 0, 'لا تمرير أفقي للصفحة', `${await overflow(page)}px`);
  const wo = await page.evaluate(() => { const w = document.querySelector('.cb-wrap'); return w ? w.scrollWidth - w.clientWidth : 0; });
  check(wo <= 1, 'اللوحة نفسها بلا تمرير أفقي في الربع', `${wo}px`);
  await gotoHash(page, BOARD + '&z=year');
  check((await hashParams(page)).z === 'year' && await page.locator('.cb-wrap[data-zoom="year"]').count() === 1, 'اختيار «السنة» صراحةً يبقى');
  check(await overflow(page) <= 0, 'السنة: الصفحة بلا تمرير أفقي (التمرير داخل اللوحة)', `${await overflow(page)}px`);
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', deviceScaleFactor: SHOTS ? 2 : 1, acceptDownloads: true });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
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
    await page.goto(`${base}/index.html#workbench`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    const steps = vp.width < 500 ? [sa, sc, se, sf, sg, sh] : [sa, sb, sc, sd, se, sf, sh, si];
    for (const s of [overview, ...steps]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await page.keyboard.press('Escape').catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص لوحة المجلس (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص لوحة المجلس سليم.');
