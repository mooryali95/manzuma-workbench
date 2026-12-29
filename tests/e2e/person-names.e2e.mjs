/**
 * person-names.e2e.mjs — «أسماء الاجتماعات والورش ← الموارد» (v6_116، 1280 و390) بتغذية MI مزيّفة:
 *   (1) الاستيراد يهبط على بطاقته بـ«من هؤلاء؟»، واعتماد تكليف قبل الربط نص فقط  (2) القائمة: لا ربط بلا اختيار، والجهة مطوية
 *   (3) «شخص آخر…» ينقل المهمة باسمه الرسمي، و«تراجع» كامل  (4) الاجتماع التالي: «أكدته من قبل» ولا يُربط وحده
 *   (5) «مورد جديد…» و«تجاهل»/«أرجِع»  (6) مهمة الاجتماع باسم مطابق سؤال على الملف  (7) اسمان متشابهان، والاسم في خمسة اجتماعات  (8) تبويب «الاجتماعات» و«ليس هو»
 *   (9) اعتماد تكليفين مربوطين، والمجلس لا يقرأ اسماً لم يؤكد  (10) الدمج ينقل الاجتماعات والمهام  (11) ورشة من MI
 *   (12) غير المالك: لا شيء ولا طلب  (13) «القيادة» ودون اتصال وقبل الترحيل. ومع العرض: لا تمرير أفقي، وأهداف 44 تُنقر فعلاً، وإتاحة.
 *   (14) بعد الجواب: التمرير والتركيز وعدد التبويب  (15) العلامات وسطر المجلس  (16) «ليس هو» بصيغته والتركيز بعده  (17) لوحة المفاتيح في اعتماد الشخص  (18) قراءة قديمة أو متعذرة، ومغادرة الصفحة
 * التشغيل: node tests/e2e/person-names.e2e.mjs
 */
import { chromium } from 'playwright';
import { serve, kit, FIXTURE } from './people.data.mjs';
import { FEED, imported, mtask, pname } from './person-names.data.mjs';

const { server, base } = await serve();
const failures = [], { state, fail, check, T, over, LS, until, toast, undo, go, open, axe, small } = kit(base, failures);
const has = (page, sel) => page.locator(sel).count();
const NAMES = '#workshops?sub=names', SALEM = '#resources?rt=ind&rid=ind2', J = JSON.stringify;
const q = (page, heard) => page.locator('.pn-card').filter({ has: page.locator('.pn-h', { hasText: `«${heard}»` }) });
const TX = async (page, heard) => (await q(page, heard).innerText()).replace(/\s+/g, ' ');
const names = async (page) => (await LS(page, 'person_names')).map(r => [r.source_id, r.heard, r.individual_id]);
const task = async (page, title) => (await LS(page, 'tasks')).find(t => t.title === title && !t.deleted_at);
const ok = async (page) => { await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(450); };
const diff = async (page) => { await page.waitForSelector('[data-imp="diff"]', { timeout: 5000 }); await ok(page); };
const act = async (page, heard, a, sel = '') => { await q(page, heard).locator(`[data-pn-act="${a}"]${sel}`).first().click(); await page.waitForTimeout(450); };
const pickOther = async (page, heard, id) => { await act(page, heard, 'other'); await page.locator('#modal-body [data-name="who"]').selectOption(id); await ok(page); };
/* الزر يُنقر فعلاً: ما في وسطه هو نفسه، لا شريط ثابت فوقه */
const hittable = (page, sel) => page.evaluate(async s => {
  const bad = [];
  for (const b of document.querySelectorAll(s)) {
    if (!b.offsetParent || !b.checkVisibility()) continue;
    b.scrollIntoView({ block: 'center' }); await new Promise(r => requestAnimationFrame(r));
    const r = b.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!b.contains(at)) bad.push(`${b.innerText.trim()} تحت ${at?.className || at?.tagName}`);
  }
  return bad;
}, sel);
const fits = async (page, what, sel) => {
  check(await over(page) <= 0, `${what}: لا تمرير أفقي`, await over(page));
  const s = await small(page, sel); check(!s.length, `${what}: أهداف اللمس 44`, s.join(' ؛ '));
  const h = await hittable(page, `${sel} button`); check(!h.length, `${what}: الأزرار تُنقر`, h.join(' ؛ '));
  await axe(page, sel, what);
};
const PEOPLE = [...FIXTURE.individuals, { id: 'ind4', name_ar: 'سارة' }];
const seedOf = (x = {}) => ({ individuals: PEOPLE, mi_feed: [], mi_meetings: [], person_names: [], ...x });

async function importOne(page, id, council = '') {
  await go(page, '#workshops?sub=mi');
  const card = page.locator(`[data-mi-card="${id}"]`);
  await card.waitFor({ timeout: 5000 });
  await card.locator('[data-mi-act="import"]').click(); await page.waitForSelector('#modal-body [data-name="ent"]');
  if (council) await page.locator('#modal-body [data-name="council"]').selectOption(council);
  await ok(page); await diff(page); await page.waitForTimeout(500);
}
async function main(browser, w, h) {
  console.log(`${state.tag} (1) الاستيراد والاعتماد قبل الربط`);
  const { ctx, page } = await open(browser, { w, h, seed: seedOf({ mi_feed: FEED }), hash: '#workshops?sub=mi', wait: '[data-mi-card="mi_1"]' });
  await importOne(page, 'mi_1');
  check(/sub=mi&mid=mi_1/.test(await page.evaluate(() => location.hash)) && await has(page, '.mi-card') === 1, 'هبطت الصفحة على البطاقة وحدها', await page.evaluate(() => location.hash));
  check((await T(page, '[data-mi=names]')).startsWith('من هؤلاء؟') && await has(page, '[data-mi=names] .pn-card') === 2, '«من هؤلاء؟» باسمين، والجهة ليست منهما', await T(page, '[data-mi=names]'));
  const top = await page.evaluate(() => { const r = document.querySelector('[data-mi=names] .pn-acts').getBoundingClientRect(), n = document.querySelector('.main-nav'); return { y: Math.round(r.bottom), end: Math.round(getComputedStyle(n).position === 'fixed' ? n.getBoundingClientRect().top : innerHeight) }; });
  check(top.y <= top.end, 'أول سؤال وأزراره على الشاشة بلا تمرير', J(top));
  await fits(page, 'بطاقة الاجتماع', '[data-mi=names]');
  await page.locator('[data-mi-task="1"] input').uncheck(); await page.locator('[data-mi-act="tasks"]').click(); await diff(page);
  let t = await task(page, 'إعداد عرض النمو');
  check(t?.assignee === 'أبو أحمد' && t.assignee_individual_id == null, 'المهمة بالاسم المسموع نصاً', J(t));

  console.log(`${state.tag} (2) القائمة`);
  await go(page, NAMES); await page.waitForSelector('.pn-card');
  check(/ورد «أبو أحمد»، من هو؟/.test(await q(page, 'أبو أحمد').innerText()) && await q(page, 'أبو أحمد').locator('[data-pn-act=pick]').count() === 0, '«أبو أحمد» بلا اقتراح');
  check(/هل هو سارة؟/.test(await q(page, 'سارة').innerText()) && /الاسم نفسه/.test(await q(page, 'سارة').innerText()), '«سارة» سؤال', await q(page, 'سارة').innerText());
  check((await names(page)).length === 0, 'ولا شيء رُبط');
  const org = page.locator('[data-pn-fold=orgs]');
  check(!(await org.getAttribute('open')) && /جهات وليست أفراداً \(1\)/.test(await org.innerText()) && !(await T(page, '.pn-list')).includes('شركة رواد'), 'الجهة في المطوية وحدها');
  check(await page.evaluate(() => { const a = document.querySelector('.ws-tabs .on').getBoundingClientRect(); return a.left >= -1 && a.right <= innerWidth + 1; }), 'التبويب المفتوح ظاهر كاملاً');
  await fits(page, 'القائمة', '.ws-names-panel');

  console.log(`${state.tag} (3) شخص آخر`);
  const n0 = (await LS(page, 'tasks')).filter(x => x.assignee_individual_id === 'ind2').length;
  await pickOther(page, 'أبو أحمد', 'ind2');
  t = await task(page, 'إعداد عرض النمو');
  check(t.assignee_individual_id === 'ind2' && t.assignee === 'سالم الأحمد' && t.share_person_id == null && t.follow_council_id == null, 'إلى سالم باسمه الرسمي، وخاصة', J(t));
  check(await toast(page, 'وانتقلت مهمة') && await q(page, 'أبو أحمد').count() === 0, 'الرسالة بالعدد، والسؤال زال');
  await undo(page);
  t = await task(page, 'إعداد عرض النمو');
  check(t.assignee === 'أبو أحمد' && t.assignee_individual_id == null && !(await names(page)).length && await q(page, 'أبو أحمد').count() === 1, '«تراجع» يعيد النص والقائمة', J(t));
  await pickOther(page, 'أبو أحمد', 'ind2');
  await go(page, SALEM + '&tab=works');
  check((await T(page, '[data-panel=works]')).includes('إعداد عرض النمو') && (await LS(page, 'tasks')).filter(x => x.assignee_individual_id === 'ind2').length === n0 + 1, 'والمهمة في ملفه');

  console.log(`${state.tag} (4) الاجتماع التالي`);
  await importOne(page, 'mi_2');
  check(/ورد «أبو أحمد»، هل هو سالم الأحمد؟/.test(await T(page, '[data-mi=names]')) && /أكدته من قبل/.test(await T(page, '[data-mi=names]')), 'يُقترح من أُكّد', await T(page, '[data-mi=names]'));
  await go(page, SALEM + '&tab=meetings'); await page.waitForSelector('[data-card=meetings]');
  check(await has(page, '[data-mt]') === 1, 'وليس في ملفه قبل «نعم، هو»');
  await go(page, '#workshops?sub=mi&mid=mi_2'); await page.waitForSelector('.pn-card');
  await act(page, 'أبو أحمد', 'pick'); await go(page, SALEM + '&tab=meetings');
  check(await has(page, '[data-mt]') === 2, 'وبعدها في ملفه');

  console.log(`${state.tag} (5) مورد جديد، وتجاهل`);
  await go(page, NAMES); await act(page, 'سارة', 'new');
  check(await has(page, '#modal-body [data-pn-dup=ind4]') === 1, 'يُنبَّه إلى المشابه قبل التكرار');
  await page.locator('#modal-body [data-name="name"]').fill('سارة العنزي'); await ok(page);
  const p = (await LS(page, 'individuals')).find(x => x.name_ar === 'سارة العنزي');
  check(p && p.affiliation === 'external' && !p.notes && !JSON.stringify(p).includes('اجتماع') && (await LS(page, 'resource_orgs')).some(r => r.individual_id === p.id && r.org_id === 'o1'), 'خارجي بلا ملاحظة وداخل كيان الاجتماع', J(p));
  await undo(page); const back = (await LS(page, 'individuals')).find(x => x.id === p.id);
  check((!back || back.deleted_at) && await q(page, 'سارة').count() === 1, '«تراجع» يرفعه ويعيد السؤال');
  await act(page, 'سارة', 'ignore');
  check(await q(page, 'سارة').count() === 0 && J((await names(page)).filter(r => r[1] === 'سارة')) === J([['mi_1', 'سارة', null]]) && await has(page, '[data-names=none]') === 1, 'تُجوهل، والقائمة فارغة برسالتها');
  await page.locator('[data-pn-fold=ignored] summary').click(); await page.locator('[data-pn-back]').click(); await page.waitForTimeout(500);
  check(await q(page, 'سارة').count() === 1, '«أرجِع» يعيده');
  await ctx.close();
}
async function many(browser, w, h) {
  console.log(`${state.tag} (7) اسمان، وخمسة اجتماعات`);
  const mt = [1, 2, 3, 4, 5].map(i => imported('m' + i, `اجتماع ${i}`, i, { participants: ['سالم'] })).concat(imported('m6', 'اجتماع سارة', 6, { participants: ['سارة'] }));
  const { ctx, page } = await open(browser, { w, h, seed: seedOf({ individuals: [...PEOPLE, { id: 'ind5', name_ar: 'سارة المطيري' }], mi_meetings: mt }), hash: NAMES, wait: '.pn-card' });
  check(await q(page, 'سارة').locator('[data-pn-act=pick]').count() === 2 && !/نعم، هو/.test(await q(page, 'سارة').innerText()), 'زران بالاسمين بلا «نعم، هو»');
  check(/نعم، هو \(3\)/.test(await TX(page, 'سالم')) && /وورد أيضاً في اجتماعين: لا يشملهما الجواب/.test(await TX(page, 'سالم')), 'الجواب لثلاثة ظاهرة', await TX(page, 'سالم'));
  await act(page, 'سالم', 'pick');
  check((await names(page)).length === 3 && await q(page, 'سالم').count() === 1 && await q(page, 'سالم').locator('[data-pn-event]').count() === 2, 'والاثنان الباقيان سؤال', J(await names(page)));
  await q(page, 'سالم').locator('[data-pn-ev]').first().uncheck();
  check(/نعم، هو \(1\)/.test(await TX(page, 'سالم')), 'إزالة العلامة تُنقص العدد');
  await act(page, 'سالم', 'pick'); check((await names(page)).length === 4, 'وما أُزيلت علامته لا يُربط');
  await ctx.close();
}
/* مهمة اجتماع باسم مطابق لا تُحسب على أحد حتى يؤكد، والعلامة تختار ما ينتقل */
async function held(browser, w, h) {
  console.log(`${state.tag} (6) قبل التأكيد`);
  const s = seedOf({ tasks: [mtask('q1', 'إعداد القائمة', { assignee: 'سارة' }), mtask('q2', 'مراجعة العقد', { assignee: 'سارة' }), mtask('q3', 'مهمة كتبتها بيدي', { assignee: 'سارة', source: 'manual' })],
    mi_meetings: [imported('m1', 'اجتماع الشراكات', 3, { actions: [{ text: 'إعداد القائمة', owner: 'سارة' }, { text: 'مراجعة العقد', owner: 'سارة' }], applied: { a: { 0: 'q1', 1: 'q2' } } })] });
  const { ctx, page } = await open(browser, { w, h, seed: s, hash: '#resources?rt=ind&rid=ind4&tab=works', wait: '[data-panel=works] [data-unconfirmed]' });
  const txt = await T(page, '[data-panel=works]');
  check(!/إعداد القائمة|مراجعة العقد/.test(txt) && /مهمة كتبتها بيدي/.test(txt) && /مهمتان من اجتماعات باسم مطابق، لم تؤكدهما/.test(txt), 'مهمتا الاجتماع سؤال، واليدوية كما هي', txt);
  await go(page, NAMES); await page.waitForSelector('.pn-card');
  check(await q(page, 'سارة').locator('[data-pn-task]').count() === 2, 'المهمتان بعلامتيهما');
  await q(page, 'سارة').locator('[data-pn-task=q2]').uncheck(); await act(page, 'سارة', 'pick');
  check((await task(page, 'إعداد القائمة')).assignee_individual_id === 'ind4' && (await task(page, 'مراجعة العقد')).assignee_individual_id == null, 'وتنتقل التي عليها العلامة وحدها');
  await ctx.close();
}
const LINKED = () => seedOf({
  mi_meetings: [imported('m1', 'اجتماع الشراكات', 3, { participants: ['أبو أحمد'], actions: [{ text: 'صياغة الاتفاقية', owner: 'أبو أحمد' }, { text: 'زيارة الجامعة', owner: 'أبو أحمد' }, { text: 'دعوة الشركاء', owner: 'سارة' }], applied: { a: { 0: 'q1', 1: 'q2' } } }), imported('m2', 'اجتماع آخر', 1)],
  tasks: [...FIXTURE.tasks, mtask('q1', 'صياغة الاتفاقية', { assignee: 'سالم الأحمد', assignee_individual_id: 'ind2' }), mtask('q2', 'زيارة الجامعة', { assignee: 'د. نورة القحطاني', assignee_individual_id: 'ind1' })],
  person_names: [pname('n1', 'm1', 'أبو أحمد', 'ind2', { task_ids: ['q1', 'q2'] })] });
async function profile(browser, w, h) {
  console.log(`${state.tag} (8) الملف`);
  const { ctx, page } = await open(browser, { w, h, seed: LINKED(), hash: SALEM + '&tab=meetings', wait: '[data-mt]' });
  const txt = await T(page, '[data-card=meetings]');
  check(await has(page, '.it-tab') === 4 && /حضر/.test(txt) && /أُسند إليه/.test(txt) && /ورد باسم «أبو أحمد»/.test(txt) && /صياغة الاتفاقية في المهام · مفتوحة/.test(txt), 'ما ورد به وحالة تكليفه', txt);
  check(/زيارة الجامعة[^·]*(غير|آخر|نُقلت|أُسندت)/.test(txt), 'وما صار لغيره يُقال', txt);
  check(!/تقييم|درجة|نقاط/.test(await T(page, '#app-root')), 'بلا تقييم');
  check(await page.evaluate(() => { const a = document.querySelector('.it-tabs .on').getBoundingClientRect(); return a.left >= -1 && a.right <= innerWidth + 1; }), 'التبويب المفتوح ظاهر كاملاً');
  await fits(page, 'تبويب الاجتماعات', '[data-panel=meetings]');
  await page.locator('[data-not-him]').click(); await page.waitForSelector('[data-imp=diff]');
  check(/صياغة الاتفاقية/.test(await T(page, '#modal-body')) && !/زيارة الجامعة/.test(await T(page, '#modal-body')), 'المعاينة: ما يعود وحده', await T(page, '#modal-body'));
  await ok(page);
  let t = await task(page, 'صياغة الاتفاقية');
  check(t.assignee === 'أبو أحمد' && t.assignee_individual_id == null && (await task(page, 'زيارة الجامعة')).assignee_individual_id === 'ind1' && !(await names(page)).length, '«ليس هو»: عادت نصاً، ومهمة نورة بقيت', J(t));
  await undo(page); t = await task(page, 'صياغة الاتفاقية');
  check(t.assignee_individual_id === 'ind2' && (await names(page)).length === 1 && await has(page, '[data-mt]') === 1, '«تراجع» يعيد الربط', J(t));
  await page.locator('[data-mt] a').click(); await page.waitForSelector('.mi-card');
  check(await has(page, '.mi-card') === 1 && /mid=m1/.test(await page.evaluate(() => location.hash)), 'العنوان يفتح اجتماعه وحده');
  await page.locator('[data-mi=show-all]').first().click(); await page.waitForTimeout(400);
  check(await has(page, '.mi-card') === 2, '«اعرض الكل»');
  await ctx.close();
}
async function approve(browser, w, h) {
  console.log(`${state.tag} (9) الاعتماد`);
  const s = seedOf({ mi_meetings: [imported('m1', 'اجتماع الشراكات', 3, { council_id: 'c1', actions: [{ text: 'تكليف أول', owner: 'أبو أحمد' }, { text: 'تكليف ثان', owner: 'أم خالد' }, { text: 'تكليف ثالث', owner: 'الأستاذة ليلى' }] })],
    person_names: [pname('n1', 'm1', 'أبو أحمد', 'ind2'), pname('n2', 'm1', 'أم خالد', 'ind1')] });
  const { ctx, page } = await open(browser, { w, h, seed: s, hash: '#workshops?sub=mi&mid=m1', wait: '.mi-card [data-mi-act=tasks]' });
  check(/د. نورة القحطاني \(ورد «أم خالد»\)/.test(await T(page, '[data-mi=props]')), 'المنفّذ المربوط وما ورد به', await T(page, '[data-mi=props]'));
  await page.locator('[data-mi-act=tasks]').click(); await page.waitForSelector('[data-imp=diff]');
  check(!/أرسلها إلى/.test(await T(page, '#modal-body')), 'لا «أرسلها إلى» لأكثر من منفّذ', await T(page, '#modal-body'));
  check(/ليلى/.test(await T(page, '#modal-body')), 'ومن لم يؤكد يُسمى في المعاينة');
  if (await has(page, '[data-sf-edit]')) await page.locator('[data-sf-edit]').click();
  await page.locator('[data-sf-reach]').selectOption('other'); await page.locator('[data-sf-council]').selectOption('c1');
  await ok(page);
  const a = await task(page, 'تكليف أول'), b = await task(page, 'تكليف ثان'), c = await task(page, 'تكليف ثالث');
  check(a.assignee_individual_id === 'ind2' && b.assignee_individual_id === 'ind1' && b.assignee === 'د. نورة القحطاني', 'لكل تكليف فرده', J([a.assignee, b.assignee]));
  check(a.follow_council_id === 'c1' && c.follow_council_id === 'c1' && c.assignee == null, 'والمجلس لا يصله اسم لم يؤكد', J(c));
  check((await LS(page, 'person_names')).every(r => r.task_ids.length === 1), 'والمهمة في صف ربطها');
  await ctx.close();
}
async function merge(browser, w, h) {
  console.log(`${state.tag} (10) الدمج`);
  const s = seedOf({ tasks: [mtask('q1', 'مهمة مفتوحة', { assignee: 'فيصل الدوسري', assignee_individual_id: 'ind3' }), mtask('q2', 'مهمة منجزة', { assignee: 'فيصل الدوسري', assignee_individual_id: 'ind3', done: true, done_at: new Date().toISOString() })],
    mi_meetings: [imported('m1', 'اجتماع الشراكات', 3, { actions: [{ text: 'مهمة مفتوحة', owner: 'أبو فهد' }, { text: 'مهمة منجزة', owner: 'أبو فهد' }], applied: { a: { 0: 'q1', 1: 'q2' } } })], person_names: [pname('n1', 'm1', 'أبو فهد', 'ind3', { task_ids: ['q1', 'q2'] })] });
  const { ctx, page } = await open(browser, { w, h, seed: s, hash: '#resources?rt=ind&rid=ind3&tab=data' });
  await page.locator('[data-merge]').click(); await page.locator('#modal-body [data-name=into]').selectOption('ind2'); await ok(page); await page.waitForTimeout(300);
  check(/اجتماع/.test(await T(page, '#modal-body')), 'المعاينة تذكر الاجتماعات', await T(page, '#modal-body'));
  await ok(page); await page.waitForTimeout(400);
  const of = async () => [(await names(page))[0]?.[2], (await task(page, 'مهمة مفتوحة'))?.assignee_individual_id, (await task(page, 'مهمة منجزة'))?.assignee_individual_id];
  check(J(await of()) === J(['ind2', 'ind2', 'ind2']), 'الاجتماع والمهمتان إلى سالم', J(await of()));
  await undo(page); await page.waitForTimeout(400);
  check(J(await of()) === J(['ind3', 'ind3', 'ind3']) && (await LS(page, 'individuals')).some(p => p.id === 'ind3' && !p.deleted_at), '«تراجع» يعيدها', J(await of()));
  await ctx.close();
}
const cardOf = (id, col, title, x = {}) => ({ id, col, title, state: 'proposed', note: 'ملاحظة سرية', quote: 'اقتباس سري', ...x });
async function workshop(browser, w, h) {
  console.log(`${state.tag} (11) ورشة من MI`);
  const s = seedOf({ individuals: [...PEOPLE, { id: 'ind5', name_ar: 'سالم المطيري' }, { id: 'ind6', name_ar: 'أحمد' }], mi_meetings: [imported('m1', 'اجتماع مغلق', 3)],
    workshops: [{ id: 'w1', title: 'اجتماع مغلق', status: 'draft', source: 'mi', mi_meeting_id: 'm1', org_id: 'o1', created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      cards: [cardOf('c1', 'tasks', 'كتابة المسودة', { owner: 'سالم' }), cardOf('c2', 'people', 'سالم'), cardOf('c3', 'people', 'أبو أحمد'), cardOf('c4', 'entities', 'شركة البيان')] }] });
  const { ctx, page } = await open(browser, { w, h, seed: s, hash: '#workshop?id=w1', wait: '[data-ws-act=approve]' });
  const go1 = async (id) => { await page.locator(`[data-ws-act=approve][data-id=${id}]`).click(); await page.waitForTimeout(500); };
  await go1('c1'); await ok(page); await diff(page);
  check((await task(page, 'كتابة المسودة'))?.assignee === 'سالم', 'المهمة بالاسم المسموع قبل التأكيد', J(await task(page, 'كتابة المسودة')));
  await go1('c2');
  check(await has(page, '[data-pn-ask] [data-pn-act=pick]') === 2 && !/نعم، هو/.test(await T(page, '[data-pn-ask]')), 'سالمان: زران', await T(page, '[data-pn-ask]'));
  check(!(await page.locator('#modal-confirm').isVisible()), 'الجواب زر، بلا «حفظ»'); await fits(page, 'سؤال البطاقة', '[data-pn-ask]');
  await page.locator('[data-pn-ask] [data-person=ind5]').click(); await page.waitForTimeout(600);
  const t = await task(page, 'كتابة المسودة');
  check(t.assignee_individual_id === 'ind5' && J(await names(page)) === J([['m1', 'سالم', 'ind5']]), 'رُبط الاسم وانتقلت المهمة', J([t.assignee, await names(page)]));
  await undo(page);
  check((await task(page, 'كتابة المسودة')).assignee === 'سالم' && !(await names(page)).length && (await LS(page, 'workshops'))[0].cards.find(c => c.id === 'c2').state === 'proposed', '«تراجع» يعيد البطاقة والاسم والمهمة');
  await go1('c3'); check(await has(page, '[data-pn-ask] [data-pn-act=pick]') === 0, '«أبو أحمد» لا يقترح «أحمد»');
  await page.locator('#modal-cancel, [data-modal-cancel]').first().click(); await page.waitForTimeout(400);
  check(await page.locator('[data-ws-act=approve][data-id=c3]').count() === 1, 'الإلغاء لا يعتمد شيئاً');
  await go1('c4'); await diff(page);
  const e = (await LS(page, 'entities')).find(x => x.name_ar === 'شركة البيان');
  check(e && !/ملاحظة سرية|اقتباس|اجتماع مغلق/.test(J(e)), 'الجهة بلا ملاحظة ولا عنوان الاجتماع', J(e));
  await ctx.close();
}
/* مكان المالك في الصفحة: التمرير والتركيز والعدد بعد كل جواب */
const focusOf = (page) => page.evaluate(() => { const a = document.activeElement; return { text: (a?.innerText || '').replace(/\s+/g, ' ').trim(), card: a?.closest('[data-mi-card]')?.dataset.miCard || '', sel: a?.matches('.pn-h') ? 'pn-h' : a?.matches('h5') ? 'h5' : a?.matches('[data-not-him]') ? 'not-him' : a?.matches('.it-tab') ? 'tab' : a?.tagName }; });
const atY = (page) => page.evaluate(() => Math.round(scrollY));
async function place(browser, w, h) {
  console.log(`${state.tag} (14) المكان بعد الجواب`);
  const who = ['زياد', 'ماجد', 'وليد', 'هيثم', 'رامي', 'باسل', 'طلال', 'نايف', 'فواز', 'مازن', 'عادل', 'سامر'];
  const s = seedOf({ mi_meetings: who.map((n, i) => imported('m' + i, `اجتماع ${n}`, i + 1, { participants: i === 7 ? [n, 'أم خالد'] : [n], actions: i === 8 ? [{ text: 'إرسال العرض' }] : [], summary_preview: 'خطة الربع القادم وما تبقى من أعمال الشراكات.' })) });
  const { ctx, page } = await open(browser, { w, h, seed: s, hash: NAMES, wait: '.pn-card' });
  const near = async (y, what) => { const now = await atY(page); check(y > 150 && Math.abs(now - y) < 40, `${what}: الصفحة في مكانها`, `${y} ← ${now}`); };
  const press = async (loc) => { await loc.scrollIntoViewIfNeeded(); await loc.evaluate(b => b.scrollIntoView({ block: 'center' })); const y = await atY(page); await loc.click(); await page.waitForTimeout(600); return y; };
  let y = await press(q(page, 'رامي').locator('[data-pn-act=ignore]'));
  await near(y, 'القائمة'); let f = await focusOf(page);
  check(f.sel === 'pn-h' && f.text.includes('«باسل»'), 'والتركيز على السؤال الذي حل محله', J(f));
  await undo(page); await near(y, 'التراجع'); check(await q(page, 'رامي').count() === 1, 'وعاد السؤال');

  await go(page, '#workshops?sub=mi&ms=imported'); await page.waitForSelector('.mi-card');
  const count = async () => Number(await page.locator('[data-tab=names] .hub-n').innerText()), n0 = await count(), card = page.locator('[data-mi-card=m7]');
  y = await press(card.locator('.pn-card').first().locator('[data-pn-act=ignore]'));
  await near(y, 'الوارد من MI'); f = await focusOf(page);
  check(f.sel === 'pn-h' && f.card === 'm7' && f.text.includes('«نايف»'), 'والتركيز على السؤال التالي في البطاقة نفسها', J(f));
  check(n0 === 13 && await count() === 12, 'عدد التبويب نقص', `${n0} ← ${await count()}`);
  await press(page.locator('[data-mi-card=m8] [data-mi-act=tasks]')); y = await atY(page); await diff(page); await page.waitForTimeout(400);
  await near(y, 'اعتماد تكليف في الوارد'); check(!!(await task(page, 'إرسال العرض')), 'واعتُمد');
  await press(card.locator('[data-pn-act=ignore]')); f = await focusOf(page);
  check(f.sel === 'h5' && f.card === 'm7', 'وبعد آخر سؤال على عنوان البطاقة', J(f)); check(await count() === 11, 'والعدد معه', await count());
  await ctx.close();
}
async function ticks(browser, w, h) {
  console.log(`${state.tag} (15) العلامات وسطر المجلس`);
  const own = { assignee: 'سارة', follow_council_id: 'c1' };
  const s = seedOf({ tasks: [mtask('q1', 'إعداد القائمة', own), mtask('q2', 'مراجعة العقد', own)], mi_meetings: [imported('m1', 'اجتماع الشراكات', 3, { actions: [{ text: 'إعداد القائمة', owner: 'سارة' }, { text: 'مراجعة العقد', owner: 'سارة' }], applied: { a: { 0: 'q1', 1: 'q2' } } })] });
  const { ctx, page } = await open(browser, { w, h, seed: s, hash: NAMES, wait: '.pn-card' });
  const line = page.locator('[data-pn-council]'), tick = (id) => page.locator(`[data-pn-task=${id}]`);
  check(/^مهام منها يراها/.test(await line.innerText()), 'السطر للمهمتين', await line.innerText());
  await tick('q1').uncheck(); check(/^مهمة منها يراها/.test(await line.innerText()), 'ويتبع العلامة', await line.innerText());
  await tick('q2').uncheck(); check(!(await line.isVisible()), 'ويغيب إن لم ينتقل شيء'); await tick('q2').check(); check(await line.isVisible(), 'ويعود');
  /* أُسندت الثانية يدوياً: لم يبق للأولى مربع، فلا تبقى العلامة القديمة خفية */
  await page.evaluate(() => window.__manzuma.store.taskUpdate('q2', { assignee: 'فلان' })); await page.waitForTimeout(700);
  check(await has(page, '[data-pn-task]') === 0 && /^مهمة منها يراها/.test(await line.innerText()), 'مهمة واحدة بلا مربع، والسطر يذكرها');
  await act(page, 'سارة', 'pick'); check((await task(page, 'إعداد القائمة')).assignee_individual_id === 'ind4', 'وتنتقل', J(await task(page, 'إعداد القائمة')));
  await ctx.close();
}
async function notHim(browser, w, h) {
  console.log(`${state.tag} (16) «ليس هو»`);
  const s = seedOf({ mi_meetings: [imported('m1', 'اجتماع الشراكات', 1, { participants: ['أبو أحمد', 'أبو فهد', 'أبو سعد'] }), imported('m2', 'اجتماع آخر', 2)],
    person_names: [pname('n1', 'm1', 'أبو أحمد', 'ind2'), pname('n2', 'm1', 'أبو فهد', 'ind2'), pname('n3', 'm1', 'أبو سعد', 'ind2'), pname('n4', 'm2', 'اسم غاب', 'ind2')] });
  const { ctx, page } = await open(browser, { w, h, seed: s, hash: SALEM + '&tab=meetings', wait: '[data-mt]' });
  const say = async () => { await page.waitForSelector('[data-imp=diff]'); return T(page, '#modal-body'); };
  await page.locator('[data-not-him="mi:m1"]').click(); check(/أي الأسماء ليس هو؟/.test(await T(page, '.modal[data-open=true]')), 'ثلاثة أسماء: جمع', await T(page, '.modal[data-open=true]'));
  await ok(page); let txt = await say(); check(/يعود الاسم إلى القائمة/.test(txt) && /ينتظر جوابك/.test(txt), 'اسم في الاجتماع يعود', txt); await ok(page); await page.waitForTimeout(400);
  let f = await focusOf(page); check(f.sel === 'not-him', 'والتركيز على الزر نفسه', J(f));
  await page.locator('[data-not-him="mi:m2"]').click(); txt = await say();
  check(/يُحذف الربط/.test(txt) && !/يعود الاسم إلى القائمة|ينتظر جوابك/.test(txt), 'واسم غاب عن الاجتماع لا يُوعد بعودته', txt); await ok(page); await page.waitForTimeout(400);
  f = await focusOf(page); check(f.sel === 'not-him' && await has(page, '[data-mt]') === 1, 'والتركيز على الاجتماع الباقي', J(f));
  await page.locator('[data-not-him]').click(); check(/أي الاسمين ليس هو؟/.test(await T(page, '.modal[data-open=true]')), 'اسمان: مثنى'); await ok(page); await say(); await ok(page);
  await page.locator('[data-not-him]').click(); await say(); await ok(page); await page.waitForTimeout(400);
  f = await focusOf(page); check(f.sel === 'tab' && await has(page, '[data-mt]') === 0, 'وبعد آخرها على التبويب', J(f));
  await ctx.close();
}
async function keys(browser, w, h) {
  console.log(`${state.tag} (17) لوحة المفاتيح في اعتماد الشخص`);
  const s = seedOf({ workshops: [{ id: 'w1', title: 'لقاء', status: 'draft', source: 'manual', org_id: 'o1', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), cards: [cardOf('c1', 'people', 'سارة')] }] });
  const { ctx, page } = await open(browser, { w, h, seed: s, hash: '#workshop?id=w1', wait: '[data-ws-act=approve]' });
  const st = async () => (await LS(page, 'workshops'))[0].cards[0].state, opened = () => page.evaluate(() => document.querySelector('.modal')?.dataset.open === 'true');
  const ask = async () => { await page.waitForSelector('[data-ws-act=approve]:not([disabled])'); await page.locator('[data-ws-act=approve]').focus(); await page.keyboard.press('Enter'); await page.waitForSelector('.modal[data-open=true] [data-pn-ask]'); await page.waitForTimeout(300); };
  await ask(); check(await page.evaluate(() => document.activeElement?.matches('[data-pn-ask] [data-pn-act=pick]')), 'التركيز على أول جواب', J(await focusOf(page)));
  await page.keyboard.press('Escape'); await page.waitForTimeout(400); check(await st() === 'proposed' && !(await opened()), 'Escape يلغي');
  await ask(); await page.evaluate(() => document.activeElement.blur()); await page.keyboard.press('Enter'); await page.waitForTimeout(300); check(await opened() && await st() === 'proposed', 'وEnter بلا جواب لا يغلق النافذة');
  await page.locator('[data-pn-ask] [data-pn-act=pick]').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(700);
  check(await st() === 'approved' && J(await names(page)) === J([['w1', 'سارة', 'ind4']]), 'وEnter على الجواب يعتمد ويربط', J(await names(page)));
  await ctx.close();
}
/* جهاز آخر غيّر الربط، أو تعذّرت القراءة، أو غادر المالك الصفحة أثناء الحفظ */
async function late(browser, w, h) {
  console.log(`${state.tag} (18) قراءة قديمة أو متعذرة، ومغادرة الصفحة`);
  const note = async (page) => { await page.waitForSelector('[data-imp=diff]'); return T(page, '#modal-body'); };
  const s = () => seedOf({ mi_meetings: [imported('m1', 'اجتماع الشراكات', 3, { actions: [{ text: 'تكليف أول', owner: 'أبو أحمد' }] })], person_names: [pname('n1', 'm1', 'أبو أحمد', 'ind2')],
    workshops: [{ id: 'w1', title: 'لقاء', status: 'draft', source: 'manual', org_id: 'o1', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), cards: [cardOf('c1', 'tasks', 'كتابة المسودة', { owner: 'أم خالد' })] }] });
  let { ctx, page } = await open(browser, { w, h, seed: s(), hash: '#workshops?sub=mi&mid=m1', wait: '.mi-card [data-mi-act=tasks]' });
  await page.evaluate(() => window.__manzuma.store.adapter.savePersonNames([{ id: 'n1', source: 'mi', source_id: 'm1', name_key: 'أبو أحمد', heard: 'أبو أحمد', individual_id: 'ind1', task_ids: [] }]));
  await page.locator('[data-mi-act=tasks]').click(); let txt = await note(page); check(/د. نورة القحطاني/.test(txt) && !/سالم الأحمد/.test(txt), 'المعاينة بالربط الحالي', txt); await ctx.close();
  ({ ctx, page } = await open(browser, { w, h, seed: s(), hash: '#tasks' }));
  await page.evaluate(() => { window.__manzuma.store.adapter.personNames = async () => { throw new Error('503'); }; });
  await go(page, '#workshops?sub=mi&mid=m1'); await page.locator('[data-mi-act=tasks]').click(); txt = await note(page); check(/أسماء لم تؤكدها: «أبو أحمد»/.test(txt), 'تعذّرت القراءة: معاينة الاجتماع تقول', txt); await page.locator('#modal-cancel').click(); await page.waitForTimeout(400);
  await go(page, '#workshop?id=w1'); await page.locator('[data-ws-act=approve]').click(); await page.waitForTimeout(500); await ok(page); txt = await note(page); check(/أسماء لم تؤكدها: «أم خالد»/.test(txt), 'ومعاينة الورشة', txt); await ctx.close();
  const two = seedOf({ mi_meetings: [imported('m1', 'اجتماع أول', 1, { participants: ['أبو أحمد', 'أم خالد'] })], person_names: [pname('n1', 'm1', 'أبو أحمد', 'ind2'), pname('n2', 'm1', 'أم خالد', 'ind1')] });
  ({ ctx, page } = await open(browser, { w, h, seed: two, hash: SALEM + '&tab=meetings', wait: '[data-not-him]' }));
  await page.evaluate(() => { const a = window.__manzuma.store.adapter, real = a.removePersonNames.bind(a); a.removePersonNames = async (...x) => { await new Promise(r => setTimeout(r, 1500)); return real(...x); }; });
  await page.locator('[data-not-him]').click(); await note(page); await page.locator('#modal-confirm').last().click(); await go(page, '#resources?rt=ind&rid=ind1&tab=meetings'); await page.waitForSelector('[data-not-him]'); await page.waitForTimeout(1700);
  const f = await focusOf(page); check(!(await names(page)).some(r => r[2] === 'ind2') && f.sel !== 'not-him' && f.sel !== 'tab' && /نورة/.test(await T(page, '.it-title')), 'غادر أثناء الحفظ: لا يُنقل التركيز في الصفحة الجديدة', J(f));
  await ctx.close();
}
async function others(browser, w, h) {
  console.log(`${state.tag} (12) غير المالك`);
  for (const as of ['editor', 'viewer']) {
    const { ctx, page } = await open(browser, { w, h, as, seed: LINKED() });
    await page.evaluate(() => { const a = window.__manzuma.store.adapter, real = a.personNames.bind(a); window.__asked = 0; a.personNames = (...x) => { window.__asked++; return real(...x); }; });
    let seen = '';
    for (const hash of [SALEM, SALEM + '&tab=meetings', NAMES, '#resources', '#workshops', '#workshops?sub=mi&mid=m1', '#tasks']) { await go(page, hash); seen += ' ' + await T(page, '#app-root'); }
    check(!/أبو أحمد|اجتماع الشراكات|أسماء بلا مورد \d|من هؤلاء/.test(seen), `${as}: لا اسم مسموع ولا عنوان اجتماع`, (seen.match(/.{30}(أبو أحمد|اجتماع الشراكات|من هؤلاء).{30}/) || [''])[0]);
    check(await page.evaluate(() => window.__asked) === 0, `${as}: ولا طلب`); await go(page, SALEM);
    check(await has(page, '[data-tab=meetings]') === 0 && await has(page, '[data-names-link]') === 0, `${as}: لا تبويب ولا رابط`);
    await ctx.close();
  }
}
async function states(browser, w, h) {
  console.log(`${state.tag} (13) القيادة ودون اتصال وقبل الترحيل`);
  const s = { ...LINKED(), mi_meetings: [...LINKED().mi_meetings, imported('m3', 'اجتماع ثالث', 1, { participants: ['أبو أحمد'] })] };
  let { ctx, page } = await open(browser, { w, h, mode: 'lead', seed: s, hash: NAMES, wait: '.pn-card' });
  check(await has(page, '.ws-names-panel [data-mut]') === 0 && await has(page, '.pn-h') >= 1, 'القائمة تُقرأ بلا أفعال');
  await go(page, SALEM + '&tab=meetings'); await page.waitForSelector('[data-mt]'); check(await has(page, '[data-not-him]') === 0, 'والملف كذلك'); await ctx.close();
  ({ ctx, page } = await open(browser, { w, h, seed: s, hash: NAMES, wait: '.pn-card' }));
  await ctx.setOffline(true); await page.waitForTimeout(300); const n = (await names(page)).length;
  await q(page, 'أبو أحمد').locator('[data-pn-act=pick]').first().click();
  check(await toast(page, 'ربط الأسماء يحتاج اتصالاً'), 'دون اتصال: رسالة');
  check((await names(page)).length === n && !/savePersonNames/.test(await page.evaluate(() => JSON.stringify(localStorage))), 'ولا شيء في الطابور'); await ctx.setOffline(false); await ctx.close();
  /* قبل الترحيل: كما كانت، وسطر واحد */
  const bare = { ...LINKED(), person_names: [] };
  const run = async (hash, wait) => {
    const c = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', timezoneId: 'Asia/Riyadh' }); await c.route(u => !u.href.startsWith(base), r => r.abort());
    await c.addInitScript(([f]) => { if (sessionStorage.getItem('s')) return; localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops'); localStorage.setItem('mw-local-names', '0'); sessionStorage.setItem('s', '1'); }, [{ ...FIXTURE, ...bare }]);
    const p = await c.newPage(); p.on('pageerror', e => fail('خطأ JavaScript: ' + e.message)); await p.goto(`${base}/index.html${hash}`); await p.waitForSelector(wait, { timeout: 15000 }); await p.waitForTimeout(500); return { c, p };
  };
  const { c, p } = await run('#workshops?sub=mi&ms=imported', '.mi-card');
  check(await has(p, '.pn-card') === 0 && await has(p, '[data-tab=names]') === 0 && ((await T(p, '#app-root')).match(/v6_116_person_names/g) || []).length === 1, 'قبل الترحيل: الوارد كما كان وسطر الترحيل مرة');
  await go(p, SALEM); check(await has(p, '.it-tab') === 3 && await has(p, '[data-unconfirmed]') === 0, 'والملف بتبويباته الثلاثة');
  await go(p, '#resources'); check(await has(p, '[data-names-link]') === 0, 'ولا رابط في الموارد');
  await go(p, NAMES); check(await has(p, '[data-names=off]') === 1, 'والرابط المكتوب يدوياً يقول ما يلزم'); await c.close();
}
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const only = process.env.E2E_ONLY?.split(',');
try {
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    state.tag = `[${w}px]`;
    for (const f of [main, held, many, profile, approve, merge, workshop, place, ticks, notHim, keys, late, others, states]) { if (only && !only.includes(f.name)) continue; try { await f(browser, w, h); } catch (e) { fail(`${f.name}: ${String(e.message).split('\n').slice(0, 3).join(' ')} ${String(e.stack).match(/person-names\.e2e\.mjs:\d+/)?.[0] || ''}`); } }
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص أسماء الموارد (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص أسماء الموارد سليم.');
