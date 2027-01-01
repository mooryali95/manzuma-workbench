/**
 * tests/e2e/card-link.e2e.mjs · صفحة صاحب البطاقة /card (v6.119)، بأسماء مخترعة وخادم مصغّر بقواعد القاعدة (fixtures/card-world.mjs).
 * بعرض 320 و360 و390 (لمس) وبسياسة CSP الحقيقية: القائمة والدليل والأقسام، والإيصال لكل بطاقة، واليوم الذي تغيّر، والمجلسان، وقاعدة v6_118، والطباعة بلا رمز.
 *   node tests/e2e/card-link.e2e.mjs      (playwright وaxe-core؛ CL_PART=look|fill|rev|old|print لقسم وحده)
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { NAME, TODAY, TOKEN, council, four, launch, project, req } from '../fixtures/card-page.mjs';

const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js'), PART = process.env.CL_PART || '', L = await launch(), on = (p) => !PART || PART === p;
let n = 0; const ok = (x) => { n++; console.log('✓ ' + x); };
const text = (pg, s) => pg.locator(s).first().innerText(), wait = (ms) => new Promise(r => setTimeout(r, ms));
const done = async (r) => { assert.deepEqual(r.net.errors, [], 'بلا أخطاء'); assert.deepEqual(r.net.bad, [], 'لا رمز في عنوان ولا طلب إلى الخارج'); await r.ctx.close(); };
/* لا قص ولا تمرير أفقي، وأهداف اللمس 44، والحقول 16، والنص 13 فأكثر، والحقل الفارغ من اليمين */
async function look(pg, name) {
  const bad = await pg.evaluate(() => {
    const out = [], W = document.documentElement.clientWidth, seen = (e) => { const r = e.getBoundingClientRect(); return r.width && r.height && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.sr') ? r : null; };
    if (document.documentElement.scrollWidth > W) out.push('تمرير أفقي ' + document.documentElement.scrollWidth);
    for (const e of document.querySelectorAll('#app *')) { const r = seen(e); if (!r || e.closest('svg') || e.closest('.steps.many')) continue; if (r.left < -1 || r.right > W + 1) out.push('خارج الشاشة ' + e.className); if (e.matches('.box,.sec,.bar,.cells>div,.opt,.btn,.step,.st,.fold,.tab') && e.scrollWidth > e.clientWidth + 1) out.push('مقصوص ' + e.className + ' ' + e.textContent.slice(0, 20));
      if (e.matches('button,input,textarea,summary') && (r.height < 43.9 || r.width < 43.9)) out.push(`هدف صغير ${Math.round(r.width)}×${Math.round(r.height)} ${e.textContent.slice(0, 20)}`); if (e.matches('input,textarea') && parseFloat(getComputedStyle(e).fontSize) < 16) out.push('حقل أصغر من 16');
      if (e.matches('input,textarea') && !e.value && e.type !== 'date' && getComputedStyle(e).direction !== 'rtl') out.push('حقل فارغ من اليسار ' + e.id);
      if ([...e.childNodes].some(x => x.nodeType === 3 && x.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13) out.push('نص أصغر من 13 ' + e.textContent.slice(0, 20)); }
    return [...new Set(out)];
  });
  assert.deepEqual(bad, [], name);
  await pg.evaluate(await (await import('node:fs/promises')).readFile(AXE, 'utf8')); const v = await pg.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map(x => x.id + ': ' + x.nodes.slice(0, 2).map(y => y.html.slice(0, 120)).join(' | '))); assert.deepEqual(v, [], 'axe ' + name);
}
const quietly = async (pg) => { await pg.evaluate(() => document.activeElement.blur()); await wait(500); };
const golds = (pg) => pg.evaluate(() => [...document.querySelectorAll('.btn.gold')].filter(e => { const r = e.getBoundingClientRect(); return r.height && r.top < innerHeight && r.bottom > 0; }).length);

if (on('look')) for (const width of [320, 360, 390]) {
  const h = width === 320 ? 568 : 780;
  let r = await L.open(four(), { width, height: h }), { pg } = r;
  assert.match(await text(pg, '#guide'), /ابدأ من هنا[\s\S]*براند الواحة[\s\S]*أُعيد إليك: أعضاء المجلس[\s\S]*اكتب الاسم كاملاً[\s\S]*حتى الأربعاء 20 يناير/);
  const names = await pg.locator('.cn').allInnerTexts(); assert.deepEqual(names, ['براند الواحة', 'مشروع المنصة', 'براند النخلة', 'مبادرة القراءة']);
  assert.match(await text(pg, '#c-b'), /المطلوب: التاريخ[\s\S]*حتى الأربعاء 13 يناير[\s\S]*0 من 5/); await look(pg, 'القائمة ' + width); assert.equal(await golds(pg), 1);
  await pg.click('#c-a'); await pg.waitForSelector('#steps'); await look(pg, 'المُعادة ' + width); assert.equal(await golds(pg), 1, 'فعل ذهبي واحد');
  for (const sel of ['[data-key="week"]', '#s-members', '#s-week']) if (await pg.locator(sel).count()) { await pg.locator(sel).first().scrollIntoViewIfNeeded(); await wait(120); assert.ok(await golds(pg) <= 1, 'ذهبي واحد عند ' + sel); }
  await pg.click('summary >> text=لاحقاً'); await pg.click('summary >> text=البوابات'); await look(pg, 'المطويات ' + width); await done(r);

  r = await L.open([council('b', 'براند النخلة')], { width, height: h }); pg = r.pg;
  const inView = await pg.evaluate(() => ['.gw', '.gl', '.gd', '#guide .btn'].map(s => { const b = document.querySelector(s).getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight - (document.querySelector('#bar').offsetHeight || 0); })); assert.deepEqual(inView, [true, true, true, true], 'المطلوب واليوم والزر في الشاشة الأولى');
  assert.match(await text(pg, '#guide'), new RegExp(`${NAME}، المطلوب منك[\\s\\S]*التاريخ[\\s\\S]*حتى الأربعاء 20 يناير`)); assert.match(await text(pg, 'footer'), /هذا الرابط لك وحدك[\s\S]*يعمل حتى[\s\S]*أبلغ المكتب/); assert.equal(await pg.locator('[data-do="back"]').count(), 0);
  await look(pg, 'بطاقة واحدة ' + width); await done(r);
}
if (on('look')) {
  ok('القائمة والبطاقة بعرض 320 و360 و390: بلا قص ولا تمرير أفقي، وaxe، وفعل ذهبي واحد، والمطلوب في الشاشة الأولى');
  const r = await L.open([council('b', 'براند النخلة')], { width: 320, height: 300 }), { pg } = r;
  await pg.locator('#s-members input').first().evaluate(e => e.focus()); await wait(250);
  const hit = await pg.evaluate(() => { const e = document.activeElement, b = e.getBoundingClientRect(), x = b.left + b.width / 2; return [document.elementFromPoint(x, b.top + b.height / 2) === e, document.elementFromPoint(x, b.bottom - 2) === e, document.body.classList.contains('typing')]; }); assert.deepEqual(hit, [true, true, true]); await done(r);
  ok('لوحة المفاتيح مفتوحة (320×300): الشريط سطر واحد ولا يغطي الحقل');
}

if (on('fill')) {
  const r = await L.open([council('b', 'براند النخلة'), project('c', 'مشروع المنصة')], { width: 390, height: 780 }), { pg, srv } = r;
  const name = () => pg.locator('.nm.open input').nth(0), org = () => pg.locator('.nm.open input').nth(1), ans = (x) => pg.locator('.nm.open .opt', { hasText: x }).click();
  await pg.click('#c-b'); await pg.click('#guide .btn'); await wait(150); assert.equal(await pg.evaluate(() => document.activeElement.dataset.do), 'accept', 'الزر يقف على أول ما ينقص');
  await pg.click('[data-do="alt"]'); await pg.evaluate(() => document.activeElement.blur()); await wait(450);
  await pg.fill('#s-place input >> nth=0', '7:00 مساءً'); await pg.evaluate(() => scrollTo(0, 2500)); await wait(200); await pg.click('#bar [data-do="send"]'); await wait(150);
  assert.match(await text(pg, '#s-dates'), /اختر اليوم البديل، أو اختر «المقترح مناسب»/); assert.equal(r.sends().length, 0); await look(pg, 'خطأ'); ok('«البديل» بلا يوم: رسالته في مكانها، ولا يُرسل');
  await pg.click('[data-do="accept"]'); assert.match(await text(pg, '[data-state="dates"]'), /محفوظ في جهازك/); assert.equal(await pg.locator('#s-dates .bad').count(), 0);
  await pg.fill('#s-place input >> nth=1', 'القاعة الكبرى، الرياض');
  for (let i = 1; i <= 6; i++) { await name().fill('عضو تجريبي ' + i); await org().fill('جهة ' + i); await ans(i === 2 ? 'بانتظار الرد' : 'مؤكد'); if (i < 6) await pg.click('.nm.open [data-do="next"]'); }
  assert.match(await text(pg, '[data-state="members"]'), /محفوظ في جهازك$/); await pg.click('.nm.open [data-do="next"]');
  assert.match(await pg.locator('.nm').nth(0).innerText(), /عضو تجريبي 1[\s\S]*جهة 1 · مؤكد/, 'السطر المطوي يعرض الجهة والجواب'); await look(pg, 'مملوءة');
  await pg.click('.nm >> nth=1 >> button'); await ans('معتذر'); assert.match(await text(pg, '[data-state="members"]'), /5 من 6/); assert.equal(await pg.locator('.nm.blank').count(), 1, 'اعتذار واحد يفتح سطراً واحداً'); await pg.click('.nm.blank button'); await name().fill('عضو بديل'); await ans('مؤكد'); ok('الأعضاء: سطر مفتوح واحد، والمعتذر يفتح مقعداً، والمطوي يعرض الجهة');
  await pg.fill('#s-docs input >> nth=0', 'مكتب المشروع'); await pg.locator('#s-docs input').nth(0).blur(); await wait(450); assert.match(await text(pg, '#guide'), /العائق[\s\S]*هل يمنعك شيء/, 'العائق قبل «أرسل»'); assert.doesNotMatch(await text(pg, '#guide'), /اكتملت/); assert.equal(await pg.locator('#bar [data-do="send"]:visible').count(), 1, 'وله أن يرسل الآن');
  await pg.click('#s-block [data-val="yes"]'); assert.equal(await pg.evaluate(() => document.activeElement.dataset.note), 'blocker'); await pg.fill('[data-note="blocker"]', 'خطاب رسمي'); await pg.fill('[data-note="from"]', 'إدارة الجهة');
  await pg.reload(); await pg.waitForSelector('#steps'); assert.match(await text(pg, '#steps'), /5 من 5/); assert.equal(await pg.inputValue('[data-note="from"]'), 'إدارة الجهة'); assert.match(await text(pg, '#guide'), /اكتملت ولم تُرسل[\s\S]*أرسل البطاقة/); ok('كل ما كُتب باقٍ بعد إعادة الفتح، واللوحة تقول: اكتملت ولم تُرسل');
  await pg.click('#guide [data-do="send"]'); await pg.waitForSelector('.arr'); const got = await text(pg, 'main');
  assert.match(await text(pg, 'h1'), /وصلت بطاقة براند النخلة/); assert.match(got, /العائق: خطاب رسمي · إدارة الجهة/); assert.match(got, /يردّ عليك: المكتب/); assert.match(got, /التالية عليك[\s\S]*مشروع المنصة[\s\S]*رابط الخطة/); assert.equal(await pg.locator('text=عدّل ما أرسلت').count(), 0); await look(pg, 'الإيصال');
  assert.equal(srv.live('bm').length, 7); assert.equal(srv.live('bd')[0].offer, '2027-02-04'); assert.ok(!JSON.stringify(r.net.calls.map(c => ({ ...c, token: '' }))).includes(TOKEN)); ok('الإيصال: ما وصل، ومن يرد، والتالية عليك');
  await pg.click('.guide [data-do="start"]'); await wait(150); assert.match(await text(pg, 'h1'), /مشروع المنصة/); await pg.goBack(); await wait(100); assert.match(await text(pg, 'h1'), /وصلت بطاقة براند النخلة/); await pg.goForward(); await wait(100); assert.match(await text(pg, 'h1'), /^مشروع المنصة/);
  await pg.fill('#s-ct textarea', 'https://example.org/plan'); await pg.click('[data-do="tick"]'); await pg.click('#s-block [data-val="no"]'); await pg.click('#bar [data-do="send"]:visible, #guide [data-do="send"]:visible'); await pg.waitForSelector('.arr'); assert.match(await text(pg, 'h1'), /مشروع المنصة/);
  await pg.goBack(); await wait(100); await pg.goBack(); await wait(100); assert.match(await text(pg, 'h1'), /وصلت بطاقة براند النخلة/, 'كل إيصال لبطاقته'); assert.match(await text(pg, '.arr'), /براند النخلة/); assert.doesNotMatch(await text(pg, '.arr'), /رابط الخطة/, 'وما فيه ما وصل منها وحدها'); ok('الرجوع لا يعرض إيصال بطاقة أخرى');
  await pg.click('text=عد إلى البطاقة'); await pg.waitForSelector('#s-week'); await pg.fill('[data-note="next"]', 'كتبته بعد الإيصال'); await pg.locator('[data-note="next"]').blur(); await wait(450); assert.equal(await pg.inputValue('[data-note="next"]'), 'كتبته بعد الإيصال'); assert.equal(await pg.inputValue('[data-note="done"]'), ''); assert.match(await text(pg, '#s-block'), /قلته|إن زال/);
  await done(r);

  /* اليوم المقترح تغيّر بعد جوابه */
  const q = await L.open([council('b', 'براند النخلة', { d: { offer: '2027-02-11', entries: [{ id: 'bd1', state: 'proposed', on: '2027-02-04', offer: '2027-02-04' }] } })]);
  assert.match(await text(q.pg, '#guide'), /تغيّر اليوم المقترح[\s\S]*11 فبراير[\s\S]*أجب عنه/); assert.match(await text(q.pg, '#s-dates'), /تغيّر اليوم المقترح. اختر من جديد[\s\S]*4 فبراير/); await look(q.pg, 'اليوم تغيّر');
  await q.pg.click('[data-do="alt"]'); assert.equal(await q.pg.inputValue('#s-dates input'), '2027-02-04'); await q.pg.click('#bar [data-do="send"]:visible'); await q.pg.waitForSelector('.arr'); assert.deepEqual([q.srv.live('bd')[0].on, q.srv.live('bd')[0].offer], ['2027-02-04', '2027-02-11'], 'الإصرار على يومه جواب جديد'); await done(q); ok('اليوم المقترح تغيّر: يُسأل من جديد، وله أن يصرّ على يومه');

  /* مجلسان: التبويب لا يتبدل وهو يكتب */
  const two = (x = {}) => council('b', 'براند النخلة', { head: { partner: null }, reqs: [req('bf', 'members', 'أعضاء المجلس الفقهي', { needed: 6, gate: 'g2', ...x })], m: { entries: [1, 2, 3, 4, 5].map(i => ({ id: 'bm' + i, state: 'proposed', name: 'عضو ' + i, stage: 'agreed' })) } });
  const w = await L.open([two({ entries: [{ id: 'bf1', state: 'returned', name: 'ناقص', stage: 'agreed', reason: 'الاسم كاملاً' }] })]); assert.match(await text(w.pg, '.cells'), /مجلسان: التأسيسي والفقهي/); assert.match(await text(w.pg, '.tab[aria-pressed="true"]'), /الفقهي/, 'يُفتح على ما أُعيد');
  await w.pg.locator('.nm.open input').nth(0).fill('الاسم الكامل المصحّح'); await w.pg.locator('.nm.open .opt').nth(1).click(); assert.match(await text(w.pg, '.tab[aria-pressed="true"]'), /الفقهي/);
  await w.pg.click('.tab >> nth=0'); await w.pg.locator('.nm.open input').nth(0).fill('العضو السادس'); await w.pg.locator('.nm.open .opt').nth(0).click(); assert.match(await text(w.pg, '.tab[aria-pressed="true"]'), /التأسيسي[\s\S]*6 من 6/, 'الجواب السادس لا يقلب التبويب'); await look(w.pg, 'مجلسان'); await done(w); ok('مجلسان: لا يتبدل التبويب إلا بضغطته');

  /* سجّله غيره */
  const o = await L.open([council('b', 'براند النخلة', { p: { entries: [{ id: 'x1', mine: false, state: 'recorded', time: '8:00 مساءً', text: 'قاعة غيره' }] } })]); assert.match(await text(o.pg, '#s-place'), /سجّله غيرك: 8:00 مساءً · قاعة غيره/); await o.pg.click('#s-place [data-do="mine"]'); await o.pg.fill('#s-place input >> nth=1', 'قاعة أخرى'); await o.pg.click('#bar [data-do="send"]:visible'); await o.pg.waitForSelector('.arr'); assert.deepEqual(o.srv.live('bp').map(e => [e.time, e.text]), [['8:00 مساءً', 'قاعة أخرى']]); await done(o);
  const o2 = await L.open([council('b', 'براند النخلة', { p: { entries: [{ id: 'x1', mine: false, state: 'returned', time: '8:00 مساءً', text: 'قاعة غيره', reason: 'الوقت غير مناسب' }] } })]); assert.match(await text(o2.pg, '#s-place'), /الوقت غير مناسب[\s\S]*سجّله غيرك: 8:00 مساءً/); await o2.pg.click('#s-place [data-do="mine"]'); await o2.pg.fill('#s-place input >> nth=0', ''); await o2.pg.click('#bar [data-do="send"]:visible'); await o2.pg.waitForSelector('.arr'); assert.deepEqual(o2.srv.live('bp').map(e => [e.time, e.text]), [[undefined, 'قاعة غيره']], 'الوقت الممسوح لا يعود من جواب غيره'); await done(o2); ok('جواب غيره يُرى ويُعدَّل بكل حقوله');

  /* لا جديد، والخبيث، والجوال، والمقصود غيره */
  const z = await L.open([project('c', '<img src=x onerror=alert(1)>', { card: { mine_at: null }, reqs: [] }), project('e', 'ب', { reqs: [] })]); for (const id of ['c', 'e']) { z.srv.write(id, 'المكتب', { id, no_blocker: true }, 'o' + id, 'office'); } await z.pg.reload(); await z.pg.waitForSelector('.cds'); assert.equal(await z.pg.locator('#app img').count(), 0);
  await z.pg.click('[data-do="askrest"]'); assert.match(await text(z.pg, '#ask'), /تُسجَّل «لا جديد» في/); assert.equal(z.sends().length, 0); await z.pg.click('[data-do="restall"]'); await z.pg.waitForSelector('.arr'); assert.equal(z.sends().length, 1); assert.equal((await text(z.pg, 'main')).split('سُجّل «لا جديد»').length, 3); await done(z); ok('«لا جديد في الباقي» يسمّي البطاقات ويسأل مرة');
  const p = await L.open([project('c', 'مشروع المنصة')]); await p.pg.fill('[data-note="done"]', 'اتصل 0551234567'); await p.pg.locator('[data-note="done"]').blur(); await wait(450); await p.pg.click('#bar [data-do="send"]:visible'); await wait(150); assert.match(await text(p.pg, '#s-week'), /لا تكتب رقم جوال/); assert.equal(p.sends().length, 0); await p.pg.click('footer .lk'); await p.pg.click('[data-do="wrong"]'); await p.pg.waitForSelector('text=وصل بلاغك'); await done(p);
  const k = await L.open([project('c', 'مشروع المنصة')]); k.net.link = 'هذا الرابط لم يعد يعمل. كلّم المكتب.'; await k.pg.fill('[data-note="done"]', 'نص لا يضيع'); await k.pg.click('#bar [data-do="send"]:visible'); await k.pg.waitForSelector('text=لم يعد يعمل'); assert.match(await text(k.pg, 'main'), /نص لا يضيع/); await done(k); ok('رقم الجوال يُرفض في مكانه، والرابط الموقوف يُبقي ما كُتب أمامه');
}

/* ─── مراجعة 704ffd5 ─── */
const ready = { card: { mine_at: '2027-01-04T08:00:00Z', updates: [{ at: '2027-01-04T08:00:00Z', mine: true, by: NAME, channel: 'link', no_blocker: true }] } }, sendIt = (pg) => pg.locator('#bar [data-do="send"]:visible, #guide [data-do="send"]:visible').first().click();
if (on('rev')) {
  for (const two of [false, true]) {   /* إرسال بعض البطاقة (8) */
    const r = await L.open([council('b', 'براند النخلة'), ...(two ? [project('c', 'مشروع المنصة')] : [])], { width: 320, height: 640 }), { pg } = r; if (two) await pg.click('#c-b'); await pg.click('[data-do="accept"]'); await pg.locator('#s-place input').nth(1).fill('القاعة'); await sendIt(pg); await pg.waitForSelector('.arr');
    assert.match(await text(pg, 'h1'), /^وصل ما كتبته في براند النخلة$/); assert.match(await text(pg, '#guide'), /بقي في هذه البطاقة: الأعضاء، الوثائق، العائق \(2 من 5\)[\s\S]*حتى الأربعاء 20 يناير[\s\S]*أكمل البطاقة/); assert.equal(await golds(pg), 1); assert.equal(await pg.locator('.btn.gold').count(), 1, 'البطاقة قبل غيرها'); if (two) assert.match(await text(pg, 'main'), /وبعدها «مشروع المنصة»/); await look(pg, 'إيصال ناقص');
    await pg.click('#guide [data-do="start"]'); await wait(150); assert.match(await text(pg, 'h1'), /^براند النخلة$/); assert.equal(await pg.evaluate(() => document.activeElement.closest('.sec').id), 's-members'); await done(r);
  }
  { const r = await L.open([council('b', 'براند النخلة'), project('c', 'مشروع المنصة')]), { pg } = r; await pg.click('#c-b'); await pg.fill('[data-note="done"]', 'خبر أول'); await pg.goBack(); await pg.click('#c-c'); await pg.fill('[data-note="done"]', 'خبر ثان'); await pg.goBack(); await pg.click('[data-do="sendall"]'); await pg.waitForSelector('.arr'); assert.equal(await text(pg, 'h1'), 'وصل ما كتبته'); assert.match(await text(pg, 'main'), /بقي في هذه البطاقة: التاريخ، المكان[\s\S]*بقي في هذه البطاقة: رابط الخطة، [\s\S]*\(0 من 3\)/); assert.equal(await pg.locator('.btn.gold').count(), 1); await look(pg, 'إيصال بطاقتين'); await done(r); }
  ok('إيصال بعض البطاقة: يقول ما بقي فيها أولاً، لبطاقة ولاثنتين');
  { /* قرار ينتظر (9، 19) */
    const r = await L.open([project('c', 'مشروع المنصة', { ...ready, reqs: [req('cx', 'decision', 'اعتماد النموذج', { gate: 'g1' })] })]), { pg, srv } = r; await pg.click('#s-cx [data-val="waiting"]'); assert.doesNotMatch(await text(pg, '#guide'), /اكتمل/); assert.match(await text(pg, '#guide'), /بقي قرار لم يصدر بعد/); assert.match(await text(pg, '#steps'), /1 من 2 أقسام مكتملة، وبقي قرار لم يصدر بعد/); await sendIt(pg); await pg.waitForSelector('.arr'); await pg.click('[data-do="go"][data-v="card"]');
    assert.match(await text(pg, '#guide'), /لا شيء عليك الآن[\s\S]*بقي قرار لم يصدر بعد/); assert.doesNotMatch(await text(pg, '#guide'), /كل ما طُلب منك/); await done(r);
    const w = await L.open([project('c', 'مشروع المنصة', { card: { mine_at: '2026-12-20T08:00:00Z', updates: [{ at: '2026-12-20T08:00:00Z', mine: true, channel: 'link', no_blocker: true }] }, reqs: [req('cx', 'decision', 'اعتماد النموذج', { gate: 'g1', entries: [{ id: 'x1', state: 'recorded', choice: 'waiting' }] })] })]); w.srv.page = ((f) => () => ({ ...f(), today: '2027-01-14' }))(w.srv.page); await w.pg.reload(); await w.pg.waitForSelector('#steps');
    assert.match(await text(w.pg, '#guide'), /هل صدر القرار؟ اعتماد النموذج/); assert.equal(await w.pg.getAttribute('#s-cx [data-val="waiting"]', 'aria-pressed'), 'false'); assert.match(await text(w.pg, '#s-cx [data-val="waiting"]'), /لا يزال لم يُقرَّر/); await look(w.pg, 'لا يزال لم يُقرَّر'); await w.pg.click('#s-cx [data-val="waiting"]'); assert.doesNotMatch(await text(w.pg, '#guide'), /هل صدر القرار/, 'جواب يُغلق سؤال هذا الأسبوع'); assert.equal(await w.pg.getAttribute('#s-cx [data-val="waiting"]', 'aria-pressed'), 'true'); await sendIt(w.pg); await w.pg.waitForSelector('.arr'); assert.equal(w.sends()[0].cards[0].entries[0].choice, 'waiting'); await done(w); ok('قرار لم يصدر: لا يُقال «اكتملت»، و«لا يزال لم يُقرَّر» يُغلق سؤال الأسبوع'); }
  { /* جواب يُرد (10) */
    const r = await L.open([council('b', 'براند النخلة', { d: { entries: [{ id: 'd1', state: 'proposed', on: '2027-02-04', offer: '2027-02-04' }] } })]), { pg } = r, at = pg.locator('#s-place input'); await at.nth(0).fill('7:00 مساءً'); await at.nth(1).fill('القاعة 0551234567'); await pg.locator('#s-docs input').nth(0).click(); const y = await pg.evaluate(() => document.activeElement.getBoundingClientRect().top); await wait(500);
    assert.match(await text(pg, '#s-place .bad'), /لا تكتب رقم جوال أو بريداً في «المكان»/); assert.ok(Math.abs(await pg.evaluate(() => document.activeElement.getBoundingClientRect().top) - y) < 2, 'الحقل الذي انتقل إليه لا يقفز'); await quietly(pg); assert.match(await text(pg, '#guide'), /الوقت والمكان[\s\S]*لا تكتب رقم جوال أو بريداً في «المكان»[\s\S]*صحّحه/); await look(pg, 'جواب يُرد');
    await pg.click('#guide [data-do="fill"]'); await wait(100); assert.equal(await pg.evaluate(() => document.activeElement.value), 'القاعة 0551234567', 'على الحقل نفسه'); await at.nth(1).fill('القاعة'); await quietly(pg); assert.equal(await pg.locator('.bad').count(), 0); assert.match(await text(pg, '#guide'), /أعضاء المجلس/); await done(r); ok('جواب يُرد: سببه تحته وفي اللوحة، والزر على حقله'); }
  { /* قائمة بلا عدد (11) */
    const r = await L.open([project('c', 'مشروع المنصة', { ...ready, reqs: [req('cl', 'list', 'قائمة الجهات', { gate: 'g1', entries: [1, 2, 3].map(i => ({ id: 'l' + i, state: 'recorded', name: 'جهة ' + i })) })] })]), { pg } = r; assert.match(await text(pg, '#guide'), /سجّلت 3 أسماء. أضف غيرها، أو اضغط «اكتملت القائمة»/); await pg.click('#guide [data-do="fill"]'); await wait(100); assert.equal(await pg.evaluate(() => document.activeElement.dataset.do), 'closed'); await pg.keyboard.press('Enter'); await sendIt(pg); await pg.waitForSelector('.arr'); assert.match(await text(pg, 'h1'), /^وصلت بطاقة مشروع المنصة$/); await done(r); ok('قائمة بلا عدد: الدليل يقود إلى «اكتملت القائمة»'); }
  { /* إرسال لم يصل: ذهبي واحد (13) */
    const r = await L.open([council('b', 'براند النخلة'), project('c', 'مشروع المنصة')], { width: 360, height: 780 }), { pg, net } = r; await pg.click('#c-b'); await pg.fill('[data-note="done"]', 'خبر'); net.down = true; await sendIt(pg); await pg.waitForSelector('[data-do="retry"]:visible'); const one = async (w) => { for (const y of [0, 900, 9999]) { await pg.evaluate((v) => scrollTo(0, v), y); await wait(150); assert.equal(await golds(pg), 1, `${w} ${y}`); assert.equal(await pg.locator('.btn.gold:visible').evaluateAll(l => l.filter(e => { const b = e.getBoundingClientRect(); return b.top < innerHeight && b.bottom > 0; }).map(e => e.dataset.do).join()), 'retry', w); } await pg.evaluate(() => scrollTo(0, 0)); await wait(150); };
    await one('البطاقة'); assert.match(await text(pg, '#guide'), /إرسالك الأخير[\s\S]*أعد الإرسال/); await look(pg, 'لم يصل'); await pg.goBack(); await pg.waitForSelector('.cds'); await one('القائمة'); assert.match(await text(pg, '#guide'), /براند النخلة[\s\S]*إرسالك الأخير/); await look(pg, 'لم يصل، القائمة'); net.down = false; await pg.click('#guide [data-do="retry"]'); await pg.waitForSelector('.arr'); await done(r); ok('إرسال لم يصل: «أعد الإرسال» هو الذهبي الوحيد في الشاشتين'); }
  { /* موعدان (18) */
    const r = await L.open([council('b', 'براند النخلة', { d: { title: 'موعد التأسيسي', entries: [{ id: 'd1', state: 'proposed', on: '2027-02-04', offer: '2027-02-04' }] }, reqs: [req('bd2', 'dates', 'موعد الفقهي', { offer: '2027-02-18' })] })]), { pg } = r; assert.match(await text(pg, '#guide'), /موعد الفقهي: هل يناسبك الخميس 18 فبراير/); await pg.click('#guide [data-do="fill"]'); await wait(100); assert.equal(await pg.evaluate(() => document.activeElement.dataset.req), 'bd2'); await done(r); ok('موعدان: السؤال والزر على المفتوح'); }
  { /* «تم» أُعيد (21)، وسحب ما أُرسل (22) */
    const c = () => [project('c', 'مشروع المنصة', { ...ready, reqs: [req('cc', 'tick', 'توقيع الاتفاقية', { gate: 'g1', entries: [{ id: 't1', state: 'returned', reason: 'لم نستلم النسخة' }] })] })], r = await L.open(c()), { pg, srv } = r, on = () => pg.getAttribute('[data-do="tick"]', 'aria-pressed'); assert.equal(await on(), 'false'); assert.match(await text(pg, '#s-cc'), /لم نستلم النسخة[\s\S]*اضغط إن تم/); await pg.click('#guide [data-do="fill"]'); await wait(100); assert.equal(await pg.evaluate(() => document.activeElement.dataset.do), 'tick');
    await pg.click('[data-do="tick"]'); assert.equal(await on(), 'true'); await pg.click('[data-do="tick"]'); assert.equal(await on(), 'false'); assert.equal(await pg.locator('[data-do="send"]').count(), 0, 'تراجع، لا سحب'); await pg.click('[data-do="tick"]'); await sendIt(pg); await pg.waitForSelector('.arr'); assert.deepEqual(srv.live('cc').map(e => e.state), ['recorded']); assert.match(await text(pg, '.arr'), /سُجّل: توقيع الاتفاقية/);
    await pg.click('[data-do="go"][data-v="card"]'); await pg.click('[data-do="tick"]'); await sendIt(pg); await pg.waitForSelector('.arr'); assert.match(await text(pg, '.arr'), /أُلغي ما سُجّل: توقيع الاتفاقية/); assert.equal(srv.live('cc').length, 0); await done(r); ok('«تم» المُعادة: ضغطة واحدة تجيب عنها، وسحب ما أُرسل يُقال في الإيصال'); }
  { /* اسم أُعيد إلى غيره (16) */
    const r = await L.open([council('b', 'براند النخلة', { m: { entries: [{ id: 'm1', mine: false, state: 'returned', name: 'خالد', reason: 'الاسم كاملاً' }] } })]), { pg } = r, s = await text(pg, '#s-members'); assert.match(s, /أُعيد إلى من سجّله/); assert.doesNotMatch(s, /أُعيد إليك/); assert.deepEqual((await pg.locator('#s-members .seat').allInnerTexts()).filter(Boolean), ['2', '3', '4', '5', '6']); assert.match(await text(pg, '.nm.open .nh'), /المقعد 1/); await look(pg, 'اسم أُعيد إلى غيره'); await done(r); ok('اسم أُعيد إلى غيره: يُقال لمن أُعيد، ولا يأخذ رقماً'); }
}

if (on('old')) {
  /* قرار قديم بلا اختيار على v6_119 */
  const d = await L.open([project('c', 'مشروع المنصة', { reqs: [req('cx', 'decision', 'اعتماد النموذج', { gate: 'g1', entries: [{ id: 'x1', state: 'returned', text: 'كلامه القديم', reason: 'اختر' }] })] })]); assert.match(await text(d.pg, '#s-cx'), /كتبت: كلامه القديم/); await d.pg.click('#s-cx .opt >> nth=0'); assert.equal(await d.pg.locator('#s-cx input[type="date"]').count(), 1); assert.equal(await d.pg.locator('#s-cx [data-f="text"]').inputValue(), ''); await d.pg.fill('#s-cx input[type="date"]', '2027-01-04'); await d.pg.click('#s-cx .opt >> nth=2'); assert.equal(await d.pg.locator('#s-cx input[type="date"]').count(), 0); await look(d.pg, 'القرار'); await done(d);
  /* قاعدة v6_118: لا حقل لا تعرفه */
  const old = [council('b', 'براند النخلة')].map(c => ({ ...c, reqs: c.reqs.filter(r => !['place', 'docs'].includes(r.kind)).concat(req('bx', 'decision', 'اعتماد النموذج', { gate: null })) })), r = await L.open(old, { old: true }), { pg } = r;
  assert.match(await text(pg, '.cells'), /مالك تجريبي/); assert.equal(await pg.locator('[data-f="org"]').count(), 0); assert.equal(await pg.locator('#s-members .opt', { hasText: 'معتذر' }).count(), 0); assert.equal(await pg.locator('#s-bx .opt').count(), 0); assert.match(await text(pg, '#s-dates'), /اقترح يوماً إلى ثلاثة في فبراير/);
  await pg.fill('#s-dates input[type="date"]', '2027-02-09'); await pg.click('[data-do="another"][data-req="bd"]'); await pg.locator('#s-dates input[type="date"]').nth(1).fill('2027-02-10'); await pg.click('#s-block [data-val="yes"]'); assert.equal(await pg.locator('[data-note="from"]').count(), 0); await pg.fill('[data-note="blocker"]', 'خطاب'); await pg.click('[data-do="with"][data-val="office"]'); await pg.click('#bar [data-do="send"]:visible'); await pg.waitForSelector('.arr'); const b = r.sends()[0].cards[0]; assert.deepEqual(b.blocker, { text: 'خطاب', with: 'office' }); assert.deepEqual(b.entries.map(e => Object.keys(e).sort().join()), ['id,on,req', 'id,on,req']); await done(r); ok('قاعدة v6_118: الصفحة تعمل بلا حقول لا تعرفها، والقرار القديم يُعرض «كتبت: …»');
}

if (on('print')) {
  const people = (k, c) => Array.from({ length: 6 }, (_, i) => ({ id: k + i, state: 'proposed', name: `${c} تجريبي طويل الاسم ${i + 1}`, org: 'جهة ' + (i + 1), stage: ['agreed', 'approached', 'declined'][i % 3] }));
  const r = await L.open([council('b', 'براند النخلة', { head: { partner: null }, m: { entries: people('bm', 'عضو') }, reqs: [req('bf', 'members', 'أعضاء المجلس الفقهي', { needed: 6, entries: people('bf', 'فقيه') })] })], { width: 1280, height: 900 }), { pg } = r;
  const pages = async () => { const buf = await pg.pdf({ preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true }); return { n: (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length, buf }; };
  await pg.fill('#s-place input >> nth=1', 'قاعة لم تُرسل بعد');
  /* pg.pdf لا يطلق beforeprint في كل إصدار: نطلقه كما يفعل المتصفح */
  const seen = await pg.evaluate(() => { dispatchEvent(new Event('beforeprint')); return { url: location.href, title: document.title, text: document.querySelector('#paper').textContent, n: document.querySelectorAll('.paper').length, state: JSON.stringify(history.state) }; });
  assert.ok(!seen.url.includes('#'), 'لا رمز في العنوان'); assert.equal(seen.title, 'براند النخلة'); assert.ok(!(seen.text + seen.state).includes(TOKEN)); assert.match(seen.text, /قاعة لم تُرسل بعد/); assert.match(seen.text, /المجلس الفقهي/); assert.equal(seen.n, 1);
  await pg.emulateMedia({ media: 'print' }); await pg.setViewportSize({ width: 1123, height: 794 }); const fit = await pg.evaluate(() => [...document.querySelectorAll('.paper')].map(p => [p.offsetHeight - innerHeight, ...[...p.querySelectorAll('.pb,footer,td,dl > div')].filter(e => e.getBoundingClientRect().bottom > p.getBoundingClientRect().bottom + 1 || e.scrollWidth > e.clientWidth + 2).map(e => e.className || e.tagName)])); assert.deepEqual(fit.map(x => [x[0] <= 1, x.length]), [[true, 1]], JSON.stringify(fit));
  const { n: count, buf } = await pages(); assert.equal(count, 1, 'مجلسان في صفحة واحدة'); assert.ok(!buf.toString('latin1').includes('card#')); await pg.evaluate(() => dispatchEvent(new Event('afterprint'))); assert.ok(pg.url().endsWith('#' + TOKEN), 'يعود الرمز بعد الطباعة'); await pg.emulateMedia({ media: 'screen' }); ok('الورقة: مجلسان في صفحة واحدة، وما في الجهاز يُطبع، والعنوان بلا رمز ثم يعود');
  await pg.evaluate(() => { window.print = () => {}; }); await pg.click('[data-do="print"]'); await wait(1200); assert.match(await text(pg, '#note'), /الطباعة لا تعمل من داخل هذا التطبيق. افتح الرابط في المتصفح/); assert.ok(pg.url().endsWith('#' + TOKEN)); await done(r);
  const s = await L.open([council('b', 'براند النخلة', { m: { needed: 16 } })], { width: 1280, height: 900 }); assert.equal(await s.pg.evaluate(() => { dispatchEvent(new Event('beforeprint')); return document.querySelectorAll('.paper').length; }), 2); assert.match(await s.pg.locator('.paper').nth(0).textContent(), /الوثائق[\s\S]*العائق[\s\S]*تاريخ التعبئة/); await done(s); ok('متصفح لا يطبع: يُقال له، ولا يضيع الرمز؛ وما زاد على 12 في صفحة ثانية');
}
await L.close(); console.log(`card-link: ${n} (${TODAY})`);
