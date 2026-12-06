/**
 * tests/e2e/migration.e2e.mjs  (v6.90، م6 «الانتقال والتصدير ودون اتصال» — مرآة المحوّل المحلي)
 * (a) «ترحيل الخطوط القديمة» للمالك: لقطة «مُرحَّلة» بتاريخ الخط القديم ومالية سجلها، وتكراره لا يضيف شيئاً؛
 * (b) خط معتمد على اللقطة المُرحَّلة ← diffFromBaseline يقارن بها (الغلاف المتوافق بالشكل القديم)؛
 * (c) الالتقاط دون اتصال طلبٌ في الطابور (لا لقطة في الخادم)، ويُنفَّذ عند العودة بوقت التنفيذ مع requested_at، مرة واحدة؛
 * (d) الاقتراح والاعتماد يُرفضان دون اتصال؛ (e) تصدير المقارنة CSV والطباعة يحملان البصمة والتاريخين بلا مبالغ؛
 * (f) 390px بلا تمرير أفقي في المكتبة والمقارنة. ولا طلب خارج التطبيق (لا اتصال بـ«رؤية»).
 *   node tests/e2e/migration.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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

/* ─── أدوات ────────────────────────────────────────────────── */
const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
async function gotoHash(page, h) {
  await page.evaluate(x => { location.hash = x; }, h);
  await page.waitForTimeout(700);
}
async function reload(page, h) {
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForFunction(() => !!window.__mw?.store?.full, null, { timeout: 15000 });
  if (h) await gotoHash(page, h);
  await page.waitForTimeout(400);
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const LEGACY_AT = '2026-03-01T09:00:00.000Z';
const LEGACY_DATA = {
  councils: [{ id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة' }],
  portfolios: [{ id: 'pf_main', name_ar: 'محفظة التأسيس', council_id: 'council_manzuma' }],
  concepts: [{ id: 'c1', name: 'خط التأسيس', portfolio_id: 'pf_main', council_id: 'council_manzuma', is_active: true }],
  products: [], initiatives: [],
  projects: [{ id: 'w1', name: 'المشروع كما كان', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' }],
  project_phases: [{ id: 'ph1', item_id: 'w1', name: 'التصميم', status: 'in_progress', start_date: '2026-01-01', end_date: '2026-02-01' }]
};
const FIXTURE = {
  councils: [{ id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' }],
  portfolios: [{ id: 'pf_main', key: 'main', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_manzuma' }],
  concepts: [{ id: 'c1', name: 'خط التأسيس', entity_type: 'مفهوم', portfolio_id: 'pf_main', council_id: 'council_manzuma', is_active: true }],
  products: [], initiatives: [],
  projects: [
    { id: 'w1', name: 'المشروع اليوم', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' },
    { id: 'w2', name: 'مشروع جديد', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' }],
  project_phases: [{ id: 'ph1', item_id: 'w1', name: 'التصميم', status: 'in_progress', progress: 30, sort_order: 1, start_date: '2026-01-01', end_date: '2026-04-01' }],
  individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [],
  finance: [], decisions: [],
  baselines: [{ id: 'bl_old', name: 'خط الربع الأول', description: 'من الأداة القديمة', created_at: LEGACY_AT, snapshot_data: LEGACY_DATA }],
  fin_history: [{ item_id: 'w1', as_of: '2026-02-15T00:00:00.000Z', ruya_project_id: '11111111-1111-4111-8111-111111111111', payload: { currency: 'SAR', bac: 987654, pv: 500, ev: 400 } }]
};
const store = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const call = (page, fn, ...a) => page.evaluate(async ([f, a]) => {
  try { return { ok: true, v: await window.__mw.store.adapter[f](...a) }; } catch (e) { return { ok: false, err: e.message, code: e.code }; }
}, [fn, a]);
const foreign = [];

async function a_migrate(page) {
  console.log(`${TAG} (a) ترحيل الخطوط القديمة`);
  await gotoHash(page, '#snapshots');
  const btn = page.locator('[data-snp="migrate"]');
  check(await btn.count() === 1, 'زر «ترحيل الخطوط القديمة» للمالك');
  await btn.click();
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('manzuma_wb_v4')).snaps || []).some(s => s.kind === 'migrated'), null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(500);
  const s = await store(page);
  const mig = (s.snaps || []).filter(x => x.kind === 'migrated');
  check(mig.length === 1 && mig[0].scope_id === 'council_manzuma', 'لقطة «مُرحَّلة» للمجلس', JSON.stringify(mig.map(x => x.scope_id)));
  check(mig[0]?.taken_at === LEGACY_AT, 'بتاريخ الخط القديم', mig[0]?.taken_at);
  check((s.snap_fin_seal || []).some(z => z.snap_id === mig[0]?.id && z.n === 1), 'ومالية من السجل مختومة');
  check(!(s.baselines_v2 || []).length, 'لا اعتماد تلقائي');
  const txt = await page.locator('#app-root').innerText();
  check(/مُرحَّلة · من خط أساس قديم «خط الربع الأول»/.test(txt), 'المكتبة تعرض النوع والأصل');
  await page.locator('[data-snp="migrate"]').click();
  await page.waitForTimeout(800);
  check(((await store(page)).snaps || []).filter(x => x.kind === 'migrated').length === 1, 'التكرار لا يضيف لقطة');
  return mig[0]?.id;
}

async function b_wrapper(page, snapId) {
  console.log(`${TAG} (b) diffFromBaseline على الخط المعتمد`);
  const p = await call(page, 'proposeBaseline', snapId, 'initial', 'الخط الأول من الأداة القديمة');
  const a = p.ok ? await call(page, 'approveBaseline', p.v.id) : p;
  check(a.ok, 'اقتراح الخط واعتماده (متصل)', a.err);
  const d = await page.evaluate(async () => { await window.__mw.store.loadCmp(); return window.__mw.store.diffFromBaseline(); });
  const by = Object.fromEntries(d.map(c => [`${c.table}:${c.id}`, c.kind]));
  check(d.length && d.every(c => c.source === 'snap'), 'المقارنة بلقطة الخط المعتمد', JSON.stringify(by));
  check(by['projects:w2'] === 'add' && by['projects:w1'] === 'modify', 'المضاف والمتغيّر بالشكل القديم', JSON.stringify(by));
  await page.evaluate(() => window.__mw.store.setCouncil('council_manzuma'));
  check(await page.evaluate(() => window.__mw.store.cmp?.baseline?.seq === 0), 'الخط المحمّل BL0 للمجلس الحالي');
}

async function c_offlineCapture(page, ctx) {
  console.log(`${TAG} (c) الالتقاط دون اتصال`);
  const n0 = ((await store(page)).snaps || []).length;
  await ctx.setOffline(true);
  await page.waitForTimeout(200);
  const r = await call(page, 'captureSnapshot', 'council', 'council_manzuma', 'لقطة دون اتصال', null);
  check(r.ok && r.v?.queued === true && r.v?.id == null, 'يُقبل طلباً في الطابور بلا لقطة', JSON.stringify(r));
  const q = await page.evaluate(() => window.__mw.outbox.list().map(e => ({ op: e.op, key: e.key, ref: e.payload?.client_ref, at: e.payload?.requested_at })));
  check(q.length === 1 && q[0].op === 'snap_capture' && q[0].ref === q[0].key, 'مدخل snap_capture بمفتاحه', JSON.stringify(q));
  check(((await store(page)).snaps || []).length === n0, 'لا لقطة في الخادم قبل العودة');
  return q[0]?.at;
}

async function d_offlineSensitive(page) {
  console.log(`${TAG} (d) الاعتماد دون اتصال`);
  const s = await store(page);
  const snap = (s.snaps || []).find(x => x.kind === 'migrated');
  const p = await call(page, 'proposeBaseline', snap?.id, 'other', 'سبب');
  check(!p.ok && p.code === 'OFFLINE_SENSITIVE' && /تحتاج اتصالاً/.test(p.err), 'الاقتراح يُرفض دون اتصال', p.err);
  const a = await call(page, 'approveBaseline', 'x');
  check(!a.ok && a.code === 'OFFLINE_SENSITIVE', 'الاعتماد يُرفض دون اتصال', a.err);
  check(await page.evaluate(() => window.__mw.outbox.list().length) === 1, 'لا يُطابَر شيء منهما');
}

async function c2_replay(page, ctx, requestedAt) {
  console.log(`${TAG} (c2) العودة: الطلب يُنفَّذ مرة واحدة`);
  await ctx.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.evaluate(() => window.__mw.adapter.replay({ force: true }).catch(() => {}));
  await page.waitForFunction(() => window.__mw.outbox.list().length === 0, null, { timeout: 8000 }).catch(() => {});
  const s = await store(page);
  const q = (s.snaps || []).filter(x => x.trigger_ref?.queued);
  check(q.length === 1, 'لقطة واحدة من الطلب', String(q.length));
  check(q[0]?.requested_at === requestedAt && q[0]?.taken_at >= requestedAt, 'requested_at وقت الطلب، والالتقاط بوقت التنفيذ', `${q[0]?.requested_at} / ${q[0]?.taken_at}`);
  const again = await call(page, 'captureSnapshotQueued', 'council', 'council_manzuma', 'لقطة دون اتصال', null, requestedAt, q[0]?.trigger_ref?.client_ref);
  check(again.ok && again.v.replayed === true && again.v.id === q[0]?.id, 'إعادة المفتاح نفسه لا تكرر');
  await reload(page, '#snapshots');
  check(/طُلبت دون اتصال/.test(await page.locator('#app-root').innerText()), 'المكتبة تعرض «طُلبت دون اتصال»');
}

async function e_export(page, snapId) {
  console.log(`${TAG} (e) التصدير بالختم`);
  const hash = (await store(page)).snaps.find(x => x.id === snapId)?.content_hash;
  await gotoHash(page, `#compare?cmp=${encodeURIComponent(snapId + '..live')}`);
  await page.waitForSelector('[data-cmp-stamp]', { timeout: 8000 }).catch(() => {});
  const st = await page.locator('[data-cmp-stamp]').innerText().catch(() => '');
  check(st.includes(hash) && /هـ/.test(st) && /بلا بصمة/.test(st), 'الختم: البصمة والتاريخان، والحالي بلا بصمة', short(st, 300));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.locator('[data-cmp-export="csv"]').click()]);
  const csv = await new Promise((res, rej) => dl.createReadStream().then(s => { let b = ''; s.on('data', c => { b += c; }); s.on('end', () => res(b)); s.on('error', rej); }, rej));
  check(/^compare-[0-9a-f]{8}-live-\d{4}-\d{2}-\d{2}\.csv$/.test(dl.suggestedFilename()), 'اسم الملف', dl.suggestedFilename());
  check(csv.charCodeAt(0) === 0xFEFF && csv.split(hash).length - 1 === 2, 'CSV: BOM والبصمة في الرأس والذيل');
  check(/هـ/.test(csv) && /مضاف/.test(csv) && /مشروع جديد/.test(csv), 'CSV: التاريخان والفروق');
  check(!/987654/.test(csv), 'CSV بلا مبالغ');
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await page.locator('[data-cmp-export="print"]').click();
  check(await page.evaluate(() => window.__printed) === 1, 'الطباعة (PDF) تُستدعى');
  check((await page.locator('[data-cmp-stamp]').innerText()).includes(hash), 'والختم في الصفحة المطبوعة');
}

async function f_narrow(page, snapId) {
  console.log(`${TAG} (f) 390px`);
  await reload(page, '#snapshots');
  let over = await overflow(page);
  check(over <= 1, 'لا تمرير أفقي في المكتبة', `+${over}px`);
  if (snapId) {
    await gotoHash(page, `#compare?cmp=${encodeURIComponent(snapId + '..live')}`);
    await page.waitForSelector('[data-cmp-stamp]', { timeout: 8000 }).catch(() => {});
    over = await overflow(page);
    check(over <= 1, 'لا تمرير أفقي في المقارنة مع الختم', `+${over}px`);
  }
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', acceptDownloads: true });
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    page.on('request', r => { if (!/^(data:|blob:)|^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(r.url()) && !r.url().startsWith(base)) foreign.push(r.url()); });
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|ERR_INTERNET_DISCONNECTED|net::|Failed to fetch/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#board`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    await page.waitForFunction(() => !!window.__mw?.store?.full, null, { timeout: 15000 });
    let snapId = null;
    try {
      snapId = await a_migrate(page);
      if (vp.width === 390) await f_narrow(page, snapId);
      else {
        await b_wrapper(page, snapId);
        const at = await c_offlineCapture(page, ctx);
        await d_offlineSensitive(page);
        await c2_replay(page, ctx, at);
        await e_export(page, snapId);
      }
    } catch (e) { fail(`استثناء: ${short(e.message, 300)}`); }
    check(!foreign.length, 'لا طلب خارج التطبيق (لا اتصال بـ«رؤية»)', short(foreign.join(' '), 300));
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الانتقال والتصدير (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الانتقال والتصدير سليم.');
