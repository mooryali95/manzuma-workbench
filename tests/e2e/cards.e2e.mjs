/**
 * tests/e2e/cards.e2e.mjs  (v6_118 · خطة 2027، المرحلة 1): «البطاقات» (#roadmap?pv=cards)
 *  (a) الصفحة: الكتل بالمسؤول، «حدّث/لم يُحدِّث»، بانتظار تأكيدك، العوائق، وسطر «آخر تحديث» في المحفظة.
 *  (b) البوابة: حكم واحد في البطاقة والمحفظة والمجلس والخطة والعمل و«القيادة»، بعد الإعادة والتأكيد و«تراجع».
 *  (c) الأعضاء: جديد، ونعم هو، والكل، ورقم المقعد، و«ثبّت»؛ هم مقاعد المجلس نفسها في صفحته وفي ملف الشخص؛ ورموز الرفض.
 *  (d) الأيام المقترحة: يوم داخل الشهر يُثبَّت في الخطة واللوحة، وخارجه لا يتحرك شيء، والإعادة، و«تراجع» يعيد الموعد.
 *  (e) القائمة والنص، والرد على العائق، و«حدّث نيابة عنه» بكل الأنواع، ونوع غير معروف.
 *  (f) الروابط للمالك وحده، و«القيادة» والقارئ بلا أزرار ولا أسماء، ودون اتصال، وقبل الترحيل.
 *  (h) «رابط لشخص»: موجود أو جديد، يحدّثها أو يساعد فيها، والمشابه يُسأل عنه، والحافظة إن رُفضت؛ وتغيير من يحدّث بطاقة و«تراجع» وإيقاف رابط بلا بطاقات.
 *  (2) اختيار شخص والقائمة ظاهرة، و«من يحدّثها» بالإزالة في خطوتين، و«بطاقات {الاسم}»، و«انتهى العائق».
 *  (i) «بطاقاته» في ملف الفرد، والشخص المضاف يظهر في «الموارد» داخل كيانه، والمطلوبات ليست مهاماً.
 *  (1) البطاقات تتحدث وحدها بلا حدث وبلا تحميل كامل، و(2) بخادم وبث مزيفين: شارة الاتصال، والحدث لا يسرق المؤشر.
 *  (A) v6_119: الجهة والمعتذر ومقعد من اعتذر بعد التأكيد، واليوم المقترح، والوقت والمكان والوثائق والقرار و«تأكيد» و«أعده بسبب» و«تراجع»، و«حدّث نيابة عنه» بها، على 1280 و390.
 *  (C) ما مُسح لا يعود بالكتابة، وما أُعيد إلى غيره باسمه.
 *  (B) قاعدة v6_118 وحدها: لا شيء من ذلك، والإعادة بالدالة السابقة.
 *  (D) «حدّث نيابة عنه» وجواب أحدث يصل: سطره ووقفة واحدة عند الحفظ، ورد ضاع لا يكرر التحديث، والجواب القديم للقرار باقٍ، وv6_119 يُطبَّق والصفحة مفتوحة.
 *  (E) الرسائل باسم البطاقة واثنتان على الأكثر، والقرار بجوابه، وبطاقة بمجلسين، والقارئ، ومن كتبه المكتب نيابة عنه، والمؤشر بعد الإعادة بسبب.
 *   node tests/e2e/cards.e2e.mjs      (يحتاج playwright)
 */
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';

const ROOT = normalize(join(import.meta.dirname, '..', '..'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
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

const NOW = '2027-01-11T08:00:00.000Z', AT = '2027-01-09T09:00:00.000Z', TODAY = '2027-01-11';
const W = (id, name, card_type, extra = {}) => ({ id, name, entity_type: 'مشروع', portfolio_override_id: 'pf1', portfolio_id: 'pf1', council_id: 'co1', is_active: true, status: 'active', card_type, updated_at: AT, ...extra });
const G = (id, item, name, s, e, sort, extra = {}) => ({ id, item_id: item, name_ar: name, start_date: s, end_date: e, status: 'not_started', progress: 0, sort_order: sort, ...extra });
const R = (id, item, kind, title, gate, extra = {}) => ({ id, item_id: item, kind, title, phase_id: gate, needed: null, council_id: null, closed_at: null, sort_order: 0, created_at: AT, ...extra });
const E = (id, req, item, state, extra = {}) => ({ id, req_id: req, item_id: item, person_id: 'p1', channel: 'link', state, created_at: AT, updated_at: AT, ...extra });
const U = (id, item, person, extra = {}) => ({ id, item_id: item, person_id: person, channel: 'link', at: AT, nothing: false, done: null, next: null, no_blocker: false, blocker: null, blocker_with: null, recs: [], gate_id: null, gate_state: null, ...extra });
const P = (id, name_ar) => ({ id, name_ar, affiliation: 'external', created_at: AT, updated_at: AT });
const FIXTURE = {
  councils: [{ id: 'co1', name_ar: 'مجلس المثال', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', brand_id: 'b1', seat_count: 6 }],
  portfolios: [{ id: 'pf1', key: 'a', name_ar: 'محفظة المثال', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: 'co1' }],
  brands: [{ id: 'b1', name: 'براند المثال' }],
  concepts: [], products: [], decisions: [], entities: [], formations: [], formation_members: [], formation_entities: [],
  individuals: [P('p1', 'د. سالم المثال'), P('p2', 'هند النموذج'), P('p3', 'ماجد التجربة'), P('p4', 'نورة الاختبار')],
  council_seats: [{ id: 's3', council_id: 'co1', seat_no: 3, title: 'أمين', individual_id: 'p3', status: 'invited', status_at: AT, updated_at: AT }],
  projects: [W('w1', 'عمل البراند', 'brand', { brand_id: 'b1', sort_order: 1, orbit_decision: 'اعتماد مكان الانعقاد' }), W('w2', 'مشروع الجهات', 'project', { sort_order: 2 }), W('w3', 'مشروع الوثائق', 'project', { sort_order: 3 }), W('w5', 'عمل عادي', null, { sort_order: 5 })],
  initiatives: [W('w4', 'مبادرة بلا مسؤول', 'initiative', { entity_type: 'مبادرة', sort_order: 4 })],
  project_phases: [
    G('g1', 'w1', 'تجهيز', '2027-01-01', '2027-01-10', 1, { reported_on: '2027-01-09' }), G('g2', 'w1', 'انعقاد التأسيسي', '2027-02-01', '2027-02-28', 2), G('g3', 'w1', 'إطلاق', '2027-03-01', '2027-03-31', 3),
    G('h1', 'w2', 'حصر الجهات', '2027-01-01', '2027-01-31', 1), G('k1', 'w3', 'الوثائق', '2027-01-01', '2027-01-31', 1), G('m1', 'w4', 'البداية', '2027-01-01', '2027-01-31', 1)],
  card_people: [{ id: 'cp1', item_id: 'w1', individual_id: 'p1', role: 'main' }, { id: 'cp2', item_id: 'w1', individual_id: 'p2', role: 'contributor' }, { id: 'cp3', item_id: 'w2', individual_id: 'p1', role: 'main' }, { id: 'cp4', item_id: 'w3', individual_id: 'p2', role: 'main' }],
  card_reqs: [R('r1', 'w1', 'members', 'أعضاء المجلس التأسيسي', 'g1', { council_id: 'co1', sort_order: 1 }), R('r2', 'w1', 'dates', 'موعد انعقاد التأسيسي', 'g2', { sort_order: 2 }),
    R('r3', 'w2', 'list', 'قائمة الجهات', 'h1', { sort_order: 1 }), R('r4', 'w2', 'text', 'رابط الملف', 'h1', { sort_order: 2 }),
    R('r5', 'w3', 'date', 'يوم تسليم الوثائق', 'k1', { sort_order: 1 }), R('r6', 'w3', 'tick', 'الوثيقة موقعة', 'k1', { sort_order: 2 }), R('r7', 'w3', 'future_kind', 'نوع لم يُبنَ', 'k1', { sort_order: 3 }), R('r8', 'w4', 'members', 'فريق المبادرة', 'm1')],
  card_entries: [
    E('e1', 'r1', 'w1', 'proposed', { name: 'سعد الجديد', title: 'رئيس', stage: 'agreed' }), E('e2', 'r1', 'w1', 'proposed', { name: 'نوره الاختبار', title: 'عضو', stage: 'named' }), E('e3', 'r1', 'w1', 'proposed', { name: 'فهد الآخر', title: 'نائب', stage: 'approached' }),
    E('d1', 'r2', 'w1', 'proposed', { value_on: '2027-02-10', value_text: 'بعد العصر' }), E('d2', 'r2', 'w1', 'proposed', { value_on: '2027-02-17' }), E('d3', 'r2', 'w1', 'proposed', { value_on: '2027-03-03' }),
    E('l1', 'r3', 'w2', 'recorded', { name: 'جهة أولى', value_text: 'ينتظر الرد' }), E('l2', 'r3', 'w2', 'recorded', { name: 'جهة ثانية' }), E('t1', 'r4', 'w2', 'recorded', { value_text: 'https://example.com/file' })],
  card_updates: [
    U('u1', 'w1', 'p1', { done: 'اجتمعنا مع الراعي', next: 'تحديد المكان', blocker: 'لا مالك للبراند', blocker_with: 'office', gate_id: 'g1', gate_name: 'تجهيز', gate_on: '2027-01-08', gate_since: '2027-01-09', gate_state: 'pending', evidence: 'محضر موقع', recs: [{ req: 'r1', kind: 'members', title: 'أعضاء المجلس التأسيسي', n: 3 }] }),
    U('u2', 'w2', 'p1', { nothing: true })],
  card_links: []
};

const failures = []; let TAG = '', checks = 0;
const check = (cond, msg, detail = '') => { checks++; if (cond) console.log(`  ✓ ${msg}`); else { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}${detail ? ` — ${detail}` : ''}`); } return !!cond; };
const SHOTS = process.env.E2E_SHOTS || '';
const J = (x) => JSON.stringify(x);
const PV = '#roadmap?pv=cards';
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const go = async (page, h) => { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(600); };
const card = (page, id) => page.locator(`[data-card="${id}"]`);
const req = (page, id) => page.locator(`[data-req="${id}"]`);
const undo = async (page) => { await page.locator('.toast-undo .tu-btn:not([data-tu-close])').last().click(); await page.waitForTimeout(700); };
const text = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const reason = async (page, t) => { await page.locator('#modal-reason').fill(t); await page.locator('#modal-confirm').click(); await page.waitForTimeout(700); };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true }); };

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors = [];
async function open({ w = 1280, touch = false, access = null, flags = {}, mode = 'ops', hash = PV, data = FIXTURE } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: Number(process.env.E2E_SCALE) || 1, isMobile: touch, hasTouch: touch, serviceWorkers: 'block', locale: 'ar-SA', permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([d, a, f]) => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    localStorage.setItem('manzuma_wb_v4', d); if (a) localStorage.setItem('mw-local-access', a);
    for (const [k, v] of Object.entries(f)) localStorage.setItem(k, v);
  }, [J(data), access && J(access), flags]);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${TAG} ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`${TAG} ${m.text()}`); });
  await page.goto(`${base}/index.html${hash}`);
  await page.waitForFunction(() => window.__manzuma?.store?.full, null, { timeout: 15000 });
  if (mode === 'ops' || mode === 'lead') { await page.evaluate(m => import('/js/components/hub-tabs.js').then(x => x.setNavMode(m)), mode); }
  await go(page, '#councils'); await go(page, hash);
  return { page, ctx };
}
/* خطوة باسم مكرر تُسقط سابقتها بصمت، فتُرفض */
const steps = new Proxy({}, { set(o, k, f) { if (k in o) throw new Error(`خطوة مكررة: ${k}`); o[k] = f; return true; } });
const only = process.argv[2] || '';
steps.a = async () => {
  const { page, ctx } = await open();
  const side = await text(page.locator('.plc-side'));
  check(side.includes('الثلاثاء 12 يناير') && /حدّث د\. سالم المثال لم يُحدِّث هند النموذج/.test(side), 'الاجتماع، ومن حدّث ومن لم يُحدِّث', side.slice(0, 200));
  check(side.includes('إغلاق «تجهيز» في براند المثال') && side.includes('3 أسماء في') && side.includes('3 أيام مقترحة في'), 'بانتظار تأكيدك: بوابة وأسماء وأيام');
  check(side.includes('لا مالك للبراند') && side.includes('اعتماد مكان الانعقاد'), 'العوائق وقرارات الاجتماع');
  check(await page.locator('.plc-block').count() === 3 && await page.locator('[data-orphans] [data-card="w4"]').count() === 1, 'كتلة لكل مسؤول، ثم «بلا مسؤول»');
  check(await page.locator('[data-card="w5"]').count() === 0, 'العمل العادي ليس بطاقة');
  await page.locator('[data-go="w3"]').click(); await page.waitForTimeout(500);
  check(await page.evaluate(() => document.activeElement?.dataset.card) === 'w3', 'الضغط على الاسم ينقل إلى بطاقته');
  await go(page, PV + '&pf=other'); check((await text(page.locator('[data-plc-outside]'))).includes('4 بطاقات خارج هذا النطاق'), 'خارج النطاق يُقال بعدده');
  await go(page, '#portfolio?pf=pf1');
  const u = await text(page.locator('[data-upd="w1"]'));
  check(u.includes('آخر تحديث:') && u.includes('اجتمعنا مع الراعي') && u.includes('عائق عند المكتب') && !u.includes('لا مالك'), 'سطر «آخر تحديث» في المحفظة', u);
  check((await text(page.locator('[data-upd="w3"]'))) === 'لم يصل تحديث بعد' && await page.locator('[data-upd="w5"]').count() === 0, 'بلا تحديث يُقال، والعمل العادي بلا سطر');
  await ctx.close();
};
/* الحكم نفسه كما تقوله كل صفحة */
async function verdict(page) {
  const o = {};
  await go(page, '#portfolio?pf=pf1'); o.portfolio = await page.locator('a.ph-row[href="#item?id=w1"]').evaluate(e => e.classList.contains('h-late'));
  await go(page, '#council?id=co1'); o.council = await page.evaluate(() => [...document.querySelectorAll('[data-h="late"],.h-late')].some(e => e.closest('li,article,tr,section')?.textContent.includes('عمل البراند')));
  await go(page, '#roadmap?pv=gantt'); o.plan = Number(await page.locator('.rm-chip.f-late b').innerText()) > 0;
  await go(page, '#roadmap?pv=board&year=2027'); o.board = (await page.locator('.cb-bar[data-id="g1"]').getAttribute('aria-label')).includes('100%');
  await page.evaluate(() => import('/js/components/hub-tabs.js').then(x => x.setNavMode('lead')));
  await go(page, '#roadmap?pv=year&year=2027'); o.lead = Number(await page.locator('[data-lead-summary]').getAttribute('data-one-late')) > 0;
  await page.evaluate(() => import('/js/components/hub-tabs.js').then(x => x.setNavMode('ops')));
  await go(page, PV); const s = await LS(page), g = s.project_phases.find(x => x.id === 'g1');
  return { ...o, status: g.status, done_on: g.done_on ?? null, reported_on: g.reported_on ?? null };
}
const late = (v, want) => ['portfolio', 'council', 'plan', 'lead'].every(k => v[k] === want);
steps.b = async () => {
  const { page, ctx } = await open();
  let v = await verdict(page);
  check(late(v, false) && !v.board, 'أُبلغ في موعده ومضى الموعد: لا «متأخر» في أي صفحة وهو ينتظر المكتب', J(v));
  await card(page, 'w1').locator('[data-a="gate-back"]').click(); await reason(page, 'المحضر ناقص');
  check(await card(page, 'w1').locator('[data-gate-state="late"]').count() === 1, 'أُعيدت: البطاقة «متأخر»');
  v = await verdict(page); check(late(v, true) && v.reported_on === null, 'أُعيدت: «متأخر» في المحفظة والمجلس والخطة و«القيادة» معاً', J(v));
  check((await LS(page)).card_updates.find(u => u.id === 'u1').gate_reason === 'المحضر ناقص', 'سبب الإعادة محفوظ لصاحب البطاقة');
  await ctx.close();
  const b = await open(), p = b.page;
  await card(p, 'w1').locator('[data-a="gate-back"]').click(); await reason(p, 'سبب'); await undo(p);
  check(await card(p, 'w1').locator('[data-a="gate"]').count() === 1, '«تراجع» عن الإعادة يعيدها بانتظار التأكيد');
  await card(p, 'w1').locator('[data-a="gate"]').click(); await p.waitForTimeout(800);
  check(await card(p, 'w1').locator('[data-a="gate"]').count() === 0, 'أُكدت البوابة');
  v = await verdict(p); check(late(v, false) && v.board && v.status === 'completed' && v.done_on === '2027-01-08' && v.reported_on === null, 'تأكيد واحد: مغلقة بيوم البلاغ في كل صفحة', J(v));
  const s = await LS(p); check((s.snaps || []).filter(x => x.trigger_ref?.event === 'phase_gate').length === 1, 'لقطة «بوابة مرحلة» واحدة');
  await b.ctx.close();
  const c = await open(); await card(c.page, 'w1').locator('[data-a="gate"]').click(); await c.page.waitForTimeout(600); await undo(c.page);
  v = await verdict(c.page); check(late(v, false) && !v.board && v.status === 'not_started' && v.reported_on === '2027-01-09' && v.done_on === null, '«تراجع» عن التأكيد يعيد الحالة والبلاغ', J(v));
  await c.ctx.close();
};
/* حقل الشخص: يبحث ويختار. id فارغ: يزيل المختار */
const choose = async (page, name, q, id) => { const again = page.locator(`.modal [data-w="${name}"] [data-k="${name === 'main' ? 'change' : 'add'}"]`); if (await again.count()) await again.click(); await page.locator(`#plk-q-${name}`).fill(q); await page.locator(`.modal [data-k="pick"][data-id="${id}"]`).click(); };
steps.c = async () => {
  const { page, ctx } = await open(), r = req(page, 'r1'), row = (id) => page.locator(`[data-entry="${id}"]`);
  check((await text(r)).includes('1 من 6 مقاعد · بانتظار تأكيدك 3 · مثبت 0'), 'العدد من مقاعد المجلس');
  check((await text(row('e2'))).includes('هل هو «نورة الاختبار') && await row('e2').locator('[data-a="mem"]').count() === 2, 'اسم مشابه: سؤال لا ربط تلقائي');
  await row('e2').locator('[data-person="p4"]').click(); await page.waitForTimeout(800);
  let s = await LS(page), e = s.card_entries.find(x => x.id === 'e2');
  check(e.state === 'confirmed' && e.individual_id === 'p4' && e.name === null && s.individuals.length === 4, '«نعم، هو» يربط بلا شخص جديد، والاسم يزول من السطر');
  await undo(page); s = await LS(page);
  check(s.card_entries.find(x => x.id === 'e2').name === 'نوره الاختبار' && !s.council_seats.some(x => x.individual_id === 'p4' && x.status !== 'vacant'), '«تراجع» يعيد الاسم ويفرّغ المقعد');
  check((await text(r.locator('[data-a="mem-all"]'))) === 'أكّد الكل (2)' && (await text(r)).includes('وبقي واحد يحتاج اختيارك'), '«أكّد الكل» لما لا سؤال فيه وحده');
  await page.locator('[data-seat="e1"]').selectOption('5');
  await r.locator('[data-a="mem-all"]').click(); await page.waitForTimeout(900); s = await LS(page);
  const seat = (n) => s.council_seats.find(x => Number(x.seat_no) === n && x.status !== 'vacant'), who = (n) => s.individuals.find(i => i.id === seat(n)?.individual_id)?.name_ar;
  check(who(5) === 'سعد الجديد' && who(1) === 'فهد الآخر' && seat(3).individual_id === 'p3' && s.councils[0].seat_count === 6, 'المقعد المختار، ثم أول شاغر، ولا يُمس مقعد غيرهم');
  check(seat(5).status !== 'confirmed' && seat(1).status !== 'confirmed', '«أكّد» لا يثبّت');
  check((await text(r)).includes('3 من 6 مقاعد'), 'العدد زاد وحده');
  await r.locator('[data-a="ahead"][data-to="confirmed"]').click(); await page.waitForTimeout(900);
  check((await text(r)).includes('مثبت 1'), '«قال: وافق» ثم «ثبّت»', await text(r));
  await shot(page, 'members-after-1280');
  await go(page, '#council?id=co1&sec=seats'); const cp = await page.locator('body').innerText();
  check(cp.includes('سعد الجديد') && cp.includes('فهد الآخر'), 'صفحة المجلس تعرض الأعضاء المؤكدين أنفسهم');
  await shot(page, 'council-after-1280');
  const id = seat(5).individual_id; await go(page, `#resources?rt=ind&rid=${id}`); const pr = await page.locator('body').innerText();
  check(pr.includes('سعد الجديد') && pr.includes('مجلس المثال'), 'وملف الشخص يعرض مقعده');
  await shot(page, 'person-after-1280');
  await page.evaluate(async () => { const st = window.__manzuma.store, x = st.full.council_seats.find(y => Number(y.seat_no) === 1); await st.actUpdate('council_seats', x.id, { status: 'vacant', individual_id: null }); });
  await go(page, PV); check(!(await text(r)).includes('فهد الآخر') && (await text(r)).includes('2 من 6 مقاعد'), 'فُرّغ مقعده في المجلس: يختفي من البطاقة ويقل العدد');
  /* رموز الخادم */
  const stub = (code, more = {}) => page.evaluate(([c, m]) => { const a = window.__manzuma.store.adapter; window.__cc ||= a.cardCall; a.cardCall = async function (fn, x) { if (fn !== 'members') return window.__cc.call(a, fn, x); return c === 'no_council' ? { ok: false, code: c, error: 'اختر المجلس أولاً، ثم أكّد الأعضاء.' } : { ok: true, rows: x.p_rows.map(r => ({ entry: r.entry, ok: false, code: c, ...m })), undo: null }; }; }, [code, more]);
  for (const [code, more, say] of [['full', { seats: 6 }, 'المقاعد الستة ممتلئة'], ['choose_seat', { free: [{ no: 4, title: 'مستشار' }] }, 'اختر المقعد'], ['taken', { free: [{ no: 4 }] }, 'هذا المقعد مشغول الآن'], ['gone', {}, 'تغيّرت بيانات هذا العضو'], ['same_name', {}, 'هل هو نفسه؟']]) {
    await stub(code, more); await row('e2').locator('[data-a="mem"]').first().click(); await page.waitForTimeout(500);
    check((await text(row('e2'))).includes(say), `${code}: ${say}`, await text(row('e2')));
    if (code === 'choose_seat') check((await row('e2').locator('select').textContent()).includes('4'), 'المقاعد الشاغرة الآن للاختيار');
  }
  await stub('no_council'); await row('e2').locator('[data-a="mem"]').first().click(); await page.waitForTimeout(500);
  check((await page.locator('body').innerText()).includes('اختر المجلس أولاً'), 'no_council: اختر المجلس أولاً');
  await page.locator('[data-council="r8"]').selectOption('co1'); await page.waitForTimeout(600);
  check((await LS(page)).card_reqs.find(x => x.id === 'r8').council_id === 'co1', 'اختيار المجلس للمطلوب'); await undo(page);
  check((await LS(page)).card_reqs.find(x => x.id === 'r8').council_id === null, 'و«تراجع»');
  await ctx.close();
};
steps.d = async () => {
  const { page, ctx } = await open(), r = req(page, 'r2'), phase = async (p) => { const g = (await LS(p)).project_phases.find(x => x.id === 'g2'); return `${g.start_date}|${g.end_date}`; };
  check(await r.locator('[data-a="day"]').count() === 3 && (await text(r)).includes('خارج شهر الخطة'), 'ثلاثة أيام، والخارج عن الشهر معلّم');
  await r.locator('[data-e="d1"]').click(); await page.waitForTimeout(800);
  check(await phase(page) === '2027-02-01|2027-02-10', 'نقرة واحدة تثبّت اليوم على البوابة', await phase(page));
  check((await text(r)).includes('الموعد الأربعاء 10 فبراير') && (await text(card(page, 'w1').locator('.plc-gate'))).includes('10 فبراير'), 'اليوم نفسه في المطلوب وفي بوابة البطاقة', await text(card(page, 'w1').locator('.plc-gate')));
  const st = (await LS(page)).card_entries.filter(e => e.req_id === 'r2').map(e => e.state).join(); check(st === 'confirmed,unchosen,unchosen', 'المختار مؤكد والباقي «لم يُختر»', st);
  await shot(page, 'dates-after-1280');
  await go(page, '#portfolio?pf=pf1'); check(!(await page.locator('a.ph-row[href="#item?id=w1"]').getAttribute('class')).includes('h-late'), 'المحفظة: لا تأخر من التثبيت');
  await go(page, '#roadmap?pv=board&year=2027'); check((await page.locator('.cb-bar[data-id="g2"]').getAttribute('aria-label')).includes('10 فبراير 2027'), 'لوحة المجلس تعرض اليوم المختار');
  await go(page, '#item?id=w1&tab=plan'); check((await page.locator('body').innerText()).includes('10 فبراير'), 'صفحة العمل (الخطة) تعرض اليوم المختار');
  const sums = await page.evaluate(async () => { const B = await import('/js/baseline-model.js'), M = await import('/js/metrics.js'), g = window.__manzuma.store.full.project_phases.find(x => x.id === 'g2'), base = [{ entity: 'phase', row_id: 'g2', data: { ...g, end_date: '2027-02-28' } }];
    return { slip: B.scheduleVariance(base, [{ entity: 'phase', row_id: 'g2', data: g }]), before: M.latePhase(g, '2027-02-10'), after: M.latePhase(g, '2027-02-11') }; });
  check(!sums.before && sums.after && J(sums.slip).includes('-18') && !/:[1-9]\d*[,}]/.test(J(sums.slip)), 'التأخر من اليوم التالي، ولا انزياح تأخر عن خط الأساس', J(sums));
  await ctx.close();
  const b = await open(), p = b.page, q = req(p, 'r2');
  await q.locator('[data-e="d1"]').click(); await p.waitForTimeout(700); await undo(p);
  check(await phase(p) === '2027-02-01|2027-02-28' && await q.locator('[data-a="day"]').count() === 3, '«تراجع» يعيد الموعد السابق والأيام الثلاثة', await phase(p));
  await q.locator('[data-e="d3"]').click(); await p.waitForTimeout(700);
  check(await phase(p) === '2027-02-01|2027-02-28' && (await text(q)).includes('خارج شهر الخطة') && (await text(q)).includes('موعد البوابة في الخطة: فبراير'), 'خارج الشهر: يُسجَّل الاختيار ولا يتحرك شيء', await text(q));
  await undo(p); await q.locator('[data-a="days-back"]').click(); await reason(p, 'القاعة محجوزة');
  check((await text(q)).includes('أعاده المكتب: القاعة محجوزة'), 'الإعادة بسبب للأيام كلها'); await undo(p);
  check(await q.locator('[data-a="day"]').count() === 3, 'و«تراجع» عن الإعادة');
  await p.evaluate(() => { const a = window.__manzuma.store.adapter, was = a.cardCall; a.cardCall = function (fn, x) { if (fn === 'dates') x = { ...x, p_seen: x.p_seen.map((o, i) => (i ? o : { ...o, on: '2027-02-11' })) }; return was.call(a, fn, x); }; });
  await q.locator('[data-e="d2"]').click(); await p.waitForTimeout(700);
  check((await p.locator('body').innerText()).includes('تغيّرت الأيام المقترحة') && await phase(p) === '2027-02-01|2027-02-28', 'ما رآه المكتب غير ما في القاعدة: لا يُختار شيء');
  await b.ctx.close();
};
steps.e = async () => {
  const { page, ctx } = await open();
  await req(page, 'r3').locator('[data-e="l2"]').click(); await reason(page, 'ليست من الجهات');
  const s = await LS(page); check(s.card_entries.find(e => e.id === 'l2').state === 'returned' && s.entities.length === 0 && s.individuals.length === 4, 'إعادة اسم من القائمة، ولا جهة ولا مورد جديد'); await undo(page);
  await card(page, 'w1').locator('[data-a="reply"]').click(); await reason(page, 'سمّينا المالك'); check((await text(card(page, 'w1'))).includes('رد المكتب: سمّينا المالك'), 'الرد على العائق');
  /* القائمة: إضافة واكتمال */
  await card(page, 'w2').locator('[data-a="form"]').click(); const f2 = page.locator('[data-form="w2"]');
  await f2.locator('[data-a="f-add"][data-r="r3"]').click(); await page.keyboard.type('جهة ثالثة'); await f2.locator('[data-close="r3"]').check(); await f2.locator('[type=submit]').click(); await page.waitForTimeout(800);
  check((await text(req(page, 'r3'))).includes('اكتملت القائمة: 3'), '«حدّث نيابة عنه»: القائمة واكتمالها', await text(card(page, 'w2')));
  /* يوم ونص وعلامة ونوع غير معروف، والبوابة والعائق */
  await card(page, 'w3').locator('[data-a="form"]').click(); const f = page.locator('[data-form="w3"]');
  check(await f.locator('textarea[data-r="r7"]').count() === 1, 'النوع غير المعروف حقل نص، ولا تنكسر الصفحة');
  check((await text(f)).includes('مأخوذ من الخطة'), '«القادم» من الخطة');
  await f.locator('[data-d="done"]').fill('اتصل بي 0551234567'); await f.locator('[type=submit]').click(); await page.waitForTimeout(400);
  check((await text(f)).includes('لا تكتب رقم جوال') && await f.locator('[data-d="done"]').inputValue() === 'اتصل بي 0551234567', 'الجوال مرفوض، وما كُتب باقٍ');
  await f.locator('[data-d="done"]').fill('سلّمنا الوثائق'); await f.locator('[data-r="r5"][data-f="on"]').fill('2027-01-07'); await f.locator('[data-r="r6"]').check(); await f.locator('textarea[data-r="r7"]').fill('قيمة');
  await f.locator('[value="yes"]').check(); await page.waitForTimeout(200); await f.locator('[data-d="blocker"]').fill('ننتظر التوقيع'); await f.locator('[data-d="from"]').fill('إدارة الجهة'); await f.locator('[data-d="gate"]').check(); await page.waitForTimeout(200);
  check(await f.locator('[data-d="done"]').inputValue() === 'سلّمنا الوثائق', 'فتح حقل لا يمحو ما كُتب'); await shot(page, 'form-filled-1280');
  await f.locator('[type=submit]').click(); await page.waitForTimeout(900); const t3 = await text(card(page, 'w3'));
  check(t3.includes('المكتب · سلّمنا الوثائق') && t3.includes('7 يناير') && t3.includes('عائق من إدارة الجهة: ننتظر التوقيع') && t3.includes('أكّد «الوثائق»') && t3.includes('قيمة'), 'التحديث كله على البطاقة بمصدره «المكتب»', t3);
  check((await text(page.locator('.plc-side'))).includes('الكل حدّث'), 'التحديث نيابة عنه يُحسب تحديثاً');
  /* الأيام والأعضاء */
  await card(page, 'w1').locator('[data-a="form"]').click(); const f1 = page.locator('[data-form="w1"]');
  await f1.locator('[data-a="f-del"][data-e="d3"]').click(); await f1.locator('[data-e="d2"][data-f="on"]').fill('2027-02-10'); await f1.locator('[type=submit]').click(); await page.waitForTimeout(400);
  check((await text(f1)).includes('اليوم نفسه مكتوب مرتين'), 'يومان متطابقان: يُنبَّه قبل الحفظ'); await f1.locator('[data-e="d2"][data-f="on"]').fill('2027-02-20');
  await f1.locator('[data-a="f-add"][data-r="r1"]').click(); await page.keyboard.type('عضو رابع'); await f1.locator('[type=submit]').click(); await page.waitForTimeout(900);
  check((await text(req(page, 'r2'))).includes('20 فبراير') && !(await text(req(page, 'r2'))).includes('3 مارس') && (await text(req(page, 'r1'))).includes('عضو رابع'), 'تعديل الأيام وإضافة عضو');
  await card(page, 'w4').locator('[data-a="people"]').click(); await choose(page, 'main', 'نورة', 'p4'); await page.locator('#modal-confirm').click(); await page.waitForTimeout(800);
  check(await page.locator('[data-person="p4"] [data-card="w4"]').count() === 1, '«اختر من يحدّث» ينقلها إلى كتلته'); await undo(page); check(await page.locator('[data-orphans] [data-card="w4"]').count() === 1, 'و«تراجع» عن الاختيار', J((await LS(page)).card_people.slice(-2)) + (await text(page.locator('.plc-side'))).slice(0,150) + (await page.locator('[class*=toast]').allInnerTexts()).join(' | ').slice(0, 300));
  await ctx.close();
};
steps.f = async () => {
  const a = await open(), p = a.page, b = p.locator('[data-person="p1"] > header');
  await b.locator('[data-a="link-new"]').click(); check(await p.locator('.modal [data-name="until"]').inputValue() === '2027-03-31' && !(await text(p.locator('.modal'))).includes('الرابط القديم سيتوقف'), 'أول رابط: ينتهي آخر الربع، ولا قديم يتوقف');
  await p.locator('#modal-confirm').click(); await p.waitForTimeout(700); check((await text(b)).includes('يعمل حتى 31 مارس · لم يُفتح بعد'), 'حال الرابط', await text(b));
  await b.locator('[data-a="copy"]').click(); await p.waitForTimeout(500); const clip = await p.evaluate(() => navigator.clipboard.readText()), token = (await LS(p)).card_links[0].token;
  check(clip.startsWith('السلام عليكم د. سالم، اجتماع الأسبوع الثلاثاء 12 يناير') && clip.includes('/card#' + token) && clip.includes('الرابط لك وحدك'), 'الرسالة كما اتُّفق', clip.replace(token, '…'));
  check(!(await p.content()).includes(token) && !await p.evaluate(t => JSON.stringify(window.__manzuma.store.full).includes(t) || JSON.stringify(window.__manzuma.store.exportSnapshot()).includes(t), token), 'الرمز ليس في الصفحة ولا في المخزن ولا في النسخة الاحتياطية');
  check((await text(b.locator('[data-a="link-new"]'))) === 'رابط جديد', 'وله رابط: «رابط جديد»'); await b.locator('[data-a="link-new"]').click(); check((await text(p.locator('.modal'))).includes('الرابط القديم سيتوقف'), 'وينبّه للقديم'); await p.locator('#modal-cancel').click(); await p.waitForTimeout(300);
  await b.locator('[data-a="link-stop"]').click(); await p.locator('#modal-confirm').click(); await p.waitForTimeout(600); check((await text(b)).includes('موقوف'), 'أوقف الرابط');
  await p.evaluate(() => { Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true }); window.dispatchEvent(new Event('offline')); });
  await card(p, 'w1').locator('[data-a="gate"]').click(); await p.waitForTimeout(500);
  check((await p.locator('body').innerText()).includes('يحتاج اتصالاً') && (await LS(p)).project_phases.find(x => x.id === 'g1').status === 'not_started', 'دون اتصال: يُرفض ولا يُحفظ شيء');
  await a.ctx.close();
  const l = await open({ mode: 'lead' });
  check(await l.page.locator('[data-plc][data-lead]').count() === 1 && await l.page.locator('[data-plc] [data-mut], [data-plc] select, [data-plc] form').count() === 0, '«القيادة» للقراءة: لا زر ولا حقل');
  check((await l.page.locator('[data-plc]').innerText()).includes('عدّل في التشغيل'), 'و«عدّل في التشغيل»'); await shot(l.page, 'lead-1280'); await l.ctx.close();
  const ed = await open({ access: { role: 'editor', rows: [{ council_id: 'co1', role: 'editor' }], all_councils: false } });
  check(await ed.page.locator('[data-a="gate"]').count() === 1 && await ed.page.locator('[data-a^="link"], [data-a^="copy"]').count() === 0, 'المحرر يؤكد، والروابط للمالك وحده'); await ed.ctx.close();
  const vw = await open({ access: { role: 'viewer', rows: [{ council_id: 'co1', role: 'viewer' }], all_councils: false } }), vt = await vw.page.locator('[data-pu-body]').innerText();
  check(vt.includes('اجتمعنا مع الراعي') && !vt.includes('سعد الجديد') && !vt.includes('جهة أولى') && !vt.includes('10 فبراير') && await vw.page.locator('[data-plc] [data-mut]').count() === 0, 'القارئ يرى التحديث بلا أسماء ولا أيام مقترحة ولا أزرار'); await vw.ctx.close();
  const off = await open({ flags: { 'mw-local-cards': '0' } }), op = off.page;
  check((await text(op.locator('[data-cards-off]'))).includes('شغّل ملف v6_118 لتفعيل البطاقات'), 'قبل الترحيل: يقولها صراحة'); await shot(op, 'off-1280');
  await go(op, '#portfolio?pf=pf1'); check(await op.locator('.ph-upd').count() === 0 && await op.locator('a.ph-row').count() === 5, 'والمحفظة كما كانت');
  for (const h of ['#roadmap?pv=year', '#roadmap?pv=board&year=2027', '#roadmap?pv=gantt', '#council?id=co1', '#item?id=w1', '#resources']) await go(op, h);
  check((await op.locator('body').innerText()).length > 200, 'وبقية الصفحات تعمل'); await off.ctx.close();
};
steps.g = async () => {
  let axe = ''; try { axe = await readFile(createRequire(join(ROOT, 'package.json')).resolve('axe-core/axe.min.js'), 'utf8'); } catch { console.log('  – axe-core غير مثبّت'); }
  for (const [w, touch] of [[1280, false], [390, true], [360, true]]) {
    const { page, ctx } = await open({ w, touch }); TAG = `(g ${w})`;
    await card(page, 'w1').locator('[data-a="gate"]').waitFor(); await shot(page, `office-${w}`);
    const small = () => page.evaluate(() => [...document.querySelectorAll('[data-plc] button, [data-plc] a, [data-plc] input, [data-plc] select, [data-plc] textarea')].filter(e => { const r = (e.matches('input[type=checkbox],input[type=radio]') ? e.closest('label') : e).getBoundingClientRect(); const inline = e.matches('p a, .plc-ent-t a'); return r.width && !inline && r.height < 43.5; }).map(e => e.outerHTML.slice(0, 90)));
    const run = async (name) => {
      check(await overflow(page) <= 0, `${name}: لا تمرير أفقي`); const s = await small(); check(!s.length, `${name}: الأهداف 44px`, s.slice(0, 3).join(' '));
      if (axe) { await page.evaluate(axe); const v = await page.evaluate(() => axe.run(document.querySelector('[data-pu-body]'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }).then(r => r.violations.map(x => `${x.id}: ${x.nodes.slice(0, 2).map(n => n.html.slice(0, 120)).join(' ')}`))); check(!v.length, `${name}: axe نظيف`, v.join(' | ')); }
    };
    await run('الصفحة');
    check(await page.locator('.pu-switch').evaluate(e => [...e.querySelectorAll('.pu-seg')].every(a => a.scrollWidth <= a.clientWidth + 1 && a.getBoundingClientRect().height < 60)), 'أسماء العروض الأربعة في سطر واحد');
    if (touch) check(await page.evaluate(() => document.querySelector('.plc-side').getBoundingClientRect().top > document.querySelector('.plc-block').getBoundingClientRect().top), 'اللوحة تحت القائمة في الجوال');
    await card(page, 'w1').locator('[data-a="form"]').click(); await page.locator('[data-form="w1"] [value="yes"]').check(); await page.waitForTimeout(200); await page.locator('[data-form="w1"] [data-a="f-add"][data-r="r1"]').click(); await shot(page, `form-${w}`); await run('النموذج');
    await page.locator('[data-form="w1"] [data-a="form-close"]').click(); await page.waitForTimeout(300);
    if (await page.locator('.modal[data-open="true"]').count()) { await page.locator('#modal-confirm').click(); await page.waitForTimeout(300); }
    await go(page, '#portfolio?pf=pf1'); await shot(page, `portfolio-${w}`); check(await overflow(page) <= 0, 'المحفظة: لا تمرير أفقي'); await ctx.close();
  }
};
const ORG = { ...FIXTURE, orgs: [{ id: 'o1', name_ar: 'كيان المثال', kind: 'platform', sort_order: 10 }, { id: 'o2', name_ar: 'كيان آخر', kind: 'office', sort_order: 20 }], councils: [{ ...FIXTURE.councils[0], org_id: 'o1' }, { id: 'co2', name_ar: 'مجلس ثانٍ', org_id: 'o2', is_active: true, status: 'active', seat_count: 6, sort_order: 20 }], resource_orgs: [], tasks: [] };
const peopleOf = async (page, id) => (await LS(page)).card_people.filter(r => !r.deleted_at && r.item_id === id).map(r => `${r.individual_id}:${r.role}`).sort().join(' ');
const clip = (page) => page.evaluate(() => navigator.clipboard.readText());
const pressOk = async (page, ms = 1100) => { await page.locator('#modal-confirm').click(); await page.waitForTimeout(ms); };
const modalOpen = (page) => page.locator('.modal[data-open="true"]').count();
steps.h = async () => {
  const { page, ctx } = await open({ data: ORG }), any = page.locator('[data-a="link-any"]'), q = page.locator('#plk-q'), err = page.locator('[data-plk-err]');
  await any.waitFor(); await any.click(); await q.waitFor();
  await pressOk(page, 200); check((await text(err)).includes('اختر الشخص') && await modalOpen(page) === 1, 'لا رابط بلا شخص');
  await q.fill('نوره الاختبار'); const f = page.locator('[data-plk-found]');
  check((await text(f)).includes('هل هو نفسه؟') && (await text(f)).includes('نورة الاختبار') && (await text(f)).includes('ليس أحدهم'), 'اسم مشابه: يُسأل عنه ولا يُدمج وحده', await text(f));
  await q.press('Enter'); check(await modalOpen(page) === 1 && !(await LS(page)).card_links.length, 'Enter في البحث لا يحفظ');
  await q.fill('ضيف جديد تماماً'); await f.locator('[data-k="new"]').click(); check((await text(page.locator('[data-plk-who]'))).includes('جديد، يُضاف إلى الموارد'), 'اسم جديد');
  await pressOk(page, 200); check((await text(err)).includes('بطاقة واحدة على الأقل') && !(await LS(page)).individuals.some(p => p.name_ar.includes('ضيف')), 'لا رابط بلا بطاقة، ولا يُضاف الشخص قبلها');
  const c1 = page.locator('.plk-card', { hasText: 'براند المثال' }), c4 = page.locator('.plk-card', { hasText: 'مبادرة بلا مسؤول' });
  check((await text(c1)).includes('يحدّثها الآن د. سالم المثال'), 'البطاقة تقول من يحدّثها'); await c1.locator('input').check(); await c4.locator('input').check();
  check(await c1.locator('select').inputValue() === 'contributor' && (await text(c1.locator('select'))).includes('يحدّثها بدل د. سالم المثال') && await c4.locator('select').inputValue() === 'main', 'يحدّثها غيره: يساعد؛ بلا أحد: يحدّثها. والاستبدال اختيار صريح');
  await pressOk(page); let s = await LS(page); const who = s.individuals.find(p => p.name_ar === 'ضيف جديد تماماً'), live = () => s.card_links.filter(l => !l.stopped_at && l.person_id === who.id);
  check(who && live().length === 1 && live()[0].until === '2027-03-31' && s.card_people.filter(r => !r.deleted_at && r.individual_id === who.id).length === 2, 'الشخص وبطاقتاه ورابطه', J(s.card_people.slice(-3)));
  check((await clip(page)).includes(`/card#${live()[0].token}`) && (await clip(page)).startsWith('السلام عليكم ضيف') && !(await page.content()).includes(live()[0].token), 'الرسالة في الحافظة، والرمز ليس في الصفحة');
  check(s.resource_orgs.some(r => r.individual_id === who.id && r.org_id === 'o1') && s.individuals.filter(p => p.name_ar.includes('ضيف')).length === 1, 'أُضيف مرة واحدة، داخل كيان بطاقته');
  check((await text(page.locator(`[data-person="${who.id}"] > header`))).includes('يعمل حتى 31 مارس'), 'كتلته في «البطاقات» برابطها');
  check((await page.locator('.toast-undo').last().innerText()).includes('يوقف هذا الرابط، ويزيل ضيف'), 'الرسالة تقول ما يفعله «تراجع»');
  await undo(page); s = await LS(page); check(await peopleOf(page, 'w4') === '' && !(await peopleOf(page, 'w1')).includes(who.id) && !live().length && !s.individuals.some(p => p.id === who.id && !p.deleted_at) && await modalOpen(page) === 0, '«تراجع» واحد: بطاقاته ورابطه والشخص الذي أُضيف');
  /* له رابط يعمل: يبقى كما هو إلا باختيار */
  await page.locator('[data-person="p2"] [data-a="link-new"]').click(); await pressOk(page, 700); s = await LS(page); const old = s.card_links.at(-1).token;
  const pick = async (name) => { await any.click(); await q.waitFor(); await q.fill(name); await page.locator('[data-plk-found] [data-k="pick"]').first().click(); };
  await pick('هند النموذج'); check((await text(page.locator('[data-plk-who]'))).includes('له رابط يعمل حتى 31 مارس') && (await text(page.locator('#modal-confirm'))) === 'انسخ الرسالة', 'له رابط يعمل: لا يُستبدل بصمت');
  await page.locator('[data-plk] [data-k="again"]').click(); check((await text(page.locator('[data-plk-who] .plk-who'))).includes('هند النموذج') && await page.locator('[data-plk-found] [role="option"]').count() > 3, '«غيّره» يفتح القائمة ويبقيه'); if (SHOTS) await page.screenshot({ path: join(SHOTS, 'link-change-1280.png') }); await page.locator('[data-plk] [data-k="back"]').click(); check((await text(page.locator('[data-plk-who]'))).includes('له رابط يعمل'), 'و«رجوع» يعود إليه');
  check((await text(page.locator('.plk-card').first())).match(/يحدّثها الآن|يساعد فيها الآن/), 'وبطاقاته الحالية أولاً'); await page.locator('.plk-card', { hasText: 'مشروع الجهات' }).locator('input').check(); await pressOk(page);
  check((await clip(page)).includes(old) && await peopleOf(page, 'w2') === 'p1:main p2:contributor', 'أُضيفت البطاقة، والرابط نفسه في الرسالة');
  /* الحافظة مرفوضة */
  await page.evaluate(() => { const c = navigator.clipboard; window.__clip = [c.write, c.writeText]; c.write = c.writeText = () => Promise.reject(new Error('denied')); });
  await pick('ماجد التجربة'); await page.locator('.plk-card', { hasText: 'مشروع الوثائق' }).locator('input').check(); await page.locator('.plk-card', { hasText: 'مشروع الوثائق' }).locator('select').selectOption('main'); await pressOk(page);
  s = await LS(page); const t3 = s.card_links.at(-1).token; check((await text(page.locator('.modal[data-open="true"]'))).includes('المتصفح لم يسمح بالنسخ') && !(await page.content()).includes(t3), 'الحافظة مرفوضة: زر نسخ، بلا رمز في الصفحة');
  await page.evaluate(() => { [navigator.clipboard.write, navigator.clipboard.writeText] = window.__clip; }); await pressOk(page, 700); check((await clip(page)).includes(t3), 'والزر ينسخ الرسالة');
  check(await peopleOf(page, 'w3') === 'p3:main', '«يحدّثها بدل» يرفع القديم'); await undo(page); check(await peopleOf(page, 'w3') === 'p2:main', 'و«تراجع» يعيده', await peopleOf(page, 'w3'));
  check(!(await LS(page)).card_links.some(l => l.person_id === 'p3' && !l.stopped_at) && await modalOpen(page) === 0, 'ورابطه توقف معه، بلا سؤال');
  /* من البطاقة */
  await card(page, 'w1').locator('[data-a="people"]').click(); await choose(page, 'main', 'نورة', 'p4'); await page.locator('.modal [data-k="out"][data-id="p2"]').click(); await choose(page, 'add', 'ماجد', 'p3'); await pressOk(page);
  check(await peopleOf(page, 'w1') === 'p3:contributor p4:main', 'من البطاقة: غيّر من يحدّثها، وارفع مساعداً وأضف آخر', await peopleOf(page, 'w1')); await undo(page); check(await peopleOf(page, 'w1') === 'p1:main p2:contributor', 'و«تراجع» يعيدهم كما كانوا', await peopleOf(page, 'w1'));
  for (const id of ['w1', 'w2']) { await card(page, id).locator('[data-a="people"]').click(); await page.locator('.modal [data-k="out"][data-id="p2"]').click(); await pressOk(page); }
  check(await modalOpen(page) === 0, 'رفعه من بطاقة وله غيرها: لا سؤال'); await card(page, 'w3').locator('[data-a="people"]').click(); await choose(page, 'main', 'نورة', 'p4'); await pressOk(page);
  check((await text(page.locator('.modal[data-open="true"]'))).includes('لم تبق بطاقة لـهند النموذج'), 'آخر بطاقة له: يُقال ويُعرض الإيقاف'); await page.locator('#modal-cancel').click(); await page.waitForTimeout(300);
  check((await text(page.locator('[data-helpers] [data-person="p2"]'))).includes('ليس له بطاقة'), 'تركه يعمل: يبقى ظاهراً ليُوقف'); await page.locator('[data-helpers] [data-person="p2"] [data-a="link-stop"]').click(); await pressOk(page, 700); check(!(await LS(page)).card_links.some(l => l.person_id === 'p2' && !l.stopped_at), 'وأُوقف');
  await ctx.close();
  const ed = await open({ data: ORG, access: { role: 'editor', rows: [{ council_id: 'co1', role: 'editor' }], all_councils: false } });
  check(await ed.page.locator('[data-a="link-any"]').count() === 0, 'المحرر لا ينشئ روابط'); await card(ed.page, 'w2').locator('[data-a="people"]').click(); await choose(ed.page, 'add', 'نورة', 'p4'); await pressOk(ed.page);
  check(await peopleOf(ed.page, 'w2') === 'p1:main p4:contributor', 'لكنه يسند الأشخاص'); await ed.ctx.close();
};
steps.i = async () => {
  const PERSON = '#resources?rt=ind&rid=', sec = (p) => p.locator('[data-card="cards"]');
  const { page, ctx } = await open({ data: ORG });
  await req(page, 'r1').locator('[data-entry="e1"] [data-a="mem"]').first().click(); await page.waitForTimeout(900); const saad = (await LS(page)).individuals.find(p => p.name_ar === 'سعد الجديد');
  await go(page, '#resources?rt=ind&f_o=o1'); check((await page.locator('#app-root').innerText()).includes('سعد الجديد'), 'عضو أُكد من بطاقة: يظهر فوراً في «الموارد» داخل كيانه');
  await go(page, '#resources?rt=ind&f_o=o2'); check(!(await page.locator('#app-root').innerText()).includes('سعد الجديد'), 'ولا يظهر في كيان غيره');
  await go(page, '#resources?rt=ind&f_o='); await go(page, PERSON + saad.id); check((await text(page.locator('[data-card="seats"]'))).includes('مجلس المثال') && (await text(sec(page))).includes('لا يحدّث بطاقة بعد') && await sec(page).locator('[data-give="card"]').count() === 1, 'ومقعده في ملفه، وبلا بطاقات يُعرض «أضفه إلى بطاقة»', await text(page.locator('[data-card="seats"]')));
  await go(page, PERSON + 'p1'); const t = await text(sec(page)), one = await text(page.locator('[data-pcard="w1"]'));
  check(await page.locator('[data-pcard]').count() === 2 && one.includes('براند المثال يحدّثها') && one.includes('انعقاد التأسيسي · فبراير') && one.includes('اجتمعنا مع الراعي') && one.includes('هـ') && one.includes('بانتظار المكتب: إغلاق «تجهيز» · اسمان · 3 أيام مقترحة'), '«بطاقاته»: الدور والبوابة وآخر تحديث وما ينتظر المكتب', one);
  check(await page.locator('[data-pcard="w1"] a').getAttribute('href') === '#item?id=w1' && (await text(page.locator('[data-card="tasks"]'))).includes('لا مهام ظاهرة') && !(await page.locator('[data-attention]').count()), 'والمطلوبات لا تُعدّ مهاماً');
  check(t.includes('الرابط: بلا رابط'), 'وحال رابطه للمالك', t.slice(0, 120)); await sec(page).locator('[data-a="link-new"]').click(); await pressOk(page, 800); await sec(page).locator('[data-a="copy"]').click(); await page.waitForTimeout(500);
  check((await clip(page)).includes((await LS(page)).card_links[0].token) && (await text(sec(page))).includes('يعمل حتى'), 'والأفعال نفسها: رابط جديد ونسخ'); await sec(page).locator('[data-a="link-stop"]').click(); await pressOk(page, 700); check((await text(sec(page))).includes('موقوف'), 'وإيقاف'); await shot(page, 'person-cards-1280');
  await go(page, PERSON + 'p2'); check((await text(page.locator('[data-pcard="w1"]'))).includes('يساعد فيها') && (await text(page.locator('[data-pcard="w3"]'))).includes('المطلوب الآن: يوم تسليم الوثائق') && (await text(page.locator('[data-pcard="w3"]'))).includes('لم يحدّثها بعد'), 'يساعد فيها، والمطلوب منه الآن', await text(sec(page)));
  await page.evaluate(() => import('/js/components/hub-tabs.js').then(x => x.setNavMode('lead'))); await go(page, PERSON + 'p1'); check(await sec(page).count() === 1 && await sec(page).locator('button').count() === 0, '«القيادة»: قراءة بلا أزرار'); await ctx.close();
  const vw = await open({ data: ORG, access: { role: 'viewer', rows: [{ council_id: 'co1', role: 'viewer' }], all_councils: false }, hash: PERSON + 'p1' }), vt = await text(sec(vw.page));
  check(vt.includes('براند المثال') && !vt.includes('الرابط') && !vt.includes('المطلوب الآن') && !vt.includes('أسماء') && await sec(vw.page).locator('button').count() === 0, 'القارئ يرى البطاقة بلا رابط ولا أسماء', vt); await vw.ctx.close();
  const no = await open({ data: ORG, access: { role: 'viewer', rows: [{ council_id: 'co2', role: 'viewer' }], all_councils: false }, hash: PERSON + 'p1' }); check(await sec(no.page).count() === 0, 'ومن لا يرى العمل لا يرى بطاقته'); await no.ctx.close();
  const off = await open({ data: ORG, flags: { 'mw-local-cards': '0' }, hash: PERSON + 'p1' }); check(await sec(off.page).count() === 0 && await off.page.locator('[data-card="seats"]').count() === 1, 'قبل الترحيل: الملف كما كان'); await off.ctx.close();
  let axe = ''; try { axe = await readFile(createRequire(join(ROOT, 'package.json')).resolve('axe-core/axe.min.js'), 'utf8'); } catch { /* غير مثبّت */ }
  for (const [w, touch] of [[1280, false], [390, true], [360, true]]) {
    TAG = `(i ${w})`; const o = await open({ data: ORG, w, touch }), p = o.page;
    const run = async (name, box) => { check(await overflow(p) <= 0, `${name}: لا تمرير أفقي`); const s = await p.locator(box).evaluate(el => [...(el.scrollWidth > el.clientWidth + 1 ? ['overflow'] : []), ...[...el.querySelectorAll('button, a, input, select')].filter(e => !e.matches('p a, .plc-ent-t a')).map(e => e.matches('input[type=checkbox]') ? e.closest('label') : e).filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height < 43.5; }).map(e => e.outerHTML.slice(0, 90))]); check(!s.length, `${name}: الأهداف 44px`, s.slice(0, 3).join(' '));
      if (axe) { await p.evaluate(axe); const v = await p.evaluate(b => axe.run(document.querySelector(b), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }).then(r => r.violations.map(x => `${x.id}: ${x.nodes[0].html.slice(0, 120)}`)), box); check(!v.length, `${name}: axe نظيف`, v.join(' | ')); } };
    const page1 = async (n) => { if (SHOTS) await p.screenshot({ path: join(SHOTS, `${n}-${w}.png`) }); };
    await p.locator('[data-a="link-any"]').click(); await p.locator('#plk-q').fill('نوره الاختبار'); await p.waitForTimeout(300); await run('البحث عن الشخص', '#modal-body'); await page1('link-find');
    await p.locator('[data-plk-found] [data-k="pick"]').first().click(); await p.locator('.plk-card input').first().check(); await p.waitForTimeout(200); await run('اختيار البطاقات', '#modal-body'); await page1('link-cards');
    await pressOk(p); check((await LS(p)).card_links.length === 1, 'الرابط يُنشأ بهذا العرض'); await card(p, 'w1').locator('[data-a="people"]').click(); await p.waitForTimeout(300); await run('من يحدّث البطاقة', '#modal-body'); await page1('people'); await p.locator('#modal-cancel').click(); await p.waitForTimeout(300);
    await shot(p, `office-helpers-${w}`); await run('البطاقات', '[data-plc]'); await go(p, PERSON + 'p1'); await run('ملف الفرد', '[data-card="cards"]'); await shot(p, `person-cards-${w}`); await o.ctx.close();
  }
};
/* مراجعة الواجهة: ما لا نعرفه لا يُقال إنه غير موجود، وضغطة واحدة لكل فعل، والمؤشر يبقى */
const cards = (page, fn, how, ms = 0) => page.evaluate(([f, h, t]) => { const a = window.__manzuma.store.adapter; window.__raw ||= a.cardCall; const n = window.__calls = []; a.cardCall = async function (x, y) { if (f.includes(x) && y?.p_action !== 'stop') { n.push(x); if (t) await new Promise(r => setTimeout(r, t)); if (h === 'fail') throw new Error('انقطع'); if (h === 'empty') return []; } return window.__raw.call(a, x, y); }; }, [[fn].flat(), how, ms]);
const toastsOf = async (page) => (await page.locator('[class*=toast]').allInnerTexts()).join(' | ');
const at = async (page) => page.evaluate(() => { const a = document.activeElement; return a?.id || [a?.dataset?.a, a?.dataset?.p || a?.dataset?.c].join(':'); });
steps.j = async () => {
  const { page, ctx } = await open(), b = page.locator('[data-person="p1"] > header');
  check((await text(b)).includes('الرابط: بلا رابط') && await text(b.locator('[data-a="link-new"]')) === 'أنشئ رابطاً', 'بلا رابط: «أنشئ رابطاً»'); await b.locator('[data-a="link-new"]').click();
  check(!(await text(page.locator('.modal'))).includes('الرابط القديم'), 'ولا قديم يتوقف'); await pressOk(page, 700); check((await at(page)) === 'link-new:p1', 'المؤشر يعود إلى زره', await at(page));
  await cards(page, 'links_state', 'fail'); await go(page, '#councils'); await go(page, PV); await page.waitForTimeout(400);
  check(await page.locator('[data-links-off]').count() === 1 && !(await page.locator('[data-plc]').innerText()).includes('بلا رابط') && await page.locator('[data-person] [data-a="link-new"]').count() === 0, 'تعذّرت قراءة الروابط: يُقال، ولا «بلا رابط» ولا زر استبدال');
  await page.locator('[data-a="link-any"]').click(); await page.waitForTimeout(400); check(await modalOpen(page) === 0 && (await toastsOf(page)).includes('تعذّرت قراءة حال الروابط'), 'و«رابط لشخص» يقف');
  await cards(page, 'links_state', 'ok'); await page.locator('[data-a="links-retry"]').click(); await page.waitForTimeout(500); check((await text(b)).includes('يعمل حتى') && await page.locator('[data-links-off]').count() === 0, 'و«أعد المحاولة» تعيدها'); await ctx.close();
};
steps.k = async () => {
  const { page, ctx } = await open();   /* فعل يُحفظ: الأزرار تنتظر */
  await cards(page, 'members', 'ok', 700); const all = req(page, 'r1').locator('[data-a="mem-all"]'); await all.click(); await page.waitForTimeout(150);
  check((await text(all)) === 'جارٍ الحفظ…' && await page.locator('[data-plc] button[data-a]:enabled').count() === 0 && await page.locator('[data-plc][aria-busy]').count() === 1, 'أثناء الحفظ: كل الأزرار تنتظر، ويُقال');
  await page.waitForTimeout(1300); check((await page.evaluate(() => window.__calls.length)) === 1 && await page.locator('[data-plc] button[data-a="gate"]:enabled').count() === 1 && (await at(page)) === 'plc-w1', 'ثم تعود، والمؤشر على البطاقة إن زال زره', await at(page)); await ctx.close();
};
steps.l = async () => {
  const { page, ctx } = await open();   /* لا شيء مكتوب */
  await card(page, 'w3').locator('[data-a="form"]').click(); const f = page.locator('[data-form="w3"]'); await f.locator('[type=submit]').click(); await page.waitForTimeout(300);
  check((await text(page.locator('.modal[data-open="true"]'))).includes('نسجّل «لا جديد»') && (await text(page.locator('.modal'))).includes('يبقى في الخطة كما هو') && !(await LS(page)).card_updates.some(u => u.item_id === 'w3'), 'نموذج فارغ: سؤال قبل «لا جديد»');
  await page.locator('#modal-cancel').click(); await page.waitForTimeout(300); check(await f.count() === 1, '«ارجع» يبقي النموذج');
  await f.locator('[data-d="done"]').fill('كتابة'); await cards(page, 'office_send', 'fail', 600); await f.locator('[type=submit]').click(); await page.waitForTimeout(200); check(await f.evaluate(e => e.inert) && (await text(f.locator('[type=submit]'))) === 'جارٍ الحفظ…', 'النموذج مقفل حتى يصل الرد');
  await page.waitForTimeout(900); check(!(await f.evaluate(e => e.inert)) && await f.locator('[data-d="done"]').inputValue() === 'كتابة', 'وإن فشل بقي ما كُتب وفُتح'); await ctx.close();
};
/* «رابط لشخص» إن فشل بعد أن حفظ: يُقال داخل النافذة ومعه «تراجع»، ولا رسالة فوقها؛ والإغلاق يسلّمه لرسالة واحدة */
steps.s = async () => {
  for (const [w, touch] of [[1280, false], [390, true]]) {
    TAG = `(s ${w})`; const { page, ctx } = await open({ data: ORG, w, touch }), q = page.locator('#plk-q'), kept = page.locator('[data-plk-kept]'), box = page.locator('.modal[data-open="true"]'), toasts = page.locator('.toast-undo');
    const start = async (name, fresh = true) => { await page.locator('[data-a="link-any"]').click(); await q.waitFor(); await q.fill(name); await page.locator(`[data-plk-found] [data-k="${fresh ? 'new' : 'pick'}"]`).first().click(); };
    const mark = (name) => page.locator('.plk-card', { hasText: name }).locator('input').check(), had = async (n) => (await LS(page)).individuals.find(p => p.name_ar === n && !p.deleted_at), live = async () => (await LS(page)).card_links.filter(l => !l.stopped_at);
    await cards(page, 'link', 'fail'); await start('زياد الخطأ'); await mark('مبادرة بلا مسؤول'); await pressOk(page);
    check((await text(kept)).includes('أُضيف زياد الخطأ إلى الموارد، وحُفظت بطاقاته') && (await text(page.locator('[data-plk-err]'))).includes('لم يُنشأ الرابط: انقطع') && await toasts.count() === 0 && await page.locator('[data-plk] [data-k="again"]').count() === 0, 'الفشل داخل النافذة: ما حُفظ وما لم يُحفظ، بلا رسالة فوقها', await text(box));
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `link-failed-${w}.png`) });
    check(await kept.locator('button').evaluate(e => e.getBoundingClientRect().height >= 43.5) && await overflow(page) <= 0, 'والزر بمقاس الإصبع');
    await kept.locator('button').click(); await page.waitForTimeout(700);
    check(!(await had('زياد الخطأ')) && await peopleOf(page, 'w4') === '' && await toasts.count() === 0 && (await text(page.locator('[data-plk-who]'))).includes('زياد الخطأ جديد، يُضاف') && (await text(kept)) === '', '«تراجع» في النافذة: عاد كل شيء، والاسم «جديد» من أوله', await text(box));
    await pressOk(page); check(await peopleOf(page, 'w4') === `${(await had('زياد الخطأ')).id}:main`, 'والمحاولة بعده تضيفه من جديد، لا شخصاً محذوفاً');
    await cards(page, 'link', 'ok'); await pressOk(page); check(await modalOpen(page) === 0 && (await live()).length === 1 && await toasts.count() === 1 && !(await toastsOf(page)).includes('ولم يُنشأ') && (await text(toasts)).includes('الرابط جاهز'), 'نجحت الإعادة: رسالة واحدة، للنجاح', await toastsOf(page));
    await undo(page); check(!(await live()).length && !(await had('زياد الخطأ')) && await peopleOf(page, 'w4') === '', 'و«تراجع» فيها يعيد المحاولتين معاً');
    /* تغيير الشخص بعد التراجع */
    await cards(page, 'link', 'fail'); await start('زياد الخطأ'); await mark('مبادرة بلا مسؤول'); await pressOk(page); await kept.locator('button').click(); await page.waitForTimeout(700);
    await page.locator('[data-plk] [data-k="again"]').click(); await q.fill('ماجد'); await page.locator('[data-plk-found] [data-k="pick"]').first().click(); await mark('مبادرة بلا مسؤول'); await cards(page, 'link', 'ok'); await pressOk(page);
    check(!(await toastsOf(page)).includes('يزيل') && (await live())[0].person_id === 'p3', 'اختار غيره: الرسالة لا تعد بإزالة أحد', await toastsOf(page)); await undo(page); check(!!(await had('ماجد التجربة')) && !(await live()).length, 'و«تراجع» لا يمس من كان في الموارد');
    /* الإغلاق بعد حفظ جزئي، ثم إكماله من نافذة جديدة */
    await cards(page, 'link', 'fail'); await start('ضيف الإغلاق'); await mark('مبادرة بلا مسؤول'); await pressOk(page); await page.locator('#modal-cancel').click(); if (await modalOpen(page)) await page.locator('#modal-cancel').click(); await page.waitForTimeout(400);
    check(await toasts.count() === 1 && (await text(toasts)).includes('أُضيف ضيف الإغلاق إلى الموارد، وحُفظت بطاقاته، ولم يُنشأ الرابط'), 'الإغلاق يسلّم ما حُفظ إلى رسالة واحدة باقية', await toastsOf(page));
    await cards(page, 'link', 'ok'); await start('ضيف الإغلاق', false); await pressOk(page); check(await toasts.count() === 1 && !(await toastsOf(page)).includes('ولم يُنشأ') && (await text(toasts)).includes('ويزيل ضيف الإغلاق'), 'ومن أكمله: تُغلق القديمة ويبقى «تراجع» واحد صحيح', await toastsOf(page));
    await undo(page); check(!(await had('ضيف الإغلاق')) && await peopleOf(page, 'w4') === '' && !(await live()).length, 'يعيد كل ما تم'); 
    await cards(page, 'link', 'fail'); await start('ضيف الإغلاق'); await mark('مبادرة بلا مسؤول'); await pressOk(page); await page.locator('#modal-cancel').click(); if (await modalOpen(page)) await page.locator('#modal-cancel').click(); await page.waitForTimeout(400); await undo(page);
    check(!(await had('ضيف الإغلاق')) && await peopleOf(page, 'w4') === '', 'و«تراجع» من رسالة الإغلاق', `${await toastsOf(page)} · ${await peopleOf(page, 'w4')} · ${J(await had('ضيف الإغلاق'))}`); await ctx.close();
  }
};
/* اسم مكتوب لم يُختر · رد ضاع والبوابة وصلت · «أعد المحاولة» في «القيادة» */
steps.t = async () => {
  { const { page, ctx } = await open({ w: 390, touch: true }), typed = async (name, t) => { const b = page.locator(`.modal [data-w="${name}"] [data-k="${name === 'main' ? 'change' : 'add'}"]`); if (await b.count()) await b.click(); await page.locator(`#plk-q-${name}`).fill(t); };
    await card(page, 'w3').locator('[data-a="people"]').click(); await typed('main', 'نورة الاختبار'); await pressOk(page, 500);
    check(await modalOpen(page) === 1 && await peopleOf(page, 'w3') === 'p2:main' && (await text(page.locator('.modal [data-w="err"]'))).includes('اختر الاسم من النتائج') && await page.evaluate(() => document.activeElement?.id) === 'plk-q-main', 'اسم مكتوب بلا اختيار: لا يُحفظ، ويُقال', await peopleOf(page, 'w3'));
    await page.locator('.modal [data-k="pick"][data-id="p4"]').click(); await pressOk(page); check(await peopleOf(page, 'w3') === 'p4:main', 'ثم يختاره');
    await card(page, 'w1').locator('[data-a="people"]').click(); await typed('add', 'نورة'); await pressOk(page, 500); check(await modalOpen(page) === 1, 'ولو لم يتغير غيره: لا «لا تغييرات»');
    await typed('add', ''); await page.locator('.modal [data-k="out"][data-id="p2"]').click(); await typed('add', 'نورة'); await pressOk(page, 500); check(await modalOpen(page) === 1 && await peopleOf(page, 'w1') === 'p1:main p2:contributor', 'ومعه تغيير آخر: لا يُحفظ أحدهما ويضيع الآخر');
    await typed('add', ''); await pressOk(page); check(await peopleOf(page, 'w1') === 'p1:main', 'مسح ما كتبه: يُحفظ الباقي'); await ctx.close(); }
};
/* اختيار شخص: القائمة ظاهرة، ولوحة المفاتيح تكفي · «من يحدّثها»: الإزالة بخطوتين · «بطاقات {الاسم}» · «انتهى العائق» */
const MANY = { ...ORG, individuals: [...FIXTURE.individuals.map(p => (p.id === 'p2' ? { ...p, job_title: 'مديرة برنامج' } : p)), ...Array.from({ length: 30 }, (_, i) => ({ ...P('x' + i, `ضيف تجريبي ${i + 1}`), ...(i % 3 ? {} : { job_title: 'مستشار' }) }))], resource_orgs: [{ id: 'ro1', individual_id: 'p2', org_id: 'o1' }, { id: 'ro2', individual_id: 'p4', org_id: 'o2' }],
  card_links: [{ id: 'L4', person_id: 'p4', token: 'y'.repeat(40), until: '2027-03-31', created_at: '2027-01-05T08:00:00.000Z' }] };
steps['2'] = async () => {
  let axe = ''; try { axe = await readFile(createRequire(join(ROOT, 'package.json')).resolve('axe-core/axe.min.js'), 'utf8'); } catch { /* غير مثبّت */ }
  for (const [w, touch] of [[1280, false], [390, true]]) {
    TAG = `(2 ${w})`; const { page, ctx } = await open({ data: MANY, w, touch }), box = page.locator('.modal[data-open="true"]'), opts = page.locator('.modal [role="option"]'), cur = () => page.evaluate(() => document.activeElement?.getAttribute('aria-activedescendant'));
    const fine = async (name) => { const bad = await page.locator('#modal-body').evaluate(el => [...(el.scrollWidth > el.clientWidth + 1 ? ['overflow'] : []), ...[...el.querySelectorAll('button, input:not([type=hidden]), select, [role=option]')].map(e => (e.matches('input[type=checkbox]') ? e.closest('label') : e)).filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height < (e.matches('[role=option]') ? 51.5 : 43.5); }).map(e => e.outerHTML.slice(0, 90))]); check(!bad.length && await overflow(page) <= 0, `${name}: المقاسات`, bad.slice(0, 3).join(' '));
      if (axe) { await page.evaluate(axe); const v = await page.evaluate(() => axe.run(document.querySelector('.modal'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }).then(r => r.violations.map(x => `${x.id}: ${x.nodes[0].html.slice(0, 120)}`))); check(!v.length, `${name}: axe نظيف`, v.join(' | ')); }
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}-${w}.png`) }); };
    /* بطاقة بلا مسؤول: زر رئيسي، والأسماء ظاهرة بلا كتابة */
    await shot(page, `cards-page-${w}`);
    const first = card(page, 'w4').locator('[data-a="people"]'); check((await text(first)) === 'اختر من يحدّثها' && await first.evaluate(e => e.classList.contains('primary')), 'بلا مسؤول: «اختر من يحدّثها» زر رئيسي');
    await first.click(); await page.waitForTimeout(300); const t = await text(box);
    check(await opts.count() === 34 && await opts.first().isVisible() && t.includes('على البطاقات (2)') && t.includes('من الموارد (32)') && !t.includes('لا مسمى'), 'القائمة كلها ظاهرة عند الفتح', t.slice(0, 200));
    check((await text(opts.first())).includes('د. سالم المثال براند المثال +1 بطاقتان') && (await text(page.locator('.modal [data-id="p2"]'))).includes('مديرة برنامج · كيان المثال') && (await text(page.locator('.modal [data-id="p3"]'))) === 'ماجد التجربة بلا بطاقة', 'الاسم، ثم مسماه وكيانه أو بطاقاته، ثم العدد', await text(opts.first()));
    await fine('picker-open');
    const q = page.locator('#plk-q-main'); await q.focus(); await q.press('Enter'); await page.waitForTimeout(300); check(await modalOpen(page) === 1 && await peopleOf(page, 'w4') === '', 'Enter بلا اختيار لا يحفظ');
    await pressOk(page, 300); check((await text(box)).includes('اختر من يحدّثها من القائمة') && await modalOpen(page) === 1, 'والحفظ بلا اختيار يُقال');
    await q.fill('كيان آخر'); check(await opts.count() === 1 && (await text(opts.first())).startsWith('نورة الاختبار'), 'البحث بالكيان'); await q.fill('زززز'); check((await text(box)).includes('لا أحد بهذا الاسم في الموارد') && await page.locator('.modal [data-k="new"]').count() === 0, 'لا أحد: يُقال، بلا «أضف» هنا');
    await q.press('Escape'); check(await q.inputValue() === '' && await opts.count() === 34 && await modalOpen(page) === 1, 'Esc يمسح البحث أولاً');
    await q.press('ArrowDown'); await q.press('ArrowDown'); await q.press('ArrowDown'); check(!!(await cur()), 'الأسهم تنقل'); const id = await page.locator(`#${await cur()}`).getAttribute('data-id'); await q.press('Enter'); await page.waitForTimeout(200);
    check(await modalOpen(page) === 1 && id === 'x0' && (await text(page.locator('.modal [data-w="main"]'))).includes('ضيف تجريبي 1 مستشار') && await peopleOf(page, 'w4') === '', 'Enter يختار ولا يحفظ: الاسم وسطره ظاهران', `${id} ${await text(box)}`);
    await page.locator('.modal [data-k="change"]').click(); await page.locator('.modal [data-k="pick"][data-id="p4"]').click(); check((await text(box)).includes('رابطه يعمل، فستظهر له البطاقة وما كُتب فيها الآن'), 'رابطه يعمل: يُقال قبل الحفظ'); await pressOk(page);
    check(await peopleOf(page, 'w4') === 'p4:main' && (await toastsOf(page)).includes('يحدّثها نورة الاختبار'), 'حُفظ، والرسالة باسمه', await toastsOf(page)); await undo(page);
    if (await modalOpen(page)) { await page.locator('#modal-cancel').click(); await page.waitForTimeout(300); }   /* رابطه يعمل ولم تبق له بطاقة: سؤال الإيقاف */
    /* «غيّره» يبقي من عليها؛ والإزالة بخطوتين */
    await card(page, 'w1').locator('[data-a="people"]').click(); await page.waitForTimeout(250); await fine('people'); await page.locator('.modal [data-k="change"]').click(); await page.waitForTimeout(150);
    check((await text(page.locator('.modal [data-w="main"] .plk-who'))).includes('د. سالم المثال') && (await text(page.locator('.modal [data-id="p1"][role="option"]'))).includes('يحدّثها الآن') && await page.locator('.modal [data-id="p1"][aria-disabled="true"]').count() === 1 && (await text(page.locator('.modal [data-id="p2"][role="option"]'))).includes('يساعد فيها الآن'), '«غيّره»: يبقى ظاهراً، ومن عليها معلَّم'); await fine('people-change');
    await page.locator('.modal [data-k="back"]').click(); await page.locator('.modal [data-k="change"]').click(); await pressOk(page, 500); check(await modalOpen(page) === 0 && await peopleOf(page, 'w1') === 'p1:main p2:contributor', '«رجوع» أو الحفظ بلا اختيار: يبقى');
    await card(page, 'w1').locator('[data-a="people"]').click(); await page.locator('.modal [data-k="drop"]').click(); await page.waitForTimeout(150);
    check((await text(box)).includes('ستبقى البطاقة بلا مسؤول، ولن تظهر في رابط د. سالم المثال.') && (await text(page.locator('#modal-confirm'))) === 'احفظ بلا مسؤول' && await peopleOf(page, 'w1') === 'p1:main p2:contributor', '«أزله» يسأل ولا يحفظ', await text(box)); await fine('people-remove');
    await page.locator('.modal [data-k="stay"]').click(); check((await text(page.locator('#modal-confirm'))) === 'حفظ', 'و«رجوع» يلغيه'); await page.locator('.modal [data-k="drop"]').click(); await pressOk(page);
    check(await peopleOf(page, 'w1') === 'p2:contributor' && (await toastsOf(page)).includes('بلا مسؤول عن التحديث'), 'الخطوة الثانية تزيله'); await undo(page); check(await peopleOf(page, 'w1') === 'p1:main p2:contributor', 'و«تراجع» يعيده');
    await card(page, 'w1').locator('[data-a="people"]').click(); await page.locator('.modal [data-k="change"]').click(); await page.locator('.modal [data-k="pick"][data-id="p2"]').click(); await page.evaluate(() => window.__manzuma.store.actUpdate('card_people', 'cp1', { individual_id: 'p3' })); await page.waitForTimeout(500); await pressOk(page, 500);
    check((await text(page.locator('.modal [data-w="err"]'))).includes('تغيّر من يحدّث البطاقة وأنت هنا') && await peopleOf(page, 'w1') === 'p2:contributor p3:main', 'غيّرها زميل: لا يُحفظ فوقه'); await page.evaluate(() => window.__manzuma.store.actUpdate('card_people', 'cp1', { individual_id: 'p1' })); await page.locator('#modal-cancel').click(); if (await modalOpen(page)) await page.locator('#modal-cancel').click(); await page.waitForTimeout(400);
    await card(page, 'w1').locator('[data-a="people"]').click(); await page.locator('.modal [data-k="change"]').click(); await page.locator('.modal [data-k="pick"][data-id="p3"]').click(); check((await text(box)).includes('بعد الحفظ لا تظهر البطاقة في رابط د. سالم المثال.'), 'استبداله يقول من لن تظهر له'); await page.locator('.modal [data-k="keep"]').click(); await pressOk(page);
    check(await peopleOf(page, 'w1') === 'p1:contributor p2:contributor p3:main', '«يبقى مساعداً»: لا يفقد البطاقة', await peopleOf(page, 'w1')); await undo(page);
    /* اختير المساعد خطأً ثم صُحّح: يعود مساعداً */
    const helps = page.locator('.modal [data-w="add"] .plk-one'), swap = async (x) => { await page.locator('.modal [data-k="change"]').click(); await page.locator(`.modal [data-k="pick"][data-id="${x}"]`).click(); };
    await card(page, 'w1').locator('[data-a="people"]').click(); await swap('p2'); check(await helps.count() === 0, 'المساعد صار من يحدّثها'); await swap('p1'); check((await helps.allInnerTexts()).join().includes('هند النموذج') && (await text(page.locator('.modal [data-w="gone"]'))) === '', 'رجع إلى الأول: المساعد باقٍ', await text(box));
    await pressOk(page, 500); check(await modalOpen(page) === 0 && await peopleOf(page, 'w1') === 'p1:main p2:contributor' && (await toastsOf(page)).includes('لا تغييرات'), 'ولا شيء يُحفظ', await peopleOf(page, 'w1'));
    if (await modalOpen(page)) { await page.locator('#modal-cancel').click(); if (await modalOpen(page)) await page.locator('#modal-cancel').click(); await page.waitForTimeout(300); }
    /* «بطاقات {الاسم}» */
    await page.locator('[data-person="p2"] > header [data-a="his"]').click(); await page.waitForTimeout(300); const row = (x) => page.locator(`.modal [data-row="${x}"]`);
    check((await text(page.locator('#modal-title'))) === 'بطاقات هند النموذج' && await page.locator('.modal [data-row]').count() === 4 && ['w1', 'w3'].includes(await page.locator('.modal [data-row]').first().getAttribute('data-row')) && (await text(row('w1'))).includes('يحدّثها الآن د. سالم المثال'), 'بطاقاتها أولاً، ومن يحدّث كل بطاقة'); await fine('cards-of');
    await row('w2').locator('input').check(); check(await row('w2').locator('[data-k="role"]').inputValue() === 'contributor', 'يحدّثها غيرها: تساعد فيها ما لم يُختر غير ذلك'); await row('w2').locator('[data-k="role"]').selectOption('main'); check((await text(row('w2').locator('[data-k="keep"]'))).includes('يبقى د. سالم المثال مساعداً') && (await text(row('w2').locator('[data-k="keep"]'))).includes('ترتفع من رابطه'), 'ويُسأل عمّن كان يحدّثها');
    await row('w4').locator('input').check(); await row('w3').locator('input').uncheck(); check((await text(row('w3'))).includes('ستبقى البطاقة بلا مسؤول'), 'ورفعها يقول ما سيبقى'); await fine('cards-of-changed'); await pressOk(page);
    check(await peopleOf(page, 'w2') === 'p1:contributor p2:main' && await peopleOf(page, 'w3') === '' && await peopleOf(page, 'w4') === 'p2:main', 'أُضيفت ورُفعت واستُبدلت في حفظ واحد'); await undo(page);
    check(await peopleOf(page, 'w2') === 'p1:main' && await peopleOf(page, 'w3') === 'p2:main' && await peopleOf(page, 'w4') === '', 'و«تراجع» واحد يعيدها');
    await page.locator('[data-person="p2"] > header [data-a="his"]').click(); await row('w4').locator('input').check(); await page.evaluate(() => window.__manzuma.store.actCreate('card_people', { id: 'zz2', item_id: 'w4', individual_id: 'p3', role: 'main' })); await page.waitForTimeout(500); await pressOk(page, 500);
    check((await text(page.locator('.modal [data-h="err"]'))).includes('مبادرة بلا مسؤول') && await peopleOf(page, 'w4') === 'p3:main', 'زميل سبقك: لا يُحفظ شيء، وتُسمّى البطاقة'); await page.locator('#modal-cancel').click(); if (await modalOpen(page)) await page.locator('#modal-cancel').click(); await page.waitForTimeout(300);
    /* تعذّرت قراءة الروابط: يُسأل الخادم عمّن اختير، ولا يُسكت */
    const LIVE = 'رابطه يعمل، فستظهر له البطاقة وما كُتب فيها الآن', LOST = 'تعذّر معرفة هل رابطه يعمل', shut = async () => { await page.locator('#modal-cancel').click(); if (await modalOpen(page)) await page.locator('#modal-cancel').click(); await page.waitForTimeout(300); };
    const off = (v) => page.evaluate(async (x) => { const { links, loadLinks } = await import('/js/components/card-links.js'); if (x) Object.assign(links, { rows: null, off: true }); else await loadLinks(window.__manzuma.store); }, v);
    check(await seesSoon(page.locator('[data-person="p3"] [data-card="w4"]')), 'وما حفظه الزميل يظهر بعد إغلاق النافذة'); await off(true); await card(page, 'w4').locator('[data-a="people"]').click(); await swap('p4'); await page.waitForTimeout(150); check((await text(box)).includes(LIVE), 'حال الروابط مجهولة: الخادم يجيب عن المختار', await text(box));
    await swap('x1'); await page.waitForTimeout(150); check(!(await text(box)).includes('رابطه') && !(await text(box)).includes('الرابط:'), 'ومن لا رابط له: لا كلمة', await text(box)); await shut();
    await cards(page, 'ties', 'fail'); await card(page, 'w4').locator('[data-a="people"]').click(); await swap('p4'); await page.waitForTimeout(150); check((await text(box)).includes(LOST), 'وإن لم يجب: يُقال', await text(box)); await fine('people-link-unknown'); await shut();
    await page.locator('[data-person="p2"] > header [data-a="his"]').click(); await row('w4').locator('input').check(); await page.waitForTimeout(150); check((await text(page.locator('.modal [data-h="live"]'))) === LOST, 'وفي «بطاقات {الاسم}» مثله'); await shut(); await cards(page, 'ties', 'ok'); await off(false);
    /* «انتهى العائق» */
    const side = await text(page.locator('.plc-side')); await card(page, 'w1').locator('[data-a="unblock"]').click(); await page.waitForTimeout(200); check((await text(box)).includes('يُسجَّل «لا عائق» باسم المكتب ويظهر لصاحب البطاقة. لا تراجع عنه.'), '«انتهى العائق» يسأل أولاً');
    const toastsWas = await page.locator('.toast-undo').count(); await pressOk(page); const u = (await LS(page)).card_updates.at(-1); check(await card(page, 'w1').locator('.plc-blk').count() === 0 && u.no_blocker && u.person_id == null && u.channel === 'office' && await page.locator('.toast-undo').count() <= toastsWas, 'زال العائق، باسم المكتب، بلا «تراجع»', J(u));
    check((await text(page.locator('.plc-side'))).slice(0, 60) === side.slice(0, 60), 'ومن حدّث هذا الأسبوع كما هو');
    await go(page, '#resources?rt=ind&rid=p2'); await page.locator('[data-card="cards"] [data-a="his"]').click(); await page.waitForTimeout(300); check((await text(page.locator('#modal-title'))) === 'بطاقات هند النموذج', 'والزر نفسه في ملف الفرد'); await row('w4').locator('input').check(); await pressOk(page); check(await page.locator('[data-pcard="w4"]').count() === 1, 'والملف يتحدث بعد الحفظ'); await ctx.close();
    const ed = await open({ data: { ...MANY, projects: MANY.projects.map(p => (p.id === 'w3' ? { ...p, council_id: 'co2', portfolio_id: 'pf2', portfolio_override_id: 'pf2' } : p)), portfolios: [...MANY.portfolios, { ...MANY.portfolios[0], id: 'pf2', key: 'b', council_id: 'co2' }] }, w, touch, access: { role: 'editor', rows: [{ council_id: 'co1', role: 'editor' }, { council_id: 'co2', role: 'viewer' }], all_councils: false } });
    await card(ed.page, 'w4').locator('[data-a="people"]').click(); await ed.page.waitForTimeout(300); const et = await text(ed.page.locator('.modal')); check(et.includes('على البطاقات') && !/بطاقتان|بلا بطاقة|\(\d+\)/.test(et), 'غير المالك: الأسماء بلا أعداد', et.slice(0, 200)); await ed.page.locator('.modal [data-k="pick"][data-id="p4"]').click(); await ed.page.waitForTimeout(200); check((await text(ed.page.locator('.modal'))).includes('رابطه يعمل، فستظهر له'), 'ومن رابطه خارج ما يراه: يُقال أيضاً'); await ed.page.locator('#modal-cancel').click(); if (await modalOpen(ed.page)) await ed.page.locator('#modal-cancel').click(); await ed.page.waitForTimeout(300);
    await ed.page.locator('[data-person="p1"] > header [data-a="his"]').click(); await ed.page.waitForTimeout(300); check((await text(ed.page.locator('.modal'))).includes('بطاقة واحدة خارج صلاحيتك') && await ed.page.locator('.modal [data-row="w3"]').count() === 0, 'وما خارج صلاحيته يُقال بعدده', await text(ed.page.locator('.modal'))); await ed.ctx.close();
  }
};
steps.u = async () => {
  { const { page, ctx } = await open(), f = page.locator('[data-form="w3"]'); await card(page, 'w3').locator('[data-a="form"]').click(); await f.locator('[data-d="done"]').fill('أنهينا'); await f.locator('[data-d="gate"]').check();
    await page.evaluate(() => { const a = window.__manzuma.store.adapter, was = a.cardCall; let n = 0; a.cardCall = async function (fn, x) { const r = await was.call(a, fn, x); if (fn === 'office_send' && !n++) throw new Error('انقطع'); return r; }; });
    await f.locator('[type=submit]').click(); await page.waitForTimeout(700); await page.evaluate(() => window.__manzuma.store.reload()); await page.waitForTimeout(600);
    check(await f.locator('[data-d="gate"]').isChecked() && await f.locator('[data-gate-note]').count() === 0, 'ضاع الرد ووصل البلاغ: علامتك باقية'); await f.locator('[type=submit]').click(); await page.waitForTimeout(900);
    check((await LS(page)).card_updates.filter(u => u.item_id === 'w3').length === 1 && await f.count() === 0, 'والإعادة لا تسجّل التحديث مرتين', J((await LS(page)).card_updates.filter(u => u.item_id === 'w3').map(u => u.send_key))); await ctx.close(); }
};
steps.v = async () => {
  for (const [w, touch] of [[1280, false], [390, true]]) { const { page, ctx } = await open({ mode: 'lead', w, touch }); await cards(page, 'links_state', 'fail'); await go(page, '#councils'); await go(page, PV); await page.waitForTimeout(400); const b = page.locator('[data-links-off] button');
    check(await b.isVisible(), `«القيادة» ${w}: «أعد المحاولة» ظاهرة`); if (await b.isVisible()) { await cards(page, 'links_state', 'ok'); await b.click(); await page.waitForTimeout(500); check(await page.locator('[data-links-off]').count() === 0, 'وتعيد القراءة'); } await ctx.close(); }
};
/* بقايا «رابط لشخص»: نافذة أُعيد فتحها، ورد ضائع في التراجع، وزميل غيّر من يحدّثها */
steps.w = async () => {
  const start = async (page, name, fresh) => { await page.locator('[data-a="link-any"]').click(); await page.locator('#plk-q').waitFor(); await page.locator('#plk-q').fill(name); await page.locator(`[data-plk-found] [data-k="${fresh ? 'new' : 'pick'}"]`).first().click(); };
  const mark = (page, name) => page.locator('.plk-card', { hasText: name }).locator('input').check(), kept = (page) => page.locator('[data-plk-kept] button');
  const data = { ...ORG, card_links: [{ id: 'L1', person_id: 'p3', token: 'x'.repeat(40), until: '2027-03-31', created_at: '2027-01-05T08:00:00.000Z' }] };
  const { page, ctx } = await open({ data }); await cards(page, 'link', 'fail'); await start(page, 'ماجد'); await mark(page, 'مبادرة بلا مسؤول'); await pressOk(page); await page.locator('#modal-cancel').click(); if (await modalOpen(page)) await page.locator('#modal-cancel').click(); await page.waitForTimeout(400);
  await start(page, 'ماجد'); await pressOk(page); await page.evaluate(() => { const a = window.__manzuma.store.adapter, was = a.cardCall; a.cardCall = async function (fn, x) { if (fn === 'links_state') await new Promise(r => setTimeout(r, 200)); return was.call(a, fn, x); }; });
  await kept(page).click(); await page.waitForTimeout(1500); check((await text(page.locator('#modal-title'))) === 'رابط لشخص' && await page.locator('[data-plk]').count() === 1 && await peopleOf(page, 'w4') === '' && !(await LS(page)).card_links[0].stopped_at, '«تراجع» في نافذة أُعيد فتحها: تبقى هي، ولا سؤال مكانها', await text(page.locator('.modal'))); await ctx.close();
};
steps.x = async () => {
  const { page, ctx } = await open({ data: ORG }); await cards(page, 'link', 'fail'); await page.locator('[data-a="link-any"]').click(); await page.locator('#plk-q').fill('زياد الخطأ'); await page.locator('[data-plk-found] [data-k="new"]').click();
  const row = page.locator('.plk-card', { hasText: 'مشروع الوثائق' }); await row.locator('input').check(); await row.locator('select').selectOption('main'); await pressOk(page);
  await page.evaluate(() => { const a = window.__manzuma.store.adapter, was = a.cardCall; a.cardCall = async function (fn, x) { if (fn === 'link' && x.p_action === 'stop') return window.__raw.call(a, fn, x); const r = await was.call(a, fn, x); if (fn === 'undo') throw new Error('انقطع'); return r; }; });
  await page.locator('[data-plk-kept] button').click(); await page.waitForTimeout(900); check((await text(page.locator('[data-plk-who]'))).includes('زياد الخطأ جديد') && (await text(page.locator('[data-plk-kept]'))) === '', 'ضاع رد التراجع بعد أن تم: النافذة تعرف أنه أُزيل', await text(page.locator('.modal')));
  check((await text(row)).includes('يحدّثها الآن هند النموذج'), 'ومن كان يحدّثها عاد في القائمة'); await cards(page, 'link', 'fail'); await pressOk(page); const who = (await LS(page)).individuals.find(p => p.name_ar === 'زياد الخطأ'); check(who && await peopleOf(page, 'w3') === `${who.id}:main`, 'والمحاولة التالية: واحد يحدّثها', await peopleOf(page, 'w3')); await ctx.close();
};
steps.y = async () => {
  const { page, ctx } = await open({ data: ORG }); await page.locator('[data-a="link-any"]').click(); await page.locator('#plk-q').fill('ماجد'); await page.locator('[data-plk-found] [data-k="pick"]').first().click(); const row = page.locator('.plk-card', { hasText: 'مبادرة بلا مسؤول' }); await row.locator('input').check();
  await page.evaluate(() => window.__manzuma.store.actCreate('card_people', { id: 'zz', item_id: 'w4', individual_id: 'p4', role: 'main' })); await page.waitForTimeout(400); await pressOk(page);
  check(await peopleOf(page, 'w4') === 'p4:main' && (await text(page.locator('[data-plk-err]'))).includes('تغيّر من يحدّث مبادرة بلا مسؤول') && (await text(row)).includes('يحدّثها الآن نورة الاختبار') && !(await row.locator('input').isChecked()), 'زميل اختار من يحدّثها: لا يُرفع بصمت', await text(page.locator('.modal')));
  await row.locator('input').check(); await row.locator('select').selectOption('main'); await pressOk(page); check(await peopleOf(page, 'w4') === 'p3:main', 'وإن اختاره بعد أن رآه يُحفظ'); await ctx.close();
};
/* علامة البوابة بعد محاولة فاشلة */
const gateTry = async () => { const o = await open(), { page } = o, f = page.locator('[data-form="w3"]'); await card(page, 'w3').locator('[data-a="form"]').click(); await f.locator('[data-d="done"]').fill('أنهينا'); await f.locator('[data-d="gate"]').check(); await cards(page, 'office_send', 'fail'); await f.locator('[type=submit]').click(); await page.waitForTimeout(600); return { ...o, f }; };
steps.z = async () => {
  const { page, ctx, f } = await gateTry(); await page.evaluate(() => { const st = window.__manzuma.store, s = JSON.parse(localStorage.manzuma_wb_v4); s.project_phases.find(p => p.id === 'k1').reported_on = '2027-01-10'; s.card_updates.push({ id: 'uz', item_id: 'w3', person_id: 'p2', channel: 'link', by_user: null, at: '2027-01-10T09:00:00.000Z', recs: [], gate_id: 'k1', gate_name: 'الوثائق', gate_on: '2027-01-09', gate_since: '2027-01-10', gate_state: 'pending', send_key: 'other' }); localStorage.manzuma_wb_v4 = JSON.stringify(s); return st.reload(); }); await page.waitForTimeout(600);
  check((await text(f.locator('[data-gate-note]'))).includes('وصل إغلاق «الوثائق» من قبل') && await f.locator('[data-d="gate"]').count() === 0, 'فشلت محاولتك ثم أبلغ غيرك: تُزال علامتك ويُقال'); await cards(page, 'office_send', 'ok'); await f.locator('[type=submit]').click(); await page.waitForTimeout(900);
  check((await LS(page)).card_updates.find(u => u.id === 'uz').gate_state === 'pending', 'ولا يُستبدل بلاغه'); await ctx.close();
};
steps['4'] = async () => {
  const { page, ctx, f } = await gateTry(); await page.evaluate(() => { const st = window.__manzuma.store, s = JSON.parse(localStorage.manzuma_wb_v4); s.project_phases = s.project_phases.filter(p => p.id !== 'k1'); localStorage.manzuma_wb_v4 = JSON.stringify(s); return st.reload(); }); await page.waitForTimeout(600);
  check((await text(f.locator('[data-gate-note]'))).includes('لم تعد البوابة في البطاقة') && await f.locator('[data-d="gate"]:checked').count() === 0, 'حُذفت البوابة: تُزال العلامة وبسببها'); await cards(page, 'office_send', 'ok'); await f.locator('[type=submit]').click(); await page.waitForTimeout(900); check(await f.count() === 0, 'ويُحفظ ما كُتب'); await ctx.close();
};
steps.r = async () => {
  const { page, ctx } = await open(), f = page.locator('[data-form="w3"]'), start = () => card(page, 'w3').locator('[data-a="form"]').click();
  await start(); await f.locator('[data-r="r6"]').check(); await f.locator('[type=submit]').click(); await page.waitForTimeout(900);
  await start(); check(await f.locator('[data-r="r6"]').isChecked(), 'العلامة المسجلة تظهر'); await f.locator('[data-r="r6"]').uncheck(); await f.locator('[value="yes"]').check(); await page.waitForTimeout(300);
  check(!(await f.locator('[data-r="r6"]').isChecked()), 'أزالها ثم أعيد الرسم: تبقى مزالة'); await ctx.close();
  const b = await open(), h = b.page.locator('[data-person="p1"] > header'); await h.locator('[data-a="link-new"]').click(); await pressOk(b.page, 700);
  await b.page.evaluate(() => { const c = navigator.clipboard; c.write = c.writeText = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError')); });
  await h.locator('[data-a="copy"]').click(); await b.page.waitForTimeout(500); const t = await toastsOf(b.page) + await b.page.locator('.modal').innerText(); check(!/denied/i.test(t) && /المتصفح منع النسخ/.test(t), 'رفض الحافظة يُقال بالعربية', t.slice(0, 200)); await b.ctx.close();
};
steps.m = async () => {
  const { page, ctx } = await open();   /* النافذة لا تُغلق برفض */
  await page.locator('[data-a="gate-back"]').first().click(); await page.locator('#modal-reason').fill('اتصل بي 0551234567'); await pressOk(page, 400);
  check(await modalOpen(page) === 1 && await page.locator('#modal-reason').inputValue() === 'اتصل بي 0551234567', 'سبب فيه جوال: تبقى النافذة بما كُتب');
  await cards(page, 'review', 'fail'); await page.locator('#modal-reason').fill('ينقص محضر'); await pressOk(page, 500); check(await modalOpen(page) === 1 && await page.locator('#modal-reason').inputValue() === 'ينقص محضر', 'وإن تعذّر الحفظ كذلك'); await ctx.close();
};
steps.n = async () => {
  const { page, ctx } = await open();   /* بوابة وُضعت علامتها ثم أُبلغ بها */
  await card(page, 'w3').locator('[data-a="form"]').click(); await page.locator('[data-form="w3"] [data-d="gate"]').check();
  await page.evaluate(() => window.__manzuma.store.actUpdate('project_phases', 'k1', { reported_on: '2027-01-10' })); await page.waitForTimeout(600);
  check((await text(page.locator('[data-form="w3"] [data-gate-note]'))).includes('فأُزيلت علامتك'), 'لا تنتقل العلامة إلى بوابة أخرى، ويُقال');
  await go(page, '#item?id=w3&tab=plan'); check((await page.locator('[data-reported]').getAttribute('href')) === PV && (await text(page.locator('[data-reported]'))) === 'بانتظار التأكيد', 'صفحة العمل: البوابة المُبلغ بها بانتظار التأكيد'); check((await text(page.locator('[data-updater]'))) === 'يحدّثها: هند النموذج', 'ومن يحدّث بطاقته', await text(page.locator('[data-updater]'))); await shot(page, 'work-1280'); await ctx.close();
};
steps.o = async () => {
  /* مجلس مؤرشف، ومجلس لا أراه */
  const arch = { ...FIXTURE, councils: FIXTURE.councils.map(c => (c.id === 'co1' ? { ...c, status: 'archived' } : c)) }; const { page, ctx } = await open({ data: arch }), r1 = req(page, 'r1');
  check((await text(r1)).includes('المجلس مؤرشف. استعده لتأكيد الأعضاء') && await r1.locator('[data-a="mem"], [data-a="mem-all"], [data-seat]').count() === 0, 'مجلس مؤرشف: يُقال قبل الضغط، بلا أزرار تأكيد', await text(r1)); await shot(page, 'archived-1280'); await ctx.close();
  const far = await open({ data: { ...FIXTURE, card_reqs: FIXTURE.card_reqs.map(r => (r.id === 'r1' ? { ...r, council_id: 'coX' } : r)) }, access: { role: 'editor', rows: [{ council_id: 'co1', role: 'editor' }], all_councils: false } }), fr = req(far.page, 'r1');
  check((await text(fr)).includes('المجلس خارج صلاحيتك') && await fr.locator('select[data-council], [data-a]').count() === 0, 'مجلس لا يراه المحرر: لا يُعرض «اختر المجلس»', await text(fr)); await far.ctx.close();
};
steps.p = async () => {
  const { page, ctx } = await open();   /* رد قديم من الخادم، و«من هو؟»، والحذف والدمج إن تعذّر السؤال */
  await page.evaluate(() => { const a = window.__manzuma.store.adapter; window.__cc = a.cardCall; a.cardCall = async (fn, x) => (fn === 'members' ? { ok: true, rows: x.p_rows.map(r => ({ entry: r.entry, ok: false, code: 'full', seats: 6 })), undo: null } : window.__cc.call(a, fn, x)); });
  const e3 = page.locator('[data-entry="e3"]'); await e3.locator('[data-a="mem"]').click(); await page.waitForTimeout(600); const was = (await text(e3)).includes('المقاعد الستة ممتلئة');
  await page.evaluate(async () => { const st = window.__manzuma.store, x = st.full.council_seats.find(y => y.individual_id === 'p3'); window.__manzuma.store.adapter.cardCall = window.__cc; await st.actUpdate('council_seats', x.id, { status: 'vacant', individual_id: null }); }); await page.waitForTimeout(600);
  check(was && !(await text(e3)).includes('ممتلئة') && await e3.locator('[data-a="mem"]').count() === 1, 'شغر مقعد بعد الرد: لا تبقى «ممتلئة»', `${was} ${await text(e3)}`);
  await page.locator('[data-entry="e2"] [data-a="mem-find"]').click(); await page.waitForTimeout(200); check(await page.locator('.modal [data-picker="person"] input[type="text"]').inputValue() === 'نوره الاختبار' && await page.locator('.modal [data-k="pick"][data-id="p4"]').count() === 1 && await page.locator('.modal select').count() === 0, '«من هو؟» يبحث بالاسم، لا قائمة طويلة'); await shot(page, 'find-1280');
  /* اختار ثم «غيّره» وكتب اسماً آخر: لا يُؤكَّد الأول، ويبقى ظاهراً */
  const who = page.locator('.modal [data-picker="person"]'), seats = async () => (await LS(page)).card_entries.find(e => e.id === 'e2').state; await who.locator('[data-k="pick"][data-id="p4"]').click(); await who.locator('[data-k="again"]').click(); check((await text(who.locator('.plk-who'))).includes('نورة الاختبار'), '«غيّره» في «من هو؟»: المختار يبقى ظاهراً', await text(who));
  await who.locator('input[type="text"]').fill('ماجد'); await shot(page, 'find-change-1280'); await pressOk(page, 600); check(await modalOpen(page) === 1 && await seats() === 'proposed' && (await toastsOf(page)).includes('اختر الاسم من النتائج'), 'واسم مكتوب لم يُختر: لا يُؤكَّد من سبقه', await seats());
  await page.locator('#modal-cancel').click(); if (await modalOpen(page)) await page.locator('#modal-cancel').click(); await page.waitForTimeout(300);
  await cards(page, 'ties', 'fail'); const merged = await page.evaluate(async () => { const st = window.__manzuma.store, p = (id) => st.full.individuals.find(x => x.id === id), R = await import('/js/resources-actions.js'); return R.mergeResource(st, 'ind', p('p1'), p('p4')); });
  check(merged === false && (await toastsOf(page)).includes('لم يُدمج') && (await LS(page)).individuals.some(p => p.id === 'p1' && !p.deleted_at), 'تعذّر التحقق: لا دمج');
  await go(page, '#workbench'); const pool = page.locator('.card-ind', { hasText: 'سالم' }).first(); await pool.locator('.gear-btn').click(); await page.locator('.gear-item[data-ga="del"]:visible').click(); await page.waitForTimeout(400);
  check(await modalOpen(page) === 0 && (await toastsOf(page)).includes('لم يُحذف'), 'ولا حذف'); await ctx.close();
  /* المحرر: من لا يعرف الروابط لا يُقال له «بلا رابط» إلا عمّا يكتبه */
  const vw = await open({ access: { role: 'viewer', rows: [{ council_id: 'co1', role: 'viewer' }], all_councils: false } }); check(!/الرابط:|تعذّر تحميل/.test(await vw.page.locator('[data-plc]').innerText()), 'القارئ: لا كلمة عن الروابط'); await vw.ctx.close();
};
steps.q = async () => {
  for (const w of [390, 360]) {
    const m = await open({ w, touch: true }), p = m.page, sum = p.locator('.plc-sum'), box = await sum.boundingBox(); TAG = `(q ${w})`;
    check(box.y < 700 && box.height >= 44 && /حدّث \d.*لم يُحدِّث \d.*بانتظار تأكيدك \d.*عوائق \d/.test(await text(sum)) && await sum.evaluate(e => parseFloat(getComputedStyle(e).fontSize)) >= 13, 'سطر الأعداد في أول الشاشة', J(box) + await text(sum));
    await sum.click(); await p.waitForTimeout(900); const y = await p.locator('#plc-side').evaluate(e => e.getBoundingClientRect().top); check(y >= 0 && y < 300 && (await at(p)) === 'plc-side', 'ويقفز إلى الملخص', String(y)); await shot(p, `summary-${w}`); await m.ctx.close();
  }
  TAG = '(q)'; const wide = await open(); check(!(await wide.page.locator('.plc-sum').isVisible()), 'وعلى الشاشة الواسعة الملخص بجانبها'); await wide.ctx.close();
};

/* ─── (1) البطاقات تتحدث وحدها: سطر جديد بلا حدث، والفعل بلا تحميل كامل، وتعذّر القراءة، وما وصل متأخراً ─── */
const comeBack = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const seesSoon = async (loc, ms = 8000) => { try { await loc.first().waitFor({ timeout: ms }); return true; } catch { return false; } };
const addUpdate = (page, id, done) => page.evaluate(([i, d]) => { const x = JSON.parse(localStorage.getItem('manzuma_wb_v4')); x.card_updates.push({ id: i, item_id: 'w3', person_id: 'p2', channel: 'link', at: `2027-01-11T07:0${i.slice(1)}:00.000Z`, done: d, recs: [] }); localStorage.setItem('manzuma_wb_v4', JSON.stringify(x)); }, [id, done]);
/* غلاف حول المحوّل: يعدّ التحميل الكامل، ويُسقط القراءة الصغيرة أو يحبسها عند الطلب */
const spy = (page) => page.evaluate(() => { const S = window.__manzuma.store, a = S.adapter, X = window.__x = { full: 0, small: 0, fail: false, hold: null };
  S.adapter = new Proxy(a, { get: (t, k) => (k === 'loadAll' ? (...p) => { X.full++; return t.loadAll(...p); } : k === 'loadCards' ? async (...p) => { X.small++; if (X.fail) throw new Error('سقط جدول'); const r = await t.loadCards(...p); if (X.hold) await X.hold; return r; } : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) }); });
steps['1'] = async () => {
  const { page, ctx } = await open();
  await page.waitForTimeout(5200);   /* مهلة ما بين قراءتين */
  await addUpdate(page, 'n1', 'وصل بلا حدث'); await page.waitForTimeout(400); check(!(await text(card(page, 'w3'))).includes('وصل بلا حدث'), 'قبل العودة: كما كانت');
  await comeBack(page); check(await seesSoon(card(page, 'w3').getByText('وصل بلا حدث')), 'سطر بلا حدث يظهر بعد العودة إلى التبويب');
  await go(page, '#councils'); await addUpdate(page, 'n2', 'وصل وهو في صفحة أخرى'); await go(page, PV); check(await seesSoon(card(page, 'w3').getByText('وصل وهو في صفحة أخرى')), 'وبعد فتح صفحة البطاقات');
  check(await page.evaluate(() => (window.__manzuma.store.full.project_phases || []).length) === FIXTURE.project_phases.length, 'والمراحل كلها باقية');

  await spy(page);
  const before = await page.evaluate(() => JSON.stringify(window.__manzuma.store.full.card_updates)); await page.waitForTimeout(5200);
  await page.evaluate(() => { window.__x.fail = true; }); await addUpdate(page, 'n3', 'لا يصل'); await comeBack(page); await page.waitForTimeout(600);
  check(await page.evaluate(b => window.__x.small === 1 && JSON.stringify(window.__manzuma.store.full.card_updates) === b, before), 'قراءة سقط فيها جدول لا تغيّر شيئاً');
  await page.evaluate(() => { window.__x.fail = false; });

  /* قراءة طويلة بدأت قبل التأكيد، ووصلت بعده */
  await page.waitForTimeout(5200); await page.evaluate(() => { let go; window.__x.hold = new Promise(r => { go = r; }); window.__x.go = go; }); await comeBack(page); await page.waitForTimeout(300); await page.evaluate(() => { window.__x.hold = null; });
  const b = card(page, 'w1').locator('[data-a="gate"]'); await b.click(); check(await seesSoon(page.locator('.toast', { hasText: 'أُكدت «تجهيز»' })) && await b.count() === 0, 'تأكيد البوابة يُرى');
  await page.evaluate(() => window.__x.go()); await page.waitForTimeout(500); check(await b.count() === 0 && await page.evaluate(() => window.__manzuma.store.full.project_phases.find(p => p.id === 'g1').status) === 'completed', 'وقراءة بدأت قبله لا تعيد القديم');
  check(await page.evaluate(() => window.__x.full) === 0, 'بلا تحميل كامل'); await undo(page); check(await b.count() === 1 && await page.evaluate(() => window.__x.full) === 0, 'و«تراجع» كذلك');
  await page.evaluate(() => { window.__x.fail = true; }); await b.click(); const t = page.locator('.toast', { hasText: 'حُفظ، ولم تتحدث الصفحة بعد' }); check(await seesSoon(t) && await b.count() === 1, 'حُفظ وتعذّرت القراءة: يُقال');
  await page.evaluate(() => { window.__x.fail = false; }); await t.getByRole('button', { name: 'حدّث الآن' }).click(); await page.waitForTimeout(600); check(await b.count() === 0 && await t.count() === 0, '«حدّث الآن» يحدّثها');
  await ctx.close();
};

/* ─── (2) بخادم وبث مزيفين: الشارة تقول الحال، والحدث لا يسرق المؤشر ─── */
async function served({ live = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', locale: 'ar-SA' }), uid = '00000000-0000-4000-8000-000000000001', F = structuredClone(FIXTURE);
  const DB = { wb_user_roles: [{ user_id: uid, role: 'owner', can_finance: true }], wb_items: [...F.projects, ...F.initiatives].map(r => ({ deleted_at: null, ...r })) }, X = { calls: [], sock: null, ch: {} };
  for (const [k, v] of Object.entries(F)) if (!['projects', 'initiatives', 'products', 'card_links'].includes(k)) DB['wb_' + k] = v;
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.route('**/config.js', async r => r.fulfill({ contentType: 'text/javascript', body: String(await readFile(join(ROOT, 'config.js'))).replace(/https:\/\/[a-z]+\.supabase\.co/, 'https://mock.invalid') }));
  await ctx.route('https://mock.invalid/**', async r => {
    const q = r.request(), u = new URL(q.url()), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey, x-client-info, content-type, accept-profile, content-profile, prefer, range', 'access-control-allow-methods': '*', 'content-type': 'application/json' };
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: H });
    const [, rpc, name] = u.pathname.match(/^\/rest\/v1\/(rpc\/)?(\w+)/) || []; X.calls.push(name); await new Promise(z => setTimeout(z, 30));
    if (X.down?.(name)) return r.abort('internetdisconnected');
    if (!name) return r.fulfill({ headers: H, body: '{}' });
    if (name === 'wb_card_review') { DB.wb_project_phases = DB.wb_project_phases.map(p => (p.id === 'g1' ? { ...p, status: 'completed', reported_on: null, done_on: '2027-01-08' } : p)); return r.fulfill({ headers: H, body: '{}' }); }
    if (rpc) return r.fulfill({ headers: H, body: name === 'wb_has_finance' ? 'true' : /count/.test(name) ? '0' : '[]' });
    let rows = DB[name] || [];
    for (const [k, v] of u.searchParams) rows = v.startsWith('eq.') ? rows.filter(z => String(z[k]) === v.slice(3)) : v === 'is.null' ? rows.filter(z => z[k] == null) : v === 'not.is.null' ? rows.filter(z => z[k] != null) : rows;
    const n = u.searchParams.get('limit'); if (n) rows = rows.slice(Number(u.searchParams.get('offset') || 0)).slice(0, Number(n));
    return r.fulfill({ headers: H, body: J(/pgrst.object/.test(q.headers().accept || '') ? rows[0] ?? null : rows) });
  });
  await ctx.routeWebSocket(/mock\.invalid/, ws => {
    if (!live) { ws.close(); return; }
    ws.onMessage(d => {
      const m = JSON.parse(d), arr = Array.isArray(m), [jr, ref, topic, ev, p] = arr ? m : [m.join_ref, m.ref, m.topic, m.event, m.payload];
      const out = (e, pl, r = null) => ws.send(J(arr ? [jr, r, topic, e, pl] : { join_ref: jr, ref: r, topic, event: e, payload: pl }));
      if (ev !== 'phx_join') { out('phx_reply', { status: 'ok', response: {} }, ref); return; }
      const pc = p.config.postgres_changes || []; X.ch[topic.replace('realtime:', '')] = (table, record) => out('postgres_changes', { ids: [pc.findIndex(x => x.table === table) + 1], data: { schema: 'public', table, type: 'INSERT', commit_timestamp: 'x', columns: Object.keys(record).map(k => ({ name: k, type: Array.isArray(record[k]) ? 'jsonb' : 'text' })), record, errors: null } });
      out('phx_reply', { status: 'ok', response: { postgres_changes: pc.map((x, i) => ({ id: i + 1, ...x })) } }, ref); out('system', { extension: 'postgres_changes', status: 'ok', message: 'Subscribed to PostgreSQL', channel: topic });
    });
  });
  const jwt = [{ alg: 'none', typ: 'JWT' }, { sub: uid, exp: 4102444800, role: 'authenticated' }, 'x'].map(x => Buffer.from(J(x)).toString('base64url')).join('.');
  await ctx.addInitScript(s => { if (!localStorage.getItem('sb-mock-auth-token')) localStorage.setItem('sb-mock-auth-token', s); }, J({ access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 9e6, expires_at: 4102444800, user: { id: uid, email: 'owner@example.test', aud: 'authenticated' } }));
  const page = await ctx.newPage(); page.on('pageerror', e => errors.push(`${TAG} ${e.message}`));
  await page.goto(`${base}/index.html${PV}`); await page.waitForSelector('[data-card]', { timeout: 20000 }); await page.evaluate(() => import('/js/components/hub-tabs.js').then(x => x.setNavMode('ops'))); await go(page, '#councils'); await go(page, PV); await page.waitForTimeout(800);
  return { page, ctx, DB, X, chip: () => page.locator('#conn-text').textContent() };
}
steps['3'] = async () => {
  const off = await served({ live: false }); check(await off.chip() === 'متصل', 'بلا بث: «متصل» وحدها', await off.chip());
  const b = card(off.page, 'w1').locator('[data-a="gate"]'); off.X.calls.length = 0; await b.click(); check(await seesSoon(off.page.locator('.toast', { hasText: 'أُكدت «تجهيز»' })) && await b.count() === 0, 'تأكيد البوابة');
  check(!off.X.calls.includes('wb_items') && off.X.calls.includes('wb_card_updates'), 'والمقروء بعده البطاقات وحدها', off.X.calls.join(' ')); await off.page.evaluate(() => window.__manzuma.store.reload()); check(await off.chip() === 'متصل', 'وبعد الفعل والتحميل الكامل لا «تحميل»', await off.chip()); await off.ctx.close();

  const { page, ctx, DB, X, chip } = await served(); check(await chip() === 'متصل · مزامنة حية', 'أكد الخادم القناتين: «مزامنة حية»', await chip());
  await card(page, 'w3').locator('[data-a="form"]').click(); const ta = page.locator('[data-form="w3"] textarea').first(); await ta.fill('أكتب نيابة عنه الآن'); await ta.evaluate(e => e.setSelectionRange(5, 5)); await page.waitForTimeout(2700);
  const row = { id: 'ev1', item_id: 'w3', person_id: 'p2', channel: 'link', at: '2027-01-11T07:30:00.000Z', done: 'وصل بحدث', recs: [] }; DB.wb_card_updates.push(row); X.ch['wb-cards']('wb_card_updates', row);
  check(await seesSoon(page.locator('.toast', { hasText: 'وصل تحديث جديد' })) && await page.locator('.toast', { hasText: 'من جهاز آخر' }).count() === 0, 'يُقال إن الجديد وصل، بلا الرسالة العامة');
  await page.waitForTimeout(900); check(await ta.evaluate(e => document.activeElement === e && e.selectionStart === 5 && e.value === 'أكتب نيابة عنه الآن') && !(await text(card(page, 'w3'))).includes('وصل بحدث'), 'والمؤشر والنص في مكانهما');
  await ta.evaluate(e => e.blur()); check(await seesSoon(card(page, 'w3').getByText('وصل بحدث')) && await page.locator('[data-form="w3"] textarea').first().inputValue() === 'أكتب نيابة عنه الآن', 'وبعد الخروج من الحقل تتحدث البطاقة، والنص باقٍ');
  await page.waitForTimeout(400); check(await page.locator('.toast', { hasText: 'وصل تحديث جديد' }).count() === 0, 'والرسالة تذهب مع الرسم');
  /* العودة من النوم: قراءة الروابط تسقط مرة. تبقى الروابط بأزرارها، والأفعال تعمل */
  await page.waitForTimeout(5200); const bar = page.locator('[data-a="link-new"]'), n = await bar.count(); X.down = (t) => /links_state/.test(t); X.calls.length = 0; await comeBack(page); for (let i = 0; i < 80 && !X.calls.some(t => /links_state/.test(t)); i++) await page.waitForTimeout(100); await page.waitForTimeout(500);
  check(X.calls.some(t => /links_state/.test(t)) && n > 0 && await bar.count() === n && await page.locator('[data-links-off]').count() === 0, 'تعذّرت قراءة الروابط في الخلفية: تبقى كما قُرئت', `${n} ${await bar.count()} ${X.calls.join(' ')}`);
  check(await page.evaluate(() => window.__manzuma.store.online), 'ولا يُعلن الانقطاع'); X.down = null;
  /* عادت الشبكة وسقط التحميل، ثم نجحت قراءة بعده */
  X.down = () => true; await page.evaluate(() => { dispatchEvent(new Event('offline')); dispatchEvent(new Event('online')); }); await page.waitForFunction(() => document.querySelector('#conn-text').textContent === 'تعذّر التحديث', null, { timeout: 30000 }).catch(() => {}); check(await chip() === 'تعذّر التحديث', 'سقط التحميل: يُقال', await chip());
  X.down = null; await comeBack(page); for (let i = 0; i < 120 && !/^متصل/.test(await chip()); i++) await page.waitForTimeout(100); check(/^متصل/.test(await chip()), 'وتذهب مع أول قراءة تنجح', await chip()); await ctx.close();
};
/* v6_119: بطاقة مجلس بأقسامها كلها */
const ANSWERS = (() => { const d = structuredClone(FIXTURE);
  Object.assign(d.projects[0], { card_partner: 'جمعية المثال', card_return_on: '2027-01-20' }); d.council_seats.push({ id: 's5', council_id: 'co1', seat_no: 5, title: 'عضو', individual_id: 'p4', status: 'proposed', status_at: AT, updated_at: AT });
  d.card_reqs.find(r => r.id === 'r2').offer_on = '2027-02-10';
  d.card_reqs.push(R('a1', 'w1', 'place', 'الوقت والمكان', 'g2', { sort_order: 3 }), R('a2', 'w1', 'docs', 'الوثائق', 'g2', { sort_order: 4 }), R('a3', 'w1', 'decision', 'اعتماد النموذج', 'g2', { sort_order: 5 }));
  const by = (id) => d.card_entries.find(e => e.id === id); Object.assign(by('e1'), { org: 'وزارة المثال' }); Object.assign(by('e3'), { stage: 'declined', org: 'شركة النموذج' }); Object.assign(by('d1'), { offer_seen: '2027-02-10' }); Object.assign(by('d2'), { offer_seen: '2027-02-10' }); Object.assign(by('d3'), { value_on: '2027-02-24', offer_seen: '2027-02-24' });
  d.card_entries.push(E('e5', 'r1', 'w1', 'confirmed', { individual_id: 'p4', seat_id: 's5', stage: 'declined', org: 'جامعة الاختبار', decided_at: AT }), E('v1', 'a1', 'w1', 'recorded', { time_text: '7:00 مساءً', value_text: 'القاعة الكبرى، الرياض' }), E('v2', 'a2', 'w1', 'recorded', { value_text: 'مكتب المشروع', value_on: '2027-01-25' }), E('v3', 'a3', 'w1', 'recorded', { choice: 'accepted', value_on: '2027-01-08', value_text: 'بالإجماع' }));
  Object.assign(d.card_updates[0], { blocker_with: null, blocker_from: 'إدارة الجهة' }); return d; })();
steps.A = async () => {
  for (const [w, touch] of [[1280, false], [390, true]]) {
    TAG = `(A ${w})`; const { page, ctx } = await open({ data: ANSWERS, w, touch }), m = req(page, 'r1'), dt = req(page, 'r2'), pl = req(page, 'a1'), dc = req(page, 'a3'), said = (l) => text(l), entry = async (id) => (await LS(page)).card_entries.find(e => e.id === id);
    const snap = async (name, l) => { if (SHOTS) { await l.scrollIntoViewIfNeeded(); await page.mouse.move(0, 0); await bare(true); await l.screenshot({ path: join(SHOTS, `${name}-${w}.png`) }); await bare(false); } };
    /* الصورة بلا شريط الجوال ولا رسالة فوقها */
    const bare = (on) => SHOTS && page.evaluate(o => { document.querySelector('#shot-css')?.remove(); for (const n of document.querySelectorAll('nav')) n.toggleAttribute('data-shot-off', o && getComputedStyle(n).position === 'fixed'); if (o) document.head.append(Object.assign(document.createElement('style'), { id: 'shot-css', textContent: '[data-shot-off], .toast, [class*=toast]{ visibility:hidden !important; } .plc-main *{ caret-color:transparent; }' })); }, on);
    /* الفعل بجانب نصه: في صفه نفسه على الشاشة الواسعة، وتحته مباشرة داخل صفه على الجوال */
    const beside = () => page.evaluate(() => [...document.querySelectorAll('[data-card="w1"] .plc-ent:not(.plc-wait) > .plc-acts')].filter(a => a.getBoundingClientRect().width).filter(a => { const r = a.getBoundingClientRect(), x = a.parentElement.querySelector('.plc-ent-t').getBoundingClientRect(); return innerWidth > 700 ? r.top > x.bottom || r.bottom < x.top || r.right > x.left + 1 || x.left - r.right > 24 : r.top - x.bottom > 12; }).length);
    const clipped = () => page.evaluate(() => [...document.querySelectorAll('[data-card="w1"] *')].filter(e => e.children.length === 0 && e.textContent.trim() && e.clientWidth && (e.scrollWidth > e.clientWidth + 1) && !['INPUT', 'SELECT', 'TEXTAREA', 'OPTION'].includes(e.tagName)).map(e => e.textContent.trim().slice(0, 40)));
    if (SHOTS) { await bare(w < 700); await page.screenshot({ path: join(SHOTS, `list-${w}.png`), fullPage: true }); await bare(false); }
    check(await beside() === 0, 'كل فعل بجانب نصه'); check(!(await clipped()).length, 'لا نص مقطوع', (await clipped()).join(' | ')); check(await overflow(page) <= 0, 'لا تمرير أفقي');
    const head = await said(card(page, 'w1').locator('[data-head]')); check(head.includes('التاريخ المقترح: الأربعاء 10 فبراير 2027') && head.includes('الشريك أو الجهة: جمعية المثال') && head.includes('تُعاد في: الأربعاء 20 يناير'), 'رأس ورقته للقراءة', head);
    check((await said(card(page, 'w1'))).includes('عائق من إدارة الجهة: لا مالك للبراند'), 'العائق: ممن');
    /* الأعضاء */
    const mt = await said(m); check(mt.includes('وزارة المثال') && mt.includes('جوابه: مؤكد') && mt.includes('لم يُسأل بعد'), 'الجهة والجواب', mt);
    check(await m.locator('[data-declined="e3"]').count() === 1 && await m.locator('[data-declined="e3"] [data-a="mem"]').count() === 0 && (await said(m.locator('[data-declined="e3"]'))).includes('معتذر'), 'المعتذر بلا خانة تأكيد');
    check((await said(page.locator('.plc-side'))).includes('اسمان في'), 'ولا يُعدّ مما ينتظر'); check(mt.includes('1 من 6 مقاعد') && mt.includes('اعتذر بعد التأكيد. فرّغ مقعده من صفحة المجلس'), 'من اعتذر بعد تأكيده: مقعده لا يُحسب، ورابط تفريغه', mt);
    await snap('members', m);
    /* اليوم المقترح */
    const dd = await said(dt); check(dd.includes('اليوم المقترح: الأربعاء 10 فبراير') && dd.includes('وافق على المقترح') && dd.includes('بدل 10 فبراير') && dd.includes('وافق عليه قبل تغيير المقترح'), 'اليوم المقترح وجوابه في كل حال', dd); await snap('dates', dt);
    await dt.locator('[data-e="d1"][data-a="day"]').click(); await page.waitForTimeout(700); check((await said(page.locator('.toast-undo').last())).includes('اختير 10 فبراير، وثُبّت في الخطة'), 'اختيار اليوم يقول إنه ثُبّت', await said(page.locator('.toast-undo').last())); await undo(page);
    /* التأكيد والإعادة */
    check((await said(pl)).includes('7:00 مساءً · القاعة الكبرى، الرياض') && (await said(req(page, 'a2'))).includes('يجهّزها: مكتب المشروع · جاهزة 25 يناير') && (await said(dc)).includes('اعتُمد · 8 يناير · بالإجماع'), 'الوقت والمكان، والوثائق، والقرار', await said(dc));
    check(await pl.locator('[data-a="ok"]').innerText() === 'تأكيد' && await pl.locator('[data-a="back"]').innerText() === 'أعده بسبب', 'الزران بجانبه'); await snap('place', pl); await snap('docs', req(page, 'a2')); await snap('decision', dc);
    if (SHOTS) { await bare(true); const a = await pl.boundingBox(), b = await dc.boundingBox(), y = await page.evaluate(() => scrollY); await page.screenshot({ path: join(SHOTS, `answers-${w}.png`), fullPage: true, clip: { x: Math.min(a.x, b.x) - 8, y: a.y + y - 8, width: a.width + 16, height: b.y + b.height - a.y + 16 } }); await bare(false); }
    await pl.locator('[data-a="ok"]').click(); await page.waitForTimeout(700); check((await said(pl)).includes('أكّده المكتب') && await pl.locator('[data-a="ok"]').count() === 0, 'بعد «تأكيد»: «أكّده المكتب»', await said(pl)); await undo(page); check(await pl.locator('[data-a="ok"]').count() === 1, 'و«تراجع» يعيده');
    await dc.locator('[data-a="back"]').click(); await reason(page, 'أرفق المحضر'); check((await said(dc)).includes('أعاده المكتب: أرفق المحضر'), '«أعده بسبب» والسبب ظاهر', await said(dc)); await undo(page); check(!(await said(dc)).includes('أعاده المكتب'), 'و«تراجع» عنها');
    /* تغيّر وقته وحده ونحن هنا: يُرفض بنصه */
    await page.evaluate(() => { const a = window.__manzuma.store.adapter, was = a.cardCall; a.cardCall = function (fn, x) { if (fn === 'decide') { a.cardCall = was; x = structuredClone(x); x.p_rows[0].seen.time = 'غيره'; } return was.call(a, fn, x); }; });
    await pl.locator('[data-a="ok"]').click(); await page.waitForTimeout(700); check((await page.locator('body').innerText()).includes('تغيّر المطلوب. حدّث الصفحة') && !(await entry('v1')).ok_at, 'تغيّر وقته: لا يُؤكد ما لم يره المكتب');
    /* القائمة */
    const l3 = req(page, 'r3'); await l3.locator('[data-a="ok-all"]').click(); await page.waitForTimeout(700); check((await entry('l1')).ok_at && (await entry('l2')).ok_at && await l3.locator('[data-a="ok-all"]').count() === 0, '«تأكيد القائمة» مرة لكل أسمائها'); await undo(page); check(!(await entry('l1')).ok_at, 'و«تراجع» عنها كلها');
    /* «حدّث نيابة عنه» */
    await card(page, 'w1').locator('[data-a="form"]').click(); const f = page.locator('[data-form="w1"]');
    check((await f.locator('[data-e="d1"][data-f="on"]').inputValue()) === '2027-02-10' && await f.locator('[data-a="f-offer"]').count() === 0 && await f.locator('[data-f="stage"]').first().locator('option').allInnerTexts().then(o => o.join() === 'لم يُسأل بعد,مؤكد,بانتظار الرد,معتذر'), 'حقوله: اليوم المقترح مختار، وأجوبة العضو الأربعة');
    await f.locator('[data-r="a3"][data-f="choice"]').selectOption('declined'); await page.waitForTimeout(300); check(await f.locator('[data-r="a3"][data-f="on"]').inputValue() === '', 'تغيّر القرار: يومه السابق يُفرَّغ');
    await f.locator('[type=submit]').click(); await page.waitForTimeout(400); check((await said(f)).includes('اختر يوم القرار'), 'ولا يُحفظ بلا يوم', await said(f)); await f.locator('[data-r="a3"][data-f="on"]').fill('2027-01-10');
    await f.locator('[data-r="a1"][data-f="time"]').fill(''); await f.locator('[data-r="a2"][data-f="on"]').fill('2027-01-28'); await f.locator('[value="yes"]').check(); await page.waitForTimeout(200); await f.locator('[data-d="blocker"]').fill('خطاب رسمي'); await f.locator('[data-d="from"]').fill('إدارة الجهة');
    check(await overflow(page) <= 0, 'النموذج: لا تمرير أفقي'); await snap('form', f); await f.locator('[type=submit]').click(); await page.waitForTimeout(900);
    const [v1, v2, v3, d2] = [await entry('v1'), await entry('v2'), await entry('v3'), await entry('d2')]; check(v1.time_text === null && v1.value_text === 'القاعة الكبرى، الرياض' && v2.value_on === '2027-01-28' && v2.value_text === 'مكتب المشروع' && v3.choice === 'declined' && v3.value_on === '2027-01-10' && v3.value_text === 'بالإجماع' && d2.offer_seen === '2027-02-10', 'مُسح الوقت وبقي المكان، وتغيّر يوم الوثائق والقرار، وما لم يُلمس كما كان', J([v1, v2, v3]));
    /* أُكد العضو من شاشة أخرى والنموذج مفتوح: يبقى ما لم يُحفظ باسمه وسببه */
    await card(page, 'w1').locator('[data-a="form"]').click(); await f.locator('[data-e="e1"][data-f="name"]').fill('سعد المعدّل'); await f.locator('[data-d="done"]').fill('تواصلنا'); await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('manzuma_wb_v4')); Object.assign(s.card_entries.find(e => e.id === 'e1'), { state: 'confirmed', name: null, title: null, individual_id: 'p2', seat_id: 's9' }); s.council_seats.push({ id: 's9', council_id: 'co1', seat_no: 6, individual_id: 'p2', status: 'proposed' }); localStorage.setItem('manzuma_wb_v4', JSON.stringify(s)); });
    await f.locator('[type=submit]').click(); await page.waitForTimeout(900); const kept = await said(page.locator('[data-form="w1"]')); check(kept.includes('سعد المعدّل') && kept.includes('لم يُحفظ: أكّده المكتب قبل وصوله'), 'ما لم يُحفظ يبقى باسمه وسببه', kept.slice(0, 300)); check((await said(card(page, 'w1'))).includes('تواصلنا'), 'وما عداه حُفظ');
    await page.locator('[data-form="w1"] [data-a="form-close"]').click(); await page.waitForTimeout(300);
    /* من اعتذر بعد التأكيد: يُفرَّغ مقعده من صفحة المجلس، فيخرج من البطاقة ويؤكد بديله */
    await m.locator('[data-out] a').click(); await page.waitForTimeout(900); check(/council\?id=co1/.test(page.url()), 'الرابط يفتح مقاعد المجلس', page.url());
    await page.evaluate(() => window.__manzuma.store.actUpdate('council_seats', 's5', { status: 'vacant', individual_id: null })); await go(page, PV); check(await m.locator('[data-out]').count() === 0, 'فُرّغ مقعده: خرج من البطاقة');
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('manzuma_wb_v4')); s.card_entries.find(e => e.id === 'e2').org = 'جهة وصلت الآن'; localStorage.setItem('manzuma_wb_v4', JSON.stringify(s)); }); await m.locator('[data-entry="e2"] [data-fresh]').click(); await page.waitForTimeout(900); check((await entry('e2')).state === 'proposed' && (await said(m.locator('[data-entry="e2"]'))).includes('تغيّرت بيانات هذا العضو') && (await said(m.locator('[data-entry="e2"]'))).includes('جهة وصلت الآن'), 'تغيّرت جهته وأنت هنا: لا يؤكد قبل أن تراها', await said(m.locator('[data-entry="e2"]')));
    await m.locator('[data-entry="e2"] [data-fresh]').click(); await page.waitForTimeout(900); check((await entry('e2')).state === 'confirmed', 'وبديله يؤكد مكانه');
    await ctx.close();
  }
  TAG = '(A)'; const past = structuredClone(ANSWERS); past.card_reqs.find(r => r.id === 'r2').offer_on = '2027-01-05'; const o = await open({ data: past }); check((await text(req(o.page, 'r2'))).includes('اليوم المقترح مضى'), 'مقترح مضى يومه: يُقال'); await o.ctx.close();
  const none = structuredClone(ANSWERS); none.card_entries = none.card_entries.filter(e => e.req_id !== 'r2'); const n = await open({ data: none, w: 320, touch: true }), np = n.page; check(await overflow(np) <= 0, '320px: لا تمرير أفقي');
  await card(np, 'w1').locator('[data-a="form"]').click(); const nf = np.locator('[data-form="w1"]'); await nf.locator('[data-a="f-offer"]').click(); await np.waitForTimeout(300); check(await nf.locator('[data-r="r2"][data-f="on"]').inputValue() === '2027-02-10' && await nf.locator('[data-a="f-offer"]').count() === 0 && await overflow(np) <= 0, '«المقترح مناسب» يملأ يومه، بضغطة على 320px');
  await nf.locator('[type=submit]').click(); await np.waitForTimeout(900); const ne = (await LS(np)).card_entries.find(e => e.req_id === 'r2'); check(ne?.value_on === '2027-02-10' && ne.offer_seen === '2027-02-10' && (await text(req(np, 'r2'))).includes('وافق على المقترح'), 'ويُحفظ موافقةً على المقترح', J(ne)); await n.ctx.close();
  const lead = await open({ data: ANSWERS, mode: 'lead' }); check(await lead.page.locator('[data-a="ok"]:visible, [data-a="back"]:visible, [data-a="ok-all"]:visible').count() === 0 && (await text(req(lead.page, 'a1'))).includes('القاعة الكبرى'), '«القيادة» تقرأ بلا أفعال'); await lead.ctx.close();
};
steps.C = async () => {
  const data = structuredClone(ANSWERS); Object.assign(data.card_entries.find(e => e.id === 'v2'), { state: 'returned', reason: 'من بالاسم؟', person_id: 'p2', decided_at: AT }); data.card_people.push({ id: 'cpC', item_id: 'w1', individual_id: 'p2', role: 'contributor', updated_at: AT });
  const { page, ctx } = await open({ data }), f = page.locator('[data-form="w1"]'), fld = (r, k) => f.locator(`[data-r="${r}"][data-f="${k}"]`), entries = async (r) => (await LS(page)).card_entries.filter(e => e.req_id === r && e.state !== 'withdrawn');
  await card(page, 'w1').locator('[data-a="form"]').click(); check((await text(f)).includes('أعاده المكتب إلى هند النموذج: من بالاسم؟'), 'ما أُعيد إلى غيره يُقال إلى من', (await text(f)).slice(0, 900));
  /* مسح كل الحقول ثم خطأ في حقل آخر ثم كتابة: ما يظهر هو ما يُحفظ */
  await fld('a1', 'time').fill(''); await fld('a1', 'text').fill(''); await f.locator('[data-d="done"]').fill('اتصل بي 0551234567'); await f.locator('[type=submit]').click(); await page.waitForTimeout(400);
  check(await fld('a1', 'time').inputValue() === '' && await fld('a1', 'text').inputValue() === '', 'بقي فارغاً بعد الخطأ'); await fld('a1', 'text').pressSequentially('قاعة جديدة'); check(await fld('a1', 'time').inputValue() === '', 'والكتابة لا تعيد الوقت الممسوح');
  await fld('a2', 'on').fill(''); await f.locator('[data-d="done"]').fill('تم'); await f.locator('[type=submit]').click(); await page.waitForTimeout(900);
  const [p1, d1] = [await entries('a1'), await entries('a2')]; check(p1.length === 1 && p1[0].value_text === 'قاعة جديدة' && !p1[0].time_text, 'المكان وحده يُحفظ كما ظهر', J(p1)); check(d1.length === 1 && d1[0].value_text === 'مكتب المشروع' && !d1[0].value_on, 'ومسح يوم وثائق كتبها غيره يبقى مسحاً', J(d1)); await ctx.close();
};
steps.B = async () => {
  const data = structuredClone(FIXTURE); data.card_reqs.push(R('a3', 'w1', 'decision', 'اعتماد النموذج', 'g2', { sort_order: 5 })); data.card_entries.push(E('v3', 'a3', 'w1', 'recorded', { value_text: 'اعتمدنا النموذج' }));
  const { page, ctx } = await open({ data, flags: { 'mw-local-cards': '118' } }), dc = req(page, 'a3'), t = await text(card(page, 'w1'));
  check(t.includes('اعتمدنا النموذج') && t.includes('عائق عند المكتب') && await page.locator('[data-a="ok"], [data-a="ok-all"], [data-head]').count() === 0, 'قاعدة v6_118: لا «تأكيد» ولا رأس، والقرار نص', t.slice(0, 300));
  await page.evaluate(() => { const a = window.__manzuma.store.adapter, was = a.cardCall; window.calls = []; a.cardCall = function (fn, x) { window.calls.push(fn); return was.call(a, fn, x); }; });
  await dc.locator('[data-a="back"]').click(); await reason(page, 'وضّح'); check((await text(dc)).includes('أعاده المكتب: وضّح') && (await page.evaluate(() => window.calls)).includes('return'), 'والإعادة بالدالة السابقة');
  await card(page, 'w1').locator('[data-a="form"]').click(); const f = page.locator('[data-form="w1"]'); await f.locator('[value="yes"]').check(); await page.waitForTimeout(200);
  check(await f.locator('[data-d="with"]').count() === 1 && await f.locator('[data-d="from"], [data-f="org"], [data-f="choice"], option[value="declined"]').count() === 0, 'والنموذج بحقوله السابقة وحدها'); await ctx.close();
};
/* يصل إلى القاعدة جواب من الرابط. live: وقرأته الصفحة وحدها */
const arrive = async (page, rows, { live = true, add = {} } = {}) => { await page.evaluate(async ([rs, more, lv]) => { const s = JSON.parse(localStorage.manzuma_wb_v4); for (const [id, x] of Object.entries(rs)) Object.assign(s.card_entries.find(e => e.id === id), x); for (const [t, xs] of Object.entries(more)) s[t].push(...xs); localStorage.manzuma_wb_v4 = JSON.stringify(s); if (lv) await (await import('/js/cards-live.js')).readCards(window.__manzuma.store); }, [rows, add, live]); await page.waitForTimeout(700); };
steps.D = async () => {
  for (const [w, touch] of [[1280, false], [390, true]]) {
    TAG = `(D ${w})`; const { page, ctx } = await open({ data: ANSWERS, w, touch }), f = page.locator('[data-form="w1"]'), fld = (r, k) => f.locator(`[data-r="${r}"][data-f="${k}"]`), entry = async (id) => (await LS(page)).card_entries.find(e => e.id === id), save = async () => { await f.locator('[type=submit]').click(); await page.waitForTimeout(1000); }, newer = f.locator('[data-newer="v1"]');
    await card(page, 'w1').locator('[data-a="form"]').click(); await fld('a1', 'time').fill('8 مساءً'); await fld('a1', 'time').blur();
    await arrive(page, { v1: { time_text: '9 مساءً', value_text: 'قاعة فندق الواحة' } });
    check((await text(newer)).includes('وصل جواب أحدث: 9 مساءً · قاعة فندق الواحة') && await fld('a1', 'text').inputValue() === 'قاعة فندق الواحة' && await fld('a1', 'time').inputValue() === '8 مساءً', 'وصل جواب والنموذج مفتوح: يُقال، وما لم يُلمس يتبعه', await text(f));
    if (SHOTS) { await newer.evaluate(e => e.scrollIntoView({ block: 'center' })); await page.screenshot({ path: join(SHOTS, `newer-${w}.png`) }); } check(await overflow(page) <= 0, 'لا تمرير أفقي');
    await save(); check(await f.count() === 1 && (await entry('v1')).time_text === '9 مساءً' && (await toastsOf(page)).includes('لم يُحفظ بعد: وصل جواب أحدث في براند المثال'), 'الحفظ يقف مرة'); check(await newer.evaluate(e => e.contains(document.activeElement)), 'والمؤشر عند السطر');
    await save(); const v = await entry('v1'); check(await f.count() === 0 && v.time_text === '8 مساءً' && v.value_text === 'قاعة فندق الواحة', 'ثم يُحفظ ما لمسه المكتب فوق آخر ما وصل', J(v));
    /* لم تقرأه الصفحة بعد: تقرؤه قبل الحفظ */
    await card(page, 'w1').locator('[data-a="form"]').click(); await fld('a2', 'text').fill('مكتب آخر'); await arrive(page, { v2: { value_text: 'إدارة الجهة', value_on: '2027-01-29' } }, { live: false });
    await save(); check(await f.count() === 1 && (await text(f.locator('[data-newer="v2"]'))).includes('إدارة الجهة'), 'وصل ولم تقرأه الصفحة: يقف كذلك', await text(f)); await f.locator('[data-newer="v2"] [data-a="f-take"]').click(); await page.waitForTimeout(300);
    check(await fld('a2', 'text').inputValue() === 'إدارة الجهة' && await f.locator('[data-newer]').count() === 0, '«خذ الجواب الأحدث» يعيد الحقول إليه'); await f.locator('[data-a="form-close"]').click(); await page.waitForTimeout(300); check(await f.count() === 0, 'ولا شيء باقٍ يُسأل عن تركه');
    /* قسم كان فارغاً */
    await arrive(page, { v1: { state: 'withdrawn' } }); await card(page, 'w1').locator('[data-a="form"]').click(); await fld('a1', 'time').fill('6 مساءً'); await fld('a1', 'time').blur();
    await arrive(page, {}, { add: { card_entries: [E('v9', 'a1', 'w1', 'recorded', { time_text: '9 مساءً', value_text: 'قاعة جديدة' })] } }); await save(); check((await entry('v9')).state === 'recorded' && (await entry('v9')).time_text === '9 مساءً', 'امتلأ القسم أثناء الكتابة: لا يُمحى جوابه'); await save();
    const live = (await LS(page)).card_entries.filter(e => e.req_id === 'a1' && e.state === 'recorded'); check(live.length === 1 && live[0].time_text === '6 مساءً' && live[0].value_text === 'قاعة جديدة', 'ومكانه يبقى بعد الحفظ', J(live)); await ctx.close();
  }
  /* الجواب القديم للقرار، وسطر مؤكد لُمس وعاد */
  TAG = '(D)'; const old = structuredClone(ANSWERS); Object.assign(old.card_entries.find(e => e.id === 'v3'), { choice: null, value_on: null, value_text: 'اعتمدنا النموذج' }); Object.assign(old.card_entries.find(e => e.id === 'v1'), { ok_at: AT, decided_by: 'u' });
  const a = await open({ data: old }), af = a.page.locator('[data-form="w1"]'), row = async (id) => (await LS(a.page)).card_entries.find(e => e.id === id); await card(a.page, 'w1').locator('[data-a="form"]').click();
  await af.locator('[data-r="a3"][data-f="choice"]').selectOption('accepted'); await a.page.waitForTimeout(200); await af.locator('[data-r="a3"][data-f="choice"]').selectOption(''); await af.locator('[data-r="a1"][data-f="time"]').fill('7:00 مساءًا'); await af.locator('[data-r="a1"][data-f="time"]').fill('7:00 مساءً'); await af.locator('[data-d="done"]').fill('راجعنا'); await af.locator('[type=submit]').click(); await a.page.waitForTimeout(1000);
  const [r3, r1] = [await row('v3'), await row('v1')]; check(await af.count() === 0 && r3.state === 'recorded' && r3.value_text === 'اعتمدنا النموذج', 'اختار قراراً ثم تركه: الجواب القديم باقٍ', J(r3)); check(!!r1.ok_at, 'وكتب حرفاً ومحاه: «أكّده المكتب» باقٍ');
  /* حُفظ وضاع الرد، ثم قُرئت البطاقة */
  const ups = async () => (await LS(a.page)).card_updates.filter(u => u.done === 'خبر الأسبوع').length; await arrive(a.page, { v2: { state: 'withdrawn' } }); await card(a.page, 'w1').locator('[data-a="form"]').click(); await af.locator('[data-d="done"]').fill('خبر الأسبوع'); await af.locator('[data-r="a2"][data-f="text"]').fill('مكتب جديد');
  await a.page.evaluate(() => { const A = window.__manzuma.store.adapter, was = A.cardCall; A.cardCall = async function (fn, x) { const r = await was.call(A, fn, x); if (fn === 'office_send') { A.cardCall = was; throw new Error('انقطع الاتصال'); } return r; }; });
  await af.locator('[type=submit]').click(); await a.page.waitForTimeout(1000); check(await af.count() === 1 && await ups() === 1, 'ضاع الرد: النموذج باقٍ'); await arrive(a.page, {}); await af.locator('[type=submit]').click(); await a.page.waitForTimeout(1000); check(await af.count() === 0 && await ups() === 1 && (await toastsOf(a.page)).includes('حُفظ تحديث براند المثال'), 'والحفظ بعده لا يكرره', String(await ups())); await a.ctx.close();
  /* أُعيد الجواب، فكتبه المكتب كما هو لأنه صحيح */
  for (const [w, touch] of [[1280, false], [390, true]]) { TAG = `(D2 ${w})`; const ret = structuredClone(ANSWERS); Object.assign(ret.card_entries.find(e => e.id === 'v1'), { state: 'returned', reason: 'تأكد من القاعة' });
    const { page, ctx } = await open({ data: ret, w, touch }), f = page.locator('[data-form="w1"]'), fld = (r, k) => f.locator(`[data-r="${r}"][data-f="${k}"]`), entry = async (id) => (await LS(page)).card_entries.find(e => e.id === id), save = async () => { await f.locator('[type=submit]').click(); await page.waitForTimeout(1000); }, form = () => card(page, 'w1').locator('[data-a="form"]').click();
    await form(); const t = await fld('a1', 'text').inputValue(); await fld('a1', 'text').fill(t + 'x'); await fld('a1', 'text').fill(t); await f.locator('[data-d="done"]').fill('تأكدنا'); await save(); check(await f.count() === 0 && (await entry('v1')).state === 'recorded', 'جواب أُعيد وكُتب كما هو: لم يعد معاداً', J(await entry('v1')));
    /* ضاع الرد ثم عُدّل حقل آخر */
    const news = async () => (await LS(page)).card_updates.filter(u => u.done === 'خبر الأسبوع').length; await form(); await f.locator('[data-d="done"]').fill('خبر الأسبوع'); await fld('a1', 'time').fill('8 مساءً');
    await page.evaluate(() => { const A = window.__manzuma.store.adapter, was = A.cardCall; A.cardCall = async function (fn, x) { const r = await was.call(A, fn, x); if (fn === 'office_send') { A.cardCall = was; throw new Error('انقطع الاتصال'); } return r; }; });
    await save(); await arrive(page, {}); await fld('a1', 'text').fill('قاعة أخرى'); await fld('a1', 'text').blur(); await arrive(page, { v3: { value_text: 'ملاحظة أخرى' } }); check(await f.locator('[data-newer]').count() === 0, 'ضاع الرد ثم كتب حقلاً: كلامه ليس «جواباً أحدث»');
    await save(); const v = await entry('v1'); check(await f.count() === 0 && v.time_text === '8 مساءً' && v.value_text === 'قاعة أخرى' && await news() === 1, 'ويُحفظ بضغطة واحدة، والتحديث مرة واحدة', `${await news()} ${J(v)}`);
    /* حُذف المطلوب والنموذج مفتوح */
    const drop = (id) => page.evaluate(async (q) => { const s = JSON.parse(localStorage.manzuma_wb_v4); s.card_reqs.find(r => r.id === q).deleted_at = new Date().toISOString(); localStorage.manzuma_wb_v4 = JSON.stringify(s); }, id);
    await form(); await fld('a1', 'time').fill('10 مساءً'); await fld('a2', 'text').fill('مكتب جديد'); await drop('a1'); await save(); const left = f.locator('[data-left]');
    check((await entry('v2')).value_text === 'مكتب جديد' && await left.count() === 1 && /«الوقت والمكان»: .*10 مساءً.*لم يُحفظ: لم يعد هذا مطلوباً/.test(await text(left)), 'حُذف المطلوب: يُحفظ غيره، وما كُتب فيه يُقال باسمه', await f.count() ? await text(f) : 'أُغلق'); check((await toastsOf(page)).includes('لم يُحفظ ما كتبته في «الوقت والمكان»'), 'والرسالة تقول ذلك', await toastsOf(page)); check(await overflow(page) <= 0, 'لا تمرير أفقي');
    if (SHOTS) { await left.evaluate(e => e.scrollIntoView({ block: 'center' })); await page.screenshot({ path: join(SHOTS, `gone-${w}.png`) }); }
    await fld('a2', 'text').fill('مكتب ثالث'); await drop('a2'); await save(); check((await text(left)).includes('مكتب ثالث') && !(await toastsOf(page)).includes('المطلوب غير موجود'), 'ولم يُكتب إلا فيه: لا يُرسل شيء', await text(f)); await ctx.close(); }
  /* طُبّق v6_119 والصفحة مفتوحة */
  const b = await open({ data: ANSWERS, flags: { 'mw-local-cards': '118' } }), on = () => b.page.evaluate(() => !!window.__manzuma.store.full.features.cardAnswers); const before = await on(); await b.page.evaluate(() => localStorage.removeItem('mw-local-cards')); await arrive(b.page, {}); check(!before && await on() && await b.page.locator('[data-head]').count() > 0, 'طُبّق v6_119 والصفحة مفتوحة: تعرفه بأول قراءة', `${before} ${await on()} ${await b.page.locator('[data-head]').count()}`); await b.ctx.close();
};
/* بطاقة بمجلسين لبوابة من شهرين، وقرار لم يُعتمد */
const TWO = (() => { const d = structuredClone(ANSWERS); d.councils.push({ id: 'co2', name_ar: 'مجلس الأمناء', icon: '🏛', color: '#8B6914', sort_order: 20, is_active: true, status: 'active', seat_count: 6 });
  Object.assign(d.project_phases.find(p => p.id === 'g2'), { end_date: '2027-03-31' }); d.card_reqs.find(r => r.id === 'r2').offer_on = '2027-02-04'; Object.assign(d.card_entries.find(e => e.id === 'v3'), { choice: 'declined', value_text: 'الميزانية أعلى من الحد' });
  d.card_reqs.push(R('b1', 'w1', 'members', 'أعضاء مجلس الأمناء', 'g2', { council_id: 'co2', sort_order: 6 }), R('b2', 'w1', 'dates', 'موعد انعقاد الأمناء', 'g2', { offer_on: '2027-02-18', sort_order: 7 }), R('b3', 'w2', 'place', 'الوقت والمكان', 'h1', { sort_order: 3 }));
  d.card_entries.push(E('n1', 'b1', 'w1', 'proposed', { name: 'عضو أول', stage: 'agreed', channel: 'office' }), E('n2', 'b1', 'w1', 'proposed', { name: 'عضو ثان', stage: 'agreed' }), E('o1', 'b2', 'w1', 'proposed', { value_on: '2027-03-10' }), E('q1', 'b3', 'w2', 'recorded', { time_text: '5 مساءً' })); return d; })();
steps.E = async () => {
  for (const [w, touch] of [[1280, false], [390, true]]) {
    TAG = `(E ${w})`; const { page, ctx } = await open({ data: TWO, w, touch }), side = page.locator('.plc-side'), last = async () => text(page.locator('.toast-undo').last()), focus = () => page.evaluate(() => document.activeElement?.closest('[data-card]')?.dataset.card || document.activeElement?.tagName);
    const t = await text(side); check(t.includes('اسمان في «أعضاء المجلس التأسيسي» · براند المثال') && t.includes('اسمان في «أعضاء مجلس الأمناء» · براند المثال'), 'بمجلسين: كل سطر باسم مطلوبه', t); await side.locator('[data-go-req="b1"]').click(); await page.waitForTimeout(900); check(await page.evaluate(() => document.activeElement?.dataset.req) === 'b1', 'والضغط عليه ينقل إلى قسمه');
    const y = await req(page, 'b1').evaluate(e => e.getBoundingClientRect().top); check(y >= 40 && y < 500, 'وعنوانه ظاهر', String(y)); if (SHOTS) await page.screenshot({ path: join(SHOTS, `two-${w}.png`) });
    check((await text(req(page, 'b1').locator('[data-entry="n1"]'))).includes('أضافه المكتب نيابة عن د. سالم المثال') && (await text(req(page, 'b1').locator('[data-entry="n2"]'))).includes('أضافه د. سالم المثال'), 'ما كتبه المكتب نيابة عنه يُقال');
    /* الأيام: البوابة بعد تأكيد أول يوم */
    await req(page, 'r2').locator('[data-e="d1"][data-a="day"]').click(); const sure = page.locator('#modal-confirm'); await sure.waitFor(); check((await text(page.locator('.modal'))).includes('وافق على هذا اليوم قبل أن يتغيّر المقترح، وقد سُئل من جديد. تختاره؟') && await page.locator('.toast-undo').count() === 0, 'v6_120: جواب عن مقترح تغيّر يُسأل عنه قبل اختياره، ولا يُكتب شيء قبلها'); await sure.click(); await page.waitForTimeout(800); check((await last()).startsWith('براند المثال: اختير 10 فبراير'), 'رسالة اليوم باسم البطاقة', await last());
    const d2 = await text(req(page, 'b2')); check(!d2.includes('خارج شهر الخطة') && d2.includes('البوابة الآن على 10 فبراير، آخر يوم مؤكد'), 'يوم المجلس الثاني ليس «خارج شهر الخطة»', d2);
    /* الرأس: موعد كل مجلس باسمه، وما في المجلس الواحد لا ينكسر بين سطرين (U+00A0) */
    const hd = card(page, 'w1').locator('[data-head]'), raw = (await hd.textContent()); check((await text(hd)).replace(/\u00a0/g, ' ').includes('التاريخ: التأسيسي: 10 فبراير · الأمناء: 18 فبراير (مقترح)') && raw.includes('الأمناء:\u00a018\u00a0فبراير'), 'الرأس يسمّي موعد كل مجلس', raw);
    const fit = await hd.evaluate(e => e.scrollWidth - e.clientWidth); check(fit <= 0 && await overflow(page) <= 0, 'ولا يفيض', String(fit)); if (SHOTS) { await hd.evaluate(e => e.scrollIntoView({ block: 'center' })); await page.screenshot({ path: join(SHOTS, `head-${w}.png`) }); }
    /* القرار بجوابه */
    await req(page, 'a3').locator('[data-a="ok"]').click(); await page.waitForTimeout(800); const chipEl = req(page, 'a3').locator('h4 .plc-chip'); check((await last()).includes('براند المثال: أُكد جواب «اعتماد النموذج»: لم يُعتمد') && (await text(chipEl)) === 'لم يُعتمد · أكّده المكتب' && await chipEl.getAttribute('data-tone') === 'mute', 'تأكيد قرار لم يُعتمد يقول جوابه بلون محايد', `${await last()} | ${await text(chipEl)}`);
    await req(page, 'a1').locator('[data-a="ok"]').click(); await page.waitForTimeout(800); const one = await last(); await req(page, 'b3').locator('[data-a="ok"]').click(); await page.waitForTimeout(800); check(one.includes('أُكد «الوقت والمكان» في براند المثال') && (await last()).includes('أُكد «الوقت والمكان» في مشروع الجهات'), 'الرسالتان لبطاقتين لا تتشابهان', await last()); check(await page.locator('.toast-undo').count() === 2, 'ولا تبقى إلا آخر رسالتين', String(await page.locator('.toast-undo').count()));
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `toasts-${w}.png`) });
    /* المؤشر بعد كل إعادة بسبب */
    for (const [name, sel] of [['gate-back', '[data-card="w1"] [data-a="gate-back"]'], ['back', '[data-req="a2"] [data-a="back"]'], ['عضو', '[data-entry="n2"] [data-a="back"]'], ['days-back', '[data-req="b2"] [data-a="days-back"]'], ['reply', '[data-card="w1"] [data-a="reply"]']]) { await page.locator(sel).first().click(); await reason(page, 'راجعه'); const now = await focus(); await page.waitForTimeout(1500); check(await focus() === 'w1', `المؤشر يعود إلى البطاقة بعد ${name}`, `${now} ${await focus()}`); }
    await ctx.close();
  }
  TAG = '(E)'; const view = structuredClone(TWO); view.projects[0].card_return_on = '2027-01-10'; Object.assign(view.card_entries.find(e => e.id === 'd1'), { state: 'confirmed' });
  const v = await open({ data: view, access: { role: 'viewer', rows: [{ council_id: 'co1', role: 'viewer' }], all_councils: false } }), vt = await text(card(v.page, 'w1')); check(!/المقترح|فات موعد|تُعاد في/.test(vt) && vt.includes('الشريك أو الجهة'), 'القارئ: لا يوم مقترح ولا «فات موعد الإعادة»', vt); await v.ctx.close();
  const ed = await open({ data: TWO, access: { role: 'editor', rows: [{ council_id: 'co1', role: 'editor' }], all_councils: false } }), h = await text(req(ed.page, 'b1')); check(h.includes('المجلس خارج صلاحيتك') && !h.includes('بانتظارك'), 'قائمة خارج صلاحيته لا تنتظره', h); await ed.ctx.close();
};
for (const [k, fn] of Object.entries(steps)) { if (only && !only.includes(k)) continue; TAG = `(${k})`; console.log(TAG); try { await fn(); } catch (e) { check(false, 'توقف الفحص', e.message.split('\n').slice(0, 3).join(' ')); } }
check(!errors.length, 'لا أخطاء JavaScript', errors.slice(0, 4).join(' | '));
await browser.close(); server.close();
console.log(failures.length ? `\n✗ ${failures.length} من ${checks}\n${failures.join('\n')}` : `\n✓ cards.e2e: ${checks} فحصاً`);
process.exit(failures.length ? 1 : 0);
