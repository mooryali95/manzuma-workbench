/**
 * views/councils.js  (v6.1)
 * صفحة المجالس: المستوى الأعلى فوق كل المجالس التنفيذية.
 *  - مؤشرات موحّدة عبر كل المجالس (محفظة المحافظ)
 *  - بطاقة لكل مجلس: الإنجاز، الحجم، الصحة، توزيع المحافظ
 *  - أبرز المخاطر عبر المجالس (العناصر ذات المراحل المتأخرة)
 * الدخول لمجلس يبدّل نطاق التطبيق كله إليه (الشجرة، المحافظ، الورشة).
 */

import { openForm } from '../components/modal.js';
import { toastSuccess, toastError } from '../components/toast.js';
import { uid } from '../models.js';
import { escapeText, escapeAttr } from '../utils.js';
import { followUp } from '../decisions-model.js';

const ITEM_TABLES = ['products', 'initiatives', 'projects'];
const today = () => new Date().toISOString().slice(0, 10);

const COLORS = [
  { value:'#8B6914', label:'ذهبي' },  { value:'#085041', label:'أخضر' },
  { value:'#3C3489', label:'بنفسجي' }, { value:'#8A2C2C', label:'عنابي' },
  { value:'#1F4E79', label:'أزرق' },  { value:'#4A4640', label:'رمادي' }
];
const ICONS = ['🏛','🎯','📣','💼','🧭','⚙','🌱','🛡','📈','🤝'];

/* ─── الحسابات ───────────────────────────────────────────────────── */
function councilStats(store, council) {
  const s = store.scopeFor(council.id);
  const t = today();
  const phasesBy = new Map();
  for (const p of s.project_phases || []) {
    const k = String(p.item_id);
    (phasesBy.get(k) || phasesBy.set(k, []).get(k)).push(p);
  }
  const items = ITEM_TABLES.flatMap(tb =>
    (s[tb] || []).filter(i => i.is_active !== false).map(i => ({ ...i, _tb: tb })));
  let progSum = 0, progN = 0, overdue = 0, blocked = 0, done = 0;
  const risks = [];
  for (const it of items) {
    const ph = phasesBy.get(String(it.id)) || [];
    if (!ph.length) {
      const plan = store.planOf(it);          /* v6.2: الخطة التفصيلية كمصدر بديل */
      if (plan) { progSum += Number(plan.overall_pct) || 0; progN++; }
      continue;
    }
    const prog = Math.round(ph.reduce((a, p) => a + (p.progress || 0), 0) / ph.length);
    progSum += prog; progN++;
    const late = ph.filter(p => p.status !== 'completed' && p.end_date && p.end_date < t).length;
    overdue += late;
    if (ph.some(p => p.status === 'blocked')) blocked++;
    if (ph.every(p => p.status === 'completed')) done++;
    if (late) risks.push({ item: it, late, prog, council });
  }
  /* v6.7: ما ينتظر المجلس في اجتماعه */
  const pending = items.filter(i => (i._tb === 'projects' || i._tb === 'initiatives') && String(i.orbit_decision || '').trim()).length;
  const fu = followUp(s.decisions || [], null);
  const pfs = (s.portfolios || []).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const pfCount = (pf) => (s.concepts || []).filter(c => String(c.portfolio_id) === String(pf.id) && c.is_active !== false).length;
  return {
    portfolios: pfs.map(pf => ({ pf, n: pfCount(pf) })),
    concepts: (s.concepts || []).filter(c => c.is_active !== false).length,
    products: (s.products || []).filter(i => i.is_active !== false).length,
    initiatives: (s.initiatives || []).filter(i => i.is_active !== false).length,
    projects: (s.projects || []).filter(i => i.is_active !== false).length,
    items: items.length,
    avg: progN ? Math.round(progSum / progN) : 0,
    tracked: progN, overdue, blocked, done, risks,
    pending, actionsOpen: fu.open.length, actionsLate: fu.overdue
  };
}

function health(st) {
  if (st.blocked || st.overdue >= 5) return { key:'danger', label:'يحتاج تدخل' };
  if (st.overdue)                   return { key:'warn',   label:'تحت المراقبة' };
  if (!st.tracked)                  return { key:'idle',   label:'بلا خطة زمنية' };
  return { key:'good', label:'على المسار' };
}

/* ─── الرسم ──────────────────────────────────────────────────────── */
export function renderCouncils(root, store, router) {
  const councils = store.councils;
  const rows = councils.map(c => ({ c, st: councilStats(store, c) }));
  const sum = (k) => rows.reduce((a, r) => a + r.st[k], 0);
  const tracked = sum('tracked');
  const avgAll = tracked
    ? Math.round(rows.reduce((a, r) => a + r.st.avg * r.st.tracked, 0) / tracked) : 0;
  const risks = rows.flatMap(r => r.st.risks)
    .sort((a, b) => b.late - a.late || a.prog - b.prog).slice(0, 8);
  const canWrite = store.canWrite && store.councilsEnabled;
  /* v6.14.1: إنشاء مجلس قرار حوكمي للمالك وحده */
  const isOwner = !store.auth || store.auth.isOwner;

  root.innerHTML = `
    <section class="cn-hero">
      <div>
        <h2 class="cn-title">المجالس التنفيذية</h2>
        <p class="cn-sub">رؤية موحّدة لكل المجالس ومحافظها وبرامجها ومشاريعها · اختر مجلساً للدخول إلى عالمه</p>
      </div>
      ${canWrite && isOwner ? '<button class="btn primary" id="cn-add">+ مجلس جديد</button>' : ''}
    </section>

    <section class="kpi-strip cn-kpis">
      ${kpi('المجالس', councils.length)}
      ${kpi('المحافظ', rows.reduce((a, r) => a + r.st.portfolios.length, 0))}
      ${kpi('المفاهيم', sum('concepts'))}
      ${kpi('المشاريع', sum('projects'))}
      ${kpi('المبادرات', sum('initiatives'))}
      ${kpi('المنتجات', sum('products'))}
      ${kpi('متوسط الإنجاز', avgAll + '%')}
      ${kpi('مراحل متأخرة', sum('overdue'), sum('overdue') ? 'danger' : '')}
    </section>

    <section class="cn-grid">
      ${rows.map(({ c, st }) => cardHtml(c, st, store, canWrite)).join('')}
    </section>

    ${!store.councilsEnabled ? `
      <p class="cn-note">لإضافة مجالس جديدة طبّق ترحيل قاعدة البيانات <code>supabase/migrations/v6_1_councils.sql</code> مرة واحدة.</p>` : ''}

    <section class="cn-risks">
      <h3 class="cn-h3">أبرز المخاطر عبر المجالس</h3>
      ${risks.length ? `<div class="cn-risk-list">${risks.map(riskHtml).join('')}</div>`
        : '<div class="cn-empty">لا مراحل متأخرة في أي مجلس ✓</div>'}
    </section>
  `;

  const enter = (id, view = 'tree') => {
    store.setCouncil(id);
    router.navigate(view);
  };
  root.querySelectorAll('[data-enter]').forEach(el =>
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-edit]')) return;
      enter(el.dataset.enter, el.dataset.view || 'tree');
    }));
  root.querySelectorAll('.cn-card').forEach(el =>
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target === el) enter(el.dataset.enter);
    }));
  root.querySelectorAll('[data-risk]').forEach(el =>
    el.addEventListener('click', () => {
      store.setCouncil(el.dataset.council);
      router.navigate(el.dataset.tb === 'projects' ? 'project' : 'tree',
        el.dataset.tb === 'projects' ? { id: el.dataset.risk } : {});
    }));
  root.querySelectorAll('[data-meeting]').forEach(el =>
    el.addEventListener('click', (e) => { e.stopPropagation(); router.navigate('meeting', { c: el.dataset.meeting }); }));
  root.querySelector('#cn-add')?.addEventListener('click', () => councilForm(store, router));
  root.querySelectorAll('[data-edit]').forEach(el =>
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const c = councils.find(x => x.id === el.dataset.edit);
      if (c) councilForm(store, router, c);
    }));
}

function kpi(label, value, tone = '') {
  return `<div class="kpi ${tone}"><div class="kpi-label">${escapeText(label)}</div><div class="kpi-value tnum">${escapeText(String(value))}</div></div>`;
}

function cardHtml(c, st, store, canWrite) {
  const h = health(st);
  const color = c.color || '#8B6914';
  const R = 22, C = 2 * Math.PI * R;
  const current = c.id === store.councilId;
  const totalPf = st.portfolios.reduce((a, p) => a + p.n, 0) || 1;
  return `
    <article class="cn-card${current ? ' current' : ''}" tabindex="0" role="button"
      data-enter="${escapeAttr(c.id)}" style="--cn:${escapeAttr(color)}"
      aria-label="دخول ${escapeAttr(c.name_ar)}">
      <header class="cn-card-head">
        <span class="cn-icon">${escapeText(c.icon || '🏛')}</span>
        <div class="cn-name-wrap">
          <h3 class="cn-name">${escapeText(c.name_ar)}</h3>
          ${c.description_ar ? `<p class="cn-desc">${escapeText(c.description_ar)}</p>` : ''}
        </div>
        <div class="cn-ring" title="متوسط الإنجاز">
          <svg viewBox="0 0 56 56" width="56" height="56">
            <circle cx="28" cy="28" r="${R}" class="cn-ring-bg"/>
            <circle cx="28" cy="28" r="${R}" class="cn-ring-fg"
              stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - st.avg / 100)).toFixed(1)}"/>
          </svg>
          <span class="tnum">${st.avg}%</span>
        </div>
      </header>

      <div class="cn-stats">
        <span><b class="tnum">${st.portfolios.length}</b> محافظ</span>
        <span><b class="tnum">${st.concepts}</b> مفاهيم</span>
        <span><b class="tnum">${st.projects}</b> مشاريع</span>
        <span><b class="tnum">${st.initiatives}</b> مبادرات</span>
        <span><b class="tnum">${st.products}</b> منتجات</span>
      </div>

      ${st.portfolios.length ? `
        <div class="cn-pfbar" aria-label="توزيع المفاهيم على المحافظ">
          ${st.portfolios.map(({ pf, n }) => n ? `<i style="flex:${n / totalPf};background:${escapeAttr(pf.color || color)}" title="${escapeAttr(pf.name_ar)}: ${n}"></i>` : '').join('')}
        </div>` : '<div class="cn-pfbar empty"></div>'}

      ${st.pending || st.actionsOpen ? `
        <div class="cn-agenda">
          ${st.pending ? `<span class="cn-ag decision"><b class="tnum">${st.pending}</b> ${st.pending === 1 ? 'قرار ينتظر' : 'قرارات تنتظر'}</span>` : ''}
          ${st.actionsOpen ? `<span class="cn-ag${st.actionsLate ? ' late' : ''}"><b class="tnum">${st.actionsOpen}</b> تكليفات مفتوحة${st.actionsLate ? ` · ${st.actionsLate} متأخرة` : ''}</span>` : ''}
          <button class="btn sm" data-meeting="${escapeAttr(c.id)}">▶ اجتماع</button>
        </div>` : ''}

      <footer class="cn-foot">
        <span class="cn-health ${h.key}">${h.label}${st.overdue ? ` · ${st.overdue} متأخرة` : ''}</span>
        <span class="cn-actions">
          ${current ? '<span class="cn-current">المجلس الحالي</span>' : ''}
          ${canWrite && !c._virtual ? `<button class="btn-icon sm" data-edit="${escapeAttr(c.id)}" aria-label="تعديل المجلس" title="تعديل">✎</button>` : ''}
          <button class="btn sm" data-enter="${escapeAttr(c.id)}" data-view="portfolios">المحافظ</button>
          <button class="btn sm primary" data-enter="${escapeAttr(c.id)}" data-view="tree">دخول ←</button>
        </span>
      </footer>
    </article>`;
}

function riskHtml(r) {
  return `
    <button class="cn-risk" data-risk="${escapeAttr(r.item.id)}" data-tb="${r.item._tb}" data-council="${escapeAttr(r.council.id)}">
      <span class="cn-risk-council" style="--cn:${escapeAttr(r.council.color || '#8B6914')}">${escapeText(r.council.icon || '🏛')} ${escapeText(r.council.name_ar)}</span>
      <span class="cn-risk-name">${escapeText(r.item.name || r.item.name_ar || '')}</span>
      <span class="cn-risk-meta tnum">${r.prog}% · <b>${r.late} متأخرة</b></span>
    </button>`;
}

function councilForm(store, router, c = null) {
  openForm({
    title: c ? `تعديل «${c.name_ar}»` : 'مجلس تنفيذي جديد',
    confirmLabel: c ? 'حفظ' : 'إنشاء',
    fields: [
      { name:'name_ar', label:'اسم المجلس', required:true, value:c?.name_ar || '', placeholder:'مثل: المجلس التنفيذي لمهر' },
      { name:'description_ar', label:'الوصف', type:'textarea', value:c?.description_ar || '' },
      { name:'icon', label:'الأيقونة', type:'select', value:c?.icon || '🏛', options:ICONS },
      { name:'color', label:'اللون', type:'select', value:c?.color || COLORS[0].value, options:COLORS },
      { name:'sort_order', label:'الترتيب', type:'number', value:c?.sort_order ?? store.councils.length + 1 },
      { name:'wip_limit', label:'حدّ العمل الجاري (أقصى عدد مبادرات مفتوحة)', type:'number', min:1, max:30,
        value:c?.wip_limit ?? 5, help:'تجاوزه يحمّر طرف المجلس في طوق المدار' }
    ],
    confirm: async (d) => {
      if (!d.name_ar?.trim()) return false;
      const rec = {
        name_ar: d.name_ar.trim(), description_ar: d.description_ar || null,
        icon: d.icon, color: d.color, sort_order: Number(d.sort_order) || 0,
        wip_limit: Math.min(30, Math.max(1, Number(d.wip_limit) || 5))
      };
      try {
        if (c) {
          await store.actUpdate('councils', c.id, rec, `تعديل المجلس «${rec.name_ar}»`);
        } else {
          await store.actCreate('councils', { id: uid('council'), ...rec }, `إنشاء المجلس «${rec.name_ar}»`);
        }
        await store.logAudit({ action: c ? 'council_update' : 'council_create', entity_type:'council',
          summary_ar: `${c ? 'تعديل' : 'إنشاء'} المجلس «${rec.name_ar}»` });
        toastSuccess(c ? 'تم الحفظ' : 'أُنشئ المجلس');
        router.refresh();
      } catch (e) {
        if (e.code === 'PROPOSAL_SUBMITTED') return;
        toastError('فشل: ' + e.message);
        return false;
      }
    }
  });
}
