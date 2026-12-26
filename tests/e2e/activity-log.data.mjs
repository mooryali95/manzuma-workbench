/**
 * activity-log.data.mjs — بيانات خيالية وخادم سجل مزيّف لفحص «سجل المنصة» (activity-log.e2e.mjs).
 * الأحداث بشكل بطاقات wb_audit_card، والدوال الثلاث تقلّد wb_audit_summary وwb_audit_lines وwb_audit_events (v6_114).
 */
export const NOW = '2026-12-26T17:50:00Z';   /* السبت 8:50 م بالرياض */
const id = (n) => `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`;
export const PEOPLE = {
  owner: { actor: id(1), who: 'owner@manzuma.test', person: null, owner: true },
  salem: { actor: id(2), who: 'salem@manzuma.test', person: 'سالم الأحمد', owner: false },
  noura: { actor: id(3), who: 'noura@manzuma.test', person: 'نورة القحطاني', owner: false },
  faisal: { actor: id(4), who: 'faisal@manzuma.test', person: 'فيصل الدوسري', owner: false },
  editor: { actor: id(5), who: 'editor@manzuma.test', person: null, owner: false },
  system: { actor: null, who: null, person: null, owner: false }
};
const C1 = 'council_exec', C2 = 'council_found', C3 = 'council_mkt', C4 = 'council_ops', O1 = 'org_m', O2 = 'org_cmo';
export const FIXTURE = {
  orgs: [{ id: O1, name_ar: 'منظومة', kind: 'platform', sort_order: 10 }, { id: O2, name_ar: 'مكتب إدارة المشاريع', kind: 'office', sort_order: 20 }],
  councils: [
    { id: C1, name_ar: 'المجلس التنفيذي', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: O1 },
    { id: C2, name_ar: 'المجلس التأسيسي', icon: '🌱', color: '#085041', sort_order: 20, is_active: true, status: 'active', org_id: O1 },
    { id: C3, name_ar: 'مجلس التسويق', icon: '📣', color: '#085041', sort_order: 30, is_active: true, status: 'active', org_id: O2 },
    { id: C4, name_ar: 'مجلس التشغيل', icon: '⚙', color: '#085041', sort_order: 40, is_active: true, status: 'active', org_id: O2 }],
  portfolios: [
    { id: 'pf_found', key: 'found', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: C1 },
    { id: 'pf_grow', key: 'grow', name_ar: 'محفظة النمو', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 20, council_id: C1 },
    { id: 'pf_start', key: 'start', name_ar: 'محفظة الانطلاق', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: C2 },
    { id: 'pf_camp', key: 'camp', name_ar: 'محفظة الحملات', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: C3 },
    { id: 'pf_serv', key: 'serv', name_ar: 'محفظة الخدمات', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: C4 }],
  concepts: [{ id: 'c_lead', name: 'خط القيادات', entity_type: 'مفهوم', portfolio_id: 'pf_found', council_id: C1, is_active: true },
    { id: 'c_grow', name: 'خط الشراكات', entity_type: 'مفهوم', portfolio_id: 'pf_grow', council_id: C1, is_active: true, status: 'archived' },
    { id: 'c_start', name: 'خط الانطلاق', entity_type: 'مفهوم', portfolio_id: 'pf_start', council_id: C2, is_active: true }],
  products: [], initiatives: [{ id: 'w_partners', name: 'مبادرة الشركاء', entity_type: 'مبادرة', parent_id: 'c_grow', is_active: true, status: 'active' }],
  projects: [
    { id: 'w_pm', name: 'إدارة المشاريع للقادة', entity_type: 'مشروع', parent_id: 'c_lead', is_active: true, status: 'paused' },
    { id: 'w_guide', name: 'دليل الحوكمة', entity_type: 'مشروع', parent_id: 'c_lead', is_active: true, status: 'active' },
    { id: 'w_launch', name: 'ملتقى الانطلاق السنوي', entity_type: 'مشروع', parent_id: 'c_start', is_active: true, status: 'active' },
    { id: 'w_old', name: 'دراسة سوق قديمة', entity_type: 'مشروع', parent_id: 'c_lead', is_active: true, deleted_at: '2026-12-25T16:50:00Z' }],
  individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [], project_phases: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }],
  audit_log: [{ id: 1, action: 'create', summary_ar: 'إضافة مشروع «دليل الحوكمة»', created_at: '2026-12-26T09:00:00Z' }, { id: 2, action: 'reorder', summary_ar: 'إعادة ترتيب 3 محافظ', created_at: '2026-12-25T09:00:00Z' }]
};
const NAMES = Object.fromEntries([['wb_orgs', 'orgs'], ['wb_councils', 'councils'], ['wb_portfolios', 'portfolios']].flatMap(([t, k]) => FIXTURE[k].map(r => [`${t}:${r.id}`, r.name_ar]))
  .concat([...FIXTURE.projects, ...FIXTURE.initiatives].map(r => [`wb_items:${r.id}`, r.name])));
const nm = (t, x) => (x ? NAMES[`${t}:${x}`] || null : null);
const PLACE = { pm: [O1, C1, 'pf_found', 'w_pm'], guide: [O1, C1, 'pf_found', 'w_guide'], partners: [O1, C1, 'pf_grow', 'w_partners'], launch: [O1, C2, 'pf_start', 'w_launch'], old: [O1, C1, 'pf_found', 'w_old'],
  found: [O1, C1, 'pf_found', null], grow: [O1, C1, 'pf_grow', null], exec: [O1, C1, null, null], start: [O1, C2, 'pf_start', null], fcouncil: [O1, C2, null, null], camp: [O2, C3, 'pf_camp', null], serv: [O2, C4, 'pf_serv', null], cmo: [O2, null, null, null], none: [null, null, null, null] };

export function buildEvents() {
  const out = [], base = new Date(NOW).getTime();
  let seq = 90000;
  /* at: دقائق قبل NOW */
  const add = (min, who, ev, table, place, name, d = {}, rest = {}) => {
    const p = PLACE[place] || PLACE.none, c = { id: --seq, at: new Date(base - min * 60000).toISOString(), ...PEOPLE[who], ev, table, src: PEOPLE[who].actor ? 'user' : 'system', err: null, hidden: false,
      action: ev === 'add' ? 'INSERT' : ev === 'signin' || ev === 'export' ? 'APP' : 'UPDATE', cut: [], trashed: null, subject: null, subject_person: null, row: `${table}_${seq}`, branch: 'place', d, refs: {}, name,
      org: p[0], council: p[1], portfolio: p[2], item: p[3], place: [nm('wb_orgs', p[0]), nm('wb_councils', p[1]), nm('wb_portfolios', p[2]), nm('wb_items', p[3])], ...rest };
    c.op = rest.op || `i:${c.id}`;
    out.push(c);
    return c;
  };
  /* اليوم */
  add(8, 'owner', 'edit', 'wb_items', 'pm', 'إدارة المشاريع للقادة', { status: ['active', 'paused'], owner_individual_id: [null, 'ind_9'], end_date: ['2026-12-31', '2027-02-15'] },
    { row: 'w_pm', refs: { owner_individual_id: [null, 'سالم الأحمد'] } });
  add(95, 'salem', 'complete', 'wb_tasks', 'pm', 'مراجعة عقد المدرّبين', { done: [false, true] });
  add(227, 'owner', 'perm', 'wb_council_access', 'exec', null, { user_id: [null, PEOPLE.salem.actor], council_id: [null, C1], role: [null, 'editor'] },
    { action: 'INSERT', branch: 'access', portfolio: null, item: null, subject: PEOPLE.salem.who, subject_person: PEOPLE.salem.person, refs: { council_id: [null, 'المجلس التنفيذي'], user_id: [null, PEOPLE.salem.who] } });
  add(270, 'owner', 'archive', 'wb_items', 'partners', 'مبادرة الشركاء', { status: ['active', 'archived'] }, { op: 'op_archive_partners', row: 'w_partners', d: { status: ['active', 'archived'], entity_type: ['initiative', 'initiative'] } });
  for (let i = 0; i < 6; i++) add(270, 'owner', 'archive', 'wb_tasks', i < 2 ? 'partners' : 'launch', `متابعة الشريك ${['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'][i]}`, { status: ['active', 'archived'] }, { op: 'op_archive_partners' });
  add(399, 'editor', 'export', 'app', 'none', null, { what: [null, 'council_board'], format: [null, 'csv'], rows: [null, 48] }, { src: 'app', branch: 'access' });
  add(431, 'editor', 'signin', 'app', 'none', null, {}, { src: 'app', branch: 'access' });
  add(505, 'noura', 'move', 'wb_items', 'launch', 'ملتقى الانطلاق السنوي', { portfolio_override_id: ['pf_grow', 'pf_start'] }, { row: 'w_launch', refs: { portfolio_override_id: ['محفظة النمو', 'محفظة الانطلاق'] } });
  add(610, 'faisal', 'add', 'wb_risks', 'launch', 'تأخر اعتماد موقع الملتقى', { title: [null, 'تأخر اعتماد موقع الملتقى'], status: [null, 'open'], due: [null, '2027-01-10'] });
  add(640, 'faisal', 'add', 'wb_tasks', 'none', null, {}, { hidden: true, branch: undefined, row: undefined, name: undefined, place: undefined, d: undefined, refs: undefined });
  /* أمس وما قبله */
  add(1500, 'owner', 'delete', 'wb_items', 'old', 'دراسة سوق قديمة', { deleted_at: [null, '2026-12-25T16:50:00Z'] }, { row: 'w_old' });
  add(1560, 'noura', 'edit', 'wb_project_phases', 'pm', 'التصميم التنفيذي', { start_date: ['2026-12-20', '2026-12-27'], end_date: ['2027-01-10', '2027-01-20'] });
  add(1600, 'noura', 'edit', 'wb_items', 'guide', 'دليل الحوكمة', { description: ['مسودة أولى.', 'دليل يشرح أدوار المجالس ودورة القرار والتصعيد، '.repeat(5).trim() + '…'] }, { row: 'w_guide', cut: ['description'], long: { description: ['مسودة أولى.', 'دليل يشرح أدوار المجالس ودورة القرار والتصعيد، '.repeat(9) + 'والنهاية الكاملة للنص.'] } });
  add(1750, 'system', 'delete', 'wb_items', 'found', 'مشروع تجريبي', { name: ['مشروع تجريبي', null], entity_type: ['project', null] }, { action: 'DELETE', src: 'auto', row: 'w_gone', trashed: { at: '2026-11-25T10:00:00Z', ...PEOPLE.owner } });
  add(1800, 'owner', 'edit', 'wb_settings', 'none', null, { value: [30, 60] }, { row: 'trash_retention_days', branch: 'settings' });
  add(1900, 'salem', 'add', 'wb_individuals', 'none', 'ريم العتيبي', { name_ar: [null, 'ريم العتيبي'], mobile: [null, '[محجوب]'] }, { branch: 'people' });
  add(2000, 'owner', 'perm', 'wb_council_access', 'exec', null, { role: ['viewer', 'proposer'] }, { branch: 'access', subject: PEOPLE.noura.who, subject_person: PEOPLE.noura.person });
  add(2050, 'owner', 'perm', 'wb_council_access', 'fcouncil', null, { role: ['viewer', 'editor'] }, { branch: 'access', subject: PEOPLE.faisal.who, subject_person: PEOPLE.faisal.person });
  const W = [['pm', 'wb_items', 'w_pm', 'إدارة المشاريع للقادة'], ['guide', 'wb_items', 'w_guide', 'دليل الحوكمة'], ['launch', 'wb_items', 'w_launch', 'ملتقى الانطلاق السنوي']];
  const T = ['إعداد جدول الاجتماعات', 'مراجعة ميزانية الربع', 'اعتماد قائمة المدعوين', 'تحديث لوحة المؤشرات', 'صياغة خطاب الشركاء', 'زيارة موقع الفعالية', 'مواءمة خطة التدريب', 'إغلاق ملاحظات المراجعة'];
  const who = ['salem', 'noura', 'owner', 'faisal', 'salem', 'noura', 'editor'];
  for (let i = 0; i < 300; i++) {
    const min = 2100 + i * 121 + (i % 7) * 13, w = W[i % 3], p = who[i % who.length], t = T[i % T.length];
    if (i % 5 === 0) add(min, p, 'complete', 'wb_tasks', w[0], t, { done: [false, true] });
    else if (i % 5 === 1) add(min, p, 'edit', 'wb_items', w[0], w[3], { progress: [i % 90, (i % 90) + 10] }, { row: w[2] });
    else if (i % 5 === 2) add(min, p, 'add', 'wb_tasks', w[0], t, { title: [null, t], due: [null, '2027-01-15'] });
    else if (i % 5 === 3) add(min, p, 'edit', 'wb_portfolios', ['camp', 'serv', 'start', 'grow'][i % 4], ['محفظة الحملات', 'محفظة الخدمات', 'محفظة الانطلاق', 'محفظة النمو'][i % 4], { description: ['نبذة سابقة', 'نبذة محدّثة'] });
    else add(min, p, 'signin', 'app', 'none', null, {}, { src: 'app', branch: 'access' });
  }
  /* قبل 200 يوم: لا يظهر إلا بالبحث في كل السجل */
  add(200 * 1440, 'owner', 'add', 'wb_items', 'found', 'مشروع البذرة الأولى', { name: [null, 'مشروع البذرة الأولى'], entity_type: [null, 'project'] }, { row: 'w_seed' });
  return out;
}

/* يُحقن في الصفحة: يضع دوال القراءة على المحوّل. window.__log يغيّر السلوك أثناء الفحص */
export function installFake({ events, names, users, since }) {
  const L = window.__log = { events, calls: [], delay: {}, fail: {}, partial: 0, lost: 0, since };
  const norm = (s) => String(s ?? '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase();
  const inNode = (c, n) => !n || (c.hidden ? n.b === 'tasks' && Object.keys(n).length === 1 : Object.entries(n).every(([k, v]) => (({ b: c.branch, o: c.org, c: c.council, p: c.portfolio, w: c.item })[k] ?? null) === v));
  const rows = (f, node = true) => L.events.filter(c => c.at >= new Date(f.from).toISOString() && c.at < new Date(f.to).toISOString()
    && (!f.who || f.who.includes(c.actor || 'system')) && (!f.ev || f.ev.includes(c.ev))
    && (!f.q || (!c.hidden && [c.name, c.who, c.person, c.subject, c.subject_person, ...(c.place || [])].some(x => norm(x).includes(norm(f.q))))) && (!node || inNode(c, f.node)))
    .sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id);
  const card = (c, full = false) => { const { op, long, ...r } = c; return JSON.parse(JSON.stringify(full && long ? { ...r, d: { ...r.d, ...long }, cut: [] } : r)); };
  const before = (r, cur) => !cur || r.at < cur.at || (r.at === cur.at && r.id < cur.id);
  const wait = async (name, arg, signal) => {
    L.calls.push([name, JSON.parse(JSON.stringify(arg))]);
    const ms = typeof L.delay[name] === 'function' ? L.delay[name](arg) : L.delay[name] || 0;
    if (ms) await new Promise(r => setTimeout(r, ms));
    if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    if (L.fail[name]) throw Object.assign(new Error('fake'), L.fail[name]);
  };
  const day = (at) => new Date(new Date(at).getTime() + 3 * 3600e3).toISOString().slice(0, 10);
  const tally = (xs, k) => xs.reduce((o, x) => { o[k(x)] = (o[k(x)] || 0) + 1; return o; }, {});
  const a = window.__manzuma.store.adapter;
  a.auditSummary = async (f, { signal } = {}) => {
    await wait('summary', f, signal);
    const all = rows(f, false), r = rows(f), tree = new Map(), people = new Map();
    for (const c of all) { const k = JSON.stringify(c.hidden ? ['tasks', null, null, null, null] : [c.branch, c.org, c.council, c.portfolio, c.item]); tree.set(k, (tree.get(k) || 0) + 1); }
    for (const c of r) { const p = people.get(c.actor) || { actor: c.actor, who: c.who, person: c.person, owner: c.owner, n: 0, last: c.at }; p.n++; people.set(c.actor, p); }
    return { tree: [...tree].map(([k, n]) => [...JSON.parse(k), n]), names, people: [...people.values()].sort((x, y) => y.n - x.n), days: tally(r, c => day(c.at)), total: r.length, since: L.since, partial: L.partial, lost: L.lost };
  };
  a.auditLines = async (f, cur = null, { limit = 50, signal } = {}) => {
    await wait('lines', { f, cur }, signal);
    const by = new Map();
    for (const c of rows(f)) (by.get(c.op) || by.set(c.op, []).get(c.op)).push(c);
    return [...by.values()].map(cs => ({ at: cs[0].at, id: Math.max(...cs.map(c => c.id)), cs })).filter(g => before(g, cur)).slice(0, limit).map(({ at, id, cs }) => {
      const main = cs.find(c => c.table === 'wb_items') || cs[0];
      return { ...card(main), at, op: main.op, n: cs.length, cur_id: id, n_all: L.events.filter(c => c.op === main.op).length, kinds: cs.length > 1 ? tally(cs, c => c.table) : null, evs: cs.length > 1 ? tally(cs, c => c.ev) : null };
    });
  };
  a.auditEvents = async (f, op = null, cur = null, { limit = 100, signal } = {}) => {
    await wait('events', { f, op, cur }, signal);
    const src = op ? L.events.filter(c => c.op === op).sort((x, y) => y.at.localeCompare(x.at) || y.id - x.id) : rows(f);
    return src.filter(c => before(c, cur)).slice(0, limit).map(c => card(c, true));
  };
  a.auditAppEvent = async (kind, what, format, n) => { L.calls.push(['app', [kind, what, format, n]]); return true; };
  a.listUsers = async () => users;
}
export const fakeArgs = () => ({ events: buildEvents(), names: NAMES, since: '2026-11-20T08:00:00Z', users: Object.values(PEOPLE).filter(p => p.actor).map(p => ({ user_id: p.actor, email: p.who, role: p.owner ? 'owner' : 'editor' })) });
