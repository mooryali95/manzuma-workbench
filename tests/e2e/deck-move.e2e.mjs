/**
 * tests/e2e/deck-move.e2e.mjs — السحب بين المحافظ في «المحفظة كاملة» (#roadmap?pv=year، «التشغيل»)
 *  (a) الصفحة: بطاقات الخطة أولاً، والقائمة خارجها مطوية بعدّها، ومحفظة بلا نوع وفارغة في عمودها، و«مواعيد العام» رابط لا يُعدّ، ولا «غير محدد».
 *  (b) سحب بالفأرة داخل المجلس: فوراً، وموطن البراند ومرحلته يتبعانه، و«تراجع» يعيد الكل، والتمرير باقٍ.
 *  (c) مجلس وكيان آخران: معاينة بما يتغير، وأعمال البراند في المحفظة نفسها تُختار، وما في محفظة ثانية لا يتحرك.
 *  (d) انزلاق قصير لا ينقل، ولو دخل العمود المجاور. (e) بلا صلاحية: لا إفلات ولا معاينة ولا كتابة.
 *  (f) مرحلة واحدة لليوم، والعودة لا تترك شيئاً، والتراجع يُرفض إن تغيّر الموطن، ودون اتصال لا تُنقل بطاقة براند.
 *  (g) لوحة المفاتيح. (h) «القيادة» للقراءة. (i) الجوال: «انقل» والورقة والضغط المطوّل. وaxe على الصفحة والورقة والمعاينة.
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
const wait = (page, ms = 350) => page.waitForTimeout(ms);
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
async function open({ w = 1280, h = 900, touch = false, mode = 'ops', hash = '#roadmap?pv=year&f_o=org_m&year=2027' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', hasTouch: touch, isMobile: touch });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(([f, mode]) => { if (sessionStorage.getItem('e2e_seeded')) return; localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', mode); sessionStorage.setItem('e2e_seeded', '1'); }, [FIXTURE, mode]);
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
const viaSheet = async (page, id, to) => { await page.locator(`[data-pd-move="${id}"]`).click(); await page.locator(`[data-dm-to="${to}"]`).click(); await wait(page, 700); };

try {
  part('(a) الصفحة');
  { const { page, close } = await open();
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
  { const { page, close } = await open();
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
  { const { page, close } = await open();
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
  { const { page, close } = await open();
    await lift(page, 'p27:b03', [-6, 4]); await page.mouse.up(); await wait(page, 500);
    check(await home(page, 'p27:b03') === HOME(F), '6 بكسل لا تنقل');
    /* من حافة العمود إلى المجاور: أقل من 40 بكسل */
    const r = await W(page, 'p27:b01').boundingBox(), c = await page.locator(`[data-pd-drop="${G}"]`).boundingBox();
    const y = r.y + r.height / 2, right = c.x < r.x, x0 = right ? r.x + 4 : r.x + r.width - 4, x1 = right ? c.x + c.width - 3 : c.x + 3;
    await page.mouse.move(x0, y); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, y, { steps: 3 }); await page.mouse.move(x1, y, { steps: 3 }); await page.mouse.move(x1, y + 2, { steps: 2 }); await wait(page, 250);
    const on = await page.locator(`[data-pd-drop="${G}"]`).getAttribute('data-drag-over'); await page.mouse.up(); await wait(page, 600);
    check(Math.abs(x1 - x0) < 40 && on === 'true' && await home(page, 'p27:b01') === HOME(F) && !await page.locator('.toast-undo').count(), 'ولو دخل طرف العمود المجاور', `${Math.round(x1 - x0)}px over=${on}`);
    await close(); }

  part('(e) بلا صلاحية في المجلس الآخر');
  { const { page, close } = await open({ h: 1700, hash: `#roadmap?pv=year&year=2027&f_c=${C},${C2}` });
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
  { const { page, ctx, close } = await open();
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
  { const { page, close } = await open();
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
  { const { page, close } = await open({ mode: 'lead' });
    check(await page.locator('[data-lead-page] [data-pd-col]').count() > 0 && !await page.locator('[data-pd-move], .pd-work.can, .pd-work[draggable="true"]').count() && !/اسحب/.test(await page.locator('.pd-block-h p').first().innerText()), 'للقراءة: لا سحب ولا زر ولا إرشاد');
    await close(); }

  part('(i) الجوال');
  { const { page, ctx, close } = await open({ w: 390, h: 844, touch: true });
    check(/اضغط «انقل»/.test(await page.locator('.pd-block-h p').first().innerText()), 'الإرشاد للمس');
    await W(page, 'p27:b03').evaluate(e => scrollBy(0, e.getBoundingClientRect().top - 300)); await shot(page, '06-rest-390');
    await page.locator('[data-pd-move="p27:b03"]').tap(); await wait(page, 400); await shot(page, '07-sheet-390');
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
} catch (e) { failures.push(`${TAG} استثناء: ${e.message}`); console.error(e); }
finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل ${failures.length}:\n` + failures.join('\n')); process.exit(1); }
console.log('\nالسحب بين المحافظ: كل الفحوص سليمة.');
