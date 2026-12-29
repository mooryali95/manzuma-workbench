/**
 * person-names-model.js (v6_116): أسماء الاجتماعات والورش ← «الأفراد». نقي بلا DOM.
 * الاسم المسموع لا يُربط وحده: هنا الترشيح والجمع والحالة فقط، والقرار في person-names-actions.js للمالك.
 * الحدث: اجتماع MI المستورد ('mi', معرّفه)، والورشة المفتوحة منه جزء منه؛ وما سواها ('workshop', معرّفها).
 * لا يُستعمل هنا تشابه workshop-match-model.js: «أبو أحمد» فيه يشبه «أحمد»، وهذا خطأ في الأشخاص.
 */
import { riyadhDay } from './dates.js';

const S = (v) => (v == null ? '' : String(v)).trim();
const fold = (v) => S(v).toLowerCase().normalize('NFC').replace(/[\u064B-\u065F\u0670\u0640\u200e\u200f]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/[ىئ]/g, 'ي').replace(/ؤ/g, 'و')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const TITLE = new Set(['د', 'م', 'ا', 'دكتور', 'الدكتور', 'دكتوره', 'الدكتوره', 'مهندس', 'المهندس', 'مهندسه', 'المهندسه', 'استاذ', 'الاستاذ', 'استاذه', 'الاستاذه', 'الشيخ', 'شيخ', 'السيد', 'السيده', 'الاخ', 'الاخت', 'dr', 'mr', 'mrs', 'ms', 'eng', 'prof']);
const ORG = new Set(['شركه', 'جمعيه', 'موسسه', 'فريق', 'اداره', 'قسم', 'لجنه', 'مجلس', 'وزاره', 'هييه', 'مكتب', 'مركز', 'بنك', 'مجموعه', 'جامعه', 'نادي', 'مصرف', 'صندوق', 'company', 'team', 'group']);
const NOBODY = new Set(['الجميع', 'الكل', 'جميع', 'الفريق', 'فريق العمل', 'انا', 'نحن', 'غير محدد', 'لا يوجد', 'المتحدث', 'speaker', 'unknown', 'team', 'all', 'n a', 'tbd', 'none', 'غير معروف', 'لم يحدد']);
export const FACT = { attended: 'حضر', assigned: 'أُسند إليه', mentioned: 'ذُكر' };
export const WHY = { known: 'أكدته من قبل', card: 'من بطاقة الورشة', same: 'الاسم نفسه', part: 'جزء من الاسم' };

/* الاسم بلا لقب في أوله، لنموذج «مورد جديد» */
export function withoutTitle(v) {
  let w = nameText(v).split(' ');
  while (w.length > 1 && TITLE.has(fold(w[0]))) w = w.slice(1);
  return w.join(' ');
}
/* الاسم نصاً: من نص أو من كائن فيه اسم. البريد والفارغ ليسا اسماً، والبريد بجوار الاسم يُحذف وحده */
const raw = (v) => S(v && typeof v === 'object' ? (v.name ?? v.full_name ?? v.display_name ?? '') : v);
const noMail = (v) => raw(v).replace(/\s*[<([]?[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+[>)\]]?\s*/g, '، ').replace(/،(?:\s*،)+/g, '،');   /* فاصل مكانه: ما قبله اسم وما بعده اسم */
export function nameText(v) {
  const t = noMail(v).replace(/\s+/g, ' ').replace(/^[\s،,;؛/:|+&-]+|[\s،,;؛/:|+&-]+$/g, '');
  return /^(null|undefined|\[object Object\])$/.test(t) || t.includes('@') ? '' : t.slice(0, 200);
}
const titleOnly = (v) => fold(v).split(' ').every(w => !w || TITLE.has(w));
/* لا يُقسم عند «و»: «وائل» اسم، و«سالم وخالد» نص واحد يتجاهله المالك إن شاء. و«N/A» كله لا أحد: لا يُقسم عند «/» */
export const splitNames = (v) => (NOBODY.has(fold(noMail(v))) ? [] : noMail(v).split(/[،,;؛/+&\n\r]/).map(nameText).filter(x => x && !titleOnly(x)));
const bare = (w) => (w.length > 3 && w.startsWith('ال') ? w.slice(2) : w);
/* المفاتيح تُحسب لكل اسم في كل رسم: ذاكرة محدودة بالنص */
const memo = new Map();
export function tokens(v) {
  const id = S(v), had = memo.get(id);
  if (had) return had;
  let w = fold(id).split(' ').filter(Boolean);
  while (w.length > 1 && TITLE.has(w[0])) w = w.slice(1);
  const o = [];
  for (let i = 0; i < w.length; i++) {
    if (['ابو', 'ابا', 'ابي', 'ام'].includes(w[i]) && w[i + 1]) { o.push((w[i] === 'ام' ? 'ام' : 'ابو') + bare(w[++i])); continue; }
    if (w[i] === 'عبد' && w[i + 1]) { o.push('عبد' + w[++i]); continue; }
    if ((w[i] === 'بن' || w[i] === 'ابن' || w[i] === 'بنت') && o.length) continue;
    o.push(bare(w[i]));
  }
  if (memo.size > 5000) memo.clear();
  memo.set(id, o);
  return o;
}
export const personKey = (v) => tokens(v).join(' ');
/* 'person' يُسأل عنه، 'org' جهة، 'none' لا يُسأل عنه أبداً */
export function kindOf(v, orgKeys = new Set()) {
  const f = fold(v), k = personKey(v), w = f.split(' ');
  if (!k || titleOnly(v) || NOBODY.has(f) || /^(speaker|متحدث|المتحدث)\s*\S{0,3}$/.test(f)) return 'none';
  if (orgKeys.has(k)) return 'org';
  if (['اعضاء', 'جميع'].includes(w[0])) return 'none';
  return !ORG.has(bare(w[0])) ? 'person' : w.length === 1 ? 'none' : 'org';
}
export const orgKeysOf = (full) => new Set([...(full?.entities || []), ...(full?.orgs || [])].filter(r => !r.deleted_at).map(r => personKey(r.name_ar)).filter(Boolean));

const sub = (a, b) => { let i = 0; for (const x of b) if (x === a[i]) i++; return i === a.length; };
/* المرشحون مرتبين: { tier: 'alias'|'same'|'part'|null, people: [] } */
export function candidates(heard, people, aliasIds = []) {
  const t = tokens(heard), k = t.join(' '), live = people.filter(p => !p.deleted_at);
  const same = live.filter(p => personKey(p.name_ar) === k);
  const alias = aliasIds.map(id => live.find(p => String(p.id) === String(id))).filter(Boolean);
  const uniq = (...a) => [...new Set(a.flat())];
  const part = live.filter(p => {
    const q = tokens(p.name_ar);
    if (same.includes(p) || !q.length || q[0] !== t[0]) return false;
    return t.length <= q.length ? sub(t, q) : q.length >= 2 && sub(q, t);
  });
  const wide = t.length === 1 || !same.length ? part : [];   /* اسم من كلمة، أو ليس اسم أحد كاملاً: قد يكون لغيره أيضاً */
  if (alias.length) return { tier: 'alias', people: uniq(alias, same, wide) };
  return { tier: same.length ? 'same' : part.length ? 'part' : null, people: uniq(same, wide) };
}
/* لماذا رُشّح: بكلمات لا بنسبة */
export const whyOf = (heard, p, { known = [], cards = [] } = {}) => (known.includes(S(p.id)) ? WHY.known : cards.includes(S(p.id)) ? WHY.card : personKey(p.name_ar) === personKey(heard) ? WHY.same : WHY.part);
/* المتشابهون في الاسم يُميَّزون بالمسمى، وإلا بالمعرّف */
export function labelOf(p, people) {
  const key = personKey(p.name_ar), twins = (people || []).filter(x => !x.deleted_at && S(x.id) !== S(p.id) && personKey(x.name_ar) === key);
  if (!twins.length) return S(p.name_ar);
  const job = S(p.job_title);
  return `${S(p.name_ar)} · ${job && !twins.some(x => S(x.job_title) === job) ? job : p.id}`;
}

/* ─── المهام وتوالي تكرارها ─── */
const mine = (t, me) => t && !t.deleted_at && (t.owner_id == null || String(t.owner_id) === String(me));
function taskIndex(tasks) {
  const byId = new Map(), next = new Map();
  for (const t of tasks || []) {
    byId.set(S(t.id), t);
    for (const h of t.history || []) if (h?.next_of != null) (next.get(S(h.next_of)) || next.set(S(h.next_of), []).get(S(h.next_of))).push(S(t.id));
  }
  return { byId, next };
}
export function chain(tasks, ids, ix = taskIndex(tasks)) {
  const out = [...new Set((ids || []).map(S))];
  for (let i = 0; i < out.length; i++) for (const n of ix.next.get(out[i]) || []) if (!out.includes(n)) out.push(n);
  return out;
}

/* ─── الأحداث الحية وما ورد فيها ─── */
export function liveEvents(full, miRows) {
  const m = new Map();
  for (const r of miRows || []) if (!r.deleted_at && r.state === 'imported') m.set('mi:' + r.id, { source: 'mi', source_id: S(r.id), title: S(r.title), mi: r, ws: [] });
  for (const w of full?.workshops || []) if (!w.deleted_at) {
    const k = w.mi_meeting_id ? 'mi:' + w.mi_meeting_id : 'workshop:' + w.id;
    if (!m.has(k)) m.set(k, { source: w.mi_meeting_id ? 'mi' : 'workshop', source_id: S(w.mi_meeting_id || w.id), title: S(w.title), mi: null, ws: [] });
    m.get(k).ws.push(w);
  }
  const council = (id) => (full?.councils || []).find(c => S(c.id) === S(id));
  for (const [ek, e] of m) {
    const w = e.ws[0], r = e.mi;
    e.ek = ek;
    e.date = riyadhDay(r?.started_at || w?.held_on || w?.created_at) || '';
    e.since = Date.parse(r?.imported_at || w?.created_at || '') || 0;   /* متى وصل إلى القائمة */
    e.orgId = S((r?.entity_key && r.entity_key !== 'general' ? r.entity_key : null) ?? council(r?.council_id)?.org_id ?? w?.org_id ?? council(w?.council_id)?.org_id) || null;
    e.href = r ? `#workshops?sub=mi&mid=${encodeURIComponent(r.id)}` : `#workshop?id=${encodeURIComponent(w.id)}`;
  }
  return m;
}
const newest = (rows) => [...rows].sort((a, b) => S(b.created_at).localeCompare(S(a.created_at)));
/* rows: قرارات المالك. مدخل لكل (حدث، مفتاح). الأحدث من صفوف المفتاح الواحد هو القرار، والباقي في extra */
export function heardNames(full, miRows, rows, orgKeys = new Set(), events = liveEvents(full, miRows)) {
  const people = (full.individuals || []).filter(p => !p.deleted_at), liveP = new Set(people.map(p => S(p.id))), out = [];
  const byEv = new Map();
  for (const r of rows || []) {
    const k = `${r.source}:${r.source_id}`;
    if (events.has(k)) (byEv.get(k) || byEv.set(k, []).get(k)).push({ ...r, key: personKey(r.heard) });
  }
  for (const [ek, e] of events) {
    const names = new Map();
    const at = (n) => {
      const key = personKey(n), kind = kindOf(n, orgKeys);
      if (kind === 'none') return null;
      if (!names.has(key)) names.set(key, { ek, event: e, title: e.title, date: e.date, orgId: e.orgId, key, kind, heard: n, facts: new Set(), work: [], cardPeople: [] });
      return names.get(key);
    };
    for (const p of e.mi?.participants || []) for (const n of splitNames(p)) at(n)?.facts.add(FACT.attended);
    (e.mi?.actions || []).forEach((a, i) => {
      const ns = splitNames(a.owner);
      for (const n of ns) {
        const x = at(n);
        if (!x) continue;
        x.facts.add(FACT.assigned);
        x.work.push({ text: S(a.text), titles: [S(a.text)], q: fold(a.text), two: ns.length > 1, mi: i, tasks: [e.mi.applied?.a?.[i]].filter(Boolean).map(S) });
      }
    });
    for (const w of e.ws) for (const c of w.cards || []) {
      if (c.state === 'dropped') continue;
      if (c.col === 'people') for (const n of splitNames(c.title)) {
        const x = at(n);
        if (!x) continue;
        x.facts.add(FACT.mentioned);
        if (c.result?.table === 'individuals') x.cardPeople.push(S(c.result.id));
      }
      if (c.col === 'tasks') {
        const ns = splitNames(c.owner);
        for (const n of ns) {
          const x = at(n);
          if (!x) continue;
          x.facts.add(FACT.assigned);
          /* بطاقة منسوخة من تكليف الاجتماع: سطر واحد فيه مهمتا النسختين */
          const ids = c.result?.table === 'tasks' ? [S(c.result.id)] : [], dup = x.work.find(k => k.q === fold(c.quote || c.title) && !k.card && k.two === (ns.length > 1));
          if (dup) { dup.card = true; dup.titles.push(S(c.title)); dup.tasks.push(...ids); }
          else x.work.push({ text: S(c.title), titles: [S(c.title)], q: fold(c.quote || c.title), two: ns.length > 1, card: true, tasks: ids });
        }
      }
    }
    for (const x of names.values()) {
      const mineRows = newest((byEv.get(ek) || []).filter(r => r.key === x.key));
      x.row = mineRows[0] || null;
      x.extra = mineRows.slice(1);
      x.state = x.row && x.row.individual_id == null ? 'ignored' : x.row && liveP.has(S(x.row.individual_id)) ? 'linked' : 'open';
      out.push(x);
    }
  }
  const live = [...byEv.values()].flat();
  for (const x of out) {
    const same = newest(live.filter(r => r.key === x.key && r !== x.row && !x.extra.includes(r)));
    x.known = [...new Set(same.map(r => S(r.individual_id)).filter(i => liveP.has(i)))];
    x.cardPeople = [...new Set(x.cardPeople)].filter(i => liveP.has(i));
    x.alias = [...new Set([...x.known, ...x.cardPeople])];
    if (x.state !== 'open') continue;
    x.cand = candidates(x.heard, people, x.alias);
    /* التجاهل يُحمل إلى ما وصل بعده وحده: ما كان على القائمة ولم يشمله الجواب يبقى سؤالاً */
    const late = !x.event.since || same.some(r => !(x.event.since <= Date.parse(r.created_at)));
    if (x.kind === 'person' && !x.row && !x.cand.people.length && same.length && same.every(r => r.individual_id == null) && late) { x.state = 'ignored'; x.carried = true; }
  }
  return out;
}

/* القائمة: بطاقة لكل اسم بأحداثه، الأحدث أولاً. الدلاء: تنتظر · جهات · متجاهَلة */
export function nameGroups(entries, people = []) {
  const out = { open: [], orgs: [], ignored: [] };
  for (const [bucket, keep] of [['open', x => x.state === 'open' && x.kind === 'person'], ['orgs', x => x.state === 'open' && x.kind === 'org'], ['ignored', x => x.state === 'ignored']]) {
    const m = new Map();
    for (const x of entries) if (keep(x)) (m.get(x.key) || m.set(x.key, []).get(x.key)).push(x);
    for (const [key, xs] of m) {
      xs.sort((a, b) => S(b.date).localeCompare(S(a.date)) || a.ek.localeCompare(b.ek));
      const known = [...new Set(xs.flatMap(x => x.known))], cards = [...new Set(xs.flatMap(x => x.cardPeople))], heard = xs[0].heard;
      out[bucket].push({ key, heard, kind: xs[0].kind, entries: xs, date: xs[0].date, known, cards, people: bucket === 'open' ? candidates(heard, people, [...known, ...cards]).people : [] });
    }
    out[bucket].sort((a, b) => S(b.date).localeCompare(S(a.date)) || a.heard.localeCompare(b.heard, 'ar'));
  }
  return out;
}

/* ─── ما ينتقل وما يعود ─── */
const shared = (t) => t.follow_council_id != null || !!t.follow_work;
/* ما ينقله الربط: نصي، كتبه المالك، واسمه هو الاسم المسموع (أو فارغ في مهمة مشاركة وعنوانها هو التكليف).
   ومن رُبط به الاسم ثم حُذف: مهام ذلك الربط الباقية عليه تنتقل أيضاً */
export function tasksToMove(full, x, me) {
  const T = full.tasks || [], ix = taskIndex(T), out = x.state === 'open' && x.row ? tasksToReturn(full, x.row, me).map(r => r.task) : [];
  for (const w of x.work) if (!w.two) for (const id of chain(T, w.tasks, ix)) {
    const t = ix.byId.get(id);
    if (mine(t, me) && t.assignee_individual_id == null && !out.includes(t)
      && (S(t.assignee) ? personKey(nameText(t.assignee)) === x.key : shared(t) && w.titles.some(k => fold(k.slice(0, 300)) === fold(t.title)))) out.push(t);
  }
  return out;
}
/* ما يعيده «ليس هو»: ما نقله هذا الربط وما زال على الفرد نفسه */
export function tasksToReturn(full, row, me) {
  const T = full.tasks || [], ix = taskIndex(T);
  return chain(T, row.task_ids || [], ix).map(id => ix.byId.get(id)).filter(t => mine(t, me) && row.individual_id != null && S(t.assignee_individual_id) === S(row.individual_id))
    .map(t => ({ id: t.id, task: t, patch: { assignee: shared(t) ? null : row.heard, assignee_individual_id: null, share_person_id: null } }));
}
/* مهام نصية من حدث حي: 'ask' اسمها ينتظر جواباً، 'off' أجاب المالك عن الاسم ولم تُنقل */
export function heldTasks(full, entries, me) {
  const m = new Map(), T = full.tasks || [], ix = taskIndex(T);
  for (const x of entries) if (x.kind === 'person') for (const w of x.work) for (const id of chain(T, w.tasks, ix)) {
    const t = ix.byId.get(id);
    if (mine(t, me) && t.assignee_individual_id == null && personKey(nameText(t.assignee)) === x.key) m.set(id, x.state === 'open' ? 'ask' : 'off');
  }
  return m;
}

/* ─── تبويب «الاجتماعات» في ملف الفرد: مدخل واحد لكل حدث ─── */
export const WORK_STATE = { open: 'مفتوحة', done: 'أُنجزت', none: 'لم تُعتمد بعد', gone: 'حُذفت من المهام', other: 'مع غيره', unseen: 'لا تظهر في مهامك' };
function workState(w, person, T, ix) {
  if (!w.tasks.length) return 'none';
  const all = chain(T, w.tasks, ix).map(id => ix.byId.get(id)), live = all.filter(t => t && !t.deleted_at);
  /* مهمة اعتمدها غيرك من الورشة وأبقاها لنفسه لا تصلك: ليست محذوفة */
  if (!live.length) return w.card && w.mi == null && !all.some(Boolean) ? 'unseen' : 'gone';
  const his = live.filter(t => S(t.assignee_individual_id) === S(person));
  return !his.length ? 'other' : his.some(t => !t.done) ? 'open' : 'done';
}
export function profileMeetings(entries, rows, personId, { tasks = [], events = new Map() } = {}) {
  const ix = taskIndex(tasks), by = new Map(), id = S(personId);
  const add = (ek, e) => by.get(ek) || by.set(ek, { ek, event: e, title: e.title, date: e.date, orgId: e.orgId, facts: new Set(), names: [], work: [] }).get(ek);
  for (const x of entries) if (x.state === 'linked' && S(x.row.individual_id) === id) {
    const o = add(x.ek, x.event);
    x.facts.forEach(f => o.facts.add(f));
    o.names.push({ heard: x.heard, row: x.row });
    for (const w of x.work) o.work.push({ text: w.text, state: workState(w, id, tasks, ix) });
  }
  /* الاسم رُبط ثم غاب عن نسخة الاجتماع الحالية */
  const seen = new Set(entries.map(x => `${x.ek}|${x.key}`));
  for (const r of newest(rows || [])) {
    const ek = `${r.source}:${r.source_id}`, k = `${ek}|${personKey(r.heard)}`;
    if (!events.has(ek) || seen.has(k)) continue;
    seen.add(k);
    if (S(r.individual_id) === id) add(ek, events.get(ek)).names.push({ heard: r.heard, row: r, gone: true });
  }
  return [...by.values()].sort((a, b) => S(b.date).localeCompare(S(a.date)) || a.ek.localeCompare(b.ek));
}
