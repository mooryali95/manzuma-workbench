/**
 * tests/e2e/a11y.e2e.mjs
 * فحص الإتاحة (accessibility) وعرض 390px:
 *  (a) axe-core على كل صفحة تنقّل بعرضي 390 و1280، ويفشل على مخالفات WCAG A/AA
 *      (wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa). axe يُحقن من node_modules محلياً، ولا شبكة أثناء الفحص.
 *  (b) 390px: لا تمرير أفقي (scrollWidth <= innerWidth) بعد زيارة العمل والمفهوم والمحفظة والإدارة واليوم.
 *  (c) P1b: التباين فوق التدرجات والطبقات الشفافة (axe يتركها «غير محسومة»): نص ≥ 4.5 (والكبير 3) على أسوأ محطة في التدرج،
 *      ولا رابط بأزرق المتصفح، ولا شريحة شفافة في أشرطة الصحة، وحلقة التركيز ≥ 3 على ما حولها.
 *  (d) S4 جوال باللمس 390: لا هدف لمس دون 44×44 (إلا TAP_ALLOW بسبب كل بند)، ولا حقل نصه دون 16px (تكبير آيفون)،
 *      وآخر أزرار الدرج فوق الشريط السفلي، والرسالة فوقه لا على الترويسة.
 *  قائمة الاستثناءات ALLOW أدناه صغيرة وموثّقة بسبب كل بند.
 *   node tests/e2e/a11y.e2e.mjs      (يحتاج playwright و axe-core؛ PW_CHROMIUM لمسار متصفح محلي)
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

/* ─── البيانات: مجلسان، خط فيه ثلاثة تشكيلات، تشكيل بثلاثة أعضاء، وعملان للتحديد ─── */
const FIXTURE = {
  orgs: [{ id: 'org_a11y', name_ar: 'كيان الفحص', kind: 'company', sort_order: 1, is_active: true }],   /* V1: قائمة شريط المستوى */
  workshops: [{ id: 'ws_a11y', title: 'ورشة الإتاحة', held_on: '2026-12-09', org_id: null, status: 'draft', source: 'manual', summary: 'ملخص', body: 'نص',
    files: [], cards: [{ id: 'wc1', col: 'ideas', title: 'إطار', note: '', quote: 'اقتباس', state: 'proposed', result: null, sort: 0 },
      { id: 'wc2', col: 'tasks', title: 'مهمة', note: '', quote: '', owner: 'سارة', due: '2026-12-20', state: 'approved', result: { table: 'tasks', id: 't' }, sort: 0 },
      { id: 'wc3', col: 'people', title: 'خالد العتيبي', note: '', quote: 'تحدث خالد العتيبي', state: 'proposed', result: null, sort: 0, origin: 'ai', confidence: 0.7, ai_batch: 'aib_a11y', match: { id: 'x', kind: 'individual', label: 'خالد العتيبي', score: 1 } }] }],
  councils: [
    { id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' },
    { id: 'council_smoke', name_ar: 'مجلس الفحص', icon: '🧪', color: '#085041', sort_order: 20, is_active: true, status: 'active' }],
  portfolios: [
    { id: 'pf_main', key: 'main', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_manzuma' },
    { id: 'pf_smoke', key: 'smoke', name_ar: 'محفظة الفحص', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: 'council_smoke' },
    /* محفظة يتيمة: مجلسها غير موجود — يجب أن تبقى ظاهرة في «بلا مجلس» */
    { id: 'pf_orphan', key: 'orphan', name_ar: 'محفظة يتيمة', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: 'council_gone' }],
  concepts: [{ id: 'c1', name: 'خط الورشة', entity_type: 'مفهوم', portfolio_id: 'pf_main', council_id: 'council_manzuma', is_active: true },
    { id: 'c_smoke', name: 'خط الفحص', entity_type: 'مفهوم', portfolio_id: 'pf_smoke', council_id: 'council_smoke', is_active: true }],
  products: [{ id: 'w_b', name: 'منتج البراند', entity_type: 'منتج', parent_id: 'c1', brand_id: 'b_a11y', is_active: true, status: 'active' }],
  initiatives: [],
  /* U5: براند برحلة ومراحل وعلاقة ومجلس */
  brands: [{ id: 'b_a11y', name: 'براند الإتاحة', color: '#D4B978', is_active: true, sort_order: 1, portfolio_id: 'pf_smoke' }],
  brand_stages: [{ id: 'bst1', brand_id: 'b_a11y', portfolio_id: 'pf_main', started_on: '2026-01-10', reason: 'نشأ' },
    { id: 'bst2', brand_id: 'b_a11y', portfolio_id: 'pf_smoke', started_on: '2026-11-01', reason: 'انتقال' }],
  projects: [
    { id: 'w1', card_type: 'project', name: 'مشروع أول للتحديد', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active', plan_lane: 'foundation', plan_state: 'proposed', tags: ['تعليم'] },   /* C3: وسم حر */   /* S3: صف على لوحة المجلس */
    { id: 'w2', name: 'مشروع ثانٍ للتحديد', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' },
    { id: 'w3', name: 'مشروع باقٍ', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' }],
  individuals: [{ id: 'ind_a', name_ar: 'أحمد' }, { id: 'ind_b', name_ar: 'بدر' }, { id: 'ind_c', name_ar: 'جابر' }],
  entities: [{ id: 'ent_a', name_ar: 'جهة أولى', kind: 'جهة' }, { id: 'ent_b', name_ar: 'جهة ثانية', kind: 'جهة' }],
  formations: [
    { id: 'frm1', concept_id: 'c1', name_ar: 'تشكيل الأول', sort_order: 10, council_id: 'council_manzuma' },
    { id: 'frm2', concept_id: 'c1', name_ar: 'تشكيل الثاني', sort_order: 20, council_id: 'council_manzuma' },
    { id: 'frm3', concept_id: 'c1', name_ar: 'تشكيل الثالث', sort_order: 30, council_id: 'council_manzuma' }],
  formation_members: [
    { formation_id: 'frm1', individual_id: 'ind_a', sort_order: 10 },
    { formation_id: 'frm1', individual_id: 'ind_b', sort_order: 20 },
    { formation_id: 'frm1', individual_id: 'ind_c', sort_order: 30 }],
  formation_entities: [{ formation_id: 'frm1', entity_id: 'ent_a', sort_order: 10 }, { formation_id: 'frm1', entity_id: 'ent_b', sort_order: 20 }],
  card_people: [{ id: 'cp_a', item_id: 'w1', individual_id: 'ind_a', role: 'main' }],
  card_reqs: [{ id: 'cr_a', item_id: 'w1', kind: 'members', title: 'أعضاء المجلس', phase_id: 'ph_a1', council_id: 'council_manzuma', sort_order: 1 }, { id: 'cr_b', item_id: 'w1', kind: 'dates', title: 'موعد الانطلاق', phase_id: 'ph_a1', sort_order: 2 }],
  card_entries: [{ id: 'ce_a', req_id: 'cr_a', item_id: 'w1', person_id: 'ind_a', state: 'proposed', name: 'اسم أول', title: 'عضو', stage: 'named', created_at: '2027-01-05T09:00:00Z' }, { id: 'ce_b', req_id: 'cr_b', item_id: 'w1', person_id: 'ind_a', state: 'proposed', value_on: '2035-02-10', created_at: '2027-01-05T09:00:00Z' }],
  project_phases: [
    { id: 'ph_a1', item_id: 'w1', name_ar: 'تصميم', kind: 'design', start_date: '2027-01-01', end_date: '2027-03-31', status: 'in_progress', progress: 40, plan_state: 'proposed' },
    { id: 'ph_a2', item_id: 'w1', name_ar: 'الانطلاق', is_milestone: true, start_date: '2027-04-05', end_date: '2027-04-05', status: 'not_started', progress: 0 }],
  /* v6.80: حسابات ومنحة ظل واحدة لمركز الصلاحيات (المحلي: الحساب 'local' مالك) */
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }, { user_id: 'u_pm', email: 'pm@local', role: 'viewer' }],
  grants: [{ id: 1, user_id: 'u_pm', scope_type: 'council', scope_id: 'council_manzuma', role: 'viewer', cap: null, effect: 'allow',
    expires_at: null, reason: 'بذرة الفحص', granted_by: 'local', created_at: '2026-11-02T09:00:00Z', source: 'manual' }],
  grant_seq: 1,
  /* v6.86 (م2): لقطة مزروعة لصفحتي المقارنة والقراءة التاريخية (البصمات رمزية؛ لا تحقّق هنا) */
  snaps: [{ id: 'snap_a11y', batch_id: 'snap_a11y', scope_type: 'portfolio', scope_id: 'pf_main', council_id: 'council_manzuma', kind: 'manual',
    name: 'لقطة الإتاحة', note: null, taken_at: '2026-11-01T09:00:00Z', taken_by: 'local', schema_ver: 1, row_count: 3, bytes: 0,
    rollup: { method: 'count', items: 1, phases: 0, phases_done: 0, phases_late: 0, max_end: null, children: [] },
    fin_included: false, content_hash: 'a'.repeat(64), prev_hash: null }],
  snap_members: [
    { snap_id: 'snap_a11y', entity: 'portfolio', row_id: 'pf_main', row_hash: 'h_pf', parent_id: null, path: 'portfolio:pf_main', council_id: 'council_manzuma' },
    { snap_id: 'snap_a11y', entity: 'concept', row_id: 'c1', row_hash: 'h_c1', parent_id: 'pf_main', path: 'portfolio:pf_main/concept:c1', council_id: 'council_manzuma' },
    { snap_id: 'snap_a11y', entity: 'item', row_id: 'w1', row_hash: 'h_w1', parent_id: 'c1', path: 'portfolio:pf_main/concept:c1/item:w1', council_id: 'council_manzuma',
      start_date: '2026-01-01', end_date: '2026-02-01' }],
  /* v6.87 (م3): خط ساري وآخر مقترح لفحص تباين الشارات */
  baselines_v2: [
    { id: 'bl_a11y0', scope_type: 'portfolio', scope_id: 'pf_main', council_id: 'council_manzuma', snap_id: 'snap_a11y', seq: 0, state: 'approved',
      reason_code: 'initial', reason: 'الخط الأول', self_approved: true, proposed_by: 'local', proposed_at: '2026-11-01T09:00:00Z' }],
  snap_blobs: {
    h_pf: { entity: 'portfolio', data: { id: 'pf_main', key: 'main', name_ar: 'محفظة التأسيس', council_id: 'council_manzuma' } },
    h_c1: { entity: 'concept', data: { id: 'c1', name: 'خط الورشة', portfolio_id: 'pf_main', council_id: 'council_manzuma', is_active: true } },
    h_w1: { entity: 'item', data: { id: 'w1', name: 'مشروع أول (الخط)', parent_id: 'c1', is_active: true, start_date: '2026-01-01', end_date: '2026-02-01' } } }
};

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let AXE_PATH = null;
try { AXE_PATH = require.resolve('axe-core/axe.min.js', { paths: [ROOT, process.cwd()] }); } catch {}
if (!AXE_PATH) { console.error('axe-core غير مثبت (node_modules/axe-core) — الفحص يحتاجه محلياً.'); server.close(); process.exit(1); }

/* استثناءات موثّقة: [القاعدة، جزء من محدد العنصر، السبب]. اجعلها أصغر ما يمكن. */
const ALLOW = [];   /* فارغة حالياً: كل المخالفات المكتشفة أُصلحت */
const allowed = (id, target) => ALLOW.some(([r, sel]) => r === id && (!sel || target.includes(sel)));

/* S4: ما يجوز أن يقل عن 44 على الجوال، بسبب كل بند. ما عداه يفشل. */
const TAP_ALLOW = [
  ['.cb-bar, .cb-ms, .tl-bar, .g-bar, .g-ms, .rm-bar, .rm-ms, .mg-bar, .mg-ms', 'علامات داخل رسم زمني: موضعها وعرضها هما البيانات (استثناء Essential في WCAG 2.5.8)'],
  ['.cb-nm, .cb-wrap .wbg, .mg a', 'عمود الأسماء في لوحة المجلس والجانت المصغّر: صفوفه بارتفاع الرسم، ومكانه «الإصدار 3»'],
  ['svg *', 'نقاط المدار والمصفوفة: موضعها هو البيانات، وقائمة الأعمال تحتها بأهداف كاملة'],
  ['.ph-bar *', 'شريط نسب الصحة: عرضه هو النسبة، والمفتاح تحته بالأزرار نفسها كاملة'],
  ['label input[type=checkbox], label input[type=radio]', 'الهدف هو التسمية كلها، وتُقاس هي'],
  ['.wb-hint a', 'رابط وسط جملة (استثناء Inline في WCAG 2.5.8)']];
const TAP_PAGES = ['#today', '#roadmap?pv=cards', '#today?dk=tasks', '#today?dk=queue', '#home?f_o=', '#councils?f_o=', '#councils?gv=councils&f_o=', '#councils?gv=tree&f_o=', '#councils?gv=councils&cv=reqs&f_o=', '#org?o=org_a11y&f_o=org_a11y',
  '#council?id=council_manzuma', '#councils?gv=pf&f_o=', '#brands?b=b_a11y', '#relations?rl_a=1&rl_v=tree', '#roadmap?view=executive&year=2031', '#roadmap?view=formation&year=2031', '#map?mt=graph', '#home?per=y2027&xs=late&xt=project',
  '#portfolio?pf=pf_main', '#concept?id=c1', '#item?id=w1', '#item?id=w1&tab=plan', '#board', '#resources', '#roadmap?view=plan&year=2027', '#roadmap?view=board&year=2027', '#roadmap?view=annual&year=2031',
  '#structure', '#map', '#map?mt=rel', '#matrix', '#orbit', '#risks', '#workshops', '#workshops?sub=names', '#workshops?sub=mi', '#workshop?id=ws_a11y', '#workbench', '#build', '#tags', '#admin?tab=works', '#admin?tab=archive', '#admin?tab=data', '#admin?tab=access', '#admin?tab=governance', '#snapshots?f_pf=pf_main', '#compare?cmp=snap_a11y..live'];
/* الأهداف الظاهرة دون 44 والحقول دون 16px في الصفحة الحالية، والحقل الشفاف فوق عنوانه (الموعد، الأولوية) الخارج عن حدود عنوانه */
function tapsInPage(allow) {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('[hidden]'); };
  const id = (e) => `${e.tagName.toLowerCase()}.${String(e.className?.baseVal ?? e.className).split(' ').slice(0, 2).join('.')} «${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 18)}» ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`;
  const all = [...document.querySelectorAll('button, a[href], summary, select, textarea, input:not([type=hidden]), [role=button], [role=tab]')].filter(vis);
  const small = all.filter(e => !e.matches(allow)).map(e => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width < 43.5 || r.height < 43.5).map(([e]) => id(e));
  const labels = [...document.querySelectorAll('label')].filter(l => vis(l) && l.querySelector('input[type=checkbox], input[type=radio]') && l.getBoundingClientRect().height < 43.5).map(id);
  const zoom = all.filter(e => e.matches('select, textarea, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file])') && parseFloat(getComputedStyle(e).fontSize) < 16).map(id);
  const spill = [...document.querySelectorAll('input, select, button')].filter(e => e.getClientRects().length && Number(getComputedStyle(e).opacity) < .05 && getComputedStyle(e).pointerEvents !== 'none' && e.offsetParent)
    .filter(e => { const a = e.getBoundingClientRect(), b = e.offsetParent.getBoundingClientRect(); return a.left < b.left - 1.5 || a.right > b.right + 1.5 || a.top < b.top - 1.5 || a.bottom > b.bottom + 1.5; }).map(id);
  return { n: all.length, small: [...small, ...labels], zoom, spill };
}

/* اختبار اللمس: العناصر التي في مركزها شيء آخر (each: يُمرَّر كلٌ إلى وسط الشاشة أولاً؛ وفي ورقة أو شريط ثابت لا تمرير) */
function coveredInPage([sel, scroll]) {
  /* في قائمة تتمرّر داخلها: وسط الجزء الظاهر من العنصر، وما لا يظهر منه شيء لا يُختبر */
  const part = (e) => { const r = e.getClientRects()[0], m = !scroll && e.closest('[role=menu]')?.getBoundingClientRect(); return { x: r.x + r.width / 2, a: m ? Math.max(r.top, m.top) : r.top, b: m ? Math.min(r.bottom, m.bottom) : r.bottom }; };
  return [...document.querySelectorAll(sel)].filter(e => e.getClientRects().length && !e.disabled && part(e).b - part(e).a >= 8).map(e => {
    if (scroll) e.scrollIntoView({ block: 'center' });
    const r = part(e), h = document.elementFromPoint(r.x, (r.a + r.b) / 2);
    return h && (e === h || e.contains(h)) ? '' : `${(e.getAttribute('aria-label') || e.textContent).trim().slice(0, 24)} ← ${h ? h.tagName + '.' + String(h.className?.baseVal ?? h.className).split(' ')[0] : 'خارج الشاشة'}`;
  }).filter(Boolean);
}

const PAGES = ['#roadmap?pv=cards', '#council?id=council_manzuma', '#council?id=council_manzuma&sec=terms', '#home?per=y2027&xs=late&xt=project', '#queue', '#roadmap?view=executive&year=2031', '#roadmap?view=formation&year=2031', '#roadmap?view=annual&year=2031', '#roadmap?view=overview&year=2027', '#roadmap?view=plan&year=2027', '#today', '#home', '#councils?gv=tree&f_o=', '#map?mt=graph', '#orbit', '#councils?f_o=', '#councils?gv=councils&f_o=', '#councils?gv=councils&cv=reqs&ql=kind&f_o=', '#councils?gv=pf&f_o=', '#councils?gv=brands&f_o=', '#reqs?tpl=1', '#org?o=org_a11y&f_o=org_a11y', '#tasks', '#structure', '#map', '#relations', '#relations?rl_a=1&rl_v=tree', '#seats?council=council_manzuma', '#reqs?council=council_manzuma', '#resources', '#resources?rt=ent', '#board', '#brands?b=b_a11y', '#roadmap', '#roadmap?view=board&year=2027&z=year', '#matrix',
  '#workbench', '#portfolio?pf=pf_main', '#concept?id=c1', '#item?id=w1',
  /* R5: أقسام المكتب وأداتا الهيكل والوسوم (و#admin?tab=structure يُحوَّل إلى #build) */
  '#today?dk=tasks', '#today?dk=projects', '#today?dk=queue', '#build', '#tags',
  '#admin?tab=structure', '#admin?tab=works', '#admin?tab=archive', '#admin?tab=archive&sub=library', '#admin?tab=archive&sub=mi', '#workshops', '#workshop?id=ws_a11y', '#workshop?id=ws_a11y&view=summary', '#admin?tab=data', '#admin?tab=access&sub=ready', '#snapshots?f_pf=pf_main', '#snapshot?snap=snap_a11y', '#compare?cmp=snap_a11y..live'];
/* الترتيب مقصود: #workbench بعد صفحة العمل كان يتسع ~29px (.wb-concept) */
const OVERFLOW_PAGES = ['#roadmap?pv=cards', '#council?id=council_manzuma', '#board?per=m&xs=late,at_risk&xk=growth&xt=project', '#queue', '#roadmap?view=executive&year=2031', '#roadmap?view=formation&year=2031', '#roadmap?view=annual&year=2031', '#roadmap?view=overview&year=2027', '#roadmap?view=plan&year=2027', '#home', '#councils?gv=tree&f_o=', '#map?mt=graph', '#roadmap?view=board', '#councils?f_o=', '#councils?gv=councils&f_o=', '#councils?gv=councils&cv=reqs&f_o=', '#councils?gv=pf&f_o=', '#councils?gv=brands&f_o=', '#org?o=org_a11y&f_o=org_a11y', '#org?o=org_a11y&f_o=org_a11y&tab=councils', '#org?o=org_a11y&f_o=org_a11y&tab=portfolios', '#org?o=org_a11y&f_o=org_a11y&tab=portfolios&by=council', '#org?o=org_a11y&f_o=org_a11y&tab=brands', '#org?o=org_a11y&f_o=org_a11y&tab=tree', '#item?id=w1', '#workbench', '#concept?id=c1', '#portfolio?pf=pf_main', '#admin?tab=structure', '#build', '#tags', '#today?dk=tasks', '#today?dk=projects', '#today?dk=queue', '#snapshots?f_pf=pf_main', '#compare?cmp=snap_a11y..live', '#snapshot?snap=snap_a11y', '#today', '#roadmap?view=board&year=2027', '#roadmap?view=board&year=2027&z=year', '#admin?tab=data', '#admin?tab=archive&sub=library', '#admin?tab=access&sub=ready', '#workshops', '#relations', '#relations?rl_v=tree', '#seats?council=council_manzuma', '#reqs?council=council_manzuma', '#reqs?tpl=1', '#resources', '#resources?rt=ent', '#brands?b=b_a11y', '#workshop?id=ws_a11y'];

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
async function gotoHash(page, h) {
  await page.evaluate(x => { location.hash = x; }, h);
  await page.waitForTimeout(600);
}
/* (c) لكل نص ظاهر: لونه على أسوأ خلفية ممكنة تحته (كل محطات التدرجات والألوان الشفافة حتى أول سطح معتم) */
function contrastInPage() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const memo = new Map();
  const parse = (c) => {
    if (!memo.has(c)) { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; memo.set(c, [d[0], d[1], d[2], d[3] / 255]); }
    return memo.get(c);
  };
  const over = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = (c) => { const v = c.slice(0, 3).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const stops = (img) => /gradient/.test(img) ? (img.match(/(?:rgba?|color|oklch|oklab|hsla?)\([^()]*\)|#[0-9a-f]{3,8}\b|\btransparent\b/gi) || []).map(parse) : [];
  /* طبقات background-image من الأعلى إلى الأسفل (الفواصل خارج الأقواس) */
  const split = (img) => { const o = []; let d = 0, c = ''; for (const ch of img) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { o.push(c); c = ''; } else c += ch; } return [...o, c]; };
  /* ألوان الخلفية الممكنة تحت العنصر؛ null حين تكون صورة لا تُقاس */
  const backs = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const st = getComputedStyle(e);
      if (/url\(/.test(st.backgroundImage) && !/gradient/.test(st.backgroundImage)) return null;
      const gs = split(st.backgroundImage).map(stops).filter(g => g.length); const c = parse(st.backgroundColor);
      layers.push(...gs);
      if (c[3]) layers.push([c]);
      if (c[3] === 1 || gs.some(g => g.every(x => x[3] === 1))) break;
    }
    let base = [[255, 255, 255, 1]];
    for (const l of layers.reverse()) base = l.flatMap(f => base.map(b => over(f, b))).slice(0, 64);
    return base;
  };
  const name = (e) => `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}`;
  const out = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const el = n.parentElement;
    if (!/[\p{L}\p{N}⚙✎✕×]/u.test(n.data) || !el || el.closest('svg, script, style, option, [hidden], [inert], :disabled, [aria-disabled="true"], .toast')) continue;
    if (!el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true })) continue;
    const rg = document.createRange(); rg.selectNodeContents(n); const b = rg.getBoundingClientRect();
    if (b.width < 2 || b.height < 2 || /inset\(50%|rect\(0/.test(getComputedStyle(el).clipPath + getComputedStyle(el).clip)) continue;
    const st = getComputedStyle(el); const bg = backs(el);
    if (!bg || /text/.test(st.webkitBackgroundClip || '')) continue;
    let op = 1; for (let e = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
    const fg = parse(st.color); const size = parseFloat(st.fontSize); const large = size >= 24 || (size >= 18.66 && Number(st.fontWeight) >= 700);
    const r = Math.min(...bg.map(x => ratio(over([fg[0], fg[1], fg[2], fg[3] * op], x), x)));
    if (r < (large ? 3 : 4.5) - 0.02) out.add(`${name(el)} «${n.data.trim().slice(0, 24)}» ${r.toFixed(2)}`);
  }
  for (const a of document.querySelectorAll('a[href]')) if (a.getClientRects().length && getComputedStyle(a).color === 'rgb(0, 0, 238)') out.add(`رابط بأزرق المتصفح ${name(a)} «${a.textContent.trim().slice(0, 24)}»`);
  for (const b of document.querySelectorAll('.bd-bar > *')) if (b.getClientRects().length && b.getBoundingClientRect().width > 1 && parse(getComputedStyle(b).backgroundColor)[3] === 0) out.add(`شريحة شفافة ${name(b)}`);
  return [...out];
}
/* حلقة التركيز: لونها على الأسطح الفاتحة والداكنة (المتغيّر نفسه الذي تقرؤه كل قواعد :focus-visible) */
const ringsInPage = () => {
  const nt = document.createElement('style'); nt.textContent = '*{transition:none!important}'; document.head.appendChild(nt);
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d');
  const lum = (c) => { cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; const v = [0, 1, 2].map(i => { const x = d[i] / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const st = getComputedStyle(e); const g = st.backgroundImage.match(/rgb\([^)]*\)/); if (g) return g[0]; if (/^rgb\(/.test(st.backgroundColor)) return st.backgroundColor; } return '#fff'; };
  return [...document.querySelectorAll('a[href], button')].filter(x => x.getClientRects().length && !x.disabled && !x.closest('[inert]')).slice(0, 60).map(x => {
    x.focus({ focusVisible: true, preventScroll: true }); if (document.activeElement !== x) return null;
    const st = getComputedStyle(x); if (st.outlineStyle === 'none' || !parseFloat(st.outlineWidth)) return null;
    const out = parseFloat(st.outlineOffset) >= 0; const [a, b] = [lum(st.outlineColor), lum(bgOf(out ? x.parentElement : x))].sort((m, n) => n - m); const r = (a + 0.05) / (b + 0.05);
    return r < 2.98 ? `حلقة تركيز ${x.className || x.tagName} «${x.textContent.trim().slice(0, 20)}» ${r.toFixed(2)}` : null;
  }).filter(Boolean);
};
async function axe(page) { return [...await axeOnly(page), ...await page.evaluate(contrastInPage)]; }
async function axeOnly(page) {
  /* الرسالة العابرة تُقاس في حالها المستقر: تباينها أثناء الظهور والاختفاء (ربع ثانية) يتغير مع كل إطار، وكان يُسقط الفحص بحسب سرعة الجهاز */
  await page.evaluate(() => { for (const t of document.querySelectorAll('.toast')) for (const a of t.getAnimations()) { if (a.animationName === 'toast-in') a.finish(); else a.cancel(); } });
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: AXE_PATH });
  const r = await page.evaluate(() => window.axe.run(document, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    resultTypes: ['violations']
  }));
  const out = [];
  for (const v of r.violations) for (const n of v.nodes) {
    const t = n.target.join(' ');
    if (!allowed(v.id, t)) out.push(`${v.id} @ ${t} :: ${short(n.failureSummary, 140)}`);
  }
  return out;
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
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('manzuma_ws_ai', '1');   /* W2: زر «✨ حلّل» ظاهر وبطاقة تحليل بشارتي الثقة والمطابقة */
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    console.log(`${TAG} (a) axe: WCAG A/AA`);
    for (const h of PAGES) {
      await gotoHash(page, h);
      const v = await axe(page);
      check(!v.length, `${h} بلا مخالفات`, `${v.length}: ` + v.slice(0, 30).join(' | '));
    }
    /* P1b: مسرد «ما معنى هذا الرقم؟» مفتوحاً، وحلقة التركيز على فاتح وداكن */
    console.log(`${TAG} (c) التباين والتركيز`);
    for (const h of ['#today', '#home', '#item?id=w1', '#board']) {
      await gotoHash(page, h);
      await page.evaluate(() => document.querySelectorAll('#app-root details').forEach(d => { d.open = true; })); await page.waitForTimeout(150);
      const v = await page.evaluate(contrastInPage);
      check(!v.length, `${h} والمطويات مفتوحة: التباين سليم`, v.slice(0, 20).join(' | '));
      const f = await page.evaluate(ringsInPage);
      check(!f.length, `${h}: حلقة التركيز ≥ 3:1`, f.slice(0, 10).join(' | '));
    }
    /* R2: الصفحات الخمس المشتركة تُرسم بالوضع؛ PAGES أعلاه في «القيادة» (الافتراضي)، وهنا نسخها في «التشغيل» */
    console.log(`${TAG} (a0) الصفحات المشتركة في «التشغيل»`);
    await page.evaluate(() => localStorage.setItem('wb_nav_mode', 'ops'));
    await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 });
    for (const h of ['#home', '#board', '#councils', '#roadmap', '#roadmap?pv=cards', '#today', '#councils?gv=tree&f_o=', '#org?o=org_a11y', '#concept?id=c1', '#portfolio?pf=pf_main', '#project?id=w1']) {
      await gotoHash(page, h);
      const v = await axe(page);
      check(!v.length, `التشغيل · ${h} بلا مخالفات`, `${v.length}: ` + v.slice(0, 30).join(' | '));
    }
    /* C1: صفحة العمل في «التشغيل» بزر «✅ أغلق المشروع»، وورقة الإغلاق مفتوحة */
    await gotoHash(page, '#item?id=w1');
    { const v = await axe(page); check(!v.length, 'التشغيل · #item?id=w1 بلا مخالفات', `${v.length}: ` + v.slice(0, 30).join(' | ')); }
    const cw = page.locator('[data-a="close-work"]').first();
    if (check(await cw.count() > 0, 'زر «✅ أغلق المشروع» في صفحة العمل (التشغيل)')) {
      await cw.click(); await page.waitForSelector('.cw-sheet', { timeout: 3000 }).catch(() => {});
      const v = await axe(page);
      check(!v.length, 'ورقة الإغلاق بلا مخالفات', `${v.length}: ` + v.slice(0, 30).join(' | '));
      await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    }
    await page.evaluate(() => localStorage.setItem('wb_nav_mode', 'lead'));
    await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 });
    /* V3: شارات العمل أزرار حقيقية بوسم aria، وبطاقات اللوحة بشاراتها بلا مخالفات */
    console.log(`${TAG} (a1) شارات العمل`);
    await gotoHash(page, '#item?id=w1');
    check(await page.locator('.it-hero [data-wbg]').count() > 0
      && await page.locator('.it-hero [data-wbg]').evaluateAll(xs => xs.every(x => x.tagName === 'BUTTON' && x.getAttribute('aria-label') && !x.closest('a'))), 'الشارات أزرار بوسم aria خارج الروابط');
    await gotoHash(page, '#board');
    const cellBtn = page.locator('.bd-cell button[data-cell]').first();
    if (await cellBtn.count()) {
      await cellBtn.click(); await page.waitForTimeout(500);
      const v = await axe(page);
      check(!v.length, 'بطاقات اللوحة بشاراتها بلا مخالفات', `${v.length}: ` + v.slice(0, 20).join(' | '));
    }
    /* V1: شريط المستوى وقائمته المفتوحة (الكيانات) */
    console.log(`${TAG} (a2) شريط المستوى`);
    await gotoHash(page, '#board');
    const drop = page.locator('#level-bar .lv-li.is-last .lv-drop, #level-bar [data-lv-more]:not([hidden])').filter({ visible: true }).first();
    check(await page.locator('#level-bar .lv-crumb').count() >= 1, 'شريط المستوى ظاهر');
    if (await drop.count() === 1) {   /* القائمة حين توجد كيانات في البيانات */
      await drop.click();
      await page.waitForSelector('.lv-menu', { timeout: 3000 }).catch(() => {});
      const v = await axe(page);
      check(!v.length, 'قائمة المستوى مفتوحة بلا مخالفات', `${v.length}: ` + v.slice(0, 20).join(' | '));
      await page.keyboard.press('Escape');
    }
    /* R4: «الكيانات» وشبكة الكيان والدرج مفتوحاً (dialog بـaria-modal، والخلفية inert) */
    console.log(`${TAG} (a2b) الكيانات والدرج مفتوحاً`);
    await gotoHash(page, '#councils?f_o=');
    {
      const v = await axe(page);
      check(!v.length, '«الكيانات» بلا مخالفات', `${v.length}: ` + v.slice(0, 20).join(' | '));
      const num = page.locator('[data-entity-num]').first();
      if (await num.count()) {
        await num.click();
        await page.waitForSelector('.dd-root .dd[role="dialog"]', { timeout: 4000 }).catch(() => {});
        await page.waitForTimeout(300);
        const st = await page.evaluate(() => { const d = document.querySelector('.dd'); return d ? { modal: d.getAttribute('aria-modal'), focus: d.contains(document.activeElement) } : null; });
        check(st && st.modal === 'true' && st.focus, 'الدرج مفتوح: aria-modal والتركيز داخله', JSON.stringify(st));
        const vd = await axe(page);
        check(!vd.length, 'الدرج مفتوحاً بلا مخالفات', `${vd.length}: ` + vd.slice(0, 20).join(' | '));
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.querySelector('.dd-root'), null, { timeout: 4000 }).catch(() => {});
        check(await page.evaluate(() => !document.querySelector('.dd-root')), 'Esc يغلق الدرج');
      }
      for (const gv of ['councils', 'pf', 'brands', 'tree']) {
        await gotoHash(page, `#councils?gv=${gv}&f_o=`);
        const vg = await axe(page);
        check(await page.locator(`[data-cn-view="${gv}"]`).count() === 1 && !vg.length, `«الكيانات» · ${gv} بلا مخالفات`, `${vg.length}: ` + vg.slice(0, 20).join(' | '));
      }
      /* صفحة الكيان بتبويباتها الخمسة، والشبكة، وأبوابها المطوية مفتوحة، واسمه الملتصق على الهاتف */
      for (const q of ['', '&tab=councils', '&tab=portfolios', '&tab=portfolios&by=council', '&tab=brands', '&tab=tree']) {
        await gotoHash(page, `#org?o=org_a11y&f_o=org_a11y${q}`);
        await page.evaluate(() => document.querySelectorAll('#app-root details').forEach(d => { d.open = true; }));
        await page.waitForTimeout(300);
        if (vp.width <= 640) { await page.evaluate(() => window.scrollTo(0, 400)); await page.waitForTimeout(200); }
        const vg = await axe(page);
        check(!vg.length, `صفحة الكيان${q || ' · نظرة'} بلا مخالفات`, `${vg.length}: ` + vg.slice(0, 20).join(' | '));
      }
    }
    /* T2: التبويبات الخمسة وأيقونتا «الورش/الإدارة» خارج المستوى: اسم لقارئ الشاشة، وتركيز بلوحة المفاتيح */
    console.log(`${TAG} (a3) التبويبات الخمسة والأيقونات`);
    await gotoHash(page, '#home?f_o=');
    const nav = await page.evaluate(() => ({
      tabs: [...document.querySelectorAll('.main-nav .nav-link')].map(a => a.textContent.trim()),
      util: [...document.querySelectorAll('.util-nav .util-link')].map(a => ({ name: a.getAttribute('aria-label'), tab: a.tabIndex, cur: a.getAttribute('aria-current') })),
      cur: document.querySelector('.main-nav .nav-link[aria-current="page"]')?.dataset.nav || '' }));
    /* T2: تنقل واحد في الوضعين: خمسة تبويبات بأسماء ظاهرة، «اليوم» أولاً باسمه، والنشط بـaria-current */
    check(nav.tabs.length === 5 && nav.tabs[0].startsWith('اليوم') && nav.cur === 'overview', 'خمسة تبويبات و«اليوم» أولاً باسمه والنشط بـaria-current', JSON.stringify(nav));
    const note = await page.evaluate(() => { const sw = document.querySelector('.mode-sw'); const id = sw?.getAttribute('aria-describedby'); return id ? document.getElementById(id)?.textContent.trim() : ''; });
    check(/القيادة: ملخص للقرار — التشغيل: مكتب العمل اليومي/.test(note), 'مفتاح الوضع موصوف بسطر الشرح (aria-describedby)', note);
    check(nav.util.length >= 2 && nav.util.every(u => u.name && u.tab >= 0), 'الأيقونات بأسماء وقابلة للتركيز', JSON.stringify(nav.util));
    await page.locator('.util-nav .util-link').first().focus();
    check(await page.evaluate(() => document.activeElement?.classList.contains('util-link')), 'التركيز يصل إلى الأيقونة');
    if (vp.width < 500) {
      console.log(`${TAG} (b) لا تمرير أفقي`);
      for (const h of OVERFLOW_PAGES) {
        await gotoHash(page, h);
        const d = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        /* عند الفشل: أول العناصر المتجاوزة لحافة الشاشة، لتسهيل التشخيص */
        const who = d <= 0 ? '' : await page.evaluate(() => [...document.querySelectorAll('#app-root *')]
          .filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); })
          .slice(0, 4).map(e => `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]} w${Math.round(e.getBoundingClientRect().width)}`).join(', '));
        check(d <= 0, `${h}: scrollWidth <= innerWidth`, `${d}px ${who}`);
      }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
  /* ─── (d) S4: جوال باللمس ─── */
  TAG = '[390px باللمس]';
  console.log(`${TAG} (d) أهداف اللمس والحقول والدرج والرسائل`);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(f => {
    if (sessionStorage.getItem('e2e_seeded')) return;
    localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1');
    localStorage.setItem('wb_nav_mode', 'ops'); sessionStorage.setItem('e2e_seeded', '1');
  }, { ...FIXTURE, tasks: [['t1', '2026-12-01'], ['t2', '2031-01-01'], ['t3', null], ['t4', null]].map(([id, due], i) => ({ id, title: `مهمة ${id}`, link_level: i === 3 ? 'cmo' : 'item', link_id: i === 3 ? 'cmo' : 'w1', due_date: due, done: false, created_at: '2026-11-01T08:00:00Z' })) });
  const page = await ctx.newPage();
  await page.goto(`${base}/index.html#today`);
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  check(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'المتصفح يعمل باللمس');
  const allow = TAP_ALLOW.map(x => x[0]).join(', ');
  for (const mode of ['ops', 'lead']) {
    await page.evaluate(m => localStorage.setItem('wb_nav_mode', m), mode); await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 });
    for (const h of TAP_PAGES) {
      await gotoHash(page, h);
      await page.evaluate(() => document.querySelectorAll('#app-root details').forEach(d => { d.open = true; })); await page.waitForTimeout(150);
      const t = await page.evaluate(tapsInPage, allow);
      if (t.spill.length) fail(`${mode} ${h}: حقل شفاف خارج عنوانه — ${t.spill.slice(0, 5).join(' | ')}`);
      check(t.n > 4 && !t.small.length, `${mode} ${h}: كل أهداف اللمس 44 فأكثر (${t.n})`, `${t.small.length}: ${t.small.slice(0, 8).join(' | ')}`);
      if (t.zoom.length) fail(`${mode} ${h}: حقول دون 16px — ${t.zoom.slice(0, 5).join(' | ')}`);
    }
  }
  /* حقل الموعد الشفاف وقوائم الأولوية والتكرار كانت تركب على «انقل» و«تعديل» و«للخطة» و«حذف»؛ وترويسة «القيادة» على 360 سطران */
  const ACTS = '[data-move], [data-te], [data-promote], [data-del], .tk-row .tk-act, .tk-row .tk-due';
  for (const mode of ['ops', 'lead']) for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(m => localStorage.setItem('wb_nav_mode', m), mode); await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 });
    await gotoHash(page, '#tasks');
    const n = await page.locator('.tk-row').count(), cv = await page.evaluate(coveredInPage, [ACTS, true]);
    check(n >= 3 && !cv.length, `${mode} ${width}: كل فعل في صف المهمة هو ما يُلمس في مركزه (${n} صفوف)`, cv.slice(0, 6).join(' | '));
    await gotoHash(page, '#councils?gv=tree&f_o=');   /* على المستوى الأعلى بلا محفظة مختارة */
    /* الخط الحقيقي (محجوب هنا بلا شبكة) أعرض بنحو 13px في سطر الأدوات: فيلزم فيه فراغ 20 */
    const hd = await page.evaluate(() => { const h = document.querySelector('.app-header'), row = h.querySelector('.rhs').getBoundingClientRect(), bs = [...h.querySelectorAll('.rhs button, .rhs a')].filter(e => e.checkVisibility() && !e.closest('.main-nav')).map(e => e.getBoundingClientRect());
      return { h: Math.round(h.getBoundingClientRect().height), spare: Math.round(row.width - Math.max(...bs.map(r => r.right)) + Math.min(...bs.map(r => r.left))) }; });
    check(hd.h <= 110 && hd.spare >= 20, `${mode} ${width}: الترويسة سطران على الأكثر وفي سطر الأدوات فراغ`, `${hd.h}px · فراغ ${hd.spare}`);
    const tab = await page.evaluate(() => { const b = document.querySelector('.sec-tabs'), a = b.querySelector('.on').getBoundingClientRect(), r = b.getBoundingClientRect(); return a.left >= r.left - 1 && a.right <= r.right + 1; });
    check(tab, `${mode} ${width}: التبويب المفتوح ظاهر كاملاً في شريطه`);
    await gotoHash(page, '#item?id=w1&tab=finance');
    check(await page.evaluate(() => { const a = document.querySelector('.it-tab.on').getBoundingClientRect(), r = document.querySelector('.it-tabs').getBoundingClientRect(); return a.left >= r.left - 1 && a.right <= r.right + 1; }), `${mode} ${width}: وتبويب العمل المفتوح كذلك`);
    /* المسار: كل صف من الهدف له، لا لجاره في السطر الآخر ولا للعنوان تحته؛ وشريط العمل والمفهوم سطران، وحلقته الأخيرة لقارئ الشاشة */
    for (const h of ['#concept?id=c1', '#item?id=w1', '#workbench', '#workshop?id=ws_a11y']) {
      await gotoHash(page, h);
      const cr = await page.evaluate(() => {
        const as = [...document.querySelectorAll('.mw-crumbs a, .breadcrumb a')].filter(e => e.getClientRects().length);
        const bad = as.filter(e => { const r = e.getClientRects()[0]; for (let y = Math.ceil(r.top) + 1; y < r.bottom - 1; y += 2) { const t = document.elementFromPoint(r.x + r.width / 2, y); if (!t || !e.contains(t)) return true; } return false; }).map(e => e.textContent.trim());
        const bar = document.querySelector('.cr-bar'), here = bar?.querySelector('[aria-current="page"]');
        return { n: as.length, bad, bar: bar ? Math.round(bar.getBoundingClientRect().height) : 0, here: !bar || (!!here?.textContent.trim() && getComputedStyle(here).display !== 'none' && here.getBoundingClientRect().width <= 1), map: !bar || !!bar.querySelector('.it-path-map a')?.getClientRects().length };
      });
      check(cr.n > 1 && !cr.bad.length && cr.bar <= 94 && cr.here && cr.map, `${mode} ${width} ${h}: أهداف المسار كاملة، والشريط سطران`, JSON.stringify(cr));
    }
  }
  /* رقائق مستويات منتقي الجهة كانت تُقص إلى نصفها */
  await gotoHash(page, '#tasks'); await page.locator('button', { hasText: 'الجهة' }).filter({ visible: true }).first().tap(); await page.waitForTimeout(500);
  const lp = await page.evaluate(() => { const b = document.querySelector('.lp-levels'); return [b.clientHeight, b.querySelector('button').offsetHeight]; });
  check(lp[0] >= lp[1] && lp[1] >= 44, 'منتقي الجهة: رقائق المستويات كاملة الارتفاع', lp.join('/'));
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => localStorage.setItem('wb_nav_mode', 'lead')); await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await gotoHash(page, '#home?f_o=&dr=n:noplan');   /* درج العمل في «القيادة» */
  await page.waitForSelector('.dd', { timeout: 4000 }).catch(() => {});
  const dd = await page.evaluate(() => {
    const d = document.querySelector('.dd'); if (!d) return null;
    for (const e of [d, ...d.querySelectorAll('*')]) if (e.scrollHeight > e.clientHeight + 1) e.scrollTop = e.scrollHeight;
    const b = [...d.querySelectorAll('a[href], button')].filter(e => e.getClientRects().length).at(-1), r = b.getBoundingClientRect();
    const nav = document.querySelector('.main-nav').getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { name: b.textContent.trim().slice(0, 30), bottom: Math.round(r.bottom), nav: Math.round(nav.top), hit: b === hit || b.contains(hit) };
  });
  check(dd && dd.bottom <= dd.nav && dd.hit, 'آخر زر في الدرج فوق الشريط السفلي ويُضغط', JSON.stringify(dd));
  const dt = await page.evaluate(tapsInPage, allow);
  check(!dt.small.length, 'وأهداف الدرج 44 فأكثر', dt.small.slice(0, 6).join(' | '));
  await page.keyboard.press('Escape');
  await gotoHash(page, '#today');   /* بلا درج: الرسالة في موضعها المعتاد */
  const ts = await page.evaluate(async () => {
    (await import('./js/components/toast.js')).toastInfo('رسالة الفحص'); await new Promise(r => setTimeout(r, 500));
    const t = [...document.querySelectorAll('.toast')].at(-1).getBoundingClientRect();
    return { top: Math.round(t.top), bottom: Math.round(t.bottom), head: Math.round(document.querySelector('.app-header').getBoundingClientRect().bottom), nav: Math.round(document.querySelector('.main-nav').getBoundingClientRect().top) };
  });
  check(ts.bottom <= ts.nav && ts.top > ts.head, 'الرسالة فوق الشريط السفلي ولا تغطي الترويسة', JSON.stringify(ts));
  /* ورسالة «تراجع» الباقية لا تغطي زر تأكيد نافذة فُتحت بعدها (كان النقر يُحجب) */
  await gotoHash(page, '#item?id=w1');
  await page.evaluate(() => localStorage.setItem('wb_nav_mode', 'ops')); await page.reload(); await page.waitForSelector('[data-edit-item], .it-hero', { timeout: 15000 });
  await page.evaluate(async () => {
    (await import('./js/components/toast.js')).toastUndo('رسالة الفحص', () => {});
    (await import('./js/components/modal.js')).openForm({ title: 'نافذة الفحص', fields: Array.from({ length: 8 }, (_, i) => ({ name: 'f' + i, label: 'حقل ' + i })), confirmLabel: 'احفظ' });
  });
  await page.waitForTimeout(500);
  const cov = await page.evaluate(() => ['#modal-confirm', '#modal-cancel'].map(q => { const b = document.querySelector(q), r = b.getBoundingClientRect(), h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!h && (h === b || b.contains(h)); })
    .concat(!!document.querySelector('.toast-undo')));
  check(cov.every(Boolean), 'والرسالة لا تغطي أزرار النافذة المفتوحة', JSON.stringify(cov));
  /* والأوراق السفلية والقوائم وأشرطة التحديد كذلك: لمسة على «أرشفة» كانت تقع على «تراجع» فتعيد ما أُرشف قبلها */
  const undoOn = () => page.evaluate(async () => { document.querySelectorAll('.toast').forEach(t => t.remove()); (await import('./js/components/toast.js')).toastUndo('أُرشف «مشروع أول للتحديد»', () => { window.__undone = (window.__undone || 0) + 1; }, { ms: 60000 }); });
  const open = async (h, tap, sel, what) => {
    await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await gotoHash(page, h); await undoOn(); await page.waitForTimeout(300);
    for (const t of tap) { await page.locator(t).filter({ visible: true }).first().tap(); await page.waitForTimeout(450); }
    const n = await page.locator(sel).filter({ visible: true }).count(), cv = await page.evaluate(coveredInPage, [sel, false]);
    check(n > 0 && !cv.length && await page.locator('.toast-undo').count() === 1, `${what}: لا يغطيها «تراجع» (${n})`, `${n} · ${cv.slice(0, 5).join(' | ')}`);
  };
  await open('#admin?tab=works', ['#app-root .gear-btn, #app-root [aria-label^="خيارات"]'], '.os-sheet .os-item', 'ورقة ⚙ في «الأعمال»');
  await open('#item?id=w1', ['.it-hero .gear-btn'], '.gear-pop:not([hidden]) .gear-item', 'قائمة ⚙ في صفحة العمل');
  await open('#tasks', ['#tk-bulk', '.tk-row [data-sel]'], '.tk-bulkbar button, .tk-bulkbar select', 'شريط تحديد المهام');
  await open('#board', ['#level-bar .lv-drop, #level-bar [data-lv-more]:not([hidden])'], '.lv-menu .lv-mi', 'قائمة المستوى');
  await open('#board', ['.fp-gbtn'], '.fp-pop:not([hidden]) button, .fp-pop:not([hidden]) label', 'ورقة الفلتر');
  /* المنسدلات absolute في الترويسة والصفوف: قائمة الأدوات تصل إلى مكان الرسالة */
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    await open('#today', ['#btn-tools'], '#tools-pop:not([hidden]) .tools-item', `${width}: قائمة الأدوات`);
    await open('#today', ['#btn-account'], '#acct-pop:not([hidden]) .tools-item', `${width}: قائمة الحساب`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoHash(page, '#council?id=council_manzuma');
  const seat = await page.evaluate(async () => { const m = [...document.querySelectorAll('details.gv-more')].find(e => e.getClientRects().length); if (!m) return null;
    m.scrollIntoView(); scrollBy(0, m.getBoundingClientRect().top - (innerHeight - 190)); document.querySelectorAll('.toast').forEach(t => t.remove());
    (await import('./js/components/toast.js')).toastUndo('رسالة الفحص', () => {}, { ms: 60000 }); m.open = true; await new Promise(r => setTimeout(r, 500));
    const a = m.querySelector('.gv-more-a').getBoundingClientRect(), t = document.querySelector('.toast-undo').getBoundingClientRect(); return { a: [Math.round(a.top), Math.round(a.bottom)], t: [Math.round(t.top), Math.round(t.bottom)] }; });
  check(seat && (seat.t[1] <= seat.a[0] || seat.t[0] >= seat.a[1]), 'قائمة المقعد ⋯ لا تغطيها الرسالة', JSON.stringify(seat));
  /* ورقة المستوى تُغلق عند اللمس: لمسة «تراجع» معها تقع عليه لا على زر تحته */
  for (const y of [0, 150, 420]) {
    await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await gotoHash(page, '#tasks'); await undoOn();
    await page.evaluate(v => scrollTo(0, v), y); await page.waitForTimeout(350);
    await page.evaluate(() => document.querySelector('#level-bar .lv-more, #level-bar .lv-drop').click()); await page.waitForTimeout(500);
    const b = await page.locator('.toast-undo .tu-btn').boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(700);
    const u = await page.evaluate(() => [window.__undone || 0, document.querySelectorAll('.lv-menu').length, scrollY]);
    check(b.y < 200 && u[0] === 1, `ورقة المستوى مفتوحة والتمرير ${y}: لمسة «تراجع» تتراجع مرة واحدة`, JSON.stringify({ y: b.y, u }));
  }
  /* والرسالة لا تبقى مجمّدة: رُفع الإصبع خارجها، أو أُلغي اللمس، أو اختفت وهو عليها */
  await gotoHash(page, '#today');
  const frozen = await page.evaluate(async () => {
    const { toastUndo } = await import('./js/components/toast.js'), wait = (n) => new Promise(r => setTimeout(r, n)), out = [];
    const c = document.querySelector('.toast-container'), up = () => c.classList.contains('is-top'), fire = (e, k) => e.dispatchEvent(new PointerEvent(k, { bubbles: true, pointerId: 7 }));
    const sheet = Object.assign(document.createElement('div'), { style: 'position:fixed;inset:auto 0 0 0;height:300px;z-index:900' });
    for (const end of ['pointerup', 'pointercancel', 'removed']) {
      c.replaceChildren(); let t = toastUndo('رسالة الفحص', () => {}, { ms: 60000 }); await wait(400);
      fire(t, 'pointerdown'); document.body.append(sheet); await wait(400); const during = up();
      if (end === 'removed') { t.remove(); await wait(50); t = toastUndo('أخرى', () => {}, { ms: 60000 }); } else fire(document.body, end);
      await wait(800); out.push([end, during, up()]); sheet.remove(); await wait(400); out.at(-1).push(up());
    }
    c.replaceChildren(); return out;
  });
  check(frozen.every(([, d, a, z]) => !d && a && !z), 'الرسالة ثابتة والإصبع على الشاشة، ثم تعود إلى قاعدتها كيفما انتهى اللمس', JSON.stringify(frozen));
  /* والرحلة نفسها بلمس حقيقي: أرشفتان متتاليتان */
  await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await gotoHash(page, '#admin?tab=works');
  for (const i of [0, 1]) {
    await page.locator('#app-root .gear-btn, #app-root [aria-label^="خيارات"]').filter({ visible: true }).nth(i).tap(); await page.waitForTimeout(350);
    const b = await page.locator('.os-item', { hasText: 'أرشفة' }).boundingBox();
    await page.touchscreen.tap(b.x + b.width * 0.3, b.y + b.height / 2); await page.waitForTimeout(700);
  }
  const arch = await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('manzuma_wb_v4')); return ['products', 'initiatives', 'projects'].flatMap(t => d[t] || []).filter(r => r.archived_at || r.status === 'archived').length; });
  check(arch === 2 && !await page.locator('.os-sheet').count(), 'أرشفتان متتاليتان بلمس حقيقي: العملان مؤرشفان ولم يُتراجع عن الأول', `${arch}`);
  await ctx.close();
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الإتاحة (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الإتاحة وعرض 390px سليم.');
