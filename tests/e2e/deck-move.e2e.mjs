/**
 * tests/e2e/deck-move.e2e.mjs — السحب بين المحافظ في «المحفظة كاملة» (#roadmap?pv=year، «التشغيل»)
 *  (a) الصفحة: بطاقات الخطة أولاً، والقائمة خارجها مطوية بعدّها، ومحفظة بلا نوع وفارغة في عمودها، و«مواعيد العام» رابط لا يُعدّ، ولا «غير محدد».
 *  (b) سحب بالفأرة داخل المجلس: فوراً، وموطن البراند ومرحلته يتبعانه، و«تراجع» يعيد الكل، والتمرير باقٍ.
 *  (c) مجلس وكيان آخران: معاينة بما يتغير، وأعمال البراند في المحفظة نفسها تُختار، وما في محفظة ثانية لا يتحرك.
 *  (d) انزلاق قصير لا ينقل، ولو دخل العمود المجاور. (e) بلا صلاحية: لا إفلات ولا معاينة ولا كتابة.
 *  (f) مرحلة واحدة لليوم، والعودة لا تترك شيئاً، والتراجع يُرفض إن تغيّر الموطن، ودون اتصال لا تُنقل بطاقة براند.
 *  (g) لوحة المفاتيح. (h) «القيادة» للقراءة. (i) الجوال: «انقل» والورقة والضغط المطوّل. وaxe على الصفحة والورقة والمعاينة.
 *  (j) الأب والابن وما تُرك. (k) سحب ثانٍ أثناء الحفظ. (l) «تراجع» من مجلس آخر. (m) نقر مزدوج وEnter مضغوط. (n) التمرير. (o) «كل الكيانات» والاختيار. (p) الطيّات.
 *  SHOTS=<مجلد> يحفظ الصور بكثافة 2.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';

const ROOT = normalize(join(import.meta.dirname, '..', '..')), SHOTS = process.env.SHOTS || '';
const AXE = await readFile(join(ROOT, 'node_modules/axe-core/axe.min.js'), 'utf8');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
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

/* ─── البيانات: 11 براند و6 مبادرات ومشروع في أربع محافظ لمجلس، وخامسة فارغة، ومحفظة في مجلس كيان آخر ─── */
const C = 'council_manzuma', C2 = 'council_cmo', F = 'pf_foundation', G = 'pf_growth', V = 'pf_zero_one', A = 'p27:pf:admin', E = 'pf_empty', X = 'pf_cmo';
const COUNCIL = { [F]: C, [G]: C, [V]: C, [A]: C, [E]: C, [X]: C2 };
const it = (id, name, type, pf, x = {}) => ({ id, name, entity_type: type, parent_id: 'cn_' + pf, is_active: true, status: 'active', ...x });
const ph = (item, n) => Array.from({ length: n }, (_, i) => ({ id: `ph_${item}_${i}`, item_id: item, name_ar: ['تجهيز', 'تأسيس', 'بناء', 'تشغيل'][i], start_date: `2027-0${1 + i * 2}-01`, end_date: `2027-0${2 + i * 2}-28`, status: 'not_started', progress: 0, sort_order: i, is_milestone: false, plan_state: 'proposed' }));
const CARDS = [['b01', 'بناء الأهلية', F], ['b02', 'ملكة الكلمة', F], ['b03', 'حيوي', F], ['b04', 'إدارة المشروعات للقادة', F], ['b05', 'ملكة الباحث', F], ['b06', 'ميقات', F], ['b07', 'هاكاثون النمذجة', F], ['b08', 'مختبر الحكمة', V], ['b09', 'الوعي المعرفي', V], ['b10', 'جامعة المعرفة', V], ['b11', 'CMO', A]];
const INITS = [['m01', 'القادة للندوة', F], ['m02', 'الأهلية للشباب', F], ['m03', 'الأهلية للموهوبين', F], ['m04', 'مسار الداخل', F], ['m05', 'تأهيل المنسقين', F], ['m06', 'المجلس التخصصي', G]];
const OLD = { [F]: ['مختبر الحكمة بالجامعة', 'قيّم', 'إدارة المشاريع للقادة', 'رواد الشباب', 'رواد الموهوبين', 'منسقو تعليم الندوة', 'رواد أبناء الذوات', 'مجتهد'], [G]: ['بناء الأهلية (الرواد) - الأيتام'], [V]: ['ملكة الباحث (قائم)'] };
const B = (id) => 'p27:brand:' + id;
const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', sort_order: 10, is_active: true, status: 'active' }, { id: 'org_c', name_ar: 'مكتب إدارة المجالس واللجان', sort_order: 20, is_active: true, status: 'active' }],
  councils: [{ id: C, org_id: 'org_m', kind: 'exec', name_ar: 'المجلس التنفيذي لمنظومة', icon: '', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' }, { id: C2, org_id: 'org_c', kind: 'founding', name_ar: 'المجلس التأسيسي للمكتب', icon: '', color: '#085041', sort_order: 20, is_active: true, status: 'active' }],
  portfolios: [[F, 'foundation', 'محفظة التأسيس', '#C6A755', 10], [G, 'growth', 'محفظة النمو', '#005961', 20], [V, 'zero_one', 'محفظة الرؤية', '#7A3E40', 30], [A, 'p27_admin', 'محفظة الإدارة', '#8B6914', 40], [E, 'extra', 'محفظة الشراكات', '#8B6914', 50], [X, 'cmo', 'محفظة أعمال المكتب', '#3C3489', 10]].map(([id, key, name_ar, color, sort_order]) => ({ id, key, name_ar, color, bg_color: '#F4EDDD', sort_order, council_id: COUNCIL[id], status: 'active' })),
  concepts: Object.entries(COUNCIL).map(([pf, c]) => ({ id: 'cn_' + pf, name: 'عام', entity_type: 'مفهوم', is_default_line: true, portfolio_id: pf, council_id: c, is_active: true, sort_order: 9999 })),
  brands: CARDS.map(([c, name, pf], i) => ({ id: B(c), name, org_id: 'org_m', portfolio_id: pf, is_active: true, sort_order: i, created_at: '2026-12-29T00:00:00Z' })),
  products: Object.entries(OLD).flatMap(([pf, ns]) => ns.map((n, i) => it(`old_${pf}_${i}`, n, 'منتج', pf, { sort_order: i }))),
  initiatives: INITS.map(([c, n, pf], i) => it('p27:' + c, n, 'مبادرة', pf, { card_type: 'initiative', plan_state: 'proposed', import_batch: 'p27-cards-1', sort_order: 200 + i })),
  projects: [...CARDS.map(([c, n, pf], i) => it('p27:' + c, n, 'مشروع', pf, { card_type: 'brand', brand_id: B(c), plan_state: 'proposed', import_batch: 'p27-cards-1', sort_order: 100 + i })),
    it('pj_03', 'مشاريع الدول الخمس', 'مشروع', G, { card_type: 'project', sort_order: 130 }), it('p27:year', 'مواعيد منظومة 2027', 'مشروع', A, { plan_state: 'proposed', import_batch: 'p27-cards-1', sort_order: 300 }),
    it('mq_near', 'ورشة ميقات (مثال)', 'مشروع', F, { brand_id: B('b06'), sort_order: 400 }), it('mq_away', 'تجربة ميقات (مثال)', 'مشروع', V, { brand_id: B('b06'), sort_order: 401 })],
  project_phases: [...CARDS.flatMap(([c]) => ph('p27:' + c, 4)), ...INITS.flatMap(([c]) => ph('p27:' + c, 2)), ...ph('pj_03', 3)],
  decisions: [], individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [], brand_stages: [], brand_orgs: [], seats: []
};

const failures = []; let TAG = '';
const check = (ok, msg, detail = '') => { if (ok) console.log(`  ✓ ${msg}`); else { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}${detail ? ' — ' + detail : ''}`); } };
const J = JSON.stringify;
const part = (s) => { TAG = s; console.log(s); };
const wait = (page, ms = 450) => page.waitForTimeout(ms);
const W = (page, id) => page.locator(`[data-pd-work="${id}"]`);
const shot = async (page, name, o = {}) => { if (SHOTS) { await wait(page, 250); await page.screenshot({ path: join(SHOTS, name + '.png'), ...o }); } };
const home = (page, id) => page.evaluate(async (id) => { const { resolveHome } = await import('/js/hierarchy-model.js'); const f = window.__manzuma.store.full, w = [...f.products, ...f.initiatives, ...f.projects].find(x => x.id === id); const h = resolveHome(w, f); return `${h.portfolioId}|${h.councilId}|${w.parent_id}`; }, id);
const HOME = (pf) => `${pf}|${COUNCIL[pf]}|cn_${pf}`;
const brand = (page, id = 'b03') => page.evaluate((id) => { const f = window.__manzuma.store.full; return f.brands.find(x => x.id === id).portfolio_id + ':' + f.brand_stages.filter(s => s.brand_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at)).map(s => s.portfolio_id).join(','); }, B(id));
const until = async (page, fn, want, ms = 4000) => { const t = Date.now(); let v; do { v = await fn(); if (v === want) return v; await page.waitForTimeout(80); } while (Date.now() - t < ms); return v; };
const undo = async (page) => { await page.locator('.toast-undo .tu-btn').last().click(); await wait(page, 700); };
const mid = async (l) => { const r = await l.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
const axe = async (page, sel, label) => { await wait(page, 400); if (!await page.evaluate(() => !!window.axe)) await page.evaluate(AXE);
  const v = await page.evaluate(async (s) => (await window.axe.run(s, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(x => x.id + ' ' + x.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' ; ')), sel); check(!v.length, `axe: ${label}`, v.join(' | ')); };

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
async function open({ w = 1280, h = 900, touch = false, mode = 'ops', seed = null, hash = '#roadmap?pv=year&f_o=org_m&year=2027' } = {}) {
  const data = structuredClone(FIXTURE); seed?.(data);
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', hasTouch: touch, isMobile: touch });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(([f, mode]) => { if (sessionStorage.getItem('e2e_seeded')) return; localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', mode); sessionStorage.setItem('e2e_seeded', '1'); }, [data, mode]);
  const page = await ctx.newPage(), errs = []; page.setDefaultTimeout(8000);
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::/.test(m.text())) errs.push(m.text()); });
  await page.goto(`${base}/index.html${hash}`); await page.waitForSelector('[data-pd-col]', { timeout: 15000 }); await page.evaluate(() => document.fonts.ready); await wait(page, 600);
  return { page, ctx, close: async () => { check(!errs.length, 'بلا أخطاء JavaScript', errs.slice(0, 3).join(' | ')); await ctx.close(); } };
}
/* يلتقط البطاقة ويحرّكها قليلاً حتى يظهر الشريط */
async function lift(page, id, [dx, dy] = [-15, 8], at = .6) {
  await W(page, id).evaluate(e => { const r = e.getBoundingClientRect(); if (r.bottom > innerHeight - 60 || r.top < 80) scrollBy({ top: r.top - 320, behavior: 'instant' }); }); await wait(page, 150);
  const r = await W(page, id).boundingBox(), x = r.x + r.width * at, y = r.y + r.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 4 }); await wait(page, 250);
  return [x, y];
}
const over = async (page, l) => { const [x, y] = await mid(l); await page.mouse.move(x, y, { steps: 10 }); await wait(page, 150); };
const viaSheet = async (page, id, to) => { await page.locator(`[data-pd-move="${id}"]`).click(); await wait(page); await page.locator(`[data-dm-to="${to}"]`).click(); await wait(page, 700); };
const confirmMove = async (page, ms = 900) => { await page.locator('#modal-confirm').click(); await wait(page, ms); };
const parentOf = (page, id) => page.evaluate(id => { const f = window.__manzuma.store.full; return [...f.products, ...f.initiatives, ...f.projects].find(x => x.id === id)?.parent_item_id ?? null; }, id);
const slow = (page, ms) => page.evaluate(ms => { const a = window.__manzuma.store.adapter; for (const k of ['create', 'update', 'remove']) { const f = a[k].bind(a); a[k] = async (...x) => { await new Promise(r => setTimeout(r, ms)); return f(...x); }; } }, ms);

const ONLY = process.env.ONLY || '', run = (k) => !ONLY || ONLY.includes(k);
try {
  part('(a) الصفحة');
  if (run('a')) { const { page, close } = await open();
    const cols = await page.evaluate(() => [...document.querySelectorAll('[data-pd-col]')].map(c => [c.dataset.pdCol, c.querySelector('h4').textContent, c.querySelector('header .tnum').textContent]));
    check(J(cols) === J([['founding', 'محفظة التأسيس', '12 في الخطة من 21'], ['growth', 'محفظة النمو', '2 في الخطة من 3'], ['vision', 'محفظة الرؤية', '3 في الخطة من 5'], ['other', 'محفظة الإدارة', '1 في الخطة من 1'], ['other', 'محفظة الشراكات', 'بلا أعمال']]), 'الأعمدة وعدّها: بلا نوع في عمودها، والفارغة ظاهرة', J(cols));
    const old = page.locator('[data-pd-col="founding"] [data-pd-fold^="old"]');
    check(/أعمال قائمة خارج الخطة · 9/.test(await old.locator('summary').innerText()) && !await old.evaluate(d => d.open) && !await old.locator('.id-pill').count(), 'القائمة خارج الخطة مطوية بعدّها وبلا شارة');
    check(!/غير محدد/.test(await page.locator('.pd-cols').innerText()), 'لا «غير محدد»');
    check(await page.locator('.pd-year').count() === 1 && !await W(page, 'p27:year').count(), '«مواعيد العام» رابط لا بطاقة');
    check(/اسحب البطاقة إلى محفظة أخرى، أو اضغط النقاط الست لتختار/.test(await page.locator('.pd-block-h p').first().innerText()), 'سطر الإرشاد');
    check(await page.locator('.pd-mv').evaluateAll(a => a.filter(e => e.offsetParent).every(e => e.offsetWidth >= 44 && e.offsetHeight >= 44)), 'زر النقل 44 على الأقل');
    await axe(page, '.pd-cols', 'الأعمدة');
    await page.evaluate(() => scrollTo(0, 0)); await shot(page, '01-rest-1280', { fullPage: true });
    await close(); }

  part('(b) السحب داخل المجلس');
  if (run('b')) { const { page, close } = await open();
    await lift(page, 'p27:b03');
    check(await page.locator('[data-dm-tile]').count() === 4 && await page.locator('[data-dm-more]').count() === 1, 'الشريط: محافظ المجلس الأربع و«محفظة أخرى…»', await page.locator('.dm-strip').innerText().catch(() => ''));
    check((await page.locator('.dm-strip').boundingBox()).height < 110, 'الشريط صف واحد');
    await over(page, page.locator(`[data-pd-drop="${G}"] header`)); await shot(page, '02-drag-1280');
    const y0 = await page.evaluate(() => scrollY); await page.mouse.up();
    check(await until(page, () => home(page, 'p27:b03'), HOME(G)) === HOME(G), 'انتقلت فوراً ومفهومها معها', await home(page, 'p27:b03'));
    await wait(page, 700);
    check(await brand(page) === `${G}:${F},${G}`, 'موطن البراند تبعها بمرحلة', await brand(page));
    check(!await page.locator('.dm-strip, [data-dm-state], .dragging').count(), 'لا أثر للسحب');
    check(Math.abs(await page.evaluate(() => scrollY) - y0) < 3, 'التمرير باقٍ مكانه', `${y0} → ${await page.evaluate(() => scrollY)}`);
    await shot(page, '03-dropped-undo-1280');
    await undo(page);
    check(await home(page, 'p27:b03') === HOME(F) && await brand(page) === `${F}:`, '«تراجع» أعاد البطاقة والموطن والمراحل', await brand(page));
    /* إفلات على مربع الشريط */
    await lift(page, 'p27:m02'); await over(page, page.locator(`[data-dm-tile="${E}"]`)); await page.mouse.up();
    check(await until(page, () => home(page, 'p27:m02'), HOME(E)) === HOME(E), 'مربع الشريط يستقبل، والمحفظة الفارغة وجهة');
    /* بطاقة في النصف الأسفل: الشريط أعلى */
    await wait(page, 500); await W(page, 'p27:b07').evaluate(e => scrollBy(0, e.getBoundingClientRect().top - innerHeight + 220)); await lift(page, 'p27:b07');
    check(await page.locator('.dm-strip.top').count() === 1, 'من النصف الأسفل يظهر الشريط في الأعلى'); await page.keyboard.press('Escape'); await page.mouse.up(); await wait(page, 400);
    check(await home(page, 'p27:b07') === HOME(F) && !await page.locator('.dm-strip').count(), 'Esc يلغي السحب');
    /* ما فُتح من المطوي يبقى بعد النقل */
    await page.locator('[data-pd-col="founding"] [data-pd-fold^="old"] summary').click(); await viaSheet(page, 'p27:m01', G);
    check(await page.locator('[data-pd-col="founding"] [data-pd-fold^="old"]').evaluate(d => d.open), 'المطوي المفتوح يبقى مفتوحاً بعد النقل');
    await close(); }

  part('(c) مجلس وكيان آخران، وبراند أعماله في محفظتين');
  if (run('c')) { const { page, close } = await open();
    await lift(page, 'p27:b06'); await over(page, page.locator('[data-dm-more]')); await page.mouse.up(); await wait(page, 500);
    await page.locator(`[data-dm-to="${X}"]`).click(); await wait(page, 500);
    const why = await page.locator('[data-dm-why]').getAttribute('data-dm-why'), txt = await page.locator('.dm-ask').innerText();
    check(why === 'org council brand', 'الأسباب: الكيان والمجلس وأعمال البراند', why);
    check(/يبقى «منظومة» كياناً أساساً\. تغييره من صفحة البراند\./.test(txt) && /محرّرو المجلس الجديد/.test(txt) && /موطن البراند/.test(txt) && /لا يتغير/.test(txt), 'المعاينة: من يحرّره، والموطن، والكيان، وما لا يتغير', txt.slice(0, 200));
    check(await page.locator('[data-dm-also="mq_near"]').count() === 1 && !await page.locator('[data-dm-also="mq_away"]').count() && /خارج هذه المحفظة: عمل واحد/.test(txt), 'أعمال المحفظة نفسها تُختار، وما في الثانية يُذكر أنه لا يتغير');
    check(await home(page, 'p27:b06') === HOME(F), 'لا كتابة قبل التأكيد');
    await axe(page, '.dm-ask', 'المعاينة'); await shot(page, '04-preview-1280');
    await page.locator('#modal-confirm').click(); await wait(page, 900);
    check(J([await home(page, 'p27:b06'), await home(page, 'mq_near'), await home(page, 'mq_away')]) === J([HOME(X), HOME(X), HOME(V)]), 'انتقلت مع ورشتها، وما في المحفظة الثانية بقي', J([await home(page, 'p27:b06'), await home(page, 'mq_near'), await home(page, 'mq_away')]));
    await undo(page);
    check(J([await home(page, 'p27:b06'), await home(page, 'mq_near'), await brand(page, 'b06')]) === J([HOME(F), HOME(F), `${F}:`]), '«تراجع» أعادها كلها');
    /* ترك العمل الآخر */
    await viaSheet(page, 'p27:b06', G); check(await page.locator('[data-dm-why]').getAttribute('data-dm-why') === 'brand', 'المجلس نفسه مع عمل آخر للبراند: معاينة');
    await page.locator('[data-dm-also]').uncheck(); await page.locator('#modal-confirm').click(); await wait(page, 800);
    check(J([await home(page, 'p27:b06'), await home(page, 'mq_near')]) === J([HOME(G), HOME(F)]), 'ما تُرك يبقى في مكانه');
    await close(); }

  part('(d) انزلاق قصير');
  if (run('d')) { const { page, close } = await open();
    await lift(page, 'p27:b03', [-6, 4]); await page.mouse.up(); await wait(page, 500);
    check(await home(page, 'p27:b03') === HOME(F), '6 بكسل لا تنقل');
    /* من حافة العمود إلى المجاور: أقل من 40 بكسل */
    const r = await W(page, 'p27:b01').boundingBox(), c = await page.locator(`[data-pd-drop="${G}"]`).boundingBox();
    const y = r.y + r.height / 2, right = c.x < r.x, x0 = right ? r.x + 4 : r.x + r.width - 4, x1 = right ? c.x + c.width - 3 : c.x + 3;
    await page.mouse.move(x0, y); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, y, { steps: 3 }); await page.mouse.move(x1, y, { steps: 3 }); await page.mouse.move(x1, y + 2, { steps: 2 }); await wait(page, 250);
    const on = await page.locator(`[data-pd-drop="${G}"]`).getAttribute('data-drag-over'); await page.mouse.up(); await wait(page, 600);
    check(Math.abs(x1 - x0) < 40 && on !== 'true' && await home(page, 'p27:b01') === HOME(F) && !await page.locator('.toast-undo').count(), 'ولو دخل طرف العمود المجاور', `${Math.round(x1 - x0)}px over=${on}`);
    await close(); }

  part('(e) بلا صلاحية في المجلس الآخر');
  if (run('e')) { const { page, close } = await open({ h: 1700, hash: `#roadmap?pv=year&year=2027&f_c=${C},${C2}` });
    await page.evaluate(c => { window.__manzuma.store.adapter.localCanWriteCouncil = x => x === c; }, C);
    const z = page.locator(`[data-pd-drop="${X}"]`); check(await z.count() === 1, 'محفظة المجلس الآخر ظاهرة');
    await lift(page, 'p27:b11'); check(await z.getAttribute('data-dm-state') === 'no' && !await page.locator('[data-dm-more]').count(), 'لا تُعرض وجهة');
    await over(page, z.locator(':scope > header').or(z).first()); check(await z.getAttribute('data-drag-over') !== 'true', 'ولا تقبل الإفلات'); await page.mouse.up(); await wait(page, 500);
    check(await home(page, 'p27:b11') === HOME(A) && !await page.locator('[data-dm-why]').count() && /لا تملك صلاحية الكتابة في هذا المجلس/.test(await page.locator('body').innerText()), 'لا معاينة ولا نقل، والسبب مكتوب');
    /* سقطت الصلاحية والمعاينة مفتوحة */
    await page.evaluate(() => { delete window.__manzuma.store.adapter.localCanWriteCouncil; }); await viaSheet(page, 'p27:b11', X); check(await page.locator('[data-dm-why]').count() === 1, 'معاينة بصلاحية كاملة');
    await page.evaluate(c => { window.__manzuma.store.adapter.localCanWriteCouncil = x => x === c; }, C); await page.locator('#modal-confirm').click(); await wait(page, 700);
    check(await home(page, 'p27:b11') === HOME(A) && await brand(page, 'b11') === `${A}:`, 'والحارس يرفض قبل الكتابة');
    await close(); }

  part('(f) المراحل والتراجع والاتصال');
  if (run('f')) { const { page, ctx, close } = await open();
    await viaSheet(page, 'p27:b03', G); await viaSheet(page, 'p27:b03', V);
    check(await brand(page) === `${V}:${F},${V}`, 'نقلان في يوم: مرحلة واحدة', await brand(page));
    await undo(page); check(await brand(page) === `${G}:${F},${G}`, 'التراجع يعيد المرحلة السابقة', await brand(page));
    await viaSheet(page, 'p27:b03', F); check(await brand(page) === `${F}:`, 'العودة لا تترك مراحل', await brand(page));
    await viaSheet(page, 'p27:b03', G); await page.evaluate(([id, pf]) => window.__manzuma.store.actUpdate('brands', id, { portfolio_id: pf }), [B('b03'), V]);
    const t = page.locator('.toast-undo .tu-btn').last(); await t.click(); await wait(page, 700);
    check(await home(page, 'p27:b03') === HOME(G) && await brand(page) === `${V}:${F},${G}`, 'تغيّر الموطن بعد النقل: التراجع يُرفض كله', `${await home(page, 'p27:b03')} ${await brand(page)}`);
    await ctx.setOffline(true); await page.evaluate(() => dispatchEvent(new Event('offline'))); await wait(page, 300);
    await viaSheet(page, 'p27:b02', G); check(await home(page, 'p27:b02') === HOME(F) && await brand(page, 'b02') === `${F}:` && /يحتاج اتصالاً/.test(await page.locator('body').innerText()), 'دون اتصال: بطاقة البراند لا تُنقل');
    await ctx.setOffline(false); await close(); }

  part('(g) لوحة المفاتيح');
  if (run('g')) { const { page, close } = await open();
    await page.locator('[data-pd-move="p27:m02"]').focus(); await page.keyboard.press('Enter'); await wait(page);
    const at = () => page.evaluate(() => document.activeElement?.dataset?.dmTo || document.activeElement?.className || document.activeElement?.tagName);
    check(await page.locator('.dm-to').count() === 5 && await at() === G, 'Enter يفتح «انقل إلى…» والتركيز على أول محفظة', await at());
    await page.keyboard.press('ArrowDown'); check(await at() === V, 'السهم ينتقل'); for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
    check(await page.evaluate(() => !!document.activeElement.closest('.dm-sheet')), 'Tab يبقى داخل القائمة', await at()); await shot(page, '05-sheet-1280');
    await page.keyboard.press('Escape'); await wait(page); check(!await page.locator('.dm-sheet').count() && await page.evaluate(() => document.activeElement?.dataset?.pdMove) === 'p27:m02', 'Esc يغلق ويعيد التركيز');
    await page.keyboard.press('Enter'); await wait(page); await page.keyboard.press('Enter');
    check(await until(page, () => home(page, 'p27:m02'), HOME(G)) === HOME(G), 'Enter ينقل'); await wait(page, 900);
    check(await page.evaluate(() => document.activeElement?.dataset?.pdMove) === 'p27:m02', 'التركيز يبقى على البطاقة في مكانها الجديد', await at());
    await close(); }

  part('(h) «القيادة»');
  if (run('h')) { const { page, close } = await open({ mode: 'lead' });
    check(await page.locator('[data-lead-page] [data-pd-col]').count() > 0 && !await page.locator('[data-pd-move], .pd-work.can, .pd-work[draggable="true"]').count() && !/اسحب/.test(await page.locator('.pd-block-h p').first().innerText()), 'للقراءة: لا سحب ولا زر ولا إرشاد');
    await close(); }

  part('(i) الجوال');
  if (run('i')) { const { page, ctx, close } = await open({ w: 390, h: 844, touch: true });
    check(/اضغط «انقل»/.test(await page.locator('.pd-block-h p').first().innerText()), 'الإرشاد للمس');
    await W(page, 'p27:b03').evaluate(e => scrollBy(0, e.getBoundingClientRect().top - 300)); await shot(page, '06-rest-390');
    await page.locator('[data-pd-move="p27:b03"]').tap(); await wait(page); await shot(page, '07-sheet-390');
    const m = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll('.pd-mv, .dm-to, .os-close')].filter(e => e.offsetParent && (e.offsetHeight < 44 || e.offsetWidth < 44)).map(e => `${e.className} ${e.offsetWidth}x${e.offsetHeight}`) }));
    check(m.over <= 0 && !m.small.length, 'بلا تمرير أفقي، والأهداف 44', J(m)); await axe(page, '.dm-sheet', 'الورقة');
    await page.locator(`[data-dm-to="${X}"]`).tap(); await wait(page, 500); await shot(page, '08-preview-390'); check(await page.locator('[data-dm-why]').count() === 1, 'معاينة'); await page.locator('#modal-cancel').tap(); await wait(page);
    await page.locator('[data-pd-move="p27:b03"]').tap(); await wait(page); await page.locator(`[data-dm-to="${G}"]`).tap();
    check(await until(page, () => home(page, 'p27:b03'), HOME(G)) === HOME(G), 'النقل بلمستين'); await wait(page, 600); await shot(page, '09-done-390');
    await W(page, 'p27:b02').evaluate(e => scrollBy(0, e.getBoundingClientRect().top - 300)); await wait(page, 200);
    const q = await W(page, 'p27:b02').boundingBox(), cdp = await ctx.newCDPSession(page), pt = [{ x: q.x + q.width * .8, y: q.y + 20 }], h0 = await page.evaluate(() => location.hash);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt }); await wait(page, 600);
    const blocked = await W(page, 'p27:b02').evaluate(e => !e.dispatchEvent(new Event('contextmenu', { bubbles: true, cancelable: true }))); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await wait(page, 400);
    check(await page.locator('.dm-to').count() === 5 && /ملكة الكلمة/.test(await page.locator('.dm-sheet .os-name').innerText()) && await page.evaluate(() => location.hash) === h0, 'الضغط المطوّل يفتح القائمة نفسها ولا يفتح العمل');
    check(blocked && !await page.locator('.dm-strip, .dd-hint').count(), 'قائمة المتصفح محجوبة، ولا سحب تحت القائمة');
    await close(); }

  part('(j) أعمال البراند بعضها تحت بعض، وما تُرك يبقى');
  if (run('j')) { const kids = (f) => { const x = { brand_id: B('b04'), sort_order: 500 }; f.products.push(it('q_top', 'ي منتج القادة', 'منتج', F, x));
      f.projects.push(it('q_first', 'أ دفعة أولى', 'مشروع', F, { ...x, parent_item_id: 'q_top' }), it('q_left', 'ب دفعة ثانية', 'مشروع', F, { ...x, parent_item_id: 'q_top', portfolio_override_id: F }), it('q_plain', 'تجهيز القاعة', 'مشروع', F, { brand_id: B('b05'), sort_order: 501, parent_item_id: 'q_top' }));
      f.projects.find(p => p.id === 'p27:b04').parent_item_id = 'q_top'; };
    const { page, close } = await open({ seed: kids });
    await viaSheet(page, 'p27:b04', G); const names = page.locator('[data-dm-follow="q_top"]');
    check(/تجهيز القاعة/.test(await names.innerText().catch(() => '')), 'ما يتبع ولا يحمل البراند يُسمّى في المعاينة', await page.locator('.dm-also').innerText());
    await page.locator('[data-dm-also="q_left"]').uncheck(); await shot(page, '10-preview-follow-1280');
    await page.locator('[data-dm-also="q_top"]').uncheck(); check(!(await names.allInnerTexts()).join('').trim(), 'ويختفي حين يُترك أبوه'); await page.locator('[data-dm-also="q_top"]').check();
    await confirmMove(page, 1200);
    check(J(await Promise.all(['p27:b04', 'q_top', 'q_first', 'q_plain'].map(id => home(page, id)))) === J(Array(4).fill(HOME(G))), 'انتقل المختار وما يتبعه');
    check(J([await parentOf(page, 'q_first'), await parentOf(page, 'p27:b04')]) === J(['q_top', 'q_top']), 'والارتباط بالأب باقٍ: الابن الأسبق اسماً، والبطاقة نفسها', J([await parentOf(page, 'q_first'), await parentOf(page, 'p27:b04')]));
    check((await home(page, 'q_left')).startsWith(F + '|'), 'وما تُرك بقي مع أن أباه انتقل', await home(page, 'q_left'));
    check(/ومعه 3 أعمال/.test(await page.locator('.toast-undo').last().innerText()), 'الرسالة تعدّ كل ما انتقل', await page.locator('.toast-undo').last().innerText());
    await undo(page); check(J(await Promise.all(['p27:b04', 'q_top', 'q_first', 'q_plain', 'q_left'].map(id => home(page, id)))) === J(Array(5).fill(HOME(F))), '«تراجع» أعاد الكل'); await close(); }

  part('(k) سحب ثانٍ والأول يُحفظ');
  if (run('k')) { const { page, close } = await open(); await slow(page, 300);
    await lift(page, 'p27:b03'); await over(page, page.locator(`[data-pd-drop="${G}"] header`)); await page.mouse.up(); await wait(page, 200);
    await lift(page, 'p27:b02'); await page.locator('.toast-undo').first().waitFor(); await wait(page, 500);
    check(await page.locator('.dm-strip').count() === 1 && await W(page, 'p27:b02').evaluate(e => e.classList.contains('dragging')), 'انتهى حفظ الأول والسحب الثاني حي');
    await over(page, page.locator(`[data-pd-drop="${G}"] header`)); await page.mouse.up();
    check(await until(page, () => home(page, 'p27:b02'), HOME(G)) === HOME(G) && await home(page, 'p27:b03') === HOME(G), 'البطاقتان انتقلتا'); await wait(page, 1800);
    check(await page.locator(`[data-pd-drop="${G}"] :is([data-pd-work="p27:b03"], [data-pd-work="p27:b02"])`).count() === 2, 'والشاشة رُسمت بعد السحب');
    /* رسم من طريق آخر يزيل البطاقة المسحوبة: يُلغى السحب ويُقال، والتحديث الحي يعود */
    await lift(page, 'p27:b01'); await page.evaluate(() => { document.querySelector('[data-pd-work="p27:b01"]').remove(); }); await page.mouse.move(420, 420, { steps: 3 }); await page.mouse.up(); await page.mouse.move(430, 430, { steps: 3 }); await wait(page, 300);
    check(!await page.locator('.dm-strip, [data-dm-state]').count() && /أُلغي السحب/.test(await page.locator('body').innerText()), 'بطاقة أُزيلت أثناء سحبها: يُلغى السحب ويُقال');
    await page.evaluate(() => { const s = window.__manzuma.store; s.full.projects.find(p => p.id === 'p27:b07').name = 'اسم حي'; s.emit(); });
    check(await until(page, () => W(page, 'p27:b07').innerText().then(t => /اسم حي/.test(t)), true) === true, 'والتحديث الحي لا يتوقف'); await close(); }

  part('(l) «تراجع» من مجلس آخر لا يكتب فيه');
  if (run('l')) { const { page, close } = await open(); await viaSheet(page, 'p27:b03', G);
    await page.evaluate(([c, c2]) => { const s = window.__manzuma.store; s.adapter.localCanWriteCouncil = x => x === c; Object.defineProperty(s, 'canWrite', { configurable: true, get() { return this.councilId === c; } }); s.setCouncil(c2); }, [C, C2]);
    check(await page.evaluate(() => window.__manzuma.store.canWrite) === false, 'المجلس الحالي للقراءة'); await undo(page);
    check(await home(page, 'p27:b03') === HOME(F) && await brand(page) === `${F}:`, '«تراجع» يدخل مجلس النقل ويعيد الكل', `${await home(page, 'p27:b03')} ${await brand(page)}`); await close(); }

  part('(m) نقرتان متتابعتان وEnter مضغوط');
  if (run('m')) { const { page, close } = await open(), stay = async () => await home(page, 'p27:m02') === HOME(F) && !await page.locator('.toast-undo').count();
    await page.evaluate(() => { document.querySelector('[data-pd-move="p27:m02"]').click(); document.querySelector('.dm-to').click(); }); await wait(page, 700);
    check(await stay() && await page.locator('.dm-sheet').count() === 1, 'نقرة عقب الفتح لا تنقل، والقائمة باقية');
    await page.evaluate(() => document.querySelector('.dm-to').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 2 }))); await wait(page, 600); check(await stay(), 'ولا النقرة الثانية من نقر مزدوج');
    if (await page.locator('.dm-sheet').count()) await page.keyboard.press('Escape'); await page.locator('[data-pd-move="p27:m02"]').focus();
    for (let i = 0; i < 14; i++) { await page.keyboard.down('Enter'); await page.waitForTimeout(60); } await page.keyboard.up('Enter'); await wait(page, 600);
    check(await stay() && await page.locator('.dm-sheet').count() === 1, 'Enter مضغوط يفتح القائمة ولا يختار');
    if (await page.locator('.dm-sheet').count()) { await page.locator(`[data-dm-to="${X}"]`).focus(); for (let i = 0; i < 14; i++) { await page.keyboard.down('Enter'); await page.waitForTimeout(60); } await page.keyboard.up('Enter'); await wait(page, 600); }
    check(await stay() && await page.locator('.dm-ask').count() === 1, 'ولا يؤكد المعاينة'); await close(); }

  part('(n) تمرير الصفحة والمؤشر ثابت');
  if (run('n')) { const { page, close } = await open({ w: 700, h: 800 }), z = page.locator(`[data-pd-drop="${E}"]`);
    await W(page, 'p27:b11').evaluate(e => scrollBy({ top: e.getBoundingClientRect().top - 420, behavior: 'instant' })); await wait(page, 200); const [x, y] = await lift(page, 'p27:b11', [-8, 6]);
    const d = await z.evaluate((e, y) => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2 - y); }, y);
    await page.evaluate(d => scrollBy({ top: d, behavior: 'instant' }), d); await page.mouse.move(x - 9, y + 5, { steps: 2 }); await wait(page, 300);
    check(await z.getAttribute('data-drag-over') === 'true', 'المحفظة التي وصلت تحت المؤشر تضيء', `${d}px`); await page.mouse.up();
    check(Math.abs(d) >= 40 && await until(page, () => home(page, 'p27:b11'), HOME(E)) === HOME(E), 'والإفلات عليها ينقل', await home(page, 'p27:b11')); await close(); }

  part('(o) «كل الكيانات»: الفارغة، والاسم المكرر، والاختيار');
  if (run('o')) { const F2 = 'pf_office_found', G2 = 'pf_office_growth', two = (f) => { const p = f.portfolios.find(x => x.id === F), g = f.portfolios.find(x => x.id === G);
      f.portfolios.push({ ...p, id: F2, council_id: C2 }, { ...g, id: G2, council_id: C2 }); f.concepts.push(...[F2, G2].map(id => ({ ...f.concepts[0], id: 'cn_' + id, portfolio_id: id, council_id: C2 })));
      f.projects = f.projects.filter(x => x.parent_id !== 'cn_' + A); f.projects.push(it('off_1', 'دليل المكتب', 'مشروع', F2, { card_type: 'project', sort_order: 1 })); };
    const { page, close } = await open({ seed: two, hash: '#roadmap?pv=year&f_o=&year=2027' }), titles = () => page.locator('[data-pd-col] h4').allInnerTexts();
    check((await titles()).some(t => /محفظة الإدارة/.test(t)) && await page.locator(`.pd-col [data-pd-drop="${A}"], .pd-col[data-pd-drop="${A}"]`).count() === 1, 'الإدارة الفارغة باقية في عمودها', J(await titles()));
    check(await page.locator(`[data-pd-empties] [data-pd-drop="${G2}"]`).count() === 1, 'والفارغة الأخرى في صف واحد'); check(/^8 محافظ/.test(await page.locator('.pd-block-h p').first().innerText()), 'والعدد يشملها', await page.locator('.pd-block-h p').first().innerText());
    const col = await page.locator('[data-pd-col="founding"]').innerText(); check(/محفظة التأسيس\s*منظومة/.test(col) && /محفظة التأسيس\s*مكتب إدارة المجالس واللجان/.test(col), 'الاسم المكرر بكيانه', col.slice(0, 120));
    check(await page.locator('.pd-pf > ul').first().evaluate(e => getComputedStyle(e).paddingInlineStart) === '10px', 'وهامش البطاقات داخل المحفظة');
    await axe(page, '.pd-block', 'كل الكيانات'); await page.evaluate(() => scrollTo(0, 0)); await shot(page, '11-all-orgs-1280', { fullPage: true });
    await lift(page, 'p27:m04'); const slot = page.locator(`[data-pd-empties] [data-pd-drop="${G2}"]`); await slot.evaluate(e => scrollBy({ top: e.getBoundingClientRect().top - 400, behavior: 'instant' })); await over(page, slot); await shot(page, '12-drag-empty-row-1280'); await page.mouse.up(); await wait(page, 600);
    check(await page.locator('[data-dm-why]').getAttribute('data-dm-why').catch(() => '') === 'org council', 'والإفلات في الصف يفتح المعاينة'); await page.locator('#modal-cancel').click().catch(() => {}); await wait(page);
    /* كيان محجوب لا يُذكر */
    await page.evaluate(() => { const s = window.__manzuma.store, f = s.orgById.bind(s); s.orgById = id => (id === 'org_c' ? { ...f(id), deleted_at: 'x' } : f(id)); s.emit(); }); await wait(page, 900);
    check(!/مكتب إدارة المجالس/.test(await page.locator('.pd-cols').innerText()) && !await page.locator(`[data-pd-drop="${G2}"]`).count(), 'كيان لا يراه المستخدم لا يُذكر اسمه ولا محفظته الفارغة'); await close();
    if (SHOTS) { for (const [n, o] of [['14-all-orgs-390', { seed: two, hash: '#roadmap?pv=year&f_o=&year=2027' }], ['15-brand-selected-390', { hash: `#roadmap?pv=year&f_o=org_m&year=2027&f_b=${encodeURIComponent(B('b03'))}` }]]) { const m = await open({ w: 390, h: 844, touch: true, ...o }); await shot(m.page, n, { fullPage: true }); await m.close(); } } }

  part('(q) اختيار براند');
  if (run('q')) {
    const b = await open({ hash: `#roadmap?pv=year&f_o=org_m&year=2027&f_b=${encodeURIComponent(B('b03'))}` }), txt = async (pf) => (await b.page.locator(`[data-pd-drop="${pf}"]`).innerText());
    check(/لا أعمال لهذا الاختيار/.test(await txt(V)) && !/بلا أعمال|هنا بعد/.test(await txt(V)), 'باختيار براند: محفظة فيها غيره لا يُقال إنها فارغة', await txt(V)); check(/لا أعمال هنا بعد/.test(await txt(E)), 'والفارغة فعلاً تبقى «لا أعمال هنا بعد»', await txt(E));
    await axe(b.page, '.pd-block', 'اختيار براند'); await shot(b.page, '13-brand-selected-1280'); await b.close(); }

  part('(p) الطيّات');
  if (run('p')) { const { page, close } = await open(), id = `old_${F}_1`, fold = (pf) => page.locator(`[data-pd-fold="old:${pf}"]`);
    await fold(F).locator('summary').click(); await viaSheet(page, id, G);
    check(await fold(G).evaluate(d => d.open) && await W(page, id).isVisible(), 'عمل حطّ في طية مغلقة: تُفتح ويُرى'); check(await page.evaluate(() => document.activeElement?.dataset?.pdMove) === id, 'والتركيز عليه');
    await fold(G).locator('summary').click(); await page.evaluate(() => window.__manzuma.store.emit()); await wait(page, 700); check(!await fold(G).evaluate(d => d.open), 'وما طواه المستخدم يبقى مطوياً');
    await page.evaluate(b => { location.hash = `#roadmap?pv=year&f_o=org_m&year=2027&f_b=${encodeURIComponent(b)}`; }, B('b06')); await wait(page, 900); check(await page.locator('[data-pd-col="vision"] [data-pd-fold]').first().evaluate(d => d.open), 'باختيار براند تُفتح طية لا غيرها في المحفظة');
    await page.evaluate(() => { location.hash = '#roadmap?pv=year&f_o=org_m&f_b=&year=2027'; }); await wait(page, 900); check(!await page.locator('[data-pd-col="vision"] [data-pd-fold]').first().evaluate(d => d.open), 'ومسح الاختيار يعيدها مطوية'); await close(); }
} catch (e) { failures.push(`${TAG} استثناء: ${e.message}`); console.error(e); }
finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل ${failures.length}:\n` + failures.join('\n')); process.exit(1); }
console.log('\nالسحب بين المحافظ: كل الفحوص سليمة.');
