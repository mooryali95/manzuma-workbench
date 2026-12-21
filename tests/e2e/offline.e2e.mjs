/**
 * tests/e2e/offline.e2e.mjs
 * فحص طرفي (end to end) لـ«الكتابة دون اتصال»:
 *  (1) تعديل وإنشاء دون اتصال (context.setOffline): يظهران فوراً، والشارة «⏳ تعديلان بانتظار الاتصال»، والخادم لم يتغير.
 *  (2) إعادة التحميل والطابور معلّق (الخادم معطّل بالخطاف mw-remote-down، فالوضع المحلي بلا عامل خدمة):
 *      الشارة باقية، والتعديلات ظاهرة، والقائمة بالترتيب.
 *  (3) العودة: يُعاد الطابور بالترتيب (replayLog) وتختفي الشارة، ولا تكرار بعد تبديل آخر.
 *  (4) التعارض: الحوار بالنسختين، «احتفظ بنسختي» و«خذ نسختهم»، وتغيير حقل آخر بلا حوار.
 *  (5) «تجاهل» يعيد قيمة الخادم، و«أعد المحاولة» يرسل.
 *  (6) الأفعال الحساسة معطّلة دون اتصال بسبب ظاهر (الحذف النهائي، دمج المجالس، الدعوات، إبطال القرار)، وتعود بعده.
 *  (7) 390×844: الشارة والقائمة وحوار التعارض داخل الشاشة.
 *  (8) تبويبان: الشارة تتزامن، والإعادة مرة واحدة.
 *   node tests/e2e/offline.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
 * مثل admin.e2e.mjs: خادم ثابت، و config.js يُقدَّم بالوضع المحلي داخل الفحص فقط.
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

const NOW = '2026-11-01T08:00:00.000Z';
const FIXTURE = {
  councils: [
    { id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' },
    { id: 'council_smoke', name_ar: 'مجلس الفحص', icon: '🧪', color: '#085041', sort_order: 20, is_active: true, status: 'active' }],
  portfolios: [{ id: 'pf_main', key: 'main', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_manzuma' }],
  concepts: [
    { id: 'c1', name: 'خط الورشة', description: 'وصف', entity_type: 'مفهوم', portfolio_id: 'pf_main', council_id: 'council_manzuma', is_active: true, updated_at: NOW },
    { id: 'c2', name: 'خط ثانٍ', entity_type: 'مفهوم', portfolio_id: 'pf_main', council_id: 'council_manzuma', is_active: true, updated_at: NOW }],
  products: [],
  initiatives: [{ id: 'i1', name: 'مبادرة القرار', entity_type: 'مبادرة', parent_id: 'c1', is_active: true, status: 'active', updated_at: NOW }],
  projects: [
    { id: 'w1', name: 'مشروع للحذف', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active', updated_at: NOW }],
  decisions: [{ id: 'd1', item_id: 'i1', council_id: 'council_manzuma', question: 'سؤال؟', outcome: 'قرار أول', decided_at: NOW, updated_at: NOW }],
  individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [], project_phases: []
};

/* ─── أدوات ────────────────────────────────────────────────── */
const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const J = (x) => JSON.stringify(x);

async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(500); }
async function reload(page, h) {
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForFunction(() => !!window.__mw?.store?.full, null, { timeout: 15000 });
  if (h) await gotoHash(page, h);
  await page.waitForTimeout(300);
}
const serverRow = (page, tb, id) => page.evaluate(([tb, id]) => (JSON.parse(localStorage.getItem('manzuma_wb_v4'))[tb] || []).find(r => r.id === id) || null, [tb, id]);
const storeRow = (page, tb, id) => page.evaluate(([tb, id]) => (window.__mw.store.full[tb] || []).find(r => r.id === id) || null, [tb, id]);
const queue = (page) => page.evaluate(() => window.__mw.outbox.list().map(e => ({ op: e.op, key: e.key, status: e.status, summary: e.summary })));
const badge = (page) => page.evaluate(() => { const b = document.getElementById('outbox-badge'); return b && !b.hidden ? b.getAttribute('aria-label') : ''; });
const clearLog = (page) => page.evaluate(() => localStorage.removeItem('mw-remote-log'));
const replayLog = (page) => page.evaluate(() => window.__mw.replayLog.map(x => `${x.op}:${x.id}`));
const edit = (page, tb, id, patch) => page.evaluate(([tb, id, patch]) => window.__mw.store.actUpdate(tb, id, patch).then(() => true, e => e.message), [tb, id, patch]);
const remoteDown = (page, on) => page.evaluate(v => { if (v) localStorage.setItem('mw-remote-down', '1'); else localStorage.removeItem('mw-remote-down'); }, on);
/* خادم «غيرنا»: يكتب في التخزين مباشرة ويقدّم updated_at */
const theirEdit = (page, tb, id, patch) => page.evaluate(([tb, id, patch]) => {
  const s = JSON.parse(localStorage.getItem('manzuma_wb_v4'));
  const r = s[tb].find(x => x.id === id);
  Object.assign(r, patch, { updated_at: new Date(Date.now() + 1000).toISOString() });
  localStorage.setItem('manzuma_wb_v4', JSON.stringify(s));
}, [tb, id, patch]);
async function waitBadgeGone(page, ms = 10000) {
  return page.waitForFunction(() => { const b = document.getElementById('outbox-badge'); return !b || b.hidden; }, null, { timeout: ms }).then(() => true, () => false);
}
async function goOnline(ctx, page) {
  await ctx.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
}
async function closeAll(page) {
  for (let i = 0; i < 3; i++) {
    if (!(await page.locator('.oq-sheet, .modal[data-open="true"], .os-sheet').count())) return;
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    await page.locator('.oq-backdrop').first().click({ timeout: 500 }).catch(() => {});
  }
}
const fits = (page, sel) => page.evaluate(s => {
  const el = document.querySelector(s);
  if (!el) return 'غير موجود';
  const r = el.getBoundingClientRect();
  if (r.left < -1 || r.right > innerWidth + 1) return `خارج العرض ${Math.round(r.left)}..${Math.round(r.right)}`;
  const btns = [...el.querySelectorAll('button')].filter(b => b.offsetParent);
  const bad = btns.find(b => { const q = b.getBoundingClientRect(); return q.left < -1 || q.right > innerWidth + 1 || q.width < 1; });
  return bad ? `زر خارج الشاشة: ${bad.textContent}` : 'ok';
}, sel);

/* ─── السيناريوهات ─────────────────────────────────────────── */
async function s1(page, ctx) {
  console.log(`${TAG} (1) تعديل وإنشاء دون اتصال`);
  await gotoHash(page, '#concept?id=c1');
  await clearLog(page);
  await ctx.setOffline(true);
  await page.waitForTimeout(200);
  check(await edit(page, 'concepts', 'c1', { name: 'خط معدّل دون اتصال' }) === true, 'إعادة التسمية تُقبل دون اتصال');
  const created = await page.evaluate(() => window.__mw.store.actCreate('projects', { id: 'w_off', name: 'عمل دون اتصال', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' }).then(r => r?.id, e => e.message));
  check(created === 'w_off', 'الإنشاء يُقبل ويعيد السجل', String(created));
  await page.evaluate(() => window.__manzuma.router.refresh());
  await page.waitForTimeout(400);
  const txt = await page.locator('#app-root').innerText();
  check(txt.includes('خط معدّل دون اتصال'), 'الاسم الجديد ظاهر فوراً');
  check(txt.includes('عمل دون اتصال'), 'العمل الجديد ظاهر فوراً');
  const b = await badge(page);
  check(/^⏳ تعديلان بانتظار الاتصال$/.test(b), 'الشارة «⏳ تعديلان بانتظار الاتصال»', b);
  check((await serverRow(page, 'concepts', 'c1')).name === 'خط الورشة', 'الخادم لم يتغير (الاسم)');
  check(!(await serverRow(page, 'projects', 'w_off')), 'الخادم لم يتغير (الإنشاء)');
}

async function s2(page, ctx) {
  console.log(`${TAG} (2) إعادة التحميل والطابور معلّق`);
  await remoteDown(page, true);        /* الوضع المحلي بلا عامل خدمة: الخادم «معطّل» والصفحة تُحمَّل */
  await ctx.setOffline(false);
  await reload(page, '#concept?id=c1');
  const b = await badge(page);
  check(/تعديلان بانتظار الاتصال/.test(b), 'الشارة باقية بعد إعادة التحميل', b);
  check((await storeRow(page, 'concepts', 'c1'))?.name === 'خط معدّل دون اتصال', 'التعديل مُسقط على البيانات بعد التحميل');
  check(!!(await storeRow(page, 'projects', 'w_off')), 'الإنشاء مُسقط على البيانات');
  await page.locator('#outbox-badge').click();
  await page.waitForTimeout(200);
  const rows = await page.$$eval('.oq-row .oq-sum', xs => xs.map(x => x.textContent));
  check(rows.length === 2 && /تعديل/.test(rows[0]) && /إضافة/.test(rows[1]), 'القائمة بالترتيب (تعديل ثم إضافة)', J(rows));
  check(await page.locator('.oq-row [data-oq="retry"]').count() === 2 && await page.locator('.oq-row [data-oq="discard"]').count() === 2, '«أعد المحاولة» و«تجاهل» لكل مدخل');
  await closeAll(page);
}

async function s3(page, ctx) {
  console.log(`${TAG} (3) العودة: الإعادة بالترتيب`);
  await remoteDown(page, false);
  await goOnline(ctx, page);
  check(await waitBadgeGone(page), 'اختفت الشارة خلال 10 ثوانٍ');
  const log = await replayLog(page);
  check(J(log) === J(['update:c1', 'create:w_off']), 'أُرسل بالترتيب', J(log));
  check((await serverRow(page, 'concepts', 'c1'))?.name === 'خط معدّل دون اتصال', 'الخادم يحمل الاسم الجديد');
  check(!!(await serverRow(page, 'projects', 'w_off')), 'الخادم يحمل الإنشاء');
  await ctx.setOffline(true); await page.waitForTimeout(200);
  await goOnline(ctx, page); await page.waitForTimeout(1500);
  check((await replayLog(page)).length === 2, 'لا تكرار بعد تبديل آخر');
}

async function s4(page, ctx) {
  console.log(`${TAG} (4) التعارض`);
  await gotoHash(page, '#concept?id=c2');
  for (const choice of ['mine', 'theirs']) {
    await ctx.setOffline(true); await page.waitForTimeout(150);
    await edit(page, 'concepts', 'c2', { name: `نسختي ${choice}` });
    await theirEdit(page, 'concepts', 'c2', { name: `نسختهم ${choice}` });
    await goOnline(ctx, page);
    const dlg = page.locator('.oq-conflict');
    if (!check(await dlg.waitFor({ timeout: 8000 }).then(() => true, () => false), `حوار التعارض ظاهر (${choice})`)) continue;
    const t = await dlg.innerText();
    check(t.includes(`نسختي ${choice}`) && t.includes(`نسختهم ${choice}`), 'الحوار يعرض النسختين', short(t));
    check(t.includes('الاسم') && !/\bname\b/.test(t), 'اسم الحقل بالعربية', short(t));
    check(await dlg.locator('[data-cf="later"]').count() === 1, 'زر «قرّر لاحقاً» موجود');
    await dlg.locator(choice === 'mine' ? '[data-cf="mine"]' : '[data-cf="theirs"]').dispatchEvent('click');
    await page.waitForTimeout(800);
    const srv = (await serverRow(page, 'concepts', 'c2')).name;
    const loc = (await storeRow(page, 'concepts', 'c2')).name;
    if (choice === 'mine') check(srv === 'نسختي mine' && loc === 'نسختي mine', '«احتفظ بنسختي»: الخادم يحمل نسختي', `${srv} / ${loc}`);
    else check(srv === 'نسختهم theirs' && loc === 'نسختهم theirs', '«خذ نسختهم»: الواجهة تعرض نسختهم', `${srv} / ${loc}`);
    check((await queue(page)).length === 0, 'الطابور فارغ');
  }
  /* تغيّر حقل آخر على الخادم: لا حوار */
  await ctx.setOffline(true); await page.waitForTimeout(150);
  await edit(page, 'concepts', 'c2', { name: 'اسم بلا تعارض' });
  await theirEdit(page, 'concepts', 'c2', { description: 'وصفهم' });
  await goOnline(ctx, page);
  check(await waitBadgeGone(page), 'أُرسل بلا حوار');
  check(await page.locator('.oq-conflict').count() === 0, 'لا حوار لتغيّر حقل آخر');
  const srv = await serverRow(page, 'concepts', 'c2');
  check(srv.name === 'اسم بلا تعارض' && srv.description === 'وصفهم', 'الحقلان محفوظان', J([srv.name, srv.description]));
}

async function s5(page) {
  console.log(`${TAG} (5) «تجاهل» و«أعد المحاولة»`);
  await remoteDown(page, true);
  await edit(page, 'concepts', 'c2', { name: 'سيُتجاهل' });
  check((await storeRow(page, 'concepts', 'c2')).name === 'سيُتجاهل', 'تفاؤلي والخادم معطّل');
  await page.locator('#outbox-badge').click();
  await page.locator('.oq-row [data-oq="discard"]').first().dispatchEvent('click');
  await page.locator('.modal[data-open="true"] #modal-confirm').click();
  await page.waitForTimeout(600);
  check((await queue(page)).length === 0, '«تجاهل» حذف المدخل');
  check((await storeRow(page, 'concepts', 'c2')).name === 'اسم بلا تعارض', 'وعادت قيمة الخادم', (await storeRow(page, 'concepts', 'c2')).name);
  await closeAll(page);
  await edit(page, 'concepts', 'c2', { name: 'بعد إعادة المحاولة' });
  await remoteDown(page, false);
  await page.locator('#outbox-badge').click();
  await page.locator('.oq-row [data-oq="retry"]').first().dispatchEvent('click');   /* الإشعارات العابرة قد تغطي الزر */
  await page.waitForTimeout(800);
  check((await serverRow(page, 'concepts', 'c2')).name === 'بعد إعادة المحاولة', '«أعد المحاولة» أرسل التعديل');
  check(await waitBadgeGone(page, 3000), 'الشارة اختفت');
  await closeAll(page);
}

async function s6(page, ctx) {
  console.log(`${TAG} (6) الأفعال الحساسة دون اتصال`);
  /* محذوف للحذف النهائي */
  await page.evaluate(() => window.__mw.store.actRemove('projects', 'w1'));
  const sens = async (label, sel, reason) => {
    const b = page.locator(sel).first();
    if (!check(await b.count() === 1, `${label}: الزر موجود`)) return;
    await ctx.setOffline(true); await page.waitForTimeout(300);
    const st = await b.evaluate(x => ({ dis: x.disabled, note: (x.classList.contains('os-item') ? x.querySelector('.offline-reason-note') : x.nextElementSibling)?.textContent || '', title: x.title }));
    check(st.dis && st.note.includes(reason), `${label}: معطّل دون اتصال بسبب ظاهر`, J(st));
    await ctx.setOffline(false); await page.waitForTimeout(300);
    check(!(await b.evaluate(x => x.disabled)), `${label}: يعود بعد الاتصال`);
  };
  await gotoHash(page, '#admin?tab=archive&sub=trash');
  await sens('الحذف النهائي', '[data-tr="purge"]', 'الحذف النهائي يحتاج اتصالاً');
  await gotoHash(page, '#admin?tab=structure');
  const gear = page.locator('.adm-row[data-kind="council"][data-id="council_smoke"] [data-sheet]');
  if (check(await gear.count() === 1, '⚙ المجلس')) {
    await gear.click(); await page.waitForTimeout(300);
    await sens('دمج المجالس', '.os-sheet .os-item[data-a="merge"]', 'دمج المجالس يحتاج اتصالاً');
    await closeAll(page);
  }
  /* الدعوات والصلاحيات: نافذة الوصول (المحلي بلا مستخدمين؛ قائمة فارغة) */
  await page.evaluate(async () => {
    const r = window.__mw.adapter.remote;
    r.listUsers = async () => []; r.listInvites = async () => []; r.listCouncilAccess = async () => [];
    const { openAccessModal } = await import('/js/components/access-modal.js');
    await openAccessModal({ store: window.__mw.store, auth: null });
  });
  await page.waitForTimeout(400);
  await sens('الدعوات', '[data-new][data-needs-online="access"]', 'الصلاحيات والدعوات تحتاج اتصالاً');
  await closeAll(page);
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelectorAll('[data-close]').forEach(b => b.click()));
  await gotoHash(page, '#item?id=i1&tab=decisions');
  await sens('إبطال القرار', '[data-void]:not([hidden])', 'إبطال القرار يحتاج اتصالاً');
  /* حارس المتجر: الحذف النهائي دون اتصال يُرفض */
  await ctx.setOffline(true); await page.waitForTimeout(200);
  const err = await page.evaluate(() => window.__mw.store.purgeTrash(window.__mw.store.trash()).then(() => 'ok', e => e.code));
  check(err === 'OFFLINE_SENSITIVE', 'المتجر يرفض الحذف النهائي دون اتصال', err);
  await ctx.setOffline(false); await page.waitForTimeout(200);
}

async function s7(page, ctx) {
  console.log(`${TAG} (7) 390×844: الشارة والقائمة والحوار`);
  await gotoHash(page, '#concept?id=c1');
  await ctx.setOffline(true); await page.waitForTimeout(150);
  await edit(page, 'concepts', 'c1', { name: 'جوال دون اتصال' });
  check(await page.locator('#outbox-badge').isVisible(), 'الشارة ظاهرة');
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(ov <= 0, 'بلا تمرير أفقي', `${ov}px`);
  check(await fits(page, '#outbox-badge') === 'ok', 'الشارة داخل العرض', await fits(page, '#outbox-badge'));
  await page.locator('#outbox-badge').click();
  await page.waitForTimeout(200);
  check(await fits(page, '.oq-sheet') === 'ok', 'القائمة وأزرارها داخل الشاشة', await fits(page, '.oq-sheet'));
  await closeAll(page);
  await theirEdit(page, 'concepts', 'c1', { name: 'جوال نسختهم' });
  await goOnline(ctx, page);
  if (check(await page.locator('.oq-conflict').waitFor({ timeout: 8000 }).then(() => true, () => false), 'حوار التعارض ظاهر')) {
    check(await fits(page, '.oq-conflict') === 'ok', 'الحوار وأزراره داخل الشاشة', await fits(page, '.oq-conflict'));
    await page.locator('.oq-conflict [data-cf="theirs"]').dispatchEvent('click');
    await page.waitForTimeout(500);
  }
}

async function s8(browser) {
  TAG = '[تبويبان]';
  console.log(`${TAG} (8) تبويبان`);
  const ctx = await newCtx(browser, { width: 1280, height: 800 });
  const a = await ctx.newPage(), b = await ctx.newPage();
  for (const p of [a, b]) { await p.goto(`${base}/index.html#concept?id=c1`); await p.waitForFunction(() => !!window.__mw?.store?.full, null, { timeout: 15000 }); }
  await clearLog(a);
  await ctx.setOffline(true); await a.waitForTimeout(200);
  await edit(a, 'concepts', 'c1', { name: 'من التبويب أ' });
  const synced = await b.waitForFunction(() => /بانتظار الاتصال/.test(document.getElementById('outbox-badge')?.getAttribute('aria-label') || '') && !document.getElementById('outbox-badge').hidden, null, { timeout: 5000 }).then(() => true, () => false);
  check(synced, 'شارة التبويب ب تتزامن');
  await ctx.setOffline(false);
  await Promise.all([a, b].map(p => p.evaluate(() => window.dispatchEvent(new Event('online')))));
  check(await waitBadgeGone(a) && await waitBadgeGone(b), 'الشارة اختفت في التبويبين');
  await a.waitForTimeout(800);
  const log = await replayLog(a);
  check(log.length === 1, 'أُرسل مرة واحدة', J(log));
  check((await storeRow(b, 'concepts', 'c1'))?.name === 'من التبويب أ', 'التبويب ب يعرض القيمة بعد الإرسال');
  await ctx.close();
}

async function newCtx(browser, vp) {
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(f => {
    if (!localStorage.getItem('e2e_seeded')) {
      localStorage.clear();
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
      localStorage.setItem('wb_nav_mode', 'ops');
      localStorage.setItem('e2e_seeded', '1');
    }
  }, FIXTURE);
  return ctx;
}

/* ─── التشغيل ──────────────────────────────────────────────── */
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await newCtx(browser, vp);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|ERR_INTERNET_DISCONNECTED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#concept?id=c1`);
    const booted = await page.waitForFunction(() => !!window.__mw?.store?.full, null, { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    const steps = vp.width < 500 ? [s1, s2, s3, s7] : [s1, s2, s3, s4, s5, s6];
    for (const s of steps) {
      try { await s(page, ctx); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); await ctx.setOffline(false).catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
  try { await s8(browser); } catch (e) { fail(`s8: استثناء ${short(e.message, 300)}`); }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الكتابة دون اتصال (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الكتابة دون اتصال سليم.');
