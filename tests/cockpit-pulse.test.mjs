/* L5 «قمرة القيادة»: الأرقام الثلاثة = صفوف قوائمها (مصدر واحد)، بالمستوى والصلاحيات؛ والجملة والأسهم والختم المحلي */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCockpit, pulseRows, pulseHref, pulseBack, pulseArrow, rollStamp, pulseStampKey, PULSE_KEYS, isPulseKey } from '../js/cockpit-model.js';
import { execVerdict } from '../js/exec-summary-model.js';
import { parseFilters, serializeFilters } from '../js/filters.js';

const T = '2026-12-18';
const full = () => ({
  orgs: [{ id: 'o1', name_ar: 'منظومة' }, { id: 'o2', name_ar: 'CMO' }],
  brands: [{ id: 'b1', name: 'براند', org_id: 'o1' }],
  councils: [{ id: 'c1', name_ar: 'تنفيذي', org_id: 'o1' }, { id: 'c2', name_ar: 'CMO', org_id: 'o2' }],
  portfolios: [{ id: 'p1', council_id: 'c1', kind: 'growth' }, { id: 'p2', council_id: 'c2', kind: 'growth' }],
  concepts: [], products: [], initiatives: [{ id: 'i1', name: 'مبادرة معرّضة', portfolio_id: 'p2' }],
  projects: [{ id: 'w1', name: 'متأخر 1', portfolio_id: 'p1' }, { id: 'w2', name: 'معرّض 1', portfolio_id: 'p1' },
    { id: 'w3', name: 'متأخر CMO', portfolio_id: 'p2' }, { id: 'w4', name: 'موقوف', portfolio_id: 'p1' },
    { id: 'w5', name: 'على المسار بمعلم فائت', portfolio_id: 'p1' }, { id: 'wx', name: 'مؤرشف متأخر', portfolio_id: 'p1', archived_at: '2026-01-01' }],
  project_phases: [{ id: 'm', item_id: 'w5', name_ar: 'معلم', end_date: '2026-12-01', status: 'not_started', is_milestone: true }],
  council_reqs: [{ id: 'r1', council_id: 'c1', title: 'الميثاق', status: 'pending' }, { id: 'r2', council_id: 'c2', title: 'اللائحة', status: 'pending' }],
  tasks: []
});
const V = { w1: 'late', w3: 'late', wx: 'late', w2: 'at_risk', i1: 'at_risk', w4: 'paused', w5: 'on_track' };
const base = (o = {}) => ({ today: T, reqsOn: true, healthOf: w => V[w.id] || 'noplan', ...o });
const ROLES = {
  owner: { owner: true },
  editor: { owner: false, canWrite: (cid) => cid === 'c1' },
  viewer: { owner: false, canWrite: () => false },
  noPortfolios: { owner: false, canWrite: () => true, access: { canSee: (k) => k !== 'portfolios' } }
};
const LEVELS = { top: undefined, o1: { orgId: 'o1' }, o2: { orgId: 'o2' } };

test('لكل مستوى وصلاحية: العدد = عدد صفوف القائمة، والمتأخر لا يعدّ المعلم المتأخر', () => {
  for (const [rn, r] of Object.entries(ROLES)) for (const [ln, level] of Object.entries(LEVELS)) {
    const m = buildCockpit(full(), base({ ...r, ...(level ? { level } : {}) }));
    for (const k of PULSE_KEYS) assert.equal(m.counts[k], pulseRows(m, k).length, `${rn}/${ln}/${k}`);
    assert.ok(!pulseRows(m, 'late').some(x => x.type === 'milestone_late'), `${rn}/${ln}`);
    assert.equal(m.counts.late, m.late);
    assert.equal(m.counts.need, m.needs.all.length);
  }
});

test('القيم المتوقعة: القمة والكيان والمحرر والمشاهد وبلا «المحافظ»', () => {
  const c = (o) => buildCockpit(full(), base(o)).counts;
  assert.deepEqual(c(ROLES.owner), { late: 2, risk: 2, need: 5 });   /* 2 متأخر + معلم متأخر + 2 متطلبات (المؤرشف والموقوف خارج) */
  assert.deepEqual(c({ ...ROLES.owner, level: { orgId: 'o1' } }), { late: 1, risk: 1, need: 3 });
  assert.deepEqual(c({ ...ROLES.owner, level: { orgId: 'o2' } }), { late: 1, risk: 1, need: 2 });
  /* المحرر في c1: المتأخر في CMO «للمتابعة» — يُعدّ في «متأخر» ولا يُعدّ في «ينتظر قراري» */
  assert.deepEqual(c(ROLES.editor), { late: 2, risk: 2, need: 3 });
  assert.deepEqual(c(ROLES.viewer), { late: 2, risk: 2, need: 0 });
  assert.deepEqual(c(ROLES.noPortfolios), { late: 0, risk: 0, need: 2 });
});

test('صفوف المعرّض: روابط العمل، و«للمتابعة» لما لا يُكتب فيه', () => {
  const m = buildCockpit(full(), base(ROLES.editor));
  assert.deepEqual(pulseRows(m, 'risk').map(r => [r.key, r.follow]).sort(), [['risk:i1', true], ['risk:w2', false]]);
  assert.match(pulseRows(m, 'risk')[0].href, /^#item\?id=/);
  assert.deepEqual(pulseRows(m, 'nope'), []);
});

test('«العودة» من قائمة الرقم: إلى حيث فُتحت وبالمستوى نفسه، ولا f_o فارغ لقائمة كيان', () => {
  const E = { orgId: 'o1', brandId: '', orgName: 'منظومة' };
  assert.deepEqual(pulseBack({}, ''), { href: '#home?f_o=', label: 'العودة إلى الملخص' });
  assert.deepEqual(pulseBack(E), { href: '#home?f_o=o1', label: 'العودة إلى الملخص' });
  assert.deepEqual(pulseBack(E, 'councils'), { href: '#councils?f_o=', label: 'العودة إلى الكيانات' });
  assert.deepEqual(pulseBack({ ...E, brandId: 'b1' }, 'councils').href, '#councils?f_o=&f_b=b1');
  assert.deepEqual(pulseBack({ ...E, brandId: 'b1' }, 'org'), { href: '#org?o=o1&f_o=o1&f_b=b1', label: 'العودة إلى منظومة' });
  assert.equal(pulseBack({ brandId: 'b1' }, 'org').href, '#home?f_o=&f_b=b1', 'bk=org بلا كيان ← الملخص');
});

test('رابط القائمة يحمل المستوى صريحاً، وfh يمر عبر الفلاتر', () => {
  assert.equal(pulseHref('late', {}), '#structure?fh=late&f_o=');
  assert.equal(pulseHref('risk', { orgId: 'o1', brandId: 'b1' }), '#structure?fh=risk&f_o=o1&f_b=b1');
  assert.equal(parseFilters({ fh: 'need' }).fh, 'need');
  assert.equal(parseFilters({ fh: 'x' }).fh, undefined);
  assert.equal(serializeFilters(parseFilters({ fh: 'late', f_o: 'o1' })).fh, 'late');
  assert.ok(isPulseKey('risk') && !isPulseKey('milestone_late'));
});

test('الجملة (P1a: execVerdict وحدها): بنود الطابور لا تُحمِّر الحكم، والمتأخر والمعرّض يُذكران دائماً', () => {
  assert.equal(execVerdict({ late: 0, risk: 0, need: 0 }, 5).tone, 'green');
  const need = execVerdict({ late: 0, risk: 0, need: 4 }, 10);
  assert.equal(need.tone, 'amber'); assert.equal(need.text, 'Value\u200F على المسار، مع 4 بنود تحتاج انتباهك');
  assert.match(execVerdict({ late: 1, risk: 0, need: 4 }, 10).text, /على المسار، مع عمل واحد متأخر يحتاج انتباهك/);
  const red = execVerdict({ late: 3, risk: 0, need: 0 }, 6);
  assert.equal(red.tone, 'red'); assert.equal(red.head, 'تحتاج تدخلك');
});

test('السهم: ↑ ↓ = ولا سهم بلا سابق', () => {
  assert.equal(pulseArrow(3, null), null);
  assert.equal(pulseArrow(3, undefined), null);
  assert.equal(pulseArrow(3, 1).glyph, '↑');
  assert.equal(pulseArrow(1, 3).dir, 'down');
  assert.equal(pulseArrow(2, 2).glyph, '=');
});

test('الختم المحلي: لا سابق أول مرة، ويصير الأمس سابقاً، وثابت في اليوم نفسه', () => {
  const a = rollStamp(null, T, { late: 1, risk: 2, need: 3 });
  assert.equal(a.prev, null);
  const b = rollStamp(a.next, T, { late: 5, risk: 5, need: 5 });
  assert.equal(b.prev, null);
  const c = rollStamp(b.next, '2026-12-19', { late: 0, risk: 0, need: 0 });
  assert.deepEqual(c.prev, { late: 5, risk: 5, need: 5 });
  const d = rollStamp(c.next, '2026-12-19', { late: 9, risk: 9, need: 9 });
  assert.deepEqual(d.prev, { late: 5, risk: 5, need: 5 });
  assert.equal(rollStamp({ day: T, cur: { late: 'x' } }, T, {}).prev, null);
});

test('مفتاح الختم: لكل مستخدم وبصمة صلاحية ومستوى', () => {
  const owner = { userId: 'u1', role: 'owner' };
  const k = pulseStampKey(owner, {});
  assert.equal(k, pulseStampKey({ ...owner }, {}));
  assert.notEqual(k, pulseStampKey({ userId: 'u2', role: 'owner' }, {}));
  assert.notEqual(k, pulseStampKey({ userId: 'u1', role: 'viewer' }, {}));
  assert.notEqual(pulseStampKey({ ...owner, views: ['tree'] }, {}), pulseStampKey({ ...owner, views: ['tree', 'portfolios'] }, {}));
  assert.notEqual(pulseStampKey({ ...owner, councils: ['c1:editor'] }, {}), pulseStampKey({ ...owner, councils: ['c2:editor'] }, {}));
  assert.equal(pulseStampKey({ ...owner, views: ['b', 'a'] }, {}), pulseStampKey({ ...owner, views: ['a', 'b'] }, {}));
  assert.notEqual(k, pulseStampKey(owner, { orgId: 'o1' }));
  assert.match(pulseStampKey(owner, { orgId: 'o1', brandId: 'b1' }), /#o:o1:b:b1$/);
});
