/**
 * components/governance-branch.js (T4)
 * رسم فرع المجلس مرة واحدة: محفظة ← مفهوم ← منتج ← عمل، من branchOf (governance-tree-model).
 * الحكم والسبب من health-model كما في كل صفحة. ما لا يُعدّ يظهر خافتاً بسببه: «منجز» أو «خارج الفترة»، ولا يختفي بصمت.
 */
import { walk } from '../governance-tree-model.js';
import { verdictOf, verdictReason, verdictTally, countedWork, HEALTH_LABEL } from '../health-model.js';
import { isTagged } from '../context-model.js';
import { workBadgesHtml } from './work-badges.js';
import { nameText as nm } from '../terms.js';
import { count } from '../ar.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const TYPE_AR = { product: 'منتج', initiative: 'مبادرة', project: 'مشروع' };
export const outsideLabel = () => (isTagged() ? 'خارج الفترة أو الفلتر' : 'خارج الفترة');

function workHtml(store, n, o) {
  const { today, outOf } = o;
  const done = !countedWork(n.row), out = done ? '' : outOf(n.row);
  const v = done ? '' : verdictOf(store, n.row, today);
  const why = done || out ? '' : verdictReason(store, n.row, today).text;
  const chip = done ? '<span class="ln-h-chip">منجز</span>' : out ? `<span class="ln-h-chip" data-out>${esc(out)}</span>`
    : `<span class="ln-h-chip" data-h="${attr(v)}">${esc(HEALTH_LABEL[v] || HEALTH_LABEL.noplan)}</span>`;
  return `<li class="gv-w" data-gv-work="${attr(n.id)}"${done ? ' data-dim="done"' : out ? ' data-dim="out"' : ''}>
    <div class="gv-w-l"><a href="#item?id=${attr(encodeURIComponent(n.id))}">${esc(nm(n.name))}</a> <small>${TYPE_AR[n.type] || ''}</small> ${chip}
      ${workBadgesHtml(store.full, n.row, { skip: ['pf', 'c', 'tag'] })}</div>
    ${why ? `<p class="gv-why"${v === 'late' ? ' data-late' : ''}>${esc(why)}</p>` : ''}
    ${n.children.length ? `<ul class="gv-ws">${n.children.map(c => nodeHtml(store, c, o)).join('')}</ul>` : ''}</li>`;
}
function nodeHtml(store, n, o) {
  if (n.type !== 'concept') return workHtml(store, n, o);
  return `<li class="gv-c" data-gv-concept="${attr(n.id)}"><p class="gv-c-h"><span aria-hidden="true">💡</span> <a href="#concept?id=${attr(encodeURIComponent(n.id))}">${esc(nm(n.name))}</a>${n.n ? '' : ' <small>بلا أعمال بعد</small>'}</p>
    ${n.children.length ? `<ul class="gv-ws">${n.children.map(c => nodeHtml(store, c, o)).join('')}</ul>` : ''}</li>`;
}

/* branch: من branchOf؛ open: مجموعة المفاتيح المفتوحة. outOf(row): سبب خروج العمل من العدّ («خارج الفترة»، «خارج البراند») أو ''. عدّ المجموعة من verdictTally على أعمالها المعدودة وحدها */
export function branchHtml(store, branch, { open = new Set(), today = '', outOf = () => '' } = {}) {
  return branch.groups.map(g => {
    const rows = [...walk(g.children)].filter(n => n.home).map(n => n.row);
    const t = verdictTally(store, rows.filter(r => !outOf(r)), today);
    const rest = rows.length - t.n;
    return `<details class="gv-g" data-gv-node="${attr(g.key)}"${open.has(g.key) ? ' open' : ''}>
      <summary><b>${esc(nm(g.name))}</b>${g.kindLabel ? `<span class="wbg-pf gv-kind" data-kind="${attr(g.kind)}">${esc(g.kindLabel)}</span>` : ''}${g.archived ? '<span class="badge-archived">مؤرشف</span>' : ''}
        <span class="gv-g-n tnum">${esc(t.n ? count(t.n, 'work') : rows.length ? 'لا أعمال معدودة' : 'بلا أعمال')}${t.late ? ` · <em>متأخر ${t.late}</em>` : ''}${rest && t.n ? ` · ${rest} لا يُعدّ` : ''}</span></summary>
      ${g.type === 'portfolio' && !g.archived ? `<p class="gv-g-a"><a href="#portfolio?pf=${attr(encodeURIComponent(g.id))}">افتح المحفظة ←</a></p>` : ''}
      ${g.children.length ? `<ul class="gv-ws gv-root">${g.children.map(c => nodeHtml(store, c, { today, outOf })).join('')}</ul>` : '<p class="it-muted">لا أعمال في هذه المحفظة بعد.</p>'}
    </details>`;
  }).join('');
}
