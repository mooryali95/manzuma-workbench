/**
 * person.e2e.mjs — «ملف المورد» (v6_115، 1280 و390):
 *   (1) الصفحة بتبويباتها الأربعة للمالك، والحرفان، وما يحتاج انتباهاً، ولا تقييم  (2) الإسناد بجملة «من يراها؟» و«تراجع»، والإنجاز
 *   (3) البيانات والتواصل والحساب، والسجل  (4) غير المالك: لا تبويب ثالثاً ولا رقم، والتبويب لا ينتقل إلى فرد آخر
 *   (5) من كيان كامل: المهام على عمل ومجلس، وإضافة فرد داخله  (6) المقعد المثبت يجعله داخلياً في كيانه وحده، و«تراجع»
 *   (9) موانع الدمج قبل زره، و«لا جديد» لا تُقال مع ما وصل
 *   (10) «عدّل بياناته»: نموذج واحد من الترويسة والقائمة و«＋» كل حقل، حفظ واحد و«تراجع» واحد، ورد ما فشل، ولا يمحو ما حفظه غيرك
 *   (11) الخانات الفارغة تعرض فعلها: بطاقة ومقعد ومسؤولية  (12) القائمة: القلم والمسمى والبحث به  (13) قراءة أقدم لا تمحو ما حُفظ
 *   (14) قراءة تواصل بطيئة أو فاشلة، والرقم المعدّل من خارج الملف، والتركيز، والنطاق في القائمة
 *   (7) «القيادة» قراءة، بلا هاتف في «نظرة»  (8) بلا v6_115: الصفحة كما كانت. ومع كل عرض: لا تمرير أفقي، وأهداف 44، وإتاحة.
 * التشغيل: node tests/e2e/person.e2e.mjs
 */
import { chromium } from 'playwright';
import { serve, kit, day, FIXTURE } from './people.data.mjs';

const { server, base } = await serve();
const failures = [], { state, fail, check, T, over, LS, until, toast, undo, go, open, axe, small } = kit(base, failures);
const has = (page, sel) => page.locator(sel).count();
const NOURA = '#resources?rt=ind&rid=ind1';
const save = async (page) => { await page.locator('#modal-confirm').click(); await page.waitForTimeout(450); };

/* فرد داخلي بلا كيان، وآخر معرّفه بنقطتين وله بطاقات */
const OM = 'ind_x1', SA = 'p27:person:sami', AT = '2026-12-28T09:00:00.000Z';
const wk = (id, name) => ({ id, name, entity_type: 'مشروع', portfolio_id: 'pf1', portfolio_override_id: 'pf1', council_id: 'c1', is_active: true, status: 'active', card_type: 'brand', updated_at: AT });
const CARDS = {
  individuals: [...FIXTURE.individuals, { id: OM, name_ar: 'عادل (مثال)', affiliation: 'internal', entity_id: 'entGone' }, { id: SA, name_ar: 'د. سامي (مثال)', affiliation: 'internal' }],
  entities: [...FIXTURE.entities, { id: 'entGone', name_ar: 'جهة قديمة', deleted_at: AT }],
  resource_orgs: [...FIXTURE.resource_orgs, { id: 'roS', org_id: 'o1', individual_id: SA, affiliation: 'internal', created_at: AT }],
  projects: [...FIXTURE.projects, wk('w1', 'ملكة الكلمة'), wk('w2', 'حيوي'), wk('w3', 'إدارة المشروعات للقادة')],
  card_people: ['w1', 'w2', 'w3'].map((w, i) => ({ id: 'cp' + i, item_id: w, individual_id: SA, role: 'main' })), card_reqs: [], card_entries: [], card_updates: [], card_links: [] };
const at = (id, more = '') => `#resources?rt=ind&f_o=&rid=${encodeURIComponent(id)}${more}`;
const rowsOf = async (page, t, id) => (await LS(page, t)).filter(r => (r.individual_id || r.id) === id && !r.deleted_at);
const contact = (page, id) => page.evaluate(i => window.__manzuma.store.adapter.personContact(i), id);
const openF = async (page, sel = '[data-person-edit]') => { await page.locator(sel).first().click(); await page.waitForSelector('.pf-modal[data-open=true]'); await page.waitForTimeout(250); };
const put = (page, n, v) => page.locator(`#modal-body [data-name="${n}"]`).fill(v), aff = (page, i, v) => page.locator('.pf-seg').nth(i).locator(`input[value="${v}"]`).check();
const isOpen = (page) => page.locator('.modal[data-open=true]').count();

async function form(browser, w, h) {
  console.log(`${state.tag} (10) «عدّل بياناته»`);
  for (const [n, id] of [['بلا كيان', OM], ['معرّف بنقطتين', SA]]) {
    const { ctx, page } = await open(browser, { w, h, seed: CARDS, hash: at(id) }); page.setDefaultTimeout(6000);
    if (id === OM) {
      check(/داخلي، ولم يُحدَّد كيانه/.test(await T(page, '[data-card=about]')) && await has(page, '[data-panel=overview] .psn-add') >= 6, 'ما ينقصه ظاهر في «نظرة»، ولكل ناقص زره', await T(page, '[data-card=about]'));
      const s = await small(page, '#app-root .psn-hero, #app-root .psn-body'); check(!s.length && await over(page) <= 0, '«نظرة»: أهداف اللمس 44 بلا تمرير أفقي', s.join(' ؛ ')); await axe(page, '#app-root', 'نظرة الفارغة');
      await openF(page, '[data-person-edit^="aff:"]'); await page.waitForTimeout(300);
      const f = await page.evaluate(() => ({ t: document.activeElement.type, y: document.querySelector('.pf-aff').getBoundingClientRect().top, h: innerHeight }));
      check(f.t === 'radio' && f.y < f.h * 0.75, '«حدّد كيانه» يفتح على الانتماء نفسه', JSON.stringify(f));
      check(/جهة قديمة \(محذوفة\)|جهة غير متاحة/.test(await page.locator('[data-name=entity_id] option:checked').innerText()), 'الجهة المحذوفة تبقى مختارة');
      await axe(page, '#modal', 'النموذج'); const b = await small(page, '.pf-modal'); check(!b.length && await page.evaluate(() => { const m = document.querySelector('.pf-modal').getBoundingClientRect(); return m.left >= 0 && m.right <= innerWidth && m.bottom <= innerHeight + 1; }), 'والنافذة داخل الشاشة وأهدافها 44', b.join(' ؛ '));
      await page.locator('#modal-cancel').click(); await page.waitForTimeout(250);
    }
    await openF(page); await put(page, 'job_title', 'مدير برامج'); if (id === SA) await page.locator('[data-name=entity_id]').selectOption('ent1');
    await aff(page, 0, 'internal'); await aff(page, 1, 'external'); await put(page, 'phone', '+966 50 111 1111'); await put(page, 'email', 'bad'); await save(page);
    check(await isOpen(page) === 1 && /بريداً صحيحاً/.test(await T(page, '.field-invalid .field-error')), `${n}: البريد الخاطئ على حقله`);
    await put(page, 'email', 'a@example.test'); await put(page, 'notes', 'ملاحظة'); await save(page);
    let [r] = await rowsOf(page, 'individuals', id), o = await rowsOf(page, 'resource_orgs', id), c = await contact(page, id);
    check(r.job_title === 'مدير برامج' && r.notes === 'ملاحظة' && r.affiliation === 'internal' && r.entity_id === (id === SA ? 'ent1' : 'entGone') && o.length === 2 && c.email === 'a@example.test', `${n}: حُفظ الكل مرة واحدة، وما لم يتغير كما هو`, JSON.stringify([r, o, c]));
    check(/مدير برامج/.test(await T(page, '.psn-hero')) && /a@example.test/.test(await T(page, '[data-card=about]')) && /خارجي/.test(await T(page, '.psn-orgs')), `${n}: ظهر فوراً`);
    check(await page.locator('.toast').count() === 1 && await toast(page, 'حُفظت بيانات'), `${n}: رسالة واحدة`, await page.locator('.toast').allInnerTexts());
    const kept = await page.evaluate(() => Object.entries(localStorage).filter(([k, v]) => k !== 'manzuma_wb_v4' && v.includes('111 1111')).map(([k]) => k)), log = JSON.stringify(await LS(page, 'audit'));
    check(!kept.length && !/111 1111|a@example/.test(log), `${n}: الهاتف ليس في طابور ولا سجل`, kept.join());
    await undo(page); [r] = await rowsOf(page, 'individuals', id); o = await rowsOf(page, 'resource_orgs', id); c = await contact(page, id);
    check(!r.job_title && !r.notes && o.length === (id === SA ? 1 : 0) && !c?.email && !c?.phone && !/a@example/.test(await T(page, '[data-card=about]')), `${n}: «تراجع» واحد يعيد الكل`, JSON.stringify([r, o, c]));
    /* خطوة تفشل */
    await openF(page, '[data-person-edit=job_title]'); check(await page.evaluate(() => document.activeElement.dataset.name) === 'job_title', `${n}: «＋ اكتب مسماه» يفتح على حقله`);
    await put(page, 'job_title', 'منسق'); await put(page, 'phone', '0500000000');
    await page.evaluate(() => { const a = window.__manzuma.store.adapter; window.__o = a.savePersonContact; a.savePersonContact = async () => { throw new Error('انقطع'); }; }); await save(page);
    check(!(await rowsOf(page, 'individuals', id))[0].job_title && await isOpen(page) === 1 && await page.locator('[data-name=job_title]').inputValue() === 'منسق' && await toast(page, 'لم يُحفظ شيء، وما كتبته باقٍ هنا'), `${n}: الفشل يرد الكل ويبقي المكتوب`);
    await page.evaluate(() => { window.__manzuma.store.adapter.savePersonContact = window.__o; }); await save(page); check((await rowsOf(page, 'individuals', id))[0].job_title === 'منسق', `${n}: والمحاولة الثانية تنجح`);
    await ctx.close();
  }
  /* تعديل من جهاز آخر والنافذة مفتوحة */
  const { ctx, page } = await open(browser, { w, h, seed: { ...CARDS, person_contacts: { [SA]: { phone: '0501', email: 'n@example.test' } } }, hash: at(SA) }); page.setDefaultTimeout(6000);
  const A = (fn, arg) => page.evaluate(`(${fn})(window.__manzuma.store.adapter, ${JSON.stringify(arg)})`);
  await openF(page); await A((a, i) => a.update('individuals', i, { sector: 'التعليم' }), SA); await put(page, 'notes', 'س'); await save(page); check((await rowsOf(page, 'individuals', SA))[0].sector === 'التعليم', 'لا يمحو قطاعاً حفظه غيرك');
  await openF(page); await A((a, i) => a.savePersonContact(i, { phone: '0501', email: 'new@example.test' }), SA); await put(page, 'phone', '0502'); await save(page);
  let c = await contact(page, SA); check(c.phone === '0502' && c.email === 'new@example.test', 'تغيير الهاتف لا يمحو بريداً حفظه غيرك', JSON.stringify(c)); await undo(page); c = await contact(page, SA); check(c.phone === '0501' && c.email === 'new@example.test', 'ولا «تراجع»', JSON.stringify(c));
  await openF(page); await A((a, i) => a.savePersonContact(i, { phone: '0599', email: 'new@example.test' }), SA); await put(page, 'phone', '0503'); await save(page);
  check((await contact(page, SA)).phone === '0599' && await isOpen(page) === 1 && await toast(page, 'عدّل غيرك الهاتف'), 'الهاتف نفسه تغيّر عند غيرك: لا كتابة، ويُقال'); await page.reload(); await page.waitForSelector('[data-card=about]'); await page.waitForTimeout(300);
  await openF(page); await A((a) => a.update('resource_orgs', 'roS', { capacity: 5 })); await aff(page, 0, 'external'); await save(page); const [o] = await rowsOf(page, 'resource_orgs', SA); check(o.capacity === 5 && o.affiliation === 'external', 'تغيير الانتماء لا يمحو السعة', JSON.stringify(o));
  await go(page, at(SA, '&tab=data')); await page.locator('[data-member="o1"]').click(); await page.waitForTimeout(500);
  check(await has(page, '.pf-modal[data-open=true] .pf-seg') === 2 && await page.evaluate(() => document.activeElement.type) === 'radio', '«تعديل» الانتماء يفتح النموذج نفسه على حقله'); await ctx.close();
  const ed = await open(browser, { w, h, seed: CARDS, as: 'editor', hash: at(OM) }); await openF(ed.page);
  check(await has(ed.page, '.pf-seg, .pf-modal [data-name=phone]') === 0 && await has(ed.page, '.pf-modal [data-name=job_title]') === 1, 'المحرر: المسمى نعم، والانتماء والتواصل لا'); await ed.ctx.close();
}
async function give(browser, w, h) {
  console.log(`${state.tag} (11) الخانات الفارغة`);
  const { ctx, page } = await open(browser, { w, h, seed: CARDS, hash: at(OM) }); page.setDefaultTimeout(6000);
  const pick = async (g, q) => { await page.locator(`[data-give=${g}]`).click(); await page.waitForSelector('.modal[data-open=true] .ppk'); await page.waitForTimeout(200); if (q) await page.locator('.ppk input').fill(q); };
  check((await page.locator('[data-panel] [data-card]').evaluateAll(e => e.map(x => x.dataset.card))).join() === 'cards,tasks,responsible,about,seats', 'الترتيب: بطاقاته ومهامه ومسؤولياته، ثم بياناته ومقاعده');
  await pick('card', 'zz'); check(/لا بطاقة بهذا الاسم/.test(await T(page, '.ppk [data-none]')), 'بحث بلا نتيجة يُقال'); await save(page); check(await isOpen(page) === 1, 'ولا حفظ بلا اختيار');
  await page.locator('.ppk input').fill('ملكه'); check(await has(page, '.ppk [role=option]') === 1 && /يحدّثها د. سامي/.test(await T(page, '.ppk [role=option]')), 'البحث بالتطبيع، والسطر الثاني يقول من يحدّثها'); await axe(page, '#modal', 'نافذة البطاقة');
  await page.locator('.ppk input').press('Enter'); check(await isOpen(page) === 1 && await page.locator('#pgv-role').inputValue() === 'contributor' && !(await rowsOf(page, 'card_people', OM)).length, 'Enter يختار ولا يحفظ، ودوره «يساعد فيها» ما دام لها مسؤول');
  await page.locator('#pgv-role').selectOption('main'); await save(page); let p = (await LS(page, 'card_people')).filter(r => r.item_id === 'w1' && !r.deleted_at).map(r => `${r.individual_id}:${r.role}`).sort().join();
  check(p === `${OM}:main,${SA}:contributor`, 'صار يحدّثها، وبقي السابق مساعداً', p); check(/ملكة الكلمة/.test(await T(page, '[data-card=cards]')), 'وظهرت في ملفه'); await undo(page);
  p = (await LS(page, 'card_people')).filter(r => r.item_id === 'w1' && !r.deleted_at).map(r => `${r.individual_id}:${r.role}`).join(); check(p === `${SA}:main`, 'و«تراجع» يعيدهما', p);
  await pick('seat', 'مشاريع'); check(await has(page, '.ppk [role=option]') === 1 && /مجلس التشغيل.*مكتب المشاريع · المقعد \d+ شاغر/.test(await T(page, '.ppk [role=option]')), 'المجلس بكيانه ومقعده', await T(page, '.ppk-list')); await page.locator('.ppk [role=option]').click(); await save(page);
  const s = await rowsOf(page, 'council_seats', OM); check(s.length === 1 && s[0].council_id === 'c3' && s[0].status === 'proposed', 'رُشّح لمقعد شاغر', JSON.stringify(s));
  await pick('work', 'منصه'); check(/منتج · محفظة التأسيس · مسؤوله الآن خالد/.test(await T(page, '.ppk [role=option]')), 'العمل بنوعه ومحفظته ومسؤوله', await T(page, '.ppk-list')); await page.locator('.ppk [role=option]').click(); await save(page);
  check((await LS(page, 'products')).find(x => x.id === 'pr2').responsible_id === OM && /منصة التعلم/.test(await T(page, '[data-card=responsible]')), 'صار مسؤولاً عنه'); await undo(page); check(!(await LS(page, 'products')).find(x => x.id === 'pr2').responsible_id, 'و«تراجع» يعيده');
  await page.locator('[data-give=task]').click(); await page.waitForSelector('#modal-body [data-reach]'); check(/عادل/.test(await T(page, '#modal-title')), '«أسند مهمة» يفتح نموذج الإسناد باسمه'); await ctx.close();
}
async function list(browser, w, h) {
  console.log(`${state.tag} (12) القائمة`);
  const { ctx, page } = await open(browser, { w, h, seed: { ...CARDS, resource_orgs: CARDS.resource_orgs.map(r => (r.id === 'ro:o1:ind1' ? { ...r, capacity: 3 } : r)) }, hash: '#resources?rt=ind&f_o=' }); page.setDefaultTimeout(6000);
  const cardOf = (id) => page.locator(`.rs-card[data-rid="${id}"]`), txt = async (id) => (await cardOf(id).innerText()).replace(/\s+/g, ' ');
  const n = await txt('ind1'); check(/مستشارة حوكمة · الحوكمة · يمثل شركة أفق/.test(n) && /منظومة داخلي مقعدان من 3/.test(n) && /مكتب المشاريع خارجي/.test(n) && /3 مقاعد/.test(n) && /مسؤول عن عملين/.test(n), 'المسمى والقطاع والجهة، والكيانات بشكل واحد، ثم العمل', n);
  check(/3 بطاقات: ملكة الكلمة، حيوي، وواحدة أخرى/.test(await txt(SA)) && /داخلي لم يُحدَّد كيانه/.test(await txt(OM)), 'البطاقات بأسمائها، ومن لا كيان له يُقال', await txt(OM));
  const s = await small(page, '#app-root .rs-grid, #app-root .rs-hero'); check(!s.length && await over(page) <= 0, 'أهداف اللمس 44 بلا تمرير أفقي', s.join(' ؛ ')); await axe(page, '#app-root', 'القائمة');
  await openF(page, `[data-card-edit="${OM}"]`); await put(page, 'job_title', 'منسق لجان'); await aff(page, 0, 'internal'); await save(page); check(/منسق لجان/.test(await txt(OM)) && /منظومة داخلي/.test(await txt(OM)), '«✎ عدّل» من القائمة يظهر فيها', await txt(OM));
  await page.locator('[data-f=rq]').fill('منسق'); await page.waitForTimeout(400); check(await has(page, '.rs-card') === 1, 'والبحث بالمسمى'); await page.locator('[data-f=rq]').fill(''); await page.waitForTimeout(400);
  await go(page, '#resources?rt=ind&f_o=o1'); check(await cardOf(OM).count() === 1, 'وبعد تحديد كيانه يظهر تحت منظومة'); await go(page, '#resources?rt=ind&f_o=');
  await cardOf(SA).click({ position: { x: 120, y: 110 } }); await page.waitForTimeout(400); check(/سامي/.test(await T(page, '.psn-hero h1')), 'والبطاقة كلها تفتح الملف');
  /* ＋ مورد: المسمى والانتماء والكيان */
  await go(page, '#resources?rt=ind&f_o='); await page.locator('[data-add]').click(); await page.waitForSelector('#modal-body [data-name=job_title]'); await put(page, 'name_ar', 'ليلى العمري'); await put(page, 'job_title', 'أمينة سر'); await save(page);
  check(await isOpen(page) === 1 && await page.locator('.field-invalid [data-name=affiliation]').count() === 1, '«＋ مورد»: الانتماء يُختار ولا يُفترض');
  await page.locator('[data-name=affiliation]').selectOption('internal'); await page.locator('[data-name=org]').selectOption('o2'); await save(page); const l = (await LS(page, 'individuals')).find(x => x.name_ar === 'ليلى العمري');
  check(l?.job_title === 'أمينة سر' && l.affiliation === 'internal' && (await rowsOf(page, 'resource_orgs', l.id)).map(r => `${r.org_id}:${r.affiliation}`).join() === 'o2:internal', 'وحُفظ المسمى والانتماء والكيان معاً', JSON.stringify(l)); await ctx.close();
}
/* مراجعة R1: قراءة تواصل بطيئة، ورقم حُفظ من خارج الملف، و«غيّره» ثم «أضفه»، والنطاق، والتركيز */
async function review(browser, w, h) {
  console.log(`${state.tag} (14) ما كشفته المراجعة`);
  const seed = { ...CARDS, person_contacts: { [SA]: { phone: '0501', email: 'n@example.test' } }, resource_orgs: [...CARDS.resource_orgs, { id: 'roS2', org_id: 'o2', individual_id: SA, affiliation: 'external', created_at: AT }] };
  const { ctx, page } = await open(browser, { w, h, seed, hash: at(SA) }); page.setDefaultTimeout(6000);
  const about = () => T(page, '[data-card=about]'), focus = () => page.evaluate(() => document.activeElement?.getAttribute('data-person-edit') || document.activeElement?.tagName);
  await until(page, () => /0501/.test(document.querySelector('[data-card=about]').innerText));
  /* 1: من القائمة، ثم «تراجع» بعد مغادرتها */
  await go(page, '#resources?rt=ind&f_o='); await openF(page, `[data-card-edit="${SA}"]`); await put(page, 'phone', '0999'); await save(page);
  await go(page, at(SA)); check(/0999/.test(await about()), 'رقم عُدّل من القائمة يظهر في الملف', await about());
  await undo(page); check(/0501/.test(await about()) && (await contact(page, SA)).phone === '0501', 'و«تراجع» من الملف بعد مغادرة القائمة يعيده فيه', await about());
  await openF(page); await put(page, 'phone', '0777'); await save(page); await go(page, '#resources?rt=ind&f_o='); await undo(page); await go(page, at(SA)); check(/0501/.test(await about()), 'و«تراجع» بعد مغادرة الملف يصله', await about());
  /* 5: التركيز */
  await openF(page); await put(page, 'job_title', 'مدير'); await save(page); await page.waitForTimeout(200); check(await focus() === 'all', 'التركيز يعود إلى «عدّل بياناته» بعد الحفظ', await focus());
  await page.locator('.psn-edit').focus(); await page.evaluate(() => window.__manzuma.router.softRefresh()); await page.waitForTimeout(200); check(await focus() === 'all', 'ويبقى عليه بعد تحديث الصفحة', await focus());
  /* 4: النطاق */
  await go(page, '#resources?rt=ind&f_o=o2'); const l = await T(page, `.rs-card[data-rid="${SA}"]`); check(/لا شيء له في هذا النطاق. خارج هذا النطاق: 3 بطاقات/.test(l) && !/بلا بطاقة|ملكة الكلمة/.test(l), 'داخل كيان: ما له خارجه يُقال عدداً', l); check(await over(page) <= 0, 'بلا تمرير أفقي');
  /* 3 */
  await go(page, at(OM)); await page.locator('[data-give=card]').click(); await page.waitForSelector('.ppk'); await page.locator('.ppk [role=option]').filter({ hasText: 'ملكة الكلمة' }).click(); await page.locator('#pgv-role').selectOption('main'); await page.locator('[data-k=again]').click(); await save(page);
  const p = (await LS(page, 'card_people')).filter(r => r.item_id === 'w1' && !r.deleted_at).map(r => `${r.individual_id}:${r.role}`).sort().join(); check(p === `${OM}:main,${SA}:contributor` && await isOpen(page) === 0, '«غيّره» ثم «أضفه» يحفظ البطاقة والدور المختارين', p);
  for (let i = 0; i < 2 && await isOpen(page); i++) { await page.locator('#modal-cancel').click(); await page.waitForTimeout(250); } await go(page, at(SA));
  /* 2: قراءة بطيئة يفتحها الفحص */
  await page.evaluate(() => { const a = window.__manzuma.store.adapter, f = a.personContact.bind(a); window.__q = []; a.personContact = (id) => (window.__pass ? f(id) : new Promise((ok, no) => window.__q.push({ ok: async () => ok(await f(id)), no: () => no(new Error('انقطع')) }))); });
  const answer = (how) => page.evaluate(async (k) => { const q = window.__q; window.__q = []; for (const x of q) x[k](); await new Promise(r => setTimeout(r, 150)); }, how), val = (n) => page.locator(`#modal-body [data-name=${n}]`).inputValue(), group = () => T(page, '[data-contact-group]');
  const pass = (v) => page.evaluate((x) => { window.__pass = x; }, v);
  await page.locator('.psn-edit').click(); await page.waitForTimeout(150);
  check(await isOpen(page) === 1 && /تُقرأ بيانات التواصل/.test(await group()) && await page.locator('[data-name=phone]').evaluate(e => e.readOnly), 'النموذج يُفتح فوراً ويقول إن التواصل يُقرأ', await group()); await axe(page, '#modal', 'النموذج أثناء القراءة');
  await put(page, 'job_title', 'كُتب قبل الجواب'); await answer('ok'); check(await val('phone') === '0501' && await val('job_title') === 'كُتب قبل الجواب' && /يراه المالك وصاحبه/.test(await group()), 'ثم يُملأ، وما كُتب باقٍ');
  await put(page, 'job_title', 'مدير'); await page.locator('#modal-confirm').click(); await page.waitForTimeout(300); check(await isOpen(page) === 0 && await toast(page, 'لا تغييرات للحفظ'), 'وما مُلئ لا يُعدّ تعديلاً');
  await page.locator('.psn-edit').click(); await page.waitForTimeout(150); await put(page, 'job_title', 'قبل القراءة'); await save(page); await pass(true); let c = await contact(page, SA);
  check(await isOpen(page) === 0 && (await rowsOf(page, 'individuals', SA))[0].job_title === 'قبل القراءة' && c.phone === '0501' && c.email === 'n@example.test', 'والحفظ قبل القراءة لا يمس التواصل', JSON.stringify(c)); await answer('ok');
  await pass(false); await page.locator('.psn-edit').click(); await page.waitForTimeout(150); await page.locator('#modal-cancel').click(); await page.locator('[data-assign-person]').click(); await page.waitForSelector('#modal-body [data-reach]'); await page.locator('#modal-body [data-name=title]').fill('مهمة أكتبها'); await answer('ok');
  check(/أسند مهمة/.test(await T(page, '#modal-title')) && await val('title') === 'مهمة أكتبها', 'وجواب متأخر لا يمس نافذة أخرى', await T(page, '#modal-title')); await page.locator('#modal-cancel').click(); await page.locator('#modal-cancel').click(); await page.waitForTimeout(200);
  await page.locator('.psn-edit').click(); await page.waitForTimeout(150); await put(page, 'job_title', 'بلا قراءة'); await answer('no'); check(/تعذّرت قراءة بيانات التواصل/.test(await group()) && !await page.locator('[data-name=phone]').isVisible(), 'وقراءة فشلت تُقال', await group());
  const s = await small(page, '.pf-modal'); check(!s.length, '«أعد القراءة» هدف 44', s.join()); await page.locator('[data-contact-group] button').click(); await answer('ok'); check(await val('phone') === '0501' && await val('job_title') === 'بلا قراءة', 'و«أعد القراءة» تملؤه وما كُتب باقٍ');
  await page.locator('#modal-cancel').click(); await page.locator('#modal-cancel').click(); await page.waitForTimeout(200); await page.locator('.psn-edit').click(); await page.waitForTimeout(150); await put(page, 'job_title', 'حفظ بعد الفشل'); await answer('no'); await save(page); await pass(true); c = await contact(page, SA);
  check((await rowsOf(page, 'individuals', SA))[0].job_title === 'حفظ بعد الفشل' && c.phone === '0501', 'والحفظ بعد الفشل لا يمسه', JSON.stringify(c)); await ctx.close();
}
async function race(browser, w, h) {
  console.log(`${state.tag} (13) قراءة أقدم`);
  const { ctx, page } = await open(browser, { w, h, seed: CARDS, hash: at(OM) });
  await page.evaluate(() => { const s = window.__manzuma.store, a = s.adapter, f = a.loadAll.bind(a); let first = true; a.loadAll = async () => { const r = structuredClone(await f()); if (first) { first = false; await new Promise(x => setTimeout(x, 2500)); } return r; }; window.__r = s.reload(); });
  await openF(page); await put(page, 'job_title', 'بعد القراءة'); await save(page); await page.evaluate(() => window.__r); await page.waitForTimeout(300);
  check(/بعد القراءة/.test(await T(page, '.psn-hero')), 'قراءة بدأت قبل الحفظ لا تمحوه', await T(page, '.psn-hero')); await ctx.close();
}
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
  await page.locator('#modal-body [data-name=name_ar], #modal-body [data-name=name]').first().fill('ليلى العمري'); await page.locator('#modal-body [data-name=affiliation]').selectOption('external'); await save(page);
  const p = (await LS(page, 'individuals')).find(x => x.name_ar === 'ليلى العمري');
  check(p && (await LS(page, 'resource_orgs')).some(r => r.individual_id === p.id && r.org_id === 'o2' && !r.deleted_at), 'الفرد وانتماؤه معاً');
  check(p && !Object.values(p).includes('o2') && /ليلى العمري/.test(await T(page, '#app-root')), 'ويظهر في الكيان، ولا كيان على صفه', JSON.stringify(p));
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
      const n = await page.evaluate(() => [...document.querySelectorAll('#app-root [data-mut], #app-root input[type=checkbox], #app-root [data-edit], #app-root [data-person-edit], #app-root [data-give], #app-root [data-merge]')].filter(e => e.offsetParent).length);
      check(n === 0, `${as} · ${tab}: لا خانة ولا زر كتابة`, n);
    }
    check(/في التشغيل/.test(await T(page, '.psn-hero')), `${as}: «في التشغيل» موجود`, await T(page, '.psn-hero'));
    check(await over(page) <= 0, 'لا تمرير أفقي');
    await ctx.close();
  }
  const { ctx, page } = await open(browser, { w, h, mode: 'lead' });
  check(await has(page, '[data-about-contact], [data-card=about] a[href^="tel:"]') === 0 && !/الهاتف|966/.test(await T(page, '[data-panel=overview]')), '«نظرة»: لا هاتف ولا بريد');
  await go(page, '#resources?rt=ind&f_o='); check(await has(page, '[data-card-edit], [data-add]:visible') === 0, 'ولا قلم في القائمة'); await ctx.close();
}
async function off(browser, w, h) {
  console.log(`${state.tag} (8) بلا v6_115`);
  const { ctx, page } = await open(browser, { w, h, sharing: false, wait: '[data-badge]' });
  check(await has(page, '.psn-hero') === 0 && await has(page, '[data-reach], [data-contact], [data-account], [data-assign-person]') === 0, 'صفحة الفرد السابقة، بلا أي عنصر جديد');
  await page.locator('[data-person-task]').first().click(); await page.waitForTimeout(400);
  check(await has(page, '#modal-body [data-reach], #modal-body [data-sf-edit]') === 0, 'ونموذج الإسناد السابق');
  await ctx.close();
  /* النافذة القديمة: لا انتماء يُفترض */
  const b = await open(browser, { w, h, sharing: false, hash: '#resources?rt=ind&rid=ind3', wait: '[data-badge]' });
  await b.page.locator('[data-member=""]').click(); await b.page.waitForSelector('#modal-body [data-name=aff]'); await save(b.page);
  check(await b.page.locator('.field-invalid [data-name=aff]').count() === 1 && !(await rowsOf(b.page, 'resource_orgs', 'ind3')).length, 'والانتماء يُختار ولا يبدأ «خارجي»'); await b.page.locator('[data-name=aff]').selectOption('internal'); await save(b.page);
  check((await rowsOf(b.page, 'resource_orgs', 'ind3'))[0]?.affiliation === 'internal', 'ثم يُحفظ'); await b.ctx.close();
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    state.tag = `[${w}]`;
    for (const f of [page1, assign, data, form, give, list, review, race, others, inOrg, seats, merge, lead, off]) {
      if (process.env.ONLY && !process.env.ONLY.split(',').includes(f.name)) continue; try { await f(browser, w, h); } catch (e) { fail(`${f.name}: ${String(e.message).split('\n').slice(0, 3).join(' ')}`); } }
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.log(`\n✗ person: ${failures.length} إخفاق`); process.exit(1); }
console.log('\n✓ person: كل الفحوص نجحت');
