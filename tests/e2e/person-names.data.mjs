/** person-names.data.mjs — اجتماعات وورش خيالية لفحص «أسماء بلا مورد» (person-names.e2e.mjs) فوق بيانات people.data.mjs. */
import { day } from './people.data.mjs';

const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
/* في MI ولم تُستورد: المؤكد أن الاستيراد يهبط على البطاقة وأسئلتها */
export const FEED = [
  { id: 'mi_1', title: 'اجتماع خطة النمو', started_at: ago(2), duration_min: 50, provider: 'Zoom', has_summary: true, summary_preview: 'خطة الربع القادم', summary: 'ملخص خاص بالمالك', suggested_entity: { key: 'o1', confidence: 1 },
    participants: ['أبو أحمد', 'سارة', 'شركة رواد'], actions: [{ text: 'إعداد عرض النمو', owner: 'أبو أحمد' }, { text: 'مراجعة قائمة الشركاء', owner: 'سارة' }], decisions: [], transcript: 'نص خاص بالمالك' },
  { id: 'mi_2', title: 'اجتماع متابعة النمو', started_at: ago(1), duration_min: 30, provider: 'Zoom', has_summary: true, summary_preview: 'المتابعة', summary: 'ملخص', suggested_entity: { key: 'o1', confidence: 1 },
    participants: ['أبو أحمد'], actions: [], decisions: [], transcript: '' }];
export const imported = (id, title, d, x = {}) => ({ id, title, started_at: ago(d), duration_min: 30, provider: 'Zoom', has_summary: true, summary_preview: '', summary: 'ملخص', state: 'imported', entity_key: 'o1', council_id: null, portfolio_id: null, item_id: null,
  participants: [], actions: [], decisions: [], applied: {}, imported_at: ago(d), created_at: ago(d), updated_at: ago(d), ...x });
const T = (id, title, x = {}) => ({ id, title, done: false, is_new: false, source: 'mi', confidence: 'confirmed', created_at: ago(3), updated_at: ago(3), owner_id: 'local', link_level: null, link_id: null, history: [], ...x });
export const mtask = T;
export const pname = (id, source_id, heard, individual_id, x = {}) => ({ id, source: 'mi', source_id, name_key: heard, heard, individual_id, task_ids: [], created_at: ago(1), ...x });
export { day };
