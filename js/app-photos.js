// GPS של עץ, בחירה במפה, תמונות (צילום, סימון, העברה בין עצים)
'use strict';
  // ---------- GPS ----------
  // (1.158) כפתור הנ"צ שומר מיד ואז משפר: "נ"צ ✓ ±4מ'" מופיע ברגע שיש מיקום טוב, וכמה שניות אחר כך ממשיך למצע מדידות
  // כל עוד עומדים במקום. מתחת לכפתורים: מצב ה-GPS עכשיו (כמה הוא מדויק), כדי לדעת מתי ללחוץ
  function gpsLiveText() {
    if (!window.Geo) return null;
    const f = Geo.last(30000);
    if (Geo.error && Geo.error.code === 1) return ['bad', 'אין הרשאת מיקום'];
    if (!f || !Geo.running) return Geo.running ? ['wait', 'GPS מתאפס…'] : null;
    const a = Math.round(f.acc);
    return [a <= 6 ? 'good' : a <= 15 ? 'mid' : 'bad', `GPS ±${a} מ'`];
  }
  function drawGpsLive() {
    const el = $('#gpsLive');
    if (!el) return;
    const v = gpsLiveText();
    el.hidden = !v;
    if (v) { el.className = 'gps-live ' + v[0]; el.textContent = v[1]; }
  }
  if (window.Geo) {
    let lastDraw = 0;
    Geo.on(() => { if (Date.now() - lastDraw > 700) { lastDraw = Date.now(); drawGpsLive(); } });
    setInterval(drawGpsLive, 4000); // מדידה שהתיישנה (אין קליטה) מתעדכנת גם בלי מדידה חדשה
  }
  function renderGps(t, box) {
    box = box || $('#gpsBox');
    if (!box || t.id !== curTreeId) return;
    const has = t.lat != null;
    const label = t._gpsBusy ? (t._gpsAcc != null ? `מאתר… ±${Math.round(t._gpsAcc)}מ'` : 'מאתר…')
      : has ? `נ"צ ✓${t.acc != null ? ` ±${Math.round(t.acc)}מ'` : t.gpsSrc === 'map' ? ' (מפה)' : ''}${t._gpsRefine ? ' · משפר…' : ''}` : 'נ"צ';
    // נ"צ נלקח רק בלחיצה. כשיש כבר נ"צ, לחיצה שואלת אם לעדכן
    box.replaceChildren(
      h('button', { class: 'btn big' + (has ? ' ok' : ''), disabled: t._gpsBusy ? '' : null, onclick: () => {
        if (has && !t._gpsRefine && !confirm(`לעץ כבר יש נ"צ (${t.lat.toFixed(5)}, ${t.lon.toFixed(5)}). לעדכן למיקום הנוכחי?`)) return;
        captureGps(t);
      } }, icon('pin'), label),
      h('button', { class: 'btn big', disabled: t._gpsBusy ? '' : null, onclick: () => refineOnMap(t) }, has ? '🗺 דייק במפה' : '🗺 סמן במפה'),
      h('span', { id: 'gpsLive', class: 'gps-live', hidden: '' }));
    drawGpsLive();
  }

  // GPS "חם" (1.159: כבר מפתיחת האפליקציה, לא רק כשסקר פתוח): כל עוד האפליקציה על המסך המכשיר כבר מאתר ברקע (js/geo.js),
  // כך שגם הנ"צ של העץ הראשון לא מחכה שה-GPS יידלק ויתאפס. כשהמסך כבה הדפדפן עוצר את ה-GPS, וברגע שהמסך נדלק הוא חוזר מיד.
  // רק אם כבר אישרו מיקום: לא מקפיצים בקשת הרשאה רק מפתיחת האפליקציה
  const GPS_KEY = 'app';
  async function gpsWarm() {
    if (window.Geo && (await Geo.permission()) === 'granted') Geo.hold(GPS_KEY);
  }
  gpsWarm();

  // נ"צ לעץ. שלב 1: מיקום מהיר (מדידות מ-3 השניות האחרונות של ה-GPS החם): נשמר מיד כשיש עד 12 מ', אחרי 3 שניות עד 25 מ',
  // ואחרי 30 שניות מה שיש. שלב 2 (משפר, 1.159: מדידה ארוכה): עד 30 שניות נוספות ממצעים מדידות חדשות כל עוד לא זזים מהמקום ולא לחצו נ"צ לעץ אחר,
  // ומעדכנים את העץ כשהדיוק משתפר. מי שנשאר לעמוד ליד העץ מקבל מיצוע ארוך ומדויק יותר, ומי שממשיך ללכת לא מחכה לכלום
  let gpsRefining = null;
  async function captureGps(t, quiet) {
    if (!navigator.geolocation || !window.Geo) { toast('אין GPS בדפדפן הזה'); return; }
    if (gpsRefining) gpsRefining(); // לחיצה חדשה (גם באותו עץ) עוצרת את השיפור הקודם
    const sv = cur; // הסקר של העץ (אם בינתיים עברו לסקר אחר, הנ"צ נשמר בכל זאת בסקר הנכון)
    const save = b => {
      t.lat = b.lat; t.lon = b.lon; t.acc = Math.round(b.acc * 10) / 10; t.gpsTime = b.t; delete t.gpsSrc;
      if (cur === sv) { saveSoon(); refreshRow(t); } else if (sv && sv.trees.includes(t)) DB.putSurvey(sv).catch(saveFailed);
    };
    t._gpsBusy = true; delete t._gpsAcc; renderGps(t);
    const b = await Geo.get({ fresh: 3000, good: 12, ok: 25, settle: 3000, timeout: 30000,
      onProgress: p => { if (t._gpsBusy && t._gpsAcc !== p.acc) { t._gpsAcc = p.acc; renderGps(t); } } });
    t._gpsBusy = false; delete t._gpsAcc;
    gpsWarm(!!cur); // אחרי אישור ההרשאה בלחיצה הראשונה: מכאן ה-GPS נשאר חם
    if (!b) {
      renderGps(t);
      const denied = Geo.error && Geo.error.code === 1;
      if (!quiet || denied) toast(denied ? 'צריך לאשר גישה למיקום (מיקום מדויק) לדפדפן' : 'לא הצלחתי לקבל מיקום. נסה שוב בשטח פתוח, או סמן במפה.', 4000);
      return;
    }
    save(b);
    if (b.acc > 25) toast(`הנ"צ נשמר בדיוק נמוך (±${Math.round(b.acc)} מ'). אפשר לדייק במפה`, 3500);
    // שלב 2: שיפור
    const anchor = { lat: b.lat, lon: b.lon };
    const pool = Geo.recent(3000).filter(f => Geo.dist(f, anchor) <= Math.max(8, 2 * f.acc));
    let n = pool.length, stopT = 0, off = null;
    const stop = () => {
      if (gpsRefining !== stop) return;
      gpsRefining = null; if (off) off(); clearTimeout(stopT); Geo.release(stop);
      delete t._gpsRefine; renderGps(t);
    };
    gpsRefining = stop; t._gpsRefine = true; Geo.hold(stop); renderGps(t);
    off = Geo.on(f => {
      if (!f) return;
      // זזו מהמקום (הולכים לעץ הבא): עוצרים, הנ"צ שכבר נשמר נשאר
      if ((f.spd != null && f.spd > 0.8) || Geo.dist(f, anchor) > Math.max(8, 2 * f.acc, 2 * b.acc)) return stop();
      if (t.gpsSrc === 'map' || t.lat == null) return stop(); // בינתיים סימנו במפה או מחקו
      pool.push(f); n++;
      const nb = Geo.blend(pool);
      if (nb && (nb.acc < t.acc || nb.n > 1)) save(nb);
      renderGps(t);
    });
    stopT = setTimeout(stop, 30000);
  }

  // ---------- תמונות ----------
  let pickTarget = null;
  function pickPhoto(inputId) {
    pickTarget = curTreeId;
    const inp = $('#' + inputId);
    inp.value = '';
    inp.click();
  }
  // שומרת תמונה אחת לעץ: (סימון אם ביקשו) -> טאבלט -> רישום בסקר. מחזירה false אם לא נשמרה,
  // 'cancel' אם במסך הסימון לחצו ביטול, ו-'retake' אם בחרו לצלם שוב (רק כשמגיעים מהמצלמה של האפליקציה)
  // background: מחזירה מיד אחרי ההחלטה במסך הסימון, והשמירה ממשיכה ברקע (המצלמה נסגרת בלי לחכות)
  // cam (מהמצלמה של האפליקציה): { better } הצילום האיכותי שעוד בדרך (file הוא הפריים מהווידאו), more: כפתור "שמור וצלם עוד".
  // מחזירה 'more' כשבחרו "שמור וצלם עוד"
  async function addPhoto(t, file, annotate, canRetake, background, cam) {
    cam = cam || {};
    // ההקטנה רצה במקביל למסך הסימון, שנפתח מיד על התמונה המקורית.
    // כשהצילום האיכותי עוד בדרך, מקטינים את מה שמוצג בעורך בסוף (או את הצילום האיכותי ברגע שהוחלף בעורך)
    let processing = null;
    const process = src => { processing = processImage(src); processing.catch(() => {}); };
    if (!cam.better || !annotate) process(file);
    let strokes = [];
    if (annotate) {
      // שמור: עם הסימונים אם ציירו, בלי אם לא. ביטול: התמונה לא נשמרת
      try {
        strokes = await Annotate.open(file, [], { saveLabel: 'שמור', cancelLabel: 'ביטול', retakeLabel: canRetake ? 'צלם שוב' : '',
          moreLabel: cam.more ? 'שמור וצלם עוד' : '', view: cam.view, upgrade: cam.better, onImage: process });
      }
      catch (err) { console.error(err); strokes = []; }
      if (strokes === 'retake') return 'retake';
      if (!strokes) return 'cancel';
    }
    if (!processing) process(file);
    const more = !!strokes.more;
    strokes = strokes.slice();
    const saving = savePhoto(t, processing, strokes);
    return background ? (more ? 'more' : true) : saving;
  }
  // השמירות בתור אחת אחרי השנייה, כדי שבכמה תמונות ברצף רק הראשונה תיכנס לדוח
  let photoSaveChain = Promise.resolve();
  function savePhoto(t, processing, strokes) {
    const sv = cur; // הסקר של העץ, כפי שהיה בזמן הצילום
    const run = photoSaveChain.then(() => savePhotoNow(t, processing, strokes, sv));
    photoSaveChain = run.catch(() => {});
    return run;
  }
  async function savePhotoNow(t, processing, strokes, sv) {
    try {
      const p = await processing;
      let rec = { id: p.id, blob: p.blob, thumb: p.thumb, w: p.w, h: p.h };
      if (strokes.length) rec = await applyStrokes(rec, p.blob, strokes);
      await DB.putPhoto(rec);
      // בעץ מפוצל: התמונה עוברת למספר הראשון שעוד אין לו תמונה
      let sub = null;
      if (Core.splitActive(t)) {
        const nums = Core.expandNum(t.num);
        sub = nums.find(n => !t.photos.some(x => Core.photoSub(t, x) === n)) || nums[0];
      }
      const np = { id: p.id, w: p.w, h: p.h, sub, inReport: false, note: '', taken: Date.now() };
      // הראשונה בקבוצה נכנסת לדוח, השאר לא (אפשר לשנות)
      // תמונה חדשה בעץ שיש בו רק תמונות מהסקר הקודם: החדשה נכנסת לדוח במקומן
      const group = t.photos.filter(x => Core.groupKey(t, x) === Core.groupKey(t, np));
      np.inReport = !group.some(x => !x.fromOld);
      if (np.inReport) group.forEach(x => { x.inReport = false; });
      t.photos.push(np);
      // כל תמונה נרשמת בסקר מיד, גם אם האפליקציה תיסגר באמצע. השמירה ממשיכה ברקע אחרי שהמצלמה נסגרת, אז אם בינתיים
      // יצאו מהסקר (לדף הראשי או לסקר אחר), שומרים את הסקר של העץ ולא את מה שפתוח עכשיו (אחרת התמונה הייתה הולכת לאיבוד)
      if (!sv || cur === sv) await saveNow();
      else { await DB.putSurvey(sv); Sync.kick(true); return true; }
      refreshRow(t);
      if (t.id === curTreeId) renderPhotos();
      Sync.kick(true);
      return true;
    } catch (err) {
      console.error(err);
      toast('לא הצלחתי לשמור את התמונה: ' + err.message);
      return false;
    }
  }

  // "צלם": המצלמה של האפליקציה (מהירה). עם סימון: לחיצה מצלמת ועוברת ישר לסימון, ומשם שומרים או מצלמים שוב.
  // בלי סימון (כבוי בהגדרות): התמונה במסך מלא עם "החלף תמונה" / "סיום". בסקר לבנייה מסך הסימון בלי כלי ציור. השמירה ממשיכה ברקע אחרי שהמצלמה נסגרת.
  // אם אין גישה — אפליקציית המצלמה של המכשיר
  async function takePhotos() {
    const t = treeById(curTreeId);
    if (!t) return;
    if (await DB.getKV('inAppCamera', true)) {
      // בסקר לבנייה אותו מסלול כמו ביציבות, אבל המסך אחרי הצילום בלי כלי ציור (רק בהירות, הגדלה, שמור / שמור וצלם עוד / צלם שוב)
      const annotate = await DB.getKV('annotateAfter', true), view = Construction.isConstruction(cur);
      try {
        // עם סימון: העורך נפתח מיד על הפריים של רגע הלחיצה, ו"שמור וצלם עוד" חוזר למצלמה לתמונה נוספת לאותו עץ
        // (הראשונה נשארת בדוח, כמו בכל תמונה נוספת)
        await Camera.open(async (blob, extra) => {
          const r = await addPhoto(t, blob, annotate, annotate, true, Object.assign({ more: true, view }, extra));
          return r === true ? 'close' : r === 'more' ? true : r;
        }, { title: `עץ ${t.num || ''} ${t.species || ''}`.trim(), doneLabel: 'סגור', review: !annotate, instant: annotate, fast: await DB.getKV('camFast', true), maxSide: await DB.getKV('photoMax', 2000), onError: m => toast(m, 2500) });
        return;
      } catch (e) {
        toast('המצלמה של האפליקציה לא זמינה (' + e.message + '), פותח את מצלמת המכשיר', 3000);
      }
    }
    pickPhoto('camInput');
  }

  for (const id of ['camInput', 'galInput']) {
    document.getElementById(id).addEventListener('change', async e => {
      const files = [...e.target.files];
      const t = cur && treeById(pickTarget);
      if (!t || !files.length) return;
      toast(files.length > 1 ? `שומר ${files.length} תמונות…` : 'שומר תמונה…', 1500);
      // אחרי צילום: מסך ציור (כמו בטלגרם) לפני שהתמונה נשמרת ונשלחת
      const annotate = id === 'camInput' && files.length === 1 && await DB.getKV('annotateAfter', true);
      for (const f of files) await addPhoto(t, f, annotate, false, false, { view: Construction.isConstruction(cur) });
    });
  }

  async function processImage(file) {
    const maxSide = await DB.getKV('photoMax', 2000);
    let src;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (_) {
      const url = URL.createObjectURL(file);
      try { src = await new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = () => rej(new Error('קובץ תמונה לא נתמך')); img.src = url; }); }
      finally { URL.revokeObjectURL(url); }
    }
    const sw = src.width, sh = src.height;
    const draw = (max, q) => {
      const s = Math.min(1, max / Math.max(sw, sh));
      const c = document.createElement('canvas');
      c.width = Math.round(sw * s); c.height = Math.round(sh * s);
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      return new Promise(r => c.toBlob(b => { const o = { blob: b, w: c.width, h: c.height }; c.width = c.height = 0; r(o); }, 'image/jpeg', q));
    };
    // התמונה מהמצלמה בגודל מלא תופסת עשרות מגה בזיכרון: משחררים אותה מיד ולא מחכים לדפדפן,
    // כדי שהטאבלט לא ייתקע או יסגור את האפליקציה אחרי הרבה תמונות ברצף
    let big, th;
    try { big = await draw(maxSide, 0.85); th = await draw(320, 0.7); }
    finally { if (src.close) src.close(); }
    return { id: uid(), blob: big.blob, thumb: th.blob, w: big.w, h: big.h };
  }

  // העתק של תמונה לסקר אחר (סקר חוזר, מוסדות נוספים). תמונה שכבר בגוגל דרייב נשארת באותו קובץ של הסקר המקורי
  // (odShared) גם כשהיא נמצאת בטאבלט, כדי שלא תעלה לדרייב פעם נוספת. null = אין לתמונה קובץ בשום מקום
  async function copyPhoto(p, extra) {
    const np = Object.assign({}, p, { id: uid() }, extra);
    delete np.odName; keepTgSrc(np, p);
    const d = await DB.getPhoto(p.id), here = !!(d && d.blob);
    if (p.odId && (!here || (p.ver || 0) === (p.odVer || 0))) np.odShared = true;
    else if (here) { delete np.odId; delete np.odVer; delete np.odShared; } // עוד לא בענן: תעלה לתיקיית הסקר החדש
    else if (np.tgSrc) np.odShared = true; // רק בטלגרם
    else return null;
    await DB.putPhoto(here ? Object.assign({}, d, { id: np.id }) : { id: np.id, thumb: d && d.thumb, w: p.w, h: p.h, cloud: true });
    return np;
  }
  async function makeThumb(blob) {
    const src = await createImageBitmap(blob);
    const s = Math.min(1, 320 / Math.max(src.width, src.height));
    const c = document.createElement('canvas');
    c.width = Math.round(src.width * s); c.height = Math.round(src.height * s);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    if (src.close) src.close();
    return new Promise(r => c.toBlob(b => { c.width = c.height = 0; r(b); }, 'image/jpeg', 0.7));
  }

  // שומר את המקור בצד, ומחליף את התמונה בגרסה עם הסימונים (זו שנכנסת לדוח, לטלגרם ולגוגל דרייב)
  async function applyStrokes(rec, orig, strokes) {
    const blob = strokes.length ? await Annotate.flatten(orig, strokes) : orig;
    return Object.assign({}, rec, { blob, orig: strokes.length ? orig : null, strokes, thumb: await makeThumb(blob) });
  }

  async function editPhoto(t, p) {
    const rec = await DB.getPhoto(p.id);
    if (!rec) return;
    if (!rec.blob) { // התמונה פונתה מהטאבלט: מורידים אותה מגוגל דרייב
      try { rec.blob = await photoBlob(cur, p.id); } catch (e) { toast('לא ניתן לטעון את התמונה מהענן: ' + e.message, 4000); return; }
      if (!rec.blob) { toast('התמונה לא נמצאה בגוגל דרייב ולא בטלגרם', 4000); return; }
    }
    const orig = rec.orig || rec.blob;
    let strokes = await Annotate.open(orig, rec.strokes || [], { saveLabel: 'שמור', cancelLabel: 'ביטול',
      onDownload: async st => {
        try { await deliver(st.length ? await Annotate.flatten(orig, st) : orig, photoOneName(t, p)); } catch (e) { toast('ההורדה נכשלה: ' + e.message, 4000); }
      } });
    if (!strokes) return;
    strokes = strokes.slice();
    // נפתח רק לצפייה ונשמר בלי שינוי: לא מעלים שוב לטלגרם ולגוגל דרייב
    if (JSON.stringify(strokes) === JSON.stringify(rec.strokes || [])) return;
    await DB.putPhoto(await applyStrokes(rec, orig, strokes));
    const old = thumbUrls.get(p.id);
    if (old) { URL.revokeObjectURL(old); thumbUrls.delete(p.id); }
    p.ver = (p.ver || 0) + 1; // מסמן שצריך להחליף את התמונה בטלגרם ובגוגל דרייב
    // תמונה מהסקר הקודם ששונתה: הופכת לתמונה של הסקר הזה. נשלחת לטלגרם כתמונה חדשה ונשמרת בתיקייה של הסקר הזה,
    // והתמונה הישנה (בטלגרם ובקובץ של הסקר הקודם) לא משתנה
    delete p.tgSrc; if (TGRead.linked(p)) p.tgNo = true; // ההודעה בטלגרם היא של התמונה לפני הציור
    if (p.fromOld) { delete p.fromOld; delete p.tgMsgId; delete p.tgVer; }
    if (p.odShared) { delete p.odShared; delete p.odId; delete p.odName; delete p.odVer; }
    await saveNow();
    refreshRow(t); renderPhotos();
    Sync.kick(true);
  }

  async function renderPhotos() {
    const box = $('#photosBox');
    const t = treeById(curTreeId);
    if (!box || !t) return;
    // עץ בלי תמונה: כפתור הצילום מודגש עד שמצלמים
    const shoot = $('#shootBtn');
    if (shoot) shoot.classList.toggle('needs-photo', !t.photos.length);
    const split = Core.splitActive(t);
    const nums = split ? Core.expandNum(t.num) : [];
    if (!t.photos.length) { box.replaceChildren(h('div', { class: 'muted' }, 'אין תמונות לעץ הזה')); return; }
    const picking = phPickFor === t.id; // מצב בחירת תמונות להורדה
    const items = await Promise.all(t.photos.map(async p => {
      const url = await thumbUrl(p.id);
      // סקר לבנייה: שדה אחד לתמונה, גם לאקסל (התווית בנספח, למשל 7-9) וגם לטלגרם
      const shared = Construction.isConstruction(cur) && !split;
      const noteIn = shared
        ? h('input', { class: 'in note-in', value: Construction.photoName(t, p), placeholder: 'שם התמונה (מספר העץ, למשל 7-9)', title: 'אוטומטית מספר העץ. אפשר לשנות, למשל 7-9',
            // ריק או בדיוק מספר העץ = אוטומטי (מתעדכן כשמספר העץ משתנה); כל דבר אחר = שם ידני
            oninput: e => { const v = e.target.value.trim(); p.trees = p.note = v === String(t.num || '').trim() ? '' : v; saveSoon(); Sync.kick(); },
            onchange: e => { if (!e.target.value.trim()) e.target.value = Construction.photoName(t, p); } })
        : h('input', { class: 'in note-in', value: p.note || '', placeholder: 'שם / פרטים (לטלגרם בלבד)',
            oninput: e => { p.note = e.target.value; saveSoon(); Sync.kick(); } });
      const picked = picking && phPickIds.has(p.id);
      const togglePh = () => { phPickIds.has(p.id) ? phPickIds.delete(p.id) : phPickIds.add(p.id); renderPhotos(); };
      return h('div', { class: 'ph-card' + (p.inReport ? ' in-report' : '') + (picking ? ' pick' : '') + (picked ? ' picked' : '') },
        h('div', { class: 'ph' },
          h('img', { src: url, alt: 'תמונה של עץ ' + Core.photoLabel(t, p), onclick: () => picking ? togglePh() : editPhoto(t, p) }), // לחיצה על התמונה: מסך מלא עם סימון ובהירות (ori), גם אחרי שנשמרה. במצב בחירה: מסמנת להורדה
          picking ? h('button', { class: 'ph-pick', 'aria-pressed': String(picked), 'aria-label': 'סמן להורדה', onclick: togglePh }, picked ? icon('check') : null) : null,
          h('span', { class: 'sync' },
            p.fromOld && !Sync.tgMissing(p) && !p.tgMsgId ? null : p.tgMsgId ? h('span', { class: 'tg', title: 'גובתה בטלגרם' }, 'TG ✓') : h('span', { class: 'tg pending', title: 'ממתינה לשליחה לטלגרם' }, 'TG …'),
            p.odId ? h('span', { class: 'od', title: 'נשמרה בגוגל דרייב' }, 'GD ✓') : null),
          picking ? null : h('button', { class: 'pen', title: 'סימון ובהירות', 'aria-label': 'סימון ובהירות', onclick: () => editPhoto(t, p) }, '✏️'),
          picking ? null : h('button', { class: 'del', title: 'מחק', 'aria-label': 'מחק תמונה', onclick: async () => {
            if (!confirm('למחוק את התמונה מהסקר? אם כבר נשלחה, היא נשארת בטלגרם.')) return;
            const key = Core.groupKey(t, p);
            t.photos = t.photos.filter(x => x !== p);
            Core.ensureReportPhoto(t, key);
            await DB.deletePhoto(p.id);
            await saveNow(); refreshRow(t); renderPhotos();
          } }, '🗑')),
        h('label', { class: 'row in-report-toggle' },
          h('input', { type: 'checkbox', checked: !!p.inReport, onchange: e => { p.inReport = e.target.checked; saveSoon(); renderPhotos(); } }),
          'בדוח'),
        split ? h('select', { class: 'in', 'aria-label': 'לאיזה עץ', onchange: e => {
          const old = Core.groupKey(t, p);
          p.sub = Number(e.target.value);
          p.inReport = !t.photos.some(x => x !== p && x.inReport && Core.groupKey(t, x) === p.sub);
          Core.ensureReportPhoto(t, old);
          saveSoon(); renderPhotos(); Sync.kick();
        } }, nums.map(n => h('option', { value: n, selected: Core.photoSub(t, p) === n ? 'selected' : null }, 'עץ ' + n))) : null,
        noteIn,
        cur.trees.length > 1 ? h('select', { class: 'in move-sel', 'aria-label': 'העבר את התמונה לעץ אחר', onchange: e => { const to = treeById(e.target.value); if (to) movePhoto(t, p, to); } },
          h('option', { value: '' }, '↔ העבר לעץ אחר…'),
          cur.trees.filter(x => x !== t).map(x => h('option', { value: x.id }, ['עץ', x.num || '(בלי מספר)', x.species].filter(Boolean).join(' ')))) : null);
    }));
    const hint = h('div', { class: 'muted small', style: 'margin-top:6px' },
      'כל התמונות מגובות בטלגרם. רק המסומנות "בדוח" נכנסות לנספח התמונות.');
    box.replaceChildren(photoPickBar(t), h('div', { class: 'photos' }, items), hint);
  }

  // ---------- הורדת תמונות כקובץ (1.251, ori) ----------
  // בעץ: "⬇ הורדה" (תמונה אחת יורדת מיד; כמה: בחירה / בחר הכל → ZIP). ברשימת העצים: בחירה → "⬇ תמונות" (app-trees.js).
  // בתמונה עצמה: כפתור "⬇ הורד" בעורך. יורדת התמונה כמו שהיא בדוח (עם הסימונים)
  let phPickFor = null, phPickIds = new Set();
  function photoPickBar(t) {
    if (phPickFor !== t.id) phPickIds = new Set();
    const picking = phPickFor === t.id;
    const busyRun = async (btn, fn) => { btn.disabled = true; try { await fn(); } finally { btn.disabled = false; } };
    if (!picking) return h('div', { class: 'row ph-dl-row' },
      h('button', { class: 'btn small', title: t.photos.length > 1 ? 'לבחור אילו תמונות להוריד (או את כולן) בקובץ ZIP' : 'הורדת התמונה כקובץ',
        onclick: e => t.photos.length > 1 ? (phPickFor = t.id, phPickIds = new Set(), renderPhotos()) : busyRun(e.currentTarget, () => downloadPhotos([{ t, p: t.photos[0] }])) },
        '⬇ ' + (t.photos.length > 1 ? 'הורדת תמונות' : 'הורדת התמונה')));
    for (const id of [...phPickIds]) if (!t.photos.some(p => p.id === id)) phPickIds.delete(id);
    const all = t.photos.every(p => phPickIds.has(p.id));
    const done = () => { phPickFor = null; phPickIds = new Set(); renderPhotos(); };
    return h('div', { class: 'pick-bar ph-dl-row' },
      h('span', { class: 'pick-count' }, phPickIds.size ? `נבחרו ${phPickIds.size} מתוך ${t.photos.length}` : 'סמן תמונות להורדה'),
      h('button', { class: 'btn small', onclick: () => { phPickIds = all ? new Set() : new Set(t.photos.map(p => p.id)); renderPhotos(); } }, all ? 'נקה בחירה' : 'בחר הכל'),
      h('button', { class: 'btn small primary', disabled: !phPickIds.size, onclick: e => busyRun(e.currentTarget, async () => {
        if (await downloadPhotos(t.photos.filter(p => phPickIds.has(p.id)).map(p => ({ t, p })))) done();
      }) }, '⬇ הורד' + (phPickIds.size > 1 ? ' (ZIP)' : '')),
      h('button', { class: 'btn small', onclick: done }, 'ביטול'));
  }
  // שם הקובץ בתוך ה-ZIP: באנגלית (כמו ב-ZIP של ההפקה), כדי שווינדוס יפתח בלי ג'יבריש. tree_<מספר>[_<תת-עץ>]_<מספר התמונה בעץ>
  function photoZipName(t, p) {
    const num = String(t.num || '').replace(/[^0-9,-]+/g, '') || 'x';
    const sub = Core.photoSub(t, p);
    return `tree_${num}${sub ? '_' + sub : ''}_${t.photos.indexOf(p) + 1}`;
  }
  // תמונה אחת: שם הסקר - עץ 12 - 2.jpg
  function photoOneName(t, p) {
    const n = t.photos.indexOf(p) + 1;
    return `${fileBase()} - עץ ${safeName(t.num || t.species || '') || 'בלי מספר'}${t.photos.length > 1 ? ' - ' + n : ''}.jpg`;
  }
  // items = [{t, p}]. אחת: קובץ jpg. כמה: ZIP. תמונה שפונתה מהטאבלט נטענת מגוגל דרייב. מחזיר true אם ירד משהו
  async function downloadPhotos(items) {
    items = items.filter(x => x.p);
    if (!items.length) { toast('אין תמונות להורדה'); return false; }
    await saveNow();
    if (items.length === 1) {
      const { t, p } = items[0];
      const b = await photoBlob(cur, p.id).catch(() => null);
      if (!b) { toast('לא ניתן לטעון את התמונה (אין אותה בטאבלט ולא בגוגל דרייב)', 4000); return false; }
      await deliver(b, photoOneName(t, p));
      return true;
    }
    const zip = new JSZip(), used = new Set(), failed = [];
    const msg = h('div', { class: 'toast', role: 'status' }, 'אורז תמונות…');
    document.body.append(msg);
    try {
      let i = 0;
      for (const { t, p } of items) {
        msg.textContent = `אורז תמונות… ${++i}/${items.length}`;
        const b = await photoBlob(cur, p.id).catch(() => null);
        if (!b) { failed.push(Core.photoLabel(t, p)); continue; }
        let n = photoZipName(t, p), k = 2;
        while (used.has(n)) n = photoZipName(t, p) + '_' + k++;
        used.add(n);
        zip.file(n + '.jpg', b);
      }
      if (!used.size) { toast('לא ניתן לטעון את התמונות (אין אותן בטאבלט ולא בגוגל דרייב)', 4000); return false; }
      msg.textContent = 'יוצר קובץ ZIP…';
      const trees = new Set(items.map(x => x.t));
      const one = trees.size === 1 ? [...trees][0] : null;
      const blob = await zip.generateAsync({ type: 'blob' });
      await deliver(blob, `${fileBase()} - תמונות${one ? ' עץ ' + (safeName(one.num || one.species || '') || 'בלי מספר') : ''}.zip`);
      if (failed.length) toast(`${failed.length} תמונות לא ירדו (אין אותן בטאבלט ולא בגוגל דרייב): עץ ${failed.join(', ')}`, 6000);
      return true;
    } catch (e) {
      toast('ההורדה נכשלה: ' + e.message, 4000); return false;
    } finally { msg.remove(); }
  }

  // העברת תמונה לעץ אחר (למשל אחרי ייבוא סקר ישן שבו תמונה שויכה לעץ הלא נכון).
  // השם בגוגל דרייב והכיתוב בטלגרם מתעדכנים בסנכרון הבא לפי העץ החדש
  async function movePhoto(from, p, to) {
    const key = Core.groupKey(from, p);
    from.photos = from.photos.filter(x => x !== p);
    Core.ensureReportPhoto(from, key);
    p.sub = null;
    if (Core.splitActive(to)) {
      const nums = Core.expandNum(to.num);
      p.sub = nums.find(n => !to.photos.some(x => Core.photoSub(to, x) === n)) || nums[0];
    }
    // נכנסת לדוח רק אם לעץ החדש עוד אין תמונה בדוח (למספר הזה)
    p.inReport = !to.photos.some(x => x.inReport && Core.groupKey(to, x) === Core.groupKey(to, p));
    to.photos.push(p);
    await saveNow();
    refreshRow(from); refreshRow(to); renderPhotos();
    Sync.kick(true);
    toast(`התמונה הועברה לעץ ${to.num || to.species || ''}`.trim());
  }
