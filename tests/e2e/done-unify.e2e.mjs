/**
 * tests/e2e/done-unify.e2e.mjs  (D1 «المكتمل واحد في كل مكان»)
 * بذرة one-source وفيها عمل مغلق رسمياً (closed_at) وآخر حالته «completed» بلا إغلاق، بالوضع المحلي:
 *  (1) الملخص والأعمال والكيانات واليوم بالعدد نفسه، وكلاهما خارجه؛ «المكتملة (2)» في المحفظة تضم النوعين.
 *  (1ب) المغلق هذا الربع يظهر في «المكتملة» ولو انتهت مراحله في ربع سابق، والمغلق في السابق في ربعه وحده.
 *  (2) «أغلقه رسمياً» في قمرة القيادة ورابط «أغلق الكل»، والصف قابل للتحديد في الطابور.
 *  (3) «أغلق الكل»: معاينة ← closed_at وclose_sync=local (لا مخطِّط) ← «تراجع» يمسحها.
 *  (4) 390px بلا تمرير أفقي، ولا أخطاء JavaScript.
 *   node tests/e2e/done-unify.e2e.mjs
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
import { oneSourceSeed } from '../fixtures/one-source-seed.mjs';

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

/* ساعة ثابتة في منتصف الربع: بتاريخ اليوم كان أول الربع يُخرج المكتمل الذي انتهت مراحله في الربع السابق، فيفشل الفحص كل ثلاثة أشهر */
const NOW = '2026-11-25T09:00:00+03:00', TODAY = NOW.slice(0, 10);
const F = oneSourceSeed(TODAY);
const CLOSED = 'w_m_founding_late', COMPLETED = 'w_m_founding_risk';
[...F.projects, ...F.products].find(r => r.id === CLOSED).closed_at = TODAY + 'T09:00:00+03:00';
[...F.projects, ...F.products].find(r => r.id === COMPLETED).status = 'completed';
const CANCELLED = 'w_m_exec_ok';   /* الملغى: خارج العدّ، و«ملغى» محايد في القسم المطوي */
[...F.projects, ...F.products].find(r => r.id === CANCELLED).status = 'cancelled';

/* أُغلق في هذا الربع ومراحله انتهت في الذي قبله، وآخر أُغلق في الربع السابق: محفظتهما وحدهما فلا تتغير أعداد غيرها */
const LATE_CLOSE = 'w_closed_q4', OLD_CLOSE = 'w_closed_q3', CLOSE_PF = 'pf_m_trustees';
for (const [id, name, closed_at] of [[LATE_CLOSE, 'مشروع أُغلق هذا الربع', '2026-10-05T09:00:00+03:00'], [OLD_CLOSE, 'مشروع أُغلق الربع السابق', '2026-09-10T09:00:00+03:00']]) {
  F.projects.push({ ...F.projects.find(r => r.parent_id === 'k_m_trustees'), id, name, closed_at, status: 'active' });
  F.project_phases.push({ id: 'ph_' + id, item_id: id, name_ar: 'البناء', start_date: '2026-07-01', end_date: '2026-08-15', status: 'completed', sort_order: 1 });
}

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 240) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const hScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
async function go(page, h, fo) {
  const x = fo == null ? h : h + (h.includes('?') ? '&' : '?') + 'f_o=' + fo;
  await page.evaluate(v => { location.hash = v; }, x);
  await page.waitForTimeout(800);
}
const attrNum = (page, sel, a) => page.evaluate(([s, a]) => { const el = document.querySelector(s); return el ? Number(el.getAttribute(a)) : null; }, [sel, a]);
const text = (page, sel) => page.evaluate(s => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() || '', sel);

/* أرقام كل صفحة: { works, late, at_risk } */
async function readCounts(page, fo) {
  const out = {};
  await go(page, '#home', fo);
  out['نظرة'] = { works: await attrNum(page, '[data-one-works]', 'data-one-works'), late: await attrNum(page, '[data-ck-stat="late"]', 'data-n'), at_risk: await attrNum(page, '[data-ck-stat="risk"]', 'data-n') };
  await go(page, '#board', fo);
  out['الأعمال'] = { works: await attrNum(page, '.bd-kpis', 'data-one-works'), late: await attrNum(page, '.bd-kpis', 'data-one-late'), at_risk: await attrNum(page, '.bd-kpis', 'data-one-at_risk') };
  await go(page, fo ? `#org?o=${fo}` : '#councils', fo);   /* الكيان الواحد: رقماه في صفحته، وأعماله رقم «الأعمال» */
  out[fo ? 'صفحة الكيان' : 'الكيانات'] = fo
    ? { works: out['الأعمال'].works, late: await attrNum(page, '[data-entity-num="late"]', 'data-n'), at_risk: await attrNum(page, '[data-entity-num="risk"]', 'data-n') }
    : { works: await attrNum(page, '.cn-num[data-one="works"]', 'data-n'), late: await attrNum(page, '.cn-num[data-one="late"]', 'data-n'), at_risk: await attrNum(page, '.cn-num[data-one="at_risk"]', 'data-n') };
  await go(page, '#today', fo);
  out['اليوم'] = { works: await attrNum(page, '[data-one-works]', 'data-one-works'), late: await attrNum(page, '.td-h-tile[data-one="late"]', 'data-n'), at_risk: await attrNum(page, '.td-h-tile[data-one="at_risk"]', 'data-n') };
  return out;
}


const rowOf = (page, id) => page.evaluate(id => { const s = window.__manzuma.store; const r = [...(s.full.projects || []), ...(s.full.products || [])].find(x => x.id === id);
  return r ? { status: r.status, closed_at: r.closed_at || null, close_sync: r.close_sync || null } : null; }, id);

async function counts(page) {
  console.log(`${TAG} (1) العدد نفسه في كل الصفحات (مغلق + مكتمل خارج العدّ)`);
  for (const fo of [null, 'org_m']) {
    const c = await readCounts(page, fo);
    const vals = Object.values(c).map(x => JSON.stringify(x));
    check(new Set(vals).size === 1, `الصفحات متطابقة ${fo || 'القمة'}`, JSON.stringify(c));
    check(c['نظرة'].works === (fo ? 7 : 34), `نقص ثلاثة (المغلق والمكتمل والملغى) ${fo || 'القمة'}`, String(c['نظرة'].works));
  }
  await go(page, '#portfolio?pf=pf_m_founding');
  const sec = page.locator('[data-closed-section]').first();
  check(Number(await sec.getAttribute('data-n').catch(() => 0)) === 2, '«المكتملة (2)» في المحفظة تضم النوعين');
  check(await page.locator(`[data-closed-row="${COMPLETED}"] [data-closed-informal]`).count() === 1, 'المكتمل بلا إغلاق: «لم يُغلق رسمياً بعد»');
  await go(page, '#portfolio?pf=pf_m_exec');
  const cr = page.locator(`[data-closed-row="${CANCELLED}"]`);
  check(await cr.locator('[data-close-chip="cancelled"]').count() === 1 && await cr.locator('[data-closed-informal], [data-close-chip="completed"]').count() === 0, 'الملغى: «ملغى» محايد بلا «مكتمل» ولا «لم يُغلق رسمياً»');
  check(/المكتملة والملغاة/.test(await page.locator('[data-closed-section] summary').first().innerText().catch(() => '')), 'العنوان «المكتملة والملغاة (n)»');
}

/* المغلق في فترة العرض يظهر في «المكتملة» ولو انتهت مراحله قبلها؛ والأعمال الحية (34) يثبتها القسم (1) */
async function closedDay(page) {
  console.log(`${TAG} (1ب) يوم الإغلاق يُدخل العمل في «المكتملة» لفترته`);
  for (const [h, name] of [['#portfolio?pf=' + CLOSE_PF, 'المحفظة'], ['#board?f_o=', 'كل المحافظ']]) {
    for (const [per, late, old] of [['', 1, 0], ['q3', 1, 1], ['q2', 0, 0]]) {
      await go(page, `${h}&per=${per}`);
      const got = await Promise.all([LATE_CLOSE, OLD_CLOSE].map(id => page.locator(`[data-closed-row="${id}"]`).count()));
      check(got[0] === late && got[1] === old, `${name} · ${per || 'الربع الحالي'}: أُغلق هذا الربع ${late ? 'ظاهر' : 'غائب'}، والسابق ${old ? 'ظاهر' : 'غائب'}`, got.join('/'));
    }
  }
  await go(page, '#home?f_o=&per=');
}

async function cockpit(page) {
  console.log(`${TAG} (2) «أغلقه رسمياً» في نظرة والطابور`);
  await go(page, '#home');
  const more = page.locator('[data-ck-more]');
  if (await more.count()) await more.click().catch(() => {});
  check(await page.locator('[data-ck-act="close_formal"]').count() === 1, 'قمرة القيادة: «أغلقه رسمياً» للمكتمل وحده');
  const link = page.locator('[data-ck-close-all]');
  check(await link.count() === 1 && /qk=close_formal/.test(await link.getAttribute('href')), 'رابط «أغلق الكل» إلى الطابور');
  await go(page, '#queue?f_o=&qk=close_formal');
  check(await page.locator(`[data-queue-type="close_formal"][data-queue-selectable]`).count() === 1, 'الطابور: الصف قابل للتحديد');
}

async function bulk(page) {
  console.log(`${TAG} (3) «أغلق الكل»: معاينة ← إغلاق ← «تراجع»`);
  await go(page, '#queue?f_o=&qk=close_formal');
  const btn = page.locator('[data-q-close-all]');
  if (!check(await btn.count() === 1, 'زر «أغلق الكل» معروض')) return;
  await btn.click();
  await page.waitForSelector('#modal-confirm', { timeout: 4000 }).catch(() => {});
  const pv = await page.locator('[data-imp="diff"]').innerText().catch(() => '');
  check(/سيُغلق رسمياً/.test(pv) && /لا كتابة في المخطِّط/.test(pv), 'المعاينة: «سيُغلق رسمياً … لا كتابة في المخطِّط»', short(pv, 300));
  await page.locator('#modal-confirm').click(); await page.waitForTimeout(1000);
  const r = await rowOf(page, COMPLETED);
  check(!!r?.closed_at && r.close_sync === 'local' && r.status === 'completed', 'أُغلق رسمياً close_sync=local والحالة باقية', JSON.stringify(r));
  check(await page.locator('[data-queue-type="close_formal"]').count() === 0, 'خرج من الطابور');
  const undo = page.locator('.toast-undo .tu-btn').last();
  if (check(await undo.count() === 1, '«تراجع» واحد للدفعة')) {
    await undo.click(); await page.waitForTimeout(1200);
    const r2 = await rowOf(page, COMPLETED);
    check(!r2.closed_at && !r2.close_sync, '«تراجع» مسح حقول الإغلاق', JSON.stringify(r2));
  }
  const c = await readCounts(page, null);
  check(new Set(Object.values(c).map(x => JSON.stringify(x))).size === 1 && c['نظرة'].works === 34, 'العدد لم يتغير بالإغلاق والتراجع', JSON.stringify(c));
}

async function narrow(page, vp) {
  if (vp.width > 400) return;
  console.log(`${TAG} (4) 390px بلا تمرير أفقي`);
  for (const h of ['#home', '#queue?f_o=&qk=close_formal', '#portfolio?pf=pf_m_founding', '#board']) {
    await go(page, h);
    check(!(await hScroll(page)), `${h} بلا تمرير أفقي`);
  }
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}]`;
    console.log(`\n— ${vp.width}px —`);
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.clock.setFixedTime(new Date(NOW));
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript((f) => { if (!sessionStorage.getItem('s')) { localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops'); sessionStorage.setItem('s', '1'); } }, F);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.goto(`${base}/index.html#home`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail('التطبيق لم يقلع'); await ctx.close(); continue; }
    await page.waitForTimeout(600);
    for (const s of [counts, closedDay, cockpit, bulk, narrow]) {
      try { await s(page, vp); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص «المكتمل واحد» (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص «المكتمل واحد» سليم.');
