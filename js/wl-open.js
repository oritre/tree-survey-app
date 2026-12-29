// רשימות עבודה: חיפוש סקר קודם, פתיחת סקר משורה
'use strict';
  // ---------- סקרים קודמים ----------
  // מילת הרחוב שלפני מספר הבית ("שכ' טירת צבי רח' חנה סנש 6" -> סנש) ומספר הבית
  function streetKey(street) {
    const w = norm(street).split(' ');
    const i = w.findIndex(x => /^\d+[א-ת]?$/.test(x));
    if (i > 0) return { word: w[i - 1], num: w[i].replace(/\D+/g, '') };
    const words = w.filter(x => !/\d/.test(x) && x.length > 1);
    return { word: words[words.length - 1] || '', num: '' };
  }
  // מילות שם הרחוב (לפני מספר הבית), 3 אותיות ומעלה
  function streetWords(street) {
    const w = norm(street).split(' '), i = w.findIndex(x => /^\d+[א-ת]?$/.test(x));
    return [...new Set((i > 0 ? w.slice(0, i) : w).filter(x => !/\d/.test(x) && x.length >= 3))];
  }
  function scoreOf(v, text, code) {
    const hay = norm(text);
    let sc = 0;
    // מוסד עם שני סמלים ("629477 406512"): מספיק שאחד מהם תואם
    const codes = c => String(c || '').split(/[^\d]+/).filter(x => x.length >= 3);
    if (v.code && code && (codes(code).some(x => codes(v.code).includes(x)) || String(code).replace(/\D+/g, '') === String(v.code).replace(/\D+/g, ''))) sc += 10;
    const city = norm(v.city), first = city.split(' ')[0];
    const cityHit = city && (hay.includes(city) || (first.length >= 3 && hasWord(hay, first)));
    if (cityHit) sc += 3;
    // (1.135) כל מילות הרחוב נבדקות, לא רק זו שלפני המספר: ברשימות הרחוב כתוב לפעמים "בן אליעזר אריה 21" או "רובוביץ אלכסנדר 10",
    // ובשם הקובץ "בן אליעזר 21" / "אלכסנדר רובוביץ 10". stHit: לפחות חצי מהמילים; stFull: כולן
    const { word, num } = streetKey(v.street), sw = streetWords(v.street);
    const got = sw.filter(w => hasWord(hay, w)).length;
    const stHit = sw.length ? got >= Math.ceil(sw.length / 2) : !!(word && word.length >= 2 && hasWord(hay, word));
    const stFull = stHit && got === sw.length;
    const numHit = !!(stHit && num && hasWord(hay, num));
    if (stHit) sc += (numHit ? 4 : 3) - (stFull ? 0 : 0.5);
    return { sc, cityHit, stHit, stFull, numHit };
  }
  // כל המילים בכל התאים של השורה (בלי טלפונים): לחיפוש ולדירוג. מילים כלליות לא נספרות
  const STOP = new Set(['מעון', 'גן', 'בית', 'ספר', 'סקר', 'עצים', 'יציבות', 'בטיחות', 'של', 'על', 'את', 'עם']);
  function rowWords(l, r, v) {
    const cells = [...Object.values(r.cells || {}), ...Object.values(v)].map(clean).filter(c => c && !/^\+?[\d\s\-()]{7,}$/.test(c));
    const out = new Set();
    for (const c of cells) for (const w of norm(c).split(' ')) {
      if (!w || STOP.has(w)) continue;
      if (/^\d+$/.test(w) ? w.length <= 6 : w.length >= 2) out.add(w);
    }
    return [...out];
  }
  // ציון: סמל מוסד, עיר, רחוב+מספר, ועוד נקודה לכל מילה מהשורה שמופיעה בשם / בתיקייה
  function scoreAll(v, words, text, code) {
    const x = scoreOf(v, text, code);
    const hay = norm(text);
    x.hits = words.filter(w => hasWord(hay, w)).length;
    x.sc += x.hits;
    return x;
  }
  const yearOf = (path, f) => { const yi = path.findIndex(n => /^\s*(19|20)\d\d\s*$/.test(n)); return yi >= 0 ? path[yi].trim() : (f.lastModifiedDateTime || '').slice(0, 4); };
  // קבצים בארכיון (כמו בחיפוש הרגיל), עם התיקייה והשנה, בלי עותקי האפליקציה
  // folder: תיקייה בדרייב של הרשימה (למשל "אמונה 2025"); בלי: תיקיית הארכיון מההגדרות
  async function archiveFiles(terms, folder) {
    // (1.256) בלי תיקייה של רשימה: הארכיון + התיקיות הנוספות מההגדרות (ברירת מחדל: "סקרי עצים" של האפליקציה)
    const roots = folder ? folder.id : await U().archiveRoots().catch(() => null);
    const files = new Map();
    for (const res of await Promise.all(terms.map(t => OD.searchExcel(t, roots, folder ? 'gdTreeList' : undefined).catch(() => []))))
      for (const f of res) files.set(f.id, f);
    const list = [...files.values()];
    const paths = await Promise.all(list.map(f => U().pathOf(f).catch(() => [])));
    return list.map((f, i) => ({ kind: 'file', f, path: paths[i], year: yearOf(paths[i], f) }))
      .filter(x => !x.path.some(n => /^גיבוי אפליקציית סקרי עצים$/.test(n)) && !/^טעינת עצים/.test(x.f.name) && !/דו["״”]?ח\s*מנהלים/.test(x.f.name)); // דוח מנהלים הוא ריכוז, לא סקר
  }
  // סקרים באפליקציה (בטאבלט ובאינדקס בענן) ובארכיון (קובצי אקסל, מכל השנים) שמתאימים לשורה
  // כל הסקרים באפליקציה (בטאבלט ובאינדקס בענן) מסוג הרשימה
  async function appEntries(l) {
    replSets = [[], ...(await live().catch(() => [])).map(x => x.repl || []).filter(x => x.length)];
    const local = await DB.allSurveys();
    let cloud = [];
    const odOn = navigator.onLine !== false && await OD.connected();
    if (odOn) cloud = await Sync.cloudIndex().catch(() => []);
    const ents = new Map(cloud.filter(e => !e.deleted).map(e => [e.id, Object.assign({ kind: 'app' }, e)]));
    for (const s of local) if (!s.deleted) ents.set(s.id, Object.assign({}, ents.get(s.id) || {}, { kind: 'app', id: s.id, local: true, type: s.type, code: s.code, siteName: s.siteName || s.site, street: s.street, city: s.city, site: s.site, manager: s.manager, date: s.date, finished: s.finished, project: s.project, nameRule: s.nameRule, trees: (s.trees || []).filter(Core.hasContent).length, files: s.odRepNames, dataId: (ents.get(s.id) || {}).dataId || s.odDataId }));
    const type = l.type === 'construction' ? 'construction' : 'safety';
    return { odOn, list: [...ents.values()].filter(e => (e.type === 'construction' ? 'construction' : 'safety') === type) };
  }
  // ---------- סקר מהאפליקציה מול הקבצים שלו בדרייב (1.282) ----------
  // מ-1.279 "סיום סקר" מעלה רק PDF: סקר כזה נמצא לפי נתוני הסקר (באפליקציה / באינדקס בענן), לא לפי קובץ אקסל
  // שמות הקבצים (בלי סיומת) שסקר מהאפליקציה מעלה. באינדקס אין כלל שם (nameRule) והחלפות (nameRepl), לכן מנסים את כולם
  let replSets = [[]]; // החלפות בשם הקובץ של כל הרשימות (l.repl), מתמלא ב-appEntries
  function appNames(e) {
    const out = new Set(), add = s => { try { out.add(OD.clean(root.App.fileBase(s))); } catch (_) { /* חסרים פרטים: בלי השם הזה */ } };
    for (const nameRule of [e.nameRule || '', 'jlm', 'wizo']) for (const nameRepl of replSets) add(Object.assign({}, e, { nameRule, nameRepl }));
    for (const n of e.files || []) out.add(bareName(n)); // גם בלי "תקין" בתחילת השם (1.292)
    return out;
  }
  const bareName = n => OD.clean(String(n || '').replace(/\.(pdf|xls[xm]?)$/i, '')).replace(/ \((\d+)\)$/, '').replace(/^תקין (?=.)/, '');
  // שם קובץ -> הסקרים מהאפליקציה שהעלו אותו, החדש קודם
  function appByName(list) {
    const m = new Map();
    for (const e of list) for (const n of appNames(e)) { if (!m.has(n)) m.set(n, []); m.get(n).push(e); }
    for (const a of m.values()) a.sort((x, y) => (y.date || '').localeCompare(x.date || ''));
    return name => m.get(bareName(name)) || m.get(bareName(name).replace(/ - \d+$/, '')) || [];
  }
  // אקסל שהאפליקציה עצמה העלתה (לפני 1.279) הוא אותו סקר: מוצג רק הסקר מהאפליקציה, עם התמונות המקוריות.
  // אותו שם משנה אחרת = סקר אחר, נשאר
  function dropCopies(files, list) {
    const find = appByName(list), DAY = 864e5;
    return files.filter(x => !find(x.f.name).some(e => {
      const y = (e.date || '').slice(0, 4), gap = Date.parse(x.f.lastModifiedDateTime || '') - Date.parse(e.date || '');
      return x.year === y || (gap >= -DAY && gap < 120 * DAY);
    }));
  }
  async function candidates(l, r, v, onArchive) {
    const words = rowWords(l, r, v);
    const { odOn, list } = await appEntries(l);
    const app = list
      .map(e => Object.assign(e, scoreAll(v, words, [e.siteName, e.street, e.city, e.site, e.manager].join(' '), e.code)))
      .filter(e => e.sc >= 10 || (e.cityHit && e.stHit) || (e.cityHit && e.hits >= 3))
      .sort((a, b) => b.sc - a.sc || (b.date || '').localeCompare(a.date || '')).slice(0, 8);
    let arch = [];
    if (odOn && onArchive) {
      onArchive();
      // שאילתות לדרייב: סמל, מילת הרחוב, העיר, ועוד המילים הארוכות מהתאים האחרים (גם בתוך תוכן הקבצים)
      const { word } = streetKey(v.street);
      const extra = words.filter(w => !/^\d+$/.test(w) && w.length >= 3).sort((a, b) => b.length - a.length);
      const codeTerms = String(v.code || '').split(/[^\d]+/).filter(x => x.length >= 3);
      const terms = [...new Set([...(codeTerms.length > 1 ? codeTerms : [v.code || '']), word && word.length >= 2 ? word : '', ...streetWords(v.street), clean(v.city), ...extra].filter(Boolean))].slice(0, 7);
      arch = dropCopies(await archiveFiles(terms), list)
        .map(x => Object.assign(x, scoreAll(v, words, x.f.name.replace(/\.xls[xm]$/i, '') + ' ' + x.path.slice(-2).join(' '), '')))
        .filter(x => x.cityHit || x.numHit || x.hits >= 2)
        .sort((a, b) => b.sc - a.sc || (b.year || '').localeCompare(a.year || '') || (b.f.lastModifiedDateTime || '').localeCompare(a.f.lastModifiedDateTime || '')).slice(0, 15);
    }
    return { app, arch, odOn, words };
  }

  // ---------- פתיחת סקר משורה ----------
  // השדות מהרשימה נכנסים לסקר. בפתיחה על בסיס סקר קודם, שדה שמסומן "מהסקר הקודם" נשאר כמו שהיה שם (אם יש בו ערך)
  function applier(l, r, v, fromPrev) {
    return s => {
      for (const f of fieldsOf(l)) {
        if (!v[f.key]) continue;
        if (f.key === 'hood' && !hoodOn(l)) continue;
        if (f.key === 'kabat') continue; // נכנס לסקר רק השם הראשון (למטה)
        if (fromPrev && (l.map[f.key] || {}).prev && clean(s[f.key])) continue;
        // שני סמלי מוסד בתא אחד: שניהם נכנסים לדוח, מופרדים בפסיק
        s[f.key] = f.key === 'code' && root.Reports ? root.Reports.codeText(v[f.key]) : v[f.key];
      }
      if (l.project) s.project = l.project;
      // (1.155) שכונה: מהעמודה, ואם אין ברשימה הזו מהרשימות האחרות (לפי סמל או כתובת)
      if (!clean(s.hood) && cache && hoodOn(l)) { const ix0 = hoodIx; if (ix0) { const hh = hoodLookup(l, r, ix0); if (hh) s.hood = hh; } }
      // (1.163) מפקח עבודה: תיקייה מעל השכונה, רק בתיקיית הפרויקט של הרשימה הזו. בלי מפקח עבודה: "ללא שיוך"
      if (kabatOn(l)) { s.kabatProj = clean(l.project); s.kabat = kabatOfRow(l, r); }
      // שורה שכתוב בה "אורנים" (למשל בהערות): הסקר נפתח כסקר אורנים (חלון פרטי אורנים, תזכורות, אקסל ריכוז)
      if (pinesRow(l, r)) { s.pinesMode = true; delete s.pinesHold; }
      if ((l.repl || []).length) s.nameRepl = l.repl;
      // (1.184) שם הקובץ לפי הכישור של הרשימה
      { const nr = skillRule(l, 'fileName'); if (nr && nr !== 'auto') s.nameRule = nr; }
      if (okMarkOn(l)) s.odOkName = true;
      s.listRef = { list: l.id, row: r.id, name: l.name };
      s.site = U().composeSite(s);
      r.sid = s.id; r.u = Date.now();
      save(l);
      linkTwinsNow(r, s);
    };
  }
