/**
 * components/tree-actions.js (T4 «الشجرة»)
 * أفعال ⚙ لكل صف في الشجرة (التشغيل وحده). لا تدفق جديد هنا: كل فعل يفتح نموذجه القائم بالمكان معبّأً،
 * بمعاينته وفحص صلاحيته و«تراجع» وطابوره كما هي، ثم يعود بالمستخدم إلى الصف الذي فعله (act.after):
 *   والإضافة التي تفتح صفحة الجديد تنزل إليه عند الرجوع (act.later):
 *   أضف (openQuickCreate بما يصح تحت الصف، councilForm، portfolioForm) · اربط (openLinkPicker ثم pickRoleAndLink) ·
 *   انقل: العمل والمفهوم بخطة واحدة (move-dialog.js)، والمحفظة والمجلس relocation. والمؤرشف وما تحته للقراءة.
 */
import { gearHtml } from './gear.js';
import { openForm } from './modal.js';
import { openQuickCreate } from './quick-create.js';
import { openLinkPicker } from './link-picker.js';
import { openMove } from './move-dialog.js';
import { moveConcept } from './concept-actions.js';
import { relocation } from './overview-journey.js';
import { offerUndo } from './undo.js';
import { isOwnerHere } from './graduation-wizard.js';
import { toastError } from './toast.js';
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
/* ما يصح تحت كل صف؛ والمشروع آخر السلسلة */
const PLACE = ['concept', 'initiative', 'project'];
const BELOW = { council: PLACE, portfolio: PLACE, concept: ['product', 'initiative', 'project'], product: ['initiative', 'project'], initiative: ['project'] };

/* قائمة ⚙ لصف: '' لمن لا يملك فيه فعلاً يتجاوز فتح صفحته. open: هل للصف صفحة يفتحها هذا المستخدم؟ */
export function treeGearHtml(store, n, name, { isOwner = false, open = true } = {}) {
  if (n.archived || n.under || n.type === 'direct' || n.type === 'nocouncil' || n.id === NONE) return '';
  const owner = isOwner && store.canWrite && store.councilsEnabled, acts = [];
  if (n.type === 'linked') acts.push({ a: 'home', icon: '⌂', label: 'اعرضه في موطنه' });
  else if (n.type === 'org') { if (owner) acts.push({ a: 'council', icon: '＋', label: 'أضف مجلساً' }); }
  else {
    const w = canWriteCouncil(store, councilOf(store, n)), link = linksOn(store) && w;
    if (w && BELOW[n.type]) acts.push({ a: 'add', icon: '＋', label: 'أضف تحته…' });
    if (w && n.type === 'council') acts.push({ a: 'pf', icon: '＋', label: 'أضف محفظة' });
    if (isWorkNode(n) ? canLink(store, n.row) : link) acts.push({ a: 'link', icon: '🔗', label: isWorkNode(n) ? 'اربطه بمكان آخر' : 'اربط به عملاً' });
    if (isWorkNode(n)) { if (w) acts.push({ a: 'to-pf', icon: '⇄', label: 'انقله إلى محفظة…' }, { a: 'to-line', icon: '⇄', label: 'انقله إلى مفهوم…' }); }
    else if (n.type === 'concept' ? w : owner) acts.push({ a: 'move', icon: '⇄', label: n.type === 'concept' ? 'انقله إلى محفظة…' : n.type === 'council' ? 'انقله إلى كيان…' : 'انقلها إلى مجلس…' });
  }
  return acts.length ? gearHtml([open && { a: 'open', icon: '↗', label: 'افتح صفحته' }, ...acts], name, { node: n.key }, { size: 'sm' }) : '';
}

/* «تراجع» عن إضافة مجلس أو محفظة من الشجرة: إلى المحذوفات، ما دام فارغاً. للمالك وحده، فالخادم لا يقبل حذفهما من غيره (wb_soft_delete_owner_guard)؛
   وغيره يرى «أُنشئت» بلا وعد بتراجع */
const TABLES = ['portfolios', 'concepts', 'products', 'initiatives', 'projects'];
function undoAdd(store, table, row, back) {
  if (!store.trashEnabled || !isOwnerHere(store)) return false;
  offerUndo(`أُضيف «${nm(row.name_ar)}»`, async () => {
    if (TABLES.some(t => (store.full[t] || []).some(r => !r.deleted_at && r.is_active !== false && [r.council_id, r.portfolio_id, r.portfolio_override_id].some(v => S(v) === S(row.id))))) throw new Error('صار تحته محتوى. انقله أو احذفه أولاً');
    await store.actRemove(table, row.id);
  }, back);
  return true;
}

/* run(action, node, act): act.after(مفتاح، بديله) ← دالة تعيد رسم الصفحة وتنزل إلى الصف · act.home(مفتاحه) موطن المرتبط */
export function runTreeAction(a, n, store, router, act) {
  const title = nm(n.name), up = n.parent?.key || '';
  const added = (table, key) => (row) => { act.after(key + S(row.id), n.key)(); return undoAdd(store, table, row, act.after(n.key)); };
  if (a === 'home') return act.home('w:' + n.id);
  if (a === 'council') return import('../views/councils.js').then(m => m.councilForm(store, router, null, n.id, added('councils', 'cn:')));
  if (a === 'pf') return portfolioForm(store, null, act.after(n.key), n.id, added('portfolios', 'pf:'));
  if (a === 'add') {
    const cid = councilOf(store, n);
    if (cid) store.setCouncil(cid);   /* نموذج الخط يقرأ مجلسه الحالي، كما في صفحة المجلس */
    if (cid && S(store.councilId) !== cid) return toastError('تعذّر فتح مجلس هذا الصف. حدّث الصفحة ثم أعد المحاولة');
    return openQuickCreate(store, router, { levels: BELOW[n.type], onCreated: (row, level) => act.later((level === 'concept' ? 'c:' : 'w:') + S(row.id), n.key), onUndone: () => act.later(n.key, up, true), ...(n.type === 'council' ? { prefill: { orgId: S(n.row.org_id), councilId: n.id, askPf: true } } : { parentId: n.id }) });
  }
  if (a === 'link') return openLinkPicker(store, { title: isWorkNode(n) ? `اربط «${title}» بـ` : `أي عمل يخدم «${title}»؟`, onPick: (key) => {
    const t = parseTargetKey(key), w = isWorkNode(n) ? n.row : t?.kind === 'item' ? findWorkRow(store.full, t.id)?.row : null;
    if (!t || !w) return toastError(isWorkNode(n) ? 'اختر مجلساً أو محفظة أو مفهوماً أو عملاً' : 'اختر عملاً (منتجاً أو مبادرة أو مشروعاً)');
    if (!canLink(store, w)) return toastError('لا تملك حق ربط هذا العمل');
    const [kind, id] = isWorkNode(n) ? [t.kind, t.id] : [n.type, n.id];
    pickRoleAndLink(store, w, kind, id, { openForm, after: act.after(n.key) });
  } });
  if (a === 'to-pf' || a === 'to-line') return openMove(store, { kind: 'work', id: n.id, to: a === 'to-pf' ? 'portfolio' : 'concept' }, act.after(n.key, up));
  if (a === 'move' && n.type === 'concept') return moveConcept(store, n.row, act.after(n.key, up));
  if (a === 'move') return relocation(store, router, n.type, n.id, '', act.after(n.key, up), act.after(n.key, up));
}
