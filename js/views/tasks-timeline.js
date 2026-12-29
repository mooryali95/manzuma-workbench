/**
 * views/tasks-timeline.js (v6.44)
 * «الخط الزمني» في مهامي: كل مهمة مفتوحة شريط من بدايتها إلى موعدها، مجمّعة بالمجلس.
 *  - اسحب الشريط لتحريكه، وطرفيه لتغيير البداية أو الموعد (بعد ترحيل v6_44_task_start.sql)
 *  - اسحب مهمة «بلا موعد» من الدُرج إلى يومها لتُجدول
 *  - لوحة المفاتيح: ←/→ يوم، Ctrl أسبوع، Shift الموعد، Alt البداية؛ Enter للتفاصيل
 *  - تكبير يوم · أسبوع · شهر، وزر «اليوم»، وتراجع بعد كل نقل
 *  - v6.47: فترات سريعة (المحور ينضبط عليها)، تجميع وترتيب، طيّ المجموعات بشريط ملخّص،
 *    كثافة مريحة/مضغوطة، و«التركيز» يُبقي غير المطابق باهتاً بدل إخفائه، وانتقال سلس بين الحالات
 *  - v6.49: ارسم على صف لإنشاء مهمة بجانبه (تُورث جهته)، والمنجزة هذا الأسبوع اختيارياً،
 *    وباللمس ضغطة مطوّلة للسحب كي يبقى التمرير بالإصبع طبيعياً
 * المهمة تبقى مهمة: الشريط بلون أولويتها، بلا حكم تأخر أو صحة.
 */

import { nameText as nm, TOP_NAME } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import {
  spanOf, axisRange, axisTicks, applyDrag, patchFor, timelineGroups, addDays, diffDays, fmtDay, ZOOM, zoomOf,
  PERIODS, periodOf, periodRange, overlaps, fitRange, GROUP_BY, SORT_BY, groupOf, sortOf
} from '../task-timeline-model.js';
import { personOptions } from '../governance-model.js';
import { LEVEL, taskKey, pathOf, nodeLabel, todayISO, PRIORITY, RECUR } from '../tasks-model.js';
import { ensureOwnersList } from '../components/decisions-ui.js';
import { wireTimelineDrag } from '../components/timeline-drag.js';
import { openLinkPicker } from '../components/link-picker.js';
import { TOUCH } from '../components/drag-drop.js';
import { toastFail, toastInfo } from '../components/toast.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { prefs as P, isObject } from '../prefs.js';
import { inOneOp } from '../one-op.js';
import { mayEdit, mayFinish, sharingOn } from '../task-core.js';
import { reachText, fromText, isPrivate } from '../task-share.js';
import { shareField } from '../components/share-field.js';
import { openTaskForm } from '../components/task-form.js';
import { assigneeOf } from '../task-actions.js';
import { reopenWithToast } from '../components/task-done.js';

/* تفضيلات العرض تُتذكّر على الجهاز */
const PKEY = 'tk_tl';
const prefs = (() => {
  let p = {};
  p = P.getJSON(PKEY, {}, isObject);
  p.zoom ??= P.get('tk_tl_zoom');   /* v6.44 */
  return { zoom: zoomOf(p.zoom), period: periodOf(p.period), group: groupOf(p.group), sort: sortOf(p.sort),
    dense: !!p.dense, focus: p.focus !== false, done: !!p.done, collapsed: p.collapsed && typeof p.collapsed === 'object' ? p.collapsed : {} };
})();
const savePrefs = () => { P.setJSON(PKEY, prefs); };   /* محجوب: يبقى للجلسة */
const tl = { scroll: null, focusId: null, drag: null, keyTimer: 0, keyPending: null, sel: new Set(), mod: false };

/* انتقال سلس بين حالات العرض حيث يدعمه المتصفح، ودونه تبديل مباشر */
export function smoothly(fn) {
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || calm) return fn();
  document.documentElement.classList.add('tl-vt');
  const vt = document.startViewTransition(fn);
  vt.finished.finally(() => document.documentElement.classList.remove('tl-vt'));
}
const vtName = (id) => 'tlb-' + String(id).replace(/[^a-zA-Z0-9_-]/g, '_');

const nights = (n) => n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : n <= 10 ? `${n} أيام` : `${n} يوماً`;

function shortPath(store, t) {
  const k = taskKey(t);
  if (!k) return '';
  const p = pathOf(store.hierarchy.nodes, k).filter(n => n.level !== 'council');
  const last = p[p.length - 1];
  return last ? `${LEVEL[last.kind]?.icon || ''} ${esc(p.slice(-2).map(n => nm(nodeLabel(n))).join(' › '))}` : '';
}

/* tasks: مهام النطاق قبل الفلاتر؛ match: شرط الفلاتر (أو null). «التركيز» يرسم غير المطابق باهتاً. */
export function renderTaskTimeline(host, store, tasks, { ctx, refresh, undoBar, complete, relink, match = null, clearFilters }) {
  tl.drag?.destroy(); tl.drag = null;
  const hasStart = !!store.taskStartEnabled;
  const today = todayISO();
  const zoom = prefs.zoom;
  const px = ZOOM[zoom].px;
  const period = periodRange(prefs.period, today);
  const scopedOpen = tasks.filter(t => !t.done);
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const recentDone = prefs.done ? tasks.filter(t => t.done && spanOf(t) && (t.done_at || '') >= weekAgo) : [];
  const focusMode = !!match && prefs.focus;
  const isMatch = (t) => !match || match(t);
  const open = focusMode ? scopedOpen : scopedOpen.filter(isMatch);
  const shownDone = focusMode ? recentDone : recentDone.filter(isMatch);
  const inPeriod = [...open, ...shownDone].filter(t => !spanOf(t) || overlaps(spanOf(t), period));
  const linkOf = (t) => {
    const k = taskKey(t); const p = k ? pathOf(store.hierarchy.nodes, k) : [];
    const last = p[p.length - 1];
    return last ? { key: last.key, label: nodeLabel(last), icon: LEVEL[last.kind]?.icon } : null;
  };
  const { groups, undated: undatedAll } = timelineGroups(inPeriod, { councilOf: ctx.councilOf, councils: store.councils, linkOf,
    by: prefs.group, sort: prefs.sort });
  const undated = undatedAll.filter(isMatch);   /* الدُرج يعرض المطابق فقط */
  const collapsed = new Set(prefs.collapsed[prefs.group] || []);
  const spans = groups.flatMap(g => g.tasks.map(spanOf));
  const fit = period ? fitRange(period, zoom) : axisRange(spans, zoom, today);
  /* المحور يملأ عرض الحاوية دائماً، فلا يبقى فراغ أبيض بعد آخر يوم */
  const from = fit.from, days = Math.max(fit.days, Math.ceil(Math.max(0, (host.clientWidth || 900) - 270) / px) + 1);
  const { top, bottom } = axisTicks(from, days, zoom);
  const W = days * px;
  const at = (iso) => diffDays(from, iso) * px;
  const byId = new Map(open.map(t => [String(t.id), t]));
  for (const id of tl.sel) if (!byId.has(id)) tl.sel.delete(id);   /* v6.52: التحديد يبقى لما زال ظاهراً */
  const P = store.taskPriorityEnabled;
  const count = groups.reduce((s, g) => s + g.tasks.length, 0);
  const shown = groups.reduce((s, g) => s + g.tasks.filter(isMatch).length, 0);
  const datedAll = scopedOpen.filter(t => spanOf(t)).length;
  const animate = count <= 160;   /* أسماء الانتقال لكل شريط: تُترك في القوائم الطويلة جداً */

  const barHtml = (t) => {
    const s = spanOf(t);
    const pr = P ? Number(t.priority) || 2 : 2;
    if (t.done) return `
      <div class="tl-bar is-done${s.days === 1 ? ' is-one' : ''}" style="inset-inline-start:${at(s.start)}px;width:${s.days * px}px"
        title="${attr(`✓ ${t.title}`)}"><span aria-hidden="true">✓</span></div>
      <span class="tl-blbl is-done" style="inset-inline-start:${at(s.start) + s.days * px + 6}px">${esc(t.title)}</span>`;
    const tip = `${t.title} · ${s.days > 1 ? `${fmtDay(s.start)} ← ${fmtDay(s.end)} · ${nights(s.days)}` : fmtDay(s.end)}`;
    /* كتبها غيري: تُفتح للقراءة ولا تُسحب */
    if (!mayEdit(store, t)) return `
      <div class="tl-bar p${pr}${s.days === 1 ? ' is-one' : ''}" role="button" tabindex="0" data-tl-ro="${attr(t.id)}" style="inset-inline-start:${at(s.start)}px;width:${s.days * px}px;cursor:pointer" title="${attr(tip)}" aria-label="${attr(tip)}"></div>
      <span class="tl-blbl" style="inset-inline-start:${at(s.start) + s.days * px + 6}px">${t.recur ? '↻ ' : ''}${esc(t.title)}</span>`;
    return `
      <div class="tl-bar p${pr}${s.days === 1 ? ' is-one' : ''}${tl.sel.has(String(t.id)) ? ' is-sel' : ''}" role="button" tabindex="0" data-tl-bar="${attr(t.id)}" aria-pressed="${tl.sel.has(String(t.id))}"
        style="inset-inline-start:${at(s.start)}px;width:${s.days * px}px${animate ? `;view-transition-name:${vtName(t.id)}` : ''}" title="${attr(tip)}"
        aria-label="${attr(tip)}. اسحب أو استخدم الأسهم للتحريك${hasStart ? '، وShift أو Alt مع الأسهم لتغيير المدة' : ''}">
        ${hasStart ? '<span class="tl-h tl-h-s" data-tl-handle="start" aria-hidden="true"></span><span class="tl-h tl-h-e" data-tl-handle="end" aria-hidden="true"></span>' : ''}
      </div>
      <span class="tl-blbl" style="inset-inline-start:${at(s.start) + s.days * px + 6}px">${t.recur ? '↻ ' : ''}${esc(t.title)}</span>`;
  };

  const rowHtml = (t) => `
    <div class="tl-row${focusMode && !isMatch(t) ? ' is-dim' : ''}${t.done ? ' is-done' : ''}${tl.sel.has(String(t.id)) ? ' is-sel' : ''}" data-row="${attr(t.id)}">
      <div class="tl-name"${animate ? ` style="view-transition-name:${vtName(t.id)}-n"` : ''}>
        ${!mayFinish(store, t) ? '<span class="tk-dec-dot" aria-hidden="true">•</span>' : t.done ? `<input type="checkbox" class="tk-check" checked data-tl-undone="${attr(t.id)}" aria-label="أعدها مفتوحة: ${attr(t.title)}">`
          : `<input type="checkbox" class="tk-check" data-tl-done="${attr(t.id)}" aria-label="تمّت: ${attr(t.title)}">`}
        <div class="tl-txt">
          <span class="tl-nm">${sharingOn(store.full) && mayEdit(store, t) && isPrivate(store.full, t) ? '<span class="wp-lock" role="img" aria-label="لك وحدك" title="لك وحدك">🔒</span> ' : ''}${P && Number(t.priority) === 3 ? '<b class="tl-urg" title="عاجلة">▲</b>' : ''}${esc(t.title)}</span>
          <span class="tl-meta">${t.done || !mayEdit(store, t) ? esc(fromText(store.full, t, store.myUserId)) + (fromText(store.full, t, store.myUserId) ? ' · ' : '') + (shortPath(store, t) || '☐ بلا ربط') : `<button type="button" class="tl-relink" data-tl-relink="${attr(t.id)}" title="${taskKey(t) ? 'انقل إلى جهة أخرى' : 'اربط بجهة'}">${shortPath(store, t) || '☐ بلا ربط · اربط'}</button>`}${t.assignee ? ` · ← ${esc(t.assignee)}` : ''}</span>
        </div>
      </div>
      <div class="tl-track" data-tl-track>${barHtml(t)}</div>
    </div>`;

  /* المهمة المرسومة ترث سياق صفها: جهة المهمة المجاورة، أو مفتاح المجموعة */
  const allById = new Map(tasks.map(t => [String(t.id), t]));
  const baseFor = (track) => {
    const row = track.closest('.tl-row');
    const sib = row?.dataset.row ? allById.get(row.dataset.row) : null;
    if (sib) return {
      link: sib.link_level ? { link_level: sib.link_level, link_id: sib.link_id } : {},
      ...(prefs.group === 'assignee' && sib.assignee ? { assignee: sib.assignee } : {}),
      ...(prefs.group === 'priority' && P ? { priority: Number(sib.priority) || 2 } : {}),
      where: shortPath(store, sib) || '☐ صندوق الالتقاط'
    };
    const k = row?.dataset.grp || '';
    if (k === '_cmo') return { link: { link_level: 'cmo', link_id: 'cmo' }, where: `★ ${TOP_NAME}` };
    if (k.startsWith('a:')) return { link: {}, assignee: k.slice(2), where: `← ${esc(k.slice(2))}` };
    if (/^p[123]$/.test(k) && P) return { link: {}, priority: Number(k[1]), where: '☐ صندوق الالتقاط' };
    const node = k.startsWith('l:') ? store.hierarchy.nodes.get(k.slice(2)) : store.councils.some(c => c.id === k) ? store.hierarchy.nodes.get('council:' + k) : null;
    if (node) return { link: { link_level: node.level, link_id: node.id }, where: `${LEVEL[node.kind]?.icon || ''} ${esc(nm(nodeLabel(node)))}` };
    return { link: {}, where: '☐ صندوق الالتقاط' };
  };

  const sel = (key, label, opts, cur) => `
    <label class="tl-pick${cur !== Object.keys(opts)[0] ? ' on' : ''}"><span>${label}</span><b>${esc(opts[cur])}</b><i aria-hidden="true">▾</i>
      <select data-tl-pref="${key}" aria-label="${attr(label)}">${Object.entries(opts).map(([k, l]) =>
        `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  const allCollapsed = groups.length > 1 && groups.every(g => collapsed.has(g.key));

  host.innerHTML = `
    <div class="tl-ctl" role="toolbar" aria-label="أدوات الخط الزمني">
      <div class="tl-periods" role="group" aria-label="الفترة">
        ${Object.entries(PERIODS).map(([k, p]) => `<button type="button" class="tl-per${k === prefs.period ? ' on' : ''}" data-tl-period="${k}" aria-pressed="${k === prefs.period}">${esc(p.label)}</button>`).join('')}
      </div>
      <div class="tl-ctl-end">
        <div class="tk-seg" role="group" aria-label="التكبير">
          ${Object.entries(ZOOM).map(([k, z]) => `<button type="button" class="tk-seg-btn${k === zoom ? ' on' : ''}" data-tl-zoom="${k}" aria-pressed="${k === zoom}">${z.label}</button>`).join('')}
        </div>
        <button type="button" class="btn sm" id="tl-today">◎ اليوم</button>
      </div>
    </div>
    <div class="tl-ctl2">
      ${sel('group', 'تجميع', GROUP_BY, prefs.group)}
      ${sel('sort', 'ترتيب', SORT_BY, prefs.sort)}
      <button type="button" class="tl-tog${prefs.dense ? ' on' : ''}" data-tl-toggle="dense" aria-pressed="${prefs.dense}" title="كثافة الصفوف">☰ ${prefs.dense ? 'مضغوط' : 'مريح'}</button>
      ${match ? `<button type="button" class="tl-tog${prefs.focus ? ' on' : ''}" data-tl-toggle="focus" aria-pressed="${prefs.focus}"
        title="إبقاء ما لا يطابق الفلاتر باهتاً في مكانه بدل إخفائه">◉ التركيز</button>` : ''}
      <button type="button" class="tl-tog${prefs.done ? ' on' : ''}" data-tl-toggle="done" aria-pressed="${prefs.done}" title="المنجزة خلال ٧ أيام، باهتة">✓ المنجزة</button>
      ${groups.length > 1 && prefs.group !== 'none' ? `<button type="button" class="tl-tog" data-tl-collapse-all>${allCollapsed ? '⊞ فتح الكل' : '⊟ طيّ الكل'}</button>` : ''}
      <span class="tl-sum-txt" aria-live="polite">${
        match || period ? `<b class="tnum">${shown}</b> من ${datedAll} مهمة${period ? ` · ${esc(PERIODS[prefs.period].label)}` : ''}${focusMode && shown < count ? ` · ${count - shown} باهتة` : ''}`
          : `<b class="tnum">${count}</b> مهمة على الخط`}
        ${period || match ? '<button type="button" class="fp-link" data-tl-reset>عرض الكل</button>' : ''}</span>
    </div>
    <p class="tl-hint">${hasStart
      ? `اسحب الشريط لتحريك المهمة، وطرفيه لتغيير بدايتها أو موعدها${TOUCH ? ' (ضغطة مطوّلة ثم اسحب)' : '، وارسم على أي صف لإنشاء مهمة بجانبه'}. الأسهم تحرّكها، وShift أو Alt معها يغيّران المدة.${TOUCH ? '' : ' Ctrl أو Shift مع النقر يحدّد عدة مهام لتحريكها أو ربطها معاً.'}`
      : `اسحب الشريط لتغيير موعد المهمة${TOUCH ? ' (ضغطة مطوّلة ثم اسحب)' : '، وارسم على أي صف لإنشاء مهمة بجانبه، وCtrl أو Shift مع النقر يحدّد عدة مهام'}. لإعطاء المهام مدة (بداية ونهاية) طبّق ترحيل <code>v6_44_task_start.sql</code>.`}</p>
    ${tl.sel.size ? `<div class="tl-selbar" role="toolbar" aria-label="المهام المحددة">
      <b>${tl.sel.size} محددة</b><span class="tl-selbar-h">اسحب أياً منها لتحريكها معاً</span>
      <button type="button" class="btn sm" data-tl-sel="link">📍 اربط بـ…</button>
      <button type="button" class="btn sm" data-tl-sel="done">✓ تمّت</button>
      <button type="button" class="btn sm" data-tl-sel="clear">إلغاء التحديد</button></div>` : ''}
    <div class="tl-layout${prefs.dense ? ' is-dense' : ''}">
      <div class="tl-wrap" id="tl-wrap" tabindex="-1">
        <div class="tl-grid" style="--tw:${W}px">
          <div class="tl-head">
            <div class="tl-name tl-corner">${prefs.group === 'none' ? 'المهام' : `المهام حسب ${esc(GROUP_BY[prefs.group])}`}<small>${count} على الخط${undated.length ? ` · ${undated.length} بلا موعد` : ''}</small></div>
            <div class="tl-track tl-axis">
              <div class="tl-top">${top.map(x => `<span class="tl-tt" style="inset-inline-start:${x.at * px}px;width:${x.span * px}px"><em>${esc(x.label)}</em></span>`).join('')}</div>
              <div class="tl-bot">${bottom.map(x => `<span class="tl-bt${x.weekend ? ' we' : ''}${x.iso === today || (zoom !== 'day' && x.at <= diffDays(from, today) && diffDays(from, today) < x.at + x.span) ? ' now' : ''}${x.first ? ' y0' : ''}" style="inset-inline-start:${x.at * px}px;width:${x.span * px}px">${esc(x.label)}</span>`).join('')}</div>
            </div>
          </div>
          <div class="tl-body">
            <div class="tl-lines" aria-hidden="true">
              ${period ? `<i class="tl-period" style="inset-inline-start:${at(period.start)}px;width:${(diffDays(period.start, period.end) + 1) * px}px"></i>` : ''}
              ${zoom === 'day' ? bottom.filter(x => x.weekend).map(x => `<i class="tl-we" style="inset-inline-start:${x.at * px}px;width:${px}px"></i>`).join('') : ''}
              ${(zoom === 'day' ? top : bottom).map(x => `<i class="tl-gl${x.first ? ' y0' : ''}" style="inset-inline-start:${x.at * px}px"></i>`).join('')}
              <i class="tl-today" style="inset-inline-start:${at(today) + px / 2}px"></i>
            </div>
            ${groups.map(g => {
              const shut = collapsed.has(g.key) && prefs.group !== 'none';
              const n = g.tasks.filter(isMatch).length;
              return `
              ${prefs.group === 'none' ? '' : `<div class="tl-row tl-grp${shut ? ' is-shut' : ''}${focusMode && !n ? ' is-dim' : ''}" data-grp="${attr(g.key)}">
                <div class="tl-name">
                  <button type="button" class="tl-fold" data-tl-fold="${attr(g.key)}" aria-expanded="${!shut}" aria-label="${shut ? 'فتح' : 'طيّ'} ${attr(g.label)}"><i aria-hidden="true">▾</i></button>
                  <span class="tl-gi" aria-hidden="true">${esc(g.icon)}</span><b>${esc(g.label)}</b>
                  <span class="tk-count">${focusMode && n < g.tasks.length ? `${n}/${g.tasks.length}` : g.tasks.length}</span>
                  ${P && g.urgent ? `<span class="tl-gurg" title="عاجلة">▲ ${g.urgent}</span>` : ''}
                </div>
                <div class="tl-track" data-tl-track>
                  <span class="tl-sum" style="inset-inline-start:${at(g.start)}px;width:${(diffDays(g.start, g.end) + 1) * px}px"
                    title="${attr(`${g.label}\u200F: ${fmtDay(g.start)} ← ${fmtDay(g.end)}`)}"></span>
                  ${shut ? `<span class="tl-blbl tl-sum-lbl" style="inset-inline-start:${at(g.start) + (diffDays(g.start, g.end) + 1) * px + 6}px">${g.tasks.length} ${g.tasks.length > 2 && g.tasks.length < 11 ? 'مهام' : 'مهمة'} · ${fmtDay(g.start)} ← ${fmtDay(g.end)}</span>` : ''}
                </div>
              </div>`}
              ${shut ? '' : g.tasks.map(rowHtml).join('')}`;
            }).join('')}
            ${!count ? `<div class="tl-row tl-empty-row"><div class="tl-name"><span class="tl-meta">${period || match ? 'لا مهام تطابق' : 'لا مهام بموعد بعد'}</span></div>
              <div class="tl-track" data-tl-track><span class="tl-drop-hint">${period || match ? 'وسّع الفترة أو امسح الفلاتر، أو اسحب مهمة من «بلا موعد» إلى هنا'
                : undated.length ? 'اسحب مهمة من «بلا موعد» إلى يومها هنا' : 'التقط مهمة بموعد لتظهر هنا'}</span></div></div>` : ''}
          </div>
        </div>
      </div>
      ${undated.length ? `
      <aside class="tl-tray" id="tl-tray" aria-label="مهام بلا موعد">
        <h4>بلا موعد<span class="tk-count">${undated.length}</span></h4>
        <p>اسحب مهمة إلى يومها على الخط، أو اختر لها موعداً.</p>
        <ul>${undated.map(t => `
          <li class="tl-chip"${mayEdit(store, t) ? ` data-tl-chip="${attr(t.id)}"` : ''}>
            ${mayEdit(store, t) ? '<span class="tl-grip" aria-hidden="true">⠿</span>' : ''}
            <span class="tl-chip-t">${P && Number(t.priority) === 3 ? '<b class="tl-urg">▲</b>' : ''}${esc(t.title)}</span>
            ${mayEdit(store, t) ? `<label class="tl-chip-due" title="اختر موعداً">📅<input type="date" data-tl-due="${attr(t.id)}" aria-label="موعد: ${attr(t.title)}"></label>` : ''}
          </li>`).join('')}</ul>
      </aside>` : ''}
    </div>`;

  const wrap = host.querySelector('#tl-wrap');
  /* التلميح في body: أي سلف بتحويل (حركة الصفحة) يُفسد position:fixed */
  document.getElementById('tl-tip')?.remove();
  const tip = document.createElement('div');
  tip.id = 'tl-tip'; tip.className = 'tl-tip'; tip.hidden = true;
  tip.setAttribute('role', 'status'); tip.setAttribute('aria-live', 'polite');
  document.body.appendChild(tip);
  window.addEventListener('hashchange', () => tip.remove(), { once: true });

  /* موضع التمرير: يُحفظ بين الرسمات، وأول مرة يتوسّط اليوم */
  const centerToday = (smooth) => {
    const x = at(today) - (wrap.clientWidth - wrap.querySelector('.tl-corner').offsetWidth) / 2 + 60;
    wrap.scrollTo({ left: -Math.max(0, x), behavior: smooth ? 'smooth' : 'auto' });
  };
  if (tl.scroll && tl.scroll.zoom === zoom && tl.scroll.from === from) wrap.scrollLeft = tl.scroll.left;
  else if (period) wrap.scrollLeft = 0;   /* الفترة تبدأ من أول المحور */
  else centerToday(false);
  wrap.addEventListener('scroll', () => { tl.scroll = { zoom, from, left: wrap.scrollLeft }; }, { passive: true });

  /* ─── أدوات العرض: كل تغيير يُحفظ ويُرسم بانتقال سلس ─── */
  const apply = (fn) => { fn(); savePrefs(); smoothly(refresh); };
  host.querySelectorAll('[data-tl-zoom]').forEach(b => b.addEventListener('click', () =>
    apply(() => { prefs.zoom = zoomOf(b.dataset.tlZoom); tl.scroll = null; })));
  host.querySelectorAll('[data-tl-period]').forEach(b => b.addEventListener('click', () =>
    apply(() => { prefs.period = periodOf(b.dataset.tlPeriod); tl.scroll = null; })));
  host.querySelectorAll('[data-tl-pref]').forEach(sl => sl.addEventListener('change', () =>
    apply(() => { prefs[sl.dataset.tlPref] = sl.dataset.tlPref === 'group' ? groupOf(sl.value) : sortOf(sl.value); })));
  host.querySelectorAll('[data-tl-toggle]').forEach(b => b.addEventListener('click', () =>
    apply(() => { prefs[b.dataset.tlToggle] = !prefs[b.dataset.tlToggle]; })));
  host.querySelectorAll('[data-tl-fold]').forEach(b => b.addEventListener('click', () => apply(() => {
    const k = b.dataset.tlFold;
    collapsed.has(k) ? collapsed.delete(k) : collapsed.add(k);
    prefs.collapsed[prefs.group] = [...collapsed];
  })));
  host.querySelector('[data-tl-collapse-all]')?.addEventListener('click', () => apply(() => {
    prefs.collapsed[prefs.group] = allCollapsed ? [] : groups.map(g => g.key);
  }));
  host.querySelector('[data-tl-reset]')?.addEventListener('click', () => apply(() => { prefs.period = ''; tl.scroll = null; clearFilters?.(); }));
  host.querySelector('#tl-today').addEventListener('click', () => centerToday(true));

  /* ─── المعاينة أثناء السحب ─── */
  const place = (id, next) => {
    const bar = wrap.querySelector(`[data-tl-bar="${CSS.escape(id)}"]`);
    if (!bar) return;
    const n = diffDays(next.start, next.end) + 1;
    bar.style.insetInlineStart = at(next.start) + 'px';
    bar.style.width = n * px + 'px';
    const lbl = bar.nextElementSibling;
    if (lbl) lbl.style.insetInlineStart = at(next.start) + n * px + 6 + 'px';
    const r = bar.getBoundingClientRect();
    tip.hidden = false;
    tip.textContent = n > 1 ? `${fmtDay(next.start)} ← ${fmtDay(next.end)} · ${nights(n)}` : fmtDay(next.end);
    tip.style.top = `${r.top - 34}px`;
    tip.style.left = `${Math.min(Math.max(8, r.left + r.width / 2), innerWidth - 8)}px`;
  };
  const restore = (id) => { for (const x of mates(id, 'move')) { const t = byId.get(x); if (t) place(x, spanOf(t)); } tip.hidden = true; };
  /* v6.52: سحب شريط محدد يحرّك كل المحدد معاً (التحريك فقط؛ تغيير المدة لشريطه وحده) */
  const mates = (id, mode) => mode === 'move' && tl.sel.has(id) && tl.sel.size > 1 ? [id, ...[...tl.sel].filter(x => x !== id && byId.has(x) && mayEdit(store, byId.get(x)))] : [id];
  const previewAll = (id, mode, d) => {
    const ids = mates(id, mode);
    for (const x of ids.slice(1)) { const t = byId.get(x); if (t) place(x, applyDrag(spanOf(t), mode, d)); }
    const t = byId.get(id); if (t) place(id, applyDrag(spanOf(t), mode, d));   /* التلميح لشريط المؤشر */
    if (ids.length > 1 && !tip.hidden) tip.textContent = `${ids.length} مهام · ${d > 0 ? '+' : ''}${d} ${Math.abs(d) === 1 ? 'يوم' : 'أيام'}`;
  };
  const commitMany = async (ids, mode, d) => {
    tip.hidden = true;
    const rows = ids.map(x => byId.get(x)).filter(t => t && mayEdit(store, t));
    const prevs = rows.map(t => ({ id: String(t.id), p: hasStart ? { start_date: t.start_date ?? null, due_date: t.due_date ?? null } : { due_date: t.due_date ?? null } }));
    try {
      await inOneOp(store, async (s) => { for (const t of rows) await s.taskUpdate(t.id, { ...patchFor(applyDrag(spanOf(t), mode, d), hasStart), is_new: false }); });
      refresh();
      undoBar(`حُرّكت ${rows.length} مهام ${Math.abs(d)} ${Math.abs(d) === 1 ? 'يوماً' : 'أيام'} ${d > 0 ? 'لاحقاً' : 'مبكراً'}`, async () => {
        await inOneOp(store, async (s) => { for (const x of prevs) await s.taskUpdate(x.id, x.p); });
        refresh();
      });
    } catch (err) { toastFail('نقل المهام', err); refresh(); }
  };

  const commit = async (id, next) => {
    const t = byId.get(id);
    if (!t || !mayEdit(store, t)) return void restore(id);
    const cur = spanOf(t);
    tip.hidden = true;
    if (cur && cur.start === next.start && cur.end === next.end) return;
    const patch = patchFor(next, hasStart);
    const prev = hasStart ? { start_date: t.start_date ?? null, due_date: t.due_date ?? null } : { due_date: t.due_date ?? null };
    try {
      await store.taskUpdate(id, { ...patch, is_new: false });
      refresh();
      const n = diffDays(next.start, next.end) + 1;
      undoBar(`«${t.title}» ${n > 1 ? `من ${fmtDay(next.start)} إلى ${fmtDay(next.end)}` : `في ${fmtDay(next.end)}`}`, async () => {
        tl.focusId = id;
        await store.taskUpdate(id, prev);
        refresh();
      });
    } catch (err) { toastFail('نقل المهمة', err); refresh(); }
  };

  tl.drag = wireTimelineDrag(wrap, {
    px,
    chipHost: host.querySelector('#tl-tray'),
    onPreview: previewAll,
    onCancel: restore,
    onCommit: (id, mode, d) => {
      tl.focusId = id;
      const ids = mates(id, mode);
      if (ids.length > 1) commitMany(ids, mode, d);
      else commit(id, applyDrag(spanOf(byId.get(id)), mode, d));
    },
    onClick: (id, el) => {
      const t = byId.get(id);
      if (t && !spanOf(t)) { el.querySelector('input[type=date]')?.showPicker?.(); return; }   /* عنصر الدُرج: اختيار موعد */
      if (tl.mod) { toggleSel(id); return; }   /* v6.52: Ctrl/⌘/Shift مع النقر يحدّد */
      openCard(store, t, el, { hasStart, refresh, commit, complete, relink: relinkOne });
    },
    /* الرسم على مسار فارغ: مسودة شريط ثم بطاقة إنشاء. قبل ترحيل البداية يوم واحد (حيث أُفلت) */
    onDraw: (track, d0, d1) => {
      wrap.querySelectorAll('.tl-draft').forEach(x => x.remove());
      if (d0 == null) { tip.hidden = true; return; }
      if (!hasStart) d0 = d1;
      const el = document.createElement('span');
      el.className = 'tl-draft';
      el.style.insetInlineStart = d0 * px + 'px';
      el.style.width = (d1 - d0 + 1) * px + 'px';
      track.appendChild(el);
      const r = el.getBoundingClientRect(), a = addDays(from, d0), b = addDays(from, d1);
      tip.hidden = false;
      tip.textContent = d1 > d0 ? `＋ ${fmtDay(a)} ← ${fmtDay(b)} · ${nights(d1 - d0 + 1)}` : `＋ ${fmtDay(b)}`;
      tip.style.top = `${r.top - 34}px`;
      tip.style.left = `${Math.min(Math.max(8, r.left + r.width / 2), innerWidth - 8)}px`;
    },
    onDrawEnd: (track, d0, d1) => {
      tip.hidden = true;
      const start = addDays(from, hasStart ? d0 : d1), end = addDays(from, d1);
      openCreate(store, track.querySelector('.tl-draft') || track, { start, end, hasStart, base: baseFor(track), refresh, undoBar,
        onClose: () => wrap.querySelectorAll('.tl-draft').forEach(x => x.remove()) });
    },
    onChipOver: (id, day, x, y) => {
      if (day == null) { tip.hidden = true; return; }
      tip.hidden = false;
      tip.textContent = `${fmtDay(addDays(from, day))}`;
      tip.style.top = `${y - 44}px`;
      tip.style.left = `${x}px`;
    },
    onDropChip: (id, day) => { tl.focusId = id; const d = addDays(from, day); commit(id, { start: d, end: d }); },
    /* الأسهم: معاينة فورية، وحفظ واحد بعد توقف قصير */
    onKey: (id, mode, d) => {
      const t = byId.get(id);
      if (!t) return;
      if (!hasStart && mode !== 'move') { toastInfo('تغيير المدة يتطلب ترحيل v6_44_task_start.sql'); return; }
      const base = tl.keyPending?.id === id ? tl.keyPending.next : spanOf(t);
      const next = applyDrag(base, mode, d);
      tl.keyPending = { id, next };
      place(id, next);
      clearTimeout(tl.keyTimer);
      tl.keyTimer = setTimeout(() => { const p = tl.keyPending; tl.keyPending = null; tl.focusId = p.id; commit(p.id, p.next); }, 650);
    }
  });
  wrap.addEventListener('keydown', (e) => {
    const bar = e.target.closest?.('[data-tl-bar]');
    if (bar && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      if (e.shiftKey || e.ctrlKey || e.metaKey) toggleSel(bar.dataset.tlBar);
      else openCard(store, byId.get(bar.dataset.tlBar), bar, { hasStart, refresh, commit, complete, relink: relinkOne });
    }
    if (e.key === 'Escape' && tl.sel.size && !document.getElementById('tl-card')) { tl.sel.clear(); refresh(); }
  });
  wrap.querySelectorAll('[data-tl-ro]').forEach(b => {
    const open = () => openCard(store, byId.get(b.dataset.tlRo), b, { hasStart, refresh, commit, complete });
    b.addEventListener('pointerdown', (e) => e.stopPropagation());   /* لا سحب ولا رسم من هنا */
    b.addEventListener('click', open);
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); open(); } });
  });
  /* المفاتيح المعدِّلة لحظة الضغط: تفرّق التحديد عن فتح البطاقة */
  wrap.addEventListener('pointerdown', (e) => { tl.mod = e.ctrlKey || e.metaKey || e.shiftKey; }, true);

  /* ─── v6.52: التحديد المتعدد والربط من الخط ─── */
  function toggleSel(id) {
    id = String(id);
    tl.sel.has(id) ? tl.sel.delete(id) : tl.sel.add(id);
    tl.focusId = id;
    smoothly(refresh);
  }
  function relinkOne(t) {
    if (!relink) return;
    openLinkPicker(store, { title: taskKey(t) ? 'انقل المهمة إلى' : 'اربط المهمة بـ', current: taskKey(t),
      onPick: (key) => { tl.focusId = String(t.id); relink([String(t.id)], key); } });
  }
  host.querySelectorAll('[data-tl-relink]').forEach(b => b.addEventListener('click', () => {
    const t = byId.get(b.dataset.tlRelink); if (t) relinkOne(t);
  }));
  host.querySelectorAll('[data-tl-sel]').forEach(b => b.addEventListener('click', async () => {
    const ids = [...tl.sel];
    if (b.dataset.tlSel === 'clear') { tl.sel.clear(); smoothly(refresh); return; }
    if (b.dataset.tlSel === 'link') {
      const keys = new Set(ids.map(x => taskKey(byId.get(x))));
      openLinkPicker(store, { title: 'اربط المحدد بـ', count: ids.length, current: keys.size === 1 ? [...keys][0] : null,
        onPick: (key) => { tl.sel.clear(); relink?.(ids, key); } });
      return;
    }
    tl.sel.clear();
    await complete(ids);
  }));
  wrap.addEventListener('focusout', () => { if (!tl.keyPending) tip.hidden = true; });

  host.querySelectorAll('[data-tl-undone]').forEach(c => c.addEventListener('change', async () => {
    await reopenWithToast(store, c.dataset.tlUndone, refresh);
  }));

  /* إنجاز من الخط، وموعد من الدُرج */
  host.querySelectorAll('[data-tl-done]').forEach(c => c.addEventListener('change', async () => {
    await complete(c.dataset.tlDone);
  }));
  host.querySelectorAll('[data-tl-due]').forEach(inp => {
    inp.addEventListener('pointerdown', (e) => e.stopPropagation());
    inp.addEventListener('change', () => { if (inp.value) { tl.focusId = inp.dataset.tlDue; commit(inp.dataset.tlDue, { start: inp.value, end: inp.value }); } });
  });

  if (tl.focusId) {
    const b = wrap.querySelector(`[data-tl-bar="${CSS.escape(String(tl.focusId))}"]`);
    tl.focusId = null;
    if (b) { b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }
}

/* البطاقة تحت شريطها وفوق شريط التنقل السفلي على الجوال، فلا يُحجب زر منها؛ وإن طالت بعد فتحها أُعيد وضعها */
function placeCard(el, r, gap) {
  const put = () => {
    const nav = document.querySelector('.main-nav'), low = nav && getComputedStyle(nav).position === 'fixed' ? nav.getBoundingClientRect().top : innerHeight;
    el.style.maxHeight = `${low - 16}px`; el.style.overflowY = 'auto';
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.top = `${Math.max(8, Math.min(r.bottom + gap, low - h - 8))}px`;
    el.style.left = `${Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8)}px`;
  };
  put(); new ResizeObserver(put).observe(el);
}

/* ─── بطاقة المهمة: نقرة على الشريط ─── */
function openCard(store, t, anchor, { hasStart, refresh, commit, complete, relink }) {
  if (!t) return;
  document.getElementById('tl-card')?.remove();
  const s = spanOf(t);
  const P = store.taskPriorityEnabled, share = sharingOn(store.full), ro = !mayEdit(store, t);   /* v6_115: من يراها، وما كتبه غيري للقراءة */
  const el = document.createElement('div');
  el.id = 'tl-card';
  el.className = 'tl-card';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', t.title);
  el.innerHTML = `
    <header><b>${esc(t.title)}</b><button class="btn-icon sm" data-close aria-label="إغلاق">✕</button></header>
    <p class="tl-card-path">${relink && !ro ? `<button type="button" class="tl-relink" data-relink title="${taskKey(t) ? 'انقل إلى جهة أخرى' : 'اربط بجهة'}">${shortPath(store, t) || '☐ صندوق الالتقاط'}<i aria-hidden="true">✎</i></button>` : shortPath(store, t) || '☐ صندوق الالتقاط'}${t.assignee ? ` · ← ${esc(t.assignee)}` : ''}</p>
    ${ro ? '' : `<div class="tl-card-dates">
      ${hasStart ? `<label>البداية<input type="date" data-k="start" value="${attr(s.start)}"></label>` : ''}
      <label>الموعد<input type="date" data-k="end" value="${attr(s.end)}"></label>
    </div>`}
    ${!share && store.full?.features?.governance ? `<label class="tl-card-owner">الفرد<select data-k="person"><option value="">غير مرتبط</option>
      ${personOptions(store.full).map(p => `<option value="${attr(p.value)}"${p.value === t.assignee_individual_id ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label>` : ''}
    ${share ? `<p class="tl-card-meta" data-reach>${esc([fromText(store.full, t, store.myUserId), reachText(store.full, t, store.myUserId)].filter(Boolean).join(' · '))}</p>`
      : `<label class="tl-card-owner">المسؤول<input data-k="assignee" list="dc-owners" maxlength="80" value="${attr(t.assignee || '')}" placeholder="اختر من القائمة"></label>`}
    <p class="tl-card-meta">${s.days > 1 ? nights(s.days) : 'يوم واحد'}${P ? ` · ${PRIORITY[Number(t.priority) || 2]}` : ''}${t.recur ? ` · ↻ ${RECUR[t.recur]}` : ''}</p>
    <footer>
      ${mayFinish(store, t) ? '<button class="btn sm primary" data-done>✓ تمّت</button>' : ''}
      ${share && !ro ? '<button class="btn sm" data-card-edit>✎ تعديل</button>' : ''}
      <a class="btn sm" href="#tasks?node=${attr(encodeURIComponent(taskKey(t) || ''))}" ${taskKey(t) ? '' : 'hidden'}>مهام الجهة</a>
    </footer>`;
  document.body.appendChild(el);
  placeCard(el, anchor.getBoundingClientRect(), 8);
  const close = () => { el.remove(); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', onEsc); anchor.focus?.({ preventScroll: true }); };
  const outside = (e) => { if (!el.contains(e.target)) close(); };
  const onEsc = (e) => { if (e.key === 'Escape') close(); };
  setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  document.addEventListener('keydown', onEsc);
  window.addEventListener('hashchange', close, { once: true });
  el.querySelector('[data-close]').addEventListener('click', close);
  el.querySelectorAll('input[type=date]').forEach(inp => inp.addEventListener('change', () => {
    const st = el.querySelector('[data-k=start]')?.value || s.start;
    const en = el.querySelector('[data-k=end]').value || s.end;
    const next = inp.dataset.k === 'start'
      ? { start: st, end: en < st ? st : en }
      : { start: hasStart ? (st > en ? en : st) : en, end: en };
    close();
    commit(String(t.id), next);
  }));
  el.querySelector('[data-relink]')?.addEventListener('click', () => { close(); relink(t); });
  el.querySelector('[data-card-edit]')?.addEventListener('click', () => { close(); openTaskForm(store, { title: 'تعديل المهمة', task: t, after: refresh }); });
  /* v6.74: المسؤول من قائمة المستخدمين (wb_assignable_users) والأفراد؛ النص القديم يبقى للعرض */
  ensureOwnersList(store);
  el.querySelector('[data-k=person]')?.addEventListener('change', async e => {
    try {
      await store.taskUpdate(t.id, { assignee_individual_id: e.target.value || null, assignee: null });
      close(); refresh();
    } catch (err) { toastFail('تحديث الفرد', err); }
  });
  el.querySelector('[data-k=assignee]')?.addEventListener('change', async (e) => {
    const v = e.target.value.trim() || null;
    if (v === (t.assignee || null)) return;
    try { await store.taskUpdate(t.id, { assignee: v }); t.assignee = v; refresh(); }
    catch (err) { toastFail('تحديث المسؤول', err); }
  });
  el.querySelector('[data-done]')?.addEventListener('click', async () => {
    close();
    await complete(t.id);
  });
  el.querySelector('input, footer button')?.focus();
}

/* ─── بطاقة الإنشاء بعد الرسم ─── */
function openCreate(store, anchor, { start, end, hasStart, base, refresh, undoBar, onClose }) {
  document.getElementById('tl-card')?.remove();
  const P = store.taskPriorityEnabled;
  const n = diffDays(start, end) + 1;
  const el = document.createElement('form');
  el.id = 'tl-card';
  el.className = 'tl-card tl-create';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'مهمة جديدة');
  el.innerHTML = `
    <header><b>＋ مهمة جديدة</b><button type="button" class="btn-icon sm" data-close aria-label="إلغاء">✕</button></header>
    <p class="tl-card-path">${n > 1 ? `${fmtDay(start)} ← ${fmtDay(end)} · ${nights(n)}` : fmtDay(end)}${base.assignee ? ` · ← ${esc(base.assignee)}` : ''}</p>
    <button type="button" class="tl-relink tl-create-where" data-where title="غيّر الجهة"><span>في</span> <b>${base.where.includes('←') ? '☐ صندوق الالتقاط' : base.where}</b><i aria-hidden="true">✎</i></button>
    <input class="tl-create-in" name="title" maxlength="300" required placeholder="ما المهمة؟" aria-label="عنوان المهمة" autocomplete="off">
    ${P ? `<div class="tl-create-pr" role="radiogroup" aria-label="الأولوية">${[3, 2, 1].map(v => `
      <label class="tl-prc p${v}"><input type="radio" name="pr" value="${v}" ${v === (base.priority || 2) ? 'checked' : ''}><span>${v === 3 ? '▲ ' : ''}${PRIORITY[v]}</span></label>`).join('')}</div>` : ''}
    <div data-tl-share></div>
    <footer><button class="btn sm primary" type="submit">إضافة</button><span class="tl-create-k">Enter للإضافة · Esc للإلغاء</span></footer>`;
  document.body.appendChild(el);
  const on = sharingOn(store.full), who = on && base.assignee ? assigneeOf(store, base.assignee) : { assignee: base.assignee || null };
  const sf = shareField(on ? el.querySelector('[data-tl-share]') : null, store, () => ({ ...base.link, ...who }));
  placeCard(el, anchor.getBoundingClientRect(), 10);
  const close = () => { el.remove(); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', onEsc); onClose?.(); };
  const outside = (e) => { if (!el.contains(e.target)) close(); };
  const onEsc = (e) => { if (e.key === 'Escape') close(); };
  setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  document.addEventListener('keydown', onEsc);
  window.addEventListener('hashchange', close, { once: true });
  el.querySelector('[data-close]').addEventListener('click', close);
  /* v6.52: الجهة الموروثة من الصف قابلة للتغيير قبل الإضافة؛ البطاقة تبقى مفتوحة بما كُتب */
  el.querySelector('[data-where]').addEventListener('click', () => {
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', onEsc);
    openLinkPicker(store, { title: 'المهمة الجديدة في', current: base.link?.link_level ? (base.link.link_level === 'cmo' ? 'cmo:cmo' : `${base.link.link_level}:${base.link.link_id}`) : null,
      onPick: (key) => {
        const node = store.hierarchy.nodes.get(key);
        base.link = { link_level: node.level, link_id: node.id };
        el.querySelector('[data-where] b').innerHTML = `${LEVEL[node.kind]?.icon || ''} ${esc(nm(nodeLabel(node)))}`;
        sf.sync();
      },
      /* بعد إغلاق المنتقي (اختياراً أو إلغاءً) تعود البطاقة لسلوكها */
      onClose: () => {
        if (!el.isConnected) return;
        setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
        document.addEventListener('keydown', onEsc);
        el.querySelector('.tl-create-in').focus();
      } });
  });
  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = el.querySelector('.tl-create-in').value.trim();
    if (!title) return;
    const pr = Number(el.querySelector('input[name=pr]:checked')?.value) || 2;
    close();
    try {
      const row = await store.taskCreate({
        title, ...base.link, ...who, due_date: end, ...sf.patch(),
        ...(hasStart && start < end ? { start_date: start } : {}),
        confidence: 'confirmed', source: 'manual', is_new: false,
        ...(P ? { priority: pr } : {})
      });
      if (row) tl.focusId = row.id;
      refresh();
      if (row) undoBar(`أُضيفت «${title}»`, async () => { await store.taskRemove(row.id); refresh(); });
    } catch (err) { toastFail('إضافة المهمة', err); }
  });
  el.querySelector('.tl-create-in').focus();
}
