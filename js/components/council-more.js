/**
 * components/council-more.js («مزيد من الأرقام» أسفل «كل المجالس»، في التشغيل)
 * متوسط الإنجاز وتغطيته، والمراحل المتأخرة، والمجالس فوق حدّ العمل الجاري، والمهام الحرجة في الخطط، وأعداد الهيكل، وأبرز المخاطر.
 * لا يُحسب شيء منها إلا عند الفتح (mountCouncilMore) فلا يبطئ فتح الصفحة.
 */
import { nameText as nm } from '../terms.js';
import { resolveHome } from '../hierarchy-model.js';
import { workBadgesHtml } from './work-badges.js';
import { latePhases } from '../metrics.js';
import { buildOrbit, planSignals } from '../orbit-model.js';
import { isDone, verdictFn } from '../health-model.js';
import { rollupProgress, progressOf, storeCtx, coverageText, pctText } from '../progress-model.js';   /* v6.58 RC-01 */
import { activeFilter, ctxHref } from '../context-model.js';
import { brandWorks } from '../level-model.js';
import { orbitKeep } from './scope-kpis.js';
import { basisNote } from '../kpi-model.js';
import { basisChip } from './kpi-glossary.js';
import { pageFilterParams } from '../filter-model.js';
import { parseFilters, rawMatcher } from '../filters.js';
import { beside } from '../ar.js';
import { riyadhToday } from '../dates.js';
import { escapeText, escapeAttr } from '../utils.js';

const ITEM_TABLES = ['products', 'initiatives', 'projects'];
const today = () => riyadhToday();   /* v6.58: يوم الرياض لا يوم الجهاز */

/* ─── الحسابات ───────────────────────────────────────────────────── */
/* inBrand: على مستوى البراند تُعدّ أعماله وحدها، ومعها ما يحملها من محافظ ومفاهيم؛ فأرقام البطاقة والجملة والقائمة لشيء واحد */
function councilStats(store, council, inBrand = null, brandId = null) {
  const s = { ...store.scopeFor(council.id) };
  if (inBrand) {
    for (const tb of ITEM_TABLES) s[tb] = (s[tb] || []).filter(inBrand);
    const homes = ITEM_TABLES.flatMap(tb => s[tb].map(it => resolveHome(it, store.full)));
    const cs = new Set(homes.map(h => String(h.conceptId ?? '')));
    s.concepts = (s.concepts || []).filter(c => cs.has(String(c.id)) || String(c.brand_id ?? '') === String(brandId));
    const ps = new Set([...homes.map(h => String(h.portfolioId ?? '')), ...s.concepts.map(c => String(c.portfolio_id ?? ''))]);
    s.portfolios = (s.portfolios || []).filter(p => ps.has(String(p.id)));
  }
  const t = today();
  const phasesBy = new Map();
  for (const p of s.project_phases || []) {
    const k = String(p.item_id);
    (phasesBy.get(k) || phasesBy.set(k, []).get(k)).push(p);
  }
  const items = ITEM_TABLES.flatMap(tb =>
    (s[tb] || []).filter(i => i.is_active !== false).map(i => ({ ...i, _tb: tb })));
  /* v6.58 (L-02/L-13): الإنجاز من progressOf الموحّدة (الأعمال فقط، موزوناً بالمدة، وما بلا خطة خارج المقام) */
  const ctx = storeCtx(store, t);
  /* P1a: الإنجاز والمراحل المتأخرة وأبرز المخاطر بفترة شريط السياق ووسومه كالحكم؛ وعدد الهيكل (items) كامل */
  const cx = activeFilter();
  const live = cx ? items.filter(cx) : items;
  let overdue = 0;
  const risks = [];
  for (const it of live) {
    const ph = phasesBy.get(String(it.id)) || [];
    /* v6.69 (PMO-3): الموقوف لا يُعدّ في التأخر والتعثّر والمخاطر (كالمدار) */
    if (!ph.length || store.life?.isPaused?.(it._tb, it)) continue;
    const prog = progressOf(it, ctx).pct;
    const late = latePhases(ph, t).length;   /* v6.75: من metrics.js */
    overdue += late;
    if (late) risks.push({ item: it, late, prog, council });
  }
  return {
    portfolios: (s.portfolios || []).length,
    concepts: (s.concepts || []).filter(c => c.is_active !== false).length,
    products: (s.products || []).filter(i => i.is_active !== false).length,
    initiatives: (s.initiatives || []).filter(i => i.is_active !== false).length,
    projects: (s.projects || []).filter(i => i.is_active !== false).length,
    items: items.length,
    all: items, live,
    overdue, risks
  };
}

function riskHtml(r, full) {
  return `
    <div class="cn-risk-entry"><button class="cn-risk" data-risk="${escapeAttr(r.item.id)}" data-tb="${r.item._tb}" data-council="${escapeAttr(r.council.id)}">
      <span class="cn-risk-council" style="--cn:${escapeAttr(r.council.color || '#8B6914')}">${escapeText(r.council.icon || '🏛')} ${escapeText(nm(r.council.name_ar))}</span>
      <span class="cn-risk-name">${escapeText(nm(r.item.name || r.item.name_ar || ''))}</span>
      <span class="cn-risk-meta tnum">${r.prog}% · <b>${r.late} متأخرة</b></span>
    </button>${workBadgesHtml(full, r.item)}</div>`;
}

function kpi(label, value, tone = '', href = '') {
  const inner = `<div class="kpi-label">${escapeText(label)}</div><div class="kpi-value tnum">${escapeText(String(value))}</div>`;
  return href ? `<a class="kpi ${tone}" href="${escapeAttr(href)}">${inner}</a>` : `<div class="kpi ${tone}">${inner}</div>`;
}

/* councils: مجالس الصفحة، picked: اختيرت بعينها (f_c)، level: مستواها، works: عدد أعمالها المعدودة (حاشية الأساس) */
export function mountCouncilMore(host, store, router, { councils, picked = false, level, works = 0 }) {
  const inBrand = brandWorks(store.full, level);
  const om = buildOrbit(store, { type: 'all', councilIds: councils.map(c => c.id) }, Date.now(), orbitKeep(inBrand), { verdictOf: verdictFn(store) });
  const sec = new Map(om.sectors.map(s => [s.id, s]));
  const rows = councils.map(c => councilStats(store, c, inBrand, level.brandId));
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
  const all = rollupProgress(rows.flatMap(r => r.live), storeCtx(store, today()));
  const over = councils.filter(c => { const s = sec.get(c.id); return s && s.open > s.wip; }).length;
  /* الأعمال ذات المهام الحرجة المتأخرة: بنطاق الصفحة وبمرشّح المدار نفسه (rawMatcher)، فالرقم = قائمته */
  const at = { f_o: level.orgId || '', ...(level.brandId ? { f_b: level.brandId } : {}), ...(picked ? { f_c: councils.map(c => c.id).join(',') } : {}) };
  const critical = buildOrbit(store, { type: 'all', councilIds: councils.map(c => c.id) }, Date.now(), orbitKeep(rawMatcher(store, parseFilters(at)))).items.filter(i => i.criticalLate > 0).length;
  const done = rows.reduce((a, r) => a + r.all.filter(isDone).length, 0), items = sum('items');
  const note = basisNote(items, works, [{ n: done, label: 'منجزة أو مغلقة' }, { n: items - done - works, label: 'خارج الفترة أو الفلتر' }], 'الأعمال');
  const risks = rows.flatMap(r => r.risks).sort((a, b) => b.late - a.late || a.prog - b.prog).slice(0, 8);
  const structure = [['portfolios', 'portfolio'], ['concepts', 'concept'], ['products', 'product'], ['initiatives', 'initiative'], ['projects', 'project']];
  host.innerHTML = `<div class="kpi-strip cn-kpis db-kpis">
      ${kpi(`متوسط الإنجاز (${coverageText(all.coverage)})`, pctText(all))}
      ${kpi('مراحل ومعالم متأخرة (لا أعمال)', sum('overdue'), sum('overdue') ? 'danger' : '')}
      ${kpi('مجالس تجاوزت حدّ العمل الجاري', over, over ? 'danger' : '')}
      ${kpi('أعمال بمهام حرجة متأخرة', critical, critical ? 'danger' : '', ctxHref('#orbit?' + new URLSearchParams({ ...at, ...pageFilterParams({ flags: { critical: true } }) })))}
    </div>
    <p class="db-structure tnum">${structure.map(([k, n]) => `<span><b>${sum(k)}</b> ${beside(sum(k), n)}</span>`).join('')} ${basisChip(note)}</p>
    <h4 class="cn-h3">أبرز المخاطر</h4>
    ${risks.length ? `<div class="cn-risk-list">${risks.map(r => riskHtml(r, store.full)).join('')}</div>` : '<div class="cn-empty">لا مراحل متأخرة ✓</div>'}`;
  host.querySelectorAll('[data-risk]').forEach(el => el.addEventListener('click', () => router.navigate('item', { id: el.dataset.risk })));
  /* إشارات الخطط (المهام الحرجة) تُجلب مرة في الخلفية ثم تُعاد هذه الأرقام وحدها */
  store.loadPlanSignals?.(planSignals).then(fresh => { if (fresh && host.isConnected) mountCouncilMore(host, store, router, { councils, picked, level, works }); });
}
