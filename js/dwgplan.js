// מדידה (DWG/DXF) לסקר לבנייה: קריאת הקובץ בדפדפן, עצי המודד, המרה לרשת ישראל, ומיקום המספרים לגיליון "מדידה" באקסל.
// הגאומטריה נקראת פעם אחת (vendor/libredwg, WebAssembly) ונשמרת כקובץ JSON קטן, כך שבשטח לא צריך את הקורא עצמו.
(function (root) {
  'use strict';

  // רשת ישראל החדשה (ITM)
  const ITM = '+proj=tmerc +lat_0=31.7343936111111 +lon_0=35.2045169444444 +k=1.0000067 +x_0=219529.584 +y_0=626907.39 +ellps=GRS80 +towgs84=-24.0024,-17.1032,-17.8444,-0.33077,-1.85269,1.66969,5.4248 +units=m +no_defs';

  // ייעוד (עמודה BC "סטטוס מוצע") וצבעו, כמו בעיצוב המותנה בתבנית "סקר עצים להיתר בניה"
  const STATUSES = [
    { key: 'לא נדרש ברישיון', color: '#0070C0', aci: 5, layer: 'TREES_LO_NIDRASH' },
    { key: 'העתקה', color: '#FFC000', aci: 30, layer: 'TREES_HAATAKA' },
    { key: 'שימור', color: '#FF0000', aci: 1, layer: 'TREES_SHIMUR' },
    { key: 'כריתה', color: '#FFFF00', aci: 2, layer: 'TREES_KRITA' },
  ];
  const NO_STATUS = { key: '', color: '#2e7d32', aci: 3, layer: 'TREES_NO_STATUS' };
  // הטקסט בתא יכול להכיל יותר ממילה (למשל "כריתה - עץ מת"): כמו באקסל, הכלל הראשון שמתאים קובע
  function statusOf(text) {
    const s = String(text || '');
    return STATUSES.find(x => s.includes(x.key)) || NO_STATUS;
  }

  // בלוק של עץ אצל המודד: קוד מפ"י 1502 (M1502), או שם עם "tree"/"עץ"
  // בלוקים של עץ אצל המודד: נקודת עץ (M1502) ועץ עם צמרת (M2801), או שם עם "tree"/"עץ"
  const BOUND_LAYER_RE = /^(m?1602|.*גבול.*|.*קו.?כחול.*|.*kav.?kachol.*|.*blue.?line.*|.*bound.*|.*plot.*)$/i;
  // עץ בקודי המדידה: 2801 (סמל עץ עם צמרת), או ATS1 (= "עץ" בתעתיק, צמרת בצורת ענן, הרב קוק 82 קרית מוצקין). 1502 הוא נקודת גובה, לא עץ
  // symb-60: עץ אצל מודד שעובד עם סמלי symb-NN (Drawing1.dwg, ori 1.274: מספר העץ בתכונה של הבלוק)
  // TRP067x: עצים בקודים של TR (0670 עץ, 0671 דקל, 0673 זית, 0675 עץ פרי, 0678 ברוש). אותו בלוק יושב בכמה שכבות (אשר 14 חיפה, 1.290)
  const TREE_BLOCK_RE = /^(m?2801(_[a-z])?|trp067\d|ats\d*|etz\d*|symb-60|.*tree.*|.*עץ.*)$/i;
  const NOT_TREE_RE = /^m?15\d\d$/i;
  // שכבה של עצים אצל המודד (כמו 2TREE_PT או M2801): כל בלוק, נקודה או עיגול בשכבה ששמה מכיל tree, עץ או 2801 הוא עץ קיים
  const TREE_LAYER_RE = /tree|עץ|^m?2801$/i;
  // מה שהמודד כתב בתכונה של הבלוק (MARK / DESC / NAME), כשזה בדיוק שם של עץ: הבלוק הוא עץ בכל שכבה (1.290). "גדר עץ" הוא לא
  const TREE_WORDS = new Set(['עץ', 'עץ פרי', 'עץ צעיר', 'דקל', 'ברוש', 'זית', 'עץ זית', 'אורן', 'אלון', 'פיקוס', 'אקליפטוס', 'שקמה', 'חרוב', 'איקליפטוס', 'צפצפה', 'סיסם', 'סיגלון', 'מכנף', 'פלפלון', 'אלה']);
  const LABEL_TAGS = ['NAME', 'NUM', 'NO', 'NUMBER', 'ID', 'MARK', 'PNT', 'POINT'];

  // ---------- קריאת הקובץ ----------
  let libP = null;
  function loadLib() {
    if (libP) return libP;
    // בתוך Worker (planworker.js) הכתובת של האפליקציה ב-PLAN_BASE
    const base = new URL('vendor/libredwg/', root.PLAN_BASE || root.location.href).href;
    libP = import(base + 'dist/libredwg-web.js').then(m => m.LibreDwg.create(base + 'wasm/'))
      .catch(e => { libP = null; throw new Error('לא הצלחתי לטעון את קורא ה-DWG (צריך קליטה בפעם הראשונה): ' + e.message); });
    return libP;
  }

  // קובץ מדידה -> { geom, image? }. DWG דרך libredwg, DWF/DWFx ב-js/plandwf.js, ושאר הפורמטים ב-js/planformats.js.
  // page: איזה דף לקרוא מקובץ עם כמה דפים (PDF, DWF, DWFx), 0 = הראשון
  const FORMATS = /\.(dwg|dxf|pdf|dwfx?|jpe?g|png|webp)$/i;
  async function parseFile(file, page) {
    const name = file.name || 'מדידה', ext = (/\.([a-z0-9]+)$/i.exec(name) || [])[1] || '';
    const F = root.PlanFormats;
    let out;
    if (/^dwg$/i.test(ext)) {
      const lib = await loadLib();
      const data = lib.dwg_read_data(new Uint8Array(await file.arrayBuffer()), 0);
      if (!data) throw new Error('הקובץ לא נקרא. אולי הוא לא DWG תקין');
      let db;
      try { db = lib.convert(data); } finally { try { lib.dwg_free(data); } catch (_) {} }
      out = { geom: extract(db) };
    } else if (/^dxf$/i.test(ext)) out = { geom: extract(F.parseDxf(await file.arrayBuffer())) };
    else if (/^dwfx?$/i.test(ext)) {
      // DWF / DWFx: גיליון מודל חוזר לקואורדינטות של השרטוט (רשת ישראל). גיליון במ"מ = שרטוט על דף (קנה מידה / כיול)
      const r = await root.PlanDwf.parse(await file.arrayBuffer(), page);
      const g = extract(r.db);
      if (r.kind === 'paper' && g.crs !== 'itm') { g.crs = 'paper'; g.upm = 4; }
      g.clip = 1; // נחתך לחלונות התצוגה, בלי מסגרות של אריחי תמונה (1.259)
      g.tilesV = 1; if (r.tiles && r.tiles.length) g.tiles = r.tiles; // אריחי תמונה שבגיליון (1.261), מצוירים לפי הזום
      out = { geom: g };
    }
    else if (/^pdf$/i.test(ext)) out = await F.parsePdf(await file.arrayBuffer(), page);
    else if (/^(jpe?g|png|webp)$/i.test(ext) || /^image\//.test(file.type)) out = await F.parseImage(file);
    else throw new Error('סוג קובץ לא נתמך: ' + (ext || file.type));
    out.geom.name = name.replace(/\.[a-z0-9]+$/i, '');
    return out;
  }
  // שמות הדפים בקובץ עם כמה דפים (PDF, DWF, DWFx). קובץ אחר / דף אחד: []
  async function filePages(file) {
    const ext = (/\.([a-z0-9]+)$/i.exec(file.name || '') || [])[1] || '';
    try {
      if (/^dwfx?$/i.test(ext)) return await root.PlanDwf.pages(await file.arrayBuffer());
      if (/^pdf$/i.test(ext)) return await root.PlanFormats.pdfPages(await file.arrayBuffer());
    } catch (e) { console.warn('plan pages', e); }
    return [];
  }

  // אותו דבר ברקע (js/planworker.js), כדי שהמסך לא ייתקע: DWG, DXF, DWF ו-DWFx (השאר צריכים את הדף: קנבס, DOMParser).
  // אין Worker או שהוא נכשל: קוראים כרגיל בדף. ה-Worker נסגר אחרי דקה בלי עבודה (קורא ה-DWG תופס זיכרון)
  let wk = null, wkSeq = 0, wkIdle = null;
  const wkJobs = new Map();
  function worker() {
    if (wk) return wk;
    wk = new Worker('js/planworker.js');
    wk.onmessage = e => { const j = wkJobs.get(e.data.id); if (!j) return; wkJobs.delete(e.data.id); e.data.error ? j.no(Object.assign(new Error(e.data.error), { inWorker: true })) : j.ok({ geom: e.data.geom }); };
    wk.onerror = e => { const err = new Error((e && e.message) || 'worker'); for (const j of wkJobs.values()) j.no(err); wkJobs.clear(); try { wk.terminate(); } catch (_) {} wk = null; };
    return wk;
  }
  async function parseFileBg(file, page) {
    const name = file.name || 'מדידה';
    if (!root.Worker || !root.document || !/\.(dwg|dxf|dwfx?)$/i.test(name)) return parseFile(file, page); // DWFx ב-Worker (1.274.1): קובץ של 70MB תקע את המסך
    let out;
    try {
      const buf = await file.arrayBuffer(), id = ++wkSeq;
      clearTimeout(wkIdle);
      out = await new Promise((ok, no) => { wkJobs.set(id, { ok, no }); worker().postMessage({ id, name, type: file.type, buf, page }, [buf]); });
    } catch (e) {
      // הקובץ נקרא ב-Worker ונכשל (פגום, דף בלי קווים): אותה שגיאה, בלי לקרוא שוב בדף (1.274.1: DWFx ענק)
      if (e.inWorker) throw e;
      // Worker לא נטען או נפל: קוראים בדף
      console.warn('plan worker', e);
      return parseFile(file, page);
    } finally {
      wkIdle = setTimeout(() => { if (wk && !wkJobs.size) { wk.terminate(); wk = null; } }, 60000);
    }
    out.geom.name = name.replace(/\.[a-z0-9]+$/i, '');
    return out;
  }

  // ---------- קואורדינטות ----------
  // שרטוט על דף (PDF, DWFx, תמונה) נמדד במ"מ. בלי כיול: לפי קנה המידה (1:250 -> 1 מ"מ = 0.25 מ'), כך שב-BricsCAD
  // רק מזיזים לפי נקודת בסיס. עם כיול בשתי נקודות (plan.cal): ישר לקואורדינטות של המדידה
  const isPaper = p => !!p && p.crs === 'paper';
  function world(p, x, y) {
    if (!isPaper(p)) return [x, y];
    const c = p.cal;
    if (c) return [c[0] * x + c[2] * y + c[4], c[1] * x + c[3] * y + c[5]];
    const k = (p.scale || 250) / 1000;
    return [x * k, y * k];
  }
  function fromWorld(p, X, Y) {
    if (!isPaper(p)) return [X, Y];
    const c = p.cal;
    if (c) { const det = c[0] * c[3] - c[1] * c[2], dx = X - c[4], dy = Y - c[5]; return [(c[3] * dx - c[2] * dy) / det, (-c[1] * dx + c[0] * dy) / det]; }
    const k = (p.scale || 250) / 1000;
    return [X / k, Y / k];
  }
  // יחידות שרטוט במטר (לגודל הנקודות והמספרים במסך)
  function upm(p) {
    if (!isPaper(p)) return 1;
    const c = p.cal;
    if (c) return 1 / Math.hypot(c[0], c[1]);
    return 1000 / (p.scale || 250);
  }
  // כיול משתי נקודות: [x,y] בשרטוט -> [X,Y] במדידה (הזזה, סיבוב וקנה מידה)
  function calibrate(a, A, b, B) {
    const dx = b[0] - a[0], dy = b[1] - a[1], DX = B[0] - A[0], DY = B[1] - A[1];
    const d2 = dx * dx + dy * dy;
    if (!d2 || !(DX || DY)) return null;
    const ca = (dx * DX + dy * DY) / d2, sa = (dx * DY - dy * DX) / d2;
    return [ca, sa, -sa, ca, A[0] - (ca * a[0] - sa * a[1]), A[1] - (sa * a[0] + ca * a[1])];
  }
  // ---------- מיקום מדידה לפי שתי נקודות עם נ"צ (1.274, ori) ----------
  // מדידה שלא ברשת ישראל, או שהוגדלה/הוקטנה/הוזזה (Drawing1.dwg: פי 1000 ומוזזת): בוחרים שתי נקודות של המודד ומקלידים את הנ"צ שלהן.
  // calibrate נותן הזזה+סיבוב+קנה מידה, והשרטוט עצמו עובר לרשת ישראל (plan.geo = מהקובץ המקורי לרשת), כך שתצלום האוויר,
  // ה-GPS, האקסל, ה-DXF וה-PDF עובדים כמו במדידה רגילה. g.geo = מה שכבר הוחל על הגאומטריה השמורה
  const GEO_ID = [1, 0, 0, 1, 0, 0];
  const geoAp = (c, x, y) => [c[0] * x + c[2] * y + c[4], c[1] * x + c[3] * y + c[5]];
  // b אחרי a
  const geoMul = (a, b) => [b[0] * a[0] + b[2] * a[1], b[1] * a[0] + b[3] * a[1], b[0] * a[2] + b[2] * a[3], b[1] * a[2] + b[3] * a[3],
    b[0] * a[4] + b[2] * a[5] + b[4], b[1] * a[4] + b[3] * a[5] + b[5]];
  function geoInv(c) {
    const d = c[0] * c[3] - c[1] * c[2];
    const a = [c[3] / d, -c[1] / d, -c[2] / d, c[0] / d];
    return [a[0], a[1], a[2], a[3], -(a[0] * c[4] + a[2] * c[5]), -(a[1] * c[4] + a[3] * c[5])];
  }
  const geoSame = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= (i > 3 ? 1e-4 : 1e-12) * Math.max(1, Math.abs(v)));
  // מחיל על הגאומטריה (במקום) את ההעתקה c בקואורדינטות המלאות. נשמר יחסית לנקודת אמצע חדשה
  function geoTransform(g, c) {
    const k = Math.hypot(c[0], c[1]), rot = Math.atan2(c[1], c[0]);
    const ox0 = g.ox || 0, oy0 = g.oy || 0, o = geoAp(c, ox0, oy0), ox = Math.round(o[0]), oy = Math.round(o[1]);
    const r3 = v => Math.round(v * 1000) / 1000;
    const T = (x, y) => { const w = geoAp(c, x + ox0, y + oy0); return [r3(w[0] - ox), r3(w[1] - oy)]; };
    const flat = a => { const o2 = new Array(a.length); for (let i = 0; i < a.length; i += 2) { const q = T(a[i], a[i + 1]); o2[i] = q[0]; o2[i + 1] = q[1]; } return o2; };
    const rec = r => { const q = T(r[1], r[2]); const n = r.slice(); n[1] = q[0]; n[2] = q[1]; return n; };
    g.paths = (g.paths || []).map(flat);
    g.fills = (g.fills || []).map(f => [f[0], ...f.slice(1).map(flat)]);
    g.texts = (g.texts || []).map(t => { const q = T(t[0], t[1]), n = t.slice(); n[0] = q[0]; n[1] = q[1]; n[2] = r3(t[2] * k); n[3] = Math.round((t[3] + rot) * 1e4) / 1e4; return n; });
    for (const n of Object.keys(g.inserts || {})) g.inserts[n] = g.inserts[n].map(rec);
    g.tpts = (g.tpts || []).map(rec);
    if (g.lp) g.lp = g.lp.map(rec);
    g.bounds = (g.bounds || []).map(b => Object.assign({}, b, { pts: b.pts.map(q => T(q[0], q[1])) }));
    if (g.dash) g.dash = g.dash.map(d => d.map(v => Math.round(v * k * 1e4) / 1e4));
    if (g.tiles) g.tiles = g.tiles.map(t => Object.assign({}, t, { p: t.p.map(q => geoAp(c, q[0], q[1])) }));
    if (g.view) {
      const v = g.view, cs = [[v[0], v[1]], [v[2], v[1]], [v[0], v[3]], [v[2], v[3]]].map(q => T(q[0], q[1]));
      g.view = [Math.min(...cs.map(q => q[0])), Math.min(...cs.map(q => q[1])), Math.max(...cs.map(q => q[0])), Math.max(...cs.map(q => q[1]))];
    }
    g.ox = ox; g.oy = oy;
    g.crs = inItm(ox, oy) ? 'itm' : 'local';
    if (g.lu) g.lu = Math.round(g.lu * k * 1e6) / 1e6;
    return g;
  }
  // מביא את הגאומטריה השמורה למצב של plan.geo (גם בטאבלט שקיבל את הכיול מהמכשיר השני, וגם אחרי קריאה מחדש מהקובץ). true = השתנתה
  function geoSync(p, g) {
    if (!g || isPaper(p) || g.image) return false;
    const want = p.geo || GEO_ID, have = g.geo || GEO_ID;
    if (geoSame(want, have)) return false;
    geoTransform(g, geoMul(geoInv(have), want));
    if (p.geo) g.geo = p.geo.slice(); else delete g.geo;
    return true;
  }
  // נקודות של המודד עם שם (בלוק עם תכונה, כמו 1845A) ומה שכתוב לידן בטבלה בשרטוט: "שם | מזרח | צפון" באותה שורה
  function geoPoints(g) {
    const out = [];
    for (const list of [...Object.values(g.inserts || {}), g.tpts || []]) for (const r of list) out.push({ x: r[1] + g.ox, y: r[2] + g.oy, name: r[3] || '' });
    return out;
  }
  function tableXY(g, name) {
    name = String(name || '').trim();
    if (!name) return null;
    const T = g.texts || [];
    for (const t of T) {
      if (String(t[4]).trim() !== name) continue;
      const row = T.filter(u => u !== t && Math.abs(u[1] - t[1]) < Math.max(t[2], u[2]) * 0.6).map(u => [u[0], parseFloat(String(u[4]).replace(/,/g, ''))]).filter(u => Number.isFinite(u[1]));
      const E = row.filter(u => u[1] > 100000 && u[1] < 300000).sort((a, b) => Math.abs(a[0] - t[0]) - Math.abs(b[0] - t[0]))[0];
      const N = row.filter(u => u[1] > 350000 && u[1] < 820000).sort((a, b) => Math.abs(a[0] - t[0]) - Math.abs(b[0] - t[0]))[0];
      if (E && N) return [E[1], N[1]];
    }
    return null;
  }

  // מיקום עץ ברשת ישראל (ל-GPS ולמפות), אם יש
  function itmOf(p, x, y) {
    if (!p) return null;
    if (p.crs === 'itm') return [x, y];
    if (isPaper(p) && p.cal) { const w = world(p, x, y); return w[0] > 100000 && w[0] < 300000 && w[1] > 350000 && w[1] < 820000 ? w : null; }
    return null;
  }

  // ---------- מהקובץ לגאומטריה ----------
  // מטריצה [a,b,c,d,e,f]: x' = a*x + c*y + e, y' = b*x + d*y + f
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const ID = [1, 0, 0, 1, 0, 0];

  function arcPts(cx, cy, r, a0, a1) {
    while (a1 <= a0) a1 += Math.PI * 2;
    const n = Math.max(4, Math.min(48, Math.ceil((a1 - a0) / (Math.PI / 12))));
    const out = [];
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    return out;
  }
  // SPLINE (NURBS): נקודות לאורך העקומה (de Boor). בלי קשרים תקינים: נקודות ההתאמה או מצולע הבקרה
  function splinePts(e) {
    const P = (e.controlPoints || []).map(p => [p.x, p.y]), k = e.degree || 3, K = e.knots || [], W = e.weights || [];
    if (P.length < 2 || K.length !== P.length + k + 1) {
      const F = (e.fitPoints || []).map(p => [p.x, p.y]);
      return F.length > 1 ? F : P;
    }
    const t0 = K[k], t1 = K[P.length], n = Math.min(400, Math.max(8, P.length * 8)), out = [];
    for (let i = 0; i <= n; i++) {
      const t = i === n ? t1 : t0 + (t1 - t0) * i / n;
      let s = k; while (s < P.length - 1 && t >= K[s + 1]) s++;
      const d = [];
      for (let j = 0; j <= k; j++) { const q = P[s - k + j], w = W[s - k + j] || 1; d.push([q[0] * w, q[1] * w, w]); }
      for (let r = 1; r <= k; r++) for (let j = k; j >= r; j--) {
        const a0 = K[j + s - k], den = K[j + 1 + s - r] - a0, a = den ? (t - a0) / den : 0;
        for (let c = 0; c < 3; c++) d[j][c] = (1 - a) * d[j - 1][c] + a * d[j][c];
      }
      out.push([d[k][0] / d[k][2], d[k][1] / d[k][2]]);
    }
    return out;
  }
  // קטע מעוגל בפוליליין (bulge)
  function bulgePts(p, q, b) {
    const th = 4 * Math.atan(b), dx = q[0] - p[0], dy = q[1] - p[1], c = Math.hypot(dx, dy);
    if (!c) return [];
    const r = c / (2 * Math.sin(th / 2)), mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    const h = r * Math.cos(th / 2), nx = -dy / c, ny = dx / c;
    const cx = mx + nx * h, cy = my + ny * h;
    const a0 = Math.atan2(p[1] - cy, p[0] - cx), n = Math.max(2, Math.ceil(Math.abs(th) / (Math.PI / 12)));
    const out = [];
    for (let i = 1; i < n; i++) { const a = a0 + th * i / n; out.push([cx + Math.abs(r) * Math.cos(a), cy + Math.abs(r) * Math.sin(a)]); }
    return out;
  }

  function attrLabel(e) {
    const at = (e.attribs || []).map(a => ({ tag: String(a.tag || '').toUpperCase(), v: String(a.text && typeof a.text === 'object' ? (a.text.text || '') : (a.text || '')).trim() })).filter(a => a.v);
    for (const t of LABEL_TAGS) { const a = at.find(x => x.tag === t); if (a) return a.v; }
    const a = at.find(x => !/HEIGHT|ELEV|LEVEL|Z$/.test(x.tag) && !/^-?\d+\.\d+$/.test(x.v));
    return a ? a.v : '';
  }

  // הכיתוב של הבלוק (MARK / DESC / NAME) בסדר קריאה רגיל. בקידוד DOS, או כשאות סופית בתחילת מילה, הוא שמור הפוך
  function markOf(e) {
    for (const tag of ['MARK', 'DESC', 'NAME']) {
      const a = (e.attribs || []).find(x => String(x.tag || '').toUpperCase() === tag);
      const raw = a ? String(a.text && typeof a.text === 'object' ? a.text.text || '' : a.text || '').trim() : '', t = decodeHeb(raw);
      if (!/[א-ת]/.test(t)) continue;
      return !/[א-ת]/.test(raw) || /(^|\s)[םןץףך]/.test(t) ? [...t].reverse().join('') : t;
    }
    return '';
  }

  // ---------- צבעים, סוגי קו וטקסט כמו ב-BricsCAD ----------
  // פלטת הצבעים של AutoCAD (ACI). 7 (לבן/שחור) נשמר כ-1- ומצויר לפי צבע הרקע
  const ACI = (() => {
    const t = [0, 0xFF0000, 0xFFFF00, 0x00FF00, 0x00FFFF, 0x0000FF, 0xFF00FF, -1, 0x808080, 0xC0C0C0];
    const V = [1, 0.8, 0.6, 0.5, 0.3];
    for (let i = 10; i < 250; i++) {
      const hue = Math.floor((i - 10) / 10) * 15, j = i % 10, v = V[j >> 1], sat = j & 1 ? 0.5 : 1;
      const f = n => { const k = (n + hue / 60) % 6; return Math.round(255 * v * (1 - sat * Math.max(0, Math.min(k, 4 - k, 1)))); };
      t[i] = (f(5) << 16) | (f(3) << 8) | f(1);
    }
    [0x333333, 0x505050, 0x696969, 0x828282, 0xBEBEBE, -1].forEach((c, k) => { t[250 + k] = c; });
    return t;
  })();
  const aci = i => (i > 0 && i < 256 ? ACI[i] : -1);

  // טקסט עברי בשרטוטים ישנים: גופן hebtxt.shx ממפה את הבתים 0x80-0x9A לאותיות (קידוד DOS 862), והקורא מפענח אותם כ-Windows-1252.
  // הטקסט שמור בסדר חזותי (משמאל לימין, כמו שהוא מצויר), ולכן הוא מצויר בכפייה משמאל לימין
  const W1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A,
    0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A };
  function decodeHeb(str) {
    let out = '';
    for (const ch of String(str)) {
      const c = ch.charCodeAt(0), b = c >= 0x80 && c <= 0x9A ? c : W1252[c];
      out += b != null && b >= 0x80 && b <= 0x9A ? String.fromCharCode(0x5D0 + b - 0x80) : ch;
    }
    return out;
  }
  // גופנים כמו miryl.shx: עברית מוקלדת במקלדת אנגלית (t=א, c=ב...), והגופן מצייר מימין לשמאל
  const KBD = { t: 'א', c: 'ב', d: 'ג', s: 'ד', v: 'ה', u: 'ו', z: 'ז', j: 'ח', y: 'ט', h: 'י', l: 'ך', f: 'כ', k: 'ל', o: 'ם', n: 'מ', i: 'ן', b: 'נ', x: 'ס', g: 'ע',
    ';': 'ף', p: 'פ', '.': 'ץ', m: 'צ', e: 'ק', r: 'ר', a: 'ש', ',': 'ת', w: "'", q: '/', "'": ',', '/': '.' };
  const KBD_FONT = /miry[lm]|techno_?m|moran_?m/i;
  // גופן לא מוכר (1.290, קובץ הגשה אשר 14: TECHNO_M, MIRYM): עברית שהוקלדה במקלדת אנגלית, לפי הטקסטים עצמם.
  // אחרי התרגום אות סופית מותרת רק בסוף מילה, ו-מ נ צ פ כ אף פעם לא בסוף. אנגלית אמיתית נכשלת בזה הרבה, עברית כמעט אף פעם
  function kbdFonts(db, fonts) {
    const words = new Map();
    const see = (style, v) => {
      const f = fonts.get(String(style || '').toUpperCase()) || '';
      if (!f || /\.(ttf|otf|ttc)$/i.test(f) || KBD_FONT.test(f)) return;
      const t = String(v && typeof v === 'object' ? v.text || '' : v || '').replace(/\\[A-Za-z][^;\\]*;|\\[A-Za-z~]|%%[a-zA-Z]/g, ' ');
      if (!/[a-z]{2}/.test(t) || /[\u0080-\uffff]/.test(t)) return;
      if (!words.has(f)) words.set(f, new Set());
      for (const w of t.match(/[a-z,;.]{3,}/g) || []) if (/[a-z]{2}/.test(w)) words.get(f).add(w);
    };
    const go = list => { for (const e of list || []) {
      if (e.type === 'TEXT' || e.type === 'MTEXT') see(e.styleName, e.text);
      for (const a of e.attribs || []) see((a.text && a.text.styleName) || a.styleName, a.text);
    } };
    go(db.entities);
    for (const b of (db.tables && db.tables.BLOCK_RECORD && db.tables.BLOCK_RECORD.entries) || []) go(b.entities);
    const out = new Set();
    for (const [f, ws] of words) {
      let bad = 0;
      for (const w of ws) { const x = [...w.replace(/[.,;]+$/, m => m[0])].map(c => KBD[c] || c); if (x.slice(0, -1).some(c => FIN.includes(c)) || NFIN.includes(x[x.length - 1])) bad++; }
      if (ws.size >= 6 && bad <= ws.size * 0.1) out.add(f);
    }
    return out;
  }
  // עברית שמורה בסדר לוגי (רגיל) או חזותי (הפוך)? לא לפי הגופן בלבד: אותיות סופיות (ם ן ץ ף ך) רק בסוף מילה,
  // ו-מ נ צ פ כ אף פעם לא בסוף מילה. רוב המילים מכריע; בלי ראיה נשאר מה שהגופן אמר (lg)
  const FIN = 'םןץףך', NFIN = 'מנצפכ';
  function hebOrder(str, lg) {
    let lo = 0, vi = 0;
    // מילה צמודה לגרש/גרשיים (קנ"מ, רח') היא קיצור: לא נספרת
    for (const m of String(str || '').matchAll(/[\u05D0-\u05EA]{2,}/g)) {
      const w = m[0], a = w[0], z = w[w.length - 1], s = String(str);
      if (/["'\u05F3\u05F4\u201D\u2019]/.test((s[m.index - 1] || '') + (s[m.index + w.length] || ''))) continue;
      if (FIN.includes(z) || NFIN.includes(a)) lo++;
      if (FIN.includes(a) || NFIN.includes(z)) vi++;
    }
    return lo > vi ? 1 : vi > lo ? 0 : lg;
  }
  // סדר לכל טקסט בשרטוט (טקסט = [.., מחרוזת 4, .., lg 9, ..]): טקסט בלי ראיה (כמו "ביוב") הולך לפי רוב הטקסטים
  // שהוכרעו ושהגופן שלהם מאותו סוג (lg המקורי). נשמר לכל שרטוט
  const hebMemo = new WeakMap();
  function hebLgs(g) {
    const T = (g && g.texts) || [];
    let r = hebMemo.get(T);
    if (r) return r;
    const raw = T.map(t => hebOrder(t[4], -1)), cnt = [[0, 0], [0, 0]];
    T.forEach((t, i) => { if (raw[i] >= 0) cnt[t[9] ? 1 : 0][raw[i]]++; });
    r = T.map((t, i) => { if (raw[i] >= 0) return raw[i]; const c = cnt[t[9] ? 1 : 0]; return c[1] > c[0] ? 1 : c[0] > c[1] ? 0 : t[9]; });
    hebMemo.set(T, r);
    return r;
  }
  function cleanText(t, font, kbd) {
    t = String(t || '').replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, x) => String.fromCharCode(parseInt(x, 16)));
    if (kbd || KBD_FONT.test(font || '')) {
      // סדר חזותי: הגופן מצייר מימין לשמאל, אז הופכים
      return [...String(t || '').replace(/\\P/g, '\n').replace(/%%[a-zA-Z]/g, '')].map(c => KBD[c] || c).reverse().join('').split('\n').reverse().join('\n').replace(/^\s+|\s+$/g, '');
    }
    return decodeHeb(String(t || '')
      .replace(/\\P/g, '\n').replace(/\\~/g, ' ')
      .replace(/\\[ACFHQTWfhqtwacp][^;\\]*;/g, '').replace(/\\[LlOoKkNn]/g, '').replace(/\\S([^;]*);/g, (m, x) => x.replace(/[\^#/]/, '/'))
      .replace(/[{}]/g, '').replace(/\\\\/g, '\\')
      .replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[uUoOkK]/g, '').replace(/%%%/g, '%'))
      .replace(/\s+$/g, '');
  }

  // ---------- מילוי (HATCH) ----------
  // לולאות הגבול של מילוי: מערך של [[x,y],...] במערכת של הישות
  function hatchLoops(e) {
    const loops = [];
    for (const bp of e.boundaryPaths || []) {
      const pts = [];
      if (bp.vertices) {
        const v = bp.vertices, n = v.length;
        for (let i = 0; i < n; i++) {
          pts.push([v[i].x, v[i].y]);
          const q = v[(i + 1) % n];
          if (v[i].bulge && (i < n - 1 || bp.isClosed !== false)) for (const b of bulgePts([v[i].x, v[i].y], [q.x, q.y], v[i].bulge)) pts.push(b);
        }
      } else for (const ed of bp.edges || []) {
        if (ed.type === 1) { pts.push([ed.start.x, ed.start.y], [ed.end.x, ed.end.y]); }
        else if (ed.type === 2) {
          // קשת: בכיוון השעון הזוויות שמורות במהופך
          let a0 = ed.startAngle, a1 = ed.endAngle;
          if (ed.isCCW === false || ed.isCCW === 0) { a0 = -a0; a1 = -a1; [a0, a1] = [a1, a0]; const ar = arcPts(ed.center.x, ed.center.y, ed.radius, a0, a1).reverse(); pts.push(...ar); }
          else pts.push(...arcPts(ed.center.x, ed.center.y, ed.radius, a0, a1));
        } else if (ed.type === 3) {
          const mx = ed.end.x, my = ed.end.y, r1 = Math.hypot(mx, my), r2 = r1 * (ed.lengthOfMinorAxis || 1), rot = Math.atan2(my, mx);
          let a0 = ed.startAngle, a1 = ed.endAngle, ccw = !(ed.isCCW === false || ed.isCCW === 0);
          if (!ccw) { a0 = -a0; a1 = -a1; }
          let sw = a1 - a0; if (ccw && sw <= 0) sw += Math.PI * 2; if (!ccw && sw >= 0) sw -= Math.PI * 2;
          for (let k = 0; k <= 24; k++) {
            const a = a0 + sw * k / 24, x = r1 * Math.cos(a), y = r2 * Math.sin(a);
            pts.push([ed.center.x + x * Math.cos(rot) - y * Math.sin(rot), ed.center.y + x * Math.sin(rot) + y * Math.cos(rot)]);
          }
        } else if (ed.type === 4) {
          for (const c of (ed.fitDatum && ed.fitDatum.length ? ed.fitDatum : ed.controlPoints) || []) pts.push([c.x, c.y]);
        }
      }
      if (pts.length > 2) loops.push(pts);
    }
    return loops;
  }
  // קווי הדוגמה של המילוי, חתוכים בגבול (זוגי-אי-זוגי). מחזיר מערך של קטעים [x0,y0,x1,y1] (נקודה: אורך 0)
  function hatchLines(e, loops, budget) {
    const out = [];
    const edges = [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const L of loops) for (let i = 0; i < L.length; i++) {
      const p = L[i], q = L[(i + 1) % L.length];
      edges.push([p[0], p[1], q[0], q[1]]);
      x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
    }
    if (!edges.length) return out;
    const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]];
    for (const dl of e.definitionLines || []) {
      const ang = dl.angle || 0, dx = Math.cos(ang), dy = Math.sin(ang);
      const bx = dl.base ? dl.base.x : 0, by = dl.base ? dl.base.y : 0;
      const ox = dl.offset ? dl.offset.x : 0, oy = dl.offset ? dl.offset.y : 0;
      const nx = -dy, ny = dx, step = ox * nx + oy * ny;   // המרחק בין הקווים בניצב
      const shift = ox * dx + oy * dy;                    // הזזה לאורך הקו בין קו לקו
      if (Math.abs(step) < 1e-6) continue;
      const ds = corners.map(c => ((c[0] - bx) * nx + (c[1] - by) * ny) / step);
      const k0 = Math.ceil(Math.min(...ds)), k1 = Math.floor(Math.max(...ds));
      if (k1 - k0 > 4000) continue;
      const dash = (dl.dashLengths || []).filter(v => v != null);
      const tot = dash.reduce((a, v) => a + Math.abs(v), 0);
      for (let k = k0; k <= k1; k++) {
        const px = bx + ox * k, py = by + oy * k;
        // חיתוכים של הקו עם הגבול
        const ts = [];
        for (const [ax, ay, cx2, cy2] of edges) {
          const ex = cx2 - ax, ey = cy2 - ay, den = dx * ey - dy * ex;
          if (Math.abs(den) < 1e-12) continue;
          const wx = ax - px, wy = ay - py;
          const u = (wx * dy - wy * dx) / den;          // מיקום על צלע הגבול
          if (u < 0 || u >= 1) continue;
          ts.push((wx * ey - wy * ex) / den);
        }
        if (ts.length < 2) continue;
        ts.sort((a, b) => a - b);
        for (let i = 0; i + 1 < ts.length; i += 2) {
          const t0 = ts[i], t1 = ts[i + 1];
          if (!dash.length || tot < 1e-9) { out.push([px + dx * t0, py + dy * t0, px + dx * t1, py + dy * t1]); }
          else {
            // מקווקו: הדוגמה מתחילה בנקודת הבסיס של הקו
            const ph0 = k * shift;
            let t = t0 - ((((t0 - ph0) % tot) + tot) % tot);
            let n = 0;
            while (t < t1 && n++ < 5000) {
              for (const v of dash) {
                const len = Math.abs(v);
                if (v >= 0) {
                  const a = Math.max(t, t0), b = Math.min(t + len, t1);
                  if (b >= a && a <= t1 && t + len >= t0) out.push([px + dx * a, py + dy * a, px + dx * b, py + dy * b]);
                }
                t += len;
                if (t >= t1) break;
              }
            }
          }
          if (out.length > budget) return out;
        }
      }
    }
    return out;
  }

  function extract(db) {
    const blocks = new Map();
    for (const b of ((db.tables && db.tables.BLOCK_RECORD && db.tables.BLOCK_RECORD.entries) || [])) blocks.set(b.name, b);
    const layerList = (db.tables && db.tables.LAYER && db.tables.LAYER.entries) || [];
    const hidden = new Set(layerList.filter(l => l.off || l.frozen || l.colorIndex < 0).map(l => l.name));
    const layers = new Map(layerList.map(l => [l.name, l]));
    const ltypes = new Map(((db.tables && db.tables.LTYPE && db.tables.LTYPE.entries) || []).map(l => [String(l.name || '').toUpperCase(), l]));
    const fonts = new Map(((db.tables && db.tables.STYLE && db.tables.STYLE.entries) || []).map(st => [String(st.name || '').toUpperCase(), String(st.font || '')]));
    const kbd = kbdFonts(db, fonts);
    // יחידות השרטוט למטר (g.lu): קובץ הגשה של אדריכל בס"מ או במ"מ (INSUNITS). קואורדינטות ברשת ישראל הן תמיד מטרים
    const inGrid = (db.entities || []).some(e => { const q = e.insertionPoint || e.startPoint || e.position; return q && q.x > 100000 && q.x < 300000 && q.y > 350000 && q.y < 820000; });
    const LU = inGrid || !db.header ? 1 : { 4: 1000, 5: 100 }[+db.header.INSUNITS] || 1;
    const hdr = db.header || {};
    const LTS = (+hdr.LTSCALE > 0 ? +hdr.LTSCALE : 1) * (+hdr.CELTSCALE > 0 ? +hdr.CELTSCALE : 1);

    // סגנונות: [צבע, אינדקס קווקוו]. צבע = RGB, או 1- ללבן/שחור
    const styles = [], styleIdx = new Map(), dashes = [], dashIdx = new Map();
    const styleOf = (col, d) => { const k = col + '|' + d; let i = styleIdx.get(k); if (i == null) { i = styles.length; styles.push([col, d]); styleIdx.set(k, i); } return i; };
    function dashOf(name, scale) {
      const lt = ltypes.get(name);
      const pat = lt && (lt.pattern || []).map(p => p.elementLength).filter(v => typeof v === 'number');
      if (!pat || !pat.length || !pat.some(v => v < 0)) return -1;
      const k = name + '|' + scale;
      let i = dashIdx.get(k);
      if (i == null) { i = dashes.length; dashes.push(pat.map(v => Math.round(v * scale * 1e4) / 1e4)); dashIdx.set(k, i); }
      return i;
    }
    const colOf = (e, L) => {
      if (e.color != null && e.color >= 0 && e.colorIndex !== 256 && e.colorIndex !== 0 && e.color !== 0xFFFFFF) return e.color & 0xFFFFFF;
      return null;
    };
    // הצבע וסוג הקו של ישות. ישות בשכבה 0 בתוך בלוק מקבלת את השכבה של הבלוק, ו-BYBLOCK את הצבע של הבלוק
    function resolve(e, P) {
      const layName = e.layer === '0' && P.inBlock ? P.layer : e.layer;
      const L = layers.get(layName) || { colorIndex: 7, lineType: 'CONTINUOUS' };
      const ci = e.colorIndex == null ? 256 : e.colorIndex;
      let col = colOf(e, L);
      if (col == null) col = ci === 256 ? (L.color != null && L.colorIndex === 257 ? L.color : aci(Math.abs(L.colorIndex))) : ci === 0 ? P.col : aci(ci);
      let lt = String(e.lineType || 'BYLAYER').toUpperCase();
      if (lt === 'BYLAYER') lt = String(L.lineType || 'CONTINUOUS').toUpperCase();
      else if (lt === 'BYBLOCK') lt = P.lt;
      return { layer: layName, col, lt, lts: e.lineTypeScale > 0 ? e.lineTypeScale : 1 };
    }

    const paths = [], texts = [], fills = [], inserts = {}, bounds = [], tpts = [], wipes = [];
    // בלוק שהציור שלו בשכבת עצים (הבלוק עצמו יכול להיות בשכבה אחרת)
    // בלוק שיש בו רק טקסט (כמו ANOT0 של המודד: "עץ", קוטר "%%C=0.20", "[1]") הוא כיתוב, לא עץ, גם אם הוא בשכבת עצים
    const TEXT_ENT = /^(ATTDEF|ATTRIB|TEXT|MTEXT)$/;
    const textBlocks = new Set();
    for (const [n, b] of blocks) if (!(b.entities || []).some(x => !TEXT_ENT.test(x.type))) textBlocks.add(n);
    const treeLayerBlocks = new Set();
    for (const [n, b] of blocks) if ((b.entities || []).some(x => !TEXT_ENT.test(x.type) && TREE_LAYER_RE.test(String(x.layer || '')))) treeLayerBlocks.add(n);
    // בלוק שהציור שלו רחוק מנקודת ההכנסה (כמו TREE בקפלן 6: הוגדר מחדש עם קואורדינטות של השטח, אז בכל הכנסה הוא מצויר
    // הרחק מחוץ לשרטוט ובמקום רואים רק נקודה). הכנסה של בלוק כזה היא עץ רק אם מצויר לידה סמל עץ (קווים בשכבת עצים)
    const farBlocks = new Set();
    for (const [n, b] of blocks) {
      const bp = b.basePoint || { x: 0, y: 0 }, ds = [];
      for (const x of b.entities || []) {
        if (TEXT_ENT.test(x.type)) continue;
        const q = x.center || x.position || x.insertionPoint || x.startPoint || (x.vertices && x.vertices[0]);
        if (q && typeof q.x === 'number') ds.push(Math.hypot(q.x - bp.x, q.y - bp.y));
      }
      if (ds.length && Math.min(...ds) > 50) farBlocks.add(n);
    }
    // בלוק שהוא שרטוט שלם (המדידה כולה הוכנסה כבלוק אחד, כמו "medida" בקק"ל גולני): הוא לא עץ גם אם הוא בשכבת עצים,
    // והישויות שבתוכו נקראות כאילו הן בשרטוט עצמו (עצי המודד, בלוקים)
    const DRAWING_MIN = 500;
    const drawingBlocks = new Set();
    for (const [n, b] of blocks) if (!/^\*/.test(n) && (b.entities || []).length >= DRAWING_MIN) drawingBlocks.add(n);
    // (v8, 1.290) מועמדים לעצים בכל שכבה, בשביל שכבת עצים שנבחרה ביד: [מזהה, x, y, מספר, שכבה, סוג, רדיוס, בלוק ב-lpb].
    // סוג: 0 בלוק, 1 נקודה, 2 עיגול; ועוד 10 כשהוא בתוך בלוק אחר (xref קטן). בלוק נרשם בשכבה שלו ובשכבות של הציור שבתוכו
    const lpts = [], blockLayers = new Map();
    for (const [n, b] of blocks) {
      if (/^\*/.test(n) || textBlocks.has(n)) continue;
      const bp = b.basePoint || { x: 0, y: 0 }, ls = new Set();
      let small = true;
      for (const x of b.entities || []) {
        if (TEXT_ENT.test(x.type)) continue;
        for (const q of [x.center, x.position, x.insertionPoint, x.startPoint, x.endPoint, ...(x.vertices || [])]) if (q && Math.hypot(q.x - bp.x, q.y - bp.y) > 30 * LU) small = false;
        if (x.layer && x.layer !== '0') ls.add(x.layer);
      }
      if (small) blockLayers.set(n, ls); // בלוק גדול הוא שרטוט, לא סמל
    }
    const blkIdx = new Map(), blkMarks = []; // לכל בלוק: שם, וכמה פעמים מופיע כל כיתוב
    const BI = e => {
      let i = blkIdx.get(e.name);
      if (i == null) { i = blkMarks.length; blkIdx.set(e.name, i); blkMarks.push([e.name, new Map()]); }
      const m = markOf(e), c = blkMarks[i][1];
      if (m) c.set(m, (c.get(m) || 0) + 1);
      return i;
    };
    const layPt = (e, R, p, label, kind, r, isTop) => {
      if (kind === 0 && (/^\*/.test(e.name) || textBlocks.has(e.name) || drawingBlocks.has(e.name) || farBlocks.has(e.name))) return;
      const ls = new Set(kind === 0 ? blockLayers.get(e.name) || [] : []);
      if (kind !== 0 || blockLayers.has(e.name)) ls.add(R.layer);
      const b = kind === 0 && ls.size ? BI(e) : -1;
      for (const l of ls) if (!hidden.has(l)) lpts.push([isTop ? String(e.handle || '') : '', p[0], p[1], label || '', LI(l), kind + (isTop ? 0 : 10), r || 0, b]);
    };
    const needSym = new Set(); // רשומות של עצים שצריך לבדוק שיש לידם סמל
    // עץ לפי שכבה: [מזהה, x, y, מספר]
    const treePt = (e, R, p, label) => {
      if (e.type === 'INSERT' && (textBlocks.has(e.name) || drawingBlocks.has(e.name))) return;
      if (TREE_LAYER_RE.test(R.layer || '') || (e.type === 'INSERT' && treeLayerBlocks.has(e.name)) || (e.type === 'INSERT' && TREE_WORDS.has(markOf(e)))) {
        const r = [String(e.handle || ''), p[0], p[1], label || ''];
        if (e.type === 'INSERT' && farBlocks.has(e.name)) needSym.add(r);
        tpts.push(r);
      }
    };
    // שכבות: אינדקס לכל שם, כדי שאפשר יהיה להדליק ולכבות אותן באפליקציה
    const layNames = [], layIdx = new Map();
    const LI = n => { n = String(n || '0'); let i = layIdx.get(n); if (i == null) { i = layNames.length; layNames.push(n); layIdx.set(n, i); } return i; };
    let budget = 400000;
    const add = (pts, R, closed) => {
      if (pts.length > 1) paths.push({ pts, closed: !!closed, s: styleOf(R.col, dashOf(R.lt, LTS * R.lts)), l: LI(R.layer) });
    };
    const scaleOf = M => Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])) || 1;
    // טקסט: נקודה, גובה, זווית, יישור (0 שמאל 1 מרכז 2 ימין; 0 קו בסיס 1 תחתית 2 אמצע 3 עליון), רוחב
    function addText(M, R, x, y, h, rot, str, ha, va, wf, style) {
      const font = fonts.get(String(style || '').toUpperCase()) || '';
      const t = cleanText(str, font, kbd.has(font));
      if (!t.trim() || !(h > 0)) return;
      const p = ap(M, x, y), sc = scaleOf(M), r = rot + Math.atan2(M[1], M[0]);
      // גופן SHX מצייר את התווים כמו שהם שמורים (סדר חזותי). גופן TrueType: טקסט רגיל (סדר לוגי)
      const logical = /\.(ttf|otf|ttc)$/i.test(font) || /^(arial|david|miriam|narkisim|tahoma|calibri|segoe|times|gisha|levenim|frank|rod|aharoni)/i.test(font);
      texts.push({ x: p[0], y: p[1], h: h * sc, r, t, s: styleOf(R.col, -1), ha, va, wf: wf && wf > 0 && wf !== 1 ? wf : 1, lg: hebOrder(t, logical ? 1 : 0), l: LI(R.layer) });
    }
    function textEnt(M, R, e, T) {
      // TEXT / ATTRIB: נקודת היישור (endPoint) כשיש יישור, אחרת נקודת ההתחלה
      T = T || e;
      let ha = T.halign || 0, va = T.valign || 0;
      if (ha === 4) { ha = 1; va = 2; }
      if (ha === 3 || ha === 5) { ha = 0; va = 0; }
      const useEnd = (ha || va) && T.endPoint && (T.endPoint.x || T.endPoint.y);
      const p = useEnd ? T.endPoint : T.startPoint || T.insertionPoint;
      if (!p) return;
      // ATTRIB: הטקסט ב-a.text בלי שם הסגנון, הסגנון על התכונה עצמה (בלי זה הגופן לא נמצא, 1.273)
      addText(M, R, p.x, p.y, T.textHeight, T.rotation || 0, T.text, ha > 2 ? 0 : ha, va, T.xScale, T.styleName || e.styleName);
    }

    // ישות "ברמה העליונה": בשרטוט עצמו, או ישירות בתוך בלוק שהוא שרטוט שלם
    const top = (depth, P) => depth === 0 || (P && P.flat === depth);
    function walk(list, M, depth, P) {
      for (const e of list || []) {
        if (e.isVisible === false) continue;
        const R = resolve(e, P);
        if (hidden.has(R.layer)) continue;
        try {
          switch (e.type) {
            case 'LINE': add([ap(M, e.startPoint.x, e.startPoint.y), ap(M, e.endPoint.x, e.endPoint.y)], R); break;
            case 'LWPOLYLINE': case 'POLYLINE2D': case 'POLYLINE3D': {
              const v = e.vertices || [], closed = (e.flag & 1) === 1, pts = [];
              for (let i = 0; i < v.length; i++) {
                const p = [v[i].x, v[i].y];
                pts.push(ap(M, p[0], p[1]));
                const q = v[i + 1] || (closed ? v[0] : null);
                if (q && v[i].bulge) for (const b of bulgePts(p, [q.x, q.y], v[i].bulge)) pts.push(ap(M, b[0], b[1]));
              }
              add(closed && pts.length ? pts.concat([pts[0]]) : pts, R);
              // קו סגור בשכבת גבול (גבול חלקה 1602 בקודי המדידה, קו כחול, גבול): מוצע כקו הכחול
              if (closed && pts.length >= 3 && BOUND_LAYER_RE.test(R.layer || '')) bounds.push({ layer: R.layer, pts });
              break;
            }
            case 'CIRCLE':
              add(arcPts(e.center.x, e.center.y, e.radius, 0, Math.PI * 2).map(p => ap(M, p[0], p[1])), R);
              layPt(e, R, ap(M, e.center.x, e.center.y), '', 2, e.radius * scaleOf(M), top(depth, P));
              if (top(depth, P)) treePt(e, R, ap(M, e.center.x, e.center.y));
              break;
            case 'ARC': add(arcPts(e.center.x, e.center.y, e.radius, e.startAngle, e.endAngle).map(p => ap(M, p[0], p[1])), R); break;
            case 'ELLIPSE': {
              const mx = e.majorAxisEndPoint.x, my = e.majorAxisEndPoint.y, r1 = Math.hypot(mx, my), r2 = r1 * e.axisRatio, rot = Math.atan2(my, mx);
              let a0 = e.startAngle || 0, a1 = e.endAngle || Math.PI * 2;
              if (a1 <= a0) a1 += Math.PI * 2;
              const n = 36, pts = [];
              for (let i = 0; i <= n; i++) {
                const a = a0 + (a1 - a0) * i / n, x = r1 * Math.cos(a), y = r2 * Math.sin(a);
                pts.push(ap(M, e.center.x + x * Math.cos(rot) - y * Math.sin(rot), e.center.y + x * Math.sin(rot) + y * Math.cos(rot)));
              }
              add(pts, R); break;
            }
            case 'POINT': if (e.position) { const p = ap(M, e.position.x, e.position.y); add([p, p], R); layPt(e, R, p, '', 1, 0, top(depth, P)); if (top(depth, P)) treePt(e, R, p); } break;
            case 'SOLID': case 'TRACE': {
              const c = e.corner1 && [e.corner1, e.corner2, e.corner4 || e.corner3, e.corner3].filter(Boolean);
              if (c && c.length >= 3) fills.push({ s: styleOf(R.col, -1), loops: [c.map(p => ap(M, p.x, p.y))], l: LI(R.layer) });
              break;
            }
            case 'HATCH': {
              const loops = hatchLoops(e);
              if (!loops.length) break;
              const s = styleOf(R.col, -1);
              if (e.solidFill === 1 || /^SOLID$/i.test(e.patternName || '')) { fills.push({ s, loops: loops.map(L => L.map(p => ap(M, p[0], p[1]))), l: LI(R.layer) }); break; }
              if (budget <= 0) break;
              const segs = hatchLines(e, loops, Math.min(budget, 60000));
              budget -= segs.length;
              const hl = LI(R.layer);
              for (const g of segs) paths.push({ pts: [ap(M, g[0], g[1]), ap(M, g[2], g[3])], s, l: hl });
              break;
            }
            case 'TEXT': textEnt(M, R, e); break;
            case 'SPLINE': add(splinePts(e).map(p => ap(M, p[0], p[1])), R, !!(e.flag & 1)); break;
            case 'WIPEOUT': {
              // כיסוי (מסתיר את מה שצויר לפניו): המצולע בקואורדינטות של השרטוט. ezdxf: פינה שמאלית עליונה = 0,0
              const u = e.uPixel, v = e.vPixel, o = e.position, H = (e.imageSize && e.imageSize.y) || 1;
              const B = e.clippingBoundaryPath || [];
              if (!u || !v || !o || B.length < 2) break;
              let poly = B.map(b => ap(M, o.x + u.x * (b.x + 0.5) + v.x * (H - 0.5 - b.y), o.y + u.y * (b.x + 0.5) + v.y * (H - 0.5 - b.y)));
              if (poly.length === 2) { const [a, c] = poly; poly = [a, [c[0], a[1]], c, [a[0], c[1]]]; }
              wipes.push({ poly, np: paths.length, nt: texts.length, nf: fills.length });
              break;
            }
            case 'LEADER':
              if (e.vertices && e.vertices.length > 1) add(e.vertices.map(v => ap(M, v.x, v.y)), R);
              break;
            case 'DIMENSION': {
              // מידות: הקווים, החצים והמספר שמורים בבלוק *D כבר במקום הסופי (1.273: לא צוירו בכלל)
              const b = depth <= 4 && blocks.get(e.name);
              if (b && b.entities) walk(b.entities, M, depth + 1, { inBlock: true, layer: R.layer, col: R.col, lt: R.lt, flat: -1 });
              break;
            }
            case 'MTEXT': {
              const ap1 = (e.attachmentPoint || 1) - 1;
              const dir = e.direction && (e.direction.x || e.direction.y) ? Math.atan2(e.direction.y, e.direction.x) : (e.rotation || 0);
              const p = e.insertionPoint;
              if (p) addText(M, R, p.x, p.y, e.textHeight, dir, e.text, ap1 % 3, 3 - Math.floor(ap1 / 3), 1, e.styleName);
              break;
            }
            case 'INSERT': {
              const p = ap(M, e.insertionPoint.x, e.insertionPoint.y);
              layPt(e, R, p, attrLabel(e), 0, 0, top(depth, P));
              if (top(depth, P) && !drawingBlocks.has(e.name)) {
                const lab = attrLabel(e);
                const ir = [String(e.handle || ''), p[0], p[1], lab];
                if (farBlocks.has(e.name)) needSym.add(ir);
                (inserts[e.name] = inserts[e.name] || []).push(ir);
                treePt(e, R, p, lab);
              }
              // ערכי התכונות (ATTRIB) כבר במיקום הסופי שלהם, במערכת של מי שמכיל את הבלוק
              // בתוך שרטוט שלם (drawingBlocks): הישויות ברמה העליונה שלו נחשבות כמו בשרטוט עצמו
              const PI = { inBlock: true, layer: R.layer, col: R.col, lt: R.lt, flat: top(depth, P) && drawingBlocks.has(e.name) ? depth + 1 : -1 };
              for (const a of e.attribs || []) {
                if (a.isVisible === false || (a.flags & 1)) continue;
                const RA = resolve(a, PI);
                if (!hidden.has(RA.layer)) textEnt(M, RA, a, a.text && typeof a.text === 'object' ? a.text : a);
              }
              if (depth > 4) break;
              const b = blocks.get(e.name);
              if (!b || !b.entities || !b.entities.length) break;
              const r = (e.rotation || 0), sx = e.xScale || 1, sy = e.yScale || 1, bp = b.basePoint || { x: 0, y: 0 };
              const T = [Math.cos(r) * sx, Math.sin(r) * sx, -Math.sin(r) * sy, Math.cos(r) * sy, e.insertionPoint.x, e.insertionPoint.y];
              walk(b.entities, mul(M, mul(T, [1, 0, 0, 1, -bp.x, -bp.y])), depth + 1, PI);
              break;
            }
          }
        } catch (_) { /* ישות פגומה: מדלגים */ }
      }
    }
    walk(db.entities, ID, 0, { inBlock: false, layer: '0', col: -1, lt: 'CONTINUOUS' });
    // כיסויים (WIPEOUT, 1.273): מה שצויר לפני הכיסוי וכולו בתוכו נעלם, כמו ב-BricsCAD (סדר הציור = סדר הישויות)
    if (wipes.length) {
      const gone = (list, n, ptsOf, w) => { for (let i = 0; i < n; i++) if (list[i] && ptsOf(list[i]).every(q => inside(q, w.poly))) list[i] = null; };
      for (const w of wipes) {
        gone(paths, w.np, p => p.pts, w);
        gone(texts, w.nt, t => [[t.x, t.y]], w);
        gone(fills, w.nf, f => f.loops.flat(), w);
      }
      for (const L of [paths, texts, fills]) { let j = 0; for (const x of L) if (x) L[j++] = x; L.length = j; }
    }

    // עצים מבלוק שמצויר רחוק: נשארים רק אלה שיש לידם (עד 0.6 מ') קו או עיגול בשכבת עצים
    if (needSym.size) {
      const SYM_R = 0.6, grid = new Map(), key = (i, j) => i + ',' + j;
      for (const p of paths) if (TREE_LAYER_RE.test(layNames[p.l] || '')) for (const q of p.pts) {
        const k = key(Math.floor(q[0]), Math.floor(q[1]));
        (grid.get(k) || grid.set(k, []).get(k)).push(q);
      }
      const hasSym = r => {
        const i0 = Math.floor(r[1]), j0 = Math.floor(r[2]);
        for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++)
          for (const q of grid.get(key(i, j)) || []) if (Math.hypot(q[0] - r[1], q[1] - r[2]) <= SYM_R) return true;
        return false;
      };
      const keep = r => !needSym.has(r) || hasSym(r);
      for (let i = tpts.length - 1; i >= 0; i--) if (!keep(tpts[i])) tpts.splice(i, 1);
      for (const n of Object.keys(inserts)) inserts[n] = inserts[n].filter(keep);
    }

    // עצי המודד: הבלוק שמתאים לשם של עץ ויש ממנו הכי הרבה
    const cands = Object.keys(inserts).filter(n => TREE_BLOCK_RE.test(n)).sort((a, b) => inserts[b].length - inserts[a].length);
    const treeBlock = cands[0] || '';

    // אזור העבודה: העצים, ואם אין אז הקבוצה הגדולה של הנקודות (workArea: יש בקבצים קווים וגיליונות רחוקים מאוד)
    let xs = [], ys = [];
    if (treeBlock) for (const r of inserts[treeBlock]) { xs.push(r[1]); ys.push(r[2]); }
    if (xs.length < 2) for (const r of tpts) { xs.push(r[1]); ys.push(r[2]); }
    if (xs.length < 2) { xs = []; ys = []; for (const p of paths) for (const q of p.pts) { xs.push(q[0]); ys.push(q[1]); } }
    const view = workArea(xs, ys);
    const ox = Math.round((view[0] + view[2]) / 2), oy = Math.round((view[1] + view[3]) / 2);

    // שומרים יחסית לנקודת האמצע, בדיוק של מ"מ (קובץ קטן). קווים רחוקים מאוד מהאזור נזרקים
    const span = Math.max(view[2] - view[0], view[3] - view[1], 50);
    const far = (x, y) => Math.abs(x - ox) > span * 20 || Math.abs(y - oy) > span * 20;
    const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
    // (v6) קווים זעירים (קטנים מ-1/100,000 מהאזור, כ-1 ס"מ במדידה של קילומטר) וקווים כפולים לא נשמרים:
    // לא רואים אותם בשום הגדלה, ובקובץ Revit שהוכנס למדידה (SRV_GOLANI, בלוק binuy) הם 85% מהנקודות והפילו את הטאבלט
    const tiny = span * 1e-5, seen = new Set();
    const P = [], PS = [], PL = [];
    for (const p of paths) {
      if (p.pts.every(q => far(q[0], q[1]))) continue;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const q of p.pts) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
      if (x1 - x0 < tiny && y1 - y0 < tiny) continue;
      const flat = [];
      for (const q of p.pts) flat.push(r3(q[0] - ox), r3(q[1] - oy));
      const key = p.s + '|' + (p.l || 0) + '|' + flat.join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      P.push(flat); PS.push(p.s); PL.push(p.l || 0);
    }
    const TX = texts.filter(t => !far(t.x, t.y)).map(t => [r3(t.x - ox), r3(t.y - oy), r3(t.h), Math.round(t.r * 1e4) / 1e4, t.t, t.s, t.ha, t.va, Math.round(t.wf * 100) / 100, t.lg, t.l || 0]);
    const FL0 = fills.filter(f => !f.loops.every(L => L.every(q => far(q[0], q[1]))));
    const FLL = FL0.map(f => f.l || 0);
    const FL = FL0.map(f => [f.s, ...f.loops.map(L => { const o = []; for (const q of L) o.push(r3(q[0] - ox), r3(q[1] - oy)); return o; })]);
    const ins = {};
    for (const [n, list] of Object.entries(inserts)) ins[n] = list.filter(r => !far(r[1], r[2])).map(r => [r[0], r2(r[1] - ox), r2(r[2] - oy), r[3]]);
    const TP = tpts.filter(r => !far(r[1], r[2])).map(r => [r[0], r2(r[1] - ox), r2(r[2] - oy), r[3]]);
    const LP = lpts.filter(r => !far(r[1], r[2])).map(r => [r[0], r2(r[1] - ox), r2(r[2] - oy), r[3], r[4], r[5], r2(r[6]), r[7]]);
    const LPB = blkMarks.map(([n, c]) => [n, [...c].sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || '']);
    const itm = ox > 100000 && ox < 300000 && oy > 350000 && oy < 820000;
    const BD = bounds.map(b => ({ layer: b.layer, pts: b.pts.map(q => [r2(q[0] - ox), r2(q[1] - oy)]) }));
    // רשימת השכבות: שם וצבע השכבה (לחלון השכבות)
    const LY = layNames.map(n => { const L = layers.get(n); return [n, L ? (L.color != null && L.colorIndex === 257 ? L.color : aci(Math.abs(L.colorIndex == null ? 7 : L.colorIndex))) : -1]; });
    return { v: 8, tpts: TP, lu: LU, lp: LP, lpb: LPB, layers: LY, pl: PL, fll: FLL, bounds: BD, crs: itm ? 'itm' : 'local', ox, oy, view: view.map((v, i) => r2(v - (i % 2 ? oy : ox))), paths: P, ps: PS, st: styles, dash: dashes, texts: TX, fills: FL, inserts: ins, treeBlock };
  }

  // עצי המודד: [{h, x, y, name}] בקואורדינטות המקוריות
  // עצי המודד מכל בלוקי העצים בשרטוט (גם במדידה שנקראה בגרסה קודמת: הבלוקים כולם שמורים ב-inserts)
  // picked: שכבות שנבחרו ביד כשכבות עצים (plan.treeLayers), בנוסף לזיהוי האוטומטי: "שכבה", או "שכבה<TAB>בלוק" לסמל אחד מתוכה
  function surveyorTrees(g, block, picked) {
    const ins = g.inserts || {}, names = new Set(Object.keys(ins).filter(n => TREE_BLOCK_RE.test(n)));
    const b = block == null ? g.treeBlock : block;
    if (b && !NOT_TREE_RE.test(b)) names.add(b); // מדידה ישנה: נשמר בה 1502 (נקודות גובה) כבלוק העצים
    const out = [], seen = new Set(), near = new Set();
    // אותו עץ פעמיים (נקודה ועיגול באותו מקום, או בלוק עץ שגם בשכבת עצים): נספר פעם אחת
    const cell = (x, y) => Math.round(x * 20) + ',' + Math.round(y * 20);
    const push = r => {
      if (r[0] && seen.has(r[0])) return;
      const c = cell(r[1], r[2]);
      if (near.has(c)) return;
      seen.add(r[0]); near.add(c);
      // מספר המודד: רק אם יש בו ספרה (בבלוק של עץ עם צמרת כתוב לפעמים "עץ")
      out.push({ h: r[0], x: r[1] + g.ox, y: r[2] + g.oy, name: /\d/.test(r[3] || '') ? r[3] : '' });
    };
    for (const n of names) for (const r of ins[n] || []) push(r);
    for (const r of g.tpts || []) push(r);
    if (picked && picked.length) {
      // סמל בשכבה שנבחרה שכבר יש במקומו עץ (מהזיהוי האוטומטי או משכבה אחרת): אותו עץ. צמרת בשכבה אחת וגזע בשכבה אחרת = עץ אחד
      const u = signUnit(g), all = picked.flatMap(n => layerSigns(g, n)).sort((a, b) => a.k - b.k || a.r - b.r);
      const C = 2 * u, grid = new Map(), hs = new Set(out.map(t => t.h));
      const put = t => { const k = Math.floor(t.x / C) + ',' + Math.floor(t.y / C); (grid.get(k) || grid.set(k, []).get(k)).push(t); };
      out.forEach(put);
      for (const c of all) {
        const R = Math.max(0.3 * u, Math.min(c.r * 0.5, 2 * u)), i0 = Math.floor(c.x / C), j0 = Math.floor(c.y / C);
        let same = null;
        for (let i = i0 - 1; i <= i0 + 1 && !same; i++) for (let j = j0 - 1; j <= j0 + 1 && !same; j++)
          same = (grid.get(i + ',' + j) || []).find(t => Math.hypot(t.x - c.x, t.y - c.y) <= R) || null;
        if (same) { if (!same.name && c.name) same.name = c.name; continue; }
        if (hs.has(c.h)) continue;
        const t = { h: c.h, x: c.x, y: c.y, name: c.name };
        hs.add(t.h); out.push(t); put(t);
      }
    }
    return out;
  }

  // ---------- שכבת עצים שנבחרה ביד (1.290) ----------
  // ori: "לפעמים יש כל מיני שכבות שהמודדים שמים וזה משתנה". הסמלים שבשכבה אחת: [{h, x, y, name, k, r}] בקואורדינטות השרטוט.
  // לפי הסדר: בלוקים, נקודות ועיגולים של השכבה; אם אין, אותם דברים בתוך בלוק; אם אין, קווים שמציירים סמל (צמרת מפורקת, DWF); אם אין, כיתוב
  const signUnit = g => g.upm || g.lu || 1; // כמה יחידות של השרטוט הן מטר, לגודל הסמלים
  function layerSigns(g, key) {
    const [name, blk] = key.split('\t'), bi = blk == null ? -1 : (g.lpb || []).findIndex(b => b[0] === blk);
    if (blk != null && bi < 0) return [];
    const l = (g.layers || []).findIndex(L => L[0] === name);
    if (l < 0) return [];
    const u = signUnit(g), num = s => /\d/.test(s || '') ? s : '';
    // מזהה קבוע לסמל בלי מזהה בקובץ: לפי המקום בקובץ המקורי (לא משתנה כשהמדידה ממוקמת לפי נ"צ, g.geo)
    const inv = g.geo ? geoInv(g.geo) : null;
    const hid = (x, y) => { const q = inv ? geoAp(inv, x, y) : [x, y]; return 'L:' + name + ':' + q[0].toFixed(1) + ',' + q[1].toFixed(1); };
    const mk = (h, x, y, nm, k, r) => { const X = x + (g.ox || 0), Y = y + (g.oy || 0); return { h: h || hid(X, Y), x: X, y: Y, name: num(nm), k, r }; };
    const mine = (g.lp || []).filter(r => r[4] === l && (blk == null || r[7] === bi));
    const top = mine.filter(r => r[5] < 10), use = top.length ? top : mine;
    if (use.length) return use.map(r => mk(r[0], r[1], r[2], r[3], r[5] % 10, r[6] || 0));
    if (blk != null) return [];
    const syms = clusterPaths(g, l, u);
    if (syms.length) return syms.map(b => mk('', (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, '', 3, Math.max(b[2] - b[0], b[3] - b[1]) / 2));
    // רק כיתוב בשכבה: שורות צמודות (מין, קוטר, מספר) הן עץ אחד, והמספר = שורה שהיא רק מספר שלם
    const out = [];
    for (const t of (g.texts || []).filter(t => t[10] === l)) {
      const same = out.find(o => Math.abs(o.tx - t[0]) < t[2] * 3 && Math.abs(o.ty - t[1]) < t[2] * 1.8);
      const nm = /^\s*\d{1,5}[א-תA-Za-z]?\s*$/.test(t[4]) ? String(t[4]).trim() : '';
      if (same) { same.ty = t[1]; if (!same.name) same.name = nm; continue; }
      out.push(Object.assign(mk('', t[0], t[1], nm, 4, 0), { tx: t[0], ty: t[1] }));
    }
    return out.map(o => ({ h: o.h, x: o.x, y: o.y, name: o.name, k: o.k, r: o.r }));
  }
  // קווים ומילויים של שכבה -> מלבן לכל סמל. שני קווים הם אותו סמל כשקצה של אחד נוגע בקצה של השני, או כשהמרכז של אחד בתוך השני
  // (צמרות של עצים שכנים שרק נושקות נשארות נפרדות). קו ארוך מ-30 מ' או קו ישר בודד הוא לא סמל של עץ
  function clusterPaths(g, l, u) {
    const MAX = 30 * u, TOL = 0.03 * u, it = [];
    const addFlat = (a, line) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < a.length; i += 2) { if (a[i] < x0) x0 = a[i]; if (a[i] > x1) x1 = a[i]; if (a[i + 1] < y0) y0 = a[i + 1]; if (a[i + 1] > y1) y1 = a[i + 1]; }
      if (x1 - x0 > MAX || y1 - y0 > MAX || !(x1 >= x0)) return;
      it.push({ b: [x0, y0, x1, y1], line, e: [[a[0], a[1]], [a[a.length - 2], a[a.length - 1]]], s: Math.max(x1 - x0, y1 - y0) });
    };
    (g.pl || []).forEach((k, i) => { if (k === l) addFlat(g.paths[i], g.paths[i].length === 4); });
    (g.fll || []).forEach((k, i) => { if (k === l && g.fills[i][1]) addFlat(g.fills[i][1], false); });
    if (!it.length || it.length > 200000) return [];
    const par = it.map((_, i) => i);
    const root1 = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    const join = (a, b) => { a = root1(a); b = root1(b); if (a !== b) par[a] = b; };
    const ends = new Map();
    it.forEach((p, i) => { for (const q of p.e) {
      const a = Math.round(q[0] / TOL), b = Math.round(q[1] / TOL);
      for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) { const j = ends.get((a + da) + ',' + (b + db)); if (j != null) join(i, j); }
      ends.set(a + ',' + b, i);
    } });
    const C = 2 * u, grid = new Map(), mid = p => [(p.b[0] + p.b[2]) / 2, (p.b[1] + p.b[3]) / 2];
    it.forEach((p, i) => { const m = mid(p), k = Math.floor(m[0] / C) + ',' + Math.floor(m[1] / C); (grid.get(k) || grid.set(k, []).get(k)).push(i); });
    it.forEach((p, i) => {
      for (let a = Math.floor(p.b[0] / C); a <= Math.floor(p.b[2] / C); a++) for (let b = Math.floor(p.b[1] / C); b <= Math.floor(p.b[3] / C); b++)
        for (const j of grid.get(a + ',' + b) || []) { const m = mid(it[j]); if (j !== i && m[0] >= p.b[0] && m[0] <= p.b[2] && m[1] >= p.b[1] && m[1] <= p.b[3]) join(i, j); }
    });
    const cl = new Map();
    it.forEach((p, i) => {
      const r = root1(i), c = cl.get(r);
      if (!c) cl.set(r, { b: p.b.slice(), n: 1, line: p.line });
      else { c.n++; c.b = [Math.min(c.b[0], p.b[0]), Math.min(c.b[1], p.b[1]), Math.max(c.b[2], p.b[2]), Math.max(c.b[3], p.b[3])]; }
    });
    return [...cl.values()].filter(c => !(c.n === 1 && c.line) && c.b[2] - c.b[0] <= MAX && c.b[3] - c.b[1] <= MAX).map(c => c.b);
  }
  // כל השכבות לחלון הבחירה: [{key, name, color, n, auto, mark, subs}]. n = כמה סמלים, auto = כבר מזוהה לבד (כמעט כל הסמלים הם עצי המודד),
  // subs = הבלוקים שבשכבה כשיש בה כמה סוגים (שכבת נקודות כללית: 86 נקודות גובה ו-6 עצים, ori אשר 14), mark = מה שהמודד כתב בבלוק
  function treeLayerChoices(g, block) {
    const auto = surveyorTrees(g, block), ids = new Set(auto.map(t => t.h).filter(Boolean)), cell = v => Math.floor(v / (signUnit(g) * 0.1)), has = new Set();
    for (const t of auto) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) has.add((cell(t.x) + i) + ',' + (cell(t.y) + j));
    const one = key => {
      const c = layerSigns(g, key), hit = c.filter(t => ids.has(t.h) || has.has(cell(t.x) + ',' + cell(t.y))).length;
      return { key, n: c.length, auto: c.length > 0 && hit / c.length >= 0.8 };
    };
    const lpb = g.lpb || [], kinds = new Map();
    for (const r of g.lp || []) { if (!kinds.has(r[4])) kinds.set(r[4], new Set()); kinds.get(r[4]).add(r[5] % 10 === 0 ? r[7] : -1); }
    return (g.layers || []).map(([name, color], i) => {
      const k = [...(kinds.get(i) || [])], bl = k.filter(b => b >= 0);
      const subs = k.length > 1 ? bl.map(b => Object.assign(one(name + '\t' + lpb[b][0]), { name: lpb[b][0], mark: lpb[b][1] })).filter(x => x.n).sort((a, b) => b.n - a.n) : [];
      return Object.assign(one(name), { name, color, subs, mark: k.length === 1 && bl.length ? lpb[bl[0]][1] : '' });
    }).filter(L => L.n);
  }
  // אזור העבודה של השרטוט: הקבוצה הגדולה של הנקודות, 2%-98% ממנה.
  // ב-223-138-4-1a (קו מים) היו באותו מודל גם גיליונות במרחק 60-500 ק"מ, והמסך נפתח על כל הארץ, ריק
  // מקבצים לרשת (1/16 מהרוחב), מתחילים מהקבוצה הגדולה ומצרפים כל מה שקרוב אליה, וחוזרים על מה שנשאר
  function workArea(xs, ys) {
    const n = xs.length, step = Math.max(1, Math.ceil(n / 200000)); // מדידה ענקית: מדגם
    let idx = []; for (let i = 0; i < n; i += step) if (Number.isFinite(xs[i]) && Number.isFinite(ys[i])) idx.push(i);
    const pc = (a, f) => a.length ? a[Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * f)))] : 0;
    const box = ix => {
      const X = ix.map(i => xs[i]).sort((a, b) => a - b), Y = ix.map(i => ys[i]).sort((a, b) => a - b), c = ix.length > 50 ? 0.02 : 0;
      return [pc(X, c), pc(Y, c), pc(X, 1 - c), pc(Y, 1 - c)];
    };
    for (let it = 0; it < 4 && idx.length > 50; it++) {
      const b = box(idx), cell = Math.max(b[2] - b[0], b[3] - b[1]) / 16;
      if (!(cell > 0)) break;
      const grid = new Map();
      for (const i of idx) { const k = Math.floor(xs[i] / cell) + ',' + Math.floor(ys[i] / cell); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
      // קבוצות מחוברות ברשת, כל אחת עם המלבן שלה
      const seen = new Set(), comps = [];
      for (const k0 of grid.keys()) {
        if (seen.has(k0)) continue;
        seen.add(k0);
        const st = [k0], comp = { ix: [], b: [Infinity, Infinity, -Infinity, -Infinity] };
        while (st.length) {
          const k = st.pop(), [a, c] = k.split(',').map(Number);
          for (const i of grid.get(k)) comp.ix.push(i);
          comp.b = [Math.min(comp.b[0], a * cell), Math.min(comp.b[1], c * cell), Math.max(comp.b[2], (a + 1) * cell), Math.max(comp.b[3], (c + 1) * cell)];
          for (let da = -1; da <= 1; da++) for (let dc = -1; dc <= 1; dc++) {
            const m = (a + da) + ',' + (c + dc);
            if (grid.has(m) && !seen.has(m)) { seen.add(m); st.push(m); }
          }
        }
        comps.push(comp);
      }
      if (comps.length < 2) break;
      // מהקבוצה הגדולה מצרפים כל קבוצה שקרובה אליה יותר מהגודל שלה (קו ארוך שנקטע, עצים פזורים).
      // נשאר בחוץ רק מה שרחוק באמת: גיליון או העתק שמצוירים במרחק של קילומטרים
      comps.sort((p, q) => q.ix.length - p.ix.length);
      const keep = comps[0], bb = keep.b.slice(), rest = comps.slice(1);
      let ix = keep.ix.slice(), grew = true;
      while (grew) {
        grew = false;
        const size = Math.max(bb[2] - bb[0], bb[3] - bb[1], cell);
        for (let j = rest.length - 1; j >= 0; j--) {
          const q = rest[j].b, gap = Math.max(q[0] - bb[2], bb[0] - q[2], q[1] - bb[3], bb[1] - q[3], 0);
          if (gap > size) continue;
          for (const i of rest[j].ix) ix.push(i);
          bb[0] = Math.min(bb[0], q[0]); bb[1] = Math.min(bb[1], q[1]); bb[2] = Math.max(bb[2], q[2]); bb[3] = Math.max(bb[3], q[3]);
          rest.splice(j, 1); grew = true;
        }
      }
      if (!rest.length) break;
      const best = ix;
      idx = best;
    }
    return box(idx);
  }
  // אזור העבודה של גאומטריה שמורה (יחסית ל-ox/oy). גם למדידות שנקראו לפני התיקון, בלי לקרוא את ה-DWG שוב
  function workView(g) {
    if (!g || g.image || !g.paths || !g.paths.length) return g && g.view;
    if (g._wv) return g._wv;
    const xs = [], ys = [], tr = (g.treeBlock && g.inserts && g.inserts[g.treeBlock]) || [];
    for (const r of tr) { xs.push(r[1]); ys.push(r[2]); }
    if (xs.length < 2) for (const r of g.tpts || []) { xs.push(r[1]); ys.push(r[2]); }
    if (xs.length < 2) { xs.length = 0; ys.length = 0; for (const p of g.paths) for (let j = 0; j + 1 < p.length; j += 2) { xs.push(p[j]); ys.push(p[j + 1]); } }
    const v = workArea(xs, ys);
    Object.defineProperty(g, '_wv', { value: v, enumerable: false }); // לא נשמר ב-JSON
    return v;
  }
  const toLL = (x, y) => { const p = root.proj4(ITM, 'WGS84', [x, y]); return [p[1], p[0]]; };
  const fromLL = (lat, lon) => root.proj4('WGS84', ITM, [lon, lat]);

  // נ"צ שהוקלד: רשת ישראל החדשה (238803 741849), גוגל (32.7699, 35.4097), מעלות דקות שניות (32°46'11.6"N 35°24'35.1"E)
  // או קישור של גוגל מפות. מחזיר { X, Y, lat, lon, kind: 'itm' | 'll' } או null
  const inItm = (x, y) => x > 100000 && x < 300000 && y > 350000 && y < 820000;
  const inIL = (lat, lon) => lat > 29 && lat < 34 && lon > 34 && lon < 36.5;
  function parseCoord(text) {
    let t = String(text || '').trim();
    if (!t) return null;
    const url = t.match(/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || t.match(/[?&](?:q|query|ll|destination)=(-?\d+\.\d+)(?:,|%2C)\s*\+?(-?\d+\.\d+)/i);
    if (url) t = url[1] + ',' + url[2];
    const ll = (a, b) => { const lat = Math.min(a, b), lon = Math.max(a, b); if (!inIL(lat, lon)) return null; const w = fromLL(lat, lon); return { X: w[0], Y: w[1], lat, lon, kind: 'll' }; };
    // מעלות, דקות ושניות (או מעלות ודקות עשרוניות)
    if (/[°º'′"″]|\d\s*[NSEWnsew]\b/.test(t)) {
      const parts = t.split(/(?<=[NSEWnsew])\s*[,;]?\s*|\s*[,;]\s*/).filter(Boolean);
      const dms = q => { const n = (q.match(/\d+(?:\.\d+)?/g) || []).map(Number); if (!n.length) return NaN; return n[0] + (n[1] || 0) / 60 + (n[2] || 0) / 3600; };
      if (parts.length >= 2) { const r = ll(dms(parts[0]), dms(parts[1])); if (r) return r; }
      const n = (t.match(/\d+(?:\.\d+)?/g) || []).map(Number);
      if (n.length === 6) { const r = ll(n[0] + n[1] / 60 + n[2] / 3600, n[3] + n[4] / 60 + n[5] / 3600); if (r) return r; }
      if (n.length === 4) { const r = ll(n[0] + n[1] / 60, n[2] + n[3] / 60); if (r) return r; }
    }
    const n = (t.replace(/(\d),(\d{3})(?!\d)/g, '$1$2').match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    if (n.length !== 2) return null;
    const [a, b] = n;
    if (inItm(a, b)) return { X: a, Y: b, lat: toLL(a, b)[0], lon: toLL(a, b)[1], kind: 'itm' };
    if (inItm(b, a)) return { X: b, Y: a, lat: toLL(b, a)[0], lon: toLL(b, a)[1], kind: 'itm' };
    return ll(a, b);
  }

  // ---------- גיליון "מדידה" באקסל ----------
  // גובה המספרים בשרטוט (מטר), כמו טקסט המודד (0.5 מ' = 2 מ"מ בקנה מידה 1:250)
  const TXT_H = 0.5, MARK_R = 0.45;
  // מיקום המספר של כל עץ בשרטוט: ליד הנקודה במקום פנוי, ואם צפוף אז רחוק יותר (הפקודה ב-BricsCAD מותחת קו מוביל).
  // others: נקודות נוספות שאסור לכסות (עצי המודד). מחזיר Map(tree -> [x, y]) של מרכז המספר
  function layoutLabels(trees, others) {
    const occ = [];
    const box = (x, y, w, h) => ({ x, y, w, h });
    const over = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    const pts = trees.filter(t => t.px != null);
    for (const t of pts) occ.push(box(t.px - MARK_R, t.py - MARK_R, MARK_R * 2, MARK_R * 2));
    for (const o of others || []) occ.push(box(o.x - 0.2, o.y - 0.2, 0.4, 0.4));
    const DIRS = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
    const out = new Map();
    for (const t of pts) {
      const w = String(t.num || '').length * TXT_H * 0.75 + 0.2, h = TXT_H + 0.2;
      let best = null;
      for (const d of [MARK_R + 0.1, MARK_R + 0.8, MARK_R + 1.6, MARK_R + 2.6, MARK_R + 3.8]) {
        for (const [dx, dy] of DIRS) {
          const f = dx && dy ? 0.7 : 1;
          const x = dx > 0 ? t.px + d * f : dx < 0 ? t.px - d * f - w : t.px - w / 2;
          const y = dy > 0 ? t.py + d * f : dy < 0 ? t.py - d * f - h : t.py - h / 2;
          const b = box(x, y, w, h);
          let o = 0;
          for (const q of occ) if (q.self !== t) o += over(b, q);
          if (!best || o < best.o) best = { b, o };
          if (!o) break;
        }
        if (best && !best.o) break;
      }
      best.b.self = t;
      occ.push(best.b);
      out.set(t, [best.b.x + best.b.w / 2, best.b.y + best.b.h / 2]);
    }
    return out;
  }

  const SHEET_HEAD = ['מספר העץ', 'X', 'Y', 'X מספר', 'Y מספר', 'מספר המודד', 'ייעוד', 'מזהה עץ המודד', 'קוד'];
  // עצי המודד מהמדידה ששמורה במכשיר (או בגוגל דרייב), כדי שהמספרים לא יכסו אותם
  async function othersFor(survey) {
    try {
      const p = survey.plan;
      if (!p || !root.DB) return [];
      let d = await root.DB.getPhoto('plan:' + p.id);
      if (!(d && d.geom) && p.odGeoId && root.OD) {
        const blob = await root.OD.download(p.odGeoId);
        if (blob) { d = { id: 'plan:' + p.id, geom: JSON.parse(await blob.text()) }; await root.DB.putPhoto(d); }
      }
      if (!(d && d.geom)) return [];
      const used = new Set(survey.trees.map(t => t.pref).filter(Boolean));
      return surveyorTrees(d.geom, p.treeBlock).filter(o => !used.has(o.h));
    } catch (_) { return []; }
  }
  // הגיליון עצמו (XML). עמודה G = הייעוד מעמודה BC בגיליון "סקר" לפי מספר העץ, כך שהפקודה ב-BricsCAD קוראת גיליון אחד
  // עצים (עם מיקום ומספר) ותחומים בקואורדינטות של המדידה (שרטוט על דף: לפי קנה המידה או הכיול), ומקום המספר של כל עץ.
  // משותף לגיליון "מדידה" ולקובץ הנתונים של BricsCAD (1.95.0)
  // רשומה של תחום (פוליגון, t.polyId) היא לא עץ: לא נכנסת כסימון עץ לגיליון "מדידה" ול-BricsCAD, רק התחום עצמו (ori, 1.108.1)
  // גם רשומה ששמה כשם של תחום (P256) ולא קושרה אליו היא התחום, לא עץ (ori, 1.108.3)
  const polyNames = survey => new Set((survey.planPolys || []).map(p => String(p.name || '').trim().toUpperCase()).filter(Boolean));
  const isPolyRec = (t, names) => !!t.polyId || names.has(String(t.num || '').trim().toUpperCase());
  async function placed(survey, keep) {
    const W = (x, y) => world(survey.plan, x, y), names = polyNames(survey);
    const trees = root.Core.sortTrees(survey.trees.filter(t => t.px != null && !isPolyRec(t, names) && String(t.num || '').trim() && (!keep || keep(t))))
      .map(t => { const w = W(t.px, t.py); return Object.assign({}, t, { px: w[0], py: w[1], src: t }); });
    const polys = (survey.planPolys || []).filter(p => p.pts && p.pts.length >= 3).map(p => Object.assign({}, p, { pts: p.pts.map(q => W(q[0], q[1])) }));
    const lab = trees.length ? layoutLabels(trees, await othersFor(survey)) : new Map();
    return { trees, polys, lab };
  }
  async function sheetXml(survey) {
    const { trees, polys, lab } = await placed(survey);
    if (!trees.length && !polys.length) return null;
    const esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const col = i => String.fromCharCode(65 + i);
    const tcell = (c, r, v) => v ? `<c r="${c}${r}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>` : '';
    const cell = (i, r, v) => v == null || v === '' ? '' : typeof v === 'number'
      ? `<c r="${col(i)}${r}"><v>${v}</v></c>` : `<c r="${col(i)}${r}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    const rows = [`<row r="1">${SHEET_HEAD.map((t, i) => cell(i, 1, t)).join('')}${tcell('J', 1, 'תחום')}${tcell('K', 1, 'נקודות התחום (X,Y;X,Y;...)')}${tcell('L', 1, 'קוד ייעוד התחום')}</row>`];
    const r3 = v => Math.round(v * 1000) / 1000;
    // תחומים בעמודות J:K, באותן שורות (שורה 2 והלאה)
    const n = Math.max(trees.length, polys.length);
    for (let i = 0; i < n; i++) {
      const r = i + 2, t = trees[i], p = polys[i];
      let x = '';
      if (t) {
        const num = String(t.num).trim(), L = lab.get(t);
        x += cell(0, r, /^\d+$/.test(num) ? Number(num) : num) + cell(1, r, r3(t.px)) + cell(2, r, r3(t.py)) +
          cell(3, r, r3(L[0])) + cell(4, r, r3(L[1])) + cell(5, r, t.pname || '') +
          `<c r="G${r}" t="str"><f>IFERROR(""&amp;INDEX('סקר'!$BC:$BC,MATCH(A${r},'סקר'!$B:$B,0)),"")</f><v></v></c>` +
          cell(7, r, t.pref || '') +
          // קוד הייעוד (לפקודה ב-BricsCAD): 1 לא נדרש ברישיון, 2 העתקה, 3 שימור, 4 כריתה, 0 בלי. באותו סדר כמו הצבעים באקסל
          `<c r="I${r}"><f>IF(G${r}="",0,IF(ISNUMBER(SEARCH("לא נדרש ברישיון",G${r})),1,IF(ISNUMBER(SEARCH("העתקה",G${r})),2,IF(ISNUMBER(SEARCH("שימור",G${r})),3,IF(ISNUMBER(SEARCH("כריתה",G${r})),4,0)))))</f><v>0</v></c>`;
      }
      // L = קוד הייעוד של התחום (לפי הרשומה שלו בגיליון "סקר", למשל P256): צבע המשולשים ב-BricsCAD (ori, 1.108.5)
      if (p) x += tcell('J', r, p.name || 'תחום ' + (i + 1)) + tcell('K', r, p.pts.map(q => r3(q[0]) + ',' + r3(q[1])).join(';')) +
        `<c r="L${r}"><f>IFERROR(IF(INDEX('סקר'!$BC:$BC,MATCH(J${r},'סקר'!$B:$B,0))="",0,IF(ISNUMBER(SEARCH("לא נדרש ברישיון",INDEX('סקר'!$BC:$BC,MATCH(J${r},'סקר'!$B:$B,0)))),1,IF(ISNUMBER(SEARCH("העתקה",INDEX('סקר'!$BC:$BC,MATCH(J${r},'סקר'!$B:$B,0)))),2,IF(ISNUMBER(SEARCH("שימור",INDEX('סקר'!$BC:$BC,MATCH(J${r},'סקר'!$B:$B,0)))),3,IF(ISNUMBER(SEARCH("כריתה",INDEX('סקר'!$BC:$BC,MATCH(J${r},'סקר'!$B:$B,0)))),4,0))))),0)</f><v>0</v></c>`;
      rows.push(`<row r="${r}">${x}</row>`);
    }
    const widths = [10, 13, 13, 13, 13, 12, 18, 14, 6, 14, 60, 8];
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<cols>' + widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>' +
      '<sheetData>' + rows.join('') + '</sheetData></worksheet>';
  }
  // מוסיף את הגיליון לקובץ האקסל (JSZip פתוח)
  async function addSheet(zip, survey) {
    const xml = await sheetXml(survey);
    if (!xml) return false;
    const nums = Object.keys(zip.files).map(f => /^xl\/worksheets\/sheet(\d+)\.xml$/.exec(f)).filter(Boolean).map(m => +m[1]);
    const n = Math.max(0, ...nums) + 1, path = `worksheets/sheet${n}.xml`;
    zip.file('xl/' + path, xml);
    let wb = await zip.file('xl/workbook.xml').async('string');
    const id = Math.max(0, ...[...wb.matchAll(/sheetId="(\d+)"/g)].map(m => +m[1])) + 1;
    wb = wb.replace('</sheets>', `<sheet name="מדידה" sheetId="${id}" r:id="rIdPlan"/></sheets>`);
    zip.file('xl/workbook.xml', wb);
    let rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    rels = rels.replace('</Relationships>', `<Relationship Id="rIdPlan" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="${path}"/></Relationships>`);
    zip.file('xl/_rels/workbook.xml.rels', rels);
    let ct = await zip.file('[Content_Types].xml').async('string');
    ct = ct.replace('</Types>', `<Override PartName="/xl/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
    zip.file('[Content_Types].xml', ct);
    return true;
  }

  // ---------- גאומטריה ----------
  function centroid(pts) {
    let x = 0, y = 0;
    for (const p of pts) { x += p[0]; y += p[1]; }
    return [x / pts.length, y / pts.length];
  }
  function inside(pt, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }

  // קובץ DXF עם הסימונים מהשטח (עצים, מספרים, תחומים, קו כחול), לפתיחה או להכנסה (Insert/Xref) ב-BricsCAD.
  // הקואורדינטות כמו במדידה (רשת ישראל, או השרטוט אחרי כיול). השכבות כמו בפקודת TREES
  const TREE_BLOCK = 'trees', XD_APP = 'TREESURVEY';
  function markupDxf(survey) {
    const plan = survey.plan || {};
    const W = (x, y) => itmOf(plan, x, y) || (isPaper(plan) ? world(plan, x, y) : [x, y]);
    const out = [];
    const put = (...kv) => { for (let i = 0; i < kv.length; i += 2) out.push(String(kv[i]), String(kv[i + 1])); };
    const enc = str => String(str).replace(/[^\x20-\x7e]/g, c => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
    const f = v => (Math.round(v * 1000) / 1000).toFixed(3);
    const layers = new Map([[NO_STATUS.layer, NO_STATUS.aci], ...STATUSES.map(x => [x.layer, x.aci]), ['TREES_NUM', 7], ['TREES_BOX', 7], ['TREES_POLY', 6], ['TREES_KAV_KACHOL', 5], ['TREES_REF', 8]]);
    // ori (1.112.3): הקובץ נפתח ממורכז על הסימונים (בלי זום על הכל): גבולות השרטוט ומבט פעיל סביב כל הנקודות
    const ext = [];
    for (const t of survey.trees || []) if (t.px != null) ext.push(W(t.px, t.py));
    for (const p of survey.planPolys || []) for (const q of p.pts || []) ext.push(W(q[0], q[1]));
    if (survey.planBound && survey.planBound.pts) for (const q of survey.planBound.pts) ext.push(W(q[0], q[1]));
    const xs = ext.map(q => q[0]).filter(isFinite), ys = ext.map(q => q[1]).filter(isFinite);
    const bb = xs.length ? [Math.min(...xs) - 3, Math.min(...ys) - 3, Math.max(...xs) + 3, Math.max(...ys) + 3] : null;
    put(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 6);
    if (bb) put(9, '$EXTMIN', 10, f(bb[0]), 20, f(bb[1]), 30, 0, 9, '$EXTMAX', 10, f(bb[2]), 20, f(bb[3]), 30, 0,
      9, '$LIMMIN', 10, f(bb[0]), 20, f(bb[1]), 9, '$LIMMAX', 10, f(bb[2]), 20, f(bb[3]));
    put(0, 'ENDSEC');
    put(0, 'SECTION', 2, 'TABLES');
    if (bb) {
      const w = bb[2] - bb[0], hgt = bb[3] - bb[1], asp = 1.6;
      put(0, 'TABLE', 2, 'VPORT', 70, 1, 0, 'VPORT', 2, '*ACTIVE', 70, 0, 10, 0, 20, 0, 11, 1, 21, 1,
        12, f((bb[0] + bb[2]) / 2), 22, f((bb[1] + bb[3]) / 2), 13, 0, 23, 0, 14, 1, 24, 1, 15, 1, 25, 1,
        16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0, 40, f(Math.max(hgt, w / asp) * 1.1), 41, asp, 42, 50, 43, 0, 44, 0, 50, 0, 51, 0,
        71, 0, 72, 100, 73, 1, 74, 3, 75, 0, 76, 0, 77, 0, 78, 0, 0, 'ENDTAB');
    }
    put(0, 'TABLE', 2, 'LAYER', 70, layers.size);
    for (const [n, c] of layers) put(0, 'LAYER', 2, n, 70, 0, 62, c, 6, 'CONTINUOUS');
    put(0, 'ENDTAB');
    // זיהוי (XDATA של TREESURVEY, כמו בפקודה TREES): כך TREES מזהה את הסימונים גם אחרי שהועתקו והוזזו לשרטוט אחר
    put(0, 'TABLE', 2, 'APPID', 70, 2, 0, 'APPID', 2, 'ACAD', 70, 0, 0, 'APPID', 2, XD_APP, 70, 0, 0, 'ENDTAB', 0, 'ENDSEC');
    // כל עץ הוא בלוק בשם trees (ori: ב-BricsCAD אפשר לבחור את כולם או להחליף את הסמל). העיגול בשכבה 0, אז הצבע לפי שכבת העץ
    put(0, 'SECTION', 2, 'BLOCKS', 0, 'BLOCK', 8, '0', 2, TREE_BLOCK, 70, 0, 10, 0, 20, 0, 30, 0, 3, TREE_BLOCK,
      0, 'CIRCLE', 8, '0', 10, 0, 20, 0, 30, 0, 40, 0.5, 0, 'ENDBLK', 8, '0', 0, 'ENDSEC');
    put(0, 'SECTION', 2, 'ENTITIES');
    // הערך השלישי = מזהה הסקר (1.111.0): TREES מזהה ממנו את הסקר של הסימונים שהועתקו לשרטוט, בלי אקסל ובלי לבחור קובץ
    const sid = enc(survey.id || '');
    const xd = id => { if (id) { put(1001, XD_APP, 1000, enc(id[0]), 1000, id[1]); if (sid) put(1000, sid); } };
    const text = (lay, x, y, h, str, id) => { put(0, 'TEXT', 8, lay, 10, f(x), 20, f(y), 30, 0, 40, h, 1, enc(str), 72, 1, 11, f(x), 21, f(y), 31, 0); xd(id); };
    const poly = (lay, pts, closed, id) => {
      put(0, 'POLYLINE', 8, lay, 66, 1, 70, closed ? 1 : 0); xd(id);
      for (const q of pts) put(0, 'VERTEX', 8, lay, 10, f(q[0]), 20, f(q[1]), 30, 0);
      put(0, 'SEQEND', 8, lay);
    };
    const pNames = polyNames(survey);
    for (const t of survey.trees || []) {
      if (t.px == null || isPolyRec(t, pNames)) continue;
      const [x, y] = W(t.px, t.py);
      const lay = t.ref ? 'TREES_REF' : statusOf(root.Construction ? root.Construction.statusOf(t, root.Construction.settingsOf(survey)) : t.status).layer;
      // "לא להתייחסות" לא באקסל, אז בלי זיהוי (אחרת TREES ימחק אותם)
      const num = String(t.num || '').trim(), id = r => num && !t.ref ? [num, r] : null;
      put(0, 'INSERT', 8, lay, 2, TREE_BLOCK, 10, f(x), 20, f(y), 30, 0); xd(id('ring'));
      // עץ שנוסף במקום בלי עץ של המודד: ריבוע סביבו, כמו בפקודת TREES
      if (!t.pref) poly('TREES_BOX', [[x - 0.8, y - 0.8], [x + 0.8, y - 0.8], [x + 0.8, y + 0.8], [x - 0.8, y + 0.8]], true, id('box'));
      if (num) text('TREES_NUM', x + 1.1, y + 0.6, 0.6, num, id('num'));
    }
    for (const p of survey.planPolys || []) {
      if (!p.pts || p.pts.length < 3) continue;
      const pts = p.pts.map(q => W(q[0], q[1]));
      const aname = p.name || '';
      poly(p.ref ? 'TREES_REF' : 'TREES_POLY', pts, true, p.ref ? null : [aname, 'area']);
      const tr = (survey.trees || []).find(t => t.polyId === p.id);
      const c = pts.reduce((a, q) => [a[0] + q[0] / pts.length, a[1] + q[1] / pts.length], [0, 0]);
      // בלי עברית (גופני SHX מציגים אותה הפוך): P1 (20)
      const name = [(tr && tr.num) || (/^[\x20-\x7e]+$/.test(p.name || '') ? p.name : ''), tr && tr.qty ? '(' + tr.qty + ')' : ''].filter(Boolean).join(' ');
      if (name) text('TREES_POLY', c[0], c[1], 0.7, name, p.ref ? null : [name, 'areaname']);
    }
    if (survey.planBound && survey.planBound.pts) poly('TREES_KAV_KACHOL', survey.planBound.pts.map(q => W(q[0], q[1])), true);
    put(0, 'ENDSEC', 0, 'EOF');
    return out.join('\r\n') + '\r\n';
  }

  root.Plan = { markupDxf, workArea, workView, ITM, STATUSES, NO_STATUS, statusOf, parseFile, parseFileBg, filePages, extract, FORMATS, world, fromWorld, upm, calibrate, itmOf, isPaper, geoTransform, geoSync, geoMul, geoInv, geoAp, geoPoints, tableXY, surveyorTrees, layerSigns, treeLayerChoices, decodeHeb, hebOrder, hebLgs, ACI, toLL, fromLL, parseCoord, layoutLabels, placed, sheetXml, addSheet, centroid, inside, loadLib };
})(typeof self !== 'undefined' ? self : globalThis);
