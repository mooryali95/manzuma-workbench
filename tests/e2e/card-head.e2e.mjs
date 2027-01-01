/**
 * tests/e2e/card-head.e2e.mjs · «رأس البطاقة» (v6_119 القيم، v6_120 الإضافة والإزالة و«غيّر الموعد» وطلب التعديل). بعرضي 1280 و390 باللمس.
 *  (e11) القيم الأربع و«تراجع»، وزميل غيّر قبله: ما كُتب يبقى، والترك بلا حفظ يُسأل عنه.  (e12) يوم وافق عليه ثم تغيّر أو أُفرغ، و«غيّر الموعد» بمجلس وبمجلسين.
 *  (e13) قائمة وموعدها لمجلس ثانٍ، ومجلس لم يُنشأ (مالك ومحرر)، و«بلا مرحلة»، والوقت والوثائق، والإزالة والإعادة وما كُتب باقٍ.
 *  (e14) v6_119 وحدها، وv6_118.  (e15) طلب من الرابط كما يراه المكتب: العدد والرد والعلامة.  (e16) الإتاحة ولوحة المفاتيح، و«القيادة» والقارئ ودون اتصال.
 *   node tests/e2e/card-head.e2e.mjs [خطوة]      SHOTS=<مجلد> للصور بكثافة 2
 */
import { J, check, open as openPage, run, sane, shot, state, tab, text, undoToast, until } from './unify.data.mjs';

const AT = '2027-01-09T09:00:00.000Z', NOW = '2027-01-11T08:00:00.000Z', PV = '#roadmap?pv=cards', DLG = '.modal.ch-modal';
const G = (id, item, name, s, e, sort, x = {}) => ({ id, item_id: item, name_ar: name, start_date: s, end_date: e, status: 'not_started', progress: 0, sort_order: sort, ...x });
const R = (id, kind, title, gate, sort, x = {}) => ({ id, item_id: 'w1', kind, title, phase_id: gate, needed: null, council_id: null, offer_on: null, closed_at: null, sort_order: sort, created_at: AT, ...x });
const E = (id, req, state, x = {}) => ({ id, req_id: req, item_id: 'w1', person_id: 'p1', channel: 'link', state, created_at: AT, updated_at: AT, ...x });
const U = (id, x = {}) => ({ id, item_id: 'w1', person_id: 'p1', channel: 'link', at: AT, nothing: false, done: null, next: null, no_blocker: false, blocker: null, blocker_with: null, recs: [], gate_id: null, gate_state: null, ...x });
const person = (id, name_ar) => ({ id, name_ar, affiliation: 'external', created_at: AT, updated_at: AT });
const council = (id, name_ar, seats, x = {}) => ({ id, name_ar, org_id: 'org1', icon: '', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', seat_count: seats, ...x });
const world = (f) => {
  const d = {
    orgs: [{ id: 'org1', name_ar: 'كيان المثال', sort_order: 10, is_active: true, status: 'active' }],
    councils: [council('co1', 'المجلس التأسيسي', 6, { brand_id: 'b1' }), council('co2', 'مجلس الأمناء', 8, { brand_id: 'b1', sort_order: 20 }), council('co3', 'المجلس الاستشاري', 5, { sort_order: 30 })],
    portfolios: [{ id: 'pf1', key: 'a', name_ar: 'محفظة المثال', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: 'co1' }],
    brands: [{ id: 'b1', name: 'براند المثال', org_id: 'org1', portfolio_id: 'pf1', is_active: true }],
    projects: [{ id: 'w1', name: 'عمل البراند', entity_type: 'مشروع', portfolio_override_id: 'pf1', portfolio_id: 'pf1', council_id: 'co1', is_active: true, status: 'active', card_type: 'brand', brand_id: 'b1', card_partner: 'جهة أولى', card_return_on: '2027-01-20', sort_order: 1, updated_at: AT }],
    individuals: [person('p1', 'سالم التجريبي')], card_people: [{ id: 'cp1', item_id: 'w1', individual_id: 'p1', role: 'main' }],
    project_phases: [G('g1', 'w1', 'تسمية الأعضاء', '2027-01-01', '2027-01-31', 1), G('g2', 'w1', 'انعقاد التأسيسي', '2027-02-01', '2027-02-28', 2), G('g3', 'w1', 'الإطلاق', '2027-03-01', '2027-03-31', 3)],
    card_reqs: [R('r1', 'members', 'أعضاء المجلس التأسيسي', 'g2', 1, { council_id: 'co1' }), R('r2', 'dates', 'موعد المجلس التأسيسي', 'g2', 2, { offer_on: '2027-02-10' })],
    card_entries: [E('n1', 'r1', 'proposed', { name: 'عضو أول', stage: 'agreed' }), E('n2', 'r1', 'proposed', { name: 'عضو ثانٍ', stage: 'named' }), E('n3', 'r1', 'proposed', { name: 'عضو ثالث', stage: 'agreed' })],
    card_updates: [U('u1', { done: 'اجتمعنا مع الراعي' })], card_links: [],
    concepts: [], products: [], initiatives: [], decisions: [], entities: [], formations: [], formation_members: [], formation_entities: [], council_seats: [], brand_stages: [], brand_orgs: []
  }; f?.(d); return d;
};
const EDITOR = { role: 'editor', rows: [{ council_id: 'co1', role: 'editor' }, { council_id: 'co2', role: 'editor' }], all_councils: false }, VIEWER = { role: 'viewer', rows: [{ council_id: 'co1', role: 'viewer' }], all_councils: false };
const both = async (f) => { for (const phone of [false, true]) { console.log(phone ? '  · 390' : '  · 1280'); await f(phone, phone ? 'phone' : 'desk'); } };
const open = (o = {}) => openPage({ data: world(), hash: PV, now: NOW, ready: '[data-card="w1"]', ...o });
const card = (page) => page.locator('[data-card="w1"]');
const edit = async (r) => { await r.press('[data-card="w1"] [data-a="head"]'); await r.page.waitForSelector(DLG); };
const gone = (page) => page.waitForSelector(DLG, { state: 'detached' });
const idle = (page) => page.waitForFunction(() => { const m = document.querySelector('.ch-modal'); return !m || !m.hasAttribute('aria-busy'); });
const save = async (r) => { await r.press('[data-ch-save]'); await gone(r.page); };
const row = async (page, t, id) => (await state(page))[t].find(x => x.id === id);
const reqs = async (page) => (await state(page)).card_reqs.filter(x => !x.deleted_at);
const toasts = (page) => page.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | '));
const cardText = (page, re) => until(() => text(card(page)), x => re.test(x || ''));

const steps = {};
steps.e11 = async () => {
  await both(async (phone, k) => {
    const r = await open({ phone }), { page, ctx } = r; await edit(r); check(await page.evaluate(() => document.activeElement.id) === 'ch-h', 'النافذة تأخذ التركيز'); await sane(page, DLG, 'رأس البطاقة', phone); await shot(page, `${k}-20-head`);
    await page.fill('#ch-partner', 'جهة ثانية'); await page.fill('#ch-return_on', '2027-01-27'); await page.fill('#ch-o-r2', '2027-02-17'); await page.fill('#ch-s-r1', '5'); await save(r);
    const t = await cardText(page, /جهة ثانية/); check(/جهة ثانية/.test(t) && /27 يناير/.test(t) && /17 فبراير/.test(t), 'القيم الأربع حُفظت مرة واحدة', t.slice(0, 300)); const q = await row(page, 'card_reqs', 'r1'); check(q.needed === 5, 'ومعها المقاعد'); check((await row(page, 'card_entries', 'n1')).name === 'عضو أول', 'وما كتبه صاحب البطاقة كما هو');
    await undoToast(page); check(/جهة أولى/.test(await cardText(page, /جهة أولى/)) && (await row(page, 'card_reqs', 'r2')).offer_on === '2027-02-10', 'و«تراجع» يعيدها');
    /* خطأ تحت حقله، ولا يُحفظ */
    await edit(r); await page.fill('#ch-return_on', '2027-01-05'); await page.fill('#ch-s-r1', '9'); await r.press('[data-ch-save]'); check(/يوم الإعادة مضى/.test(await text(page.locator('#ch-return_on-n'))) && /للمجلس 6 مقاعد/.test(await text(page.locator('#ch-s-r1-n .wm-err'))), 'الخطأ تحت حقله'); check(await page.evaluate(() => document.activeElement.id) === 'ch-return_on', 'والتركيز على أول خطأ'); await sane(page, DLG, 'بأخطاء', phone);
    /* الخروج وفيه ما لم يُحفظ */
    await page.keyboard.press('Escape'); check(/لم يُحفظ/.test(await text(page.locator('.ch-leave'))), 'الخروج يسأل عمّا لم يُحفظ'); await r.press('[data-ch-stay]'); check(await page.inputValue('#ch-return_on') === '2027-01-05', 'و«تابع التعديل» يُبقي ما كُتب'); await page.keyboard.press('Escape'); await r.press('[data-ch-leave]'); await gone(page); check((await row(page, 'projects', 'w1')).card_return_on === '2027-01-20', 'و«اتركه» لا يحفظ');
    /* زميل غيّر الحقل نفسه */
    await edit(r); await page.fill('#ch-partner', 'جهة كتبتها'); const two = await tab(ctx, PV, '[data-card="w1"]'); await two.evaluate(() => window.__manzuma.store.adapter.update('projects', 'w1', { card_partner: 'جهة زميل' })); await page.bringToFront(); await r.press('[data-ch-save]'); await page.waitForSelector('.ch-now');
    check(/صار الآن: جهة زميل/.test(await text(page.locator('.ch-now'))) && await page.inputValue('#ch-partner') === 'جهة كتبتها', 'غيّره زميل: ما كتبه باقٍ، وما صار إليه يُقال'); await shot(page, `${k}-21-head-stale`); await save(r); check((await row(page, 'projects', 'w1')).card_partner === 'جهة كتبتها', 'و«حفظ» ثانية بعد أن رآه');
  });
};
steps.e12 = async () => {
  const said = world(d => { d.card_entries.push(E('a1', 'r2', 'proposed', { value_on: '2027-02-10', offer_seen: '2027-02-10' })); });
  /* اليوم يُختار من الصفحة، فيُحفظ موعد الخطة السابق كما في الاستعمال */
  const answered = world(d => { d.card_reqs[1].offer_on = '2027-02-20'; d.card_reqs.push(R('r3', 'members', 'أعضاء مجلس الأمناء', 'g2', 3, { council_id: 'co2' }), R('r4', 'dates', 'موعد مجلس الأمناء', 'g2', 4, { offer_on: '2027-02-10' }));
    d.card_entries.push(E('a1', 'r2', 'proposed', { value_on: '2027-02-20', offer_seen: '2027-02-20' }), E('a2', 'r4', 'proposed', { value_on: '2027-02-10', offer_seen: '2027-02-10' })); });
  const choose = async (x, q, e) => { await x.press(`[data-req="${q}"] [data-a="day"]`); check((await until(() => row(x.page, 'card_entries', e), y => y?.state === 'confirmed')).state === 'confirmed', `اختير يوم ${q}`); await page0(x); };
  const page0 = (x) => until(() => x.page.evaluate(() => !document.querySelector('[data-busy]')));
  await both(async (phone, k) => {
    const r = await open({ phone, data: said }), { page } = r; await edit(r); check(/وافق عليه صاحب البطاقة/.test(await text(page.locator('#ch-o-r2-n'))), 'يوم وافق عليه: يُقال قبل تغييره');
    await page.fill('#ch-o-r2', '2027-02-17'); await save(r); check(/وافق عليه قبل تغيير المقترح/.test(await cardText(page, /قبل تغيير/)), 'بعد التغيير جوابه القديم معلَّم');
    await r.press('[data-req="r2"] [data-a="day"]'); await page.waitForSelector('#modal-confirm'); check(/وافق على هذا اليوم قبل أن يتغيّر المقترح، وقد سُئل من جديد\. تختاره؟/.test(await text(page.locator('.modal[data-open="true"]').last())), 'و«اختر هذا اليوم» عليه يسأل أولاً'); await page.keyboard.press('Escape');
    await edit(r); await page.fill('#ch-o-r2', ''); await save(r); check((await row(page, 'card_reqs', 'r2')).offer_on == null && (await row(page, 'card_entries', 'a1')).offer_seen === '2027-02-10', 'والإفراغ يسحب المقترح، وجوابه كما كتبه');
    for (const two of [false, true]) {
      const x = await open({ phone, data: answered }), p = x.page; if (two) await choose(x, 'r4', 'a2'); await choose(x, 'r2', 'a1'); const was = two ? '2027-02-10' : '2027-02-28'; await edit(x); check(/الموعد المؤكد: السبت 20 فبراير/.test(await text(p.locator('[data-ch-req="r2"]'))) && await p.locator('#ch-o-r2').count() === 0, 'اليوم المؤكد يُقرأ ولا يُكتب فوقه');
      await x.press('[data-r="r2"][data-ch-act="move"]'); const fx = await text(p.locator('[data-ch-effect]')); check(/يعود الاختيار إلى صاحب البطاقة/.test(fx) && (two ? /ويصير موعد الخطة 10 فبراير \(موعد مجلس الأمناء\)/ : /ويعود موعد الخطة إلى ما كان قبله/).test(fx), `«غيّر الموعد» يقول أثره (${two ? 'مجلسان' : 'مجلس'})`, fx); await sane(p, DLG, 'غيّر الموعد', phone); await p.locator('[data-ch-effect]').scrollIntoViewIfNeeded(); await shot(p, `${k}-22-change-date${two ? '-two' : ''}`);
      await p.fill('#ch-partner', 'لم يُحفظ بعد'); await p.fill('#ch-move-r2', '2027-02-24'); await x.press('[data-ch-do="move"]'); await idle(p); check((await until(() => row(p, 'card_entries', 'a1'), e => e?.state !== 'confirmed')).state !== 'confirmed' && (await row(p, 'card_reqs', 'r2')).offer_on === '2027-02-24', 'يعود السؤال باليوم الجديد');
      check(await p.inputValue('#ch-partner') === 'لم يُحفظ بعد' && await p.inputValue('#ch-o-r2') === '2027-02-24', 'وما كُتب فوقه باقٍ'); check((await row(p, 'project_phases', 'g2')).end_date === was, two ? 'وموعد الخطة صار موعد المجلس الآخر' : 'وموعد الخطة عاد إلى ما كان'); check(new RegExp(`موعد الخطة الآن ${two ? 10 : 28} فبراير`).test(await toasts(p)), 'والرسالة تقول ما حدث فعلاً', await toasts(p));
      await undoToast(p); check((await until(() => row(p, 'card_entries', 'a1'), e => e?.state === 'confirmed')).state === 'confirmed' && (await row(p, 'project_phases', 'g2')).end_date === '2027-02-20', 'و«تراجع» يعيد اليوم والخطة'); await p.context().close();
    }
  });
};
steps.e13 = async () => {
  await both(async (phone, k) => {
    const r = await open({ phone }), { page } = r; await edit(r); await page.fill('#ch-partner', 'لم يُحفظ بعد');
    for (const [kind, n] of [['members', 23], ['dates', 24], ['place', 25], ['docs', 26]]) { await r.press(`[data-ch-add="${kind}"]`); await page.waitForSelector('[data-ch-form]'); await page.locator('[data-ch-form]').evaluate(e => e.scrollIntoView({ block: 'center' })); await sane(page, DLG, `نموذج ${kind}`, phone); await shot(page, `${k}-${n}-add-${kind}`); await r.press('[data-ch-do="add-off"]'); }
    await r.press('[data-ch-add="members"]'); await r.press('[data-ch-form] [type="submit"]'); check(/اختر المجلس/.test(await text(page.locator('#ch-a-council-n'))), 'بلا مجلس: السبب تحت الحقل'); await page.selectOption('#ch-a-council', 'co2'); check(await page.inputValue('#ch-a-seats') === '8', 'والمقاعد من المجلس'); await page.fill('#ch-a-day', '2027-02-18'); await page.selectOption('#ch-a-gate', 'g2'); await r.press('[data-ch-form] [type="submit"]'); await idle(page);
    let all = await until(() => reqs(page), x => x?.length === 4); check(all.length === 4 && all.some(x => x.title === 'أعضاء مجلس الأمناء' && x.council_id === 'co2' && x.phase_id === 'g2') && all.some(x => x.title === 'موعد مجلس الأمناء' && x.offer_on === '2027-02-18' && x.phase_id === 'g2'), 'قائمة المجلس الثاني وموعده معاً', J(all.map(x => x.title))); check(await page.inputValue('#ch-partner') === 'لم يُحفظ بعد', 'وما كُتب في الرأس باقٍ');
    await undoToast(page); check((await until(() => reqs(page), x => x?.length === 2)).length === 2, 'و«تراجع» يزيلهما معاً'); await idle(page);
    await r.press('[data-ch-add="members"]'); await page.selectOption('#ch-a-council', 'co2'); await r.press('[data-ch-form] [type="submit"]'); await idle(page); await until(() => reqs(page), x => x?.length === 4);
    await r.press('[data-ch-add="dates"]'); await page.fill('#ch-a-title', 'موعد المجلس التأسيسي'); await r.press('[data-ch-form] [type="submit"]'); check(/في البطاقة «موعد المجلس التأسيسي» من قبل/.test(await text(page.locator('#ch-a-title-n'))), 'عنوان مكرر يُقال قبل الإرسال'); await page.fill('#ch-a-title', 'موعد التوقيع'); await page.selectOption('#ch-a-gate', ''); await r.press('[data-ch-form] [type="submit"]'); await idle(page); all = await until(() => reqs(page), x => x?.length === 5); check(all.find(x => x.title === 'موعد التوقيع')?.phase_id == null, '«بلا مرحلة» خيار');
    for (const kind of ['place', 'docs']) { await r.press(`[data-ch-add="${kind}"]`); await r.press('[data-ch-form] [type="submit"]'); await idle(page); await page.waitForSelector(`[data-ch-add="${kind}"]`); } all = await until(() => reqs(page), x => x?.length === 7); check(all.some(x => x.title === 'الوقت والمكان') && all.some(x => x.title === 'الوثائق'), 'والوقت والمكان والوثائق');
    /* مجلس لم يُنشأ */
    await r.press('[data-ch-add="members"]'); await page.selectOption('#ch-a-council', '__new'); check(/ثم تنشئ المجلس أو تختاره من البطاقة/.test(await text(page.locator('[data-ch-form]'))), 'المالك: ينشئه أو يختاره بعدها'); await page.fill('#ch-a-name', 'مجلس الشباب'); await r.press('[data-ch-form] [type="submit"]'); await idle(page); all = await until(() => reqs(page), x => x?.length === 9); check(all.find(x => x.title === 'أعضاء مجلس الشباب')?.council_id == null, 'قائمة لمجلس لم يُنشأ بعد');
    /* الإزالة والإعادة */
    await r.press('[data-ch-act="remove"][data-r="r1"]'); check(/يُزال «أعضاء المجلس التأسيسي» من البطاقة\. ما كُتب فيه \(3 أسماء\) يبقى محفوظاً، وتستطيع إعادته/.test(await text(page.locator('[data-ch-req="r1"] .ch-ask'))), 'الإزالة تقول ما يبقى'); await sane(page, DLG, 'الإزالة', phone); await r.press('[data-ch-do="remove"]'); await idle(page); check(!!(await until(() => row(page, 'card_reqs', 'r1'), x => x?.deleted_at)).deleted_at, 'أُزيل'); check((await row(page, 'card_entries', 'n1')).name === 'عضو أول', 'وما كُتب فيه محفوظ');
    await page.waitForSelector('.ch-gone summary'); check(/أُزيل من البطاقة/.test(await text(page.locator('.ch-gone summary')))); await r.press('.ch-gone summary'); await shot(page, `${k}-27-removed`); await r.press('.ch-gone li:has-text("أعضاء المجلس التأسيسي") [data-ch-do="restore"]'); await idle(page); check(!(await until(() => row(page, 'card_reqs', 'r1'), x => x && !x.deleted_at)).deleted_at, 'و«أعده» يعيده'); await page.keyboard.press('Escape'); await r.press('[data-ch-leave]'); await gone(page); check(/عضو أول/.test(await cardText(page, /عضو أول/)), 'بالأسماء التي كُتبت');
  });
  const e = await open({ access: EDITOR }), { page } = e; await edit(e); await e.press('[data-ch-add="members"]'); await page.selectOption('#ch-a-council', '__new'); check(/ينشئ المجلس مالك المنصة، ثم تختاره من البطاقة/.test(await text(page.locator('[data-ch-form]'))), 'المحرر: المالك ينشئ المجلس'); await page.fill('#ch-a-name', 'مجلس الشباب'); await e.press('[data-ch-form] [type="submit"]'); await idle(page); check((await until(() => reqs(page), x => x?.length === 4)).length === 4, 'ويضيف القائمة');
};
steps.e14 = async () => {
  const r = await open({ flags: { 'mw-local-unify': '0' } }), { page } = r; await edit(r); check(await page.locator('[data-ch-add], [data-ch-act], .ch-gone').count() === 0 && /الإضافة والإزالة بعد تشغيل ملف v6_120/.test(await text(page.locator('[data-ch-later]'))), 'v6_119 وحدها: القيم تُعدَّل، ولا إضافة ولا إزالة'); await page.fill('#ch-partner', 'جهة ثانية'); await save(r); check(/جهة ثانية/.test(await cardText(page, /جهة ثانية/)), 'والحفظ يعمل');
  const e = await open({ flags: { 'mw-local-unify': '0' }, access: EDITOR }); await edit(e); check(await e.page.locator('[data-ch-later]').count() === 0, 'وغير المالك لا يُقال له الملف');
  const o = await open({ flags: { 'mw-local-cards': '118' } }); check(await o.page.locator('[data-a="head"], [data-ask]').count() === 0, 'v6_118: لا محرر ولا طلب');
};
steps.e15 = async () => {
  const data = world(d => { d.card_updates.push(U('q1', { nothing: true, ask: 'غيّر الموعد إلى آخر فبراير', at: '2027-01-10T09:00:00.000Z' })); });
  await both(async (phone, k) => {
    const r = await open({ phone, data }), { page } = r, side = await text(page.locator('.plc-side')), t = await text(card(page));
    check(/طلب تعديل/.test(side), 'الطلب في «بانتظار تأكيدك»', side.slice(0, 260)); check(/طلب تعديل من سالم التجريبي: غيّر الموعد إلى آخر فبراير/.test(t), 'وعلى البطاقة بنصه واسم صاحبه', t.slice(0, 260)); check(/اجتمعنا مع الراعي/.test(t), 'و«آخر تحديث» لم يتغيّر بطلب'); check(await page.locator('[data-card="w1"] [data-a="head"]').count() === 1, 'وزر الرأس مرة واحدة، عند الطلب');
    await page.locator('.plc-ok[data-ask]').scrollIntoViewIfNeeded(); await shot(page, `${k}-28-office-request`); await r.press('.plc-ok[data-ask] [data-a="head"]'); await page.waitForSelector('[data-ch-ask]'); check(await page.locator('[data-ch-tell]').isChecked() && /غيّر الموعد/.test(await text(page.locator('[data-ch-ask]'))), 'الفتح من الطلب: نصه أعلى النافذة والعلامة مختارة'); await sane(page, DLG, 'من الطلب', phone); await shot(page, `${k}-29-head-from-request`);
    await page.fill('#ch-o-r2', '2027-02-24'); await save(r); check((await until(() => row(page, 'card_updates', 'q1'), x => x?.reply)).reply === 'عدّلناه', 'الحفظ يبلّغه: عدّلناه'); check(await until(() => page.locator('.plc-ok[data-ask]').count(), x => x === 0) === 0 && !/طلب تعديل/.test(await text(page.locator('.plc-side'))), 'ويخرج من «بانتظار تأكيدك»');
    /* رد بلا تعديل، وفعل فوري ثم رد */
    const q = await open({ phone, data }), p = q.page; await q.press('.plc-ok[data-ask] [data-a="ask-reply"]'); await p.waitForSelector('#modal-reason, .modal[data-open="true"] :is(input, textarea)'); await p.locator('#modal-reason, .modal[data-open="true"] :is(input, textarea)').first().fill('الموعد ثابت هذا الشهر'); await q.press('.modal[data-open="true"] .btn.primary'); check((await until(() => row(p, 'card_updates', 'q1'), x => x?.reply)).reply === 'الموعد ثابت هذا الشهر', '«رد» وحده، والرأس كما هو'); check((await row(p, 'card_reqs', 'r2')).offer_on === '2027-02-10', 'ولا يتغيّر الرأس بالطلب');
    const a = await open({ phone, data }), y = a.page; await edit(a); await a.press('[data-ch-add="place"]'); await a.press('[data-ch-form] [type="submit"]'); await y.waitForSelector('[data-ch-answer]'); await a.press('[data-ch-do="answer"]'); check((await until(() => row(y, 'card_updates', 'q1'), x => x?.reply)).reply === 'عدّلناه', 'وبعد فعل فوري يُعرض الرد على الطلب');
    const b = await open({ phone, data }); check(await b.page.locator('[data-card="w1"] .plc-top [data-a="head"]').count() === 0, 'ولا زر مكرر أعلى البطاقة'); for (const z of [r, q, a, b]) await z.ctx.close();
  });
};
steps.e16 = async () => {
  const r = await open(), { page } = r; await page.locator('[data-card="w1"] [data-a="head"]').focus(); await page.keyboard.press('Enter'); await page.waitForSelector(DLG); for (let i = 0; i < 25; i++) { await page.keyboard.press('Tab'); if (!await page.evaluate(() => !!document.activeElement.closest('.ch-modal'))) break; } check(await page.evaluate(() => !!document.activeElement.closest('.ch-modal')), 'Tab لا يخرج من النافذة');
  await page.locator('[data-ch-add="docs"]').focus(); await page.keyboard.press('Enter'); await page.waitForSelector('#ch-a-title'); await page.locator('#ch-a-title').focus(); await page.keyboard.press('Enter'); check((await until(() => reqs(page), x => x?.length === 3)).length === 3, 'والإضافة بلوحة المفاتيح'); await idle(page); await page.keyboard.press('Escape'); await gone(page); check(await until(() => page.evaluate(() => document.activeElement.dataset.a), x => x === 'head') === 'head', 'وEsc يعيد التركيز إلى زره');
  await page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true }); window.dispatchEvent(new Event('offline')); }); await edit(r); await page.fill('#ch-partner', 'دون اتصال'); await r.press('[data-ch-save]'); check(/تعديل البطاقة يحتاج اتصالاً/.test(await until(() => text(page.locator(DLG)), x => /اتصال/.test(x || ''))) && await page.inputValue('#ch-partner') === 'دون اتصال', 'دون اتصال: السبب، وما كُتب باقٍ');
  for (const [name, o] of [['«القيادة»', { mode: 'lead' }], ['القارئ', { access: VIEWER }]]) { const x = await open(o); check(await x.page.locator('[data-a="head"], [data-a="ask-reply"]').count() === 0, `${name}: بلا زر`); }
  for (const w of [360]) { const x = await open({ phone: true, w }); await edit(x); await sane(x.page, DLG, `بعرض ${w}`, true); }
};
await run(steps);
