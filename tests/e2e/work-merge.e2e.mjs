/**
 * tests/e2e/work-merge.e2e.mjs · «وحّد» (v6_120): سجل واحد لكل عمل. بعرضي 1280 و390 باللمس، وكل زر يُضغط فعلاً.
 *  (e1) الاقتراح: عدد الطيّة والسطر تحت «المحفظة كاملة» وصفحة العمل، و«القيادة» بلا وضع محفوظ على الجوال، وغير المالك لا يرى شيئاً.
 *  (e2) «ليسا واحداً» يبقى بعد التحميل وفي متصفح آخر و«تراجع»، و«لاحقاً» على هذا الجهاز وحده.  (e3) التوحيد كاملاً بفرقين: لا يُتخطى سؤال، وأعداد المعاينة ما انتقل.
 *  (e4) «تراجع» من الرسالة وصفحة العمل والأرشيف، وما غُيّر بعده يبقى ويُقال، والأحدث أولاً.  (e5) البراند: بالعلامة وبدونها، ورابطه القديم.
 *  (e6) الروابط القديمة كلها.  (e7) الأرشيف وكل شاشة تستعيد أو تحذف، والدفعة المختلطة.  (e8) قيمة تغيّرت أثناء المعاينة، و«مشغولة».
 *  (e9) دون اتصال، وتعديل ينتظر، و«القيادة»، والأدوار، وقبل v6_120.  (e10) النسخة الاحتياطية.  (e16) الإتاحة ولوحة المفاتيح.
 *   node tests/e2e/work-merge.e2e.mjs [خطوة]      SHOTS=<مجلد> للصور بكثافة 2
 */
import { AWAY, DECK, EDITOR, J, VIEWER, check, go, one, open, overflow, run, sane, shot, state, tab, text, undoToast, until, workOf, world } from './unify.data.mjs';

const ITEM = (id, x = '') => `#item?id=${encodeURIComponent(id)}${x}`, P5 = 'p27:b05', P3 = 'p27:b03', ARCH = '#admin?tab=archive&sub=archived';
const LINE = '[data-wm-line]', DLG = '.modal.wm-modal', both = async (f) => { for (const phone of [false, true]) { console.log(phone ? '  · 390' : '  · 1280'); await f(phone, phone ? 'phone' : 'desk'); } };
const unfold = (page) => page.evaluate(() => document.querySelectorAll('details').forEach(d => { if (d.querySelector('[data-wm-ask]')) d.open = true; }));
const ready = (page) => page.waitForFunction(() => { const m = document.querySelector('.wm-modal'); return m && !m.hasAttribute('aria-busy'); });
const title = (page) => text(page.locator('#wm-h'));
const gone = (page) => page.waitForSelector(DLG, { state: 'detached' });
async function ask(r, id = 'o1') { await r.page.waitForSelector(LINE); await unfold(r.page); await r.press(`[data-pd-work="${id}"] [data-wm-ask], [data-wm-ask="${id}"]`); await r.page.waitForSelector(DLG); await ready(r.page); }
const pick = (r, key, side) => r.press(`[data-wm-ask-key="${key}"] label:has(input[value="${side}"])`);
/* يوحّد o1 في b05: الوصف من القديم والمسؤول من الخطة */
async function merge(r, { desc = 'old', who = 'plan', phases = false } = {}) {
  await ask(r); await r.press('[data-wm-yes]'); await pick(r, 'name', 'plan'); await pick(r, 'description', desc); await pick(r, 'responsible', who);
  if (phases) { await r.press('label:has([data-wm-opt="phases"])'); await ready(r.page); }
  await r.press('[data-wm-next]'); await r.press('[data-wm-go]'); await gone(r.page);
}
/* توحيد بلا نافذة حين لا تكون هي المقصودة */
const quick = (page, from, into, opts = {}) => page.evaluate(async ([from, into, opts]) => { const a = await import('/js/work-merge-actions.js'), s = window.__manzuma.store, p = await a.preview(s, from, into, opts); if (p.error || p.stop?.length) return p; const pk = Object.fromEntries([...(p.ask || []), ...(p.brand?.ask || [])].map(x => [x.key, 'plan'])); return a.unify(s, from, into, opts, pk, p.seal, () => {}); }, [from, into, opts]);
const merged = (page, id = 'o1') => until(async () => (await workOf(page, id))?.unified_into);

const steps = {};
steps.e1 = async () => {
  await both(async (phone, k) => {
    const r = await open({ phone }), { page } = r; await page.waitForSelector(LINE);
    check((await text(page.locator(LINE))).startsWith('عملان قائمان يشبهان أعمال الخطة'), 'السطر تحت «المحفظة كاملة» بعدده', await text(page.locator(LINE)));
    check(await page.locator('summary', { hasText: 'أعمال الخطة' }).evaluateAll(a => a.some(x => /واحد يشبه أعمال الخطة/.test(x.textContent) && !x.parentElement.open)), 'الطيّة المغلقة تقول عددها');
    await page.locator(LINE).scrollIntoViewIfNeeded(); await shot(page, `${k}-01-suggestion-line`);
    await r.press('[data-wm-list]'); await page.waitForSelector('.wm-pairs li'); check(await page.locator('.wm-pairs li').count() === 2, 'القائمة: زوجان بأماكنهما'); check(/كيان المثال[\s\S]*محفظة الرؤية/.test(await page.locator('.wm-pairs').innerText()), 'ولكل عمل مكانه');
    await shot(page, `${k}-02-list`); await r.press('.wm-pairs [data-wm-ask="o1"]'); await page.waitForSelector(DLG); check(await title(page) === 'هل هما عمل واحد؟', 'ومنها السؤال نفسه'); await page.keyboard.press('Escape'); await gone(page);
    await unfold(page); const hint = page.locator('[data-pd-work="o1"] [data-wm-hint]'); check(/يشبه «واحة الباحث» في الخطة/.test(await text(hint)), 'والسطر تحت اسم العمل القائم'); await hint.scrollIntoViewIfNeeded(); await shot(page, `${k}-03-row`);
    await r.press('[data-pd-work="o1"] [data-wm-ask]'); await page.waitForSelector(DLG); check(await title(page) === 'هل هما عمل واحد؟', 'والضغط عليه يفتح السؤال'); await page.keyboard.press('Escape'); await gone(page);
    check(await page.evaluate(() => document.activeElement.dataset.wmAsk) === 'o1', 'والتركيز يعود إلى زره');
    for (const id of ['o1', P5]) { await go(page, ITEM(id), '[data-wm-about]'); check(/هل هما واحد؟/.test(await text(page.locator('[data-wm-about]'))), `وفي صفحة العمل (${id === 'o1' ? 'القديم' : 'الخطة'})`); }
    check(await overflow(page) <= 0, 'بلا تمرير أفقي'); await page.context().close();
  });
  /* جهاز جديد بلا وضع محفوظ على الجوال */
  const r = await open({ phone: true, mode: null }), { page } = r; await page.waitForSelector(LINE);
  check(/راجعهما في «التشغيل»/.test(await text(page.locator(LINE))) && await page.locator('[data-wm-list], [data-wm-ask]').count() === 0, '«القيادة»: السطر للقراءة وحده', await text(page.locator(LINE)));
  await page.locator(LINE).scrollIntoViewIfNeeded(); await shot(page, 'phone-04-lead-line'); await r.press(LINE + ' button'); await page.waitForSelector('[data-wm-list]'); check(/pv=year/.test(page.url()), 'وزره يصل إلى المكان نفسه في «التشغيل»');
  for (const [a, name] of [[EDITOR, 'المحرر'], [VIEWER, 'المشاهد']]) for (const mode of ['ops', 'lead']) { const x = await open({ access: a, mode }); await x.page.waitForSelector('[data-pd-col]'); check(await x.page.locator('[data-wm-line], [data-wm-hint], [data-wm-ask]').count() === 0, `${name} لا يرى شيئاً (${mode})`); }
};
steps.e2 = async () => {
  await both(async (phone) => {
    const r = await open({ phone }), { page } = r; await ask(r); await r.press('[data-wm-no]'); await gone(page);
    check(await until(() => page.locator(LINE).getAttribute('data-wm-line'), x => x === '1') === '1', '«ليسا واحداً» يخرجه من العدد');
    await page.reload(); await page.waitForSelector(LINE); check(await page.locator(LINE).getAttribute('data-wm-line') === '1', 'ويبقى بعد التحميل');
    const two = await open({ phone, data: await state(page) }); await two.page.waitForSelector(LINE); check(await two.page.locator(LINE).getAttribute('data-wm-line') === '1', 'وفي متصفح آخر');
    /* ومن ⚙ يُقال له ويتابع إن شاء */
    await go(page, ITEM('o1'), '[data-a="gear"], [data-gear], .it-gear, h1');
    await page.evaluate(async () => { const m = await import('/js/components/work-merge-dialog.js'), s = window.__manzuma.store; m.openMergePicker(s, window.__manzuma.router, s.full.products.find(x => x.id === 'o1')); });
    await page.fill('[data-wm-q]', 'واحة'); await r.press('[data-wm-pick="p27:b05"]'); await ready(page); check(/قلت من قبل إنهما ليسا واحداً/.test(await text(page.locator(DLG))), 'ومن ⚙: «قلت من قبل إنهما ليسا واحداً»'); await page.keyboard.press('Escape'); await gone(page);
    const q = await open({ phone }); await ask(q); await q.press('[data-wm-no]'); await gone(q.page); await undoToast(q.page); check(await until(() => q.page.locator(LINE).getAttribute('data-wm-line'), x => x === '2') === '2', 'و«تراجع» يعيده');
    await ask(q, 'o2'); await q.press('[data-wm-later]'); await gone(q.page); check(await until(() => q.page.locator(LINE).getAttribute('data-wm-line'), x => x === '1') === '1', '«لاحقاً» يخفيه هنا');
    await q.page.reload(); await q.page.waitForSelector(LINE); check(await q.page.locator(LINE).getAttribute('data-wm-line') === '1', 'ويبقى مخفياً بعد التحميل');
    const other = await open({ phone, data: await state(q.page) }); await other.page.waitForSelector(LINE); check(await other.page.locator(LINE).getAttribute('data-wm-line') === '2', 'وعلى جهاز آخر يبقى ظاهراً');
  });
};
steps.e3 = async () => {
  await both(async (phone, k) => {
    const r = await open({ phone }), { page } = r; await ask(r);
    const one = await text(page.locator(DLG)); check(/في الخطة واحة الباحث[\s\S]*قائم من قبل واحة الباحث \(قائم\)/.test(one) && /12 مهمة/.test(one) && /الاسم الأول/.test(one) && /الاسم الثاني/.test(one), 'الخطوة 1: العملان بمكانيهما ومسؤوليهما وأعدادهما', one.slice(0, 300));
    await sane(page, DLG, 'الخطوة 1', phone); await shot(page, `${k}-05-step1`); await r.press('[data-wm-yes]');
    check(await title(page) === 'أيهما الصحيح؟' && await page.locator(DLG + ' input[type=radio]:checked').count() === 0, 'الخطوة 2: لا شيء مختار مسبقاً'); check(await page.evaluate(() => document.activeElement.id) === 'wm-h', 'والعنوان يأخذ التركيز');
    await shot(page, `${k}-06-step2`); await r.press('[data-wm-next]'); check(/اختر قيمة «/.test(await text(page.locator('.wm-err'))) && await page.evaluate(() => document.activeElement.type === 'radio'), 'و«التالي» يقف على ما لم يُجب عنه'); await sane(page, DLG, 'الخطوة 2 بخطأ', phone);
    await r.press('[data-wm-full]'); check(await page.locator('.wm-long').count() === 0, 'و«اعرض النص كاملاً»');
    await pick(r, 'name', 'plan'); await pick(r, 'description', 'old'); await r.press('[data-wm-next]'); check(await title(page) === 'أيهما الصحيح؟', 'وبسؤال واحد باقٍ لا يمر'); await pick(r, 'responsible', 'plan');
    await r.press('label:has([data-wm-opt="phases"])'); await ready(page); check(await page.locator('input[value="old"]:checked').count() === 1 && await page.locator('input[value="plan"]:checked').count() === 2, 'وتغيير العلامة يُبقي الأجوبة'); await shot(page, `${k}-07-step2-answered`);
    await r.press('[data-wm-next]'); const L = await text(page.locator('[data-wm-plan-lines]'));
    check(await title(page) === 'معاينة التوحيد', 'الخطوة 3'); for (const [x, y] of [['يبقى واحة الباحث', 'ما يبقى'], ['12 مهمة', 'المهام'], ['3 قرارات', 'القرارات'], ['خطران', 'المخاطر'], ['لا يُحذف، ورابطه يفتح السجل الموحد', 'ما يُؤرشف'], ['تنتقل مرحلتان', 'المراحل']]) check(L.includes(x), `المعاينة تقول: ${y}`, L);
    check(/يبقى كما في الخطة/.test(L) && /كان في القديم/.test(L), 'وما يبقى كما في الخطة بقيمتيه', L); await sane(page, DLG, 'الخطوة 3', phone); await shot(page, `${k}-08-step3`);
    await r.press('[data-wm-go]'); await gone(page); const toast = await until(() => page.locator('.toast-undo').last().innerText()); check(/صار «واحة الباحث» سجلاً واحداً/.test(toast), 'الرسالة و«تراجع»', toast);
    check(await until(() => page.evaluate(() => document.activeElement.closest('[data-pd-work]')?.dataset.pdWork), x => x === P5) === P5, 'وسطر العمل الموحد يأخذ التركيز'); await shot(page, `${k}-09-result-undo`);
    const s = await state(page), at = (t, k2) => s[t].filter(x => x[k2] === P5).length, w = await workOf(page, P5), old = await workOf(page, 'o1');
    check(s.tasks.filter(t => t.link_id === P5).length === 12 && at('decisions', 'item_id') === 3 && at('risks', 'item_id') === 2 && at('project_phases', 'item_id') === 6, 'وانتقل ما قالته المعاينة بعدده'); check(/وصف قديم طويل/.test(w.description) && w.orbit_owner === 'الاسم الأول', 'والقيمتان كما اختارهما'); check(old.unified_into === P5 && !old.deleted_at, 'والقديم مؤرشف لم يُحذف');
    check(await page.locator('[data-pd-work="o1"]').count() === 0 && await page.locator(`[data-pd-work="${P5}"]`).count() === 1, 'في الخطة سجل واحد');
    for (const [hash, sel] of [['#structure?f_o=org_m', 'main'], ['#board?f_o=org_m', 'main'], ['#councils?f_o=org_m', 'main']]) { await go(page, hash, sel); await page.waitForFunction(h => location.hash.length > 1 && document.querySelector('main')?.innerText.trim().length > 40, hash); check(!(await page.locator('main').innerText()).includes('واحة الباحث (قائم)'), `ولا يظهر القديم في ${hash.split('?')[0]}`); }
    const hit = await page.evaluate(async () => { const f = window.__manzuma.store.full, { lifeOf } = await import('/js/lifecycle-model.js'), life = lifeOf(f); return ['products', 'initiatives', 'projects'].flatMap(t => f[t].filter(x => life.isLive(t, x))).filter(x => /واحة الباحث/.test(x.name)).length; }); check(hit === 1, 'ولا يُعدّ إلا مرة في المجاميع');
  });
};
steps.e4 = async () => {
  await both(async (phone, k) => {
    const r = await open({ phone }), { page } = r, before = await state(page); await merge(r); await undoToast(page);
    check(await until(async () => !(await workOf(page, 'o1')).unified_into), '«تراجع» من الرسالة يعيد القديم'); const s = await state(page); check(s.tasks.every(t => t.link_id === 'o1') && (await workOf(page, P5)).description === before.projects[0].description, 'ومعه مهامه، والخطة كما كانت');
    await merge(r); await merged(page); await page.evaluate(() => window.__manzuma.store.adapter.update('projects', 'p27:b05', { description: 'وصف كُتب بعد التوحيد' }));
    await page.goto(page.url().split('#')[0] + ITEM(P5)); await page.reload(); await page.waitForSelector('[data-wm-past]'); const past = await text(page.locator('[data-wm-past]')); check(/وُحّد فيه «واحة الباحث \(قائم\)» في \d+ .+ تراجع عن التوحيد/.test(past), 'صفحة العمل بعد التحميل تقول ما وُحّد ومتى', past);
    await page.locator('[data-wm-past]').scrollIntoViewIfNeeded(); await shot(page, `${k}-10-work-page`); await r.press('[data-wm-undo="o1"]'); await page.waitForSelector('#modal-confirm'); check(/يعود «واحة الباحث \(قائم\)» كما كان، وما غيّرته بعد التوحيد يبقى/.test(await text(page.locator('.modal[data-open="true"]').last())), 'والتراجع يسأل أولاً'); await r.press('#modal-confirm');
    check(await until(async () => !(await workOf(page, 'o1')).unified_into), 'ثم يعود'); check((await workOf(page, P5)).description === 'وصف كُتب بعد التوحيد', 'وما غُيّر بعد التوحيد باقٍ'); check(/رجع العملان كما كانا، إلا/.test(await until(() => page.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | ')), x => /إلا/.test(x || '')) || ''), 'ويُقال ما بقي');
    /* قديمان في عمل واحد: الأحدث وحده */
    const t = await open({ phone }); check((await quick(t.page, 'o1', P5)).ok && (await quick(t.page, 'o3', P5)).ok, 'قديمان في عمل واحد'); await go(t.page, ITEM(P5), '[data-wm-past]'); await until(() => t.page.locator('[data-wm-past]').count(), x => x === 2);
    check(await t.page.locator('[data-wm-past]').count() === 2 && await t.page.locator('[data-wm-undo]').count() === 1 && await t.page.locator('[data-wm-undo="o3"]').count() === 1, 'سطران، والزر للأحدث وحده');
    await go(t.page, ARCH, '[data-arch="products:o3"]'); await shot(t.page, `${k}-11-archive`); await t.press('[data-arch="products:o3"] [data-ar="unify-undo"]'); await t.press('#modal-confirm'); check(await until(async () => !(await workOf(t.page, 'o3')).unified_into), 'و«تراجع» من الأرشيف'); check((await workOf(t.page, 'o1')).unified_into === P5, 'والآخر باقٍ موحداً');
  });
};
steps.e5 = async () => {
  await both(async (phone, k) => {
    for (const on of [false, true]) {
      const r = await open({ phone }), { page } = r; await ask(r, 'o2'); await r.press('[data-wm-yes]'); check(await title(page) === 'أيهما الصحيح؟' && await page.locator('[data-wm-opt="brand"]').count() === 1, 'لا فرق وبراندان: الخطوة 2 بالعلامة'); check(!await page.locator('[data-wm-opt="brand"]').isChecked(), 'وهي غير مختارة');
      if (on) { await r.press('label:has([data-wm-opt="brand"])'); await ready(page); for (const f of await page.locator('[data-wm-ask-key]').evaluateAll(a => a.map(x => x.dataset.wmAskKey))) await pick(r, f, 'plan'); await shot(page, `${k}-12-brand`); }
      await r.press('[data-wm-next]'); const L = await text(page.locator('[data-wm-plan-lines]')); check(on ? /براند «حيوية القديم» يُوحَّد في «حيوية»/.test(L) : /براند «حيوية القديم» يبقى منفصلاً/.test(L), `المعاينة تقول ما يحدث للبراند (${on ? 'بالعلامة' : 'بدونها'})`, L);
      await r.press('[data-wm-go]'); await gone(page); await merged(page, 'o2'); const b = (await state(page)).brands.find(x => x.id === 'br_old'); check(on ? b.unified_into === 'p27:brand:b03' : !b.unified_into && b.is_active !== false, on ? 'وُحّد البراند' : 'والبراند باقٍ');
      if (on) { await page.goto(page.url().split('#')[0] + '#brands?b=br_old'); await until(() => page.url(), u => /b=p27(%3A|:)brand(%3A|:)b03/.test(u)); check(/b03/.test(page.url()), 'ورابط البراند القديم يفتح الجديد', page.url()); }
      await page.context().close();
    }
  });
};
steps.e6 = async () => {
  await both(async (phone) => {
    const r = await open({ phone }), { page } = r; check((await quick(page, 'o1', P5)).ok, 'وُحّد'); const at = (re) => until(() => decodeURIComponent(page.url()), u => re.test(u));
    await page.goto(page.url().split('#')[0] + '#home'); await page.waitForSelector('main h1', { state: 'attached' });
    await go(page, ITEM('o1', '&tab=tasks'), 'main h1'); check(/#item\?.*id=p27:b05/.test(await at(/id=p27:b05/)) && /tab=tasks/.test(page.url()), 'رابط العمل القديم يفتح الموحد بتبويبه', page.url()); check(/وُحّد «واحة الباحث \(قائم\)» في هذا السجل/.test(await until(() => page.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join('|'))) || ''), 'ويُقال مرة');
    check(await page.evaluate(() => { const h = document.querySelector('.level-bar, [data-level-bar]')?.textContent || ''; return h.includes('كيان المثال') || !/كيان آخر/.test(h); }), 'والمستوى مستوى الباقي'); await page.goBack(); check(/#home/.test(await at(/#home/)), 'والرجوع يعمل');
    await go(page, '#project?id=o1', 'main h1'); check(/p27:b05/.test(await at(/p27:b05/)), 'ورابط #project', page.url());
    const l = await open({ phone, mode: 'lead', data: await state(page), hash: '#home?f_o=org_m&dr=w:o1', ready: '.dd' }); check(await until(() => text(l.page.locator('#dd-h')), x => /واحة الباحث/.test(x || '')) === 'واحة الباحث', 'ودرج «القيادة»', await text(l.page.locator('#dd-h'))); await l.ctx.close();
    await page.goto(page.url().split('#')[0] + '#map?mt=tree&key=item:o1'); await page.waitForSelector('main h1', { state: 'attached' }); check(await until(() => page.evaluate(() => !!window.__manzuma && /واحة الباحث/.test(document.querySelector('main').innerText) && !/واحة الباحث \(قائم\)/.test(document.querySelector('main').innerText))), 'والخريطة');
    await go(page, '#tasks?node=item:o1', 'main h1'); check(await until(() => page.evaluate(() => /واحة الباحث/.test(document.querySelector('main').innerText))), 'والمهام');
    const uk = await page.evaluate(async () => (await import('/js/components/work-merge-dialog.js')).unifiedKey(window.__manzuma.store.full, 'item:o1')); check(uk === 'item:' + P5, 'و«زرتَ مؤخراً» بالمفتاح الموحد');
    await go(page, ITEM('o1', '&old=1'), '[data-wm-old]'); check(/السجل القديم، للقراءة/.test(await text(page.locator('[data-wm-old]'))) && await page.locator('[data-wm-old] :is(input,select,textarea,[data-mut])').count() === 0, '«اعرض القديم» للقراءة بلا تحويل'); await sane(page, '[data-wm-old]', 'السجل القديم', phone);
    const a = await open({ phone, data: await state(page), access: AWAY, hash: ITEM('o1') }); const t = await until(() => a.page.locator('main').innerText(), x => (x || '').trim().length > 20); check(!/واحة الباحث/.test(t), 'ومن لا يصل إلى الباقي لا يُذكر له اسمه', t.slice(0, 200));
  });
  /* يرى القديم ولا يرى الباقي: صفحة «وُحّد هذا العمل في عمل آخر لا تصل إليه» */
  const d = world(); d.products.find(x => x.id === 'o1').parent_id = 'cn_pf_other'; const m = await open({ data: d }); check((await quick(m.page, 'o1', P5)).ok, 'وُحّد من كيان آخر'); const a = await open({ data: await state(m.page), access: AWAY, hash: ITEM('o1') });
  const t = await until(() => a.page.locator('main').innerText(), x => /لا تصل إليه/.test(x || '')); check(/وُحّد هذا العمل في عمل آخر لا تصل إليه/.test(t) && !/في «/.test(t), 'وصفحته تقول ذلك ولا تسمّيه', t?.slice(0, 200));
};
steps.e7 = async () => {
  await both(async (phone) => {
    const r = await open({ phone }), { page } = r; check((await quick(page, 'o1', P5)).ok, 'وُحّد'); await page.evaluate(() => window.__manzuma.store.adapter.archiveItem?.('products', 'o4')).catch(() => {});
    await go(page, ARCH, '[data-arch="products:o1"]'); const card = page.locator('[data-arch="products:o1"]'); check(/وُحّد في «واحة الباحث»/.test(await text(card)) && await card.locator('[data-ar="restore"], [data-ar="delete"]').count() === 0 && await card.locator('[data-ar="unify-undo"]').count() === 1, 'الأرشيف: «تراجع عن التوحيد» لا «استعادة» ولا «حذف»'); if (phone) await sane(page, '[data-arch="products:o1"]', 'صف الأرشيف', phone);
    /* القاعدة نفسها في بقية الشاشات */
    const rule = await page.evaluate(async () => { const a = await import('/js/admin-model.js'), d = await import('/js/components/work-merge-dialog.js'), f = window.__manzuma.store.full, k = Object.keys(a); return { k, mixed: d.splitUnified(f, 'work', ['o1', 'o4'], 'restore'), del: d.splitUnified(f, 'work', ['p27:b05'], 'delete'), concept: d.splitUnified(f, 'concept', ['cn_pf_foundation'], 'delete') }; });
    check(J(rule.mixed.keep) === '["o4"]' && rule.mixed.left === 'تُرك واحد لأنه موحّد', 'الدفعة المختلطة: يُترك الموحد ويُعدّ', J(rule.mixed)); check(!rule.del.keep.length && /تراجع عن التوحيد قبل الحذف/.test(rule.del.left), 'والباقي لا يُحذف'); check(!rule.concept.keep.length && /فيه عمل موحّد/.test(rule.concept.left), 'ولا الخط الذي يحمله');
    /* دفعة مختلطة حقيقية من النافذة المشتركة */
    await page.evaluate(async () => { const s = window.__manzuma.store; await s.adapter.update('products', 'o4', { status: 'archived', archived_at: new Date().toISOString() }); await s.reload(); });
    await page.evaluate(async () => { const m = await import('/js/components/impact-dialog.js'); window.__done = 0; m.confirmImpact({ store: window.__manzuma.store, kind: 'work', ids: ['o1', 'o4'], action: 'restore', onDone: () => { window.__done++; } }); });
    if (await until(() => page.locator('#modal-confirm, .modal[data-open="true"] .btn.primary').count(), Boolean, 1500)) await r.press('#modal-confirm, .modal[data-open="true"] .btn.primary');
    check(await until(async () => (await workOf(page, 'o4')).status !== 'archived'), 'استُعيد الآخر'); check((await workOf(page, 'o1')).unified_into === P5, 'والموحد كما هو'); check(/تُرك واحد لأنه موحّد/.test(await until(() => page.evaluate(() => document.body.innerText), x => /تُرك واحد/.test(x || '')) || ''), 'ويُقال ما تُرك');
    /* حذف الخط يُرفض قبل أي كتابة */
    const was = J(await state(page)); await page.evaluate(async () => { const m = await import('/js/components/impact-dialog.js'); try { await m.confirmImpact({ store: window.__manzuma.store, kind: 'line', ids: ['cn_pf_foundation'], action: 'delete' }); } catch (e) { window.__err = String(e.message || e); } }); check(/فيه عمل موحّد/.test(await until(() => page.evaluate(() => document.body.innerText + (window.__err || '')), x => /فيه عمل موحّد/.test(x || '')) || ''), 'حذف الخط يُرفض بسببه'); check(J(await state(page)) === was, 'ولا يُكتب شيء');
  });
};
steps.e8 = async () => {
  await both(async (phone) => {
    const r = await open({ phone }), { page, ctx } = r; await ask(r); await r.press('[data-wm-yes]'); await pick(r, 'name', 'plan'); await pick(r, 'description', 'old'); await pick(r, 'responsible', 'plan'); await r.press('[data-wm-next]');
    const two = await tab(ctx, '#home'); await two.evaluate(() => window.__manzuma.store.adapter.update('products', 'o1', { orbit_owner: 'اسم ثالث' })); await page.bringToFront(); await r.press('[data-wm-go]'); await page.waitForSelector('[data-wm-note]');
    check(/تغيّر شيء بعد المعاينة/.test(await text(page.locator('[data-wm-note]'))) && await title(page) === 'أيهما الصحيح؟', 'تغيّرت قيمة في نافذة أخرى: معاينة جديدة من الخطوة 2'); check(await page.locator('[data-wm-ask-key="description"] input[value="old"]').isChecked() && await page.locator('[data-wm-ask-key="responsible"] input:checked').count() === 0 && /اسم ثالث/.test(await text(page.locator('[data-wm-ask-key="responsible"]'))), 'وما لم يتغيّر جوابه باقٍ، وما تغيّر يُسأل من جديد');
    await pick(r, 'responsible', 'old'); await r.press('[data-wm-next]');
    await page.evaluate(() => { const a = window.__manzuma.store.adapter, real = a.unifyCall.bind(a); let once = true; a.unifyCall = (fn, x) => { if (fn === 'do' && once) { once = false; throw Object.assign(new Error('تعديل آخر يُحفظ الآن. أعد بعد لحظة'), { hint: 'busy' }); } return real(fn, x); }; });
    await r.press('[data-wm-go]'); await page.waitForSelector('[data-wm-again]'); check(/أعد بعد لحظة/.test(await text(page.locator('[data-wm-err]'))) && await title(page) === 'معاينة التوحيد', '«مشغولة»: يبقى في مكانه بسببه'); await r.press('[data-wm-again]'); await gone(page); check(await merged(page) === P5 && (await workOf(page, P5)).orbit_owner === 'اسم ثالث', 'و«أعد المحاولة» بالأجوبة نفسها');
  });
};
steps.e9 = async () => {
  const r = await open(), { page } = r; await page.waitForSelector(LINE); await unfold(page);
  await page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true }); window.dispatchEvent(new Event('offline')); }); await r.press('[data-wm-ask="o1"]'); const say = () => page.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join('|'));
  check(/التوحيد يحتاج اتصالاً/.test(await until(say, x => /اتصال/.test(x || '')) || '') && await page.locator(DLG).count() === 0, 'دون اتصال: السطر باقٍ والبدء يقول السبب'); check(await page.locator(LINE).count() === 1, 'والسطر ما زال مقروءاً');
  await page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { get: () => true, configurable: true }); window.dispatchEvent(new Event('online')); }); await until(() => page.evaluate(() => window.__manzuma.store.online !== false)); await page.evaluate(() => Object.defineProperty(window.__manzuma.store, 'pendingWrites', { get: () => 1, configurable: true })); await unfold(page); await r.press('[data-wm-ask="o1"]'); check(/بانتظار الإرسال/.test(await until(say, x => /بانتظار/.test(x || '')) || ''), 'وتعديل ينتظر الإرسال يُقال');
  for (const [name, o] of [['قبل v6_120', { flags: { 'mw-local-unify': '0' } }], ['المحرر', { access: EDITOR }], ['المشاهد', { access: VIEWER }]]) {
    const x = await open(o), p = x.page; const calls = await p.evaluate(async () => { const a = window.__manzuma.store.adapter; window.__u = 0; const f = a.unifyCall?.bind(a); a.unifyCall = (...y) => { window.__u++; return f?.(...y); }; return !!f; }); await go(p, '#home', 'main h1'); await go(p, DECK, '[data-pd-col]');
    check(await p.locator('[data-wm-line], [data-wm-hint], [data-wm-error]').count() === 0 && await p.evaluate(() => window.__u) === 0, `${name}: لا سطر ولا طلب`, J(calls)); await go(p, ITEM('o1'), 'main h1'); check(await p.locator('[data-wm-about]').count() === 0 && !/وحّد/.test(await p.locator('main').innerText()), `${name}: وصفحة العمل كما كانت`);
  }
  /* «القيادة»: التحويل يعمل ولا زر */
  const m = await open(); await quick(m.page, 'o1', P5); const l = await open({ mode: 'lead', data: await state(m.page), hash: ITEM('o1') }); check(/p27/.test(await until(() => l.page.url(), u => /p27/.test(u))), '«القيادة»: الرابط القديم يفتح الموحد'); await l.page.waitForSelector('[data-wm-past]'); check(await l.page.locator('[data-wm-undo], [data-wm-ask]').count() === 0, 'بلا زر');
  /* قراءة الحال فشلت */
  const e = await open({ hash: '#home' }); await e.page.evaluate(() => { const a = window.__manzuma.store.adapter, f = a.unifyCall.bind(a); let bad = true; window.__fix = () => { bad = false; }; a.unifyCall = async (fn, x) => { if (fn === 'state' && bad) throw new Error('تعذّر'); return f(fn, x); }; }); await go(e.page, DECK, '[data-pd-col]'); await e.page.waitForSelector('[data-wm-retry]'); check(/تعذّر قراءة ما قررته من قبل/.test(await text(e.page.locator('[data-wm-error]'))) && await e.page.locator('[data-wm-hint]').count() === 0, 'قراءة الحال فشلت: لا اقتراح، ويُقال'); await e.page.evaluate(() => window.__fix()); await e.press('[data-wm-retry]'); await e.page.waitForSelector(LINE); check(true, 'و«أعد المحاولة» يعيدها');
};
steps.e10 = async () => {
  const r = await open(), { page } = r, take = () => page.evaluate(async () => { const s = window.__manzuma.store; return JSON.parse(JSON.stringify(await s.exportSnapshot())); }), put = (b) => page.evaluate(async (b) => { const s = window.__manzuma.store; try { await s.importSnapshot(b); return 'ok'; } catch (e) { return String(e.message || e); } }, b);
  const old = await take(); check((await quick(page, 'o1', P5)).ok, 'وُحّد بعد النسخة'); const was = J((await state(page)).products), no = await put(old); check(/هذه النسخة أقدم من توحيد «واحة الباحث \(قائم\)» في «واحة الباحث»/.test(no), 'النسخة الأقدم تُرفض باسم العملين', no); check(J((await state(page)).products) === was, 'ولا يتغيّر شيء');
  const fresh = await take(), yes = await put(fresh); check(yes === 'ok' && (await workOf(page, 'o1')).unified_into === P5, 'ونسخة بعد التوحيد تُستعاد ويبقى سجلاً واحداً', yes);
  await page.evaluate(async () => { const a = await import('/js/work-merge-actions.js'), s = window.__manzuma.store, st = await a.loadState(s, { force: true }); await a.undoUnify(s, 'o1', st.done[0].run, () => {}); }); const back = await put(old); check(back === 'ok' && !(await workOf(page, 'o1')).unified_into, 'وبعد «تراجع» تُستعاد الأقدم', back);
};
/* بعد المراجعة: الأجوبة لا تضيع بلمسة، والرفض وكثرة المتشابه لهما رجوع */
steps.e11 = async () => {
  await both(async (phone, k) => {
    const open2 = (r, into, plans) => r.page.evaluate(async ([into, plans]) => { const m = await import('/js/components/work-merge-dialog.js'); m.openMergeDialog(window.__manzuma.store, window.__manzuma.router, { from: 'o1', into, plans }); }, [into, plans]);
    const kept = (p) => p.locator(DLG + ' input[type=radio]:checked').evaluateAll(a => a.map(x => x.name + ':' + x.value).sort().join(' '));
    await one(async () => { const r = await open({ phone }), p = r.page; await p.waitForSelector('[data-pd-col]'); await ask(r); await p.keyboard.press('Escape'); await gone(p); check(true, 'بلا جواب: يُغلق بلا سؤال');
      await ask(r); await r.press('[data-wm-yes]'); await pick(r, 'name', 'plan'); await pick(r, 'description', 'old'); const was = await kept(p);
      for (const how of ['Escape', 'خارجها', 'إلغاء']) { if (how === 'Escape') await p.keyboard.press('Escape'); else if (how === 'خارجها') { if (phone) await p.touchscreen.tap(190, 12); else await p.mouse.click(12, 12); } else await r.press('.modal-foot [data-wm-x]'); await p.waitForSelector('[data-wm-stay]'); check(/ما اخترته لم يُحفظ بعد/.test(await text(p.locator('.ch-leave'))) && await kept(p) === was, `${how}: يسأل قبل ترك الأجوبة`); if (how === 'خارجها') { await sane(p, DLG, 'ترك الأجوبة', phone); await shot(p, `${k}-41-merge-leave`); } await r.press('[data-wm-stay]'); }
      /* السؤال لا يحجب ما يأتي بعده */
      await p.evaluate(() => { const a = window.__manzuma.store.adapter, o = a.unifyCall.bind(a); let n = 0; a.unifyCall = (f, x) => (f === 'preview' && !n++ ? Promise.reject(new Error('انقطع الاتصال')) : o(f, x)); }); await p.keyboard.press('Escape'); await p.waitForSelector('[data-wm-stay]'); await r.press('label:has([data-wm-opt="phases"])'); await p.waitForSelector('[data-wm-err]'); check(/انقطع الاتصال/.test(await text(p.locator('[data-wm-err]'))) && await p.locator('[data-wm-stay]').count() === 0, 'والسؤال لا يحجب سبب تعذّر القراءة'); await r.ctx.close(); });
    await one(async () => { const r = await open({ phone }), p = r.page; await ask(r); await r.press('[data-wm-yes]'); await pick(r, 'name', 'plan'); await pick(r, 'description', 'old'); const was = await kept(p);
      await pick(r, 'responsible', 'plan'); await r.press('[data-wm-next]'); check(/تستطيع التراجع في أي وقت، وما تغيّره بعد التوحيد يبقى كما غيّرته/.test(await text(p.locator(DLG))), 'والمعاينة تقول ما يعيده «تراجع» فعلاً');
      /* رفض الخادم عند «وحّدهما»: رجوع بالأجوبة نفسها */
      await p.evaluate(() => { const a = window.__manzuma.store.adapter; const o = a.unifyCall.bind(a); a.unifyCall = (n, x) => (n === 'do' && window.__no ? Promise.reject(new Error('للبراند عمل آخر لهذه الجهة')) : o(n, x)); window.__no = true; });
      await r.press('[data-wm-go]'); await p.waitForSelector('[data-wm-err]'); check(await p.locator('[data-wm-back]').isEnabled(), 'رُفض التوحيد: «رجوع» يعمل'); await shot(p, `${k}-42-merge-refused`); await r.press('[data-wm-back]'); await p.waitForSelector('[data-wm-ask-key]'); check(await title(p) === 'أيهما الصحيح؟' && (await kept(p)).includes(was.split(' ')[0]) && await p.locator(DLG + ' input[type=radio]:checked').count() === 3, 'إلى الأسئلة والأجوبة باقية');
      await p.evaluate(() => { window.__no = false; }); await r.press('[data-wm-next]'); await r.press('[data-wm-go]'); await gone(p); check(await merged(p) === P5, 'ثم يُوحّد'); await r.ctx.close(); });
    await one(async () => { const r = await open({ phone }), p = r.page; await p.waitForSelector(LINE); await open2(r, P5, [P5, 'p27:b04']); await r.press(`[data-wm-plan="p27:b04"]`); await ready(p); check(await p.locator('.modal-foot [data-wm-back]').count() === 1, 'متشابهان في الخطة: للخطوة الأولى رجوع'); await sane(p, DLG, 'الخطوة 1 من اثنين', phone); await shot(p, `${k}-43-two-plans-back`); await r.press('[data-wm-back]'); await r.press(`[data-wm-plan="${P5}"]`); await ready(p); check(/واحة الباحث/.test(await text(p.locator('.modal-body'))) && !/إدارة المعرفة/.test(await text(p.locator('.modal-body'))), 'ويختار الآخر'); await r.press('[data-wm-later]'); await gone(p);
      const hid = await p.evaluate(async () => Object.keys((await import('/js/work-merge-actions.js')).laterPairs()).filter(x => x.includes('o1')).length); check(hid === 2, '«لاحقاً» عن الاثنين'); await r.ctx.close(); });
  });
};
steps.e16 = async () => {
  const r = await open(), { page } = r; await page.waitForSelector(LINE); await unfold(page); await page.locator('[data-pd-work="o1"] [data-wm-ask]').focus(); await page.keyboard.press('Enter'); await page.waitForSelector(DLG); await ready(page);
  const at = () => page.evaluate(() => { const a = document.activeElement; return a.closest('.wm-modal') ? Object.keys(a.dataset)[0] || a.type || a.id : 'خارج'; }); for (let i = 0; i < 9; i++) { await page.keyboard.press('Tab'); if (await at() === 'خارج') break; } check(await at() !== 'خارج', 'Tab لا يخرج من النافذة');
  const press = async (sel, key = 'Enter') => { await page.locator(sel).first().focus(); await page.keyboard.press(key); }; await press('[data-wm-yes]'); check(await page.locator('fieldset > legend').evaluateAll(a => a.length >= 2 && a.every(x => x.textContent.trim())), 'كل مجموعة خيارات باسمها');
  await press('[data-wm-ask-key="name"] input', 'Space'); await press('[data-wm-ask-key="description"] input', 'Space'); await press('[data-wm-ask-key="responsible"] input', 'Space'); await press('[data-wm-next]'); await press('[data-wm-go]'); await gone(page); check(await merged(page) === P5, 'التوحيد كله بلوحة المفاتيح');
  /* الخطوات الثلاث بعرض 360 */
  const n = await open({ phone: true, w: 360 }); await ask(n); await sane(n.page, DLG, 'الخطوة 1 بعرض 360', true); await n.press('[data-wm-yes]'); await sane(n.page, DLG, 'الخطوة 2 بعرض 360', true); for (const q of ['name', 'description', 'responsible']) await pick(n, q, 'plan'); await n.press('[data-wm-next]'); await n.page.waitForSelector('[data-wm-go]'); await sane(n.page, DLG, 'الخطوة 3 بعرض 360', true); await n.ctx.close();
  /* المنتقي من ⚙ بالعرضين */
  for (const phone of [false, true]) { const x = await open({ phone, hash: ITEM('o4') }); await x.page.evaluate(async () => { const m = await import('/js/components/work-merge-dialog.js'), s = window.__manzuma.store; m.openMergePicker(s, window.__manzuma.router, s.full.products.find(y => y.id === 'o4')); }); await x.page.waitForSelector('[data-wm-pick]'); await sane(x.page, DLG, 'المنتقي', phone); await shot(x.page, `${phone ? 'phone' : 'desk'}-13-picker`); await x.page.fill('[data-wm-q]', 'مسار'); await x.press('[data-wm-pick="p27:m04"]'); await ready(x.page); check(await title(x.page) === 'هل هما عمل واحد؟', 'والاختيار بالاسم يفتح السؤال نفسه'); }
};
await run(steps);
