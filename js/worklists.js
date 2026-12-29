// רשימות עבודה: גרירת קובץ, כישור לרשימה, והממשק WorkLists. נטען אחרון מבין wl-*.js
'use strict';
  // גרירת קובץ רשימה (אקסל / CSV) למסכי הרשימות: ייבוא כרשימה חדשה. בתוך רשימה: הוספת מסמכים לרשימה
  let dropDocs = null;
  const docsTarget = () => { const m = /^#\/lists\/([^/]+)$/.exec(location.hash || ''); return m && dropDocs && dropDocs.id === decodeURIComponent(m[1]) ? dropDocs : null; };
  (function initDrop() {
    let depth = 0, mark = null;
    const on = () => (location.hash || '').startsWith('#/lists');
    const hasFiles = e => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
    // קישור (גוגל שיטס מהדרייב בדפדפן) מתקבל רק בתוך רשימה, כמסמך
    const takes = e => on() && (docsTarget() ? GDocLink.accepts(e) : hasFiles(e));
    const hide = () => { depth = 0; if (mark) { mark.remove(); mark = null; } };
    window.addEventListener('dragenter', e => {
      if (!takes(e)) return;
      e.preventDefault(); depth++;
      if (!mark) { mark = document.createElement('div'); mark.className = 'drop-plan'; mark.innerHTML = docsTarget() ? '<div>📁 שחרר כדי להוסיף מסמכים לרשימה</div>' : '<div>📥 שחרר כדי לייבא את הרשימה</div>'; document.body.append(mark); }
    });
    window.addEventListener('dragover', e => { if (takes(e)) GDocLink.allow(e); });
    window.addEventListener('dragleave', () => { if (mark && --depth <= 0) hide(); });
    window.addEventListener('drop', async e => {
      if (!takes(e)) return;
      e.preventDefault(); hide();
      const dt = docsTarget();
      if (dt) { dt.drop(e.dataTransfer); return; }
      const f = [...e.dataTransfer.files].find(x => /\.(xlsx|xlsm|csv|xls)$/i.test(x.name));
      if (!f) { U().toast('אפשר לגרור קובץ אקסל (xlsx) או CSV', 3500); return; }
      await importFile(f);
    });
  })();

  // (1.184) כישור לרשימה: שיוך העמודות שלו, ותיקיות לפי שכונה / מפקח עבודה לסקרים שכבר נעשו
  async function setSkill(id, skillId) {
    const l = await byId(id);
    if (!l) return null;
    l.skill = skillId || 'none';
    const sk = root.Skills ? Skills.forList(l) : null;
    if (sk) Skills.applyMap(sk, l);
    await save(l);
    const local = new Map((await DB.allSurveys()).map(s => [s.id, s]));
    ensureHood(l).catch(() => {}).then(() => hoodToSurveys(l, local)).catch(() => {}).then(() => kabatToSurveys(local)).catch(() => {});
    return l;
  }
  // קובץ לבדיקה בלי לייבא אותו (מסך הכישור)
  async function previewFile(f) {
    const sheets = (await readFile(f)).filter(s => s.rows.some(r => r.some(v => cellText(v))));
    if (!sheets.length) throw new Error('הקובץ ריק');
    const sh = sheets[0];
    const l = { id: 'preview', name: f.name, file: f.name, type: 'safety', raw: sh.rows.map(r => Array.from(r, v => cellText(v))), headerRow: guessHeader(sh.rows) };
    buildFromRaw(l);
    return l;
  }
  const api = root.WorkLists = { render, sync, setSkill, previewFile, allLists: () => live(),
    // (1.155) מתוך מסך הסקר: שיוך לרשימות/תיקייה, וסימון המוסד ברשימה
    assign: (s, after) => assignDialog(s, after),
    // (1.270) "ריכוז אורנים בכל הסקרים של הרשימה" למסך "אורנים ומפות"
    pinesAllBox: async (id, redraw) => pinesAllBox(await byId(id), redraw),
    // (1.196.0, ori) הרשימות של הסקר (שורה משויכת או הרשימה שממנה נפתח) שיש בהן מסמכים, לכפתור "מסמכים" בפרטי הסקר
    docLists: async s => {
      if (!s || !root.ListDocs) return [];
      const lists = await live(), out = [];
      const add = L => { if (L && !out.includes(L) && ListDocs.count(L)) out.push(L); };
      if (s.listRef) add(lists.find(x => x.id === s.listRef.list));
      for (const L of lists) if (L.rows.some(r => !r.deleted && r.sid === s.id)) add(L);
      return out;
    },
    // (1.241.0, ori) טלפונים מהשורה ברשימה (עמודות טלפון / נייד), להצגה בלבד מתחת למנהל/ת בפרטי הסקר: [{ label, num }]
    phones: async s => {
      if (!s) return [];
      const lists = (await live()).filter(L => !L.deleted), rows = [];
      if (s.listRef) { const L = lists.find(x => x.id === s.listRef.list), r = L && L.rows.find(x => x.id === s.listRef.row && !x.deleted); if (r) rows.push({ L, r }); }
      for (const L of lists) for (const r of L.rows) if (!r.deleted && r.sid === s.id && !rows.some(x => x.r === r)) rows.push({ L, r });
      const out = [], seen = new Set();
      for (const { L, r } of rows) for (const c of L.cols || []) {
        if (!/טל|נייד|פלאפון|סלולר|phone|mobile/i.test(c.name || '') || /פקס|fax/i.test(c.name || '')) continue;
        for (const num of clean(r.cells[c.id]).split(/[,;\/\n]+/).map(x => x.trim()).filter(x => x.replace(/\D/g, '').length >= 7)) {
          const k = num.replace(/\D/g, ''); if (seen.has(k)) continue; seen.add(k);
          out.push({ label: clean(c.name), num });
        }
      }
      return out;
    },
    // (1.199.0, ori) מאיזה סוג רשימות הסקר: 'pines' = שייך לרשימת אורנים (רשימה שיש בה שורה שכתוב בה אורנים, או כישור "אורנים ומפות" דולק),
    // 'other' = שייך רק לרשימות אחרות, 'none' = לא שייך לאף רשימה
    pinesListKind: async s => {
      if (!s) return 'none';
      const lists = (await live()).filter(L => !L.deleted);
      const rows = lists.flatMap(L => L.rows.filter(r => !r.deleted && r.sid === s.id).map(r => ({ L, r })));
      if (s.listRef) { const L = lists.find(x => x.id === s.listRef.list), r = L && L.rows.find(x => x.id === s.listRef.row && !x.deleted); if (L) rows.unshift({ L, r }); }
      if (!rows.length) return 'none';
      const pinesList = L => L.type !== 'construction' && skillRule(L, 'pinesBtn') !== 'off' && (skillRule(L, 'pinesBtn') === 'on' || L.rows.some(x => !x.deleted && pinesRow(L, x)));
      return rows.some(({ L }) => pinesList(L)) ? 'pines' : 'other';
    },
    // (1.155.1) הצעת שכונה לסקר: מהשורה ברשימה, ואם אין לפי סמל המוסד או הכתובת ברשימות שהשכונה דולקת בהן
    suggestHood: async s => {
      if (!s || Construction.isConstruction(s)) return null;
      const lists = await live();
      const rows = lists.flatMap(L => L.rows.filter(r => !r.deleted && r.sid === s.id).map(r => ({ L, r })));
      if (s.listRef) { const L = lists.find(x => x.id === s.listRef.list), r = L && L.rows.find(x => x.id === s.listRef.row); if (r) rows.unshift({ L, r }); }
      for (const { L, r } of rows) if (hoodOn(L)) { const hh = await hoodOfRow(L, r); if (hh) return { hood: hh, src: `הרשימה "${L.name || 'רשימה'}"`, auto: true }; }
      const codes = Core.codesOf(s.code || '').map(c => c.replace(/\D+/g, '')).filter(c => c.length >= 3);
      const st = norm(s.street).split(' ').filter(Boolean).sort().join(' ');
      const m = hoodMatch(codes, st && /\d/.test(st) ? st + '|' + norm(s.city) : '', await hoodIndex(null));
      if (m.h) return { hood: m.h, src: m.by + ' ברשימות', auto: false };
      return null;
    },
    // (1.217.1, ori) סקר שנמחק: השורות שמקושרות אליו מתפנות (בלי סימון "נותק בכוונה"), וסקר קודם שנפתח מאותה שורה חוזר אליה
    surveyDeleted: async id => {
      for (const L of await live()) { let ch = false; for (const r of L.rows) if (r.sid === id) { delete r.sid; r.u = Date.now(); ch = true; } if (ch) await save(L); }
      await relinkRefs(await live(), new Map((await DB.allSurveys()).map(s => [s.id, s])));
    },
    // (1.278) לפני "סיום סקר": מפקח העבודה של הסקר לפי הרשימות עכשיו, כדי שהקבצים יעלו ישר ל"פרויקט / מפקח עבודה / שכונה"
    oldKabats, kabatSync: s => kabatToSurveys(new Map([[s.id, s]])),
    flagRow: async (lid, rid, after) => { const L = await byId(lid), r = L && L.rows.find(x => x.id === rid && !x.deleted); if (!r) { U().toast('השורה לא נמצאה ברשימה', 3000); return; } flagDialog(L, r, after); },
    _t: { backClose, openRow, save, sameCodeFill, sameInst, closedMark, isClosedRow, splitCodes, splitMulti, splitGroups, rowStatus, mirrorGeo, mirrorCell, mirrorGeoAll, peersOf, kabatFirst, kabatKey, kabatOn, kabatOfRow, kabatSpell, kabatToSurveys, colPlan, ensureHood, hoodIndex, hoodLookup, hoodMatch, addrKey, codeKeys, setFlag, searchAll, geoStreet, streetWords, bestOrder, norm, streetKey, scoreOf, guessHeader, buildFromRaw, valuesOf, mergeList, parseCsv } };
