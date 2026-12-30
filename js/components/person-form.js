/**
 * components/person-form.js: نموذج واحد لبيانات الفرد: اسمه ومسماه وقطاعه والجهة التي يمثلها، وانتماؤه في كل كيان، وتواصله، وملاحظاته.
 *  - يُكتب ما تغيّر وحده، فلا يمحو ما حفظه غيرك والنافذة مفتوحة.
 *  - حفظ واحد و«تراجع» واحد. إن فشلت خطوة رُدّ ما قبلها وبقيت النافذة بما كُتب.
 *  - الانتماء والتواصل للمالك ومع الاتصال؛ التواصل لا يدخل السجل ولا طابور الجهاز.
 *  - النموذج يُفتح فوراً، والتواصل يُملأ حين يُقرأ. ما لم يُقرأ لا يُكتب.
 */
import { openForm, fieldError, fillField } from './modal.js';
import { offerUndo } from './undo.js';
import { toastError, friendlyError } from './toast.js';
import { inOneOp } from '../one-op.js';
import { uid, SECTORS } from '../models.js';
import { nameText as nm } from '../terms.js';
import { membership } from '../governance-model.js';
import { sectorsOf, listOf, dupsOf, resourceTaskIndex, normName } from '../resources-model.js';
import { sharingOn } from '../task-core.js';
import { count } from '../ar.js';
import { escapeText as esc } from '../utils.js';

const S = (v) => (v == null ? '' : String(v)), now = () => new Date().toISOString();
const isOwner = (store) => (store.auth ? !!store.auth.isOwner : store.adapter?.localIsOwner?.() !== false);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/, LIMITS = { job_title: [120, 'المسمى'], phone: [40, 'الهاتف'], email: [200, 'البريد'] };
const AFF = [['internal', 'داخلي'], ['external', 'خارجي'], ['', 'لا ينتمي']];
const seatIn = (full, pid, oid) => (full.council_seats || []).some(s => !s.deleted_at && s.status === 'confirmed' && S(s.individual_id) === S(pid)
  && (full.councils || []).some(c => S(c.id) === S(s.council_id) && !c.deleted_at && S(c.org_id) === S(oid)));

const WAIT = 20000;
/* صفحة الفرد تحفظ ما قرأته من التواصل: كل حفظ وكل «تراجع» يخبرها، من أي صفحة كان. fn(المعرّف، التواصل) */
let told = null;
export const onContactSaved = (fn) => { told = fn; };
const saveContact = async (adapter, id, c) => { await adapter.savePersonContact(id, c); told?.(id, { ...c }); };

async function readContact(store, id) {
  let t = null;
  try { return await Promise.race([store.adapter.personContact(id), new Promise((_, no) => { t = setTimeout(() => no(new Error('timeout')), WAIT); })]) || {}; }
  catch { return null; } finally { clearTimeout(t); }
}
/** focus: اسم الحقل الذي يُفتح عليه. after() بعد الحفظ وبعد «تراجع» */
export function openPersonForm(store, rec0, { focus = 'name_ar', after } = {}) {
  if (!rec0) return;
  const full = store.full, id = S(rec0.id), rec = (full.individuals || []).find(r => S(r.id) === id) || rec0;
  const owner = isOwner(store), live = store.online !== false, titled = sharingOn(full);
  const orgs = owner && live && full.features?.governance ? (store.orgs || []) : [];
  const reads = owner && live && titled, got = { contact: null };   /* null: لم يُقرأ، فلا يُكتب */
  const ents = listOf(full, 'ent').sort((a, b) => S(a.name_ar).localeCompare(S(b.name_ar), 'ar'));
  const sectors = ['', ...new Set([...SECTORS, ...sectorsOf(listOf(full, 'ind')), ...(rec.sector ? [rec.sector] : [])])];
  const mem = Object.fromEntries(orgs.map(o => [S(o.id), membership(full, id, o.id)]));
  /* جهة محذوفة أو خارج القراءة تبقى خياراً مختاراً: حفظ المسمى لا يمحوها */
  const lost = rec.entity_id && !ents.some(e => S(e.id) === S(rec.entity_id)) ? (full.entities || []).find(e => S(e.id) === S(rec.entity_id)) || {} : null;
  const was = { name_ar: rec.name_ar || '', job_title: rec.job_title || '', sector: rec.sector || '', entity_id: S(rec.entity_id), notes: rec.notes || '', phone: '', email: '',
    ...Object.fromEntries(orgs.flatMap(o => { const m = mem[S(o.id)]; return [[`aff:${o.id}`, m?.affiliation || ''], [`cap:${o.id}`, S(m?.capacity ?? '')]]; })) };
  const byName = resourceTaskIndex(full).get?.(normName(rec.name_ar)), old = byName?.candidates === 1 ? byName.tasks.length : 0;
  openForm({ title: `بيانات ${nm(rec.name_ar)}`, edit: true, confirmLabel: 'احفظ', fields: [
    { name: 'name_ar', label: 'الاسم', value: was.name_ar, required: true, ...(old ? { help: `${count(old, 'task')} قديمة مرتبطة بهذا الاسم حرفياً. تغييره يفصلها عنه.` } : {}) },
    ...(titled ? [{ name: 'job_title', label: 'المسمى', value: was.job_title, placeholder: 'مثال: مدير برامج' }] : []),
    { name: 'sector', label: 'القطاع', type: 'select', value: was.sector, options: sectors.map(v => ({ value: v, label: v || 'بلا قطاع' })) },
    { name: 'entity_id', label: 'الجهة التي يمثلها', type: 'select', value: was.entity_id, options: [{ value: '', label: 'لا يمثل جهة' }, ...(lost ? [{ value: S(rec.entity_id), label: lost.name_ar ? `${nm(lost.name_ar)} (محذوفة)` : 'جهة غير متاحة' }] : []), ...ents.map(e => ({ value: S(e.id), label: nm(e.name_ar) }))] },
    ...orgs.map(o => ({ name: `aff:${o.id}`, label: nm(o.name_ar), type: 'select', value: was[`aff:${o.id}`], options: AFF.map(([value, label]) => ({ value, label })), ...(seatIn(full, id, o.id) ? { help: 'له مقعد مثبت هنا؛ يبقى مقعده وإن أزلت انتماءه.' } : {}) })),
    ...(reads ? [{ name: 'phone', label: 'الهاتف' }, { name: 'email', label: 'البريد' }] : []),
    { name: 'notes', label: 'ملاحظات', type: 'textarea', value: was.notes, help: titled ? 'لا تكتب هنا هاتفاً ولا بريداً.' : '' },
    ...orgs.map(o => ({ name: `cap:${o.id}`, label: `المقاعد المتاحة له في ${nm(o.name_ar)} (اختياري)`, type: 'number', min: 0, max: 999, value: was[`cap:${o.id}`], more: true }))
  ], confirm: (d) => save(store, rec, was, d, { orgs, mem, contact: got.contact, after }) });
  dress({ orgs, reads, owner, titled });
  for (const k of Object.keys(was)) { const f = document.querySelector(`#modal-body [data-name="${CSS.escape(k)}"]`); if (f && f.value !== was[k]) was[k] = f.value; }   /* المقارنة بما عرضه النموذج */
  const el = document.querySelector(`#modal-body [data-name="${CSS.escape(focus)}"]`), radio = el?.hidden && el.closest('.field').querySelector('.pf-seg input:checked');
  if (radio) { const go = () => { radio.focus({ preventScroll: true }); el.closest('.pf-g').scrollIntoView({ block: 'start' }); }; go(); setTimeout(go, 120); }
  else if (el) { el.focus(); el.scrollIntoView({ block: 'nearest' }); }
  if (reads) fillContact(store, id, was, got);
}
/* حقلا التواصل للقراءة فقط حتى يصل ما فيهما. وإن أُغلق النموذج أو فُتح غيره قبل ذلك تُرك الجواب */
async function fillContact(store, id, was, got) {
  const box = document.querySelector('#modal-body [data-contact-group]'), note = box.querySelector('.pf-note'), inputs = [...box.querySelectorAll('input')];
  const show = (state, text) => { box.dataset.contactGroup = state; note.textContent = text; for (const i of inputs) { i.readOnly = state !== 'ready'; i.closest('.field').hidden = state === 'failed'; } };
  const held = box.contains(document.activeElement); box.querySelector('button')?.remove();
  show('wait', 'تُقرأ بيانات التواصل…'); if (held && document.activeElement === document.body) inputs[0].focus();
  const c = await readContact(store, id);
  if (!box.isConnected || box.closest('.modal').dataset.open !== 'true') return;
  if (c) {
    for (const k of ['phone', 'email']) { was[k] = c[k] || ''; fillField(k, was[k]); }
    got.contact = c; return show('ready', CONTACT_NOTE);
  }
  const lost = box.contains(document.activeElement); show('failed', 'تعذّرت قراءة بيانات التواصل، فلن يغيّرها الحفظ.');
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'أعد القراءة' });
  b.addEventListener('click', () => fillContact(store, id, was, got)); box.appendChild(b); if (lost) b.focus();
}

/* الترتيب والعناوين فوق حقول openForm نفسها، فيبقى تحققها وحراسة ما لم يُحفظ */
const CONTACT_NOTE = 'يراه المالك وصاحبه فقط.';
function dress({ orgs, reads, owner, titled }) {
  const body = document.getElementById('modal-body'), modal = body.closest('.modal');
  modal.classList.add('pf-modal');
  new MutationObserver((_, o) => { if (modal.dataset.open !== 'true') { modal.classList.remove('pf-modal'); o.disconnect(); } }).observe(modal, { attributes: true, attributeFilter: ['data-open'] });
  const f = (n) => body.querySelector(`[data-name="${CSS.escape(n)}"]`)?.closest('.field'), more = body.querySelector('.field-more');
  const group = (title, names, note = '', cls = '') => { const s = document.createElement('fieldset'); s.className = `pf-g ${cls}`; s.innerHTML = `<legend>${title}</legend>${note ? `<p class="pf-note">${note}</p>` : ''}`; names.map(f).filter(Boolean).forEach(x => s.appendChild(x)); body.insertBefore(s, more); return s; };
  group('من هو', ['name_ar', 'job_title', 'sector', 'entity_id']);
  if (orgs.length) group('انتماؤه', orgs.map(o => `aff:${o.id}`), 'اختر في كل كيان.', 'pf-aff');
  if (reads) { const g = group('التواصل', ['phone', 'email'], CONTACT_NOTE); g.dataset.contactGroup = ''; g.querySelector('.pf-note').setAttribute('role', 'status'); }
  else if (owner && titled) group('التواصل', [], 'التواصل والانتماء يحتاجان الاتصال.');
  group('ملاحظات', ['notes'], '', 'pf-wide');
  f('notes')?.querySelector('label')?.classList.add('sr-only');
  const ph = f('phone')?.querySelector('input'), em = f('email')?.querySelector('input');
  if (ph) Object.assign(ph, { type: 'tel', dir: 'ltr', autocomplete: 'off' }); if (em) Object.assign(em, { type: 'email', dir: 'ltr', autocomplete: 'off' });
  for (const o of orgs) {   /* ثلاثة خيارات ظاهرة بدل قائمة؛ القائمة الأصلية تحمل القيمة */
    const w = f(`aff:${o.id}`), sel = w.querySelector('select'), lab = w.querySelector('label'); lab.id = `${sel.id}-l`; lab.removeAttribute('for'); sel.hidden = true;
    const g = document.createElement('div'); g.className = 'pf-seg'; g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-labelledby', lab.id);
    g.innerHTML = AFF.map(([v, l]) => `<label><input type="radio" name="${sel.id}" value="${v}"${sel.value === v ? ' checked' : ''}><span>${esc(l)}</span></label>`).join('');
    g.addEventListener('change', (e) => { sel.value = e.target.value; }); sel.after(g);
  }
  if (more) more.querySelector('summary').textContent = 'عدد المقاعد المتاحة له';
}

/* خطأ في حقل قبل الكتابة: { name, text } أو null */
export function formProblem(was, d, { orgs = [], contact = null } = {}) {
  for (const [name, [n, l]] of Object.entries(LIMITS)) if (S(d[name]).length > n) return { name, text: `${l} طويل. الحد ${n} حرفاً` };
  if (contact && d.email && !EMAIL.test(d.email)) return { name: 'email', text: 'اكتب بريداً صحيحاً، مثل name@example.com' };
  for (const o of orgs) {
    const name = `cap:${o.id}`, v = S(d[name]);
    if (v && !/^\d{1,3}$/.test(v)) return { name, text: 'اكتب عدداً من 0 إلى 999' };
    if (v && v !== S(was[name]) && !d[`aff:${o.id}`]) return { name, text: 'اختر انتماءه إلى هذا الكيان أولاً' };
  }
  return null;
}
/**
 * يكتب ما تغيّر وحده بين was و d في عملية واحدة. mem: صف انتمائه في كل كيان أو null.
 * يعيد { undo, contact }: contact التواصل بعد الحفظ، أو undefined إن لم يُمس.
 * إن فشلت خطوة رُدّ ما قبلها ثم رُمي الخطأ، ويحمل left إن بقي بعضه.
 */
export async function writePerson(store, rec, was, d, { orgs = [], mem = {}, contact = null } = {}) {
  const id = S(rec.id), changed = (k) => k in d && S(d[k]) !== S(was[k]), undos = [];
  const patch = Object.fromEntries(['name_ar', 'job_title', 'sector', 'entity_id', 'notes'].filter(changed).map(k => [k, d[k] || null]));
  const jobs = orgs.map(o => ({ o, m: mem[S(o.id)], aff: d[`aff:${o.id}`], cap: S(d[`cap:${o.id}`]) === '' ? null : Number(d[`cap:${o.id}`]) }))
    .filter(x => changed(`aff:${x.o.id}`) || (x.aff && changed(`cap:${x.o.id}`)));
  const keys = contact ? ['phone', 'email'].filter(changed) : [], pick = (c) => ({ phone: c?.phone || null, email: c?.email || null });
  const back = (s) => (async () => { while (undos.length) { await undos.at(-1)(s); undos.pop(); } })();
  /* يكتب الحقول ويحفظ عكسها: ما كان في الصف الآن، لا كما كان عند الفتح */
  const put = async (s, table, row, fields, label) => {
    const cur = (s.full[table] || []).find(r => S(r.id) === S(row.id)) || row, old = Object.fromEntries(Object.keys(fields).map(k => [k, cur[k] ?? null]));
    await s.actUpdate(table, row.id, fields, label); undos.push(x => x.actUpdate(table, row.id, old));
  };
  let before, next;
  try {
    await inOneOp(store, async (s) => {
      if (jobs.length || keys.length) s.assertOnline('person');
      if (keys.length) {   /* قبل أي كتابة: الصف كما هو الآن */
        before = pick(await s.adapter.personContact(id));
        const hit = keys.find(k => S(before[k]) !== S(was[k]));
        if (hit) throw new Error(`عدّل غيرك ${hit === 'phone' ? 'الهاتف' : 'البريد'} بعد أن فتحت النافذة. أغلقها وافتحها لترى الجديد`);
      }
      if (Object.keys(patch).length) await put(s, 'individuals', rec, patch, `تعديل «${rec.name_ar}»`);
      for (const { o, m, aff, cap } of jobs) {
        if (m) await put(s, 'resource_orgs', m, !aff ? { deleted_at: now() } : { ...(changed(`aff:${o.id}`) ? { affiliation: aff } : {}), ...(changed(`cap:${o.id}`) ? { capacity: cap } : {}) });
        else if (aff) { const r = await s.actCreate('resource_orgs', { id: uid('member'), org_id: o.id, individual_id: id, affiliation: aff, capacity: cap }); if (r) undos.push(x => x.actUpdate('resource_orgs', r.id, { deleted_at: now() })); }
      }
      if (keys.length) {
        next = { ...before, ...Object.fromEntries(keys.map(k => [k, d[k] || null])) };
        s.markLocalWrite(); await saveContact(s.adapter, id, next);
        /* «تراجع» يعيد ما كتبه هذا الحفظ وحده، ولا يمس ما كتبه غيرك بعده */
        undos.push(async (x) => {
          x.assertOnline('contact');
          const cur = pick(await x.adapter.personContact(id));
          x.markLocalWrite();
          await saveContact(x.adapter, id, { ...cur, ...Object.fromEntries(keys.filter(k => S(cur[k]) === S(next[k])).map(k => [k, before[k]])) });
        });
      }
    });
  } catch (e) {
    if (e?.code !== 'PROPOSAL_SUBMITTED') try { await inOneOp(store, back); } catch { e.left = true; }
    throw e;
  }
  return { undo: () => inOneOp(store, back), contact: next };
}

async function save(store, rec, was, d, { orgs, mem, contact, after }) {
  const bad = formProblem(was, d, { orgs, contact });
  if (bad) { fieldError(bad.name, bad.text); return false; }
  let done;
  try { done = await writePerson(store, rec, was, d, { orgs, mem, contact }); }
  catch (e) {
    if (e?.code === 'PROPOSAL_SUBMITTED') throw e;   /* النافذة تُغلق، والرسالة قيلت */
    toastError(`${e?.left ? 'تعذّر الحفظ كاملاً، وبقي بعض ما تغيّر. راجع ملفه' : 'لم يُحفظ شيء، وما كتبته باقٍ هنا'}: ${friendlyError(e?.message || S(e))}`);
    return false;
  }
  const id = S(rec.id);
  /* سطر «سجل المنصة» يكتبه الخادم من التغيير نفسه؛ وهنا سطر الموارد المعتاد، بلا قيم التواصل */
  await store.logAudit?.({ action: 'resource_update', entity_type: 'individual', entity_id: id, summary_ar: `تعديل بيانات «${d.name_ar}»` })?.catch?.(() => {});
  offerUndo(`حُفظت بيانات ${nm(d.name_ar)}`, done.undo, () => after?.());
  after?.();
  const twin = d.name_ar !== was.name_ar && dupsOf(listOf(store.full, 'ind'), { id, name_ar: d.name_ar })[0];
  if (twin) toastError(`في الموارد «${nm(twin.name_ar)}» باسم مشابه. ادمجهما إن كانا واحداً.`);
}
