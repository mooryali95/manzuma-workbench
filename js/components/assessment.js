/**
 * components/assessment.js (v5.8.2)
 * نظام تقييم النضج — تبويبان: الأبعاد الاستراتيجية + الجدارات التشغيلية
 * مع Hints تفصيلية ومخطط شعاعي مزدوج
 */

import { escapeText, escapeAttr } from '../utils.js';
import { toastSuccess, toastError } from './toast.js';
import { dualDate } from '../dates.js';
import { guardEdit } from './edit-guard.js';
import { checkWriteGate } from '../write-gate.js';

/* ═══ الأبعاد الاستراتيجية (5 لكل نوع) ═══ */
const DIMS = {
  entity: [
    { key:'governance', label:'الحوكمة', icon:'🏛',
      hint:'هل لها هيكل إداري ومجلس إدارة ولوائح واضحة؟ أم تُدار بالعلاقات الشخصية؟\nقيّم: وجود نظام أساسي، فصل الصلاحيات، محاضر اجتماعات، سياسات مكتوبة.' },
    { key:'financial', label:'الاستدامة المالية', icon:'💰',
      hint:'هل مصادر الدخل متنوعة ومستقلة؟ أم تعتمد على مصدر واحد أو متبرع واحد؟\nقيّم: تنوع الإيرادات، وجود احتياطي، شفافية الميزانية، تقارير مالية منتظمة.' },
    { key:'operational', label:'القدرة التشغيلية', icon:'⚙',
      hint:'هل فيها فريق وعمليات موثّقة وأنظمة؟ أم شخص واحد يفعل كل شيء؟\nقيّم: عدد الفريق، توثيق العمليات، أنظمة تقنية، قابلية التوسع بدون المؤسس.' },
    { key:'impact', label:'الأثر والمخرجات', icon:'🎯',
      hint:'هل تنتج نتائج ملموسة قابلة للقياس والإثبات؟\nقيّم: تقارير أثر، مؤشرات أداء رئيسية، قصص نجاح موثّقة، شهادات مستفيدين.' },
    { key:'strategic', label:'التموضع الاستراتيجي', icon:'🧭',
      hint:'هل تعرف أين تقف في السوق ولماذا هي مختلفة عن غيرها؟\nقيّم: وضوح الرؤية، ميزة تنافسية محددة، تحالفات استراتيجية، خطة نمو.' }
  ],
  individual: [
    { key:'leadership', label:'الكفاءة القيادية', icon:'👑',
      hint:'هل يستطيع توجيه فريق واتخاذ قرارات تحت ضغط وتحمّل المسؤولية؟\nقيّم: تجربة قيادية سابقة، قدرة التفويض، إدارة الأزمات، بناء الفرق.' },
    { key:'expertise', label:'العمق المعرفي', icon:'📚',
      hint:'هل متخصص فعلاً ويملك خبرة ميدانية عميقة في مجاله؟\nقيّم: سنوات الخبرة، المؤهلات، المنشورات أو المشاريع المنجزة، الاعتراف المهني.' },
    { key:'reliability', label:'الالتزام والموثوقية', icon:'🤝',
      hint:'هل ينجز ما يَعِد به في وقته ويمكن الاعتماد عليه؟\nقيّم: تاريخ الالتزام بالمواعيد، جودة التسليم، الاستمرارية، الاستجابة.' },
    { key:'network', label:'الشبكة والتأثير', icon:'🌐',
      hint:'هل علاقاته المؤسسية تفتح أبواباً وتفيد المشروع؟\nقيّم: نطاق العلاقات، جودتها، قدرة التوصية، التأثير في صانعي القرار.' },
    { key:'autonomy', label:'الاستقلالية', icon:'🚀',
      hint:'هل يعمل ذاتياً ويُنتج بلا توجيه مستمر؟ (الرشد المؤسسي للفرد)\nقيّم: المبادرة الذاتية، حل المشكلات منفرداً، اتخاذ قرارات بثقة.' }
  ]
};

/* ═══ الجدارات التشغيلية (3 فردية + 4 مؤسسية) ═══ */
const COMPS = {
  entity: [
    { key:'delivery', label:'التسليم', icon:'📦',
      hint:'هل تسلّم المخرجات المتفق عليها بالجودة والوقت المحددين؟\nقيّم: نسبة التسليم في الموعد، جودة المخرجات، رضا المستفيد.' },
    { key:'continuity', label:'التتابع والتكامل', icon:'🔗',
      hint:'هل العمليات تتواصل بانسيابية وتتكامل بين الأقسام؟ أم جزر منعزلة؟\nقيّم: تدفق العمل بين الفرق، غياب الفجوات، تكامل الأنظمة.' },
    { key:'oversight', label:'الرقابة', icon:'👁',
      hint:'هل هناك متابعة ومراجعة منتظمة للأداء والانحرافات؟\nقيّم: تقارير دورية، آليات مراجعة، كشف الأخطاء مبكراً، محاسبة.' },
    { key:'impactExec', label:'تحقيق الأثر', icon:'💎',
      hint:'هل تترجم الخطط لأثر حقيقي على أرض الواقع؟ ليس فقط إنجاز مهام بل تغيير فعلي.\nقيّم: نتائج ملموسة، تغيير سلوكي، استدامة الأثر بعد انتهاء المشروع.' }
  ],
  individual: [
    { key:'receiving', label:'تلقّي الأمر', icon:'📩',
      hint:'هل يستقبل التوجيهات بوضوح ويفهم المطلوب من أول مرة؟\nقيّم: الإنصات الفعّال، طرح أسئلة توضيحية، تأكيد الفهم، عدم الحاجة لتكرار.' },
    { key:'comprehension', label:'التفهّم', icon:'🧠',
      hint:'هل يفهم السياق الأعمق وراء التوجيه ويربطه بالصورة الكبرى؟\nقيّم: ربط المهمة بالهدف الاستراتيجي، استيعاب الأولويات، فهم القيود.' },
    { key:'speed', label:'سرعة التحرك', icon:'⚡',
      hint:'هل ينتقل من الفهم للفعل بسرعة وفعالية دون تأخير؟\nقيّم: الزمن بين التوجيه والبدء، الوتيرة، عدم المماطلة، المبادرة الفورية.' }
  ]
};

const LEVELS = [
  { score:0, label:'غائب',  desc:'لا وجود لهذا البُعد',                         color:'#BDBDBD' },
  { score:1, label:'بدائي', desc:'موجود لكن عشوائي وغير منضبط',                color:'#FFD54F' },
  { score:2, label:'ناشئ',  desc:'هيكل أوّلي يعتمد على أشخاص',                 color:'#FFB74D' },
  { score:3, label:'منضبط', desc:'مُؤَسَّس ومُوثَّق ومستقل عن الأفراد',       color:'#66BB6A' },
  { score:4, label:'ناضج',  desc:'يتطوّر ذاتياً ويُنتج أثراً مستداماً',         color:'#2E7D32' }
];

function overallLabel(avg) {
  if (avg < 0.5) return LEVELS[0];
  if (avg < 1.5) return LEVELS[1];
  if (avg < 2.5) return LEVELS[2];
  if (avg < 3.5) return LEVELS[3];
  return LEVELS[4];
}
function calcAvg(obj) {
  const vals = Object.values(obj).filter(v => typeof v === 'number');
  return vals.length ? vals.reduce((s,v)=>s+v,0)/vals.length : 0;
}

/* ═══ نافذة التقييم ═══ */
export async function openAssessmentModal(store, targetType, targetId, targetName) {
  const dims = DIMS[targetType];
  const comps = COMPS[targetType];
  if (!dims || !comps) return;

  let history = [];
  try { history = await store.adapter.listAssessments(targetType, targetId); } catch {}
  const latest = history[0] || {};
  const dimScores = {}; dims.forEach(d => { dimScores[d.key] = latest.dimensions?.[d.key] ?? 0; });
  const compScores = {}; comps.forEach(c => { compScores[c.key] = latest.competencies?.[c.key] ?? 0; });

  let overlay = document.getElementById('assess-overlay');
  if (overlay) overlay.remove();
  overlay = document.createElement('div');
  overlay.id = 'assess-overlay';
  overlay.className = 'assess-overlay';

  const tabHtml = (items, scores, prefix) => items.map(d => `
    <div class="assess-dim">
      <div class="assess-dim-head">
        <span>${d.icon} ${escapeText(d.label)}
          <span class="hint-trigger" data-hint="${escapeAttr(d.hint)}">ⓘ</span>
        </span>
        <span class="assess-dim-val tnum" id="val-${prefix}-${d.key}">${scores[d.key]}</span>
      </div>
      <input type="range" min="0" max="4" step="1" value="${scores[d.key]}"
             class="assess-slider" data-prefix="${prefix}" data-dim="${d.key}">
      <div class="assess-dim-desc" id="desc-${prefix}-${d.key}">${LEVELS[scores[d.key]].label} — ${LEVELS[scores[d.key]].desc}</div>
    </div>
  `).join('');

  const historyHtml = history.length ? `
    <details class="assess-history">
      <summary>📜 تاريخ التقييمات (${history.length})</summary>
      <div class="assess-history-list">
        ${history.map(h => {
          const da = calcAvg(h.dimensions || {}), ca = calcAvg(h.competencies || {});
          const combined = da * 0.6 + ca * 0.4;
          const lbl = overallLabel(combined);
          return `<div class="assess-hist-row">
            <span class="assess-hist-date">${escapeText(dualDate(h.created_at))}</span>
            <span class="assess-hist-score" style="color:${lbl.color}">${combined.toFixed(1)} — ${lbl.label}</span>
            <span class="assess-hist-by">${escapeText(h.assessor_email || '')}</span>
          </div>`;
        }).join('')}
      </div>
    </details>` : '';

  overlay.innerHTML = `
    <div class="assess-modal">
      <div class="assess-head">
        <h3>📊 تقييم النضج — ${escapeText(targetName)}</h3>
        <span class="assess-type-badge">${targetType === 'entity' ? '🏢 كيان' : '👤 فرد'}</span>
      </div>

      <div class="assess-tabs">
        <button class="assess-tab active" data-tab="dims">📐 الأبعاد الاستراتيجية</button>
        <button class="assess-tab" data-tab="comps">⚡ الجدارات التشغيلية</button>
      </div>

      <div class="assess-body">
        <!-- تبويب الأبعاد -->
        <div class="assess-pane active" id="pane-dims">
          <div class="assess-chart-col">
            <div id="radar-dims"></div>
            <div class="assess-score-box" id="score-dims"></div>
          </div>
          <div class="assess-form-col">${tabHtml(dims, dimScores, 'dim')}</div>
        </div>

        <!-- تبويب الجدارات -->
        <div class="assess-pane" id="pane-comps">
          <div class="assess-chart-col">
            <div id="radar-comps"></div>
            <div class="assess-score-box" id="score-comps"></div>
          </div>
          <div class="assess-form-col">${tabHtml(comps, compScores, 'comp')}</div>
        </div>
      </div>

      <div class="assess-combined" id="assess-combined"></div>

      <div class="assess-dim" style="padding:0 24px 12px">
        <label class="assess-notes-label">ملاحظات (اختياري)</label>
        <textarea class="assess-notes" id="assess-notes" rows="2">${escapeText(latest.notes || '')}</textarea>
      </div>

      ${historyHtml}

      <div class="assess-foot">
        <button class="btn" id="assess-cancel">إلغاء</button>
        <button class="btn primary" id="assess-save">💾 حفظ التقييم</button>
      </div>
    </div>

    <div class="hint-popup" id="hint-popup" hidden></div>
  `;
  document.body.appendChild(overlay);

  /* ── التبويبات ── */
  overlay.querySelectorAll('.assess-tab').forEach(t =>
    t.addEventListener('click', () => {
      overlay.querySelectorAll('.assess-tab').forEach(x => x.classList.remove('active'));
      overlay.querySelectorAll('.assess-pane').forEach(x => x.classList.remove('active'));
      t.classList.add('active');
      overlay.querySelector('#pane-' + t.dataset.tab).classList.add('active');
    }));

  /* ── رسم المخططات ── */
  const refresh = () => {
    const da = calcAvg(dimScores), ca = calcAvg(compScores);
    const combined = da * 0.6 + ca * 0.4;
    const lbl = overallLabel(combined);

    document.getElementById('radar-dims').innerHTML = radarSVG(dims, dimScores);
    document.getElementById('score-dims').innerHTML = scoreBox(da, 'الأبعاد');
    document.getElementById('radar-comps').innerHTML = radarSVG(comps, compScores);
    document.getElementById('score-comps').innerHTML = scoreBox(ca, 'الجدارات');
    document.getElementById('assess-combined').innerHTML = `
      <div class="combined-bar">
        <span class="combined-label">الدرجة الشاملة</span>
        <span class="combined-formula tnum">(${da.toFixed(1)} × 60%) + (${ca.toFixed(1)} × 40%)</span>
        <span class="combined-num tnum" style="color:${lbl.color}">${combined.toFixed(1)}</span>
        <span class="combined-lbl" style="background:${lbl.color}">${lbl.label}</span>
      </div>`;
  };
  refresh();

  /* ── الأشرطة ── */
  overlay.querySelectorAll('.assess-slider').forEach(s => {
    const update = () => {
      const k = s.dataset.dim, p = s.dataset.prefix, v = Number(s.value);
      if (p === 'dim') dimScores[k] = v; else compScores[k] = v;
      document.getElementById(`val-${p}-${k}`).textContent = v;
      document.getElementById(`desc-${p}-${k}`).textContent = LEVELS[v].label + ' — ' + LEVELS[v].desc;
      s.style.setProperty('--sl-color', LEVELS[v].color);
      refresh();
    };
    s.addEventListener('input', update);
    s.style.setProperty('--sl-color', LEVELS[Number(s.value)].color);
  });

  /* ── Hints ── */
  overlay.querySelectorAll('.hint-trigger').forEach(t => {
    t.addEventListener('click', (e) => {
      e.stopPropagation();
      const popup = document.getElementById('hint-popup');
      popup.textContent = t.dataset.hint;
      popup.hidden = false;
      const r = t.getBoundingClientRect();
      popup.style.top = (r.bottom + 6) + 'px';
      popup.style.right = Math.min(r.right, window.innerWidth - 260) + 'px';
    });
  });
  document.addEventListener('click', () => {
    const p = document.getElementById('hint-popup');
    if (p) p.hidden = true;
  }, { once: false });

  /* ── أزرار ── */
  const close = () => overlay.remove();
  overlay.querySelector('#assess-cancel').addEventListener('click', close);

  /* v6.14.1: التقييم كتابة، فمن لا يملكها يرى آخر تقييم للعرض فقط */
  if (!store.canWrite) {
    overlay.querySelectorAll('input, textarea').forEach(el => { el.disabled = true; });
    overlay.querySelector('#assess-save').remove();
    overlay.querySelector('#assess-cancel').textContent = 'إغلاق';
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    return;
  }
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

  guardEdit(overlay, { close });
  overlay.querySelector('#assess-save').addEventListener('click', async () => {
    const btn = overlay.querySelector('#assess-save');
    btn.disabled = true; btn.textContent = 'جارٍ الحفظ…';
    const da = calcAvg(dimScores), ca = calcAvg(compScores);
    const combined = da * 0.6 + ca * 0.4;
    const lbl = overallLabel(combined);
    try {
      checkWriteGate();
      await store.adapter.createAssessment({
        target_type: targetType, target_id: targetId,
        dimensions: dimScores, competencies: compScores,
        overall_score: Number(combined.toFixed(1)), comp_score: Number(ca.toFixed(1)),
        maturity_label: lbl.label,
        notes: document.getElementById('assess-notes').value.trim() || null,
        assessor_email: store.auth?.user?.email || null
      });
      toastSuccess(`تم التقييم: ${lbl.label} (${combined.toFixed(1)})`);
      close();
    } catch (e) {
      toastError('فشل الحفظ: ' + e.message);
      btn.disabled = false; btn.textContent = '💾 حفظ التقييم';
    }
  });
}

function scoreBox(avg, label) {
  const lbl = overallLabel(avg);
  return `<span class="assess-overall-num tnum" style="color:${lbl.color}">${avg.toFixed(1)}</span>
          <span class="assess-overall-label">${label}: ${lbl.label}</span>`;
}

/* ═══ مخطط شعاعي SVG ═══ */
function radarSVG(items, scores) {
  const size = 190, cx = 95, cy = 95, R = 72;
  const n = items.length;
  const angle = (i) => (Math.PI * 2 * i / n) - Math.PI / 2;
  const pt = (i, r) => [cx + r * Math.cos(angle(i)), cy + r * Math.sin(angle(i))];

  let grid = '', axes = '', labels = '';
  for (let lvl = 1; lvl <= 4; lvl++) {
    const r = R * lvl / 4;
    grid += `<polygon points="${items.map((_,i)=>pt(i,r).join(',')).join(' ')}" class="radar-ring"/>`;
  }
  items.forEach((_,i) => {
    const [x,y] = pt(i, R);
    axes += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" class="radar-axis"/>`;
    const [lx,ly] = pt(i, R + 16);
    labels += `<text x="${lx}" y="${ly}" class="radar-label">${items[i].icon}</text>`;
  });
  const valPts = items.map((d,i) => pt(i, R * (scores[d.key]||0) / 4).join(',')).join(' ');

  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="radar-svg">
    ${grid}${axes}
    <polygon points="${valPts}" class="radar-fill"/>
    <polygon points="${valPts}" class="radar-stroke"/>
    ${labels}
  </svg>`;
}

export function maturityBadgeHtml(assessment) {
  if (!assessment) return '<span class="maturity-badge m-none" title="لم يُقيَّم بعد">—</span>';
  const lbl = overallLabel(assessment.overall_score);
  return `<span class="maturity-badge" style="background:${lbl.color};color:#fff" title="${lbl.label}: ${assessment.overall_score}">${assessment.overall_score}</span>`;
}
