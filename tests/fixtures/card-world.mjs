/**
 * tests/fixtures/card-world.mjs · خادم «البطاقات» مصغّر في الذاكرة، بقواعد wb_card_write التي يراها الرابط (v6_119، أو v6_118 بـ old).
 * يشغّل به card-store.test.mjs وفحوص المتصفح. ليس بديلاً عن القاعدة: العقد يُفحص عليها في tests/sql/card-contract.mjs.
 */
const MANY = ['members', 'dates', 'list'], clean = (x) => { const t = String(x ?? '').replace(/[ \t]+/g, ' ').trim(); return t || undefined; };
const refuse = (code, error) => { throw Object.assign(new Error(error), { code }); };

export function cardServer({ person = 'سالم التجريبي', today, until = '2027-12-31', cards, old = false, clock = () => Date.now() }) {
  const S = { cards: structuredClone(cards), updates: {}, keys: new Map(), entries: {}, last: 0 };
  const stamp = () => { S.last = Math.max(clock(), S.last + 1); return new Date(S.last).toISOString(); };
  for (const c of S.cards) { S.updates[c.id] = (c.updates || []).map(u => ({ ...u })); for (const r of c.reqs) { S.entries[r.id] = (r.entries || []).map(e => ({ by: e.mine === false ? 'غيره' : person, ...e })); delete r.entries; } }
  const cardOf = (id) => S.cards.find(c => c.id === id), reqOf = (id) => S.cards.flatMap(c => c.reqs).find(r => r.id === id), live = (r) => S.entries[r].filter(e => e.state !== 'withdrawn');
  const withdraw = (e) => { Object.assign(e, { state: 'withdrawn' }); for (const k of ['name', 'title', 'org', 'text', 'time', 'on', 'choice', 'offer', 'ok']) delete e[k]; };

  function write(card, by, body, key, channel = 'link') {
    const c = cardOf(card); if (!c) refuse('stale', 'تغيّرت بطاقاتك. حدّث الصفحة ثم أرسل');
    const skipped = [], recs = {}, at = stamp(), skip = (e, r, why) => skipped.push(old ? { entry: e.id } : { entry: e.id, req: r.id, why });
    for (const e of body.entries || []) if (!c.reqs.some(r => r.id === e.req)) refuse('stale', 'أحد المطلوبات لم يعد في البطاقة. حدّث الصفحة');
    let gate = null;
    if (body.gate) { const g = c.gates.find(x => x.id === body.gate.id); if (!g) refuse('stale', 'هذه البوابة لم تعد في البطاقة. حدّث الصفحة'); if (g.status === 'completed') skipped.push(old ? { gate: g.id } : { gate: g.id, why: 'closed' }); else { g.reported_on = today; gate = { gate: g.name, gate_on: body.gate.on, evidence: clean(body.gate.evidence), gate_state: 'pending' }; } }
    for (const e of body.entries || []) {
      const r = c.reqs.find(x => x.id === e.req), all = S.entries[r.id], cur = all.find(x => x.id === e.id), rec = () => { recs[r.id] ??= { req: r.id, title: r.title, kind: r.kind, ...(MANY.includes(r.kind) ? { n: 0 } : {}) }; if (MANY.includes(r.kind)) recs[r.id].n++; };
      if (r.kind === 'list' && 'closed' in e) { r.closed = !!e.closed; recs[r.id] ??= { req: r.id, title: r.title, kind: r.kind, n: 0 }; continue; }
      const stageOnly = r.kind === 'members' && cur && !('name' in e) && 'stage' in e && !e.remove;
      if (stageOnly && cur.by === by && ['proposed', 'returned', 'confirmed'].includes(cur.state)) { cur.stage = e.stage || 'named'; if (!old && 'org' in e) { if (clean(e.org)) cur.org = clean(e.org); else delete cur.org; } recs[r.id] ??= { req: r.id, title: r.title, kind: r.kind, stages: 1 }; continue; }
      if (cur && (cur.by !== by || ['confirmed', 'unchosen', 'withdrawn'].includes(cur.state))) { if (cur.state === 'withdrawn' && e.remove) continue; skip(e, r, cur.by !== by ? 'taken' : cur.state === 'confirmed' ? 'confirmed' : 'closed'); continue; }
      if (r.kind === 'dates' && live(r.id).some(x => x.state === 'confirmed')) { skip(e, r, 'chosen'); continue; }
      if (e.remove) { if (cur) { withdraw(cur); rec(); } continue; }
      /* A5: سطر جديد فوق سطر غيره: الحقل الغائب يُؤخذ منه، والفارغ يُمسح · A6: اليوم الماضي يُرفض إن تغيّر */
      const from = cur || (!old && ['place', 'docs'].includes(r.kind) ? all.filter(x => x.by !== by && ['recorded', 'returned'].includes(x.state)).at(-1) : null);
      const val = {}, take = (k, v = clean(e[k])) => { if (v) val[k] = v; }, need = (x, t) => { if (!x) refuse('invalid', t); };
      if (r.kind === 'members') { take('name'); take('title'); if (!old) take('org'); val.stage = e.stage || 'named'; need(val.name, 'اكتب اسم العضو'); }
      else if (r.kind === 'dates') { take('on'); take('text'); need(val.on, 'اختر اليوم المقترح'); need(val.on >= today, 'اليوم المقترح مضى. اختر يوماً قادماً'); if (!old) { if ('offer' in e) take('offer'); else if (cur?.on === val.on) take('offer', cur.offer); } }
      else if (r.kind === 'list') { take('name'); take('text'); need(val.name, 'اكتب الاسم'); }
      else if (r.kind === 'place') { take('time', 'time' in e ? clean(e.time) : from?.time); take('text', 'text' in e || cur ? clean(e.text) : from?.text); need(val.time || val.text, 'اكتب الوقت أو المكان'); }
      else if (r.kind === 'docs') { take('on', 'on' in e ? clean(e.on) : from?.on); take('text', 'text' in e || cur ? clean(e.text) : from?.text); need(val.on || val.text, 'اكتب من يجهّز الوثائق أو متى تكون جاهزة'); need(!val.on || val.on >= today || val.on === from?.on, 'اليوم الذي تكون فيه الوثائق جاهزة مضى. اختر يوماً قادماً'); }
      else if (r.kind === 'decision' && !old && ('choice' in e || cur?.choice)) { take('choice', 'choice' in e ? clean(e.choice) : cur.choice); take('text'); if (val.choice !== 'waiting') { take('on', 'on' in e ? clean(e.on) : val.choice === cur?.choice ? cur.on : undefined); need(val.on, 'اختر يوم القرار'); } }
      else if (r.kind === 'date') { take('on'); need(val.on, 'اختر تاريخاً صحيحاً'); } else if (r.kind !== 'tick') { take('text'); need(val.text, `اكتب «${r.title}»`); }
      if (!MANY.includes(r.kind)) for (const x of all) if (x.id !== e.id && ['recorded', 'returned'].includes(x.state)) withdraw(x);
      const row = { id: e.id, by, state: ['members', 'dates'].includes(r.kind) ? 'proposed' : 'recorded', ...val };
      if (cur) { for (const k of Object.keys(cur)) delete cur[k]; Object.assign(cur, row); } else all.push(row);
      rec();
    }
    for (const r of c.reqs) if (r.kind === 'dates' && recs[r.id]?.n && (body.entries || []).some(e => e.req === r.id && !e.remove)) for (const x of S.entries[r.id]) if (x.state === 'returned') withdraw(x);
    const u = { at, who: by, send: key, channel, by, done: clean(body.done), next: clean(body.next), no_blocker: !!body.no_blocker, blocker: clean(body.blocker?.text), with: body.blocker?.with, ...(old ? {} : { from: clean(body.blocker?.from) }), ...gate, recs: Object.values(recs) };
    u.nothing = !u.done && !u.next && !u.blocker && !u.no_blocker && !u.recs.length && !gate;
    S.updates[card].unshift(u); return skipped;
  }
  const strip = (x) => JSON.parse(JSON.stringify(x));
  function view() {
    return S.cards.map(({ owner, head, ...c }) => {
      const ups = S.updates[c.id], shown = ups.filter(u => !u.nothing), mine = ups.filter(u => (u.who ?? (u.mine ? person : '')) === person);
      const six = shown.slice(0, 6), answer = shown.find(u => u.blocker || u.no_blocker); if (!old && answer && !six.includes(answer)) six.push(answer);
      return strip({ ...c, owner: owner ?? null, ...(old ? {} : { head: { who: null, partner: null, return_on: null, ...head } }), mine_at: mine[0]?.at ?? c.mine_at ?? null,
        reqs: c.reqs.map(r => ({ needed: null, closed: null, fixed: null, ...r, ...(old ? { offer: undefined } : { offer: r.offer && r.offer >= today ? r.offer : null }), filled: r.kind === 'members' ? (r.seated || 0) + live(r.id).filter(e => e.state === 'confirmed').length : r.kind === 'list' ? live(r.id).filter(e => e.state === 'recorded').length : null, seated: undefined,
          entries: live(r.id).map(({ by, ...e }) => ({ ...e, mine: by === person })) })),
        updates: six.map(({ who, send, mine: m, ...u }) => ({ ...u, mine: who ? who === person && u.channel === 'link' : m, ...(!old && who === person && u.channel === 'link' ? { key: send } : {}) })) });
    });
  }
  const page = () => ({ ok: true, person, today, until, cards: view() });
  function send({ key, cards: list }) {
    const again = S.keys.has(key); let skipped = [];
    if (!again) {
      const keep = structuredClone({ cards: S.cards, updates: S.updates, entries: S.entries });
      try { for (const c of list) skipped.push(...write(c.id, person, c, key)); S.keys.set(key, JSON.stringify(list)); } catch (e) { if (!e.code) throw e; Object.assign(S, keep); return { ok: false, code: e.code || 'server', error: e.message }; }
    } else skipped = [];
    return { ...page(), again, skipped, sent_at: stamp() };
  }
  return { S, page, send, write, cardOf, reqOf, live, withdraw, entries: (r) => S.entries[r], texts: () => JSON.stringify([S.entries, S.updates]) };
}
