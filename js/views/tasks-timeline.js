/**
 * views/tasks-timeline.js (v6.44)
 * «الخط الزمني» في مهامي: كل مهمة مفتوحة شريط من بدايتها إلى موعدها، مجمّعة بالمجلس.
 *  - اسحب الشريط لتحريكه، وطرفيه لتغيير البداية أو الموعد (بعد ترحيل v6_44_task_start.sql)
 *  - اسحب مهمة «بلا موعد» من الدُرج إلى يومها لتُجدول
 *  - لوحة المفاتيح: ←/→ يوم، Ctrl أسبوع، Shift الموعد، Alt البداية؛ Enter للتفاصيل
 *  - تكبير يوم · أسبوع · شهر، وزر «اليوم»، وتراجع بعد كل نقل
 * المهمة تبقى مهمة: الشريط بلون أولويتها، بلا حكم تأخر أو صحة.
 */

import { spanOf, axisRange, axisTicks, applyDrag, patchFor, timelineGroups, addDays, diffDays, fmtDay, ZOOM, zoomOf } from '../task-timeline-model.js';
import { LEVEL, taskKey, pathOf, nodeLabel, todayISO, PRIORITY, RECUR } from '../tasks-model.js';
import { wireTimelineDrag } from '../components/timeline-drag.js';
import { toastFail, toastInfo } from '../components/toast.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const ZKEY = 'tk_tl_zoom';
const tl = {
  zoom: (() => { try { return zoomOf(localStorage.getItem(ZKEY)); } catch { return 'week'; } })(),
  scroll: null, focusId: null, drag: null, keyTimer: 0, keyPending: null
};

const nights = (n) => n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : n <= 10 ? `${n} أيام` : `${n} يوماً`;

function shortPath(store, t) {
  const k = taskKey(t);
  if (!k) return '';
  const p = pathOf(store.hierarchy.nodes, k).filter(n => n.level !== 'council');
  const last = p[p.length - 1];
  return last ? `${LEVEL[last.kind]?.icon || ''} ${esc(p.slice(-2).map(nodeLabel).join(' › '))}` : '';
}

export function renderTaskTimeline(host, store, tasks, { ctx, refresh, undoBar, complete }) {
  tl.drag?.destroy(); tl.drag = null;
  const hasStart = !!store.taskStartEnabled;
  const today = todayISO();
  const zoom = tl.zoom;
  const px = ZOOM[zoom].px;
  const open = tasks.filter(t => !t.done);
  const { groups, undated } = timelineGroups(open, { councilOf: ctx.councilOf, councils: store.councils });
  const spans = groups.flatMap(g => g.tasks.map(spanOf));
  const { from, days } = axisRange(spans, zoom, today);
  const { top, bottom } = axisTicks(from, days, zoom);
  const W = days * px;
  const at = (iso) => diffDays(from, iso) * px;
  const byId = new Map(open.map(t => [String(t.id), t]));
  const P = store.taskPriorityEnabled;
  const count = groups.reduce((s, g) => s + g.tasks.length, 0);

  const barHtml = (t) => {
    const s = spanOf(t);
    const pr = P ? Number(t.priority) || 2 : 2;
    const tip = `${t.title} · ${s.days > 1 ? `${fmtDay(s.start)} ← ${fmtDay(s.end)} · ${nights(s.days)}` : fmtDay(s.end)}`;
    return `
      <div class="tl-bar p${pr}${s.days === 1 ? ' is-one' : ''}" role="button" tabindex="0" data-tl-bar="${attr(t.id)}"
        style="inset-inline-start:${at(s.start)}px;width:${s.days * px}px" title="${attr(tip)}"
        aria-label="${attr(tip)}. اسحب أو استخدم الأسهم للتحريك${hasStart ? '، وShift أو Alt مع الأسهم لتغيير المدة' : ''}">
        ${hasStart ? '<span class="tl-h tl-h-s" data-tl-handle="start" aria-hidden="true"></span><span class="tl-h tl-h-e" data-tl-handle="end" aria-hidden="true"></span>' : ''}
      </div>
      <span class="tl-blbl" style="inset-inline-start:${at(s.start) + s.days * px + 6}px">${t.recur ? '↻ ' : ''}${esc(t.title)}</span>`;
  };

  const rowHtml = (t) => `
    <div class="tl-row" data-row="${attr(t.id)}">
      <div class="tl-name">
        <input type="checkbox" class="tk-check" data-tl-done="${attr(t.id)}" aria-label="تمّت: ${attr(t.title)}">
        <div class="tl-txt">
          <span class="tl-nm">${P && Number(t.priority) === 3 ? '<b class="tl-urg" title="عاجلة">▲</b>' : ''}${esc(t.title)}</span>
          <span class="tl-meta">${[shortPath(store, t), t.assignee ? `← ${esc(t.assignee)}` : ''].filter(Boolean).join(' · ') || '☐ بلا ربط'}</span>
        </div>
      </div>
      <div class="tl-track" data-tl-track>${barHtml(t)}</div>
    </div>`;

  host.innerHTML = `
    <div class="tl-ctl">
      <div class="tk-seg" role="group" aria-label="التكبير">
        ${Object.entries(ZOOM).map(([k, z]) => `<button type="button" class="tk-seg-btn${k === zoom ? ' on' : ''}" data-tl-zoom="${k}" aria-pressed="${k === zoom}">${z.label}</button>`).join('')}
      </div>
      <button type="button" class="btn sm" id="tl-today">◎ اليوم</button>
      <p class="tl-hint">${hasStart
        ? 'اسحب الشريط لتحريك المهمة، وطرفيه لتغيير بدايتها أو موعدها.'
        : 'اسحب الشريط لتغيير موعد المهمة. لإعطاء المهام مدة (بداية ونهاية) طبّق ترحيل <code>v6_44_task_start.sql</code>.'}</p>
    </div>
    <div class="tl-layout">
      <div class="tl-wrap" id="tl-wrap" tabindex="-1">
        <div class="tl-grid" style="--tw:${W}px">
          <div class="tl-head">
            <div class="tl-name tl-corner">المهام<small>${count} على الخط${undated.length ? ` · ${undated.length} بلا موعد` : ''}</small></div>
            <div class="tl-track tl-axis">
              <div class="tl-top">${top.map(x => `<span class="tl-tt" style="inset-inline-start:${x.at * px}px;width:${x.span * px}px"><em>${esc(x.label)}</em></span>`).join('')}</div>
              <div class="tl-bot">${bottom.map(x => `<span class="tl-bt${x.weekend ? ' we' : ''}${x.iso === today || (zoom !== 'day' && x.at <= diffDays(from, today) && diffDays(from, today) < x.at + x.span) ? ' now' : ''}${x.first ? ' y0' : ''}" style="inset-inline-start:${x.at * px}px;width:${x.span * px}px">${esc(x.label)}</span>`).join('')}</div>
            </div>
          </div>
          <div class="tl-body">
            <div class="tl-lines" aria-hidden="true">
              ${zoom === 'day' ? bottom.filter(x => x.weekend).map(x => `<i class="tl-we" style="inset-inline-start:${x.at * px}px;width:${px}px"></i>`).join('') : ''}
              ${(zoom === 'day' ? top : bottom).map(x => `<i class="tl-gl${x.first ? ' y0' : ''}" style="inset-inline-start:${x.at * px}px"></i>`).join('')}
              <i class="tl-today" style="inset-inline-start:${at(today) + px / 2}px"></i>
            </div>
            ${groups.map(g => `
              <div class="tl-row tl-grp">
                <div class="tl-name"><span class="tl-gi" aria-hidden="true">${esc(g.icon)}</span><b>${esc(g.label)}</b><span class="tk-count">${g.tasks.length}</span></div>
                <div class="tl-track" data-tl-track></div>
              </div>
              ${g.tasks.map(rowHtml).join('')}`).join('')}
            ${!count ? `<div class="tl-row tl-empty-row"><div class="tl-name"><span class="tl-meta">لا مهام بموعد بعد</span></div>
              <div class="tl-track" data-tl-track><span class="tl-drop-hint">${undated.length ? 'اسحب مهمة من «بلا موعد» إلى يومها هنا' : 'التقط مهمة بموعد لتظهر هنا'}</span></div></div>` : ''}
          </div>
        </div>
      </div>
      ${undated.length ? `
      <aside class="tl-tray" id="tl-tray" aria-label="مهام بلا موعد">
        <h4>بلا موعد<span class="tk-count">${undated.length}</span></h4>
        <p>اسحب مهمة إلى يومها على الخط، أو اختر لها موعداً.</p>
        <ul>${undated.map(t => `
          <li class="tl-chip" data-tl-chip="${attr(t.id)}">
            <span class="tl-grip" aria-hidden="true">⠿</span>
            <span class="tl-chip-t">${P && Number(t.priority) === 3 ? '<b class="tl-urg">▲</b>' : ''}${esc(t.title)}</span>
            <label class="tl-chip-due" title="اختر موعداً">📅<input type="date" data-tl-due="${attr(t.id)}" aria-label="موعد: ${attr(t.title)}"></label>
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
  else centerToday(false);
  wrap.addEventListener('scroll', () => { tl.scroll = { zoom, from, left: wrap.scrollLeft }; }, { passive: true });

  host.querySelectorAll('[data-tl-zoom]').forEach(b => b.addEventListener('click', () => {
    tl.zoom = b.dataset.tlZoom; tl.scroll = null;
    try { localStorage.setItem(ZKEY, tl.zoom); } catch { /* محجوب: يبقى للجلسة */ }
    refresh();
  }));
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
  const restore = (id) => { const t = byId.get(id); if (t) place(id, spanOf(t)); tip.hidden = true; };

  const commit = async (id, next) => {
    const t = byId.get(id);
    if (!t) return;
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
    onPreview: (id, mode, d) => { const t = byId.get(id); if (t) place(id, applyDrag(spanOf(t), mode, d)); },
    onCancel: restore,
    onCommit: (id, mode, d) => { tl.focusId = id; commit(id, applyDrag(spanOf(byId.get(id)), mode, d)); },
    onClick: (id, el) => openCard(store, byId.get(id), el, { hasStart, refresh, commit, complete }),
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
    if (bar && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openCard(store, byId.get(bar.dataset.tlBar), bar, { hasStart, refresh, commit, complete }); }
  });
  wrap.addEventListener('focusout', () => { if (!tl.keyPending) tip.hidden = true; });

  /* إنجاز من الخط، وموعد من الدُرج */
  host.querySelectorAll('[data-tl-done]').forEach(c => c.addEventListener('change', async () => {
    try { await complete(c.dataset.tlDone); refresh(); }
    catch (err) { toastFail('تحديث المهمة', err); refresh(); }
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

/* ─── بطاقة المهمة: نقرة على الشريط ─── */
function openCard(store, t, anchor, { hasStart, refresh, commit, complete }) {
  if (!t) return;
  document.getElementById('tl-card')?.remove();
  const s = spanOf(t);
  const P = store.taskPriorityEnabled;
  const el = document.createElement('div');
  el.id = 'tl-card';
  el.className = 'tl-card';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', t.title);
  el.innerHTML = `
    <header><b>${esc(t.title)}</b><button class="btn-icon sm" data-close aria-label="إغلاق">✕</button></header>
    <p class="tl-card-path">${shortPath(store, t) || '☐ صندوق الالتقاط'}${t.assignee ? ` · ← ${esc(t.assignee)}` : ''}</p>
    <div class="tl-card-dates">
      ${hasStart ? `<label>البداية<input type="date" data-k="start" value="${attr(s.start)}"></label>` : ''}
      <label>الموعد<input type="date" data-k="end" value="${attr(s.end)}"></label>
    </div>
    <p class="tl-card-meta">${s.days > 1 ? nights(s.days) : 'يوم واحد'}${P ? ` · ${PRIORITY[Number(t.priority) || 2]}` : ''}${t.recur ? ` · ↻ ${RECUR[t.recur]}` : ''}</p>
    <footer>
      <button class="btn sm primary" data-done>✓ تمّت</button>
      <a class="btn sm" href="#tasks?node=${attr(encodeURIComponent(taskKey(t) || ''))}" ${taskKey(t) ? '' : 'hidden'}>مهام الجهة</a>
    </footer>`;
  document.body.appendChild(el);
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.top = `${Math.min(r.bottom + 8, innerHeight - h - 8)}px`;
  el.style.left = `${Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8)}px`;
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
  el.querySelector('[data-done]').addEventListener('click', async () => {
    close();
    try { await complete(t.id); refresh(); }
    catch (err) { toastFail('تحديث المهمة', err); }
  });
  el.querySelector('input')?.focus();
}
