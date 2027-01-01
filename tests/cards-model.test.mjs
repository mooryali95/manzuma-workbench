/* v6_118 · خطة 2027: نموذج «البطاقات» في المكتب، وقاعدة التأخر الواحدة، والنسخة الاحتياطية، والقراءة في «القيادة» */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cardItems, cardPicks, cardView, daysPanel, dayWhere, daysSeen, findPeople, firstName, linkEnd, linkLine, linkMessage, membersPanel, memberRow, officeModel, pendingGate, personCards, portfolioLine, reqCount, waitingOf, withoutCards } from '../js/cards-model.js';
import { phaseDoneOn, runCard, visibleCards } from '../js/cards-local.js';
import { latePhase, phasesLateOf } from '../js/metrics.js';
import { milestoneVariance } from '../js/gates-model.js';
import { nextMilestone } from '../js/works-table-model.js';
import { rollupTree } from '../js/baseline-model.js';
import { NEW_TABLES, INSERT_ONLY, RESTORE_AFTER, restoreShape } from '../js/data/realtime-tables.js';
import { leadReadOnly } from '../js/nav-model.js';
import { SENSITIVE_METHODS, SENSITIVE_REASON } from '../js/outbox-model.js';
import { copyFields } from '../js/library-model.js';
import { cardTies } from '../js/resources-actions.js';
import { whereOf } from '../js/resources-model.js';
import { setPeople, wantOf } from '../js/cards-actions.js';

const AT = '2027-01-09T09:00:00.000Z', today = '2027-01-11', src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const base = () => ({ features: { cards: true, councilSeats: true },
  councils: [{ id: 'c', name_ar: 'مجلس أ', seat_count: 3, status: 'active', is_active: true }], portfolios: [{ id: 'pf', council_id: 'c' }], brands: [{ id: 'b', name: 'براند أ' }], concepts: [], products: [], initiatives: [],
  individuals: [{ id: 'p1', name_ar: 'د. عبد الله الأول' }, { id: 'p2', name_ar: 'سعد الثاني' }],
  council_seats: [{ id: 's1', council_id: 'c', seat_no: 1, title: 'رئيس', individual_id: 'p2', status: 'invited' }],
  projects: [{ id: 'w', name: 'عمل', card_type: 'brand', brand_id: 'b', portfolio_id: 'pf', portfolio_override_id: 'pf', council_id: 'c', is_active: true }, { id: 'x', name: 'عادي', is_active: true }, { id: 'z', name: 'مؤرشف', card_type: 'project', archived_at: AT }],
  project_phases: [{ id: 'g1', item_id: 'w', name_ar: 'تجهيز', start_date: '2027-01-01', end_date: '2027-01-10', status: 'not_started', reported_on: '2027-01-09', sort_order: 1 }, { id: 'g2', item_id: 'w', name_ar: 'انعقاد', start_date: '2027-02-01', end_date: '2027-02-28', status: 'not_started', sort_order: 2 }],
  card_people: [{ id: 'cp', item_id: 'w', individual_id: 'p1', role: 'main' }],
  card_reqs: [{ id: 'rm', item_id: 'w', kind: 'members', title: 'الأعضاء', phase_id: 'g1', council_id: 'c', needed: null, sort_order: 1 }, { id: 'rd', item_id: 'w', kind: 'dates', title: 'الموعد', phase_id: 'g2', sort_order: 2 }, { id: 'rl', item_id: 'w', kind: 'list', title: 'القائمة', phase_id: null, needed: 2, sort_order: 3 }],
  card_entries: [{ id: 'e1', req_id: 'rm', item_id: 'w', person_id: 'p1', state: 'proposed', name: 'سعد الثاني', title: 'رئيس', stage: 'agreed', created_at: AT }, { id: 'e2', req_id: 'rm', item_id: 'w', person_id: 'p1', state: 'proposed', name: 'اسم جديد', title: null, stage: 'named', created_at: AT },
    { id: 'd2', req_id: 'rd', item_id: 'w', person_id: 'p1', state: 'proposed', value_on: '2027-03-02', created_at: AT }, { id: 'd1', req_id: 'rd', item_id: 'w', person_id: 'p1', state: 'proposed', value_on: '2027-02-10', value_text: 'عصراً', created_at: AT },
    { id: 'l1', req_id: 'rl', item_id: 'w', person_id: 'p1', state: 'recorded', name: 'دولة', created_at: AT }],
  card_updates: [{ id: 'u', item_id: 'w', person_id: 'p1', channel: 'link', at: AT, done: 'تم كذا', blocker: 'سر العائق', blocker_with: 'office', recs: [], gate_id: 'g1', gate_name: 'تجهيز', gate_on: '2027-01-08', gate_since: '2027-01-09', gate_state: 'pending' }], card_links: [] });
const owner = { me: 'u1', owner: true, write: () => true, see: () => true };
const view = (s) => cardView(s, s.projects[0]), reqOf = (s, id) => view(s).reqs.find(r => r.id === id);

test('البطاقات: الأعمال الحية ذات النوع وحدها، واسم البراند من البراند', () => {
  const s = base(); assert.deepEqual(cardItems(s).map(c => c.row.id), ['w']); assert.equal(view(s).name, 'براند أ');
});
test('المكتب: الكتل واللوحة الجانبية، والنطاق، ومن حُذف كأنه لا أحد', () => {
  const s = base(), m = officeModel(s, { today });
  assert.equal(m.meeting, '2027-01-12'); assert.equal(m.blocks[0].updated, true); assert.equal(m.orphans.length, 0);
  assert.deepEqual(m.side.pending.map(p => p.text), ['إغلاق «تجهيز» في براند أ', 'اسمان في براند أ', 'يومان مقترحان في براند أ']);
  assert.equal(officeModel(s, { today, f: { pf: ['غيرها'] } }).outside, 1);
  assert.deepEqual(officeModel(s, { today, canWrite: () => false }).side.pending.length, 0, 'من لا يكتب لا يُعدّ له ما لا يراه');
  s.individuals[0].deleted_at = AT; assert.equal(officeModel(s, { today }).orphans.length, 1);
});
test('التحديث نيابة عنه يُحسب، وتحديث المساهم لا يُحسب', () => {
  const s = base(); s.card_updates[0].person_id = 'p2'; assert.equal(officeModel(s, { today }).blocks[0].updated, false);
  Object.assign(s.card_updates[0], { person_id: 'p1', channel: 'office' }); assert.equal(officeModel(s, { today }).blocks[0].updated, true);
});
test('الأعضاء: العدد من المقاعد، والمشابه يُسأل عنه ولا يُربط، والسطر يتبع مقعده', () => {
  const s = base(), p = membersPanel(s, reqOf(s, 'rm'));
  assert.deepEqual([reqOf(s, 'rm').filled, reqOf(s, 'rm').needed], [1, 3]);
  assert.deepEqual(p.waiting.map(w => w.ask), ['seated', 'ready']); assert.equal(p.waiting[0].people[0].seat, 1); assert.equal(p.ready.length, 1); assert.equal(p.choose, 1);
  assert.deepEqual(memberRow(p.waiting[1], { new: true }), { entry: 'e2', name: 'اسم جديد', title: null, new: true });
  Object.assign(s.card_entries[0], { state: 'confirmed', name: null, title: null, individual_id: 'p2', seat_id: 's1' });
  const q = membersPanel(s, reqOf(s, 'rm')); assert.equal(q.inside[0].name, 'سعد الثاني'); assert.equal(q.inside[0].ahead.to, 'confirmed');
  s.council_seats[0].status = 'vacant'; assert.equal(membersPanel(s, reqOf(s, 'rm')).inside.length, 0);
  assert.equal(reqCount(s, { ...s.card_reqs[0], needed: 2 }, { canRead: false }).known, false, 'عدد لا يُعرف لمن لا يرى الأسماء');
});
test('الأيام المقترحة: بترتيبها، وداخل الشهر وخارجه، وما يُرسل هو ما عُرض', () => {
  const s = base(), c = view(s), r = reqOf(s, 'rd'), p = daysPanel(c, r, today);
  assert.deepEqual(p.options.map(o => [o.id, o.where, o.past]), [['d1', 'fixed', false], ['d2', 'outside', false]]);
  assert.deepEqual(daysSeen(p), [{ id: 'd1', on: '2027-02-10', text: 'عصراً' }, { id: 'd2', on: '2027-03-02', text: null }]);
  assert.equal(waitingOf(r), 2); assert.equal(waitingOf(reqOf(s, 'rl')), 0, 'القائمة لا تنتظر تأكيداً'); assert.equal(reqOf(s, 'rl').filled, 1);
  assert.equal(dayWhere(null, '2027-02-01'), 'no_gate'); assert.equal(dayWhere({ status: 'completed', end: '2027-02-28' }, '2027-02-01'), 'done'); assert.equal(dayWhere({ status: 'x' }, '2027-02-01'), 'no_dates');
});
test('اختيار اليوم محلياً: يثبت داخل الشهر، ويعيده «تراجع»، والمعلم يبقى يوماً واحداً', () => {
  const s = base(), seen = daysSeen(daysPanel(view(s), reqOf(s, 'rd'), today)); seen.forEach(o => { o.on = o.on.replace('2027', '2034'); });
  s.card_entries.filter(e => e.req_id === 'rd').forEach(e => { e.value_on = e.value_on.replace('2027', '2034'); }); Object.assign(s.project_phases[1], { start_date: '2034-02-01', end_date: '2034-02-28' });
  assert.equal(runCard(s, 'dates', { p_req: 'rd', p_seen: seen.slice(1), p_pick: 'd1' }, owner).result.code, 'gone');
  const r = runCard(s, 'dates', { p_req: 'rd', p_seen: seen, p_pick: 'd1' }, owner);
  assert.equal(r.result.why, 'fixed'); assert.deepEqual(r.phase.patch, { start_date: '2034-02-01', end_date: '2034-02-10' }); Object.assign(s.project_phases[1], r.phase.patch);
  assert.equal(runCard(s, 'dates', { p_req: 'rd', p_seen: seen, p_pick: 'd2' }, owner).result.code, 'chosen');
  assert.deepEqual(runCard(s, 'undo', { p: r.result.undo }, owner).phase.patch, { start_date: '2034-02-01', end_date: '2034-02-28' });
  assert.ok(s.card_entries.filter(e => e.req_id === 'rd').every(e => e.state === 'proposed')); s.project_phases[1].end_date = '2034-02-28';
  const o = runCard(s, 'dates', { p_req: 'rd', p_seen: seen, p_pick: 'd2' }, owner); assert.equal(o.result.why, 'outside'); assert.equal(o.phase, undefined);
  runCard(s, 'undo', { p: o.result.undo }, owner); Object.assign(s.project_phases[1], { is_milestone: true, start_date: '2034-02-05', end_date: '2034-02-05' });
  assert.deepEqual(runCard(s, 'dates', { p_req: 'rd', p_seen: seen, p_pick: 'd1' }, owner).phase.patch, { start_date: '2034-02-10', end_date: '2034-02-10' });
});
test('«حدّث نيابة عنه»: اليوم الجديد يحل محل المُعاد، و«تاريخ» لا يقبل يوماً قادماً', () => {
  const s = base(); s.card_reqs.push({ id: 'rt', item_id: 'w', kind: 'date', title: 'يوم التسليم', phase_id: null });
  s.card_entries.filter(e => e.req_id === 'rd').forEach(e => Object.assign(e, { state: 'returned', reason: 'تعارض' }));
  const send = (entries) => runCard(s, 'office_send', { p_item: 'w', p_person: 'p1', p_key: 'n' + s.card_updates.length, p_card: { entries } }, owner);
  send([{ id: 'n1', req: 'rd', on: '2035-02-12' }]);
  assert.deepEqual(s.card_entries.filter(e => e.req_id === 'rd').map(e => e.state), ['withdrawn', 'withdrawn', 'proposed']);
  assert.throws(() => send([{ id: 'n2', req: 'rt', on: '2035-02-12' }]), /لم يأتِ بعد/);
  send([{ id: 'n2', req: 'rt', on: '2026-02-12' }]); assert.equal(s.card_entries.at(-1).value_on, '2026-02-12');
  const seen = [{ id: 'n1', on: '2035-02-12', text: null }]; Object.assign(s.project_phases[1], { start_date: '2035-02-01', end_date: '2035-02-28' });
  const r = runCard(s, 'dates', { p_req: 'rd', p_seen: seen, p_pick: 'n1' }, owner); Object.assign(s.project_phases[1], r.phase.patch, { start_date: '2035-01-20' });
  assert.throws(() => runCard(s, 'undo', { p: r.result.undo }, owner), /تغيّرت البوابة/);
});
test('التأخر حكم واحد في الجداول كلها: بلاغ في موعده لا يتأخر، وبعد موعده يبقى متأخراً', () => {
  const at = (reported_on, status = 'not_started') => { const p = { id: 'm', item_id: 'w', name_ar: 'م', is_milestone: true, start_date: '2027-01-10', end_date: '2027-01-10', status, reported_on };
    return [latePhase(p, today), phasesLateOf([p], today), milestoneVariance([], [p], { today })[0].late, !!nextMilestone([p], today)?.late,
      rollupTree([{ key: 'phase:m', entity: 'phase', row_id: 'm', path: 'phase:m', data: p }], today).get('phase:m').phases_late > 0]; };
  assert.deepEqual(at(null), [true, true, true, true, true]); assert.deepEqual(at('2027-01-10'), [false, false, false, false, false]);
  assert.deepEqual(at('2027-01-11'), [true, true, true, true, true]); assert.deepEqual(at(null, 'completed'), [false, false, false, false, false]);
  assert.match(src('js/views/tree.js'), /latePhases\(phases, t\)\.length/);
  assert.equal(src('js/metrics.js'), src('supabase/functions/_shared/metrics.js'));
});
test('يوم الإغلاق من أي شاشة: يختم البلاغ، وإعادة الفتح تعيده', () => {
  const s = base(), g = s.project_phases[0], done = phaseDoneOn(s, g, { ...g, status: 'completed' }, 'u1');
  assert.deepEqual([done.done_on, done.reported_on, s.card_updates[0].gate_state], ['2027-01-08', null, 'confirmed']);
  const back = phaseDoneOn(s, done, { ...done, status: 'not_started' }, 'u1'); assert.deepEqual([back.done_on, back.reported_on, s.card_updates[0].gate_state], [null, '2027-01-09', 'pending']);
  assert.equal(pendingGate(view(s)).id, 'u');
});
test('القراءة: الأسماء والأيام لمن يكتب وحده، والرمز لا يخرج أبداً', () => {
  const s = base(), v = visibleCards(s, { owner: false, write: () => false, see: () => true });
  assert.equal(v.card_entries.length, 0); assert.equal(v.card_updates.length, 1); assert.equal('card_links' in v, false);
  assert.ok(!NEW_TABLES.some(t => /link/.test(t.table) && /card/.test(t.table))); assert.match(src('js/data/local-adapter.js'), /card_links: _cl/);
});
test('سطر المحفظة: يقول عند من العائق ولا يقول نصه، ولا شيء قبل الترحيل', () => {
  const s = base(), l = portfolioLine(s, 'w', Date.parse('2027-01-11T08:00:00Z'));
  assert.match(l.text, /^آخر تحديث: .*تم كذا$/); assert.equal(l.blocker, 'عائق عند المكتب'); assert.equal(portfolioLine(s, 'x'), null);
  s.card_updates = []; assert.equal(portfolioLine(s, 'w').text, 'لم يصل تحديث بعد'); s.features.cards = false; assert.equal(portfolioLine(s, 'w'), null);
});
test('الرابط: نهايته وحاله ورسالته، والاسم المركب لا يُقطع', () => {
  assert.equal(linkEnd('2026-12-29'), '2027-03-31'); assert.equal(linkEnd('2027-03-20'), '2027-06-30'); assert.equal(linkEnd('2027-11-01'), '2027-12-31');
  assert.equal(firstName('د. عبد الله الأول'), 'د. عبد الله'); assert.equal(firstName('سعد الثاني'), 'سعد');
  assert.equal(linkLine(null, today).text, 'بلا رابط'); assert.equal(linkLine({ state: 'live', until: '2027-03-31', wrong_at: AT }, today).wrong, true);
  assert.equal(linkMessage('د. عبد الله الأول', today, 'U'), 'السلام عليكم د. عبد الله، اجتماع الأسبوع الثلاثاء 12 يناير. حدّث بطاقاتك من هنا: U. الرابط لك وحدك.');
});
test('النسخة الاحتياطية: جداول البطاقات بعد ما تشير إليه، وأعمدتها لا تُرسل قبل الترحيل', () => {
  assert.deepEqual(RESTORE_AFTER.slice(-5), ['card_people', 'card_reqs', 'card_updates', 'card_entries', 'card_asks']); assert.ok(INSERT_ONLY.has('card_updates') && INSERT_ONLY.has('card_entries') && INSERT_ONLY.has('card_asks'));
  const snap = { projects: [{ id: 'w', card_type: 'brand' }], project_phases: [{ id: 'g', weight: 10, done_on: null, reported_on: AT }] };
  const off = restoreShape(snap, { cards: false }), on = restoreShape(snap, { cards: true });
  assert.deepEqual(off.projects, [{ id: 'w' }]); assert.deepEqual(off.project_phases, [{ id: 'g' }]); assert.equal(on.projects[0].card_type, 'brand'); assert.equal(on.project_phases[0].weight, 10);
  assert.equal('card_type' in copyFields({ name: 'ن', card_type: 'brand' }), false, 'النسخ من المكتبة لا ينسخ البطاقة');
});
test('«القيادة» قراءة، والأفعال تحتاج اتصالاً، ومن يحدّث بطاقات لا يُدمج صامتاً', async () => {
  assert.equal(leadReadOnly('roadmap?pv=cards'), true); assert.equal(leadReadOnly('roadmap?pv=board'), false);
  assert.equal(SENSITIVE_METHODS.cardCall, 'cards'); assert.ok(SENSITIVE_REASON.cards);
  const st = { full: base(), adapter: { cardCall: async (fn, a) => ({ cards: a.p_person === 'p1', link: a.p_person === 'p1' }) } };
  assert.deepEqual(await cardTies(st, 'p1'), ['يحدّث بطاقات', 'رابط يعمل']); assert.deepEqual(await cardTies(st, 'p2'), []);
  st.full.features.cards = false; assert.deepEqual(await cardTies(st, 'p1'), []);
});
test('«رابط لشخص»: المشابه يُسأل عنه، والبطاقات بأساسها ودوره، ولا اسم من حرف', () => {
  const s = base(), f = findPeople(s, 'سعد');
  assert.deepEqual(f.similar.map(p => p.id), ['p2']); assert.equal(findPeople(s, 'س').similar.length, 0); assert.deepEqual(findPeople(s, 'الثاني').others.map(p => p.id), ['p2']);
  assert.deepEqual(cardPicks(s, 'p1').map(c => [c.name, c.main.id, c.role]), [['براند أ', 'p1', 'main']]); assert.equal(cardPicks(s, 'p2')[0].role, null);
});
test('قائمة الأشخاص: بلا بحث كاملة، من على البطاقات أولاً، وسطرها المسمى والكيان وإلا البطاقات', () => {
  const s = base(); s.orgs = [{ id: 'o', name_ar: 'كيان المثال' }]; s.resource_orgs = [{ id: 'ro', individual_id: 'p2', org_id: 'o' }]; s.individuals[1].job_title = 'مستشار';
  s.individuals.push(...Array.from({ length: 20 }, (_, i) => ({ id: 'q' + i, name_ar: `شخص ${i}` })), { id: 'gone', name_ar: 'محذوف', deleted_at: AT }); s.projects.push({ ...s.projects[0], id: 'w2', card_type: 'project', name: 'ميقات' }); s.card_people.push({ id: 'cz', item_id: 'w2', individual_id: 'p1', role: 'contributor' });
  const f = findPeople(s, ''); assert.deepEqual([f.similar.length, f.cards.length, f.others.length], [0, 1, 21], 'لا حد لعددها');
  assert.deepEqual([f.cards[0].id, f.cards[0].sub, f.cards[0].n], ['p1', 'براند أ +1', 2]); assert.equal(f.others.find(p => p.id === 'p2').sub, 'مستشار · كيان المثال'); assert.equal(f.others.find(p => p.id === 'q1').sub, '');
  assert.deepEqual(findPeople(s, 'كيان مستشار').others.map(p => p.id), ['p2'], 'بالمسمى والكيان'); assert.equal(findPeople(s, 'ش').others.length, 21, 'وبحرف واحد (ومنه المسمى)');
  s.individuals.push({ id: 'q99', name_ar: 'شخص 1' }); const two = findPeople(s, 'شخص 1').similar.filter(p => ['q1', 'q99'].includes(p.id)); assert.equal(new Set(two.map(p => p.name)).size, 2, 'الاسمان المتطابقان يُميَّزان');
});
test('من يحدّث: أساس واحد في كل لحظة، والفشل يعيد ما كان', async () => {
  const s = base(), live = () => s.card_people.filter(r => !r.deleted_at).map(r => `${r.individual_id}:${r.role}`).sort(); s.card_people.push({ id: 'cq', item_id: 'w', individual_id: 'p2', role: 'contributor' });
  const one = () => assert.ok(live().filter(x => x.endsWith(':main')).length <= 1), card = { id: 'w', item: s.projects[0], name: 'براند أ' }; let fail = false;
  const store = { full: s, adapter: { cardCall: async () => [{ person_id: 'p1', state: 'live' }] }, assertOnline() {}, reload: async () => {},
    actUpdate: async (t, id, p) => { if (fail && p.role === 'main') throw new Error('رُفض'); Object.assign(s[t].find(r => r.id === id), p); one(); }, actCreate: async (t, r) => { s[t].push(r); one(); return r; } };
  assert.deepEqual([...wantOf(s, 'w', 'p2', 'main')], [['p2', 'main']]);
  fail = true; const wasDoc = globalThis.document; globalThis.document ??= { querySelector: () => null, getElementById: () => null, createElement: () => ({ children: [], style: {}, dataset: {}, classList: { add() {}, remove() {} }, setAttribute() {}, append() {}, appendChild() {}, addEventListener() {}, querySelector: () => null, remove() {} }), body: { append() {}, appendChild() {} } };
  assert.equal(await setPeople(store, [{ card, want: new Map([['p2', 'main']]) }], 'تبديل'), false); assert.deepEqual(live(), ['p1:main', 'p2:contributor']);
  if (wasDoc === undefined) delete globalThis.document;
  assert.deepEqual(withoutCards(s, ['p1', 'p2']), []);
});
test('«بطاقاته»: لمن يكتب ما عليه وما ينتظر المكتب، ولغيره ما لا يخطئ، والنطاق يُحترم', () => {
  const s = base(), w = personCards(s, 'p1', { today }), c = w.cards[0];
  assert.deepEqual([c.role, c.now.gate.name, c.asked], ['main', 'انعقاد', ['القائمة']]); assert.deepEqual(c.waiting, ['إغلاق «تجهيز»', 'اسمان', 'يومان مقترحان']); assert.equal(c.his.text, 'تم كذا');
  const v = personCards(s, 'p1', { today, canWrite: () => false }).cards[0]; assert.deepEqual([v.asked, v.waiting], [[], ['إغلاق «تجهيز»']]);
  assert.deepEqual([personCards(s, 'p1', { today, ids: ['other'] }).cards.length, personCards(s, 'p1', { today, ids: ['other'] }).outside], [0, 1]);
  assert.deepEqual(whereOf(s, 'ind', 'p1').councilIds, ['c'], 'من يحدّث بطاقة يظهر في كيانها'); assert.equal(whereOf(s, 'ind', 'p1').count, 0, 'ولا تُعدّ مهمة');
  s.features.cards = false; assert.equal(personCards(s, 'p1', { today }).cards.length, 0); assert.deepEqual(whereOf(s, 'ind', 'p1').councilIds, []);
});
