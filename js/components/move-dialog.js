/**
 * components/move-dialog.js (T4 «الشجرة»)
 * نقل عمل أو مفهوم: معاينة واحدة (من أين، إلى أين، وما ينتقل معه وما يبقى ولماذا)، ثم خطة move-model كلها أو لا شيء، ثم «تراجع».
 * تستعمله الشجرة للأعمال، وmoveConcept في كل مكان يُنقل منه المفهوم. الكتابة بأفعال المتجر، فتمر بطابور «دون اتصال».
 */
import { openForm } from './modal.js';
import { offerUndo } from './undo.js';
import { toastError, toastInfo, friendlyError } from './toast.js';
import { movePlan, parentsFirst, destinations, movingText, UNCAT } from '../move-model.js';
import { runUnits, unmoved } from '../works-table-actions.js';
import { undoable } from '../one-op.js';
import { canWriteCouncil, proposesIn, writeIn } from '../queue-actions.js';
import { lifeOf } from '../lifecycle-model.js';
import { uid } from '../models.js';
import { escapeText as esc } from '../utils.js';
import { nameText as nm } from '../terms.js';
import { count, agree } from '../ar.js';

const S = (v) => (v == null ? '' : String(v));
const names = (list) => list.slice(0, 6).map(x => `«${esc(x.name)}»`).join('، ') + (list.length > 6 ? ` و${list.length - 6} غيرها` : '');

/* كل خطوة تدخل مجلسها قبل أن تكتب: المصدر تنفيذاً والوجهة تراجعاً. وcheck: لا تراجع عمّا نُقل ثانية بعدها */
export function units(store, plan, label) {
  const enter = (at) => { if (!writeIn(store, at.councilId)) throw new Error('لا تملك صلاحية الكتابة في هذا المجلس'); };
  return plan.steps.map(s => (s.op === 'create'
    ? { run: () => { enter(plan.from); return store.actCreate(s.table, s.row, 'خط افتراضي للمحفظة'); }, undo: async () => {} }   /* الخط الافتراضي مخفي وواحد لكل محفظة: يبقى للنقل التالي */
    : { run: () => { enter(plan.from); return store.actUpdate(s.table, s.id, s.patch, label); }, check: (seen) => unmoved(store, s, seen),
      undo: () => { enter(plan.dest); return store.actUpdate(s.table, s.id, s.before, 'تراجع: ' + label); } }));
}

export const failed = (e, done) => {
  if (e?.code === 'PROPOSAL_SUBMITTED') return;
  const why = friendlyError(e?.message || e);   /* السبب وحده يُترجم، فلا يبتلع ما بعده */
  if (e?.undo) offerUndo(`لم يكتمل النقل، وبقي منه ${e.partial}: ${why}. «تراجع» يعيد الباقي`, e.undo, done, { stay: true });
  else toastError(`تعذّر النقل: ${why}${e?.reverted ? '. أُعيد ما نُقل كما كان' : ''}`);
};

/** runMoves(store, [{ kind, id }], dest, done) → نجح؟ دفعة بلا نافذة (الإدارة ← نقل المحدد): الآباء قبل الأبناء فلا ينفك عمل عن منتجه،
    وخطة كل عنصر تُحسب بعد تنفيذ ما قبله، والدفعة كلها أو لا شيء، و«تراجع» واحد */
export async function runMoves(store, picked, dest, done) {
  const list = parentsFirst(store.full, picked);
  let n = 0;
  function* steps(s) { for (const x of list) for (const u of units(s, movePlan(store.full, { ...x, dest }, { makeId: () => uid('cn') }), 'نقل المحدد')) { n++; yield u; } }
  try {
    const undo = await undoable(store, (s) => runUnits(steps(s)));
    if (n) offerUndo(`نُقل ${count(list.length, 'item')}`, undo, done); else toastInfo('المحدد في هذه المحفظة الآن');
    return true;
  }
  catch (e) { failed(e, done); return false; }
}

/** runMove(store, { kind, id, to, dest }, done): الخطة كلها أو لا شيء، ثم رسالة بالوجهة و«تراجع» واحد. done بعد النقل وبعد التراجع */
export async function runMove(store, { kind, id, to = 'portfolio', dest }, done) {
  const isLine = kind === 'concept';
  try {
    const now = movePlan(store.full, { kind, id, to, dest }, { makeId: () => uid('cn') }), name = now.name, where = dest === UNCAT ? 'غير مصنف' : now.dest.label;
    if (now.same) return void toastInfo(`«${name}» في هذا المكان الآن`);
    const label = `نقل «${name}» إلى ${where}`;
    if (isLine && proposesIn(store, now.from.councilId)) { await store.actUpdate('concepts', id, now.steps.find(s => s.table === 'concepts').patch, label); return; }   /* مقترح: يعتمده المالك */
    if (!writeIn(store, now.from.councilId)) throw new Error('لا تملك صلاحية الكتابة في مجلسه الحالي');
    const log = (s, a, b, text) => (isLine ? s.logAudit({ action: 'concept_portfolio_change', entity_type: 'concept', entity_id: S(id),
      before_data: { portfolio_id: a.portfolioId, council_id: a.councilId }, after_data: { portfolio_id: b.portfolioId, council_id: b.councilId }, summary_ar: text }).catch(e => console.warn('audit skipped:', e?.message || e)) : null);
    const undo = await undoable(store, async (s) => {
      const back = await runUnits(units(s, now, label));
      await log(s, now.from, now.dest, `«${name}» → ${where}`);
      return async () => { await back(); await log(s, now.dest, now.from, `تراجع عن نقل «${name}»`); };
    });
    offerUndo(`نُقل «${name}»${now.moving.length ? ` ومعه ${count(now.moving.length, 'work')}` : ''} إلى ${where}`, undo, done);
  } catch (e) {
    failed(e, done);
    if (e?.code === 'PROPOSAL_SUBMITTED') return;
  }
  done?.();
}

/** openMove(store, { kind: 'work'|'concept', id, to: 'portfolio'|'concept' }, done): المعاينة ثم runMove */
export function openMove(store, { kind, id, to = 'portfolio' }, done) {
  const full = store.full, isLine = kind === 'concept';
  const row = isLine ? (full.concepts || []).find(c => S(c.id) === S(id)) : ['products', 'initiatives', 'projects'].flatMap(t => full[t] || []).find(w => S(w.id) === S(id));
  if (!row || !lifeOf(full).isLive(isLine ? 'concepts' : 'projects', row)) return toastInfo('المؤرشف لا يُنقل. استعده أولاً');
  const propose = isLine && proposesIn(store, (full.portfolios || []).find(p => S(p.id) === S(row.portfolio_id))?.council_id ?? row.council_id);
  /* المقترِح يقترح داخل مجلسه الحالي؛ وغيره بين كل مجلسين يكتب فيهما */
  const may = (cid) => (propose ? S(cid) === S(store.councilId) : canWriteCouncil(store, cid));
  const options = destinations(full, { kind, id, to }, may);
  if (!options.length) return toastInfo(to === 'concept' ? 'لا مفهوم آخر للنقل إليه' : 'لا محفظة أخرى للنقل إليها. أنشئ محفظة أولاً');
  const P = movePlan(full, { kind, id, to, dest: options[0].value }), name = nm(row.name_ar || row.name), src = P.from.councilId;
  if (!may(src)) return toastError('لا تملك صلاحية الكتابة في مجلسه الحالي');
  const stay = P.staying.length, fits = P.moving.length;
  openForm({
    title: `نقل «${name}»`, confirmLabel: 'انقل',
    intro: `<div class="imp-preview" data-imp="move"><ul class="imp-diff"><li><b>من</b> <span data-mv-from>${esc(P.from.label)}</span></li><li><b>إلى</b> <span data-mv-to aria-live="polite">اختر الوجهة</span></li></ul>
      <p class="imp-sum" data-mv-with>${fits ? `ينتقل معه ${esc(movingText(P.moving))}: ${names(P.moving)}.` : isLine ? 'لا أعمال فيه.' : 'ينتقل وحده.'}</p>
      ${stay ? `<p class="imp-note" data-mv-stay>${esc(count(stay, 'work'))} ${agree(stay, ['يبقى', 'يبقيان', 'تبقى', 'يبقى'])} في مكانه، لأن محفظته المحددة غير محفظة ${isLine ? 'المفهوم' : 'العمل'}: ${P.staying.slice(0, 6).map(x => `«${esc(x.name)}»${x.pfName ? ` في «${esc(x.pfName)}»` : ''}`).join('، ')}${stay > 6 ? ` و${stay - 6} غيرها` : ''}.</p>` : ''}
      <p class="imp-note muted">${propose ? 'يُرسل مقترحاً إلى المالك، ويُعتمد نقل المفهوم وحده.' : '«تراجع» يعيد كل ما تغيّر كما كان.'}</p></div>`,
    fields: [{ name: 'dest', label: to === 'concept' ? 'إلى المفهوم' : 'إلى المحفظة', type: 'select', required: true, value: '', options: [{ value: '', label: 'اختر…' }, ...options] }],
    confirm: (d) => (options.some(o => o.value === S(d.dest)) ? void runMove(store, { kind, id, to, dest: S(d.dest) }, done) : false)
  });
  const sel = document.querySelector('#modal-body select[data-name="dest"]'), out = document.querySelector('#modal-body [data-mv-to]');
  sel?.addEventListener('change', () => { out.textContent = options.find(o => o.value === sel.value)?.label || 'اختر الوجهة'; });
}
