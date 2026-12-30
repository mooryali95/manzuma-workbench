/**
 * views/brand-journey-ui.js (U5 «البراند تحت الكيان ورحلته»)
 * قسم صفحة البراند: شريط الرحلة (نشأ ← الآن · يُؤسَّس في)، سجل المراحل بالتاريخين، «انقل إلى مرحلة…» بمعاينة،
 * علاقات الكيانات بنوعها، ومجالس البراند بقوس المقاعد وسطر المتطلبات.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { icon } from '../icons.js';
import { currentScope } from '../scope.js';
import { APP } from '../../config.js';
import { progressLine } from '../reqs-model.js';
import { journeyOn, journeyOf, foundsIn, brandRelations, freeOrgs, relationKinds, brandCouncils, linkableCouncils,
  portfolioOptions, movePreview, MAX_REASON } from '../brand-journey-model.js';
import { canEditJourney, canManageKinds, addRelation, changeRelation, removeRelation, addRelationKind, moveBrand, linkCouncil, unlinkCouncil } from '../brand-journey-actions.js';
import { seatsOn } from '../seats-model.js';
import { reqsOn } from '../reqs-model.js';
import { seatArcSvg } from '../components/seat-arc.js';
import { openForm, confirm as confirmDialog } from '../components/modal.js';
import { toastError } from '../components/toast.js';
import { dualDate, riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { followersOf, quoted } from '../move-model.js';
import { orgHref } from '../created-by-model.js';

const enc = (v) => encodeURIComponent(String(v));
export const JOURNEY_SETUP = '<div class="tk-setup" data-bj-setup>لتفعيل رحلة البراند وعلاقاته بالكيانات طبّق ترحيل <code>supabase/migrations/v6_103_brand_journey.sql</code> ثم أعد التحميل.</div>';

export function journeyHtml(store, b, originId) {
  if (!journeyOn(store)) return `<section class="br-card bj" aria-label="رحلة البراند">${JOURNEY_SETUP}</section>`;
  const F = store.full;
  const can = canEditJourney(store);
  const J = journeyOf(F, b, originId);
  const founds = foundsIn(F, b.id);
  const rels = brandRelations(F, b);
  const free = freeOrgs(F, b);
  const kinds = relationKinds(F);
  const related = !!APP.pilot?.brandPaths;
  const cs = brandCouncils(F, b.id, riyadhToday(), { related });
  const direct = cs.filter(c => c.direct).length;
  const sOn = seatsOn(store), rOn = reqsOn(store);
  const why = (c) => {
    const badges = [];
    if (c.direct) badges.push('<small>ارتباط مباشر</small>');
    if (c.portfolio) badges.push(`<a href="#portfolio?pf=${enc(c.portfolio.id)}">عبر ${esc(nm(c.portfolio.name_ar))}</a>`);
    if (c.workIds.length) badges.push(`<small>عبر الأعمال الموسومة (${c.workIds.length})</small>`);
    const paths = c.linkRoles.flatMap(({ role, label, works }) => works.map(w => {
      const params = new URLSearchParams({ f_o: c.council.org_id || '', rl_c: c.id, rl_r: role, rl_work: w.id });
      const title = `اعرض على الخريطة كيف يرتبط «${w.name}» بمجلس «${nm(c.name)}»`;
      return `<a data-bj-role="${attr(role)}" href="#map?mt=rel&amp;${attr(params.toString())}" aria-label="${attr(title + ' · ' + label)}"><bdi>${esc(nm(w.name))}</bdi> · ${esc(label)} <span aria-hidden="true">←</span></a>`;
    }));
    return `<div class="bj-paths" data-bj-paths>${badges.join('')}${paths.slice(0, 2).join('')}</div>
      ${paths.length > 2 ? `<details data-bj-more><summary>باقي الروابط (${paths.length - 2})</summary><div class="bj-paths">${paths.slice(2).join('')}</div></details>` : ''}`;
  };
  const gap = c => {
    if (!sOn || !related || c.seatSum.complete) return '';
    const pending = c.seatSum.invited + c.seatSum.proposed;
    const reasons = [c.seatSum.vacant && `شاغر ${c.seatSum.vacant}`, pending && `بانتظار التثبيت ${pending}`].filter(Boolean);
    return `<span class="bj-gap tnum" data-bj-missing="${c.seatSum.missing}">${reasons.join(' · ')}</span>`;
  };
  const place = (p, key) => {
    if (!p) return '<span class="it-muted">بلا موطن بعد</span>';
    const label = [p.councilName, p.orgName].filter(Boolean).map(esc).join(' · ');
    return `<a data-bj-place="${attr(key)}" href="#portfolio?pf=${enc(p.portfolioId)}">${esc(nm(p.portfolioName))}</a>${label ? `<small class="it-muted">${label}</small>` : ''}`;
  };
  const orgId = currentScope(store).orgId || b.org_id || '';
  const kindOpts = (sel) => kinds.map(k => `<option value="${attr(k.id)}"${String(k.id) === String(sel) ? ' selected' : ''}>${esc(k.label_ar)}</option>`).join('');
  return `<section class="br-card bj" aria-label="رحلة البراند" data-bj>
    <div class="bj-strip" data-bj-strip>
      <div><span>${icon('growth')} نشأ</span><b data-born>${place(J.born, 'born')}</b></div>
      <div><span>${icon('portfolio')} الآن</span><b data-now>${place(J.now, 'now')}</b></div>
      <div><span>${icon('councils')} يُؤسَّس في</span><b data-founds>${founds.length ? founds.map(f => `<a href="${attr(f.href)}" title="${attr('من ' + f.from.join('، '))}">${esc(nm(f.name))}</a>`).join('، ') : '<span class="it-muted">لا توجد روابط تأسيس</span>'}</b></div>
    </div>
    <div class="bj-grid">
      <section aria-label="سجل المراحل">
        <div class="bj-heading">
          <h3 class="tk-gh">المراحل <span class="tk-count">${J.stages.length}</span></h3>
          ${can ? '<button class="btn sm primary" type="button" data-bj-move>انقل إلى مرحلة…</button>' : ''}
        </div>
        ${J.stages.length ? `<ol class="bj-stages">${J.stages.map(s => `<li data-stage="${attr(s.id)}"${s.current ? ' data-current="1"' : ''}>
          <span class="bj-ic" aria-hidden="true">${s.born ? '🌱' : s.current ? '📍' : '•'}</span>
          <div><b>${place(s.place, s.id)}</b>
            <small class="bj-date" data-date>${esc(dualDate(s.started_on))}</small>
            ${s.reason ? `<small class="bj-reason">${esc(s.reason)}</small>` : ''}</div></li>`).join('')}</ol>`
          : '<p class="tk-sub">سيظهر هنا تاريخ التنقل بين المحافظ بعد أول نقل.</p>'}
      </section>

      <section aria-label="الكيانات">
        <h3 class="tk-gh">الكيانات <span class="tk-count">${rels.length}</span></h3>
        ${rels.length ? `<ul class="bj-rels">${rels.map(r => `<li class="bj-rel" data-rel="${attr(r.orgId)}" data-kind="${attr(r.kind || '')}">
          <a href="${attr(orgHref(r.orgId))}">${esc(nm(r.orgName))}</a>
          ${r.primary || !can ? `<span class="kind-chip">${esc(r.kindLabel)}</span>`
            : `<select class="bj-sel" data-rel-kind="${attr(r.id)}" aria-label="${attr('نوع العلاقة مع ' + r.orgName)}">${kindOpts(r.kind)}</select>
               <button class="btn sm ghost" type="button" data-rel-del="${attr(r.id)}" aria-label="${attr('أزل العلاقة مع ' + r.orgName)}">✕</button>`}
        </li>`).join('')}</ul>` : '<p class="tk-sub">لا كيان بعد. حدّد الكيان الأساس من «تعديل الاسم واللون».</p>'}
        ${can && free.length && !kinds.length ? '<p class="bj-warn" data-bj-nokinds>لا أنواع علاقة معرّفة بعد؛ يضيفها المالك.</p>' : ''}
        ${can && free.length && kinds.length ? `<div class="bj-add">
          <select class="bj-sel" data-rel-org aria-label="الكيان">${free.map(o => `<option value="${attr(o.id)}">${esc(nm(o.name_ar))}</option>`).join('')}</select>
          <select class="bj-sel" data-rel-kindnew aria-label="نوع العلاقة">${kindOpts(kinds[0]?.id)}</select>
          <button class="btn sm" type="button" data-rel-add>＋ علاقة</button>
        </div>` : ''}
        ${canManageKinds(store) ? '<button class="tk-act" type="button" data-kind-add>＋ نوع علاقة…</button>' : ''}
      </section>

      <section class="bj-governance" aria-label="مجالس البراند">
        <div class="bj-heading">
          <h3 class="tk-gh">المجالس <span class="tk-count">${cs.length}</span></h3>
          <div class="bj-tools">
            ${related ? `<a class="btn sm ghost" data-bj-map href="#map?mt=rel&amp;f_o=${enc(orgId)}&amp;f_b=${enc(b.id)}&amp;rl_a=1">${icon('map')} خريطة الأعمال</a>` : ''}
            ${can ? '<button class="btn sm" type="button" data-bj-link>اربط مجلساً…</button>' : ''}
          </div>
        </div>
        ${related && cs.length ? `<p class="bj-split" data-bj-split>ارتباط مباشر ${direct} <span>·</span> عبر المحفظة أو الأعمال فقط ${cs.length - direct}</p>` : ''}
        ${cs.length ? `<ul class="bj-councils">${cs.map(c => `<li data-bj-council="${attr(c.id)}" data-direct="${c.direct}">
          ${sOn ? seatArcSvg(c.seats, { label: c.name }) : ''}
          <div class="bj-council-info">
            ${related && c.orgName ? `<a class="bj-host" href="${attr(orgHref(c.council.org_id))}">${esc(nm(c.orgName))}</a>` : ''}
            <a class="bj-seat-link" href="#council?id=${attr(enc(c.id))}&sec=seats">${esc(nm(c.name))}${gap(c)}</a>
            ${related ? why(c) : ''}
            <small class="bj-line tnum" data-bj-line>${esc(progressLine(sOn ? c.seatSum : null, rOn ? c.reqSum : null))}</small></div>
          ${can && c.direct ? `<button class="btn sm ghost" type="button" data-bj-unlink="${attr(c.id)}" aria-label="${attr('فكّ ' + c.name + ' عن البراند')}">✕</button>` : ''}
        </li>`).join('')}</ul>` : '<p class="tk-sub">لا مجلس للبراند بعد.</p>'}
      </section>
    </div>
  </section>`;
}

export function wireJourney(root, store, router, b, originId) {
  const box = root.querySelector('[data-bj]');
  if (!box) return;
  const F = () => store.full;
  const after = () => router.refresh();
  const relById = (id) => brandRelations(F(), b).find(r => r.id === id);
  box.querySelector('[data-bj-move]')?.addEventListener('click', () => openMove(store, b, originId, after));
  box.querySelector('[data-rel-add]')?.addEventListener('click', () =>
    addRelation(store, b, box.querySelector('[data-rel-org]').value, box.querySelector('[data-rel-kindnew]').value, { after }));
  box.querySelectorAll('[data-rel-kind]').forEach(sel => sel.addEventListener('change', () => changeRelation(store, b, relById(sel.dataset.relKind), sel.value, { after })));
  box.querySelectorAll('[data-rel-del]').forEach(btn => btn.addEventListener('click', () => removeRelation(store, b, relById(btn.dataset.relDel), { after })));
  box.querySelector('[data-kind-add]')?.addEventListener('click', () => openForm({
    title: 'نوع علاقة جديد', fields: [{ name: 'label', label: 'الاسم', required: true }], confirmLabel: 'أضف',
    confirm: async (d) => { await addRelationKind(store, d.label, { after }); }
  }));
  box.querySelectorAll('[data-bj-unlink]').forEach(btn => btn.addEventListener('click', () => {
    const c = (F().councils || []).find(x => String(x.id) === btn.dataset.bjUnlink);
    if (c && String(c.brand_id) === String(b.id)) unlinkCouncil(store, b, c, { after });
  }));
  box.querySelector('[data-bj-link]')?.addEventListener('click', () => {
    const list = linkableCouncils(F(), b.id);
    if (!list.length) { toastError('لا مجالس متاحة للربط'); return; }
    openForm({
      title: `اربط مجلساً بـ«${b.name}»`, confirmLabel: 'اربط',
      fields: [{ name: 'council', label: 'المجلس', type: 'select', options: list.map(c => ({ value: c.id, label: nm(c.name_ar) + (c.linkedTo ? ` (مرتبط بـ«${c.linkedTo}»)` : '') })) }],
      confirm: async (d) => {
        const c = list.find(x => String(x.id) === String(d.council));
        if (!c?.linkedTo) { await linkCouncil(store, b, d.council, { after }); return; }
        setTimeout(() => confirmDialog({ title: `«${nm(c.name_ar)}» مرتبط بـ«${c.linkedTo}»`,
          message: `ربطه بـ«${b.name}» يفكّه عن «${c.linkedTo}». تستطيع التراجع بعده.`, confirmLabel: 'اربطه هنا', danger: true,
          onConfirm: () => linkCouncil(store, b, d.council, { after }) }), 50);
      }
    });
  });
}

/* «انقل إلى مرحلة…»: المحفظة والسبب، ومعاينة أعمال البراند و«انقل أعماله أيضاً» (اختيارياً) */
function openMove(store, b, originId, after) {
  const opts = portfolioOptions(store.full);
  openForm({
    title: `انقل «${b.name}» إلى مرحلة`, confirmLabel: 'انقل',
    fields: [
      { name: 'pf', label: 'الموطن الجديد (الكيان › المجلس › المحفظة)', type: 'select', options: [{ value: '', label: 'اختر المحفظة…' }, ...opts] },
      { name: 'reason', label: `السبب (حتى ${MAX_REASON} حرف)`, type: 'textarea', required: true }
    ],
    confirm: async (d) => {
      if (!d.pf) { toastError('اختر المحفظة'); return false; }
      if (!String(d.reason || '').trim()) { toastError('اكتب سبب النقل'); return false; }
      const body = document.getElementById('modal-body');
      const withWorks = !!body?.querySelector('[data-bj-with]')?.checked;
      const workIds = withWorks ? [...body.querySelectorAll('[data-bj-work]:checked')].map(i => i.dataset.bjWork) : [];
      const ok = await moveBrand(store, b, d.pf, d.reason, { workIds, originId, after });
      return ok ? undefined : false;
    }
  });
  const body = document.getElementById('modal-body');
  if (!body) return;
  const pv = document.createElement('div');
  pv.className = 'bj-preview';
  pv.setAttribute('data-bj-preview', '');
  pv.setAttribute('aria-live', 'polite');
  body.appendChild(pv);
  const sel = body.querySelector('[data-name="pf"]');
  const draw = () => {
    if (!sel.value) { pv.innerHTML = '<p class="it-muted">اختر المحفظة لترى المعاينة.</p>'; return; }
    const P = movePreview(store.full, b, sel.value, originId);
    if (P.problem) { pv.innerHTML = `<p class="bj-warn" data-bj-problem>${esc(P.problem)}</p>`; return; }
    pv.innerHTML = `<p data-bj-route>من: <b>${esc(P.fromPlace?.label || 'بلا موطن')}</b> ← إلى: <b>${esc(P.to.label)}</b></p>
      <p class="tk-sub" data-bj-only>يُنقل البراند وحده افتراضياً؛ أعماله تبقى في مواطنها.</p>
      ${P.candidates.length ? `<label class="bj-with"><input type="checkbox" data-bj-with> انقل أعماله أيضاً <span class="tnum">(${P.candidates.length})</span></label>
        <ul class="bj-works">${P.candidates.map(w => `<li><label><input type="checkbox" data-bj-work="${attr(w.id)}" checked disabled> ${esc(nm(w.name))}</label> <small class="it-muted" data-bj-follow="${attr(w.id)}"></small></li>`).join('')}</ul><p class="it-muted">ما تتركه يبقى في مكانه.</p>`
        : '<p class="it-muted" data-bj-none>لا أعمال للبراند في موطنه الحالي.</p>'}
      ${P.stay.length ? `<p class="it-muted">تبقى في مكانها: ${P.stay.map(w => esc(nm(w.name))).join('، ')}</p>` : ''}`;
    const w = pv.querySelector('[data-bj-with]');
    /* ما يتبع كل عمل مختار ولا يحمل البراند يُسمّى بجانبه، ويتبدل مع الاختيار */
    const follow = () => {
      const all = [...pv.querySelectorAll('[data-bj-work]')], ids = (on) => all.filter(i => i.checked === on).map(i => i.dataset.bjWork);
      const list = w.checked ? followersOf(store.full, ids(true), sel.value, ids(false)) : [];
      pv.querySelectorAll('[data-bj-follow]').forEach(el => { const mine = list.filter(x => x.with === el.dataset.bjFollow); el.textContent = mine.length ? `ومعه ${quoted(mine)}` : ''; });
    };
    w?.addEventListener('change', () => { pv.querySelectorAll('[data-bj-work]').forEach(i => { i.disabled = !w.checked; }); follow(); });
    pv.querySelector('.bj-works')?.addEventListener('change', follow);
  };
  sel.addEventListener('change', draw);
  draw();
}
