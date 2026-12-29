// רשימות עבודה: מנהל הסקרים הקודמים של הרשימה, דוח מנהלים
'use strict';
  // ---------- סקרים קודמים של הרשימה (1.128): שיוך אוטומטי רק לפי בקשה ועם אישור, הצגת הקובץ והתיקייה, הורדה מראש ----------
  // קובץ שהורד מראש נשמר בטאבלט (KV wlPrev:<id>), ו"פתח" משתמש בו בלי להוריד שוב. wlPrevIdx: מה הורד
  const PKEY = id => 'wlPrev:' + id;
  let prevIdx = null;
  async function prevIndex() { if (!prevIdx) prevIdx = (await DB.getKV('wlPrevIdx', {})) || {}; return prevIdx; }
  async function prevBlob(f) {
    let b = await DB.getKV(PKEY(f.id), null);
    if (b) return b;
    b = await OD.download(f.id);
    if (!b) throw new Error('הקובץ לא נמצא בדרייב');
    await DB.setKV(PKEY(f.id), b);
    const ix = await prevIndex(); ix[f.id] = Object.assign(ix[f.id] || {}, { size: b.size, t: Date.now() }); await DB.setKV('wlPrevIdx', ix);
    return b;
  }
  // ---------- אקסל בלי התמונות (1.233, ori: "התמונות רק מה-PDF, הרבה יותר מהיר") ----------
  // קובץ אקסל הוא ZIP. קוראים מהדרייב רק את סוף הקובץ (רשימת הקבצים שבתוכו), ואז רק את החלקים שאינם תמונות (xl/media),
  // ובונים מהם קובץ אקסל קטן ותקין: כל הנתונים של העצים בדיוק כמו באקסל, בלי התמונות (הן נלקחות מה-PDF).
  // בקובץ עם תמונות בפנים זה בערך פי 4-10 פחות להוריד. כל תקלה = הורדה רגילה של כל הקובץ (prevBlob)
  const LKEY = id => 'wlPrevLite:' + id;
  async function zipLite(id) {
    const size = await OD.size(id);
    if (!size) throw new Error('גודל הקובץ לא ידוע');
    const u16 = (b, o) => b[o] | (b[o + 1] << 8), u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
    const tailLen = Math.min(size, 66000);
    const t = await OD.range(id, size - tailLen, size - 1);
    if (!t) throw new Error('הקובץ לא נמצא בדרייב');
    if (t.full) return { whole: t.buf };
    const tail = t.buf;
    let e = -1;
    for (let i = tail.length - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('לא קובץ ZIP');
    const count = u16(tail, e + 10), cdSize = u32(tail, e + 12), cdOff = u32(tail, e + 16);
    if (count === 0xffff || cdOff === 0xffffffff) throw new Error('ZIP64');
    // רשימת הקבצים (central directory): בתוך הסוף שכבר ירד, או בבקשה נוספת
    let cd;
    if (cdOff >= size - tailLen) cd = tail.subarray(cdOff - (size - tailLen), cdOff - (size - tailLen) + cdSize);
    else { const r = await OD.range(id, cdOff, cdOff + cdSize - 1); if (!r || r.full) throw new Error('לא נקרא'); cd = r.buf; }
    const ents = [];
    for (let p = 0, i = 0; i < count; i++) {
      if (u32(cd, p) !== 0x02014b50) throw new Error('רשימת קבצים פגומה');
      const nl = u16(cd, p + 28), xl = u16(cd, p + 30), cl = u16(cd, p + 32), len = 46 + nl + xl + cl;
      const name = new TextDecoder().decode(cd.subarray(p + 46, p + 46 + nl));
      ents.push({ name, off: u32(cd, p + 42), rec: cd.subarray(p, p + len) });
      p += len;
    }
    ents.sort((a, b) => a.off - b.off);
    ents.forEach((x, i) => { x.end = i + 1 < ents.length ? ents[i + 1].off : cdOff; });
    const keep = ents.filter(x => !/^xl\/media\//i.test(x.name) && !/^xl\/printerSettings\//i.test(x.name));
    // חלקים צמודים מורידים בבקשה אחת
    const spans = [];
    for (const x of keep) { const s = spans[spans.length - 1]; if (s && s.end === x.off) { s.end = x.end; s.xs.push(x); } else spans.push({ off: x.off, end: x.end, xs: [x] }); }
    if (spans.length > 40) throw new Error('יותר מדי חלקים');
    const chunks = [], cds = [];
    let pos = 0;
    for (const s of spans) {
      const r = await OD.range(id, s.off, s.end - 1);
      if (!r || r.full || r.buf.length !== s.end - s.off) throw new Error('לא נקרא');
      for (const x of s.xs) {
        chunks.push(r.buf.subarray(x.off - s.off, x.end - s.off));
        const rec = x.rec.slice(); new DataView(rec.buffer).setUint32(42, pos, true); cds.push(rec);
        pos += x.end - x.off;
      }
    }
    const cdLen = cds.reduce((a, c) => a + c.length, 0), eocd = new Uint8Array(22), dv = new DataView(eocd.buffer);
    dv.setUint32(0, 0x06054b50, true); dv.setUint16(8, cds.length, true); dv.setUint16(10, cds.length, true); dv.setUint32(12, cdLen, true); dv.setUint32(16, pos, true);
    return { lite: new Blob([...chunks, ...cds, eocd], { type: 'application/vnd.ms-excel.sheet.macroEnabled.12' }), size };
  }
  // נשמר ב-KV wlPrevLite:<id>. archiveKit משתמש בו כשאין אקסל מלא, ומשלים את כל התמונות מה-PDF
  async function prevLite(f) {
    if (await DB.getKV(PKEY(f.id), null) || await DB.getKV(LKEY(f.id), null)) return;
    let z = null;
    try { z = await zipLite(f.id); } catch (e) { z = null; }
    if (!z || z.whole) { await prevBlob(f); return; } // לא הצליח (או שהשרת שלח הכול): הקובץ המלא
    await DB.setKV(LKEY(f.id), z.lite);
    const ix = await prevIndex(); ix[f.id] = Object.assign(ix[f.id] || {}, { size: z.lite.size, full: z.size, lite: 1, t: Date.now() }); await DB.setKV('wlPrevIdx', ix);
  }
  // (1.206) ה-PDF שליד האקסל (אותו שם): יורד מראש יחד איתו (KV wlPrevPdf:<id של האקסל>), כדי שסקר ישן שהתמונות שלו
  // רק ב-PDF ייפתח עם התמונות גם בלי קליטה, ושכפתור "PDF" יעבוד בלי קליטה. ix[id].pdf: 1 = הורד, 'none' = אין PDF כזה
  async function prevPdf(f) {
    const ix = await prevIndex();
    if (ix[f.id] && ix[f.id].pdf) return;
    const base = f.name.replace(/\.xls[xm]?$/i, '');
    let pf = null;
    for (const par of f.parents || []) { pf = await OD.findFile(par, base + '.pdf'); if (pf) break; }
    if (pf) {
      const b = await OD.download(pf.id); if (!b) return; await DB.setKV('wlPrevPdf:' + f.id, b);
      // קורא ה-PDF נשמר במטמון רק בשימוש הראשון: מביאים אותו עכשיו, כדי שקריאת התמונות תעבוד בלי קליטה
      for (const n of ['pdf.min.mjs', 'pdf.worker.min.mjs']) fetch('vendor/pdfjs/' + n).catch(() => {});
    }
    ix[f.id] = Object.assign(ix[f.id] || {}, { pdf: pf ? 1 : 'none' }); await DB.setKV('wlPrevIdx', ix);
  }
  // (1.222, ori: "פתח סקר" לקח יותר מדקה) אחרי ההורדה גם קוראים את האקסל ומקטינים את התמונות (archiveKit ב-app-cloud.js),
  // כדי שהפתיחה בשטח תהיה מיידית. ix[id].kit = הוכן. קבצים שהורדו בגרסה קודמת מוכנים ברקע בהפעלה הבאה
  // (1.231, ori: "האקסל וגם ה-PDF רק בגלל התמונות, עדיף שההורדה תהיה מהירה") ה-PDF יורד רק כשבאקסל אין תמונות:
  // archiveKit קורא את האקסל, ורק אם אין בו תמונות מביא את ה-PDF באותו שם (ושומר אותו, keep). ix[id].pdf: 1 = נשמר, 'skip' = לא נחוץ
  // (1.233) עבר ל"תמונות מהאקסל": מה שהוכן מהאקסל הקטן + ה-PDF נזרק, ומכינים מחדש מהאקסל המלא
  async function prevFull(f) {
    const ix = await prevIndex(), x = ix[f.id];
    if (!x || !x.lite) return;
    await DB.delKV(LKEY(f.id)).catch(() => {}); await DB.delKV('wlPrevKit:' + f.id).catch(() => {});
    delete x.lite; delete x.kit; delete x.pdf; await DB.setKV('wlPrevIdx', ix);
  }
  async function prevKit(f, step) {
    const ix = await prevIndex();
    if (ix[f.id] && ix[f.id].kit) { if (!ix[f.id].pdf) { ix[f.id].pdf = 'skip'; await DB.setKV('wlPrevIdx', ix); } return; }
    let ok = false;
    try { await archiveKit(f, step || (() => {}), true); ix[f.id] = Object.assign(ix[f.id] || {}, { kit: 1 }); ok = true; }
    catch (e) { ix[f.id] = Object.assign(ix[f.id] || {}, { kit: 'bad' }); } // קובץ שלא נקרא: "פתח" ינסה רגיל ויראה את השגיאה
    await DB.setKV('wlPrevIdx', ix);
    if (!ok) { if (step) step('מחפש PDF באותו שם…'); await prevPdf(f); return; } // האקסל לא נקרא: לפחות ה-PDF במכשיר
    if (!(ix[f.id] && ix[f.id].pdf)) { ix[f.id].pdf = (await DB.getKV('wlPrevPdf:' + f.id, null)) ? 1 : 'skip'; await DB.setKV('wlPrevIdx', ix); }
  }
  // (1.219, ori) סקר קודם מהאפליקציה שלא נמצא במכשיר: נתוני הסקר (KV wlPrevApp:<id>) והתמונות המלאות (במאגר התמונות,
  // לפי המזהה שלהן בסקר הקודם) יורדים מראש, כדי ש"פתח סקר" ייפתח עם התמונות גם בלי קליטה. ix['app:'+id] = הורד
  const appKey = e => 'app:' + e.id;
  async function prevApp(e, step) {
    step = step || (() => {});
    const ix = await prevIndex();
    const here = await DB.getSurvey(e.id).catch(() => null);
    let old = here && here.trees ? here : null;
    if (!old) {
      let txt = await DB.getKV('wlPrevApp:' + e.id, null);
      if (!txt) {
        if (!e.dataId) throw new Error('לסקר הזה אין נתונים בענן');
        const b = await OD.download(e.dataId);
        if (!b) throw new Error('נתוני הסקר לא נמצאו בדרייב');
        txt = await b.text(); JSON.parse(txt);
        await DB.setKV('wlPrevApp:' + e.id, txt);
      }
      old = JSON.parse(txt);
    }
    const nPh = (old.trees || []).reduce((a, t) => a + (t.photos || []).length, 0);
    let iPh = 0;
    const list = (old.trees || []).flatMap(t => t.photos || []);
    const one = async p => {
      const d = await DB.getPhoto(p.id);
      if (!(d && d.blob) && cloudHas(p)) {
        const b = await cloudPhoto(p);
        if (b) { const n = Object.assign({}, d || {}, { id: p.id, blob: b, w: p.w, h: p.h }); delete n.cloud; await DB.putPhoto(n); }
      }
      step(`מוריד תמונות… ${++iPh} מתוך ${nPh}`);
    };
    // 4 במקביל. שגיאה עוצרת את כולם, והניסיון הבא ממשיך ממה שחסר
    await Promise.all([0, 1, 2, 3].map(async () => { try { while (list.length) await one(list.shift()); } catch (e) { list.length = 0; throw e; } }));
    // (1.222) סקר שיובא מאקסל ישן: התמונות רק בתוך האקסל המקורי בדרייב. גם הוא נקרא ומוכן עכשיו, ולא בלחיצה על "פתח סקר"
    if (old.imported && old.odFolderId && old.odSrcName && !(old.trees || []).some(t => (t.photos || []).length) && !(await DB.getKV('wlPrevKit:src:' + old.id, null))) {
      const f = await OD.findFile(old.odFolderId, old.odSrcName).catch(() => null);
      if (f) { const kit = await archiveKit(f, () => {}, false).catch(() => null); if (kit) await DB.setKV('wlPrevKit:src:' + old.id, kit); }
    }
    ix[appKey(e)] = { t: Date.now(), pdf: 1 }; await DB.setKV('wlPrevIdx', ix);
  }
  // הסקר הקודם של השורה כבר במכשיר (הורד מראש)
  // (1.246) קובץ נחשב "במכשיר" רק כשהוא מוכן לגמרי (נתונים + PDF/תמונות + קריאה מוכנה), כמו ב-preTodo. קודם הספיק שהתחיל לרדת
  const prevHere = p => !!(p && prevIdx && (p.kind === 'file' ? p.f && prevIdx[p.f.id] && prevIdx[p.f.id].pdf && prevIdx[p.f.id].kit : p.e && (p.e.local || prevIdx[appKey(p.e)])));
  // הורדה מראש שסומנה במכשיר אחר (r.prev.pre): מורידים ברקע את מה שחסר במכשיר הזה, לכל הרשימות, מיד כשהאפליקציה נפתחת (1.130)
  // קובץ אחרי קובץ, כדי לא להכביד. אפשר להשהות (נשמר במכשיר: KV wlPreOff) ולהמשיך
  const pre = { run: false, off: false, hide: false, i: 0, n: 0, bad: 0, el: null, done: null, loaded: false, name: '', step: '', watch: null, fail: new Map(), why: '', tries: 0, timer: 0 };
  // (1.246, ori: "שויך אבל לא ירד") הורדה שנכשלה כבר לא נעלמת בשקט: pre.fail = מזהה ← סיבה (לתגית "⚠ לא ירד" בשורה ובמפה),
  // pre.why = למה ההורדה לא רצה בכלל (אין קליטה / לא מחובר לדרייב). הכדור נשאר עם הסיבה וכפתור "נסה שוב", וניסיון חוזר לבד
  const preKey = p => p && (p.kind === 'file' ? p.f && p.f.id : p.e && appKey(p.e));
  const preFail = p => pre.fail.get(preKey(p)) || '';
  const authErr = e => !!(e && ((root.OD && OD.AuthError && e instanceof OD.AuthError) || /להתחבר/.test(e.message || '')));
  function preRetry() { // ניסיון חוזר: אחרי 1, 2, 4… עד 30 דקות, רק כשהאפליקציה פתוחה (חזרה לאפליקציה / רשת מנסה מיד בכל מקרה)
    clearTimeout(pre.timer);
    const min = Math.min(30, 2 ** pre.tries++);
    pre.timer = setTimeout(() => { if (document.visibilityState !== 'hidden') prevAuto(); }, min * 60000);
  }
  // (1.233) f.xl = סומן "תמונות מהאקסל" (r.prev.xlPhotos) באחת השורות: מורידים את האקסל המלא, והתמונות ממנו
  const xlWanted = async () => { const w = new Set(); for (const l of await live()) for (const r of l.rows || []) if (!r.deleted && r.prev && r.prev.kind === 'file' && r.prev.f && r.prev.xlPhotos) w.add(r.prev.f.id); return w; };
  const preTodo = async () => {
    const ix = await prevIndex(), seen = new Set(), out = [], xl = await xlWanted();
    const ready = id => ix[id] && ix[id].pdf && ix[id].kit && (!xl.has(id) || !ix[id].lite);
    for (const l of await live()) if (!l.finished) for (const r of l.rows || [])
      if (!r.deleted && !r.sid && r.prev && r.prev.pre && r.prev.kind === 'file' && r.prev.f && !ready(r.prev.f.id) && !seen.has(r.prev.f.id)) { seen.add(r.prev.f.id); out.push(Object.assign({}, r.prev.f, { xl: xl.has(r.prev.f.id) })); }
      else if (!r.deleted && !r.sid && r.prev && r.prev.pre && r.prev.kind === 'app' && r.prev.e && !r.prev.e.local && !ix[appKey(r.prev.e)] && !seen.has(appKey(r.prev.e))) { seen.add(appKey(r.prev.e)); out.push({ app: r.prev.e }); }
    return out;
  };
  function prePill() {
    const { h } = U();
    if (!pre.el) { pre.el = h('div', { class: 'wl-prepill', role: 'status' }); document.body.append(pre.el); }
    const left = pre.n - pre.i, warn = !pre.run && !pre.off && (pre.why || pre.fail.size);
    pre.el.hidden = pre.hide || (!pre.run && !(pre.off && left > 0) && !warn);
    // (1.228, ori: "לא מראה לי מה מצב ההורדה") גם חלון "סקרים קודמים" מציג את אותה התקדמות, בזמן אמת
    if (pre.watch) try { pre.watch(); } catch (e) { pre.watch = null; }
    if (pre.el.hidden) return;
    if (warn) {
      const n = pre.why ? Math.max(left, pre.fail.size) : pre.fail.size, auth = /דרייב/.test(pre.why);
      pre.el.replaceChildren(
        h('span', { class: 'wl-pretxt', style: 'color:var(--danger, #c62828);font-weight:700' }, `⚠ ${n === 1 ? 'סקר קודם אחד לא ירד' : n + ' סקרים קודמים לא ירדו'} למכשיר: ${pre.why || [...pre.fail.values()].pop()}`),
        auth ? h('button', { class: 'btn primary', onclick: async () => { try { await OD.beginLogin(); } catch (e) { U().toast(e.message + ' (אפשר להתחבר מההגדרות)', 5000); } } }, 'התחבר לדרייב')
          : h('button', { class: 'btn', onclick: () => { pre.tries = 0; prevAuto(); } }, '↻ נסה שוב'),
        h('button', { class: 'icon-btn', title: 'הסתר', 'aria-label': 'הסתר', onclick: () => { pre.hide = true; prePill(); } }, '✕'));
      return;
    }
    pre.el.replaceChildren(
      h('span', { class: 'wl-pretxt' }, pre.off ? `הורדת סקרים קודמים מושהית (נשארו ${left})` : preText()),
      pre.off ? h('button', { class: 'btn', onclick: () => preSet(false) }, '▶ המשך') : h('button', { class: 'btn', onclick: () => preSet(true) }, '⏸ השהה'),
      h('button', { class: 'icon-btn', title: 'הסתר', 'aria-label': 'הסתר', onclick: () => { pre.hide = true; prePill(); } }, '✕'));
  }
  // "מוריד סקר 3 מתוך 12: <שם> · מכין את התמונות… 5 מתוך 40"
  const preText = () => `מוריד סקר ${Math.min(pre.i + 1, pre.n)} מתוך ${pre.n}` + (pre.name ? ': ' + pre.name : '') + (pre.step ? ' · ' + pre.step : '');
  async function preSet(off) { pre.off = off; pre.hide = false; await DB.setKV('wlPreOff', off); prePill(); if (!off) prevAuto(null, pre.done); }
  async function prevAuto(l, done) {
    if (done) pre.done = done;
    if (!pre.loaded) { pre.off = !!(await DB.getKV('wlPreOff', false)); pre.loaded = true; }
    if (pre.run) { pre.again = true; return; }
    pre.run = true; pre.again = false;
    try {
      let fs = await preTodo();
      pre.i = 0; pre.n = fs.length; pre.bad = 0;
      const want = new Set(fs.map(f => f.app ? appKey(f.app) : f.id));
      for (const k of [...pre.fail.keys()]) if (!want.has(k)) pre.fail.delete(k); // כבר לא צריך (ירד, השיוך בוטל, נפתח סקר)
      pre.why = '';
      if (!fs.length || pre.off) return;
      // (1.246) בלי קליטה / בלי חיבור לדרייב: לא יוצאים בשקט, השורות מסומנות "⚠ לא ירד" והכדור אומר למה
      if (navigator.onLine === false) { pre.why = 'אין קליטה'; return; }
      if (!(await OD.connected())) { pre.why = 'לא מחובר לגוגל דרייב'; return; }
      prePill();
      let ok = 0;
      // (1.231) שני סקרים במקביל: ההורדה מהדרייב איטית יותר מהעיבוד, כך שכל אחד מחכה פחות
      const queue = fs.slice();
      const worker = async () => {
        while (queue.length) {
          if (pre.off || navigator.onLine === false || pre.why) return;
          const f = queue.shift(), key = f.app ? appKey(f.app) : f.id;
          pre.name = f.app ? (f.app.siteName || f.app.site || 'סקר באפליקציה') : f.name.replace(/\.xls[xm]?$/i, '');
          const step = t => { pre.step = t; prePill(); };
          try {
            if (f.app) await prevApp(f.app, step);
            else if (f.xl) { await prevFull(f); step('מוריד את האקסל המלא…'); await prevBlob(f); await prevKit(f, step); }
            else { step('מוריד את נתוני האקסל (בלי התמונות)…'); await prevLite(f); await prevKit(f, step); }
            // (1.246) PDF שלא ירד (prevPdf חוזר בשקט) = לא מוכן: נחשב כישלון ולא "הורד"
            if (!f.app) { const x = (await prevIndex())[f.id]; if (!(x && x.pdf && x.kit)) throw new Error('ה-PDF שליד האקסל לא ירד'); }
            ok++; pre.fail.delete(key);
          } catch (e) {
            pre.bad++; pre.fail.set(key, (e && e.message) || 'שגיאה');
            if (authErr(e)) pre.why = 'החיבור לגוגל דרייב נותק'; // כל השאר ייכשלו באותו אופן: עוצרים
          }
          pre.i++; pre.step = ''; prePill();
        }
      };
      await Promise.all([worker(), worker()]);
      pre.name = '';
      if (navigator.onLine === false && queue.length) pre.why = 'הקליטה נפלה באמצע';
      if ((ok || pre.bad) && !pre.off) U().toast([ok ? `${ok} סקרים קודמים הורדו מראש` : '', pre.bad ? `${pre.bad} לא ירדו: ${pre.why || [...pre.fail.values()].pop()}` : ''].filter(Boolean).join(', '), pre.bad ? 7000 : 4000);
      if (pre.done) try { pre.done(); } catch (e) { /* המסך כבר נסגר */ }
      if (pre.bad && !/דרייב/.test(pre.why)) preRetry(); else if (!pre.bad) pre.tries = 0; // בלי חיבור לדרייב אין טעם לנסות: מחכים להתחברות
    } catch (e) { pre.why = authErr(e) ? 'החיבור לגוגל דרייב נותק' : 'ההורדה נכשלה: ' + ((e && e.message) || ''); } finally { pre.run = false; prePill(); if (pre.again) { pre.again = false; setTimeout(() => prevAuto(), 500); } }
  }
  // ---------- פינוי סקרים קודמים שהורדו (1.232, ori: "שלא הכל יתפוצץ בגלל חוסר זיכרון") ----------
  // סקר קודם שהורד מראש (אקסל, PDF, תמונות מוכנות / נתוני סקר מהאפליקציה ותמונותיו) נשאר בטאבלט רק כל עוד יש שורה שצריכה אותו:
  // שורה ברשימה פעילה (לא "הסתיימה") שעוד לא נפתח בה סקר, או שהסקר שנפתח בה עוד לא הסתיים וכולו בדרייב.
  // אותו קובץ ששויך לאותו מוסד ברשימה אחרת נשאר כל עוד שם צריכים אותו. כל מה שנמחק נשאר בדרייב ואפשר להוריד שוב
  async function prevNeeded() {
    const lists = await live();
    if (!lists.length) return null; // הרשימות עוד לא נטענו במכשיר: לא מפנים כלום
    const idx = await cloudIdx(false).catch(() => new Map()), done = new Map();
    // הסקר החדש של השורה הסתיים וכל התמונות והנתונים שלו בדרייב (כמו בפינוי התמונות במסך הבית)
    const finished = async sid => {
      if (done.has(sid)) return done.get(sid);
      const s = await DB.getSurvey(sid).catch(() => null);
      let v;
      if (s && !s.deleted) v = !!(s.finished && !s.finishPending && s.odDataHash === Sync.hashSurvey(s) && Sync.allInCloud(s));
      else { const e = idx.get(sid); v = !!(e && e.finished && !e.deleted); } // לא במכשיר: לפי האינדקס בענן. לא ידוע = שומרים
      done.set(sid, v); return v;
    };
    const need = new Set();
    for (const l of lists) {
      if (l.finished) continue;
      for (const r of l.rows || []) {
        if (r.deleted || !r.prev || r.prev.none) continue;
        if (r.sid && await finished(r.sid)) continue;
        const p = r.prev;
        if (p.kind === 'file' && p.f) need.add(p.f.id); else if (p.e) need.add(appKey(p.e));
      }
    }
    return need;
  }
  // מוחק מהטאבלט כל הורדה שאף שורה כבר לא צריכה. מחזיר כמה סקרים ובערך כמה MB
  async function prevCleanup() {
    const need = await prevNeeded();
    if (!need) return { n: 0, mb: 0 };
    const ix = await prevIndex();
    let n = 0, bytes = 0;
    const del = async k => { const b = await DB.getKV(k, null).catch(() => null); if (b == null) return; bytes += sizeOf(b); await DB.delKV(k).catch(() => {}); };
    let used = null; // תמונות של סקרים שבטאבלט: לא נמחקות אף פעם
    for (const id of Object.keys(ix)) {
      if (need.has(id)) continue;
      if (id.startsWith('app:')) {
        const sid = id.slice(4);
        const txt = await DB.getKV('wlPrevApp:' + sid, null).catch(() => null);
        if (txt && !(await DB.getSurvey(sid).catch(() => null))) {
          if (!used) { used = new Set(); for (const s of await DB.allSurveys()) for (const t of s.trees || []) for (const p of t.photos || []) used.add(p.id); }
          let old = null; try { old = JSON.parse(txt); } catch (_) { /* נתונים פגומים: רק מוחקים */ }
          for (const t of (old && old.trees) || []) for (const p of t.photos || []) {
            if (used.has(p.id)) continue;
            const d = await DB.getPhoto(p.id).catch(() => null);
            if (d && d.blob) { bytes += sizeOf(d.blob); await DB.putPhoto({ id: d.id, thumb: d.thumb, w: d.w, h: d.h, cloud: true }).catch(() => {}); } // כמו פינוי התמונות אחרי סיום סקר: נשארת ממוזערת, המלאה בדרייב
          }
        }
        await del('wlPrevApp:' + sid); await del('wlPrevKit:src:' + sid);
      } else { await del(PKEY(id)); await del(LKEY(id)); await del('wlPrevPdf:' + id); await del('wlPrevKit:' + id); }
      delete ix[id]; n++;
    }
    if (n) await DB.setKV('wlPrevIdx', ix);
    return { n, mb: Math.round(bytes / 1048576) };
  }
  // גודל משוער של ערך שמור: קובץ, טקסט, או ערכה עם תמונות מוכנות
  function sizeOf(v) {
    if (!v) return 0;
    if (v instanceof Blob) return v.size;
    if (typeof v === 'string') return v.length;
    if (Array.isArray(v.trees)) return v.trees.reduce((a, t) => a + (t.images || []).reduce((b, im) => b + sizeOf(im.ready && im.ready.blob) + sizeOf(im.ready && im.ready.thumb), 0), 0);
    return 0;
  }
  // להגדרות: כמה סקרים קודמים שמורים בטאבלט, בערך כמה מקום, וכמה מהם כבר לא נחוצים
  async function prevStorage() {
    const ix = await prevIndex(), need = await prevNeeded();
    let bytes = 0, n = 0, extra = 0;
    for (const id of Object.keys(ix)) {
      n++; if (need && !need.has(id)) extra++;
      if (id.startsWith('app:')) { bytes += sizeOf(await DB.getKV('wlPrevApp:' + id.slice(4), null).catch(() => null)); continue; }
      for (const k of [PKEY(id), LKEY(id), 'wlPrevPdf:' + id, 'wlPrevKit:' + id]) bytes += sizeOf(await DB.getKV(k, null).catch(() => null));
    }
    return { n, extra, mb: Math.round(bytes / 1048576) };
  }
  // מתחיל לבד: כשהאפליקציה נפתחת, כשחוזרים אליה, וכשהרשת חוזרת. קודם סנכרון הרשימות, כדי לקבל סימונים ממכשיר אחר
  // (1.232) אחרי סנכרון שהצליח גם מפנים את מה שכבר לא נחוץ. בלי סנכרון (בלי קליטה) לא מפנים: אולי הרשימות לא מעודכנות
  const preKick = () => { if (document.visibilityState === 'hidden') return; sync(false).catch(() => {}).then(() => pulledAt && Date.now() - pulledAt < 5 * 60000 ? prevCleanup() : null).catch(() => {}).then(() => prevAuto()); };
  setTimeout(preKick, 3500);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') preKick(); });
  window.addEventListener('online', preKick);
  const prevPath = p => p && p.kind === 'file' ? (p.path || []).join(' / ') : 'סקר באפליקציה';
  // פתיחת הקובץ של הסקר הקודם: אקסל (הקובץ עצמו), או PDF באותו שם שנמצא לידו בדרייב
  async function openPrevFile(p, mode) {
    const ui = U();
    if (!p || p.kind !== 'file') { ui.toast('הסקר הזה שמור באפליקציה, לא כקובץ בדרייב', 3500); return; }
    try {
      if (mode === 'pdf') {
        const base = p.f.name.replace(/\.xls[xm]?$/i, ''), parent = (p.f.parents || [])[0];
        const kept = await DB.getKV('wlPrevPdf:' + p.f.id, null); // הורד מראש: נפתח גם בלי קליטה
        if (kept) { ui.downloadFile(kept, base + '.pdf'); return; }
        const pf = parent ? await OD.findFile(parent, base + '.pdf').catch(() => null) : null;
        if (!pf) { ui.toast('אין קובץ PDF באותו שם ליד האקסל בדרייב', 7000, 'הצג את האקסל בדרייב', () => window.open('https://drive.google.com/file/d/' + encodeURIComponent(p.f.id) + '/view', '_blank', 'noopener')); return; }
        ui.toast('מוריד את ה-PDF…', 2000);
        const b = await OD.download(pf.id);
        if (b) ui.downloadFile(b, base + '.pdf');
        return;
      }
      ui.toast('פותח את האקסל…', 2000);
      ui.downloadFile(await prevBlob(p.f), p.f.name);
    } catch (e) { ui.toast('נכשל: ' + e.message, 4500); }
  }
  // הצעת סקר קודם לשורה: קודם לפי סמל המוסד (גם בתוך הקובץ), ואם אין, לפי רחוב ומספר. sure: התאמה חד-משמעית
  // (1.282) סקר מהאפליקציה כהצעה, באותו מבנה של קובץ מהארכיון (f = שם וזיהוי להתאמה ולתצוגה בלבד, אין קובץ כזה בדרייב)
  const appProp = e => Object.assign({}, e, { kind: 'app', year: (e.date || '').slice(0, 4), path: ['סקרים באפליקציה'],
    f: { id: 'app:' + e.id, name: [e.siteName || e.site, e.street, e.city, e.code].map(x => clean(x)).filter(Boolean).join(' '), parents: [], lastModifiedDateTime: e.date ? e.date + 'T00:00:00Z' : '' } });
  // apps: הסקרים מהאפליקציה (appEntries), נקראים פעם אחת לכל השיוך האוטומטי
  async function proposePrev(l, r, apps) {
    const v = valuesOf(l, r), words = rowWords(l, r, v);
    const score = xs => xs.map(x => Object.assign(x, scoreAll(v, words, x.kind === 'app' ? x.f.name : x.f.name.replace(/\.xls[xm]$/i, '') + ' ' + x.path.slice(-2).join(' '), '')))
      .sort((a, b) => b.sc - a.sc || (b.year || '').localeCompare(a.year || '') || (b.f.lastModifiedDateTime || '').localeCompare(a.f.lastModifiedDateTime || ''));
    const codes = String(v.code || '').split(/[^\d]+/).filter(x => x.length >= 4);
    // קבצים שהמשתמש ביקש להתעלם מהם (מילים בשם הקובץ, למשל "פירוט ביצוע")
    const skip = (l.prevSkip || []).map(norm).filter(Boolean);
    // r.prevNo (1.137): קבצים שסימנת לשורה הזו כ"לא מתאים", לא מוצעים לה שוב
    const no = new Set(r.prevNo || []);
    const keep = xs => xs.filter(x => !no.has(x.f.id) && !skip.some(w => norm(x.f.name).includes(w)));
    // קובץ שבשם שלו יש סמל של מוסד אחר (כמה גנים באותה כתובת) לא מוצע
    // (1.133) קובץ כזה כן מוצע, אבל אחרי קבצים בלי סמל אחר, ואף פעם לא מסומן מראש: אולי הסמל השתנה ואולי זה מוסד אחר באותה כתובת
    const otherCode = x => (x.f.name.match(/\d{5,7}/g) || []).find(n => !codes.includes(n)) || '';
    // סמל של שורה אחרת ברשימה הזו: הקובץ שייך למוסד ההוא, לא מוצע כאן
    // (1.139) לפי רחוב ומספר קובץ כזה כן מוצע (withSib), אחרון ולא מסומן, עם שם השורה שהסמל שייך לה: לפעמים סקר אחד כיסה כמה גנים באותו מתחם
    const listCodes = new Map(); l.rows.filter(q => !q.deleted && q !== r).forEach(q => { const qv = valuesOf(l, q); String(qv.code || '').split(/[^\d]+/).filter(x => x.length >= 4).forEach(c => listCodes.set(c, qv.siteName || '')); });
    const sibOf = x => (x.f.name.match(/\d{5,7}/g) || []).find(n => listCodes.has(n) && !codes.includes(n)) || '';
    const own = (xs, withSib) => { xs.forEach(x => { x.oc = otherCode(x); x.sib = sibOf(x); }); if (!withSib) xs = xs.filter(x => !x.sib); return [...xs.filter(x => !x.oc), ...xs.filter(x => x.oc && !x.sib), ...xs.filter(x => x.sib)]; };
    const ocWhy = x => x.sib ? ' · לא סומן: הסמל שבשם הקובץ (' + x.sib + ') שייך לשורה אחרת ברשימה' + (listCodes.get(x.sib) ? ' (' + listCodes.get(x.sib) + ')' : '') + '. מתאים רק אם אותו סקר כיסה גם את המוסד הזה'
      : ' · לא סומן: בשם הקובץ יש סמל מוסד אחר (' + x.oc + '), כדאי לבדוק שזה אותו מוסד';
    // אותו קובץ בכמה תיקיות (אותו שם ואותו גודל) נחשב קובץ אחד; שאר המקומות נשמרים ב-dups להצגה
    const uniq = xs => { const m = new Map(), out = []; for (const x of xs) { const k = x.f.size ? x.f.name + '|' + x.f.size : 'id' + x.f.id, a = m.get(k); if (a) (a.dups = a.dups || []).push(x); else { m.set(k, x); out.push(x); } } return out; };
    // (1.282) קבצים מהארכיון + סקרים מהאפליקציה: בלי אקסל שהוא עותק של סקר מהאפליקציה
    const mine = (apps || []).filter(e => e.id !== r.sid && e.trees !== 0 && (e.dataId || e.local)).map(appProp);
    const files = async terms => dropCopies(await archiveFiles(terms, l.folder || null), apps || []);
    // סקר מהאפליקציה וקובץ לאותו מוסד: החדש קודם, ובאותה שנה הסקר מהאפליקציה (נתונים ותמונות מקוריות). בין סקרי האפליקציה: החדש קודם
    const newest = xs => {
      const a = xs.filter(x => x.kind === 'app').sort((x, y) => (y.numHit ? 1 : 0) - (x.numHit ? 1 : 0) || (y.date || '').localeCompare(x.date || '')), f = xs.filter(x => x.kind !== 'app');
      return a.length && f.length && (f[0].year || '') > (a[0].year || '') ? [f[0], ...a, ...f.slice(1)] : [...a, ...f];
    };
    // סקר מהאפליקציה שעדיף לבדוק לפני שמשתמשים בו כסקר קודם: מהחודשים האחרונים (אולי זה הסקר של השנה) או שלא הסתיים
    const appWhy = x => x.kind !== 'app' ? '' : !x.finished ? ' · לא סומן: הסקר באפליקציה לא הסתיים'
      : Date.now() - Date.parse(x.date || '') < 120 * 864e5 ? ' · לא סומן: הסקר באפליקציה מהחודשים האחרונים, אולי זה כבר הסקר הנוכחי' : '';
    // ההצעה הראשונה עדיפה בבירור על כל השאר: סוג אחר (אפליקציה / קובץ) = חדש יותר, שני סקרים מהאפליקציה = כתובת טובה יותר או שנה חדשה יותר
    const beats = (t, o, files) => t.kind !== o.kind ? (t.year || '') > (o.year || '')
      : t.kind === 'app' ? (t.numHit && !o.numHit) || (t.numHit === o.numHit && (t.year || '') > (o.year || '')) : files(t, o);
    const firstOf = (xs, files) => { const t = xs[0]; return ['app', 'file'].every(k => { const o = xs.slice(1).find(x => x.kind === k); return !o || beats(t, o, files); }); };
    const tie = xs => ' · לא סומן: יש עוד קובץ שמתאים באותה מידה (ב"' + (xs[1].path.slice(-2).join(' / ') || 'דרייב') + '"), אפשר לראות ולבחור למטה';
    // התאמת שם המוסד (1.137): המילים הארוכות (לפחות חצי מהן), וכל הסימנים הקצרים שמבדילים בין מוסדות ("גילה ב", "ארנונה 3 4"),
    // ושסוג המוסד לא סותר: שורה של גן לא תואמת קובץ של בית ספר / תיכון, ולהפך
    const nmAll = [...new Set(norm(v.siteName || '').split(' ').filter(w => w && !STOP.has(w)))];
    const nm = { big: nmAll.filter(w => w.length >= 3 && !/\d/.test(w)), small: nmAll.filter(w => w.length < 3 || /\d/.test(w)) };
    const TYPES = [['גן', /(^| )(גן|גני|גנון)( |$)/], ['ביס', /(^| )(ביס|בית ספר|יסודי|תיכון|חטב|חטיבה|ממד|ממלכתי|אולפנה|ישיבה)( |$)/], ['מעון', /(^| )(מעון|מעונות)( |$)/]];
    const typesOf = t => TYPES.filter(x => x[1].test(t)).map(x => x[0]);
    const rowTypes = typesOf(norm(v.siteName || ''));
    const nameOk = hay => { const ft = typesOf(hay);
      return nm.big.length > 0 && nm.big.filter(w => hasWord(hay, w)).length >= Math.ceil(nm.big.length / 2) && nm.small.every(w => hasWord(hay, w))
        && !(rowTypes.length && ft.length && !rowTypes.some(t => ft.includes(t))); };
    // הצעות עם סמל של מוסד אחר (oc) לא מתחרות
    const clearOf = xs => firstOf(xs.filter((x, i) => !i || !x.oc), (a, o) => a.sc > o.sc);
    const by = {
      async code() {
        if (!codes.length) return null;
        const xs = newest(uniq(keep(score([...await files(codes), ...mine.filter(e => String(e.code || '').split(/[^\d]+/).some(c => codes.includes(c)))]))));
        if (xs.length) xs[0].alts = xs;
        if (xs.length === 1) return Object.assign(xs[0], { sure: !appWhy(xs[0]), byCode: true, why: 'לפי סמל המוסד' + appWhy(xs[0]) });
        if (!xs.length) return null;
        xs[0].byCode = true; const t = xs[0];
        const named = !!(t.stHit || t.hits >= 2), ahead = firstOf(xs, (a, o) => a.sc > o.sc || (a.sc > (o.sc || 0) - 1e-9 && (a.year || '') > (o.year || ''))), aw = appWhy(t);
        return Object.assign(t, { sure: named && ahead && !aw, why: `לפי סמל המוסד (${xs.length} סקרים, נבחר ${t.kind === 'app' || xs.some(x => x.kind === 'app') ? 'החדש' : 'המתאים'} ביותר)` + (!named ? ' · לא סומן: שם הקובץ לא מזכיר את הכתובת או את שם המוסד' : !ahead ? tie(xs) : aw) });
      },
      async street() {
        const { word, num } = streetKey(v.street);
        if (!word || word.length < 2 || !num) return null;
        const xs = own(newest(uniq(keep(score([...await files([...new Set([word, ...streetWords(v.street)])]), ...mine])).filter(x => x.stHit && x.numHit && (!clean(v.city) || x.cityHit || (l.folder && x.kind !== 'app'))))), true);
        if (!xs.length) return null;
        xs[0].alts = xs;
        const clear = clearOf(xs), aw = appWhy(xs[0]), sure = clear && !xs[0].oc && xs[0].stFull && !aw;
        return Object.assign(xs[0], { sure, why: 'לפי רחוב ומספר' + (xs[0].oc ? ocWhy(xs[0]) : !clear ? tie(xs) : !xs[0].stFull ? ' · לא סומן: רק חלק משם הרחוב מופיע בשם הקובץ' : aw) });
      },
      // שם המוסד: כל המילים של השם (בלי מילים כלליות ומספרים) צריכות להופיע בשם הקובץ
      async name() {
        const ws = nm.big;
        if (!ws.length || ws.join('').length < 4) return null;
        const long = ws.slice().sort((a, b) => b.length - a.length)[0];
        const xs = own(newest(uniq(keep(score([...await files([long]), ...mine])).filter(x => nameOk(norm(x.f.name)) && (x.kind !== 'app' || !clean(v.city) || x.cityHit)))));
        if (!xs.length) return null;
        xs[0].alts = xs;
        const clear = clearOf(xs), aw = appWhy(xs[0]), sure = clear && !xs[0].oc && !aw;
        return Object.assign(xs[0], { sure, why: 'לפי שם המוסד' + (xs[0].oc ? ocWhy(xs[0]) : clear ? aw : tie(xs)) });
      },
    };
    for (const k of prevBy(l)) {
      const x = by[k] ? await by[k]() : null;
      if (!x) continue;
      // מה תואם ומה לא בין השורה לקובץ, בכל הבדיקות (גם אלה שלא לפיהן נמצא): להשוואה לפני אישור. null = אין מה לבדוק בשורה
      for (const y of x.alts || [x]) { const hay = norm(y.f.name);
        y.m = { code: codes.length ? k === 'code' || codes.some(c => y.f.name.includes(c)) : null,
          street: streetKey(v.street).word ? !!(y.stHit && y.numHit) : null,
          name: nm.big.length ? nameOk(hay) : null }; }
      x.alts = (x.alts || [x]).slice(0, 8);
      return x;
    }
    return null;
  }
  // לפי מה משייכים ובאיזה סדר (1.129): l.prevBy, ברירת מחדל סמל מוסד ואחריו רחוב ומספר
  const PREV_BY = [['code', 'סמל מוסד'], ['street', 'רחוב ומספר'], ['name', 'שם המוסד']];
  const prevBy = l => Array.isArray(l.prevBy) ? l.prevBy.filter(k => PREV_BY.some(x => x[0] === k)) : ['code', 'street'];
  async function prevManager(l, redrawTable) {
    const ui = U(), { h } = ui;
    const nameCol = l.cols.find(c => /שם\s*ה?(מוסד|מעון|גן|אתר|בית\s*ספר)/.test(c.name)) || null;
    const nm = r => { const v = valuesOf(l, r); return { name: v.siteName || (nameCol && clean(r.cells[nameCol.id])) || 'שורה', sub: [v.code ? 'סמל ' + v.code : null, geoStreet(v.street), v.city].filter(Boolean).join(' · ') }; };
    const rows = () => l.rows.filter(r => !r.deleted && !r.sid);
    const ix = await prevIndex();
    const prop = new Map(), sel = new Set(), ok = new Set(), bad = new Set(), open = new Set(), view = { f: 'all', s: 'list' };
    function verdict(r, x, v) {
      ok.delete(r.id); bad.delete(r.id);
      const had = (r.prevNo || []).includes(x.f.id);
      if (v === 'ok') ok.add(r.id);
      if (v === 'bad') { bad.add(r.id); if (!had) r.prevNo = [...new Set([...(r.prevNo || []), x.f.id, ...(x.dups || []).map(d => d.f.id)])].slice(-40); } // גם העותקים הזהים שלו
      else if (had) { const out = new Set([x.f.id, ...(x.dups || []).map(d => d.f.id)]); r.prevNo = r.prevNo.filter(id => !out.has(id)); if (!r.prevNo.length) delete r.prevNo; }
      if (had !== (r.prevNo || []).includes(x.f.id)) { r.u = Date.now(); save(l); }
      draw();
    }
    const fltBox = h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' });
    const status = h('div', { class: 'muted small', role: 'status' });
    const box = h('div', { class: 'stack' });
    const close = () => { ov.remove(); if (redrawTable) redrawTable(); };
    const linked = () => rows().filter(r => r.prev && !r.prev.none);
    const filesOf = () => linked().filter(r => sel.has(r.id) && r.prev.kind === 'file');
    const btnAuto = h('button', { class: 'btn primary', onclick: () => run(btnAuto, auto) }, '🔗 שיוך אוטומטי לשורות בלי סקר');
    // (1.226, ori: "לשייך את כל הרשימה ולהוריד הכול לטאבלט לעבודה באופליין") אישור ההצעות גם מוריד מיד את כל המשויכים
    const btnOk = h('button', { class: 'btn primary', hidden: true, onclick: () => run(btnOk, async () => { const n = await confirmProps(); if (n) await preload(true); }) }, 'אשר והורד למכשיר');
    const btnGet = h('button', { class: 'btn', onclick: () => run(btnGet, () => preload(false)) }, '⬇ הורד מראש (גם לטאבלט)');
    const ready = h('div', { class: 'small', role: 'status' });
    const btnZip = h('button', { class: 'btn', onclick: () => run(btnZip, zip) }, '💾 שמור כקבצים (ZIP)');
    // לפי מה לשייך: סימון = להתייחס, הסדר = העדיפות (הראשון שמוצא קובץ קובע)
    const byBox = h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' });
    const setBy = ks => { l.prevBy = ks; save(l); prop.clear(); ok.clear(); drawBy(); draw(); };
    function drawBy() {
      const on = prevBy(l), order = [...on, ...PREV_BY.map(x => x[0]).filter(k => !on.includes(k))];
      byBox.replaceChildren(h('b', { class: 'small' }, 'לשייך לפי:'), ...order.map(k => {
        const i = on.indexOf(k), name = PREV_BY.find(x => x[0] === k)[1];
        return h('span', { class: 'chip' + (i >= 0 ? ' on' : ''), style: 'display:inline-flex;align-items:center;gap:6px' },
          h('label', { style: 'display:inline-flex;align-items:center;gap:6px;cursor:pointer' },
            h('input', { type: 'checkbox', checked: i >= 0, onchange: e => setBy(e.target.checked ? [...on, k] : on.filter(x => x !== k)) }), (i >= 0 ? (i + 1) + '. ' : '') + name),
          i > 0 ? h('button', { class: 'link-btn', title: 'העלה בעדיפות', 'aria-label': 'העלה בעדיפות את ' + name, onclick: () => { const ks = on.slice(); ks.splice(i - 1, 2, ks[i], ks[i - 1]); setBy(ks); } }, '⬆') : null);
      }));
    }
    const skipInp = h('input', { type: 'text', value: (l.prevSkip || []).join(', '), placeholder: 'למשל: פירוט ביצוע, הצעת מחיר', style: 'flex:1;min-width:180px',
      onchange: e => { l.prevSkip = e.target.value.split(/[,،;\n]+/).map(x => x.trim()).filter(Boolean); if (!l.prevSkip.length) delete l.prevSkip; save(l); } });
    const allBox = h('input', { type: 'checkbox', onchange: () => { linked().forEach(r => allBox.checked ? sel.add(r.id) : sel.delete(r.id)); draw(); } });
    async function run(btn, fn) { const all = [btnAuto, btnOk, btnGet, btnZip]; all.forEach(b => { b.disabled = true; }); try { await fn(); } catch (e) { status.textContent = 'נכשל: ' + e.message; } finally { all.forEach(b => { b.disabled = false; }); draw(); } }
    async function auto() {
      if (navigator.onLine === false || !(await OD.connected())) { status.textContent = 'צריך חיבור לגוגל דרייב כדי לחפש סקרים קודמים.'; return; }
      if (!prevBy(l).length) { status.textContent = 'סמן לפחות דבר אחד לשייך לפיו.'; return; }
      const todo = rows().filter(r => !(r.prev && !r.prev.none));
      prop.clear(); ok.clear(); bad.clear();
      const apps = (await appEntries(l)).list;
      let i = 0, found = 0;
      const next = async () => { while (todo.length) { const r = todo.shift(); const x = await proposePrev(l, r, apps).catch(() => null); i++; if (x) { prop.set(r.id, x); found++; if (x.sure) ok.add(r.id); } status.textContent = `מחפש… ${i} שורות נבדקו, ${found} הצעות`; if (i % 4 === 0) draw(); } };
      await Promise.all([next(), next(), next()]);
      // אותו קובץ הוצע לכמה שורות: לא מסומן, כדי שתבדוק
      const cnt = new Map(); for (const x of prop.values()) cnt.set(x.f.id, (cnt.get(x.f.id) || 0) + 1);
      const byCode = new Set([...prop.values()].filter(x => x.byCode).map(x => x.f.id));
      for (const [id, x] of [...prop]) if (cnt.get(x.f.id) > 1) {
        if (x.byCode) continue;
        if (byCode.has(x.f.id)) { x.sure = false; ok.delete(id); continue; } // הקובץ שייך לשורה אחרת לפי הסמל: נשאר כהצעה לבדיקה (ההסבר כבר ב-why, 1.139)
        x.sure = false; x.why += ' · אותו קובץ הוצע לכמה שורות'; ok.delete(id);
      }
      status.textContent = found ? `נמצאו ${found} הצעות (${ok.size} מסומנות). לכל הצעה לחץ "מתאים" או "לא מתאים", ואז "אשר את ההצעות המסומנות". שום דבר לא נשמר עד שתאשר.` : 'לא נמצאו הצעות. אפשר לחפש לכל שורה בנפרד עם "חפש".';
    }
    async function confirmProps() {
      let n = 0;
      for (const [id, x] of prop) if (ok.has(id) && !bad.has(id)) { const r = l.rows.find(q => q.id === id); if (!r) continue; r.prev = Object.assign(prevOf(x), { manual: true }); r.u = Date.now(); sel.add(id); n++; }
      for (const id of [...prop.keys()]) if (!bad.has(id)) prop.delete(id); // מה שסומן "לא מתאים" נשאר לתצוגה
      ok.clear();
      await save(l);
      for (const id of sel) { const r = l.rows.find(q => q.id === id); if (r && r.prev && r.prev.manual) await mirrorPrev(l, r).catch(() => 0); }
      status.textContent = n ? `${n} שורות שויכו.` : 'לא סומנה אף הצעה. סמן "✓ מתאים" בהצעות הנכונות.';
      return n;
    }
    // (1.226) הורדה מראש: השורות שסימנת, ואם לא סימנת אף אחת, כל השורות המשויכות (גם סקרים קודמים מהאפליקציה).
    // ההורדה עצמה ברקע (prevAuto, הפס למטה עם השהה/המשך), כך שאפשר לסגור את החלון ולהמשיך לעבוד.
    // אותו קובץ ששויך לכמה שורות או לאותו מוסד בכמה רשימות יורד פעם אחת (לפי המזהה שלו בדרייב)
    const keyOf = p => p.kind === 'file' ? p.f && p.f.id : p.e && appKey(p.e);
    // מוכן לאופליין: אקסל + ה-PDF שלידו + הקריאה המוכנה (כמו ב-preTodo), או סקר מהאפליקציה עם התמונות
    const full = p => p.kind === 'file' ? !!(p.f && ix[p.f.id] && ix[p.f.id].pdf && ix[p.f.id].kit) : prevHere(p);
    async function preload(all) {
      const ls = linked(), pick = !all && ls.some(r => sel.has(r.id)) ? ls.filter(r => sel.has(r.id)) : ls;
      if (!pick.length) { status.textContent = 'אין שורות משויכות. קודם "שיוך אוטומטי", או "חפש" בשורה.'; return; }
      // הסימון נשמר בשורה ומסתנכרן: כל מכשיר אחר (הטאבלט) מוריד את הקבצים האלה לבד כשהרשימה נפתחת בו
      for (const r of pick) if (!r.prev.pre) { r.prev.pre = true; r.u = Date.now(); }
      await save(l);
      for (const r of pick) await mirrorPrev(l, r).catch(() => 0);
      const miss = new Set(pick.filter(r => !full(r.prev)).map(r => keyOf(r.prev)).filter(Boolean)).size;
      if (!miss) { status.textContent = 'כל הסקרים הקודמים של השורות האלה כבר במכשיר.'; return; }
      const off = navigator.onLine === false || !(await OD.connected().catch(() => false));
      if (pre.off) { status.textContent = `ההורדה ברקע מושהית: לחץ "▶ המשך" בפס שלמטה. ${miss} סקרים ממתינים.`; pre.hide = false; prePill(); return; }
      status.textContent = off ? `אין קליטה או חיבור לדרייב: ${miss} סקרים יורדו לבד כשהרשת תחזור.`
        : `מוריד ${miss} סקרים קודמים עם התמונות ברקע (ההתקדמות בפס שלמטה). אפשר לסגור את החלון. גם הטלפון / המחשב יורידו אותם לבד כשהאפליקציה תיפתח שם.`;
      pre.hide = false;
      prevAuto(null, () => { if (document.body.contains(ov)) draw(); });
    }
    // התקדמות ההורדה ברקע, בחלון עצמו: הסקר הנוכחי, השלב, פס, וכמה כבר במכשיר (מתעדכן אחרי כל סקר)
    const liveBox = h('div', { class: 'card small wl-prelive', role: 'status', hidden: true });
    let lastI = -1;
    pre.watch = () => {
      if (!document.body.contains(ov)) { pre.watch = null; return; }
      const left = pre.n - pre.i;
      liveBox.hidden = !(pre.run && pre.n > 0) && !(pre.off && left > 0);
      if (!liveBox.hidden) liveBox.replaceChildren(h('b', {}, pre.off ? `⏸ ההורדה מושהית, נשארו ${left}` : '⬇ ' + preText()),
        h('div', { style: 'height:8px;border-radius:4px;background:var(--border, #ddd);margin-top:6px;overflow:hidden' },
          h('div', { style: `height:100%;width:${Math.round(100 * pre.i / (pre.n || 1))}%;background:var(--accent, #2e7d32);transition:width .3s` })),
        ...(pre.bad ? [h('div', { class: 'muted' }, `${pre.bad} נכשלו (ינסה שוב בפתיחה הבאה)`)] : []));
      if (pre.i !== lastI) { lastI = pre.i; draw(); }
    };
    async function zip() {
      const fs = filesOf();
      if (!fs.length) { status.textContent = 'סמן שורות עם קובץ משויך.'; return; }
      const z = new JSZip(), used = new Set();
      let i = 0;
      for (const r of fs) { status.textContent = `מכין… ${++i} מתוך ${fs.length}`; let n = r.prev.f.name; for (let k = 2; used.has(n); k++) n = r.prev.f.name.replace(/(\.[^.]+)?$/, ` (${k})$1`); used.add(n); z.file(n, await (await prevBlob(r.prev.f)).arrayBuffer()); }
      ui.downloadFile(new Blob([await z.generateAsync({ type: 'uint8array' })], { type: 'application/zip' }), ui.safeName((l.name || 'רשימה') + ' - סקרים קודמים') + '.zip');
      status.textContent = `${fs.length} קבצים נשמרו בקובץ ZIP.`;
    }
    function draw() {
      btnOk.hidden = !prop.size;
      btnOk.textContent = `✓ אשר והורד למכשיר (${ok.size})`;
      const ls = linked();
      // כמה מהמשויכים כבר במכשיר (מוכנים לעבודה בלי קליטה). אותו סקר בכמה שורות נספר פעם אחת
      const keys = new Set(ls.map(r => keyOf(r.prev)).filter(Boolean)), here = new Set(ls.filter(r => full(r.prev)).map(r => keyOf(r.prev)));
      const nSel = ls.filter(r => sel.has(r.id)).length;
      btnGet.textContent = nSel ? `⬇ הורד את ${nSel} המסומנות למכשיר` : `⬇ הורד את כל המשויכים למכשיר (${keys.size - here.size} חסרים)`;
      btnGet.disabled = !ls.length;
      ready.replaceChildren(ls.length ? h('b', { style: here.size === keys.size ? 'color:var(--ok, #1b7f3b)' : '' },
        here.size === keys.size ? `✓ כל ${keys.size} הסקרים הקודמים המשויכים במכשיר: אפשר לעבוד בלי קליטה` : `במכשיר: ${here.size} מתוך ${keys.size} סקרים קודמים משויכים`) : '');
      allBox.checked = ls.length > 0 && ls.every(r => sel.has(r.id));
      const fileLine = (p, extra) => h('div', { class: 'small wl-pfile' }, h('span', { class: 'muted' }, '📁 ' + prevPath(p) + (p.kind === 'file' ? ' / ' : '')), p.kind === 'file' ? h('b', {}, p.f.name) : h('b', {}, ' ' + p.name + (p.e && p.e.date ? ' (' + ui.fmtDate(p.e.date) + ')' : '')), p.kind === 'app' && p.e ? h('span', { class: 'muted' }, ' · ' + [p.e.code ? 'סמל ' + p.e.code : null, geoStreet(p.e.street), p.e.city].filter(Boolean).join(' · ')) : null, extra || null);
      // סינון ומיון (1.134): מצב השורה, וכמה מהבדיקות (סמל, רחוב, שם) תואמות בהצעה
      const kindOf = r => r.prev && !r.prev.none ? 'linked' : prop.has(r.id) ? (bad.has(r.id) ? 'bad' : ok.has(r.id) ? 'ok' : 'check') : 'none';
      const hitsOf = r => { const x = prop.get(r.id); return x && x.m ? Object.values(x.m).filter(v => v === true).length : -1; };
      const all = rows(), cnt = k => all.filter(r => kindOf(r) === k).length;
      const FL = [['all', 'הכול', all.length], ['ok', 'הצעות מסומנות', cnt('ok')], ['check', 'הצעות לבדיקה', cnt('check')], ['bad', 'לא מתאים', cnt('bad')], ['linked', 'משויכים', cnt('linked')], ['none', 'בלי שיוך ובלי הצעה', cnt('none')]];
      if (!FL.some(f => f[0] === view.f && (f[2] || f[0] === 'all'))) view.f = 'all';
      fltBox.replaceChildren(h('b', { class: 'small' }, 'הצג:'), ...FL.filter(f => f[2] || f[0] === 'all').map(f => h('button', { class: 'chip' + (view.f === f[0] ? ' on' : ''), 'aria-pressed': String(view.f === f[0]), onclick: () => { view.f = f[0]; draw(); } }, `${f[1]} (${f[2]})`)),
        h('label', { class: 'row small', style: 'gap:6px;align-items:center;margin-inline-start:auto' }, 'מיון:',
          h('select', { onchange: e => { view.s = e.target.value; draw(); } }, ...[['list', 'לפי סדר הרשימה'], ['most', 'הכי הרבה התאמות קודם'], ['least', 'הכי פחות התאמות קודם'], ['state', 'לפי מצב: לבדיקה, מסומנות, בלי שיוך, משויכים']].map(o => h('option', { value: o[0], selected: view.s === o[0] }, o[1])))));
      let shown = all.filter(r => view.f === 'all' || kindOf(r) === view.f);
      const ST = { check: 0, ok: 1, bad: 2, none: 3, linked: 4 }, idx = new Map(all.map((r, i) => [r.id, i]));
      if (view.s === 'most') shown = shown.slice().sort((a, b) => hitsOf(b) - hitsOf(a) || idx.get(a.id) - idx.get(b.id));
      else if (view.s === 'least') shown = shown.slice().sort((a, b) => (hitsOf(a) < 0) - (hitsOf(b) < 0) || hitsOf(a) - hitsOf(b) || idx.get(a.id) - idx.get(b.id));
      else if (view.s === 'state') shown = shown.slice().sort((a, b) => ST[kindOf(a)] - ST[kindOf(b)] || idx.get(a.id) - idx.get(b.id));
      box.replaceChildren(...shown.map(r => {
        const n = nm(r), p = r.prev && !r.prev.none ? r.prev : null, x = prop.get(r.id);
        return h('div', { class: 'wl-stop wl-prow' + (x ? ' prop' : '') },
          p ? h('input', { type: 'checkbox', 'aria-label': 'בחר', checked: sel.has(r.id), onchange: e => { e.target.checked ? sel.add(r.id) : sel.delete(r.id); draw(); } })
            : h('span', { style: 'width:4px' }),
          h('div', { style: 'flex:1;min-width:0' }, h('b', {}, n.name), h('div', { class: 'muted small' }, n.sub),
            p ? fileLine(p, full(p) ? h('span', { class: 'wl-badge done', style: 'margin-inline-start:6px' }, '✓ במכשיר') : p.pre ? h('span', { class: 'wl-badge', style: 'margin-inline-start:6px', title: preFail(p) || pre.why || null }, preFail(p) || pre.why ? '⚠ לא ירד: ' + (preFail(p) || pre.why) : '⬇ יורד') : null)
              : x ? h('div', {}, fileLine(prevOf(x)),
                h('div', { class: 'small wl-match' }, 'בסקר הקודם: ', ...PREV_BY.filter(c => x.m && x.m[c[0]] != null).map(c => h('span', { class: x.m[c[0]] ? 'yes' : 'no' }, (x.m[c[0]] ? '✓ ' : '✗ ') + c[1] + (x.m[c[0]] ? ' תואם' : ' שונה')))),
                h('div', { class: 'small', style: 'color:#8a5200' }, (x.sure ? 'הצעה: ' : 'הצעה לבדיקה: ') + x.why + (x.year ? ' · ' + x.year : '')),
                (x.dups || []).length ? h('div', { class: 'small muted' }, 'אותו קובץ בדיוק (אותו שם וגודל) נמצא גם ב: ' + x.dups.map(d => d.path.join(' / ') || 'דרייב').join(' ; ')) : null,
                (x.alts || []).length > 1 ? h('details', { class: 'wl-alts', open: open.has(r.id), ontoggle: e => { e.target.open ? open.add(r.id) : open.delete(r.id); } },
                  h('summary', {}, `כל ${x.alts.length} הסקרים שמתאימים`),
                  ...x.alts.map(y => h('div', { class: 'wl-alt' + (y === x ? ' on' : '') },
                    h('div', { style: 'flex:1;min-width:0' }, h('div', { class: 'wl-pfile' }, h('span', { class: 'muted' }, '📁 ' + (y.path.join(' / ') || 'דרייב') + ' / '), h('b', {}, y.f.name)),
                      h('div', { class: 'muted' }, [y.f.lastModifiedDateTime ? (y.kind === 'app' ? 'מתאריך ' : 'עודכן ') + ui.fmtDate(y.f.lastModifiedDateTime.slice(0, 10)) : null, y.f.size ? Math.max(1, Math.round(y.f.size / 1024)) + ' KB' : null, (y.dups || []).length ? 'עוד ' + y.dups.length + ' עותקים זהים' : null].filter(Boolean).join(' · '))),
                    y.kind === 'app' ? null : h('a', { class: 'btn', href: 'https://drive.google.com/file/d/' + encodeURIComponent(y.f.id) + '/view', target: '_blank', rel: 'noopener' }, 'הצג'),
                    y === x ? h('span', { class: 'wl-badge done' }, 'נבחר') : h('button', { class: 'btn', onclick: () => { prop.set(r.id, Object.assign(y, { alts: x.alts, byCode: x.byCode, sure: true, why: 'בחרת את הקובץ הזה' })); ok.add(r.id); draw(); } }, 'בחר את זה')))) : null)
              : h('div', { class: 'muted small' }, 'אין סקר קודם משויך', (r.prevNo || []).length ? h('span', {}, ` · סימנת ${r.prevNo.length} קבצים כלא מתאימים `, h('button', { class: 'link-btn small', onclick: () => { delete r.prevNo; r.u = Date.now(); save(l); draw(); } }, 'נקה')) : null)),
          p && p.kind === 'file' ? h('button', { class: 'btn', onclick: () => openPrevFile(p, 'xlsx').then(draw) }, 'אקסל') : null,
          // (1.233) ברירת המחדל: נתונים מהאקסל בלי התמונות, תמונות מה-PDF. בסקר שיש בו בעיה (תמונה חסרה / לא על העץ הנכון): כל האקסל
          p && p.kind === 'file' ? h('button', { class: 'btn' + (p.xlPhotos ? ' yes' : ''), 'aria-pressed': String(!!p.xlPhotos),
            title: p.xlPhotos ? 'התמונות נלקחות מהאקסל המלא. לחיצה מחזירה לתמונות מה-PDF (הורדה קטנה יותר)' : 'התמונות נלקחות מה-PDF. לחיצה מורידה את האקסל המלא והתמונות ממנו (לסקר שיש בו בעיה בתמונות)',
            onclick: async () => {
              if (p.xlPhotos) delete p.xlPhotos; else { p.xlPhotos = true; p.pre = true; }
              r.u = Date.now(); await save(l);
              status.textContent = p.xlPhotos ? `"${r.prev.name || 'הסקר'}": מוריד את האקסל המלא עם התמונות ממנו…` : `"${r.prev.name || 'הסקר'}": התמונות מה-PDF (מה שכבר ירד נשאר)`;
              draw(); if (p.xlPhotos) prevAuto(null, () => { if (document.body.contains(ov)) draw(); });
            } }, p.xlPhotos ? '📷 תמונות מהאקסל ✓' : '📷 תמונות מהאקסל') : null,
          p && p.kind === 'file' ? h('button', { class: 'btn', onclick: () => openPrevFile(p, 'pdf') }, 'PDF') : null,
          // הצעה: שלושה מצבים. מתאים (ייכנס לאישור) / לא מתאים (נשמר לשורה, לא יוצע לה שוב) / בלי החלטה = לבדיקה
          x && !p ? h('div', { class: 'wl-verdict' },
            h('button', { class: 'btn' + (ok.has(r.id) && !bad.has(r.id) ? ' yes' : ''), 'aria-pressed': String(ok.has(r.id) && !bad.has(r.id)), onclick: () => verdict(r, x, ok.has(r.id) && !bad.has(r.id) ? '' : 'ok') }, '✓ מתאים'),
            h('button', { class: 'btn' + (bad.has(r.id) ? ' no' : ''), 'aria-pressed': String(bad.has(r.id)), onclick: () => verdict(r, x, bad.has(r.id) ? '' : 'bad') }, '✗ לא מתאים')) : null,
          x && !p && x.kind !== 'app' ? h('a', { class: 'btn', href: 'https://drive.google.com/file/d/' + encodeURIComponent(x.f.id) + '/view', target: '_blank', rel: 'noopener' }, 'הצג') : null,
          h('button', { class: 'btn', onclick: () => { ov.remove(); openRow(l, r, true, () => prevManager(l, redrawTable)); } }, p ? 'החלף' : 'חפש'),
          p ? h('button', { class: 'icon-btn', title: 'בטל שיוך', 'aria-label': 'בטל שיוך', onclick: () => { delete r.prev; r.u = Date.now(); sel.delete(r.id); save(l); draw(); } }, '✕') : null);
      }));
    }
    const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) close(); } },
      h('div', { class: 'card stack', style: 'max-width:860px;width:96%' },
        h('h2', { style: 'margin:0;font-size:21px' }, '📎 שיוך והורדת סקרים קודמים'),
        h('div', { class: 'muted small' }, 'החיפוש ב: ' + (l.folder ? 'התיקייה "' + l.folder.name + '"' : 'הארכיון הרגיל') + ', וגם בסקרים שנעשו באפליקציה. שיוך אוטומטי רק מציע: שום סקר לא נפתח ושום דבר לא נשמר עד שתאשר. "אשר והורד" שומר ומוריד את כל המשויכים עם התמונות לעבודה בלי קליטה. שורות שכבר נפתח להן סקר לא מופיעות כאן. שיוך עובר גם לאותו מוסד ברשימות האחרות, וכל סקר יורד פעם אחת.'),
        byBox,
        h('div', { class: 'muted small' }, 'הסדר הוא העדיפות: קודם מחפשים לפי 1, ורק אם לא נמצא קובץ עוברים ל-2. מה שלא מסומן לא נבדק.'),
        h('label', { class: 'row small', style: 'gap:8px;align-items:center;flex-wrap:wrap' }, 'להתעלם מקבצים שבשם שלהם יש:', skipInp),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, btnAuto, btnOk),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, h('label', { class: 'row small', style: 'gap:6px;align-items:center' }, allBox, 'בחר את כל המשויכים'), btnGet, btnZip),
        ready, liveBox, status, fltBox, box,
        h('button', { class: 'btn', onclick: close }, 'סגור')));
    document.body.append(ov);
    drawBy(); draw(); pre.watch();
  }

  // ---------- דוח מנהלים (1.98.0): כמו "דו"ח מנהלים, סקר יציבות עצים" של ori: שורה לכל עץ שדורש טיפול בכל מוסד ברשימה ----------
  const xesc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function colL(n) { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  // rows: [[ערך או {v, s}]] s: 1 כותרת ראשית, 2 כותרת טבלה, 3 מודגש
  // more: גיליונות נוספים אחרי "דוח מנהלים" [{name, rows, widths, headRow}] (1.292)
  function reportSheet({ rows, widths, headRow }) {
    const cell = (v, ref) => {
      const o = v && typeof v === 'object' ? v : { v };
      const st = o.s ? ` s="${o.s}"` : (headRow != null ? ' s="4"' : '');
      if (o.v == null || o.v === '') return `<c r="${ref}"${st}/>`;
      if (typeof o.v === 'number') return `<c r="${ref}"${st}><v>${o.v}</v></c>`;
      return `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${xesc(o.v)}</t></is></c>`;
    };
    const data = rows.map((r, i) => `<row r="${i + 1}">` + r.map((v, j) => cell(i > headRow ? v : (v && typeof v === 'object' ? v : { v, s: i === headRow ? 2 : 0 }), colL(j + 1) + (i + 1))).join('') + '</row>').join('');
    const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
    const last = rows.length;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="${headRow + 1}" topLeftCell="A${headRow + 2}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${data}</sheetData><autoFilter ref="A${headRow + 1}:${colL(widths.length)}${Math.max(last, headRow + 2)}"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  }
  async function reportXlsx(rows, widths, headRow, more) {
    const sheets = [{ name: 'דוח מנהלים', rows, widths, headRow }, ...(more || [])];
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
    zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    zip.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map((sh, i) => `<sheet name="${xesc(sh.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>');
    zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    zip.file('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="4"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="16"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><b/><sz val="12"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF4472C4"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"><color rgb="FF8EA9DB"/></left><right style="thin"><color rgb="FF8EA9DB"/></right><top style="thin"><color rgb="FF8EA9DB"/></top><bottom style="thin"><color rgb="FF8EA9DB"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf/><xf fontId="1" applyFont="1"/><xf fontId="2" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf fontId="3" applyFont="1"/><xf borderId="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs></styleSheet>');
    sheets.forEach((sh, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, reportSheet(sh)));
    return new Blob([await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
