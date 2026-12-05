/**
 * governance-model.js (سير الحوكمة)
 * دوال نقية بلا DOM (مختبرة في tests/governance-model.test.mjs):
 *  - عارض السجل (wb_audit) للمالك: تطبيع الصفوف، الفلترة، الملخص، والتصدير (CSV).
 *  - جدول أعمال الاجتماع ومحضره من القرارات المنتظرة لكل مجلس.
 *  - إشعارات «أُبطل القرار» و«صُحّح القرار».
 *  - فحص سلامة سجل القرارات (لتبويب «البيانات»).
 */
import { supersedeMap, deriveCouncil, openActions } from './decisions-model.js';

const sid = (x) => String(x ?? '');
const ITEM_TABLES = ['products', 'initiatives', 'projects'];
const liveItem = (r) => r && r.is_active !== false && !r.archived_at && !r.deleted_at;

/* ─── عارض السجل ─── */

export const AUDIT_ACTIONS = ['INSERT', 'UPDATE', 'DELETE'];
export const AUDIT_ACTION_LABEL = { INSERT: 'إضافة', UPDATE: 'تعديل', DELETE: 'حذف' };
export const AUDIT_TABLE_LABEL = {
  wb_items: 'الأعمال', wb_concepts: 'الخطوط', wb_portfolios: 'المحافظ', wb_brands: 'البراندات',
  wb_councils: 'المجالس', wb_decisions: 'القرارات', wb_council_access: 'صلاحيات المجالس'
};
export const AUDIT_PAGE = 500;

/* صف السجل بشكل موحّد سواء جاء من wb_audit أو من audit_log المحلي */
export function normalizeAudit(r = {}) {
  if (r.table_name || r.old_row || r.new_row) {
    const row = r.new_row || r.old_row || {};
    return {
      id: sid(r.id), at: r.at || r.created_at || '', actor: sid(r.actor_email || r.actor || ''),
      table: sid(r.table_name), rowId: sid(r.row_id), action: AUDIT_ACTION_LABEL[r.action] ? r.action : 'UPDATE',
      name: sid(row.name_ar || row.name || row.outcome || ''), changed: changedKeys(r.old_row, r.new_row)
    };
  }
  /* audit_log المحلي: { actor, action, entity, entity_id, summary_ar, created_at } */
  const a = String(r.action || '').toLowerCase();
  return {
    id: sid(r.id), at: r.created_at || r.at || '', actor: sid(r.actor || ''),
    table: r.entity ? 'wb_' + String(r.entity).replace(/^wb_/, '') : '', rowId: sid(r.entity_id || ''),
    action: /del|remov|حذف/.test(a) ? 'DELETE' : /creat|add|insert|إضافة/.test(a) ? 'INSERT' : 'UPDATE',
    name: sid(r.summary_ar || r.summary || ''), changed: []
  };
}

/* الحقول التي تغيّرت فعلاً (بلا حقول الختم الزمني) */
const NOISE = new Set(['updated_at', 'created_at']);
export function changedKeys(oldRow, newRow) {
  if (!oldRow || !newRow) return [];
  const keys = new Set([...Object.keys(oldRow), ...Object.keys(newRow)]);
  return [...keys].filter(k => !NOISE.has(k) && JSON.stringify(oldRow[k]) !== JSON.stringify(newRow[k])).sort();
}

/* f: { table, action, actor, from, to (YYYY-MM-DD), q } — الأحدث أولاً */
export function filterAudit(rows, f = {}) {
  const q = String(f.q || '').trim().toLowerCase();
  const actor = String(f.actor || '').trim().toLowerCase();
  const from = f.from ? Date.parse(f.from + 'T00:00:00+03:00') : null;
  const to = f.to ? Date.parse(f.to + 'T23:59:59.999+03:00') : null;
  return (rows || []).map(r => (r && r.changed ? r : normalizeAudit(r))).filter(r => {
    if (f.table && r.table !== f.table) return false;
    if (f.action && r.action !== f.action) return false;
    if (actor && !r.actor.toLowerCase().includes(actor)) return false;
    const t = Date.parse(r.at);
    if (from != null && !(t >= from)) return false;
    if (to != null && !(t <= to)) return false;
    if (q && ![r.name, r.rowId, r.table, r.changed.join(' ')].join(' ').toLowerCase().includes(q)) return false;
    return true;
  }).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

export function auditSummary(rows) {
  const by = { INSERT: 0, UPDATE: 0, DELETE: 0 };
  const actors = new Set(), tables = new Set();
  for (const r of rows || []) { by[r.action] = (by[r.action] || 0) + 1; if (r.actor) actors.add(r.actor); if (r.table) tables.add(r.table); }
  return { total: (rows || []).length, ...by, actors: [...actors].sort(), tables: [...tables].sort() };
}

/* CSV بترميز يحفظ العربية في Excel (BOM) ويحمي من حقن الصيغ */
export function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
export function auditCsv(rows) {
  const head = ['at', 'actor', 'table', 'table_ar', 'action', 'action_ar', 'row_id', 'name', 'changed'];
  const lines = [head.join(',')];
  for (const r of rows || []) {
    lines.push([r.at, r.actor, r.table, AUDIT_TABLE_LABEL[r.table] || '', r.action, AUDIT_ACTION_LABEL[r.action] || '',
      r.rowId, r.name, (r.changed || []).join(' ')].map(csvCell).join(','));
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
}

/* ─── جدول الأعمال والمحضر ─── */

function snapOf(full = {}) {
  const items = ITEM_TABLES.flatMap(t => (full[t] || []).map(r => ({ ...r, _t: t })));
  return { items, portfolios: full.portfolios || [], concepts: full.concepts || [] };
}

/**
 * agendaFor(full, councilId, now) → { pending:[{id,name,question,table}], followUp:[decision+state], decisionsCount }
 *  البنود: الأعمال الحية في المجلس التي تنتظر قراراً (orbit_decision)، ثم التكليفات المفتوحة لقراراته.
 */
export function agendaFor(full = {}, councilId, now = Date.now()) {
  const snap = snapOf(full);
  const cid = sid(councilId);
  const inCouncil = (itemId) => !cid || sid(deriveCouncil(itemId, snap)) === cid;
  const pending = snap.items
    .filter(i => liveItem(i) && String(i.orbit_decision || '').trim() && inCouncil(i.id))
    .map(i => ({ id: sid(i.id), name: i.name_ar || i.name || '—', question: String(i.orbit_decision).trim(), table: i._t }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  const decisions = (full.decisions || []).filter(d => !cid || sid(d.council_id || deriveCouncil(d.item_id, snap)) === cid);
  const names = new Map(snap.items.map(i => [sid(i.id), i.name_ar || i.name || '']));
  const followUp = openActions(decisions, now).map(d => ({ ...d, itemName: names.get(sid(d.item_id)) || '' }));
  return { pending, followUp, decisionsCount: decisions.length };
}

/* نص جدول الأعمال (للنسخ أو الطباعة النصية) */
export function agendaText({ title, date, pending = [], followUp = [] }) {
  const L = [`جدول أعمال ${title}`, `التاريخ: ${date}`, ''];
  if (pending.length) {
    L.push(`أولاً: قرارات مطلوبة (${pending.length})`);
    pending.forEach((p, i) => L.push(`${i + 1}. ${p.name}: ${p.question}`, '   القرار: ____________________'));
  } else L.push('أولاً: لا قرارات منتظرة.');
  L.push('');
  if (followUp.length) {
    L.push(`ثانياً: متابعة التكليفات (${followUp.length})`);
    followUp.forEach((d, i) => L.push(`${i + 1}. ${d.itemName ? d.itemName + ': ' : ''}${d.action}${d.action_owner ? ` (${d.action_owner})` : ''}${d.action_due ? ` · ${d.action_due}` : ''}`));
  } else L.push('ثانياً: لا تكليفات مفتوحة.');
  return L.join('\n');
}

/* ─── إشعارات الإبطال والتصحيح ─── */

/**
 * decisionNotices(decisions, sinceIso, me) → [{ type:'voided'|'superseded', id, at, by, itemId, text }]
 *  ما أُبطل أو صُحّح بعد آخر اطلاع، ولا يُبلَّغ المرء بما صنعه بنفسه (إن عُرف الفاعل).
 */
export function decisionNotices(decisions, sinceIso, me = '') {
  const since = sinceIso ? Date.parse(sinceIso) : 0;
  const mine = String(me || '').toLowerCase();
  const byId = new Map((decisions || []).map(d => [sid(d.id), d]));
  const out = [];
  for (const d of decisions || []) {
    if (d.voided_at && Date.parse(d.voided_at) > since && (!mine || String(d.voided_by || '').toLowerCase() !== mine)) {
      out.push({ type: 'voided', id: sid(d.id), at: d.voided_at, by: d.voided_by || '', itemId: sid(d.item_id),
        text: `أُبطل القرار «${clip(d.outcome)}»${d.void_reason ? ` — ${d.void_reason}` : ''}` });
    }
    if (d.supersedes_id != null && !d.voided_at && Date.parse(d.decided_at || d.created_at) > since
        && (!mine || String(d.decided_by || d.created_by || '').toLowerCase() !== mine)) {
      const old = byId.get(sid(d.supersedes_id));
      out.push({ type: 'superseded', id: sid(d.id), at: d.decided_at || d.created_at, by: d.decided_by || '', itemId: sid(d.item_id),
        text: `صُحّح القرار «${clip(old?.outcome)}» إلى «${clip(d.outcome)}»` });
    }
  }
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
const clip = (s, n = 60) => { const t = String(s || '').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

/* ─── سلامة سجل القرارات ─── */

/**
 * decisionsIntegrity(full, auditRows?) → { issues:[{code,id,text}], ok, checked }
 *  codes: missing_supersedes (يشير إلى قرار غير موجود) · cross_item (يصحّح قرار مبادرة أخرى)
 *         cycle (حلقة تصحيح) · double_superseded (قرار صحّحه أكثر من قرار حي)
 *         void_no_reason · no_outcome · purged (صف DELETE على wb_decisions في السجل)
 */
export function decisionsIntegrity(full = {}, auditRows = null) {
  const ds = full.decisions || [];
  const byId = new Map(ds.map(d => [sid(d.id), d]));
  const issues = [];
  const add = (code, id, text) => issues.push({ code, id: sid(id), text });
  const succ = new Map();
  for (const d of ds) {
    if (!String(d.outcome || '').trim()) add('no_outcome', d.id, 'قرار بلا نص');
    if (d.voided_at && !String(d.void_reason || '').trim()) add('void_no_reason', d.id, 'قرار مُبطل بلا سبب');
    if (d.supersedes_id == null) continue;
    const prev = byId.get(sid(d.supersedes_id));
    if (!prev) { add('missing_supersedes', d.id, 'يصحّح قراراً غير موجود'); continue; }
    if (sid(prev.item_id) !== sid(d.item_id)) add('cross_item', d.id, 'يصحّح قرار مبادرة أخرى');
    if (!d.voided_at) {
      const k = sid(d.supersedes_id);
      succ.set(k, (succ.get(k) || 0) + 1);
    }
  }
  for (const [k, n] of succ) if (n > 1) add('double_superseded', k, `صحّحه ${n} قرارات حية`);
  const inCycle = new Set();
  for (const d of ds) {
    const seen = new Set();
    let cur = d;
    while (cur && cur.supersedes_id != null) {
      const k = sid(cur.id);
      if (seen.has(k)) { if (!inCycle.has(k)) { inCycle.add(k); add('cycle', k, 'حلقة في سلسلة التصحيح'); } break; }
      seen.add(k);
      cur = byId.get(sid(cur.supersedes_id));
    }
  }
  if (Array.isArray(auditRows)) {
    for (const r of auditRows) {
      if (r && r.table_name === 'wb_decisions' && r.action === 'DELETE') add('purged', r.row_id, 'حُذف قرار من السجل');
    }
  }
  return { issues, ok: !issues.length, checked: ds.length };
}

export const INTEGRITY_LABEL = {
  missing_supersedes: 'تصحيح يتيم', cross_item: 'تصحيح عابر للمبادرات', cycle: 'حلقة تصحيح',
  double_superseded: 'تصحيح مزدوج', void_no_reason: 'إبطال بلا سبب', no_outcome: 'قرار بلا نص', purged: 'قرار محذوف'
};

export { supersedeMap };
