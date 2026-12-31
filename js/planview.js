// מסך המדידה בסקר לבנייה: המדידה של המודד, נגיעה בעץ של המודד או במקום ריק מסמנת עץ עם מספר משלי,
// עריכה בשטח (מספר, הזזה של עץ שלי בלבד, ביטול סימון, ביטול פעולה), תחימת קטעים בפוליגון, ומיקום GPS.
// מספרי העצים נפרשים כך שלא יעלו זה על זה, עם קו מוביל לנקודה, ומתעדכנים לפי הזום.
(function (root) {
  'use strict';

  const MY = '#1565c0';      // עץ שלי בלי ייעוד (בשטח)
  const SURV = '#6b6b6b';    // עץ של המודד שעוד לא סומן
  const box = (x, y, w, hh) => ({ x, y, w, h: hh });
  const over = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  // כיווני המספר סביב הנקודה (מסך: y למטה), קודם למעלה
  const DIRS = [[1, -1], [-1, -1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1], [0, 1]];

  async function open(ctx) {
    const { survey: s, h, toast } = ctx;
    const g = ctx.geom;
    const L = root.L;
    const itm = g.crs === 'itm' && !!root.proj4;
    const toMap = (x, y) => itm ? L.latLng(...root.Plan.toLL(x, y)) : L.latLng(y - g.oy, x - g.ox);
    const fromMap = ll => itm ? root.Plan.fromLL(ll.lat, ll.lng) : [ll.lng + g.ox, ll.lat + g.oy];

    s.planPolys = s.planPolys || [];
    const surveyor = root.Plan.surveyorTrees(g, s.plan.treeBlock, s.plan.treeLayers);
    const svByH = new Map(surveyor.map(t => [t.h, t]));
    const svGrid = gridIndex(surveyor);

    // ---------- מצב ----------
    let mode = 'mark';          // mark | area | xy | dist | pan (הזזה בלבד, 1.259: נגיעה לא מוסיפה עץ)
    let selId = null;           // עץ נבחר
    let selPoly = null;         // תחום נבחר
    let moving = false;         // ממתין לנגיעה במיקום החדש
    let drawing = null;         // נקודות של תחום בציור
    let drawKind = 'poly';      // poly: תחום רגיל | bound: קו כחול
    let pickBound = false;      // ממתין לנגיעה בקו מהשרטוט
    let boundCand = null;       // הקו שנבחר מהשרטוט, לפני אישור
    // השרטוט בכרטיס הגרפי (js/plangl.js): glStart, glDraw למטה
    let glr = null, glCv = null, glKey = '', glRaf = 0;
    let aerial = await DB.getKV('planAerial', false);
    // רקע שחור כמו ב-BricsCAD, כשיש בקובץ צבעים (DWG, DXF)
    const hasStyle = !!(g.st && g.st.length);
    let dark = hasStyle && await DB.getKV('planDark', true);
    // ברירת מחדל: הצבעים המקוריים. בלחיצה: כל השרטוט בצבע אחד (לבן על שחור, שחור על לבן), כדי שהעצים יבלטו
    let mono = hasStyle && await DB.getKV('planMono', false);
    // מספרי המודד: בקובץ עם תכונות גלויות הם כבר בשרטוט עצמו
    let showSurv = await DB.getKV('planShowSurv', !hasStyle);
    const undo = [];
    // הייעוד בפועל (ידני, או אוטומטי לפי הגדרות הסקר) לצבע העץ
    const effSt = t => root.Construction ? root.Construction.statusOf(t, root.Construction.settingsOf(s)) : (t.status || '');
    let gpsWatch = null, gpsPos = null; const gpsKey = {};

    // ---------- מסך ----------
    const mapEl = h('div', { class: 'map-box plan-map' });
    const hint = h('div', { class: 'plan-hint' });
    const sheet = h('div', { class: 'plan-sheet hidden' });
    const legend = h('div', { class: 'plan-legend' });
    // מונה עצי המודד שסומנו, והדגשה בולטת של מה שעוד לא סומן (כדי לא לפספס עץ לפני שעוזבים את השטח)
    let missOn = await DB.getKV('planMiss', false);
    let jumpH = null;            // עץ המודד שאליו קפצנו אחרון
    const skipped = new Set();   // עצים שדילגו עליהם ב"הבא"
    const missTxt = h('span', {});
    const missChip = h('div', { class: 'plan-miss' },
      h('button', { class: 'pm-main', title: 'הדגשת עצי המודד שעוד לא סומנו', onclick: () => { missOn = !missOn; DB.setKV('planMiss', missOn); jumpH = null; updateBar(); redraw(); } }, missTxt),
      h('button', { class: 'pm-next', title: 'לעץ הקרוב שעוד לא סומן', onclick: nextMissing }, 'הבא ›'),
      // כמה עצים סומנו במדידה עד עכשיו, ומספר העץ האחרון שסומן (נגיעה מראה אותו במפה)
      h('button', { class: 'pm-count', title: 'עצים שסומנו במדידה / העץ האחרון שסומן', onclick: () => { const t = lastMarked(); if (t) { select(t.id); if (follow) setFollow(false); map.setView(toMap(t.px, t.py), Math.max(map.getZoom(), itm ? 21 : 4)); } } }),
      h('button', { class: 'pm-hide', title: 'הסתרת ההדגשה', 'aria-label': 'הסתרת ההדגשה', onclick: () => { missOn = false; DB.setKV('planMiss', false); jumpH = null; updateBar(); redraw(); } }, '✕'),
      h('button', { class: 'pm-bound', title: 'קו כחול: רק עצים בתוכו ועד 4 מ\' ממנו נספרים', onclick: () => { setMode('area'); if (!s.planBound) startPick(); } }, 'קו כחול'),
      h('button', { class: 'pm-layer', title: 'לא זוהו עצים של המודד: בחירת השכבות של העצים', onclick: () => pickTreeLayers() }, '🌳 לא זוהו עצים: בחירת שכבה'));
    const btn = (label, title, on, cls) => h('button', { class: 'txt ' + (cls || ''), title: title || null, 'aria-label': title || null, onclick: on }, label);
    const markBtn = btn('סימון עצים', 'נגיעה בעץ של המודד או במקום ריק', () => setMode('mark'));
    const areaBtn = btn('תחימה', 'תחימת קטע בפוליגון', () => setMode('area'));
    const xyBtn = btn('נ.צ', 'נגיעה בנקודה מראה את הנ"צ שלה (רשת ישראל וגוגל), ואפשר להקליד נ"צ ולראות איפה הוא במדידה', () => setMode(mode === 'xy' ? 'mark' : 'xy'));
    let xyPt = null; // הנקודה האחרונה במצב נ.צ
    let geoSel = [], geoPts = null; // מיקום לפי נ"צ: הנקודות שנבחרו, ונקודות המודד להצמדה (geoTap)
    const distBtn = btn('מרחק', 'מדידת מרחק בין שתי נקודות', () => setMode(mode === 'dist' ? 'mark' : 'dist'));
    // ori 1.259: "יד" להסתכלות בשרטוט בלי שכל נגיעה תוסיף עץ. ברירת המחדל נשארת סימון עצים
    const panBtn = btn('✋ הזזה', 'רק הזזה והגדלה של השרטוט: נגיעה לא מוסיפה ולא מסמנת עץ', () => setMode(mode === 'pan' ? 'mark' : 'pan'));
    let measA = null, measB = null; // נקודות מדידת המרחק
    // שכבות שכובו (לפי שם), לכל מדידה
    const LAYERS = g.layers || [];
    let hiddenL = new Set(await DB.getKV('planLayers:' + s.plan.id, []));
    let hidIdx = new Uint8Array(LAYERS.length);
    let hidVer = 0;
    const syncHid = () => {
      hidIdx = new Uint8Array(LAYERS.length); LAYERS.forEach((L, i) => { if (hiddenL.has(L[0])) hidIdx[i] = 1; });
      hidVer++; if (glr) glr.setHidden(hidIdx);
    };
    syncHid();
    const pathOn = i => !(g.pl && hidIdx[g.pl[i]]);
    const undoBtn = btn('↶', 'בטל פעולה אחרונה', doUndo);
    // GPS: במדידה ברשת ישראל, או בשרטוט על דף אחרי כיול
    const canGps = () => itm || !!(root.proj4 && root.Plan.isPaper(s.plan) && s.plan.cal);
    // כפתור מיקום כמו בגוגל מפות: עיגול בתוך עיגול
    const locIcon = () => { const d = document.createElement('span'); d.className = 'loc-ico';
      d.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3"/></svg>'; return d; };
    const gpsBtn = btn(locIcon(), 'המיקום שלי על השרטוט (GPS)', toggleGps, 'loc-btn');
    gpsBtn.hidden = !canGps();
    const layersBtn = btn('⋯', 'תצוגה', showLayers);
    const pdfBtn = btn('PDF', 'הפקת PDF של המדידה, לשליחה ולהדפסה', () => pdfDialog());
    pdfBtn.hidden = !root.PlanPdf || !!g.image;
    const layBtn = btn('שכבות', 'הדלקה וכיבוי של שכבות השרטוט', () => showLayerList());
    layBtn.hidden = !(g.layers && g.layers.length);
    const monoBtn = btn('צבע אחד', 'שרטוט בצבעים המקוריים / בצבע אחד', () => setMono(!mono));
    monoBtn.hidden = !hasStyle;
    function setMono(v) { mono = v; DB.setKV('planMono', v); monoBtn.textContent = mono ? 'צבעים' : 'צבע אחד'; monoBtn.classList.toggle('on', mono); redraw(); }
    if (mono) { monoBtn.textContent = 'צבעים'; monoBtn.classList.add('on'); }
    // כמה קובצי מדידה בסקר: לחיצה על השם מחליפה את הקובץ הראשי
    function planTitle() {
      const st = 'font-weight:600;min-width:min(160px,30vw);overflow:hidden;text-overflow:ellipsis;white-space:nowrap'; // 1.259: הכותרת היא גם מעבר הדפים, שלא תימחץ
      const plans = ctx.plans || [];
      if (plans.length < 2 || !ctx.askChoice) return h('span', { class: 'sp', style: st }, s.plan.name || 'מדידה');
      // ori (1.246.3): פותחים כל קובץ בלי להחליף את הראשי (הראשי = לאקסל ול-DXF בלבד)
      return h('button', { class: 'txt sp', style: st + ';text-align:right', title: 'פתיחת קובץ מדידה אחר', onclick: async () => {
        // 1.259: קודם הדפים של הקובץ הפתוח, אחריהם שאר הקבצים (שורה לקובץ)
        const id = await ctx.askChoice(plans.some(p => p.page != null && !p.file) && plans.length > 1 ? 'איזה דף או קובץ לפתוח?' : 'איזו מדידה לפתוח?', 'העצים שסימנת נשארים באותן קואורדינטות ומופיעים בכל הדפים והקבצים',
          plans.map(p => ({ value: p.id, label: p.label, primary: p.id === s.plan.id, hint: [p.id === s.plan.id ? 'פתוח עכשיו' : null, p.main ? 'ראשי' : null, p.page ? 'נטען ברקע' : null, p.file ? 'קובץ אחר' : null].filter(Boolean).join(' · ') || null })));
        if (id && id !== s.plan.id) close({ viewPlan: id });
      } }, (s.plan.name || 'מדידה') + ` ▾ (${plans.length})`);
    }
    const ov = h('div', { class: 'annot map-ov plan-ov' },
      h('div', { class: 'annot-bar' },
        planTitle(),
        h('div', { class: 'grp' }, markBtn, panBtn, areaBtn, xyBtn, distBtn),
        undoBtn, gpsBtn, monoBtn, layBtn, pdfBtn, layersBtn,
        btn('סגור', null, () => close(), 'save')),
      h('div', { class: 'annot-stage', style: 'position:relative;padding:0' }, mapEl, hint, legend, missChip, sheet));
    document.body.append(ov);
    // המונה עולה מעל החלון התחתון כשהוא פתוח
    const placeMiss = () => { missChip.style.bottom = sheet.classList.contains('hidden') ? '' : (sheet.offsetHeight + 20) + 'px'; };
    if (root.ResizeObserver) new ResizeObserver(placeMiss).observe(sheet);
    new MutationObserver(placeMiss).observe(sheet, { attributes: true, attributeFilter: ['class'] });
    const $$ = sel => [...document.querySelectorAll(sel)];

    // ---------- מפה ----------
    // המקום האחרון שבו עבדו על הסקר הזה (מרכז, זום וסיבוב)
    // המיקום האחרון נשמר לכל קובץ מדידה לחוד (קודם: אחד לכל הסקר)
    const viewKey = 'planView:' + s.id + ':' + s.plan.id;
    let last = await DB.getKV(viewKey, null) || await DB.getKV('planView:' + s.id, null);
    // ---------- סיבוב המפה ----------
    // Leaflet לא יודעת על הסיבוב: כל קופסת המפה מסובבת ב-CSS סביב מרכז המסך, וכל נגיעה מתורגמת חזרה
    // לנקודה במפה הלא מסובבת (mouseEventToContainerPoint). בזמן תנועת האצבעות רק ה-CSS זז (חלק גם בשרטוט כבד),
    // ובסוף התנועה קובעים מרכז, זום וסיבוב פעם אחת. ההזזה, ההגדלה והסיבוב באצבעות: "תנועת אצבעות" למטה
    const stage = mapEl.parentNode;
    let rot = 0;                      // הסיבוב הקבוע (ברדיאנים, עם כיוון השעון). העצים והמספרים מצוירים לפיו ישרים
    let th = 0, gx = 0, gy = 0, gk = 1; // מה שרואים עכשיו: סיבוב, הזזה והגדלה זמניים בזמן תנועת אצבעות
    let big = false;                  // קופסה ריבועית באורך האלכסון של המסך, כדי שבסיבוב לא יהיו פינות ריקות
    mapEl.style.touchAction = 'none';
    function layout(on) {
      const st = mapEl.style;
      if (on) {
        const W = stage.clientWidth, H = stage.clientHeight, D = Math.ceil(Math.hypot(W, H)) + 2;
        st.inset = 'auto'; st.width = st.height = D + 'px'; st.left = (W - D) / 2 + 'px'; st.top = (H - D) / 2 + 'px';
      } else st.inset = st.width = st.height = st.left = st.top = '';
      const ch = on !== big; big = on; return ch;
    }
    // השרטוט בכרטיס הגרפי (js/plangl.js). בזמן תנועת אצבעות הוא מצויר מחדש בכל פריים במצב האמיתי (חד), ולא נמתח ב-CSS
    const glLive = () => { if (glr && !glRaf) glRaf = requestAnimationFrame(() => { glRaf = 0; glDraw(); }); };
    function applyRot() { mapEl.style.transform = gx || gy || gk !== 1 || th ? `translate(${gx}px,${gy}px) scale(${gk}) rotate(${th}rad)` : ''; glLive(); }
    if (last && Number.isFinite(last.r) && last.r) { rot = th = last.r; layout(true); applyRot(); }
    // מרכז המסך (וגם מרכז קופסת המפה כשאין תנועה), בקואורדינטות של הדף
    function stageMid() { const r = stage.getBoundingClientRect(); return { x: r.left + stage.clientLeft + stage.clientWidth / 2, y: r.top + stage.clientTop + stage.clientHeight / 2 }; }
    // נקודה במסך -> נקודה במפה הלא מסובבת
    function toCont(X, Y) {
      const m = stageMid(), dx = (X - m.x - gx) / gk, dy = (Y - m.y - gy) / gk, c = Math.cos(th), sn = Math.sin(th);
      return L.point(mapEl.offsetWidth / 2 + c * dx + sn * dy, mapEl.offsetHeight / 2 - sn * dx + c * dy);
    }
    // נקודה במפה הלא מסובבת -> המסגרת של העצים והמספרים (מסובבת עם המסך, כדי שהמספרים יהיו ישרים)
    function toScr(p) {
      if (!rot) return p;
      const z = map.getSize(), x0 = z.x / 2, y0 = z.y / 2, c = Math.cos(rot), sn = Math.sin(rot), dx = p.x - x0, dy = p.y - y0;
      return L.point(x0 + c * dx - sn * dy, y0 + sn * dx + c * dy);
    }
    // גרירה, צביטה וכפתורי זום של Leaflet כבויים: הם לא יודעים על הסיבוב. במקומם "תנועת אצבעות" וכפתורים משלנו
    const map = L.map(mapEl, Object.assign(itm
      ? { maxZoom: 24 }
      : { crs: L.CRS.Simple, minZoom: -6, maxZoom: 9 },
      { zoomSnap: 0.25, zoomDelta: 0.5, attributionControl: false, zoomControl: false, doubleClickZoom: false, dragging: false, touchZoom: false, boxZoom: false }));
    map.mouseEventToContainerPoint = e => toCont(e.clientX, e.clientY);
    // נגיעות מהירות זו אחר זו מסמנות עצים, ולכן אין הגדלה בנגיעה כפולה
    let base = null, pref0 = 'גוגל – לוויין';
    async function setBase() {
      if (base) { map.removeLayer(base); base = null; }
      mapEl.classList.toggle('plan-white', !(aerial && itm) && !dark);
      mapEl.classList.toggle('plan-dark', !(aerial && itm) && dark);
      if (!(aerial && itm)) return;
      const pref = await DB.getKV('mapLayer', 'גוגל – לוויין');
      pref0 = pref;
      base = ctx.tileLayer(pref).addTo(map);
      base.bringToBack && base.bringToBack();
    }
    // השרטוט עצמו מצויר בקנבס של העצים (drawCad), עם הצבעים, סוגי הקו, המילויים והטקסטים מהקובץ
    const cad = prepCad(g);
    // שרטוט שהוא תמונה (סריקה, צילום)
    if (g.image && ctx.imageUrl) L.imageOverlay(ctx.imageUrl, [toMap(0, 0), toMap(g.image.w, g.image.h)], { interactive: false, pane: 'tilePane' }).addTo(map).bringToBack();
    // ori 1.261: תמונה חדה של מה שעל המסך לפי הזום (PDF: הדף מצויר ב-pdf.js, DWFx: אריחי התמונה שבגיליון), כמו MuPDF.
    // ctx.raster = { box: [x0,y0,x1,y1], basePpu, overview?() -> url, render(box, ppu, stale) -> canvas (פיקסל 0,0 = x0,y1), close() }
    const R = ctx.raster;
    let sharpL = null, sharpSeq = 0, sharpT = 0, ovrL = null;
    const rasterBox = b => [toMap(b[0], b[1]), toMap(b[2], b[3])];
    if (R && R.overview) R.overview().then(u => {
      if (!u || !map) return;
      ovrL = L.imageOverlay(u, rasterBox(R.box), { interactive: false, pane: 'tilePane' }).addTo(map); ovrL.bringToBack();
    }).catch(e => console.warn('raster overview', e));
    const dropSharp = () => { if (sharpL) { const u = sharpL._url; map.removeLayer(sharpL); URL.revokeObjectURL(u); sharpL = null; } };
    function sharpSoon() { clearTimeout(sharpT); sharpSeq++; if (R) sharpT = setTimeout(sharpNow, 350); }
    async function sharpNow() {
      const my = ++sharpSeq, z = map.getSize();
      // המלבן שעל המסך (גם כשהמפה מסובבת: קופסת המפה גדולה מהמסך), בקואורדינטות של השרטוט
      const cs = [[0, 0], [z.x, 0], [0, z.y], [z.x, z.y]].map(([x, y]) => fromMap(map.containerPointToLatLng(L.point(x, y))));
      const x0 = Math.max(R.box[0], Math.min(...cs.map(q => q[0]))), x1 = Math.min(R.box[2], Math.max(...cs.map(q => q[0])));
      const y0 = Math.max(R.box[1], Math.min(...cs.map(q => q[1]))), y1 = Math.min(R.box[3], Math.max(...cs.map(q => q[1])));
      if (!(x1 > x0 && y1 > y0)) return;
      const q = fromMap(map.getCenter()), a = map.project(toMap(q[0], q[1])), b = map.project(toMap(q[0] + 1, q[1]));
      let ppu = Math.hypot(b.x - a.x, b.y - a.y) * Math.min(2, root.devicePixelRatio || 1);
      if (!(ppu > (R.basePpu || 0) * 1.25)) { dropSharp(); return; } // התמונה השמורה חדה מספיק בזום הזה
      ppu = Math.min(ppu, 4096 / (x1 - x0), 4096 / (y1 - y0), Math.sqrt(10e6 / ((x1 - x0) * (y1 - y0)))); // גבול זיכרון בטאבלט
      try {
        const cv = await R.render([x0, y0, x1, y1], ppu, () => my !== sharpSeq);
        if (!cv || my !== sharpSeq) return;
        const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.9));
        cv.width = cv.height = 0;
        if (!blob || my !== sharpSeq) return;
        const nl = L.imageOverlay(URL.createObjectURL(blob), rasterBox([x0, y0, x1, y1]), { interactive: false, pane: 'tilePane' });
        nl.once('load', () => { if (my !== sharpSeq) { map.removeLayer(nl); URL.revokeObjectURL(nl._url); return; } dropSharp(); sharpL = nl; });
        nl.addTo(map);
      } catch (e) { if (my === sharpSeq) console.warn('raster', e); }
    }
    if (R) { map.on('moveend zoomend', sharpSoon); setTimeout(sharpSoon, 500); }
    const v = root.Plan.workView(g) || g.view; // לא g.view: במדידות ישנות הוא כלל גיליונות רחוקים
    const fit = L.latLngBounds([toMap(v[0] + g.ox, v[1] + g.oy), toMap(v[2] + g.ox, v[3] + g.oy)]);
    // חוזרים למקום האחרון שבו עבדו על הסקר הזה
    // מיקום שמור שלא בתוך המדידה (מקובץ מדידה אחר, או ערך שבור) נפתח בכל המדידה, כדי שהמסך לא ייתקע ריק
    const viewOk = l => {
      const F = Number.isFinite; if (!l || !l.c || !F(l.c.lat) || !F(l.c.lng) || !F(l.z)) return false;
      if (!fit.pad(1).contains(L.latLng(l.c.lat, l.c.lng))) return false; // רחוק מהשרטוט (למשל מיקום ה-GPS): נפתח על השרטוט
      try { const q = fromMap(L.latLng(l.c.lat, l.c.lng)); return Number.isFinite(q[0]) && Number.isFinite(q[1]); } catch (_) { return false; }
    };
    if (!viewOk(last)) last = null;
    const focus = ctx.focusId && s.trees.find(t => t.id === ctx.focusId && isFinite(t.px) && isFinite(t.py) && t.px !== null && t.py !== null);
    if (focus) { map.setView(toMap(focus.px, focus.py), Math.max(last ? last.z : 0, itm ? 21 : 4)); selId = focus.id; }
    else if (last) map.setView(last.c, last.z); else map.fitBounds(fit, { padding: [20, 20] });
    await setBase();
    map.setMinZoom(Math.floor(map.getBoundsZoom(fit) - 6));
    // בשרטוט על דף: עד פי 64 מהדף כולו (מעבר לזה רואים רק פיקסלים)
    if (!itm) map.setMaxZoom(Math.ceil(map.getBoundsZoom(fit) + 6));

    // ---------- שכבת עצים, מספרים ותחומים (קנבס אחד שמצויר מחדש בכל תזוזה) ----------
    const llCache = new Map();
    const llOf = (key, x, y) => { const k = key + ':' + x + ':' + y; let r = llCache.get(k); if (!r) { r = toMap(x, y); llCache.set(k, r); } return r; };
    const myTrees = () => s.trees.filter(t => t.px != null);
    const linked = () => new Set(s.trees.filter(t => t.pref).map(t => t.pref));
    let hits = [];   // [{kind, id, x, y, r}] לנגיעה
    let boxes = [];  // מלבני מספרים: נגיעה במספר בוחרת את העץ שלו

    let lowGfx = !!(await DB.getKV('planLowGfx', false));
    const diag = { err2d: '', ms2d: 0, dpr2d: 0, errGl: '' }; // לבדיקת "לא רואים את המדידה" בטאבלט (⋯ > בדיקת ציור)
    // ---------- השרטוט בכרטיס הגרפי (WebGL) ----------
    // שכבה מתחת לעצים: הקווים, המילויים והטקסטים עולים לכרטיס פעם אחת, ובתזוזה משתנה רק המטריצה.
    // בלי WebGL, או אחרי שהכרטיס איבד את הציור פעמיים: drawCad בקנבס של העצים, כמו קודם
    let glOff = !!(await DB.getKV('planNoGL', false)), glLost = 0;
    function glStart() {
      if (glr || glOff || !cad.n || !root.PlanGL) return;
      const M0 = cadMatrix();
      if (!M0) return;
      if (!map.getPane('cadPane')) { const pn = map.createPane('cadPane'); pn.style.zIndex = 350; pn.style.pointerEvents = 'none'; }
      glCv = L.DomUtil.create('canvas', 'plan-gl', map.getPane('cadPane'));
      glCv.style.position = 'absolute'; glCv.style.left = glCv.style.top = '0';
      glr = root.PlanGL.create(glCv, g, {
        hasStyle, flip: M0.det < 0 ? 1 : -1, cacheId: s.plan.id,
        onTexts: () => { glKey = ''; glDraw(); },
        onLost: () => {
          // הכרטיס איבד את הציור: בינתיים מציירים בקנבס. פעמיים בזמן שהמסך פתוח = מכבים במכשיר הזה (אפשר להדליק ב-⋯)
          if (document.visibilityState === 'visible' && ++glLost >= 2) { glOff = true; DB.setKV('planNoGL', true); toast('הכרטיס הגרפי איבד את הציור שוב. עובר לציור הרגיל (אפשר להחליף ב-⋯)', 4500); glStop(); }
          redraw();
        },
        onRestored: () => { glKey = ''; glDraw(); redraw(); },
      });
      if (!glr) { glCv.remove(); glCv = null; return; }
      if (hidIdx.some(x => x)) glr.setHidden(hidIdx);
      map.on('zoomanim', glZoomAnim);
    }
    function glStop() {
      if (!glr) return;
      map.off('zoomanim', glZoomAnim);
      glr.destroy(); glr = null; glCv.remove(); glCv = null; glKey = '';
    }
    const glOk = () => !!(glr && glr.ok());
    // הגדלה בכפתורים (אנימציה של Leaflet): בינתיים מותחים, ובסוף מציירים מחדש
    function glZoomAnim(e) {
      if (!glCv) return;
      const sc = map.getZoomScale(e.zoom, map.getZoom()), off = map._latLngBoundsToNewLayerBounds(map.getBounds(), e.zoom, e.center).min;
      glCv.style.transformOrigin = '0 0';
      L.DomUtil.setTransform(glCv, off, sc);
    }
    // ציור השרטוט במצב הנוכחי, כולל תנועת אצבעות שבאמצע (gx, gy, gk, th)
    function glDraw() {
      if (!glOk()) return;
      const M = cadMatrix();
      if (!M) return;
      const z = map.getSize(), C = [z.x / 2, z.y / 2];
      let A = [M.a, M.b, M.cc, M.dd], P0 = [M.p0.x, M.p0.y], css = '';
      if (gx || gy || gk !== 1 || th !== rot) {
        // מה שהאצבעות עושות לקופסת המפה (סביב המרכז), יחסית לסיבוב הקבוע: Q(p) = C + R(-rot)·g + gk·R(th-rot)·(p - C)
        const ph = th - rot, cs = Math.cos(ph) * gk, sn = Math.sin(ph) * gk, cr = Math.cos(rot), sr = Math.sin(rot);
        A = [cs * A[0] - sn * A[1], sn * A[0] + cs * A[1], cs * A[2] - sn * A[3], sn * A[2] + cs * A[3]];
        const qx = P0[0] - C[0], qy = P0[1] - C[1];
        P0 = [C[0] + cr * gx + sr * gy + cs * qx - sn * qy, C[1] - sr * gx + cr * gy + sn * qx + cs * qy];
        // הקנבס עצמו מבטל את התנועה של הקופסה, כך שהוא נשאר במקום על המסך
        css = ` rotate(${-th}rad) scale(${1 / gk}) translate(${-gx}px,${-gy}px) rotate(${rot}rad)`;
      }
      const dpr = Math.min(root.devicePixelRatio || 1, lowGfx ? 1 : 2);
      const fg = onDark() ? [1, 1, 1] : [0, 0, 0];
      const key = [A.join(), P0.join(), z.x, z.y, dpr, mono, fg[0], hidVer, glr.textsReady()].join('|');
      const pos = map.containerPointToLayerPoint([0, 0]);
      glCv.style.transformOrigin = `${C[0]}px ${C[1]}px`;
      glCv.style.transform = `translate3d(${pos.x}px,${pos.y}px,0)` + css;
      if (key === glKey) return;
      glKey = key;
      try { glr.render({ A, C: [M.wx, M.wy], P0, W: z.x, H: z.y, dpr, mono, fg, alpha: g.image ? 0.45 : hasStyle ? 1 : 0.9, sc: Math.hypot(A[0], A[1]) }); diag.errGl = ''; }
      catch (e) { console.error(e); diag.errGl = e.message || String(e); }
    }
    const Overlay = L.Layer.extend({
      onAdd(m) {
        this._c = L.DomUtil.create('canvas', 'plan-canvas leaflet-zoom-animated');
        m.getPane('overlayPane').appendChild(this._c);
        // (1.243.2) מעבד גרפיקה חלש (Lenovo Tab) איבד את הציור: מסך לבן לחצי שנייה והמדידה ריקה.
        // מכאן והלאה במכשיר הזה: מצב חסכוני (פחות פיקסלים), ומציירים מחדש כשהציור חוזר
        this._c.addEventListener('contextlost', () => {
          if (!lowGfx) { lowGfx = true; DB.setKV('planLowGfx', true); toast('מעבד הגרפיקה של הטאבלט איבד את הציור. עובר למצב חסכוני', 4000); }
        });
        this._c.addEventListener('contextrestored', () => this._ev());
        // כמה אירועי מפה ברצף (setView) = ציור אחד
        this._ev = () => { if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; if (this._c.isConnected) this.redraw(); }); };
        m.on('moveend zoomend viewreset resize', this._ev, this);
        if (m._zoomAnimated) m.on('zoomanim', this._anim, this);
        this.redraw();
      },
      onRemove(m) { cancelAnimationFrame(this._raf); m.off('moveend zoomend viewreset resize', this._ev, this); m.off('zoomanim', this._anim, this); this._c.remove(); },
      _anim(e) {
        const sc = map.getZoomScale(e.zoom, map.getZoom());
        const off = map._latLngBoundsToNewLayerBounds(map.getBounds(), e.zoom, e.center).min;
        L.DomUtil.setTransform(this._c, off.subtract(this._pad.multiplyBy(sc)), sc);
      },
      redraw() {
        // בקופסה הריבועית (מפה מסובבת) כבר יש שוליים מחוץ למסך, אז פחות ריפוד
        const size = map.getSize(), pad = size.multiplyBy(big ? 0.12 : 0.2).round();
        this._pad = pad;
        const c = this._c, W = size.x + pad.x * 2, H = size.y + pad.y * 2;
        // (1.243.2) לכל היותר 5 מיליון פיקסלים (2.5 במצב חסכוני), והקנבס לא נוצר מחדש בכל תזוזה אלא רק מתנקה
        const maxPx = lowGfx ? 2.5e6 : 5e6;
        let dpr = Math.min(root.devicePixelRatio || 1, lowGfx ? 1 : 3);
        if (W * H * dpr * dpr > maxPx) dpr = Math.sqrt(maxPx / (W * H));
        const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
        if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; c.style.width = W + 'px'; c.style.height = H + 'px'; }
        L.DomUtil.setPosition(c, map.containerPointToLayerPoint([0, 0]).subtract(pad));
        const cx = c.getContext('2d');
        cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, cw, ch);
        cx.setTransform(dpr, 0, 0, dpr, pad.x * dpr, pad.y * dpr);
        // (1.246.4) שגיאה בציור השרטוט לא מוחקת את העצים, ונשמרת לבדיקה ב-⋯
        if (!glOk()) {
          const t0 = performance.now();
          try { drawCad(cx, size, pad, dpr); diag.err2d = ''; }
          catch (e) { console.error(e); if (!diag.err2d) toast('שגיאה בציור המדידה: ' + e.message, 5000); diag.err2d = e.message || String(e); cx.setTransform(dpr, 0, 0, dpr, pad.x * dpr, pad.y * dpr); }
          diag.ms2d = Math.round(performance.now() - t0); diag.dpr2d = dpr;
        }
        // העצים, המספרים והסימונים מצוירים במסגרת של המסך (toScr), כך שהמספרים ישרים גם כשהמפה מסובבת
        if (rot) { cx.translate(size.x / 2, size.y / 2); cx.rotate(-rot); cx.translate(-size.x / 2, -size.y / 2); }
        draw(cx, size, pad);
      },
    });
    const overlay = new Overlay().addTo(map);
    // redraw = רק העצים והסימונים. השרטוט מצויר מחדש רק כשהתצוגה זזה או משתנה (glDraw בודק לבד)
    const redraw = () => { overlay.redraw(); glDraw(); };
    map.on('moveend zoomend viewreset resize', glLive);
    glStart();

    // פיקסלים למטר בזום הנוכחי
    // (1.246.5) נקודה במסך בלי עיגול: latLngToContainerPoint של Leaflet מעגל לפיקסל שלם, ובזום רחוק
    // (10 מ' < פיקסל) המטריצה של השרטוט יצאה אפס והמדידה לא צוירה בכלל (223-138 בטאבלט: "M null")
    function cpt(ll) { return map.project(ll, map.getZoom())._subtract(map.getPixelOrigin())._add(map._getMapPanePos()); }
    function ppm() {
      const c = map.getCenter(), p = cpt(c);
      const m = fromMap(c), q = cpt(toMap(m[0] + 1, m[1]));
      // פיקסלים ליחידת שרטוט, כפול יחידות למטר (בשרטוט על דף: לפי קנה המידה)
      return Math.max(0.01, Math.hypot(q.x - p.x, q.y - p.y) * root.Plan.upm(s.plan));
    }

    // ---------- ציור השרטוט ----------
    function onDark() { return dark && !(aerial && itm); }
    // מטריצה מקואורדינטות השרטוט (יחסית ל-ox,oy) לפיקסלים במפה (לא מסובבת). האזור קטן, אז ההיטל כמעט ליניארי
    function cadMatrix() {
      let c; try { c = fromMap(map.getCenter()); } catch (_) { return null; }
      if (!Number.isFinite(c[0]) || !Number.isFinite(c[1])) return null;
      const P = cpt, d0 = 10 / root.Plan.upm(s.plan);
      const p0 = P(toMap(c[0], c[1])), p1 = P(toMap(c[0] + d0, c[1])), p2 = P(toMap(c[0], c[1] + d0));
      const a = (p1.x - p0.x) / d0, b = (p1.y - p0.y) / d0, cc = (p2.x - p0.x) / d0, dd = (p2.y - p0.y) / d0;
      const wx = c[0] - g.ox, wy = c[1] - g.oy, e = p0.x - a * wx - cc * wy, f = p0.y - b * wx - dd * wy;
      const det = a * dd - b * cc;
      if (!Number.isFinite(det) || !det) return null;
      return { a, b, cc, dd, e, f, wx, wy, p0, det, sc: Math.hypot(a, b) };
    }
    // האזור שבמסך (עם ריפוד), ביחידות השרטוט (יחסית ל-ox,oy)
    function viewRect(M, size, pad) {
      const inv = (X, Y) => [(M.dd * (X - M.e) - M.cc * (Y - M.f)) / M.det, (-M.b * (X - M.e) + M.a * (Y - M.f)) / M.det];
      const cs = [inv(-pad.x, -pad.y), inv(size.x + pad.x, -pad.y), inv(-pad.x, size.y + pad.y), inv(size.x + pad.x, size.y + pad.y)];
      return [Math.min(...cs.map(q => q[0])), Math.min(...cs.map(q => q[1])), Math.max(...cs.map(q => q[0])), Math.max(...cs.map(q => q[1]))];
    }
    function drawCad(cx, size, pad, dpr) {
      if (!cad.n) return;
      const M = cadMatrix();
      if (!M) return;
      const { a, b, cc, dd, e, f, sc } = M;
      // האזור שבמסך, ביחידות השרטוט
      const [vx0, vy0, vx1, vy1] = viewRect(M, size, pad);
      const fg = onDark() ? '#fff' : '#000';
      const css = col => col < 0 || mono ? fg : '#' + col.toString(16).padStart(6, '0');
      const W = () => cx.setTransform(dpr * a, dpr * b, dpr * cc, dpr * dd, dpr * (e + pad.x), dpr * (f + pad.y));
      const S = () => cx.setTransform(dpr, 0, 0, dpr, pad.x * dpr, pad.y * dpr);
      const vis = i => !(cad.bb[i * 4 + 2] < vx0 || cad.bb[i * 4] > vx1 || cad.bb[i * 4 + 3] < vy0 || cad.bb[i * 4 + 1] > vy1);
      cx.save();
      // מילויים
      (g.fills || []).forEach((fl, fi) => {
        if (g.fll && hidIdx[g.fll[fi]]) return;
        cx.beginPath(); W();
        for (let k = 1; k < fl.length; k++) { const L2 = fl[k]; for (let i = 0; i < L2.length; i += 2) i ? cx.lineTo(L2[i], L2[i + 1]) : cx.moveTo(L2[i], L2[i + 1]); cx.closePath(); }
        S(); cx.fillStyle = css(g.st[fl[0]][0]); cx.fill('evenodd');
      });
      // קווים, לפי סגנון (צבע וקווקוו)
      cx.lineWidth = 1; cx.lineCap = 'round'; cx.lineJoin = 'round';
      if (!hasStyle) { cx.globalAlpha = g.image ? 0.45 : 0.9; }
      // (1.243.1) נתיב אחד ענק לכל צבע הפיל את מעבד הגרפיקה בטאבלט (מסך לבן לחצי שנייה, והמדידה מתאפסת):
      // מציירים בחלקים של עד 3,000 קטעים, וקו שקטן מחצי פיקסלים במסך לא מצויר
      const tinyPx = 0.5 / sc, CHUNK = 3000;
      for (const [si, list] of cad.groups) {
        const st = hasStyle ? g.st[si] : [0x333333, -1];
        const dash = st[1] >= 0 && g.dash && g.dash[st[1]];
        let dpx = [];
        if (dash) {
          let px = dash.map(v => Math.max(v === 0 ? 1 : 0.5, Math.abs(v) * sc));
          if (dash[0] < 0) px = px.slice(1).concat(px[0]);
          if (px.length % 2) px = px.concat(px);
          dpx = px.reduce((x, y) => x + y, 0) < 4 ? [] : px;
        }
        const color = g.image ? '#000' : css(st[0]);
        let segs = 0;
        const flush = () => { S(); cx.setLineDash(dpx); cx.strokeStyle = color; cx.stroke(); cx.beginPath(); W(); segs = 0; };
        cx.beginPath(); W();
        for (const i of list) {
          if (!vis(i) || !pathOn(i)) continue;
          if (cad.bb[i * 4 + 2] - cad.bb[i * 4] < tinyPx && cad.bb[i * 4 + 3] - cad.bb[i * 4 + 1] < tinyPx) continue;
          const p = g.paths[i];
          cx.moveTo(p[0], p[1]);
          if (p.length === 4 && p[0] === p[2] && p[1] === p[3]) { cx.lineTo(p[0] + 0.5 / sc, p[1]); segs++; }
          else { for (let k = 2; k < p.length; k += 2) cx.lineTo(p[k], p[k + 1]); segs += p.length / 2; }
          if (segs > CHUNK) flush();
        }
        if (segs) flush(); else S();
      }
      cx.setLineDash([]); cx.globalAlpha = 1;
      // טקסטים: גובה הטקסט בקובץ הוא גובה האותיות, ובקנבס גודל הגופן גדול בערך פי 1.4
      cx.textAlign = 'left'; cx.textBaseline = 'alphabetic';
      const LG = Plan.hebLgs ? Plan.hebLgs(g) : null;
      let ti = -1;
      for (const t of g.texts || []) {
        ti++;
        const [x, y, hh, r, str, si, ha, va, wf, lg0, tl] = t;
        if (tl != null && hidIdx[tl]) continue;
        const lg = LG ? LG[ti] : lg0;
        const hp = hh * sc;
        if (hp < 2.2) continue;
        if (x + hh * str.length < vx0 - hh * 2 || x - hh * str.length > vx1 + hh * 2 || y + hh * 4 < vy0 || y - hh * 4 > vy1) continue;
        const X = a * x + cc * y + e, Y = b * x + dd * y + f;
        const ang = Math.atan2(b * Math.cos(r) + dd * Math.sin(r), a * Math.cos(r) + cc * Math.sin(r));
        const lines = str.split('\n');
        const fsz = hp * 1.38;
        cx.setTransform(dpr, 0, 0, dpr, pad.x * dpr, pad.y * dpr);
        cx.translate(X, Y); cx.rotate(ang); if (wf !== 1) cx.scale(wf, 1);
        cx.font = `${fsz.toFixed(1)}px Arimo, Arial, sans-serif`;
        cx.fillStyle = css(g.st[si][0]);
        const lh = hp * 1.667, tot = hp + (lines.length - 1) * lh;
        let y0 = va === 3 ? hp : va === 2 ? hp - tot / 2 : va === 1 ? -(lines.length - 1) * lh : -(lines.length - 1) * lh;
        if (lines.length === 1 && va === 2) y0 = hp / 2;
        for (const ln of lines) {
          // גופן SHX: הטקסט שמור בסדר חזותי ומצויר כמו שהוא, משמאל לימין. גופן TrueType: עברית רגילה מימין לשמאל
          const txt = /[\u0590-\u05FF]/.test(ln) ? (lg ? '\u202B' : '\u202D') + ln + '\u202C' : ln;
          const w = ha ? cx.measureText(txt).width : 0;
          cx.fillText(txt, ha === 1 ? -w / 2 : ha === 2 ? -w : 0, y0);
          y0 += lh;
        }
      }
      cx.restore();
      S();
    }

    function draw(cx, size, pad) {
      hits = []; boxes = [];
      const P = ll => toScr(map.latLngToContainerPoint(ll));
      const k = ppm();
      const inView = p => p.x > -pad.x && p.y > -pad.y && p.x < size.x + pad.x && p.y < size.y + pad.y;

      // קו כחול (גבול התכנית) ורצועה סביבו
      const bpts = boundCand || (s.planBound && s.planBound.pts);
      if (bpts && bpts.length >= 3) {
        const pts = bpts.map(q => P(llOf('a', q[0], q[1])));
        const path = () => { cx.beginPath(); pts.forEach((p, i) => i ? cx.lineTo(p.x, p.y) : cx.moveTo(p.x, p.y)); cx.closePath(); };
        const bw = (s.planBound && s.planBound.buf != null ? s.planBound.buf : BOUND_BUF) * k;
        cx.save(); cx.lineJoin = 'round';
        path(); cx.fillStyle = 'rgba(33,150,243,.08)'; cx.fill();
        if (bw > 1) { cx.lineWidth = bw * 2; cx.strokeStyle = 'rgba(33,150,243,.16)'; cx.stroke(); }
        cx.lineWidth = boundCand ? 5 : 3.5; cx.strokeStyle = boundCand ? '#ffea00' : '#2196f3'; cx.setLineDash(boundCand ? [10, 6] : []); cx.stroke();
        cx.restore();
      }
      // תחומים
      for (const poly of s.planPolys) {
        const pts = poly.pts.map(q => P(llOf('a', q[0], q[1])));
        if (pts.length < 3) continue;
        cx.beginPath(); pts.forEach((p, i) => i ? cx.lineTo(p.x, p.y) : cx.moveTo(p.x, p.y)); cx.closePath();
        const on = selPoly === poly.id;
        cx.fillStyle = poly.ref ? 'rgba(120,120,120,.10)' : on ? 'rgba(156,39,176,.22)' : 'rgba(156,39,176,.10)'; cx.fill();
        cx.lineWidth = on ? 3 : 2; cx.strokeStyle = '#9c27b0'; cx.setLineDash([8, 5]); cx.stroke(); cx.setLineDash([]);
        // תחום נבחר: נקודות שאפשר לגרור
        if (on && mode === 'area' && !drawing) for (const p of pts) { cx.beginPath(); cx.arc(p.x, p.y, 7, 0, 7); cx.fillStyle = '#fff'; cx.fill(); cx.lineWidth = 2.5; cx.strokeStyle = '#9c27b0'; cx.stroke(); }
        // שם התחום מעל הקודקוד העליון, כדי לא לכסות את העצים שבתוכו
        const top = pts.reduce((a, p) => p.y < a.y ? p : a, pts[0]);
        const n = myTrees().filter(t => root.Plan.inside([t.px, t.py], poly.pts)).length;
        label(cx, top.x, top.y - 16, [poly.name || 'תחום', n + ' עצים', poly.ref ? 'לא להתייחסות' : ''].filter(Boolean).join(' · '), { bg: 'rgba(255,255,255,.9)', fg: '#6a1b9a', size: 13 });
      }
      if (drawing) {
        // נקודות ההצמדה של תחומים קיימים
        for (const poly of s.planPolys) for (const q of poly.pts) {
          const p = P(llOf('a', q[0], q[1])); if (!inView(p)) continue;
          cx.beginPath(); cx.arc(p.x, p.y, 5, 0, 7); cx.fillStyle = '#fff'; cx.fill(); cx.lineWidth = 2; cx.strokeStyle = '#9c27b0'; cx.stroke();
        }
        const pts = drawing.map(q => P(llOf('a', q[0], q[1])));
        cx.beginPath(); pts.forEach((p, i) => i ? cx.lineTo(p.x, p.y) : cx.moveTo(p.x, p.y));
        cx.lineWidth = 2.5; cx.strokeStyle = '#9c27b0'; cx.stroke();
        if (pts.length >= 3) {
          // קו מקווקו חזרה לנקודה הראשונה, ומעגל הצמדה סביבה: נגיעה בו סוגרת את התחום
          const a = pts[pts.length - 1], b = pts[0];
          cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.setLineDash([6, 6]); cx.lineWidth = 1.5; cx.stroke(); cx.setLineDash([]);
          cx.beginPath(); cx.arc(b.x, b.y, SNAP_PX, 0, 7); cx.fillStyle = 'rgba(46,125,50,.15)'; cx.fill(); cx.lineWidth = 2; cx.strokeStyle = '#2e7d32'; cx.stroke();
          cx.strokeStyle = '#9c27b0';
        }
        for (const p of pts) { cx.beginPath(); cx.arc(p.x, p.y, 6, 0, 7); cx.fillStyle = '#fff'; cx.fill(); cx.lineWidth = 2; cx.stroke(); }
      }

      // גודל הנקודות לפי הזום: עץ ברוחב כמטר, אבל לא פחות מ-4 ולא יותר מ-11 פיקסלים
      const rS = Math.max(3.5, Math.min(8, 0.35 * k)), rM = Math.max(5, Math.min(11, 0.5 * k));
      const used = linked();
      const occ = [];
      // עצים של המודד שעוד לא סומנו
      const svPts = [];
      // רק עצי המודד שבאזור שעל המסך (אינדקס רשת), במקום לחשב את כולם בכל ציור
      const M = cadMatrix(), vr = M && viewRect(M, size, rot ? L.point(pad.x + size.x / 2, pad.y + size.y / 2) : pad);
      const svIn = vr ? svGrid.query(vr[0] + g.ox, vr[1] + g.oy, vr[2] + g.ox, vr[3] + g.oy) : surveyor;
      for (const t of svIn) {
        if (used.has(t.h)) continue;
        const p = P(llOf('s', t.x, t.y));
        if (!inView(p)) continue;
        if (missOn && inRange(t)) {
          // הדגשה: הילה כתומה רחבה ועיגול אדום מלא, באותו גודל בכל זום
          const R = t.h === jumpH ? 30 : 18;
          cx.beginPath(); cx.arc(p.x, p.y, R, 0, 7); cx.fillStyle = 'rgba(255,61,0,.28)'; cx.fill();
          cx.lineWidth = 4; cx.strokeStyle = '#ff3d00'; cx.stroke();
          cx.beginPath(); cx.arc(p.x, p.y, 7, 0, 7); cx.fillStyle = '#ff1744'; cx.fill(); cx.lineWidth = 2; cx.strokeStyle = '#fff'; cx.stroke();
          if (t.h === jumpH) { cx.beginPath(); cx.arc(p.x, p.y, R + 8, 0, 7); cx.lineWidth = 3; cx.strokeStyle = '#ffea00'; cx.stroke(); }
        }
        cx.beginPath(); cx.arc(p.x, p.y, rS, 0, 7);
        if (missOn && inRange(t)) { /* כבר מודגש */ }
        else if (hasStyle) { cx.lineWidth = 1.2; cx.strokeStyle = onDark() ? 'rgba(0,229,255,.7)' : 'rgba(0,120,160,.75)'; cx.stroke(); }
        else { cx.fillStyle = 'rgba(255,255,255,.85)'; cx.fill(); cx.lineWidth = 1.5; cx.strokeStyle = SURV; cx.stroke(); }
        hits.push({ kind: 'sv', id: t.h, x: p.x, y: p.y, r: rS });
        occ.push(box(p.x - rS, p.y - rS, rS * 2, rS * 2));
        svPts.push({ t, p });
      }
      // העצים שלי
      const mine = root.Core.sortTrees(myTrees());
      const myPts = [];
      for (const t of mine) {
        const p = P(llOf('t', t.px, t.py));
        myPts.push({ t, p });
        if (!inView(p)) continue;
        const st = root.Plan.statusOf(effSt(t));
        const col = effSt(t) ? st.color : MY;
        // עץ "לא להתייחסות": שקוף למחצה עם טבעת מקווקוות
        cx.globalAlpha = t.ref ? 0.45 : 1;
        cx.beginPath(); cx.arc(p.x, p.y, rM, 0, 7); cx.fillStyle = col; cx.fill();
        cx.lineWidth = 2; cx.strokeStyle = t.pref ? '#111' : '#fff'; cx.stroke();
        if (t.ref) { cx.globalAlpha = 1; cx.beginPath(); cx.arc(p.x, p.y, rM + 4, 0, 7); cx.setLineDash([4, 3]); cx.lineWidth = 2; cx.strokeStyle = onDark() ? '#fff' : '#555'; cx.stroke(); cx.setLineDash([]); cx.globalAlpha = 0.45; }
        if (t.pref) { cx.beginPath(); cx.arc(p.x, p.y, Math.max(1.5, rM * 0.3), 0, 7); cx.fillStyle = '#111'; cx.fill(); }
        // עץ חדש (לא של המודד): מסגרת מרובעת סביבו, כמו בפקודה ב-BricsCAD
        else {
          const q = rM + 8;
          cx.lineWidth = 5; cx.strokeStyle = onDark() ? '#fff' : '#111'; cx.strokeRect(p.x - q, p.y - q, q * 2, q * 2);
          cx.lineWidth = 2.5; cx.strokeStyle = col; cx.strokeRect(p.x - q, p.y - q, q * 2, q * 2);
        }
        cx.globalAlpha = 1;
        if (t.id === selId) { cx.beginPath(); cx.arc(p.x, p.y, rM + 6, 0, 7); cx.lineWidth = 3; cx.strokeStyle = '#ff1744'; cx.stroke(); }
        const rr = t.pref ? rM : rM + 9;
        hits.push({ kind: 'my', id: t.id, x: p.x, y: p.y, r: rM });
        occ.push(box(p.x - rr, p.y - rr, rr * 2, rr * 2));
      }
      // מספרים שלי: במקום פנוי ליד הנקודה, ואם צפוף אז רחוק יותר עם קו מוביל.
      // בזום רחוק (פחות מ-4 פיקסלים למטר) רק מספרים שיש להם מקום ליד הנקודה, כדי שלא ייווצר כוכב של קווים
      const fs = Math.round(Math.max(13, Math.min(17, 11 + k * 0.12)));
      cx.font = `700 ${fs}px Arimo, Arial, sans-serif`;
      const placed = [];
      let hidden = 0;
      for (const { t, p } of myPts) {
        if (!inView(p)) continue;
        const txt = String(t.num || '?');
        const w = cx.measureText(txt).width + 10, hh = fs + 6;
        const spot = place(p, w, hh, t.pref ? rM : rM + 9, occ.concat(placed), k < 4);
        if (!spot) { hidden++; continue; }
        placed.push(spot.b);
        const st = root.Plan.statusOf(effSt(t));
        if (spot.lead) {
          const e = edgePoint(spot.b, p);
          cx.beginPath(); cx.moveTo(p.x, p.y); cx.lineTo(e.x, e.y); cx.lineWidth = 1.5; cx.strokeStyle = '#111'; cx.stroke();
        }
        rounded(cx, spot.b.x, spot.b.y, w, hh, 5);
        cx.fillStyle = t.id === selId ? '#fff59d' : '#fff'; cx.fill();
        cx.lineWidth = 2; cx.strokeStyle = effSt(t) ? st.color : MY; cx.stroke();
        cx.fillStyle = '#111'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
        cx.fillText(txt, spot.b.x + w / 2, spot.b.y + hh / 2 + 1);
        boxes.push({ id: t.id, b: spot.b });
      }
      if (hidden) label(cx, size.x / 2, (size.y - stage.clientHeight) / 2 + 120, `${hidden} מספרים מוסתרים, הגדל כדי לראות`, { bg: 'rgba(17,17,17,.75)', fg: '#fff', size: 13 });
      // מספרי המודד: קטנים, רק כשיש מקום (בזום קרוב), ולא על חשבון המספרים שלי
      if (showSurv && k > 6) {
        cx.font = `400 11px Arimo, Arial, sans-serif`;
        const all = occ.concat(placed);
        for (const { t, p } of svPts) {
          if (!t.name) continue;
          const w = cx.measureText(t.name).width + 4, hh = 13;
          const spot = place(p, w, hh, rS, all, true);
          if (!spot) continue;
          all.push(spot.b);
          cx.fillStyle = 'rgba(255,255,255,.75)'; cx.fillRect(spot.b.x, spot.b.y, w, hh);
          cx.fillStyle = '#555'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
          cx.fillText(t.name, spot.b.x + w / 2, spot.b.y + hh / 2 + 1);
        }
      }
      // מדידת מרחק
      if (measA) {
        const A = P(toMap(measA[0], measA[1])), B = measB ? P(toMap(measB[0], measB[1])) : null;
        if (B) {
          cx.lineWidth = 6; cx.strokeStyle = '#fff'; cx.beginPath(); cx.moveTo(A.x, A.y); cx.lineTo(B.x, B.y); cx.stroke();
          cx.lineWidth = 3; cx.strokeStyle = '#ff6d00'; cx.setLineDash([10, 6]); cx.beginPath(); cx.moveTo(A.x, A.y); cx.lineTo(B.x, B.y); cx.stroke(); cx.setLineDash([]);
        }
        for (const q of B ? [A, B] : [A]) { cx.beginPath(); cx.arc(q.x, q.y, 7, 0, 7); cx.fillStyle = '#ff6d00'; cx.fill(); cx.lineWidth = 2.5; cx.strokeStyle = '#fff'; cx.stroke(); }
        if (B) label(cx, (A.x + B.x) / 2, (A.y + B.y) / 2 - 18, distM().toFixed(2) + " מ'", { bg: '#ff6d00', fg: '#fff', size: 16 });
      }
      // נקודה במצב נ.צ
      if (xyPt) {
        const p = P(toMap(xyPt[0], xyPt[1]));
        cx.lineWidth = 4; cx.strokeStyle = '#fff';
        cx.beginPath(); cx.moveTo(p.x - 14, p.y); cx.lineTo(p.x + 14, p.y); cx.moveTo(p.x, p.y - 14); cx.lineTo(p.x, p.y + 14); cx.stroke();
        cx.lineWidth = 2; cx.strokeStyle = '#e91e63';
        cx.beginPath(); cx.moveTo(p.x - 14, p.y); cx.lineTo(p.x + 14, p.y); cx.moveTo(p.x, p.y - 14); cx.lineTo(p.x, p.y + 14); cx.stroke();
        cx.beginPath(); cx.arc(p.x, p.y, 6, 0, 7); cx.stroke();
      }
      // נקודות שנבחרו למיקום לפי נ"צ (geoTap)
      for (const q of geoSel) {
        const p = P(toMap(q.x, q.y));
        cx.lineWidth = 4; cx.strokeStyle = '#fff';
        cx.beginPath(); cx.moveTo(p.x - 16, p.y); cx.lineTo(p.x + 16, p.y); cx.moveTo(p.x, p.y - 16); cx.lineTo(p.x, p.y + 16); cx.stroke();
        cx.lineWidth = 2.5; cx.strokeStyle = '#ff6d00';
        cx.beginPath(); cx.moveTo(p.x - 16, p.y); cx.lineTo(p.x + 16, p.y); cx.moveTo(p.x, p.y - 16); cx.lineTo(p.x, p.y + 16); cx.stroke();
        cx.beginPath(); cx.arc(p.x, p.y, 8, 0, 7); cx.stroke();
        label(cx, p.x, p.y - 26, q.label, { bg: '#ff6d00', fg: '#fff', size: 15 });
      }
      // מיקום GPS
      if (gpsPos) {
        const p = P(gpsLL()), r = Math.max(10, gpsPos.acc * k);
        // עיגול הדיוק
        cx.beginPath(); cx.arc(p.x, p.y, r, 0, 7); cx.fillStyle = 'rgba(66,133,244,.16)'; cx.fill();
        cx.lineWidth = 1; cx.strokeStyle = 'rgba(66,133,244,.45)'; cx.stroke();
        // אלומת הכיוון אליו פונים (מצפן, ובהליכה גם כיוון התנועה)
        const hd = heading();
        if (hd != null) {
          const a = northAngle() + hd * Math.PI / 180, R = 64, half = 0.42;
          const gr = cx.createRadialGradient(p.x, p.y, 4, p.x, p.y, R);
          gr.addColorStop(0, 'rgba(66,133,244,.95)'); gr.addColorStop(1, 'rgba(66,133,244,0)');
          cx.beginPath(); cx.moveTo(p.x, p.y); cx.arc(p.x, p.y, R, a - half, a + half); cx.closePath();
          cx.fillStyle = gr; cx.fill();
        }
        // הנקודה עצמה: כחולה עם מסגרת לבנה וצל
        cx.save(); cx.shadowColor = 'rgba(0,0,0,.35)'; cx.shadowBlur = 5;
        cx.beginPath(); cx.arc(p.x, p.y, 9, 0, 7); cx.fillStyle = '#fff'; cx.fill(); cx.restore();
        cx.beginPath(); cx.arc(p.x, p.y, 6.5, 0, 7); cx.fillStyle = '#4285f4'; cx.fill();
      }
    }

    // מקום למספר: טבעות סביב הנקודה, 8 כיוונים. strict: רק מקום פנוי לגמרי בטבעת הראשונה, אחרת לא מציגים
    function place(p, w, hh, r, occ, strict) {
      const rings = strict ? [r + 2] : [r + 3, r + 18, r + 34, r + 54, r + 78];
      let best = null;
      for (let ri = 0; ri < rings.length; ri++) {
        const d = rings[ri];
        for (const [dx, dy] of DIRS) {
          const x = dx > 0 ? p.x + d * (dy ? 0.7 : 1) : dx < 0 ? p.x - d * (dy ? 0.7 : 1) - w : p.x - w / 2;
          const y = dy > 0 ? p.y + d * (dx ? 0.7 : 1) : dy < 0 ? p.y - d * (dx ? 0.7 : 1) - hh : p.y - hh / 2;
          const b = box(x, y, w, hh);
          let o = 0;
          for (const q of occ) { o += over(b, q); if (o > 0 && !strict && best && o >= best.o) break; }
          if (!o) return { b, lead: ri > 0 };
          if (!best || o < best.o) best = { b, o, lead: ri > 0 };
        }
      }
      return strict ? null : best;
    }
    function edgePoint(b, p) {
      return { x: Math.max(b.x, Math.min(p.x, b.x + b.w)), y: Math.max(b.y, Math.min(p.y, b.y + b.h)) };
    }
    function rounded(cx, x, y, w, hh, r) {
      cx.beginPath(); cx.moveTo(x + r, y); cx.arcTo(x + w, y, x + w, y + hh, r); cx.arcTo(x + w, y + hh, x, y + hh, r);
      cx.arcTo(x, y + hh, x, y, r); cx.arcTo(x, y, x + w, y, r); cx.closePath();
    }
    function label(cx, x, y, txt, o) {
      cx.font = `600 ${o.size}px Arimo, Arial, sans-serif`;
      const w = cx.measureText(txt).width + 12, hh = o.size + 8;
      rounded(cx, x - w / 2, y - hh / 2, w, hh, 6); cx.fillStyle = o.bg; cx.fill();
      cx.fillStyle = o.fg; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(txt, x, y + 1);
    }

    // ---------- נגיעות ----------
    // אינדקס רשת (תאים של 64 פיקסלים) של הנקודות שצוירו, לנגיעה מהירה גם כשיש אלפי עצים
    let hitIdx = null, hitIdxOf = null;
    function hitsNear(x, y, R) {
      if (hitIdxOf !== hits) {
        hitIdxOf = hits; hitIdx = new Map();
        for (const t of hits) { const k = Math.floor(t.x / 64) + ',' + Math.floor(t.y / 64); let L2 = hitIdx.get(k); if (!L2) hitIdx.set(k, L2 = []); L2.push(t); }
      }
      const out = [];
      for (let i = Math.floor((x - R) / 64); i <= Math.floor((x + R) / 64); i++) for (let j = Math.floor((y - R) / 64); j <= Math.floor((y + R) / 64); j++) {
        const L2 = hitIdx.get(i + ',' + j); if (L2) for (const t of L2) out.push(t);
      }
      return out;
    }
    function hitAt(pt) {
      pt = toScr(pt);
      for (const b of boxes) if (pt.x >= b.b.x - 4 && pt.x <= b.b.x + b.b.w + 4 && pt.y >= b.b.y - 4 && pt.y <= b.b.y + b.b.h + 4) return { kind: 'my', id: b.id };
      let best = null, bd = Infinity;
      // עץ של המודד נתפס גם בנגיעה לא מדויקת: עד כ-26 פיקסלים, ובזום קרוב עד 70 ס"מ ממנו
      const svTol = Math.max(26, Math.min(60, 0.7 * ppm()));
      for (const t of hitsNear(pt.x, pt.y, svTol + 12)) {
        const d = Math.hypot(t.x - pt.x, t.y - pt.y) - t.r;
        // העצים שלי קודמים לעצי המודד כשהם באותו מקום
        const dd = d - (t.kind === 'my' ? 4 : 0);
        if (d < (t.kind === 'sv' ? svTol : 16) && dd < bd) { bd = dd; best = t; }
      }
      return best;
    }
    // גרירה של עץ שסימנתי (לא של המודד): לוחצים על העץ ומושכים. נגיעה בלי תזוזה בוחרת אותו כרגיל
    let drag = null, skipClick = false;
    const cPt = e => map.mouseEventToContainerPoint(e);
    mapEl.addEventListener('pointerdown', e => {
      if (mode !== 'mark' || calStep || drawing || moving || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const pt = cPt(e), hit = hitAt(pt);
      const t = hit && hit.kind === 'my' && s.trees.find(x => x.id === hit.id && x.px != null);
      if (!t || t.pref) return;
      // נקודת הגרירה צריכה להיות על העץ עצמו, לא על המספר שלו
      const p = map.latLngToContainerPoint(toMap(t.px, t.py));
      if (Math.hypot(p.x - pt.x, p.y - pt.y) > 30) return;
      e.stopPropagation();
      drag = { t, id: e.pointerId, start: pt, off: L.point(p.x - pt.x, p.y - pt.y), old: [t.px, t.py, t.lat, t.lon, t.gpsSrc], moved: false };
      try { mapEl.setPointerCapture(e.pointerId); } catch (_) {}
    }, true);
    // גרירת קודקוד של התחום הנבחר (מצב תחימה): לוחצים על הנקודה ומושכים
    let vdrag = null;
    mapEl.addEventListener('pointerdown', e => {
      if (mode !== 'area' || drawing || pickBound || calStep || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const poly = s.planPolys.find(p => p.id === selPoly);
      if (!poly) return;
      const pt = cPt(e);
      let k = -1, bd = 22;
      poly.pts.forEach((q, i) => { const p = map.latLngToContainerPoint(llOf('a', q[0], q[1])); const d = Math.hypot(p.x - pt.x, p.y - pt.y); if (d < bd) { bd = d; k = i; } });
      if (k < 0) return;
      e.stopPropagation();
      vdrag = { poly, k, id: e.pointerId, start: pt, old: poly.pts[k].slice(), moved: false };
      try { mapEl.setPointerCapture(e.pointerId); } catch (_) {}
    }, true);
    mapEl.addEventListener('pointermove', e => {
      if (!vdrag || e.pointerId !== vdrag.id) return;
      const pt = cPt(e);
      if (!vdrag.moved && Math.hypot(pt.x - vdrag.start.x, pt.y - vdrag.start.y) < 6) return;
      vdrag.moved = true;
      e.stopPropagation(); e.preventDefault();
      // הצמדה לקודקוד של תחום אחר או לקו הכחול, כמו בציור
      const sn = snapAt(pt, vdrag.poly);
      const xy = sn ? sn.q : fromMap(map.containerPointToLatLng(pt));
      vdrag.poly.pts[vdrag.k] = [Math.round(xy[0] * 100) / 100, Math.round(xy[1] * 100) / 100];
      redraw();
    }, true);
    const endVdrag = e => {
      if (!vdrag || e.pointerId !== vdrag.id) return;
      const d = vdrag; vdrag = null;
      if (!d.moved) return;
      e.stopPropagation();
      skipClick = true; setTimeout(() => { skipClick = false; }, 400);
      const t = polyTree(d.poly), oldXY = t && [t.px, t.py, t.lat, t.lon, t.gpsSrc];
      if (t) { const c = d.poly.pts.reduce((a, q) => [a[0] + q[0] / d.poly.pts.length, a[1] + q[1] / d.poly.pts.length], [0, 0]); setXY(t, c[0], c[1]); }
      undo.push({ what: 'הזזת נקודה בתחום', run: () => { d.poly.pts[d.k] = d.old; if (t) [t.px, t.py, t.lat, t.lon, t.gpsSrc] = oldXY; } });
      changed(); renderSheet(); flash('הנקודה הוזזה');
    };
    mapEl.addEventListener('pointerup', endVdrag, true);
    mapEl.addEventListener('pointercancel', endVdrag, true);
    mapEl.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const pt = cPt(e);
      if (!drag.moved && Math.hypot(pt.x - drag.start.x, pt.y - drag.start.y) < 6) return;
      drag.moved = true;
      e.stopPropagation(); e.preventDefault();
      const xy = fromMap(map.containerPointToLatLng(pt.add(drag.off)));
      setXY(drag.t, xy[0], xy[1]);
      selId = drag.t.id;
      redraw();
    }, true);
    const endDrag = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null;
      if (!d.moved) return;
      e.stopPropagation();
      skipClick = true; setTimeout(() => { skipClick = false; }, 400);
      undo.push({ what: `הזזת עץ ${d.t.num}`, run: () => { [d.t.px, d.t.py, d.t.lat, d.t.lon, d.t.gpsSrc] = d.old; } });
      changed(); renderSheet(); flash(`עץ ${d.t.num || ''} הוזז`);
    };
    mapEl.addEventListener('pointerup', endDrag, true);
    mapEl.addEventListener('pointercancel', endDrag, true);

    map.on('click', e => {
      if (skipClick) { skipClick = false; return; }
      endTyping();
      const pt = e.containerPoint, xy = fromMap(e.latlng);
      if (calStep) return calGeo ? geoTap(pt, xy) : calTap(xy);
      if (mode === 'pan') return;
      if (mode === 'area') return areaTap(pt, xy);
      if (mode === 'xy') { xyPt = xy; renderSheet(); redraw(); return; }
      if (mode === 'dist') return distTap(pt, xy);
      if (moving) return moveTo(xy);
      const hit = hitAt(pt);
      if (hit && hit.kind === 'my') return select(hit.id);
      if (hit && hit.kind === 'sv') return markSurveyor(svByH.get(hit.id));
      addAt(xy);
    });

    // ---------- תנועת אצבעות: הזזה, הגדלה וסיבוב ----------
    // אצבע אחת (או עכבר) מזיזה, שתי אצבעות מגדילות ומסובבות, גרירה בכפתור הימני של העכבר מסובבת.
    // הסיבוב מתחיל רק אחרי כ-10 מעלות, כדי שהגדלה רגילה לא תסובב בטעות. ליד הצפון (עד 4 מעלות) המפה נצמדת ישר
    const fingers = new Map();        // pointerId -> {x, y} במסך
    let g0 = null, gMoved = false, gBtn = 0, rotOn = false, stageBg = null;
    const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
    function gBase() { g0 = { P: [...fingers.values()].map(p => ({ x: p.x, y: p.y })), gx, gy, gk, th, m: stageMid() }; }
    function gStart() {
      gMoved = true;
      map.fire('dragstart');
      // בזמן התנועה רואים גם את מה שמחוץ לקופסה (הריפוד של הקנבס), על רקע בצבע המפה
      stageBg = stage.style.background; stage.style.background = getComputedStyle(mapEl).backgroundColor;
      mapEl.style.overflow = 'visible';
    }
    mapEl.addEventListener('pointerdown', e => {
      if (drag || vdrag) return;
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
      if (!fingers.size) { gMoved = false; rotOn = false; gBtn = e.pointerType === 'mouse' ? e.button : 0; skipClick = false; }
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { mapEl.setPointerCapture(e.pointerId); } catch (_) {}
      // שתי אצבעות הן אף פעם לא נגיעה לסימון עץ
      if (fingers.size > 1 && !gMoved) gStart();
      gBase();
    });
    mapEl.addEventListener('pointermove', e => {
      const f = fingers.get(e.pointerId);
      if (!f || !g0 || drag || vdrag) return;
      f.x = e.clientX; f.y = e.clientY;
      const P = [...fingers.values()], Q = g0.P, M = g0.m;
      if (!gMoved) { if (Math.hypot(P[0].x - Q[0].x, P[0].y - Q[0].y) < (e.pointerType === 'mouse' ? 3 : 8)) return; gStart(); }
      let k = 1, ph = 0, mx, my, m0x, m0y;
      if (P.length >= 2 && Q.length >= 2) {
        const [a, b] = P, [a0, b0] = Q;
        k = Math.hypot(b.x - a.x, b.y - a.y) / (Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1);
        ph = angDiff(Math.atan2(b.y - a.y, b.x - a.x), Math.atan2(b0.y - a0.y, b0.x - a0.x));
        if (!rotOn) {
          if (Math.abs(ph) > 0.17) {
            rotOn = true;
            // מעבר לקופסה הריבועית באמצע התנועה: המרכז נשאר במקום
            if (layout(true)) map.invalidateSize({ animate: false });
            gBase(); return;
          }
          ph = 0;
        }
        mx = (a.x + b.x) / 2; my = (a.y + b.y) / 2; m0x = (a0.x + b0.x) / 2; m0y = (a0.y + b0.y) / 2;
      } else if (gBtn === 2) {
        // עכבר, כפתור ימני: סיבוב סביב מרכז המסך
        ph = angDiff(Math.atan2(P[0].y - M.y, P[0].x - M.x), Math.atan2(Q[0].y - M.y, Q[0].x - M.x));
        if (layout(true)) { map.invalidateSize({ animate: false }); }
        mx = m0x = M.x; my = m0y = M.y;
      } else { mx = P[0].x; my = P[0].y; m0x = Q[0].x; m0y = Q[0].y; }
      // הנקודה שהייתה מתחת לאצבעות נשארת מתחתן: T = mid - M + k·R(ph)·(M + T0 - mid0)
      const c = Math.cos(ph), sn = Math.sin(ph), vx = M.x + g0.gx - m0x, vy = M.y + g0.gy - m0y;
      gx = mx - M.x + k * (c * vx - sn * vy); gy = my - M.y + k * (sn * vx + c * vy);
      gk = g0.gk * k; th = g0.th + ph;
      applyRot();
    });
    const gEnd = e => {
      if (!fingers.delete(e.pointerId)) return;
      if (fingers.size) { gBase(); return; }
      g0 = null;
      if (!gMoved) return;
      // אחרי תנועה הדפדפן עלול לשלוח "click": לא מסמנים עץ בגללו
      skipClick = true; setTimeout(() => { skipClick = false; }, 400);
      gCommit();
    };
    mapEl.addEventListener('pointerup', gEnd);
    mapEl.addEventListener('pointercancel', gEnd);
    mapEl.addEventListener('contextmenu', e => e.preventDefault());
    // סוף התנועה: מרכז, זום וסיבוב חדשים במפה, וה-CSS הזמני מתאפס
    function gCommit() {
      stage.style.background = stageBg || ''; mapEl.style.overflow = '';
      const z0 = map.getZoom(), m = stageMid();
      const ll = map.containerPointToLatLng(toCont(m.x, m.y));
      let z = z0 + Math.log2(gk);
      let a = angDiff(th, 0);
      if (Math.abs(a) < 0.07) a = 0;
      rot = th = a; gx = gy = 0; gk = 1;
      if (layout(!!rot)) map.invalidateSize({ pan: false, animate: false });
      applyRot();
      if (Math.abs(z - z0) < 1e-3) {
        const p = map.latLngToContainerPoint(ll), sz = map.getSize();
        map.panBy([p.x - sz.x / 2, p.y - sz.y / 2], { animate: false });
      } else {
        // הזום נשאר כמו שהאצבעות השאירו אותו (בלי קפיצה לרבע הקרוב)
        const snap = map.options.zoomSnap; map.options.zoomSnap = 0;
        map.setView(ll, z, { animate: false });
        map.options.zoomSnap = snap;
      }
      redraw(); showNorth();
    }
    function setRot(a) {
      rot = th = a;
      if (layout(!!a)) map.invalidateSize({ animate: false });
      applyRot(); redraw(); showNorth();
    }
    const onResize = () => { if (big) { layout(true); map.invalidateSize({ animate: false }); } };
    root.addEventListener('resize', onResize);
    // כפתורי זום, וחץ צפון שמופיע כשהמפה מסובבת: נגיעה בו מחזירה את הצפון (או את השרטוט) ישר למעלה
    const northIco = document.createElement('span');
    northIco.className = 'pz-ico';
    northIco.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 2l5 10H7z" fill="#e53935"/><path d="M12 22l5-10H7z" fill="#9e9e9e"/></svg>';
    const northBtn = h('button', { class: 'pz-north', title: itm ? 'צפון למעלה' : 'השרטוט ישר', 'aria-label': itm ? 'צפון למעלה' : 'השרטוט ישר', onclick: () => setRot(0) }, northIco);
    function showNorth() { northBtn.hidden = !rot; northIco.style.transform = `rotate(${rot}rad)`; }
    stage.append(h('div', { class: 'plan-zoom' },
      h('div', { class: 'pz-bar' },
        h('button', { title: 'הגדלה', 'aria-label': 'הגדלה', onclick: () => map.zoomIn(1) }, '+'),
        h('button', { title: 'הקטנה', 'aria-label': 'הקטנה', onclick: () => map.zoomOut(1) }, '−'),
        // כפתורי +/− בקפיצה של פי 2 (zoomDelta של המפה חצי, והקטנה מגובה העצים לקחה הרבה לחיצות)
        // כל השרטוט: חוזרים אליו מכל מקום (למשל אחרי מעבר למיקום ה-GPS)
        h('button', { title: 'כל המדידה', 'aria-label': 'כל המדידה', style: 'font-size:18px', onclick: () => { if (follow) setFollow(false); map.fitBounds(fit, { padding: [20, 20] }); } }, '⛶')),
      northBtn));
    showNorth();

    // עצים שכבר בסקר (למשל מסקר ישן או מהשטח) ועוד לא סומנו במדידה: הסימון הבא מקבל את המספר של הראשון מהם,
    // ובסוף ההקלדה המיקום עובר לעץ הקיים במקום ליצור עץ כפול. אחרי שכולם סומנו ממשיכים מהמספר הבא
    const unplaced = except => s.trees.filter(x => x !== except && x.px == null && !x.polyId && String(x.num || '').trim());
    // נפתח מכרטיס של עץ שלא סומן: הסימון הבא הוא העץ הזה
    const placeFor = !focus && ctx.focusId && s.trees.find(t => t.id === ctx.focusId);
    function nearestNum() {
      if (placeFor && placeFor.px == null && unplaced().includes(placeFor)) return placeFor.num;
      const first = root.Core.sortTrees(unplaced())[0];
      return first ? first.num : root.Core.nextNum(s.trees);
    }
    const fromSurvey = t => unplaced(t).some(x => root.Core.normNum(x.num) === root.Core.normNum(t.num));
    const PLACE = ['px', 'py', 'lat', 'lon', 'acc', 'gpsSrc', 'gpsTime', 'pref', 'pname'];
    // העץ שסומן עכשיו (t) מספרו כמו עץ קיים שלא סומן: המיקום עובר לעץ הקיים, והסימון החדש נמחק
    function mergeIntoExisting(t) {
      const n = root.Core.normNum(t.num);
      const x = n && !hasData(t) && unplaced(t).find(y => root.Core.normNum(y.num) === n);
      if (!x) return false;
      mergeInto(t, x);
      return true;
    }
    function mergeInto(t, x) {
      const old = PLACE.map(k => x[k]), oldNotes = x.notes;
      for (const k of PLACE) { if (t[k] != null) x[k] = t[k]; else delete x[k]; }
      syncApprox(x);
      const i = s.trees.indexOf(t);
      if (i >= 0) s.trees.splice(i, 1);
      const last = undo[undo.length - 1];
      if (last && last.tree === t) undo.pop();
      undo.push({ what: `סימון עץ ${x.num}`, run: () => { PLACE.forEach((k, j) => { if (old[j] != null) x[k] = old[j]; else delete x[k]; }); x.notes = oldNotes; } });
      if (selId === t.id) selId = x.id;
      changed();
    }
    // הסימון התחיל כעץ קיים שלא סומן (המספר האוטומטי שלו, למשל "עץ הבא" שנפתח מהכרטיס למדידה) והוקלד/נבחר מספר אחר:
    // זה אותו עץ במספר אחר, ולא עץ נוסף. בלי זה נשאר העץ המקורי ריק ובלי מיקום (באג 1.254)
    function srcOf(t, auto) {
      const a = root.Core.normNum(auto);
      if (!a || a === root.Core.normNum(t.num) || hasData(t)) return null;
      const src = unplaced(t).find(y => root.Core.normNum(y.num) === a);
      // עץ מסקר ישן עם פרטים שרק הוצע כמספר הבא: מספר אחר = עץ אחר, הוא נשאר לא מסומן
      return src && (src === placeFor || !hasData(src)) ? src : null;
    }
    function renumSource(t, src, auto) {
      const typed = String(t.num).trim(), v = root.Core.normNum(typed);
      // המספר שהוקלד שייך לעץ אחר מהסקר שלא סומן: הסימון עובר אליו, והעץ הריק שהתחלנו ממנו נמחק
      const x = unplaced(t).find(y => y !== src && root.Core.normNum(y.num) === v);
      if (x) {
        mergeInto(t, x);
        if (!hasData(src)) {
          const i = s.trees.indexOf(src);
          s.trees.splice(i, 1);
          undo.push({ what: `עץ ${x.num}`, run: () => { if (!s.trees.includes(src)) s.trees.splice(Math.min(i, s.trees.length), 0, src); } });
          changed();
        }
        renderSheet(); return;
      }
      // הסימון עובר לעץ המקורי (עם הפרטים והתמונות שלו), ואז הוא מקבל את המספר החדש
      t.num = auto;
      mergeInto(t, src);
      const y = s.trees.find(z => z !== src && root.Core.normNum(z.num) === v);
      if (y) { numTaken(src, y, v, auto); return; }
      src.num = typed;
      undo.push({ what: `מספר ${auto} ← ${typed}`, run: () => { src.num = auto; } });
      changed(); renderSheet(); flash(`עץ ${typed}`);
    }
    // "עץ N נמצא כאן": העץ הקיים עם המספר (עם הפרטים והתמונות) עובר לסימון הזה, והסימון הריק נמחק.
    // אם לעץ הקיים היה סימון אחר במדידה, הוא מתפנה
    function moveExistingHere(t, x, prev) {
      const old = PLACE.map(k => x[k]), oldNotes = x.notes;
      for (const k of PLACE) { if (t[k] != null) x[k] = t[k]; else delete x[k]; }
      syncApprox(x);
      const i = s.trees.indexOf(t);
      if (i >= 0) s.trees.splice(i, 1);
      const last = undo[undo.length - 1];
      if (last && last.tree === t) undo.pop();
      undo.push({ what: `העברת עץ ${x.num}`, run: () => {
        PLACE.forEach((k, j) => { if (old[j] != null) x[k] = old[j]; else delete x[k]; }); x.notes = oldNotes;
        if (i >= 0 && !s.trees.includes(t)) { t.num = prev; s.trees.splice(Math.min(i, s.trees.length), 0, t); }
      } });
      if (selId === t.id) selId = x.id;
      changed(); renderSheet();
      flash(`עץ ${x.num} עבר לכאן` + ((x.photos || []).length ? ` עם ${x.photos.length} תמונות` : ''));
    }
    // מספר שכבר יש לעץ אחר: שואלים מה התכוונו. מחזיר false אם ביטלו
    async function numTaken(t, x, v, prev) {
      const nPh = (x.photos || []).length;
      const opts = [];
      if (!hasData(t) && !t.polyId && !x.polyId) opts.push({ value: 'move', primary: true, label: `עץ ${v} נמצא כאן`,
        hint: `עץ ${v}${(x.species || '').trim() && !x.speciesAuto ? ' (' + x.species.trim() + ')' : ''} עובר לסימון הזה עם כל הפרטים${nPh ? ' ו-' + nPh + ' התמונות' : ''}` + (x.px != null ? '. הסימון הקודם שלו מתפנה' : '') });
      if (hasData(t) && String(prev || '').trim()) opts.push({ value: 'swap', label: `להחליף מספרים`, hint: `העץ הזה יהיה ${v}, ועץ ${v} יקבל את ${prev}. הפרטים והתמונות נשארים עם כל עץ` });
      opts.push({ value: 'dup', label: `שני עצים עם המספר ${v}` });
      opts.push({ value: 'cancel', label: 'ביטול' });
      const c = ctx.askChoice ? await ctx.askChoice(`כבר יש עץ ${v}`, null, opts)
        : (confirm(`כבר יש עץ ${v}. לתת את אותו מספר גם לעץ הזה?`) ? 'dup' : 'cancel');
      if (c === 'move') { moveExistingHere(t, x, prev); return true; }
      if (c === 'swap') {
        t.num = v; x.num = prev;
        undo.push({ what: `החלפת מספרים ${prev} ↔ ${v}`, run: () => { t.num = prev; x.num = v; } });
        changed(); renderSheet(); flash(`עץ ${v} ↔ עץ ${prev}`);
        return true;
      }
      if (c === 'dup') { t.num = v; undo.push({ what: `מספר ${prev} ← ${v}`, run: () => { t.num = prev; } }); changed(); renderSheet(); return true; }
      t.num = prev; changed(); renderSheet();
      return false;
    }
    function endTyping() {
      const t = typing && s.trees.find(x => x.id === typing.id);
      const ty = typing;
      typing = null;
      if (!t) return;
      const src = ty.buf && srcOf(t, ty.auto);
      if (src) { renumSource(t, src, ty.auto); redraw(); return; }
      if (mergeIntoExisting(t)) { redraw(); return; }
      // מספר שהוקלד ושייך לעץ שכבר סומן במקום אחר: שואלים אם זה אותו עץ
      const v = ty.buf && root.Core.normNum(t.num);
      const x = v && s.trees.find(y => y !== t && root.Core.normNum(y.num) === v);
      if (x) numTaken(t, x, v, ty.auto);
    }
    // מספר מוקלד מיד אחרי הוספת עץ: הספרות הראשונות מחליפות את המספר האוטומטי (מהמקלדת).
    // בלי הקלדה נשאר המספר הרץ. נגמר בנגיעה הבאה במפה, באישור, או כשבוחרים עץ אחר
    let typing = null;          // { id, auto, buf }
    function startTyping(t) { typing = { id: t.id, auto: t.num, buf: '' }; }
    function typeKey(k) {
      const t = typing && s.trees.find(x => x.id === typing.id);
      if (!t) { typing = null; return false; }
      if (k === 'Enter') { endTyping(); renderSheet(); return true; }
      if (k === 'Backspace') typing.buf = typing.buf.slice(0, -1);
      else if (/^\d$/.test(k)) { if (typing.buf.length >= 6) return true; typing.buf += k; }
      else return false;
      t.num = typing.buf || typing.auto;
      const n = root.Core.normNum(t.num);
      const toExisting = unplaced(t).some(x => root.Core.normNum(x.num) === n);
      const dup = !toExisting && typing.buf && s.trees.some(x => x !== t && root.Core.normNum(x.num) === typing.buf);
      changed(); renderSheet(); flash(toExisting ? `עץ ${t.num} מהסקר` : dup ? `כבר יש עץ ${t.num}` : `עץ ${t.num}`);
      return true;
    }
    const onKey = e => {
      if (!typing || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const el = e.target;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if ($$('.modal').length) return;
      const k = /^Numpad\d$/.test(e.code || '') ? e.code.slice(6) : e.key === 'NumpadEnter' ? 'Enter' : e.key;
      if (typeKey(k)) { e.preventDefault(); e.stopPropagation(); }
    };
    document.addEventListener('keydown', onKey, true);
    // פוליגון עצים: רשומה רגילה בסקר עם המספר P1, P2... (כמות העצים בשדה הכמות), מקושרת לתחום
    const polyTree = poly => poly && s.trees.find(t => t.polyId === poly.id);
    function nextPolyNum() { let m = 0; for (const t of s.trees) { const r = /^P(\d+)$/i.exec(String(t.num || '').trim()); if (r) m = Math.max(m, +r[1]); } return 'P' + (m + 1); }
    // רשומות פוליגון שכבר בסקר (למשל P256 שהגיע מהאקסל) ועוד לא קשורות לתחום
    const freePolyRecs = () => s.trees.filter(t => !t.polyId && /^P\d+$/i.test(String(t.num || '').trim()));
    function linkPolyTree(poly, t) {
      const was = polyTree(poly), old = { polyId: t.polyId, name: poly.name, xy: [t.px, t.py, t.lat, t.lon, t.gpsSrc] };
      // רשומה ריקה שנוצרה אוטומטית לתחום הזה נמחקת, כדי שלא יישאר פוליגון כפול
      const drop = was && was !== t && !hasData(was) ? was : null;
      if (was && !drop) was.polyId = undefined;
      if (drop) s.trees.splice(s.trees.indexOf(drop), 1);
      t.polyId = poly.id;
      const c = poly.pts.reduce((a, q) => [a[0] + q[0] / poly.pts.length, a[1] + q[1] / poly.pts.length], [0, 0]);
      setXY(t, c[0], c[1]);
      if (!poly.name || (was && poly.name === was.num) || /^קטע \d+$/.test(poly.name)) poly.name = String(t.num).trim();
      undo.push({ what: `שיוך לפוליגון ${t.num}`, run: () => {
        t.polyId = old.polyId; poly.name = old.name; [t.px, t.py, t.lat, t.lon, t.gpsSrc] = old.xy;
        if (drop) s.trees.push(drop); else if (was) was.polyId = poly.id;
      } });
      changed();
      return t;
    }
    async function openPolyTree(poly) {
      let t = polyTree(poly);
      const free = freePolyRecs();
      // תחום בלי רשומה, או עם רשומה ריקה, כשיש בסקר רשומת פוליגון פנויה: שואלים לאיזו רשומה הוא שייך
      if (free.length && ctx.askChoice && (!t || !hasData(t))) {
        const v = await ctx.askChoice('לאיזה פוליגון בסקר שייך התחום?', 'רשומות פוליגון שכבר בסקר ועוד לא סומנו במדידה',
          free.map(x => ({ value: x.id, label: x.num + (x.species ? ' · ' + x.species : '') + (x.qty ? ` · ${x.qty} עצים` : ''), primary: free.length === 1 }))
            .concat([{ value: '', label: t ? `להשאיר ${t.num}` : 'פוליגון חדש' }]));
        const pick = v && s.trees.find(x => x.id === v);
        if (pick) { renderSheet(); return close(linkPolyTree(poly, pick).id); }
      }
      if (!t) {
        t = ctx.makeTree();
        t.num = nextPolyNum(); t.polyId = poly.id;
        if (poly.ref) t.ref = true;
        const c = poly.pts.reduce((a, q) => [a[0] + q[0] / poly.pts.length, a[1] + q[1] / poly.pts.length], [0, 0]);
        setXY(t, c[0], c[1]);
        s.trees.push(t);
        if (!poly.name) poly.name = t.num;
        changed();
      }
      close(t.id);
    }
    function setPolyRef(poly, v) {
      const t = polyTree(poly), old = [poly.ref, t && t.ref];
      poly.ref = v || undefined; if (t) t.ref = v || undefined;
      undo.push({ what: 'לא להתייחסות', run: () => { poly.ref = old[0]; if (t) t.ref = old[1]; } });
      changed(); renderSheet();
    }
    // עץ שהוספתי בעצמי (לא עץ של המודד) = מיקום מקורב: ההערה נוספת אוטומטית, ונמחקת כשמשייכים לעץ המודד
    const APPROX = 'מיקום מקורב';
    const noteList = t => String(t.notes || '').split(/\s*[,.]\s*/).map(x => x.trim()).filter(Boolean);
    function syncApprox(t) {
      if (t.polyId) return;
      const parts = noteList(t), has = parts.includes(APPROX);
      if (!t.pref && !has) t.notes = parts.concat(APPROX).join(', ');
      else if (t.pref && has) t.notes = parts.filter(x => x !== APPROX).join(', ');
    }
    function setXY(t, x, y) {
      t.px = Math.round(x * 100) / 100; t.py = Math.round(y * 100) / 100;
      const w = root.proj4 && root.Plan.itmOf(s.plan, t.px, t.py);
      if (w) { const ll = root.Plan.toLL(w[0], w[1]); t.lat = ll[0]; t.lon = ll[1]; t.acc = null; t.gpsSrc = 'plan'; t.gpsTime = Date.now(); }
    }
    function markSurveyor(sv) {
      const t = ctx.makeTree();
      t.num = nearestNum();
      t.pref = sv.h; t.pname = sv.name || '';
      setXY(t, sv.x, sv.y);
      s.trees.push(t);
      undo.push({ what: `סימון עץ ${t.num}`, tree: t, run: () => removeTree(t, true) });
      startTyping(t);
      changed(); select(t.id, true);
      flash(`עץ ${t.num}` + (fromSurvey(t) ? ' מהסקר' : '') + (sv.name ? ` (מודד ${sv.name})` : ''));
    }
    // עץ מודד פנוי עד מטר מהעץ
    function nearSurveyor(t) {
      const used = linked();
      let best = null, bd = 1;
      for (const sv of surveyor) { if (used.has(sv.h)) continue; const d = Math.hypot(sv.x - t.px, sv.y - t.py) / root.Plan.upm(s.plan); if (d < bd) { bd = d; best = sv; } }
      return best;
    }
    function linkSurveyor(t, sv) {
      const old = [t.px, t.py, t.lat, t.lon, t.gpsSrc, t.pref, t.pname, t.notes];
      t.pref = sv.h; t.pname = sv.name || '';
      setXY(t, sv.x, sv.y);
      syncApprox(t);
      undo.push({ what: `שיוך עץ ${t.num}`, run: () => { [t.px, t.py, t.lat, t.lon, t.gpsSrc, t.pref, t.pname, t.notes] = old; } });
      changed(); renderSheet(); flash(`עץ ${t.num} שויך לעץ המודד`);
    }
    function addAt(xy) {
      const t = ctx.makeTree();
      t.num = nearestNum();
      setXY(t, xy[0], xy[1]);
      syncApprox(t);
      s.trees.push(t);
      undo.push({ what: `עץ חדש ${t.num}`, tree: t, run: () => removeTree(t, true) });
      startTyping(t);
      changed(); select(t.id, true);
      flash(fromSurvey(t) ? `עץ ${t.num} מהסקר` : `עץ חדש ${t.num}`);
    }
    function moveTo(xy) {
      const t = s.trees.find(x => x.id === selId);
      moving = false;
      if (!t || t.pref) { renderSheet(); return; }
      const old = [t.px, t.py, t.lat, t.lon, t.gpsSrc];
      setXY(t, xy[0], xy[1]);
      undo.push({ what: `הזזת עץ ${t.num}`, run: () => { [t.px, t.py, t.lat, t.lon, t.gpsSrc] = old; } });
      changed(); renderSheet();
    }
    function hasData(t) {
      return (t.photos || []).length || noteList(t).some(x => x !== APPROX) || (!t.speciesAuto && (t.species || '').trim())
        || ['height', 'qty', 'trunk1', 'trunk2', 'trunk3', 'health', 'location', 'canopy', 'transplant', 'cutReason'].some(k => t[k] != null && t[k] !== '');
    }
    async function removeTree(t, quiet) {
      if (!quiet && hasData(t) && !confirm(`לעץ ${t.num || ''} כבר יש פרטים${(t.photos || []).length ? ' ו-' + t.photos.length + ' תמונות' : ''}. לבטל את הסימון ולמחוק גם אותם?`)) return false;
      const photos = (t.photos || []).length;
      for (const p of t.photos || []) await DB.deletePhoto(p.id);
      const i = s.trees.indexOf(t);
      if (i < 0) return false;
      s.trees.splice(i, 1);
      if (!quiet) {
        // בלי תמונות אפשר להחזיר
        if (!photos) undo.push({ what: `ביטול סימון עץ ${t.num}`, run: () => { s.trees.splice(Math.min(i, s.trees.length), 0, t); } });
        else undo.length = 0;
      }
      if (selId === t.id) selId = null;
      changed(); renderSheet();
      return true;
    }
    function doUndo() {
      const u = undo.pop();
      if (!u) { flash('אין מה לבטל'); return; }
      u.run();
      if (selId && !s.trees.find(t => t.id === selId)) selId = null;
      changed(); renderSheet();
      flash('בוטל: ' + u.what);
    }

    // ---------- בחירה וגיליון פעולות ----------
    function select(id, fresh) {
      selId = id; selPoly = null; moving = false;
      renderSheet(); redraw();
      if (!fresh) { const t = s.trees.find(x => x.id === id); if (t) flash(`עץ ${t.num || ''}`); }
    }
    function renderSheet() {
      updateBar();
      if (mode === 'area') return renderAreaSheet();
      if (mode === 'xy') return renderXySheet();
      if (mode === 'dist') return renderDistSheet();
      if (mode === 'pan') { sheet.classList.add('hidden'); hint.textContent = 'מצב הזזה: נגיעה לא מוסיפה עץ. לסימון עצים לוחצים על "סימון עצים"'; hint.classList.remove('hidden'); return; }
      if (typing && (selId !== typing.id || moving)) endTyping();
      const t = selId && s.trees.find(x => x.id === selId);
      if (!t) { sheet.classList.add('hidden'); hint.textContent = moving ? '' : 'נגיעה בעץ של המודד מסמנת אותו. נגיעה במקום ריק מוסיפה עץ. עץ שהוספת אפשר לגרור.'; hint.classList.toggle('hidden', false); return; }
      hint.textContent = moving ? 'גע במיקום החדש של העץ' : '';
      hint.classList.toggle('hidden', !moving);
      const st = effSt(t) ? root.Plan.statusOf(effSt(t)) : null;
      sheet.classList.remove('hidden');
      sheet.replaceChildren(
        h('div', { class: 'plan-sheet-head' },
          h('b', { style: 'font-size:20px' }, 'עץ ' + (t.num || '—')),
          t.pref ? h('span', { class: 'muted small' }, 'עץ של המודד' + (t.pname ? ' ' + t.pname : '') + ' · נעול במקום') : h('span', { class: 'muted small' }, 'עץ שהוספתי'),
          st ? h('span', { class: 'plan-chip', style: `--c:${st.color}` }, effSt(t)) : null,
          (t.species || '').trim() && !t.speciesAuto ? h('span', { class: 'muted small' }, t.species) : null,
          (w => w ? h('span', { class: 'muted small', style: 'direction:ltr;unicode-bidi:isolate' }, `X ${fmt(w[0])}  Y ${fmt(w[1])}`) : null)(itmXY(t.px, t.py)),
          h('button', { class: 'icon-btn plan-x', 'aria-label': 'סגור', onclick: () => { selId = null; moving = false; renderSheet(); redraw(); } }, '✕')),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
          h('button', { class: 'btn', onclick: () => renumber(t) }, 'מספר'),
          t.pref ? null : h('button', { class: 'btn' + (moving ? ' primary' : ''), onclick: () => { moving = !moving; renderSheet(); } }, moving ? 'ביטול הזזה' : 'הזז'),
          // עץ שהוספתי ממש על עץ של המודד: מצמידים אליו (המספר והפרטים נשארים)
          (sv => sv ? h('button', { class: 'btn', onclick: () => linkSurveyor(t, sv) }, 'שייך לעץ המודד') : null)(t.pref ? null : nearSurveyor(t)),
          h('button', { class: 'btn' + (t.ref ? ' primary' : ''), title: 'נשמר בסקר לגיבוי. בהפקת דוח שואלים אם לכלול', onclick: () => {
            const pl = t.polyId && s.planPolys.find(p => p.id === t.polyId);
            if (pl) return setPolyRef(pl, !t.ref);
            const old = t.ref; t.ref = !t.ref || undefined; undo.push({ what: 'לא להתייחסות', run: () => { t.ref = old; } }); changed(); renderSheet();
          } }, t.ref ? '✓ לא להתייחסות' : 'לא להתייחסות'),
          h('button', { class: 'btn', onclick: () => removeTree(t) }, 'בטל סימון'),
          h('button', { class: 'btn primary', onclick: () => close(t.id) }, 'פרטי העץ')),
        // ייעוד (סטטוס מוצע) ישר מהמדידה: העץ נצבע מיד, ונכתב לאקסל בעמודה BC כמו מכרטיס העץ (1.80.0)
        root.Construction ? h('div', { class: 'seg status-seg', role: 'group', 'aria-label': 'ייעוד' }, root.Construction.STATUSES.map(x =>
          h('button', { type: 'button', class: effSt(t) === x.key ? 'on' + (root.Construction.manualStatus(t) ? '' : ' auto') : '', style: `--c:${x.color};--ci:${x.ink}`, onclick: () => {
            const old = t.status, oldAt = t.statusAt;
            t.status = effSt(t) === x.key ? '' : x.key; t.statusAt = Date.now();
            undo.push({ what: 'ייעוד', run: () => { if (old === undefined) delete t.status; else t.status = old; t.statusAt = oldAt; } });
            changed(); renderSheet();
            if (root.Sync && root.Sync.statusChanged) root.Sync.statusChanged(s);
          } }, x.key))) : null);
    }
    async function renumber(t) {
      const n = await ctx.askNumber(`מספר לעץ ${t.num || ''}`, t.pname ? `מספר המודד: ${t.pname}` : null);
      if (n == null) return;
      const v = String(n);
      t = s.trees.find(x => x.id === t.id) || t;
      // סימון שעוד מקבל מספר (הוסף זה עתה): כמו הקלדה, כדי שלא יישאר עץ ריק במספר האוטומטי
      if (typing && typing.id === t.id) { t.num = v; typing.buf = v; endTyping(); renderSheet(); return; }
      const x = s.trees.find(y => y !== t && root.Core.normNum(y.num) === v);
      if (x) { await numTaken(t, x, v, t.num); return; }
      const old = t.num;
      t.num = v;
      undo.push({ what: `מספר ${old} ← ${v}`, run: () => { t.num = old; } });
      changed(); renderSheet();
    }

    // ---------- תחומים ----------
    function setMode(m) {
      mode = m; moving = false; drawing = null; selPoly = null; xyPt = null; pickBound = false; boundCand = null; drawKind = 'poly'; measA = measB = null;
      if (m === 'area' || m === 'xy' || m === 'dist' || m === 'pan') selId = null;
      renderSheet(); redraw();
    }
    function areaTap(pt, xy) {
      if (pickBound) {
        const c = pickLine(xy);
        if (!c) { flash('לא נמצא כאן קו סגור. אפשר לגעת ישר על הקו, או לשרטט אותו ידנית'); return; }
        boundCand = c.pts; boundCand.open = c.open; boundCand.gap = c.gap;
        renderSheet(); redraw(); return;
      }
      if (drawing) {
        // הצמדה כמו OSNAP באוטוקאד: נגיעה ליד הנקודה הראשונה סוגרת את התחום, ליד קודקוד קיים נצמדת אליו
        const sn = snapAt(pt);
        if (drawKind === 'bound' && traceOn) return boundTap(xy, sn);
        if (sn && sn.first) { if (drawing.length >= 3) finishPoly(); else flash('צריך לפחות 3 נקודות כדי לסגור'); return; }
        if (sn && sn.last) return;
        drawing.push(sn ? sn.q.slice() : [Math.round(xy[0] * 100) / 100, Math.round(xy[1] * 100) / 100]);
        renderSheet(); redraw(); return;
      }
      const hit = [...s.planPolys].reverse().find(p => root.Plan.inside(xy, p.pts));
      selPoly = hit ? hit.id : null;
      renderSheet(); redraw();
    }
    // הקודקוד הקרוב לנגיעה (בפיקסלים): הנקודה הראשונה של התחום בציור, נקודה שכבר סומנה בו, או קודקוד של תחום קיים
    const SNAP_PX = 28;
    function snapAt(pt, skip) {
      let best = null, bd = SNAP_PX;
      const test = (q, info) => {
        const p = map.latLngToContainerPoint(llOf('a', q[0], q[1])), d = Math.hypot(p.x - pt.x, p.y - pt.y);
        if (d < bd) { bd = d; best = Object.assign({ q }, info); }
      };
      (drawing || []).forEach((q, i) => test(q, i === 0 ? { first: true } : i === drawing.length - 1 ? { last: true } : {}));
      // סגירה מקבלת עדיפות כשהנקודה הראשונה בטווח
      if (best && best.first) return best;
      for (const poly of s.planPolys) if (poly !== skip) for (const q of poly.pts) test(q, {});
      if (s.planBound) for (const q of s.planBound.pts) test(q, {});
      // פינות של קווי השרטוט (למשל גבול המגרש)
      if (!best) for (const q of cadVertsNear(fromMap(map.containerPointToLatLng(pt)), SNAP_PX / ppm() * root.Plan.upm(s.plan))) test(q, {});
      return best;
    }
    // ---------- קווי השרטוט: פינות ובחירת קו ----------
    const cadPaths = g.paths || [];
    function cadVertsNear(xy, tol) {
      const x = xy[0] - g.ox, y = xy[1] - g.oy, out = [];
      for (let i = 0; i < cadPaths.length; i++) {
        if (cad.bb[i * 4] > x + tol || cad.bb[i * 4 + 2] < x - tol || cad.bb[i * 4 + 1] > y + tol || cad.bb[i * 4 + 3] < y - tol || !pathOn(i)) continue;
        const p = cadPaths[i];
        for (let k = 0; k < p.length; k += 2) if (Math.abs(p[k] - x) <= tol && Math.abs(p[k + 1] - y) <= tol) out.push([Math.round((p[k] + g.ox) * 100) / 100, Math.round((p[k + 1] + g.oy) * 100) / 100]);
        if (out.length > 200) break;
      }
      return out;
    }
    // נגיעה בקו: הקו הקרוב, ואם הוא לא סגור, מחברים אליו קווים צמודים (באותו סגנון קודם) עד שנסגר
    function pickLine(xy) {
      const tol = 16 / ppm() * root.Plan.upm(s.plan), x = xy[0] - g.ox, y = xy[1] - g.oy;
      const cand = [];
      for (let i = 0; i < cadPaths.length; i++) {
        if (cad.bb[i * 4] > x + tol || cad.bb[i * 4 + 2] < x - tol || cad.bb[i * 4 + 1] > y + tol || cad.bb[i * 4 + 3] < y - tol || !pathOn(i)) continue;
        const p = cadPaths[i];
        if (p.length < 4) continue;
        let d = Infinity;
        for (let k = 0; k + 3 < p.length; k += 2) d = Math.min(d, segDist(x, y, p[k], p[k + 1], p[k + 2], p[k + 3]));
        if (d <= tol) cand.push([d, i]);
      }
      cand.sort((a, b) => a[0] - b[0]);
      // סמלים קטנים (עצים, עמודים) לא יכולים להיות קו כחול: מדלגים על תחום קטן מ-20 מ"ר
      const minA = 20 * Math.pow(root.Plan.upm(s.plan), 2);
      for (const [, i] of cand.slice(0, 12)) {
        const r = chainFrom(i);
        if (r && !r.open && polyArea(r.pts) >= minA) return { pts: r.pts.map(q => [Math.round((q[0] + g.ox) * 100) / 100, Math.round((q[1] + g.oy) * 100) / 100]), open: r.open };
      }
      // אין קו סגור: קו פתוח שהפער בין הקצוות שלו קטן ביחס לאורכו נסגר בקו ישר (מוצג לאישור, עם אורך הסגירה)
      for (const [, i] of cand.slice(0, 12)) {
        const r = chainFrom(i);
        if (!r || r.pts.length < 3) continue;
        const P = r.pts, a = P[0], b = P[P.length - 1];
        let per = 0; for (let k = 1; k < P.length; k++) per += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]);
        const gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (gap <= 0.15 * per && polyArea(P) >= minA) return { pts: P.map(q => [Math.round((q[0] + g.ox) * 100) / 100, Math.round((q[1] + g.oy) * 100) / 100]), open: true, gap: gap / root.Plan.upm(s.plan) };
      }
      return null;
    }
    function polyArea(P) { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a / 2); }
    function chainFrom(bi) {
      // קו כחול של מודד בנוי לפעמים מכמה קווים שהקצוות שלהם לא נפגשים בדיוק (נמצאו פערים של 4 ו-27 ס"מ): מחברים עד חצי מטר
      const eps = 0.5 * root.Plan.upm(s.plan);
      const toPts = p => { const o = []; for (let k = 0; k < p.length; k += 2) o.push([p[k], p[k + 1]]); return o; };
      const same = (a, b) => Math.abs(a[0] - b[0]) <= eps && Math.abs(a[1] - b[1]) <= eps;
      let chain = toPts(cadPaths[bi]);
      const used = new Set([bi]), st0 = g.ps ? g.ps[bi] : 0;
      const closed = () => chain.length > 3 && same(chain[0], chain[chain.length - 1]);
      for (let guard = 0; guard < 400 && !closed(); guard++) {
        const end = chain[chain.length - 1], beg = chain[0];
        let found = null;
        for (const pass of [0, 1]) {
          for (let i = 0; i < cadPaths.length && !found; i++) {
            if (used.has(i)) continue;
            if (pass === 0 && g.ps && g.ps[i] !== st0) continue;
            const p = cadPaths[i]; if (p.length < 4) continue;
            const a = [p[0], p[1]], b = [p[p.length - 2], p[p.length - 1]];
            if (same(a, end)) found = { i, pts: toPts(p).slice(1), at: 'end' };
            else if (same(b, end)) found = { i, pts: toPts(p).reverse().slice(1), at: 'end' };
            else if (same(b, beg)) found = { i, pts: toPts(p).slice(0, -1), at: 'beg' };
            else if (same(a, beg)) found = { i, pts: toPts(p).reverse().slice(0, -1), at: 'beg' };
          }
          if (found) break;
        }
        if (!found) break;
        used.add(found.i);
        chain = found.at === 'end' ? chain.concat(found.pts) : found.pts.concat(chain);
      }
      const isClosed = closed();
      if (isClosed) chain.pop();
      if (chain.length < 3) return null;
      return { pts: chain, open: !isClosed };
    }
    // ---------- קו כחול מנקודה לנקודה: הקטע שבין שתי נגיעות נבחר לאורך הקו בשרטוט ----------
    let traceOn = true;
    // הנקודה הקרובה על קו בשרטוט (הטלה על הקטע), עד 16 פיקסלים מהנגיעה. בקואורדינטות השרטוט (יחסית ל-ox,oy)
    function lineSnap(xy) {
      const tol = 16 / ppm() * root.Plan.upm(s.plan), x = xy[0] - g.ox, y = xy[1] - g.oy;
      let best = null, bd = tol;
      for (let i = 0; i < cadPaths.length; i++) {
        if (cad.bb[i * 4] > x + tol || cad.bb[i * 4 + 2] < x - tol || cad.bb[i * 4 + 1] > y + tol || cad.bb[i * 4 + 3] < y - tol || !pathOn(i)) continue;
        const p = cadPaths[i];
        for (let k = 0; k + 3 < p.length; k += 2) {
          const ax = p[k], ay = p[k + 1], dx = p[k + 2] - ax, dy = p[k + 3] - ay, L = dx * dx + dy * dy;
          const u = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0;
          const d = Math.hypot(x - ax - u * dx, y - ay - u * dy);
          if (d < bd) { bd = d; best = { i, k, x: ax + u * dx, y: ay + u * dy }; }
        }
      }
      return best;
    }
    // הדרך הקצרה לאורך קווי השרטוט מנקודה A לנקודה B (שתיהן מ-lineSnap). קצוות קרובים עד חצי מטר מתחברים.
    // כששתי הנקודות על קווים באותו סגנון (צבע/שכבה), הולכים רק על קווים בסגנון הזה, כדי לא לקפוץ לקו אחר שחוצה
    // avoid: נקודות שכבר בקו (לא חוזרים על אותו קטע, למשל בסגירה חוזרים מהצד השני)
    function tracePath(A, B, avoid) {
      const upm = root.Plan.upm(s.plan), eps = 0.5 * upm;
      const m = Math.hypot(B.x - A.x, B.y - A.y) + 40 * upm;
      const x0 = Math.min(A.x, B.x) - m, x1 = Math.max(A.x, B.x) + m, y0 = Math.min(A.y, B.y) - m, y1 = Math.max(A.y, B.y) + m;
      const st = g.ps && g.ps[A.i] === g.ps[B.i] ? g.ps[A.i] : null;
      const X = [], Y = [], adj = [], grid = new Map(), key = (cx, cy) => cx + ',' + cy;
      const node = (x, y) => {
        const cx = Math.floor(x / eps), cy = Math.floor(y / eps);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of grid.get(key(cx + a, cy + b)) || []) if (Math.abs(X[j] - x) <= eps && Math.abs(Y[j] - y) <= eps) return j;
        const j = X.length; X.push(x); Y.push(y); adj.push([]);
        const kk = key(cx, cy); (grid.get(kk) || grid.set(kk, []).get(kk)).push(j);
        return j;
      };
      const edge = (a, b) => { if (a === b) return; const w = Math.hypot(X[a] - X[b], Y[a] - Y[b]); adj[a].push([b, w]); adj[b].push([a, w]); };
      // A ו-B נקודות משלהן (לא מתמזגות), מחוברות לשני קצוות הקטע שעליו הן
      const sp = q => { const j = X.length; X.push(q.x); Y.push(q.y); adj.push([]); return j; };
      const ia = sp(A), ib = sp(B);
      for (let i = 0; i < cadPaths.length; i++) {
        if (cad.bb[i * 4] > x1 || cad.bb[i * 4 + 2] < x0 || cad.bb[i * 4 + 1] > y1 || cad.bb[i * 4 + 3] < y0 || !pathOn(i)) continue;
        if (st != null && g.ps[i] !== st) continue;
        const p = cadPaths[i];
        if (p.length < 4) continue;
        let prev = node(p[0], p[1]);
        for (let k = 0; k + 3 < p.length; k += 2) {
          const cur = node(p[k + 2], p[k + 3]);
          edge(prev, cur);
          if (i === A.i && k === A.k) { edge(prev, ia); edge(ia, cur); }
          if (i === B.i && k === B.k) { edge(prev, ib); edge(ib, cur); }
          if (i === A.i && k === A.k && i === B.i && k === B.k) edge(ia, ib);
          prev = cur;
        }
      }
      // Dijkstra עם ערימה בינארית
      const dist = new Float64Array(X.length).fill(Infinity), from = new Int32Array(X.length).fill(-1), heap = [[0, ia]];
      dist[ia] = 0;
      while (heap.length) {
        let top = heap[0]; const last = heap.pop();
        if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let mi = i; if (l < heap.length && heap[l][0] < heap[mi][0]) mi = l; if (r < heap.length && heap[r][0] < heap[mi][0]) mi = r; if (mi === i) break; [heap[i], heap[mi]] = [heap[mi], heap[i]]; i = mi; } }
        const [d, u] = top;
        if (d > dist[u]) continue;
        if (u === ib) break;
        for (const [v, w] of adj[u]) if (d + w < dist[v] && !(avoid && v !== ib && avoid.has(toW([X[v], Y[v]]).join(',')))) {
          dist[v] = d + w; from[v] = u; heap.push([dist[v], v]);
          let i = heap.length - 1; while (i > 0) { const pa = (i - 1) >> 1; if (heap[pa][0] <= heap[i][0]) break; [heap[i], heap[pa]] = [heap[pa], heap[i]]; i = pa; }
        }
      }
      if (!isFinite(dist[ib])) return null;
      const out = []; for (let u = ib; u !== -1; u = from[u]) out.push([X[u], Y[u]]);
      return out.reverse();
    }
    const r2 = v => Math.round(v * 100) / 100;
    const toW = q => [r2(q[0] + g.ox), r2(q[1] + g.oy)];
    // נגיעה בציור קו כחול: נקודה על הקו, והקטע מהנקודה הקודמת אליה לאורך הקו. נגיעה מחוץ לקו = קו ישר (דילוג על חלק)
    function boundTap(xy, sn) {
      const steps = drawing.st || (drawing.st = []);
      const used = new Set(drawing.map(q => q.join(',')));
      const prev = steps[steps.length - 1];
      if (sn && sn.first) {
        if (drawing.length < 3) { flash('צריך לפחות 3 נקודות כדי לסגור'); return; }
        const f = steps[0];
        if (prev && prev.snap && f && f.snap) { used.delete(drawing[0].join(',')); const p = tracePath(prev.snap, f.snap, used); if (p) drawing.push(...p.slice(1, -1).map(toW)); }
        finishPoly(); return;
      }
      if (sn && sn.last) return;
      const ls = lineSnap(xy);
      let pts;
      if (ls && prev && prev.snap) {
        const p = tracePath(prev.snap, ls, used);
        if (p) pts = p.slice(1).map(toW);
        else { pts = [toW([ls.x, ls.y])]; flash('אין קו רציף בין שתי הנקודות: חובר בקו ישר', 2500); }
      } else pts = [ls ? toW([ls.x, ls.y]) : sn ? sn.q.slice() : [r2(xy[0]), r2(xy[1])]];
      // נקודות כפולות ברצף (הנגיעה הקודמת) לא נכנסות
      pts = pts.filter((q, k) => { const o = k ? pts[k - 1] : drawing[drawing.length - 1]; return !o || Math.abs(o[0] - q[0]) > 0.005 || Math.abs(o[1] - q[1]) > 0.005; });
      drawing.push(...pts);
      steps.push({ n: pts.length, snap: ls });
      renderSheet(); redraw();
    }
    function popDrawStep() {
      const st = drawing.st && drawing.st.pop();
      drawing.splice(drawing.length - (st ? st.n : 1));
    }
    // קווי גבול סגורים שנמצאו בקובץ (למשל גבול חלקה, שכבה 1602)
    const fileBounds = (g.bounds || []).map(b => ({ name: /1602/.test(b.layer) ? 'גבול חלקה' : b.layer, pts: b.pts.map(q => [Math.round((q[0] + g.ox) * 100) / 100, Math.round((q[1] + g.oy) * 100) / 100]) }))
      .filter(b => polyArea(b.pts) >= 20 * Math.pow(root.Plan.upm(s.plan), 2)).sort((a, b) => polyArea(b.pts) - polyArea(a.pts)).slice(0, 3);
    const fileBoundBtns = () => fileBounds.map(b => h('button', { class: 'btn', onclick: () => { pickBound = true; boundCand = b.pts.map(q => q.slice()); renderSheet(); redraw(); } }, b.name + ' מהמדידה'));
    function startPick() { pickBound = true; boundCand = null; drawing = null; selPoly = null; renderSheet(); redraw(); }
    function setBound(pts) {
      const old = s.planBound;
      s.planBound = { pts, buf: old && old.buf != null ? old.buf : BOUND_BUF };
      pickBound = false; boundCand = null; drawing = null; drawKind = 'poly';
      undo.push({ what: 'קו כחול', run: () => { s.planBound = old; } });
      changed(); renderSheet();
      flash(`קו כחול נקבע: ${missing().length} עצי מודד בתחום עוד לא סומנו`);
    }
    // ---------- מדידת מרחק ----------
    const distM = () => Math.hypot(measB[0] - measA[0], measB[1] - measA[1]) / root.Plan.upm(s.plan);
    // הצמדה: עץ (של המודד או שלי) או פינה של קו בשרטוט, עד 22 פיקסלים מהנגיעה
    function snapPoint(pt, xy) {
      let best = null, bd = 22;
      const test = q => { const p = map.latLngToContainerPoint(toMap(q[0], q[1])), d = Math.hypot(p.x - pt.x, p.y - pt.y); if (d < bd) { bd = d; best = q; } };
      for (const t of surveyor) test([t.x, t.y]);
      for (const t of myTrees()) test([t.px, t.py]);
      for (const q of cadVertsNear(xy, 22 / ppm() * root.Plan.upm(s.plan))) test(q);
      return best ? [best[0], best[1]] : xy;
    }
    function distTap(pt, xy) {
      const q = snapPoint(pt, xy);
      if (!measA || measB) { measA = q; measB = null; } else measB = q;
      renderSheet(); redraw();
    }
    function renderDistSheet() {
      if (!measA) { sheet.classList.add('hidden'); hint.textContent = 'גע בנקודה הראשונה ואז בשנייה. הנגיעה נצמדת לעצים ולפינות של קווים'; hint.classList.remove('hidden'); return; }
      hint.classList.add('hidden'); sheet.classList.remove('hidden');
      const rows = [];
      if (measB) {
        const d = distM(), dx = Math.abs(measB[0] - measA[0]) / root.Plan.upm(s.plan), dy = Math.abs(measB[1] - measA[1]) / root.Plan.upm(s.plan);
        rows.push(h('div', { class: 'row', style: 'gap:12px;align-items:baseline;flex-wrap:wrap' },
          h('b', { style: 'font-size:26px;direction:ltr;unicode-bidi:isolate' }, d.toFixed(2) + " מ'"),
          h('span', { class: 'muted small', style: 'direction:ltr;unicode-bidi:isolate' }, `ΔX ${dx.toFixed(2)}  ΔY ${dy.toFixed(2)}`)),
          h('div', { class: 'muted small' }, 'נגיעה נוספת מתחילה מדידה חדשה'));
      } else rows.push(h('div', { class: 'muted' }, 'גע בנקודה השנייה'));
      sheet.replaceChildren(h('div', { class: 'row', style: 'justify-content:space-between;align-items:center' }, h('b', {}, 'מרחק'),
        h('button', { class: 'icon-btn plan-x', 'aria-label': 'סגור', onclick: () => setMode('mark') }, '✕')), ...rows);
    }
    // ---------- שכבות העצים (1.290) ----------
    // ori: הזיהוי האוטומטי נשאר, ואפשר להוסיף ביד שכבה אחת או כמה מהשכבות שבקובץ, או רק סמל אחד מתוך שכבה. נשמר במדידה: plan.treeLayers
    function pickTreeLayers() {
      const p = s.plan, Pl = root.Plan;
      // מדידה שנקראה לפני 1.290: קוראים שוב פעם אחת מהקובץ (planGeom), והחלון נפתח לבד אחרי זה
      if ((g.v || 1) < 8 && !p.treeLayers) { p.treeLayers = []; ctx.save(); close({ viewPlan: p.id, pickLayers: true }); return; }
      const all = Pl.treeLayerChoices(g, p.treeBlock), was = (p.treeLayers || []).filter(n => all.some(L => L.key === n || L.subs.some(b => b.key === n))), sel = new Set(was);
      const picked = L => sel.has(L.key) || L.subs.some(b => sel.has(b.key)), rank = L => picked(L) ? 0 : L.auto || L.subs.some(b => b.auto) ? 1 : 2, order = all.map(L => [rank(L), L]).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name, 'he', { numeric: true })).map(x => x[1]);
      const sum = h('b', {}), okBtn = h('button', { class: 'btn primary', onclick: apply }, 'שמור וסמן');
      const upd = () => { const n = Pl.surveyorTrees(g, p.treeBlock, [...sel]).length; sum.textContent = `סה"כ יזוהו ${n} עצים`; };
      const rows = order.map(L => {
        const col = L.color < 0 ? '#fff' : '#' + L.color.toString(16).padStart(6, '0');
        const line = (x, sub) => h('label', { class: 'row', style: `gap:10px;align-items:center;font-size:${sub ? 15 : 16}px;padding:4px 0;${sub ? 'padding-inline-start:34px' : ''}` },
          h('input', { type: 'checkbox', checked: x.auto || sel.has(x.key), disabled: x.auto && !sel.has(x.key), style: 'width:22px;height:22px', onchange: e => { e.target.checked ? sel.add(x.key) : sel.delete(x.key); upd(); } }),
          sub ? null : h('i', { style: `width:14px;height:14px;border-radius:3px;border:1px solid #888;background:${col};flex:none` }),
          h('span', { style: 'direction:ltr;unicode-bidi:isolate;overflow-wrap:anywhere' }, x.name),
          x.mark ? h('b', { class: 'small' }, x.mark) : null,
          h('span', { class: 'muted small' }, `${x.n} סימנים${x.auto ? ' · זוהה אוטומטית' : ''}`));
        // שכבה עם כמה סוגי סמלים: שורה לכל בלוק, כדי שאפשר יהיה לקחת רק את העצים מתוך שכבת נקודות כללית
        const el = h('div', {}, line(L), ...L.subs.map(b => line(b, true)));
        return { el, name: [L.name, ...L.subs.map(b => b.name + ' ' + b.mark)].join(' ').toLowerCase() };
      });
      const find = h('input', { type: 'search', placeholder: 'חיפוש שכבה', oninput: e => { const q = e.target.value.trim().toLowerCase(); for (const r of rows) r.el.style.display = r.name.includes(q) ? '' : 'none'; } });
      function apply() {
        const now = [...sel];
        box.remove();
        if (now.length === was.length && now.every(n => was.includes(n))) return;
        p.treeLayers = now;
        DB.setKV('planMiss', true); // העצים שזוהו מודגשים מיד
        ctx.save(); close({ viewPlan: p.id });
      }
      const box = h('div', { class: 'modal', onclick: e => { if (e.target === box) box.remove(); } },
        h('div', { class: 'card stack', style: 'max-width:460px;width:94%' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'שכבות העצים'),
          h('div', { class: 'muted small' }, 'סמן את השכבות שבהן המודד שם עצים. אפשר כמה יחד. בשכבה שיש בה כמה סוגי סמלים אפשר לסמן רק אחד מהם. סמלים באותו מקום נספרים כעץ אחד.'),
          rows.length > 10 ? find : null,
          h('div', { class: 'stack tree-layers', style: 'gap:2px;max-height:48vh;overflow:auto' }, ...rows.map(r => r.el)),
          sum,
          h('div', { class: 'row', style: 'gap:8px' }, okBtn, h('button', { class: 'btn', onclick: () => box.remove() }, 'ביטול'))));
      upd();
      document.body.append(box);
    }
    // ---------- שכבות ----------
    function showLayerList() {
      const counts = new Array(LAYERS.length).fill(0);
      for (const l of g.pl || []) counts[l]++;
      (g.texts || []).forEach(t => { if (t[10] != null) counts[t[10]]++; });
      (g.fll || []).forEach(l => counts[l]++);
      const order = LAYERS.map((L, i) => i).filter(i => counts[i]).sort((a, b) => LAYERS[a][0].localeCompare(LAYERS[b][0], 'he', { numeric: true }));
      const save = () => { DB.setKV('planLayers:' + s.plan.id, [...hiddenL]); syncHid(); redraw(); };
      const boxes = [];
      const list = h('div', { class: 'stack', style: 'gap:2px;max-height:55vh;overflow:auto' }, ...order.map(i => {
        const [n, c] = LAYERS[i];
        const cb = h('input', { type: 'checkbox', checked: !hiddenL.has(n), style: 'width:22px;height:22px', onchange: e => { e.target.checked ? hiddenL.delete(n) : hiddenL.add(n); save(); } });
        boxes.push([cb, n]);
        const col = c < 0 ? (onDark() ? '#fff' : '#000') : '#' + c.toString(16).padStart(6, '0');
        return h('label', { class: 'row', style: 'gap:10px;align-items:center;font-size:16px;padding:4px 0' }, cb,
          h('i', { style: `width:14px;height:14px;border-radius:3px;border:1px solid #888;background:${col};flex:none` }),
          h('span', { style: 'direction:ltr;unicode-bidi:isolate' }, n), h('span', { class: 'muted small' }, String(counts[i])));
      }));
      const all = on => { for (const [cb, n] of boxes) { cb.checked = on; on ? hiddenL.delete(n) : hiddenL.add(n); } save(); };
      const box = h('div', { class: 'modal', onclick: e => { if (e.target === box) box.remove(); } },
        h('div', { class: 'card stack', style: 'max-width:420px;width:92%' },
          h('h2', { style: 'margin:0;font-size:20px' }, `שכבות (${order.length})`),
          h('div', { class: 'row', style: 'gap:8px' }, h('button', { class: 'btn', onclick: () => all(true) }, 'הכל'), h('button', { class: 'btn', onclick: () => all(false) }, 'כלום')),
          list,
          h('button', { class: 'btn', onclick: () => { box.remove(); pickTreeLayers(); } }, '🌳 שכבות העצים (לזיהוי עצי המודד)'),
          h('div', { class: 'muted small' }, 'שכבות שכבויות בקובץ עצמו לא מוצגות כאן'),
          h('button', { class: 'btn primary', onclick: () => box.remove() }, 'סגור')));
      document.body.append(box);
    }
    // ---------- נ.צ ברשת ישראל החדשה ----------
    // מחזיר [X, Y] ברשת ישראל, או null בשרטוט על דף שלא כויל
    function itmXY(x, y) {
      const w = root.Plan.itmOf(s.plan, x, y);
      return w ? [w[0], w[1]] : null;
    }
    const fmt = v => v.toFixed(2);
    function xyRow(title, X, Y) {
      const txt = `${fmt(X)},${fmt(Y)}`; // בלי רווח: אפשר להדביק ישר בשורת הפקודה של BricsCAD
      return h('div', { class: 'stack', style: 'gap:4px' },
        h('div', { class: 'muted small' }, title),
        h('div', { class: 'row', style: 'gap:10px;align-items:center;flex-wrap:wrap' },
          h('b', { style: 'font-size:19px;direction:ltr;unicode-bidi:isolate' }, `X ${fmt(X)}   Y ${fmt(Y)}`),
          h('button', { class: 'btn', onclick: async () => {
            try { await navigator.clipboard.writeText(txt); flash('הועתק: ' + txt); } catch (_) { prompt('להעתקה:', txt); }
          } }, 'העתק')));
    }
    // נ"צ של גוגל (WGS84): קו רוחב, קו אורך
    function llRow(title, lat, lon) {
      const txt = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
      return h('div', { class: 'stack', style: 'gap:4px' },
        h('div', { class: 'muted small' }, title),
        h('div', { class: 'row', style: 'gap:10px;align-items:center;flex-wrap:wrap' },
          h('b', { style: 'font-size:19px;direction:ltr;unicode-bidi:isolate' }, txt),
          h('button', { class: 'btn', onclick: async () => {
            try { await navigator.clipboard.writeText(txt); flash('הועתק: ' + txt); } catch (_) { prompt('להעתקה:', txt); }
          } }, 'העתק'),
          h('a', { class: 'btn', href: `https://www.google.com/maps?q=${lat.toFixed(6)},${lon.toFixed(6)}`, target: '_blank', rel: 'noopener' }, 'גוגל מפות')));
    }
    // (1.247.0) הקלדת נ"צ: רשת ישראל החדשה או של גוגל (גם מעלות-דקות-שניות או קישור), והנקודה מסומנת במדידה
    function goCoord(text) {
      const c = root.Plan.parseCoord(text);
      if (!c) { flash('לא זיהיתי נ"צ. דוגמאות: 238803 741849 או 32.7699, 35.4097', 4000); return; }
      const xy = itm ? [c.X, c.Y] : root.Plan.isPaper(s.plan) && s.plan.cal ? root.Plan.fromWorld(s.plan, c.X, c.Y) : null;
      if (!xy) { flash('למדידה הזו אין קואורדינטות ברשת ישראל, אז אי אפשר להראות בה נ"צ', 4000); return; }
      xyPt = xy;
      if (follow) setFollow(false);
      map.setView(toMap(xy[0], xy[1]), Math.max(map.getZoom(), itm ? 20 : 3));
      renderSheet(); redraw();
    }
    // שורת ההקלדה נבנית פעם אחת: עדכון GPS מצייר את החלון מחדש, והטקסט וההקלדה לא נקטעים
    let xyInputRow = null;
    function xyInput() {
      if (xyInputRow) return xyInputRow;
      const inp = h('input', { type: 'text', dir: 'ltr', placeholder: '238803 741849  או  32.7699, 35.4097', autocomplete: 'off',
        style: 'flex:1;min-width:0;font-size:17px', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); goCoord(inp.value); } } });
      return (xyInputRow = h('div', { class: 'stack', style: 'gap:4px' },
        h('div', { class: 'muted small' }, 'הקלד נ"צ (רשת ישראל החדשה או של גוגל) כדי לראות איפה הוא במדידה'),
        h('div', { class: 'row', style: 'gap:8px;align-items:center' }, inp,
          h('button', { class: 'btn primary', onclick: () => { inp.blur(); goCoord(inp.value); } }, 'הצג'))));
    }
    function renderXySheet() {
      const rows = [];
      if (itm || (root.Plan.isPaper(s.plan) && s.plan.cal)) rows.push(xyInput());
      if (xyPt) {
        const w = itmXY(xyPt[0], xyPt[1]);
        if (w) {
          rows.push(xyRow('הנקודה (רשת ישראל החדשה)', w[0], w[1]));
          if (root.proj4) { const q = root.Plan.toLL(w[0], w[1]); rows.push(llRow('הנקודה (גוגל)', q[0], q[1])); }
        } else rows.push(h('div', { class: 'muted' }, root.Plan.isPaper(s.plan)
          ? 'השרטוט על דף ועוד לא כויל, אז אין לו קואורדינטות. כיול בשתי נקודות: בכפתור ⋯'
          : 'המדידה לא ברשת ישראל, אז אין לנקודה נ.צ'));
      }
      if (gpsPos && root.proj4) { const g2 = root.Plan.fromLL(gpsPos.lat, gpsPos.lon); rows.push(xyRow(`המיקום שלי (GPS, דיוק ${Math.round(gpsPos.acc)} מ')`, g2[0], g2[1])); }
      if (!rows.length) { sheet.classList.add('hidden'); hint.textContent = 'נגיעה בנקודה מראה את הנ.צ שלה ברשת ישראל החדשה'; hint.classList.remove('hidden'); return; }
      hint.classList.add('hidden');
      sheet.classList.remove('hidden');
      sheet.replaceChildren(h('div', { class: 'row', style: 'justify-content:space-between;align-items:center' }, h('b', {}, 'נ.צ'), h('button', { class: 'icon-btn plan-x', 'aria-label': 'סגור', onclick: () => setMode('mark') }, '✕')), ...rows);
    }

    function renderAreaSheet() {
      sheet.classList.remove('hidden'); hint.classList.add('hidden');
      if (drawing) {
        sheet.replaceChildren(
          h('div', { class: 'plan-sheet-head' }, h('b', {}, drawKind === 'bound' ? 'קו כחול' : 'תחום חדש'), h('span', { class: 'muted small' },
            drawKind === 'bound' && traceOn
              ? (!drawing.length ? 'גע בנקודה על הקו הכחול שממנה מתחילים'
                : `גע בנקודה הבאה על הקו: הקטע ביניהן נבחר לאורך הקו. נגיעה מחוץ לקו = קו ישר (מדלג על חלק).${drawing.length >= 3 ? ' נגיעה בעיגול הירוק סוגרת' : ''}`)
              : drawing.length >= 3 ? `${drawing.length} נקודות. נגיעה בעיגול הירוק סוגרת את התחום` : `גע בפינות התחום לפי הסדר (${drawing.length} נקודות)`)),
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
            h('button', { class: 'btn', disabled: drawing.length ? null : '', onclick: () => { if (drawKind === 'bound') popDrawStep(); else drawing.pop(); renderSheet(); redraw(); } }, 'בטל נקודה'),
            drawKind === 'bound' ? h('button', { class: 'btn' + (traceOn ? ' primary' : ''), title: 'כשפועל, הקטע בין שתי נגיעות הולך לאורך הקו בשרטוט', onclick: () => { traceOn = !traceOn; renderSheet(); } }, traceOn ? '✓ לאורך הקו' : 'לאורך הקו') : null,
            h('button', { class: 'btn', onclick: () => { drawing = null; drawKind = 'poly'; renderSheet(); redraw(); } }, 'ביטול'),
            h('button', { class: 'btn primary', disabled: drawing.length >= 3 ? null : '', onclick: finishPoly }, 'סיום')));
        return;
      }
      if (pickBound) {
        const area = boundCand ? Math.round(Math.abs(boundCand.reduce((a, p, i) => { const q = boundCand[(i + 1) % boundCand.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2) / Math.pow(root.Plan.upm(s.plan), 2)) : 0;
        sheet.replaceChildren(
          h('div', { class: 'plan-sheet-head' }, h('b', {}, 'קו כחול'),
            h('span', { class: 'muted small' }, boundCand
              ? `נבחר קו (${boundCand.length} פינות, ${area.toLocaleString()} מ"ר)` + (boundCand.open ? `. הקו בשרטוט לא סגור: נסגר בקו ישר של ${Math.round(boundCand.gap * 10) / 10} מ'` : '')
              : fileBounds.length ? 'גע בקו הכחול בשרטוט, או בחר קו שנמצא במדידה' : 'גע בקו הכחול (או בגבול המגרש) בשרטוט')),
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
            ...fileBoundBtns(),
            h('button', { class: 'btn', onclick: () => { pickBound = false; boundCand = null; drawKind = 'bound'; drawing = []; renderSheet(); redraw(); } }, 'מנקודה לנקודה'),
            h('button', { class: 'btn', onclick: () => { pickBound = false; boundCand = null; renderSheet(); redraw(); } }, 'ביטול'),
            boundCand ? h('button', { class: 'btn primary', onclick: () => setBound(boundCand.map(q => q.slice())) }, 'אישור') : null));
        return;
      }
      const boundRow = () => {
        const b = s.planBound;
        if (!b) return h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' },
          h('span', { class: 'muted small' }, 'קו כחול: לא הוגדר (נספרים כל עצי המודד)'),
          h('button', { class: 'btn', onclick: startPick }, 'בחירת קו כחול'));
        const buf = b.buf != null ? b.buf : BOUND_BUF;
        return h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' },
          h('span', { class: 'small' }, h('b', { style: 'color:#1976d2' }, 'קו כחול'), ` + רצועה של ${buf} מ'`),
          h('button', { class: 'btn', onclick: () => {
            const v = prompt('רוחב הרצועה מחוץ לקו הכחול (מטר)', String(buf)); if (v == null) return;
            const n = parseFloat(v); if (!(n >= 0)) return;
            const old = b.buf; b.buf = n; undo.push({ what: 'רצועה', run: () => { b.buf = old; } }); changed(); renderSheet();
          } }, 'רצועה'),
          h('button', { class: 'btn', onclick: startPick }, 'החלפה'),
          h('button', { class: 'btn', onclick: () => {
            if (!confirm('למחוק את הקו הכחול?')) return;
            const old = s.planBound; s.planBound = null; undo.push({ what: 'מחיקת קו כחול', run: () => { s.planBound = old; } }); changed(); renderSheet();
          } }, 'מחיקה'));
      };
      const poly = s.planPolys.find(p => p.id === selPoly);
      if (!poly) {
        sheet.replaceChildren(
          h('div', { class: 'plan-sheet-head' }, h('b', {}, 'תחימה'), h('span', { class: 'muted small' }, s.planPolys.length ? 'נגיעה בתחום בוחרת אותו' : 'עוד אין תחומים')),
          h('div', { class: 'row', style: 'gap:8px' }, h('button', { class: 'btn primary', onclick: () => { drawKind = 'poly'; drawing = []; renderSheet(); } }, '+ תחום חדש')),
          boundRow());
        return;
      }
      const n = myTrees().filter(t => root.Plan.inside([t.px, t.py], poly.pts));
      sheet.replaceChildren(
        h('div', { class: 'plan-sheet-head' }, h('b', {}, poly.name || 'תחום'),
          h('span', { class: 'muted small' }, `${n.length} עצים` + (n.length ? ': ' + root.Core.sortTrees(n).map(t => t.num).join(', ') : '') + '. אפשר לגרור נקודה של התחום'),
          h('button', { class: 'icon-btn plan-x', 'aria-label': 'סגור', onclick: () => { selPoly = null; renderSheet(); redraw(); } }, '✕')),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
          h('button', { class: 'btn', onclick: () => { const v = prompt('שם התחום', poly.name || ''); if (v == null) return; const old = poly.name; poly.name = v.trim(); undo.push({ what: 'שם תחום', run: () => { poly.name = old; } }); changed(); renderSheet(); } }, 'שם'),
          h('button', { class: 'btn', onclick: () => {
            if (!confirm(`למחוק את התחום "${poly.name || 'תחום'}"? (העצים לא נמחקים)`)) return;
            const i = s.planPolys.indexOf(poly); s.planPolys.splice(i, 1); selPoly = null;
            undo.push({ what: 'מחיקת תחום', run: () => { s.planPolys.splice(i, 0, poly); } });
            changed(); renderSheet();
          } }, 'מחק תחום'),
          h('button', { class: 'btn', onclick: () => setBound(poly.pts.map(q => q.slice())) }, 'זה הקו הכחול'),
          h('button', { class: 'btn' + (poly.ref ? ' primary' : ''), onclick: () => setPolyRef(poly, !poly.ref) }, poly.ref ? '✓ לא להתייחסות' : 'לא להתייחסות'),
          h('button', { class: 'btn primary', onclick: () => openPolyTree(poly) }, polyTree(poly) ? `פרטי פוליגון ${polyTree(poly).num}` : 'פרטי פוליגון'),
          h('button', { class: 'btn primary', onclick: () => { drawing = []; selPoly = null; renderSheet(); } }, '+ תחום חדש')));
    }
    function finishPoly() {
      if (drawKind === 'bound') return setBound(drawing.slice());
      const name = prompt('שם התחום (לא חובה)', `קטע ${s.planPolys.length + 1}`);
      if (name == null) return;
      const poly = { id: ctx.uid(), pts: drawing, name: name.trim() };
      s.planPolys.push(poly);
      drawing = null; selPoly = poly.id;
      undo.push({ what: 'תחום חדש', run: () => { const i = s.planPolys.indexOf(poly); if (i >= 0) s.planPolys.splice(i, 1); } });
      changed(); renderSheet();
    }

    // ---------- תצוגה ומיקום ----------
    // מה המסך מצייר עכשיו: מצב (כרטיס גרפי / רגיל), כמה קווים בתוך המסך, שגיאות. ori מצלם ושולח
    function drawInfo() {
      const M = cadMatrix(), size = map.getSize(), r2 = v => Math.round(v);
      let inView = 0, tiny = 0;
      if (M) {
        const [x0, y0, x1, y1] = viewRect(M, size, L.point(0, 0)), tp = 0.5 / M.sc;
        for (let i = 0; i < cad.n; i++) {
          if (cad.bb[i * 4 + 2] < x0 || cad.bb[i * 4] > x1 || cad.bb[i * 4 + 3] < y0 || cad.bb[i * 4 + 1] > y1 || !pathOn(i)) continue;
          if (cad.bb[i * 4 + 2] - cad.bb[i * 4] < tp && cad.bb[i * 4 + 3] - cad.bb[i * 4 + 1] < tp) tiny++; else inView++;
        }
      }
      let c = null; try { c = fromMap(map.getCenter()); } catch (_) {}
      const v = root.Plan.workView(g) || g.view;
      return [
        `mode: ${glOk() ? 'GL' : glr ? 'GL-lost→2D' : glOff ? '2D (off)' : '2D'}${lowGfx ? ' low' : ''}  dpr ${root.devicePixelRatio || 1}/${diag.dpr2d ? diag.dpr2d.toFixed(2) : '-'}  ${diag.ms2d} ms`,
        `screen ${size.x}x${size.y}  zoom ${map.getZoom().toFixed(2)} (min ${map.getMinZoom()})  rot ${(rot * 180 / Math.PI).toFixed(0)}°`,
        `center ${c ? r2(c[0]) + ', ' + r2(c[1]) : '?'}  plan ${r2(v[0] + g.ox)}..${r2(v[2] + g.ox)}, ${r2(v[1] + g.oy)}..${r2(v[3] + g.oy)}`,
        `paths ${cad.n}  in view ${inView} (+${tiny} tiny)  texts ${(g.texts || []).length}  hidden layers ${hiddenL.size}`,
        `colors ${dark ? 'dark' : 'light'}${mono ? ' mono' : ''}  aerial ${aerial ? 'on' : 'off'}  M ${M ? M.sc.toExponential(2) : 'null'}`,
        diag.err2d ? `2D error: ${diag.err2d}` : '', diag.errGl ? `GL error: ${diag.errGl}` : '',
      ].filter(Boolean).join('\n');
    }
    function showLayers() {
      const row = (label, val, set) => h('label', { class: 'row', style: 'gap:10px;align-items:center;font-size:17px;padding:6px 0' },
        h('input', { type: 'checkbox', checked: !!val, style: 'width:22px;height:22px', onchange: e => set(e.target.checked) }), label);
      const box = h('div', { class: 'modal', onclick: e => { if (e.target === box) box.remove(); } },
        h('div', { class: 'card stack', style: 'max-width:380px;width:92%' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'תצוגה'),
          itm ? row('תצלום אוויר מתחת למדידה (צריך קליטה)', aerial, v => { aerial = v; DB.setKV('planAerial', v); setBase(); redraw(); }) : null,
          hasStyle ? row('רקע שחור (כמו ב-BricsCAD)', dark, v => { dark = v; DB.setKV('planDark', v); setBase(); redraw(); }) : null,
          hasStyle ? row('שרטוט בצבע אחד (שחור או לבן לפי הרקע)', mono, v => setMono(v)) : null,
          surveyor.length ? row('מספרי המודד (בזום קרוב)', showSurv, v => { showSurv = v; DB.setKV('planShowSurv', v); redraw(); }) : null,
          cad.n && root.PlanGL ? row('ציור מהיר בכרטיס הגרפי', !glOff, v => { glOff = !v; glLost = 0; DB.setKV('planNoGL', !v); if (v) glStart(); else glStop(); redraw(); }) : null,
          root.Plan.isPaper(s.plan) ? paperBox(() => box) : null,
          !root.Plan.isPaper(s.plan) && !g.image ? geoBox(() => box) : null,
          LAYERS.length ? h('button', { class: 'btn', onclick: () => { box.remove(); showLayerList(); } }, `שכבות${hiddenL.size ? ` (${hiddenL.size} כבויות)` : ''}`) : null,
          LAYERS.length ? h('button', { class: 'btn', onclick: () => { box.remove(); pickTreeLayers(); } }, '🌳 שכבות העצים') : null,
          h('button', { class: 'btn', onclick: () => { map.fitBounds(fit, { padding: [20, 20] }); box.remove(); } }, 'כל המדידה'),
          // PDF חד לשליחה (js/planpdf.js): השרטוט והעצים וקטוריים מעל תצלום אוויר, בגיליונות בקנה מידה קבוע
          root.PlanPdf && !g.image ? h('button', { class: 'btn primary', onclick: () => { box.remove(); pdfDialog(); } }, '📄 הפקת PDF (לשליחה ולהדפסה)') : null,
          h('div', { class: 'muted small' }, `${surveyor.length} עצים של המודד, ${myTrees().length} מסומנים`),
          h('details', {}, h('summary', { class: 'muted small' }, 'בדיקת ציור'), h('pre', { style: 'white-space:pre-wrap;direction:ltr;text-align:left;font-size:12px;margin:4px 0' }, drawInfo()),
            s.plan.odGeoId ? h('button', { class: 'btn', onclick: async () => {
              // המדידה השמורה בטאבלט נמחקת ויורדת שוב מגוגל דרייב (גם הטקסטים המוכנים לכרטיס הגרפי)
              if (!confirm('לטעון את המדידה מחדש מגוגל דרייב? צריך קליטה.')) return;
              await DB.deletePhoto('plan:' + s.plan.id).catch(() => {}); await DB.deletePhoto('planprep:' + s.plan.id).catch(() => {});
              box.remove(); close({ viewPlan: s.plan.id });
            } }, 'טען את המדידה מחדש מהדרייב') : null),
          h('button', { class: 'btn primary', onclick: () => box.remove() }, 'סגור')));
      document.body.append(box);
    }
    // מלבן במסך (קואורדינטות של הדף) -> המלבן שמכיל אותו בקואורדינטות השרטוט (גם כשהמפה מסובבת)
    function planBox(l, t, r, b) {
      const cs = [[l, t], [r, t], [l, b], [r, b]].map(([X, Y]) => fromMap(map.containerPointToLatLng(toCont(X, Y))));
      return [Math.min(...cs.map(q => q[0])), Math.min(...cs.map(q => q[1])), Math.max(...cs.map(q => q[0])), Math.max(...cs.map(q => q[1]))];
    }
    // rect: אזור שסומן במלבן (pickPdfRect). בלעדיו: מה שרואים עכשיו במסך
    function pdfDialog(rect) {
      const r = stage.getBoundingClientRect();
      root.PlanPdf.dialog({ s, g, h, toast, itm, upm: root.Plan.upm(s.plan), center: fromMap(map.getCenter()),
        view: rect || planBox(r.left, r.top, r.right, r.bottom), rectSet: !!rect, pickRect: pickPdfRect,
        title: ctx.fileBase ? ctx.fileBase() : (s.plan.name || ''), hidIdx, mono, effSt, surveyor, layer: aerial ? pref0 : null });
    }
    // ori (1.250): מלבן שגוררים על המפה, ורק מה שבתוכו נכנס ל-PDF. אפשר לגרור שוב כדי לתקן
    function pickPdfRect() {
      let p0 = null, last = null;
      const rc = h('div', { style: 'position:absolute;border:2.5px dashed #ff1744;background:rgba(255,23,68,.10);display:none;pointer-events:none;box-sizing:border-box' });
      const ok = h('button', { class: 'btn primary', disabled: true, onclick: () => {
        const box = planBox(last.l, last.t, last.r, last.b);
        done(); pdfDialog(box);
      } }, 'המשך ל-PDF');
      const bar = h('div', { style: 'position:absolute;top:10px;left:50%;transform:translateX(-50%);display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:center;background:rgba(17,17,17,.88);color:#fff;padding:8px 12px;border-radius:12px;font-size:15px;max-width:94%' },
        h('span', {}, 'גרור מלבן סביב האזור שייכנס ל-PDF'), ok, h('button', { class: 'btn', style: 'color:#111;background:#fff', onclick: () => done() }, 'ביטול'));
      bar.addEventListener('pointerdown', e => e.stopPropagation());
      const ov = h('div', { class: 'plan-rect-ov', style: 'position:absolute;inset:0;z-index:1000;touch-action:none;cursor:crosshair' }, rc, bar);
      const sr = () => stage.getBoundingClientRect();
      const show = (a, b) => {
        const l = Math.min(a.x, b.x), t = Math.min(a.y, b.y), r = Math.max(a.x, b.x), bt = Math.max(a.y, b.y), S = sr();
        Object.assign(rc.style, { display: 'block', left: (l - S.left) + 'px', top: (t - S.top) + 'px', width: (r - l) + 'px', height: (bt - t) + 'px' });
        return { l, t, r, b: bt };
      };
      ov.addEventListener('pointerdown', e => { p0 = { x: e.clientX, y: e.clientY }; ov.setPointerCapture(e.pointerId); show(p0, p0); });
      ov.addEventListener('pointermove', e => { if (p0) show(p0, { x: e.clientX, y: e.clientY }); });
      ov.addEventListener('pointerup', e => {
        if (!p0) return;
        const q = show(p0, { x: e.clientX, y: e.clientY }); p0 = null;
        // מלבן קטן מדי (נגיעה בטעות): לא נחשב
        if (q.r - q.l < 20 || q.b - q.t < 20) { rc.style.display = 'none'; return; }
        last = q; ok.disabled = false;
      });
      function done() { ov.remove(); }
      stage.append(ov);
    }
    // ---------- שרטוט על דף: קנה מידה וכיול ----------
    // מיקום GPS במפה: רשת ישראל, ובשרטוט מכויל דרך הכיול ההפוך
    function gpsLL() {
      if (itm) return L.latLng(gpsPos.lat, gpsPos.lon);
      const w = root.Plan.fromLL(gpsPos.lat, gpsPos.lon), q = root.Plan.fromWorld(s.plan, w[0], w[1]);
      return toMap(q[0], q[1]);
    }
    function paperBox(getBox) {
      const close = () => getBox().remove();
      const p = s.plan;
      const sc = h('input', { class: 'in', inputmode: 'numeric', value: p.scale || 250, style: 'max-width:110px;text-align:center',
        onchange: e => { const v = parseFloat(String(e.target.value).replace(/^1\s*:\s*/, '')); if (v > 0) { p.scale = v; refreshLL(); changed(); } } });
      return h('div', { class: 'stack', style: 'border-top:1px solid var(--line, #ddd);padding-top:10px' },
        h('b', {}, 'שרטוט בלי קואורדינטות'),
        h('label', { class: 'row', style: 'gap:8px;align-items:center' }, 'קנה מידה 1:', sc),
        h('div', { class: 'muted small' }, p.cal ? '✓ מכויל: העצים יוצאים באקסל בקואורדינטות של המדידה.' : 'בלי כיול העצים יוצאים באקסל במטרים לפי קנה המידה, וב-BricsCAD מזיזים אותם לפי נקודת בסיס.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => { close(); startCal(); } }, p.cal ? 'כיול מחדש' : 'כיול בשתי נקודות'),
          p.cal ? h('button', { class: 'btn', onclick: () => { p.cal = null; refreshLL(); changed(); gpsBtn.hidden = !canGps(); close(); flash('הכיול בוטל'); } }, 'בטל כיול') : null));
    }
    let calStep = 0, calA = null, calGeo = false;
    function startCal(geo) {
      calStep = 1; calA = null; calGeo = !!geo; geoSel = []; selId = null; moving = false; drawing = null;
      sheet.classList.add('hidden');
      hint.classList.remove('hidden'); hint.textContent = geo ? 'מיקום לפי נ"צ: גע בנקודה הראשונה של המודד (הנקודה הקרובה נבחרת לבד)' : 'כיול: גע בנקודה ראשונה שהקואורדינטות שלה ידועות (צלב רשת, נקודת מדידה)';
    }
    // ---------- מיקום המדידה לפי שתי נקודות עם נ"צ (1.274, ori) ----------
    // מדידה שהוגדלה, הוקטנה, הוזזה או סובבה (או בלי רשת ישראל בכלל): שתי נקודות של המודד + הנ"צ שלהן (מהטבלה בשרטוט, או מוקלד)
    // -> הזזה, סיבוב וקנה מידה. השרטוט עובר לרשת ישראל (Plan.geoSync ב-planGeom), והעצים שכבר סומנו עליו זזים איתו
    function geoBox(getBox) {
      const close = () => getBox().remove(), p = s.plan;
      const k = p.geo ? Math.hypot(p.geo[0], p.geo[1]) : 0, deg = p.geo ? Math.atan2(p.geo[1], p.geo[0]) * 180 / Math.PI : 0;
      return h('div', { class: 'stack', style: 'border-top:1px solid var(--line, #ddd);padding-top:10px' },
        h('b', {}, 'מיקום המדידה לפי נ"צ'),
        h('div', { class: 'muted small' }, p.geo
          ? `✓ המדידה הועברה לרשת ישראל לפי 2 נקודות (קנה מידה ×${+k.toPrecision(6)}, סיבוב ${deg.toFixed(3)}°).`
          : itm ? 'המדידה כבר ברשת ישראל. אם היא זזה, הוגדלה או הוקטנה: בוחרים שתי נקודות של המודד ומקלידים את הנ"צ שלהן.'
            : 'המדידה לא ברשת ישראל (או שעשו לה סקייל). בוחרים שתי נקודות של המודד ומקלידים את הנ"צ שלהן, והיא עוברת למקום האמיתי בקנה מידה נכון.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => { close(); startCal(true); } }, p.geo ? 'מיקום מחדש לפי 2 נקודות' : '📍 מיקום לפי 2 נקודות עם נ"צ'),
          p.geo ? h('button', { class: 'btn', onclick: () => { if (!confirm('להחזיר את המדידה לקואורדינטות המקוריות של הקובץ?')) return; close(); geoApply(root.Plan.geoInv(p.geo)); } }, 'בטל מיקום') : null));
    }
    // הנקודה של המודד הקרובה לנגיעה (עד 30 פיקסלים), אחרת הנקודה עצמה
    function geoSnap(pt, xy) {
      geoPts = geoPts || root.Plan.geoPoints(g);
      let best = null, bd = 30;
      for (const q of geoPts) {
        const c = map.latLngToContainerPoint(toMap(q.x, q.y)), d = Math.hypot(c.x - pt.x, c.y - pt.y);
        if (d < bd) { bd = d; best = q; }
      }
      return best ? { x: best.x, y: best.y, name: best.name } : { x: xy[0], y: xy[1], name: '' };
    }
    // חלון הקלדת הנ"צ: מזרח וצפון (רשת ישראל, בכל סדר) או נ"צ של גוגל. ממולא מראש מהטבלה שבשרטוט, אם יש בה שם הנקודה
    function askGeo(n, q) {
      const pre = q.name ? root.Plan.tableXY(g, q.name) : null;
      return new Promise(done => {
        const inp = h('input', { class: 'in', dir: 'ltr', inputmode: 'decimal', placeholder: '219506.422, 627253.905', value: pre ? pre[0] + ', ' + pre[1] : '', style: 'font-size:18px' });
        const err = h('div', { class: 'small', style: 'color:#c62828;min-height:1em' });
        const fin = v => { box.remove(); done(v); };
        const ok = () => {
          const t = inp.value.trim();
          // אפשר גם להקליד שם של נקודה מהטבלה (1845A)
          const byName = /^[\w.-]+$/.test(t) && !/^[\d.]+$/.test(t) ? root.Plan.tableXY(g, t) : null;
          const c = byName ? { X: byName[0], Y: byName[1] } : root.Plan.parseCoord(t);
          if (!c) { err.textContent = 'צריך מזרח וצפון ברשת ישראל (למשל 219506.42, 627253.90) או נ"צ של גוגל'; return; }
          fin([c.X, c.Y]);
        };
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
        const box = h('div', { class: 'modal' },
          h('div', { class: 'card stack', style: 'max-width:400px;width:92%' },
            h('h2', { style: 'margin:0;font-size:19px' }, `נקודה ${n}${q.name ? ': ' + q.name : ''}`),
            h('div', { class: 'muted small' }, pre ? 'הנ"צ נלקח מהטבלה שבשרטוט. אפשר לתקן.' : 'הנ"צ של הנקודה: מזרח, צפון (רשת ישראל), או נ"צ של גוגל'),
            inp, err,
            h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: ok }, 'אישור'), h('button', { class: 'btn', onclick: () => fin(null) }, 'ביטול'))));
        document.body.append(box);
        setTimeout(() => inp.focus(), 50);
      });
    }
    async function geoTap(pt, xy) {
      const q = geoSnap(pt, xy);
      geoSel = geoSel.slice(0, calStep - 1).concat([{ x: q.x, y: q.y, label: q.name || String(calStep) }]); redraw();
      const W = await askGeo(calStep, q);
      if (!W) { calStep = 0; calGeo = false; geoSel = []; redraw(); renderSheet(); return; }
      if (calStep === 1) { calA = [[q.x, q.y], W]; calStep = 2; hint.textContent = 'מיקום לפי נ"צ: עכשיו גע בנקודה שנייה של המודד, רחוקה מהראשונה'; return; }
      const c = root.Plan.calibrate(calA[0], calA[1], [q.x, q.y], W);
      calStep = 0; calGeo = false;
      const fail = m => { alert(m); geoSel = []; redraw(); renderSheet(); };
      if (!c) return fail('הנקודות זהות. נסה שוב עם שתי נקודות רחוקות זו מזו');
      const dPlan = Math.hypot(q.x - calA[0][0], q.y - calA[0][1]), dReal = Math.hypot(W[0] - calA[1][0], W[1] - calA[1][1]);
      const o = root.Plan.geoAp(c, g.ox, g.oy);
      if (!(o[0] > 100000 && o[0] < 300000 && o[1] > 350000 && o[1] < 820000)) return fail('לפי הנ"צ שהוקלדו המדידה יוצאת מחוץ לישראל. בדוק את המספרים (מזרח, צפון)');
      const k = Math.hypot(c[0], c[1]), deg = Math.atan2(c[1], c[0]) * 180 / Math.PI;
      if (!confirm(`מרחק בין הנקודות: בשרטוט ${+dPlan.toFixed(3)}, במציאות ${dReal.toFixed(3)} מ'.\nקנה מידה ×${+k.toPrecision(6)}, סיבוב ${deg.toFixed(3)}°.\n\nלהעביר את המדידה למיקום הזה?`)) { geoSel = []; redraw(); renderSheet(); return; }
      geoApply(c);
    }
    // מחיל העתקה c (מהקואורדינטות של השרטוט עכשיו לרשת ישראל) על המדידה ועל מה שסומן עליה, ופותח את המסך מחדש
    function geoApply(c) {
      const p = s.plan, Pl = root.Plan;
      // מה שסומן על המדידה הזו: בתוך אזור השרטוט הנוכחי (עם שוליים)
      const v = g.view || [-1e9, -1e9, 1e9, 1e9], m = Math.max(v[2] - v[0], v[3] - v[1], 50);
      const inPlan = (x, y) => x >= v[0] + g.ox - m && x <= v[2] + g.ox + m && y >= v[1] + g.oy - m && y <= v[3] + g.oy + m;
      const T = (x, y) => { const w = Pl.geoAp(c, x, y); return [Math.round(w[0] * 1000) / 1000, Math.round(w[1] * 1000) / 1000]; };
      let n = 0;
      for (const t of s.trees) if (t.px != null && inPlan(t.px, t.py)) {
        n++; const w = T(t.px, t.py); t.px = w[0]; t.py = w[1];
        if (root.proj4 && (t.lat == null || t.gpsSrc === 'plan') && w[0] > 100000 && w[0] < 300000 && w[1] > 350000 && w[1] < 820000) { const ll = Pl.toLL(w[0], w[1]); t.lat = ll[0]; t.lon = ll[1]; t.gpsSrc = 'plan'; }
      }
      for (const poly of s.planPolys || []) if (poly.pts && poly.pts.length && inPlan(poly.pts[0][0], poly.pts[0][1])) poly.pts = poly.pts.map(q => T(q[0], q[1]));
      if (s.planBound && s.planBound.pts && s.planBound.pts.length && inPlan(s.planBound.pts[0][0], s.planBound.pts[0][1])) s.planBound.pts = s.planBound.pts.map(q => T(q[0], q[1]));
      const all = Pl.geoMul(p.geo || [1, 0, 0, 1, 0, 0], c);
      p.geo = Math.abs(all[0] - 1) < 1e-12 && Math.abs(all[1]) < 1e-12 && Math.abs(all[4]) < 1e-6 && Math.abs(all[5]) < 1e-6 ? null : all;
      if (!p.geo) delete p.geo;
      p.odGeoId = null; // השרטוט החדש עולה לגוגל דרייב
      undo.length = 0; geoSel = [];
      DB.delKV(viewKey).catch(() => {});
      ctx.save();
      toast(p.geo ? `המדידה הועברה לרשת ישראל${n ? `, ${n} עצים שסומנו זזו איתה` : ''}` : 'המדידה חזרה לקואורדינטות המקוריות', 3500);
      close({ viewPlan: p.id });
    }
    function askXY(n) {
      const v = prompt(`הקואורדינטות של נקודה ${n} (X,Y)`, '');
      if (v == null) return null;
      const m = String(v).match(/-?\d+(?:\.\d+)?/g);
      if (!m || m.length < 2) { alert('צריך שני מספרים: X ואז Y, למשל 220150.5, 632900.2'); return askXY(n); }
      return [+m[0], +m[1]];
    }
    function calTap(xy) {
      const W = askXY(calStep);
      if (!W) { calStep = 0; renderSheet(); return; }
      if (calStep === 1) { calA = [xy, W]; calStep = 2; hint.textContent = 'כיול: עכשיו גע בנקודה שנייה, רחוקה מהראשונה'; return; }
      const c = root.Plan.calibrate(calA[0], calA[1], xy, W);
      calStep = 0;
      if (!c) { alert('הנקודות זהות. נסה שוב עם שתי נקודות רחוקות זו מזו'); renderSheet(); return; }
      const old = s.plan.cal;
      s.plan.cal = c;
      undo.push({ what: 'כיול', run: () => { s.plan.cal = old; refreshLL(); gpsBtn.hidden = !canGps(); } });
      refreshLL(); gpsBtn.hidden = !canGps(); changed(); renderSheet();
      flash(`מכויל · קנה מידה 1:${Math.round(1000 / root.Plan.upm(s.plan))}`);
    }
    // אחרי שינוי קנה מידה או כיול: נ"צ של העצים שמיקומם מהשרטוט
    function refreshLL() { for (const t of myTrees()) if (t.lat == null || t.gpsSrc === 'plan') { delete t.lat; delete t.lon; setXY(t, t.px, t.py); } }

    // ---------- המיקום שלי (GPS), כמו בגוגל מפות ----------
    // לחיצה ראשונה: מדליק ועוקב (המפה זזה איתך). גרירה של המפה מפסיקה לעקוב; לחיצה חוזרת ממרכזת שוב. לחיצה בזמן מעקב מכבה
    let follow = false, compass = null, onOrient = null, rafH = 0;
    function llOfGps(lat, lon) {
      if (itm) return L.latLng(lat, lon);
      const w = root.Plan.fromLL(lat, lon), q = root.Plan.fromWorld(s.plan, w[0], w[1]);
      return toMap(q[0], q[1]);
    }
    // הזווית של הצפון במסך (ברדיאנים, 0 = ימינה). במפה רגילה הצפון למעלה; בשרטוט מכויל הוא יכול להיות מסובב
    function northAngle() {
      const a = map.latLngToContainerPoint(llOfGps(gpsPos.lat, gpsPos.lon)), b = map.latLngToContainerPoint(llOfGps(gpsPos.lat + 0.0002, gpsPos.lon));
      return Math.atan2(b.y - a.y, b.x - a.x) + rot;   // + סיבוב המפה: האלומה מצוירת במסגרת המסך
    }
    // כיוון במעלות מהצפון: מהמצפן, ואם אין מצפן אז כיוון התנועה בהליכה
    function heading() {
      if (compass != null) return compass;
      if (gpsPos && gpsPos.hd != null && gpsPos.spd > 0.6) return gpsPos.hd;
      return null;
    }
    function setFollow(v) { follow = v; gpsBtn.classList.toggle('follow', v); }
    map.on('dragstart', () => { if (follow) setFollow(false); });
    function startCompass() {
      onOrient = e => {
        let hd = null;
        if (e.webkitCompassHeading != null) hd = e.webkitCompassHeading;           // אייפון
        else if (e.absolute && e.alpha != null) hd = 360 - e.alpha;                // אנדרואיד
        if (hd == null) return;
        const so = (screen.orientation && screen.orientation.angle) || root.orientation || 0;
        hd = (hd + so + 360) % 360;
        if (compass != null && Math.abs(((hd - compass + 540) % 360) - 180) < 2) return;
        compass = hd;
        if (!rafH) rafH = requestAnimationFrame(() => { rafH = 0; redraw(); });
      };
      const add = () => {
        if ('ondeviceorientationabsolute' in root) root.addEventListener('deviceorientationabsolute', onOrient);
        else root.addEventListener('deviceorientation', onOrient);
      };
      const D = root.DeviceOrientationEvent;
      // אייפון (וחלק מהדפדפנים) מבקשים אישור למצפן. גם בלי אישור מאזינים: אם אין אירועים, פשוט אין חץ
      if (D && typeof D.requestPermission === 'function') D.requestPermission().catch(() => null).then(() => { if (onOrient) add(); });
      else add();
    }
    function stopGps() {
      if (gpsWatch != null) { gpsWatch(); root.Geo.release(gpsKey); }
      gpsWatch = null; gpsPos = null; compass = null; setFollow(false);
      if (onOrient) { root.removeEventListener('deviceorientationabsolute', onOrient); root.removeEventListener('deviceorientation', onOrient); onOrient = null; }
      gpsBtn.classList.remove('on');
    }
    function toggleGps() {
      if (gpsWatch != null) {
        // דלוק אבל לא עוקב (גררו את המפה): חוזרים למיקום
        if (!follow && gpsPos) { setFollow(true); map.panTo(gpsLL()); return; }
        stopGps(); redraw(); if (mode === 'xy') renderXySheet(); return;
      }
      if (!navigator.geolocation || !root.Geo) { toast('אין GPS בדפדפן הזה'); return; }
      gpsBtn.classList.add('on'); setFollow(true);
      startCompass();
      let first = true;
      // GPS משותף (js/geo.js): כשהסקר פתוח הוא כבר חם, אז הנקודה מופיעה מיד
      const onFix = (f, err) => {
        if (!f) {
          // הפסקה רגעית בקליטה כשכבר יש מיקום: ממשיכים בשקט עם המיקום האחרון
          if (err && err.code === 1) { toast('צריך לאשר גישה למיקום בדפדפן', 3000); stopGps(); redraw(); }
          else if (err && !gpsPos) toast('אין מיקום כרגע', 3000);
          return;
        }
        gpsPos = { lat: f.lat, lon: f.lon, acc: f.acc, hd: f.hd, spd: f.spd };
        const ll = gpsLL();
        if (first) {
          first = false;
          // מחוץ לשטח המדידה: לא קופצים לשם, רק אומרים כמה רחוק
          if (!fit.pad(0.5).contains(ll)) {
            setFollow(false);
            toast(itm ? `המיקום שלך מחוץ למדידה, כ-${Math.round(map.distance(ll, fit.getCenter()))} מ' ממנה` : 'המיקום שלך מחוץ לשרטוט', 4000);
          }
        }
        if (follow) map.panTo(ll, { animate: true, duration: 0.5 });
        if (mode === 'xy') renderXySheet();
        redraw();
      };
      gpsWatch = root.Geo.on(onFix); root.Geo.hold(gpsKey);
      const f0 = root.Geo.last(10000);
      if (f0) onFix(f0);
    }

    function legendHtml() {
      const used = new Set(myTrees().map(t => effSt(t) ? root.Plan.statusOf(effSt(t)).key : ''));
      const items = root.Plan.STATUSES.filter(x => used.has(x.key)).map(x => [x.color, x.key]);
      if (used.has('')) items.push([MY, 'עץ מסומן']);
      items.push(['#fff', 'עץ של המודד']);
      if (missOn && missing().length) items.push(['#ff1744', 'עץ מודד שלא סומן']);
      if (myTrees().some(t => !t.pref)) items.push(['sq', 'עץ שהוספתי (בריבוע)']);
      legend.replaceChildren(...items.map(([c, t]) => h('span', {}, c === 'sq' ? h('i', { class: 'sq' }) : h('i', { style: `background:${c}` }), t)));
    }
    // עצי המודד שבתחום הבדיקה: בתוך הקו הכחול או עד 4 מ' ממנו (בלי קו כחול: כולם)
    const BOUND_BUF = 4;
    function inRange(t) {
      const b = s.planBound;
      if (!b || !b.pts || b.pts.length < 3) return true;
      if (root.Plan.inside([t.x, t.y], b.pts)) return true;
      const lim = (b.buf != null ? b.buf : BOUND_BUF) * root.Plan.upm(s.plan);
      return polyDist(t.x, t.y, b.pts) <= lim;
    }
    function segDist(px, py, ax, ay, bx, by) {
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
      const u = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
      return Math.hypot(px - ax - u * dx, py - ay - u * dy);
    }
    function polyDist(x, y, pts) {
      let d = Infinity;
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; d = Math.min(d, segDist(x, y, a[0], a[1], b[0], b[1])); }
      return d;
    }
    function missing() { const used = linked(); return surveyor.filter(t => !used.has(t.h) && inRange(t)); }
    // העצים שסומנו במדידה (בלי רשומות התחומים P1, P2...) והאחרון שבהם לפי זמן הסימון
    const markedTrees = () => myTrees().filter(t => !t.polyId);
    function lastMarked() {
      let best = null, bi = -1;
      s.trees.forEach((t, i) => { if (t.px == null || t.polyId) return; if (!best || (t.created || 0) > (best.created || 0) || ((t.created || 0) === (best.created || 0) && i > bi)) { best = t; bi = i; } });
      return best;
    }
    function updateMiss() {
      const nMarked = markedTrees().length, last = lastMarked();
      const cnt = missChip.querySelector('.pm-count');
      cnt.hidden = !nMarked;
      cnt.textContent = nMarked ? `סומנו ${nMarked} · אחרון ${last && last.num ? last.num : '-'}` : '';
      const noTrees = !surveyor.length && LAYERS.length > 0;
      missChip.querySelector('.pm-layer').hidden = !noTrees;
      missChip.hidden = !surveyor.length && !nMarked && !noTrees;
      missChip.querySelector('.pm-main').hidden = !surveyor.length;
      if (!surveyor.length) { missChip.querySelector('.pm-next').hidden = missChip.querySelector('.pm-bound').hidden = missChip.querySelector('.pm-hide').hidden = true; return; }
      const tot = surveyor.filter(inRange).length, n = missing().length, hasB = !!s.planBound;
      missChip.classList.toggle('on', missOn); missChip.classList.toggle('done', !n);
      const where = hasB ? ' בתחום' : '';
      missTxt.textContent = n ? `${n} עצי מודד${where} לא סומנו (${tot - n}/${tot})` : `כל ${tot} עצי המודד${where} סומנו ✓`;
      missChip.querySelector('.pm-next').hidden = !n;
      missChip.querySelector('.pm-bound').hidden = hasB;
      missChip.querySelector('.pm-hide').hidden = !missOn;
    }
    // קפיצה לעץ הקרוב שעוד לא סומן: קרוב למיקום ה-GPS אם יש, אחרת למרכז המסך
    function nextMissing() {
      let list = missing();
      if (!list.length) return;
      if (jumpH && list.some(t => t.h === jumpH)) skipped.add(jumpH);
      let pool = list.filter(t => !skipped.has(t.h));
      if (!pool.length) { skipped.clear(); pool = list; }
      let ref = fromMap(map.getCenter());
      if (gpsPos && itm) ref = root.Plan.fromLL(gpsPos.lat, gpsPos.lon);
      const t = pool.reduce((a, b) => Math.hypot(b.x - ref[0], b.y - ref[1]) < Math.hypot(a.x - ref[0], a.y - ref[1]) ? b : a);
      jumpH = t.h;
      if (!missOn) { missOn = true; DB.setKV('planMiss', true); }
      if (follow) setFollow(false);
      map.setView(toMap(t.x, t.y), Math.max(map.getZoom(), itm ? 21 : 4));
      flash(t.name ? `עץ המודד ${t.name}` : 'עץ מודד שלא סומן');
      updateBar(); redraw();
    }
    function updateBar() {
      updateMiss();
      markBtn.classList.toggle('on', mode === 'mark'); areaBtn.classList.toggle('on', mode === 'area'); xyBtn.classList.toggle('on', mode === 'xy'); distBtn.classList.toggle('on', mode === 'dist'); panBtn.classList.toggle('on', mode === 'pan');
      undoBtn.disabled = !undo.length;
      legendHtml();
    }
    let flashT = null;
    function flash(msg, ms) {
      const el = h('div', { class: 'plan-flash' }, msg);
      $$('.plan-flash').forEach(x => x.remove());
      ov.append(el); clearTimeout(flashT); flashT = setTimeout(() => el.remove(), ms || 1400);
    }
    function changed() { ctx.save(); redraw(); updateBar(); }

    renderSheet();
    setTimeout(() => { map.invalidateSize(); redraw(); }, 50);
    if (placeFor && placeFor.px == null) flash(placeFor.polyId ? `עץ ${placeFor.num || ''} שייך לתחום במדידה`
      : String(placeFor.num || '').trim() ? `גע במקום של עץ ${placeFor.num} כדי לסמן אותו` : 'לעץ אין מספר. תן לו מספר בכרטיס כדי לסמן אותו', 3500);

    if (ctx.pickLayers) setTimeout(pickTreeLayers, 100);

    let done;
    function close(openId) {
      stopGps();
      // "פרטי העץ" בזמן הקלדה: אם הסימון התמזג לעץ קיים, פותחים את העץ הזה
      const tid = typing && typing.id;
      endTyping();
      if (openId && openId === tid && selId && selId !== tid) openId = selId;
      document.removeEventListener('keydown', onKey, true);
      { const c0 = map.getCenter(), z0 = map.getZoom(); if (Number.isFinite(c0.lat) && Number.isFinite(c0.lng) && Number.isFinite(z0)) DB.setKV(viewKey, { c: c0, z: z0, r: rot }); }
      root.removeEventListener('resize', onResize);
      cancelAnimationFrame(glRaf); glStop();
      clearTimeout(sharpT); sharpSeq++; dropSharp(); if (ovrL) URL.revokeObjectURL(ovrL._url); if (R && R.close) try { R.close(); } catch (_) {}
      map.remove(); ov.remove();
      $$('.plan-flash').forEach(x => x.remove());
      done(openId || null);
    }
    return new Promise(r => { done = r; });
  }

  // אינדקס רשת לנקודות (t.x, t.y): query מחזיר את הנקודות שבמלבן (ועוד קצת מהתאים שבשוליים)
  function gridIndex(pts) {
    if (pts.length < 200) return { query: () => pts };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const t of pts) { if (t.x < x0) x0 = t.x; if (t.x > x1) x1 = t.x; if (t.y < y0) y0 = t.y; if (t.y > y1) y1 = t.y; }
    const n = Math.ceil(Math.sqrt(pts.length / 4)), cw = Math.max((x1 - x0) / n, (y1 - y0) / n, 1e-6);
    const cells = new Map(), key = (i, j) => i * 100003 + j;
    for (const t of pts) { const k = key(Math.floor((t.x - x0) / cw), Math.floor((t.y - y0) / cw)); let L = cells.get(k); if (!L) cells.set(k, L = []); L.push(t); }
    return {
      query(a, b, c, d) {
        if (!(c >= a && d >= b)) return pts;
        const i0 = Math.max(0, Math.floor((a - x0) / cw)), i1 = Math.min(n + 1, Math.floor((c - x0) / cw)), j0 = Math.max(0, Math.floor((b - y0) / cw)), j1 = Math.min(n + 1, Math.floor((d - y0) / cw));
        if ((i1 - i0 + 1) * (j1 - j0 + 1) > cells.size) return pts;
        const out = [];
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const L = cells.get(key(i, j)); if (L) for (const t of L) out.push(t); }
        return out;
      },
    };
  }

  // הכנה לציור: קבוצות קווים לפי סגנון, ומלבן חוסם לכל קו
  function prepCad(g) {
    const n = (g.paths || []).length, bb = new Float32Array(n * 4), groups = new Map();
    for (let i = 0; i < n; i++) {
      const p = g.paths[i];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let k = 0; k < p.length; k += 2) { const x = p[k], y = p[k + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      bb[i * 4] = x0; bb[i * 4 + 1] = y0; bb[i * 4 + 2] = x1; bb[i * 4 + 3] = y1;
      const si = g.ps ? g.ps[i] : 0;
      let L = groups.get(si); if (!L) groups.set(si, L = []);
      L.push(i);
    }
    return { n: n + ((g.texts || []).length) + ((g.fills || []).length), bb, groups };
  }

  root.PlanView = { open };
})(self);
