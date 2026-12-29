/**
 * empty-guide-model.js  (N5)
 * الحالة الفارغة المرشدة: لكل صفحة في nav-model جملة تشرح معناها، وأول فعل، وزر.
 * وحدة نقية بلا DOM (مختبرة)؛ الرسم في js/components/empty-guide.js وحده.
 * need: ما تحتاجه الصفحة كي لا تكون فارغة (works = أي عمل · formations · risks).
 * act: 'new' فعل كتابة (إنشاء سريع) يُخفى عن القارئ؛ href وجهة قراءة متاحة للجميع.
 */
import { PRIMARY, SECTION_TABS, navKeyOf } from './nav-model.js';

const NEW = 'أضف أول عمل';
export const GUIDES = {
  today:     { need: 'works', text: 'صفحة «اليوم» تجمع ما يستحق انتباهك الآن: المتأخر والقادم والقرارات المنتظرة.', first: 'ابدأ بإضافة أول عمل ليظهر هنا ما يخصّك.', act: 'new', label: NEW },
  tasks:     { need: 'works', text: '«مهامي» قائمة المهام المسندة إليك من كل الأعمال.', first: 'أضف عملاً بمراحل ومهام لتظهر مهامك هنا.', act: 'new', label: NEW },
  board:     { need: 'execWorks', text: '«الأعمال» جدول أعمال المحافظ وحالتها ومواعيدها.', first: 'أضف أول مفهوم أو عمل تحت محفظة.', act: 'new', label: NEW },
  orbit:     { need: 'works', text: '«المدار» يرتّب الأعمال بمراحل نضجها من الفكرة إلى التشغيل.', first: 'أضف عملاً ليأخذ مكانه في المدار.', act: 'new', label: NEW },
  overview:  { need: 'works', text: '«الملخص» يعرض حال كل الكيانات وما يحتاج انتباهك.', first: 'أضف أول عمل في محفظة أحد المجالس.', act: 'new', label: NEW },
  resources: { need: 'works', text: '«الموارد» الأفراد والجهات وأين يعمل كل منهم.', first: 'أضف عملاً ثم أسند إليه موارده.', act: 'new', label: NEW },
  plan:      { need: 'works', text: '«الخطة» لوحة المجلس وجانت الأعمال بمراحلها ومعالمها.', first: 'أضف عملاً بمراحل وتواريخ ليظهر في الخطة.', act: 'new', label: NEW },
  councils:  { need: 'works', text: '«الكيانات» تعرض كل كيان بمجالسه ومحافظه: المكتمل والناقص والمتأخر.', first: 'أضف أول عمل في محفظة أحد المجالس.', act: 'new', label: NEW },
  structure: { need: 'works', text: '«الهيكل» يعرض المحافظ وما تحتها من مفاهيم وأعمال.', first: 'ابدأ بإضافة أول مفهوم تحت محفظة.', act: 'new', label: NEW },
  map:       { need: 'works', text: '«الخريطة» تبيّن أين يقع كل عنصر وما يتفرع منه.', first: 'أضف عناصر لتظهر على الخريطة.', act: 'new', label: NEW },
  brands:    { need: 'works', text: '«البراندات» المنتجات المختارة براندات وخططها.', first: 'أضف منتجاً ثم اختره براندًا.', act: 'new', label: NEW },
  risks:     { need: 'risks', text: '«سجل المخاطر» يجمع مخاطر الأعمال في كل المحافظ بالنطاق.', first: 'افتح عملاً وسجّل خطره الأول من تبويب المخاطر.', act: 'href', href: '#board', label: 'افتح الأعمال' },
  matrix:    { need: 'works', text: '«المصفوفة» تضع المنتجات والبراندات في جدول واحد للمقارنة.', first: 'أضف منتجات لتملأ المصفوفة.', act: 'new', label: NEW },
  admin:     { need: 'works', text: '«الإدارة» مركز صيانة الأعمال والأرشيف والبيانات؛ الهيكل والوسوم أداتان في «التشغيل».', first: 'ابدأ بإضافة أول عمل ثم رتّبه من هنا.', act: 'new', label: NEW },
  snapshots: { need: 'works', text: '«اللقطات» صور مجمّدة للنطاق تعود إليها وتتحقّق منها بالبصمة.', first: 'اختر كياناً أو مجلساً أو محفظة ثم التقط أول لقطة.', act: 'href', href: '#snapshots', label: 'افتح اللقطات' },
  mine:      { need: 'works', text: '«مشاريعي» الأعمال التي تديرها أو تعمل في فريقها.', first: 'حين تُسند إليك إدارة عمل أو عضوية فريقه يظهر هنا.', act: 'href', href: '#today', label: 'اذهب إلى «اليوم»' },
  tree:      { need: 'works', text: '«الشجرة» كل كيان بمجالسه ومحافظه ومفاهيمه وأعماله.', first: 'أضف أول عمل لتنمو الشجرة.', act: 'new', label: NEW },
  workbench: { need: 'formations', text: '«الورشة» تبيّن من يصنع ماذا عبر التشكيلات، بالسحب.', first: 'أنشئ أول تشكيل من «الإدارة».', act: 'href', href: '#admin?tab=workbench', label: 'افتح تشكيلات الإدارة', writer: true }
};
/* صفحة السجل الواحد لها رسالتها، وأدوات الإعداد (الهيكل، الوسوم، القوالب) تعمل قبل أول عمل */
const OWN_EMPTY = new Set(['item', 'project', 'concept', 'portfolio', 'council', 'org', 'build', 'tags', 'reqs', 'meeting']);
/* كل مفاتيح nav-model لها دليل (يحرسه اختبار) */
export const NAV_KEYS = [...new Set(PRIMARY.map(i => i.key))];
/* صفحات الأقسام التي لها دليل خاص */
export const PAGE_GUIDE_KEYS = Object.values(SECTION_TABS).flat().map(t => t.key).filter(k => GUIDES[k]);

const live = (rows) => (rows || []).some(r => r && !r.deleted_at && r.is_active !== false);
export function hasData(need, state = {}) {
  if (need === 'formations') return live(state.formations);
  if (need === 'risks') return live(state.risks);
  if (need === 'execWorks') return ['products', 'initiatives', 'projects'].some(t => live(state[t]));   /* S1: «أضف أول عمل» على المحافظ حين لا عمل فقط */
  return ['concepts', 'products', 'initiatives', 'projects'].some(t => live(state[t]));
}

/* route الحالي ← الدليل المعروض أو null. canWrite=false يُسقط زر الكتابة (القارئ يرى الشرح وحده) */
export function emptyGuideFor(route, state, { canWrite = true } = {}) {
  const view = String(route || '').split('?')[0];
  /* S-1: الصفحة التي لها دليل خاص (المخاطر، اللقطات…) تتقدّم على قسمها */
  const key = view === 'councils' && /[?&]gv=tree(&|$)/.test(route) ? 'tree' : GUIDES[view] ? view : navKeyOf(route);
  if (!key || !GUIDES[key]) return null;
  if (OWN_EMPTY.has(view)) return null;
  if (view === 'workshops' || view === 'workshop') return null;   /* S4: إرشاد «التشكيلات» في صفحتها وحدها؛ «ورش العمل» و«الوارد من MI» لهما حالتهما الفارغة */
  const g = GUIDES[key];
  if (hasData(g.need, state)) return null;
  /* writer: وجهة كتابية (إنشاء تشكيل في «الإدارة») تُخفى عن القارئ كزر الإنشاء */
  const forWriter = g.act === 'new' || g.writer;
  const action = forWriter && !canWrite ? null
    : g.act === 'new' ? { kind: 'new', label: g.label } : { kind: 'href', href: g.href, label: g.label };
  return { key, text: g.text, first: canWrite || !forWriter ? g.first : 'لا توجد بيانات بعد؛ ستظهر هنا حين يضيفها فريق العمل.', action };
}
