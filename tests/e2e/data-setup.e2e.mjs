/**
 * tests/e2e/data-setup.e2e.mjs  (S4 «ترتيب بياناتك»)
 * بيانات بشكل الإنتاج: لا كيانات، ومجلسان بلا كيان («المجلس التنفيذي لمنظومة»، «Mahr»)، وأنواع إنجليزية
 * ('executive'، 'board'، 'foundation')، وأعمال بالشكل القديم (parent_id ← منتج).
 *  (a) لافتة المالك «لديك 2 مجالس بلا كيان — رتّبها» على صفحة المستوى الأعلى وتقود إلى الإدارة.
 *  (b) «مجالس بلا كيان»: تحديد الكل ← «＋ كيان جديد…» منظومة ← المعاينة «سيُنقل 2 مجلس و3 محافظ إلى منظومة» ← النقل،
 *      و«تراجع» يعيد المجالس بلا كيان ويختم الكيان محذوفاً، ثم إعادة النقل؛ واللافتة تختفي.
 *  (c) دون اتصال: «أصلح الأنواع» يُرفض ولا يتغيّر شيء.
 *  (d) «أصلح الأنواع» بمعاينة ← المفاتيح القياسية.
 *  (e) «أصلح الكل» للأعمال ← الشكل الحديث، و«تراجع» ثم إعادة؛ ولا حذف.
 *  (f) «أنشأه»: الأهلية ← منظومة من نموذج التعديل، ويظهر «🌱 أنشأه: منظومة» في الإدارة وبيت الكيان وبطاقة العدسة؛ والحلقة تُرفض.
 *  (g) غير المالك لا يرى شيئاً من «ترتيب بياناتك».  (h) 390px بلا تمرير أفقي، ولا أخطاء JavaScript.
 *   node tests/e2e/data-setup.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';

const ROOT = normalize(join(import.meta.dirname, '..', '..'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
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

const FIXTURE = {
  orgs: [],
  councils: [{ id: 'council_m', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 1, is_active: true, status: 'active', org_id: null, kind: 'executive' },
    { id: 'council_mahr', name_ar: 'Mahr', icon: '🏛', color: '#085041', sort_order: 2, is_active: true, status: 'active', org_id: null, kind: 'board' }],
  portfolios: [{ id: 'pf_f', key: 'f', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 1, council_id: 'council_m', kind: 'foundation' },
    { id: 'pf_g', key: 'g', name_ar: 'محفظة النمو', color: '#085041', bg_color: '#E1F5EE', sort_order: 2, council_id: 'council_m', kind: 'growth' },
    { id: 'pf_h', key: 'h', name_ar: 'محفظة مهر', color: '#085041', bg_color: '#E1F5EE', sort_order: 1, council_id: 'council_mahr' }],
  concepts: [{ id: 'k1', name: 'مفهوم الرعاية', entity_type: 'مفهوم', portfolio_id: 'pf_g', council_id: 'council_m', is_active: true }],
  products: [{ id: 'pr1', name: 'منتج الرعاية', entity_type: 'منتج', parent_id: 'k1', is_active: true }],
  initiatives: [{ id: 'i_old', name: 'مبادرة قديمة', entity_type: 'مبادرة', parent_id: 'pr1', is_active: true, status: 'active' }],
  projects: [{ id: 'j_old', name: 'مشروع قديم', entity_type: 'مشروع', parent_id: 'pr1', is_active: true, status: 'active' },
    { id: 'j_new', name: 'مشروع حديث', entity_type: 'مشروع', parent_id: 'k1', parent_item_id: 'pr1', is_active: true, status: 'active' }],
  project_phases: [], individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const J = (x) => JSON.stringify(x);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(600); }
async function closeAll(page) {
  for (let i = 0; i < 3; i++) {
    if (!(await page.locator('.os-sheet, .modal[data-open="true"]').count())) return;
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  }
}
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const row = (s, tb, id) => (s[tb] || []).find(p => p.id === id) || {};
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const undoLast = async (page) => { await page.locator('.toast-undo .tu-btn').last().click(); await page.waitForTimeout(900); };
const STRUCT = '#admin?tab=structure';
const card = (k) => `[data-ds="${k}"]`;

async function sa(page) {
  console.log(`${TAG} (a) اللافتة`);
  await gotoHash(page, '#board');
  const b = page.locator('#setup-banner');
  check(await b.isVisible(), 'اللافتة ظاهرة');
  check(/لديك 2 مجالس بلا كيان — رتّبها/.test(await b.innerText()), 'نص اللافتة', short(await b.innerText()));
  await b.locator('[data-ds-banner]').click(); await page.waitForTimeout(700);
  check(/#build/.test(page.url()), 'اللافتة تقود إلى «تحرير الهيكل» (R5: خرج من الإدارة)');
  check(await page.locator('#setup-banner').isHidden(), 'اللافتة لا تظهر داخل الإدارة');
}

async function sb(page) {
  console.log(`${TAG} (b) انقل إلى كيان`);
  await gotoHash(page, STRUCT);
  await page.waitForSelector(card('councils'), { timeout: 5000 });
  check(await page.locator(`${card('councils')} [data-ds-c]`).count() === 2, 'مجلسان بلا كيان');
  check(await page.locator('[data-ds-move]').isDisabled(), 'الزر معطّل بلا تحديد');
  /* التركيز يبقى على المربع بعد التحديد، وعلى قائمة الكيان بعد اختيارها */
  await page.locator('[data-ds-c="council_m"]').focus(); await page.keyboard.press('Space'); await page.waitForTimeout(150);
  check(await page.evaluate(() => document.activeElement?.dataset?.dsC === 'council_m'), 'التركيز يبقى على المربع');
  check(await page.locator('[data-ds-move]').isEnabled(), 'الزر يُفعَّل بالتحديد في مكانه');
  await page.keyboard.press('Space'); await page.waitForTimeout(100);
  /* فشل في منتصف الدفعة ← يعود كل شيء كما كان */
  const rb = await page.evaluate(async () => {
    const { store } = window.__manzuma;
    const m = await import('/js/data-setup-model.js');
    const plan = m.planMove(store.full, ['council_m', 'council_mahr'], { newOrg: { id: 'org_fail', name_ar: 'كيان الفشل' } });
    const orig = store.adapter.update.bind(store.adapter);
    let n = 0;
    store.adapter.update = async (tb, id, patch) => { if (tb === 'councils' && 'org_id' in patch && patch.org_id && ++n === 2) throw new Error('محاكاة فشل'); return orig(tb, id, patch); };
    let err = '';
    try { await store.applySetupOps(plan.ops, 'test'); } catch (e) { err = e.message; } finally { store.adapter.update = orig; }
    await new Promise(r => setTimeout(r, 300));
    const c = (id) => store.full.councils.find(x => x.id === id).org_id ?? null;
    return { err, cm: c('council_m'), ch: c('council_mahr'), org: store.full.orgs.find(o => o.id === 'org_fail') || null, live: store.orgs.length };
  });
  check(rb.err === 'محاكاة فشل' && rb.cm === null && rb.ch === null && (!rb.org || rb.org.deleted_at) && rb.live === 0, 'الفشل في منتصف الدفعة يُعاد كاملاً', J(rb));
  const ls = await LS(page);
  check(row(ls, 'councils', 'council_m').org_id == null && !(ls.orgs || []).some(o => o.id === 'org_fail' && !o.deleted_at), 'والتخزين كذلك');
  await page.locator('[data-ds-all]').check(); await page.waitForTimeout(150);
  await page.locator('[data-ds-target]').selectOption('__new__'); await page.waitForTimeout(150);
  check(await page.evaluate(() => document.activeElement?.hasAttribute('data-ds-new')), 'التركيز على اسم الكيان الجديد');
  await page.locator('[data-ds-new]').fill('منظومة');
  await page.locator('[data-ds-move]').click();
  await page.waitForSelector('.modal[data-open="true"]', { timeout: 3000 });
  const pv = await page.locator('.modal[data-open="true"] #modal-body').innerText();
  check(/سيُنقل 2 مجلس و3 محافظ إلى منظومة/.test(pv), 'المعاينة بالأعداد', short(pv));
  await page.locator('#modal-confirm').click(); await page.waitForTimeout(1000);
  let s = await LS(page);
  const org = (s.orgs || []).find(o => o.name_ar === 'منظومة' && !o.deleted_at);
  check(org && row(s, 'councils', 'council_m').org_id === org.id && row(s, 'councils', 'council_mahr').org_id === org.id, 'المجلسان في منظومة', J(s.orgs));
  check(!('org_id' in row(s, 'portfolios', 'pf_f')), 'لا كتابة على المحافظ (كيانها من مجلسها)');
  check(await page.locator(`${card('councils')} [data-ds-done]`).count() === 1, 'لا مجالس بلا كيان');
  await undoLast(page);
  s = await LS(page);
  check(row(s, 'councils', 'council_m').org_id == null && row(s, 'councils', 'council_mahr').org_id == null, '«تراجع» يعيد المجالس بلا كيان');
  check(!!(s.orgs || []).find(o => o.id === org?.id)?.deleted_at, '«تراجع» يختم الكيان المنشأ محذوفاً (لا محو)');
  await page.locator('[data-ds-all]').check(); await page.waitForTimeout(150);
  await page.locator('[data-ds-target]').selectOption('__new__'); await page.waitForTimeout(150);
  await page.locator('[data-ds-new]').fill('منظومة');
  await page.locator('[data-ds-move]').click();
  await page.waitForSelector('.modal[data-open="true"]', { timeout: 3000 });
  await page.locator('#modal-confirm').click(); await page.waitForTimeout(1000);
  s = await LS(page);
  check((s.councils || []).every(c => (s.orgs || []).some(o => o.id === c.org_id && !o.deleted_at && o.name_ar === 'منظومة')), 'إعادة النقل');
  await gotoHash(page, '#board');
  check(await page.locator('#setup-banner').isHidden(), 'اللافتة اختفت عند 0');
}

async function sc(page) {
  console.log(`${TAG} (c) دون اتصال`);
  await gotoHash(page, STRUCT);
  await page.waitForSelector('[data-ds-kinds]', { timeout: 5000 });
  await page.context().setOffline(true);
  await page.locator('[data-ds-kinds]').click();
  await page.waitForSelector('.modal[data-open="true"]', { timeout: 3000 });
  await page.locator('#modal-confirm').click(); await page.waitForTimeout(700);
  const s = await LS(page);
  check(row(s, 'councils', 'council_m').kind === 'executive', 'لم يتغيّر شيء دون اتصال');
  const t = await page.locator('.toast').allInnerTexts();
  check(t.some(x => /يحتاج اتصالاً/.test(x)), 'رسالة الرفض', short(t.join(' | ')));
  await page.context().setOffline(false); await page.waitForTimeout(300);
  await closeAll(page);
}

async function sd(page) {
  console.log(`${TAG} (d) أصلح الأنواع`);
  await gotoHash(page, STRUCT);
  await page.waitForSelector('[data-ds-kinds]', { timeout: 5000 });
  check(await page.locator('[data-ds-kind]').count() === 3, 'ثلاثة أنواع بديلة');
  await page.locator('[data-ds-kinds]').click();
  await page.waitForSelector('.modal[data-open="true"]', { timeout: 3000 });
  const pv = await page.locator('.modal[data-open="true"] #modal-body').innerText();
  check(/executive ← exec/.test(pv) && /foundation ← founding/.test(pv), 'معاينة الأنواع', short(pv));
  await page.locator('#modal-confirm').click(); await page.waitForTimeout(900);
  const s = await LS(page);
  check(row(s, 'councils', 'council_m').kind === 'exec' && row(s, 'councils', 'council_mahr').kind === 'trustees' && row(s, 'portfolios', 'pf_f').kind === 'founding', 'المفاتيح القياسية',
    J([row(s, 'councils', 'council_m').kind, row(s, 'councils', 'council_mahr').kind, row(s, 'portfolios', 'pf_f').kind]));
  check(await page.locator(`${card('kinds')} [data-ds-done]`).count() === 1, 'لا أنواع بديلة باقية');
}

async function se(page) {
  console.log(`${TAG} (e) أصلح الكل (شكل الأعمال)`);
  await gotoHash(page, STRUCT);
  await page.waitForSelector('[data-ds-works]', { timeout: 5000 });
  check(await page.locator('[data-ds-work]').count() === 2, 'عملان بالشكل القديم');
  const fix = async () => {
    await page.locator('[data-ds-works]').click();
    await page.waitForSelector('.modal[data-open="true"]', { timeout: 3000 });
    await page.locator('#modal-confirm').click(); await page.waitForTimeout(900);
  };
  await fix();
  let s = await LS(page);
  const modern = (r) => r.parent_id === 'k1' && r.parent_item_id === 'pr1';
  check(modern(row(s, 'initiatives', 'i_old')) && modern(row(s, 'projects', 'j_old')), 'الشكل الحديث', J([row(s, 'initiatives', 'i_old'), row(s, 'projects', 'j_old')].map(r => [r.parent_id, r.parent_item_id])));
  check((s.projects || []).length === 2 && (s.initiatives || []).length === 1 && !(s.projects || []).some(p => p.deleted_at), 'لا حذف');
  await undoLast(page);
  s = await LS(page);
  check(row(s, 'initiatives', 'i_old').parent_id === 'pr1' && row(s, 'initiatives', 'i_old').parent_item_id == null, '«تراجع» يعيد الشكل القديم');
  await page.waitForSelector('[data-ds-works]', { timeout: 3000 });
  await fix();
  check(await page.locator(`${card('works')} [data-ds-done]`).count() === 1, 'إعادة الإصلاح ولا أعمال باقية');
}

async function sf(page) {
  console.log(`${TAG} (f) أنشأه`);
  const ids = await page.evaluate(async () => {
    const { store } = window.__manzuma;
    const m = store.orgs.find(o => o.name_ar === 'منظومة');
    const r = await store.createOrg({ name_ar: 'الأهلية للأيتام', template: false });
    return { m: m.id, a: r.id };
  });
  await gotoHash(page, '#workbench'); await gotoHash(page, STRUCT);
  await page.waitForSelector(`[data-org-edit="${ids.a}"]`, { timeout: 5000 });
  await page.locator(`[data-org-edit="${ids.a}"]`).click();
  await page.waitForSelector('.modal[data-open="true"] [data-name="created_by_org_id"]', { timeout: 3000 });
  await page.locator('.modal[data-open="true"] [data-name="created_by_org_id"]').selectOption(ids.m);
  await page.locator('#modal-confirm').click(); await page.waitForTimeout(900);
  const s = await LS(page);
  check(row(s, 'orgs', ids.a).created_by_org_id === ids.m, 'حُفظ «أنشأه»');
  const li = await page.locator(`[data-org="${ids.a}"] [data-creator]`).innerText().catch(() => '');
  check(li.includes('🌱 أنشأه: منظومة'), 'في قائمة الكيانات', li);
  /* زر الفتح أُعيد رسمه والنافذة مفتوحة: الإغلاق لا يترك التركيز في حقلها المخفي (فيوقف إعادة الرسم التلقائية) */
  await page.locator(`[data-org-edit="${ids.a}"]`).click();
  await page.locator('.modal[data-open="true"] [data-name="name_ar"]').focus();
  await page.evaluate(id => document.querySelectorAll(`[data-org-edit="${id}"]`).forEach(b => b.replaceWith(b.cloneNode(true))), ids.a);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.modal[data-open="true"]', { state: 'detached', timeout: 3000 }).catch(() => {});
  check(await page.evaluate(() => !document.querySelector('.modal[data-open="true"]') && !document.activeElement?.closest('.modal')), 'إغلاق النافذة يخرج التركيز منها ولو أُعيد رسم زر فتحها');
  await gotoHash(page, `#org?o=${ids.a}`);
  check((await page.locator('[data-og-about] [data-creator]').textContent().catch(() => '')).includes('🌱 أنشأه: منظومة'), 'في بيت الكيان');
  /* رابط النظرة القديم يراعي المستوى المحفوظ؛ العودة للقمة تذكر f_o= صراحة. */
  await gotoHash(page, '#lenses?lv=org');
  await page.waitForURL(url => url.hash.startsWith('#home?') && new URLSearchParams(url.hash.split('?')[1]).get('f_o') === ids.a, { timeout: 5000 });
  check(true, 'رابط النظرة القديم يفتح ملخص الكيان الساري');
  await gotoHash(page, '#lenses?lv=org&f_o=');
  await page.locator('[data-home-page]').waitFor({ state: 'visible', timeout: 5000 });
  check(await page.locator('[data-home-entities]').getAttribute('href') === '#councils?f_o=', 'الملخص يحيل إلى «الكيانات»');
  await gotoHash(page, '#councils?f_o=');
  check(await page.locator(`[data-entity="${ids.a}"]`).count() === 1, 'الكيان صفٌّ في «الكيانات»، ومنشئه في صفحته');
  /* كيان معطّل: مجلسه يُعرض «بلا كيان» ويُعدّ في اللافتة؛ وقائمة الكيان تحفظ التركيز */
  await page.evaluate(async ({ m }) => { await window.__manzuma.store.actUpdate('orgs', m, { is_active: false }); }, ids);
  await gotoHash(page, '#councils?f_o=');
  check(await page.locator('[data-entity="_no_org"] [data-eg-move]').count() === 1, 'ومجالسه في «بلا كيان» مع «انقل إلى كيان…»');
  await gotoHash(page, '#board');
  check(/لديك 2 مجالس بلا كيان/.test(await page.locator('#setup-banner').innerText().catch(() => '')), 'مجالس الكيان المعطّل في اللافتة');
  await gotoHash(page, STRUCT);
  await page.waitForSelector('[data-ds-target]', { timeout: 5000 });
  check(await page.locator('[data-ds-c]').count() === 2, 'وتُعرض «بلا كيان»');
  await page.locator('[data-ds-target]').selectOption(ids.a); await page.waitForTimeout(200);
  check(await page.evaluate(() => document.activeElement?.hasAttribute('data-ds-target')), 'التركيز يعود إلى قائمة الكيان');
  check(await page.locator(`[data-org="${ids.m}"] [data-org-off]`).count() === 1, 'الكيان المعطّل باقٍ في الإدارة بشارة «معطّل»');
  /* org-admin يحدّث «ترتيب بياناتك»: إنشاء كيان من البطاقة يظهر في قائمة الهدف */
  await page.locator('[data-org-new]').click();
  await page.waitForSelector('.modal[data-open="true"] [data-name="name_ar"]', { timeout: 3000 });
  await page.locator('.modal[data-open="true"] [data-name="name_ar"]').fill('ملكة');
  await page.locator('.modal[data-open="true"] [data-name="template"]').selectOption('0');
  await page.locator('#modal-confirm').click(); await page.waitForTimeout(900);
  const hasOpt = await page.locator('[data-ds-target] option', { hasText: 'ملكة' }).count().catch(() => 0);
  const noOrgLeft = await page.locator('[data-ds="councils"] [data-ds-done]').count();
  check(hasOpt === 1 && noOrgLeft === 0, 'إنشاء كيان من البطاقة يحدّث «ترتيب بياناتك»', `${hasOpt}/${noOrgLeft}`);
  await page.evaluate(async ({ m }) => { await window.__manzuma.store.actUpdate('orgs', m, { is_active: true }); }, ids);
  await gotoHash(page, '#workbench'); await gotoHash(page, STRUCT);

  const cyc = await page.evaluate(async ({ m, a }) => {
    try { await window.__manzuma.store.setOrgCreator(m, a); return 'accepted'; } catch (e) { return e.message; }
  }, ids);
  check(/حلقة/.test(cyc), 'الحلقة تُرفض', cyc);
  const opts = await page.evaluate(async ({ m }) => (await import('/js/data-setup-model.js')).creatorOptions(window.__manzuma.store.full, m).map(o => o.id), ids);
  check(!opts.includes(ids.a) && !opts.includes(ids.m), 'الخيارات بلا حلقة ولا نفس', J(opts));
}

async function sg(page) {
  console.log(`${TAG} (g) غير المالك`);
  const r = await page.evaluate(async () => {
    const m = await import('/js/views/admin.js');
    const { store, router } = window.__manzuma;
    const root = document.getElementById('app-root');
    m.renderAdmin(root, store, router, { tab: 'structure' }, { isOwner: false, canWrite: true, canSee: () => true, user: { email: 'w@x' } });
    await new Promise(res => setTimeout(res, 400));
    return { host: root.querySelectorAll('[data-ds-host], [data-ds]').length };
  });
  check(r.host === 0, 'لا «ترتيب بياناتك» لغير المالك', J(r));
  await gotoHash(page, '#workbench');
  const ov = await overflow(page); check(ov <= 0, 'بلا تمرير أفقي', `${ov}px`);
}

async function sh(page) {
  await gotoHash(page, STRUCT);
  await page.waitForSelector(card('councils'), { timeout: 5000 });
  const ov = await overflow(page); check(ov <= 0, 'الهيكل بلا تمرير أفقي', `${ov}px`);
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* R2: الفحص يمرّن أدوات «التشغيل» (الصفحات في «القيادة» ملخص للقراءة) */
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|ERR_INTERNET_DISCONNECTED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#workbench`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of [sa, sb, sc, sd, se, sf, sg, sh]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص «ترتيب بياناتك» (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص «ترتيب بياناتك» سليم.');
