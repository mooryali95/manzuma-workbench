import { visibleLinks } from './links-model.js';
import { activeOn } from './governance-model.js';
import { seatSummary, seatsOf } from './seats-model.js';
import { reqSummary, reqsOf } from './reqs-model.js';
import { riyadhToday } from './dates.js';

/* مصدر التأسيس هو رابط العمل أو دور المجلس في الكيان.
   يبقى السجل المؤسسي قائماً بصرف النظر عن حالة المشروع أو سنة الخطة. */
export function foundations(store, annual, today=riyadhToday()) {
  const full = store.full;
  const councils = new Map(store.councils.filter(c=>!c._virtual).map(c=>[c.id,c]));
  const orgs = new Map(store.orgs.map(o=>[o.id,o]));
  const edges = new Map();
  const add = (key, edge) => {
    if (!edges.has(key)) edges.set(key,new Map());
    const links=edges.get(key);
    links.set(edge.link.id, edge);
  };
  for (const {link,row,home} of visibleLinks(full).entries({includeLocal:true})) {
    if (annual.limited && !annual.works.has(row.id)) continue;
    if (link.role!=='founds' || link.target_kind!=='council') continue;
    const sponsor=councils.get(home.councilId), target=councils.get(link.target_id);
    if (!sponsor || !target) continue;
    const edge={link, sponsor, target, work:row, portfolioId:home.portfolioId};
    add('c:'+target.id,edge);
    add('c:'+sponsor.id,edge);
    if (home.portfolioId) add('p:'+home.portfolioId,edge);
  }
  for (const link of full.council_orgs || []) {
    if (annual.limited || link.role!=='founding' || !activeOn(link,today)) continue;
    const sponsor=councils.get(link.council_id), org=orgs.get(link.org_id);
    if (!sponsor || !org) continue;
    const edge={link,sponsor,org};
    add('o:'+org.id,edge);
    add('c:'+sponsor.id,edge);
  }
  return (annual.scopeCards || annual.cards).map(scope=>{
    const council=councils.get(scope.ref.council_id);
    const org=orgs.get(scope.ref.org_id);
    const related=[...(edges.get(scope.key)?.values() || [])];
    const incoming=related.filter(e=>e.org ? e.org===org : e.target===council);
    const outgoing=related.filter(e=>!incoming.includes(e));
    const seats=council && full.features?.councilSeats ? seatSummary(seatsOf(full,council)) : null;
    const requirements=council && full.features?.councilReqs ? reqSummary(reqsOf(full,council,today)) : null;
    const children=org ? [...councils.values()].filter(c=>c.org_id===org.id) : [];
    return {scope,org,council,incoming,outgoing,seats,requirements,children};
  }).filter(r=>annual.limited ? r.incoming.length || r.outgoing.length : r.org || r.council || r.outgoing.length);
}
