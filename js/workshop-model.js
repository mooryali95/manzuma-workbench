/**
 * workshop-model.js · نموذج نقي لـ«ورشة العمل الذكية» (W1) — tests/workshop-model.test.mjs
 * الورشة: عنوان وتاريخ وجهة، ونص (محضر ملصوق أو نص ملف أو محضر اجتماع MI)، وبطاقات في ستة أعمدة (W2: «الأشخاص»).
 * البطاقة: مقترحة ← معتمدة (لها نتيجة في المنصة) أو مُسقطة. لا يدخل شيء المنصة إلا بالاعتماد.
 */
const S = (v) => (v == null ? '' : String(v));
export const norm = (t) => S(t).toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/^(ال)/, '').replace(/\s+/g, ' ').trim();

export const WS_COLS = [
  { key: 'entities',  label: 'الجهات',              icon: '🏢', hint: 'شركات وجمعيات وجهات ذُكرت' },
  { key: 'works',     label: 'المشاريع والمبادرات', icon: '📁', hint: 'أعمال قائمة أو جديدة' },
  { key: 'ideas',     label: 'الأفكار والأطر',      icon: '💡', hint: 'أطر تتحول لاحقاً إلى مبادرة أو مشروع' },
  { key: 'decisions', label: 'القرارات',            icon: '⚖️', hint: 'تُسجَّل على عمل' },
  { key: 'tasks',     label: 'المهام',              icon: '✅', hint: 'تكليفات بمسؤول وتاريخ' },
  { key: 'people',    label: 'الأشخاص',             icon: '👤', hint: 'أشخاص ذُكروا؛ يُطابَقون مع الموارد' }
];
export const COL_KEYS = WS_COLS.map(c => c.key);
export const colOf = (k) => WS_COLS.find(c => c.key === k) || null;
export const CARD_STATES = { proposed: 'مقترحة', approved: 'معتمدة', dropped: 'مُسقطة' };

export function newWorkshop({ id, title = '', held_on = '', org_id = null, council_id = null, source = 'manual' } = {}) {
  return { id, title: S(title).trim() || 'ورشة بلا عنوان', held_on: held_on || null, org_id: org_id || null, council_id: council_id || null,
    status: 'draft', source, mi_meeting_id: null, summary: '', body: '', files: [], cards: [] };
}
export function newCard(col, { id, title = '', note = '', quote = '', owner = null, due = null } = {}) {
  if (!COL_KEYS.includes(col)) throw new Error('عمود غير معروف');
  const t = S(title).trim() || S(quote).trim().slice(0, 120);
  if (!t) throw new Error('اكتب عنوان البطاقة');
  return { id, col, title: t.slice(0, 300), note: S(note).trim(), quote: S(quote).trim().slice(0, 1000), owner: owner || null,
    due: /^\d{4}-\d{2}-\d{2}$/.test(S(due)) ? due : null, state: 'proposed', result: null, sort: 0 };
}
/* وسم الورشة على كل بطاقة وكل ما يولد منها */
export const workshopTag = (ws = {}, orgName = '') => ['ورشة ' + S(ws.title).trim(), S(ws.held_on), orgName].filter(Boolean).join(' · ');

export const cardsIn = (cards = [], col) => cards.filter(c => c.col === col).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
/* نقل بطاقة إلى عمود (وقبل بطاقة اختيارياً)، وإعادة الترقيم؛ المعتمدة لا تنتقل (نتيجتها من نوع عمودها) */
export function moveCard(cards = [], id, col, beforeId = null) {
  const c = cards.find(x => x.id === id);
  if (!c || !COL_KEYS.includes(col)) return cards;
  if (c.state === 'approved' && c.col !== col) throw new Error('البطاقة معتمدة؛ أعد فتحها قبل نقلها');
  const rest = cards.filter(x => x.id !== id);
  const target = cardsIn(rest, col);
  const at = beforeId ? target.findIndex(x => x.id === beforeId) : -1;
  target.splice(at < 0 ? target.length : at, 0, { ...c, col });
  const order = new Map(target.map((x, i) => [x.id, i]));
  return [...rest.filter(x => x.col !== col), ...target].map(x => order.has(x.id) ? { ...x, sort: order.get(x.id) } : x);
}
export const patchCard = (cards = [], id, patch = {}) => cards.map(c => c.id === id ? { ...c, ...patch } : c);
export const addCard = (cards = [], card) => [...cards, { ...card, sort: cardsIn(cards, card.col).length }];
export const removeCard = (cards = [], id) => cards.filter(c => c.id !== id);

export function wsCounts(ws = {}) {
  const cards = ws.cards || [];
  const by = Object.fromEntries(COL_KEYS.map(k => [k, cards.filter(c => c.col === k && c.state !== 'dropped').length]));
  return { ...by, total: cards.filter(c => c.state !== 'dropped').length, approved: cards.filter(c => c.state === 'approved').length,
    proposed: cards.filter(c => c.state === 'proposed').length };
}

/* من اجتماع MI مستورد: الملخص والنص، والقرارات والتكليفات بطاقاتٍ مقترحة */
export function fromMiMeeting(row = {}, makeId = (i) => 'wc_' + i) {
  let i = 0;
  const cards = [
    ...(row.decisions || []).filter(d => S(d.text).trim()).map(d => newCard('decisions', { id: makeId(i++), title: d.text, quote: d.text })),
    ...(row.actions || []).filter(a => S(a.text).trim()).map(a => newCard('tasks', { id: makeId(i++), title: a.text, quote: a.text, owner: a.owner, due: a.due }))
  ];
  const sorted = COL_KEYS.flatMap(k => cards.filter(c => c.col === k).map((c, n) => ({ ...c, sort: n })));
  return { title: S(row.title), held_on: S(row.started_at).slice(0, 10) || null, summary: S(row.summary), body: S(row.transcript), cards: sorted,
    source: 'mi', mi_meeting_id: S(row.id) || null };
}
/* اقتراح من النص: النقاط («- » أو «• ») تحت عنوان يدل على عمود تذهب إليه، والبقية أفكار. لا تكرار لما في اللوحة */
const HEAD = [[/جهات|شركات|جمعيات|شركاء/, 'entities'], [/مشاريع|مبادرات|أعمال/, 'works'], [/قرار/, 'decisions'], [/مهام|تكليف|إجراءات|متابعة/, 'tasks'], [/أفكار|أطر|مقترحات/, 'ideas'], [/أشخاص|الحضور|أسماء/, 'people']];
export function suggestFromText(text = '', existing = [], makeId = (i) => 'ws_' + i) {
  const seen = new Set(existing.map(c => c.col + '|' + norm(c.title)));
  let col = 'ideas', i = 0; const out = [];
  for (const raw of S(text).split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const h = line.replace(/^#{1,4}\s*/, '').replace(/[:：]\s*$/, '');
    if (/^#{1,4}\s/.test(line) || (/[:：]\s*$/.test(line) && h.length < 40)) { col = (HEAD.find(([re]) => re.test(h)) || [null, 'ideas'])[1]; continue; }
    const m = line.match(/^[-•·*]\s+(.+)$/) || line.match(/^\d+[.)-]\s+(.+)$/);
    if (!m) continue;
    const t = m[1].trim(); const k = col + '|' + norm(t);
    if (seen.has(k) || t.length < 3) continue;
    seen.add(k); out.push(newCard(col, { id: makeId(i++), title: t, quote: t }));
  }
  return out;
}
/* الجهة: مطابقة بالاسم المطبَّع (منع التكرار) */
export function matchEntity(entities = [], name = '') {
  const n = norm(name);
  if (!n) return null;
  return entities.find(e => !e.deleted_at && (norm(e.name_ar) === n || norm(e.name) === n)) || null;
}
/* العمل: مطابقة تقريبية بالاسم لاقتراح «اربط بالموجود» */
export function matchWork(works = [], name = '') {
  const n = norm(name);
  if (!n) return null;
  return works.find(w => norm(w.name) === n) || works.find(w => norm(w.name).length > 3 && (n.includes(norm(w.name)) || norm(w.name).includes(n))) || null;
}
/* ملخص الورشة النصي (للنسخ والطباعة) */
export function summaryText(ws = {}, { orgName = '', date = '', resultName = () => '' } = {}) {
  const lines = [`ورشة: ${S(ws.title)}`, [date, orgName].filter(Boolean).join(' · '), ''];
  if (S(ws.summary).trim()) lines.push('الملخص:', S(ws.summary).trim(), '');
  for (const c of WS_COLS) {
    const cards = cardsIn(ws.cards || [], c.key).filter(x => x.state !== 'dropped');
    if (!cards.length) continue;
    lines.push(`${c.label} (${cards.length}):`);
    for (const x of cards) lines.push(`- ${x.title}${x.state === 'approved' ? ` ← ${resultName(x) || 'معتمدة'}` : ' (مقترحة)'}`);
    lines.push('');
  }
  return lines.join('\n').trim();
}
export function filterWorkshops(rows = [], { q = '', org = '', status = '' } = {}) {
  const nq = norm(q);
  return rows.filter(w => !w.deleted_at && (!org || S(w.org_id) === S(org)) && (!status || w.status === status)
    && (!nq || norm(w.title).includes(nq) || norm(w.summary).includes(nq) || (w.cards || []).some(c => norm(c.title).includes(nq))))
    .sort((a, b) => S(b.held_on).localeCompare(S(a.held_on)) || S(b.created_at).localeCompare(S(a.created_at)));
}
export const TEXT_EXT = /\.(txt|md|vtt|srt|csv)$/i;
/* نص ملف ترجمة/محضر: يُزال توقيت VTT/SRT */
export function cleanTranscript(name = '', text = '') {
  if (!/\.(vtt|srt)$/i.test(name)) return S(text);
  return S(text).split('\n').filter(l => !/^WEBVTT|^\d+$|-->/.test(l.trim())).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* مكتبة الأرشيف: الورش المنتهية بطاقاتٍ للقراءة (تُفتح في صفحتها) */
export function workshopEntries(full = {}) {
  const org = (id) => (full.orgs || []).find(o => S(o.id) === S(id));
  return (full.workshops || []).filter(w => !w.deleted_at && w.status === 'done').map(w => {
    const cards = (w.cards || []).filter(c => c.state !== 'dropped');
    const text = [S(w.summary), ...WS_COLS.map(k => { const l = cards.filter(c => c.col === k.key); return l.length ? `${k.label}:\n${l.map(c => '- ' + c.title).join('\n')}` : ''; })].filter(Boolean).join('\n\n');
    return { key: `ws:${w.id}`, tb: 'workshops', id: S(w.id), kind: 'workshop', name: S(w.title) || 'ورشة', text, excerpt: text.replace(/\s+/g, ' ').slice(0, 180),
      orgId: w.org_id && org(w.org_id) ? S(w.org_id) : '__none', orgName: S(org(w.org_id)?.name_ar) || 'بلا كيان', councilName: '', portfolioName: '',
      date: S(w.held_on || w.updated_at).slice(0, 10), batch: null, children: [],
      counts: { phases: 0, milestones: 0, tasks: cards.filter(c => c.col === 'tasks').length, decisions: cards.filter(c => c.col === 'decisions').length, works: cards.filter(c => c.col === 'works' || c.col === 'ideas').length },
      parentTb: null, readOnly: true, href: `#workshop?id=${encodeURIComponent(w.id)}` };
  });
}
