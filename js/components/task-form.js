/**
 * components/task-form.js (v6_115): نموذج واحد لإسناد مهمة أو تعديلها من أي صفحة: المهمة، على ماذا؟، من ينفّذها؟، الموعد، المرحلة،
 * ثم جملة «من يراها؟» بـ«غيّر». الكتابة في task-actions.js، والمشاركة في task-share.js. يُفتح حين تكون المشاركة مفعّلة.
 */
import { openForm } from './modal.js';
import { openLinkPicker } from './link-picker.js';
import { shareField } from './share-field.js';
import { offerUndo } from './undo.js';
import { toastFail } from './toast.js';
import { assigneeOf, personLabel, editWorkTask } from '../task-actions.js';
import { personName, hasAccount, councilOfTask } from '../task-share.js';
import { canTaskOrg, taskOrgCtx, orgTasksOn } from '../task-pf-model.js';
import { nodeLabel } from '../tasks-model.js';
import { isDone } from '../health-model.js';
import { nameText as nm } from '../terms.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

/* «من ينفّذها؟»: اختيار من الموارد، ويبقى الاسم الحر مقبولاً. المتشابهون بمعرّفاتهم */
export function ensurePeopleList(store) {
  let dl = document.getElementById('tf-people');
  if (!dl) { dl = document.createElement('datalist'); dl.id = 'tf-people'; document.body.appendChild(dl); }
  const rows = (store.full?.individuals || []).filter(p => !p.deleted_at && p.name_ar).sort((a, b) => a.name_ar.localeCompare(b.name_ar, 'ar'));
  const n = new Map(); for (const p of rows) n.set(p.name_ar.trim(), (n.get(p.name_ar.trim()) || 0) + 1);
  dl.innerHTML = rows.map(p => `<option value="${attr(personLabel(p, n.get(p.name_ar.trim()) > 1))}">`).join('');
  return dl.id;
}
/* مراحل العمل المفتوحة: خيارات select، أو '' إن لم توجد */
export function phaseOptions(store, itemId, value = '') {
  const rows = (store.full?.project_phases || []).filter(p => !p.deleted_at && String(p.item_id) === String(itemId) && !p.is_milestone && (!isDone(p) || String(p.id) === String(value)))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  return rows.length ? `<option value="">— بلا مرحلة —</option>${rows.map(p => `<option value="${attr(p.id)}"${String(p.id) === String(value) ? ' selected' : ''}>${esc(nm(p.name_ar || p.name || ''))}</option>`).join('')}` : '';
}
/* «أُسندت إلى فلان» حين تصل إليه، وإلا «أُضيفت إلى قائمتك» */
export const savedText = (full, row) => (row.share_person_id != null && hasAccount(full, row.share_person_id) ? `أُسندت إلى ${personName(full, row.share_person_id)}`
  : councilOfTask(full, row) != null ? 'أُضيفت المهمة، ويراها المجلس' : 'أُضيفت إلى قائمتك');

const keyOf = (l) => (!l?.link_level ? null : l.link_level === 'cmo' ? 'cmo:cmo' : `${l.link_level}:${l.link_id}`);
/**
 * openTaskForm(store, { title, person, link, fixed, task, name, due, auto, extra, after })
 * person: فرد ثابت (من صفحته). link: { link_level, link_id }، وfixed يمنع تغييره. task: تعديل مهمة كتبتُها.
 */
export function openTaskForm(store, { title = 'إسناد مهمة', person = null, link = null, fixed = false, task = null, name = '', who = '', due = '', extra = {}, after } = {}) {
  const at = { link_level: task?.link_level ?? link?.link_level ?? null, link_id: task?.link_id ?? link?.link_id ?? null }, mem = {};
  let share = null;
  const val = (n) => document.querySelector(`#modal-body [data-name="${n}"]`)?.value ?? '';
  const draft = () => ({ ...at, ...(person ? { assignee: person.name_ar, assignee_individual_id: person.id } : assigneeOf(store, val('who'))) });
  openForm({
    title, edit: !!task, confirmLabel: task ? 'احفظ' : 'أضف',
    fields: [{ name: 'title', label: 'المهمة', required: true, value: task?.title || name },
      ...(person ? [] : [{ name: 'who', label: 'من ينفّذها؟', value: task ? (task.assignee_individual_id ? labelOf(store, task.assignee_individual_id) : task.assignee) || '' : who, placeholder: 'اختر من الموارد أو اكتب اسماً' }]),
      { name: 'due', label: 'الموعد', type: 'date', value: String(task?.due_date || due || '').slice(0, 10) }],
    confirm: async (d) => {
      try {
        const sh = share.patch(), phase = document.querySelector('#modal-body [data-tf-phase]')?.value;
        if (task) {
          const undo = await editWorkTask(store, task, { title: d.title, assignee: d.who, due: d.due, phase, share: sh });
          if (undo) offerUndo('حُفظت المهمة', undo, after);
        } else {
          const row = await store.taskCreate({ title: d.title.slice(0, 300), ...at, source: 'manual', confidence: 'confirmed', is_new: false, due_date: d.due || null, ...extra,
            ...(phase ? { phase_id: phase } : {}), ...(person ? { assignee_individual_id: person.id } : assigneeOf(store, d.who)), ...sh });
          if (row) offerUndo(savedText(store.full, row), () => store.taskRemove(row.id), after);
        }
        after?.();
      } catch (e) { toastFail('حفظ المهمة', e); return false; }
    }
  });
  const body = document.querySelector('#modal-body');
  body.querySelector('[data-name="who"]')?.setAttribute('list', ensurePeopleList(store));
  /* «على ماذا؟» بالمنتقي نفسه المستعمل في «مهامي» */
  const box = document.createElement('div');
  box.className = 'tf-more';
  if (!fixed && !task) body.querySelector('[data-name="title"]').closest('.field').insertAdjacentHTML('afterend', '<div class="field"><span class="tf-l" id="tf-link-l">على ماذا؟</span><button type="button" class="btn tf-link" data-tf-link aria-describedby="tf-link-l"></button></div>');
  box.innerHTML = `<div class="field" data-tf-phases hidden><label for="tf-phase">المرحلة</label><select id="tf-phase" data-tf-phase></select></div><div data-tf-share></div>`;
  body.append(box);
  const ph = box.querySelector('[data-tf-phases]'), btn = body.querySelector('[data-tf-link]');
  const sync = () => {
    const node = store.hierarchy.nodes.get(keyOf(at));
    if (btn) btn.textContent = node ? `📍 ${nm(nodeLabel(node))}` : '📍 بلا ربط · اختر';
    const opts = at.link_level === 'item' ? phaseOptions(store, at.link_id, task?.phase_id || '') : '';
    ph.hidden = !opts;
    const sel = ph.querySelector('select');
    if (sel.dataset.for !== String(at.link_id)) { sel.innerHTML = opts; sel.dataset.for = String(at.link_id); }
    share?.sync();
  };
  share = shareField(box.querySelector('[data-tf-share]'), store, draft, { mem, task });
  body.querySelector('[data-name="who"]')?.addEventListener('input', () => share.sync());
  btn?.addEventListener('click', () => openLinkPicker(store, { title: 'على ماذا؟', current: keyOf(at), onPick: (key) => {
    const n = store.hierarchy.nodes.get(key);
    if (!n) return;
    if (n.level === 'org' && !(orgTasksOn(store) && canTaskOrg(taskOrgCtx(store), n.id))) { toastFail('الربط', new Error('لا صلاحية لإضافة مهمة على هذا الكيان')); return; }
    at.link_level = n.level; at.link_id = n.id; sync();
  }, onClose: () => btn.focus() }));
  sync();
}
function labelOf(store, id) {
  const rows = (store.full?.individuals || []).filter(p => !p.deleted_at), p = rows.find(x => String(x.id) === String(id));
  return p ? personLabel(p, rows.filter(x => String(x.name_ar).trim() === String(p.name_ar).trim()).length > 1) : '';
}
