/**
 * remote-sim.js
 * «خادم» محاكى للوضع المحلي (BACKEND === 'local') كي يُختبر طابور الكتابة دون اتصال:
 *  • القراءة (loadAll…) تعمل دائماً (التخزين محلي).
 *  • الكتابة وfetchRow ترمي TypeError('Failed to fetch') حين navigator.onLine = false
 *    أو localStorage['mw-remote-down'] === '1' (خطاف الاختبار).
 *  • كل كتابة ناجحة تُسجَّل في localStorage['mw-remote-log'] (يشترك فيه كل التبويبات) للتحقق من الترتيب.
 */

const WRITES = new Set(['create', 'update', 'remove', 'upsertOrder', 'addMember', 'removeMember', 'addFormationEntity',
  'removeFormationEntity', 'recordDecision', 'purge', 'setSetting', 'mergeCouncils', 'fetchRow', 'findDecision', 'findDefaultLine', 'importSnapshot', 'saveFinance', 'fetchFinance',
  /* v6.90 (م6): اللقطات وخطوط الأساس كتابات على الخادم */
  'captureSnapshot', 'captureSnapshotQueued', 'proposeBaseline', 'approveBaseline', 'rejectBaseline', 'setVarianceTolerance',
  'savePersonContact', 'linkAccount', 'unlinkAccount', 'addPersonIn', 'personContact', 'personNames', 'savePersonNames', 'removePersonNames',
  'importLegacyBaselines', 'backfillSnapFin', 'sealSnapHealth']);
const LOG = 'mw-remote-log';

export function remoteDown() {
  try { if (typeof navigator !== 'undefined' && navigator.onLine === false) return true; return localStorage.getItem('mw-remote-down') === '1'; }
  catch { return false; }
}
function log(op, a) {
  if (['fetchRow', 'findDecision', 'findDefaultLine'].includes(op)) return;
  try {
    const l = JSON.parse(localStorage.getItem(LOG) || '[]');
    l.push({ op, table: typeof a[0] === 'string' ? a[0] : null, id: a[0] && typeof a[1] !== 'object' ? String(a[1] ?? '') : (a[1]?.id ?? null), at: Date.now() });
    localStorage.setItem(LOG, JSON.stringify(l.slice(-200)));
  } catch { /* لا شيء */ }
}

export function remoteSim(local, { delay = 0 } = {}) {
  return new Proxy(local, {
    get(t, p) {
      const v = t[p];
      if (typeof v !== 'function') return v;
      if (!WRITES.has(p)) return v.bind(t);
      return async (...a) => {
        if (delay) await new Promise(r => setTimeout(r, delay));
        if (remoteDown()) throw new TypeError('Failed to fetch');
        const r = await v.apply(t, a);
        log(p, a);
        return r;
      };
    }
  });
}
