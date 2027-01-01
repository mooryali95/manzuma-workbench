/**
 * tests/fixtures/card-page.mjs · تشغيل صفحة /card في المتصفح بخادم مصغّر (card-world.mjs) وبسياسة CSP الحقيقية. لفحصي card-link وcard-drafts.
 * أسماء مخترعة. CARD_FONTS=<مجلد فيه font.css> للصور وحدها، وPW_CHROMIUM لمتصفح محلي.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
import { cardServer } from './card-world.mjs';

const ROOT = normalize(join(import.meta.dirname, '..', '..')), FONTS = process.env.CARD_FONTS || '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf' };
export const TODAY = '2027-01-05', TOKEN = 'demo-token-SECRET-123', NAME = 'سالم التجريبي';

const P = (id, kind, title, x = {}) => ({ id, kind, title, gate: 'g2', entries: [], ...x });
const G = (k) => [{ id: k + 'g1', name: 'تسمية الأعضاء', start: '2027-01-01', end: '2027-01-31', status: 'in_progress', reported_on: null }, { id: k + 'g2', name: 'انعقاد المجلس', start: '2027-02-01', end: '2027-02-28', status: 'not_started', reported_on: null }, { id: k + 'g3', name: 'خطة التشغيل', start: '2027-04-01', end: '2027-04-30', status: 'not_started', reported_on: null }];
/* بطاقة مجلس كورقة المالك؛ k بادئة معرّفاتها */
export const council = (k, name, x = {}) => ({ id: k, name, type: 'brand', role: 'main', portfolio: 'محفظة التأسيس', owner: 'مالك تجريبي', head: { who: 'م. سالم', partner: 'جهة شريكة', return_on: '2027-01-20', ...x.head }, gates: G(k), carries: [], updates: [], ...x.card,
  reqs: [P(k + 'd', 'dates', 'موعد المجلس', { offer: '2027-02-04' }), P(k + 'p', 'place', 'الوقت والمكان'), P(k + 'm', 'members', 'أعضاء المجلس التأسيسي', { needed: 6, gate: 'g1' }), P(k + 'o', 'docs', 'الوثائق'), P(k + 'z', 'text', 'خطة التشغيل', { gate: 'g3' }), ...(x.reqs || [])].map(r => ({ ...r, gate: k + r.gate, ...x[r.id.slice(k.length)] })) });
export const project = (k, name, x = {}) => ({ id: k, name, type: 'project', role: 'main', portfolio: 'محفظة النمو', owner: 'مالك تجريبي', head: {}, gates: G(k), carries: [], updates: [], ...x.card, reqs: (x.reqs || [P(k + 't', 'text', 'رابط الخطة', { gate: 'g1' }), P(k + 'c', 'tick', 'توقيع الاتفاقية', { gate: 'g1' })]).map(r => ({ ...r, gate: r.gate && k + r.gate })) });
export const req = P;
const SEND = 'aaaaaaaa-0000-4000-8000-000000000001';
export const four = () => [council('a', 'براند الواحة', { m: { entries: [{ id: 'am1', state: 'returned', name: 'خالد', org: 'جهة أولى', stage: 'agreed', reason: 'اكتب الاسم كاملاً' }, { id: 'am2', state: 'confirmed', name: 'نورة المثال', org: 'جهة ثانية', stage: 'agreed' }] } }), council('b', 'براند النخلة', { head: { partner: null, return_on: '2027-01-13' } }), project('c', 'مشروع المنصة'),
  project('e', 'مبادرة القراءة', { card: { type: 'initiative', mine_at: '2027-01-04T08:00:00Z', updates: [{ at: '2027-01-04T08:00:00Z', mine: true, key: SEND, by: NAME, channel: 'link', nothing: false, no_blocker: true }] }, reqs: [P('et', 'text', 'رابط الخطة', { gate: 'g1', entries: [{ id: 'et1', state: 'recorded', text: 'https://example.org/plan', ok: true }] })] })];

export async function launch() {
  const CSP = (await readFile(join(ROOT, '_headers'), 'utf8')).match(/Content-Security-Policy: (.+)/)[1];
  const server = createServer(async (rq, rs) => {
    let path = decodeURIComponent(new URL(rq.url, 'http://x').pathname); if (path === '/card') path = '/card.html';
    const font = path.startsWith('/__f/') && FONTS, base = font ? normalize(FONTS) : ROOT, p = normalize(join(base, font ? path.slice(5) : path));
    if (!p.startsWith(base + sep)) { rs.writeHead(403).end(); return; }
    try { const b = await readFile(p); rs.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream', 'content-security-policy': CSP }).end(b); } catch { rs.writeHead(404).end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`, exe = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined), browser = await chromium.launch({ executablePath: exe });
  /* net: { lose ردّ يضيع بعد أن يُكتب, down لا يصل, slow ms, link رفض } */
  async function open(cards, { width = 390, height = 844, scale = 1, old = false, person = NAME, token = TOKEN, hash = true, before = null, world = null, ctx = null } = {}) {
    const srv = world || cardServer({ person, today: TODAY, cards, old, clock: () => Date.parse('2027-01-05T09:00:00Z') }), net = { calls: [], errors: [], bad: [] };
    const C = ctx || await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, isMobile: width < 600, hasTouch: width < 600, locale: 'ar', timezoneId: 'Asia/Riyadh' });
    if (!ctx) { await C.grantPermissions(['clipboard-read', 'clipboard-write'], { origin }); if (before) await C.addInitScript(before); }
    const pg = await C.newPage();
    pg.on('pageerror', e => net.errors.push(String(e))); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) net.errors.push(m.text()); });
    pg.on('request', q => { if (q.url().includes(token)) net.bad.push(q.url()); if (!q.url().startsWith(origin) && !q.url().includes('/functions/v1/card') && !q.url().startsWith('data:')) net.bad.push(q.url()); });
    await pg.route('**/functions/v1/card', async (rt) => {
      const q = rt.request(); if (q.method() === 'OPTIONS') return rt.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      const b = JSON.parse(q.postData()); net.calls.push(b); if (net.down) return rt.abort(); const hold = net.hold; if (b.action === 'send' && hold) await hold; if (net.slow) await new Promise(r => setTimeout(r, net.slow));
      const r = net.link ? { ok: false, code: 'link', error: net.link } : net.refuse && b.action === 'send' ? { ok: false, ...net.refuse } : b.wrong ? { ok: true } : b.action === 'open' ? srv.page() : srv.send(b);
      if (b.action === 'send' && net.lose) { net.lose = false; return rt.abort(); }
      return rt.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(r) }).catch(() => {});
    });
    await pg.goto(`${origin}/card${hash ? '#' + token : ''}`); if (FONTS) { await pg.addStyleTag({ url: '/__f/font.css' }); await pg.evaluate(() => document.fonts.ready); }
    await pg.waitForSelector('h1');
    return { pg, net, srv, ctx: C, sends: () => net.calls.filter(c => c.action === 'send' && !c.wrong) };
  }
  return { origin, browser, open, close: async () => { await browser.close(); server.close(); } };
}
