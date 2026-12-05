/**
 * move-model.js (WP10)
 * النقل الذري في الهيكل — دوال نقية بلا DOM (مختبرة)، ونظيرتها في القاعدة wb_bulk_move (v6_74_d2_bulk_move.sql).
 *  • الأعمال بين الخطوط/المحافظ: parent_id ← الخط، portfolio_override_id ← محفظة الخط (المحفظة وحدها = خطها الافتراضي).
 *  • الخطوط بين المحافظ: portfolio_id و council_id، وتتبعها تشكيلاتها (council_id) وأعمالها (portfolio_override_id).
 *  • المحافظ بين المجالس: council_id، وتتبعها خطوطها وتشكيلات خطوطها (council_id).
 *  • المجالس بين الكيانات: org_id.
 * القواعد: المالك وحده؛ الهدف حي (isLive: غير محذوف ولا مؤرشف ذاتاً أو وراثةً)؛ المنقول غير محذوف ولا مؤرشف؛
 * المستوى صارم (لا ينقل عنصر تحت نفسه أو تحت مستواه، فلا دورات)؛ الخط الافتراضي لا يُنقل (ينتمي لمحفظته).
 * القرارات السابقة لا تُنقل: council_id فيها ثابت تاريخياً (v6.62)، فتبقى في سجل مجلسها.
 */

import { lifeOf, ownStatus } from './lifecycle-model.js';

export const ITEM_TABLES = ['products', 'initiatives', 'projects'];
export const MAX_MOVE = 500;

/* نوع النقل: جدول المنقول، وجدول الهدف، والتسمية */
export const MOVE_KINDS = {
  works:      { label: 'نقل الأعمال', target: ['concepts', 'portfolios'], noun: 'work', targetNoun: 'الخط أو المحفظة' },
  lines:      { label: 'نقل الخطوط', target: ['portfolios'], noun: 'line', targetNoun: 'المحفظة' },
  portfolios: { label: 'نقل المحافظ', target: ['councils'], noun: 'portfolio', targetNoun: 'المجلس' },
  councils:   { label: 'نقل المجالس', target: ['orgs'], noun: 'council', targetNoun: 'الكيان' }
};

const sid = (v) => v == null ? null : String(v);
const alive = (arr) => (arr || []).filter(r => !r.deleted_at);
const byId = (arr, id) => (arr || []).find(r => sid(r.id) === sid(id)) || null;
const nameOf = (r) => r?.name_ar || r?.name || r?.label_ar || '—';

/* العمل: أين هو من الجداول الثلاثة */
export function findWork(full, id) {
  for (const tb of ITEM_TABLES) { const r = byId(full?.[tb], id); if (r) return { tb, row: r }; }
  return null;
}

/* الهدف المحلول: للأعمال { line, portfolio }؛ للبقية الصف نفسه */
export function resolveTarget(full, kind, target) {
  const t = typeof target === 'object' && target ? target : { id: target };
  if (kind === 'works') {
    let line = t.table !== 'portfolios' ? byId(full?.concepts, t.id) : null;
    let pf = null;
    if (line) pf = byId(full?.portfolios, line.portfolio_id);
    else {
      pf = byId(full?.portfolios, t.id);
      if (pf) line = alive(full?.concepts).find(c => c.is_default_line && sid(c.portfolio_id) === sid(pf.id) && ownStatus(c) !== 'archived') || null;
    }
    return { line, portfolio: pf, row: line || pf, table: line ? 'concepts' : 'portfolios' };
  }
  const tb = MOVE_KINDS[kind]?.target[0];
  const row = tb ? byId(full?.[tb], t.id) : null;
  return { row, table: tb };
}

/**
 * planMove(full, kind, ids, target, { isOwner }) →
 *   { ok, errors[], skipped[{id, reason}], changes[{table, id, field, from, to}], moved[], counts{}, warnings[] }
 * changes تُطبَّق بالترتيب، والتراجع بعكسها (undoChanges).
 */
export function planMove(full, kind, ids = [], target, { isOwner = true } = {}) {
  const out = { ok: false, errors: [], skipped: [], changes: [], moved: [], counts: {}, warnings: [] };
  const spec = MOVE_KINDS[kind];
  if (!spec) { out.errors.push('نوع نقل غير معروف'); return out; }
  if (!isOwner) { out.errors.push('النقل في الهيكل للمالك وحده'); return out; }
  const list = [...new Set((ids || []).map(String))];
  if (!list.length) { out.errors.push('اختر عنصراً واحداً على الأقل'); return out; }
  if (list.length > MAX_MOVE) { out.errors.push(`الحد ${MAX_MOVE} عنصراً في الدفعة الواحدة`); return out; }
  const life = lifeOf(full);
  const tg = resolveTarget(full, kind, target);
  if (!tg.row) {
    out.errors.push(kind === 'works' && tg.portfolio ? 'لا خط افتراضياً لهذه المحفظة؛ اختر خطاً منها' : `${spec.targetNoun} الهدف غير موجود`);
    return out;
  }
  if (!life.isLive(tg.table, tg.row)) { out.errors.push(`${spec.targetNoun} الهدف محذوف أو مؤرشف؛ استعده أولاً`); return out; }
  if (kind === 'works' && tg.portfolio && !life.isLive('portfolios', tg.portfolio)) { out.errors.push('المحفظة الهدف محذوفة أو مؤرشفة'); return out; }

  const add = (table, id, field, from, to) => { if (sid(from) !== sid(to)) out.changes.push({ table, id: String(id), field, from: from ?? null, to: to ?? null }); };
  const bump = (k, n = 1) => { out.counts[k] = (out.counts[k] || 0) + n; };
  const srcOk = (tb, row, id) => {
    if (!row) { out.skipped.push({ id, reason: 'غير موجود' }); return false; }
    if (row.deleted_at) { out.skipped.push({ id, reason: 'محذوف' }); return false; }
    if (ownStatus(row) === 'archived') { out.skipped.push({ id, reason: 'مؤرشف؛ استعده أولاً' }); return false; }
    return true;
  };
  let crossCouncil = 0;

  if (kind === 'works') {
    const line = tg.line, pfId = line.portfolio_id ?? tg.portfolio?.id ?? null;
    for (const id of list) {
      const w = findWork(full, id);
      if (!srcOk(w?.tb, w?.row, id)) continue;
      if (sid(w.row.parent_id) === sid(line.id) && sid(w.row.portfolio_override_id ?? pfId) === sid(pfId)) { out.skipped.push({ id, reason: 'في الهدف أصلاً' }); continue; }
      const oldLine = byId(full?.concepts, w.row.parent_id);
      if (sid(oldLine?.council_id) !== sid(line.council_id)) crossCouncil++;
      add(w.tb, id, 'parent_id', w.row.parent_id, line.id);
      add(w.tb, id, 'portfolio_override_id', w.row.portfolio_override_id, pfId);
      out.moved.push(id); bump('work');
    }
  } else if (kind === 'lines') {
    const pf = tg.row;
    for (const id of list) {
      const c = byId(full?.concepts, id);
      if (!srcOk('concepts', c, id)) continue;
      if (c.is_default_line) { out.skipped.push({ id, reason: 'الخط الافتراضي يتبع محفظته ولا يُنقل' }); continue; }
      if (sid(c.portfolio_id) === sid(pf.id)) { out.skipped.push({ id, reason: 'في الهدف أصلاً' }); continue; }
      if (sid(c.council_id) !== sid(pf.council_id)) crossCouncil++;
      add('concepts', id, 'portfolio_id', c.portfolio_id, pf.id);
      add('concepts', id, 'council_id', c.council_id, pf.council_id);
      for (const f of alive(full?.formations)) if (sid(f.concept_id) === id) { add('formations', f.id, 'council_id', f.council_id, pf.council_id); bump('formation'); }
      for (const tb of ITEM_TABLES) for (const w of alive(full?.[tb])) if (sid(w.parent_id) === id && w.portfolio_override_id != null) {
        add(tb, w.id, 'portfolio_override_id', w.portfolio_override_id, pf.id); bump('work');
      }
      out.moved.push(id); bump('line');
    }
  } else if (kind === 'portfolios') {
    const cn = tg.row;
    for (const id of list) {
      const p = byId(full?.portfolios, id);
      if (!srcOk('portfolios', p, id)) continue;
      if (sid(p.council_id) === sid(cn.id)) { out.skipped.push({ id, reason: 'في الهدف أصلاً' }); continue; }
      crossCouncil++;
      add('portfolios', id, 'council_id', p.council_id, cn.id);
      for (const c of alive(full?.concepts)) if (sid(c.portfolio_id) === id) {
        add('concepts', c.id, 'council_id', c.council_id, cn.id); bump('line');
        for (const f of alive(full?.formations)) if (sid(f.concept_id) === sid(c.id)) { add('formations', f.id, 'council_id', f.council_id, cn.id); bump('formation'); }
        for (const tb of ITEM_TABLES) bump('work', alive(full?.[tb]).filter(w => sid(w.parent_id) === sid(c.id)).length);
      }
      out.moved.push(id); bump('portfolio');
    }
  } else if (kind === 'councils') {
    const org = tg.row;
    for (const id of list) {
      const c = byId(full?.councils, id);
      if (!srcOk('councils', c, id)) continue;
      if (sid(c.org_id) === sid(org.id)) { out.skipped.push({ id, reason: 'في الهدف أصلاً' }); continue; }
      add('councils', id, 'org_id', c.org_id, org.id);
      bump('portfolio', alive(full?.portfolios).filter(p => sid(p.council_id) === id).length);
      out.moved.push(id); bump('council');
    }
    if (out.moved.length) out.warnings.push('صلاحيات الكيان تتبع المجلس إلى كيانه الجديد');
  }
  if (crossCouncil) out.warnings.push(`${crossCouncil} ينتقل إلى مجلس آخر: تتغير صلاحيات الوصول تبعاً له، والقرارات السابقة تبقى في سجل مجلسها`);
  if (!out.moved.length && !out.errors.length) out.errors.push('لا شيء يُنقل');
  out.ok = !out.errors.length;
  out.target = { table: tg.table, id: tg.row.id, name: nameOf(tg.row) };
  return out;
}

/* عكس التغييرات (بالترتيب المعكوس) */
export function undoChanges(changes = []) {
  return [...changes].reverse().map(c => ({ ...c, from: c.to, to: c.from }));
}

/* تطبيق نقي على نسخة البيانات (للمخزن والوضع المحلي) — يعيد عدد الصفوف المعدّلة */
export function applyChanges(full, changes = []) {
  let n = 0;
  for (const c of changes) {
    const r = byId(full?.[c.table], c.id);
    if (r) { r[c.field] = c.to; n++; }
  }
  return n;
}

/* تعارض التراجع: صف تغيّر بعد النقل (قيمته ليست ما كتبه النقل) */
export function undoConflicts(full, changes = []) {
  return changes.filter(c => { const r = byId(full?.[c.table], c.id); return !r || sid(r[c.field]) !== sid(c.to); });
}

/* ملخص الأثر بالعربية (بلا أرقام مالية) */
export function impactLines(plan, countFn) {
  const order = ['council', 'portfolio', 'line', 'formation', 'work'];
  return order.filter(k => plan.counts?.[k]).map(k => countFn(plan.counts[k], k));
}
