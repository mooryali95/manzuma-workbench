/* «سجل المنصة»: النموذج النقي (js/activity-log-model.js) — الجمل والعناوين، الفترات، الرابط، الشجرة، وCSV */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/activity-log-model.js';
import { count } from '../js/ar.js';

const AT = '2026-12-26T17:42:00Z';   /* 8:42 م بتوقيت الرياض */
const U = '11111111-1111-4111-8111-111111111111', U2 = '22222222-2222-4222-8222-222222222222';
const card = (x = {}) => ({ id: 1, cur_id: 1, at: AT, actor: U, who: 'owner@x.sa', person: null, owner: true, ev: 'edit', table: 'wb_items', src: 'user', err: null, hidden: false,
  action: 'UPDATE', row: 'it_1', branch: 'place', name: 'إدارة المشاريع للقادة', org: 'o1', council: 'c1', portfolio: 'p1', item: 'it_1',
  place: ['منظومة', 'المجلس التنفيذي', 'محفظة التأسيس', 'إدارة المشاريع للقادة'], d: {}, refs: {}, cut: [], subject: null, subject_person: null, trashed: null, n: 1, n_all: 1, op: 'x:1', kinds: null, evs: null, ...x });
const all = [];
const is = (x, f, t) => { const r = M.describe(card(x)); all.push(r.full, r.title, ...M.subParts(card(x))); assert.equal(r.full, f); if (t) assert.equal(r.title, t); };

test('الجمل: إضافة وتعديل وتغيير تقني', () => {
  is({ ev: 'add', action: 'INSERT', d: { entity_type: [null, 'مشروع'], name: [null, 'إدارة المشاريع للقادة'] } }, 'أضاف المالك مشروع «إدارة المشاريع للقادة»', 'إدارة المشاريع للقادة');
  is({ d: { status: ['active', 'paused'] } }, 'غيّر المالك حالة «إدارة المشاريع للقادة» من نشط إلى موقوف', 'حالة «إدارة المشاريع للقادة»: من نشط إلى موقوف');
  is({ d: { status: ['active', 'paused'], owner: [null, 'سالم'], progress: [0, 5], description: [null, 'نص'] } },
    'عدّل المالك «إدارة المشاريع للقادة»: الحالة ونسبة الإنجاز و2 غيرهما', 'إدارة المشاريع للقادة: الحالة ونسبة الإنجاز و2 غيرهما');
  is({ d: { owner: [null, 'سالم الأحمد'] } }, 'غيّر المالك مسؤول «إدارة المشاريع للقادة» من بلا مسؤول إلى سالم الأحمد');
  is({ d: { archived_batch: [null, 'b1'], plan_id: ['x', 'y'] } }, 'تغيير تقني في «إدارة المشاريع للقادة»');
  is({ table: 'wb_individuals', name: 'سالم الأحمد', place: [null, null, null, null], d: { phone: [null, M.WITHHELD] } }, 'غيّر المالك هاتف شخص «سالم الأحمد»');
  is({ d: { brand_new_column: [1, 2] } }, 'غيّر المالك حقل آخر في «إدارة المشاريع للقادة» من 1 إلى 2');
  is({ table: 'wb_settings', row: 'trash_retention_days', name: null, place: [null, null, null, null], d: { value: [30, 90] } }, 'غيّر المالك إعداد «مدة الاحتفاظ بالمحذوفات (يوم)» من 30 إلى 90');
  is({ table: 'wb_settings', row: 'some_key', name: null, place: [null, null, null, null], d: { value: ['a b', 'c d'] } }, 'غيّر المالك إعداد في المنصة من a b إلى c d');
});

test('الجمل: إنجاز ونقل ودمج وترتيب وسحب سؤال', () => {
  is({ ev: 'complete', table: 'wb_project_phases', name: 'التصميم', d: { status: ['in_progress', 'completed'] } }, 'أنجز المالك مرحلة «التصميم»', 'التصميم');
  is({ ev: 'move', d: { portfolio_override_id: ['p0', 'p2'] }, refs: { portfolio_override_id: ['محفظة التأسيس', 'محفظة النمو'] } }, 'نقل المالك «إدارة المشاريع للقادة» إلى محفظة النمو', 'إدارة المشاريع للقادة إلى محفظة النمو');
  is({ ev: 'move', d: { council_id: ['c1', null] }, refs: { council_id: ['المجلس التنفيذي', null] } }, 'أخرج المالك «إدارة المشاريع للقادة» من المجلس التنفيذي');
  is({ ev: 'move', table: 'wb_councils', name: 'مجلس قديم', d: { merge_src: ['c9', null], merged_into: [null, 'c1'], moved: [null, 4] }, refs: { merged_into: [null, 'المجلس التنفيذي'] } }, 'دمج المالك «مجلس قديم» في «المجلس التنفيذي»');
  is({ d: { sort_order: [1, 2] }, n: 12, n_all: 12, kinds: { wb_items: 12 }, evs: { edit: 12 } }, 'أعاد المالك ترتيب 12 عملاً', 'ترتيب 12 عملاً');
  is({ d: { orbit_decision: ['نبدأ؟', null], withdrawn_reason: [null, 'لم يعد لازماً'] } }, 'سحب المالك سؤال القرار في «إدارة المشاريع للقادة»، والسبب: لم يعد لازماً');
});

test('الجمل: أرشفة واستعادة والحذف بصيغه الثلاث', () => {
  is({ ev: 'archive', d: { status: ['active', 'archived'] } }, 'أرشف المالك «إدارة المشاريع للقادة»');
  is({ ev: 'archive', table: 'wb_portfolios', row: 'p1', name: 'محفظة النمو', d: { status: ['active', 'archived'] } }, 'أرشف المالك «محفظة النمو»، وأخفى ما تحته', 'محفظة النمو، وأخفى ما تحته');
  is({ ev: 'restore', d: { status: ['archived', 'active'] } }, 'استعاد المالك «إدارة المشاريع للقادة»');
  is({ ev: 'delete', d: { deleted_at: [null, AT] } }, 'نقل المالك «إدارة المشاريع للقادة» إلى المحذوفات');
  is({ ev: 'delete', action: 'DELETE', d: { name: ['إدارة المشاريع للقادة', null] } }, 'حذف المالك «إدارة المشاريع للقادة» نهائياً');
  is({ ev: 'delete', action: 'DELETE', src: 'auto', actor: null, who: null, owner: false, trashed: { at: '2026-11-20T09:00:00Z', who: 'owner@x.sa', person: null, owner: true } },
    'حذف النظام «إدارة المشاريع للقادة» نهائياً بعد مدة المحذوفات. نقله إلى المحذوفات المالك في 20 نوفمبر 2026');
  is({ ev: 'delete', action: 'DELETE', n: 5, n_all: 5, kinds: { wb_items: 1, wb_project_phases: 3, wb_risks: 1 }, evs: { delete: 5 } },
    'حذف المالك «إدارة المشاريع للقادة» نهائياً، ومعه 3 مراحل وخطر واحد', 'إدارة المشاريع للقادة، نهائياً، ومعه 3 مراحل وخطر واحد');
  is({ ev: 'add', action: 'INSERT', name: 'مبادرة الشركاء', d: { entity_type: [null, 'مبادرة'] }, n: 4, n_all: 4, kinds: { wb_items: 1, wb_project_phases: 3 }, evs: { add: 4 } }, 'أضاف المالك مبادرة «مبادرة الشركاء»، ومعها 3 مراحل', 'مبادرة الشركاء، ومعها 3 مراحل');
});

test('الجمل: الصلاحيات بصيغها، والشخص بريده أو اسمه', () => {
  const p = { ev: 'perm', branch: 'access', table: 'wb_council_access', subject: 'salem@x.sa', subject_person: 'سالم الأحمد', place: ['منظومة', 'المجلس التنفيذي', null, null] };
  is({ ...p, action: 'INSERT', d: { role: [null, 'editor'] } }, 'منح المالك سالم الأحمد دور «محرر» في المجلس التنفيذي', 'مُنح سالم الأحمد دور «محرر» في المجلس التنفيذي');
  is({ ...p, d: { role: ['editor', 'viewer'] } }, 'غيّر المالك دور سالم الأحمد في المجلس التنفيذي من محرر إلى مشاهد');
  is({ ...p, action: 'DELETE', d: { role: ['editor', null] } }, 'سحب المالك دور سالم الأحمد في المجلس التنفيذي');
  is({ ...p, subject_person: null, action: 'INSERT', d: { council_id: [null, 'c1'] } }, 'منح المالك salem@x.sa الوصول إلى المجلس التنفيذي');
  is({ ...p, table: 'wb_user_roles', d: { role: ['pending', 'editor'] } }, 'فعّل المالك حساب سالم الأحمد بدور «محرر»');
  is({ ...p, table: 'wb_user_roles', d: { can_finance: [false, true] } }, 'منح المالك سالم الأحمد صلاحية المالية');
  is({ ...p, table: 'wb_invites', action: 'INSERT', d: { role: [null, 'viewer'], email: [null, 'salem@x.sa'] } }, 'دعا المالك سالم الأحمد إلى المنصة بدور «مشاهد»');
  is({ ...p, table: 'wb_grants', action: 'INSERT', d: { scope_type: [null, 'org'], cap: [null, 'decide'], effect: [null, 'allow'] } }, 'منح المالك سالم الأحمد صلاحية «القرار» في «منظومة»');
  is({ ...p, table: 'wb_grants', action: 'INSERT', d: { scope_type: [null, 'council'], cap: [null, 'delete'], effect: [null, 'deny'] } }, 'منع المالك سالم الأحمد من «الحذف» في المجلس التنفيذي');
  is({ ...p, table: 'wb_settings', row: 'caps_enforce', d: { value: [false, true], reason: [null, 'جاهز'] } }, 'فعّل المالك مركز الصلاحيات');
});

test('الدخول والتصدير والمهمة المخفية وفشل الحفظ', () => {
  const app = { table: 'app', action: 'APP', src: 'app', branch: 'access', name: null, place: [null, null, null, null], owner: false, person: 'نورة الحربي', who: 'noura@x.sa' };
  is({ ...app, ev: 'signin' }, 'دخل نورة الحربي إلى المنصة');
  is({ ...app, ev: 'export', d: { what: [null, 'risks'], format: [null, 'csv'], rows: [null, 23] } }, 'صدّر نورة الحربي قائمة المخاطر (CSV)', 'قائمة المخاطر (CSV)');
  is({ ...app, ev: 'export', d: { what: [null, 'council_board'], format: [null, 'print'] } }, 'طبع نورة الحربي لوحة المجلس');
  const secret = { hidden: true, table: 'wb_tasks', owner: false, person: null, who: 'a@x.sa', name: undefined, place: undefined, d: undefined, refs: undefined, branch: undefined };
  for (const [ev, v] of [['add', 'أضاف'], ['edit', 'عدّل'], ['complete', 'أنجز'], ['delete', 'حذف'], ['move', 'نقل'], ['restore', 'استعاد']]) is({ ...secret, ev }, `${v} a@x.sa مهمة خاصة`, 'مهمة خاصة');
  is({ err: '22P02', name: null, d: {}, place: [null, null, null, null] }, 'عدّل المالك سجلاً، وتعذّر حفظ التفاصيل');
});

test('الشخص: المالك، عدة ملّاك، النظام، خدمة المنصة، حساب محذوف', () => {
  assert.equal(M.personName(card()), 'المالك');
  assert.equal(M.personName(card(), { multiOwner: true }), 'owner@x.sa');
  assert.equal(M.personFull(card({ owner: false, person: 'سالم', who: 's@x.sa' })), 'سالم (s@x.sa)');
  for (const src of ['system', 'auto', null]) assert.equal(M.personName(card({ actor: null, src })), 'النظام');
  assert.equal(M.personName(card({ actor: null, src: 'service' })), 'خدمة المنصة');
  assert.equal(M.personName(card({ owner: false, who: null })), 'حساب محذوف');
  assert.equal(M.contextOf({ people: [{ actor: U, owner: true }, { actor: U2, owner: true }] }).multiOwner, true);
});

test('السطر الثاني: المكان والعملية والمصدر', () => {
  assert.deepEqual(M.subParts(card({ d: { status: ['active', 'paused'] } })), ['المجلس التنفيذي › محفظة التأسيس']);
  assert.deepEqual(M.subParts(card({ table: 'wb_tasks', name: 'مراجعة عقد المدرّبين', ev: 'complete', src: 'capture' })), ['مهمة على إدارة المشاريع للقادة', 'المجلس التنفيذي › محفظة التأسيس', 'عبر Siri أو صورة']);
  assert.equal(M.opNote(card({ n: 7, n_all: 7 })), 'عملية واحدة · 7 سجلات');
  assert.equal(M.opNote(card({ n: 3, n_all: 7, evs: { edit: 1, delete: 2 } })), '3 من 7 سجلات هنا · عملية واحدة · ومنها حذفان');
  assert.equal(M.opNote(card({ n: 2, n_all: 2, evs: { delete: 2 } })), 'عملية واحدة · سجلان');
  assert.deepEqual([1, 2, 3, 11].map(n => count(n, 'event')), ['حدث واحد', 'حدثان', '3 أحداث', '11 حدثاً']);
  assert.match(M.pathOf(card(), { dup: new Set(['c1']) }), /^منظومة › المجلس/);
});

test('النوع كما تخزّنه القاعدة (بالعربية) في الجملة والسطر الثاني', () => {
  for (const [k, noun] of [['منتج', 'منتج'], ['مبادرة', 'مبادرة'], ['مشروع', 'مشروع'], ['project', 'مشروع']]) {
    const c = card({ ev: 'add', action: 'INSERT', name: 'برنامج القادة', d: { entity_type: [null, k] } });
    assert.equal(M.describe(c).full, `أضاف المالك ${noun} «برنامج القادة»`);
    assert.equal(M.subParts(c)[0], noun);
  }
});

test('مجلسان بالاسم نفسه في كيانين: الكيان يظهر في المسار وفي جملة الصلاحية', () => {
  const summary = { names: { 'wb_orgs:o1': 'منظومة', 'wb_orgs:o2': 'رواد', 'wb_councils:c1': 'المجلس التنفيذي — منظومة', 'wb_councils:c2': 'المجلس التنفيذي — رواد', 'wb_councils:c3': 'مجلس التسويق' },
    tree: [['place', 'o1', 'c1', null, null, 2], ['place', 'o2', 'c2', null, null, 1], ['place', 'o2', 'c3', null, null, 1]] };
  const ctx = M.contextOf(summary);
  assert.deepEqual([...ctx.dup].sort(), ['c1', 'c2']);
  const two = card({ council: 'c2', org: 'o2', place: ['رواد', 'المجلس التنفيذي — رواد', 'محفظة نمو', 'عمل'] });
  assert.equal(M.pathOf(two, ctx), 'رواد › المجلس التنفيذي › محفظة نمو');
  const perm = { ev: 'perm', branch: 'access', table: 'wb_council_access', subject: 'noura@x.sa', action: 'INSERT', d: { role: [null, 'editor'] } };
  assert.equal(M.describe(card({ ...perm, council: 'c2', place: ['رواد', 'المجلس التنفيذي — رواد', null, null] }), ctx).full, 'منح المالك noura@x.sa دور «محرر» في المجلس التنفيذي (رواد)');
  assert.equal(M.describe(card({ ...perm, council: 'c3', place: ['رواد', 'مجلس التسويق', null, null] }), ctx).full, 'منح المالك noura@x.sa دور «محرر» في مجلس التسويق');
  /* الآخر بلا أحداث في الفترة: يُعرف من البيانات المحمّلة */
  const one = { names: { 'wb_councils:c1': 'المجلس التنفيذي — منظومة', 'wb_orgs:o1': 'منظومة' }, tree: [['place', 'o1', 'c1', null, null, 2]] };
  assert.equal(M.contextOf(one).dup.size, 0);
  assert.deepEqual([...M.contextOf(one, [['c1', ['المجلس التنفيذي — منظومة', 'منظومة']], ['c2', ['المجلس التنفيذي — رواد', 'رواد']]]).dup].sort(), ['c1', 'c2']);
});

test('ربط مجلس بكيان: الكيان المربوط بالاسم، ولا يُقرأ إضافة كيان', () => {
  const link = { table: 'wb_council_orgs', place: ['منظومة', 'المجلس التنفيذي', null, null] };
  is({ ...link, ev: 'add', action: 'INSERT', name: 'رواد', d: { org_id: [null, 'o2'], role: [null, 'founding'] } }, 'أضاف المالك ربط مجلس بكيان «رواد»');
  is({ ...link, ev: 'delete', name: null, d: { deleted_at: [null, AT] } }, 'نقل المالك ربط كيان بـ«المجلس التنفيذي» إلى المحذوفات');
});

test('السجل لا يُعدّ مرافقاً لنفسه: دمج، وسحب سؤال، ومركز الصلاحيات', () => {
  is({ ev: 'move', table: 'wb_councils', name: 'مجلس مكرر', d: { merged_into: [null, 'c1'] }, refs: { merged_into: [null, 'المجلس التنفيذي'] }, n: 3, n_all: 3, kinds: { wb_councils: 2, wb_portfolios: 1 }, evs: { move: 3 } },
    'دمج المالك «مجلس مكرر» في «المجلس التنفيذي»، ومعه محفظة واحدة');
  is({ d: { withdrawn_reason: [null, 'لم يعد لازماً'] }, n: 2, n_all: 2, kinds: { wb_items: 2 }, evs: { edit: 2 } }, 'سحب المالك سؤال القرار في «إدارة المشاريع للقادة»، والسبب: لم يعد لازماً');
  const caps = { ev: 'perm', table: 'wb_settings', row: 'caps_enforce', branch: 'access', name: null, place: [null, null, null, null], n: 2, n_all: 2, kinds: { wb_settings: 2 }, evs: { perm: 2 } };
  is({ ...caps, d: { value: [false, true], reason: [null, 'جاهز'] } }, 'فعّل المالك مركز الصلاحيات');
  is({ ...caps, d: { value: [true, false] } }, 'أوقف المالك مركز الصلاحيات');
  is({ ...caps, d: { reason: [null, 'تجربة'] } }, 'أكّد المالك حالة مركز الصلاحيات دون تغيير');
});

test('الورشة والاجتماع: الحقل باسمه ونصه محجوب، ولا أعمدة تقنية مع الإضافة', () => {
  const w = { table: 'wb_workshops', name: 'ورشة الاستراتيجية', place: [null, null, null, null] }, X = [M.WITHHELD, M.WITHHELD];
  is({ ...w, d: { body: X } }, 'غيّر المالك نص ورشة «ورشة الاستراتيجية»');
  is({ ...w, d: { cards: X } }, 'غيّر المالك بطاقات ورشة «ورشة الاستراتيجية»');
  is({ ...w, d: { status: ['draft', 'done'], summary: X } }, 'عدّل المالك ورشة «ورشة الاستراتيجية»: الحالة والملخص');
  assert.deepEqual(M.diffRows(card({ action: 'INSERT', table: 'wb_council_seats', d: { status: [null, 'vacant'], status_at: [null, AT], spent_updated_at: [null, AT] } })).map(x => x.key), ['status']);
});

test('ترتيب سجلين بصيغة المثنى الصحيحة، ونعم ولا في جملة تُقرأ', () => {
  const two = (t) => ({ table: t, d: { sort_order: [1, 2] }, n: 2, n_all: 2, kinds: { [t]: 2 }, evs: { edit: 2 } });
  is(two('wb_items'), 'أعاد المالك ترتيب عملين', 'ترتيب عملين');
  is(two('wb_portfolios'), 'أعاد المالك ترتيب محفظتين');
  is(two('wb_orbit_stages'), 'أعاد المالك ترتيب محطتي مدار');
  is(two('wb_council_kinds'), 'أعاد المالك ترتيب نوعي مجلس');
  is({ d: { has_finance: [false, true] } }, `عدّل المالك «إدارة المشاريع للقادة»: ${M.fieldName('has_finance')} من لا إلى نعم`, `إدارة المشاريع للقادة: ${M.fieldName('has_finance')} من لا إلى نعم`);
});

test('الأنواع التي أضافها المالك تظهر بأسمائها', () => {
  assert.equal(M.valueText('wb_portfolios', 'kind', 'pk'), 'قيمة أخرى');
  M.useKinds({ portfolio: [{ id: 'pk', label_ar: 'تشغيل' }], council: [{ id: 'ck1', label_ar: 'مجلس تشغيل' }], relation: [{ id: 'rk', label_ar: 'امتداد' }] });
  assert.equal(M.valueText('wb_portfolios', 'kind', 'pk'), 'تشغيل'); assert.equal(M.valueText('wb_tasks', 'pf_kind', 'pk'), 'تشغيل');
  assert.equal(M.valueText('wb_councils', 'kind', 'ck1'), 'مجلس تشغيل'); assert.equal(M.valueText('wb_brand_orgs', 'relation_kind', 'rk'), 'امتداد');
  M.useKinds({});
});

test('اسم السطر للقارئ الآلي يحمل كل ما في السطر الثاني', () => {
  const c = card({ table: 'wb_tasks', name: 'مراجعة العقد', ev: 'complete', src: 'capture' });
  for (const p of [...M.subParts(c), '8:42 م']) assert.ok(M.lineLabel(c).includes(p), p);
});

test('لا اسم جدول ولا معرّف خام ولا اسم عمود إنجليزي في أي جملة', () => {
  assert.ok(all.length > 60);
  for (const s of all) {
    assert.doesNotMatch(s, /wb_|undefined|null|NaN|\[object/, s);
    assert.doesNotMatch(s.replace(/\S+@\S+|\bCSV\b|\bSiri\b|a b|c d/g, ''), /[A-Za-z]{2,}/, s);
  }
});

test('القيم: خرائط المعاني، المراجع، والمحجوب', () => {
  const v = (t, k, x, r) => M.valueText(t, k, x, r);
  assert.equal(v('wb_items', 'status', 'paused'), 'موقوف');
  assert.equal(v('wb_project_phases', 'status', 'completed'), 'مكتمل');
  assert.equal(v('wb_risks', 'status', 'treating'), 'تحت المعالجة');
  assert.equal(v('wb_tasks', 'recur', 'weekly'), 'أسبوعي');
  assert.equal(v('wb_council_terms', 'state', 'active'), 'سارية');
  assert.equal(v('wb_workshops', 'status', 'done'), 'مكتملة');
  assert.equal(v('wb_mi_meetings', 'state', 'ignored'), 'متجاهَل');
  assert.equal(v('wb_baseline', 'state', 'approved'), 'معتمد');
  assert.equal(v('wb_finance_links', 'status', 'no_finance'), 'بلا مالية');
  assert.equal(v('wb_grants', 'effect', 'deny'), 'منع');
  assert.equal(v('wb_items', 'status', 'weird_code'), 'قيمة أخرى');
  assert.equal(v('wb_items', 'done', true), 'نعم');
  assert.equal(v('wb_items', 'council_id', 'c1', 'المجلس الأمناء'), 'مجلس الأمناء');
  assert.equal(v('wb_items', 'council_id', 'c1'), M.LOST_REF);
  assert.equal(v('wb_items', 'xx', U), 'سجل آخر');
  assert.equal(v('wb_items', 'start_date', '2026-12-26'), '26 ديسمبر 2026');
  assert.equal(v('wb_item_finance', 'budget', 1250000), '1,250,000 ر.س');
  assert.equal(v('wb_items', 'owner', null), 'بلا مسؤول');
  assert.equal(v('wb_items', 'start_date', ''), 'فارغ');
  assert.equal(v('wb_user_roles', 'allowed_views', ['tree', 'workbench']), 'الشجرة، الورشة');
  assert.equal(v('wb_invites', 'grants', [{ council_id: 'c1' }]), 'عنصر واحد');
  const [r] = M.diffRows(card({ table: 'wb_individuals', d: { phone: [null, M.WITHHELD] } }));
  assert.equal(r.withheld, true); assert.equal(r.after, 'تغيّر، ولا يُسجَّل نصه');
});

test('الحقول: الترتيب بالأهمية، المخفي، وis_active مع تغيّر الحالة', () => {
  assert.deepEqual(M.visibleKeys(card({ d: { notes: [0, 1], owner: [0, 1], status: [0, 1], name: [0, 1], is_active: [true, false], archived_by: [0, 1], id: [0, 1], budget: [0, 1], contracted_by: [0, 1] } })),
    ['name', 'status', 'owner', 'budget', 'notes', 'contracted_by']);
  assert.deepEqual(M.visibleKeys(card({ d: { is_active: [true, false] } })), ['is_active']);
  assert.equal(M.fieldName('parent_id'), 'المفهوم'); assert.equal(M.fieldName('portfolio_override_id'), 'المحفظة'); assert.equal(M.fieldName('zzz'), 'حقل آخر');
  assert.deepEqual(M.diffRows(card({ action: 'INSERT', d: { name: [null, 'س'], is_active: [null, true], has_finance: [null, false] } })).map(r => r.key), ['name']);
});

test('الفترات: أيام الرياض، و«إلى» شاملة', () => {
  const late = Date.parse('2026-12-26T20:30:00Z'), after = Date.parse('2026-12-26T21:30:00Z');   /* 11:30 م و12:30 ص */
  assert.deepEqual(M.periodBounds({ per: 'today' }, late), { from: '2026-12-26T00:00:00+03:00', to: '2026-12-27T00:00:00+03:00' });
  assert.deepEqual(M.periodBounds({ per: 'today' }, after), { from: '2026-12-27T00:00:00+03:00', to: '2026-12-28T00:00:00+03:00' });
  assert.deepEqual(M.periodDays({ per: '7' }, late), { from: '2026-12-20', to: '2026-12-26' });
  assert.deepEqual(M.periodDays({ per: 'quarter' }, late), { from: '2026-10-01', to: '2026-12-26' });
  assert.deepEqual(M.periodDays({ per: 'quarter' }, Date.parse('2026-03-02T00:00:00Z')), { from: '2026-01-01', to: '2026-03-02' });
  assert.deepEqual(M.periodBounds({ per: 'custom', from: '2026-12-10', to: '2026-12-01' }), { from: '2026-12-01T00:00:00+03:00', to: '2026-12-11T00:00:00+03:00' });
});

test('الرابط: ذهاب وإياب، المستوى الفارغ، ji يغلب jn، ومعاملات النطاق متجاهلة', () => {
  const p = { tab: 'log', jv: 'time', jp: 'custom', jf: '2026-12-01', jt: '2026-12-26', jw: `${U},system`, je: 'edit,perm', jq: 'عقد', jn: 'place.o%2E1.~' };
  const st = M.parseState(p);
  assert.deepEqual(st.node, { b: 'place', o: 'o.1', c: null });
  const { tab, ...rest } = p; assert.ok(tab);
  assert.deepEqual(M.stateParams(st), rest);
  const access = { b: 'access', c: 'c~1' };
  assert.deepEqual(M.decodeNode(M.encodeNode(access)), access); assert.equal(M.encodeNode(access), 'access..c%7E1');
  const w = M.parseState({ ji: 'it_1', jn: 'place' }); assert.equal(w.node, null); assert.deepEqual(M.filterOf(w).node, { w: 'it_1' });
  assert.deepEqual(M.stateParams(M.parseState({ o: 'o1', c: 'c1', pf: 'p1', f_c: 'c2' })), {});
  const bad = M.parseState({ jv: 'x', jp: 'custom', jf: '2026-13-40', jt: 'x', jw: "'; drop", je: 'constructor', jn: 'evil.x' });
  assert.deepEqual(M.stateParams(bad), {});
  assert.equal(M.workLogHref('it/1'), '#admin?tab=log&jp=30&ji=it%2F1');
  assert.equal(M.filterOf(M.parseState({ jq: 'ع' })).q, undefined);
});

const SUM = { tree: [['place', 'o1', 'c1', 'p1', 'w1', 5], ['place', 'o1', 'c1', 'p1', null, 2], ['place', 'o1', 'c1', null, null, 1], ['place', 'o1', null, null, null, 3], ['place', 'o1', 'c2', 'p2', 'w2', 4],
  ['place', null, 'c9', null, null, 1], ['people', null, null, null, null, 6], ['access', 'o1', 'c1', null, null, 3], ['access', null, null, null, null, 9], ['none', null, null, null, 'w9', 2], ['none', null, null, null, null, 1], ['tasks', null, null, null, null, 0]],
names: { 'wb_orgs:o1': 'منظومة', 'wb_councils:c1': 'المجلس التنفيذي — منظومة', 'wb_councils:c2': 'المجلس الأمناء', 'wb_councils:c9': 'مجلس بلا كيان', 'wb_portfolios:p1': 'محفظة التأسيس', 'wb_portfolios:p2': 'محفظة النمو', 'wb_items:w1': 'عمل 1', 'wb_items:w2': 'عمل 2', 'wb_items:w9': 'عمل يتيم' } };
test('الشجرة: كل أب مجموع أبنائه، والمباشر ورقة، والصلاحيات بمجالسها', () => {
  const root = M.buildTree(SUM, { isDeleted: (t, id) => id === 'c2' });
  const walk = (n) => { if (n.kids.length) assert.equal(n.n, n.kids.reduce((s, k) => s + k.n, 0), n.label); n.kids.forEach(walk); };
  walk(root);
  assert.equal(root.n, 37);
  assert.deepEqual(root.kids.map(k => `${k.label} ${k.n}`), ['منظومة 15', 'بلا كيان 1', 'الموارد 6', 'الصلاحيات والدخول 12', 'غير محدد المكان 3']);
  const org = root.kids[0];
  assert.deepEqual(org.kids.map(k => k.label), ['المجلس التنفيذي', 'مجلس الأمناء', 'على مستوى الكيان']);
  assert.equal(org.kids[1].deleted, true);
  assert.deepEqual(org.kids[0].kids.map(k => k.label), ['محفظة التأسيس', 'على مستوى المجلس']);
  assert.deepEqual(org.kids[0].kids[0].kids.map(k => k.label), ['عمل 1', 'على مستوى المحفظة']);
  assert.deepEqual(org.kids[2].node, { b: 'place', o: 'o1', c: null, p: null, w: null });
  const acc = root.kids[3];
  assert.deepEqual(acc.kids.map(k => [k.label, k.n]), [['منظومة', 3], ['عامة', 9]]);
  assert.deepEqual(acc.kids[0].kids.map(k => k.node), [{ b: 'access', o: 'o1', c: 'c1' }]);
  assert.deepEqual(root.kids[4].kids.map(k => k.label), ['عمل يتيم', 'أخرى']);
  assert.equal(M.accessCount(SUM, 'c1'), 3); assert.equal(M.accessNote(3), '3 تغييرات صلاحيات في هذا المجلس');
  assert.equal(M.findPath(root, { b: 'access', c: 'c1' }).at(-1).label, 'المجلس التنفيذي');
  assert.equal(M.findPath(root, { b: 'place', o: 'o1', c: null, p: null, w: null }).at(-1).label, 'على مستوى الكيان');
  assert.equal(M.findPath(root, { b: 'place', o: 'zz' }), null);
  assert.equal(M.buildTree({ tree: [['place', 'x', null, null, null, 1]], names: {} }).kids[0].label, 'سجل محذوف');
});

test('أيام ومطابقة أماكن ونهاية التفصيل', () => {
  assert.deepEqual(M.groupDays([{ at: '2026-12-26T21:30:00Z' }, { at: '2026-12-26T20:30:00Z' }, { at: '2026-12-26T05:00:00Z' }]).map(g => [g.day, g.lines.length]), [['2026-12-27', 1], ['2026-12-26', 2]]);
  const f = { orgs: [{ id: 'o1', name_ar: 'منظومة' }], councils: [{ id: 'c1', name_ar: 'المجلس التنفيذي', org_id: 'o1' }, { id: 'cx', name_ar: 'التنفيذي المحذوف', deleted_at: 'x' }], portfolios: [] };
  assert.deepEqual(M.placeMatches('تنفيذي', f), [{ label: 'المجلس التنفيذي', node: { b: 'place', o: 'o1', c: 'c1' } }]);
  const look = (t, id) => ({ it_1: {}, c1: {}, p1: { deleted: true } })[id] || null;
  assert.deepEqual(M.endOf(card(), look), { kind: 'open', table: 'wb_items', id: 'it_1' });
  assert.deepEqual(M.endOf(card({ table: 'wb_portfolios', row: 'p1' }), look), { kind: 'trash' });
  assert.deepEqual(M.endOf(card({ action: 'DELETE' }), look), { kind: 'gone' });
  assert.deepEqual(M.endOf(card({ table: 'wb_project_phases', row: 'ph', item: 'gone', portfolio: 'p1' }), look), { kind: 'open', table: 'wb_councils', id: 'c1' });
});

test('CSV: صف لكل حقل، BOM، حماية الصيغ، والمخفي شخص ووقت وفعل فقط', () => {
  const t = M.csvText([card({ d: { status: ['active', 'paused'], owner: ['=1+1', 'سالم'] } }), card({ hidden: true, table: 'wb_tasks', name: 'سر', place: null, ev: 'add', owner: false, who: 'a@x.sa' }),
    card({ ev: 'delete', action: 'DELETE', d: { name: ['س', null] } })]);
  assert.equal(t.charCodeAt(0), 0xfeff);
  const rows = t.slice(1).split('\r\n');
  assert.equal(rows[0], M.CSV_COLS.join(',')); assert.equal(rows.length, 5);
  assert.equal(rows[1], '2026-12-26,20:42,المالك,تعديل,عمل «إدارة المشاريع للقادة»,منظومة,المجلس التنفيذي,محفظة التأسيس,إدارة المشاريع للقادة,الحالة,نشط,موقوف,');
  assert.ok(rows[2].includes("'=1+1"));
  assert.equal(rows[3], '2026-12-26,20:42,a@x.sa,إضافة,,,,,,,,,');
  assert.match(M.CAP_MESSAGE, /5,000/); assert.equal(M.EXPORT_CAP, 5000);
});

test('قبل الترحيل: صف wb_audit_list بطاقة بالجمل نفسها، والرمز وحده يدل على غيابه', () => {
  const c = M.cardFromList({ id: 9, at: AT, actor: U, actor_email: 'a@x.sa', table_name: 'wb_items', row_id: 'i', action: 'UPDATE', old_row: { name: 'س', status: 'active', updated_at: 1 }, new_row: { name: 'س', status: 'paused', updated_at: 2 } });
  assert.equal(M.describe(c).full, 'غيّر a@x.sa حالة «س» من نشط إلى موقوف');
  const g = M.cardFromList({ id: 9, at: AT, actor: U, actor_email: 'a@x.sa', table_name: 'wb_council_access', row_id: 'x', action: 'INSERT', old_row: null, new_row: { user_id: U2, council_id: 'c1', role: 'viewer' } },
    { full: { councils: [{ id: 'c1', name_ar: 'المجلس التنفيذي' }] }, email: () => 'b@x.sa' });
  assert.equal(M.describe(g).full, 'منح a@x.sa b@x.sa دور «مشاهد» في المجلس التنفيذي');
  assert.equal(M.notApplied({ code: 'PGRST202' }), true); assert.equal(M.notApplied({ code: '42883' }), true);
  assert.equal(M.notApplied({ code: '42501' }), false); assert.equal(M.notApplied({ message: 'wb_audit_summary does not exist' }), false);
});

test('cardMatches: المطابق من عملية وصلت كاملة، بالفعل والمكان والنص', () => {
  const c = { ev: 'archive', branch: 'place', org: 'o1', council: 'c1', portfolio: null, item: null, name: 'مبادرة الشركاء', who: 'a@x.y', place: ['منظومة', 'المجلس التنفيذي', null, null] };
  const st = (p) => ({ ...M.parseState({}), ...p });
  assert.equal(M.cardMatches(c, st({})), true);
  assert.equal(M.cardMatches(c, st({ node: { b: 'place', o: 'o1', c: 'c1' } })), true);
  assert.equal(M.cardMatches(c, st({ node: { b: 'place', o: 'o1', c: 'c1', p: null } })), true);
  assert.equal(M.cardMatches(c, st({ node: { b: 'place', o: 'o1', c: 'c2' } })), false);
  assert.equal(M.cardMatches(c, st({ item: 'w1' })), false);
  assert.equal(M.cardMatches(c, st({ ev: ['add'] })), false);
  assert.equal(M.cardMatches(c, st({ q: 'مبادره' })), true);
  assert.equal(M.cardMatches(c, st({ q: 'التنفيذى' })), true);
  assert.equal(M.cardMatches({ ev: 'add', hidden: true }, st({ node: { b: 'place' } })), false);
});

test('v6_115: ربط الحساب صلاحية بجملتها، والتواصل بلا قيمة، والأسماء من البيانات المحمّلة', async () => {
  const M = await import('../js/activity-log-model.js');
  const W = M.WITHHELD, c = (x) => ({ id: 1, at: '2026-12-28T10:00:00Z', actor: 'a1', who: 'u1@x', owner: true, action: 'UPDATE', d: {}, refs: {}, place: [], ...x });
  assert.equal(M.describe(c({ ev: 'perm', action: 'INSERT', table: 'wb_person_accounts', branch: 'access', name: 'سالم', subject: 'u7@x' })).full, 'ربط المالك الحساب u7@x بـ«سالم»');
  assert.equal(M.describe(c({ ev: 'perm', action: 'DELETE', table: 'wb_person_accounts', branch: 'access', name: 'سالم', subject: 'u7@x' })).title, 'فصل الحساب u7@x عن «سالم»');
  const k = c({ ev: 'edit', table: 'wb_person_contacts', branch: 'people', name: 'سالم', d: { phone: [null, W] } });
  assert.match(M.describe(k).full, /هاتف بيانات تواصل «سالم»$/);
  assert.equal(M.diffRows(k)[0].withheld, true);
  M.useRefs({ councils: [{ id: 'c1', name_ar: 'المجلس التنفيذي' }], individuals: [{ id: 'p1', name_ar: 'سالم' }, { id: 'p2', name_ar: 'سارة' }], project_phases: [{ id: 'ph1', name_ar: 'الاختبار' }] });
  const r = M.diffRows(c({ table: 'wb_items', d: { follow_council_id: [null, 'c1'], team_ids: [[], ['p1', 'p2']], responsible_id: ['gone', 'p1'] } }));
  assert.deepEqual(r.map(x => [x.label, x.before, x.after]).sort(), [['الفريق', 'بلا فريق', 'سالم، سارة'], ['المجلس المتابع', 'فارغ', 'المجلس التنفيذي'], ['المسؤول', 'سجل محذوف', 'سالم']].sort());
  const [ph] = M.diffRows(c({ table: 'wb_tasks', d: { phase_id: [null, 'ph1'] } }));
  assert.equal(ph.after, 'الاختبار', 'اسم المرحلة من project_phases');
  /* نسخة خاصة ثم مشاركة: يظهر نص المشاركة وحده */
  const [t] = M.diffRows(c({ table: 'wb_tasks', d: { title: [W, 'عنوان مشترك'] } }));
  assert.deepEqual([t.before, t.after, t.withheld], ['نص لم يُحفظ', 'عنوان مشترك', false]);
  M.useRefs({});
});
