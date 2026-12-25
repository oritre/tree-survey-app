// אפליקציית סקר בטיחות עצים לטאבלט: גרסה, window.App והפעלה. נטען אחרון (אחרי app-*.js). מפת הקוד: CLAUDE.md
'use strict';
  const APP_VERSION = '1.284.0';

  Sync.onChange(() => { const el = $('#syncPill'); if (el) { $('.txt', el).textContent = syncText(); el.className = 'sync-pill icon-btn ' + syncClass(); } });

  window.App = {
    version: APP_VERSION,
    pinesFile: s => pinesFile(s),
    uploadPines: s => uploadPines(s),
    live: id => (cur && cur.id === id ? cur : null),
    // BricsCAD במחשב (1.95.0, js/cadlink.js): ייעוד שהגיע מ-TREESTABLE לסקר הפתוח
    cadUpdated(id, changed) {
      if (!cur || cur.id !== id) return;
      saveNow();
      if (tab === 'trees' && $('.list-pane')) {
        renderTreeList();
        if (changed.some(t => t.id === curTreeId) && !App.isEditing(id)) renderEditor();
      }
      const one = changed.length === 1 ? changed[0] : null;
      toast(one ? `מ-BricsCAD: עץ ${one.num || ''} ${one.status ? '← ' + one.status : 'בלי ייעוד'}` : `מ-BricsCAD: ${changed.length} ייעודים עודכנו`, 2500);
    },
    // ייעוד שנבחר בטבלה שליד BricsCAD
    cadSetStatus(id, treeId, v) {
      if (!cur || cur.id !== id) return;
      const t = treeById(treeId);
      if (!t) return;
      t.status = v; t.statusAt = Date.now();
      saveNow(); Sync.statusChanged(cur);
      if (tab === 'trees' && $('.list-pane')) { renderTreeList(); if (t.id === curTreeId && !App.isEditing(id)) renderEditor(); }
    },
    // עץ שסומן בשרטוט (TREESPICK) או בטבלה שליד: נפתח גם כאן
    cadPicked(id, treeId, num) {
      if (!cur || cur.id !== id || tab !== 'trees' || !$('.list-pane') || App.isEditing(id)) return;
      const t = treeById(treeId) || cur.trees.find(x => String(x.num || '').trim() === num);
      if (t && t.id !== curTreeId) selectTree(t.id);
    },
    current: () => cur,
    // רשימות הבחירה הגיעו ממכשיר אחר
    listsUpdated() {
      refreshSuggestions();
      if ((location.hash || '').startsWith('#/settings') && !(document.activeElement && document.activeElement.matches('textarea, input'))) renderSettings();
    },
    onSynced: () => { if (cur && tab === 'trees') renderPhotos(); },
    // מכשיר אחר שינה סקר: לא ממזגים לתוך הסקר הפתוח בזמן הקלדה, צילום, דיבור או חלון פתוח (ננסה שוב בסבב הבא)
    isEditing: id => !!(cur && cur.id === id && (document.querySelector('.cam, .annot, .modal')
      || (document.activeElement && document.activeElement.matches('input, textarea, select, [contenteditable]')))),
    remoteUpdated(id, deleted, msg) {
      if (cur && cur.id === id) {
        if (deleted) { cur = null; toast('הסקר נמחק במכשיר אחר', 4000); go('#/'); return; }
        thumbUrls.clear();
        if (!cur.trees.find(t => t.id === curTreeId)) autoPickTree();
        renderSurvey();
        toast(msg || 'הסקר עודכן ממכשיר אחר', 2500);
      } else if (!cur && /^#\/?$/.test(location.hash || '#/')) renderHome();
    },
    buildReport, buildPdf, combinedPdf, viewCombined, surveyPdf, mailText: a => mailText(a), shareFiles: (...a) => shareFilesTogether(...a), planFiles, hasRef: s => hasRef(s), REF_SUFFIX, refName, fileBase: s => fileBase(s),
    // שם תת-התיקייה של סקר לבנייה בתיקיית הדוחות: כתובת - תאריך (כמו לפני 1.66, כדי שתיקיות קיימות לא ישנו שם)
    reportDirName: s => safeName(`${s.site || 'ללא שם'} - ${fmtDate(s.date).replace(/\//g, '.')}${(s.odFolderK || 1) > 1 ? ' - ' + s.odFolderK : ''}`),
    // עזרים למסכים שבקבצים אחרים (הצעות מחיר)
    ui: { h, icon, bar, go, toast, askChoice: (...a) => askChoice(...a), downloadFile: (...a) => downloadFile(...a), debounce, safeName, shareName, today, fmtDate,
      app: () => $('#app'), composeSite: s => composeSite(s), pathOf: f => pathOf(f), archiveRoots: () => archiveRoots(), archiveMore: () => archiveMore(), suggestCombo: (...a) => suggestCombo(...a), projectsRecent: id => projectsRecent(id),
      leaflet: () => loadLeaflet(), mapLayers: () => LAYERS,
      // עבודה לפי רשימה (js/worklists.js): apply(s) מכניס את פרטי השורה לסקר החדש לפני השמירה
      pickDriveFolder: (...a) => pickDriveFolder(...a), browseDrive: o => browseDrive(o),
      lists: {
        async blank(type, apply) {
          const s = { id: uid(), type, project: '', site: '', siteName: '', street: '', city: '', code: '', manager: '', date: today(), trees: [], created: Date.now() };
          apply(s);
          await DB.putSurvey(s);
          go('#/s/' + s.id + '/details');
        },
        fromArchive: (f, path, btn, apply) => fromArchive(f, path, btn, false, apply),
        fromCloud: (e, asNew, btn, apply) => fromCloud(e, asNew, btn, apply),
        // סקר קודם באפליקציה: מהטאבלט אם הוא שם, אחרת מגוגל דרייב
        async fromApp(e, btn, apply) {
          const old = await DB.getSurvey(e.id);
          if (!old || !old.trees) return fromCloud(e, true, btn, apply);
          const s = await copySurvey(old, true, false);
          apply(s);
          await DB.putSurvey(s);
          toast(`נפתח סקר חדש על בסיס הסקר מ-${fmtDate(old.date)}, עם העצים והתמונות שלו.`, 5000);
          go('#/s/' + s.id + '/details');
        },
      } },
  };

  initPlanDrop();

  // ---------- הפעלה ----------
  window.addEventListener('pagehide', saveNow);
  // יציאה מהאפליקציה (מסך כבוי, מעבר לאפליקציה אחרת): שומר מיד בטאבלט ומעלה את נתוני הסקר
  // מקלדת מספרים: מקש "הבא" במקלדת עובר לשדה הבא, כמו Tab במחשב
  const isNumField = el => el && el.tagName === 'INPUT' && (el.type === 'number' || ['numeric', 'decimal'].includes(el.getAttribute('inputmode')));
  const nextField = el => {
    // בתוך חלון קופץ: רק השדות שבו
    const all = [...(el.closest('.modal') || document).querySelectorAll('input, textarea')].filter(x =>
      !['checkbox', 'radio', 'file', 'button', 'hidden', 'date', 'search'].includes(x.type) && !x.disabled && !x.readOnly && x.offsetParent !== null);
    return all[all.indexOf(el) + 1] || null;
  };
  document.addEventListener('focusin', e => {
    if (isNumField(e.target)) e.target.setAttribute('enterkeyhint', nextField(e.target) ? 'next' : 'done');
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing || !isNumField(e.target) || e.target.getAttribute('enterkeyhint') !== 'next') return;
    const n = nextField(e.target);
    if (!n) return;
    e.preventDefault();
    n.focus();
    if (n.select && n.tagName === 'INPUT') try { n.select(); } catch (_) {}
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { saveNow(); if (cur) Sync.now(); } });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  // כיוון מסך: באנדרואיד האפליקציה המותקנת לא תמיד מצייתת לנעילת הסיבוב של המכשיר, אז נועלים מתוך האפליקציה.
  // 'start' = הכיוון שבו האפליקציה נפתחה (ברירת מחדל), 'portrait' / 'landscape' קבוע, 'any' = מסתובבת חופשי
  async function applyOrientation() {
    const so = screen.orientation;
    if (!so || !so.lock) return;
    const mode = await DB.getKV('orientLock', 'start');
    try {
      if (mode === 'any') so.unlock();
      else await so.lock(mode === 'start' ? (so.type.startsWith('portrait') ? 'portrait' : 'landscape') : mode);
    } catch (_) {} // בדפדפן רגיל (לא אפליקציה מותקנת) אי אפשר לנעול
  }
  applyOrientation();
  let swReg = null;
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').then(r => { swReg = r; }).catch(() => {});
  // (1.206) האפליקציה נפתחת מהעותק שבטלפון, והגרסה החדשה יורדת ברקע. כשהיא מוכנה (controllerchange) טוענים מחדש לבד
  // ברגע שקט: כשהאפליקציה ברקע, כשחוזרים אליה, או אחרי 20 שניות בלי מגע. לא בזמן צילום, דיבור, חלון פתוח או הקלדה
  const hadSw = !!(navigator.serviceWorker && navigator.serviceWorker.controller);
  let swReady = false, touchedAt = Date.now();
  const quietNow = () => !document.querySelector('.cam, .annot, .modal')
    && !(document.activeElement && document.activeElement.matches('input, textarea, select, [contenteditable]'));
  async function applySw() { swReady = false; try { await saveNow(); } catch (_) {} location.reload(); }
  const trySw = force => { if (swReady && quietNow() && (force || Date.now() - touchedAt > 20000)) applySw(); };
  for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { touchedAt = Date.now(); }, true);
  if (navigator.serviceWorker && location.protocol !== 'file:') navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadSw || swReady) return; // התקנה ראשונה: הקבצים כבר מהרשת, אין מה לטעון
    swReady = true;
    if (wantSw) return applySw(); // (1.222) לחצו על כפתור הרענון וחיכו לגרסה החדשה
    if (document.visibilityState === 'hidden') return trySw(true);
    toast('גרסה חדשה של האפליקציה מוכנה', 10000, 'טען עכשיו', applySw);
  });
  setInterval(() => trySw(false), 5000);
  document.addEventListener('visibilitychange', () => trySw(true));
  // גרסה חדשה באתר: האפליקציה בטאבלט פתוחה לפעמים כל היום ולא מתעדכנת עד שפותחים אותה מחדש.
  // כשחוזרים אליה (ולכל היותר פעם ב-10 דקות) בודקים את מספר הגרסה באתר, ומציעים לעדכן בלחיצה
  let verCheckedAt = 0;
  const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
  async function checkUpdate() {
    if (navigator.onLine === false || location.protocol === 'file:' || Date.now() - verCheckedAt < 10 * 60e3) return;
    verCheckedAt = Date.now();
    try {
      const txt = await (await fetch('sw.js', { cache: 'no-store' })).text();
      const m = /tree-survey-v(\d+\.\d+\.\d+)/.exec(txt);
      if (!m || !newer(m[1], APP_VERSION)) return;
      // מבקשים מהדפדפן להוריד את הגרסה החדשה ברקע. כשהיא מוכנה היא נטענת לבד ברגע שקט (למעלה)
      if (swReg) swReg.update().catch(() => {});
      else toast(`יש גרסה חדשה של האפליקציה (${m[1]})`, 15000, 'עדכן עכשיו', async () => { await saveNow(); location.reload(); });
    } catch (_) {}
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
  setTimeout(checkUpdate, 20000);
  // (1.222, ori) כפתור הרענון: אם יש גרסה חדשה באתר, מורידים אותה ונטענים ישר בה (אחרת רענון רגיל היה פותח שוב
  // את הגרסה השמורה בטלפון, והחדשה הייתה נכנסת רק אחר כך). בלי קליטה / אין גרסה חדשה / ההורדה נתקעה: רענון רגיל
  let wantSw = false;
  async function refreshApp(btn) {
    try { await saveNow(); } catch (_) {}
    if (swReady) return applySw(); // הגרסה החדשה כבר ירדה ומחכה לרגע שקט
    let ver = null;
    if (navigator.onLine !== false && swReg && location.protocol !== 'file:') {
      try {
        const c = new AbortController(), t = setTimeout(() => c.abort(), 6000);
        const txt = await (await fetch('sw.js', { cache: 'no-store', signal: c.signal })).text(); clearTimeout(t);
        const m = /tree-survey-v(\d+\.\d+\.\d+)/.exec(txt);
        if (m && newer(m[1], APP_VERSION)) ver = m[1];
      } catch (_) {}
    }
    if (!ver) { location.reload(); return; }
    wantSw = true;
    if (btn) btn.classList.add('spin');
    toast(`מוריד את הגרסה החדשה (${ver})…`, 90000);
    swReg.update().catch(() => {});
    // ההורדה נכשלה או לוקחת יותר מדי (קליטה חלשה): רענון רגיל, והגרסה החדשה תיכנס לבד כשתסיים לרדת
    setTimeout(() => { if (wantSw && !swReady) location.reload(); }, 90000);
  }
  // 40 ההערות הנפוצות בסקרי בטיחות 2026 (פעם אחת בכל מכשיר): נוספות לרשימה שבהגדרות, בלי למחוק מה שכבר שם.
  // מכשיר שכבר סונכרן מסמן את הרשימה כחדשה כדי שתעלה לענן; מכשיר שעוד לא סונכרן מתאחד עם הענן בסנכרון הראשון
  const TOP_SAFETY_NOTES = ['הפחתת משקלים', 'כריתה', 'עקירה', 'לא נדרש רישיון', 'מנוון', 'שיח רעיל', 'דילול פריצות', 'חידוש גיזום',
    'עיצוב שלד', 'שלד לא תקין', 'רקבונות שלד', 'דילול ענפים', 'גיזום יבשים', 'קשירת ענפי שלד', 'שיח קוצני ורעיל', 'ניוון חלקי',
    'צמצום נוף', 'גיזום קו גדר', 'דילול ענף מנוון/שבור', 'דילול גזע משני', 'הקצרת ענפים', 'עץ רעיל', 'פולשני', 'גיזום חלון לכבל חשמל',
    'הרחקה מהגדר', 'דילול שמוטים', 'שבר בגזע המרכזי', 'עיצוב נוף נמוך', 'כריתה ע"י עירייה/בעלי השטח', 'חלופת תמיכה', 'קוצני',
    'גיזום שמלה', 'נטיית גזע', 'סניטציה', 'פטריות גנודרמה', 'מגורדם', 'הנמכת נוף', 'ייעוץ קונסטרוקטור', 'גיזום לכיוון החצר', 'איזון משקלים'];
  async function addTopSafetyNotes() {
    if (await DB.getKV('topSafetyNotes2026', false)) return;
    const cur = (await DB.getKV('phrases', null)) || [];
    const next = [...new Set([...cur, ...TOP_SAFETY_NOTES])];
    if (next.length !== cur.length) {
      await DB.setKV('phrases', next);
      if (await DB.getKV('listsUpdated', 0)) await DB.setKV('listsUpdated', Date.now());
      refreshSuggestions();
    }
    await DB.setKV('topSafetyNotes2026', true);
  }
  // (1.255, ori) האתר ציבורי: מכשיר שעוד לא התחבר לגוגל דרייב רואה רק מסך התחברות (renderWelcome), בלי נתונים והגדרות.
  // מכשיר שכבר עבד (מחובר, יש סקרים, טלגרם או פרטי חיבור) לא ננעל לעולם, גם אם החיבור נותק אחר כך
  async function lockCheck() {
    await OD.keepOldId();
    if (await DB.getKV('appUnlocked', false)) return;
    const used = (await OD.connected()) || !!(await OD.clientSecret()) || !!(await DB.getKV('tgToken', '')) || (await DB.allSurveys(true)).length > 0;
    if (used) await DB.setKV('appUnlocked', true); else appLocked = true;
  }
  TGRead.init().catch(() => {});
  addTopSafetyNotes().catch(() => {}).then(() => lockCheck()).catch(() => {}).then(() => OD.handleRedirect()).then(async r => {
    if (r && r.ok && appLocked) {
      appLocked = false; await DB.setKV('appUnlocked', true);
      history.replaceState(null, '', location.pathname + '#/');
      toast('✓ מחובר לגוגל דרייב. טוען הגדרות וסקרים…', 5000);
    } else if (r && appLocked) await DB.setKV('welcomeErr', r.message || '');
    else if (r) toast(r.ok ? '✓ מחובר לגוגל דרייב' : 'החיבור לגוגל דרייב נכשל: ' + r.message, 4000);
    if (r) Sync.state.odNeedsLogin = false;
    route();
    Sync.kick(true);
    if (window.CadLink) CadLink.init().then(() => { if (cur && tab === 'trees' && $('.list-pane')) renderTreeList(); }).catch(() => {});
    setTimeout(() => { ReportPrint.preloadFonts(); getLayoutWarm(); }, 2000);
    setTimeout(() => { if (!appLocked) bgAllPages().catch(e => console.warn('bg all pages', e)); }, 8000); // דפי מדידה שעוד לא נטענו (1.274.2)
  });
  function getLayoutWarm() { fetch('template/layout.json').catch(() => {}); }
