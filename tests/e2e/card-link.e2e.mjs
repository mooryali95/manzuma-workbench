/**
 * tests/e2e/card-link.e2e.mjs · صفحة الجوال /card (v6.118)، بأسماء مخترعة وخادم مزيّف بشكل القاعدة.
 * بعرضي 360 و390 (isMobile + hasTouch) وبسياسة CSP الحقيقية من _headers:
 *  الأعضاء (إضافة، تعديل، حذف، مكرر، مُعاد، مؤكد)، المواعيد المقترحة (1–3، مكرر، مضى، خارج الشهر، بعد الاختيار)، القائمة، العلامة، البوابة،
 *  الإرسال مرة واحدة: الرد الضائع بالمفتاح نفسه، والتعديل بعده بمفتاح جديد، ودون اتصال، والرابط الموقوف والمنتهي، والاسم الخبيث، ورفض الجوال،
 *  ولا هدف أصغر من 44، ولا تمرير أفقي، وaxe بلا مخالفات.
 *   node tests/e2e/card-link.e2e.mjs      (playwright وaxe-core؛ PW_CHROMIUM لمتصفح محلي؛ SHOTS=<مجلد> للصور)
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
import { addDays, riyadhToday } from '../../js/dates.js';

const ROOT = normalize(join(import.meta.dirname, '..', '..')), SHOTS = process.env.SHOTS || '', FONTS = process.env.CARD_FONTS || '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf' };
const CSP = (await readFile(join(ROOT, '_headers'), 'utf8')).match(/Content-Security-Policy: (.+)/)[1];
const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (path === '/card') path = '/card.html';
  const base = path.startsWith('/__f/') && FONTS ? FONTS : ROOT, p = normalize(join(base, base === FONTS ? path.slice(5) : path));
  if (!p.startsWith(base + sep)) { res.writeHead(403).end(); return; }
  try { res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream', 'content-security-policy': CSP }).end(await readFile(p)); } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, 'localhost', r));
const URL0 = `http://localhost:${server.address().port}/card`, TOKEN = 'a'.repeat(64);
const AXE = process.env.AXE || createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const exe = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
const today = riyadhToday(), plus = (n) => addDays(today, n), first = (iso) => iso.slice(0, 7) + '-01', end = (iso) => addDays(first(addDays(first(iso), 32)), -1);
const next = addDays(end(today), 1);   /* أول الشهر القادم */
const ok = (m) => console.log('✓ ' + m);

/* ─── خادم مزيّف: يحفظ كما تحفظ wb_card_write بقدر ما تراه الصفحة ─── */
const XSS = '<img src=x onerror="window.__x=1">أ';
function world() {
  const entry = (n, x) => ({ id: `10000000-0000-4000-8000-0000000000${n}`, mine: true, ...x }), req = (id, kind, title, x = {}) => ({ id, kind, title, gate: 'g1', needed: null, filled: null, fixed: null, closed: null, entries: [], ...x });
  const gates = (p, names) => names.map((name, i) => { const s = i ? first(addDays(next, 31 * (i - 1) + 3)) : first(today); return { id: p + (i + 1), name, start: s, end: end(s), when: null, status: 'not_started', done_on: null, reported_on: null }; });
  return { ok: true, person: 'سالم التجريبي', today, until: plus(60) + 'T09:00:00+00:00', cards: [
    { id: 'k1', name: 'براند النخلة', type: 'brand', role: 'main', portfolio: 'محفظة التأسيس', owner: null, mine_at: null, carries: [{ name: 'مبادرة الواحة', type: 'initiative' }], updates: [], gates: gates('g', ['تجهيز', 'تأسيسي', 'تنفيذي', 'المشروع', 'التشغيل']),
      reqs: [req('r1', 'members', 'أعضاء المجلس التأسيسي', { needed: 6, filled: 1, fixed: 0, entries: [entry(11, { state: 'confirmed', name: 'ناصر المثال', title: 'رئيس', stage: 'approached', seat: 'invited' }), entry(12, { state: 'returned', name: XSS, title: 'عضو', stage: 'named', reason: 'اكتب الاسم الكامل' }), entry(13, { state: 'proposed', name: 'فهد المثال', title: 'نائب', mine: false })] }),
        req('r2', 'dates', 'موعد التأسيسي', { gate: 'g2' }), req('r3', 'list', 'قائمة الجهات'), req('r4', 'text', 'وثيقة التأسيس', { gate: 'g3' })] },
    { id: 'k2', name: 'مشاريع الواحات', type: 'project', role: 'contributor', portfolio: 'محفظة النمو', owner: 'ليلى المثال', mine_at: null, carries: [], updates: [], gates: gates('h', ['الاتفاق', 'البناء']),
      reqs: [req('s1', 'tick', 'التواصل معها', { gate: 'h1' }), req('s2', 'list', 'تسمية الدولتين', { gate: 'h1', needed: 2, filled: 0 }), req('s3', 'date', 'انعقاد اللقاء', { gate: 'h1' }), req('s4', 'نوع_جديد', 'نوع لا تعرفه الصفحة', { gate: 'h1' })] },
    { id: 'k3', name: 'مبادرة السدرة', type: 'initiative', role: 'main', portfolio: 'محفظة الرؤية', owner: null, mine_at: new Date().toISOString(), carries: [], updates: [], gates: gates('i', ['الفكرة']), reqs: [] }] };
}
function backend(w = world()) {
  const S = { w, bodies: [], keys: new Set(), mode: 'ok', skip: [], opens: 0 };
  S.apply = (b) => {
    if (S.keys.has(b.key)) return { ...w, again: true, skipped: [], sent_at: new Date().toISOString() };
    S.keys.add(b.key); const at = new Date().toISOString();
    for (const c of b.cards) {
      const k = w.cards.find(x => x.id === c.id), n = {}; k.mine_at = at;
      for (const e of c.entries || []) {
        const r = k.reqs.find(x => x.id === e.req); n[r.id] ??= { req: r.id, title: r.title, kind: r.kind, n: 0 };
        if ('closed' in e) { r.closed = e.closed; continue; }
        const old = r.entries.find(x => x.id === e.id); if (e.remove) { r.entries = r.entries.filter(x => x !== old); continue; }
        const { req: _, ...v } = e; n[r.id].n++;
        if (old) Object.assign(old, v, old.state === 'confirmed' ? {} : { state: ['members', 'dates'].includes(r.kind) ? 'proposed' : 'recorded', reason: undefined }); else r.entries.push({ ...v, mine: true, state: ['members', 'dates'].includes(r.kind) ? 'proposed' : 'recorded' });
      }
      for (const r of k.reqs) if (r.kind === 'dates' && n[r.id]?.n) r.entries = r.entries.filter(x => x.state !== 'returned');   /* الجديد يحل محل المُعاد */
      for (const r of k.reqs) if (r.kind === 'list') r.filled = r.entries.filter(x => x.state === 'recorded').length;
      if (c.gate) k.gates.find(g => g.id === c.gate.id).reported_on = today;
      if (Object.keys(c).length > 1) k.updates.unshift({ at, mine: true, by: w.person, channel: 'link', nothing: false, done: c.done, next: c.next, no_blocker: !!c.no_blocker, blocker: c.blocker?.text, with: c.blocker?.with, recs: Object.values(n), ...(c.gate ? { gate: k.gates.find(g => g.id === c.gate.id).name, gate_on: c.gate.on, gate_state: 'pending' } : {}) });
    }
    return { ...w, again: false, skipped: S.skip, sent_at: at };
  };
  S.route = async (route) => {
    const b = route.request().postDataJSON(); assert.equal(b.token, TOKEN); assert.ok(!route.request().url().includes(TOKEN)); assert.equal(route.request().headers().referer, undefined, 'لا يُذكر عنوان الصفحة');
    const send = (status, j) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(j) });
    if (b.action === 'open') S.opens++;
    if (S.mode === 'busy') return send(429, { ok: false, code: 'rate', error: 'طلبات كثيرة' });
    if (S.mode === 'link') return send(404, { ok: false, code: 'link', error: 'هذا الرابط لم يعد يعمل. اطلب رابطاً جديداً من المكتب.' });
    if (S.mode === 'down') return route.abort('internetdisconnected');
    if (b.action === 'open') return send(200, w);
    S.bodies.push(b);
    if (b.wrong) return send(200, { ok: true });
    if (S.mode === 'stale') { S.mode = 'ok'; w.cards[0].reqs = w.cards[0].reqs.filter(r => r.id !== 'r3'); return send(422, { ok: false, code: 'stale', error: 'x' }); }
    if (S.mode === 'refuse') { S.mode = 'ok'; return send(422, { ok: false, code: 'contact', error: 'لا تكتب رقم جوال أو بريداً في «تم»' }); }
    if (S.wait) await new Promise(go => setTimeout(go, S.wait));
    const out = S.apply(b); if (S.mode === 'lost') { S.mode = 'down'; return route.abort('connectionreset'); }
    return send(200, out);
  };
  return S;
}

async function setup(width, S = backend()) {
  const tag = (n) => `${width}-${n}`;
  const ctx = await browser.newContext({ viewport: { width, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'ar-SA', timezoneId: 'Asia/Riyadh', serviceWorkers: 'block' });
  const pg = await ctx.newPage(), errors = [], net = { quiet: false };
  pg.on('console', m => { if (m.type() === 'error' && !(net.quiet || /Failed to load resource/.test(m.text()))) errors.push(m.text()); }); pg.on('pageerror', e => errors.push(String(e)));
  pg.setDefaultTimeout(8000);
  await pg.route('**/functions/v1/card', S.route);
  const T = (sel) => pg.locator(sel), tap = (name, o = {}) => pg.getByRole('button', { name, ...o }).first().tap(), main = async () => (await T('#app').innerText()).replace(/\s+/g, ' ');
  const has = async (re) => { for (let i = 0; i < 40; i++) { if (re.test(await main())) return; await pg.waitForTimeout(50); } assert.match(await main(), re); };
  const check = async (n) => {
    if (FONTS) await pg.addStyleTag({ url: '/__f/font.css' }).catch(() => {});
    assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'تمرير أفقي: ' + n);
    const small = await pg.evaluate(() => [...document.querySelectorAll('button,input,textarea,a')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.height < 43.9 || r.width < 43.9); }).map(e => e.outerHTML.slice(0, 90))); assert.deepEqual(small, [], 'هدف صغير: ' + n);
    const font = await pg.evaluate(() => [...document.querySelectorAll('input,textarea')].filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).length); assert.equal(font, 0);
    if (!await pg.evaluate(() => !!window.axe)) await pg.evaluate(await readFile(AXE, 'utf8'));
    const v = await pg.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] })).violations.map(x => x.id + ': ' + x.nodes.map(y => y.target + ' ' + (y.any[0]?.message || '')).join(' | '))); assert.deepEqual(v, [], n);
    if (SHOTS) { await pg.evaluate(() => document.fonts.ready); await pg.screenshot({ path: join(SHOTS, tag(n) + '.png'), fullPage: true }); }
  };
  const last = () => S.bodies.at(-1), card = (b, id) => b.cards.find(c => c.id === id);
  return { S, ctx, pg, errors, net, T, tap, main, has, check, last, card };
}
for (const width of [390, 360]) {
  const { S, ctx, pg, errors, net, T, tap, main, has, check, last, card } = await setup(width);

  /* ─── الأولى ─── */
  await pg.goto(URL0 + '#' + TOKEN); await has(/سالم التجريبي/); await has(/بطاقتان لتحديثهما قبل اجتماع/); await has(/المالك يُسمّى/); await has(/أعاده المكتب: اكتب الاسم الكامل/);
  assert.equal(await pg.title(), 'بطاقتي · منظومة'); assert.equal(await pg.evaluate(() => navigator.serviceWorker?.controller ?? null), null);
  await check('01-list'); assert.ok(!(await pg.evaluate(() => JSON.stringify(localStorage))).includes(TOKEN), 'الرمز لا يُحفظ في الجوال');

  /* ─── الأعضاء ─── */
  await tap(/أعضاء المجلس التأسيسي/); await has(/1 من 6 مقاعد/); assert.equal(await pg.evaluate(() => window.__x), undefined); assert.ok((await main()).includes('<img src=x'), 'الاسم الخبيث نص'); assert.equal(await T('#app img').count(), 0);
  await check('02-members');
  assert.equal(await T('li', {}).filter({ hasText: 'ناصر المثال' }).getByRole('button', { name: /عدّل/ }).count(), 0, 'المؤكد لا يُعدَّل'); assert.equal(await T('li').filter({ hasText: 'فهد المثال' }).getByRole('button').count(), 0, 'سطر غيره للقراءة');
  for (const n of ['سعد الأول', 'ماجد الثاني']) { await T('#f-name').fill(n); await T('#f-title').fill('عضو'); await pg.getByRole('button', { name: 'أضف واكتب التالي' }).tap(); await has(new RegExp(n)); assert.equal(await pg.evaluate(() => document.activeElement.id), 'f-name'); }
  await T('#f-name').fill('خالد 0501234567'); await tap('أضف واكتب التالي'); await has(/لا تكتب رقم جوال/); await T('#f-name').fill('سعد  الاول'); await tap('أضف واكتب التالي'); await has(/أضفه مرة أخرى/); await tap('لا', { exact: true }); await T('#f-name').fill('');
  await tap('عدّل ماجد الثاني'); await T('#f-name').fill('ماجد المعدل'); await tap('احفظ التعديل'); await has(/ماجد المعدل/); await tap('احذف سعد الأول'); assert.ok(!(await main()).includes('سعد الأول'));
  await tap('احذف ' + XSS); await has(/حُذف/); await tap('أعد ' + XSS); await tap('سجّل أن ناصر المثال وافق'); await has(/وافق · لم يُرسل/);
  await T('#f-name').fill('اسم لم يُضف'); await pg.reload(); await has(/ماجد المعدل/); assert.equal(await T('#f-name').inputValue(), 'اسم لم يُضف', 'المسودة والنموذج يبقيان بعد التحميل');
  await tap('مرشح'); await check('03-members-draft');
  await tap('أرسل القائمة'); await has(/وصل تحديثك/); const b1 = last(); assert.deepEqual(b1.cards.map(c => c.id), ['k1'], 'هذه البطاقة وحدها');
  assert.deepEqual(b1.cards[0].entries.map(e => [e.name, e.title, e.stage].filter(Boolean).join()).sort(), ['agreed', 'اسم لم يُضف,named', 'ماجد المعدل,عضو']); assert.ok(!('next' in b1.cards[0]), 'لا «قادم» لمن أرسل القائمة وحدها'); await check('04-receipt');
  ok(`${width}: الأعضاء: إضافة وتعديل وحذف ومكرر ورفض جوال وحالة بعد التأكيد واسم خبيث`);

  /* ─── المواعيد المقترحة ─── */
  await tap('عُد إلى بطاقاتي'); await tap('افتح بطاقة براند النخلة'); await check('05-card'); await tap(/موعد التأسيسي/); await has(/يوم إلى ثلاثة أيام/);
  const d = (i, v) => T('#d' + i).fill(v), in1 = addDays(next, 9), in2 = addDays(next, 11), far = addDays(next, 70);
  await tap('أرسل', { exact: true }); await has(/لم تكتب شيئاً/);
  await d(0, in1); await has(/هـ/); await T('#n0').fill('بعد العصر'); await tap('أضف يوماً آخر'); await d(1, in1); await tap('أرسل', { exact: true }); await has(/اليوم نفسه مكتوب مرتين/);
  await d(1, plus(-3)); await tap('أرسل', { exact: true }); await has(/مضى/); await d(1, in2); await tap('أضف يوماً آخر'); await d(2, far); await has(/خارج شهر الخطة/); assert.equal(await pg.getByRole('button', { name: 'أضف يوماً آخر' }).count(), 0, 'ثلاثة على الأكثر');
  await check('06-dates'); const nb = S.bodies.length; await tap('أرسل', { exact: true }); await has(/وصل تحديثك/); assert.equal(S.bodies.length, nb + 1); assert.deepEqual(card(last(), 'k1').entries.map(e => [e.on, e.text]), [[in1, 'بعد العصر'], [in2, ''], [far, '']]); await has(/بانتظار المكتب/);
  const R2 = S.w.cards[0].reqs[1]; const id1 = R2.entries[0].id;
  await tap('عُد إلى بطاقاتي'); await tap('افتح بطاقة براند النخلة'); await tap(/موعد التأسيسي/); await T('#n0').fill('صباحاً'); await tap('احذف اليوم الثالث'); await tap('أرسل', { exact: true }); await has(/وصل تحديثك/); assert.deepEqual(card(last(), 'k1').entries.map(e => [e.id === id1, e.text, e.remove]), [[true, 'صباحاً', undefined], [false, undefined, true]], 'التعديل على السطر نفسه');
  /* أعادها المكتب، ثم اختار */
  R2.entries.forEach(e => { e.state = 'returned'; e.reason = 'كلها قبل السفر'; }); await pg.goto('about:blank'); await pg.goto(URL0 + '#' + TOKEN); await has(/أعاده المكتب: كلها قبل السفر/);
  R2.entries[0].state = 'confirmed'; R2.entries[1].state = 'unchosen'; S.w.cards[0].gates[1].end = in1; await pg.reload(); await tap('افتح بطاقة براند النخلة'); await tap(/موعد التأسيسي/); await has(/اختار المكتب/); await has(/ثُبّت موعداً لبوابة/); await has(/لم تُختر/); assert.equal(await pg.getByRole('button', { name: 'أرسل' }).count(), 0); await check('07-dates-chosen');
  ok(`${width}: المواعيد: 1–3، مكرر، مضى، خارج الشهر، تعديل، إعادة، اختيار`);

  /* ─── القائمة، والعلامة، واليوم، والنوع المجهول ─── */
  await pg.goBack(); await tap(/قائمة الجهات/); await T('#f-name').fill('جهة أولى'); await T('#f-text').fill('تواصل قديم'); await tap('أضف واكتب التالي'); await tap('اكتملت القائمة'); await check('08-list'); await tap('أرسل القائمة'); await has(/اكتملت القائمة: 1/); assert.deepEqual(card(last(), 'k1').entries.map(e => [e.name, e.text, e.closed]), [['جهة أولى', 'تواصل قديم', undefined], [undefined, undefined, true]]);
  await tap('عُد إلى بطاقاتي'); await T('.tick').filter({ hasText: 'التواصل معها' }).tap(); await has(/لم يُرسل/);
  await tap(/نوع لا تعرفه الصفحة/); await T('#v').fill('جواب نصي'); await pg.goBack(); await tap(/انعقاد اللقاء/); await T('#v').fill(plus(-1)); await check('09-date'); await pg.goBack(); await has(/أرسل الكل/); await check('10-list-draft');
  ok(`${width}: القائمة والعلامة واليوم، والنوع المجهول نص`);

  /* ─── أرسل الكل: يسمّي ما يُسجَّل «لا جديد»، ولا يمس ما حُدّث ─── */
  S.w.cards[0].mine_at = null; await pg.reload(); await tap(/أرسل الكل/); await has(/تُسجَّل «لا جديد» براند النخلة/); await has(/فلا تتغير مبادرة السدرة/); await check('11-confirm');
  /* الرد الضائع: وصل في الخادم وانقطع الرد */
  net.quiet = true; S.mode = 'lost'; await tap('أرسل', { exact: true }); await has(/لم يُرسل\. ما كتبته محفوظ في جوالك/); await check('12-failed'); const k1 = last().key; assert.deepEqual(last().cards.map(c => [c.id, Object.keys(c).length]), [['k1', 1], ['k2', 2]]);
  await tap('أعد الإرسال'); await has(/أعد الإرسال/); await pg.reload(); await has(/لا اتصال الآن/); assert.ok(!(await main()).includes('سالم'), 'لا اسم بلا فتح'); S.mode = 'ok'; await tap('أعد المحاولة'); await has(/لم يُرسل\. ما كتبته/);
  const ups = S.w.cards[1].updates.length; await tap('أعد الإرسال'); await has(/وصل تحديثك/); assert.equal(last().key, k1, 'الجسم نفسه بمفتاحه'); assert.equal(S.w.cards[1].updates.length, ups, 'لم يُحفظ مرتين'); net.quiet = false;
  ok(`${width}: الرد الضائع يُعاد بالمفتاح نفسه بعد تحميل الصفحة ولا يُحفظ مرتين`);

  /* ─── التحديث، والبوابة، والتعديل بعد رد ضائع ─── */
  await tap('عُد إلى بطاقاتي'); await has(/حدّثت كل بطاقاتك/); await tap('اكتب تحديث براند النخلة'); assert.equal(await T('#next').inputValue(), 'أعضاء المجلس التأسيسي'); await T('#done').fill('أُرسلت الدعوة'); await tap('يوجد عائق'); await tap('أرسل التحديث'); await has(/اكتب العائق/); await T('#blocker').fill('لا مالك'); await tap('مدير المحفظة');
  await tap(/أُغلقت بوابة «تجهيز»؟/); await T('#gate_on').fill(plus(2)); await tap('أرسل التحديث'); await has(/لا يكون بعد اليوم/); await T('#gate_on').fill(today); await T('#evidence').fill('محضر الاجتماع'); await check('13-update');
  net.quiet = true; S.mode = 'lost'; await tap('أرسل التحديث'); await has(/لم يُرسل/); S.mode = 'ok'; const k2 = last().key; await T('#done').fill('أُرسلت الدعوة ووصلت'); await tap('أعد الإرسال'); await has(/وصل تحديثك/); net.quiet = false; assert.notEqual(last().key, k2, 'تغيّر النص فتغيّر المفتاح'); assert.equal(card(last(), 'k1').done, 'أُرسلت الدعوة ووصلت'); assert.deepEqual(card(last(), 'k1').gate, { id: 'g1', on: today, evidence: 'محضر الاجتماع' }); assert.deepEqual(card(last(), 'k1').blocker, { text: 'لا مالك', with: 'manager' }); await has(/بانتظار تأكيد المكتب/);
  await tap(/عدّل ما أرسلت/); assert.equal(await T('#done').inputValue(), 'أُرسلت الدعوة ووصلت'); const n0 = S.bodies.length; await tap('أرسل التحديث'); await has(/لم تكتب شيئاً/); assert.equal(S.bodies.length, n0, 'ما لم يتغير لا يُرسل ثانية'); await T('#done').fill('أُرسلت ووصلت كلها'); await tap('أرسل التحديث'); await has(/وصل تحديثك/); assert.equal(S.bodies.length, n0 + 1);
  ok(`${width}: التحديث والعائق وبلاغ البوابة، والتعديل بعد رد ضائع بمفتاح جديد`);

  /* ─── رفض الخادم، والتغيّر عند المكتب ─── */
  await tap('عُد إلى بطاقاتي'); await tap('اكتب تحديث براند النخلة'); await T('#done').fill('اتصل ٠٥٠١٢٣٤٥٦٧'); await tap('أرسل التحديث'); await has(/لا تكتب رقم جوال أو بريداً في «تم»/); assert.equal(S.bodies.length, n0 + 1, 'لا يصل إلى الخادم'); await T('#done').fill('سليم'); S.mode = 'refuse'; await tap('أرسل التحديث'); await has(/لا تكتب رقم جوال/); assert.equal(await T('#done').inputValue(), 'سليم');
  await pg.goBack(); await tap('افتح بطاقة براند النخلة'); await tap(/قائمة الجهات/); await T('#f-name').fill('جهة ثانية'); await tap('أضف واكتب التالي'); S.mode = 'stale'; await tap(/أرسل القائمة/); await has(/سقط من مسودتك سطر واحد/); await tap(/اكتب تحديث براند النخلة/); assert.equal(await T('#done').inputValue(), 'سليم', 'بقي ما له مكان');
  await tap('أرسل التحديث'); await has(/وصل تحديثك/);

  /* ─── اكتملت القائمة: المقاعد كلها مؤكدة، وما زاد يختار منه المكتب ─── */
  const full = S.w.cards[0].reqs[0], was = { ...full }; Object.assign(full, { filled: 6, fixed: 6, entries: Array.from({ length: 6 }, (_, i) => ({ id: `20000000-0000-4000-8000-00000000000${i}`, mine: true, state: 'confirmed', name: `عضو المثال ${'أبجدهو'[i]}`, title: 'عضو', stage: 'agreed', seat: 'accepted' })) });
  await pg.reload(); await tap('افتح بطاقة براند النخلة'); await has(/اكتملت الأسماء/); await tap(/أعضاء المجلس التأسيسي/); await has(/6 من 6 مقاعد/); assert.equal(await T('.seats .f').count(), 6); await check('17-members-full');
  await T('#f-name').fill('اسم زائد'); await tap('أضف واكتب التالي'); await has(/الأسماء أكثر من المقاعد\. المكتب يختار/); await tap('أرسل القائمة'); await has(/وصل تحديثك/); assert.deepEqual(card(last(), 'k1').entries.map(e => e.name), ['اسم زائد']);
  Object.assign(full, was); ok(`${width}: القائمة المكتملة: 6 من 6، والاسم الزائد يصل والمكتب يختار`);

  /* ─── لست فلاناً، والموقوف والمنتهي (جواب واحد) ─── */
  await tap('عُد إلى بطاقاتي'); await tap(/لست سالم التجريبي/); await check('14-wrong'); await tap(/لست المقصود/); await has(/وصل بلاغك/); assert.equal(last().wrong, true); await pg.goBack();
  await tap('اكتب تحديث مشاريع الواحات'); await T('#done').fill('نص لم يصل'); S.mode = 'link'; await tap('أرسل التحديث'); await has(/هذا الرابط لم يعد يعمل/); assert.ok(!/سالم|النخلة|الواحات/.test(await main())); assert.equal(await pg.getByRole('button', { name: 'انسخ ما كتبت' }).count(), 1); await check('15-stopped');
  await pg.reload(); await has(/هذا الرابط لم يعد يعمل/); assert.ok(!/سالم|النخلة/.test(await main()));
  await pg.goto('about:blank'); await pg.goto(URL0); await has(/افتح الرابط كما وصلك من المكتب/); await check('16-nohash');
  assert.deepEqual(errors, [], 'أخطاء في الصفحة'); ok(`${width}: الرفض والتغيّر والموقوف وبلا رمز، بلا أخطاء ولا مخالفة CSP`);
  await ctx.close();
}
/* ─── ما كشفته المراجعة: كلٌّ في صفحة جديدة ─── */
for (const width of [390, 360]) {
  const fresh = async (fn, run) => { const S = backend(); fn?.(S.w); const x = await setup(width, S); await x.pg.goto(URL0 + '#' + TOKEN); await x.has(/سالم التجريبي/); await run({ ...x, S, k1: S.w.cards[0], k2: S.w.cards[1] }); assert.deepEqual(x.errors, []); await x.ctx.close(); };
  const id = (n) => `30000000-0000-4000-8000-00000000000${n}`;

  await fresh(null, async ({ S, pg, T, tap, main, has, last, card }) => {   /* اسم كُتب ولم يُضف، ثم أُرسل من شاشة أخرى */
    await tap('سجّل الأسماء'); await T('#f-name').fill('جهة أولى'); await tap('أضف واكتب التالي'); await T('#f-name').fill('جهة ثانية'); await pg.goBack(); await tap(/أرسل الكل/); await has(/يُرسل ما كتبته براند النخلة/); await tap('أرسل', { exact: true }); await has(/وصل تحديثك/);
    assert.deepEqual(card(last(), 'k1').entries.map(e => e.name), ['جهة أولى', 'جهة ثانية']);
    await tap('عُد إلى بطاقاتي'); await tap('افتح بطاقة براند النخلة'); await tap(/قائمة الجهات/); await T('#f-name').fill('جهة ثالثة'); await tap('عدّل جهة أولى'); await has(/جهة ثالثة/); assert.equal(await T('#f-name').inputValue(), 'جهة أولى', 'فتح «عدّل» لا يمحو ما كُتب');
    await pg.goBack(); await tap('اكتب التحديث'); await tap('أرسل التحديث'); await has(/وصل تحديثك/); assert.deepEqual(card(last(), 'k1').entries.map(e => e.name), ['جهة ثالثة'], '«عدّل» بلا تغيير ليس كتابة');
    await tap('عُد إلى بطاقاتي'); await tap('افتح بطاقة براند النخلة'); await tap(/قائمة الجهات/); await T('#f-name').fill('رقمه 0501234567'); await pg.goBack(); await pg.goBack(); const n = S.bodies.length; await tap(/أرسل الكل/); await has(/لا تكتب رقم جوال/); assert.equal(await T('#f-name').inputValue(), 'رقمه 0501234567'); assert.equal(S.bodies.length, n); assert.match(await main(), /قائمة الجهات/);
  });
  await fresh((w) => { w.cards[0].reqs[1].entries = []; }, async ({ pg, T, tap, has, last, card, k1 }) => {   /* يوم مُسوّد اختاره المكتب من غيره */
    const on = addDays(next, 9); await tap('اقترح الأيام'); await T('#d0').fill(on); k1.reqs[1].entries = [{ id: id(1), state: 'confirmed', on, mine: false }];
    await pg.reload(); await has(/اختار المكتب/); await pg.goBack(); await tap('اكتب تحديث براند النخلة'); await T('#done').fill('أُرسلت الدعوة'); await tap('أرسل التحديث'); await has(/وصل تحديثك/); assert.equal(card(last(), 'k1').done, 'أُرسلت الدعوة');
  });
  const three = (mine) => [1, 2, 3].map(i => ({ id: id(i), state: 'returned', reason: 'كلها قبل السفر', on: addDays(next, 7 + i), mine }));
  await fresh((w) => { w.cards[0].reqs[1].entries = three(true); }, async ({ T, tap, main, has, check, last, card }) => {   /* أُعيدت الثلاثة */
    await tap('اقترح الأيام'); await has(/ما لا تعدّله يسقط حين ترسل/); await T('#d0').fill(addDays(next, 15)); await tap('أضف يوماً آخر'); await has(/اليوم الثاني/); await T('#d3').fill(addDays(next, 16)); await check('18-dates-returned'); await tap('أرسل', { exact: true }); await has(/وصل تحديثك/); assert.equal(card(last(), 'k1').entries.length, 2);
    await tap('عُد إلى بطاقاتي'); assert.ok(!(await main()).includes('كلها قبل السفر')); await has(/بانتظار المكتب: موعد التأسيسي/);
  });
  await fresh((w) => { w.cards[0].reqs[1].entries = three(false); }, async ({ T, tap, has, last, card }) => {   /* وأيام شريكه المُعادة لا تحبسه */
    await tap('اقترح الأيام'); await has(/أعادها المكتب/); await T('#d0').fill(addDays(next, 15)); await tap('أرسل', { exact: true }); await has(/وصل تحديثك/); assert.equal(card(last(), 'k1').entries.length, 1);
  });
  await fresh(null, async ({ S, pg, T, tap, has, last, card, net }) => {   /* الكتابة أثناء الإرسال، والبلاغ المرسل، و«عدّل ما أرسلت» المتروك */
    await tap('اكتب تحديث براند النخلة'); await T('#done').fill('تم الأسبوع الأول'); await tap(/أُغلقت بوابة/); S.wait = 900; await tap('أرسل التحديث'); await has(/نرسل…/); assert.equal(await pg.evaluate(() => document.querySelector('main').inert), true); await pg.evaluate(() => document.querySelector('#done').focus()); await pg.keyboard.type('ضائع'); assert.equal(await T('#done').inputValue(), 'تم الأسبوع الأول'); await has(/وصل تحديثك/); S.wait = 0;
    await tap(/عدّل ما أرسلت/); await has(/البلاغ وصل\. لإلغائه كلّم المكتب/); assert.equal(await pg.getByRole('button', { name: 'ألغِ بلاغ الإغلاق' }).count(), 0); await pg.goBack(); await tap('عُد إلى بطاقاتي');
    await tap('سجّل الأسماء'); await T('#f-name').fill('جهة لاحقة'); await tap('أرسل القائمة'); await has(/وصل تحديثك/); assert.deepEqual(Object.keys(card(last(), 'k1')), ['id', 'entries'], 'القديم لا يُرسل مع الجديد');
    await tap('عُد إلى بطاقاتي'); await tap('اكتب تحديث مشاريع الواحات'); await tap(/أُغلقت بوابة/); assert.equal(await pg.getByRole('button', { name: 'ألغِ بلاغ الإغلاق' }).count(), 1, 'ما لم يُرسل يُلغى');
    /* لصق طويل يبقى كله ويُرفض بكلامه */
    await T('#done').fill('ب'.repeat(350)); assert.equal((await T('#done').inputValue()).length, 350); await tap('أرسل التحديث'); await has(/أطول من 300 حرفاً/); await T('#done').fill('قصير');
    /* عودة الشبكة لا تسحب المؤشر، والشريط بعد الفشل لا يغطي آخر الصفحة */
    net.quiet = true; S.mode = 'down'; await tap('أرسل التحديث'); await has(/لم يُرسل/); assert.equal(await pg.evaluate(() => document.querySelector('main').inert), false); await T('#done').focus(); await pg.evaluate(() => dispatchEvent(new Event('online'))); assert.equal(await pg.evaluate(() => document.activeElement.id), 'done');
    await pg.goBack(); await has(/لم يُرسل/); assert.ok(await pg.evaluate(() => { scrollTo(0, document.body.scrollHeight); const b = document.querySelector('footer button'), q = b.getBoundingClientRect(); return document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2) === b; }), 'الشريط يغطي «لست فلاناً»'); net.quiet = false;
  });
  await fresh((w) => { const [a, b] = w.cards; a.gates[0].status = 'completed'; a.updates = [{ at: new Date().toISOString(), mine: true, by: 'x', channel: 'link', recs: [], gate: 'تجهيز', gate_state: 'returned', gate_reason: 'أرسل المحضر' }]; b.reqs[0].entries = [{ id: id(1), state: 'recorded', mine: false }]; }, async ({ S, pg, T, tap, main, has, check }) => {
    assert.ok(!(await main()).includes('لم تُغلق بوابة'), 'البوابة أُغلقت بعدها'); await tap('افتح بطاقة مشاريع الواحات'); await has(/التواصل معها سجّله غيرك/); assert.equal(await pg.locator('button.tick').count(), 0); await check('19-tick-other');
    /* يوم حدث: لا قادم، ويُكتب من لوحة المفاتيح */
    await tap(/انعقاد اللقاء/); await T('#v').fill(plus(3)); await tap('أرسل', { exact: true }); await has(/اليوم لم يأتِ بعد/); assert.equal(S.bodies.length, 0);
    await T('#v').fill(''); await T('#v').focus(); await pg.keyboard.type('12122026'); const got = await T('#v').inputValue(); await has(/هـ/);
    await pg.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<input id="plain" type="date" aria-label="x">'); document.querySelector('#plain').focus(); }); await pg.keyboard.type('12122026'); assert.equal(got, await T('#plain').inputValue(), 'الخانة تُكتب كما تُكتب أي خانة تاريخ'); assert.equal(got, '2026-12-12');
  });
  /* ─── العودة إلى الصفحة: ما تغيّر عند المكتب يظهر، ولا يضيع ما كُتب ─── */
  const later = (pg) => ({ on: () => pg.clock.install({ time: new Date() }), back: async (sec) => { await pg.clock.fastForward(sec * 1000); await pg.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); dispatchEvent(new PageTransitionEvent('pageshow')); }); await pg.waitForTimeout(250); } });
  const answer = (w, reply) => { const k = w.cards[0], u = k.updates[0] || (k.updates.unshift({ at: new Date().toISOString(), mine: true, by: w.person, channel: 'link', nothing: true, recs: [] }), k.updates[0]); u.reply = reply; u.reply_at = new Date(Date.now() + 3600e3).toISOString(); };
  await fresh(null, async ({ S, pg, T, tap, main, has, net }) => {
    const L = later(pg); await L.on(); answer(S.w, 'رد في القائمة'); await L.back(30); assert.equal(S.opens, 1, 'لا قراءة قبل دقيقة'); assert.ok(!(await main()).includes('رد في القائمة'));
    await L.back(31); await has(/رد في القائمة/); assert.equal(S.opens, 2, 'قراءة واحدة لكل عودة');
    await tap('افتح بطاقة براند النخلة'); answer(S.w, 'رد في البطاقة'); await L.back(61); await has(/رد في البطاقة/); await pg.goBack();
    await tap('اكتب تحديث براند النخلة'); await T('#done').fill('تم اليوم'); await tap('أرسل التحديث'); await has(/وصل تحديثك/); answer(S.w, 'رد في الإيصال'); await L.back(61); await has(/وصل تحديثك.*رد في الإيصال/);
    /* تعذّر الشبكة وكثرة الطلبات لا يغيّران شيئاً */
    net.quiet = true; const was = await main(), n = S.opens; for (const mode of ['down', 'busy']) { S.mode = mode; await L.back(61); assert.equal(await main(), was); } assert.ok(S.opens > n); S.mode = 'ok'; net.quiet = false;
  });
  await fresh(null, async ({ S, pg, T, tap, main, has }) => {   /* المؤشر في حقل، ثم فيه ما لم يُرسل، ثم سقط مكانه */
    const L = later(pg); await L.on(); await tap('اكتب تحديث براند النخلة'); await T('#done').focus(); S.w.cards[0].name = 'براند النخلة الجديد'; await L.back(61); assert.equal(S.opens, 2); assert.equal(await pg.evaluate(() => document.activeElement.id), 'done'); assert.ok(!(await main()).includes('النخلة الجديد'));
    await pg.evaluate(() => document.activeElement.blur()); await pg.clock.runFor(500); await has(/براند النخلة الجديد/);
    await T('#done').fill('نص لم يُرسل'); await pg.evaluate(() => document.activeElement.blur()); S.w.cards[0].name = 'براند ثالث'; await L.back(61); await pg.clock.runFor(500); assert.equal(await T('#done').inputValue(), 'نص لم يُرسل'); assert.ok(!(await main()).includes('براند ثالث'), 'لا رسم فوق ما لم يُرسل');
    await pg.goBack(); await has(/براند ثالث/); await has(/فيها ما لم يُرسل/);
    S.w.cards = S.w.cards.slice(1); await L.back(61); await has(/فسقط من مسودتك سطر واحد/); assert.ok(!(await main()).includes('براند ثالث'));
  });
  await fresh(null, async ({ S, pg, T, tap, main, has }) => {   /* «عدّل ما أرسلت» بلا تغيير، والمكتب أكد البوابة */
    const L = later(pg); await L.on(); await tap('اكتب تحديث براند النخلة'); await T('#done').fill('تم اليوم'); await tap(/أُغلقت بوابة/); await tap('أرسل التحديث'); await has(/وصل تحديثك/); await tap(/عدّل ما أرسلت/); const n = S.bodies.length;
    S.w.cards[0].gates[0].status = 'completed'; await L.back(61); await pg.clock.runFor(500); assert.ok(!(await main()).includes('فسقط من مسودتك')); assert.equal(await T('#done').inputValue(), 'تم اليوم'); assert.equal(await T('#gate_on').count(), 0, 'القراءة وصلت');
    await tap('أرسل التحديث'); await has(/لم تكتب شيئاً بعد/); assert.equal(S.bodies.length, n, 'لا يُرسل مرتين'); await pg.goBack(); await tap('عُد إلى بطاقاتي'); await has(/سالم التجريبي/); assert.ok(!(await main()).includes('فيها ما لم يُرسل'));
  });
  await fresh(null, async ({ S, pg, T, tap, main, has, net }) => {   /* أُوقف الرابط وفي الصفحة ما لم يُرسل */
    const L = later(pg); await L.on(); net.quiet = true; await tap('اكتب تحديث براند النخلة'); await T('#done').fill('لا يضيع'); S.mode = 'link'; await L.back(61); await has(/هذا الرابط لم يعد يعمل/); assert.equal(await T('#done').inputValue(), 'لا يضيع'); assert.equal(await pg.evaluate(() => document.activeElement.id), 'done');
    await T('#done').fill(''); await L.back(61); await has(/هذا الرابط لم يعد يعمل/); assert.equal(await T('#done').count(), 0); assert.ok(!/النخلة/.test(await main()));
  });
  ok(`${width}: العودة إلى الصفحة: رد المكتب في القائمة والبطاقة والإيصال، ولا قراءة قبل دقيقة، ولا يضيع ما كُتب`);
  ok(`${width}: ما كشفته المراجعة: اسم لم يُضف، ويوم اختير، وأيام أُعيدت، والكتابة أثناء الإرسال، والبلاغ المرسل، واللصق الطويل، والشريط`);
}
await browser.close(); server.close(); console.log('تم');
