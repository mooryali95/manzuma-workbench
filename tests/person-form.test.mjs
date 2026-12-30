/** person-form.test.mjs — نموذج بيانات الفرد: ما تغيّر وحده، والتواصل المقروء من جديد، والرد عند الفشل، و«تراجع» واحد. وبحث قوائم «أضفه إلى…». */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formProblem, writePerson } from '../js/components/person-form.js';
import { searchRows } from '../js/components/person-give.js';
import { filterResources } from '../js/resources-model.js';
import { initials } from '../js/person-model.js';
import { scopedWhere } from '../js/components/resource-memberships.js';
import { resourceTaskIndex } from '../js/resources-model.js';
import { workLine } from '../js/views/resources.js';

const ORGS = [{ id: 'o1', name_ar: 'منظومة' }, { id: 'o2', name_ar: 'مهر' }];
/* متجر صغير يسجل كل كتابة. fail: اسم ما يفشل */
function rig({ contact = { phone: '0500', email: 'a@x.co' }, orgs = [{ id: 'm1', org_id: 'o1', individual_id: 'p', affiliation: 'internal', capacity: 3 }] } = {}) {
  const db = { contact: { ...contact } }, calls = [], st = { fail: null, online: true };
  const full = { individuals: [{ id: 'p', name_ar: 'عادل', job_title: null, sector: 'التعليم', entity_id: 'gone', notes: null }], resource_orgs: structuredClone(orgs) };
  const hit = (what) => { calls.push(what); if (st.fail === what.split(' ')[0]) throw new Error('انقطع'); };
  const store = { full, assertOnline() { if (!st.online) throw new Error('دون اتصال'); }, markLocalWrite() {},
    async actUpdate(t, id, patch) { hit(`${t} ${id} ${JSON.stringify(patch)}`); Object.assign(full[t].find(r => r.id === id), patch); return {}; },
    async actCreate(t, row) { hit(`${t}+ ${row.org_id}`); full[t].push(row); return row; },
    adapter: { async personContact() { calls.push('read'); return { ...db.contact }; }, async savePersonContact(id, c) { hit(`contact ${JSON.stringify(c)}`); db.contact = { ...c }; } } };
  const mem = { o1: full.resource_orgs.find(r => r.org_id === 'o1') || null, o2: null };
  const was = { name_ar: 'عادل', job_title: '', sector: 'التعليم', entity_id: 'gone', notes: '', phone: contact.phone || '', email: contact.email || '', 'aff:o1': mem.o1?.affiliation || '', 'cap:o1': mem.o1 ? '3' : '', 'aff:o2': '', 'cap:o2': '' };
  return { db, calls, st, full, store, was, rec: full.individuals[0], ctx: { orgs: ORGS, mem, contact } };
}
const live = (full) => full.resource_orgs.filter(r => !r.deleted_at);

test('يُكتب ما تغيّر وحده: لا قطاع ولا جهة ولا تواصل مع المسمى', async () => {
  const r = rig(); await writePerson(r.store, r.rec, r.was, { ...r.was, job_title: 'مدير برامج' }, r.ctx);
  assert.deepEqual(r.calls, ['individuals p {"job_title":"مدير برامج"}']);
  assert.equal(r.rec.entity_id, 'gone', 'الجهة المحذوفة باقية');
});
test('الانتماء والسعة مفتاحان: تغيير أحدهما لا يعيد كتابة الآخر، و«لا ينتمي» يختم الصف', async () => {
  const a = rig(); await writePerson(a.store, a.rec, a.was, { ...a.was, 'aff:o1': 'external' }, a.ctx); assert.deepEqual(a.calls, ['resource_orgs m1 {"affiliation":"external"}']);
  const b = rig(); await writePerson(b.store, b.rec, b.was, { ...b.was, 'cap:o1': '' }, b.ctx); assert.deepEqual(b.calls, ['resource_orgs m1 {"capacity":null}']);
  const c = rig(), out = await writePerson(c.store, c.rec, c.was, { ...c.was, 'aff:o1': '', 'aff:o2': 'internal' }, c.ctx);
  assert.deepEqual(live(c.full).map(r => [r.org_id, r.affiliation]), [['o2', 'internal']]);
  await out.undo(); assert.deepEqual(live(c.full).map(r => [r.org_id, r.affiliation, r.capacity]), [['o1', 'internal', 3]]);
});
test('التواصل يُقرأ من جديد: بريد حفظه غيرك يبقى مع الحفظ ومع «تراجع»', async () => {
  const r = rig(); r.db.contact.email = 'new@x.co';
  const out = await writePerson(r.store, r.rec, r.was, { ...r.was, phone: '0599' }, r.ctx);
  assert.deepEqual(r.db.contact, { phone: '0599', email: 'new@x.co' }); assert.deepEqual(out.contact, { phone: '0599', email: 'new@x.co' });
  r.db.contact.email = 'later@x.co'; await out.undo(); assert.deepEqual(r.db.contact, { phone: '0500', email: 'later@x.co' });
});
test('المفتاح نفسه تغيّر عند غيرك: يقف الحفظ قبل أي كتابة ويقول ذلك', async () => {
  const r = rig(); r.db.contact.phone = '0511';
  await assert.rejects(writePerson(r.store, r.rec, r.was, { ...r.was, job_title: 'منسق', phone: '0599' }, r.ctx), /عدّل غيرك الهاتف/);
  assert.deepEqual(r.calls, ['read']); assert.equal(r.db.contact.phone, '0511'); assert.equal(r.rec.job_title, null);
});
test('خطوة فشلت: يُرد ما قبلها كله، وإن تعذّر الرد قيل', async () => {
  const r = rig(); r.st.fail = 'contact';
  await assert.rejects(writePerson(r.store, r.rec, r.was, { ...r.was, job_title: 'منسق', 'aff:o2': 'external', phone: '0599' }, r.ctx), (e) => !e.left);
  assert.equal(r.rec.job_title, null); assert.deepEqual(live(r.full).map(x => x.org_id), ['o1']);
  const q = rig(), up = q.store.actUpdate; q.st.fail = 'contact'; let n = 0; q.store.actUpdate = async (...a) => { if (n++) throw new Error('انقطع'); return up(...a); };
  await assert.rejects(writePerson(q.store, q.rec, q.was, { ...q.was, job_title: 'منسق', phone: '0599' }, q.ctx), (e) => e.left === true);
});
test('«تراجع» واحد يعيد الكل، ومن انقطع أثناءه يكمل بضغطة ثانية', async () => {
  const r = rig(), out = await writePerson(r.store, r.rec, r.was, { ...r.was, name_ar: 'عادل س', notes: 'ملاحظة', 'aff:o2': 'external', email: 'b@x.co' }, r.ctx);
  assert.equal(live(r.full).length, 2); r.st.fail = 'individuals'; await assert.rejects(out.undo());
  assert.equal(r.db.contact.email, 'a@x.co'); assert.equal(r.rec.name_ar, 'عادل س');
  r.st.fail = null; await out.undo(); assert.equal(r.rec.name_ar, 'عادل'); assert.equal(r.rec.notes, null); assert.equal(live(r.full).length, 1);
});
test('الانتماء والتواصل يحتاجان الاتصال، والمسمى لا', async () => {
  const r = rig(); r.st.online = false;
  await assert.rejects(writePerson(r.store, r.rec, r.was, { ...r.was, 'aff:o2': 'external' }, r.ctx), /دون اتصال/); assert.deepEqual(r.calls, []);
  await writePerson(r.store, r.rec, r.was, { ...r.was, job_title: 'منسق' }, r.ctx); assert.equal(r.rec.job_title, 'منسق');
});
test('الخطأ على حقله: البريد والطول والمقاعد', () => {
  const was = { 'cap:o1': '', 'aff:o1': '' }, at = (d) => formProblem(was, d, { orgs: ORGS, contact: {} })?.name;
  assert.equal(at({ email: 'bad' }), 'email'); assert.equal(at({ job_title: 'م'.repeat(121) }), 'job_title');
  assert.equal(at({ 'cap:o1': '2', 'aff:o1': '' }), 'cap:o1'); assert.equal(at({ 'cap:o1': '-1', 'aff:o1': 'internal' }), 'cap:o1'); assert.equal(at({ 'cap:o1': '1000', 'aff:o1': 'internal' }), 'cap:o1');
  assert.equal(at({ email: 'a@x.co', 'cap:o1': '2', 'aff:o1': 'internal' }), undefined);
});
test('القائمة تُبحث بالمسمى، وقوائم «أضفه إلى…» بالاسم وسطره الثاني، والحرفان بلا أقواس', () => {
  const people = [{ id: 'a', name_ar: 'عادل', job_title: 'منسق لجان' }, { id: 'b', name_ar: 'ريم' }];
  assert.deepEqual(filterResources(people, { q: 'منسق' }).map(r => r.id), ['a']);
  const rows = [{ id: '1', name: 'مجلس الأمناء', sub: 'منظومة · المقعد 2 شاغر' }, { id: '2', name: 'مجلس التأسيس', sub: 'مهر' }];
  assert.deepEqual(searchRows(rows, 'الامناء منظومه').map(r => r.id), ['1']); assert.equal(searchRows(rows, ' ').length, 2); assert.equal(searchRows(rows, 'zz').length, 0);
  assert.doesNotMatch(initials('عادل (مثال)'), /[()]/);
});
test('داخل نطاق: ما له خارجه يُقال عدداً بلا اسم، و«مسؤول عن» بالنطاق نفسه', () => {
  const w = (id, council_id, x = {}) => ({ id, name: 'سري ' + id, council_id, is_active: true, ...x });
  const full = { features: { cards: true }, individuals: [{ id: 'p', name_ar: 'زياد' }], councils: [{ id: 'c1', org_id: 'o1', name_ar: 'أ' }, { id: 'c3', org_id: 'o2', name_ar: 'ب' }], council_seats: [{ id: 's', council_id: 'c1', individual_id: 'p', status: 'confirmed', seat_no: 1 }],
    portfolios: [], concepts: [], initiatives: [], products: [w('r1', 'c1', { responsible_id: 'p' }), w('r3', 'c3', { responsible_id: 'p' })], projects: [w('k', 'c1', { card_type: 'brand' })], tasks: [], card_people: [{ id: 'cp', item_id: 'k', individual_id: 'p', role: 'main' }], card_reqs: [], card_updates: [], card_entries: [], project_phases: [] };
  const index = resourceTaskIndex(full), at = (ids) => workLine(full, 'p', scopedWhere(full, 'ind', 'p', index, ids), ids, scopedWhere(full, 'ind', 'p', index, []));
  const all = at([]); assert.deepEqual([all.cards.length, all.rest, all.outside], [1, ['مقعد واحد', 'مسؤول عن عملين'], []]);
  const o2 = at(['c3']); assert.deepEqual([o2.cards, o2.rest, o2.outside], [[], ['مسؤول عن عمل واحد'], ['بطاقة واحدة', 'مقعد واحد', 'مسؤول عن عمل واحد']]); assert.doesNotMatch(o2.outside.join(), /سري/);
});
