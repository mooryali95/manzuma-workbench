/**
 * tests/e2e/unify.data.mjs · بيانات «وحّد» وأدوات فحصي work-merge وcard-head (الوضع المحلي، أسماء مخترعة). لا وقت ثابت: كل انتظار لشرطه.
 * عمل قديم مختلف القيم (o1)، وقديم لا فرق فيه وله براند (o2)، وقديم لا يشبه شيئاً (o3)، وأعمال الخطة b05 وb03 وb04 وm04.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';

const ROOT = normalize(join(import.meta.dirname, '..', '..'));
export const SHOTS = process.env.SHOTS || '';
const AXE = await readFile(join(ROOT, 'node_modules/axe-core/axe.min.js'), 'utf8');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname), p = normalize(join(ROOT, path.endsWith('/') ? path + 'index.html' : path));
  if (p !== ROOT && !p.startsWith(ROOT + sep)) { res.writeHead(403).end(); return; }
  try {
    let body = await readFile(p); if (path === '/config.js') body = String(body).replace(/BACKEND\s*=\s*'supabase'/, "BACKEND = 'local'");
    res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
export const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});

export const C = 'council_m', C2 = 'council_o', F = 'pf_foundation', V = 'pf_vision', X = 'pf_other', AT = '2026-12-29T00:00:00Z';
const COUNCIL = { [F]: C, [V]: C, [X]: C2 };
const it = (id, name, entity_type, pf, x = {}) => ({ id, name, entity_type, parent_id: 'cn_' + pf, is_active: true, status: 'active', created_at: AT, updated_at: AT, ...x });
const B = (c) => 'p27:brand:' + c, CARD = { plan_state: 'proposed', import_batch: 'p27-cards-1' };
const plan = (c, name, pf, x = {}) => it('p27:' + c, name, 'مشروع', pf, { ...CARD, card_type: 'brand', brand_id: B(c), ...x });
const ph = (item, n, x = {}) => Array.from({ length: n }, (_, i) => ({ id: `ph_${item}_${i}`, item_id: item, name_ar: ['تجهيز', 'تأسيس', 'بناء', 'تشغيل'][i], start_date: `2027-0${1 + i * 2}-01`, end_date: `2027-0${2 + i * 2}-28`, status: 'not_started', progress: 0, sort_order: i, created_at: AT, updated_at: AT, ...x }));
const LONG = 'وصف قديم طويل يشرح المبادرة وأهدافها ومن تخدمه. '.repeat(9).trim();
export const world = () => ({
  orgs: [{ id: 'org_m', name_ar: 'كيان المثال', sort_order: 10, is_active: true, status: 'active' }, { id: 'org_o', name_ar: 'كيان آخر', sort_order: 20, is_active: true, status: 'active' }],
  councils: [{ id: C, org_id: 'org_m', kind: 'exec', name_ar: 'المجلس التنفيذي', icon: '', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' }, { id: C2, org_id: 'org_o', kind: 'founding', name_ar: 'المجلس التأسيسي', icon: '', color: '#085041', sort_order: 20, is_active: true, status: 'active' }],
  portfolios: [[F, 'foundation', 'محفظة التأسيس', '#C6A755', 10], [V, 'zero_one', 'محفظة الرؤية', '#7A3E40', 30], [X, 'other', 'محفظة أخرى', '#3C3489', 10]].map(([id, key, name_ar, color, sort_order]) => ({ id, key, name_ar, color, bg_color: '#F4EDDD', sort_order, council_id: COUNCIL[id], status: 'active' })),
  concepts: Object.entries(COUNCIL).map(([pf, c]) => ({ id: 'cn_' + pf, name: 'عام', entity_type: 'مفهوم', is_default_line: true, portfolio_id: pf, council_id: c, is_active: true, sort_order: 9999 })),
  brands: [['b05', 'واحة الباحث', F], ['b03', 'حيوية', F], ['b04', 'إدارة المعرفة للقادة', F]].map(([c, name, pf], i) => ({ id: B(c), name, org_id: 'org_m', portfolio_id: pf, is_active: true, sort_order: i, created_at: AT }))
    .concat({ id: 'br_old', name: 'حيوية القديم', org_id: 'org_m', portfolio_id: F, is_active: true, sort_order: 9, created_at: '2026-01-01T00:00:00Z' }),
  products: [it('o1', 'واحة الباحث (قائم)', 'منتج', V, { description: LONG, orbit_owner: 'الاسم الثاني', sort_order: 1 }), it('o2', 'حيوية', 'منتج', F, { brand_id: 'br_old', sort_order: 2, created_at: '2026-01-01T00:00:00Z' }), it('o3', 'تجربة ميدانية', 'منتج', F, { sort_order: 3 }), it('o4', 'عمل لا علاقة له', 'منتج', F, { sort_order: 4 })],
  initiatives: [it('p27:m04', 'مسار الداخل', 'مبادرة', F, { ...CARD, card_type: 'initiative', sort_order: 200 })],
  projects: [plan('b05', 'واحة الباحث', F, { description: 'وصف الخطة القصير.', orbit_owner: 'الاسم الأول', sort_order: 101 }), plan('b03', 'حيوية', F, { sort_order: 102 }), plan('b04', 'إدارة المعرفة للقادة', F, { sort_order: 103 }),
    it('kid1', 'عمل تحت القديم', 'مشروع', V, { parent_item_id: 'o1', sort_order: 300 })],
  project_phases: [...['b05', 'b03', 'b04'].flatMap(c => ph('p27:' + c, 4, { plan_state: 'proposed' })), ...ph('p27:m04', 2, { plan_state: 'proposed' }), ...ph('o1', 2)],
  tasks: Array.from({ length: 12 }, (_, i) => ({ id: 't' + i, title: `مهمة ${i + 1}`, link_level: 'item', link_id: 'o1', done: false, created_at: AT, updated_at: AT })),
  decisions: [1, 2, 3].map(i => ({ id: 'd' + i, item_id: 'o1', decision_text: `قرار ${i}`, status: 'pending', created_at: AT, updated_at: AT })),
  risks: [1, 2].map(i => ({ id: 'rk' + i, item_id: 'o1', title: `خطر ${i}`, probability: 2, impact: 2, status: 'open', created_at: AT, updated_at: AT })),
  individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [], brand_stages: [], brand_orgs: [], council_seats: [], card_people: [], card_reqs: [], card_entries: [], card_updates: [], card_links: [], item_links: []
});
export const EDITOR = { role: 'editor', rows: [{ council_id: C, role: 'editor' }], all_councils: false }, VIEWER = { role: 'viewer', rows: [{ council_id: C, role: 'viewer' }], all_councils: false }, AWAY = { role: 'editor', rows: [{ council_id: C2, role: 'editor' }], all_councils: false };
export const DECK = '#roadmap?pv=year&f_o=org_m&year=2027';

/* ─── النتائج ─── */
const failures = [], errors = []; let TAG = '', n = 0;
/* حالة وحدها: توقفها لا يمنع ما بعدها */
export const one = async (fn) => { try { await fn(); } catch (e) { check(false, 'توقفت الحالة', String(e.message).split('\n')[0]); } };
export const check = (ok, msg, detail = '') => { n++; if (ok) console.log(`  ✓ ${msg}`); else { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}${detail ? ' — ' + detail : ''}`); } return !!ok; };
export async function run(steps) {
  const only = process.argv[2] || '';
  for (const [k, f] of Object.entries(steps)) { if (only && k !== only) continue; TAG = `(${k})`; console.log(TAG); try { await f(); } catch (e) { check(false, 'توقفت الخطوة', String(e.message || e).split('\n').slice(0, 4).join(' / ')); } for (const c of browser.contexts()) await c.close(); }
  TAG = ''; check(!errors.length, 'بلا أخطاء JavaScript', errors.slice(0, 4).join(' | '));
  await browser.close(); server.close();
  console.log(failures.length ? `\n✗ ${failures.length} من ${n}:\n - ${failures.join('\n - ')}` : `\n✓ ${n} فحصاً`); process.exit(failures.length ? 1 : 0);
}

/* ─── الفتح والأدوات ─── */
export const J = JSON.stringify;
export const text = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
export async function until(fn, ok = Boolean, ms = 8000) { const t = Date.now(); let v; for (;;) { try { v = await fn(); } catch (e) { v = undefined; if (Date.now() - t > ms) throw e; } if (ok(v)) return v; if (Date.now() - t > ms) return v; await new Promise(r => setTimeout(r, 60)); } }
export const state = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
export const workOf = async (page, id) => { const s = await state(page); return [...s.products, ...s.initiatives, ...s.projects].find(x => x.id === id); };
export async function open({ phone = false, w = phone ? 390 : 1280, h = phone ? 844 : 900, mode = 'ops', access = null, flags = {}, data = world(), hash = DECK, now = null, ready = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', hasTouch: phone, isMobile: phone, locale: 'ar-SA', timezoneId: 'Asia/Riyadh' });
  if (now) await ctx.clock.setFixedTime(new Date(now));
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(([d, a, f, mode]) => {
    if (localStorage.getItem('e2e_seeded')) return; localStorage.setItem('e2e_seeded', '1'); localStorage.setItem('manzuma_wb_v4', d); localStorage.setItem('mi_welcome_done', '1');
    if (a) localStorage.setItem('mw-local-access', a); if (mode) localStorage.setItem('wb_nav_mode', mode); for (const [k, v] of Object.entries(f)) localStorage.setItem(k, v);
  }, [typeof data === 'string' ? data : J(data), access && J(access), flags, mode]);
  const page = await tab(ctx, hash, ready), press = (s) => { const l = typeof s === 'string' ? page.locator(s).first() : s; return phone ? l.tap() : l.click(); };
  return { page, ctx, press, phone };
}
export async function tab(ctx, hash, ready = null) {
  const page = await ctx.newPage(); page.setDefaultTimeout(9000);
  page.on('pageerror', e => errors.push(`${TAG} ${e.message}`)); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::/.test(m.text())) errors.push(`${TAG} ${m.text()}`); });
  await page.goto(`${base}/index.html${hash}`); await page.waitForFunction(() => window.__manzuma?.store?.full, null, { timeout: 15000 }); await page.waitForSelector(ready || '#main h1, main h1, [data-pd-col]', { state: 'attached', timeout: 15000 }); return page;
}
export const go = async (page, hash, sel) => { await page.evaluate(x => { location.hash = x; }, hash); await page.waitForSelector(sel, { state: 'attached' }); };
export const undoToast = async (page) => { const b = page.locator('.toast-undo .tu-btn:not([data-tu-close])').last(); await b.click(); };
export async function shot(page, name) { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await page.evaluate(() => Promise.all([document.fonts.ready, ...document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))])); await page.screenshot({ path: join(SHOTS, name + '.png') }); }
export const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
/* axe، والأهداف 44، والحقول 16، والنص 13 فأكثر، ولا فيض، والزر الأخير فوق الشريط السفلي */
export async function sane(page, sel, label, phone) {
  await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))));
  if (!await page.evaluate(() => !!window.axe)) await page.evaluate(AXE);
  const v = await page.evaluate(async (s) => (await window.axe.run(s, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(x => x.id + ' ' + x.nodes.slice(0, 2).map(y => y.target.join(' ')).join(' ; ')), sel);
  check(!v.length, `axe: ${label}`, v.join(' | '));
  const bad = await page.evaluate(([s, phone]) => {
    const out = [], root = document.querySelector(s), W = innerWidth; if (document.documentElement.scrollWidth > W) out.push('فيض الصفحة');
    for (const e of root.querySelectorAll('*')) {
      const r = e.getBoundingClientRect(); if (!r.width || !r.height || e.closest('svg')) continue;
      if (r.left < -1 || r.right > W + 1) out.push('خارج الشاشة ' + e.className);
      if ([...e.childNodes].some(x => x.nodeType === 3 && x.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13) out.push('نص صغير ' + e.textContent.slice(0, 24));
      if (e.matches('input:not([type=radio]):not([type=checkbox]), select, textarea') && (parseFloat(getComputedStyle(e).fontSize) < 16 || r.height < 43.5)) out.push('حقل صغير ' + e.id);
      if (phone && e.matches('button, a[href], summary, label:has(input[type=radio]), label:has(input[type=checkbox])') && (r.height < 43.5 || r.width < 43.5)) out.push(`هدف ${Math.round(r.width)}×${Math.round(r.height)} ${e.textContent.trim().slice(0, 24) || e.getAttribute('aria-label')}`);
    }
    const last = [...root.querySelectorAll('.modal-foot button')].at(-1); if (last) { const r = last.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!last.contains(at)) out.push('الزر الأخير مغطى'); }
    return [...new Set(out)];
  }, [sel, phone]);
  check(!bad.length, `المقاسات: ${label}`, bad.slice(0, 6).join(' | '));
}
