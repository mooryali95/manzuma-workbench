/* v6.74 (الأداء): الجلب الكامل المرتّب، التقدّم، السقف، التحميل الكسول، countUnder، القياس — node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fetchPaged, fetchAll, PAGE_ROWS, FETCH_MAX } from '../js/data/supabase-adapter.js';
import { loadView, renderLazy, nextToken, _resetLazy } from '../js/lazy-view.js';
import { countUnder, isUnder } from '../js/tasks-model.js';
import { mark, since, summary, progressText, _reset } from '../js/perf.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

/* بانٍ مزيّف يحاكي PostgREST: يسجّل order وrange ويقطع كما يقطع الخادم */
function fakeTable(rows, log) {
  return () => {
    const q = { orders: [], order(k) { this.orders.push(k); return this; },
      range(a, b) { log.push({ orders: [...this.orders], a, b }); return Promise.resolve({ data: rows.slice(a, b + 1), error: null }); } };
    return q;
  };
}

test('fetchAll: يضيف مفتاح ترتيب ثابتاً قبل range ويجلب كل الصفحات (5000 صف)', async () => {
  const rows = Array.from({ length: 5000 }, (_, i) => ({ id: i }));
  const log = [];
  const r = await fetchAll(fakeTable(rows, log));
  assert.equal(r.data.length, 5000); assert.equal(r.truncated, false);
  assert.equal(log.length, 6);   /* 5 كاملة + صفحة فارغة تؤكد النهاية */
  assert.ok(log.every(x => x.orders.at(-1) === 'id'));
  assert.deepEqual([log[1].a, log[1].b], [PAGE_ROWS, 2 * PAGE_ROWS - 1]);
});

test('fetchAll: مفتاح مركّب للجداول بلا id (أعضاء التشكيلات)', async () => {
  const log = [];
  await fetchAll(fakeTable([{ a: 1 }], log), { key: ['formation_id', 'individual_id'] });
  assert.deepEqual(log[0].orders, ['formation_id', 'individual_id']);
});

test('fetchPaged: التقدّم يُبلَّغ بعد كل صفحة، والسقف يقطع بدقة ويعلن', async () => {
  const rows = Array.from({ length: 3500 }, (_, i) => ({ id: i }));
  const seen = [];
  const all = await fetchPaged(async (a, b) => ({ data: rows.slice(a, b + 1) }), { onProgress: n => seen.push(n) });
  assert.deepEqual(seen, [1000, 2000, 3000, 3500]);
  assert.equal(all.truncated, false);
  const cut = await fetchPaged(async (a, b) => ({ data: rows.slice(a, b + 1) }), { max: 2500 });
  assert.equal(cut.data.length, 2500); assert.equal(cut.truncated, true);
  const bad = await fetchPaged(async (a, b) => ({ data: rows.slice(a, b + 1) }), { onProgress: () => { throw new Error('x'); } });
  assert.equal(bad.data.length, 3500, 'خطأ في مستمع التقدّم لا يكسر الجلب');
  assert.equal(FETCH_MAX, 50 * PAGE_ROWS);
});

test('المحوّل: لا جدول أساسي يُجلب بلا صفحات (القطع الصامت عند 1000)', () => {
  const ad = read('js/data/supabase-adapter.js');
  for (const t of ['wb_items', 'wb_concepts', 'wb_tasks', 'wb_decisions', 'wb_risks', 'wb_item_finance', 'wb_finance_links',
    'wb_fin_snapshot', 'wb_individuals', 'wb_entities', 'wb_formation_members', 'wb_formation_entities', 'wb_project_phases']) {
    assert.match(ad, new RegExp(`fetchAll\\(\\(\\) => c\\.from\\('${t}'\\)`), t);
  }
  assert.match(ad, /onLoadProgress/);
  assert.match(read('js/app.js'), /adapter\.onLoadProgress\s*=/);
});

test('countUnder يطابق isUnder لكل عقدة (غير البراند)', () => {
  const nodes = new Map();
  const add = (key, parentKey = null) => nodes.set(key, { key, parentKey, level: key.split(':')[0] });
  add('council:a'); add('concept:c', 'council:a'); add('item:p1', 'concept:c'); add('item:p2', 'item:p1'); add('item:x', 'concept:c');
  const keys = ['item:p2', 'item:p2', 'item:p1', 'item:x', 'item:ghost', null];
  const m = countUnder(nodes, keys);
  for (const k of [...nodes.keys(), 'item:ghost']) {
    assert.equal(m.get(k) || 0, keys.filter(t => isUnder(nodes, t, k)).length, k);
  }
});

test('التحميل الكسول: الوحدة تُجلب مرة، ولا تُرسم بعد تغيّر المسار، والفشل لا يُخزَّن', async () => {
  _resetLazy();
  let loads = 0, drawn = [];
  const loader = async () => { loads++; return { draw: (x) => drawn.push(x) }; };
  const t1 = nextToken();
  assert.equal(await renderLazy('v', loader, 'draw', [1], { token: t1 }), true);
  const t2 = nextToken(); nextToken();   /* انتقال جديد قبل وصول الوحدة */
  assert.equal(await renderLazy('v', loader, 'draw', [2], { token: t2 }), false);
  assert.equal(loads, 1); assert.deepEqual(drawn, [1]);
  let fails = 0, errs = 0;
  const bad = async () => { fails++; throw new Error('net'); };
  await renderLazy('b', bad, 'draw', [], { token: nextToken(), onError: () => errs++ });
  await renderLazy('b', bad, 'draw', [], { token: nextToken(), onError: () => errs++ });
  assert.equal(fails, 2); assert.equal(errs, 2);
  assert.equal(loadView('v', loader) === loadView('v', loader), true);
});

test('app.js: الخريطة والجانت والهيكلة والإدارة كسولة (لا استيراد ثابت)', () => {
  const app = read('js/app.js');
  for (const v of ['map', 'plan-page', 'structure', 'admin']) {   /* Q3: #roadmap صفحة «الخطة» الموحدة (والجانت يُحمَّل داخلها كسولاً) */
    assert.doesNotMatch(app, new RegExp(`^import .* from '\\./views/${v}\\.js'`, 'm'), v);
    assert.match(app, new RegExp(`import\\('\\./views/${v}\\.js'\\)`), v);
  }
});

test('القياس: علامات الإقلاع والملخص ونص التقدّم بصيغ ar.js', () => {
  _reset();
  assert.equal(since('boot-start'), null);
  mark('boot-start'); mark('boot-data'); mark('first-render');
  const s = summary({ rows: 5 });
  assert.ok(Number.isFinite(s.data_ms) && Number.isFinite(s.first_render_ms)); assert.equal(s.rows, 5);
  assert.equal(globalThis.__mwPerf, s);
  assert.equal(progressText(0), 'تحميل البيانات…');
  assert.equal(progressText(1250), 'تحميل البيانات… 1250 سجلاً');
  assert.equal(progressText(5), 'تحميل البيانات… 5 سجلات');
});
