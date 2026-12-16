/* v6.68: إشعارات الدفع — النموذج النقي (js/push-model.js وتوأمه في _shared، ونسخة sw.js) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as M from '../js/push-model.js';
import { count } from '../js/ar.js';
import { planTaskSignals } from '../js/health-model.js';
import { deriveCouncil, actionState } from '../js/decisions-model.js';
import { deriveScope } from '../js/scope-sync.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
/* 2026-12-02 10:00 بالرياض = 07:00 UTC */
const NOW = Date.parse('2026-12-02T07:00:00Z');
const TODAY = '2026-12-02';

const snap = () => ({
  portfolios: [
    { id: 'pf_g', name_ar: 'محفظة النمو', council_id: 'c1' },
    { id: 'pf_x', name_ar: 'التأسيس', council_id: 'c2' }],
  concepts: [{ id: 'k1', portfolio_id: 'pf_g' }, { id: 'k2', portfolio_id: 'pf_x', council_id: 'c2' }],
  items: [
    { id: 'i1', name: 'منصة البيانات', parent_id: 'k1', orbit_decision: 'اعتماد الميزانية؟', planner_project_id: 'pl1' },
    { id: 'i2', name: 'تطبيق الجوال', parent_id: 'k1', planner_project_id: 'pl2' },
    { id: 'i3', name: 'مشروع خارجي', parent_id: 'k2', orbit_decision: 'اختيار المورد', planner_project_id: 'pl3' },
    { id: 'i4', name: 'فرعي', parent_item_id: 'i1' }],
  decisions: [
    { id: 'd1', item_id: 'i1', council_id: 'c1', action: 'إعداد العرض', action_owner_id: 'u_m', action_due: TODAY, decided_at: '2026-12-02T05:00:00Z' },
    { id: 'd2', item_id: 'i1', council_id: 'c1', action: 'مراجعة العقد', action_owner_id: 'u_m', action_due: '2026-11-28', decided_at: '2026-11-20T05:00:00Z' },
    { id: 'd3', item_id: 'i1', council_id: 'c1', action: 'لغيره', action_owner: 'u_m', action_owner_id: 'u_other', action_due: TODAY },
    { id: 'd4', item_id: 'i1', council_id: 'c1', action: 'منجز', action_owner_id: 'u_m', action_due: '2026-11-01', action_done_at: '2026-11-02' },
    { id: 'd5', item_id: 'i3', council_id: 'c2', action: 'في مجلس لا يراه', action_owner_id: 'u_m', action_due: '2026-11-01' },
    { id: 'd6', item_id: 'i1', council_id: 'c1', action: 'مُصحَّح', action_owner_id: 'u_m', action_due: '2026-11-01' },
    { id: 'd7', item_id: 'i1', council_id: 'c1', supersedes_id: 'd6', outcome: 'تصحيح' }],
  plans: [
    { id: 'pl1', data: { tasks: [
      { id: 't1', name: 'حرجة متأخرة', critical: true, finish: '2026-11-30', percent: 20 },
      { id: 't2', name: 'غير حرجة', finish: '2026-11-30' },
      { id: 't3', name: 'حرجة منجزة', critical: true, finish: '2026-11-30', percent: 100 },
      { id: 't4', name: 'ملخص', critical: true, finish: '2026-11-30', level: 0 },
      { id: 't5', name: 'تحت الملخص', critical: true, finish: '2026-11-29', level: 1 },
      { id: 't6', name: 'حرجة اليوم', critical: true, finish: TODAY }] } },
    { id: 'pl2', data: { tasks: [{ id: 'a', name: 'ثانية', critical: true, finish: '2026-11-01' }, { id: 'b', name: 'ثالثة', critical: true, finish: '2026-11-02' }] } },
    { id: 'pl3', data: { tasks: [{ id: 'z', name: 'لا يراها', critical: true, finish: '2026-11-01' }] } }],
  proposals: [{ id: 'p1', status: 'pending', summary_ar: 'إضافة مشروع' }, { id: 'p2', status: 'approved' }]
});
const owner = { id: 'u_o', isOwner: true, councils: {} };
const editor = { id: 'u_m', isOwner: false, councils: { c1: 'editor' } };
const viewer = { id: 'u_v', isOwner: false, councils: { c1: 'viewer' } };
const outsider = { id: 'u_x', isOwner: false, councils: {} };
const types = (evs) => evs.map(e => e.type);

test('توأم الخادم مطابق لملف التطبيق', () => {
  assert.equal(read('js/push-model.js'), read('supabase/functions/_shared/push-model.js'), 'انسخ js/push-model.js إلى supabase/functions/_shared/');
});

test('push-model يعتمد فقط على قارئ الموطن المشترك الخالي من تبعيات الواجهة', () => {
  assert.deepEqual(read('js/push-model.js').match(/^import .+$/gm), ["import { rawHomeContext, resolveHome } from './hierarchy-model.js';"]);
  assert.doesNotMatch(read('js/hierarchy-model.js'), /^\s*import\s/m);
});

test('من يُشعَر بماذا: المالك، والمحرر في مجلسه، والمشاهد، ومن لا مجلس له', () => {
  const o = M.eventsFor(owner, snap(), NOW);
  assert.ok(o.some(e => e.type === 'decision_pending' && e.itemId === 'i1'));
  assert.ok(o.some(e => e.type === 'decision_pending' && e.itemId === 'i3'), 'المالك يرى كل المجالس');
  assert.equal(o.filter(e => e.type === 'proposal_pending').length, 1, 'المقترح المنتظر وحده');
  assert.ok(!o.some(e => e.type.startsWith('action')), 'التكليف لصاحبه فقط');

  const m = M.eventsFor(editor, snap(), NOW);
  assert.deepEqual(m.filter(e => e.type === 'decision_pending').map(e => e.itemId), ['i1'], 'المجلس غير المرئي مستبعد');
  assert.ok(!types(m).includes('proposal_pending'), 'المقترحات للمالك');
  assert.deepEqual(m.filter(e => e.type === 'action_assigned').map(e => e.decisionId), [], 'المستحق يغني عن «أُسند» لنفس التكليف');
  const d1due = m.find(e => e.type === 'action_due' && e.decisionId === 'd1');
  assert.ok(d1due.alsoKeys.some(k => k.startsWith('action_assigned:d1')), 'ويُسجَّل مفتاح «أُسند» معه');
  assert.deepEqual(m.filter(e => e.type === 'action_due').map(e => e.decisionId).sort(), ['d1', 'd2'], 'لغيره ومنجز وغير مرئي ومُصحَّح خارجها');
  assert.deepEqual(m.filter(e => e.type === 'task_critical_late').map(e => e.title).sort(), ['ثالثة', 'ثانية', 'حرجة متأخرة', 'تحت الملخص'].sort());

  const v = M.eventsFor(viewer, snap(), NOW);
  assert.deepEqual(v, [], 'المشاهد لا يحسم ولا يتابع الخطط');
  assert.deepEqual(M.eventsFor(outsider, snap(), NOW), []);
});

test('الاستحقاق متسق مع actionState وحدّ يوم الرياض', () => {
  const s = snap();
  s.decisions = [{ id: 'dx', item_id: 'i1', council_id: 'c1', action: 'غداً', action_owner_id: 'u_m', action_due: '2026-12-03' }];
  /* 20:59 UTC = 23:59 الرياض: غداً ليس مستحقاً */
  assert.equal(M.eventsFor(editor, s, Date.parse('2026-12-02T20:59:00Z')).filter(e => e.type === 'action_due').length, 0);
  /* 21:30 UTC = 00:30 من يوم الرياض التالي: مستحق اليوم */
  const at = Date.parse('2026-12-02T21:30:00Z');
  const ev = M.eventsFor(editor, s, at).find(e => e.type === 'action_due');
  assert.equal(ev.detail, 'مستحق اليوم');
  assert.ok(ev.key.endsWith(':2026-12-03'));
  assert.equal(actionState(s.decisions[0], at), 'soon');
  const late = { ...s.decisions[0], action_due: '2026-11-28' };
  assert.equal(actionState(late, NOW), 'overdue');
  s.decisions = [late];
  assert.equal(M.eventsFor(editor, s, NOW).find(e => e.type === 'action_due').detail, 'متأخر 4 أيام');
});

test('lateCriticalTasks يطابق فرع الحرجة في planTaskSignals', () => {
  for (const p of snap().plans) {
    for (const today of [TODAY, '2026-11-15', '2027-01-01']) {
      assert.equal(M.lateCriticalTasks(p.data, today).length, planTaskSignals(p.data, today).criticalLate, `${p.id} ${today}`);
    }
  }
  assert.deepEqual(M.lateCriticalTasks(null, TODAY), []);
});

test('placeOf يطابق deriveCouncil', () => {
  const s = snap();
  for (const it of s.items) assert.equal(M.placeOf(it.id, s).councilId, deriveCouncil(it.id, s), it.id);
  assert.equal(M.placeOf('i4', s).portfolioId, 'pf_g');
  assert.equal(M.placeOf('nope', s).councilId, null);
});

test('التجميع: ثلاث متأخرة في محفظة واحدة → «3 مهام متأخرة في محفظة النمو»، وواحدة → رسالة مفردة', () => {
  const s = snap();
  s.plans[0].data.tasks = [{ id: 't1', name: 'أولى', critical: true, finish: '2026-11-30' }];
  const evs = M.eventsFor(editor, s, NOW).filter(e => e.type === 'task_critical_late');
  const g = M.groupEvents(evs);
  assert.equal(g.length, 1);
  assert.equal(g[0].body, '3 مهام متأخرة في محفظة النمو');
  assert.equal(g[0].tag, 'task_critical_late:pf_g');
  assert.equal(g[0].keys.length, 3);
  assert.match(g[0].url, /^\/#portfolio\?pf=pf_g/);
  const one = M.groupEvents(evs.slice(0, 1));
  assert.equal(one[0].title, 'مهمة حرجة متأخرة');
  assert.equal(one[0].body, 'أولى · منصة البيانات');
  assert.match(one[0].url, /^\/#item\?id=i1&council=c1&tab=plan$/);
  /* مثنى، ومحفظة اسمها بلا «محفظة» */
  const two = M.groupEvents([{ ...evs[0], portfolioName: 'التأسيس' }, { ...evs[1], portfolioName: 'التأسيس' }]);
  assert.equal(two[0].body, 'مهمتان متأخرتان في محفظة التأسيس');
  const props = M.groupEvents(M.eventsFor(owner, { ...snap(), proposals: [{ id: 'a', status: 'pending' }, { id: 'b', status: 'pending' }, { id: 'c', status: 'pending' }] }, NOW).filter(e => e.type === 'proposal_pending'));
  assert.equal(props[0].body, '3 مقترحات بانتظار الاعتماد');
  assert.equal(props[0].url, '/#admin?modal=proposals');
});

test('ساعات الهدوء 22:00–07:00 بتوقيت الرياض', () => {
  const p = M.DEFAULT_PREFS;
  const at = (hhmm) => Date.parse(`2026-12-02T${hhmm}:00Z`) - 3 * 3600000;   /* وقت الرياض → UTC */
  assert.equal(M.inQuietHours(p, at('21:59')), false);
  assert.equal(M.inQuietHours(p, at('22:00')), true);
  assert.equal(M.inQuietHours(p, at('23:30')), true);
  assert.equal(M.inQuietHours(p, Date.parse('2026-12-02T03:59:00Z')), true);   /* 06:59 */
  assert.equal(M.inQuietHours(p, Date.parse('2026-12-02T04:00:00Z')), false);  /* 07:00 */
  assert.equal(M.inQuietHours({ quiet_start: '09:00', quiet_end: '09:00' }, at('09:00')), false, 'البداية = النهاية: بلا هدوء');
  const day = { quiet_start: '13:00', quiet_end: '15:00' };
  assert.equal(M.inQuietHours(day, at('14:00')), true);
  assert.equal(M.inQuietHours(day, at('15:00')), false);
  assert.equal(M.inQuietHours(day, at('23:00')), false);
  assert.equal(M.nextAllowedAt(p, at('23:30')), '2026-12-03T04:00:00.000Z');
  assert.equal(M.nextAllowedAt(p, at('12:00')), new Date(at('12:00')).toISOString());
  assert.equal(M.minutesInTz(Date.parse('2026-12-02T21:30:00Z')), 30);
  assert.equal(M.minutesInTz(Date.parse('2026-12-02T12:00:00Z'), 'UTC'), 720);
});

test('مفاتيح منع التكرار', () => {
  assert.equal(M.dedupeKey('action_due', 'd1', TODAY), 'action_due:d1:2026-12-02');
  assert.equal(M.dedupeKey('proposal_pending', 'p1', TODAY), 'proposal_pending:p1');
  assert.equal(M.dedupeKey('action_assigned', 'd1', TODAY, 'u'), 'action_assigned:d1:u');
  const k1 = M.eventsFor(owner, snap(), NOW).find(e => e.type === 'decision_pending').key;
  assert.equal(M.eventsFor(owner, snap(), NOW + 3600000).find(e => e.type === 'decision_pending').key, k1, 'ثابت');
  assert.equal(M.eventsFor(owner, snap(), NOW + 3 * 86400000).find(e => e.type === 'decision_pending').key, k1, 'لا يتجدد يومياً');
  const s = snap(); s.items[0].orbit_decision = 'سؤال آخر';
  assert.notEqual(M.eventsFor(owner, s, NOW).find(e => e.type === 'decision_pending').key, k1, 'يتجدد بتغيّر النص');
  const late = M.eventsFor(editor, snap(), NOW).find(e => e.type === 'task_critical_late').key;
  assert.notEqual(M.eventsFor(editor, snap(), NOW + 86400000).find(e => e.type === 'task_critical_late').key, late, 'يومي');
});

test('normalizePrefs وfilterByPrefs', () => {
  const d = M.normalizePrefs(null);
  assert.deepEqual(d, M.DEFAULT_PREFS);
  const p = M.normalizePrefs({ types: { action_due: false, bogus: true }, quiet_start: '23:15:00', quiet_end: 'xx', tz: '' });
  assert.equal(p.types.action_due, false);
  assert.ok(!('bogus' in p.types));
  assert.equal(p.quiet_start, '23:15');
  assert.equal(p.quiet_end, '07:00');
  assert.equal(p.tz, 'Asia/Riyadh');
  const evs = M.eventsFor(editor, snap(), NOW);
  assert.ok(!M.filterByPrefs(evs, p).some(e => e.type === 'action_due'));
  assert.equal(M.filterByPrefs(evs, null).length, evs.length);
});

test('planSends: الهدوء بلا إرسال، والمرسَل سابقاً لا يُعاد', () => {
  const aud = [{ user_id: 'u_m', role: 'editor', councils: { c1: 'editor' } }, { user_id: 'u_o', role: 'owner', councils: {} }];
  const night = Date.parse('2026-12-02T20:00:00Z');   /* 23:00 الرياض */
  const q = M.planSends(aud, new Map(), snap(), new Map(), night);
  assert.ok(q.every(x => x.quiet && !x.groups.length));
  const seeded = new Map([['u_m', new Set([M.SEED_KEY])], ['u_o', new Set([M.SEED_KEY])]]);
  const r = M.planSends(aud, new Map(), snap(), seeded, NOW, { maxGroups: 99 });
  const m = r.find(x => x.userId === 'u_m');
  assert.ok(m.groups.length > 0);
  const all = new Set([M.SEED_KEY, ...m.groups.flatMap(g => g.keys)]);
  const again = M.planSends(aud, new Map(), snap(), new Map([['u_m', all]]), NOW, { maxGroups: 99 });
  assert.equal(again.find(x => x.userId === 'u_m').groups.length, 0);
  for (const g of m.groups) {
    assert.ok(JSON.stringify(g.payload).length < 3000);
    assert.match(g.topic, /^[A-Za-z0-9_-]{1,32}$/);
  }
});

test('الروابط تُفهم في الموجّه وتضبط المجلس (deriveScope)', () => {
  const parse = (url) => { const h = url.split('#')[1]; const [view, q = ''] = h.split('?'); return { view, params: Object.fromEntries(new URLSearchParams(q)) }; };
  const ev = M.eventsFor(editor, snap(), NOW).find(e => e.type === 'decision_pending');
  const { view, params } = parse(ev.url);
  assert.equal(view, 'item');
  assert.equal(params.id, 'i1');
  assert.equal(deriveScope(view, params, { councils: [{ id: 'c1' }] }).councilId, 'c1');
  const pf = parse(M.deepLink({ type: 'task_critical_late', portfolioId: 'pf_g', councilId: 'c1' }));
  assert.equal(pf.view, 'portfolio');
  assert.equal(deriveScope(pf.view, pf.params, { councils: [{ id: 'c1' }] }).councilId, 'c1');
  assert.deepEqual(parse(M.deepLink({ type: 'proposal_pending' })), { view: 'admin', params: { modal: 'proposals' } });
});

test('swClickTarget وpickClient', () => {
  const O = 'https://dash.manzoma.sa';
  assert.equal(M.swClickTarget({ url: '/#item?id=1' }, O), O + '/#item?id=1');
  assert.equal(M.swClickTarget({ url: 'https://evil.com/x' }, O), O + '/');
  assert.equal(M.swClickTarget({ url: '//evil.com/x' }, O), O + '/');
  assert.equal(M.swClickTarget(null, O), O + '/');
  const cs = [{ url: 'https://evil.com/', focused: true }, { url: O + '/#a', visibilityState: 'hidden' }, { url: O + '/#b', focused: true }];
  assert.equal(M.pickClient(cs, O + '/#x').url, O + '/#b');
  assert.equal(M.pickClient([{ url: O + '/#a', visibilityState: 'hidden' }, { url: O + '/#v', visibilityState: 'visible' }], O + '/').url, O + '/#v');
  assert.equal(M.pickClient([{ url: 'https://evil.com/' }], O + '/'), null);
  assert.equal(M.pickClient([], O + '/'), null);
});

test('sw.js: المعالجان ونسختا الدالتين مطابقتان', () => {
  const sw = read('sw.js'), model = read('js/push-model.js');
  const fn = (src, name) => { const m = new RegExp(`(?:export )?(function ${name}\\([\\s\\S]*?\\n})`).exec(src); return m && m[1]; };
  for (const n of ['swClickTarget', 'pickClient']) {
    assert.ok(fn(sw, n), `${n} غير موجودة في sw.js`);
    assert.equal(fn(sw, n), fn(model, n), `${n}: انسخها من js/push-model.js إلى sw.js`);
    const run = new Function(`${fn(sw, n)}; return ${n};`)();
    assert.equal(typeof run, 'function');
  }
  assert.match(sw, /addEventListener\('push'/);
  assert.match(sw, /addEventListener\('notificationclick'/);
  /* تجريب نسخة العامل نفسها */
  const target = new Function(`${fn(sw, 'swClickTarget')}; return swClickTarget;`)();
  assert.equal(target({ url: 'https://evil.com' }, 'https://a.b'), 'https://a.b/');
});

test('pushSettingsState', () => {
  const ios = M.pushSettingsState({ supported: false, ios: true, standalone: false });
  assert.equal(ios.mode, 'ios-install');
  assert.equal(ios.showIosGuide, true);
  assert.equal(ios.canToggle, false);
  assert.equal(M.pushSettingsState({ supported: true, ios: true, standalone: true }).mode, 'off');
  assert.equal(M.pushSettingsState({ supported: false }).mode, 'unsupported');
  assert.equal(M.pushSettingsState({ supported: true, permission: 'denied' }).mode, 'blocked');
  assert.equal(M.pushSettingsState({ supported: true, permission: 'granted', subscribed: true }).mode, 'on');
  assert.equal(M.pushSettingsState({ isOwner: true }).types.length, 8);
  assert.ok(!M.pushSettingsState({ isOwner: false }).types.includes('proposal_pending'));
});

test('صيغ العدد مطابقة لـ ar.count', () => {
  const ns = [0, 1, 2, 3, 5, 10, 11, 12, 100, 101, 103, 111];
  for (const k of ['task', 'decision', 'action', 'day', 'risk']) for (const n of ns) assert.equal(M.countAr(n, k), count(n, k), `${k} ${n}`);
  for (const n of ns) assert.equal(M.countAr(n, 'proposal'), count(n, M.FORMS.proposal));
});

test('riyadhDayISO مطابق لـ riyadhToday', async () => {
  const { riyadhToday } = await import('../js/dates.js');
  for (const t of [NOW, Date.parse('2026-12-02T20:59:59Z'), Date.parse('2026-12-02T21:00:00Z'), Date.parse('2026-12-31T22:00:00Z')]) assert.equal(M.riyadhDayISO(t), riyadhToday(t));
});

test('أول اشتراك: القائم «مرة واحدة» يُسجَّل بلا إرسال، واليومي يُرسل', () => {
  const aud = [{ user_id: 'u_o', role: 'owner', councils: {} }];
  const [first] = M.planSends(aud, new Map(), snap(), new Map(), NOW);
  assert.ok(first.seedKeys.includes(M.SEED_KEY));
  assert.ok(first.seedKeys.some(k => k.startsWith('decision_pending:')));
  assert.ok(first.seedKeys.some(k => k.startsWith('proposal_pending:')));
  assert.ok(!first.groups.some(g => g.keys.some(k => /^(decision_pending|proposal_pending):/.test(k))));
  const [next] = M.planSends(aud, new Map(), snap(), new Map([['u_o', new Set(first.seedKeys)]]), NOW, { maxGroups: 99 });
  assert.equal(next.seedKeys.length, 0);
  assert.ok(!next.groups.some(g => g.keys.some(k => /^(decision_pending|proposal_pending):/.test(k))), 'القائم لا يُعاد');
  const s2 = snap();
  s2.proposals.push({ id: 'p9', status: 'pending', summary_ar: 'جديد' });
  const [later] = M.planSends(aud, new Map(), s2, new Map([['u_o', new Set(first.seedKeys)]]), NOW, { maxGroups: 99 });
  assert.ok(later.groups.some(g => g.keys.includes('proposal_pending:p9')), 'الجديد يُشعَر به');
  assert.ok(M.isDailyKey('action_due:d1:2026-12-02') && !M.isDailyKey('decision_pending:i1:x'));
});

test('السقف: أكثر من 3 مجموعات تُطوى في ملخص واحد إلى «اليوم»', () => {
  const groups = [
    { type: 'task_critical_late', keys: ['a', 'b', 'c'], count: 3 },
    { type: 'action_due', keys: ['d', 'e'], count: 2 },
    { type: 'decision_pending', keys: ['f'], count: 1 },
    { type: 'task_critical_late', keys: ['g'], count: 1 }];
  const [s] = M.capGroups(groups);
  assert.equal(s.url, '/#today');
  assert.deepEqual(s.keys, ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  assert.equal(s.title, '7 تنبيهات جديدة');
  assert.equal(s.body, 'قرار واحد ينتظر، تكليفان مستحقان، 4 مهام متأخرة');
  assert.equal(M.capGroups(groups.slice(0, 3)).length, 3);
  const aud = [{ user_id: 'u_m', role: 'editor', councils: { c1: 'editor' } }];
  const [r] = M.planSends(aud, new Map(), snap(), new Map([['u_m', new Set([M.SEED_KEY])]]), NOW, { maxGroups: 1 });
  assert.equal(r.groups.length, 1);
  assert.equal(r.groups[0].payload.url, '/#today');
});

test('التمييز والصفة بعد 11 فأكثر، والفعل يتبع العدد، و«عنصر»', () => {
  assert.equal(M.adj(11, ['جديد', 'جديدان', 'جديدة', 'جديداً']), 'جديداً');
  assert.equal(M.adj(5, ['أُسند', 'أُسندا', 'أُسندت', 'أُسند']), 'أُسندت');
  assert.equal(M.adj(1, ['أُسند', 'أُسندا', 'أُسندت', 'أُسند']), 'أُسند');
  assert.equal(M.adj(2, ['أُسند', 'أُسندا', 'أُسندت', 'أُسند']), 'أُسندا');
  assert.equal(M.adj(103, ['a', 'b', 'c', 'd']), 'c');
  const many = Array.from({ length: 11 }, (_, i) => ({ type: 'action_assigned', key: 'k' + i, itemId: 'x' + i, portfolioId: 'pf', portfolioName: 'النمو' }));
  assert.equal(M.groupEvents(many)[0].body, '11 تكليفاً جديداً أُسند إليك في محفظة النمو');
  const due = Array.from({ length: 12 }, (_, i) => ({ type: 'action_due', key: 'k' + i, itemId: 'x' + i }));
  assert.equal(M.groupEvents(due)[0].body, '12 تكليفاً مستحقاً أو متأخراً');
  assert.equal(M.countAr(3, 'item'), '3 عناصر');
});

/* v6.69: دورة الحياة في الإشعارات (PMO-1/PMO-2/PM-1/T1/SEC-2) */
import { lifeOf } from '../js/lifecycle-model.js';
const withLife = (mut) => { const s = snap(); mut(s); return { s, life: lifeOf({ councils: s.councils, portfolios: s.portfolios, concepts: s.concepts }) }; };
test('v6.69: محفظة مؤرشفة لا تُطلق قراراً ولا مهمة حرجة ولا تكليفاً', () => {
  const { s, life } = withLife(x => { x.portfolios[0].status = 'archived'; });
  const evs = M.eventsFor(editor, s, NOW, { life });
  assert.deepEqual(evs.filter(e => e.itemId === 'i1' || e.itemId === 'i2' || e.itemId === 'i4'), []);
  const base = M.eventsFor(editor, snap(), NOW, { life: lifeOf({}) });
  assert.ok(base.some(e => e.type === 'decision_pending'), 'بلا أرشفة يبقى الإشعار');
});
test('v6.69: عنصر مؤرشف مباشرة، أو خط في المحذوفات', () => {
  let { s, life } = withLife(x => { x.items[0].status = 'archived'; });
  assert.equal(M.eventsFor(editor, s, NOW, { life }).filter(e => e.itemId === 'i1').length, 0);
  ({ s, life } = withLife(x => { x.concepts[0].status = 'archived'; }));
  assert.equal(M.eventsFor(editor, s, NOW, { life }).filter(e => e.itemId === 'i2').length, 0);
});
test('v6.69: الموقوف خارج تذكير المهام الحرجة المتأخرة', () => {
  const { s, life } = withLife(x => { x.portfolios[0].status = 'paused'; });
  const evs = M.eventsFor(editor, s, NOW, { life });
  assert.equal(evs.filter(e => e.type === 'task_critical_late').length, 0);
  assert.ok(evs.some(e => e.type === 'decision_pending'), 'القرار المنتظر يصل الموقوف');
});
test('v6.69: تكليف في مجلس محذوف (دُمج) لا يُشعَر', () => {
  const s = snap(); s.councils = [{ id: 'c1', deleted_at: '2026-12-01' }];
  s.items = s.items.filter(i => i.id !== 'i1'); s.decisions.forEach(d => { d.item_id = null; });
  assert.equal(M.eventsFor(editor, s, NOW).filter(e => e.type.startsWith('action')).length, 0);
});
test('v6.69: push-send تقرأ أعمدة دورة الحياة وتمرّر life', () => {
  const src = read('supabase/functions/push-send/index.ts');
  assert.match(src, /status,archived_at,deleted_at/);
  assert.match(src, /wb_councils/);
  assert.match(src, /planSends\([^)]*\{ life \}\)/);
});

/* v6.70: المخاطر */
test('v6.70: risk_red مرة يوم تحوّله، و risk_review يوم موعده، والمؤرشف والموقوف خارجها', () => {
  const s = snap();
  s.risks = [
    { id: 'r1', item_id: 'i2', title: 'تأخر المورد', likelihood: 4, impact: 4, score: 16, status: 'open', red_since: '2026-12-02T05:00:00Z' },
    { id: 'r2', item_id: 'i2', title: 'قديم', score: 20, status: 'open', red_since: '2026-11-20T05:00:00Z', review_date: TODAY },
    { id: 'r3', item_id: 'i2', title: 'مغلق', score: 20, status: 'closed', red_since: '2026-12-02T05:00:00Z', review_date: TODAY },
    { id: 'r4', item_id: 'i3', title: 'مجلس آخر', score: 20, status: 'open', red_since: '2026-12-02T05:00:00Z' }];
  const ev = M.eventsFor(editor, s, NOW).filter(e => e.type.startsWith('risk'));
  assert.deepEqual(ev.map(e => `${e.type}:${e.riskId}`).sort(), ['risk_red:r1', 'risk_review:r2']);
  const red = ev.find(e => e.type === 'risk_red');
  assert.equal(red.key, 'risk_red:r1:2026-12-02');
  assert.match(red.title, /^خطر أحمر: تأخر المورد — تطبيق الجوال/);
  assert.match(red.url, /tab=finance/);
  assert.equal(ev.find(e => e.type === 'risk_review').key, 'risk_review:r2:2026-12-02');
  /* اليوم التالي: الأحمر لا يتكرر */
  assert.equal(M.eventsFor(editor, s, NOW + 86400000).filter(e => e.type === 'risk_red').length, 0);
  /* المشاهد لا يُشعَر */
  assert.equal(M.eventsFor(viewer, s, NOW).filter(e => e.type.startsWith('risk')).length, 0);
  /* المؤرشف والموقوف */
  const life = (st) => ({ isLive: (tb, r) => !(r.id === 'i2' && st === 'archived'), isPaused: (tb, r) => r.id === 'i2' && st === 'paused' });
  assert.equal(M.eventsFor(editor, s, NOW, { life: life('archived') }).filter(e => e.type.startsWith('risk')).length, 0);
  assert.equal(M.eventsFor(editor, s, NOW, { life: life('paused') }).filter(e => e.type.startsWith('risk')).length, 0);
  assert.equal(M.normalizePrefs({}).types.risk_red, true);
  assert.equal(M.normalizePrefs({}).types.risk_review, true);
});
