// הורדת הרבה סקרים בבת אחת (1.293): כל סקר וכל PDF יורדים מגוגל דרייב פעם אחת, כמה במקביל, ונשמרים במכשיר לפעם הבאה
'use strict';
  // ori: "על כל pdf או דוח מנהלים הוא מוריד שוב את כל הסקרים מהדרייב", "גם ההורדה תהיה כמה שיותר יעילה".
  // KV bulk:json:<id> = {md5, s} נתוני סקר שלא נמצא במכשיר. תקף כל עוד ה-md5 של הקובץ בדרייב לא השתנה (נבדק בכל הורדה, בקשה קטנה אחת)
  // KV bulk:pdf:<id> = {key, v, at, blob} ה-PDF המוכן (אחרי הקטנה). key = תוכן הסקר + מתי עלה ה-PDF לדרייב. v = גרסת האפליקציה, רק ל-PDF שהופק כאן
  // KV bulkIdx = {<kind:id>: {at, size}} לפינוי: מה שלא היה בשימוש 30 יום, או מעל התקרה (הישן ביותר קודם). הכל נמצא גם בדרייב
  const BULK_LANES = 6, BULK_DAYS = 30;
  const bulkMax = () => (isDesktop() ? 800 : 250) * 1048576;
  let bulkUsed = {}; // שינויים שעוד לא נכתבו ל-bulkIdx
  async function bulkGet(key) {
    const v = await DB.getKV('bulk:' + key, null).catch(() => null);
    return v;
  }
  const bulkTouch = (key, size) => { bulkUsed[key] = { at: Date.now(), size }; };
  async function bulkPut(key, v, size) {
    try { await DB.setKV('bulk:' + key, v); bulkTouch(key, size); } catch (_) { /* אין מקום במכשיר: פשוט יורד שוב בפעם הבאה */ }
  }
  async function bulkTidy() {
    const ix = Object.assign((await DB.getKV('bulkIdx', {})) || {}, bulkUsed);
    bulkUsed = {};
    let sum = 0;
    const max = bulkMax(), old = Date.now() - BULK_DAYS * 864e5;
    for (const [k, x] of Object.entries(ix).sort((a, b) => b[1].at - a[1].at)) {
      sum += x.size;
      if (x.at < old || sum > max) { await DB.delKV('bulk:' + k); delete ix[k]; sum -= x.size; }
    }
    await DB.setKV('bulkIdx', ix);
  }
  // fn על כל הפריטים, BULK_LANES במקביל. התוצאות לפי הסדר
  async function inLanes(items, fn) {
    const out = new Array(items.length);
    let next = 0;
    const lane = async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } };
    await Promise.all(Array.from({ length: Math.min(BULK_LANES, items.length) }, lane));
    return out;
  }

  // סקרים לפי מזהים -> Map id -> סקר (מהמכשיר, או מגוגל דרייב). מה שלא נמצא לא נמצא במפה. step(כמה מוכנים, סה"כ)
  async function loadSurveys(ids, step) {
    ids = [...new Set(ids.filter(Boolean))];
    const got = new Map();
    let n = 0, idxP = null;
    const index = () => idxP || (idxP = (async () => navigator.onLine !== false && await OD.connected()
      ? new Map((await Sync.cloudIndex().catch(() => [])).map(e => [e.id, e])) : new Map())());
    const cloud = async id => {
      const e = (await index()).get(id);
      if (!e || !e.dataId) return null;
      const f = await OD.api('GET', `/files/${e.dataId}?fields=md5Checksum&supportsAllDrives=true`);
      if (!f) return null;
      const key = 'json:' + id, c = await bulkGet(key);
      if (c && c.s && f.md5Checksum && c.md5 === f.md5Checksum) { bulkTouch(key, c.size); return c.s; }
      const b = await OD.download(e.dataId);
      if (!b) return null;
      const s = JSON.parse(await b.text());
      if (f.md5Checksum) await bulkPut(key, { md5: f.md5Checksum, size: b.size, s }, b.size);
      return s;
    };
    await inLanes(ids, async id => {
      let s = await DB.getSurvey(id);
      if (!s || !s.trees) s = await cloud(id).catch(() => null);
      if (s) got.set(id, s);
      if (step) step(++n, ids.length);
    });
    await bulkTidy().catch(() => {});
    return got;
  }

  // ה-PDF של כל סקר לשליחה / לאיחוד -> Map id -> {pdf: {blob, name}} או {err}.
  // קודם כל מה שמוכן (במכשיר או בדרייב), כמה במקביל. מה שאין לו PDF עדכני מופק אחר כך, אחד אחד
  async function surveyPdfs(surveys, say) {
    const out = new Map(), dirs = new Map(), build = [];
    const cleanOf = s => refSets(s)[0][0];
    const keyOf = s => Sync.hashSurvey(cleanOf(s)) + '|' + (s.odPdfAt || 0);
    const nameOf = s => (Construction.isConstruction(s) ? fileBase(s) : reportBase(cleanOf(s))) + '.pdf';
    const keep = async (s, blob, v) => {
      blob = await PdfVec.compactBlob(blob); // (1.215) תמונות גדולות ב-PDF ישן
      await bulkPut('pdf:' + s.id, { key: keyOf(s), v, at: Date.now(), blob }, blob.size);
      out.set(s.id, { pdf: { blob, name: nameOf(s) } });
    };
    let n = 0;
    say(`אוסף את קובצי ה-PDF… 0/${surveys.length}`);
    await PdfVec.loadLibs();
    await inLanes(surveys, async s => {
      try {
        const c = await bulkGet('pdf:' + s.id), build1 = Construction.isConstruction(s);
        const last = build1 ? null : await savedPdf(s);
        if (c && c.blob && c.key === keyOf(s) && (!c.v || c.v === App.version) && !(last && last.at > c.at)) {
          bulkTouch('pdf:' + s.id, c.blob.size);
          out.set(s.id, { pdf: { blob: c.blob, name: nameOf(s) } });
        } else {
          const r = build1 ? null : last || await drivePdf(s, dirs);
          if (!r) { build.push(s); return; }
          await keep(s, r.blob);
        }
      } catch (_) { build.push(s); return; }
      say(`אוסף את קובצי ה-PDF… ${++n}/${surveys.length}`);
    });
    build.sort((a, b) => surveys.indexOf(a) - surveys.indexOf(b));
    for (const [i, s] of build.entries()) {
      const tag = `מפיק PDF ${i + 1}/${build.length} ${s.siteName || s.site || ''}`.trim();
      say(tag + '…');
      try {
        const pdf = Construction.isConstruction(s) ? await buildFullPdf(s, t => say(`${tag}: ${t}`)) : await buildPdf(cleanOf(s), (k, m) => say(`${tag}: ${k}/${m}`));
        if (!pdf || !pdf.blob) throw new Error('אין PDF');
        await keep(s, pdf.blob, App.version);
      } catch (e) { out.set(s.id, { err: (e && e.message) || String(e) }); }
    }
    await bulkTidy().catch(() => {});
    return out;
  }
