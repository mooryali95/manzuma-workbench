/**
 * views/roadmap.js (v6.38)
 * 🗓 «الخطة الشاملة»: جانت المحفظة كلها في صفحة واحدة.
 *   مفهوم (قوس ذهبي) ← منتج (شريط مجمّع) ← مبادرة أو مشروع (شريط بصحته وإنجازه ومعالمه).
 *   التأخير للأعمال المربوطة بخطة فقط؛ العمل بلا خطة صف بلا شريط.
 *
 * #roadmap?pf=…&zoom=month|quarter
 */

import { buildRoadmap, visibleRows, timeline } from '../roadmap-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const collapsed = new Set();
const ICON = { concept: '💡', product: '📦', initiative: '🚀', project: '🏗', loose: '▫️' };
const HEALTH = { late: 'متأخرة عن خطتها', at_risk: 'معرّضة للخطر', on_track: 'في المسار', done: 'مكتملة' };
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const fmt = (d) => { const x = new Date(d + 'T00:00:00Z'); return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]}`; };

export function renderRoadmap(root, store, router, params = {}) {
  const today = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  const pf = params.pf || '';
  const zoom = params.zoom === 'quarter' ? 'quarter' : 'month';
  const st = store.state;
  const r = buildRoadmap(st, { planOf: (i) => store.planOf(i), planDataOf: (i) => store.planDataOf(i), portfolioId: pf, today });
  const tl = timeline(r.start, r.finish, today, zoom);
  const rows = visibleRows(r.tree, collapsed);
  const pfs = (st.portfolios || []).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const go = (patch) => router.navigate('roadmap', { ...(pf ? { pf } : {}), ...(zoom !== 'month' ? { zoom } : {}), ...patch });
  const unit = zoom === 'quarter' ? 150 : 96;   /* عرض الشهر أو الربع بالبكسل */
  const width = tl ? Math.max(720, tl.ticks.length * unit) : 720;

  const pos = (d) => (tl.pos(d) * 100).toFixed(3) + '%';
  const wid = (a, b) => (Math.max(0.004, tl.pos(b) - tl.pos(a) + 1 / tl.span) * 100).toFixed(3) + '%';

  const bar = (n) => {
    if (!tl) return '';
    if (!n.start) return n.level === 'initiative' || n.level === 'project'
      ? `<span class="rm-noplan">${n.hasPlan ? 'الخطة بلا تواريخ بعد' : 'بلا خطة · لا حكم بالتأخير'}</span>` : '';
    const tip = `${n.name} · ${fmt(n.start)} ← ${fmt(n.finish)}${n.actual !== null ? ` · الفعلي ${n.actual}% · المخطط حتى اليوم ${n.planned}%` : ''}${n.health ? ` · ${HEALTH[n.health]}` : ''}`;
    if (n.level === 'concept') return `<span class="rm-bar rm-c" style="inset-inline-start:${pos(n.start)};width:${wid(n.start, n.finish)}" title="${attr(tip)}"></span>`;
    const isWork = n.level === 'initiative' || n.level === 'project';
    return `<span class="rm-bar ${isWork ? 'rm-w' : 'rm-p'} h-${n.health || 'none'}" style="inset-inline-start:${pos(n.start)};width:${wid(n.start, n.finish)}" title="${attr(tip)}">
        <i class="rm-fill" style="width:${n.actual ?? 0}%"></i>
        ${isWork && n.planned !== null && n.actual < 100 ? `<i class="rm-plan" style="inset-inline-start:${n.planned}%" aria-hidden="true"></i>` : ''}
        ${isWork ? `<b class="rm-lbl tnum">${n.actual ?? 0}%</b>` : ''}
      </span>
      ${(n.milestones || []).map(m => `<span class="rm-ms${m.done ? ' done' : ''}" style="inset-inline-start:${pos(m.date)}" title="${attr(`◆ ${m.name} · ${fmt(m.date)}`)}"></span>`).join('')}`;
  };

  const kpi = (n, label, tone = '') => `<div class="rm-kpi ${tone}"><b class="tnum">${n}</b><span>${label}</span></div>`;
  root.innerHTML = `
    <section class="sx-hero">
      <div><h2 class="sx-h">🗓 الخطة الشاملة</h2>
        <p class="sx-sub">كل المفاهيم والمنتجات والأعمال على خط زمني واحد. المدد والإنجاز من خطط المخطِّط؛ التأخير للأعمال المربوطة بخطة فقط.</p></div>
      <div class="sx-actions">
        <a class="btn ghost" href="#structure">🧭 الهيكل</a>
        <button class="btn ghost" type="button" data-a="print">🖨 طباعة</button>
      </div>
    </section>
    <div class="rm-kpis">
      ${kpi(r.counts.works, 'مبادرة ومشروع')}
      ${kpi(r.counts.planned, 'بخطة زمنية', 'good')}
      ${kpi(r.counts.late, 'متأخرة عن خطتها', r.counts.late ? 'bad' : '')}
      ${kpi(r.counts.noPlan, 'بلا خطة', r.counts.noPlan ? 'muted' : '')}
    </div>
    <div class="sx-bar rm-bar-ctl">
      <select class="sx-concept" data-c="pf" aria-label="المحفظة">
        <option value="">كل المحافظ</option>
        ${pfs.map(p => `<option value="${attr(p.id)}"${String(p.id) === String(pf) ? ' selected' : ''}>${esc(p.name_ar)}</option>`).join('')}
      </select>
      <div class="sx-tabs rm-zoom" role="group" aria-label="المقياس">
        <button type="button" class="sx-tab${zoom === 'month' ? ' on' : ''}" data-zoom="month">شهري</button>
        <button type="button" class="sx-tab${zoom === 'quarter' ? ' on' : ''}" data-zoom="quarter">ربع سنوي</button>
      </div>
      <button class="btn ghost sm" type="button" data-a="expand">⊞ فتح الكل</button>
      <button class="btn ghost sm" type="button" data-a="collapse">⊟ المفاهيم فقط</button>
    </div>
    ${!r.tree.length ? '<div class="it-empty">لا مفاهيم في هذا النطاق بعد.</div>'
    : !tl ? '<div class="it-empty">لا خطط زمنية مربوطة بعد. اربط خطط المبادرات والمشاريع من صفحاتها لتظهر هنا.</div>'
    : `<div class="rm-wrap" role="region" aria-label="الخطة الشاملة" tabindex="0">
      <div class="rm-grid" style="--tw:${width}px">
        <div class="rm-head">
          <div class="rm-name rm-corner">الهيكل</div>
          <div class="rm-track rm-axis">
            ${tl.ticks.map(k => `<span class="rm-tick" style="inset-inline-start:${(k.pos * 100).toFixed(3)}%">${zoom === 'quarter' ? `الربع ${Math.floor(k.month / 3) + 1} · ${k.year}` : `${MONTHS[k.month]}${k.month === 0 || k === tl.ticks[0] ? ` ${k.year}` : ''}`}</span>`).join('')}
            <span class="rm-today-lbl" style="inset-inline-start:${pos(today)}">اليوم</span>
          </div>
        </div>
        ${rows.map(({ node: n, depth }) => `
        <div class="rm-row lv-${n.level}">
          <div class="rm-name" style="--d:${depth}">
            ${n.children.length ? `<button type="button" class="rm-tog" data-tog="${attr(n.key)}" aria-expanded="${!collapsed.has(n.key)}" aria-label="${collapsed.has(n.key) ? 'فتح' : 'طيّ'} ${attr(n.name)}">${collapsed.has(n.key) ? '◂' : '▾'}</button>` : '<span class="rm-tog" aria-hidden="true"></span>'}
            <span class="rm-ic" aria-hidden="true">${ICON[n.level]}</span>
            ${n.href ? `<a href="${attr(n.href)}" class="rm-nm">${esc(n.name)}</a>` : `<span class="rm-nm">${esc(n.name)}</span>`}
            ${n.actual !== null && n.actual !== undefined && n.level !== 'initiative' && n.level !== 'project' ? `<span class="rm-pct tnum">${n.actual}%</span>` : ''}
          </div>
          <div class="rm-track">${tl.ticks.map(k => `<i class="rm-gl" style="inset-inline-start:${(k.pos * 100).toFixed(3)}%"></i>`).join('')}${bar(n)}</div>
        </div>`).join('')}
        <i class="rm-today" style="inset-inline-start:calc(var(--nw) + (var(--tw) * ${tl.pos(today).toFixed(5)}))" aria-hidden="true"></i>
      </div>
    </div>
    <div class="rm-legend" aria-hidden="true">
      <span><i class="lg h-on_track"></i>في المسار</span><span><i class="lg h-at_risk"></i>معرّضة للخطر</span>
      <span><i class="lg h-late"></i>متأخرة عن خطتها</span><span><i class="lg h-done"></i>مكتملة</span>
      <span><i class="lg-plan"></i>المخطط حتى اليوم</span><span><i class="lg-ms"></i>مَعلَم</span>
      <span><i class="lg-c"></i>مدى المفهوم</span><span><i class="lg-today"></i>اليوم</span>
    </div>`}`;

  root.querySelector('[data-c="pf"]').addEventListener('change', (e) => go({ pf: e.target.value || undefined }));
  root.querySelectorAll('[data-zoom]').forEach(b => b.addEventListener('click', () => go({ zoom: b.dataset.zoom === 'month' ? undefined : b.dataset.zoom })));
  root.querySelector('.sx-hero').addEventListener('click', (e) => { if (e.target.closest('[data-a="print"]')) window.print(); });
  root.querySelector('.rm-bar-ctl').addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'expand') { collapsed.clear(); renderRoadmap(root, store, router, params); }
    if (a === 'collapse') { r.tree.forEach(c => collapsed.add(c.key)); renderRoadmap(root, store, router, params); }
  });
  root.querySelector('.rm-grid')?.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tog]');
    if (!t) return;
    collapsed.has(t.dataset.tog) ? collapsed.delete(t.dataset.tog) : collapsed.add(t.dataset.tog);
    renderRoadmap(root, store, router, params);
    root.querySelector(`[data-tog="${CSS.escape(t.dataset.tog)}"]`)?.focus();
  });
  /* ابدأ العرض عند «اليوم» */
  const wrap = root.querySelector('.rm-wrap');
  if (wrap && tl) wrap.scrollLeft = -Math.max(0, tl.pos(today) * width - wrap.clientWidth / 2 + 300);
}
