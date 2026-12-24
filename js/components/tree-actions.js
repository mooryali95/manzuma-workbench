/**
 * components/tree-actions.js (T4 «الشجرة»)
 * أفعال ⚙ لكل صف في الشجرة (التشغيل وحده). لا تدفق جديد هنا: كل فعل يفتح نموذجه القائم بالمكان معبّأً،
 * بمعاينته وفحص صلاحيته و«تراجع» وطابوره كما هي:
 *   أضف (openQuickCreate، councilForm، portfolioForm) · اربط (openLinkPicker ثم pickRoleAndLink) ·
 *   انقل: العمل بخطة جدول الأعمال (editPlan/execEdit)، والمفهوم moveConcept، والمحفظة والمجلس relocation.
 */
import { gearHtml } from './gear.js';
import { openForm } from './modal.js';
import { openQuickCreate } from './quick-create.js';
import { openLinkPicker } from './link-picker.js';
import { moveConcept } from './concept-actions.js';
import { relocation } from './overview-journey.js';
import { confirmDiff } from './impact-dialog.js';
import { offerUndo } from './undo.js';
import { toastError, toastInfo } from './toast.js';
import { pfOptions, lineOptions } from './works-table.js';
import { workRows, editPlan } from '../works-table-model.js';
import { execEdit } from '../works-table-actions.js';
import { canWriteCouncil } from '../queue-actions.js';
import { canLink, pickRoleAndLink } from '../links-actions.js';
import { linksOn, parseTargetKey, findWorkRow } from '../links-model.js';
import { resolveHome } from '../hierarchy-model.js';
import { isWorkNode, NONE } from '../governance-forest-model.js';
import { portfolioForm } from '../views/portfolios.js';
import { nameText as nm } from '../terms.js';

const S = (v) => (v == null ? '' : String(v));
const councilOf = (store, n) => (n.type === 'council' ? n.id : n.type === 'portfolio' ? S(n.row.council_id)
  : n.type === 'concept' ? S((store.full.portfolios || []).find(p => S(p.id) === S(n.row.portfolio_id))?.council_id ?? n.row.council_id) : S(resolveHome(n.row, store.full).councilId));

/* قائمة ⚙ لصف: '' لمن لا يملك فيه فعلاً يتجاوز فتح صفحته */
export function treeGearHtml(store, n, name, { isOwner = false } = {}) {
  if (n.archived || n.type === 'direct' || n.type === 'nocouncil' || n.id === NONE) return '';
  const owner = isOwner && store.canWrite && store.councilsEnabled, acts = [];
  if (n.type === 'linked') acts.push({ a: 'home', icon: '⌂', label: 'اعرضه في موطنه' });
  else if (n.type === 'org') { if (owner) acts.push({ a: 'council', icon: '＋', label: 'أضف مجلساً' }); }
  else {
    const w = canWriteCouncil(store, councilOf(store, n)), link = linksOn(store) && w;
    if (w) acts.push({ a: 'add', icon: '＋', label: 'أضف تحته…' });
    if (w && n.type === 'council') acts.push({ a: 'pf', icon: '＋', label: 'أضف محفظة' });
    if (isWorkNode(n) ? canLink(store, n.row) : link) acts.push({ a: 'link', icon: '🔗', label: isWorkNode(n) ? 'اربطه بمكان آخر' : 'اربط به عملاً' });
    if (isWorkNode(n)) { if (w) acts.push({ a: 'to-pf', icon: '⇄', label: 'انقله إلى محفظة…' }, { a: 'to-line', icon: '⇄', label: 'انقله إلى مفهوم…' }); }
    else if (n.type === 'concept' ? w : owner) acts.push({ a: 'move', icon: '⇄', label: n.type === 'concept' ? 'انقله إلى محفظة…' : n.type === 'council' ? 'انقله إلى كيان…' : 'انقلها إلى مجلس…' });
  }
  return acts.length ? gearHtml([{ a: 'open', icon: '↗', label: 'افتح صفحته' }, ...acts], name, { node: n.key }, { size: 'sm' }) : '';
}

/* نقل عمل بخطة «نقل محفظة» و«تغيير الوسم» في جدول الأعمال نفسها: معاينة ثم تطبيق ثم «تراجع» */
async function moveWork(store, n, field, orgId, after) {
  const options = (field === 'pf' ? pfOptions : lineOptions)(store, { f_o: orgId, f_b: '' });
  if (!options.length) return toastInfo(field === 'pf' ? 'لا محافظ للنقل إليها' : 'لا مفاهيم للنقل إليها');
  const full = store.full, all = (rows) => Object.fromEntries((rows || []).map(r => [S(r.id), nm(r.name_ar || r.name || S(r.id))]));
  const names = { pf: all(full.portfolios), line: all(full.concepts) };
  const rows = workRows(full, [n.row], { home: (w) => resolveHome(w, full), canWrite: (_w, cid) => canWriteCouncil(store, cid) });
  const pre = editPlan(rows, field, '\u0000', { names });
  const res = await confirmDiff({ title: field === 'pf' ? 'معاينة: نقل محفظة' : 'معاينة: نقل إلى مفهوم', summary: nm(n.name), items: pre.items.map(x => ({ head: x.head, minus: x.minus })),
    note: '«تراجع» يعيده كما كان.', confirmLabel: 'انقل', fields: [{ name: 'value', label: field === 'pf' ? 'المحفظة' : 'المفهوم', type: 'select', required: true, value: options[0].value, options }] });
  if (!res) return;
  const plan = editPlan(rows, field, S(res.value), { names, pfAllowed: field === 'pf' ? new Set(options.map(o => o.value)) : null });
  if (plan.denied) return toastError(plan.denied);
  if (plan.empty) return toastInfo(plan.summary);
  try {
    const undo = await execEdit(store, plan);
    if (undo) offerUndo(`${plan.summary} · تراجع`, undo, after);
  } catch (e) { if (e?.code !== 'PROPOSAL_SUBMITTED') toastError('تعذّر النقل: ' + (e?.message || e)); }
  after();
}

/* run(action, node, { orgId: كيان الصفحة أو '', after: إعادة الرسم، created(أبوه, مفتاحه) وhome(مفتاحه): افتح الطريق إليه وانزل إليه }) */
export function runTreeAction(a, n, store, router, { orgId = '', after, created, home }) {
  const title = nm(n.name), at = { council: 'council', portfolio: 'portfolio', concept: 'concept' }[n.type];
  if (a === 'home') return home('w:' + n.id);
  if (a === 'council') return import('../views/councils.js').then(m => m.councilForm(store, router, null, n.id, (c) => created('o:' + n.id, 'cn:' + S(c.id))));
  if (a === 'pf') return portfolioForm(store, null, after, n.id, (p) => created(n.key, 'pf:' + S(p.id)));
  if (a === 'add') {
    const cid = councilOf(store, n);
    if (cid) store.setCouncil(cid);   /* نموذج الخط يقرأ مجلسه الحالي، كما في صفحة المجلس */
    return openQuickCreate(store, router, n.type === 'council' ? { prefill: { orgId: S(n.row.org_id), councilId: n.id, askPf: true } } : { parentId: n.id });
  }
  if (a === 'link') return openLinkPicker(store, { title: isWorkNode(n) ? `اربط «${title}» بـ` : `أي عمل يخدم «${title}»؟`, onPick: (key) => {
    const t = parseTargetKey(key), w = isWorkNode(n) ? n.row : t?.kind === 'item' ? findWorkRow(store.full, t.id)?.row : null;
    if (!t || !w) return toastError(isWorkNode(n) ? 'اختر مجلساً أو محفظة أو مفهوماً أو عملاً' : 'اختر عملاً (منتجاً أو مبادرة أو مشروعاً)');
    if (!canLink(store, w)) return toastError('لا تملك حق ربط هذا العمل');
    const [kind, id] = isWorkNode(n) ? [t.kind, t.id] : [at, n.id];
    pickRoleAndLink(store, w, kind, id, { openForm, after });
  } });
  if (a === 'to-pf' || a === 'to-line') return moveWork(store, n, a === 'to-pf' ? 'pf' : 'line', orgId, after);
  if (a === 'move' && n.type === 'concept') {
    const cid = councilOf(store, n);
    if (cid) store.setCouncil(cid);   /* moveConcept يعرض محافظ المجلس الحالي */
    return moveConcept(store, n.row, after);
  }
  if (a === 'move') return relocation(store, router, n.type, n.id, '', () => after());
}
