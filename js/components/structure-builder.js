import { sessionPrefs } from '../prefs.js';
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { TEMPLATE } from '../store.js';
import { structureOps, oversightRoles } from '../structure-plan.js';
import { toastError, toastUndo, toastSuccess } from './toast.js';

export function openBuilder(host, store, done) {
  if (store.auth ? !store.auth.isOwner : store.adapter?.localIsOwner?.() === false) return;
  const key = 'mw:structure:' + store.myUserId;
  const blank = () => ({ name: '', count: 6, kind: '', portfolio: '', existing: '', role: 'oversight' });
  const template = () => TEMPLATE.map(t => ({ ...blank(), name: t.councilName,
    kind: store.councilKinds.find(k => k.id === t.council)?.id || '',
    portfolio: store.portfolioKinds.find(k => k.id === t.portfolio)?.id || '' }));
  let draft = { name: '', rows: template() };
  try {
    const old = sessionPrefs.getJSON(key);
    if (typeof old?.name === 'string' && Array.isArray(old.rows) && old.rows.every(r => r && typeof r.name === 'string')) draft = old;
  } catch { /* التخزين الاختياري معطّل */ }
  function save(clear = false) {
    try { if (clear) sessionPrefs.remove(key); else sessionPrefs.setJSON(key, draft); }
    catch { toastError('تعذّر حفظ المسودة في هذه الجلسة'); }
  }
  const choices = list => list.map(r => [r.id, r.label_ar]);
  const options = (list, selected) => list.map(([value, label]) =>
    `<option value="${attr(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`).join('');
  const existing = (store.councils || []).filter(c => !c._virtual);
  const row = (r, i) => `<fieldset data-row="${i}" class="sb-row"><legend>مجلس ${i + 1}</legend>
    <label>المصدر<select data-field="existing">${options([['', 'مجلس جديد'], ...(store.full.features.governance ? existing.map(c => [c.id, nm(c.name_ar) + ' · ' + (store.orgOf(c.id)?.name_ar || 'بلا كيان')]) : [])], r.existing)}</select></label>
    ${r.existing ? `<label>نوع الربط<select data-field="role">${options(Object.entries(oversightRoles), r.role)}</select></label>` :
    `<label>اسم المجلس<input data-field="name" value="${attr(r.name)}"></label>
    <label>نوع المجلس<select data-field="kind">${options([['', 'بلا نوع'], ...choices(store.councilKinds)], r.kind)}</select></label>
    <label>المقاعد<input data-field="count" type="number" min="1" max="30" value="${attr(r.count)}"></label>
    <label>المحفظة<select data-field="portfolio">${options([['', 'بلا محفظة'], ...choices(store.portfolioKinds)], r.portfolio)}</select></label>`}
    <button class="btn sm ghost" data-drop="${i}">إزالة السطر</button></fieldset>`;
  function draw(preview = false) {
    const plans = preview ? structureOps(store.full, draft) : [];
    host.hidden = false;
    host.innerHTML = `<h3 tabindex="-1">${preview ? 'معاينة الهيكل · ' + esc(nm(draft.name)) : 'بناء كيان ومجالسه'}</h3>
      ${preview ? `<p>سيُنشأ كيان واحد، ${plans.filter(o => o.table === 'councils').length} مجالس، ${plans.filter(o => o.table === 'portfolios').length} محافظ. تحتفظ المجالس المرتبطة بموطنها وصلاحياتها.</p>
      <ol>${draft.rows.map(r => `<li>${r.existing ? 'ربط · ' + esc(nm(existing.find(c => c.id === r.existing)?.name_ar)) + ' · ' + oversightRoles[r.role] : esc(nm(r.name)) + ' · ' + Number(r.count) + ' مقاعد · ' + esc(store.portfolioKinds.find(k => k.id === r.portfolio)?.label_ar || 'بلا محفظة')}</li>`).join('')}</ol>
      <button class="btn primary" data-commit>اعتماد وإنشاء</button> <button class="btn" data-back>تعديل</button>` :
      `<label>اسم الكيان<input data-org-name value="${attr(draft.name)}"></label>
      <p>تُحفظ المسودة داخل هذا التبويب. يمكنك تعديل القالب أو بناء هيكل مخصص.</p>
      <div class="st-acts"><button class="btn sm" data-template>القالب القياسي</button><button class="btn sm" data-empty>بنية فارغة</button></div>
      ${draft.rows.map(row).join('')}
      <div class="st-acts"><button class="btn" data-row-add>＋ مجلس أو ارتباط</button><button class="btn primary" data-preview>معاينة</button><button class="btn ghost" data-pause>متابعة لاحقاً</button><button class="btn ghost" data-discard>إلغاء المسودة</button></div>`}`;
    host.querySelector('h3').focus();
  }
  host.oninput = e => {
    const el = e.target;
    if (el.hasAttribute('data-org-name')) draft.name = el.value;
    else if (el.dataset.field) draft.rows[Number(el.closest('[data-row]').dataset.row)][el.dataset.field] = el.value;
    save();
  };
  host.onchange = e => { if (e.target.dataset.field === 'existing') draw(); };
  host.onclick = async e => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const d = b.dataset;
    try {
      if ('commit' in d) {
        host.querySelectorAll('button').forEach(x => x.disabled = true);
        const ops = structureOps(store.full, draft);
        const result = await store.applySetupOps(ops, 'org_create');
        save(true); done(ops[0].record.id);
        toastUndo('أُنشئ الهيكل', async () => { await store.undoStructure(result); done(); toastSuccess('تُراجع عن الإنشاء'); });
        return;
      }
      if ('pause' in d || 'discard' in d) { save('discard' in d); host.hidden = true; return; }
      if ('template' in d) draft.rows = template();
      if ('empty' in d) draft.rows = [];
      if ('rowAdd' in d) draft.rows.push(blank());
      if ('drop' in d) draft.rows.splice(Number(d.drop), 1);
      save(); draw('preview' in d);
    } catch (err) { toastError(err.message); host.querySelectorAll('button').forEach(x => x.disabled = false); }
  };
  draw();
}
