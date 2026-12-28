/**
 * people.data.mjs — بيانات خيالية وأدوات مشتركة لفحصي «ملف المورد» (person.e2e.mjs) و«متابعة المجلس» (council-follow.e2e.mjs).
 * المستخدم المحلي يُبدَّل بـ mw-local-access، وقواعد المشاركة يطبّقها js/data/local-sharing.js (مرآة v6_115).
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { createRequire } from 'node:module';

const ROOT = normalize(join(import.meta.dirname, '..', '..'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
export async function serve() {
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
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

export const day = (d) => new Date(Date.now() + 3 * 3600e3 + d * 864e5).toISOString().slice(0, 10);
const NOW = new Date().toISOString(), ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
const work = (id, name, type, x = {}) => ({ id, name, entity_type: type, parent_id: 'k1', is_active: true, status: 'active', updated_at: NOW, ...x });
const task = (id, title, x = {}) => ({ id, title, done: false, is_new: false, source: 'manual', confidence: 'confirmed', created_at: ago(9), updated_at: ago(9), owner_id: 'local', link_level: null, link_id: null, ...x });
const seat = (id, council_id, seat_no, title, individual_id, status) => ({ id, council_id, seat_no, title, individual_id, status, created_at: ago(30) });

export const FIXTURE = {
  orgs: [{ id: 'o1', name_ar: 'منظومة', kind: 'platform', sort_order: 10 }, { id: 'o2', name_ar: 'مكتب المشاريع', kind: 'office', sort_order: 20 }],
  councils: [
    { id: 'c1', name_ar: 'المجلس التنفيذي', org_id: 'o1', is_active: true, status: 'active', sort_order: 1, members_see_tasks: false },
    { id: 'c2', name_ar: 'المجلس التأسيسي', org_id: 'o1', is_active: true, status: 'active', sort_order: 2, members_see_tasks: false },
    { id: 'c3', name_ar: 'مجلس التشغيل', org_id: 'o2', is_active: true, status: 'active', sort_order: 3, members_see_tasks: false }],
  portfolios: [{ id: 'pf1', key: 'found', name_ar: 'محفظة التأسيس', council_id: 'c1', sort_order: 1 }, { id: 'pf3', key: 'ops', name_ar: 'محفظة التشغيل', council_id: 'c3', sort_order: 2 }],
  concepts: [{ id: 'k1', name: 'خط القيادات', entity_type: 'مفهوم', portfolio_id: 'pf1', council_id: 'c1', is_active: true, updated_at: NOW },
    { id: 'k3', name: 'خط الخدمات', entity_type: 'مفهوم', portfolio_id: 'pf3', council_id: 'c3', is_active: true, updated_at: NOW }],
  products: [work('pr1', 'تأهيل القيادات الناشئة', 'منتج', { responsible_id: 'ind1', orbit_owner: 'نورة القحطاني', owner: 'نورة القحطاني', team_ids: ['ind2'], follow_council_id: 'c1' }),
    work('pr2', 'منصة التعلم', 'منتج', { orbit_owner: 'خالد', owner: 'هند' }), work('pr3', 'مركز الخدمة', 'منتج', { parent_id: 'k3' })],
  initiatives: [work('in1', 'شراكات الجامعات', 'مبادرة', { responsible_id: 'ind1', orbit_owner: 'نورة القحطاني', owner: 'نورة القحطاني' })],
  projects: [work('pj1', 'تنفيذ الدفعة الأولى', 'مشروع', {})],
  project_phases: [{ id: 'ph1', item_id: 'pr1', name_ar: 'التصميم', start_date: day(-20), end_date: day(20), status: 'in_progress', sort_order: 1 }],
  entities: [{ id: 'ent1', name_ar: 'شركة أفق الاستشارية', affiliation: 'external', roles: [] }],
  individuals: [
    { id: 'ind1', name_ar: 'د. نورة القحطاني', job_title: 'مستشارة حوكمة', sector: 'الحوكمة', entity_id: 'ent1', affiliation: 'external', notes: 'تفضّل اجتماعات الصباح' },
    { id: 'ind2', name_ar: 'سالم الأحمد', sector: 'التعليم', affiliation: 'internal' }, { id: 'ind3', name_ar: 'فيصل الدوسري' }],
  person_accounts: [{ individual_id: 'ind1', user_id: 'u1' }, { individual_id: 'ind2', user_id: 'u2' }],
  person_contacts: { ind1: { phone: '+966 50 000 0000', email: 'noura@example.test' } },
  users: [{ user_id: 'local', email: 'owner@example.test', role: 'owner' }, { user_id: 'u1', email: 'noura@example.test', role: 'viewer' }, { user_id: 'u2', email: 'salem@example.test', role: 'editor' },
    { user_id: 'u3', email: 'faisal@example.test', role: 'viewer' }, { user_id: 'u4', email: 'new@example.test', role: 'pending' }],
  council_seats: [seat('s1', 'c1', 3, 'أمين السر', 'ind1', 'confirmed'), seat('s2', 'c2', 1, '', 'ind1', 'confirmed'), seat('s3', 'c3', 2, 'عضو', 'ind1', 'proposed'), seat('s4', 'c1', 4, '', 'ind2', 'confirmed')],
  resource_orgs: [{ id: 'ro:o1:ind1', org_id: 'o1', individual_id: 'ind1', affiliation: 'internal', seat_prev: 'none', created_at: ago(30) }, { id: 'ro:o2:ind1', org_id: 'o2', individual_id: 'ind1', affiliation: 'external', created_at: ago(40) },
    { id: 'ro:o1:ind2', org_id: 'o1', individual_id: 'ind2', affiliation: 'internal', created_at: ago(40) }],
  affiliation_log: [{ id: 1, subject_kind: 'individual', subject_id: 'ind1', from_aff: null, to_aff: 'external', reason: 'تعاقد استشاري', created_at: ago(90) },
    { id: 2, subject_kind: 'individual', subject_id: 'ind1', from_aff: null, to_aff: 'internal', org_id: 'o1', reason: '', created_at: ago(30) }],
  tasks: [
    task('t1', 'إعداد دليل الحوكمة', { link_level: 'item', link_id: 'pr1', assignee: 'د. نورة القحطاني', assignee_individual_id: 'ind1', share_person_id: 'ind1', due_date: day(-6), follow_work: true, follow_council_id: 'c1' }),
    task('t2', 'مراجعة اللائحة المالية', { link_level: 'council', link_id: 'c1', assignee: 'د. نورة القحطاني', assignee_individual_id: 'ind1', share_person_id: 'ind1', due_date: day(-2), follow_council_id: 'c1' }),
    task('t3', 'اختيار الجامعات الشريكة', { link_level: 'item', link_id: 'in1', assignee: 'د. نورة القحطاني', assignee_individual_id: 'ind1', share_person_id: 'ind1', due_date: day(5) }),
    task('t4', 'كتابة خطة التدريب', { link_level: 'item', link_id: 'pr1', assignee: 'د. نورة القحطاني', assignee_individual_id: 'ind1', due_date: day(12) }),
    task('t5', 'اتصال تمهيدي', { assignee: 'د. نورة القحطاني', assignee_individual_id: 'ind1' }),
    task('t6', 'إرسال الدعوات', { link_level: 'item', link_id: 'pr1', assignee: 'د. نورة القحطاني', assignee_individual_id: 'ind1', done: true, done_at: ago(3) }),
    task('t7', 'اعتماد معايير القبول', { link_level: 'item', link_id: 'pr1', owner_id: 'u2', assignee: 'سالم الأحمد', assignee_individual_id: 'ind2', due_date: day(-1), follow_work: true, follow_council_id: 'c1' }),
    task('t8', 'ملاحظة خاصة بسالم', { link_level: 'item', link_id: 'pr1', owner_id: 'u2', due_date: day(3) }),
    task('t9', 'تجهيز قاعة الاجتماع', { link_level: 'council', link_id: 'c1', due_date: day(4) })],
  decisions: [], formations: [], formation_members: [], formation_entities: [], council_reqs: [], council_terms: [], workshops: [], risks: []
};
/* حسابات الفحص: المالك، ومحرر المجلس التنفيذي، وعضو يقرأه، والمسؤولة عن المهام (بلا تحرير) */
export const ACCOUNTS = {
  owner: null,
  editor: { user_id: 'u2', role: 'editor', rows: [{ council_id: 'c1', role: 'editor' }] },
  viewer: { user_id: 'u3', role: 'viewer', rows: [{ council_id: 'c1', role: 'viewer' }] },
  noura: { user_id: 'u1', role: 'viewer', rows: [{ council_id: 'c1', role: 'viewer' }] }
};

export function kit(base, failures) {
  const state = { tag: '' };
  const fail = (msg) => { failures.push(`${state.tag} ${msg}`); console.log(`  ✗ ${msg}`); };
  const check = (cond, msg, detail = '') => { cond ? console.log(`  ✓ ${msg}`) : fail(msg + (detail !== '' ? ` — ${detail}` : '')); return !!cond; };
  const T = (page, sel) => page.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/\s+/g, ' ').trim(), sel);
  const over = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const LS = (page, tb) => page.evaluate(t => JSON.parse(localStorage.getItem('manzuma_wb_v4'))[t] || [], tb);
  const until = (page, fn, arg, ms = 5000) => page.waitForFunction(fn, arg, { timeout: ms, polling: 60 }).then(() => true, () => false);
  const toast = (page, text) => until(page, t => [...document.querySelectorAll('.toast')].some(x => x.innerText.replace(/\s+/g, ' ').includes(t)), text);
  const undo = async (page) => { await page.locator('.toast button').filter({ hasText: 'تراجع' }).last().click(); await page.waitForTimeout(450); };
  const go = async (page, h) => { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(450); };
  async function open(browser, { w = 1280, h = 900, mode = 'ops', as = 'owner', seed = {}, hash = '#resources?rt=ind&rid=ind1', sharing = true, wait = '#app-root > *', scale = 1 } = {}) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', timezoneId: 'Asia/Riyadh', deviceScaleFactor: scale });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(([f, m, acc, on]) => {
      if (sessionStorage.getItem('seeded')) return;
      localStorage.clear();
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', m);
      if (acc) localStorage.setItem('mw-local-access', JSON.stringify(acc));
      if (!on) localStorage.setItem('mw-local-sharing', '0');
      sessionStorage.setItem('seeded', '1');
    }, [{ ...FIXTURE, ...seed }, mode, ACCOUNTS[as], sharing]);
    const page = await ctx.newPage();
    page.on('pageerror', e => fail('خطأ JavaScript: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) fail('console: ' + m.text().slice(0, 200)); });
    await page.goto(`${base}/index.html${hash}`);
    await page.waitForSelector(wait, { timeout: 15000 });
    await page.waitForTimeout(300);
    /* الوضع المحلي بلا مصادقة يعدّ كل حساب محرراً؛ والمنشور يمنع «المشاهد» من الكتابة (auth.canWrite). هذا مثله */
    if (ACCOUNTS[as]?.role === 'viewer') {
      await page.evaluate(() => { const { store, router } = window.__manzuma; Object.defineProperty(store, 'canWrite', { get: () => false }); router.refresh(); });
      await page.waitForTimeout(350);
    }
    return { ctx, page };
  }
  const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js', { paths: [ROOT, process.cwd()] });
  async function axe(page, sel, name) {
    await page.addScriptTag({ path: AXE });
    const bad = await page.evaluate(async (s) => (await window.axe.run(document.querySelector(s) || document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations
      .map(v => `${v.id}: ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' | ')}`), sel);
    check(!bad.length, `${name}: لا مخالفات إتاحة`, bad.join(' ؛ '));
  }
  /* أهداف اللمس: كل زر ورابط وخانة ظاهرة داخل sel بارتفاع 44 أو أكثر (بمساحة الصف أو العنوان) */
  const small = (page, sel) => page.evaluate(s => [...document.querySelectorAll(`${s} :is(button,select,a[href],input:not([type=hidden]))`)].filter(e => e.offsetParent && !e.closest('.rs-crumbs,.wp-name,.rs-dup,dd,.it-sub,.rs-ul')).map(e => {
    const r = (e.matches('input[type=checkbox]') && e.closest('label') || e).getBoundingClientRect(), hit = Math.max(r.height, parseFloat(getComputedStyle(e, '::after').height) || 0);   /* الخانة الدائرية مساحتها من ::after */
    return hit < 43.5 ? `${e.tagName}.${e.className} «${(e.innerText || '').trim().slice(0, 20)}» ${Math.round(r.height)}` : ''; }).filter(Boolean), sel);
  return { state, fail, check, T, over, LS, until, toast, undo, go, open, axe, small };
}
