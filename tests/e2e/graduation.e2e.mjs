/**
 * tests/e2e/graduation.e2e.mjs  (N3 «تخرّج المنتج إلى كيان»)
 *  (1) زر «🎓 تخرّج إلى كيان…» على صفحة المنتج للمالك ← المعالج بثلاث خطوات ثم المعاينة بالأعداد.
 *  (2) التطبيق ← شارة «🎓 تخرّج إلى …» على المنتج، وبيت الكيان الجديد بسطر «🌱 نشأ من …» وخط الرحلة (🎙 ⚖ 💡 🏛).
 *  (3) العمل المفتوح انتقل إلى محفظة الكيان الجديد بنوعه والمنجز بقي، والمهمة المفتوحة صارت مهمة كيان والمنجزة بقيت.
 *  (4) «تراجع» يعيد كل شيء. (5) دون اتصال يُرفض. (6) غير المالك لا يرى الزر. (7) 390px بلا تمرير أفقي، ولا أخطاء JavaScript.
 *   node tests/e2e/graduation.e2e.mjs   (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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

const C = (id, name_ar, so, org_id, kind) => ({ id, name_ar, icon: '🏛', color: '#8B6914', sort_order: so, is_active: true, status: 'active', org_id, kind });
const FIXTURE = {
  orgs: [{ id: 'o_a', name_ar: 'كيان ألف', kind: 'company', sort_order: 1 }],
  councils: [C('c_a', 'مجلس ألف التنفيذي', 1, 'o_a', 'exec')],
  portfolios: [{ id: 'pf_ag', key: 'growth', kind: 'growth', name_ar: 'محفظة نمو ألف', color: '#085041', bg_color: '#E1F5EE', sort_order: 1, council_id: 'c_a' }],
  concepts: [{ id: 'k_a', name: 'خط ألف', entity_type: 'مفهوم', portfolio_id: 'pf_ag', council_id: 'c_a', is_active: true }],
  workshops: [{ id: 'w_1', title: 'ورشة الإطلاق', status: 'done', cards: [], files: [] }],
  decisions: [{ id: 'd_1', item_id: 'pr_s', question: 'هل نطلق؟', verdict: 'approved', decided_at: '2026-11-01' }],
  products: [{ id: 'pr_s', name: 'منصة سند', entity_type: 'منتج', parent_id: 'k_a', is_active: true, workshop_id: 'w_1' }],
  initiatives: [{ id: 'i_open', name: 'مبادرة سند المفتوحة', entity_type: 'مبادرة', parent_item_id: 'pr_s', is_active: true }],
  projects: [{ id: 'p_done', name: 'مشروع سند المنجز', entity_type: 'مشروع', parent_item_id: 'pr_s', is_active: true, done_at: '2026-10-01' }],
  tasks: [
    { id: 't_open', title: 'مهمة سند المفتوحة', link_level: 'item', link_id: 'pr_s', done: false, confidence: 'confirmed', source: 'manual', is_new: false, history: [] },
    { id: 't_done', title: 'مهمة سند المنجزة', link_level: 'item', link_id: 'pr_s', done: true, confidence: 'confirmed', source: 'manual', is_new: false, history: [] }],
  individuals: [], entities: [], formations: [], formation_members: [], formation_entities: []
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(700); }
async function reload(page, h) {
  if (h) await page.evaluate(x => { location.hash = x; }, h);
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForTimeout(700);
}
const S = (page, fn, arg) => page.evaluate(fn, arg);
const noHScroll = (page) => S(page, () => document.documentElement.scrollWidth <= window.innerWidth + 1);
const SHOTS = process.env.N3_SHOTS || '';
const state = (page) => S(page, () => {
  const f = window.__mw.store.full; const g = (t, id) => (f[t] || []).find(r => String(r.id) === id) || {};
  return { grad: g('products', 'pr_s').graduated_to_org_id || null, iOv: g('initiatives', 'i_open').portfolio_override_id || null,
    pOv: g('projects', 'p_done').portfolio_override_id || null, tOpen: [g('tasks', 't_open').link_level, g('tasks', 't_open').link_id],
    tDone: g('tasks', 't_done').link_level, orgs: (f.orgs || []).filter(o => !o.deleted_at).length,
    councils: (f.councils || []).filter(c => !c.deleted_at).length };
});

async function wizard(page, name) {
  await gotoHash(page, '#item?id=pr_s');
  const btn = page.locator('[data-a="graduate"]');
  check(await btn.count() === 1, 'زر «🎓 تخرّج إلى كيان…» ظاهر للمالك');
  await btn.click();
  await page.waitForSelector('.gw-modal [data-gw-step="1"]', { timeout: 5000 });
  await page.locator('[data-gw-next]').click();
  check(await page.locator('.gw-modal [data-gw-step="1"]').count() === 1, 'الخطوة 1 تطلب الاسم قبل التالي');
  await page.locator('[data-gw-name]').fill(name);
  await page.locator('input[name="gw-rel"][value="subsidiary"]').check();
  await page.locator('[data-gw-next]').click();
  check(await page.locator('.gw-modal [data-gw-step="2"] [data-gw-template]').isChecked(), 'الخطوة 2: القالب القياسي محدد');
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  check(await S(page, () => !!document.activeElement?.closest('.gw-modal')), 'التركيز محبوس داخل المعالج');
  await page.locator('[data-gw-next]').click();
  const sel = await S(page, () => ({ w: [...document.querySelectorAll('[data-gw-work]')].map(c => [c.dataset.gwWork, c.checked]),
    t: [...document.querySelectorAll('[data-gw-task]')].map(c => [c.dataset.gwTask, c.checked]) }));
  check(JSON.stringify(sel.w) === JSON.stringify([['i_open', true], ['p_done', false]]), 'الخطوة 3: العمل المفتوح محدد والمنجز لا', JSON.stringify(sel.w));
  check(JSON.stringify(sel.t) === JSON.stringify([['t_open', true], ['t_done', false]]), 'الخطوة 3: المهمة المفتوحة محددة والمنجزة لا', JSON.stringify(sel.t));
  await page.locator('[data-gw-next]').click();
  const counts = JSON.parse(await page.locator('[data-gw-counts]').getAttribute('data-gw-counts'));
  check(counts.councils === 3 && counts.portfolios === 3 && counts.works === 1 && counts.tasks === 1, 'المعاينة: 3 مجالس و3 محافظ وعمل واحد ومهمة واحدة', JSON.stringify(counts));
  const pv = await page.locator('[data-gw-preview]').innerText();
  check(/تابع لـ كيان ألف/.test(pv) && /3 مجالس/.test(pv), 'نص المعاينة بالعلاقة والأعداد', short(pv));
}

async function s1(page) {
  console.log(`${TAG} (1–3) المعالج والتطبيق`);
  const before = await state(page);
  await wizard(page, 'كيان سند');
  if (SHOTS && TAG === '[1280]') await page.screenshot({ path: `${SHOTS}/n3-wizard-1280.png` });
  await page.locator('[data-gw-apply]').dblclick();
  await page.waitForTimeout(900);
  const s = await state(page);
  check(await S(page, () => window.__mw.store.full.orgs.filter(o => o.born_from_item_id === 'pr_s' && !o.deleted_at).length) === 1, 'النقر المزدوج يُنشئ كياناً واحداً');
  check(s.grad && s.orgs === before.orgs + 1 && s.councils === before.councils + 3, 'كيان جديد بثلاثة مجالس', JSON.stringify(s));
  const pf = await S(page, (id) => { const f = window.__mw.store.full; const p = f.portfolios.find(x => x.id === id); const c = f.councils.find(x => x.id === p?.council_id); return p && { kind: p.kind, org: c?.org_id }; }, s.iOv);
  check(pf?.kind === 'growth' && pf.org === s.grad, 'العمل المفتوح في محفظة نمو الكيان الجديد', JSON.stringify(pf));
  check(!s.pOv, 'العمل المنجز بقي');
  check(s.tOpen[0] === 'org' && s.tOpen[1] === s.grad && s.tDone === 'item', 'المهمة المفتوحة صارت مهمة الكيان والمنجزة بقيت', JSON.stringify(s));
  check(await page.locator('.toast-undo').count() >= 1, 'إشعار «تراجع» ظاهر');
  await reload(page, '#item?id=pr_s');
  const badge = page.locator('[data-graduated]');
  check(await badge.count() === 1 && /تخرّج إلى كيان سند/.test(await badge.innerText()), 'شارة «🎓 تخرّج إلى كيان سند» على المنتج');
  check(await page.locator('[data-a="graduate"]').count() === 0, 'لا زر تخرّج ثانٍ');
  await gotoHash(page, `#org?o=${encodeURIComponent(s.grad)}`);
  await page.locator('[data-og-about] > summary').click(); await page.waitForTimeout(300);   /* «عن الكيان» في «نظرة» */
  const born = await page.locator('[data-born]').innerText().catch(() => '');
  check(/🌱 تابع لـ منصة سند في كيان ألف/.test(born) && /\d{4}/.test(born) && /هـ/.test(born), 'سطر «🌱 … منصة سند في كيان ألف · التاريخين»', short(born));
  const j = await S(page, () => [...document.querySelectorAll('[data-born] [data-j]')].map(x => x.dataset.j));
  check(j.join(',') === 'workshop,decisions,product,org', 'خط الرحلة 🎙 ⚖ 💡 🏛', j.join(','));
  if (SHOTS && TAG === '[1280]') await page.screenshot({ path: `${SHOTS}/n3-entity-1280.png` });
}
async function s4(page) {
  console.log(`${TAG} (4) «تراجع» يعيد كل شيء`);
  const before = await state(page);
  await wizard(page, 'كيان مؤقت');
  await page.locator('[data-gw-apply]').click();
  await page.waitForTimeout(900);
  check((await state(page)).grad, 'طُبّق');
  await page.locator('.toast-undo .tu-btn').last().click();
  await page.waitForTimeout(1200);
  const after = await state(page);
  check(JSON.stringify(after) === JSON.stringify(before), 'الحال بعد التراجع = قبله', JSON.stringify({ before, after }));
}
async function s5(page) {
  console.log(`${TAG} (5) دون اتصال يُرفض`);
  const before = await state(page);
  await wizard(page, 'كيان دون اتصال');
  await page.context().setOffline(true); await page.waitForTimeout(300);
  await page.locator('[data-gw-apply]').click();
  await page.waitForTimeout(700);
  const t = await S(page, () => [...document.querySelectorAll('.toast')].map(x => x.innerText).join(' | '));
  check(/دون اتصال/.test(t), 'رسالة الرفض دون اتصال', short(t));
  check(!/=>|offlineReason|SENSITIVE_REASON|\{/.test(t), 'الرسالة نص مقروء لا مصدر دالة', short(t));
  check(JSON.stringify(await state(page)) === JSON.stringify(before), 'لا تغيير');
  await page.context().setOffline(false); await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
}
async function s6(page) {
  console.log(`${TAG} (6) غير المالك لا يرى الزر`);
  await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'editor', rows: [{ org_id: 'o_a', role: 'editor' }], all_councils: false })));
  await reload(page, '#item?id=pr_s');
  await page.waitForSelector('.it-hero', { timeout: 6000 }).catch(() => {});
  check(await page.locator('[data-a="graduate"]').count() === 0, 'لا زر للمحرر');
  await page.evaluate(() => localStorage.removeItem('mw-local-access'));
  await reload(page, '#item?id=pr_s');
}
async function s7(page) {
  console.log(`${TAG} (7) 390px`);
  await gotoHash(page, '#item?id=pr_s');
  check(await noHScroll(page), 'لا تمرير أفقي في صفحة المنتج');
  await page.locator('[data-a="graduate"]').click();
  await page.waitForSelector('.gw-modal', { timeout: 5000 });
  check(await noHScroll(page), 'لا تمرير أفقي مع المعالج');
  const w = await S(page, () => document.querySelector('.gw-modal').getBoundingClientRect().width <= window.innerWidth);
  check(w, 'المعالج داخل عرض الشاشة');
  await page.keyboard.press('Escape');
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}]`;
    console.log(`\n${TAG} ─────────`);
    const ctx = await browser.newContext({ viewport: vp, locale: 'ar', deviceScaleFactor: 2 });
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
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#item?id=pr_s`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    const steps = vp.width === 390 ? [s7] : [s4, s5, s6, s1];
    for (const s of steps) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    else ok('لا أخطاء JavaScript');
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص التخرّج (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص التخرّج سليم.');
