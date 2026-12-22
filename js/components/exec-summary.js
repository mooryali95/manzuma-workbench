/**
 * components/exec-summary.js (R2 «الوضع يصل إلى الصفحة»)
 * «الملخص التنفيذي» في وضع «القيادة»: قالب واحد لـ#home (القمة) ولـ#org (الكيان والبراند).
 * يرسم فوق نموذج قمرة القيادة (cockpitModel) ونموذج js/exec-summary-model.js:
 *   الحكم ← الأرقام الثلاثة ← بطاقات المحافظ ← «يحتاج قرارك» (7) ← مستهدفات السنة [← الكيانات في القمة].
 * R4: الأرقام وبطاقات الأنواع تحمل data-dr فتفتح درج التفصيل (drill-drawer.js) بدل صفحة التشغيل.
 * للقراءة: الفعلان الوحيدان «اعتمد» على القرار، وضبط هدف السنة للمالك. بلا جداول ولا خانات ولا «＋ إضافة».
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { execNumbers, execNeeds, execBlocks, EXEC_NEED_MAX } from '../exec-summary-model.js';
import { kindCard, targetsHtml, queueHref as queueOf, needSubHtml, contextNoteHtml } from './cockpit.js';
import { count } from '../ar.js';
import { pageDate } from '../dates.js';
import { kpisOf } from '../kpi-model.js';   /* T1: المحدِّد الواحد */
import { glossaryHtml, decisionsChip, decHref } from './kpi-glossary.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { TERMS, countsLine } from '../terms.js';   /* T3: «المسارات» لا «المحافظ» */

const NUM_ICON = { late: '⏰', risk: '⚠', need: '⚖' };

function needRow(n) {
  return `<li class="ex-need" data-ck-need="${attr(n.type)}" data-exec-need>
    <span class="ck-need-icon ${attr(n.type)}" aria-hidden="true">${n.icon}</span>
    <span class="ck-need-body">${n.act ? `<span class="ck-need-title">${esc(n.type === 'task' ? n.title : nm(n.title))}</span>` : `<a class="ck-need-title" href="${attr(n.href)}">${esc(n.type === 'task' ? n.title : nm(n.title))}</a>`}
      <span class="ck-need-sub">${needSubHtml(n)}</span></span>
    ${n.act ? `<a class="ck-act" href="${attr(n.href)}" data-ck-act="${attr(n.type)}" data-exec-approve>${esc(n.action)}</a>` : ''}</li>`;
}

/* m: cockpitModel(...)؛ opts: { scopeName, entitiesHtml, queueHref } */
export function execSummaryHtml(m, { scopeName = '', entitiesHtml = '', queueHref = '' } = {}) {
  const lvl = m.brandId ? 'brand' : m.orgId ? 'org' : 'top';
  const who = scopeName || (lvl === 'top' ? 'المنظومة' : m.name);
  const k = kpisOf(m, who);
  const v = k.verdict;
  const nums = execNumbers(m.counts, (k) => k === 'need' ? queueOf(m) : m.stats.find(s => s.key === k)?.href || '').filter(x => m.stats.some(s => s.key === x.key));   /* T1: «يحتاج انتباهك» يفتح الطابور */
  const needs = execNeeds(m.needs.all, EXEC_NEED_MAX);
  const blocks = execBlocks({ kinds: !!m.portfolios, needs: true, targets: true, entities: !!entitiesHtml });
  const html = {
    verdict: `<header class="ex-block ex-verdict tone-${attr(v.tone)}" data-exec-block="verdict">
        <p class="ex-eyebrow">الملخص التنفيذي · ${esc(nm(m.name))} · <span>${esc(pageDate(m.today))}</span></p>
        <h2 class="ex-sentence" data-exec-verdict="${attr(v.tone)}">${esc(v.text)}</h2>
      </header>`,
    numbers: `<section class="ex-block ex-numbers" data-exec-block="numbers" data-ck-pulse aria-label="الأرقام الثلاثة">
        <ul class="ex-nums" role="list">${nums.map(x => `<li><a class="ex-num ck-stat ${attr(x.key)}" href="${attr(x.href)}" data-ck-stat="${attr(x.key)}" data-exec-num="${attr(x.key)}" data-dr="${attr('n:' + x.key)}" data-n="${x.n}"
            aria-label="${attr(`${x.label}: ${x.n} — افتح القائمة`)}">
          <b class="ex-num-n ck-stat-n tnum">${x.n}</b><span class="ex-num-label"><span aria-hidden="true">${NUM_ICON[x.key]}</span> ${esc(x.label)}</span></a></li>`).join('')}</ul>
        <div class="kpi-aside">${decisionsChip(k, decHref(m))}${glossaryHtml()}</div>${contextNoteHtml(m)}
      </section>`,
    kinds: `<section class="ex-block" data-exec-block="kinds" data-ck-layer="kinds" aria-labelledby="ex-kinds-h">
        <h3 class="ex-h" id="ex-kinds-h">${TERMS.track.plural} <small class="tnum" data-terms-counts>${esc(countsLine({ track: m.kinds.length, portfolio: m.pfTotal || 0 }))}</small> <small class="tnum" data-one-works="${m.works}">${esc(count(m.works, 'work'))} · <span data-ck-late="${m.late}">⏰ ${m.late} متأخر</span></small></h3>
        <div class="ck-kinds ex-kinds">${m.kinds.map(k => kindCard(k, m.top).replace('<a class="ck-kind', `<a data-dr="${attr('k:' + k.id)}" class="ck-kind`)).join('')}</div>
      </section>`,
    needs: `<section class="ex-block ex-needs" data-exec-block="needs" data-ck-layer="needs" aria-labelledby="ex-needs-h">
        <h3 class="ex-h" id="ex-needs-h">يحتاج انتباهك ${needs.total ? `<small class="tnum" data-ck-count>${needs.total}</small>` : ''}
          ${queueHref ? `<a class="ck-link ex-link ck-queue-link" href="${attr(queueHref)}" data-ck-queue>الطابور ←</a>` : ''}</h3>
        ${needs.list.length ? `<ol class="ex-need-list" role="list">${needs.list.map(needRow).join('')}</ol>` : '<p class="ck-clear" data-ck-clear>🟢 لا شيء يحتاج انتباهك الآن</p>'}
        ${needs.more && queueHref ? `<p class="ex-more" data-exec-more>و${needs.more} أخرى في الطابور</p>` : ''}
      </section>`,
    targets: `<section class="ex-block ex-targets" data-exec-block="targets" data-ck-layer="targets" aria-labelledby="ex-t-h">
        <h3 class="ex-h" id="ex-t-h">مستهدفات <span class="tnum" dir="ltr">${m.year}</span></h3>
        <p class="ck-goal" data-ck-goal>${m.goal ? esc(m.goal) : 'لم يُكتب هدف العام بعد.'}</p>
        ${m.owner && (m.annualHref || m.targets.adminHref) ? `<p><a class="btn sm ghost" href="${attr(m.annualHref || m.targets.adminHref)}" data-exec-goal>اضبط هدف السنة</a></p>` : ''}
        ${targetsHtml(m)}
      </section>`,
    entities: entitiesHtml ? `<section class="ex-block" data-exec-block="entities">${entitiesHtml}</section>` : ''
  };
  return `<section class="ex" data-exec-summary data-cockpit data-level="${lvl}" aria-label="الملخص التنفيذي">
    ${blocks.map(k => html[k]).join('')}
  </section>`;
}
