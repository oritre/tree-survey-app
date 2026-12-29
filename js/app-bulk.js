// הורדת הרבה סקרים בבת אחת (1.293): כל סקר וכל PDF יורדים מגוגל דרייב פעם אחת לכל מה שסומן, כמה במקביל
'use strict';
  // ori: "על כל pdf או דוח מנהלים הוא מוריד שוב את כל הסקרים מהדרייב", ולא לשמור במכשיר: "אני לא רוצה שזה יישאר סתם באפליקציה,
  // רק שאני מוריד, אז שזה יעלה פעם אחת לכל ההורדות". לכן שום דבר מכאן לא נכתב ל-DB: המפות חיות רק בזמן ההורדה
  const BULK_LANES = 8;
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
      const b = await OD.download(e.dataId);
      return b ? JSON.parse(await b.text()) : null;
    };
    await inLanes(ids, async id => {
      let s = await DB.getSurvey(id);
      if (!s || !s.trees) s = await cloud(id).catch(() => null);
      if (s) got.set(id, s);
      if (step) step(++n, ids.length);
    });
    return got;
  }

  // ה-PDF של כל סקר לשליחה / לאיחוד -> Map id -> {pdf: {blob, name}} או {err}.
  // קודם כל מה שמוכן (במכשיר או בדרייב), כמה במקביל. מה שאין לו PDF עדכני מופק אחר כך, אחד אחד
  async function surveyPdfs(surveys, say) {
    const out = new Map(), dirs = new Map(), build = [];
    const cleanOf = s => refSets(s)[0][0];
    const nameOf = s => (Construction.isConstruction(s) ? fileBase(s) : reportBase(cleanOf(s))) + '.pdf';
    const keep = async (s, blob) => {
      blob = await PdfVec.compactBlob(blob); // (1.215) תמונות גדולות ב-PDF ישן
      out.set(s.id, { pdf: { blob, name: nameOf(s) } });
    };
    let n = 0;
    say(`אוסף את קובצי ה-PDF… 0/${surveys.length}`);
    await PdfVec.loadLibs();
    await inLanes(surveys, async s => {
      try {
        const r = Construction.isConstruction(s) ? null : await savedPdf(s) || await drivePdf(s, dirs);
        if (!r) { build.push(s); return; }
        await keep(s, r.blob);
      } catch (_) { build.push(s); return; }
      say(`אוסף את קובצי ה-PDF… ${++n}/${surveys.length}`);
    });
    build.sort((a, b) => surveys.indexOf(a) - surveys.indexOf(b));
    for (const [i, s] of build.entries()) {
      const tag = `מפיק PDF ${i + 1}/${build.length} ${s.siteName || s.site || ''}`.trim();
      say(tag + '…');
      try {
        const pdf = Construction.isConstruction(s) ? await buildFullPdf(s, t => say(`${tag}: ${t}`)) : await buildPdf(cleanOf(s), (k, m) => say(`${tag}: ${k}/${m}`), true);
        if (!pdf || !pdf.blob) throw new Error('אין PDF');
        await keep(s, pdf.blob);
      } catch (e) { out.set(s.id, { err: (e && e.message) || String(e) }); }
    }
    return out;
  }
