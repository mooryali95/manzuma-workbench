/**
 * components/plan-editor.js (v6.41)
 * تعديل خطة المخطِّط من اللوحة: يُحفظ في المخطِّط نفسه عبر دالة plan-edit.
 *
 * المحرر لا يرسل الخطة كاملة بل العمليات (plan-ops.js)، وكل تغيير حقل يحمل
 * القيمة التي رآها المستخدم. فإن غيّر أحد الحقل نفسه في المخطِّط بيننا،
 * يُعرض التعارض هنا ليختار المستخدم، ولا يُمحى عمل أحد.
 * المعاينة تُحسب محلياً بمحرك المخطِّط نفسه، فالتواريخ تتحرك قبل الحفظ.
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { escapeText } from '../utils.js';
import { riyadhToday } from '../dates.js';
import { applyOps, viewOf, sameValue, FIELD_AR } from '../plan-ops.js';
import { Engine } from '../planner-engine/scheduler.js';
import { toastSuccess, toastError, toastInfo } from './toast.js';
import { confirm as confirmDialog } from './modal.js';
import { errorAr } from '../error-ar.js';
import { guardEdit } from './edit-guard.js';
import { plannerWrite, writeAllowed } from '../write-gate.js';

const DEP_RE = /^(\d+)\s*(FS|SS|FF|SF)?\s*(?:([+-])\s*(\d+))?$/i;

export async function openPlanEditor(store, item, onSaved) {
  const planId = item.planner_project_id;
  if (!planId || !store.adapter.loadPlanForEdit) return;
  const m = shell(item);
  const body = m.querySelector('.pe-body');
  body.innerHTML = '<div class="pp-loading"><span class="ps-live" aria-hidden="true"></span> جارٍ فتح الخطة من المخطِّط…</div>';

  const res = await store.adapter.loadPlanForEdit(planId).catch(e => ({ ok: false, error: errorAr(e) }));
  if (!res?.ok) { body.innerHTML = `<div class="it-empty">تعذّر فتح الخطة: ${escapeText(errorAr(res?.error || ''))}</div>`; return; }

  const st = {
    meta: res.plan,                 /* { name, updated, projectStart, calendar, uid } */
    base: res.tasks,                /* الخطة كما في المخطِّط الآن */
    ops: [], history: [], sel: null,
    canEdit: !!res.canEdit, note: res.note || '',
    conflicts: [], errors: [], saving: false,
  };
  const extra = new Map();         /* التعليقات وآخر تعديل: من المخطِّط، لا تُحسب محلياً */
  const keepExtra = (tasks) => { extra.clear(); tasks.forEach(t => extra.set(t.id, { comments: t.comments, last: t.last })); };
  keepExtra(st.base);

  const baseOf = (id) => st.base.find(t => t.id === id);
  const docOf = () => ({
    projectStart: st.meta.projectStart, calendar: st.meta.calendar, uid: st.meta.uid,
    tasks: st.base.map(t => ({
      id: t.id, name: t.name, level: t.level, duration: t.duration, percent: t.percent, milestone: t.milestone,
      manualStart: t.manualStart, actualStart: t.actualStart, actualFinish: t.actualFinish, notes: t.notes,
      deps: t.deps.map(d => ({ ...d })),
      ...(t.linked ? { link: { planId: 'linked' } } : {}), ...(t.locked ? { lock: { date: 'locked' } } : {}),
    })),
  });
  let preview = { tasks: st.base, errors: [], conflicts: [] };
  const recompute = () => {
    if (!st.ops.length) { preview = { tasks: st.base, errors: [], conflicts: [] }; return; }
    const r = applyOps(docOf(), st.ops, { by: 'أنت' });
    if (r.conflicts.length && !r.errors.length) {
      /* معاينة بما لا تعارض فيه، حتى يحسم المستخدم المتعارض */
      const hot = new Set(r.conflicts.map(c => `${c.id}|${c.field}`));
      const q = applyOps(docOf(), st.ops.filter(o => !(o.op === 'set' && hot.has(`${o.id}|${o.field}`))), { by: 'أنت' });
      preview = { tasks: q.errors.length ? st.base : viewOf(q.doc), errors: [], conflicts: r.conflicts, refs: q.refs || {} };
      return;
    }
    preview = { tasks: r.errors.length ? preview.tasks : viewOf(r.doc), errors: r.errors, conflicts: r.conflicts, refs: r.refs || {} };
  };

  let seq = 0;
  const snap = () => st.history.push(JSON.stringify(st.ops));
  const push = (op) => { snap(); st.ops.push(op); after(); };
  /* تغيير حقل يُدمج مع تغيير سابق للحقل نفسه، ويحمل القيمة كما كانت في المخطِّط */
  const applySet = (id, field, value) => {
    const b = baseOf(id);
    const i = st.ops.findIndex(o => o.op === 'set' && o.id === id && o.field === field);
    if (i >= 0) {
      st.ops[i] = { ...st.ops[i], value };
      if (b && 'from' in st.ops[i] && sameValue(field, st.ops[i].from, value)) st.ops.splice(i, 1);
      return true;
    }
    if (b && sameValue(field, b[field], value)) return false;
    st.ops.push(b ? { op: 'set', id, field, from: b[field] ?? null, value } : { op: 'set', id, field, value });
    return true;
  };
  const setField = (id, field, value) => { snap(); if (applySet(id, field, value)) after(); else { st.history.pop(); render(); } };
  const after = () => {
    recompute();
    if (preview.errors.length) {               /* عملية مرفوضة: تُلغى فوراً ويُقال السبب */
      toastError(preview.errors[0]);
      st.ops = JSON.parse(st.history.pop() || '[]');
      recompute();
    }
    render();
  };
  const viewRows = () => preview.tasks.map(t => {
    const ref = Object.entries(preview.refs || {}).find(([, v]) => v === t.id)?.[0];
    return { ...t, key: ref || t.id, isNew: !!ref };
  });

  /* ─── الرسم ─── */
  function render() {
    const ae = document.activeElement;
    const keep = ae && body.contains(ae) ? { k: ae.closest('tr[data-k]')?.dataset.k, f: ae.dataset.f, d: ae.dataset.d } : null;
    const rows = viewRows();
    const numOf = new Map(rows.map((t, i) => [t.id, i + 1]));
    const changed = new Set(st.ops.filter(o => o.op === 'set').map(o => `${o.id}|${o.field}`));
    const dirty = st.ops.length;
    const ro = !st.canEdit;
    const depTxt = (t) => t.deps.map(d => `${numOf.get(d.id) ?? '?'}${d.type !== 'FS' ? d.type : ''}${d.lag ? (d.lag > 0 ? '+' : '') + d.lag : ''}`).join('، ');
    const cell = (t, f) => changed.has(`${t.key}|${f}`) ? ' pe-chg' : '';
    /* الجانت: الزمن من اليمين إلى اليسار، والشريط يُسحب لتغيير البداية ويُمدّ من طرفه لتغيير المدة */
    const ds = rows.flatMap(t => [t.start, t.finish]).filter(Boolean).sort();
    const g0 = ds.length ? addDays(ds[0], -3) : null, g1 = ds.length ? addDays(ds[ds.length - 1], 7) : null;
    const span = g0 ? Math.max(14, dayDiff(g0, g1)) : 1;
    st.g = { g0, span };
    const pos = (d) => (dayDiff(g0, d) / span * 100);
    const today = riyadhToday();   /* v6.58 (D-03): يوم الرياض من dates.js */
    const gHead = () => g0 ? `<span class="pe-gh"><span>${g0.slice(5)}</span><span>${g1.slice(5)}</span></span>` : 'الجدول';
    const gBar = (t, lock) => {
      if (!g0 || !t.start) return '';
      const r = pos(t.start), w = Math.max(0.8, pos(addDays(t.finish || t.start, 1)) - r);
      const now = today >= g0 && today <= g1 ? `<span class="pe-today" style="right:${pos(today)}%"></span>` : '';
      if (t.milestone) return `<div class="pe-gt">${now}<span class="pe-gm${lock ? '' : ' drag'}" data-g="move" style="right:${r}%" title="${t.start}">◆</span></div>`;
      return `<div class="pe-gt">${now}<span class="pe-gb${t.isSummary ? ' sum' : ''}${t.critical ? ' crit' : ''}${lock || t.isSummary ? '' : ' drag'}" data-g="move" style="right:${r}%;width:${w}%" title="${t.start} ← ${t.finish}">
        <span class="pe-gf" style="width:${t.percent}%"></span>${lock || t.isSummary ? '' : '<span class="pe-gr" data-g="size" aria-hidden="true"></span>'}</span></div>`;
    };

    m.querySelector('.pe-state').innerHTML = ro
      ? `<span class="pe-ro">🔒 ${escapeText(st.note || 'قراءة فقط')}</span>`
      : (dirty ? `<b>${dirty}</b> تعديل لم يُحفظ` : 'كل التعديلات محفوظة في المخطِّط')
        + (st.remote ? ' · <span class="pe-remote">تغيّرت الخطة في المخطِّط الآن، وسيُدمج تعديلك معها عند الحفظ</span>' : '');
    const save = m.querySelector('[data-pe="save"]');
    save.disabled = ro || !dirty || st.saving || st.conflicts.some(c => !c.done);
    save.textContent = st.saving ? 'جارٍ الحفظ…' : `💾 حفظ في المخطِّط${dirty ? ` (${dirty})` : ''}`;
    m.querySelector('[data-pe="undo"]').disabled = ro || !st.history.length;
    m.querySelector('[data-pe="reset"]').disabled = ro || !dirty;
    m.querySelectorAll('.pe-tools [data-sel]').forEach(b => { b.disabled = ro || !st.sel || !rows.some(r => r.key === st.sel); });
    m.querySelectorAll('.pe-tools [data-pe^="add"]').forEach(b => { b.disabled = ro; });

    body.innerHTML = `
      ${st.conflicts.length ? conflictsHtml() : ''}
      <div class="pe-table-wrap"><table class="pe-table">
        <thead><tr>
          <th class="pe-n">#</th><th>المهمة</th><th class="pe-d">المدة</th><th class="pe-dt">البداية</th>
          <th class="pe-dt">النهاية</th><th class="pe-p">الإنجاز</th><th class="pe-deps">السوابق</th>
          <th class="pe-g">${gHead()}</th>
        </tr></thead>
        <tbody>${rows.map((t, i) => {
          const lock = ro || t.linked;
          const sum = t.isSummary;
          return `<tr data-k="${escapeText(t.key)}" class="${st.sel === t.key ? 'on' : ''} ${sum ? 'pe-sum' : ''} ${t.milestone ? 'pe-ms' : ''} ${t.critical ? 'pe-crit' : ''} ${t.isNew ? 'pe-new' : ''}">
            <td class="pe-n tnum">${i + 1}</td>
            <td class="pe-name${cell(t, 'name')}" style="padding-inline-start:${8 + t.level * 18}px">
              ${t.milestone ? '<span class="pe-dia" aria-hidden="true">◆</span>' : ''}
              <input data-f="name" value="${escapeText(t.name)}" ${lock ? 'disabled' : ''} aria-label="اسم المهمة ${i + 1}">
              ${t.linked ? '<span class="pe-tag" title="بند مربوط بخطة أخرى، يُعدَّل من خطته">🔗</span>' : ''}
              ${t.locked ? '<span class="pe-tag" title="معلَم مقفل على موعده في المخطِّط">🔒</span>' : ''}
              ${extra.get(t.id)?.comments ? `<span class="pe-tag" title="تعليقات">💬${extra.get(t.id).comments}</span>` : ''}
            </td>
            <td data-l="المدة" class="pe-d${cell(t, 'duration')}">${t.milestone || sum ? `<span class="tnum pe-calc">${sum ? '' : '0'}</span>` : `<input data-f="duration" type="number" min="0" max="3650" value="${t.duration}" ${lock || t.locked ? 'disabled' : ''} aria-label="المدة بالأيام">`}</td>
            <td data-l="البداية" class="pe-dt${cell(t, 'manualStart')}">${sum ? `<span class="tnum pe-calc">${t.start || ''}</span>` :
              `<input data-f="manualStart" type="date" value="${t.manualStart || t.start || ''}" class="${t.manualStart ? 'pe-man' : 'pe-auto'}" ${lock || t.locked ? 'disabled' : ''} aria-label="البداية" title="${t.manualStart ? 'بداية يدوية' : 'محسوبة من السوابق، غيّرها لتثبيتها'}">${t.manualStart && !lock ? '<button class="pe-x" data-act="clearStart" title="أعد البداية للحساب التلقائي" aria-label="أعد البداية للحساب التلقائي">↺</button>' : ''}`}</td>
            <td data-l="النهاية" class="pe-dt"><span class="tnum pe-calc">${t.finish || ''}</span></td>
            <td data-l="الإنجاز" class="pe-p${cell(t, 'percent')}">${sum ? `<span class="tnum pe-calc">${t.percent}%</span>` : `<input data-f="percent" type="number" min="0" max="100" step="5" value="${t.percent}" ${lock ? 'disabled' : ''} aria-label="نسبة الإنجاز">`}</td>
            <td data-l="السوابق" class="pe-deps${cell(t, 'deps')}">${sum ? '' : `<input data-f="deps" value="${escapeText(depTxt(t))}" placeholder="مثل 3، 5SS+2" ${lock || t.locked ? 'disabled' : ''} aria-label="السوابق بأرقام الأسطر">`}</td>
            <td class="pe-g">${gBar(t, lock || t.locked)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>
      ${detailHtml(rows)}`;
    wire(rows, numOf);
    if (keep?.k && keep.f) body.querySelector(`tr[data-k="${CSS.escape(keep.k)}"] [data-f="${keep.f}"]`)?.focus();
    else if (keep?.d) body.querySelector(`[data-d="${keep.d}"]`)?.focus();
  }

  /* اختيار سطر لا يعيد رسم الجدول (فلا يضيع المؤشر من الحقل) */
  function select(k) {
    if (st.sel === k) return;
    st.sel = k;
    body.querySelectorAll('tr[data-k]').forEach(tr => tr.classList.toggle('on', tr.dataset.k === k));
    const rows = viewRows();
    const old = body.querySelector('.pe-detail, .pe-hint');
    if (old) { old.insertAdjacentHTML('afterend', detailHtml(rows)); old.remove(); wireDetail(); }
    m.querySelectorAll('.pe-tools [data-sel]').forEach(b => { b.disabled = !st.canEdit || !rows.some(r => r.key === k); });
  }

  function detailHtml(rows) {
    const t = rows.find(r => r.key === st.sel);
    if (!t) return '<p class="pe-hint">اختر سطراً لتعديل ملاحظاته وتواريخه الفعلية أو للتعليق عليه. السوابق تُكتب بأرقام الأسطر: «3» أو «5SS+2».</p>';
    const ro = !st.canEdit || t.linked;
    const last = extra.get(t.id)?.last;
    return `<div class="pe-detail">
      <div class="pe-dh"><b>${escapeText(nm(t.name))}</b><button class="btn ghost sm pe-close" data-act="unsel" aria-label="إغلاق التفاصيل">✕</button>${last ? `<span class="pe-last">آخر تعديل: ${escapeText(last.by || '')} · ${escapeText(last.label || '')}</span>` : ''}</div>
      <div class="pe-grid">
        <label>البداية الفعلية<input data-d="actualStart" type="date" value="${t.actualStart || ''}" ${ro ? 'disabled' : ''}></label>
        <label>النهاية الفعلية<input data-d="actualFinish" type="date" value="${t.actualFinish || ''}" ${ro ? 'disabled' : ''}></label>
        <label class="pe-wide">ملاحظات<textarea data-d="notes" rows="2" ${ro ? 'disabled' : ''}>${escapeText(t.notes || '')}</textarea></label>
        <label class="pe-wide">تعليق جديد يظهر لفريق الخطة في المخطِّط
          <span class="pe-cm"><input data-d="comment" placeholder="اكتب تعليقاً" ${ro ? 'disabled' : ''}><button class="btn sm" data-act="comment" ${ro ? 'disabled' : ''}>أضف</button></span></label>
      </div>
      ${st.ops.filter(o => o.op === 'comment' && o.id === t.key).map(o => `<div class="pe-pending">💬 ${escapeText(o.text)} <small>(يُرسل عند الحفظ)</small></div>`).join('')}
    </div>`;
  }

  function conflictsHtml() {
    const fmt = (f, v) => f === 'deps' ? (v || []).length + ' سابقة' : f === 'milestone' ? (v ? 'معلَم' : 'مهمة') : (v == null || v === '' ? '—' : String(v));
    return `<div class="pe-conflicts" role="alert">
      <b>غيّر أحدهم هذه الحقول في المخطِّط بعد أن فتحتَ الخطة.</b> اختر لكل حقل، ثم احفظ. بقية تعديلاتك سليمة.
      ${st.conflicts.map((c, i) => `<div class="pe-cf ${c.done ? 'done' : ''}">
        <span>«${escapeText(c.task)}» · ${escapeText(c.label || FIELD_AR[c.field] || c.field)}</span>
        <button class="btn sm ${c.done === 'mine' ? 'primary' : ''}" data-cf="${i}" data-side="mine">قيمتي: ${escapeText(fmt(c.field, c.mine))}</button>
        <button class="btn sm ${c.done === 'theirs' ? 'primary' : ''}" data-cf="${i}" data-side="theirs">في المخطِّط: ${escapeText(fmt(c.field, c.theirs))}</button>
      </div>`).join('')}
    </div>`;
  }

  function wire(rows, numOf) {
    const idOfNum = (n) => rows[n - 1]?.key;
    body.querySelectorAll('tr[data-k]').forEach(tr => {
      const k = tr.dataset.k;
      tr.addEventListener('focusin', () => select(k));
      tr.addEventListener('click', () => select(k));
      tr.querySelectorAll('input[data-f]').forEach(inp => inp.addEventListener('change', () => {
        const f = inp.dataset.f;
        if (f === 'deps') {
          const out = [];
          for (const raw of inp.value.split(/[,،;\s]+(?=\d)/).map(s => s.trim()).filter(Boolean)) {
            const mm = DEP_RE.exec(raw.replace(/\s+/g, ''));
            const id = mm && idOfNum(Number(mm[1]));
            if (!id) { toastError(`سابقة غير مفهومة: «${raw}». اكتب رقم السطر، مثل 3 أو 5SS+2`); render(); return; }
            out.push({ id, type: (mm[2] || 'FS').toUpperCase(), lag: mm[4] ? Number(mm[3] + mm[4]) : 0 });
          }
          setField(k, 'deps', out);
        } else if (f === 'manualStart') setField(k, 'manualStart', inp.value || null);
        else if (f === 'duration' || f === 'percent') setField(k, f, Number(inp.value));
        else setField(k, f, inp.value);
      }));
      tr.querySelector('[data-act="clearStart"]')?.addEventListener('click', () => setField(k, 'manualStart', null));
      tr.querySelector('.pe-gb.drag, .pe-gm.drag')?.addEventListener('pointerdown', (e) => dragBar(e, rows.find(r => r.key === k)));
    });
    wireDetail();
    body.querySelectorAll('[data-cf]').forEach(b => b.addEventListener('click', () => {
      const c = st.conflicts[Number(b.dataset.cf)];
      c.done = b.dataset.side;
      const i = st.ops.findIndex(o => o.op === 'set' && o.id === c.id && o.field === c.field);
      if (i >= 0) {
        if (c.done === 'mine') st.ops[i] = { ...st.ops[i], from: c.theirs };
        else st.ops.splice(i, 1);
      }
      recompute(); render();
    }));
  }

  /* سحب الشريط: يوم لكل خطوة، ويُحفظ عند الإفلات بقيمة واحدة */
  function dragBar(e, t) {
    if (!t || !st.g?.g0 || e.button > 0) return;
    e.preventDefault(); e.stopPropagation();
    select(t.key);
    const bar = e.currentTarget, track = bar.parentElement;
    const mode = e.target.dataset.g === 'size' ? 'size' : 'move';
    const pxDay = track.getBoundingClientRect().width / st.g.span;
    const x0 = e.clientX, w0 = bar.getBoundingClientRect().width;
    let days = 0;
    const tip = document.createElement('span'); tip.className = 'pe-tip'; bar.appendChild(tip);
    bar.setPointerCapture(e.pointerId); bar.classList.add('dragging');
    const onMove = (ev) => {
      days = Math.round((x0 - ev.clientX) / pxDay);          /* لليسار = أبعد زمناً */
      if (mode === 'move') { bar.style.transform = bar.classList.contains('pe-gm') ? `translateX(calc(50% + ${-days * pxDay}px))` : `translateX(${-days * pxDay}px)`; tip.textContent = addDays(t.start, days); }
      else { bar.style.width = `${Math.max(pxDay, w0 + days * pxDay)}px`; tip.textContent = addDays(t.finish, days); }
    };
    const onUp = () => {
      bar.removeEventListener('pointermove', onMove); bar.removeEventListener('pointerup', onUp); bar.removeEventListener('pointercancel', onUp);
      if (!days) { render(); return; }
      if (mode === 'move') setField(t.key, 'manualStart', addDays(t.start, days));
      else {
        const cal = st.meta.calendar || { weekendDays: [5, 6], holidays: [] };
        Engine.configureCalendar(cal);
        const fin = addDays(t.finish, days);
        const wd = fin < t.start ? 1 : Engine.workingDaysBetween(new Date(t.start + 'T00:00:00'), new Date(fin + 'T00:00:00'));
        setField(t.key, 'duration', Math.max(1, wd));
      }
    };
    bar.addEventListener('pointermove', onMove); bar.addEventListener('pointerup', onUp); bar.addEventListener('pointercancel', onUp);
  }

  function wireDetail() {
    body.querySelector('[data-act="unsel"]')?.addEventListener('click', () => select(null));
    body.querySelectorAll('[data-d]').forEach(inp => {
      if (inp.dataset.d === 'comment') {
        const send = () => { const v = inp.value.trim(); if (v) push({ op: 'comment', id: st.sel, text: v }); };
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
        body.querySelector('[data-act="comment"]')?.addEventListener('click', send);
        return;
      }
      inp.addEventListener('change', () => setField(st.sel, inp.dataset.d, inp.value || (inp.dataset.d === 'notes' ? '' : null)));
    });
  }

  /* ─── شريط الأدوات ─── */
  const selRow = () => viewRows().find(r => r.key === st.sel);
  const blockOf = (rows, i) => { let j = i + 1; while (j < rows.length && rows[j].level > rows[i].level) j++; return j; };
  const tools = {
    add: (kind) => {
      const t = selRow();
      const ref = `new-${++seq}`;
      push({ op: 'add', ref, after: t ? t.key : null, child: kind === 'child', milestone: kind === 'ms',
        name: kind === 'ms' ? 'معلَم جديد' : 'مهمة جديدة', duration: kind === 'ms' ? 0 : 1 });
      st.sel = ref; render();
      body.querySelector(`tr[data-k="${ref}"] [data-f="name"]`)?.select();
    },
    level: (d) => {
      const rows = viewRows(); const i = rows.findIndex(r => r.key === st.sel); if (i < 0) return;
      if (d > 0 && (i === 0 || rows[i].level > rows[i - 1].level)) return toastInfo('لا يوجد بند فوقه ليصير تحته');
      if (d < 0 && rows[i].level === 0) return;
      const end = blockOf(rows, i);
      snap();
      for (let j = i; j < end; j++) applySet(rows[j].key, 'level', rows[j].level + d);
      after();
    },
    move: (d) => {
      const rows = viewRows(); const i = rows.findIndex(r => r.key === st.sel); if (i < 0) return;
      const lv = rows[i].level, end = blockOf(rows, i);
      if (d < 0) {
        /* قبل الأخ السابق: بعد أخيه السابق هو، أو أولَ ابن لأبيه، أو أول الخطة */
        const prevSib = (from) => { let p = from - 1; while (p >= 0 && rows[p].level > lv) p--; return p >= 0 && rows[p].level === lv ? p : -1; };
        const p = prevSib(i); if (p < 0) return;
        const q = prevSib(p);
        if (q >= 0) push({ op: 'move', id: st.sel, after: rows[q].key, level: lv });
        else if (p > 0) push({ op: 'move', id: st.sel, after: rows[p - 1].key, child: true, level: lv });
        else push({ op: 'move', id: st.sel, after: null, level: lv });
      } else {
        if (end >= rows.length || rows[end].level !== lv) return;
        push({ op: 'move', id: st.sel, after: rows[end].key, level: lv });
      }
    },
    remove: () => {
      const t = selRow(); if (!t) return;
      const rows = viewRows(); const i = rows.findIndex(r => r.key === st.sel);
      const n = blockOf(rows, i) - i;
      const id = st.sel;
      /* v6.73 (WP5): نافذة داخلية بدل confirm() الأصلية؛ زر الخطر بلون danger والتركيز يعود لزر «حذف» */
      confirmDialog({ title: 'حذف من المخطِّط', danger: true, confirmLabel: 'حذف',
        message: n > 1 ? `حذف «${t.name}» و${n - 1} بنود تحته من المخطِّط؟` : `حذف «${t.name}» من المخطِّط؟`,
        onConfirm: () => { if (st.sel !== id) return; push({ op: 'remove', id }); st.sel = null; render(); } });
    },
  };
  m.querySelector('[data-pe="add"]').onclick = () => tools.add('task');
  m.querySelector('[data-pe="addChild"]').onclick = () => tools.add('child');
  m.querySelector('[data-pe="addMs"]').onclick = () => tools.add('ms');
  m.querySelector('[data-pe="in"]').onclick = () => tools.level(1);
  m.querySelector('[data-pe="out"]').onclick = () => tools.level(-1);
  m.querySelector('[data-pe="up"]').onclick = () => tools.move(-1);
  m.querySelector('[data-pe="down"]').onclick = () => tools.move(1);
  m.querySelector('[data-pe="del"]').onclick = () => tools.remove();
  m.querySelector('[data-pe="undo"]').onclick = () => { st.ops = JSON.parse(st.history.pop() || '[]'); recompute(); render(); };
  m.querySelector('[data-pe="reset"]').onclick = () => confirmDialog({ title: 'تجاهل التعديلات', danger: true, confirmLabel: 'تجاهل',
    message: 'تجاهل كل التعديلات غير المحفوظة؟',
    onConfirm: () => { st.ops = []; st.history = []; st.conflicts = []; recompute(); render(); } });
  m._dirty = () => st.ops.length > 0;
  guardEdit(m, { close: () => closeEditor(true), dirty: m._dirty });
  /* تغيّرت الخطة في المخطِّط والمحرر مفتوح: يُقال، والحفظ يدمج ما لا تعارض فيه */
  const onRemote = (e) => {
    if (!m.isConnected) return window.removeEventListener('plan:changed', onRemote);
    if (String(e.detail?.planId) !== String(planId) || st.saving) return;
    st.remote = true; render();
  };
  window.addEventListener('plan:changed', onRemote);

  m.querySelector('[data-pe="save"]').onclick = async () => {
    if (!writeAllowed()) return;   /* «القيادة»: التعديلات باقية هنا ولا يُكتب شيء في المخطِّط */
    st.saving = true; render();
    const r = await plannerWrite(() => store.adapter.savePlanOps(planId, st.meta.updated, st.ops)).catch(e => ({ ok: false, error: errorAr(e) }));
    st.saving = false;
    if (r?.ok) {
      st.base = r.tasks; st.meta.updated = r.updated; st.meta.uid = r.uid ?? st.meta.uid; keepExtra(r.tasks);
      if (st.sel && r.refs?.[st.sel]) st.sel = r.refs[st.sel];
      st.ops = []; st.history = []; st.conflicts = []; st.remote = false; recompute(); render();
      toastSuccess(`حُفظ في المخطِّط${r.merged ? '، ودُمج مع تعديلات أحدث فيه' : ''}`);
      onSaved?.();
      return;
    }
    if (r?.conflicts?.length) {
      st.base = r.tasks; st.meta.updated = r.updated; st.meta.uid = r.uid ?? st.meta.uid; keepExtra(r.tasks);
      st.conflicts = r.conflicts.map(c => ({ ...c }));
      recompute(); render();
      toastInfo('تغيّرت حقول في المخطِّط أثناء تعديلك. اختر قيمتها ثم احفظ');
      return;
    }
    render();
    toastError(errorAr(r?.errors?.[0] || r?.error || '', 'تعذّر الحفظ'));
  };

  recompute(); render();
}

const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

function shell(item) {
  closeEditor(true);
  const bd = document.createElement('div');
  bd.className = 'backdrop'; bd.id = 'pe-backdrop'; bd.dataset.open = 'true';
  const m = document.createElement('div');
  m.className = 'modal pe-modal'; m.id = 'pe-modal'; m.dataset.open = 'true';
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'pe-t');
  m.innerHTML = `
    <div class="pp-head pe-head">
      <div><h3 id="pe-t">✏️ تعديل الخطة</h3><p class="pp-for">«${escapeText(nm(item.name))}»</p>
        <p class="pp-sub">يُحفظ في المخطِّط مباشرة، ويظهر لفريق الخطة في «ما الذي تغيّر» باسمك</p></div>
      <button class="btn ghost" type="button" data-pe="x" aria-label="إغلاق">✕</button>
    </div>
    <div class="pe-tools" role="toolbar" aria-label="أدوات الخطة">
      <button class="btn sm" data-pe="add">＋ مهمة</button>
      <button class="btn sm" data-pe="addChild" data-sel>＋ مهمة فرعية</button>
      <button class="btn sm" data-pe="addMs">◆ معلَم</button>
      <span class="pe-sep"></span>
      <button class="btn sm" data-pe="out" data-sel title="مستوى أعلى" aria-label="مستوى أعلى">→</button>
      <button class="btn sm" data-pe="in" data-sel title="مستوى أدنى (تحت البند السابق)" aria-label="مستوى أدنى">←</button>
      <button class="btn sm" data-pe="up" data-sel title="نقل لأعلى" aria-label="نقل لأعلى">↑</button>
      <button class="btn sm" data-pe="down" data-sel title="نقل لأسفل" aria-label="نقل لأسفل">↓</button>
      <button class="btn sm danger" data-pe="del" data-sel>🗑 حذف</button>
      <span class="pe-sep"></span>
      <button class="btn sm ghost" data-pe="undo">↶ تراجع</button>
    </div>
    <div class="pe-body"></div>
    <div class="pp-foot pe-foot">
      <span class="pe-state" role="status"></span>
      <span class="pp-spacer"></span>
      <button class="btn ghost" data-pe="reset">تجاهل التعديلات</button>
      <button class="btn" data-pe="x">إغلاق</button>
      <button class="btn primary" data-pe="save" disabled>💾 حفظ في المخطِّط</button>
    </div>`;
  document.body.append(bd, m);
  bd.addEventListener('click', () => closeEditor());
  m.querySelectorAll('[data-pe="x"]').forEach(b => b.addEventListener('click', () => closeEditor()));
  document.addEventListener('keydown', escClose);
  guardEdit(m, { close: () => closeEditor(true) });
  return m;
}
/* نافذة تأكيد مشتركة مفتوحة فوق المحرر: Esc لها لا للمحرر */
const sharedOpen = () => !!document.querySelector('.modal[data-open="true"]:not(.pe-modal)');
function escClose(e) { if (e.key === 'Escape' && !sharedOpen()) closeEditor(); }
function closeEditor(force = false) {
  const m = document.getElementById('pe-modal');
  if (m && !force && m._dirty?.()) {
    if (sharedOpen()) return;
    return confirmDialog({ title: 'إغلاق المحرر', danger: true, confirmLabel: 'أغلق دون حفظ', cancelLabel: 'متابعة التعديل',
      message: 'لديك تعديلات لم تُحفظ في المخطِّط. أتغلق دون حفظ؟', onConfirm: () => closeEditor(true) });
  }
  m?.remove();
  document.getElementById('pe-backdrop')?.remove();
  document.removeEventListener('keydown', escClose);
}
