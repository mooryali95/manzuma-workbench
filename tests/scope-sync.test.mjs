import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveScope, pinnedIndexOf, isTypingTarget, scopedState, dropStaleCouncil, STALE_COUNCIL_MSG } from '../js/scope-sync.js';

const store = {
  councilId: 'c1',
  councils: [{ id: 'c1', name_ar: 'منظومة', color: '#111' }, { id: 'c2', name_ar: 'الإبداع', short_ar: 'إبداع' }],
  get currentCouncil() { return this.councils[0]; },
  full: { portfolios: [{ id: 'p1', name_ar: 'محفظة النمو', council_id: 'c2', color: '#0a0' }, { id: 'p2', name_ar: 'بلا مجلس' }] },
  inScope: (t, id) => id === 'here',
  councilOfNode: (k) => ({ 'item:x': 'c2', 'concept:y': 'c2' }[k] ?? null)
};

test('v6.60: المحفظة ← مجلسها ونص الشارة', () => {
  const s = deriveScope('portfolio', { pf: 'p1' }, store);
  assert.equal(s.councilId, 'c2'); assert.equal(s.pfId, 'p1');
  assert.equal(s.label.kind, 'portfolio');
  assert.equal(s.label.text, '● إبداع › محفظة النمو');
  assert.equal(s.label.short, 'محفظة النمو'); assert.equal(s.label.color, '#0a0');
  assert.equal(deriveScope('portfolio', { pf: 'p2' }, store).councilId, 'c1', 'بلا council_id ← الحالي');
  assert.equal(deriveScope('portfolio', { pf: 'zz' }, store).label.kind, 'all');
});

test('v6.60: f_c مجلس واحد أو عدة', () => {
  const one = deriveScope('board', { f_c: 'c1' }, store);
  assert.equal(one.councilId, 'c1'); assert.equal(one.label.text, '● منظومة');
  const many = deriveScope('board', { f_c: 'c1,c2' }, store);
  assert.equal(many.councilId, null); assert.equal(many.label.text, '● مجلسان', 'U1: عدة مجالس لا تُعرض «كل المحافظ»'); assert.deepEqual(many.councilIds, ['c1', 'c2']);
});

test('v6.60: العنصر والمفهوم و?council= كما كانت', () => {
  assert.equal(deriveScope('item', { id: 'x' }, store).councilId, 'c2');
  assert.equal(deriveScope('item', { id: 'here' }, store).councilId, null, 'في النطاق: لا تبديل');
  assert.equal(deriveScope('concept', { id: 'y' }, store).councilId, 'c2');
  assert.equal(deriveScope('today', { council: 'c2' }, store).councilId, 'c2');
  assert.equal(deriveScope('orbit', { c: 'c2' }, store).councilId, 'c2');
  assert.equal(deriveScope('item', { id: 'x' }, store).label.kind, 'council', 'U1: الشارة صادقة في صفحة التفاصيل');
});

test('v6.60: بلا نطاق ← كل المحافظ', () => {
  const s = deriveScope('today', {}, store);
  assert.deepEqual([s.councilId, s.pfId, s.label.text], [null, null, '◎ كل المحافظ']);
  assert.equal(deriveScope('board', {}, null).label.kind, 'all');
});

test('v6.60: مفاتيح المثبّتات وأهداف الكتابة', () => {
  assert.equal(pinnedIndexOf({ ctrlKey: true, code: 'Digit3', key: '3' }), 2);
  assert.equal(pinnedIndexOf({ metaKey: true, key: '9' }), 8);
  assert.equal(pinnedIndexOf({ key: '1' }), -1);
  assert.equal(pinnedIndexOf({ ctrlKey: true, code: 'Digit0', key: '0' }), -1);
  assert.equal(isTypingTarget({ tagName: 'INPUT' }), true);
  assert.equal(isTypingTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isTypingTarget({ tagName: 'BUTTON' }), false);
});

test('v6.61: بلا نطاق ← «كل المحافظ» حتى لو كان المجلس الحالي محدداً', () => {
  for (const v of ['board', 'matrix', 'roadmap', 'bigtree', 'today']) {
    const s = deriveScope(v, {}, store);
    assert.equal(s.councilId, null, v); assert.equal(s.label.kind, 'all', v);
  }
  assert.equal(deriveScope('board', { f_c: '' }, store).label.kind, 'all', 'f_c فارغ = الكل');
  assert.equal(deriveScope('orbit', { c: 'c2' }, store).councilId, 'c2');
});

test('v6.61: scopedState — الكل اتحاد كل المجالس، f_c يضيّق', () => {
  const data = { portfolios: [{ id: 1, council_id: 'c1' }, { id: 2, council_id: 'c2' }], projects: [{ id: 'a', c: 'c1' }, { id: 'b', c: 'c2' }] };
  const st = { councils: store.councils, state: { portfolios: [data.portfolios[0]] },
    scopeFor: (id) => ({ portfolios: data.portfolios.filter(p => p.council_id === id), projects: data.projects.filter(p => p.c === id) }) };
  assert.deepEqual(scopedState(st, []).portfolios.map(p => p.id), [1, 2]);
  assert.deepEqual(scopedState(st, []).projects.map(p => p.id), ['a', 'b']);
  assert.deepEqual(scopedState(st, ['c2']).projects.map(p => p.id), ['b']);
  assert.deepEqual(scopedState(st, ['zz']).projects.length, 0, 'U1: مجلس مجهول (أو كيان بلا مجالس) ← لا بيانات، لا «الكل»');
});

test('v6.61: clearScope يمسح النطاق المحفوظ و f_c= صريح', async () => {
  const mem = {}; globalThis.sessionStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); } };
  const { parseScoped, rememberScope, clearScope } = await import('../js/filters.js').catch(() => ({}));
  if (!parseScoped) return;   /* filters.js يحتاج DOM في بعض البيئات */
  rememberScope({ c: ['c1'] });
  assert.deepEqual(parseScoped({}).c, ['c1'], 'يُستعاد بلا رابط');
  assert.deepEqual(parseScoped({ f_c: '' }).c, [], 'f_c فارغ يمسح');
  assert.deepEqual(parseScoped({}).c, []);
  rememberScope({ c: ['c1'] }); clearScope();
  assert.deepEqual(parseScoped({}).c, []);
});

/* ─── v6.64: رابط بمجلس حُذف أو دُمج أو أُرشف ← «كل المجالس» ─── */
test('v6.64: dropStaleCouncil يُسقط المجلس غير الحي من الرابط', () => {
  const r = dropStaleCouncil('board', { council: 'gone', f_c: 'c1,gone', q: 'x' }, store);
  assert.equal(r.changed, true);
  assert.deepEqual(r.params, { f_c: 'c1', q: 'x' });
  assert.deepEqual(dropStaleCouncil('orbit', { c: 'gone' }, store).params, {});
  assert.deepEqual(dropStaleCouncil('board', { f_c: 'gone' }, store).params, {});
  const same = { council: 'c1' };
  assert.equal(dropStaleCouncil('board', same, store).changed, false);
  assert.equal(dropStaleCouncil('board', same, store).params, same);
  assert.match(STALE_COUNCIL_MSG, /كل المجالس/);
});
test('v6.64: deriveScope لا يعيد معرّف مجلس غير حي', () => {
  const s = deriveScope('board', { council: 'gone' }, store);
  assert.equal(s.councilId, null);
  assert.equal(s.label.kind, 'all');
});
test('v6.64: parseScoped يُسقط مجلساً غير حي من الرابط ومن المحفوظ', async () => {
  const mem = {}; globalThis.sessionStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); } };
  const { parseScoped, rememberScope, setLiveCouncils } = await import('../js/filters.js').catch(() => ({}));
  if (!parseScoped) return;
  setLiveCouncils(() => ['c1', 'c2']);
  try {
    assert.deepEqual(parseScoped({ f_c: 'gone' }).c, [], 'رابط بمجلس مدموج ← كل المجالس');
    assert.deepEqual(parseScoped({ f_c: 'c1,gone' }).c, ['c1']);
    rememberScope({ c: ['gone'] });
    assert.deepEqual(parseScoped({}).c, [], 'المحفوظ القديم لا يُستعاد');
    assert.equal(parseScoped({ arch: '1' }).arch, true, '«يشمل المؤرشف»');
  } finally { setLiveCouncils(null); }
});

test('R5: dropStaleCouncil يُسقط c غير الحي في «تحرير الهيكل» و«الوسوم» كالإدارة', () => {
  const st = { councils: [{ id: 'c1' }] };
  for (const v of ['build', 'tags', 'admin']) {
    const r = dropStaleCouncil(v, { c: 'gone', status: 'paused' }, st);
    assert.ok(r.changed, v); assert.deepEqual(r.params, { status: 'paused' }, v);
    assert.equal(dropStaleCouncil(v, { c: 'c1' }, st).changed, false, v + ': الحي باقٍ');
  }
  assert.equal(typeof STALE_COUNCIL_MSG, 'string');
});
