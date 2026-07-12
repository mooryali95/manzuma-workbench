/**
 * components/assessment.js (v5.8)
 * نظام تقييم النضج المؤسسي والفردي
 * 5 أبعاد × مقياس 0–4 + مخطط شعاعي SVG + تاريخ
 */

import { escapeText } from '../utils.js';
import { toastSuccess, toastError } from './toast.js';

/* ── الأبعاد حسب النوع ── */
const DIMS = {
  entity: [
    { key:'governance',   label:'الحوكمة',              icon:'🏛' },
    { key:'financial',    label:'الاستدامة المالية',    icon:'💰' },
    { key:'operational',  label:'القدرة التشغيلية',     icon:'⚙' },
    { key:'impact',       label:'الأثر والمخرجات',      icon:'🎯' },
    { key:'strategic',    label:'التموضع الاستراتيجي',  icon:'🧭' }
  ],
  individual: [
    { key:'leadership',   label:'الكفاءة القيادية',     icon:'👑' },
    { key:'expertise',    label:'العمق المعرفي',        icon:'📚' },
    { key:'reliability',  label:'الالتزام والموثوقية',  icon:'🤝' },
    { key:'network',      label:'الشبكة والتأثير',      icon:'🌐' },
    { key:'autonomy',     label:'الاستقلالية',          icon:'🚀' }
  ]
};

const LEVELS = [
  { score:0, label:'غائب',  desc:'لا وجود لهذا البُعد',                       color:'#E0E0E0' },
  { score:1, label:'بدائي', desc:'موجود لكن عشوائي وغير منضبط',              color:'#FFD54F' },
  { score:2, label:'ناشئ',  desc:'هيكل أوّلي لكنه يعتمد على أشخاص',          color:'#FFB74D' },
  { score:3, label:'منضبط', desc:'مُؤَسَّس ومُوثَّق ومستقل عن الأفراد',     color:'#66BB6A' },
  { score:4, label:'ناضج',  desc:'يتطوّر ذاتياً ويُنتج معرفة وأثراً مستداماً', color:'#2E7D32' }
];

function overallLabel(avg) {
  if (avg < 0.5) return LEVELS[0];
  if (avg < 1.5) return LEVELS[1];
  if (avg < 2.5) return LEVELS[2];
  if (avg < 3.5) return LEVELS[3];
  return LEVELS[4];
}

/* ── نافذة التقييم ── */
export async function openAssessmentModal(store, targetType, targetId, targetName) {
  const dims = DIMS[targetType];
  if (!dims) return;

  /* جلب التقييمات السابقة */
  let history = [];
  try { history = await store.adapter.listAssessments(targetType, targetId); }
  catch { /* أول تقييم */ }

  const latest = history[0]?.dimensions || {};
  const scores = {};
  dims.forEach(d => { scores[d.key] = latest[d.key] ?? 0; });

  /* بناء النافذة */
  let overlay = document.getElementById('assess-overlay');
  if (overlay) overlay.remove();

  overlay = document.createElement('div');
  overlay.id = 'assess-overlay';
  overlay.className = 'assess-overlay';
  overlay.innerHTML = `
    <div class="assess-modal">
      <div class="assess-head">
        <h3>📊 تقييم النضج — ${escapeText(targetName)}</h3>
        <span class="assess-type-badge">${targetType === 'entity' ? '🏢 كيان' : '👤 فرد'}</span>
      </div>

      <div class="assess-body">
        <div class="assess-chart-col">
          <div id="assess-radar"></div>
          <div class="assess-overall" id="assess-overall"></div>
        </div>
        <div class="assess-form-col">
          ${dims.map(d => `
            <div class="assess-dim">
              <div class="assess-dim-head">
                <span>${d.icon} ${escapeText(d.label)}</span>
                <span class="assess-dim-val tnum" id="val-${d.key}">${scores[d.key]}</span>
              </div>
              <input type="range" min="0" max="4" step="1" value="${scores[d.key]}"
                     class="assess-slider" data-dim="${d.key}">
              <div class="assess-dim-desc" id="desc-${d.key}">${LEVELS[scores[d.key]].label} — ${LEVELS[scores[d.key]].desc}</div>
            </div>
          `).join('')}
          <div class="assess-dim">
            <label class="assess-notes-label">ملاحظات (اختياري)</label>
            <textarea class="assess-notes" id="assess-notes" rows="2" placeholder="ملاحظات حول التقييم…">${history[0]?.notes || ''}</textarea>
          </div>
        </div>
      </div>

      ${history.length ? `
      <details class="assess-history">
        <summary>📜 تاريخ التقييمات (${history.length})</summary>
        <div class="assess-history-list">
          ${history.map(h => {
            const avg = Object.values(h.dimensions).reduce((s,v)=>s+v,0) / Object.keys(h.dimensions).length;
            const lbl = overallLabel(avg);
            return `<div class="assess-hist-row">
              <span class="assess-hist-date">${new Date(h.created_at).toLocaleDateString('ar-SA')}</span>
              <span class="assess-hist-score" style="color:${lbl.color}">${avg.toFixed(1)} — ${lbl.label}</span>
              <span class="assess-hist-by">${escapeText(h.assessor_email || '')}</span>
            </div>`;
          }).join('')}
        </div>
      </details>` : ''}

      <div class="assess-foot">
        <button class="btn" id="assess-cancel">إلغاء</button>
        <button class="btn primary" id="assess-save">💾 حفظ التقييم</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  /* رسم أولي */
  const updateChart = () => {
    const vals = dims.map(d => scores[d.key]);
    const avg = vals.reduce((s,v)=>s+v,0) / vals.length;
    const lbl = overallLabel(avg);
    document.getElementById('assess-radar').innerHTML = radarSVG(dims, scores);
    document.getElementById('assess-overall').innerHTML = `
      <span class="assess-overall-num tnum" style="color:${lbl.color}">${avg.toFixed(1)}</span>
      <span class="assess-overall-label">${lbl.label}</span>
    `;
  };
  updateChart();

  /* أشرطة التمرير */
  overlay.querySelectorAll('.assess-slider').forEach(s => {
    s.addEventListener('input', () => {
      const k = s.dataset.dim;
      const v = Number(s.value);
      scores[k] = v;
      document.getElementById('val-' + k).textContent = v;
      document.getElementById('desc-' + k).textContent =
        LEVELS[v].label + ' — ' + LEVELS[v].desc;
      s.style.setProperty('--sl-color', LEVELS[v].color);
      updateChart();
    });
    s.style.setProperty('--sl-color', LEVELS[scores[s.dataset.dim]].color);
  });

  /* أزرار */
  const close = () => overlay.remove();
  overlay.querySelector('#assess-cancel').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

  overlay.querySelector('#assess-save').addEventListener('click', async () => {
    const btn = overlay.querySelector('#assess-save');
    btn.disabled = true; btn.textContent = 'جارٍ الحفظ…';
    const vals = dims.map(d => scores[d.key]);
    const avg = vals.reduce((s,v)=>s+v,0) / vals.length;
    const lbl = overallLabel(avg);
    try {
      await store.adapter.createAssessment({
        target_type: targetType,
        target_id: targetId,
        dimensions: scores,
        overall_score: Number(avg.toFixed(1)),
        maturity_label: lbl.label,
        notes: document.getElementById('assess-notes').value.trim() || null,
        assessor_email: store.auth?.user?.email || null
      });
      toastSuccess(`تم التقييم: ${lbl.label} (${avg.toFixed(1)})`);
      close();
    } catch (e) {
      toastError('فشل الحفظ: ' + e.message);
      btn.disabled = false; btn.textContent = '💾 حفظ التقييم';
    }
  });
}

/* ── مخطط شعاعي SVG ── */
function radarSVG(dims, scores) {
  const size = 200, cx = 100, cy = 100, R = 80;
  const n = dims.length;
  const angle = (i) => (Math.PI * 2 * i / n) - Math.PI / 2;
  const point = (i, r) => {
    const a = angle(i);
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };

  /* شبكة خلفية */
  let grid = '';
  for (let lvl = 1; lvl <= 4; lvl++) {
    const r = R * lvl / 4;
    const pts = dims.map((_,i) => point(i, r).join(',')).join(' ');
    grid += `<polygon points="${pts}" class="radar-ring"/>`;
  }
  /* محاور */
  let axes = '';
  dims.forEach((_,i) => {
    const [x,y] = point(i, R);
    axes += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" class="radar-axis"/>`;
  });
  /* تسميات */
  let labels = '';
  dims.forEach((d,i) => {
    const [x,y] = point(i, R + 18);
    labels += `<text x="${x}" y="${y}" class="radar-label">${d.icon}</text>`;
  });
  /* مضلّع القيم */
  const valPts = dims.map((d,i) => {
    const r = R * (scores[d.key] || 0) / 4;
    return point(i, r).join(',');
  }).join(' ');

  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="radar-svg">
    ${grid}${axes}
    <polygon points="${valPts}" class="radar-fill"/>
    <polygon points="${valPts}" class="radar-stroke"/>
    ${labels}
  </svg>`;
}

/* ── شارة النضج المصغّرة (تُضاف على بطاقات الأفراد/الكيانات) ── */
export function maturityBadgeHtml(assessment) {
  if (!assessment) return '<span class="maturity-badge m-none" title="لم يُقيَّم بعد">—</span>';
  const lbl = overallLabel(assessment.overall_score);
  return `<span class="maturity-badge" style="background:${lbl.color};color:#fff" title="${lbl.label}: ${assessment.overall_score}">${assessment.overall_score}</span>`;
}
