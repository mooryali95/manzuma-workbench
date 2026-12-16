import test from 'node:test';
import assert from 'node:assert/strict';
import { boardCsv, boardCsvRows, boardCsvName, scopeStamp, printScale, BOARD_CSV_COLS } from '../js/board-export-model.js';

const view = { lanes: [
  { key: 'growth', name: 'محفظة النمو', rows: [{ id: 'p1', name: 'الندوة, (5 دول)', state: 'proposed',
    phases: [{ kind: 'operate', kindLabel: 'تشغيل', name: 'تشغيل', start: '2027-05-01', end: '2027-12-31', progress: 0, status: 'not_started', state: 'proposed' },
      { kind: 'design', kindLabel: 'تصميم', name: '=HYPERLINK("x")', start: '2027-01-01', end: '2027-02-24', progress: 30, status: 'in_progress', state: null }],
    milestones: [{ label: 'خطة الدول', date: '2027-02-27', done: false, state: 'proposed' }] }] },
  { key: 'enablers', name: 'الممكنات', rows: [{ id: 'e', name: 'فارغ', state: 'approved', phases: [], milestones: [] }] }] };

test('S4: صفوف CSV بالترتيب، والعمل بلا مراحل يحتفظ بسطر', () => {
  const rows = boardCsvRows(view, { hijriOf: (d) => 'هـ' + d });
  assert.equal(rows.length, 4);
  assert.ok(rows.every(r => r.length === BOARD_CSV_COLS.length));
  assert.deepEqual(rows.map(r => r.at(-1)), ['p1','p1','p1','e']);
  assert.deepEqual(rows[3].slice(0, 3), ['الممكنات', 'فارغ', 'عمل بلا مراحل في السنة']);
  assert.deepEqual(rows.slice(0, 3).map(r => r[2] + ':' + r[5]), ['مرحلة:2027-01-01', 'مرحلة:2027-05-01', 'معلم ◆:2027-02-27']);
  assert.equal(rows[0][10], 'مقترح', 'الاعتماد يرث حالة الصف');
  assert.equal(rows[0][9], 'قيد التنفيذ');
  assert.equal(rows[2][7], 'هـ2027-02-27');
});

test('S4: CSV — BOM وCRLF، تهريب الفواصل، حماية من حقن الصيغ، ولا عمود مالي', () => {
  const csv = boardCsv(view, { hijriOf: () => '', stamp: [['لوحة المجلس', '2027']] });
  assert.ok(csv.startsWith('﻿'));
  assert.ok(csv.includes('\r\n'));
  assert.ok(csv.includes('"الندوة, (5 دول)"'));
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`), 'الصيغة تُعطَّل');
  assert.ok(!/مبلغ|ميزانية|ريال|المالية|cost|amount/i.test(BOARD_CSV_COLS.join() + csv));
  assert.equal(boardCsvName(2027, '2026-12-09'), 'council-board-2027-2026-12-09.csv');
});

test('S4: الختم بأسماء النطاق والفلاتر', () => {
  const st = scopeStamp({ year: 2027, scope: { councils: ['مجلس الحكمة'], portfolios: [] }, lanes: ['growth'], kinds: ['design', 'none'],
    states: ['proposed'], health: ['late'], search: ' ندوة ', shown: 3, total: 18, printedOn: 'اليوم' });
  const m = Object.fromEntries(st);
  assert.equal(m['لوحة المجلس'], '2027');
  assert.equal(m['المجلس'], 'مجلس الحكمة');
  assert.equal(m['الفلاتر'], 'المسار: محفظة النمو · النوع: تصميم، بلا نوع · الاعتماد: مقترح · الصحة: متأخر · بحث: «ندوة»');
  assert.equal(m['الأعمال'], '3 من 18');
  assert.equal(Object.fromEntries(scopeStamp({ year: 2027 }))['المجلس'], 'كل المجالس');
  assert.equal(Object.fromEntries(scopeStamp({ year: 2027 }))['الفلاتر'], 'بلا فلاتر');
});

test('S4: مقياس الطباعة', () => {
  assert.deepEqual(printScale(500), { scale: 1, multi: false });
  assert.deepEqual(printScale(1000), { scale: 0.667, multi: false });
  assert.deepEqual(printScale(2000), { scale: 0.6, multi: true });
  assert.deepEqual(printScale(0), { scale: 1, multi: false });
});
