import { associatedCouncils, oversightRoles } from '../structure-plan.js';
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { uid } from '../models.js';
import { riyadhToday } from '../dates.js';
import { NO_ORG_LABEL } from '../entity-group-model.js';
import { openForm, confirm } from './modal.js';
import { toastError } from './toast.js';
import { offerUndo } from './undo.js';

/* مجالس كيانات أخرى تشرف على هذا الكيان: تُسرد باسم كيانها ولا تُعدّ من مجالسه */
const rowHtml = (store, { council, role, linkId }, manage) => `<li><a href="#council?id=${encodeURIComponent(council.id)}">🔗 ${esc(nm(council.name_ar))}</a>
      <small>${esc(nm(store.orgOf(council.id)?.name_ar || NO_ORG_LABEL))} · ${esc(role)}</small>${manage ? `
      <button class="btn sm ghost" data-detach="${attr(linkId)}">فك الارتباط</button>` : ''}</li>`;

const canManage = store => store.full.features?.governance && store.canWrite && !store.isProposer &&
  (store.auth ? store.auth.isOwner : store.adapter?.localIsOwner?.() !== false);
export function associatedHtml(store, org, { lead = false } = {}) {
  const manage = !lead && canManage(store), rows = associatedCouncils(store.full, org.id);
  if (!rows.length && !manage) return '';
  return `<section class="card og-card" data-associated><h3>🔗 مجالس مرتبطة${rows.length ? ` <small class="tnum">${rows.length}</small>` : ''}
      ${manage ? '<button class="btn sm" data-bind-council>＋ ربط مجلس قائم</button>' : ''}</h3>
    ${rows.length ? `<ul>${rows.map(r => rowHtml(store, r, manage)).join('')}</ul>`
    : '<p class="it-muted">اربط مجلساً يشرف على الكيان مع بقاء مقاعده وموطنه وصلاحياته كما هي.</p>'}
    </section>`;
}

export function bindAssociated(root, store, org, draw) {
  if (!canManage(store)) return;
  root.querySelector('[data-bind-council]')?.addEventListener('click', () => {
    const eligible = store.councils.filter(c => !c._virtual && c.org_id !== org.id);
    if (!eligible.length) { toastError('لا يوجد مجلس متاح خارج هذا الكيان'); return; }
    openForm({ title: 'ارتباط بمجلس قائم', fields: [
      { name: 'cid', label: 'المجلس', type: 'select', options: eligible.map(c => ({ value:c.id, label:nm(c.name_ar) + ' · ' + (store.orgOf(c.id)?.name_ar || NO_ORG_LABEL) })) },
      { name: 'role', label: 'صفة الارتباط', type: 'select', options: Object.entries(oversightRoles).map(([value,label]) => ({ value,label })) },
      { name: 'end', label: 'ينتهي في بداية يوم (اختياري)', type: 'date' }
    ], confirmLabel: 'ربط', confirm: async d => {
      try {
        store.assertOnline('الارتباط');
        if (!eligible.some(c => c.id === d.cid) || !Object.hasOwn(oversightRoles, d.role)) throw new Error('راجع اختيار المجلس والصفة');
        if (d.end && d.end <= riyadhToday()) throw new Error('اختر تاريخاً بعد اليوم');
        if (associatedCouncils(store.full, org.id).some(r => r.council.id === d.cid && r.role === oversightRoles[d.role])) throw new Error('الارتباط قائم بهذه الصفة');
        const link = await store.actCreate('council_orgs', { id: uid('co'), council_id: d.cid, org_id: org.id, role: d.role,
          valid_from: riyadhToday(), valid_until: d.end || null, source: 'manual' });
        offerUndo('رُبط المجلس', () => store.actUpdate('council_orgs', link.id, { deleted_at: new Date().toISOString() }), draw);
        draw();
      } catch (err) { toastError(err.message); return false; }
    } });
  });
  root.querySelectorAll('[data-detach]').forEach(b => b.onclick = () => confirm({
    title: 'فك الارتباط', message: 'يبقى المجلس في موطنه مع كامل سجله ومقاعده.', confirmLabel: 'فك الارتباط',
    onConfirm: async () => {
      try {
        store.assertOnline('الارتباط');
        await store.actUpdate('council_orgs', b.dataset.detach, { deleted_at: new Date().toISOString() });
        offerUndo('فُك الارتباط', () => store.actUpdate('council_orgs', b.dataset.detach, { deleted_at: null }), draw);
        draw();
      } catch (err) { toastError(err.message); }
    }
  }));
}
