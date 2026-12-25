// (1.286, ori) ניקוי אוטומטי בגוגל דרייב: סקר בטיחות שלא נגעו בו יותר משנה וחצי מאז שהסתיים נשאר עם קובץ הנתונים בלבד.
// התמונות וה-PDF עוברים לפח של הדרייב (אפשר לשחזר שם 30 יום), והתמונות ממשיכות להיפתח מהבוט בטלגרם (cloudPhoto).
// נמחקת רק תמונה שנמצאה ברגע זה בבוט, גם לפי הקישור של כל סקר אחר שמשתמש באותו קובץ.
// (1.287, ori) סקר לבנייה: רק התמונות. ה-PDF, האקסל, המדידה, הסימונים והמסמכים שלו נשארים.
// לא נוגעים: סקר שיובא מאקסל ישן, סקר שלא הסתיים, תמונה שאינה בבוט (ואז גם ה-PDF נשאר).
// רץ לבד אחרי גיבוי, פעם בחודש מכל המכשירים יחד. מה שנוקה רשום ב-LOG בתיקיית הגיבוי. קובצי הסקר עצמם לא משתנים.
(function (root) {
  'use strict';
  const LOG = 'ניקוי תמונות ישנות.json', DATA = 'נתוני סקר.json';
  const MONTHS = 18, DAY = 864e5, EVERY = 30 * DAY, RETRY = DAY, MAX = 100; // MAX = סקרים בסבב אחד, השאר למחרת
  const limitOf = now => { const d = new Date(now); d.setMonth(d.getMonth() - MONTHS); return d.getTime(); };
  const photosOf = s => (s.trees || []).flatMap(t => t.photos || []);
  // מתי עבדו על הסקר לאחרונה
  const lastOf = s => Math.max(Date.parse(s.date) || 0, s.created || 0, s.updated || 0, s.finishedAt || 0, ...photosOf(s).map(p => p.taken || 0));
  async function pool(list, n, fn) {
    const it = list[Symbol.iterator]();
    await Promise.all(Array.from({ length: n }, async () => { for (let x = it.next(); !x.done; x = it.next()) await fn(x.value); }));
  }
  const trash = async id => !!(await root.OD.api('PATCH', `/files/${id}?fields=id&supportsAllDrives=true`, { trashed: true }));

  const OldClean = {
    // נקרא אחרי כל סבב גיבוי שהסתיים בלי תקלה. בדרך כלל חוזר מיד
    async maybe() {
      const now = Date.now();
      if (now < await DB.getKV('oldCleanNext', 0)) return null;
      const r = await root.WinLock.sync('old-clean', 0, async () => {
        await DB.setKV('oldCleanNext', now + RETRY); // תקלה באמצע: ננסה שוב מחר
        const x = await OldClean.run(now);
        if (x.next) await DB.setKV('oldCleanNext', x.next);
        return x;
      });
      return r === root.WinLock.BUSY ? null : r;
    },

    async run(now) {
      const { backupRoot, mineIn, isBuild, log, cloudIndex } = root.Sync.forClean, OD = root.OD;
      const limit = limitOf(now), out = { surveys: 0, photos: 0, pdfs: 0, kept: 0, next: now + EVERY };
      if (!(await root.TGRead.ready())) return Object.assign(out, { next: 0 }); // בלי חיבור לבוט אין איך לוודא
      const dir = await backupRoot();
      const book = (await OD.readJson(dir, LOG)) || { v: 1, last: 0, done: {} };
      if (now < (book.last || 0) + EVERY) return Object.assign(out, { next: book.last + EVERY }); // מכשיר אחר כבר ניקה החודש
      // בדיקה זולה לפי האינדקס: יש בכלל סקר ישן שעוד לא טופל?
      const waiting = (e, at) => !at || (Date.parse(e.upd) || 0) > at.at;
      const old = new Set((await cloudIndex()).filter(e => !e.deleted && e.finished && Date.parse(e.date) < limit
        && (Date.parse(e.upd) || 0) < limit && waiting(e, book.done[e.id])).map(e => e.id));
      if (!old.size) return out;

      // כל הסקרים, כדי לדעת מי עוד משתמש בכל קובץ. קובץ שלא נקרא = שגיאה, ולא מוחקים כלום
      const copies = new Map(); // מזהה סקר -> כל העותקים שלו (בענן ובמכשיר הזה)
      const add = s => { if (s && s.id && Array.isArray(s.trees)) copies.set(s.id, [...(copies.get(s.id) || []), s]); };
      const files = await OD._list(`name = '${DATA}' and trashed = false`);
      await pool(files, 6, async f => { const b = await OD.download(f.id); if (b) add(JSON.parse(await b.text())); });
      for (const s of await DB.allSurveys(true)) add(s);
      const refs = new Map(); // קובץ בדרייב -> [{ s, p }]
      for (const list of copies.values()) for (const s of list) if (!s.deleted) for (const p of photosOf(s)) if (p.odId) refs.set(p.odId, [...(refs.get(p.odId) || []), { s, p }]);
      const isOld = s => copies.get(s.id).every(c => c.finished && lastOf(c) < limit);

      const seen = new Map(); // כל הודעה נבדקת פעם אחת
      const inBot = p => {
        const k = [root.TGRead.ref(p), p.w, p.h, p.taken].join('|');
        if (!seen.has(k)) seen.set(k, root.TGRead.exists(p));
        return seen.get(k);
      };
      // מותר למחוק קובץ: כל מי שמשתמש בו ימצא את התמונה בבוט, ואין סקר מיובא, סקר פתוח או סקר חדש יותר שהקובץ שלו
      const free = async id => {
        for (const { s, p } of refs.get(id) || []) {
          if (s.imported || !s.finished || (!p.odShared && !isOld(s)) || !(await inBot(p))) return false;
        }
        return true;
      };

      let n = 0;
      for (const id of old) {
        const list = copies.get(id);
        if (!list || list.some(s => s.deleted) || !isOld(list[0])) continue;
        if (list.some(s => s.imported)) { book.done[id] = { at: now, skip: true }; continue; }
        if (n++ >= MAX) { out.next = now + RETRY; break; }
        const ps = list.flatMap(photosOf), ids = [...new Set(ps.map(p => p.odId).filter(Boolean))];
        const rec = { at: now, photos: 0, pdfs: 0 };
        const gone = new Set((book.part || {})[id] || []); // סקר שנוקה רק בחלקו בחודש קודם: מה שכבר בפח
        let all = true;
        for (const p of ps) if (!(await inBot(p))) all = false;
        await pool(ids.filter(f => !gone.has(f)), 4, async f => {
          if (!(await free(f))) { all = false; out.kept++; return; }
          if (await trash(f)) rec.photos++;
          gone.add(f);
        });
        if (all) {
          for (const s of list) if (!isBuild(s)) for (const d of new Set([s.odFolderId, s.odReportDir, ...Object.values(s.odPlaces || {})].filter(Boolean))) {
            // PDF באותו שם שנכתב מאז (סקר חדש של אותו מוסד) נשאר
            for (const f of mineIn(s, await OD.children(d))) {
              if (/\.pdf$/i.test(f.name) && Date.parse(f.lastModifiedDateTime) < limit && await trash(f.id)) rec.pdfs++;
            }
          }
          book.done[id] = rec;
          if (book.part) delete book.part[id];
        } else if (gone.size) book.part = Object.assign(book.part || {}, { [id]: [...gone] });
        if (rec.photos || rec.pdfs) out.surveys++;
        out.photos += rec.photos; out.pdfs += rec.pdfs;
      }
      if (out.next === now + EVERY) book.last = now;
      await OD.upload(dir, LOG, new Blob([JSON.stringify(book)], { type: 'application/json' }), true);
      if (out.surveys) log('ok', `ניקוי סקרים ישנים בגוגל דרייב: ${out.surveys} סקרים מלפני יותר משנה וחצי, ${out.photos} תמונות ו-${out.pdfs} קובצי PDF הועברו לפח. התמונות נשארו בטלגרם`);
      if (out.kept) log('info', `ניקוי סקרים ישנים: ${out.kept} תמונות נשארו בגוגל דרייב (לא נמצאו בטלגרם, או שסקר אחר צריך אותן)`);
      return out;
    },
  };
  root.OldClean = OldClean;
})(self);
