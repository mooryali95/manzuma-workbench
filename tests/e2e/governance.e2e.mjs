/**
 * tests/e2e/governance.e2e.mjs
 * فحص طرفي لسير الحوكمة في الوضع المحلي:
 *  (a) #admin?tab=audit: «السجل» يظهر للمالك، الفلترة بالفعل تضيّق الجدول، وزر التصدير (CSV) ينزّل ملفاً بترويسة.
 *  (b) #admin?tab=governance: جدول الأعمال يسرد القرار المنتظر للمجلس المختار ويخفي غيره، والتكليف المفتوح.
 *  (c) #admin?tab=data: «سلامة سجل القرارات» يظهر الخلل المزروع (تصحيح يتيم).
 *  (d) إشعار الإبطال: قرار أُبطل بعد آخر اطلاع يظهر في إشعار عند الإقلاع.
 *  (e) 390×844 بلا تمرير أفقي في «السجل»، ولا أخطاء JavaScript.
 *   node tests/e2e/governance.e2e.mjs   (يحتاج playwright)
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

const NOW = new Date().toISOString();
const FIXTURE = {
  councils: [
    { id: 'council_manzuma', name_ar: 'المجلس التنفيذي', is_active: true, status: 'active', sort_order: 10 },
    { id: 'council_b', name_ar: 'مجلس ب', is_active: true, status: 'active', sort_order: 20 }],
  portfolios: [
    { id: 'pf_a', key: 'a', name_ar: 'محفظة أ', council_id: 'council_manzuma', sort_order: 10 },
    { id: 'pf_b', key: 'b', name_ar: 'محفظة ب', council_id: 'council_b', sort_order: 10 }],
  concepts: [
    { id: 'k_a', name: 'خط أ', entity_type: 'مفهوم', portfolio_id: 'pf_a', council_id: 'council_manzuma', is_active: true },
    { id: 'k_b', name: 'خط ب', entity_type: 'مفهوم', portfolio_id: 'pf_b', council_id: 'council_b', is_active: true }],
  products: [], initiatives: [],
  projects: [
    { id: 'w_a', name: 'مشروع ينتظر قراراً', entity_type: 'مشروع', parent_id: 'k_a', is_active: true, status: 'active', orbit_decision: 'هل نعتمد الميزانية؟' },
    { id: 'w_b', name: 'مشروع مجلس ب', entity_type: 'مشروع', parent_id: 'k_b', is_active: true, status: 'active', orbit_decision: 'هل نؤجل؟' }],
  decisions: [
    { id: 'd1', item_id: 'w_a', council_id: 'council_manzuma', outcome: 'اعتماد المرحلة', action: 'إعداد العرض', action_owner: 'سارة', action_due: '2099-01-01', decided_at: '2026-01-01T00:00:00Z' },
    { id: 'd2', item_id: 'w_a', council_id: 'council_manzuma', outcome: 'قرار مُبطل', voided_at: NOW, void_reason: 'خطأ في الإدخال', voided_by: 'other@x', decided_at: '2026-01-02T00:00:00Z' },
    { id: 'd3', item_id: 'w_a', council_id: 'council_manzuma', outcome: 'تصحيح يتيم', supersedes_id: 'gone', decided_at: '2026-01-03T00:00:00Z' }],
  audit_log: [
    { id: 1, actor: 'owner@x', action: 'create', entity: 'items', entity_id: 'w_a', summary_ar: 'إضافة مشروع', created_at: '2026-11-01T08:00:00Z' },
    { id: 2, actor: 'owner@x', action: 'delete', entity: 'items', entity_id: 'w_z', summary_ar: 'حذف مشروع قديم', created_at: '2026-11-02T08:00:00Z' }]
};

const failures = [];
const check = (ok, msg, info = '') => { console.log(`${ok ? '✓' : '✗'} ${msg}${ok || !info ? '' : ' — ' + info}`); if (!ok) failures.push(msg); };
const gotoHash = async (page, h) => { await page.evaluate((x) => { location.hash = x; }, h); await page.waitForTimeout(500); };

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript((f) => {
    if (!sessionStorage.getItem('e2e_seeded')) {
      localStorage.clear();
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
      localStorage.setItem('manzuma.decisionNoticesSeen', '2026-06-01T00:00:00Z');
      sessionStorage.setItem('e2e_seeded', '1');
    }
  }, FIXTURE);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
  await page.goto(`${base}/index.html#admin?tab=audit`);
  await page.waitForSelector('#app-root > *', { timeout: 15000 });

  /* (d) */
  const toastTxt = await page.waitForFunction(() => /أُبطل القرار/.test(document.body.innerText), null, { timeout: 5000 }).then(() => true, () => false);
  check(toastTxt, 'إشعار «أُبطل القرار» عند الإقلاع');

  /* (a) */
  await page.waitForSelector('.gv-table, .gv-empty', { timeout: 5000 });
  check(await page.locator('.adm-tabs [data-tab="audit"]').count() === 1, 'تبويب «السجل» ظاهر للمالك');
  const allRows = await page.locator('.gv-table tbody tr').count();
  check(allRows >= 2, 'السجل يسرد الصفوف', String(allRows));
  await page.selectOption('.gv-filters select[name="action"]', 'DELETE');
  await page.waitForTimeout(300);
  const delRows = await page.locator('.gv-table tbody tr').count();
  check(delRows === 1, 'فلترة «حذف» تضيّق الجدول', String(delRows));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('[data-gv="csv"]')]);
  const csv = await readFile(await dl.path(), 'utf8');
  check(/^﻿?at,actor,table/.test(csv) && /حذف مشروع قديم/.test(csv), 'تصدير CSV بترويسة وصف', csv.slice(0, 80));
  await page.click('[data-gv="reset"]');

  /* (b) */
  await gotoHash(page, '#admin?tab=governance');
  await page.waitForSelector('.gv-agenda', { timeout: 5000 });
  await page.selectOption('.gv-council', 'council_manzuma');
  await page.waitForTimeout(200);
  const ag = await page.locator('.gv-agenda').innerText();
  check(/هل نعتمد الميزانية/.test(ag) && !/هل نؤجل/.test(ag), 'جدول الأعمال محصور بالمجلس', ag.slice(0, 120));
  check(/إعداد العرض/.test(ag), 'التكليف المفتوح في جدول الأعمال');

  /* (c) */
  await gotoHash(page, '#admin?tab=data');
  const di = await page.waitForSelector('[data-dh="decisions-integrity"]', { timeout: 5000 }).then(e => e.innerText(), () => '');
  check(/تصحيح يتيم/.test(di), 'صحة البيانات: سلامة سجل القرارات', di);

  /* (e) */
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoHash(page, '#admin?tab=audit');
  await page.waitForSelector('.gv-filters', { timeout: 5000 });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(over <= 1, '390px بلا تمرير أفقي في «السجل»', String(over));
  check(!errs.length, 'لا أخطاء JavaScript', errs.join(' | ').slice(0, 400));
  await ctx.close();
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الحوكمة (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الحوكمة سليم.');
