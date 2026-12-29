/**
 * responsible.js (v6_115): مسؤول واحد للعمل في كل الصفحات. قارئ واحد وكاتب واحد، ونقي بلا DOM.
 * قبل الترحيل كانت الصفحات تقرأ orbit_owner أو owner كل واحدة بترتيبها؛ فبلا الميزة تبقى كل صفحة كما كانت (legacy).
 */
import { sharingOn } from './task-core.js';

const S = (v) => (v == null ? '' : String(v));
const live = (full, id) => (id == null ? null : (full?.individuals || []).find(p => S(p.id) === S(id) && !p.deleted_at) || null);

/* { id, name }: الفرد الحي بمعرّفه، وإلا الاسم المكتوب قديماً بلا معرّف، وإلا null */
export function responsibleOf(full, item) {
  const p = live(full, item?.responsible_id);
  if (p) return { id: S(p.id), name: p.name_ar || '' };
  const name = S(item?.orbit_owner).trim() || S(item?.owner).trim();
  return name ? { id: null, name } : null;
}
/* الاسم للعرض والفرز والفلتر. legacy: ما كانت الصفحة تعرضه قبل الميزة */
export const responsibleName = (full, item, legacy = '') => (sharingOn(full) ? responsibleOf(full, item)?.name || '' : legacy);
/* للمدار والهيكل وفلاترهما: كانت تقرأ مسؤول المدار وحده */
export const ownerIn = (store) => (raw) => responsibleName(store.full, raw, raw?.orbit_owner);
/* الأعمدة الثلاثة معاً، ويخرج من الفريق */
export function responsiblePatch(person, item = null) {
  return { responsible_id: person ? S(person.id) : null, orbit_owner: person?.name_ar || null, owner: person?.name_ar || null,
    ...(person && (item?.team_ids || []).some(id => S(id) === S(person.id)) ? { team_ids: item.team_ids.filter(id => S(id) !== S(person.id)) } : {}) };
}
/* الفريق: من بقي حياً من team_ids، بلا المسؤول */
export const teamOf = (full, item) => [...new Set((item?.team_ids || []).map(S))].filter(id => id !== S(item?.responsible_id)).map(id => live(full, id)).filter(Boolean);
/* خيارات القائمة: الأفراد الأحياء، والمتشابهون بمعرّفاتهم */
export function peopleOptions(full, empty = 'بلا مسؤول') {
  const rows = (full?.individuals || []).filter(p => !p.deleted_at && p.name_ar).sort((a, b) => a.name_ar.localeCompare(b.name_ar, 'ar')), n = new Map();
  for (const p of rows) n.set(p.name_ar.trim(), (n.get(p.name_ar.trim()) || 0) + 1);
  return [...(empty == null ? [] : [{ value: '', label: empty }]), ...rows.map(p => ({ value: S(p.id), label: n.get(p.name_ar.trim()) > 1 ? `${p.name_ar} · ${p.id}` : p.name_ar }))];
}

/* حقل «المسؤول» في نماذج الأعمال: قائمة من الموارد، والاسم القديم بلا معرّف يبقى كما هو ما لم يُختر غيره.
   بلا الميزة: الحقل النصي كما كان (legacy). ownerPatch يحوّل ما اختير إلى الأعمدة، و{} حين لا تغيير */
export const OLD = '@old';
export const oldOption = (name) => ({ value: OLD, label: `${name} (اسم قديم)` });
export function ownerField(full, item = null, legacy = {}) {
  const field = { name: 'owner', label: 'المسؤول (اختياري)' };
  if (!sharingOn(full)) return { ...field, ...legacy };
  const o = ownerOptions(full, item);
  return { ...field, type: 'select', value: o.value, options: o.options, ...(o.value === OLD ? { help: 'اسم مكتوب قديماً. اختره من الموارد ليرتبط به.' } : {}) };
}
export function ownerOptions(full, item = null) {
  const now = item ? responsibleOf(full, item) : null, old = now && now.id == null;
  return { value: old ? OLD : now?.id || '', options: [...(old ? [oldOption(now.name)] : []), ...peopleOptions(full)] };
}
export function ownerPatch(full, value, item = null) {
  if (!sharingOn(full)) return { owner: value || null };
  const v = S(value), now = item ? responsibleOf(full, item) : null;
  if (v === OLD || v === S(now?.id) && (v || !now)) return {};
  const p = v ? live(full, v) : null;
  return v && !p ? {} : responsiblePatch(p, item);
}
