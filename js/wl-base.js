// עבודה לפי רשימה (1.96.0): ייבוא רשימת מוסדות מאקסל (למשל רשימת המעונות מהלקוח), עריכת התאים באפליקציה,
// שיוך עמודות לשדות הסקר (שם, רחוב, עיר, סמל מוסד, מנהל/ת), ופתיחת סקר משורה ברשימה.
// לפני פתיחה מחפשים סקר קודם באותו מקום (באפליקציה ובארכיון בגוגל דרייב), כדי להתחיל מהסקר של השנה שעברה.
// הרשימות נשמרות בטאבלט (KV workLists) ובקובץ "רשימות עבודה.json" בתיקיית הגיבוי, כך שהן זהות בטלפון ובטאבלט
// wl-base.js: עזרים, גרירה בלחיצה ארוכה, אחסון וסנכרון, קריאת קובץ
'use strict';
  // כל קובצי wl-*.js חולקים שמות גלובליים (כמו app-*.js). $ ו-uid מוגדרים ב-app-base.js
  const root = window;
  const U = () => App.ui;
  const FILE = 'רשימות עבודה.json';

  // (1.169, ori) גרירת סימן במפה רק אחרי לחיצה ארוכה (חצי שנייה בלי להזיז את האצבע). נגיעה רגעית
  // תוך כדי הזזת המפה לא גוררת את הסימן; הקשה רגילה עדיין פותחת אותו. בסוף הגרירה נשלח 'dragend' כרגיל
  const HOLD_MS = 500, HOLD_TOL = 8;
  function holdDrag(mk) {
    mk._hold = true;
    mk.on('add', () => { const map = mk._map; if (map && !map._holdOn) holdSetup(map); });
    return mk;
  }
  function holdSetup(map) {
    map._holdOn = true;
    const box = map.getContainer();
    let st = null, eat = false;
    const pt = e => map.mouseEventToContainerPoint(e);
    const end = () => {
      if (!st) return;
      clearTimeout(st.t);
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('pointercancel', up, true);
      const s = st; st = null;
      if (s.on) {
        if (s.mk._icon) s.mk._icon.classList.remove('wl-lift');
        map.dragging.enable();
        eat = true; setTimeout(() => { eat = false; }, 400); // לא לפתוח את החלון בשחרור
        if (s.moved) s.mk.fire('dragend', { distance: 1 });
      }
    };
    const move = e => {
      if (!st || e.pointerId !== st.id) return;
      const p = pt(e);
      if (!st.on) { if (p.distanceTo(st.p0) > HOLD_TOL) end(); return; } // זז לפני הזמן = הזזת מפה
      e.preventDefault(); e.stopPropagation();
      st.moved = true;
      st.mk.setLatLng(map.containerPointToLatLng(st.m0.add(p.subtract(st.p0))));
      st.mk.fire('drag');
    };
    const up = e => { if (st && e.pointerId === st.id) end(); };
    box.addEventListener('pointerdown', e => {
      end();
      if (e.isPrimary === false || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const icon = e.target.closest && e.target.closest('.leaflet-marker-icon');
      if (!icon) return;
      let mk = null;
      map.eachLayer(x => { if (x._hold && x._icon === icon) mk = x; });
      if (!mk) return;
      st = { mk, id: e.pointerId, p0: pt(e), m0: map.latLngToContainerPoint(mk.getLatLng()), on: false, moved: false };
      st.t = setTimeout(() => {
        if (!st) return;
        st.on = true;
        map.dragging.disable(); // המפה לא זזה בזמן גרירת הסימן
        mk.closePopup();
        if (mk._icon) mk._icon.classList.add('wl-lift');
        try { navigator.vibrate && navigator.vibrate(30); } catch (_) {}
      }, HOLD_MS);
      document.addEventListener('pointermove', move, true);
      document.addEventListener('pointerup', up, true);
      document.addEventListener('pointercancel', up, true);
    }, true);
    box.addEventListener('click', e => { if (eat && e.target.closest && e.target.closest('.leaflet-marker-icon')) { eat = false; e.stopPropagation(); e.preventDefault(); } }, true);
    box.addEventListener('contextmenu', e => { if (st || (e.target.closest && e.target.closest('.leaflet-marker-icon'))) e.preventDefault(); }, true);
  }

  // "מפקח/ת עבודה", "מפקחי עבודה", "מפקח העבודה" (לא "מפקח חשמל" / "מפקח בדק בית")
  const SUP_RE = /מפקח\S*\s*ה?עבודה/, OLD_KABAT_RE = /^\s*ה?קב["״'׳]?ט(ים)?\s*$/;
  // שדות הסקר שאפשר לשייך להם עמודה. prev: כשפותחים על בסיס סקר קודם, הערך מהסקר הקודם נשאר (כבוי כברירת מחדל: הפרטים מהרשימה)
  const FIELDS = [
    { key: 'siteName', label: 'שם המוסד / האתר', re: /שם\s*ה?(מוסד|מעון|גן|אתר|בית\s*ספר|בי"ס)|^שם$|^מוסד|^מעון/, safetyOnly: true },
    { key: 'street', label: 'רחוב ומספר', re: /כתובת|רחוב/ },
    { key: 'city', label: 'עיר', re: /^עיר|ישוב|יישוב|רשות|^מקום$/ },
    { key: 'code', label: 'סמל מוסד', re: /סמל/, safetyOnly: true },
    { key: 'manager', label: 'מנהל/ת', re: /מנהל|אחראי|איש\s*קשר|גננ/, safetyOnly: true },
    // (1.155, ori) שכונה: תיקייה בתוך תיקיית הפרויקט בדרייב (סקרי עצים / ירושלים / גונן)
    { key: 'hood', label: 'שכונה (תיקייה בדרייב)', re: /שכונ/, safetyOnly: true },
    // (1.163, ori) מפקח עבודה: בירושלים כללי תיקייה לכל מפקח עבודה (הראשון, לפני /) בתוך תיקיית הפרויקט, ובתוכה השכונות
    // (1.280, ori: "במקום הקב"טים, שזה יהיה מפקחי עבודה") השם הפנימי נשאר kabat (שדות שמורים ברשימות ובסקרים), העמודה היא "מפקח/ת עבודה"
    { key: 'kabat', label: 'מפקח עבודה (תיקייה בדרייב, מעל השכונה)', re: SUP_RE, safetyOnly: true },
    { key: 'gush', label: 'גוש', re: /^גוש/, buildOnly: true },
    { key: 'helka', label: 'חלקה', re: /^חלק/, buildOnly: true },
  ];
  const fieldsOf = l => FIELDS.filter(f => l.type === 'construction' ? !f.safetyOnly : !f.buildOnly);
  // ימי עבודה (1.117): עמודה בשם "יום" מחלקת את הרשימה לימים (מפרידים בטבלה, צ'יפים לכל יום, ובמסלול רק התחנות של היום)
  const dayCol = l => (l.cols || []).find(c => /^יום(\s*עבודה)?$/.test(String(c.name || '').trim())) || null;
  const daysOf = l => { const c = dayCol(l); if (!c) return []; return [...new Set(l.rows.filter(r => !r.deleted).map(r => clean(r.cells[c.id])).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'he', { numeric: true })); };
  // עמודות מוסתרות (1.117): נשארות ברשימה ובשיוך לשדות, רק לא מוצגות בטבלה
  const visCols = l => (l.cols || []).filter(c => !(l.hide || []).includes(c.id));

  // ערים לזיהוי אוטומטי כשאין ברשימה עמודת עיר (בנוסף לערים מהסקרים הקודמים)
  const CITIES = ['ירושלים', 'תל אביב', 'תל אביב יפו', 'חיפה', 'ראשון לציון', 'פתח תקווה', 'אשדוד', 'נתניה', 'באר שבע', 'בני ברק', 'חולון', 'רמת גן', 'אשקלון', 'רחובות',
    'בת ים', 'בית שמש', 'כפר סבא', 'הרצליה', 'חדרה', 'מודיעין', 'מודיעין עילית', 'נצרת', 'לוד', 'רמלה', 'רעננה', 'ביתר עילית', 'רהט', 'הוד השרון', 'גבעתיים', 'קרית אתא',
    'נהריה', 'קרית גת', 'אום אל פחם', 'עפולה', 'אילת', 'יבנה', 'ראש העין', 'עכו', 'אלעד', 'רמת השרון', 'כרמיאל', 'טבריה', 'נוף הגליל', 'קרית מוצקין', 'קרית ביאליק',
    'קרית ים', 'קרית שמונה', 'קרית מלאכי', 'קרית אונו', 'קרית טבעון', 'קרית ארבע', 'קרית שמואל', 'נס ציונה', 'דימונה', 'צפת', 'שדרות', 'נתיבות', 'אופקים', 'ערד', 'בית שאן',
    'מגדל העמק', 'יקנעם', 'יקנעם עילית', 'טירת כרמל', 'נשר', 'אור עקיבא', 'אור יהודה', 'יהוד', 'גבעת שמואל', 'זכרון יעקב', 'פרדס חנה כרכור', 'פרדס חנה', 'כרכור', 'בנימינה',
    'מעלות תרשיחא', 'מעלות', 'שלומי', 'חצור הגלילית', 'חצור', 'ירוחם', 'מצפה רמון', 'קצרין', 'עתלית', 'גני תקווה', 'שוהם', 'מבשרת ציון', 'מעלה אדומים', 'אריאל', 'אפרת',
    'גבעת זאב', 'קדימה צורן', 'אבן יהודה', 'כפר יונה', 'טירה', 'טייבה', 'סח\'נין', 'שפרעם', 'עספיא', 'דלית אל כרמל', 'מגדל', 'ראש פינה', 'יבנאל', 'כפר תבור', 'כנרת',
    'גדרה', 'מזכרת בתיה', 'קרית עקרון', 'באר יעקב', 'גן יבנה', 'קציר', 'חריש', 'כפר קאסם', 'יפו'];

  const clean = v => String(v == null ? '' : v).replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  // להשוואה: בלי גרשיים, סימנים וקיצורי "רח'"/"שכ'", בלי ה"א הידיעה בתחילת מילה ארוכה
  const norm = v => clean(v).replace(/["'׳״“”‘’`]/g, '').replace(/[.,;:()\-–_/\\+]/g, ' ')
    .split(' ').filter(Boolean).filter(w => !/^(רח|רחוב|שכ|שכונת|שכונה|שיכון|שד|שדרות|דרך|כיכר)$/.test(w))
    .map(w => w.length > 3 && w[0] === 'ה' ? w.slice(1) : w).join(' ').toLowerCase();
  const hasWord = (hay, w) => !!w && (' ' + hay + ' ').includes(' ' + w + ' ');

  // ---------- אחסון וסנכרון ----------
  let cache = null;
  async function all() { if (!cache) cache = (await DB.getKV('workLists', [])) || []; return cache; }
  const live = async () => (await all()).filter(l => !l.deleted);
  const byId = async id => (await all()).find(l => l.id === id && !l.deleted) || null;
  // noUndo: שמירה של ביטול/חזרה עצמם (js/undo.js), שלא נרשמת שוב
  async function save(l, noUndo) {
    if (!noUndo && root.Undo) Undo.recordObj('wl:' + l.id, ((await DB.getKV('workLists', [])) || []).find(x => x.id === l.id), l);
    l.updated = Date.now();
    const list = await all();
    const i = list.findIndex(x => x.id === l.id);
    if (i >= 0) list[i] = l; else list.push(l);
    await DB.setKV('workLists', list);
    pushSoon();
  }
  // מיזוג: רשימה שעודכנה אחרונה קובעת את העמודות והשיוך, והשורות מתמזגות לפי זמן העדכון של כל שורה
  function mergeList(a, b) {
    if (!a) return b; if (!b) return a;
    const [n, o] = (b.updated || 0) > (a.updated || 0) ? [b, a] : [a, b];
    if (n.deleted) return n; // מחיקה שבוטלה (שמירה חדשה יותר בלי deleted) מחזירה את הרשימה
    const rows = new Map(o.rows.map(r => [r.id, r]));
    for (const r of n.rows) { const x = rows.get(r.id); rows.set(r.id, !x || (r.u || 0) >= (x.u || 0) ? keepSid(r, x) : keepSid(x, r)); }
    const order = [...n.rows.map(r => r.id), ...o.rows.map(r => r.id).filter(id => !n.rows.some(r => r.id === id))];
    const out = Object.assign({}, n, { rows: order.map(id => rows.get(id)) });
    // מסמכים (1.116.0): מתמזגים לפי מסמך, כמו השורות
    const docs = root.ListDocs ? ListDocs.merge(n.docs, o.docs) : n.docs;
    if (docs) out.docs = docs;
    // (1.211, ori) צבע הרשימה במפה וצבעי מפקח העבודה: לפי זמן השינוי של ההגדרה עצמה, לא של הרשימה כולה.
    // אחרת שמירה של הרשימה במכשיר אחר (למשל עדכון שורה) שעוד לא קיבל את הצבע החדש מחזירה את הצבע הישן
    const fu = Object.assign({}, o.fu, n.fu);
    for (const k of OWN_F) {
      const tn = (n.fu && n.fu[k]) || 0, to = (o.fu && o.fu[k]) || 0;
      if (to > tn) { if (o[k] === undefined) delete out[k]; else out[k] = o[k]; }
      fu[k] = Math.max(tn, to);
      if (!fu[k]) delete fu[k];
    }
    if (Object.keys(fu).length) out.fu = fu;
    if (out.supCol) {
      // (1.280) מפקח העבודה נקבע במכשיר אחר אחרי שהעותק הזה נשמר: העמודות והשיוך משם, והערך לשורה שנערכה כאן בלי לדעת עליו
      if (((o.fu && o.fu.supCol) || 0) > ((n.fu && n.fu.supCol) || 0)) { fixSup(out); delete out.numKabat; }
      const id = out.supCol.id, old = [new Map(n.rows.map(r => [r.id, r])), new Map(o.rows.map(r => [r.id, r]))];
      out.rows = out.rows.map(r => {
        if (!r.cells || r.cells[id] !== undefined) return r;
        const x = old.map(m => m.get(r.id)).find(x => x && x.cells && x.cells[id] !== undefined);
        return x ? Object.assign({}, r, { cells: Object.assign({}, r.cells, { [id]: x.cells[id] }) }) : r;
      });
    }
    return out;
  }
  // (1.217, ori: מוסד 405530 חזר כ"טרם בוצע") השורה החדשה יותר (w) מנצחת כולה, אבל אם אין בה סקר משויך ובשורה הישנה (x) יש,
  // זה כמעט תמיד מכשיר שעדכן את השורה (שכונה, תא…) לפני שקיבל את השיוך. הסקר נשאר, אלא אם נותק בכוונה (r.unlinkAt) אחרי השיוך
  function keepSid(w, x) {
    if (!x || w.sid || !x.sid || (w.unlinkAt && w.unlinkAt >= (x.u || 0))) return w;
    const out = Object.assign({}, w, { sid: x.sid });
    if (x.twins && !w.twins) out.twins = x.twins;
    if (x.twinsAsked && !w.twinsAsked) out.twinsAsked = x.twinsAsked;
    return out;
  }
  // הגדרות של רשימה שנשמרות עם זמן שינוי משלהן (L.fu), כדי שמיזוג בין מכשירים לא יחזיר ערך ישן
  const OWN_F = ['mapColor', 'kabatPins', 'kabatColors', 'supCol'];
  // (1.280, ori) העמודה id היא מפקח העבודה של הרשימה: היא נכנסת לשדה kabat, ועמודת הקב"ט הישנה יורדת מהרשימה (הערכים נשארים בשורות,
  // l.supCol.old = העמודה שירדה). supCol עם זמן משלו (OWN_F): מכשיר ששמר עותק ישן של הרשימה לא מחזיר את הקב"טים (fixSup במיזוג)
  function setSupCol(l, id) {
    const c = l.cols.find(x => x.id === id), old = l.cols.filter(x => x.id !== id && OLD_KABAT_RE.test(x.name || ''));
    setF(l, 'supCol', { id, name: c.name, old: old.map(x => ({ id: x.id, name: x.name })) });
    fixSup(l);
    delete l.numKabat; // המספרים במפה היו על קב"ט אחד
    if (l.kabatColors) setF(l, 'kabatColors', undefined);
  }
  function fixSup(l) {
    const S = l.supCol, gone = new Set((S.old || []).map(x => x.id));
    l.cols = (l.cols || []).filter(x => !gone.has(x.id));
    if (!l.cols.some(x => x.id === S.id)) l.cols.push({ id: S.id, name: S.name });
    l.map = Object.assign({}, l.map, { kabat: { col: S.id, pre: '', prev: false } });
  }
  // (1.223) ביטול/חזרה של שינוי ברשימה: שורה שהשתנתה מקבלת זמן עדכון חדש, ושורה שבוטלה נשארת מסומנת "נמחקה",
  // כדי שהמיזוג עם הענן (mergeList) לא יחזיר את מה שבוטל
  if (root.Undo) Undo.handler('wl', {
    get: async id => (await all()).find(l => l.id === id) || null,
    restore(L, data) {
      const now = Date.now(), was = new Map((L.rows || []).map(r => [r.id, JSON.stringify(r)]));
      const fu0 = {}; for (const k of OWN_F) fu0[k] = JSON.stringify(L[k]);
      Undo.restoreInto(L, data);
      L.rows = L.rows || [];
      for (const r of L.rows) if (was.get(r.id) !== JSON.stringify(r)) r.u = now;
      for (const [id, j] of was) if (!L.rows.some(r => r.id === id)) L.rows.push(Object.assign(JSON.parse(j), { deleted: true, u: now }));
      for (const k of OWN_F) if (JSON.stringify(L[k]) !== fu0[k]) L.fu = Object.assign({}, L.fu, { [k]: now });
    },
    put: (id, L) => save(L, true),
    label: (o, n) => { try { return 'רשימה ' + (JSON.parse(n).name || JSON.parse(o).name || ''); } catch (e) { return ''; } }
  });
  function setF(L, k, v) { if (v === undefined) delete L[k]; else L[k] = v; L.fu = Object.assign({}, L.fu, { [k]: Date.now() }); }
  let pushT = null, pulledAt = 0, syncing = null;
  const pushSoon = () => { clearTimeout(pushT); pushT = setTimeout(() => sync(true).catch(() => {}), 1500); };
  async function rootDir() { return OD.folder(null, (await DB.getKV('odBackupRoot', 'גיבוי אפליקציית סקרי עצים')) || 'גיבוי אפליקציית סקרי עצים'); }
  // force: גם אם משכנו לפני רגע (אחרי שינוי מקומי)
  async function sync(force) {
    if (syncing) { await syncing.catch(() => {}); if (!force) return false; }
    if (!force && Date.now() - pulledAt < 30000) return false;
    if (navigator.onLine === false || !(await OD.connected())) return false;
    syncing = (async () => {
      const r = await rootDir();
      const j = (await OD.readJson(r, FILE)) || { lists: [] };
      const local = await all();
      const ids = new Set([...local.map(l => l.id), ...(j.lists || []).map(l => l.id)]);
      const merged = [...ids].map(id => mergeList(local.find(l => l.id === id), (j.lists || []).find(l => l.id === id)));
      const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
      const changedLocal = !same(merged, local);
      if (changedLocal) { cache = merged; await DB.setKV('workLists', merged); }
      if (!same(merged, j.lists || [])) await OD.upload(r, FILE, new Blob([JSON.stringify({ lists: merged })], { type: 'application/json' }), true);
      pulledAt = Date.now();
      return changedLocal;
    })();
    try { return await syncing; } finally { syncing = null; }
  }

  // ---------- קריאת קובץ ----------
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', q = false;
    const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
      else if (c === '"') q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (c !== '\r') cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.map(r => r.map(clean));
  }
  async function readFile(file) {
    if (/\.csv$/i.test(file.name)) return [{ name: file.name, rows: parseCsv(await file.text()) }];
    if (/\.xls$/i.test(file.name)) throw new Error('קובץ xls ישן: שמור אותו באקסל כ-xlsx ונסה שוב');
    return Importer.readTable(await file.arrayBuffer());
  }
  const cellText = v => v == null ? '' : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : typeof v === 'boolean' ? (v ? 'כן' : '') : clean(v);
  // שורת הכותרות: הראשונה (בין 15 הראשונות) עם לפחות 3 תאי טקסט, שאחריה יש שורות נתונים
  function guessHeader(rows) {
    for (let i = 0; i < Math.min(rows.length - 1, 15); i++) {
      const texts = (rows[i] || []).filter(v => typeof v === 'string' && v && !/^\d+([./-]\d+)*$/.test(v));
      if (texts.length >= 3) return i;
    }
    return 0;
  }
  // בונה את העמודות והשורות מהטבלה הגולמית לפי שורת הכותרות
  function buildFromRaw(l) {
    const rows = l.raw, hr = l.headerRow;
    const width = Math.max(0, ...rows.slice(hr).map(r => r.length));
    const used = [];
    for (let c = 0; c < width; c++) if (rows.slice(hr).some(r => cellText(r[c]))) used.push(c);
    const head = rows[hr] || [];
    l.cols = used.map((c, i) => ({ id: 'c' + c, name: cellText(head[c]) || 'עמודה ' + (i + 1) }));
    l.rows = rows.slice(hr + 1).filter(r => used.some(c => cellText(r[c])))
      .map(r => ({ id: uid(), cells: Object.fromEntries(used.map(c => ['c' + c, cellText(r[c])])), u: Date.now() }));
    l.map = {};
    for (const f of FIELDS) {
      const col = l.cols.find(c => f.re.test(c.name) && !(f.key === 'siteName' && /מנהל/.test(c.name)) && !Object.values(l.map).some(m => colsOf(m).includes(c.id)));
      l.map[f.key] = { col: col ? col.id : '', pre: '', prev: !!f.prev };
    }
  }
  // אין עמודת עיר: עמודה חדשה "עיר" שמתמלאת לפי שם עיר שמופיע בשורה (קודם בעמודות שאינן הכתובת)
  async function addCityColumn(l) {
    if (l.map.city.col) return;
    const known = new Set(CITIES);
    for (const s of await DB.allSurveys().catch(() => [])) if (s.city) known.add(clean(s.city));
    const cities = [...known].filter(Boolean).sort((a, b) => b.length - a.length).map(c => [c, norm(c)]);
    const streetCol = l.map.street.col;
    const order = [...l.cols.filter(c => c.id !== streetCol), ...l.cols.filter(c => c.id === streetCol)];
    let found = 0;
    const id = 'city' + uid();
    for (const r of l.rows) {
      let city = '';
      for (const c of order) { const t = norm(r.cells[c.id]); const hit = cities.find(([, n]) => hasWord(t, n) || t.startsWith(n + ' ') || t === n); if (hit) { city = hit[0]; break; } }
      r.cells[id] = city; if (city) found++;
    }
    if (!found) { for (const r of l.rows) delete r.cells[id]; return; }
    l.cols.push({ id, name: 'עיר' });
    l.map.city = { col: id, pre: '', prev: false };
  }

  // העמודות של שדה, לפי הסדר (1.118: אפשר כמה, למשל סוג המוסד ואחריו שם המוסד)
  const colsOf = m => m ? [m.col, ...(m.more || [])].filter(Boolean) : [];
  const setCols = (m, arr) => { arr = arr.filter((c, i) => c && arr.indexOf(c) === i); m.col = arr[0] || ''; if (arr.length > 1) m.more = arr.slice(1); else delete m.more; };
  // ערכי הסקר לשורה, לפי השיוך
  function valuesOf(l, r) {
    const out = {};
    for (const f of fieldsOf(l)) {
      const m = l.map[f.key] || {};
      const v = [clean(m.pre), ...colsOf(m).map(c => clean(r.cells[c]))].filter(Boolean).join(' ');
      if (v) out[f.key] = v;
    }
    return out;
  }
