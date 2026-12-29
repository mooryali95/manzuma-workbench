/**
 * person.e2e.mjs — «ملف المورد» (v6_115، 1280 و390):
 *   (1) الصفحة بتبويباتها الأربعة للمالك، والحرفان، وما يحتاج انتباهاً، ولا تقييم  (2) الإسناد بجملة «من يراها؟» و«تراجع»، والإنجاز
 *   (3) البيانات والتواصل والحساب، والسجل  (4) غير المالك: لا تبويب ثالثاً ولا رقم، والتبويب لا ينتقل إلى فرد آخر
 *   (5) من كيان كامل: المهام على عمل ومجلس، وإضافة فرد داخله  (6) المقعد المثبت يجعله داخلياً في كيانه وحده، و«تراجع»
 *   (9) موانع الدمج قبل زره، و«لا جديد» لا تُقال مع ما وصل
 *   (7) «القيادة» قراءة  (8) بلا v6_115: الصفحة كما كانت. ومع كل عرض: لا تمرير أفقي، وأهداف 44، وإتاحة.
 * التشغيل: node tests/e2e/person.e2e.mjs
 */
import { chromium } from 'playwright';
import { serve, kit, day, FIXTURE } from './people.data.mjs';

const { server, base } = await serve();
const failures = [], { state, fail, check, T, over, LS, until, toast, undo, go, open, axe, small } = kit(base, failures);
const has = (page, sel) => page.locator(sel).count();
const NOURA = '#resources?rt=ind&rid=ind1';
const save = async (page) => { await page.locator('#modal-confirm').click(); await page.waitForTimeout(450); };

async function page1(browser, w, h) {
  console.log(`${state.tag} (1) الصفحة`);
  const { ctx, page } = await open(browser, { w, h });
  check((await T(page, '.psn-hero h1')) === 'د. نورة القحطاني' && (await T(page, '.psn-face')) === 'ن ق', 'الاسم وحرفاه', await T(page, '.psn-hero'));
  check(/مستشارة حوكمة · عن شركة أفق الاستشارية/.test(await T(page, '.psn-hero')), 'المسمى والجهة');
  const chips = await T(page, '.it-chips');
  check(/انتماء داخلي: منظومة/.test(chips) && /انتماء خارجي: مكتب المشاريع/.test(chips) && /عضو في مجلسين/.test(chips), 'الانتماء لكل كيان، والمثبت وحده يُعد', chips);
  check((await T(page, '[data-attention]')).includes('مهمتان متأخرتان، ومقعد واحد بانتظار التثبيت.'), 'ما يحتاج انتباهاً', await T(page, '[data-attention]'));
  check(await has(page, '.it-tab') === 4 && /3 مقاعد|المقعد 3 · أمين السر/.test(await T(page, '[data-card=seats]')), 'أربعة تبويبات للمالك، والمقعد بصفته');
  check(await page.locator('[data-card=tasks] [data-task]').first().getAttribute('data-task') === 't1' && await has(page, '[data-card=tasks] [data-task]') === 4, 'أربع مهام، المتأخرة أولاً');
  check(await has(page, '[data-card=responsible] [data-work]') === 2, 'مسؤول عن عملين');
  const all = await T(page, '#app-root');
  check(!/تقييم|درجة|نقاط/.test(all), 'لا تقييم');
  check(await over(page) <= 0, 'لا تمرير أفقي', await over(page));
  for (const [tab, sel] of [['works', '[data-panel=works]'], ['data', '[data-panel=data]']]) {
    await page.locator(`[data-tab=${tab}]`).click(); await page.waitForSelector(sel);
    check(await over(page) <= 0, `«${tab}» بلا تمرير أفقي`, await over(page));
    const s = await small(page, '.psn-crumbs, #app-root .psn-hero, #app-root .psn-body'); check(!s.length, `«${tab}»: أهداف اللمس 44`, s.join(' ؛ '));
    await axe(page, '#app-root', tab);
  }
  await page.locator('[data-tab=overview]').click(); await page.waitForTimeout(300); await axe(page, '#app-root', 'نظرة');
  await ctx.close();
}
async function assign(browser, w, h) {
  console.log(`${state.tag} (2) الإسناد والإنجاز`);
  const { ctx, page } = await open(browser, { w, h });
  await page.locator('[data-assign-person]').click(); await page.waitForSelector('#modal-body [data-reach]');
  check(/في «مهامي» عند د. نورة القحطاني للإنجاز، بلا إشعار/.test(await T(page, '#modal-body [data-reach]')), 'الجملة قبل الحفظ تقول إنها تصل إليه', await T(page, '#modal-body [data-reach]'));
  await axe(page, '#modal', 'نموذج الإسناد');
  await page.locator('#modal-body [data-name=title]').fill('مراجعة الميثاق'); await page.locator('#modal-body [data-name=due]').fill(day(1));
  await save(page);
  let t = (await LS(page, 'tasks')).find(x => x.title === 'مراجعة الميثاق');
  check(t?.assignee_individual_id === 'ind1' && t.share_person_id === 'ind1' && !t.follow_council_id, 'حُفظت مرسلة إليها وبلا مجلس', JSON.stringify(t));
  check(await toast(page, 'أُسندت إلى د. نورة القحطاني') && await has(page, `[data-task="${t.id}"]`) === 1, 'وظهرت في الصفحة');
  await undo(page);
  check(!(await LS(page, 'tasks')).some(x => x.title === 'مراجعة الميثاق' && !x.deleted_at), '«تراجع» يزيلها');
  /* الإلغاء: «أرسلها إلى …» مطفأة */
  await page.locator('[data-assign-person]').click(); await page.waitForSelector('[data-sf-edit]');
  await page.locator('[data-sf-edit]').click(); await page.locator('[data-sf-send]').uncheck();
  check(/لن تظهر في «مهامي» عند د. نورة القحطاني: لم تُرسل/.test(await T(page, '#modal-body [data-reach]')), 'وبلا إرسال تقول الجملة ذلك', await T(page, '#modal-body [data-reach]'));
  await page.locator('#modal-body [data-name=title]').fill('ملاحظة لي'); await save(page);
  t = (await LS(page, 'tasks')).find(x => x.title === 'ملاحظة لي');
  check(t?.assignee_individual_id === 'ind1' && t.share_person_id == null, 'حُفظت لي وحدي باسمها');
  /* الخانة */
  const tick = page.locator('[data-pt=t2]'); await tick.focus(); await page.keyboard.press('Space'); await page.waitForTimeout(450);
  check(await page.evaluate(() => !!document.activeElement?.closest('[data-card=tasks]')), 'والتركيز يبقى في القائمة', await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)));
  check((await LS(page, 'tasks')).find(x => x.id === 't2').done === true, 'الخانة تنجز بلوحة المفاتيح');
  await undo(page);
  check((await LS(page, 'tasks')).find(x => x.id === 't2').done === false, 'و«تراجع» يفتحها');
  await tick.focus(); await page.keyboard.press('Space'); await page.waitForTimeout(600); await page.locator('.toast .tu-btn').last().focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(900);
  check(await page.evaluate(() => document.activeElement?.dataset?.pt) === 't2', '«تراجع» بلوحة المفاتيح يعيد التركيز إلى خانتها', await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)));
  await page.locator('[data-tab=works]').focus(); await page.keyboard.press('Enter'); await page.waitForSelector('[data-panel=works]'); await page.waitForTimeout(200);
  check(await page.evaluate(() => document.activeElement?.dataset?.tab) === 'works', 'والتبويب المختار بلوحة المفاتيح يبقى في التركيز');
  await ctx.close();
}
async function data(browser, w, h) {
  console.log(`${state.tag} (3) البيانات والحساب`);
  const { ctx, page } = await open(browser, { w, h, hash: NOURA + '&tab=data' });
  check(await until(page, () => /\+966 50 000 0000/.test(document.querySelector('[data-contact]')?.innerText || '')), 'المالك يرى التواصل');
  check(await until(page, () => /noura@example\.test/.test(document.querySelector('[data-account]')?.innerText || '')), 'والحساب المرتبط');
  check(/في منظومة: غير محدد ← داخلي/.test(await T(page, '[data-hist]')) && /الانتماء العام: غير محدد ← خارجي/.test(await T(page, '[data-hist]')), 'سجل الانتماء في قائمة واحدة', await T(page, '[data-hist]'));
  await page.locator('[data-contact-edit]').click(); await page.locator('#modal-body [data-name=phone]').fill('+966 55 111 1111'); await save(page);
  check(/55 111 1111/.test(await T(page, '[data-contact]')), 'تعديل الهاتف');
  const kept = await page.evaluate(() => Object.entries(localStorage).filter(([k, v]) => k !== 'manzuma_wb_v4' && v.includes('111 1111')).map(([k]) => k));
  check(!kept.length, 'والرقم ليس في طابور ولا سجل على الجهاز', kept.join(','));
  await undo(page); check(/50 000 0000/.test(await T(page, '[data-contact]')), 'و«تراجع» يعيده');
  await page.locator('[data-unlink-account]').click(); await page.waitForTimeout(450);
  check(!(await LS(page, 'person_accounts')).some(a => a.individual_id === 'ind1') && await has(page, '[data-link-account]') === 1, 'فصل الحساب', await T(page, '[data-account]'));
  await undo(page); check((await LS(page, 'person_accounts')).some(a => a.individual_id === 'ind1' && a.user_id === 'u1'), 'و«تراجع» يعيده');
  await go(page, '#resources?rt=ind&rid=ind3&tab=data');
  await page.locator('[data-link-account]').click(); await page.waitForSelector('#modal-body [data-name=user]');
  check(/noura@example\.test/.test(await T(page, '#modal-body')) && !(await page.locator('#modal-body [data-name=user] option').allInnerTexts()).some(x => /noura|salem/.test(x)), 'المرتبط بغيره يظهر باسم صاحبه ولا يُختار');
  await page.locator('#modal-body [data-name=user]').selectOption('u4'); await page.locator('#modal-confirm').click(); await page.waitForTimeout(400);
  check(/يعرض الحساب new@example\.test بعد الربط المهام المشتركة مع فيصل الدوسري/.test(await T(page, '#modal-body')) && /غير مفعّل بعد/.test(await T(page, '#modal-body')), 'التأكيد يقول ماذا سيرى، وأنه غير مفعّل', await T(page, '#modal-body'));
  await save(page); check((await LS(page, 'person_accounts')).some(a => a.individual_id === 'ind3' && a.user_id === 'u4'), 'رُبط');
  await ctx.close();
}
async function others(browser, w, h) {
  console.log(`${state.tag} (4) لغير المالك`);
  let { ctx, page } = await open(browser, { w, h, as: 'viewer', hash: NOURA + '&tab=data' });
  check(await has(page, '.it-tab') === 2 && await has(page, '[data-panel=overview]') === 1, 'المشاهد: تبويبان، و tab=data يعود إلى «نظرة»');
  check(await has(page, '[data-tab=meetings]') === 0 && !/اجتماع|تقييم|درجة|نقاط/.test(await T(page, '#app-root')), 'ولا اجتماعات ولا تقييم لغير المالك');
  check(!/966|example\.test|تفضّل اجتماعات/.test(await T(page, '#app-root')) && await has(page, '[data-panel] [data-pt]') === 0, 'بلا رقم ولا بريد ولا ملاحظات ولا خانات');
  check(/المهام التي يحق لك رؤيتها فقط/.test(await T(page, '[data-card=tasks]')), 'ويُقال له إن القائمة ما يحق له');
  await ctx.close();
  ({ ctx, page } = await open(browser, { w, h, as: 'editor', hash: NOURA + '&tab=data' }));
  check(await has(page, '[data-card=contact]') === 0 && await has(page, '[data-card=account]') === 0 && !/966|noura@/.test(await T(page, '#app-root')), 'المحرر لا يرى التواصل ولا الحساب');
  await ctx.close();
  ({ ctx, page } = await open(browser, { w, h, as: 'noura', hash: NOURA + '&tab=data' }));
  check(await until(page, () => /\+966 50 000 0000/.test(document.querySelector('[data-contact]')?.innerText || '')) && await has(page, '[data-contact-edit]') === 0, 'صاحبة الصفحة ترى بيانات تواصلها ولا تعدّلها');
  await page.locator('[data-tab=works]').click(); await page.waitForSelector('[data-panel=works]');
  check(await has(page, '[data-pt=t3]') === 1 && !/كتابة خطة التدريب/.test(await T(page, '#app-root')), 'تنجز ما أُرسل إليها، ولا ترى ما لم يُرسل');
  await go(page, '#resources?rt=ind'); await page.locator('a[href*="rid=ind2"], [data-rid="ind2"]').first().click(); await page.waitForTimeout(450);
  check(await has(page, '[data-panel=overview]') === 1 && !/tab=/.test(new URL(page.url()).hash), 'التبويب لا ينتقل إلى الفرد التالي', page.url());
  await ctx.close();
}
async function inOrg(browser, w, h) {
  console.log(`${state.tag} (5) من كيان كامل`);
  const { ctx, page } = await open(browser, { w, h, hash: '#resources?rt=ind&f_o=o1&rid=ind1&tab=works' });
  const t = await T(page, '#app-root');
  check(/إعداد دليل الحوكمة/.test(t) && /مراجعة اللائحة المالية/.test(t) && !/اتصال تمهيدي/.test(t) && /بلا ربط، لا تُعدّ هنا/.test(t), 'مهام العمل والمجلس داخل الكيان، وغير المربوطة تُذكر بعددها', t.slice(0, 300));
  await page.locator('[data-loose] a').click(); await page.waitForTimeout(450); check(/اتصال تمهيدي/.test(await T(page, '#app-root')), 'ورابطها يفتح الصفحة بها');
  await go(page, '#resources?rt=ind&f_o=o2&rid=ind1'); check(!/لا مهام ظاهرة لك/.test(await T(page, '[data-card=tasks]')) && /بلا ربط، لا تُعدّ هنا\. اعرضها/.test(await T(page, '[data-card=tasks]')), 'ولا يُقال «لا مهام» وهناك مهمة بلا ربط', await T(page, '[data-card=tasks]'));
  await go(page, '#resources?rt=ind&f_o=o2&rid=ind2'); check(await until(page, () => document.querySelector('[data-outside]')), 'من خارج النطاق: يُقال ذلك وتُفتح صفحته');
  await go(page, '#resources?rt=ind&f_o=o2');
  await page.locator('[data-add]').first().click(); await page.waitForSelector('#modal-body [data-name=name_ar], #modal-body [data-name=name]');
  check(/الفرد يُضاف إلى «مكتب المشاريع» مباشرة/.test(await T(page, '#modal-body')), 'النموذج يقول أين يُضاف', await T(page, '#modal-body'));
  await page.locator('#modal-body [data-name=name_ar], #modal-body [data-name=name]').first().fill('ليلى العمري'); await save(page);
  const p = (await LS(page, 'individuals')).find(x => x.name_ar === 'ليلى العمري');
  check(p && (await LS(page, 'resource_orgs')).some(r => r.individual_id === p.id && r.org_id === 'o2' && !r.deleted_at), 'الفرد وانتماؤه معاً');
  check(p && !JSON.stringify(p).includes('o2') && /ليلى العمري/.test(await T(page, '#app-root')), 'ويظهر في الكيان، ولا كيان على صفه', JSON.stringify(p));
  await ctx.close();
}
async function seats(browser, w, h) {
  console.log(`${state.tag} (6) المقعد المثبت`);
  const { ctx, page } = await open(browser, { w, h, hash: '#seats?council=c3', wait: '.st-seat' });
  const aff = async (o) => (await LS(page, 'resource_orgs')).find(r => r.individual_id === 'ind1' && r.org_id === o && !r.deleted_at)?.affiliation;
  const general = (await LS(page, 'individuals')).find(p => p.id === 'ind1').affiliation;
  await page.locator('.st-seat[data-seat="2"] [data-to=confirmed]').first().click(); await page.waitForTimeout(700);
  check(await aff('o2') === 'internal' && await aff('o1') === 'internal', 'صارت داخلية في كيان المجلس');
  check((await LS(page, 'individuals')).find(p => p.id === 'ind1').affiliation === general, 'والانتماء العام كما هو');
  check(await toast(page, 'والانتماء إلى «مكتب المشاريع»: داخلي'), 'والرسالة تقول ذلك');
  const box = await page.evaluate(() => { const t = [...document.querySelectorAll('.toast')].pop(), r = document.createRange(); r.selectNodeContents(t); const a = t.getBoundingClientRect(), b = r.getBoundingClientRect(); return [a.width, a.right - b.right, a.left >= 0]; });
  check(box[1] >= 14 && box[2] && (w > 760 || box[0] > 240), 'والإشعار الطويل يُقرأ كاملاً', box.join());
  await undo(page); check(await aff('o2') === 'external', '«تراجع» يعيد ما كان', await aff('o2'));
  await ctx.close();
}
async function merge(browser, w, h) {
  console.log(`${state.tag} (9) الدمج، وما وصل`);
  let { ctx, page } = await open(browser, { w, h, hash: NOURA + '&tab=data' });
  const ask = async () => { await page.locator('[data-merge]').click(); await page.waitForSelector('#modal-body [data-name=into]'); await page.locator('#modal-confirm').click(); await page.waitForTimeout(500); };
  await ask(); check(/انقل هذه أولاً/.test(await T(page, '#modal-body')) && /مهام كتبتها أنت/.test(await T(page, '#modal-body')) && !/^ادمج$/.test(await T(page, '#modal-confirm')), 'ما يمنع الدمج يُقال قبل زر «ادمج»', await T(page, '#modal'));
  await ctx.close();
  const others = [{ ...FIXTURE.tasks[6], assignee: 'فيصل الدوسري', assignee_individual_id: 'ind3' }, { ...FIXTURE.tasks[0], id: 'old', assignee: 'فيصل الدوسري', assignee_individual_id: 'ind3', share_person_id: null, done: true, done_at: `${day(-40)}T09:00:00Z` }];
  ({ ctx, page } = await open(browser, { w, h, hash: '#resources?rt=ind&rid=ind3&tab=data', seed: { tasks: others } }));
  await ask(); check(/المهام المنجزة ومهام كتبها غيرك تبقى على الاسم القديم/.test(await T(page, '#modal-body')), 'مهمة كتبها غيري، ومنجزة كتبتها، لا تمنعان', await T(page, '#modal-body')); await page.locator('#modal-confirm').click(); await page.waitForTimeout(600);
  check(!(await LS(page, 'individuals')).some(p => p.id === 'ind3' && !p.deleted_at && p.is_active !== false), 'ويتم الدمج'); await ctx.close();
  ({ ctx, page } = await open(browser, { w, h, as: 'noura', hash: '#tasks', wait: '.tk-new, .tk-allclear' }));
  check(await has(page, '.tk-new') > 0 && await has(page, '.tk-allclear') === 0, 'لا «لا جديد» وفي الصفحة ما وصل الآن'); await ctx.close();
}
async function lead(browser, w, h) {
  console.log(`${state.tag} (7) «القيادة»`);
  for (const as of ['owner', 'noura']) {
    const { ctx, page } = await open(browser, { w, h, mode: 'lead', as });
    for (const tab of ['overview', 'works', 'data']) {
      await page.locator(`[data-tab=${tab}]`).click(); await page.waitForSelector(`[data-panel=${tab}]`);
      const n = await page.evaluate(() => [...document.querySelectorAll('#app-root [data-mut], #app-root input[type=checkbox], #app-root [data-edit], #app-root [data-merge]')].filter(e => e.offsetParent).length);
      check(n === 0, `${as} · ${tab}: لا خانة ولا زر كتابة`, n);
    }
    check(/في التشغيل/.test(await T(page, '.psn-hero')), `${as}: «في التشغيل» موجود`, await T(page, '.psn-hero'));
    check(await over(page) <= 0, 'لا تمرير أفقي');
    await ctx.close();
  }
}
async function off(browser, w, h) {
  console.log(`${state.tag} (8) بلا v6_115`);
  const { ctx, page } = await open(browser, { w, h, sharing: false, wait: '[data-badge]' });
  check(await has(page, '.psn-hero') === 0 && await has(page, '[data-reach], [data-contact], [data-account], [data-assign-person]') === 0, 'صفحة الفرد السابقة، بلا أي عنصر جديد');
  await page.locator('[data-person-task]').first().click(); await page.waitForTimeout(400);
  check(await has(page, '#modal-body [data-reach], #modal-body [data-sf-edit]') === 0, 'ونموذج الإسناد السابق');
  await ctx.close();
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    state.tag = `[${w}]`;
    for (const f of [page1, assign, data, others, inOrg, seats, merge, lead, off]) { try { await f(browser, w, h); } catch (e) { fail(`${f.name}: ${String(e.message).split('\n').slice(0, 3).join(' ')}`); } }
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.log(`\n✗ person: ${failures.length} إخفاق`); process.exit(1); }
console.log('\n✓ person: كل الفحوص نجحت');
