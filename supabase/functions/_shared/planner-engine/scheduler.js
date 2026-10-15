/* ============================================================
   ENGINE — محرك الجدولة
   التقويم السعودي + الجدولة التلقائية + المسار الحرج
   ============================================================ */
import { combine } from './progress.js';

export const Engine = (function () {
  const MS_DAY = 86400000;

  /* ---------- التقويم القابل للتخصيص ---------- */
  // افتراضياً: الجمعة (5) والسبت (6) عطلة، بلا إجازات مخصّصة —
  // يطابق تماماً السلوك القديم لأي مشروع لم يُضبَط له تقويم خاص
  // (توافق عكسي كامل). JS getDay(): 0=Sun,1=Mon,2=Tue,3=Wed,4=Thu,5=Fri,6=Sat
  let _weekendDays = [5, 6];
  let _holidaySet = new Set(); // تواريخ ISO 'YYYY-MM-DD'

  /* يُستدعى مرة واحدة في بداية schedule()/analyzeMilestoneAnchor —
     يضبط حالة التقويم لهذا الاستدعاء تحديداً (لا تسريب بين مشاريع
     مختلفة الإعدادات). cfg: {holidays:[...], weekendDays:[...]} */
  function configureCalendar(cfg){
    _weekendDays = (cfg && Array.isArray(cfg.weekendDays) && cfg.weekendDays.length) ? cfg.weekendDays : [5, 6];
    _holidaySet = new Set((cfg && Array.isArray(cfg.holidays)) ? cfg.holidays : []);
  }
  function _isoOf(date){
    const x = new Date(date);
    return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
  }
  /* ============================================================
     تقويمٌ لكل بند — ويُبدِل تقويمَ المشروع لا يُضاف إليه
     ------------------------------------------------------------
     بعضُ البنود تجري برتمٍ غير رتم المشروع: صبُّ الخرسانة يُعالَج
     سبعة أيامٍ في الأسبوع، والتخليص الجمركيُّ لا يعرف عطلتَنا،
     والمعدّةُ المؤجَّرة تُحسَب بالأيام التقويمية.

     واليوم لا سبيل للتعبير عن ذلك إلا **تضخيمُ المدة** — أي أن
     يُكتَب «تسعةُ أيامِ عمل» عن سبعةِ أيامٍ متّصلة. وهي كذبةٌ
     تُفسِد كل رقمٍ مشتقٍّ منها: الفائض، والمسار الحرج، والكلفة،
     والجهدُ المقارَن بالمدة. ثمّ تنكسر أوّلَ ما تُضاف إجازة.

     **ويُبدِل لا يُضاف**: لو كان التقويمان يُجمَعان (عطلةُ المشروع
     ثمّ عطلةُ البند) لاستحال التعبيرُ عن «يعمل كلَّ الأيام» — وهو
     الحاجةُ الأولى. والإبدالُ يُعبّر عن الاثنين.

     وتقويمُ البند من شكل تقويم المشروع والمورد نفسه
     (`{weekendDays, holidays}`) — مفردةٌ واحدة لا ثلاث.
     ============================================================ */
  function isWorkingDay(date, cal) {
    const wk = cal ? cal.wk : _weekendDays;
    const hs = cal ? cal.hs : _holidaySet;
    const d = date.getDay();
    if (wk.includes(d)) return false;
    if (hs.has(_isoOf(date))) return false;
    return true;
  }

  /* يُطبَّع مرّةً لا عند كل يومٍ يُفحَص: القائمةُ مجموعةً والعطلةُ
     كما هي. و`null` تعني «تقويم المشروع» فلا يُبنى شيء */
  /* ============================================================
     تقويمٌ بلا يومِ عملٍ واحد ليس تقويماً — وهو تعليقٌ لا خطأ
     ------------------------------------------------------------
     `addWorkingDays` تمشي يوماً يوماً حتى تعدّ ما يكفي من أيام
     العمل. فتقويمٌ كلُّ أيامه السبعة عطلةٌ **لا تنتهي منه حلقة**:
     الصفحة تتجمّد، لا خطأٌ يُرمى ولا رسالةٌ تُقال. قِيس فتعلّقت
     الجدولةُ ولم ترجع.

     وهو بلوغٌ سهل: سبعُ نقراتٍ في المحرِّر، أو خطةٌ تُستورَد فيها
     `weekendDays` بسبعة. فالحارسُ هنا في المحرك لا في المحرِّر —
     الملفُّ لا يمرّ بالمحرِّر أصلاً.

     ويُردّ إلى تقويم المشروع ولا يُسكَت عنه: يُعلَّم البندُ
     (`_calInvalid`) فيراه مدقّقُ صحة الخطة ويقوله لصاحبه.
     ============================================================ */
  function normCal(cfg){
    if (!cfg) return null;
    const wk = Array.isArray(cfg.weekendDays) ? cfg.weekendDays.filter(d => d >= 0 && d <= 6) : [];
    if (new Set(wk).size >= 7) return false;      // لا يومَ عمل فيه
    const hs = new Set(Array.isArray(cfg.holidays) ? cfg.holidays : []);
    return { wk, hs };
  }

  /* تقويمُ البند إن كان له، وإلا فتقويم المشروع (`null`).
     ويُخبَّأ على البند نفسه ليُبنى مرّةً في الجدولة الواحدة */
  function calOf(t){
    if (!t || !t.calendar) return null;
    if (t._calSrc !== t.calendar){
      t._calSrc = t.calendar;
      t._calN = normCal(t.calendar);
    }
    /* `false` = تقويمٌ لا يومَ عمل فيه: يُردّ إلى تقويم المشروع
       ويُعلَّم ليُقال، ولا يُترَك فتتجمّد الحلقة */
    if (t._calN === false){ t._calInvalid = true; return null; }
    t._calInvalid = false;
    return t._calN;
  }
  function startOfDay(d){ const x=new Date(d); x.setHours(0,0,0,0); return x; }
  function addCalDays(d,n){ const x=new Date(d); x.setDate(x.getDate()+n); return x; }

  /* ============================================================
     آخرُ يومِ عملٍ في هذا التاريخ أو قبله — الأساسُ الغائب
     ------------------------------------------------------------
     كان للمحرّك `nextWorkingDay` (إلى الأمام) ولا مقابلَ له إلى
     الخلف، فبقي سقفُ النهاية المتأخّرة (`lf`) يُؤخَذ كما هو ولو لم
     يكن يومَ عملٍ في تقويم صاحبه: بندٌ يعمل الأحدَ وحده يُحَدُّ
     بنهاية المشروع يومَ خميس، فتُحسَب بدايتُه المتأخّرة من يومٍ لا
     يعمل فيه — فيخرج الفائضُ زائداً بمقدار المسافة إلى آخر أحد.
     ============================================================ */
  function prevWorkingDay(date, cal){
    let d = startOfDay(date);
    while(!isWorkingDay(d, cal)) d = addCalDays(d,-1);
    return d;
  }
  // أول يوم عمل في أو بعد التاريخ
  function nextWorkingDay(date, cal){
    let d = startOfDay(date);
    while(!isWorkingDay(d, cal)) d = addCalDays(d,1);
    return d;
  }
  // إضافة (n) يوم عمل إلى تاريخ بداية عمل، وإرجاع تاريخ نهاية يوم العمل
  // مدة 1 يوم = نفس يوم البداية. مدة 5 = خمسة أيام عمل.
  function addWorkingDays(start, dur, cal){
    let d = nextWorkingDay(start, cal);
    let counted = 1;
    while(counted < dur){
      d = addCalDays(d,1);
      if(isWorkingDay(d, cal)) counted++;
    }
    return d;
  }
  // عدد أيام العمل بين تاريخين (شاملاً الطرفين)
  /* حساب أيام العمل بين تاريخين — صيغة مغلقة O(1) بدل التعداد اليومي
     (كان O(الفارق بالأيام) — يُثقل حساباً حرجاً كالمسار الحرج حين
     يمتد الفارق (كالوقت الفائض/Slack) لمئات أو آلاف الأيام).

     وكان هنا تحفّظٌ مكتوب: «صالحة بلا إجازات مخصّصة — تحتاج مراجعة
     إن أُضيف تقويم قابل للتخصيص». وقد أُضيف الاثنان: الإجازاتُ
     تُطرَح أسفلَه بعددها لا بطول المدى (فيبقى المكسب)، والتقويمُ
     يُمرَّر وسيطاً فتُحسَب أيامُ البند برتمه هو. */
  function workingDaysBetween(a,b,cal){
    const wkd = cal ? cal.wk : _weekendDays;
    const hol = cal ? cal.hs : _holidaySet;
    const s=nextWorkingDay(a, cal), e=startOfDay(b);
    if(e<s) return 0;
    const totalCalDays = Math.round((e-s)/MS_DAY) + 1;
    const workDaysPerWeek = 7 - wkd.length; // معمَّم بدل افتراض 5 ثابتة
    const fullWeeks = Math.floor(totalCalDays/7);
    let n = fullWeeks*workDaysPerWeek;
    const remainder = totalCalDays%7;
    let dow = s.getDay();
    for(let i=0;i<remainder;i++){
      if(!wkd.includes(dow)) n++;
      dow=(dow+1)%7;
    }
    // اطرح الإجازات المخصّصة الواقعة ضمن المدى (وليست أصلاً عطلة أسبوعية
    // كي لا تُطرَح مرتين) — بأداء O(عدد الإجازات) لا O(طول المدى الزمني)،
    // يحافظ على مكسب الأداء من المرحلة 0 حتى مع تقويم مخصّص
    if(hol.size){
      hol.forEach(iso=>{
        const hd=new Date(iso+'T00:00:00');
        if(hd>=s && hd<=e && !wkd.includes(hd.getDay())) n--;
      });
    }
    return Math.max(0,n);
  }
  // اليوم التالي القابل للعمل (لبداية مهمة بعد انتهاء سابقتها)
  function dayAfter(date, cal){ return nextWorkingDay(addCalDays(startOfDay(date),1), cal); }

  /* ---------- بناء بنية الشجرة من القائمة المسطحة ---------- */
  // كل مهمة: {id,name,duration,level,collapsed,percent,milestone,deps:[{id,type,lag}],manualStart}
  // النوع: FS,SS,FF,SF  | type افتراضي FS
  function computeSummaryFlags(tasks){
    for(let i=0;i<tasks.length;i++){
      const t=tasks[i];
      t.isSummary = (i+1<tasks.length) && tasks[i+1].level > t.level;
    }
  }

  /* ---------- الجدولة التلقائية ---------- */
  function schedule(tasks, projectStart, calendarConfig){
    configureCalendar(calendarConfig);
    computeSummaryFlags(tasks);
    const byId = {}; tasks.forEach(t=>byId[t.id]=t);
    const pStart = nextWorkingDay(projectStart);

    // ترتيب طوبولوجي للمهام الورقية (غير الملخّصة) حسب التبعيات
    const leaves = tasks.filter(t=>!t.isSummary);
    const order = topoSort(leaves, byId);

    /* يُنفَّذ التمريرة الأمامية الكاملة — قابلة للاستدعاء مرتين لدعم
       ALAP (أقصى تأخير ممكن): التمريرة الأولى تكتشف "أقصى تأخير" عبر
       المسار الحرج (t._lateStart)، والثانية تُطبّقه كأرضية إلزامية على
       مهام ALAP فتُعاد جدولتها هي ومن يعتمد عليها بدقة. */
    function forwardPass(){
      order.forEach(t=>{
        let earliest = pStart;
        const dur = t.milestone ? 1 : Math.max(1, t.duration||1);
        /* تقويمُ هذا البند — وبه يُحسَب كلُّ ما يخصّه. والتأخيرُ على
           الرابط يُعَدّ بتقويم **اللاحقة**: التأخيرُ انتظارٌ تنتظره
           هي، فيُقاس برتمها لا برتم من تنتظره */
        const cal = calOf(t);
        (t.deps||[]).forEach(dep=>{
          const p = byId[dep.id];
          if(!p || p.isSummary) return; // التبعيات على الأوراق فقط
          const lag = dep.lag||0;
          const type = dep.type||'FS';
          let cand;
          // الأنواع الأربعة بدقة:
          // FS: تبدأ بعد انتهاء السابقة | SS: تبدأ مع بداية السابقة
          // FF: تنتهي مع انتهاء السابقة | SF: تنتهي مع بداية السابقة
          if(type==='FS'){
            cand = dayAfter(p._finish, cal);
            if(lag) cand = shiftFwd(cand, lag, cal);
          } else if(type==='SS'){
            cand = p._start;
            if(lag) cand = shiftFwd(cand, lag, cal);
          } else if(type==='FF'){
            // النهاية = نهاية السابقة (+lag)، نحسب البداية للخلف
            let reqFinish = p._finish;
            if(lag) reqFinish = shiftFwd(reqFinish, lag, cal);
            cand = backWorkingDays(reqFinish, dur, cal);
          } else { // SF
            let reqFinish = p._start;
            if(lag) reqFinish = shiftFwd(reqFinish, lag, cal);
            cand = backWorkingDays(reqFinish, dur, cal);
          }
          if(cand>earliest) earliest=cand;
        });
        /* ============================================================
           نمط الجدولة: تلقائي (Auto) أو يدوي (Manual) — كما في MS Project
           ------------------------------------------------------------
           تلقائية: التاريخ نتيجةٌ تُحسب من موضع المهمة في الشبكة —
             التبعيات والقيود والتقويم. manualStart هنا *أرضية* لا أكثر
             («لا تبدأ قبل»)، وهو سلوك التطبيق منذ نشأته.

           يدوية: التاريخ قرارٌ يحتفظ بقيمته. لا تُحرّكها تبعية ولا قيد؛
             تبقى حيث وضعها صاحب الخطة حتى لو صارت تسبق ما تعتمد عليه.
             وهذا ليس خطأً يُصحَّح بصمت: قد يكون تثبيتاً متعمَّداً لموعد
             خارجي (زيارة، اعتماد، حجز قاعة). لذلك تُسجَّل المخالفة في
             _manualConflict ويُبلَّغ عنها في «صحة الخطة» — يُقال للمستخدم
             ما يعنيه قراره، ولا يُنقَض عليه.

           الافتراضي «تلقائي»: كل مهمة قائمة بلا الحقل تبقى كما هي تماماً.
           ============================================================ */
        const isManual = t.scheduleMode === 'manual';
        if(isManual){
          const fixed = t.manualStart ? nextWorkingDay(new Date(t.manualStart), cal) : null;
          const fixedStart = (fixed && !isNaN(fixed.getTime())) ? fixed : nextWorkingDay(earliest, cal);
          t._manualConflict = fixedStart < earliest;   // تسبق ما تعتمد عليه
          t._constraintViolation = false;         // القيود لا تُطبَّق على اليدوية
          t._start = fixedStart;
          t._finish = t.milestone ? fixedStart : addWorkingDays(fixedStart, dur, cal);
          return;
        }
        t._manualConflict = false;
        if(t.manualStart){
          const ms=nextWorkingDay(new Date(t.manualStart), cal);
          if(ms>earliest) earliest=ms;
        }
        // ALAP (أقصى تأخير ممكن): أرضية إضافية من التمريرة الأولى —
        // لا أثر لها في التمريرة الأولى نفسها (لا قيمة محسوبة بعد)
        if(t.constraintType==='ALAP' && t._alapFloor && t._alapFloor>earliest){
          earliest = t._alapFloor;
        }
        // قيود التواريخ (Constraints) — لها الكلمة الأخيرة:
        // SNET: لا تبدأ قبل التاريخ (أرضية بداية)
        // MSO: يجب أن تبدأ في التاريخ بالضبط (فرض + كشف تعارض)
        // MFO: يجب أن تنتهي في التاريخ بالضبط (فرض على البداية المحسوبة للخلف)
        // FNET: لا تنتهِ قبل التاريخ (أرضية نهاية تُحوَّل لأرضية بداية)
        // SNLT: لا تبدأ بعد التاريخ (سقف ناعم — تحذير لا فرض)
        // FNLT: لا تنتهِ بعد التاريخ (سقف ناعم على النهاية المتوقَّعة)
        // ALAP: أقصى تأخير ممكن دون تأخير المشروع (يحتاج تمريرتين — انظر أسفل schedule())
        t._constraintViolation = false;
        if(t.constraintType && t.constraintDate){
          const cd = nextWorkingDay(new Date(t.constraintDate), cal);
          if(!isNaN(cd.getTime())){
            if(t.constraintType==='SNET'){
              if(cd>earliest) earliest=cd;
            } else if(t.constraintType==='MSO'){
              if(earliest>cd) t._constraintViolation = true; // التبعيات تتطلب تاريخاً بعد القيد
              earliest = cd;
            } else if(t.constraintType==='MFO'){
              const reqStart = backWorkingDays(cd, dur, cal);
              if(earliest>reqStart) t._constraintViolation = true; // التبعيات تتطلب بداية أبعد من الممكن لتحقيق هذه النهاية
              earliest = reqStart;
            } else if(t.constraintType==='FNET'){
              const floorStart = backWorkingDays(cd, dur, cal);
              if(floorStart>earliest) earliest=floorStart;
            } else if(t.constraintType==='SNLT'){
              if(earliest>cd) t._constraintViolation = true; // قيد ناعم: يُنتهَك إن تجاوزته التبعيات، لا يُفرَض
            } else if(t.constraintType==='FNLT'){
              const projectedFinish = addWorkingDays(earliest, dur, cal);
              if(projectedFinish>cd) t._constraintViolation = true;
            }
          }
        }
        const start = nextWorkingDay(earliest, cal);
        t._start = start;
        t._finish = t.milestone ? start : addWorkingDays(start, dur, cal);
      });
    }

    forwardPass();
    rollupSummaries(tasks, pStart);
    computeCriticalPath(tasks, byId);

    // مهام ALAP: استخدم "أقصى تأخير ممكن" (اكتُشف بالتمريرة الأولى عبر
    // المسار الحرج) كأرضية إلزامية، ثم أعد الجدولة كاملةً — يضمن أن
    // التأخير يتسرّب بدقة لكل من يعتمد على هذه المهام أيضاً
    const alapTasks = leaves.filter(t=>t.constraintType==='ALAP');
    if(alapTasks.length){
      alapTasks.forEach(t=>{ if(t._lateStart) t._alapFloor = t._lateStart; });
      forwardPass();
      rollupSummaries(tasks, pStart);
      computeCriticalPath(tasks, byId);
    }

    return tasks;
  }

  function shiftFwd(date,lag,cal){
    let d=startOfDay(date), step=lag>0?1:-1, count=Math.abs(lag);
    while(count>0){ d=addCalDays(d,step); if(isWorkingDay(d, cal)) count--; }
    return d;
  }
  function backWorkingDays(finish, dur, cal){
    let d=startOfDay(finish), counted=1;
    while(counted<dur){ d=addCalDays(d,-1); if(isWorkingDay(d, cal)) counted++; }
    return nextWorkingDay(d, cal);
  }

  /* ============================================================
     مدّةُ البند تُقاس بتقويمه هو — وإلا كَذَب العرض
     ------------------------------------------------------------
     بندٌ مدّتُه سبعةُ أيامٍ بتقويمٍ يعمل كلَّ الأيام يمتدّ من الثلاثاء
     إلى الإثنين. فإن عُدَّت أيامُه بتقويم المشروع خرجت **خمسة** —
     ويقرأ صاحبُ الخطة «خمسة أيام عمل» عن بندٍ كتب مدّته سبعة. قِيس
     فكان كذلك.

     فالعدُّ هنا، في موضعٍ واحد تعبره الواجهة كلُّها، لا في كل موضعِ
     عرضٍ يتذكّر كاتبُه أن يُمرّر التقويم — وموضعٌ واحد يُنسى يكفي.
     ============================================================ */
  function taskWorkingDays(t){
    if (!t || !t._start || !t._finish) return 0;
    return workingDaysBetween(t._start, t._finish, calOf(t));
  }

  function topoSort(leaves, byId){
    const visited={}, temp={}, out=[];
    function visit(t){
      if(visited[t.id]) return;
      if(temp[t.id]) return; // دورة — تجاهل
      temp[t.id]=true;
      (t.deps||[]).forEach(dep=>{ const p=byId[dep.id]; if(p&&!p.isSummary) visit(p); });
      temp[t.id]=false; visited[t.id]=true; out.push(t);
    }
    leaves.forEach(visit);
    return out;
  }

  // كشف الدورات: يُرجع قائمة معرّفات المهام المتورّطة في دورة
  function detectCycles(tasks){
    const byId={}; tasks.forEach(t=>byId[t.id]=t);
    const state={}; // 0=غير مزار,1=قيد الزيارة,2=منتهٍ
    const inCycle=new Set();
    function visit(t,path){
      if(state[t.id]===2) return;
      if(state[t.id]===1){ // وجدنا دورة
        const idx=path.indexOf(t.id);
        if(idx>=0) path.slice(idx).forEach(id=>inCycle.add(id));
        return;
      }
      state[t.id]=1; path.push(t.id);
      (t.deps||[]).forEach(dep=>{ const p=byId[dep.id]; if(p) visit(p,path); });
      path.pop(); state[t.id]=2;
    }
    tasks.forEach(t=>visit(t,[]));
    return [...inCycle];
  }

  function rollupSummaries(tasks, projectStart){
    // معالجة بترتيب عكسي لضمان احتواء الأبناء أولاً
    for(let i=tasks.length-1;i>=0;i--){
      const t=tasks[i];
      if(!t.isSummary) continue;
      const kids=childrenOf(tasks,i);
      /* مرحلةٌ بلا أبناءٍ لا تُؤرَّخ بالساعة: `new Date()` في محرّكٍ
         نقيّ يجعل المخرَجَ مختلفاً في كل نداء، فلا يُقاس ولا يُقارَن —
         وأوّلُ ما يكشفه اختبارٌ يُعيد الجدولة مرّتين. فبدايةُ المشروع. */
      if(!kids.length){ t._start=t._start||startOfDay(projectStart); t._finish=t._finish||t._start; continue; }
      let mn=kids[0]._start, mx=kids[0]._finish;
      kids.forEach(k=>{
        if(k._start<mn) mn=k._start;
        if(k._finish>mx) mx=k._finish;
      });
      t._start=mn; t._finish=mx;
      /* الأبناءُ يُعالَجون قبل آبائهم (الترتيبُ عكسيّ)، فنسبةُ الحزمة
         المحسوبة جاهزةٌ حين تقرؤها المرحلة — engine/progress.js */
      t._rollupPct = combine(kids.map(k => ({ t: k, wd: workingDaysBetween(k._start,k._finish,calOf(k)) })));
    }
  }
  function childrenOf(tasks,idx){
    const lvl=tasks[idx].level, kids=[];
    for(let i=idx+1;i<tasks.length;i++){
      if(tasks[i].level<=lvl) break;
      if(tasks[i].level===lvl+1) kids.push(tasks[i]);
    }
    return kids;
  }
  function descendantsOf(tasks,idx){
    const lvl=tasks[idx].level, out=[];
    for(let i=idx+1;i<tasks.length;i++){
      if(tasks[i].level<=lvl) break;
      out.push(tasks[i]);
    }
    return out;
  }

  /* ---------- المسار الحرج (CPM مبسّط على الأوراق) ---------- */
  function computeCriticalPath(tasks, byId){
    tasks.forEach(t=>t._critical=false);
    const leaves=tasks.filter(t=>!t.isSummary);
    if(!leaves.length) return;
    // نهاية المشروع
    let projFinish=leaves[0]._finish;
    leaves.forEach(t=>{ if(t._finish>projFinish) projFinish=t._finish; });

    // بناء الخلفاء
    const succ={}; leaves.forEach(t=>succ[t.id]=[]);
    leaves.forEach(t=>(t.deps||[]).forEach(d=>{ if(succ[d.id]) succ[d.id].push(t.id); }));

    // Late finish/start بترتيب عكسي طوبولوجي — تمريرة عكسية كاملة:
    // تستخدم الأزمنة المتأخرة للخلف (LS/LF) لا المبكرة، وتحترم نوع كل
    // تبعية (FS/SS/FF/SF) واتجاه التأخير (lag) بمعكوس منطق التمريرة الأمامية.
    const order=topoSort(leaves,byId);
    const lf={}, ls={};
    /* ============================================================
       والعكسيّةُ مرآةُ الأمامية: تقويمُ البند الذي يُوضَع
       ------------------------------------------------------------
       التمريرةُ الأمامية تحسب كلَّ شيءٍ بـ`calOf(t)` — المدة واللاحقة
       والتأخير. وكانت هذه تحسب كلَّ شيءٍ بتقويم المشروع، فتُخرج
       **فائضاً معقولاً وكاذباً**: قِيس بندٌ يعمل الأحدَ وحده فأعلن
       المحرّكُ فائضاً ٤ وغيرَ حرج، وتأخيرُه يوماً واحداً من أيام عمله
       يُحرّك نهايةَ المشروع. الفائضُ الحقيقيّ صفر.

       ولا يكفي أن يُمرَّر تقويمٌ ما: يُمرَّر **التقويم نفسه** الذي
       وضعت به التمريرةُ الأمامية هذا البند، وإلا اختلف الحسابان
       فصار الفائضُ فرقاً بين مسطرتين.
       ============================================================ */
    const shiftBack=(d,lag,cal)=>lag?shiftFwd(d,-lag,cal):startOfDay(d);
    for(let i=order.length-1;i>=0;i--){
      const t=order[i];
      const cal=calOf(t);
      const dur=t.milestone?1:Math.max(1,workingDaysBetween(t._start,t._finish,cal));
      // نجمع القيود كلها كسقف على LF؛ قيود البداية تُحوَّل إلى نهاية بإضافة المدة
      // السقف الكلاسيكي: نهاية أي مهمة المتأخرة لا تتجاوز نهاية المشروع —
      // ضروري للسوابق المقيّدة ببدايتها فقط (SS/SF) التي لا قيد على نهايتها
      let m=projFinish;
      const consider=cand=>{ if(cand && cand<m) m=cand; };
      succ[t.id].forEach(sid=>{
        const s=byId[sid];
        const dep=(s.deps||[]).find(d=>d.id===t.id);
        const type=(dep&&dep.type)||'FS', lag=(dep&&dep.lag)||0;
        if(type==='FS'){
          // ES(s) ≥ EF(t)+1+lag  ⇐  LF(t) ≤ LS(s)−1−lag
          consider(shiftBack(dayBefore(ls[sid], cal), lag, cal));
        } else if(type==='SS'){
          // ES(s) ≥ ES(t)+lag  ⇐  LS(t) ≤ LS(s)−lag
          const candLS=shiftBack(ls[sid], lag, cal);
          consider(t.milestone?candLS:addWorkingDays(candLS, dur, cal));
        } else if(type==='FF'){
          // EF(s) ≥ EF(t)+lag  ⇐  LF(t) ≤ LF(s)−lag
          consider(shiftBack(lf[sid], lag, cal));
        } else { // SF: EF(s) ≥ ES(t)+lag  ⇐  LS(t) ≤ LF(s)−lag
          const candLS=shiftBack(lf[sid], lag, cal);
          consider(t.milestone?candLS:addWorkingDays(candLS, dur, cal));
        }
      });
      /* السقفُ يُردُّ إلى يوم عملٍ في تقويم البند قبل أن يُحسَب منه:
         `backWorkingDays` تعدُّ من يومٍ تفترضه يومَ عمل، وسقفٌ واقعٌ
         في عطلة هذا البند يدفع بدايتَه المتأخّرة إلى الأمام فيتضخّم
         الفائض. وهذا ما بقي بعد تمرير التقويم: قِيس فائضاً ١ والمقيسُ
         صفر، حتى رُدَّ السقف. */
      lf[t.id]=prevWorkingDay(m, cal);
      ls[t.id]=t.milestone?lf[t.id]:backWorkingDays(lf[t.id],dur,cal);
      t._lateStart = ls[t.id]; // يُستخدَم لتطبيق قيد ALAP في التمريرة الثانية (انظر schedule())
    }
    // total float = LS - ES ; حرجة إن كان ~0
    leaves.forEach(t=>{
      const slack=workingDaysSigned(t._start, ls[t.id], calOf(t));
      t._slack=slack;
      if(slack<=0) t._critical=true;
    });
    // تمييز الملخّص حرجاً إن كان أي ابن حرجاً
    for(let i=0;i<tasks.length;i++){
      if(tasks[i].isSummary){
        t_anyCrit(tasks,i);
      }
    }
    function t_anyCrit(list,idx){
      const des=descendantsOf(list,idx);
      list[idx]._critical = des.some(d=>!d.isSummary && d._critical);
    }
  }
  /* ============================================================
     هاتان كانتا **لا تقبلان تقويماً أصلاً**
     ------------------------------------------------------------
     وذلك هو الثقبُ البنيويّ: سائرُ دالّات حساب الأيام تأخذ التقويم
     وسيطاً أخيراً اختيارياً، أمّا هاتان فلم يكن لهما موضعٌ يُمرَّر
     فيه — فكلُّ نداءٍ لهما كان يحسب بتقويم المشروع قسراً، ولو كان
     صاحبُ الحساب بنداً له تقويمُه.

     و`workingDaysSigned` هي حاسبةُ الفائض نفسها (`_slack`)، فبقاؤها
     بلا تقويم كان يُخرج فائضاً معقولاً وكاذباً.
     ============================================================ */
  function dayBefore(date, cal){
    let d=addCalDays(startOfDay(date),-1);
    while(!isWorkingDay(d, cal)) d=addCalDays(d,-1);
    return d;
  }
  function workingDaysSigned(a,b,cal){
    if(b>=a) return workingDaysBetween(a,b,cal)-1;
    return -(workingDaysBetween(b,a,cal)-1);
  }

  /* ---------- صياغة التواريخ ---------- */
  const AR_MONTHS=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  /* أسماء الشهور تُحقَن ولا تُستورَد: المحرك لا يعرف طبقة الترجمة،
     ولو استوردها لانقلبت التبعية ولصار المحرك غير قابل للاختبار
     وحده. الافتراض عربي، ومن أراد غيره يحقنه */
  /* ============================================================
     القصُّ اختيارٌ لا أصل — والعربية لا تُختصَر بالقصّ
     ------------------------------------------------------------
     كان الأصل قصَّ الشهر إلى أربعة أحرف، وهو في الإنجليزية عُرفٌ
     قائم (September → Sep). أمّا العربية فليس لأشهرها اختصارٌ
     متعارَف، والقصُّ يُنتج **غيرَ كلمة**: تسعةٌ من اثني عشر تخرج
     كذلك — يناي، فبرا، أبري، يوني، يولي، أغسط، سبتم، أكتو، نوفم.
     ولا يقرؤها أحد اختصاراً، بل خطأً في الرسم.

     وقِيس في متصفّحٍ حقيقي أن الاسم الكامل يسع: أعرضُه «سبتمبر»
     عند خمسةٍ وسبعين بكسلاً في خانةٍ متاحُها خمسةٌ وسبعون — فوُسِّع
     العمود قليلاً ليبقى هامشٌ لاختلاف الخطوط بين الأجهزة.

     فصار الغياب يعني «بلا قصّ»، ومن أراده طلبه صراحةً.
     ============================================================ */
  let _months = AR_MONTHS, _monthCut = Infinity;
  function setMonthNames(names, cut){
    _months = (names && names.length === 12) ? names : AR_MONTHS;
    _monthCut = (cut == null) ? Infinity : cut;
  }
  function monthNames(){ return _months.slice(); }
  function fmt(d){
    if(!d) return '—';
    const x=new Date(d);
    return `${String(x.getDate()).padStart(2,'0')} ${_months[x.getMonth()].slice(0,_monthCut)} ${x.getFullYear()}`;
  }
  function fmtISO(d){ if(!d) return ''; const x=new Date(d); return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`; }

  /* ============================================================
     تحليل الارتكاز على معلم (Milestone Anchor Analysis)
     ------------------------------------------------------------
     تحليل فقط — لا يُعدّل الجدول الفعلي. يحسب للخلف عبر سلسلة أسلاف
     معلم مستهدَف (كل مهمة يعتمد عليها المعلم بشكل متعدٍّ) أقصى تاريخ
     ممكن لبداية/نهاية كل مهمة في السلسلة لتحقيق تاريخ المعلم المطلوب،
     ثم يقارن بالجدولة الأمامية الفعلية الحالية لتحديد إن كان الجدول
     يحتاج ضغطاً (وبكم يوم عمل بالضبط).
     ============================================================ */
  function analyzeMilestoneAnchor(tasks, milestoneId, targetDate, calendarConfig){
    configureCalendar(calendarConfig);
    const byId = {}; tasks.forEach(t=>byId[t.id]=t);
    const milestone = byId[milestoneId];
    if(!milestone) return null;

    // اجمع كل الأسلاف (المهام التي يعتمد عليها المعلم، بشكل متعدٍّ عبر deps)
    const ancestors = new Set();
    (function collect(id){
      const t = byId[id]; if(!t) return;
      (t.deps||[]).forEach(d=>{
        if(byId[d.id] && !ancestors.has(d.id)){ ancestors.add(d.id); collect(d.id); }
      });
    })(milestoneId);
    const chainIds = [milestoneId, ...ancestors];
    const chainSet = new Set(chainIds);

    // مرّر للخلف من المعلم عبر deps؛ لكل مهمة سلف خذ القيد الأكثر تشدداً
    // (الأبكر) بين كل مَن يعتمد عليها ضمن السلسلة
    const requiredFinish = {}, requiredStart = {};
    const td = startOfDay(new Date(targetDate));
    requiredFinish[milestoneId] = td; requiredStart[milestoneId] = td;

    const queue = [milestoneId];
    while(queue.length){
      const succId = queue.shift();
      const succ = byId[succId];
      const succRS = requiredStart[succId], succRF = requiredFinish[succId];
      (succ.deps||[]).forEach(dep=>{
        const predId = dep.id, pred = byId[predId];
        if(!pred) return;
        const lag = dep.lag||0, type = dep.type||'FS';
        /* رتمان لا رتمٌ واحد: **التأخيرُ** يُعَدّ برتم اللاحقة كما
           عدّته التمريرةُ الأمامية حين وضعتها، و**المدّةُ** برتم
           السابقة لأنها مدّتُها هي. وخلطُهما يُخرج ضغطاً مطلوباً
           بعددٍ خاطئ، فتُعتمَد خطةٌ لا تبلغ التاريخ. */
        const sCal = calOf(succ), pCal = calOf(pred);
        let candFinish=null, candStart=null;
        if(type==='FS'){ candFinish = dayBefore(shiftFwd(succRS,-lag,sCal), pCal); }
        else if(type==='SS'){ candStart = shiftFwd(succRS,-lag,sCal); }
        else if(type==='FF'){ candFinish = shiftFwd(succRF,-lag,sCal); }
        else { candStart = shiftFwd(succRF,-lag,sCal); } // SF

        const dur = pred.milestone?1:Math.max(1,pred.duration||1);
        let thisFinish, thisStart;
        if(candFinish!==null){ thisFinish=candFinish; thisStart=backWorkingDays(thisFinish,dur,pCal); }
        else { thisStart=candStart; thisFinish=addWorkingDays(thisStart,dur,pCal); }

        const already = requiredFinish[predId];
        if(already===undefined || thisFinish<already){
          requiredFinish[predId]=thisFinish; requiredStart[predId]=thisStart;
          queue.push(predId);
        }
      });
    }

    // نقاط الدخول: مهام في السلسلة بلا أسلاف ضمن السلسلة نفسها
    const entryIds = chainIds.filter(id=>{
      const t=byId[id];
      return !(t.deps||[]).some(d=>chainSet.has(d.id));
    });

    // قارن بالبداية الفعلية الحالية (من آخر جدولة أمامية) — الفجوة القصوى
    // بين أي نقطة دخول تحدّد حجم الضغط المطلوب بالأيام
    let compressionDays = 0;
    entryIds.forEach(id=>{
      const t=byId[id];
      if(!t._start) return;
      const gap = workingDaysSigned(requiredStart[id], t._start, calOf(t));
      if(gap>compressionDays) compressionDays=gap;
    });

    // الفجوة الفعلية عند نقطة الارتكاز نفسها — مقياس مباشر لا يعتمد على
    // نقاط الدخول: إن كانت مهمة وسطية مقيّدة (SNET/manualStart) هي التي
    // تؤخّر الارتكاز، فلا تظهر الفجوة عند أي نقطة دخول إطلاقاً، فيُبلَّغ
    // المستخدم بضغط أقل من الحقيقي ثم «تنجح» خطة لا تُحقّق التاريخ فعلاً
    if(milestone._finish){
      const anchorGap = workingDaysSigned(td, milestone._finish, calOf(milestone));
      if(anchorGap>compressionDays) compressionDays=anchorGap;
    }

    // مهام مقفلة بقيد صارم (MSO/MFO) — موضعها الفعلي ثابت بصرف النظر
    // عمّا يتطلّبه التحليل العكسي؛ أي تعارض هنا حقيقي لا يُحَل بالضغط
    // (لا فائدة من اقتراح تحريك مهمة ستُعيدها الجدولة قسراً لتاريخ قيدها).
    // نُسجّلها لتُستبعَد من خطة الضغط، ونحسب فجوتها كضغط لا يمكن تغطيته.
    const hardLockedIds = new Set();
    let hardShortfall = 0;
    chainIds.forEach(id=>{
      const t=byId[id];
      if(!t.constraintType || !t.constraintDate) return;
      if(t.constraintType!=='MSO' && t.constraintType!=='MFO') return;
      hardLockedIds.add(id);
      const req=requiredStart[id]; if(!req || !t._start) return;
      const gap = workingDaysSigned(req, t._start, calOf(t)); // t._start هنا = تاريخ القيد المفروض فعلياً
      if(gap>hardShortfall) hardShortfall=gap;
    });
    if(hardShortfall>compressionDays) compressionDays=hardShortfall;

    return {
      feasible: compressionDays<=0,
      compressionDays,
      chainIds, chainSet, entryIds, hardLockedIds,
      requiredStart, requiredFinish,
      orderViolations: findOrderViolations(tasks, milestoneId, chainIds)
    };
  }

  /* ============================================================
     كشف انعكاس الترتيب (Order Violations)
     ------------------------------------------------------------
     يُرجع كل بند في سلسلة أسلاف نقطة الارتكاز ينتهي *بعد* نقطة
     الارتكاز نفسها — حالة سليمة حسابياً ومستحيلة واقعياً: «تأكيد
     جاهزية المكان» ينتهي يوم 15 بينما «يوم الفعالية» الذي يعتمد
     عليه يقع يوم 9. تنشأ من روابط SS/FF/SF بتداخل أوسع من مدة
     اللاحقة، أو من قيد صارم يثبّت الارتكاز قبل ما يغذّيه.
     يعمل على أي مصفوفة مجدولة (الحالية أو نسخة تجريبية) — مصدر
     واحد للحقيقة يستخدمه التحليل وواجهة التحقّق بعد الضغط معاً.
     ============================================================ */
  function findOrderViolations(tasks, anchorId, chainIds){
    const byId={}; tasks.forEach(t=>byId[t.id]=t);
    const anchor=byId[anchorId];
    if(!anchor || !anchor._finish) return [];
    const ids = chainIds || Object.keys(byId);
    const out=[];
    ids.forEach(id=>{
      if(id===anchorId) return;
      const t=byId[id];
      if(!t || t.isSummary || !t._finish) return;
      if(t._finish > anchor._finish){
        out.push({ id, name: t.name, finish: t._finish, lateBy: workingDaysSigned(anchor._finish, t._finish) });
      }
    });
    return out.sort((a,b)=>b.lateBy-a.lateBy);
  }

  return {
    isWorkingDay, nextWorkingDay, addWorkingDays, workingDaysBetween, taskWorkingDays,
    taskCalendar: calOf,
    addCalDays, startOfDay, dayAfter, dayBefore, shiftFwd, backWorkingDays,
    workingDaysSigned, schedule, computeSummaryFlags, analyzeMilestoneAnchor, findOrderViolations, configureCalendar,
    childrenOf, descendantsOf, fmt, fmtISO, setMonthNames, monthNames, detectCycles, MS_DAY
  };
})();
