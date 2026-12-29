/**
 * components/library-panel.js (H0)
 * «📚 مكتبة الأرشيف» داخل «الإدارة ← الأرشيف والمحذوفات»: كل المؤرشف بطاقاتٍ مرتبة (كيان ← نوع ← الأحدث)،
 * وقارئ مريح بالنص كما كُتب، وبحث وفلاتر في الرابط (lq/lk/lo/lf/lt)، و«استورد…» نسخاً إلى مكان في الهيكل الحالي
 * بمعاينة و«تراجع». التحديد المتعدد يستورد عدة بطاقات إلى المكان نفسه.
 */
import { inOneOp } from '../one-op.js';
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { openForm } from './modal.js';
import { confirmDiff } from './impact-dialog.js';
import { toastError, toastSuccess } from './toast.js';
import { offerUndo } from './undo.js';
import { dualDate } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { ownStatus } from '../lifecycle-model.js';
import { importFromLibrary, undoLibraryImport } from '../fresh-actions.js';
import { meetingEntries } from '../mi-model.js';
import { workshopEntries } from '../workshop-model.js';
import { miCached } from '../mi-actions.js';
import { homeChoices } from '../home-choices.js';   /* P1b */
import { resolveHome } from '../hierarchy-model.js';
import { currentScope } from '../scope.js';
import { writtenTasks } from '../task-core.js';
import { NO_ORG, libraryEntries, filterLibrary, groupLibrary, libCounts, importPlan, importSummary, LIB_KINDS, LIB_ORDER } from '../library-model.js';

const list = (v) => String(v || '').split(',').map(s => s.trim()).filter(Boolean);
export function libParams(params = {}) {
  return { q: params.lq || '', kinds: list(params.lk).filter(k => LIB_KINDS[k]), orgs: list(params.lo), from: params.lf || '', to: params.lt || '' };
}

const countsLine = (e) => [e.counts.works && `${e.counts.works} عمل`, e.counts.phases && `${e.counts.phases - e.counts.milestones} مرحلة`,
  e.counts.milestones && `${e.counts.milestones} معلم`, e.counts.tasks && `${e.counts.tasks} مهمة`, e.counts.decisions && `${e.counts.decisions} قرار`].filter(Boolean).join(' · ');
/* النص كما كُتب: الأسطر والفقرات محفوظة، والسطر الذي يبدأ بـ«-» أو «•» نقطة */
export function readerHtml(text) {
  const t = String(text || '').replace(/^(#{1,4}\s+.*)$/gm, '\n\n$1\n\n').trim();   /* عناوين Markdown فقرات مستقلة */
  if (!t) return '<p class="muted">لا نص مكتوب لهذا العنصر.</p>';
  return t.split(/\n{2,}/).map(par => {
    const lines = par.split('\n');
    if (lines.length === 1 && /^#{1,4}\s+/.test(lines[0])) return `<h6>${esc(lines[0].replace(/^#{1,4}\s+/, ''))}</h6>`;
    if (lines.every(l => /^\s*[-•·*]\s+/.test(l))) return `<ul>${lines.map(l => `<li>${esc(l.replace(/^\s*[-•·*]\s+/, ''))}</li>`).join('')}</ul>`;
    return `<p>${lines.map(esc).join('<br>')}</p>`;
  }).join('');
}

export function renderLibrary(panel, store, router, params = {}, scope = {}) {
  const f = libParams(params);
  const isOwner = !store.auth || !!store.auth.isOwner;
  const all = [...libraryEntries(store.full || {}, { tasks: writtenTasks(store) }), ...workshopEntries(store.full || {}), ...(isOwner ? meetingEntries({ ...(store.full || {}), mi_meetings: miCached() }) : [])];
  const rows = filterLibrary(all, f);
  const groups = groupLibrary(rows);
  const kc = libCounts(all);
  const orgs = [...new Map(all.map(e => [e.orgId, e.orgName])).entries()];
  const canImport = store.canWrite && !store.isProposer;
  const go = (patch) => {
    const p = { tab: 'archive', ...scope, sub: 'library', lq: f.q, lk: f.kinds.join(','), lo: f.orgs.join(','), lf: f.from, lt: f.to, ...patch };
    for (const k of Object.keys(p)) if (p[k] === '' || p[k] == null) delete p[k];
    router.navigate('admin', p);
  };
  const toggle = (arr, v) => arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v];
  const active = f.q || f.kinds.length || f.orgs.length || f.from || f.to;

  panel.innerHTML = `
    <p class="tk-sub lib-lead">كل ما أُرشف محفوظ هنا كما كُتب. اقرأه، أو «استورد» نسخة منه إلى الهيكل الحالي؛ الأصل يبقى في المكتبة.</p>
    <div class="lib-bar" data-lib="bar">
      <label class="sx-search lib-search"><span aria-hidden="true">🔍</span><input type="search" data-lib="q" placeholder="ابحث في الأسماء والنصوص" value="${attr(f.q)}" aria-label="ابحث في المكتبة"></label>
      <div class="lib-chips" role="group" aria-label="النوع">${LIB_ORDER.map(k => `<button type="button" class="chip${f.kinds.includes(k) ? ' on' : ''}" aria-pressed="${f.kinds.includes(k)}" data-lib-kind="${k}">${LIB_KINDS[k].icon} ${esc(LIB_KINDS[k].label)} <i class="tnum">${kc[k]}</i></button>`).join('')}</div>
      ${orgs.length > 1 ? `<div class="lib-chips" role="group" aria-label="الكيان">${orgs.map(([id, name]) => `<button type="button" class="chip${f.orgs.includes(id) ? ' on' : ''}" aria-pressed="${f.orgs.includes(id)}" data-lib-org="${attr(id)}">${esc(name)}</button>`).join('')}</div>` : ''}
      <div class="lib-dates"><label>من <input type="date" data-lib="from" value="${attr(f.from)}"></label><label>إلى <input type="date" data-lib="to" value="${attr(f.to)}"></label></div>
      <span class="lib-count muted" data-lib="count">${rows.length} من ${all.length}</span>
      ${active ? '<button type="button" class="btn sm ghost" data-lib="clear">مسح</button>' : ''}
    </div>
    ${canImport && rows.length ? `<div class="lib-bulk"><label><input type="checkbox" data-lib="all"> تحديد الكل</label>
      <button type="button" class="btn sm primary" data-lib="import-many" disabled>استورد المحدد…</button></div>` : ''}
    ${!all.length ? '<div class="tk-empty" data-lib="empty">المكتبة فارغة: ما تؤرشفه (أو ما تنقله «البداية الجديدة») يظهر هنا.</div>'
      : !rows.length ? '<div class="tk-empty">لا شيء يطابق البحث والفلاتر.</div>'
      : groups.map(g => `<section class="lib-org" data-lib-org-group="${attr(g.orgId)}">
        <h3 class="lib-org-h">${esc(nm(g.orgName))} <i class="hub-n tnum">${g.n}</i></h3>
        ${g.kinds.map(k => `<div class="lib-kind" data-lib-kind-group="${k.kind}"><h4 class="lib-kind-h">${LIB_KINDS[k.kind].icon} ${esc(LIB_KINDS[k.kind].label)} <i class="tnum">${k.rows.length}</i></h4>
          <div class="lib-grid">${k.rows.map(e => `<article class="lib-card" data-lib-card="${attr(e.key)}">
            <header class="lib-card-h">${canImport && !e.readOnly ? `<input type="checkbox" data-lib="pick" value="${attr(e.key)}" aria-label="حدّد ${attr(e.name)}">` : ''}
              <h5>${esc(nm(e.name))}</h5></header>
            <p class="lib-meta muted">${esc([e.councilName, e.portfolioName].filter(Boolean).join(' · '))}${e.date ? ` · ${e.kind === 'meeting' || e.kind === 'workshop' ? 'عُقد' : 'أُرشف'} ${esc(dualDate(e.date))}` : ''}</p>
            ${e.excerpt ? `<p class="lib-ex">${esc(e.excerpt)}</p>` : ''}
            ${countsLine(e) ? `<p class="lib-counts tnum">${esc(countsLine(e))}</p>` : ''}
            <details class="lib-reader"><summary>اقرأ</summary><div class="lib-doc" data-lib="doc">${readerHtml(e.text)}
              ${e.children.length ? `<h6>الأعمال</h6><ul>${e.children.map(c => `<li>${LIB_KINDS[c.kind]?.icon || ''} ${esc(nm(c.name))}</li>`).join('')}</ul>` : ''}</div></details>
            ${e.href ? `<a class="btn sm" href="${attr(e.href)}" data-lib="open">افتح الورشة ←</a>` : ''}
            ${canImport && !e.readOnly ? `<button type="button" class="btn sm" data-lib="import" data-key="${attr(e.key)}">استورد…</button>` : ''}
          </article>`).join('')}</div></div>`).join('')}
      </section>`).join('')}`;

  const qi = panel.querySelector('[data-lib="q"]');
  let t; qi?.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => {
    const at = qi.selectionStart; go({ lq: qi.value });
    /* إعادة الرسم تستبدل الحقل: نعيد التركيز والمؤشر كما في بحث الأرشيف */
    setTimeout(() => { const n = document.querySelector('[data-lib="q"]'); if (n) { n.focus(); n.setSelectionRange(at, at); } }, 0);
  }, 300); });
  panel.querySelectorAll('[data-lib-kind]').forEach(b => b.addEventListener('click', () => go({ lk: toggle(f.kinds, b.dataset.libKind).join(',') })));
  panel.querySelectorAll('[data-lib-org]').forEach(b => b.addEventListener('click', () => go({ lo: toggle(f.orgs, b.dataset.libOrg).join(',') })));
  panel.querySelector('[data-lib="from"]')?.addEventListener('change', (e) => go({ lf: e.target.value }));
  panel.querySelector('[data-lib="to"]')?.addEventListener('change', (e) => go({ lt: e.target.value }));
  panel.querySelector('[data-lib="clear"]')?.addEventListener('click', () => go({ lq: '', lk: '', lo: '', lf: '', lt: '' }));
  const sync = () => {
    const picks = [...panel.querySelectorAll('[data-lib="pick"]')], n = picks.filter(x => x.checked).length;
    const b = panel.querySelector('[data-lib="import-many"]');
    if (b) { b.disabled = !n; b.textContent = n ? `استورد المحدد (${n})…` : 'استورد المحدد…'; }
    const a = panel.querySelector('[data-lib="all"]');
    if (a) { a.checked = !!picks.length && n === picks.length; a.indeterminate = n > 0 && n < picks.length; }
  };
  panel.querySelector('[data-lib="all"]')?.addEventListener('change', (e) => { panel.querySelectorAll('[data-lib="pick"]').forEach(x => { x.checked = e.target.checked; }); sync(); });
  panel.querySelectorAll('[data-lib="pick"]').forEach(x => x.addEventListener('change', sync));
  const byKey = new Map(all.map(e => [e.key, e]));
  const again = () => renderLibrary(panel, store, router, params, scope);
  panel.querySelectorAll('[data-lib="import"]').forEach(b => b.addEventListener('click', () => importFlow(store, [byKey.get(b.dataset.key)], again)));
  panel.querySelector('[data-lib="import-many"]')?.addEventListener('click', () => {
    const keys = [...panel.querySelectorAll('[data-lib="pick"]:checked')].map(x => x.value);
    importFlow(store, keys.map(k => byKey.get(k)).filter(Boolean), again);
  });
}

/* المحافظ الحية: «الكيان · المجلس · المحفظة» */
export function targetOptions(full = {}) {
  const live = (r) => r && !r.deleted_at && ownStatus(r) !== 'archived';
  const S = (v) => String(v ?? '');
  return (full.portfolios || []).filter(live).map(p => {
    const c = (full.councils || []).find(x => S(x.id) === S(p.council_id));
    if (c && !live(c)) return null;
    const o = c ? (full.orgs || []).find(x => S(x.id) === S(c.org_id)) : null;
    return { value: S(p.id), label: [o?.name_ar || o?.name, nm(c?.name || c?.name_ar), p.name || p.name_ar].filter(Boolean).join(' · ') };
  }).filter(Boolean).sort((a, b) => a.label.localeCompare(b.label, 'ar'));
}

/* P1b: من أين جاء المستورَد؟ كيان الأصول (ومجلسها) إن كان واحداً، وأصل بلا كيان ← كيان المستوى الحالي، وأصول من كيانات شتى ← بلا ترجيح */
function sourceHome(store, entries) {
  const full = store.full || {}, S = (v) => String(v ?? '');
  const one = (xs) => { const u = [...new Set(xs)]; return u.length === 1 ? u[0] : ''; };
  const src = one(entries.map(e => e.orgId));
  if (!src) return { orgId: null, councilId: null };
  if (src === NO_ORG) return { orgId: currentScope(store).orgId || null, councilId: null };
  const councilId = one(entries.map(e => S(resolveHome((full[e.tb] || []).find(r => S(r.id) === S(e.id)), full).councilId)));
  const c = (full.councils || []).find(x => S(x.id) === councilId);
  return { orgId: src, councilId: c && S(c.org_id) === src ? councilId : null };
}

function importFlow(store, entries, again) {
  if (!entries.length) return;
  const opts = targetOptions(store.full || {});
  if (!opts.length) { toastError('لا محفظة حية تستورد إليها؛ أنشئ الهيكل أولاً'); return; }
  const at = sourceHome(store, entries), home = homeChoices(store.full || {}, opts, at);
  const org = (store.full?.orgs || []).find(o => String(o.id) === String(at.orgId));
  const hasConcept = entries.some(e => e.tb === 'concepts');
  const takeOpts = [{ value: 'phases', label: 'المراحل والمعالم' }, { value: 'tasks', label: 'المهام (تعود غير منجزة)' }, ...(hasConcept ? [{ value: 'works', label: 'أعمال المفهوم' }] : [])];
  openForm({ title: entries.length === 1 ? `استيراد «${entries[0].name}»` : `استيراد ${entries.length} عناصر`, confirmLabel: 'معاينة…',
    intro: '<p class="muted">يُنشأ عنصر جديد بشارة «📚 مستورد من الأرشيف»، والنص والوصف يُنسخان دائماً. الأصل يبقى في المكتبة.</p>',
    fields: [{ name: 'pf', label: 'تحت ماذا؟ (الكيان · المجلس · المحفظة)', type: 'select', value: home.value, options: home.options, required: true,
        help: org ? `محافظ «${org.name_ar || org.name}» أولاً.` : '' },
      { name: 'take', label: 'ماذا تأخذ أيضاً؟', type: 'checks', value: ['phases', 'works'], options: takeOpts }],
    confirm: (d) => { setTimeout(() => run(store, entries, d.pf, Object.fromEntries((d.take || []).map(k => [k, true])), opts, again), 60); return true; } });
}

async function run(store, entries, pf, take, opts, again) {
  let plans;
  try { plans = entries.map(e => ({ e, plan: importPlan(store.full || {}, e, { take, tasks: writtenTasks(store) }) })); }
  catch (err) { toastError(err?.message || String(err)); return; }
  const tot = plans.reduce((a, { plan }) => { for (const k of Object.keys(plan.counts)) a.counts[k] = (a.counts[k] || 0) + plan.counts[k]; return a; }, { counts: {} });
  const where = opts.find(o => o.value === String(pf))?.label || '';
  const ok = await confirmDiff({ title: 'معاينة الاستيراد', summary: importSummary(tot), confirmLabel: 'استورد',
    items: plans.map(({ e, plan }) => ({ head: `${LIB_KINDS[e.kind]?.icon || ''} ${e.name}`, plus: [`إلى «${where}»`, ...(plan.counts.phases ? [`${plan.counts.phases} مرحلة`] : []), ...(plan.counts.tasks ? [`${plan.counts.tasks} مهمة`] : [])] })),
    note: '«تراجع» يحذف النسخ الجديدة (إلى المحذوفات)، والأصل لا يتأثر.' });
  if (!ok) return;
  const created = [];
  try { await inOneOp(store, async (s) => { for (const { e } of plans) { const r = await importFromLibrary(s, e, { portfolioId: pf, take }); created.push(...r.created); } }); }
  catch (err) { toastError('توقّف الاستيراد: ' + (err?.message || err)); }
  again();
  if (!created.length) return;
  offerUndo(`استُورد ${plans.length === 1 ? `«${plans[0].e.name}»` : `${plans.length} عناصر`} إلى «${where}»`, async () => {
    await undoLibraryImport(store, created);
    toastSuccess('تم التراجع: حُذفت النسخ المستوردة');
  }, again);
}
