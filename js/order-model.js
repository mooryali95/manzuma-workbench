/**
 * order-model.js (v6.65)
 * «الإدارة» — المرحلة 3: الترتيب. دوال نقية بلا DOM (مختبرة).
 *  • الترتيب بفجوات (GAP = 10): نقل عنصر بين جارين بينهما فجوة يغيّر صفاً واحداً (منتصف الفجوة)،
 *    وإلا يُعاد ترقيم المجموعة 10، 20، 30… ويُكتب المتغيّر وحده.
 *  • المفتاح: المعرّف، أو مفتاح مركّب لجدولي الربط (formation_id|individual_id).
 */

export const GAP = 10;

const so = (r) => Number(r?.sort_order ?? 0) || 0;
const nameOf = (r) => String(r?.name_ar || r?.name || r?.label_ar || r?.label || '');
export const idKey = (r) => String(r?.id);

/* المجموعات القابلة للترتيب: الجدول، وحقل التجميع، ومفتاح الصف */
export const ORDER_SCOPES = {
  councils:           { table: 'councils', group: null, key: idKey },
  portfolios:         { table: 'portfolios', group: 'council_id', key: idKey },
  concepts:           { table: 'concepts', group: 'portfolio_id', key: idKey },
  brands:             { table: 'brands', group: null, key: idKey },
  /* WP11: الكيانات والأنواع */
  orgs:               { table: 'orgs', group: null, key: idKey },
  council_kinds:      { table: 'council_kinds', group: null, key: idKey },
  portfolio_kinds:    { table: 'portfolio_kinds', group: null, key: idKey },
  formations:         { table: 'formations', group: 'concept_id', key: idKey },
  formation_members:  { table: 'formation_members', group: 'formation_id', key: r => `${r.formation_id}|${r.individual_id}` },
  formation_entities: { table: 'formation_entities', group: 'formation_id', key: r => `${r.formation_id}|${r.entity_id}` }
};
export const keyOfTable = (table) => ORDER_SCOPES[table]?.key || idKey;
/* الجدول من مفتاح المجموعة نفسه (للتراجع) */
export const groupOf = (table, row) => {
  const g = ORDER_SCOPES[table]?.group;
  return g ? String(row?.[g] ?? '') : '';
};

/* بالترتيب ثم بالاسم (أبجدياً بالعربية) */
export function sortRows(rows = []) {
  return [...(rows || [])].sort((a, b) => so(a) - so(b) || nameOf(a).localeCompare(nameOf(b), 'ar'));
}

/* نقل fromId إلى الموضع toIndex (بعد إخراجه) */
export function reorder(ids = [], fromId, toIndex) {
  const list = [...ids].map(String);
  const i = list.indexOf(String(fromId));
  if (i < 0) return list;
  list.splice(i, 1);
  const t = Math.max(0, Math.min(list.length, Number(toIndex) || 0));
  list.splice(t, 0, String(fromId));
  return list;
}

/* خطوة لأعلى (-1) أو لأسفل (+1)، محصورة عند الطرفين */
export function moveBy(ids = [], id, delta) {
  const i = ids.map(String).indexOf(String(id));
  if (i < 0) return [...ids].map(String);
  return reorder(ids, id, Math.max(0, Math.min(ids.length - 1, i + Number(delta || 0))));
}

/* هل يستطيع التحرك؟ { up, down } مع السبب عند الطرف */
export function edgeOf(ids = [], id) {
  const i = ids.map(String).indexOf(String(id));
  return { first: i === 0, last: i === ids.length - 1, index: i };
}

/* العنصر المنقول وحده (إن كان الفرق نقلاً واحداً) */
function movedKey(oldIds, newIds) {
  if (oldIds.length !== newIds.length) return null;
  if (oldIds.every((k, i) => k === newIds[i])) return null;
  for (const k of newIds) {
    const a = oldIds.filter(x => x !== k), b = newIds.filter(x => x !== k);
    if (a.every((x, i) => x === b[i])) return k;
  }
  return null;
}

/**
 * gappedPatch(rows, newIds, keyOf) → [{ key, sort_order }] للصفوف المتغيّرة فقط.
 * rows: صفوف المجموعة الحالية؛ newIds: مفاتيحها بالترتيب الجديد.
 */
export function gappedPatch(rows = [], newIds = [], keyOf = idKey) {
  const byKey = new Map((rows || []).map(r => [String(keyOf(r)), r]));
  const ids = newIds.map(String).filter(k => byKey.has(k));
  const oldIds = sortRows(rows).map(r => String(keyOf(r)));
  const strictly = (seq) => seq.every((k, i) => i === 0 || so(byKey.get(k)) > so(byKey.get(seq[i - 1])));
  const k = movedKey(oldIds, ids);
  if (k === null && oldIds.every((x, i) => x === ids[i])) return [];
  if (k !== null) {
    const rest = ids.filter(x => x !== k);
    if (strictly(rest)) {
      const i = ids.indexOf(k);
      const prev = i > 0 ? so(byKey.get(ids[i - 1])) : null;
      const next = i < ids.length - 1 ? so(byKey.get(ids[i + 1])) : null;
      let v = null;
      if (prev !== null && next !== null) { if (next - prev > 1) v = Math.floor((prev + next) / 2); }
      else if (prev !== null) v = prev + GAP;
      else if (next !== null) v = next - GAP;
      if (v !== null) return so(byKey.get(k)) === v ? [] : [{ key: k, sort_order: v }];
    }
  }
  /* إعادة ترقيم المجموعة 10، 20، 30… */
  return ids.map((key, i) => ({ key, sort_order: (i + 1) * GAP })).filter(p => so(byKey.get(p.key)) !== p.sort_order);
}

/**
 * withHiddenSiblings(table, rows, newIds, all, keyOf) → { rows, newIds } على المجموعة كاملة.
 * المرئي يأخذ مواضع المرئي بالترتيب الجديد، والمخفي يبقى في موضعه من الترتيب الكامل.
 */
export function withHiddenSiblings(table, rows = [], newIds = [], all = null, keyOf = idKey) {
  if (!Array.isArray(all) || !rows.length) return { rows, newIds };
  const g = ORDER_SCOPES[table]?.group;
  const gv = g ? String(rows[0]?.[g] ?? '') : null;
  const sib = all.filter(r => !r?.deleted_at && (g ? String(r?.[g] ?? '') === gv : true));
  const vis = new Set(rows.map(r => String(keyOf(r))));
  const hidden = sib.filter(r => !vis.has(String(keyOf(r))));
  if (!hidden.length) return { rows, newIds };
  const full = sortRows([...rows, ...hidden]);
  const queue = newIds.map(String).filter(k => vis.has(k));
  const merged = full.map(r => { const k = String(keyOf(r)); return vis.has(k) ? queue.shift() : k; });
  return { rows: [...rows, ...hidden], newIds: merged };
}

/* حمولة التراجع: الترتيب الحالي لكل صف */
export function snapshot(rows = [], keyOf = idKey) {
  return (rows || []).map(r => ({ key: String(keyOf(r)), sort_order: so(r) }));
}
/* التالي لعنصر جديد في آخر المجموعة */
export function nextOrder(rows = []) {
  return (rows || []).reduce((m, r) => Math.max(m, so(r)), 0) + GAP;
}

/* الصلاحية: الكاتب والمالك؛ المقترح والمشاهد يريان المقبض معطّلاً بسببه. auth=null (الوضع المحلي) = مالك */
export function canReorder(auth, table = '') {
  if (!ORDER_SCOPES[table] && table) return { ok: false, reason: 'لا ترتيب لهذا النوع' };
  if (!auth) return { ok: true, reason: '' };
  if (auth.isOwner || auth.canWrite) return { ok: true, reason: '' };
  if (auth.canPropose) return { ok: false, reason: 'الترتيب للكاتب والمالك — صلاحيتك اقتراح' };
  return { ok: false, reason: 'صلاحيتك للقراءة فقط' };
}
