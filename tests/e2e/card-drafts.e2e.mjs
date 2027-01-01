/**
 * tests/e2e/card-drafts.e2e.mjs · ما كُتب على صفحة صاحب البطاقة لا يضيع ولا يُرسل مرتين (v6.119)، في المتصفح نفسه:
 * صفحتان على جهاز واحد، ورد ضائع، وتراجع بعده، وتأكيد المكتب أثناء الكتابة، ومطلوب أُزيل في إرسال لعدة بطاقات، ورابط مجدَّد، وسجل الصفحة السابقة، وجهاز لا يحفظ.
 *   node tests/e2e/card-drafts.e2e.mjs      (القواعد نفسها ببذور عشوائية في tests/card-store.test.mjs)
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { TOKEN, council, launch, project, req } from '../fixtures/card-page.mjs';

const L = await launch(); let n = 0; const ok = (x) => { n++; console.log('✓ ' + x); };
const text = (pg, s) => pg.locator(s).first().innerText(), wait = (ms) => new Promise(r => setTimeout(r, ms));
const send = (pg) => pg.locator('#bar [data-do="send"]:visible, #guide [data-do="send"]:visible').first().click();
const arrive = (pg) => pg.waitForSelector('.arr'), note = (f) => `[data-note="${f}"]`;
const done = async (r) => { assert.deepEqual(r.net.errors, []); assert.deepEqual(r.net.bad, []); await r.ctx.close(); };
const one = () => [council('b', 'براند النخلة')], keyOf = (p, t = TOKEN) => p + createHash('sha256').update('card:' + t).digest('hex').slice(0, 24);
const quiet = async (pg) => { await pg.evaluate(() => document.activeElement.blur()); await wait(450); };

{ /* صفحتان */
  const r = await L.open(one()), a = r.pg, s2 = await L.open(null, { world: r.srv, ctx: r.ctx }), b = s2.pg;
  await a.fill(note('done'), 'من الأولى'); await b.fill('#s-place input >> nth=1', 'من الثانية'); await a.fill(note('next'), 'أيضاً من الأولى'); await quiet(b); await wait(100);
  await a.reload(); await a.waitForSelector('#steps'); assert.equal(await a.inputValue('#s-place input >> nth=1'), 'من الثانية'); assert.equal(await a.inputValue(note('done')), 'من الأولى'); ok('صفحتان: لا تمحو إحداهما ما كُتب في الأخرى');
  /* الأولى معلّقة والثانية تحسمها */
  let free; r.net.hold = new Promise(x => { free = x; }); await send(a); await wait(150); assert.match(await text(a, '#bar'), /نرسل…/); await b.reload(); await b.click('[data-do="retry"]:visible'); await arrive(b); free(); r.net.hold = null; await arrive(a);
  assert.equal(r.srv.S.updates.b.length, 1, 'تحديث واحد'); assert.equal(new Set([...r.sends(), ...s2.sends()].map(c => c.key)).size, 1); await done(r); ok('نافذة حسمت إرسال الأخرى: لا تعلق «نرسل…» ولا يُكتب مرتين');
}
{ /* رد ضائع ثم كتابة */
  const r = await L.open(one()), { pg, net, srv } = r; await pg.fill(note('done'), 'خبر وصل'); net.lose = true; await send(pg); await pg.waitForSelector('[data-do="retry"]:visible'); assert.match(await text(pg, '#guide'), /لم نتأكد من وصول إرسالك الأخير/);
  await pg.fill(note('next'), 'كتبه بعد الفشل'); await pg.click('[data-do="retry"]:visible'); await arrive(pg); assert.deepEqual(srv.S.updates.b.map(u => [u.done, u.next]), [[undefined, 'كتبه بعد الفشل'], ['خبر وصل', undefined]]); assert.match(await text(pg, 'main'), /خبر وصل/); ok('رد ضائع ثم كتابة: يصل الفرق وحده، والإيصال يذكر الاثنين');
  assert.doesNotMatch(await text(pg, 'main'), /عدّل ما أرسلت/); await pg.click('[data-do="go"][data-v="card"], [data-do="start"][data-card="b"], [data-do="start"][data-card="c"]'); net.down = true; await pg.fill(note('done'), 'دون اتصال'); await send(pg); await pg.waitForSelector('[data-do="retry"]:visible'); await pg.reload().catch(() => {}); await wait(200); assert.match(await text(pg, 'main'), /لا اتصال الآن/); net.down = false; await pg.click('[data-do="reopen"]'); await pg.waitForSelector('#steps'); assert.equal(await pg.inputValue(note('done')), 'دون اتصال'); await pg.click('[data-do="retry"]:visible'); await arrive(pg); assert.equal(srv.S.updates.b.filter(u => u.done === 'دون اتصال').length, 1); await done(r); ok('دون اتصال: محفوظ بعد إعادة الفتح، ويصل مرة');
}
{ /* علامة ضاع ردها ثم رُفعت */
  const r = await L.open([project('c', 'مشروع المنصة')]), { pg, net, srv } = r; await pg.click('[data-do="tick"]'); net.lose = true; await send(pg); await pg.waitForSelector('[data-do="retry"]:visible'); await pg.click('[data-do="tick"]'); await pg.click('[data-do="retry"]:visible'); await arrive(pg); assert.equal(srv.live('cc').length, 0, 'رُفعت عند المكتب أيضاً'); await done(r); ok('علامة ضاع ردها ثم رفعها: تُرفع عند المكتب');
}
{ /* المكتب يؤكد وهو يكتب، في إرسال لبطاقتين؛ ومطلوب أُزيل */
  const r = await L.open([council('b', 'براند النخلة', { m: { entries: [{ id: 'm1', state: 'proposed', name: 'عضو أول', stage: 'approached' }] } }), project('c', 'مشروع المنصة')]), { pg, srv } = r;
  await pg.click('#c-b'); await pg.click('#r-m1'); await pg.locator('.nm.open input').nth(0).fill('عضو أول مصحّح'); srv.entries('bm')[0].state = 'confirmed'; await pg.goBack(); await pg.click('#c-c'); await pg.fill('#s-ct textarea', 'رابط'); await pg.goBack(); await wait(100);
  assert.match(await text(pg, '[data-do="sendall"]'), /أرسل كل ما لم يُرسل \(2\)/); await pg.click('[data-do="sendall"]'); await arrive(pg); const got = await text(pg, 'main'); assert.match(got, /لم يُسجَّل أعضاء المجلس التأسيسي: أكّده المكتب قبل وصوله[\s\S]*عضو أول مصحّح/); assert.match(got, /مشروع المنصة[\s\S]*رابط الخطة/);
  await pg.click('.miss [data-do="copy"]'); assert.equal(await pg.evaluate(() => navigator.clipboard.readText()), 'عضو أول مصحّح'); await pg.click('text=كل بطاقاتك'); assert.match(await text(pg, '.lost'), /لم يصل إلى المكتب[\s\S]*عضو أول مصحّح/); ok('أكّده المكتب قبل وصوله: الإيصال يسمّيه وسببه، ونصه يبقى للنسخ');
  await pg.click('[data-do="forget"]'); assert.equal(await pg.locator('.lost').count(), 0); await pg.click('#c-b'); await pg.fill('#s-place input >> nth=1', 'قاعة أُزيل مطلوبها'); await pg.fill(note('done'), 'يبقى'); srv.cardOf('b').reqs = srv.cardOf('b').reqs.filter(q => q.id !== 'bp'); await send(pg); await pg.waitForSelector('#note'); assert.match(await text(pg, '.lost'), /الوقت والمكان[\s\S]*قاعة أُزيل مطلوبها[\s\S]*لم يعد هذا مطلوباً/); assert.equal(await pg.inputValue(note('done')), 'يبقى'); await send(pg); await arrive(pg); await done(r); ok('مطلوب أُزيل: نصه يُعرض بسببه، والباقي جاهز للإرسال');
}
{ /* قراءة صامتة وهو يكتب */
  const r = await L.open([council('b', 'براند النخلة', { m: { entries: [{ id: 'm1', state: 'proposed', name: 'عضو أول' }] } })]), { pg, srv, net } = r; await pg.click('#r-m1'); const f = pg.locator('.nm.open input').nth(0); await f.fill('عضو أول تصحيح'); srv.entries('bm')[0].state = 'confirmed';
  await pg.evaluate(() => { const t = Date.now() + 120000; Date.now = () => t; }); await pg.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await wait(250); assert.equal(net.calls.filter(c => c.action === 'open').length, 2); assert.equal(await pg.evaluate(() => document.activeElement.value), 'عضو أول تصحيح', 'لا تُقاطع كتابته'); await quiet(pg); await wait(100); assert.match(await text(pg, '.lost'), /عضو أول تصحيح[\s\S]*أكّده المكتب قبل وصوله/); await done(r); ok('عاد إلى الصفحة وهو يكتب: لا يُقاطع، وتصحيحه لا يختفي');
}
{ /* رابط مجدَّد */
  const r = await L.open(one()); await r.pg.fill(note('done'), 'كُتب في الرابط السابق'); await quiet(r.pg); const b = await L.open(null, { world: r.srv, ctx: r.ctx, token: 'demo-token-NEW-456' }); assert.match(await text(b.pg, '.lost'), /كتبت في رابطك السابق ما لم يُرسل[\s\S]*كُتب في الرابط السابق/); await b.pg.click('[data-do="take"]'); assert.equal(await b.pg.inputValue(note('done')), 'كُتب في الرابط السابق'); await send(b.pg); await arrive(b.pg); assert.equal(r.srv.S.updates.b.length, 1);
  assert.ok(!(await b.pg.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify(history.state))).includes('demo-token'), 'لا رمز في الجهاز'); await done(r); ok('رابط مجدَّد: ما لم يُرسل يُستعمل هنا، ولا رمز في التخزين');
}
{ /* سجل الصفحة السابقة */
  const rec = { drafts: { b: { done: 'من الصفحة السابقة', next: null, plan: 'x', block: null, blocker: '', with: '', gate: null, entries: {} } }, forms: { bm: { id: '', name: 'اسم لم يُضف', title: '', text: '', stage: '' } }, last: null, fail: null }, r = await L.open(one(), { before: `if (!sessionStorage.x) { sessionStorage.x = 1; localStorage.setItem('${keyOf('mw.card.')}', ${JSON.stringify(JSON.stringify(rec))}); }` });
  assert.equal(await r.pg.inputValue(note('done')), 'من الصفحة السابقة'); assert.match(await text(r.pg, '#s-members'), /اسم لم يُضف/); assert.equal(await r.pg.evaluate(k => localStorage.getItem(k), keyOf('mw.card.')), null); await done(r); ok('مسودة الصفحة السابقة تنتقل مرة');
}
{ /* جهاز لا يحفظ، وفتح لا يكتب */
  const r = await L.open(one()); assert.equal(await r.pg.evaluate(() => localStorage.length), 0, 'الفتح لا يكتب'); await r.pg.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; }); await r.pg.fill(note('done'), 'في الذاكرة'); assert.match(await text(r.pg, '#bar'), /لم يُحفظ في جهازك. لا تغلق الصفحة/); await send(r.pg); await arrive(r.pg); assert.equal(r.srv.S.updates.b[0].done, 'في الذاكرة'); await done(r); ok('جهاز لا يحفظ: يُقال له، ويُرسل من الذاكرة');
}
{ /* «استعملها» كتابة، وغير المكتوب لا يُرسل */
  const r = await L.open([project('c', 'مشروع المنصة', { reqs: [req('ct', 'text', 'رابط الخطة', { gate: 'g1' })] })]), { pg } = r; assert.match(await text(pg, '.planned'), /في الخطة: رابط الخطة/); await pg.fill(note('done'), 'خبر'); await send(pg); await arrive(pg); assert.equal(r.sends()[0].cards[0].next, undefined, 'ما في الخطة ليس كلامه'); await pg.click('[data-do="go"][data-v="card"], [data-do="start"][data-card="b"], [data-do="start"][data-card="c"]'); await pg.click('[data-do="planned"]'); assert.equal(await pg.inputValue(note('next')), 'رابط الخطة'); await done(r); ok('«القادم» من الخطة لا يُرسل إلا إذا استعمله');
}
/* ─── مراجعة 704ffd5 ─── */
const later = (pg) => pg.evaluate(() => { const t = Date.now() + 120000; Date.now = () => t; document.dispatchEvent(new Event('visibilitychange')); });
{ /* غيّر المكتب الوقت وهو يكتب المكان، ثم أرسل فوراً (3) */
  for (const read of [true, false]) {
    const r = await L.open([council('b', 'براند النخلة', { p: { entries: [{ id: 'p1', state: 'recorded', time: '7:00 مساءً' }] } })]), { pg, srv } = r; srv.write('b', 'سالم التجريبي', { id: 'b', entries: [{ id: 'p1', req: 'bp', time: '9:00 مساءً' }] }, 'kq', 'office');
    await pg.locator('#s-place input').nth(1).fill('القاعة'); if (read) { await later(pg); await wait(250); assert.equal(r.net.calls.filter(c => c.action === 'open').length, 2); } else await pg.evaluate(() => { const t = Date.now() + 120000; Date.now = () => t; });
    await send(pg); await arrive(pg); assert.deepEqual(srv.live('bp').map(e => [e.time, e.text]), [['9:00 مساءً', 'القاعة']]); await done(r);
  } ok('غيّر المكتب الوقت وهو يكتب المكان: الأحدث يبقى، سواء قُرئ أو لم يُقرأ');
}
{ /* أرسلت نافذة أخرى (4) */
  const r = await L.open(one()), a = r.pg, s2 = await L.open(null, { world: r.srv, ctx: r.ctx }), b = s2.pg, place = (p) => p.locator('#s-place input').nth(1); await place(b).fill('القاعة الكبرى'); await quiet(b); r.net.slow = 500; await send(b); await arrive(b);
  await wait(100); assert.equal(await place(a).inputValue(), 'القاعة الكبرى', 'لا تُرسم فارغة قبل القراءة'); await wait(900); r.net.slow = 0; assert.equal(await place(a).inputValue(), 'القاعة الكبرى'); await a.locator('#s-place input').nth(0).fill('8:00 مساءً'); await send(a); await arrive(a);
  assert.deepEqual(r.srv.live('bp').map(e => [e.time, e.text]), [['8:00 مساءً', 'القاعة الكبرى']]); await done(r); ok('أرسلت نافذة أخرى: الأولى تقرأ الصفحة، والوقت يُضاف إلى المكان ولا يمحوه');
}
{ /* سجل v6.118 لرابط أُوقف أو جُدّد (5)، ونافذة قديمة تعيد كتابته (6) */
  const rec = JSON.stringify({ drafts: { b: { done: 'خبر قديم', next: null, plan: '', block: null, blocker: '', with: '', gate: null, entries: {} } }, forms: {}, last: null, fail: null }), put = (t) => `localStorage.setItem('${keyOf('mw.card.', t)}', ${JSON.stringify(rec)});`;
  const r = await L.open(one()); await r.pg.evaluate(put(TOKEN)); r.net.link = 'هذا الرابط لم يعد يعمل. اطلب من المكتب رابطاً جديداً.'; await r.pg.reload(); await r.pg.waitForSelector('.tx'); assert.match(await text(r.pg, 'main'), /لم يعد يعمل[\s\S]*خبر قديم/); r.net.link = '';
  const b = await L.open(null, { world: r.srv, ctx: r.ctx, token: 'demo-token-NEW-456' }); assert.match(await text(b.pg, '.lost'), /كتبت في رابطك السابق ما لم يُرسل[\s\S]*خبر قديم/); await b.pg.click('[data-do="take"]'); await send(b.pg); await arrive(b.pg); await b.pg.evaluate(put('demo-token-NEW-456')); await b.pg.reload(); await b.pg.waitForSelector('#steps');
  assert.equal(await b.pg.inputValue(note('done')), ''); assert.equal(await b.pg.locator('#bar [data-do="send"]').count(), 0); assert.equal(r.srv.S.updates.b.length, 1); await done(r); ok('سجل الصفحة السابقة: يُعرض لرابط موقوف أو مجدَّد، ولا يُرسل مرتين');
}
{ /* وصل الإرسال وهو يكتب (7) */
  const r = await L.open(one()), { pg, net } = r; let free; await pg.fill(note('done'), 'الأول'); net.hold = new Promise(x => { free = x; }); await send(pg); await pg.locator(note('next')).click(); await pg.keyboard.type('نصف جم'); net.hold = null; free(); await pg.waitForSelector('[data-do="seen"]'); await pg.keyboard.type('لة');
  assert.equal(await pg.inputValue(note('next')), 'نصف جملة'); assert.match(await text(pg, '#bar'), /وصل ما أرسلته/); assert.equal(await pg.locator('.arr').count(), 0); await pg.click('[data-do="seen"]'); await arrive(pg); assert.match(await text(pg, '.arr'), /الأول/); await pg.click('.guide [data-do="start"]'); assert.equal(await pg.inputValue(note('next')), 'نصف جملة'); await done(r); ok('وصل وهو يكتب: لا يُنقل من حقله، والإيصال بضغطة');
}
{ /* «البديل» على يوم قُبل (17) */
  const r = await L.open([council('b', 'براند النخلة', { d: { entries: [{ id: 'd1', state: 'proposed', on: '2027-02-04', offer: '2027-02-04' }] } }), project('c', 'مشروع المنصة')]), { pg, srv } = r, on = (p) => pg.getAttribute(`[data-do="${p}"]`, 'aria-pressed'); await pg.click('#c-b'); assert.equal(await on('accept'), 'true'); await pg.click('[data-do="alt"]');
  assert.deepEqual([await on('accept'), await on('alt'), await pg.inputValue('#s-dates input')], ['false', 'true', '']); assert.equal(await pg.evaluate(() => localStorage.length), 0, 'لم يُكتب شيء'); await pg.fill('#s-dates input', '2027-02-10'); await pg.fill('#s-dates input', ''); await pg.goBack(); await pg.click('#c-b'); assert.equal(await on('accept'), 'true'); await pg.fill(note('done'), 'خبر'); await send(pg); await arrive(pg); assert.equal(r.sends()[0].cards[0].entries, undefined);
  assert.deepEqual(srv.live('bd').map(e => e.on), ['2027-02-04']); await done(r); ok('«البديل» بلا يوم: لا يسحب ما قُبل');
}
await L.close(); console.log(`card-drafts: ${n}`);
