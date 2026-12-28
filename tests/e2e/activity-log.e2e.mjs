/**
 * tests/e2e/activity-log.e2e.mjs — فحص طرفي لـ«سجل المنصة» (#admin?tab=log) بخادم سجل مزيّف (activity-log.data.mjs).
 *  (a) الفتح من «الحوكمة» وبالرابط، والعروض الثلاثة، والرابط يحمل الحالة ويبقى بعد إعادة التحميل.
 *  (b) تفصيل حدث واحد وعملية جماعية: «3 من 7 سجلات هنا» ← «اعرض العملية كاملة»، والنص الطويل كاملاً، ونهاية كل تفصيل.
 *  (c) «حمّل أقدم» بلا تكرار، والتصدير CSV يطابق المرشّح ويُسجَّل، والمهمة الخاصة بلا تفاصيل.
 *  (d) الشجرة بلوحة المفاتيح، وتغييرات الصلاحيات في المجلس، وحسب الشخص بشريحة المكان.
 *  (e) رد متأخر يُهمل، وتغيير من زميل يبقي السطر المفتوح والصفحات والتمرير ويعرض «أحداث جديدة، اعرضها»، والرجوع من صفحة عمل.
 *  (f) البحث بلا نتيجة ← «ابحث في كل السجل»، وشريحة المكان، و«في المحذوفات»، ورابط صفحة العمل.
 *  (g) الحالات: قبل الترحيل، دون اتصال، الوضع المحلي، الخطأ مع الإعادة، بلا نتائج، الناقص والمفقود، ملاحظة الدخول.
 *  (h) غير المالك بلا تبويب، و«القيادة» تعرض الصفحة وكل أزرارها تعمل.
 *  (j) فشل الأعداد وحدها أو الأسطر وحدها بأي ترتيب، والتاريخ بلوحة المفاتيح، ورد بطيء مع تغيير زميل، وعملية كبيرة داخل مجلس واحد.
 *  (i) 390: ورقة الشجرة تحبس التركيز وتُغلق بـEsc وتعيده، ولا تمرير أفقي، وaxe سليم على 390 و1280.
 *   node tests/e2e/activity-log.e2e.mjs      (يحتاج playwright وaxe-core؛ PW_CHROMIUM لمسار متصفح محلي)
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
import { FIXTURE, NOW, PEOPLE, installFake, fakeArgs } from './activity-log.data.mjs';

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
const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js', { paths: [ROOT, process.cwd()] });

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const check = (cond, msg, detail = '') => (cond ? console.log(`  ✓ ${msg}`) : fail(msg + (detail !== '' ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 220) => String(s ?? '').replace(/\s+/g, ' ').slice(0, n);

const C1 = 'place.org_m.council_exec';
const LINE = '.lg-line-b', main = (page) => page.locator('.lg-main');
const settle = (page, ms = 250) => page.waitForTimeout(ms);
async function goto(page, h) { await page.evaluate(x => { location.hash = x; }, h); await settle(page, 450); }
const hash = (page) => page.evaluate(() => decodeURIComponent(location.hash));
const lines = (page) => page.locator(LINE).count();
const line = (page, text) => page.locator(LINE, { hasText: text }).first();
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const fake = (page) => page.evaluate(installFake, fakeArgs());
const redraw = async (page) => { await page.evaluate(() => window.__manzuma.router.refresh()); await settle(page); };
async function axe(page, where) {
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: AXE });
  const v = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] })).violations.map(x => `${x.id}: ${x.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' ؛ ')}`));
  check(!v.length, `axe: ${where} بلا مخالفات`, v.join(' | '));
}

/* ─── السيناريوهات (كل واحد في صفحة جديدة) ─── */
async function openAndViews(page) {
  await page.locator('[data-gov-log]').click();
  await page.waitForSelector(LINE);
  check(await page.locator('.adm-tabs [data-tab="log"]').getAttribute('aria-current') === 'page' && (await page.locator('.lg-title').innerText()) === 'سجل المنصة', 'زر «الحوكمة» يفتح تبويب «سجل المنصة»');
  check(await page.locator('.lg-tree').isVisible() && await page.locator('[data-lg="per:7"]').getAttribute('aria-pressed') === 'true' && (await hash(page)) === '#admin?tab=log', 'الافتراضي: شجرة، و7 أيام، ورابط بلا زوائد', await hash(page));
  const head = await page.locator('.lg-day-h').first().innerText();
  check(head.includes('السبت، 26 ديسمبر 2026') && head.includes('هـ') && /\d+ حدثاً/.test(head) && head.includes('الأعداد أحداث، والعملية الواحدة سطر واحد.'), 'رأس اليوم بالتاريخين وعدد أحداثه', short(head));
  check((await line(page, 'إدارة المشاريع للقادة').getAttribute('aria-label')).startsWith('عدّل المالك «إدارة المشاريع للقادة»: '), 'اسم السطر للقارئ الآلي جملة كاملة', await line(page, 'إدارة المشاريع للقادة').getAttribute('aria-label'));
  const mute = await page.locator(LINE).evaluateAll(xs => xs.flatMap(x => { const n = x.getAttribute('aria-label'); return [...x.querySelectorAll('.lg-s bdi')].slice(1).map(b => b.textContent).filter(t => !n.includes(t)); }));
  check(!mute.length, 'اسم السطر يحمل المكان والمصدر وما في السطر الثاني', mute.slice(0, 3).join(' | '));
  check((await page.locator('.lg-line', { hasText: 'مبادرة الشركاء' }).first().innerText()).includes('مبادرة · '), 'نوع العمل كما تخزّنه القاعدة يظهر في السطر');
  await page.locator('[data-lg="view:time"]').click(); await settle(page);
  check(!(await page.locator('.lg-tree').count()) && await lines(page) > 0 && (await hash(page)).includes('jv=time'), '«خط زمني» بلا شجرة، في الرابط');
  await page.locator('[data-lg="view:who"]').click(); await settle(page);
  const who = await page.locator('.lg-person').first().innerText();
  check(/حدثاً · آخرها اليوم/.test(who), '«حسب الشخص»: العدد وآخر حدث', short(who));
  await goto(page, `#admin?tab=log&jp=30&jw=${PEOPLE.noura.actor}&je=edit&jn=${C1}&f_c=council_found`);
  const before = await page.locator('.lg-line').count(), txt = await main(page).innerText();
  check(before > 0 && !txt.includes('سالم الأحمد ·') && await page.locator('[aria-selected="true"] > .lg-row .lg-name').first().innerText() === 'المجلس التنفيذي', 'الرابط يرشّح بالشخص والفعل والمكان، ونطاق الصفحات الأخرى مهمل');
  await page.reload(); await page.waitForSelector('.lg-page'); await fake(page); await redraw(page);
  check(await page.locator('.lg-line').count() === before && await page.locator('.lg-fp .fp-pill').count() === 2, 'الفلاتر باقية بعد إعادة التحميل', `${await page.locator('.lg-line').count()}/${before}`);
  await page.locator('.lg-fp [data-g="ev"]').click();
  await page.locator('.fp-pop:not([hidden]) input[value="complete"]').check();
  await page.locator('.fp-pop:not([hidden]) [data-done]').click(); await settle(page);
  check((await hash(page)).includes('je=edit,complete') && await page.locator('.lg-line').count() > before, 'قائمة الأفعال تضيف وتطبَّق عند «تم»', await hash(page));
  await page.locator('[data-lg="per:custom"]').click(); await settle(page);
  await page.locator('[data-lg="from"]').fill('2026-12-24'); await page.locator('[data-lg="from"]').dispatchEvent('change'); await settle(page);
  await page.locator('[data-lg="to"]').fill('2026-12-24'); await page.locator('[data-lg="to"]').dispatchEvent('change'); await settle(page);
  const f = await page.evaluate(() => window.__log.calls.filter(c => c[0] === 'summary').at(-1)[1]);
  check(f.from === '2026-12-24T00:00:00+03:00' && f.to === '2026-12-25T00:00:00+03:00', '«من» و«إلى» شاملتان بأيام الرياض', JSON.stringify(f));
}

async function expansion(page) {
  await goto(page, `#admin?tab=log&jn=${C1}`);
  const l = line(page, 'إدارة المشاريع للقادة');
  await l.click();
  check(await l.getAttribute('aria-expanded') === 'true', 'السطر يفتح تفصيله');
  const cells = await page.locator('.lg-diff').first().locator('tbody tr').evaluateAll(rs => rs.map(r => [...r.children].map(c => c.innerText.trim())));
  check(JSON.stringify(cells) === JSON.stringify([['الحالة', 'نشط', 'موقوف'], ['المسؤول', 'بلا مسؤول', 'سالم الأحمد'], ['تاريخ الانتهاء', '31 ديسمبر 2026', '15 فبراير 2027']]), 'جدول «الحقل · قبل · بعد» بالكلمات العربية', JSON.stringify(cells));
  check(await page.evaluate(() => document.activeElement?.dataset.lg?.startsWith('line:')), 'التركيز باقٍ على السطر بعد الفتح');
  const bulk = line(page, 'مبادرة الشركاء، ومعها');
  check((await bulk.innerText()).includes('3 من 7 سجلات هنا · عملية واحدة'), 'العملية الجزئية: «3 من 7 سجلات هنا»', short(await bulk.innerText()));
  await bulk.click(); await settle(page);
  const op = page.locator('.lg-line', { has: page.locator('.lg-op') });
  check(await op.locator('.lg-op > li').count() === 3 && (await op.locator('.lg-op-b').first().innerText()).includes('مبادرة الشركاء'), 'المطابق أولاً، والسجل الممثّل في الأعلى', await op.locator('.lg-op > li').count());
  await op.getByText('اعرض العملية كاملة').click(); await settle(page);
  check(await op.locator('.lg-op > li').count() === 7 && !(await op.getByText('اعرض العملية كاملة').count()) && !(await op.getByText('حمّل بقية العملية').count()), '«اعرض العملية كاملة» يعرض السبعة');
  await op.locator('.lg-op-b').first().click();
  const m = await op.locator('.lg-op-m').innerText();
  check(m.includes('مؤرشف') && m.includes('افتح العمل') && m.includes('العمل مخفي لأن «خط الشراكات» مؤرشف'), 'كل حدث يُفتح، والعمل المخفي يقول سببه', short(m));
  await line(page, 'دليل الحوكمة').scrollIntoViewIfNeeded();
  await page.locator(LINE, { hasText: 'وصف «دليل الحوكمة»' }).click();
  const g = page.locator('.lg-line', { has: page.locator(LINE, { hasText: 'وصف «دليل الحوكمة»' }) });
  check(!(await g.innerText()).includes('والنهاية الكاملة للنص'), 'النص الطويل مطويّ');
  await g.getByText('عرض النص كاملاً').click(); await settle(page);
  check((await g.innerText()).includes('والنهاية الكاملة للنص.') && !(await g.innerText()).includes('عُرض أول النص فقط'), '«عرض النص كاملاً» يجلبه من القاعدة');
  /* مهمة خاصة، وحقل محجوب، وحذف نهائي تلقائي */
  await goto(page, '#admin?tab=log');
  const hid = line(page, 'مهمة خاصة');
  await hid.click();
  check((await hid.getAttribute('aria-label')).startsWith('أضاف فيصل الدوسري مهمة خاصة') && !(await page.locator('.lg-line', { has: page.locator('[aria-expanded="true"]') }).locator('.lg-diff').count()), 'المهمة الخاصة: من ومتى والفعل فقط');
  await line(page, 'ريم العتيبي').click();
  const held = await page.locator('.lg-line', { has: page.locator(LINE, { hasText: 'ريم العتيبي' }) }).innerText();
  check(held.includes('الحقل') && held.includes('القيمة') && held.includes('[محجوب]'), 'الإضافة بعمودين، والمحجوب مكتوب كذلك', short(held));
  const gone = page.locator('.lg-line', { has: page.locator(LINE, { hasText: 'مشروع تجريبي، نهائياً' }) });
  await gone.locator(LINE).click();
  check((await gone.innerText()).includes('حُذف نهائياً') && (await gone.innerText()).includes('نقله إلى المحذوفات المالك') && !(await gone.locator('.lg-end a').count()), 'الحذف النهائي بلا رابط، ومعه من نقله إلى المحذوفات', short(await gone.innerText()));
}

async function pagingAndExport(page) {
  await goto(page, '#admin?tab=log&jv=time&jp=30');
  check(await lines(page) === 50, 'الصفحة الأولى 50 سطراً', await lines(page));
  await page.getByText('حمّل أقدم').click(); await settle(page);
  const heads = await page.locator('.lg-day-h h4').allInnerTexts(), ids = await page.locator(LINE).evaluateAll(xs => xs.map(x => x.dataset.lg));
  check(ids.length === 100 && new Set(ids).size === 100 && new Set(heads).size === heads.length, '«حمّل أقدم» يكمل بلا سطر ولا رأس يوم مكرر', `${ids.length}/${heads.length}`);
  check(await page.locator('.lg-day-h p').count() === 1, 'جملة الأعداد مرة واحدة');
  while (await page.getByText('حمّل أقدم').count()) { await page.getByText('حمّل أقدم').click(); await settle(page, 200); }
  const all = await page.evaluate(() => window.__log.events.filter(e => e.at >= '2026-11-26T21:00:00.000Z' ).length), shown = await lines(page);
  check(shown === all - 6, 'آخر الصفحات: كل العمليات ثم يختفي الزر', `${shown} من ${all}`);
  await page.evaluate(() => { window.__log.delay.events = 60; });
  const [dl] = await Promise.all([page.waitForEvent('download'), (async () => { await page.locator('[data-lg="export"]').click(); await page.waitForFunction(() => /جارٍ التصدير… \d/.test(document.querySelector('[data-lg="export"]')?.textContent || '')); })()]);
  const csv = readFileSync(await dl.path(), 'utf8'), rows = csv.replace(/^\uFEFF/, '').split('\r\n');
  check(csv.startsWith('\uFEFF') && rows[0] === 'التاريخ,الوقت,الشخص,الفعل,السجل,الكيان,المجلس,المحفظة,العمل,الحقل,قبل,بعد,المصدر' && dl.suggestedFilename() === 'manzuma-log-2026-11-27_2026-12-26.csv', 'ملف CSV بعناوينه وBOM واسمه بالفترة', `${rows[0]} ${dl.suggestedFilename()}`);
  check(rows.some(r => r.startsWith('2026-12-26,20:42,المالك,تعديل,') && r.includes('الحالة,نشط,موقوف')) && rows.some(r => r === '2026-12-26,10:10,فيصل الدوسري (faisal@manzuma.test),إضافة,,,,,,,,,'), 'صف لكل حقل، والمهمة الخاصة بلا تفاصيل', short(rows.filter(r => r.includes('10:10')).join('|')));
  await settle(page);
  const app = await page.evaluate(() => window.__log.calls.filter(c => c[0] === 'app').at(-1)?.[1]);
  check(app?.[1] === 'activity_log' && app[2] === 'csv' && app[3] === all, 'التصدير نفسه يُسجَّل بعدد أحداثه', JSON.stringify(app));
}

async function treeAndPeople(page) {
  await goto(page, '#admin?tab=log');
  const total = Number(await page.locator('[data-lg="node:"] > .lg-row .lg-n').innerText());
  const kids = await page.locator('[data-lg="node:"] > ul > li > .lg-row .lg-n').allInnerTexts();
  check(total > 0 && total === kids.reduce((s, x) => s + Number(x), 0), 'الجذر = مجموع فروعه', `${total} / ${kids}`);
  const at = () => page.evaluate(() => document.activeElement?.querySelector('.lg-name')?.textContent || '');
  await page.locator('[data-lg="node:"]').focus();
  await page.keyboard.press('ArrowDown'); check(await at() === 'منظومة', 'السهم للأسفل إلى الكيان', await at());
  await page.keyboard.press('ArrowRight'); check(await page.locator('[data-lg="node:place.org_m"]').getAttribute('aria-expanded') === 'false' && await at() === 'منظومة', 'اليمين يطوي ويبقى التركيز');
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); check(await at() === 'المجلس التنفيذي', 'اليسار يفتح ثم يدخل', await at());
  await page.keyboard.press('ArrowLeft'); check(await page.locator(`[data-lg="node:${C1}"]`).getAttribute('aria-expanded') === 'true', 'فتح المجلس يعرض محافظه');
  await page.keyboard.press('End'); const last = await at(); await page.keyboard.press('Home'); check(await at() === 'المنصة كلها' && last !== 'المنصة كلها', 'Home وEnd');
  await page.keyboard.type('الم'); check((await at()).startsWith('الم'), 'الكتابة تنقل إلى الاسم', await at());
  await page.keyboard.press('Home'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await settle(page);
  check((await hash(page)) === `#admin?tab=log&jn=${C1}` && await page.locator(`[data-lg="node:${C1}"]`).getAttribute('aria-selected') === 'true', 'Enter يختار المكان ويكتبه في الرابط', await hash(page));
  check(await page.locator('.lg-tree [tabindex="0"]').count() === 1, 'صف واحد في ترتيب Tab');
  const tall = await page.evaluate(() => { const n = document.querySelector('.lg-tree .lg-name'), was = n.textContent, c = n.parentElement.querySelector('.lg-n'), h = c.getBoundingClientRect().height; n.textContent = 'برنامج تأهيل القيادات التنفيذية في الجهات الحكومية والخاصة'; const h2 = c.getBoundingClientRect().height; n.textContent = was; return [h, h2]; });
  check(tall[0] === tall[1], 'الاسم الطويل يلتف وعدده في سطر واحد', tall.join('/'));
  const day = await page.locator('.lg-day-h').first().innerText();
  check(day.includes('5 أحداث'), 'عدد اليوم لهذا المكان وحده', short(day));
  const note = page.locator('.lg-side-note');
  check(/صلاحيات في هذا المجلس/.test(await note.innerText()), 'تغييرات الصلاحيات في المجلس سطر فوق الخط', await note.innerText());
  await note.click(); await settle(page);
  check((await hash(page)).includes('jn=access..council_exec') && (await main(page).innerText()).includes('مُنح سالم الأحمد دور «محرر» في المجلس التنفيذي'), 'ويفتح صلاحيات المجلس', await hash(page));
  await goto(page, `#admin?tab=log&jn=${C1}.pf_found.w_pm`);
  await page.getByText('كل ما حدث لهذا العمل').click(); await settle(page);
  check((await hash(page)).endsWith('ji=w_pm') && (await page.locator('.lg-chips').innerText()).includes('العمل: إدارة المشاريع للقادة'), '«كل ما حدث لهذا العمل» بشريحة تُزال');
  await page.locator('[data-lg="drop:item"]').click(); await settle(page);
  check(!(await hash(page)).includes('ji=') && await page.evaluate(() => document.activeElement !== document.body), 'إزالة الشريحة، والتركيز لا يضيع');
  /* حسب الشخص: السطور تُحمّل في مكانها لهذا الشخص وحده */
  await goto(page, `#admin?tab=log&jv=who&jn=${C1}`);
  check((await page.locator('.lg-chips').innerText()).includes('المكان: المجلس التنفيذي'), 'المكان المختار شريحة في «حسب الشخص»');
  await page.locator(`[data-lg="who:${PEOPLE.noura.actor}"]`).click(); await settle(page);
  const call = await page.evaluate(() => window.__log.calls.filter(c => c[0] === 'lines').at(-1)[1].f);
  check(JSON.stringify(call.who) === JSON.stringify([PEOPLE.noura.actor]) && call.node.c === 'council_exec' && await page.locator('.lg-person .lg-line').count() > 0, 'فتح الشخص يحمّل أسطره في المكان نفسه', JSON.stringify(call));
  await page.locator('[data-lg="drop:node"]').click(); await settle(page);
  check(!(await hash(page)).includes('jn='), 'إزالة شريحة المكان');
}

async function freshness(page) {
  await goto(page, '#admin?tab=log&jv=time&jp=30');
  /* رد متأخر لفترة تركناها لا يكتب فوق الجديدة */
  await page.evaluate(() => { window.__log.delay.lines = (a) => (a.f.from.startsWith('2026-10') ? 500 : 0); window.__log.delay.summary = (f) => (f.from.startsWith('2026-10') ? 500 : 0); });
  await page.locator('[data-lg="per:quarter"]').click(); await settle(page, 60);
  await page.locator('[data-lg="per:today"]').click(); await settle(page, 800);
  check(await page.locator('.lg-day').count() === 1 && await page.locator('[data-lg="per:today"]').getAttribute('aria-pressed') === 'true', 'الرد المتأخر يُهمل', await page.locator('.lg-day').count());
  await page.evaluate(() => { window.__log.delay = {}; });
  await goto(page, '#admin?tab=log&jv=time&jp=30');
  await page.getByText('حمّل أقدم').click(); await settle(page);
  const target = page.locator(LINE).nth(70), key = await target.getAttribute('data-lg');
  await target.scrollIntoViewIfNeeded(); await target.click(); await settle(page);
  const y = await page.evaluate(() => scrollY), n = await lines(page);
  await page.evaluate((P) => {
    const e = window.__log.events[0];
    window.__log.events.unshift({ ...e, id: 99999, op: 'i:99999', at: new Date(Date.now() - 1000).toISOString(), ...P, name: 'عمل زميل جديد', row: 'w_new' });
    const s = window.__manzuma.store; s.emit();
  }, PEOPLE.salem);
  await page.waitForSelector('[data-lg="fresh"]', { timeout: 4000 }).catch(() => {});
  const y2 = await page.evaluate(() => scrollY);
  check(await page.locator(`[data-lg="${key}"]`).getAttribute('aria-expanded') === 'true' && await lines(page) === n && Math.abs(y2 - y) < 3, 'تغيير زميل: السطر المفتوح والصفحات والتمرير كما كانت', `${y}→${y2} · ${await lines(page)}/${n}`);
  check(await page.getByText('أحداث جديدة، اعرضها').count() === 1 && !(await main(page).innerText()).includes('عمل زميل جديد'), '«أحداث جديدة، اعرضها» بلا تحريك القائمة');
  await page.getByText('أحداث جديدة، اعرضها').click(); await settle(page);
  check((await page.locator(LINE).first().innerText()).includes('عمل زميل جديد') && !(await page.locator('[data-lg="fresh"]').count()), 'ثم تُعرض في الأعلى');
  /* «حمّل أقدم» متأخر بعد بدء القائمة من جديد لا يلصق صفحة قديمة بها */
  await page.evaluate(() => { window.__log.delay.lines = (a) => (a.cur ? 600 : 0); });
  await page.getByText('حمّل أقدم').click(); await settle(page, 60);
  await page.evaluate(() => { const e = window.__log.events[0]; window.__log.events.unshift({ ...e, id: 100000, op: 'i:100000', at: new Date().toISOString(), name: 'عمل زميل ثانٍ' }); window.__manzuma.store.emit(); });
  await page.locator('[data-lg="fresh"]').click(); await settle(page, 900);
  check(await lines(page) === 50 && (await page.locator(LINE).first().innerText()).includes('عمل زميل ثانٍ') && await page.getByText('حمّل أقدم').count() === 1, 'صفحة أقدم متأخرة تُهمل بعد «اعرضها»', await lines(page));
  await page.evaluate(() => { window.__log.delay = {}; });
  /* الرجوع من صفحة عمل */
  await page.getByText('حمّل أقدم').click(); await settle(page);
  const w = page.locator(LINE, { hasText: 'دليل الحوكمة' }).nth(12), wk = await w.getAttribute('data-lg');
  await w.scrollIntoViewIfNeeded(); await w.click(); await settle(page);
  const y3 = await page.evaluate(() => scrollY);
  await page.locator('.lg-line', { has: page.locator(`[data-lg="${wk}"]`) }).getByText('افتح العمل').click(); await settle(page, 700);
  check((await hash(page)).startsWith('#item?id='), '«افتح العمل» يفتح صفحته', await hash(page));
  await page.goBack(); await settle(page, 700);
  const y4 = await page.evaluate(() => scrollY);
  check(await page.locator(`[data-lg="${wk}"]`).getAttribute('aria-expanded') === 'true' && await lines(page) === 100 && Math.abs(y4 - y3) < 60, 'الرجوع يعيد الموضع والسطر المفتوح والصفحات', `${y3}→${y4} · ${await lines(page)}`);
  /* تبويب آخر من «الإدارة» باختصار أو رابط: يبدأ من أعلاه، والرجوع إلى الموضع */
  await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('g'); await page.keyboard.press('a'); await settle(page, 700);
  const top = await page.evaluate(() => [scrollY, Math.round(document.querySelector('.adm-tabs').getBoundingClientRect().top)]);
  check((await hash(page)).includes('tab=archive') && top[0] < 300 && top[1] >= 0, 'تبويب آخر يبدأ من أعلاه وشريط التبويبات ظاهر', `${await hash(page)} ${top}`);
  await page.goBack(); await settle(page, 700);
  const y5 = await page.evaluate(() => scrollY);
  check(Math.abs(y5 - y4) < 60, 'والرجوع إلى موضعه في السجل', `${y4}→${y5}`);
}

async function searching(page) {
  await goto(page, '#admin?tab=log');
  const calls = () => page.evaluate(() => window.__log.calls.filter(c => c[0] === 'lines').length), c0 = await calls();
  /* المهلة تُقاس داخل الصفحة بين آخر حرف وإرسال الطلب، فلا تتأثر بسرعة الجهاز الذي يشغّل الفحص */
  await page.evaluate(() => { const c = window.__log.calls; document.addEventListener('input', () => { window.__typed = Date.now(); }, true); c.push = function (x) { if (x[0] === 'lines') window.__sent = Date.now(); return Array.prototype.push.call(this, x); }; });
  await page.locator('.lg-fp [data-q]').pressSequentially('البذرة الأولى', { delay: 25 });
  await page.getByText('لا نتيجة في آخر 7 أيام.').waitFor({ timeout: 3000 }).catch(() => {});
  const gap = await page.evaluate(() => window.__sent - window.__typed);
  check(gap >= 490, 'البحث ينتظر نصف ثانية بعد الكتابة', `${gap}ms`);
  check(await calls() === c0 + 1 && await page.evaluate(() => document.activeElement?.matches('[data-q]')), 'طلب واحد، والمؤشر باقٍ في الحقل', `${await calls() - c0}`);
  await page.getByText('ابحث في كل السجل').click(); await settle(page);
  const h = await hash(page);
  check(h.includes('jp=custom&jf=2020-01-01&jt=2026-12-26') && h.includes('jq=البذرة') && await lines(page) === 1 && (await line(page, 'مشروع البذرة الأولى').count()) === 1, '«ابحث في كل السجل» يبقي النص ويوسّع الفترة', h);
  check((await page.locator('.lg-notes').innerText()).includes('بدأ تسجيل المهام والمراحل والمخاطر والموارد وغيرها في 20 نوفمبر 2026.'), 'وقبل بداية التسجيل الكامل تُقال الحقيقة');
  await goto(page, '#admin?tab=log&jq=' + encodeURIComponent('التنفيذي'));
  await page.locator('.lg-places button', { hasText: 'المجلس التنفيذي' }).click(); await settle(page);
  check((await hash(page)) === `#admin?tab=log&jn=${C1}` && await page.locator('.lg-fp [data-q]').inputValue() === '', 'شريحة المكان تختاره وتمسح النص', await hash(page));
  await goto(page, '#admin?tab=log');
  const del = page.locator('.lg-line', { has: page.locator(LINE, { hasText: 'دراسة سوق قديمة' }) });
  await del.locator(LINE).click(); await del.getByText('في المحذوفات').click(); await settle(page, 600);
  check((await hash(page)).startsWith('#admin?tab=archive&sub=trash') && (await page.locator('.adm-body').innerText()).includes('دراسة سوق قديمة'), '«في المحذوفات» يصل إلى قائمتها', await hash(page) + ' ' + short(await page.locator('.adm-body').innerText()));
  await page.evaluate(() => { window.__manzuma.store.adapter.listServerAudit = async () => []; });
  await goto(page, '#item?id=w_guide&tab=history');
  await page.getByText('كل ما حدث في هذا العمل').click(); await settle(page, 600);
  const only = await page.evaluate(() => window.__log.calls.filter(c => c[0] === 'lines').at(-1)[1].f.node);
  check((await hash(page)) === '#admin?tab=log&jp=30&ji=w_guide' && JSON.stringify(only) === '{"w":"w_guide"}' && (await page.locator('.lg-chips').innerText()).includes('العمل: دليل الحوكمة'), 'رابط صفحة العمل: هذا العمل وحده بشريحته', await hash(page));
}

async function states(page, ctx) {
  await goto(page, '#admin?tab=log');
  await page.evaluate(() => { window.__log.fail.lines = { code: '57014' }; window.__log.fail.summary = { code: '57014' }; });
  await page.locator('[data-lg="per:30"]').click(); await settle(page);
  check((await main(page).innerText()).includes('تعذّر تحميل السجل.') && (await hash(page)).includes('jp=30'), 'الخطأ جملة وزر، والفلاتر باقية');
  await page.evaluate(() => { window.__log.fail = {}; });
  await main(page).getByText('أعد المحاولة').click(); await settle(page);
  check(await lines(page) === 50, '«أعد المحاولة» يحمّل');
  await page.evaluate(() => { window.__log.partial = 3; window.__log.lost = 1; });
  await goto(page, `#admin?tab=log&je=signin&jp=today&jw=${PEOPLE.noura.actor}`);
  const notes = await page.locator('.lg-notes').innerText();
  check(notes.includes('3 أحداث حُفظت بلا تفاصيل في آخر 30 يوماً.') && /حدث واحد لم يُحفظ في السجل\. حُفظت التغييرات نفسها/.test(notes), 'الناقص والمفقود بعددهما', short(notes));
  check(notes.includes('يُسجَّل الدخول عند كتابة كلمة المرور'), 'ملاحظة الدخول حين يُرشَّح');
  check((await main(page).innerText()).includes('لا نتيجة في هذه الفترة.'), 'بلا نتيجة مع مرشّح فعل', short(await main(page).innerText()));
  await goto(page, '#admin?tab=log&jp=today&jw=99999999-1111-4111-8111-111111111111');
  check((await main(page).innerText()).includes('لا أحداث بهذه الفلاتر في هذه الفترة.'), 'بلا نتائج بلا بحث');
  await page.getByText('امسح الفلاتر').last().click(); await settle(page);
  check((await hash(page)) === '#admin?tab=log&jp=today' && await lines(page) > 0, '«امسح الفلاتر» يبقي الفترة', await hash(page));
  await ctx.setOffline(true); await settle(page, 400); await goto(page, '#admin?tab=governance'); await goto(page, '#admin?tab=log');
  check((await page.locator('.lg-content').innerText()).includes('السجل يحتاج اتصالاً بالخادم.'), 'دون اتصال: جملة وزر', short(await page.locator('.lg-content').innerText()));
  await ctx.setOffline(false); await settle(page, 300);
  await page.waitForSelector(LINE, { timeout: 4000 }).catch(() => {});
  check(await lines(page) > 0, 'وتعود وحدها بعد الاتصال');
  /* إقلاع دون اتصال: OfflineAuth يحجب تبويبات المالك، والرابط يقول السبب */
  await page.evaluate(() => { const s = window.__manzuma.store; s.__a = s.auth; s.auth = { ...(s.auth || {}), offline: true, role: 'owner', isOwner: false, canWrite: true }; s.adapter.offline = true; });
  await goto(page, '#admin?tab=governance'); await goto(page, '#admin?tab=log');
  check((await page.locator('.lg-content').innerText().catch(() => '')).includes('السجل يحتاج اتصالاً بالخادم.'), 'المالك بإقلاع دون اتصال يرى الجملة لا تبويباً آخر');
  await page.evaluate(() => { const s = window.__manzuma.store; s.auth = s.__a; delete s.adapter.offline; });
  await page.locator('.lg-content').getByText('أعد المحاولة').click(); await settle(page);
  check(await lines(page) > 0, 'و«أعد المحاولة» يفتح السجل بعد زوال السبب');
  await page.evaluate(() => { window.__manzuma.store.auth = { offline: false, role: 'editor', isOwner: false, canWrite: true, canWriteIn: () => true, canProposeIn: () => false }; });
  await goto(page, '#admin?tab=governance'); await goto(page, '#admin?tab=log');
  check(!(await page.locator('.adm-tabs [data-tab="log"]').count()) && !(await page.locator('.lg-page').count()), 'غير المالك: لا تبويب، والرابط يعود إلى تبويب آخر');
}

const ERR = { code: '57014' };
const sayings = (page) => page.evaluate(() => { const p = document.querySelector('.lg-live'); window.__said = []; new MutationObserver(() => window.__said.push(p.textContent)).observe(p, { childList: true, characterData: true, subtree: true }); });
const said = (page) => page.evaluate(() => window.__said);
/* الأعداد والأسطر طلبان: فشل أحدهما لا يمحو الآخر ولا يعرض أرقام فترة سابقة */
async function countsFail(page) {
  for (const [view, summary, lns, name] of [['time', 500, 0, 'الأسطر أولاً'], ['tree', 500, 0, 'الأسطر أولاً مع الشجرة'], ['tree', 0, 400, 'الخطأ قبل الأسطر']]) {
    await goto(page, `#admin?tab=log&jv=${view}`);
    await page.evaluate(([E, d]) => { window.__log.fail = { summary: E }; window.__log.delay = d; }, [ERR, { summary, lines: lns }]);
    await page.locator('[data-lg="per:30"]').click(); await settle(page, 900);
    const err = page.locator('.lg-empty', { hasText: 'تعذّر تحميل الأعداد.' }).filter({ visible: true });
    check(await lines(page) === 50 && await err.count() === 1 && !(await main(page).innerText()).includes('تعذّر تحميل السجل'), `فشل الأعداد وحدها (${name}): الأسطر باقية وجملة واحدة`, `${await lines(page)} · ${await err.count()}`);
    if (view === 'tree') {
      check(!(await page.locator('.lg-side .lg-n').count()) && await page.locator('.lg-side').getAttribute('aria-busy') === 'false', 'ولا أعداد فترة سابقة في الشجرة');
      await axe(page, 'فشل الأعداد');
    }
    await page.evaluate(() => { window.__log.fail = {}; window.__log.delay = {}; });
    await page.locator('[data-lg="retry-counts"]').filter({ visible: true }).click(); await settle(page);
    check(await lines(page) === 50 && !(await err.count()) && await page.evaluate(() => document.activeElement !== document.body), '«أعد المحاولة» يعيد الأعداد وحدها، والتركيز لا يضيع');
    if (view === 'tree') check(await page.locator('[data-lg="node:"] > .lg-row .lg-n').isVisible(), 'والشجرة بأعدادها');
    await goto(page, '#admin?tab=governance'); await page.reload(); await page.waitForSelector('[data-gov-log]'); await fake(page);   /* ذاكرة الوحدة من جديد */
  }
  /* العكس: الأسطر فشلت أولاً ثم وصلت الأعداد */
  await goto(page, '#admin?tab=log&jv=time'); await sayings(page);
  await page.evaluate((E) => { window.__log.fail = { lines: E }; window.__log.delay = { summary: 400, lines: 50 }; }, ERR);
  await page.locator('[data-lg="per:30"]').click(); await settle(page, 800);
  check(await main(page).locator('[data-lg="retry"]').count() === 1 && !(await main(page).innerText()).includes('جارٍ تحميل'), 'فشل الأسطر ثم وصول الأعداد: الخطأ وزره باقيان', short(await main(page).innerText()));
  check((await said(page)).at(-1) === 'تعذّر تحميل السجل.', 'والخطأ يُعلن للقارئ الآلي', JSON.stringify(await said(page)));
  await page.evaluate(() => { window.__log.fail = {}; window.__log.delay = {}; });
  await main(page).getByText('أعد المحاولة').click(); await settle(page);
  await page.evaluate((E) => { window.__log.fail = { lines: E }; }, ERR);
  await page.getByText('حمّل أقدم').click(); await settle(page);
  check(await lines(page) === 50 && (await said(page)).at(-1) === 'تعذّر تحميل السجل.', 'وفشل «حمّل أقدم» يُعلن كذلك');
  /* فشل أسطر الشخص ثم نجاح إعادتها: رسالة الخطأ تُرفع عن القارئ الآلي */
  await page.evaluate((E) => { window.__log.fail = {}; }, ERR); await goto(page, '#admin?tab=log&jv=who&jp=30'); await page.evaluate((E) => { window.__log.fail = { lines: E }; }, ERR);
  await page.locator(`[data-lg="who:${PEOPLE.noura.actor}"]`).click(); await settle(page);
  const now = () => page.locator('.lg-live').textContent(), failed = await now();
  await page.evaluate(() => { window.__log.fail = {}; }); await page.locator('[data-lg^="who-again:"]').click(); await settle(page);
  check(failed === 'تعذّر تحميل السجل.' && await now() === '' && await page.locator('.lg-person .lg-line').count() > 0, 'وأسطر الشخص بعد نجاح الإعادة بلا رسالة خطأ', `${failed} / ${await now()}`);
  /* حدث وقع بين فشل الأعداد وإعادتها: يُعرض زره ولا يضيع بصمت */
  await page.reload(); await page.waitForSelector('.lg-page, [data-gov-log]'); await fake(page); await goto(page, '#admin?tab=governance'); await goto(page, '#admin?tab=log&jv=time');
  await page.evaluate((E) => { window.__log.fail = { summary: E }; }, ERR); await page.locator('[data-lg="per:30"]').click(); await settle(page);
  await page.evaluate((P) => { const e = window.__log.events[0]; window.__log.events.unshift({ ...e, id: 99998, op: 'i:99998', at: new Date(Date.now() - 1000).toISOString(), ...P, name: 'عمل أثناء الفشل', row: 'w_mid' }); window.__log.fail = {}; }, PEOPLE.salem);
  await page.locator('[data-lg="retry-counts"]').filter({ visible: true }).click(); await settle(page);
  check(await page.locator('[data-lg="fresh"]').count() === 1, 'ما وقع أثناء الفشل يُعرض بزر «أحداث جديدة»');
}

/* التاريخ يُكتب ويُعدَّل بالأسهم دون أن يضيع ما كُتب */
async function dates(page) {
  await goto(page, '#admin?tab=log&jv=time&jp=custom&jf=2026-12-20&jt=2026-12-26');
  const from = page.locator('[data-lg="from"]'), to = page.locator('[data-lg="to"]');
  await page.evaluate(() => { const i = document.createElement('input'); i.type = 'date'; i.id = 'plain'; i.value = '2026-12-20'; document.querySelector('.lg-foot').after(i); });
  const type = async (loc, keys) => { await loc.focus(); for (const k of keys) { await page.keyboard.press(k); await settle(page, 60); } await settle(page, 200); };
  await type(page.locator('#plain'), [...'12152026']); await type(from, [...'12152026']);
  check(await from.inputValue() === '2026-12-15' && await page.locator('#plain').inputValue() === '2026-12-15' && (await hash(page)).includes('jf=2026-12-15'), 'التاريخ يُكتب بلوحة المفاتيح كما في أي حقل', `${await from.inputValue()} ${await hash(page)}`);
  check(await page.evaluate(() => document.activeElement?.dataset.lg) === 'from', 'والتركيز باقٍ في الحقل');
  const setTo = async (v) => { await to.fill(v); await settle(page); };
  await setTo('2026-12-10');
  check(await from.inputValue() === '2026-12-15' && await to.inputValue() === '2026-12-10' && (await page.evaluate(() => window.__log.calls.filter(c => c[0] === 'lines').at(-1)[1].f.from)) === '2026-12-10T00:00:00+03:00', 'التاريخان بالعكس: كل حقل يبقى كما كُتب، والفترة صحيحة');
  await setTo('2026-12-18');
  check(await from.inputValue() === '2026-12-15' && await to.inputValue() === '2026-12-18' && (await hash(page)).includes('jf=2026-12-15&jt=2026-12-18'), 'والتعديل التالي في الحقل نفسه', await hash(page));
  await page.locator('[data-lg="per:7"]').click(); await settle(page);
  check(!(await from.count()), 'والحقلان يختفيان مع فترة أخرى');
}

/* رد بطيء يصل بعد إعادة رسم سببها زميل، وعملية من 300 سجل في مجالس كثيرة */
async function slowAndBig(page) {
  const later = (ms) => page.evaluate((x) => { window.__log.delay = { lines: x, events: x, summary: (() => { let n = 0; return () => (n++ ? 0 : 3000); })() }; }, ms);
  const colleague = async () => { await settle(page, 150); await page.evaluate(() => window.__manzuma.store.emit()); await settle(page, 1100); };
  await goto(page, '#admin?tab=log&jv=time&jp=30');
  await later(600); await page.getByText('حمّل أقدم').click(); await colleague();
  check(await lines(page) === 100, 'تغيير زميل أثناء «حمّل أقدم»: الصفحة تُرسم حين تصل', await lines(page));
  await page.evaluate(() => { window.__log.delay = {}; }); await settle(page, 200);
  await later(600); await line(page, 'مبادرة الشركاء، ومعها').click(); await colleague();
  check(await page.locator('.lg-op > li').count() === 7, 'وأثناء فتح عملية جماعية', await page.locator('.lg-op > li').count());
  await page.evaluate(() => { window.__log.delay = {}; });
  await goto(page, '#admin?tab=log&jv=who&jp=30');
  await later(600); await page.locator(`[data-lg="who:${PEOPLE.noura.actor}"]`).click(); await colleague();
  check(await page.locator('.lg-person .lg-line').count() > 0, 'وأثناء فتح شخص');
  await page.evaluate(() => {
    window.__log.delay = {};
    const L = window.__log, at = new Date(Date.now() - 30 * 60000).toISOString(), first = L.events.find(e => e.table === 'wb_items' && e.council === 'council_exec');
    /* الأحدث أولاً: مجلس آخر في 250 سجلاً، ثم 8 في المجلس التنفيذي، ثم البقية */
    for (let i = 0; i < 300; i++) { const mine = i >= 250 && i < 258; L.events.push({ ...first, id: 80000 - i, op: 'op_big', at, ev: 'archive', name: mine ? `سجل التنفيذي ${i - 249}` : `سجل آخر ${i}`, row: `big_${i}`, item: null, council: mine ? 'council_exec' : 'council_mkt', org: mine ? first.org : 'org_cmo', portfolio: null, place: [mine ? 'منظومة' : 'مكتب إدارة المشاريع', mine ? 'المجلس التنفيذي' : 'مجلس التسويق', null, null], d: { status: ['active', 'archived'] } }); }
  });
  await goto(page, `#admin?tab=log&jp=today&jn=${C1}`);
  const big = line(page, 'سجل التنفيذي 1');
  check((await big.innerText()).includes('8 من 300 سجلاً هنا'), 'العملية الكبيرة: «8 من 300 سجلاً هنا»', short(await big.innerText()));
  await big.click(); await settle(page, 500);
  const names = await page.locator('.lg-op-b b').allInnerTexts();
  check(names.length === 8 && names.every(n => n.startsWith('سجل التنفيذي')), 'وفتحها يعرض ثمانية هذا المجلس وحدها', `${names.length} ${names[0]}`);
  await page.getByText('اعرض العملية كاملة').click(); await settle(page);
  check(await page.locator('.lg-op > li').count() === 300, 'و«اعرض العملية كاملة» يعرضها كلها', await page.locator('.lg-op > li').count());
}

async function legacy(page) {
  await page.evaluate(() => {
    window.__log.fail.summary = { code: 'PGRST202' }; window.__log.fail.lines = { code: 'PGRST202' };
    const a = window.__manzuma.store.adapter, calls = window.__old = [];
    a.listServerAudit = async (q) => { calls.push(q);
      return Array.from({ length: q.p_offset ? 7 : 50 }, (_, i) => ({ id: 500 - q.p_offset - i, at: new Date(Date.now() - (q.p_offset + i) * 36e5).toISOString(), actor: '00000002-1111-4111-8111-111111111111', actor_email: 'salem@manzuma.test',
        table_name: 'wb_items', row_id: 'w_pm', action: 'UPDATE', old_row: { name: 'إدارة المشاريع للقادة', status: 'active', api_key: 'SECRET' }, new_row: { name: 'إدارة المشاريع للقادة', status: 'paused', api_key: 'SECRET2' }, total: 57 })); };
  });
  await goto(page, '#admin?tab=log&jp=30');
  const t = await page.locator('.lg-page').innerText();
  check(t.includes('هذه القائمة من السجل السابق: بعض الجداول فقط') && await lines(page) === 50, 'قبل الترحيل: جملة واحدة والقائمة السابقة', short(t));
  check(!(await page.locator('.lg-segs button, .lg-tree, .lg-fp [data-q], .lg-fp [data-g="ev"], [data-lg="export"], [data-lg="sheet"]').count()) && await page.locator('.lg-fp [data-g="who"]').count() === 1, 'الفترة والشخص وحدهما: لا مقاطع ولا شجرة ولا أفعال ولا بحث ولا تصدير');
  await page.locator(LINE).first().click();
  check((await page.locator('.lg-diff').first().innerText()).includes('موقوف') && !(await page.locator('.lg-page').innerText()).includes('SECRET'), 'الفروق ظاهرة والأسرار محجوبة');
  await page.getByText('حمّل أقدم').click(); await settle(page);
  const q = await page.evaluate(() => window.__old);
  check(await lines(page) === 57 && !(await page.getByText('حمّل أقدم').count()) && q.at(-1).p_offset === 50 && q[0].p_from === '2026-11-27T00:00:00+03:00', 'الصفحة التالية حتى النهاية', JSON.stringify(q.at(-1)));
  await page.locator('.lg-fp [data-g="who"]').click();
  await page.locator(`.fp-pop:not([hidden]) input[value="${PEOPLE.salem.actor}"]`).check();
  await page.locator('.fp-pop:not([hidden]) [data-done]').click(); await settle(page);
  check(await page.evaluate(() => window.__old.at(-1).p_actor) === PEOPLE.salem.actor, 'مرشّح الشخص يصل إلى القاعدة');
  const s = await page.evaluate(() => window.__log.calls.filter(c => c[0] === 'summary').length);
  await goto(page, '#admin?tab=governance'); await goto(page, '#admin?tab=log');
  check(await page.evaluate(() => window.__log.calls.filter(c => c[0] === 'summary').length) === s, 'لا يُعاد سؤال القاعدة في الجلسة');
}

async function lead(page) {
  await page.evaluate(() => localStorage.setItem('wb_nav_mode', 'lead'));
  await page.reload(); await page.waitForSelector('#app-root > *'); await settle(page, 400); await fake(page);
  await goto(page, `#admin?tab=log&jw=${PEOPLE.salem.actor}&jn=${C1}`);
  check(await page.locator('#app-root').getAttribute('data-ro') === 'lead' && await lines(page) > 0, 'الصفحة تُفتح في «القيادة»');
  const hidden = await page.locator('.lg-page button, .lg-page [role="treeitem"], .lg-page input[type="search"]').evaluateAll(xs => xs.filter(x => !x.closest('[hidden]') && !x.closest('.lg-top .lg-where') && !x.getClientRects().length).map(x => x.dataset.lg || x.className));
  check(!hidden.length, 'كل أزرارها ظاهرة', hidden.join('، '));
  check(short(await page.locator('.lg-fp').innerText()).includes('الأشخاص: سالم الأحمد') && !short(await page.locator('.lg-fp').innerText()).includes('كل الأشخاص:'), 'الشريحة تقول «الأشخاص: …»', short(await page.locator('.lg-fp').innerText()));
  await page.locator('.lg-fp [data-g="ev"]').click();
  check(await page.locator('.fp-pop:not([hidden]) [data-done]').isVisible(), 'زر «تم» ظاهر في «القيادة»');
  await page.locator('.fp-pop:not([hidden]) [data-done]').click(); await settle(page);
  await page.locator('.lg-fp .fp-pill').click(); await settle(page);
  check(!(await hash(page)).includes('jw='), 'إزالة شريحة الشخص تعمل');
  await line(page, 'إدارة المشاريع للقادة').click();
  check(await page.locator('.lg-diff').count() === 1, 'والتفصيل يُفتح');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-lg="export"]').click()]);
  check(!!dl, 'والتصدير يعمل ولا يمنعه وضع القراءة');
}

async function phone(page) {
  await goto(page, '#admin?tab=log');
  const btn = page.locator('[data-lg="sheet"]');
  check(/^أين حدث؟ المنصة كلها \(\d+\)/.test(short(await btn.innerText())) && !(await page.locator('.lg-side').isVisible()), 'زر «أين حدث؟» بدل العمود', short(await btn.innerText()));
  await axe(page, '«سجل المنصة» على 390');
  /* فترة جديدة وأعدادها لم تصل: لا أرقام قديمة، والورقة المفتوحة تتحدث */
  await page.evaluate(() => { window.__log.delay = { summary: 900 }; });
  await page.locator('[data-lg="per:30"]').click(); await settle(page, 200);
  check(short(await btn.innerText()).startsWith('أين حدث؟ المنصة كلها ▾'), 'زر المكان بلا عدد قديم أثناء التحميل', short(await btn.innerText()));
  await btn.click(); await settle(page, 100);
  check(!(await page.locator('.lg-sheet .lg-n').count()), 'والورقة كذلك');
  await settle(page, 1000);
  check(Number(await page.locator('.lg-sheet .lg-n').first().innerText()) > 100 && await page.evaluate(() => !!document.activeElement.closest('.lg-sheet')), 'ثم تصل أعدادها والتركيز فيها');
  await page.keyboard.press('Escape'); await page.evaluate(() => { window.__log.delay = {}; });
  await goto(page, '#admin?tab=log&jp=30&ji=w_guide');
  check(short(await btn.innerText()) === 'أين حدث؟ اختر مكاناً ▾', 'سجل عمل واحد: الزر لا يقول «المنصة كلها»', short(await btn.innerText()));
  await page.evaluate((E) => { window.__log.fail = { summary: E }; }, ERR);
  await page.locator('[data-lg="per:quarter"]').click(); await settle(page);
  check(await page.locator('[data-lg="retry-counts"]').filter({ visible: true }).count() === 1 && await lines(page) > 0, 'فشل الأعداد على الجوال: الأسطر والجملة وزرها');
  await page.evaluate(() => { window.__log.fail = {}; });
  await goto(page, '#admin?tab=log');
  await btn.click(); await settle(page, 350);
  const dlg = page.locator('.lg-sheet [role="dialog"]');
  check(await dlg.getAttribute('aria-modal') === 'true' && await page.evaluate(() => !!document.activeElement.closest('.lg-sheet')), 'ورقة الشجرة حوار والتركيز فيها');
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  check(await page.evaluate(() => !!document.activeElement.closest('.lg-sheet')), 'التركيز محبوس داخلها');
  await axe(page, 'ورقة الشجرة على 390');
  await page.keyboard.press('Escape'); await settle(page);
  check(!(await page.locator('.lg-sheet').count()) && await page.evaluate(() => document.activeElement?.dataset.lg) === 'sheet', 'Esc يغلقها ويعيد التركيز إلى زرها');
  await btn.click(); await page.locator('.lg-sheet .lg-name', { hasText: 'المجلس التنفيذي' }).click(); await settle(page);
  check(!(await page.locator('.lg-sheet').count()) && (await btn.innerText()).includes('المجلس التنفيذي') && (await hash(page)).includes(C1), 'الاختيار يغلقها ويكتب المكان في الزر', short(await btn.innerText()));
  await line(page, 'إدارة المشاريع للقادة').click(); await line(page, 'مبادرة الشركاء').click(); await settle(page);
  for (const [v, l] of [['tree', 'الشجرة'], ['time', 'الخط الزمني'], ['who', 'حسب الشخص']]) {
    await page.locator(`[data-lg="view:${v}"]`).click(); await settle(page);
    if (v === 'who') { await page.locator('[data-lg^="who:"]').first().click(); await settle(page); }
    const ov = await overflow(page), wide = await page.locator('.lg-page *').evaluateAll(xs => xs.filter(x => !x.closest('.sr-only, .fp-pop[hidden]') && x.getClientRects().length && (x.getBoundingClientRect().left < -1 || x.getBoundingClientRect().right > innerWidth + 1)).length);
    check(ov <= 0 && !wide, `${l}: بلا تمرير أفقي ولا فيض`, `${ov}px / ${wide}`);
  }
  const small = await page.locator('.lg-page button, .lg-page .lg-end a').evaluateAll(xs => xs.filter(x => x.getClientRects().length && x.getBoundingClientRect().height < 43.5).map(x => `${x.dataset.lg || x.className}:${Math.round(x.getBoundingClientRect().height)}`));
  check(!small.length, 'أهداف اللمس 44 بكسل فأكثر', small.slice(0, 6).join('، '));
  const tiny = await page.locator('.lg-page *').evaluateAll(xs => [...new Set(xs.filter(x => x.getClientRects().length && [...x.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(x).fontSize) < 13 && !x.closest('.sr-only, .fp-caret')).map(x => x.className || x.tagName))]);
  check(!tiny.length, 'لا نص أصغر من 13 بكسل', tiny.join('، '));
}
async function axeDesktop(page) {
  await goto(page, `#admin?tab=log&jn=${C1}`);
  await line(page, 'إدارة المشاريع للقادة').click(); await line(page, 'مبادرة الشركاء').click(); await settle(page);
  await axe(page, 'الشجرة وتفصيلها على 1280');
  await goto(page, '#admin?tab=log&jv=who&je=signin,perm&jp=custom&jf=2026-12-01&jt=2026-12-26'); await page.locator('[data-lg^="who:"]').first().click(); await settle(page);
  await axe(page, 'حسب الشخص بالفلاتر على 1280');
}
async function localMode(page) {
  await page.locator('[data-gov-log]').click(); await settle(page, 400);
  const t = await page.locator('.lg-content').innerText();
  check(t.includes('السجل الموثوق يعمل مع الخادم فقط. هذه ملخصات سجّلها التطبيق على هذا الجهاز.') && t.includes('إضافة مشروع «دليل الحوكمة»') && await page.locator('.lg-local li').count() === 2, 'الوضع المحلي: ملخصات هذا الجهاز', short(t));
  await page.evaluate(() => { window.__manzuma.store.state.audit_log = []; }); await redraw(page);
  check((await page.locator('.lg-content').innerText()).includes('لا ملخصات بعد.'), 'وفارغه جملة');
}

/* ─── التشغيل ─── */
const WIDE = { width: 1280, height: 900 }, NARROW = { width: 390, height: 844 };
const RUN = [[openAndViews, WIDE], [expansion, WIDE], [pagingAndExport, WIDE], [treeAndPeople, WIDE], [freshness, WIDE], [searching, WIDE], [states, WIDE], [countsFail, WIDE], [dates, WIDE], [slowAndBig, WIDE], [legacy, WIDE], [lead, WIDE], [axeDesktop, WIDE], [localMode, WIDE, false], [phone, NARROW], [localMode, NARROW, false]];
const only = process.env.E2E_ONLY;
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const [step, vp, withFake = true] of RUN) {
    if (only && step.name !== only) continue;
    TAG = `[${vp.width}px] ${step.name}`;
    console.log(TAG);
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', acceptDownloads: true, hasTouch: vp.width < 500 });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (sessionStorage.getItem('e2e_seeded')) return;
      localStorage.clear();
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
      localStorage.setItem('wb_nav_mode', 'ops');
      sessionStorage.setItem('e2e_seeded', '1');
    }, FIXTURE);
    const page = await ctx.newPage(), errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|ERR_INTERNET|net::/.test(m.text())) errs.push(m.text()); });
    await page.clock.install({ time: new Date(NOW) });
    await page.goto(`${base}/index.html#admin?tab=governance`);
    try {
      await page.waitForSelector('[data-gov-log]', { timeout: 15000 });
      if (withFake) await fake(page);
      await step(page, ctx);
    } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`استثناء: ${short(e.message, 300)}`); }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص سجل المنصة (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص سجل المنصة سليم.');
