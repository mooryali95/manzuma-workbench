/**
 * لم تعد مستعملة (T4): الشجرة الآن js/components/governance-tree.js في «الكيانات» وصفحة الكيان؛ بقي الملف للمرجع.
 * views/bigtree.js  (v6.13)
 * 🌳 الشجرة الكبرى: كل المحفظة في شجرة واحدة، مستقلة عن «المجلس الحالي».
 *   منظومة قيمة › مجلس › محفظة › مفهوم › منتج › مبادرة › مشروع
 *  - طيّ وفتح لكل فرع، وفتح الكل وطيّه
 *  - التداخل: البراند المنتشر في أكثر من مجلس يُعلَّم بعدد مجالسه،
 *    والضغط عليه يُبرز كل مواضعه ويفتح طرقها (&hb=BRAND)
 *  - الفلترة الموحّدة (filters.js) تُبقي مسار الأب ظاهراً
 *  - العرض الثاني: البطاقات (?mode=cards)
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { mapToggleHtml } from '../route-redirects.js';   /* S5 */
import { LEVEL, pathOf, isUnder, taskKey } from '../tasks-model.js';
import { parseScoped, serializeFilters, activeCount, matchItem, itemStatus, statusView, filterBarHtml, bindFilterBar, restoreSearchFocus } from '../filters.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { productTail, CLIENT_STATUS, rollupProgress } from '../hierarchy-model.js';
import { resolveKind, kindOrder } from '../kind-model.js';
import { isOpenTask, myTasks } from '../task-core.js';

/* v6.29: العميل وحالته بجانب المبادرة والمشروع */
function btClient(n, store) {
  if (n.level !== 'item' || n.kind === 'product' || !n.entityId) return '';
  const e = (store.full?.entities || store.state.entities || []).find(x => String(x.id) === String(n.entityId));
  if (!e) return '';
  const st = CLIENT_STATUS[n.raw?.client_status] || '';
  return ` <small class="oc-client ${attr(n.raw?.client_status || '')}">🤝 ${esc(nm(e.name_ar))}${st ? ' · ' + st : ''}</small>`;
}

const open = new Set(['cmo:cmo']);
const closedByUser = new Set();   /* فروع طواها المستخدم رغم أن الفلتر يفتحها */
let lastKey = '';
let initialized = false;

export function renderBigTree(root, store, router, params = {}) {
  const f = parseScoped(params);
  store.includeArchived = !!f.arch;   /* v6.64: «يشمل المؤرشف» */
  const H = store.hierarchy;
  const hb = params.hb || '';
  const fkey = JSON.stringify([f, hb]);
  if (fkey !== lastKey) { closedByUser.clear(); lastKey = fkey; }   /* فلتر جديد: افتح طرق نتائجه */
  const kids = new Map();
  for (const n of H.list) {
    if (n.level === 'brand' || !n.parentKey) continue;
    (kids.get(n.parentKey) || kids.set(n.parentKey, []).get(n.parentKey)).push(n);
  }
  const RANKK = { council: 1, portfolio: 2, concept: 3, product: 4, initiative: 5, project: 6 };
  /* S1: المحافظ بترتيب أنواعها (تأسيس ← نمو ← رؤية ← المخصص) ثم الاسم */
  const pfRows = new Map(((store.full || store.state || {}).portfolios || []).map(p => [String(p.id), p]));
  const pfOrd = (n) => (n.kind === 'portfolio' ? kindOrder('portfolio', resolveKind('portfolio', pfRows.get(String(n.id)), { kinds: store.portfolioKinds || [] }), store.portfolioKinds) : 0);
  for (const arr of kids.values()) arr.sort((a, b) => (RANKK[a.kind] - RANKK[b.kind]) || (pfOrd(a) - pfOrd(b)) || String(a.name).localeCompare(String(b.name), 'ar'));
  if (!initialized) { H.list.filter(n => n.level === 'council').forEach(n => open.add(n.key)); initialized = true; }

  /* انتشار كل براند: في كم مجلس يظهر */
  const spread = new Map();
  for (const n of H.list) if (n.brandId) {
    const c = pathOf(H.nodes, n.key).find(x => x.level === 'council');
    if (c) (spread.get(n.brandId) || spread.set(n.brandId, new Set()).get(n.brandId)).add(c.id);
  }

  /* الظاهر: العناصر المطابقة وكل آبائها */
  const items = H.list.filter(n => n.level === 'item');
  const filtering = activeCount(f) > 0;
  const matched = filtering ? items.filter(n => matchItem(store, H, n, f)) : items;
  const visible = new Set();
  const forceOpen = new Set();
  for (const n of matched) for (const a of pathOf(H.nodes, n.key)) { visible.add(a.key); if (a.key !== n.key) forceOpen.add(a.key); }
  visible.add('cmo:cmo');
  if (!filtering) for (const n of H.list) if (n.level !== 'brand') visible.add(n.key);
  const lit = new Set();
  if (hb) for (const n of items) if (String(n.brandId) === hb) { lit.add(n.key); pathOf(H.nodes, n.key).forEach(a => a.key !== n.key && forceOpen.add(a.key)); }
  const isOpen = (k) => open.has(k) || ((filtering || hb) && forceOpen.has(k) && !closedByUser.has(k));

  /* v6.31: الإنجاز من الخطط مُجمَّعاً صعوداً (المتوسط على ما له خطة) */
  const roll = rollupProgress(H.list.filter(n => n.level !== 'brand'),
    (n) => n.level === 'item' && n.planId ? store.planOf(n.raw)?.overall_pct ?? null : null);
  const pctHtml = (n) => {
    const r = roll.get(n.key);
    if (!r) return '';
    const t = n.level === 'item' ? `الإنجاز من الخطة ${r.pct}%` : `متوسط إنجاز ${r.n} ${r.n === 1 ? 'عنصر' : 'عناصر'} بخطة تحته: ${r.pct}%`;
    return `<span class="bt-pct tnum" title="${attr(t)}"><span class="bt-pbar"><i style="width:${r.pct}%"></i></span>${r.pct}%</span>`;
  };
  const openTasks = store.tasksEnabled ? myTasks(store).filter(t => isOpenTask(t) && t.link_level) : [];
  const descItems = (key) => items.filter(n => visible.has(n.key) && n.key !== key && isUnder(H.nodes, n.key, key)).length;
  const brandName = (id) => H.nodes.get('brand:' + id)?.name || '';

  const nodeHtml = (n, depth) => {
    const ch = (kids.get(n.key) || []).filter(c => visible.has(c.key));
    const expanded = ch.length && isOpen(n.key);
    const isItem = n.level === 'item';
    const st = isItem ? itemStatus(store, n.raw) : null;
    const adhoc = isItem ? openTasks.filter(t => isUnder(H.nodes, taskKey(t), n.key)).length : 0;
    const sp = n.brandId ? spread.get(n.brandId)?.size || 1 : 0;
    const href = isItem ? `#item?id=${encodeURIComponent(n.id)}`   /* v6.33: صفحة موحّدة لكل عنصر */
      : n.level === 'council' ? `#matrix?c=${encodeURIComponent(n.id)}`
      : n.level === 'concept' ? `#concept?id=${encodeURIComponent(n.id)}`   /* v6.34 */
      : `#tasks?node=${encodeURIComponent(n.key)}`;
    return `
    <li role="treeitem" aria-level="${depth + 1}" ${ch.length ? `aria-expanded="${expanded ? 'true' : 'false'}"` : ''}
        class="bt-node lv-${n.kind}${lit.has(n.key) ? ' lit' : ''}${filtering && matched.includes(n) ? ' hit' : ''}${n.archived ? ' is-archived-row' : ''}">
      <div class="bt-row">
        ${ch.length ? `<button class="bt-tog" data-tog="${attr(n.key)}" aria-label="${expanded ? 'طيّ' : 'فتح'} ${attr(n.name)}">${expanded ? '▾' : '◂'}</button>` : '<span class="bt-tog bt-leaf" aria-hidden="true">·</span>'}
        <span class="bt-ic" aria-hidden="true">${n.icon && n.level === 'council' ? esc(n.icon) : LEVEL[n.kind]?.icon || ''}</span>
        <a class="bt-name" href="${attr(href)}">${isItem ? `<small>${LEVEL[n.kind].label}</small> ` : ''}${esc(n.kind === 'product' ? productTail(H.nodes.get(n.parentKey)?.name, n.name) : n.name)}</a>${n.archived ? ' <span class="badge-archived">مؤرشف</span>' : ''}${btClient(n, store)}
        ${n.brandId ? `<button class="bt-brand${hb === String(n.brandId) ? ' on' : ''}" data-hb="${attr(n.brandId)}"
            title="${sp > 1 ? `منتشر في ${sp} مجالس — اضغط لإبراز كل مواضعه` : 'اضغط لإبراز كل مواضع البراند'}">◆ ${esc(brandName(n.brandId))}${sp > 1 ? ` <b>${sp}</b>` : ''}</button>` : ''}
        <span class="bt-meta">
          ${pctHtml(n)}
          ${isItem ? `<span class="bt-st st-${statusView(st).cls}" title="${statusView(st).t}"></span>${adhoc ? `<span class="bt-adhoc" title="مهام عارضة مفتوحة">${adhoc}</span>` : ''}`
            : `<span class="bt-n tnum" title="عناصر تحته">${descItems(n.key)}</span>`}
        </span>
      </div>
      ${expanded ? `<ul role="group">${ch.map(c => nodeHtml(c, depth + 1)).join('')}</ul>` : ''}
    </li>`;
  };

  const rootNode = H.nodes.get('cmo:cmo');
  /* S5: الروابط تحمل المستوى والمفتاح (key، f_o/f_b) لا الفلاتر وحدها */
  const carry = {};
  for (const k of ['key', 'f_o', 'f_b']) if (params[k] != null) carry[k] = params[k];
  const base = { ...carry, ...(hb ? { hb } : {}) };
  root.innerHTML = `
    <section class="tk-hero">
      <div><h2 class="tk-h">الشجرة الكبرى</h2>
        <p class="tk-sub">كل المجالس في شجرة واحدة. ◆ برقم = براند منتشر في أكثر من مجلس، اضغطه لترى كل مواضعه.</p></div>
      <div class="tk-hero-actions">
        ${mapToggleHtml({ ...params, mt: 'tree' })}
        <button class="btn sm" id="bt-open">⊞ فتح الكل</button>
        <button class="btn sm" id="bt-close">⊟ طيّ الكل</button>
      </div>
    </section>
    ${filterBarHtml(store, f, { count: matched.length, total: items.length, archived: true })}
    ${hb ? `<div class="bt-hl">إبراز براند <b>◆ ${esc(brandName(hb))}</b>: ${lit.size} مواضع في ${spread.get(hb)?.size || 0} مجالس
      <a class="tk-act" href="#map?${attr(new URLSearchParams({ mt: 'tree', ...carry, ...serializeFilters(f) }).toString())}">إلغاء الإبراز</a></div>` : ''}
    ${filtering && !matched.length ? '<div class="tk-empty">لا عناصر تطابق الفلتر.</div>' : `
    <ul class="bt" role="tree" aria-label="شجرة المحفظة">${nodeHtml(rootNode, 0)}</ul>`}
    <div class="mx-legend"><span><i class="bt-st st-late"></i>متأخر</span><span><i class="bt-st st-plan"></i>بخطة</span>
      <span><i class="bt-st st-none"></i>بلا خطة</span><span><i class="bt-st st-paused"></i>موقوف</span><span>الرقم بجانب المستوى = عناصر تحته</span></div>`;

  const go = (nf, extra = base) => router.navigate('map', { mt: 'tree', ...serializeFilters(nf), ...extra });   /* S5: الشجرة داخل الخريطة */
  bindFilterBar(root, f, (nf) => go(nf));
  restoreSearchFocus(root);
  root.querySelectorAll('[data-tog]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.tog;
    if (isOpen(k)) { open.delete(k); closedByUser.add(k); } else { open.add(k); closedByUser.delete(k); }
    renderBigTree(root, store, router, params);
  }));
  root.querySelectorAll('[data-hb]').forEach(b => b.addEventListener('click', () =>
    go(f, hb === b.dataset.hb ? {} : { hb: b.dataset.hb })));
  root.querySelector('#bt-open')?.addEventListener('click', () => { closedByUser.clear(); H.list.forEach(n => open.add(n.key)); renderBigTree(root, store, router, params); });
  root.querySelector('#bt-close')?.addEventListener('click', () => { open.clear(); open.add('cmo:cmo'); H.list.forEach(n => closedByUser.add(n.key)); closedByUser.delete('cmo:cmo'); renderBigTree(root, store, router, params); });
}
