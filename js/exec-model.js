/**
 * exec-model.js  (v6.74, WP12a)
 * العروض التنفيذية بلا مبالغ: دوال نقية بلا DOM (tests/exec-model.test.mjs).
 *  • orgStrip: شريط الكيانات في «اليوم» — لكل كيان حي: نبرة الصحة، المتأخر، القرارات المنتظرة، والمخاطر الحمراء.
 *  • riskRegister: سجل المخاطر على مستوى المحافظ كلها، محصوراً بالنطاق (parseScoped) وبالأعمال الحية.
 *  • riskCsv: تصدير السجل نصاً (CSV) بلا أي مبالغ.
 * العضوية من pathOf والصحة من orgSummary/healthOfItem (لا منطق مكرر).
 */

import { pathOf } from './tasks-model.js';
import { orgSummary } from './org-model.js';
import { riskScore, riskTone, isRedOpen, needsMitigation, reviewDue, RISK_STATUS } from './finance-model.js';
import { matchItem } from './filters.js';
import { orgsInFilter } from './context-model.js';
import { riyadhToday } from './dates.js';

/* نبرة صحة الكيان: أحمر إن تأخر عمل، كهرماني إن تعرّض للخطر أو انتظر قراراً، وإلا أخضر؛ وبلا أعمال «muted» */
export function orgTone({ works = 0, late = 0, atRisk = 0, decisions = 0, red = 0 } = {}) {
  if (!works) return 'muted';
  if (late || red) return 'bad';
  if (atRisk || decisions) return 'warn';
  return 'good';
}

/* شريط الكيانات: يظهر مع كيانين فأكثر (أو كيان واحد ومجالس بلا كيان) */
export function orgStrip(store, { today = riyadhToday() } = {}) {
  if (!store?.orgsEnabled) return [];
  const orgs = store.orgs || [];
  if (!orgs.length) return [];
  const redByItem = new Map();
  for (const r of store.full?.risks || []) if (isRedOpen(r)) redByItem.set(String(r.item_id), (redByItem.get(String(r.item_id)) || 0) + 1);
  const H = store.hierarchy;
  const rows = [];
  const inF = orgsInFilter(store.full);   /* P1a: كيان بلا مجلس مختار «خارج الفلتر» لا «على المسار» */
  for (const o of orgs) {
    const s = orgSummary(store, o.id, { today });
    if (!s) continue;
    if (inF && !inF.has(String(o.id))) { rows.push({ id: String(o.id), name: o.name_ar || '', councils: s.councils.length, outside: true, works: 0, late: 0, atRisk: 0, decisions: 0, red: 0, tone: 'muted' }); continue; }
    const cIds = new Set(s.councils.map(c => c.id));
    let red = 0;
    if (redByItem.size && H) for (const [iid, n] of redByItem) {
      const cn = pathOf(H.nodes, 'item:' + iid).find(x => x.level === 'council');
      if (cn && cIds.has(String(cn.id))) red += n;
    }
    const facts = { works: s.works, late: s.health.late || 0, atRisk: s.health.at_risk || 0, decisions: s.decisions.length, red };
    rows.push({ id: String(o.id), name: o.name_ar || '', councils: s.councils.length, ...facts, tone: orgTone(facts) });
  }
  return rows.length > 1 ? rows.sort((a, b) => !!a.outside - !!b.outside) : [];
}

export const orgHref = (o) => '#org?o=' + encodeURIComponent(String(o.id));

/* ─── سجل المخاطر ─────────────────────────────────────────── */
export const RISK_FLAGS = {
  red:   (r) => isRedOpen(r),
  nomit: (r) => needsMitigation(r),
  due:   (r, today) => reviewDue(r, today),
  open:  (r) => r.status !== 'closed'
};

/* f: نطاق parseScoped ({o,c,pf,b,e,q,…})؛ flags: مفاتيح RISK_FLAGS؛ q: بحث في عنوان الخطر */
export function riskRegister(store, f = null, { flags = {}, q = '', today = riyadhToday() } = {}) {
  const H = store?.hierarchy;
  if (!H || !Array.isArray(store.full?.risks)) return { rows: [], total: 0, counts: { red: 0, nomit: 0, due: 0, open: 0 } };
  const scope = f ? { ...f, k: [], s: [], q: '' } : null;
  if (scope && f._cFromO) Object.defineProperty(scope, '_cFromO', { value: true, enumerable: false });
  const all = [];
  for (const r of store.full.risks) {
    if (!r || r.deleted_at) continue;
    const node = H.nodes.get('item:' + r.item_id);
    if (!node || node.hidden) continue;   /* العمل محذوف أو مؤرشف أو خارج المرئي */
    if (scope && !matchItem(store, H, node, scope, today)) continue;
    const chain = pathOf(H.nodes, node.key);
    const cn = chain.find(x => x.level === 'council');
    const pn = chain.find(x => x.level === 'portfolio');
    const org = cn ? store.orgOf?.(cn.id) : null;
    const score = Number(r.score ?? riskScore(r.likelihood, r.impact)) || 0;
    all.push({
      id: String(r.id), title: r.title || '', score, tone: riskTone(score),
      likelihood: Number(r.likelihood) || 0, impact: Number(r.impact) || 0,
      status: r.status || 'open', statusLabel: RISK_STATUS[r.status || 'open'] || r.status || '',
      owner: r.owner_name || r.owner || '', mitigation: String(r.mitigation || '').trim(), review_date: r.review_date ? String(r.review_date).slice(0, 10) : '',
      itemId: String(node.id), item: node.name || '',
      councilId: cn ? String(cn.id) : '', council: cn?.name || '',
      portfolioId: pn ? String(pn.id) : '', portfolio: pn?.name || '',
      orgId: org ? String(org.id) : '', org: org?.name_ar || '',
      raw: r
    });
  }
  const counts = { red: 0, nomit: 0, due: 0, open: 0 };
  for (const x of all) for (const k of Object.keys(counts)) if (RISK_FLAGS[k](x.raw, today)) counts[k]++;
  const nq = String(q || '').trim().toLowerCase();
  const on = Object.keys(RISK_FLAGS).filter(k => flags[k]);
  const rows = all.filter(x => on.every(k => RISK_FLAGS[k](x.raw, today))
    && (!nq || [x.title, x.item, x.owner].some(s => String(s).toLowerCase().includes(nq))))
    .sort((a, b) => (a.status === 'closed') - (b.status === 'closed') || b.score - a.score || a.title.localeCompare(b.title, 'ar'));
  return { rows, total: all.length, counts };
}

/* CSV: لا أعمدة مالية أبداً؛ BOM لفتحه بالعربية في Excel، وحماية من حقن الصيغ */
export const RISK_CSV_COLS = [
  ['org', 'الكيان (Entity)'], ['council', 'المجلس'], ['portfolio', 'المحفظة'], ['item', 'العمل'],
  ['title', 'الخطر'], ['likelihood', 'الاحتمال'], ['impact', 'الأثر'], ['score', 'الدرجة'],
  ['statusLabel', 'الحالة'], ['owner', 'المسؤول'], ['mitigation', 'المعالجة'], ['review_date', 'تاريخ المراجعة']
];
/* خلية CSV آمنة (حماية من حقن الصيغ) — مشتركة مع تصدير سجل التدقيق */
export const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export function riskCsv(rows = []) {
  const head = RISK_CSV_COLS.map(([, l]) => csvCell(l)).join(',');
  const body = rows.map(r => RISK_CSV_COLS.map(([k]) => csvCell(r[k])).join(','));
  return '﻿' + [head, ...body].join('\r\n');
}
