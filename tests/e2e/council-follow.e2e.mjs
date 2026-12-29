/**
 * council-follow.e2e.mjs — «متابعة المجلس» (v6_115، 1280 و390):
 *   (1) المجلس المتابع للمنتج: اختياره ومشاركة القائمة، وإضافة مهمة بجملتها، وجعلها خاصة  (2) القائمة نفسها في المنتج والمجلس ونافذة العدد وشريحة الاجتماع
 *   (3) المسؤول الذي ليس محرراً ينجز من صفحة المجلس، ولا يعدّل  (4) النصوص الثلاثة حين لا مهام  (5) المتابعة بالجملة و«تراجع»
 *   (6) اجتماع كتبه محرر آخر بلا زر تعديل  (7) المسؤول والفريق  (8) «القيادة» قراءة، و«أنجزها في التشغيل» توصل إلى خانة
 *   (10) ما أصلحته المراجعة: نقرة مزدوجة، والتركيز بعد الإنجاز، وموعد خاص يُشارك، وجملة المتطلب، والحكم مع المهام المتأخرة، والنقل و«تراجع»
 *   (9) بلا v6_115: صفحات المرحلة الأولى بلا عنصر جديد
 * التشغيل: node tests/e2e/council-follow.e2e.mjs
 */
import { chromium } from 'playwright';
import { serve, kit, FIXTURE, day } from './people.data.mjs';

const { server, base } = await serve();
const failures = [], { state, fail, check, T, over, LS, until, toast, undo, go, open, axe, small } = kit(base, failures);
const has = (page, sel) => page.locator(sel).count();
const save = async (page) => { await page.locator('#modal-confirm').click(); await page.waitForTimeout(500); };
const COUNCIL = '#council?id=c1&sec=tasks', task = (page, title) => LS(page, 'tasks').then(l => l.find(t => t.title === title && !t.deleted_at));
const ids = (page, sel, a) => page.evaluate(([s, k]) => [...document.querySelectorAll(s)].map(e => e.getAttribute(k)), [sel, a]);
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

async function follow(browser, w, h) {
  console.log(`${state.tag} (1) المجلس المتابع وإضافة المهمة`);
  const { ctx, page } = await open(browser, { w, h, hash: '#item?id=pr2', wait: '[data-responsible]', seed: { tasks: [...FIXTURE.tasks, { ...FIXTURE.tasks[8], id: 't10', title: 'فكرة قديمة', link_level: 'item', link_id: 'pr2' }] } });
  check(/＋ مجلس يتابعه/.test(await T(page, 'button[data-follow]')), 'منتج بلا مجلس: زر الإضافة');
  await page.locator('button[data-follow]').click(); await page.waitForSelector('#modal-body [data-name=council]');
  check(await page.locator('#modal-body [data-name=council]').inputValue() === 'c1' && /المهام الخاصة تبقى خاصة/.test(await T(page, '#modal-body')), 'مجلسه مختار مسبقاً، والنافذة تقول ما ينتقل');
  await save(page);
  check(/يتابعه: المجلس التنفيذي/.test(await T(page, '[data-follow]')) && (await LS(page, 'products')).find(p => p.id === 'pr2').follow_council_id === 'c1', 'حُفظ وظهر في الترويسة', await T(page, '[data-follow]'));
  check(!(await task(page, 'فكرة قديمة')).follow_council_id, 'المهمة القائمة بقيت خاصة');
  await page.locator('[data-wp-title]').first().fill('إعداد الاختبار');
  await until(page, () => /يراها محررو «المجلس التنفيذي»/.test(document.querySelector('[data-wp-reach]')?.innerText || ''));
  check(/يراها محررو «المجلس التنفيذي» وينجزونها/.test(await T(page, '[data-wp-reach]')), 'سطر الإضافة يقول من يراها قبل الحفظ', await T(page, '[data-wp-reach]'));
  await page.locator('[data-wp-title]').first().press('Enter'); await page.waitForTimeout(500);
  let t = await task(page, 'إعداد الاختبار'); check(t?.follow_work && t.follow_council_id === 'c1', 'حُفظت تتبع مجلس المنتج', JSON.stringify(t));
  await page.locator('[data-wp-share]').first().click(); await page.waitForSelector('#modal-body input[type=checkbox]');
  check(await has(page, '#modal-body input[type=checkbox]:checked') === 0, 'مشاركة القائمة: كلها غير محددة');
  await page.locator('#modal-body label').filter({ hasText: 'فكرة قديمة' }).click(); await save(page);
  check((await task(page, 'فكرة قديمة')).follow_council_id === 'c1', 'شُوركت المحددة'); await undo(page);
  check(!(await task(page, 'فكرة قديمة')).follow_council_id, 'و«تراجع» يعيدها خاصة');
  /* جعلها خاصة */
  await go(page, '#item?id=pr2&tab=plan'); await page.waitForSelector(`[data-wt-edit="${t.id}"]`);
  await page.locator(`[data-wt-edit="${t.id}"]`).first().click(); await page.waitForSelector('#modal-body [data-sf-edit]');
  await page.locator('#modal-body [data-sf-edit]').click(); await page.locator('#modal-body [data-sf-reach]').selectOption('me');
  check(/تراها أنت وحدك/.test(await T(page, '#modal-body [data-reach]')), 'الجملة تتبع الاختيار'); await save(page);
  t = await task(page, 'إعداد الاختبار'); check(!t.follow_council_id && !t.follow_work, 'صارت خاصة');
  check(await over(page) <= 0, 'لا تمرير أفقي', await over(page));
  await ctx.close();
}
async function oneList(browser, w, h) {
  console.log(`${state.tag} (2) قائمة واحدة في كل الصفحات`);
  const { ctx, page } = await open(browser, { w, h, hash: COUNCIL, wait: '[data-gv-task]' });
  const all = await ids(page, '.gv-tg [data-gv-task]', 'data-gv-task'), pr1 = await ids(page, '[data-gv-group="item:pr1"] [data-gv-task]', 'data-gv-task');
  check(same(all, ['t1', 't2', 't7']) && same(pr1, ['t1', 't7']) && same(await ids(page, '[data-gv-mine] [data-gv-task]', 'data-gv-task'), ['t9']), 'صفحة المجلس: ما يتابعه، وتحته مهامي الخاصة عليه', all.join());
  check(/يراها محررو المجلس وينجزونها/.test(await T(page, '[data-gv-reach]')), 'وجملة من يراها');
  check(await over(page) <= 0, 'لا تمرير أفقي', await over(page));
  const s = await small(page, '.gv-tg, #app-root .gv-loose, #app-root [data-gv-mine]'); check(!s.length, 'أهداف اللمس 44', s.join(' ؛ '));
  await axe(page, '#app-root', 'صفحة المجلس');
  await go(page, `#council?id=c1&dr=${encodeURIComponent('c:council:c1:tasks')}`);
  await until(page, () => /مراجعة اللائحة المالية/.test(document.querySelector('.dr-panel, [data-drill], .drill, [role=dialog]')?.innerText || ''));
  const dr = await page.evaluate(() => [...document.querySelectorAll('[role=dialog]')].map(e => e.innerText).join(' '));
  check(['إعداد دليل الحوكمة', 'مراجعة اللائحة المالية', 'اعتماد معايير القبول'].every(x => dr.includes(x)) && !dr.includes('تجهيز قاعة الاجتماع') && !dr.includes('ملاحظة خاصة بسالم'), 'نافذة العدد: القائمة نفسها', dr.slice(0, 300));
  await go(page, '#item?id=pr1'); await page.waitForSelector('[data-slot]');
  const p = await T(page, '#app-root'); check(/إعداد دليل الحوكمة/.test(p) && /اعتماد معايير القبول/.test(p) && !/ملاحظة خاصة بسالم/.test(p), 'صفحة المنتج: المهمتان، ولا ملاحظة خاصة لغيري');
  await axe(page, '#app-root', 'صفحة المنتج'); check(await over(page) <= 0, 'لا تمرير أفقي');
  await go(page, '#meeting?c=c1'); await page.waitForTimeout(500);
  for (let i = 0; i < 30 && !await has(page, '[data-mt=followed]'); i++) { await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(60); }
  const mt = await T(page, '[data-mt=followed]'); check(['إعداد دليل الحوكمة', 'مراجعة اللائحة المالية', 'اعتماد معايير القبول'].every(x => mt.includes(x)), 'وشريحة الاجتماع', mt);
  await ctx.close();
}
async function person(browser, w, h) {
  console.log(`${state.tag} (3) المسؤولة عن المهمة، وليست محررة`);
  const { ctx, page } = await open(browser, { w, h, as: 'noura', hash: COUNCIL, wait: '[data-gv-task]' });
  check(same(await ids(page, '[data-gv-task]', 'data-gv-task'), ['t1', 't2']) && /يراها محرروه فقط؛ وهذه ما وصلك منها/.test(await T(page, '[data-gv-reach]')), 'ترى ما أُرسل إليها، ويُقال لها إن غيره للمحررين', await T(page, '[data-gv-reach]'));
  check(await has(page, '[data-gv-loose], [data-gv-share], [data-gv-followall]') === 0, 'بلا أفعال المحرر');
  await page.locator('[data-gv-done=t2]').click(); await page.waitForTimeout(500);
  let t = (await LS(page, 'tasks')).find(x => x.id === 't2'); check(t.done && t.owner_id === 'local' && t.title === 'مراجعة اللائحة المالية', 'أنجزتها، ولم يتغير غير ذلك');
  await undo(page); t = (await LS(page, 'tasks')).find(x => x.id === 't2'); check(!t.done, 'و«تراجع»');
  const err = await page.evaluate(() => window.__manzuma.store.taskUpdate('t2', { title: 'x' }).then(() => '', e => e.message || 'رُفض'));
  check(err && (await LS(page, 'tasks')).find(x => x.id === 't2').title === 'مراجعة اللائحة المالية', 'وتعديل نصها مرفوض', err);
  await go(page, '#tasks'); await page.waitForTimeout(400); check(/إعداد دليل الحوكمة/.test(await T(page, '#app-root')) && await has(page, '[data-te=t1]') === 0, 'وتظهر في «مهامي» بلا تعديل');
  await ctx.close();
}
async function empty(browser, w, h) {
  console.log(`${state.tag} (4) حين لا مهام`);
  const openC = FIXTURE.councils.map(c => (c.id === 'c1' ? { ...c, members_see_tasks: true } : c));
  for (const [as, councils, text] of [['owner', FIXTURE.councils, 'لا مهام يتابعها المجلس. اختر «يتابعه» في صفحة المنتج.'], ['viewer', openC, 'لا مهام يتابعها المجلس.'], ['viewer', FIXTURE.councils, 'مهام المجلس يراها محرروه فقط.']]) {
    const { ctx, page } = await open(browser, { w, h, as, hash: COUNCIL, wait: '[data-gv-none]', seed: { tasks: [], councils } });
    check(await T(page, '[data-gv-none]') === text, `${as}: ${text}`, await T(page, '[data-gv-none]')); await ctx.close();
  }
  const { ctx, page } = await open(browser, { w, h, as: 'viewer', hash: COUNCIL, wait: '[data-gv-task]', seed: { councils: openC } });
  check(await has(page, '[data-gv-task]') === 3 && await has(page, '[data-gv-done]') === 0, 'الخيار مفتوح: الأعضاء يرون ولا ينجزون'); await ctx.close();
}
async function bulk(browser, w, h) {
  console.log(`${state.tag} (5) المتابعة بالجملة`);
  const { ctx, page } = await open(browser, { w, h, hash: COUNCIL, wait: '[data-gv-loose]' });
  const st = async () => { const a = await LS(page, 'products'), b = await LS(page, 'initiatives'); return [a.find(x => x.id === 'pr2').follow_council_id ?? null, b[0].follow_council_id ?? null, a.find(x => x.id === 'pr3').follow_council_id ?? null].join(); };
  const was = await st();
  check(/^2 من منتجات المجلس ومبادراته لا يتابعها مجلس/.test(await T(page, '[data-gv-loose]')), 'العدد', await T(page, '[data-gv-loose]'));
  await page.locator('[data-gv-followall]').click(); await page.waitForSelector('#modal-body input[type=checkbox]');
  check(/منصة التعلم/.test(await T(page, '#modal-body')) && /شراكات الجامعات/.test(await T(page, '#modal-body')) && /لا تظهر حتى يشاركها كتّابها/.test(await T(page, '#modal-body')), 'بالأسماء، وما لا يتغير');
  await axe(page, '#modal', 'المتابعة بالجملة'); await save(page);
  check(await st() === 'c1,c1,' && await has(page, '[data-gv-loose]') === 0, 'حُفظت وحدها، ومنتج المجلس الآخر كما هو', await st());
  check((await LS(page, 'tasks')).filter(t => t.follow_council_id).length === FIXTURE.tasks.filter(t => t.follow_council_id).length, 'ولم تُشارك مهمة قائمة');
  await undo(page); check(await st() === was, '«تراجع» واحد يعيدها كلها', await st()); await ctx.close();
}
async function meeting(browser, w, h) {
  console.log(`${state.tag} (6) اجتماع كتبه محرر آخر`);
  const row = (owner_id) => ({ ...FIXTURE.tasks[8], id: 'mt1', title: 'اجتماع المجلس: المجلس التنفيذي', due_date: day(3), owner_id, follow_council_id: 'c1' });
  for (const [who, own] of [['u2', false], ['local', true]]) {
    const { ctx, page } = await open(browser, { w, h, hash: '#councils?gv=councils&f_o=', wait: '[data-cc=c1]', seed: { tasks: [row(who)] } });
    const c = page.locator('[data-cc=c1]');
    check(own ? await c.locator('[data-cc-schedule]').count() === 1 && await c.locator('[data-cc-by]').count() === 0 : await c.locator('[data-cc-schedule]').count() === 0 && /الموعد من سالم الأحمد، ولا يعدّله غير كاتبه/.test(await c.innerText()), own ? 'لكاتبه زر التعديل' : 'لغيره اسم من جدوله بلا زر', (await c.innerText()).slice(0, 200));
    await ctx.close();
  }
}
async function people(browser, w, h) {
  console.log(`${state.tag} (7) المسؤول والفريق`);
  const { ctx, page } = await open(browser, { w, h, hash: '#item?id=pr2', wait: '[data-responsible]' });
  check(/المسؤول: خالد/.test(await T(page, '[data-responsible]')) && /اختره من الموارد/.test(await T(page, '[data-responsible]')), 'اسم قديم يبقى كما هو');
  await page.locator('[data-a=people]').click(); await page.waitForSelector('#modal-body [data-name=who]');
  await page.locator('#modal-body [data-name=who]').selectOption('ind3'); await page.locator('#modal-body label').filter({ hasText: 'سالم الأحمد' }).click(); await save(page);
  let p = (await LS(page, 'products')).find(x => x.id === 'pr2');
  check(p.responsible_id === 'ind3' && p.owner === 'فيصل الدوسري' && p.orbit_owner === 'فيصل الدوسري' && same(p.team_ids, ['ind2']), 'الأعمدة الثلاثة معاً والفريق', JSON.stringify(p));
  check(await has(page, '[data-responsible] a[href*="rid=ind3"]') === 1 && /سالم الأحمد/.test(await T(page, '[data-team]')), 'والاسم يفتح صفحته');
  await undo(page); p = (await LS(page, 'products')).find(x => x.id === 'pr2'); check(p.owner === 'هند' && p.orbit_owner === 'خالد' && !p.responsible_id, '«تراجع» يعيد الاسمين القديمين', JSON.stringify(p));
  await ctx.close();
}
async function lead(browser, w, h) {
  console.log(`${state.tag} (8) «القيادة»`);
  for (const [as, hash, wait] of [['owner', COUNCIL, '[data-gv-task]'], ['noura', COUNCIL, '[data-gv-task]'], ['owner', '#item?id=pr1', '[data-slot]']]) {
    const { ctx, page } = await open(browser, { w, h, mode: 'lead', as, hash, wait });
    const n = await page.evaluate(() => [...document.querySelectorAll('#app-root :is([data-gv-done],[data-wt-tick],[data-gv-followall],[data-gv-share],[data-wp-share],[data-a=people],[data-a=follow],[data-wp-title],[data-wp-reach])')].filter(e => e.offsetParent).length);
    check(n === 0 && await over(page) <= 0, `${as} ${hash}: لا خانة ولا زر كتابة`, n);
    if (as === 'noura') {
      const b = page.locator('#app-root a, #app-root button').filter({ hasText: 'أنجزها في التشغيل' }).first(); check(await b.count() === 1, '«أنجزها في التشغيل»');
      await b.click(); check(await until(page, () => document.querySelector('[data-gv-done=t2]')), 'توصل إلى خانة تعمل');
      await page.locator('[data-gv-done=t2]').click(); await page.waitForTimeout(450); check((await LS(page, 'tasks')).find(x => x.id === 't2').done, 'وتُنجز');
    }
    await ctx.close();
  }
}
async function review(browser, w, h) {
  console.log(`${state.tag} (10) ما أصلحته المراجعة`);
  const doneNow = async (page) => (await LS(page, 'tasks')).filter(t => t.done && t.id !== 't6').map(t => t.id);
  let { ctx, page } = await open(browser, { w, h, hash: COUNCIL, wait: '[data-gv-done]' });
  check(/على المسار بحسب خطط أعماله، وعليه 3 مهام متأخرة/.test(await page.locator('.gv-verdict').first().textContent()), 'الحكم والمهام المتأخرة في جملة واحدة', await page.locator('.gv-verdict').first().textContent());
  check((await T(page, '[data-gv-task=t7]')).split('سالم الأحمد').length === 2, 'من كتبها لنفسه يُسمّى مرة', await T(page, '[data-gv-task=t7]'));
  await page.locator('[data-gv-share]').click(); await page.waitForSelector('#modal-body input[type=checkbox]');
  check(/ما لا تختاره يبقى كما هو/.test(await T(page, '#modal-body')), 'جملة المشاركة صحيحة لكل مهمة'); await page.locator('#modal-confirm').click();
  check(await toast(page, 'حدّد مهمة واحدة على الأقل'), 'وبلا اختيار تقول ما ينقص'); await page.locator('#modal-cancel').click(); await page.waitForTimeout(300);
  await page.locator('[data-gv-done]').first().scrollIntoViewIfNeeded(); const b = await page.locator('[data-gv-done]').first().boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(170); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(700);
  check((await doneNow(page)).length === 1, 'نقرة مزدوجة تنجز مهمة واحدة', (await doneNow(page)).join());
  await page.locator('[data-gv-done]').first().focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(600);
  check((await doneNow(page)).length === 2 && await page.evaluate(() => !!document.activeElement?.closest('[data-gv-sec=tasks]')), 'ونقرة لاحقة تعمل، والتركيز يبقى في القائمة', await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)));
  await ctx.close();
  /* المراجعة الثانية: مفتاح مضغوط، والتركيز بعد «تراجع»، واسم فيه «، » */
  const named = FIXTURE.councils.map(c => (c.id === 'c1' ? { ...c, name_ar: 'مجلس الحوكمة، والمخاطر' } : c));
  ({ ctx, page } = await open(browser, { w, h, hash: COUNCIL, wait: '[data-gv-done]', seed: { councils: named } }));
  check(/مجلس الحوكمة، والمخاطر على المسار بحسب خطط أعماله، وعليه 3 مهام متأخرة/.test(await page.locator('.gv-verdict').first().textContent()), 'اسم فيه فاصلة لا يقطع الحكم', await page.locator('.gv-verdict').first().textContent());
  const hold = async (key) => { for (let i = 0; i < 25; i++) { await page.keyboard.down(key); await page.waitForTimeout(i ? 60 : 500); } await page.keyboard.up(key); await page.waitForTimeout(600); };
  const first = await page.locator('[data-gv-done]').first().getAttribute('data-gv-done');
  await page.locator('[data-gv-done]').first().focus(); await hold('Enter'); check((await doneNow(page)).length === 1, 'Enter مضغوطاً ينجز مهمة واحدة', (await doneNow(page)).join());
  await page.locator('.toast .tu-btn').last().focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(900);
  check(!(await doneNow(page)).length && await page.evaluate(() => document.activeElement?.dataset?.gvDone) === first, '«تراجع» بلوحة المفاتيح يعيد التركيز إلى خانتها', await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)));
  await page.waitForTimeout(300); await hold(' '); check((await doneNow(page)).length === 1, 'والمسافة مضغوطةً كذلك', (await doneNow(page)).join());
  await ctx.close();
  /* موعد كتبتُه قبل المشاركة: النافذة تقول إن المجلس يراه، فيُشارك، و«تراجع» يعيده خاصاً */
  const mt = { ...FIXTURE.tasks[8], id: 'mt1', title: 'اجتماع المجلس: المجلس التنفيذي', due_date: day(3) };
  ({ ctx, page } = await open(browser, { w, h, hash: COUNCIL, wait: '[data-gv-schedule]', seed: { tasks: [mt] } }));
  await page.locator('[data-gv-schedule]').first().click(); await page.waitForSelector('#modal-body [data-name=date]');
  check(/يراها محررو «المجلس التنفيذي»/.test(await T(page, '#modal-body')), 'الجدولة: الجملة'); await page.locator('#modal-body [data-name=date]').fill(day(6)); await save(page);
  const mtg = async () => { const t = (await LS(page, 'tasks')).find(x => x.id === 'mt1'); return [t.due_date, t.follow_council_id ?? null].join(); };
  check(await mtg() === `${day(6)},c1`, 'والموعد الخاص صار للمجلس كما قالت', await mtg()); await undo(page); check(await mtg() === `${day(3)},`, 'و«تراجع» يعيده خاصاً', await mtg());
  await ctx.close();
  /* المتطلب: الجملة تتبع من اختير */
  ({ ctx, page } = await open(browser, { w, h, hash: '#council?id=c1&sec=reqs', wait: '[data-assign]', seed: { council_reqs: [{ id: 'rq1', council_id: 'c1', title: 'اللائحة', status: 'pending', sort_order: 1 }] } }));
  await page.locator('[data-assign]').first().click(); await page.waitForSelector('#modal-body [data-reach]');
  check(!/نورة/.test(await T(page, '#modal-body [data-reach]')), 'المتطلب: بلا فرد');
  await page.locator('#modal-body [data-name=assignee_individual_id]').selectOption('ind1');
  check(/في «مهامي» عند د. نورة القحطاني للإنجاز/.test(await T(page, '#modal-body [data-reach]')), 'والجملة تذكر من اختير', await T(page, '#modal-body [data-reach]')); await ctx.close();
  /* المجلس في ترويسة المنتج مرة واحدة، و«القيادة» بلا إرشاد إلى زر لا يظهر */
  ({ ctx, page } = await open(browser, { w, h, hash: '#item?id=pr1', wait: '[data-follow]' }));
  check((await T(page, '.it-hero')).split('المجلس التنفيذي').length === 2, 'المجلس المتابع هو مجلس المنتج: يُذكر مرة', await T(page, '.it-hero'));
  const hit = await page.evaluate(() => [...document.querySelectorAll('.it-hero .it-chip[data-responsible] a, .it-hero .it-chip[data-team] a, .it-hero .it-chip[data-follow] a')].map(e => {
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2; let n = 0; for (let y = r.top - 30; y < r.bottom + 30; y++) if (e.contains(document.elementFromPoint(x, y))) n++; return n; }));
  check(hit.length === 3 && hit.every(n => n >= (43)), 'أسماء الترويسة تستجيب على مساحة كافية', hit.join()); await ctx.close();
  ({ ctx, page } = await open(browser, { w, h, mode: 'lead', hash: COUNCIL, wait: '[data-gv-none]', seed: { tasks: [] } }));
  check(await T(page, '[data-gv-none]') === 'لا مهام يتابعها المجلس.', '«القيادة»: بلا إرشاد إلى زر لا يظهر', await T(page, '[data-gv-none]')); await ctx.close();
  /* النقل من «مهامي» ثم «تراجع» */
  const withPhase = FIXTURE.tasks.map(t => (t.id === 't1' ? { ...t, phase_id: 'ph1' } : t));
  ({ ctx, page } = await open(browser, { w, h, hash: '#tasks', wait: '[data-te=t1]', seed: { tasks: withPhase } }));
  const at = async () => { const t = (await LS(page, 'tasks')).find(x => x.id === 't1'); return [t.link_id, t.phase_id ?? null, !!t.follow_work, t.follow_council_id ?? null].join(); }, was = await at();
  await page.locator('[data-move=t1]').first().click(); await page.waitForSelector('[data-lp-q], .lp input, #lp-q');
  await page.locator('[data-lp-q], .lp input, #lp-q').first().fill('منصة التعلم'); await page.waitForTimeout(300); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  check((await at()).startsWith('pr2,,false'), 'نُقلت، ومرحلتها لا تنتقل', await at());
  await page.locator('button').filter({ hasText: 'تراجع' }).last().click(); await page.waitForTimeout(500);
  check(await at() === was, '«تراجع» يعيد المرحلة ومتابعة المجلس', `${await at()} ≠ ${was}`); await ctx.close();
  /* مالك الخطر: «تراجع» يعيد الاسم والمعرّف والمشاركة */
  const risk = { id: 'r1', item_id: 'pr1', title: 'تأخر الاعتماد', likelihood: 3, impact: 3, score: 9, status: 'open', created_at: new Date().toISOString() };
  ({ ctx, page } = await open(browser, { w, h, hash: '#risks', wait: '[data-rk-a=owner]', seed: { risks: [risk], tasks: [{ ...FIXTURE.tasks[2], id: 'rt', history: [{ at: risk.created_at, risk_id: 'r1', text: 'من سجل المخاطر' }] }] } }));
  const who = async () => { const t = (await LS(page, 'tasks')).find(x => x.id === 'rt'); return [t.assignee, t.assignee_individual_id ?? null, t.share_person_id ?? null].join(); }, had = await who();
  await page.locator('[data-rk-a=owner]').first().click(); await page.waitForSelector('#modal-body [data-name=owner]'); await page.locator('#modal-body [data-name=owner]').fill('خالد'); await save(page);
  check(/^خالد,,/.test(await who()), 'الخطر: مالك جديد بالاسم', await who()); await undo(page); check(await who() === had, 'و«تراجع» يعيد الفرد ومشاركته', await who()); await ctx.close();
}
async function off(browser, w, h) {
  console.log(`${state.tag} (9) بلا v6_115`);
  const NEW = '[data-follow],[data-team],[data-a=people],[data-gv-group],[data-gv-loose],[data-gv-share],[data-gv-reach],[data-reach],[data-wp-reach],[data-wp-share],[data-sf-edit],[data-arrived],[data-te],[data-contact],[data-responsible],[data-mt=followed]';
  const { ctx, page } = await open(browser, { w, h, sharing: false, hash: '#item?id=pr1', wait: '[data-slot]' });
  const only = async (name) => check(await has(page, NEW) === 0, `${name}: لا عنصر جديد`, (await page.evaluate(s => [...document.querySelectorAll(s)].slice(0, 3).map(e => e.outerHTML.slice(0, 120)), NEW)).join(' | '));
  check(!/اعتماد معايير القبول/.test(await T(page, '#app-root')), 'المنتج: مهامي وحدها'); await only('المنتج');
  await page.locator('[data-wp-title]').first().fill('مهمة بلا مشاركة'); check(/تراه أنت وحدك/.test(await T(page, '[data-wp-private]')), 'وسطر الخصوصية السابق', await T(page, '[data-wp-private]'));
  await page.locator('[data-wp-title]').first().press('Enter'); await page.waitForTimeout(450);
  const t = await task(page, 'مهمة بلا مشاركة'); check(t && !['follow_work', 'follow_council_id', 'share_person_id', 'phase_id'].some(k => k in t), 'ولا عمود جديد على الصف', JSON.stringify(t));
  for (const [name, hash] of [['المجلس', COUNCIL], ['المجالس', '#councils?gv=councils&f_o='], ['الموارد', '#resources?rt=ind'], ['مهامي', '#tasks'], ['اليوم', '#today'], ['المحفظة', '#portfolio?id=pf1'], ['المقاعد', '#seats?council=c1']]) { await go(page, hash); await page.waitForTimeout(350); await only(name); }
  await ctx.close();
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    state.tag = `[${w}]`;
    for (const f of [follow, oneList, person, empty, bulk, meeting, people, lead, review, off]) { try { await f(browser, w, h); } catch (e) { fail(`${f.name}: ${String(e.message).split('\n').slice(0, 3).join(' ')}`); } }
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.log(`\n✗ council-follow: ${failures.length} إخفاق`); process.exit(1); }
console.log('\n✓ council-follow: كل الفحوص نجحت');
