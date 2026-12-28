/**
 * components/decisions-ui.js (v6.7)
 * قطع واجهة سجل القرارات المشتركة بين بطاقة المدار وصفحة المشروع ووضع الاجتماع:
 *   - نموذج اتخاذ القرار (القرار + تكليف اختياري: ماذا، من، متى)
 *   - سجل قرارات المبادرة مع حالة كل تكليف
 *   - صف تكليف في قوائم المتابعة
 * الحساب في decisions-model.js؛ هنا الرسم والربط فقط.
 */

import { actionState, dueAr, validateDecision, decisionStatus } from '../decisions-model.js';
import { escapeText, escapeAttr } from '../utils.js';
import { toastSuccess, toastError } from './toast.js';
import { offlineError } from '../outbox-model.js';
import { reasonDialog } from './modal.js';
import { bulkBarHtml, bindBulkBar, runBulk } from './bulk-bar.js';
import { undoable } from '../one-op.js';

const STATE_LABEL = { done: 'أُنجز', overdue: 'متأخر', soon: 'قريب', open: 'مفتوح' };
const day = (iso) => String(iso || '').slice(0, 10);

/* أسماء الأفراد لاقتراح المسؤول (قائمة واحدة في الصفحة).
   v6.62 (G-06): ومعها المستخدمون المعروفون (للمالك عبر listUsers)؛ اختيار مستخدم
   يحفظ معرّفه في action_owner_id، والكتابة الحرة تبقى نصاً للعرض فقط. */
const knownUsers = new Map();   /* label → uuid */
let usersLoaded = false;
function userLabel(u) { return String(u?.full_name || u?.name || u?.email || '').trim(); }
export function ensureOwnersList(store) {   /* v6.74: يستعمله المسؤول في المهام أيضاً */
  let dl = document.getElementById('dc-owners');
  if (!dl) {
    dl = document.createElement('datalist');
    dl.id = 'dc-owners';
    document.body.appendChild(dl);
  }
  const paint = () => {
    const names = [...new Set([
      ...knownUsers.keys(),
      ...(store.full?.individuals || []).map(p => p.name_ar || p.name).filter(Boolean)
    ])];
    dl.innerHTML = names.map(n => `<option value="${escapeAttr(n)}">`).join('');
  };
  paint();
  /* v6.62 (G-06): المالك عبر listUsers، وبقية الكتّاب عبر wb_assignable_users (معرّف وبريد فقط) */
  const loader = store.auth?.isOwner && typeof store.adapter?.listUsers === 'function'
    ? () => store.adapter.listUsers()
    /* v6.74: ومديرو المشاريع أيضاً، عبر مصدر واحد store.assignableUsers (wb_assignable_users) */
    : (typeof store.assignableUsers === 'function' && (!store.auth || store.auth.canWrite || (store.itemMembers || []).some(r => r.role === 'pm' && r.user_id === String(store.myUserId))))
      ? () => store.assignableUsers()
      : null;
  if (!usersLoaded && loader) {
    usersLoaded = true;
    loader().then(list => {
      (list || []).forEach(u => { const l = userLabel(u); if (l && (u.id || u.user_id)) knownUsers.set(l, String(u.id || u.user_id)); });
      paint();
    }).catch(() => { usersLoaded = false; });
  }
}
/* معرّف المستخدم إن طابق الاسم المكتوب مستخدماً معروفاً، وإلا null */
export function ownerIdFor(name) { return knownUsers.get(String(name || '').trim()) || null; }

export function decideFormHtml(question, { cancelLabel = 'إلغاء' } = {}) {
  return `
    <form class="dc-form" data-decide novalidate>
      ${question ? `<p class="dc-q"><span>السؤال</span>${escapeText(question)}</p>` : ''}
      <label class="wide">القرار<textarea name="outcome" rows="2" maxlength="500" required placeholder="ما انتهى إليه المجلس"></textarea></label>
      <label class="wide">التكليف (اختياري)<input name="action" maxlength="280" placeholder="الخطوة التي تترتب على القرار"></label>
      <label>المسؤول<input name="owner" maxlength="80" list="dc-owners" placeholder="الاسم"></label>
      <label>الموعد<input name="due" type="date"></label>
      <p class="dc-err" role="alert" hidden></p>
      <div class="dc-form-actions">
        <button class="btn primary sm" type="submit">✓ اعتماد القرار</button>
        <button class="btn sm" type="button" data-cancel>${escapeText(cancelLabel)}</button>
      </div>
    </form>`;
}

/* يربط نموذج القرار؛ onDone(row) بعد الحفظ، onCancel عند الإلغاء */
export function bindDecideForm(form, store, it, { onDone, onCancel, autofocus = true } = {}) {
  if (!form) return;
  ensureOwnersList(store);
  const err = form.querySelector('.dc-err');
  if (autofocus) form.querySelector('[name="outcome"]')?.focus();
  form.querySelector('[data-cancel]')?.addEventListener('click', () => onCancel?.());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const input = {
      outcome: String(f.get('outcome') || '').trim(),
      action: String(f.get('action') || '').trim(),
      owner: String(f.get('owner') || '').trim(),
      due: String(f.get('due') || '')
    };
    const bad = validateDecision(input);
    if (bad) { err.textContent = bad; err.hidden = false; return; }
    err.hidden = true;
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true; btn.textContent = 'جارٍ الحفظ…';
    try {
      const ownerId = ownerIdFor(input.owner);
      if (ownerId) input.owner_id = ownerId;
      const row = await store.recordDecision(it.tb, { id: it.raw?.id ?? it.id, name: it.name }, input);
      toastSuccess(row.action ? 'سُجّل القرار وأُضيف التكليف للمتابعة' : 'سُجّل القرار');
      onDone?.(row);
    } catch (e2) {
      btn.disabled = false; btn.textContent = '✓ اعتماد القرار';
      const m = e2.message || '';
      toastError(/تعذّر تحديد مجلس/.test(m)
        ? 'اربط المبادرة بمحفظة أو مفهوم قبل تسجيل القرار'      /* v6.62 (G-07) */
        : /wb_record_decision|wb_decisions|function/.test(m)
          ? 'طبّق ترحيل سجل القرارات أولاً' : 'فشل: ' + m);
    }
  });
}

export function statePill(d, now = Date.now()) {
  const st = actionState(d, now);
  if (st === 'none') return '';
  const txt = st === 'done' ? STATE_LABEL.done : dueAr(d, now);
  return `<span class="dc-pill ${st}">${escapeText(txt)}</span>`;
}

/* سجل قرارات مبادرة واحدة.
   v6.62: المُبطَل يُشطب مع سببه، والمصحَّح يُوسم بقرار التصحيح (الأصل لا يتغيّر). */
export function historyHtml(list, canWrite, limit = 6) {
  if (!list.length) return '<p class="ob-none">لا قرارات مسجّلة بعد.</p>';
  const shown = list.slice(0, limit);
  return `<ol class="dc-hist">${shown.map(d => {
    const st = decisionStatus(d, list);
    const off = st.state !== 'current';
    return `
    <li data-dc-state="${st.state}"${off ? ' style="opacity:.7"' : ''}>
      <div class="dc-hist-top"><b${st.state === 'voided' ? ' style="text-decoration:line-through"' : ''}>${escapeText(d.outcome)}</b><span class="tnum">${escapeText(day(d.decided_at))}</span></div>
      ${d.supersedes_id ? '<p class="dc-hist-q">تصحيح لقرار سابق</p>' : ''}
      ${d.question ? `<p class="dc-hist-q">${escapeText(d.question)}</p>` : ''}
      ${off ? `<p class="dc-hist-q" style="color:var(--ink-3)">${escapeText(st.label)}</p>` : ''}
      ${d.action && st.state !== 'voided' ? actionLine(d, canWrite) : ''}
      ${canWrite && st.state !== 'voided' ? `<button class="btn sm" type="button" data-void="${escapeAttr(d.id)}" data-needs-online="void" hidden>إبطال</button>` : ''}
    </li>`; }).join('')}</ol>
    ${list.length > limit ? `<p class="ob-none">و${list.length - limit} قرارات أقدم.</p>` : ''}`;
}

/* v6.62 (NG-02): إبطال القرار (للمالك وحده؛ القاعدة تفرض ذلك عبر wb_void_decision) */
export async function voidDecision(store, id, reason) {
  /* «الكتابة دون اتصال»: الإبطال لا يُطابَر (R13) — يُرفض قبل أي كتابة، ولو غاب assertOnline */
  const a = store.adapter;
  if (store.online === false || a?.offline || a?.remote?.offline) throw offlineError('void');
  store.assertOnline?.('void');
  store.markLocalWrite?.();   /* P1b: تمرّ ببوابة «القيادة» كغيرها (الإبطال ليس اعتماد قرار) */
  const rpc = a?.client?.rpc?.bind(a.client);
  let row;
  if (rpc) {
    const { data, error } = await rpc('wb_void_decision', { p_id: String(id), p_reason: reason });
    if (error) throw error;
    row = Array.isArray(data) ? data[0] : data;
  } else {
    row = { voided_at: new Date().toISOString(), void_reason: reason };
    /* الوضع المحلي وحده: كتابة مباشرة على المحوّل الحقيقي، لا عبر طابور الكتابة دون اتصال */
    const direct = a?.remote || a;
    await direct?.update?.('decisions', id, row);
  }
  const d = (store.full?.decisions || []).find(x => String(x.id) === String(id));
  if (d) Object.assign(d, row || {});
  store.emit?.();
  return row;
}

function bindVoidButtons(root, store, onChange) {
  if (!store.auth?.isOwner && store.auth) return;
  root.querySelectorAll('button[data-void]').forEach(b => {
    b.hidden = false;
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      b.focus(); /* يعود التركيز إلى زر الإبطال عند الإغلاق */
      reasonDialog({
        title: 'إبطال القرار',
        message: 'يبقى القرار في السجل مشطوباً مع سبب الإبطال، ولا يُحذف. لا يُتراجع عن الإبطال من هنا.',
        label: 'سبب الإبطال',
        placeholder: 'مثلاً: صدر قرار لاحق يلغيه',
        confirmLabel: 'إبطال القرار',
        danger: true,
        onConfirm: async (reason) => {
          b.disabled = true;
          try {
            await voidDecision(store, b.getAttribute('data-void'), reason);
            toastSuccess('أُبطل القرار');
            b.disabled = false;
            onChange?.();
          } catch (err) {
            b.disabled = false;
            toastError('فشل: ' + err.message);
            return false;
          }
        }
      });
    });
  });
}

function actionLine(d, canWrite) {
  const done = !!d.action_done_at;
  return `<label class="dc-act${done ? ' done' : ''}">
    ${canWrite ? `<input type="checkbox" data-done="${escapeAttr(d.id)}"${done ? ' checked' : ''} aria-label="أُنجز التكليف">` : '<span class="dc-act-dot"></span>'}
    <span class="dc-act-txt">${escapeText(d.action)}${d.action_owner ? ` <em>· ${escapeText(d.action_owner)}</em>` : ''}</span>
    ${statePill(d)}
  </label>`;
}

/* صف تكليف في قوائم المتابعة (المدار، الاجتماع، صفحة المجالس) */
export function actionRowHtml(a, itemName, where = '', canWrite = false) {
  return `<div class="dc-row ${a.state}">
    ${canWrite ? `<input type="checkbox" data-done="${escapeAttr(a.id)}" aria-label="أُنجز: ${escapeAttr(a.action)}">` : ''}
    <button class="dc-row-main" data-item="${escapeAttr(a.item_id)}">
      <span class="dc-row-act">${escapeText(a.action)}</span>
      <span class="dc-row-meta">${escapeText(itemName || '')}${where ? ` · ${escapeText(where)}` : ''}${a.action_owner ? ` · ${escapeText(a.action_owner)}` : ''}</span>
    </button>
    ${statePill(a)}
  </div>`;
}

/* يربط مربعات «أُنجز» داخل جذر معيّن (v6.62: وأزرار الإبطال للمالك) */
export function bindDoneToggles(root, store, onChange, attrName = 'data-done', { bulk = false } = {}) {
  bindVoidButtons(root, store, onChange);
  const mode = { on: false };
  if (bulk) bindActionsBulk(root, store, onChange, attrName, mode);
  root.querySelectorAll(`input[${attrName}]`).forEach(cb => cb.addEventListener('change', async (e) => {
    e.stopPropagation();
    if (mode.on) return;   /* وضع التحديد المتعدد: المربع للتحديد لا للإنجاز */
    cb.disabled = true;
    try {
      await store.setActionDone(cb.getAttribute(attrName), cb.checked);
      if (cb.checked) toastSuccess('أُنجز التكليف');
      onChange?.();
    } catch (err) {
      cb.checked = !cb.checked; cb.disabled = false;
      toastError('فشل: ' + err.message);
    }
  }));
}

/* UX-5: «تحديد عدة تكليفات» ← شريط التحديد المشترك ← معاينة واحدة ← «تراجع» واحد */
function bindActionsBulk(root, store, onChange, attrName, mode) {
  const boxes = [...root.querySelectorAll(`input[${attrName}]`)];
  if (!store.canWrite || boxes.length < 2) return;
  const sel = new Set();
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'btn sm dc-bulk-toggle'; btn.dataset.bulkToggle = '';
  btn.setAttribute('aria-pressed', 'false'); btn.textContent = 'تحديد عدة تكليفات';
  (root.querySelector('h3') || root).appendChild(btn);
  btn.addEventListener('click', () => {
    if (mode.on) { onChange?.(); return; }
    mode.on = true; btn.setAttribute('aria-pressed', 'true'); btn.textContent = 'إنهاء التحديد';
    boxes.forEach(c => { c.checked = false; c.setAttribute('aria-label', 'تحديد: ' + (c.getAttribute('aria-label') || '').replace(/^[^:]*:\s*/, '')); });
    root.insertAdjacentHTML('beforeend', bulkBarHtml({ prefix: 'dc', count: 0, total: boxes.length, label: 'تحديد التكليفات',
      actions: [{ key: 'done', label: 'أُنجزت' }] }));
    bindBulkBar(root, { prefix: 'dc', sel, boxAttr: attrName, actions: { done: (ids) => {
      const names = ids.map(id => (store.full?.decisions || []).find(d => String(d.id) === String(id))?.action || id);
      runBulk({ title: 'أثر التحديد', summary: `إنجاز ${ids.length} تكليف`, confirmLabel: 'أنجزها',
        items: [{ head: 'تُعلَّم «أُنجز»', plus: names }],
        undoLabel: `أُنجز ${ids.length} تكليف`,
        apply: () => undoable(store, async (s) => {
          const isDone = (id) => !!(store.full?.decisions || []).find(d => String(d.id) === String(id))?.action_done_at;
          const changed = [];
          const revert = async () => { for (const id of changed) await s.setActionDone(id, false); };
          try {
            for (const id of ids) { if (isDone(id)) continue; await s.setActionDone(id, true); changed.push(id); }
          } catch (e) { await revert().catch(() => {}); throw e; }
          return revert; /* التراجع يعيد ما تغيّر فقط، لا ما كان منجزاً قبل */
        }),
        after: () => onChange?.() });
    } } });
  });
}
