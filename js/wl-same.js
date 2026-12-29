// רשימות עבודה: אותו מוסד בכמה רשימות, שכונה, תיקייה וצבע לפי מפקח עבודה, סטטוס מוסד, כמה סמלי מוסד בתא אחד
'use strict';
  // ---------- אותו מוסד בכמה רשימות (1.150, ori) ----------
  // סמל מוסד ששייך גם לשורה ברשימה אחרת: שואלים, ואם מאשרים יש סקר אחד לשתי השורות,
  // והדוחות נשמרים גם בתיקיית הפרויקט של הרשימה השנייה (s.extraProjects, ב-Sync.putReportFile)
  const PINES_RE = /(^|[\s,;(])[הו]?או?רני?ם/;
  // שורה שכתוב בה "אורנים": סקר אורנים, אלא אם הכישור של הרשימה מכבה את זה (1.184)
  // (1.270, ori) "ריכוז אורנים בכל הרשימה" (pinesAllOn): כל שורה נחשבת שורת אורנים
  const pinesRow = (L, x) => pinesAllOn(L) || (L.type !== 'construction' && skillRule(L, 'pines') !== false && Object.values(x.cells || {}).some(v => PINES_RE.test(String(v || ''))));
  const codeKeys = (L, r) => Core.codesOf(valuesOf(L, r).code).map(c => c.replace(/\D+/g, '')).filter(c => c.length >= 3);
  // (1.195, ori) אותו סמל מוסד בשתי כתובות שונות באותה רשימה (למשל יסודי השלום, האייל 2 והאייל 72) = שני מוסדות נפרדים:
  // לסמל כזה "אותו מוסד" (סימון, תיקון מיקום ותאים, שאלת התאומים) רק כשגם הכתובת דומה (אותו מספר בית ומילה משותפת ברחוב)
  const addrParts = (L, r) => { const w = norm(valuesOf(L, r).street).split(' ').filter(Boolean); return { n: w.filter(x => /\d/.test(x)).map(x => x.replace(/\D+/g, '')).sort().join(','), w: w.filter(x => !/\d/.test(x) && x.length > 1) }; };
  const sameAddr = (a, b) => a.n === b.n && (!a.w.length || !b.w.length || a.w.some(x => b.w.includes(x)));
  let ambigMemo = null;
  function ambigCodes() {
    const lists = (cache || []).filter(L => !L.deleted);
    const sig = lists.map(L => L.id + ':' + (L.updated || 0)).join('|');
    if (ambigMemo && ambigMemo.sig === sig) return ambigMemo.set;
    const set = new Set();
    for (const L of lists) {
      const by = new Map();
      for (const x of L.rows) {
        if (x.deleted) continue;
        const a = addrParts(L, x);
        if (!a.n && !a.w.length) continue;
        for (const c of codeKeys(L, x)) { const prev = by.get(c); if (!prev) by.set(c, [a]); else { if (!prev.some(p => sameAddr(p, a))) set.add(c); prev.push(a); } }
      }
    }
    ambigMemo = { sig, set };
    return set;
  }
  // השורה x ברשימה L היא אותו מוסד כמו r ברשימה l לפי הסמל
  function codeSame(L, x, l, r, keys) {
    keys = keys || new Set(codeKeys(l, r));
    const shared = codeKeys(L, x).filter(c => keys.has(c));
    if (!shared.length) return false;
    const amb = ambigCodes();
    return !shared.every(c => amb.has(c)) || sameAddr(addrParts(L, x), addrParts(l, r));
  }
  async function twinsOf(l, r) {
    const mine = new Set(codeKeys(l, r));
    // (1.218.1, ori: תיכון גורן) בשורה אין סמל מוסד (ברשימת האורנים), אבל בסקר שנפתח ממנה הוקלד סמל: מחפשים לפי הסמל של הסקר
    if (!mine.size && r.sid) { const s = await DB.getSurvey(r.sid).catch(() => null); if (s && !s.deleted) Core.codesOf(s.code || '').map(c => c.replace(/\D+/g, '')).filter(c => c.length >= 3).forEach(c => mine.add(c)); }
    if (!mine.size) return [];
    const out = [];
    for (const L of await live()) {
      if (L.id === l.id) continue;
      for (const x of L.rows) if (!x.deleted && codeSame(L, x, l, r, mine)) out.push({ L, r: x });
    }
    return out;
  }
  // הסקר s של השורה r: כל השורות-התאומות שאושרו (r.twins) מקבלות אותו סקר, והפרויקטים שלהן נכנסים לסקר
  // l = הרשימה של r: כשממשיכים סקר שנפתח ברשימה אחרת, גם הפרויקט שלה נוסף
  function linkTwinsNow(r, s, l) {
    if (!(r.twins || []).length || !cache) return 0;
    let n = 0;
    const projs = new Set(s.extraProjects || []);
    if (l && r.sid === s.id && clean(l.project) && clean(l.project) !== clean(s.project)) projs.add(clean(l.project));
    for (const tw of r.twins) {
      const L = cache.find(x => x.id === tw.list && !x.deleted), x = L && L.rows.find(y => y.id === tw.row && !y.deleted);
      if (!x) continue;
      if (!x.sid || (tw.move && x.sid !== s.id)) { x.sid = s.id; x.u = Date.now(); save(L); n++; }
      if (tw.move) delete tw.move;
      if (x.sid !== s.id) continue;
      if (clean(L.project) && clean(L.project) !== clean(s.project)) projs.add(clean(L.project));
      // (1.278, ori: "השכונות אמורות להיות בתוך הקבטים") סקר שנפתח מרשימת האורנים / החדשים ומקושר לשורה ברשימה עם קב"ט:
      // מפקח העבודה נקבע כבר עכשיו, ולא רק בהפעלה הבאה, כדי שהעותק בפרויקט של הרשימה ההיא לא יעלה ל"פרויקט / שכונה" בלי מפקח העבודה
      if (kabatOn(L) && clean(L.project) && s.kabatProj == null) { s.kabatProj = clean(L.project); s.kabat = kabatOfRow(L, x); }
      // השורה השנייה היא שורת אורנים: גם הסקר המשותף הוא סקר אורנים
      if (pinesRow(L, x)) { s.pinesMode = true; delete s.pinesHold; }
    }
    if (projs.size) s.extraProjects = [...projs]; else delete s.extraProjects;
    return n;
  }
  async function linkTwins(r, sid, l) {
    const s = await DB.getSurvey(sid);
    if (!s || s.deleted) return;
    // (1.272) גם pinesMode/pinesHold שהשתנו נשמרים, וסקר שהסתיים מעדכן מיד את ריכוז האורנים של כל רשימה שלו
    const sig = () => JSON.stringify([s.extraProjects || [], !!s.pinesMode, !!s.pinesHold, s.kabatProj, s.kabat]);
    const before = sig();
    const n = linkTwinsNow(r, s, l);
    if (sig() !== before) await DB.putSurvey(s, false);
    else if (!n) return;
    if (s.finished && window.App && App.uploadPines) App.uploadPines(s).catch(e => console.warn('pines upload', e));
  }
  // לפני פתיחת סקר משורה: אם הסמל נמצא גם ברשימות אחרות, שואלים. מחזיר סקר להמשיך בו, או null
  // (1.168, ori) תיבת סימון לכל שורה (שם הרשימה + המוסד), אפשר לבחור רק חלק. שואלים גם כשלשורה כבר יש סקר
  // (רשימה שעלתה אחרי שהסקר נפתח), ונזכרות רק השורות שלא סומנו (r.twinsNo), כך שרשימה חדשה תישאל שוב
  const twKey = t => t.L.id + ':' + t.r.id;
  // (1.207, ori) חלון מעל המפה: כפתור ✕ וגם "אחורה" של אנדרואיד סוגרים אותו וחוזרים למסך הקודם (המפה).
  // רשומה בהיסטוריה עם אותה כתובת (בלי hashchange): "אחורה" מוציא אותה ורק סוגר את החלון.
  // מחזיר done(): לקרוא כשהחלון נסגר מכפתור. back=true (סגירה בלי מעבר מסך) מוציא את הרשומה מההיסטוריה
  function backClose(ov, onBack) {
    // (1.214) דרך המחסנית המשותפת BackGuard (annotate.js), כמו כל שאר החלונות. back לא נחוץ יותר: הרשומה יוצאת לבד
    if (!root.BackGuard) return () => {};
    const release = BackGuard.push(() => { if (document.body.contains(ov)) onBack(); });
    return () => release();
  }
  const xBtn = (h, fn) => h('button', { class: 'icon-btn wl-modal-x', title: 'סגור וחזור', 'aria-label': 'סגור', onclick: fn }, '✕');
  async function askTwins(l, r) {
    let mineS = null;
    if (r.sid) { mineS = await DB.getSurvey(r.sid); if (!mineS || mineS.deleted) return null; }
    let tw = await twinsOf(l, r);
    if (!tw.length) return null;
    // שאלה מגרסה קודמת (r.twinsAsked בלי r.twinsNo): הרשימות שכבר היו אז נחשבות כנשאלו
    if (r.twinsAsked && !r.twinsNo) {
      r.twinsNo = tw.filter(t => !(t.L.created > (r.u || 0))).map(twKey);
      r.u = Date.now(); await save(l);
    }
    const linked = new Set((r.twins || []).map(t => t.list + ':' + t.row));
    const no = new Set(r.twinsNo || []);
    tw = tw.filter(t => !linked.has(twKey(t)) && !no.has(twKey(t)) && !(r.sid && t.r.sid === r.sid));
    if (!tw.length) return null;
    const ui = U(), h = ui.h;
    // סקרים שכבר נפתחו בשורות האחרות
    const sv = new Map();
    // (1.207, ori: השורה באורנים הייתה נעולה) סקר שלא נמצא בטאבלט: מחפשים בענן. לא קיים בכלל = השורה פנויה
    let idx = null;
    for (const t of tw) if (t.r.sid && !sv.has(t.r.sid)) {
      const s = await DB.getSurvey(t.r.sid);
      if (s && !s.deleted) { sv.set(t.r.sid, s); continue; }
      // (1.257, ori: פתיחה באופליין) קליטה חלשה לא מעכבת את הפתיחה: עד 3 שניות לאינדקס בענן, אחרת "לא ידוע" (לא "נמחק")
      if (idx === null) idx = (navigator.onLine !== false && await OD.connected().catch(() => false)
        ? await Promise.race([Sync.cloudIndex().catch(() => null), new Promise(res => setTimeout(() => res(null), 3000))]) : null) || false;
      const e = idx && idx.find(x => x.id === t.r.sid);
      sv.set(t.r.sid, e && !e.deleted ? { id: e.id, site: e.siteName || e.site, date: e.date, cloud: e } : idx ? 'gone' : null);
    }
    const gone = t => t.r.sid && sv.get(t.r.sid) === 'gone';
    // לשורה הזו אין סקר: אפשר להמשיך סקר שנפתח בשורה אחרת (הראשון). לשורה יש סקר: שורות בלי סקר מסומנות מראש
    const open = !r.sid && tw.map(t => t.r.sid && sv.get(t.r.sid) && sv.get(t.r.sid) !== 'gone' ? { t, s: sv.get(t.r.sid) } : null).find(Boolean) || null;
    // (1.207) שורה עם סקר אחר: אפשר לסמן אותה ידנית, והיא עוברת לסקר הזה (הסקר האחר לא נמחק)
    const free = t => !t.r.sid || gone(t) || (open && t.r.sid === open.s.id);
    const pick = tw.filter(free);
    // כל השורות עם סקר אחר: לא שואלים בכל פתיחה (אפשר לשייך מ"📁 שיוך")
    if (!pick.length) return null;
    const lname = L => `"${L.name || 'רשימה'}"` + (clean(L.project) && clean(L.project) !== clean(l.project) ? ` · פרויקט ${clean(L.project)}` : '');
    const code = codeKeys(l, r).join(', ');
    const choice = await new Promise(resolve => {
      const boxes = new Map();
      const rows = tw.map(t => {
        const other = !!t.r.sid && !free(t), os = other && sv.get(t.r.sid);
        const cb = h('input', { type: 'checkbox', style: 'width:22px;height:22px;flex:none' });
        cb.checked = free(t);
        boxes.set(t, cb);
        const note = open && t.r.sid === open.s.id ? `כבר נפתח כאן סקר (${open.s.site || 'סקר'} מ-${ui.fmtDate(open.s.date)})${open.s.cloud ? ', בענן' : ''}, ימשיכו אותו`
          : gone(t) ? 'הסקר שהיה בשורה הזו כבר לא קיים, אפשר לשייך'
          : other ? (os ? `בשורה הזו סקר אחר (${os.site || 'סקר'} מ-${ui.fmtDate(os.date)}). סימון יעביר אותה לסקר הזה (הסקר האחר לא נמחק)` : 'בשורה הזו סקר אחר. סימון יעביר אותה לסקר הזה (הסקר האחר לא נמחק)') : '';
        return h('label', { class: 'card row', style: 'gap:10px;align-items:center;padding:10px;cursor:pointer' }, cb,
          h('div', { style: 'flex:1;min-width:0' }, h('b', {}, 'רשימה ' + lname(t.L)), h('div', { class: 'small' }, labelOf(t.L, t.r)),
            note ? h('div', { class: 'muted small' }, note) : null));
      });
      const done = v => { ov.remove(); unBack(v === 'cancel'); resolve(v); };
      const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) done('cancel'); } },
        h('div', { class: 'card stack', style: 'max-width:560px;width:94%;max-height:90vh;overflow:auto' },
          xBtn(h, () => done('cancel')),
          h('h2', { style: 'margin:0;font-size:21px' }, `סמל מוסד ${code} נמצא גם ${new Set(tw.map(t => t.L.id)).size > 1 ? 'ב-' + new Set(tw.map(t => t.L.id)).size + ' רשימות נוספות' : 'ברשימה נוספת'}`),
          h('div', { class: 'muted small' }, (r.sid ? 'לסקר הזה' : 'סקר אחד') + ' לכל השורות שתסמן: הקבצים נשמרים בתיקיית הפרויקט של הרשימה הזו' + (clean(l.project) ? ` (${clean(l.project)})` : '') + ', ועותק בתיקיית הפרויקט של כל רשימה מסומנת.'),
          ...rows,
          h('button', { class: 'btn primary big block', onclick: () => done([...boxes].filter(([, cb]) => cb.checked).map(([t]) => t)) }, 'שמור גם ברשימות המסומנות'),
          h('button', { class: 'btn block', onclick: () => done([]) }, r.sid ? 'לא עכשיו (לא ישאל שוב על השורות האלה)' : 'לא, סקר נפרד לרשימה הזו')));
      document.body.append(ov);
      const unBack = backClose(ov, () => { ov.remove(); resolve('cancel'); });
    });
    // ✕ / אחורה: לא פותחים כלום ולא שומרים תשובה (ישאל שוב בפעם הבאה)
    if (choice === 'cancel') return false;
    const chosen = new Set(choice.map(twKey));
    r.twinsAsked = true; r.u = Date.now();
    r.twinsNo = [...no, ...pick.filter(t => !chosen.has(twKey(t))).map(twKey)];
    if (!choice.length) { if (!(r.twins || []).length) delete r.twins; await save(l); return null; }
    const join = open && choice.some(t => t.r.sid === open.s.id) ? open : null;
    // שורה שסומנה ויש בה סקר אחר (או סקר שנמחק): תעבור לסקר של השורה הזו
    r.twins = [...(r.twins || []), ...choice.map(t => Object.assign({ list: t.L.id, row: t.r.id }, t.r.sid && !(join && t.r.sid === join.s.id) ? { move: 1 } : {}))];
    if (join) r.sid = join.s.id;
    await save(l);
    const sid = r.sid;
    if (join && join.s.cloud) return join.s;
    if (sid) {
      await linkTwins(r, sid, l);
      const s = await DB.getSurvey(sid);
      if (s && root.Sync && Sync.relocate) Sync.relocate(s).then(n => { if (n) ui.toast(`${n} קבצים הועתקו/הועברו לתיקיות הרשימות`, 3000); }).catch(() => {});
      ui.toast('הסקר ישמר גם ב: ' + [...new Set(choice.map(t => t.L.name || 'רשימה'))].join(', '), 3500);
      return join ? join.s : null;
    }
    return null;
  }
  // שם המוסד בשורה, לחלון השאלה
  function labelOf(L, x) { const v = valuesOf(L, x); return [v.siteName, v.street].filter(Boolean).join(', ') || 'שורה'; }

  // ---------- שכונה (1.155, ori) ----------
  // ברשימה הכללית יש עמודת שכונה. ברשימה בלי שכונה (למשל האורנים) נוספת עמודה "שכונה" שמתמלאת מהרשימות האחרות
  // לפי סמל מוסד, ואם אין סמל תואם לפי אותה כתובת. מה שנכתב ביד בתא לא נדרס
  const addrKey = (L, r) => { const v = valuesOf(L, r), st = norm(v.street).split(' ').filter(Boolean).sort().join(' '); return st && /\d/.test(st) ? st + '|' + norm(v.city) : ''; };
  // (1.156.1, ori: "השיוך חייב להיות אמיתי ונכון") רק מעמודות שכונה מקוריות (לא מעמודה שהאפליקציה מילאה, כדי לא לנחש על ניחוש).
  // אותו סמל / אותה כתובת עם שתי שכונות שונות = לא ברור = בלי שיוך. סמל שנמצא ברשימה אבל בלי שכונה = בלי שיוך (לא עוברים לכתובת)
  async function hoodIndex(l) {
    const code = new Map(), addr = new Map();
    const add = (m, k, h) => { if (!m.has(k)) m.set(k, new Set()); if (h) m.get(k).add(h); };
    for (const L of await live()) {
      if ((l && L.id === l.id) || L.type === 'construction') continue;
      const mapped = colsOf((L.map || {}).hood);
      if (mapped.length && L.hoodAuto && mapped[0] === L.hoodAuto) continue;
      const hc = mapped.length ? null : (L.cols || []).find(c => /שכונ/.test(c.name));
      if (!hc && !mapped.length) continue;
      for (const r of L.rows) {
        if (r.deleted) continue;
        const h = clean(hc ? r.cells[hc.id] : valuesOf(L, r).hood);
        for (const c of codeKeys(L, r)) add(code, c, h);
        const a = addrKey(L, r); if (a) add(addr, a, h);
      }
    }
    return { code, addr, size: code.size + addr.size };
  }
  // מחזיר { h, by } או { h: '', why }
  function hoodMatch(codes, ak, ix) {
    for (const c of codes) if (ix.code.has(c)) {
      const set = ix.code.get(c);
      if (set.size === 1) return { h: [...set][0], by: 'סמל ' + c };
      return { h: '', why: set.size ? `לסמל ${c} יש ${set.size} שכונות שונות` : `לסמל ${c} אין שכונה ברשימה` };
    }
    if (ak && ix.addr.has(ak)) {
      const set = ix.addr.get(ak);
      if (set.size === 1) return { h: [...set][0], by: 'אותה כתובת' };
      return { h: '', why: set.size ? `לכתובת הזו יש ${set.size} שכונות שונות` : 'לכתובת הזו אין שכונה ברשימה' };
    }
    return { h: '', why: 'הסמל והכתובת לא נמצאו ברשימה עם שכונות' };
  }
  const hoodLookup = (l, r, ix) => hoodMatch(codeKeys(l, r), addrKey(l, r), ix).h;
  // (1.155.1, ori) תיקייה לפי שכונה דולקת לכל רשימה בנפרד (l.hoodOn). בלי בחירה: דולקת ברשימות של ירושלים
  // (1.184) כישור של הרשימה (js/skills.js): כשיש, הוא קובע במקום הניחוש לפי השם. סימון ברשימה עצמה גובר על שניהם
  const skillRule = (l, k) => root.Skills ? Skills.rule(l, k) : undefined;
  // כלל שפועל גם ברשימה שלא נבחר לה כישור (כמו "כללי ירושלים לייבוא לאפליקציה" אצל ori): לפי הכישור שמתאים לשם שלה
  const skillOn = (l, k) => { const v = skillRule(l, k); if (v !== undefined) return !!v; const sk = l.skill || !root.Skills ? null : Skills.suggest(l); return !!sk && !!skillRule({ skill: sk.id }, k); };
  // ---------- ריכוז אורנים בכל הרשימה (1.270, ori) ----------
  // כל סקר שנפתח מהרשימה נפתח עם ריכוז אורנים, כמו ברשימת האורנים. הסימון ברשימה עצמה (l.pinesAll, מ"אורנים ומפות" או מהרשימה) גובר על הכישור
  // (כלל pinesAll, דולק בכישור "ירושלים כללי")
  const pinesAllOn = L => !!L && L.type !== 'construction' && (L.pinesAll != null ? !!L.pinesAll : !!skillRule(L, 'pinesAll'));
  // סקרים שכבר נפתחו מהרשימה (בטאבלט) ועוד בלי ריכוז אורנים, או עם אורנים "בהמתנה" (pinesHold). סקר שהסתיים לא משתנה: הדוח שלו כבר יצא
  async function pinesAllMissing(L) {
    const sids = new Set(L.rows.filter(r => !r.deleted && r.sid).map(r => r.sid));
    return (await DB.allSurveys()).filter(s => !s.deleted && !s.finished && s.type !== 'construction' &&
      (sids.has(s.id) || (s.listRef && s.listRef.list === L.id)) && (!Core.pinesOn(s) || s.pinesHold));
  }
  async function pinesAllApply(L) {
    const ss = await pinesAllMissing(L);
    for (const s of ss) { s.pinesMode = true; delete s.pinesHold; await DB.putSurvey(s); }
    return ss.length;
  }
  // תיבת הסימון + כפתור לסקרים שכבר פתוחים. redraw: אחרי שינוי
  function pinesAllBox(L, redraw) {
    if (!L || L.type === 'construction') return null;
    const extra = h('div', { class: 'row small', style: 'gap:8px;align-items:center;flex-wrap:wrap' });
    const fill = async () => {
      extra.replaceChildren();
      if (!pinesAllOn(L)) return;
      const n = (await pinesAllMissing(L)).length;
      if (!n) return;
      extra.append(h('span', {}, `${n} ${n > 1 ? 'סקרים שכבר נפתחו' : 'סקר שכבר נפתח'} מהרשימה עוד בלי ריכוז אורנים.`),
        h('button', { class: 'btn', onclick: async () => { const k = await pinesAllApply(L); U().toast(`✓ ריכוז אורנים הופעל ב-${k} סקרים`, 3000); redraw && redraw(); } }, '🌲 הפעל גם בהם'));
    };
    fill().catch(() => {});
    const from = L.pinesAll != null ? 'סימון ברשימה' : skillRule(L, 'pinesAll') ? 'מהכישור של הרשימה' : '';
    return h('div', { class: 'stack', style: 'gap:6px' },
      h('label', { class: 'row small', style: 'gap:8px;align-items:center' },
        h('input', { type: 'checkbox', checked: pinesAllOn(L), onchange: async e => {
          L.pinesAll = e.target.checked; await save(L);
          const k = L.pinesAll ? await pinesAllApply(L) : 0;
          U().toast(L.pinesAll ? 'מעכשיו כל סקר שנפתח מהרשימה נפתח עם ריכוז אורנים' + (k ? ` (הופעל גם ב-${k} סקרים שכבר פתוחים)` : '') : 'סקרים חדשים מהרשימה ייפתחו בלי ריכוז אורנים (חוץ משורה שכתוב בה אורנים). בסקרים שכבר פתוחים הוא נשאר', 4500);
          redraw && redraw();
        } }),
        h('span', {}, '🌲 ריכוז אורנים בכל הסקרים של הרשימה', from && pinesAllOn(L) ? h('span', { class: 'muted' }, ` (${from})`) : null)),
      extra);
  }
  const hoodOn = l => !!l && l.type !== 'construction' && (l.hoodOn != null ? !!l.hoodOn : skillRule(l, 'hood') !== undefined ? !!skillRule(l, 'hood') : /ירושל/.test(clean(l.project) + ' ' + clean(l.name)));
  async function ensureHood(l) {
    if (!hoodOn(l)) return false;
    l.map = l.map || {};
    let changed = false;
    if (!colsOf(l.map.hood).length) {
      const c = l.cols.find(c => /שכונ/.test(c.name) && !Object.values(l.map).some(m => colsOf(m).includes(c.id)));
      if (c) { l.map.hood = { col: c.id, pre: '', prev: false }; changed = true; }
    }
    if (!colsOf(l.map.hood).length && !l.hoodOff) {
      const ix = await hoodIndex(l);
      if (ix.size) {
        const id = 'hood' + uid(); let found = 0;
        for (const r of l.rows) { if (r.deleted) continue; const h = hoodLookup(l, r, ix); r.cells[id] = h; if (h) { r.hoodA = h; found++; r.u = Date.now(); } }
        if (found) { l.cols.push({ id, name: 'שכונה' }); l.map.hood = { col: id, pre: '', prev: false }; l.hoodAuto = id; changed = true; }
        else for (const r of l.rows) delete r.cells[id];
      }
    } else if (l.hoodAuto && l.map.hood && l.map.hood.col === l.hoodAuto && l.cols.some(c => c.id === l.hoodAuto)) {
      // עמודה שהאפליקציה הוסיפה: מתעדכנת לפי הרשימה עם השכונות (גם אם שם השתנה, או שהשיוך כבר לא ודאי).
      // תא שכתבת ביד (שונה ממה שהאפליקציה מילאה, r.hoodA) לא נדרס
      const ix = await hoodIndex(l);
      for (const r of l.rows) {
        if (r.deleted) continue;
        const cur = clean(r.cells[l.hoodAuto]);
        // שורות שמולאו בגרסה 1.155 (בלי hoodA) נבדקות מחדש; תא שנכתב ביד אחרי המילוי נשאר
        if (cur && r.hoodA != null && cur !== clean(r.hoodA)) continue;
        const h = hoodLookup(l, r, ix);
        if (h !== cur || (h && r.hoodA !== h)) { r.cells[l.hoodAuto] = h; if (h) r.hoodA = h; else delete r.hoodA; r.u = Date.now(); changed = true; }
      }
    }
    if (changed) await save(l);
    return changed;
  }
  // שכונה של שורה: מהעמודה, ואם ריקה מהרשימות האחרות
  async function hoodOfRow(l, r) { return clean(valuesOf(l, r).hood) || hoodLookup(l, r, await hoodIndex(l)); }
  const allHoods = async () => [...new Set((await live()).flatMap(L => L.rows.filter(r => !r.deleted).map(r => clean(valuesOf(L, r).hood)).filter(Boolean)))].sort((a, b) => a.localeCompare(b, 'he'));
  // סקרים קיימים (גם שנעשו לפני 1.155): מקבלים את השכונה מהשורה, והקבצים בדרייב עוברים לתיקיית השכונה
  async function hoodToSurveys(l, local) {
    if (!hoodOn(l)) return;
    for (const r of l.rows) {
      if (r.deleted || !r.sid) continue;
      const s = local.get(r.sid);
      if (!s || s.deleted || s.hoodManual) continue;
      const own = !s.listRef || s.listRef.list === l.id;
      if (clean(s.hood) && !own) continue;
      const h = await hoodOfRow(l, r);
      if (clean(s.hood) === h) continue;
      // (1.156.1) אין שיוך ודאי: סקר שקיבל שכונה אוטומטית חוזר ל"ללא שיוך" (הקבצים חוזרים לתיקיית הפרויקט)
      if (!h && !own) continue;
      if (h) s.hood = h; else delete s.hood;
      // (1.271.1, ori) בלי לסמן "עודכן היום": שינוי אוטומטי, וסקר שהסתיים לא חוזר לדף הבית
      await DB.putSurvey(s, false);
      Sync.relocate(s).then(n => { if (n) U().toast(`${n} קבצים של ${s.siteName || 'הסקר'} הועברו לתיקייה ${h || clean(s.project) + ' (ללא שיוך לשכונה)'}`, 3000); }).catch(() => {});
    }
  }

  // (1.155.1) בכל הפעלה (ואחרי סנכרון הרשימות): שכונה לסקרים שכבר נעשו מרשימות שהשכונה דולקת בהן, והעברת הקבצים
  async function autoHoods() {
    if (!root.DB || !root.Sync) return;
    const local = new Map((await DB.allSurveys()).map(s => [s.id, s]));
    for (const L of await live()) if (hoodOn(L)) { await ensureHood(L).catch(() => {}); await hoodToSurveys(L, local).catch(() => {}); }
    await kabatToSurveys(local).catch(e => console.warn('kabat', e));
  }
  setTimeout(() => { sync(false).catch(() => {}).then(async () => { try { const local = new Map((await DB.allSurveys()).map(s => [s.id, s])); await cloudIdx(true); if (await healLost(await live(), local)) await cloudIdx(true); await relinkRefs(await live(), local); } catch (e) { console.warn('relink', e); } }).then(() => splitAll().catch(e => console.warn('split', e))).then(() => mirrorGeoAll().catch(e => console.warn('mirror', e))).then(() => mirrorPrevAll().catch(e => console.warn('mirror prev', e))).then(autoHoods).catch(() => {}).then(srcAll); }, 6000);

  // ---------- תיקייה לפי מפקח עבודה (1.163, ori) ----------
  // ירושלים כללי: סקרי עצים / ירושלים / <מפקח עבודה ראשון> / <שכונה>. שורה בלי מפקח עבודה ודאי: "ללא שיוך" / <שכונה>.
  // רק ברשימה שיש בה עמודת מפקח עבודה (l.map.kabat), ואפשר לכבות (l.kabatOn). לא ברשימות האורנים / החדשים
  const NO_KABAT = 'ללא שיוך', KABAT_RE = SUP_RE;
  const codesIn = v => Core.codesOf(v).map(c => c.replace(/\D+/g, '')).filter(c => c.length >= 3);
  // "און אסרף / דניאל יודורובסקי" -> "און אסרף"; "שלומי כהן {גיבוי}" -> "שלומי כהן"; "-" / "אין" -> ''
  const kabatFirst = v => { const t = clean(String(v || '').split(/[/\\|;,]/)[0].replace(/\{[^}]*\}?|\([^)]*\)?|\[[^\]]*\]?/g, ' ')).replace(/^[-–—.\s]+|[-–—.\s]+$/g, '');
    return /^(אין|ללא|לא ידוע|ללא שיוך|לא משויך|\?)$/.test(t) ? '' : t; };
  // אותו שם בכתיב אחר (אסנת / אוסנת, רווח כפול): תיקייה אחת
  const kabatKey = v => norm(v).replace(/[וי\s]/g, '');
  const kabatOn = l => !!l && l.type !== 'construction' && colsOf((l.map || {}).kabat).length > 0 &&
    (l.kabatOn != null ? !!l.kabatOn : skillRule(l, 'kabat') !== undefined ? !!skillRule(l, 'kabat') : !/אורנ|חדש/.test(clean(l.project) + ' ' + clean(l.name)));
  // הכתיב של כל מפקח עבודה ברשימה: הנפוץ ביותר
  function kabatSpell(l) {
    const cnt = new Map();
    for (const r of l.rows) { if (r.deleted) continue; const n = kabatFirst(valuesOf(l, r).kabat); if (!n) continue; const k = kabatKey(n); if (!cnt.has(k)) cnt.set(k, new Map()); cnt.get(k).set(n, (cnt.get(k).get(n) || 0) + 1); }
    return new Map([...cnt].map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1])[0][0]]));
  }
  function kabatOfRow(l, r, sp) {
    const n = kabatFirst(valuesOf(l, r).kabat);
    return n ? (sp || kabatSpell(l)).get(kabatKey(n)) || n : '';
  }
  // (1.294) שמות הקב"טים מהעמודות שירדו מהרשימות (l.supCol.old), כפי שנכתבו ב-s.kabat לפני 1.280: בשביל Sync.pdfCurrent
  let oldKb = null;
  async function oldKabats() {
    if (oldKb) return oldKb;
    const out = new Set();
    for (const l of await all()) for (const c of (l.supCol && l.supCol.old) || []) for (const r of l.rows || []) {
      const n = kabatFirst(clean((r.cells || {})[c.id])); if (n) out.add(n);
    }
    if (out.size) oldKb = [...out];
    return [...out];
  }
  // ---------- צבע סמנים לפי מפקח עבודה (1.174, ori) ----------
  // מפקח העבודה של שורה: מהעמודה שלה, ואם אין בה עמודה (רשימת האורנים / החדשים) לפי סמל המוסד מרשימה שיש בה עמודת מפקח עבודה.
  // הצבע של כל מפקח עבודה נשמר בכל רשימה שיש בה מפקח עבודה (L.kabatColors {מפתח: צבע}), אז הוא אותו צבע בכל מפה, ראשית או משנית, ובכל מכשיר.
  // ההפעלה לכל רשימה (L.kabatPins) נשמרת ברשימה עצמה: אותו דבר כשהיא ראשית וכשהיא משנית. (מוכן לעבור לכלל בכישור של ירושלים)
  const KABAT_COLORS = ['#e53935', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#00897b', '#f4511e', '#3949ab', '#c0ca33', '#6d4c41', '#d81b60', '#00acc1', '#5e35b1', '#7cb342'];
  const hasKabatCol = L => !!L && !L.deleted && colsOf((L.map || {}).kabat).length > 0;
  function kabatIndex(lists) {
    const byCode = new Map(), colors = new Map(), names = new Map(), sp = new Map();
    for (const L of lists) {
      if (!hasKabatCol(L)) continue;
      const spl = kabatSpell(L); sp.set(L.id, spl);
      for (const [k, c] of Object.entries(L.kabatColors || {})) if (/^#[0-9a-f]{6}$/i.test(c) && !colors.has(k)) colors.set(k, c);
      for (const r of L.rows) {
        if (r.deleted) continue;
        const n = kabatOfRow(L, r, spl); if (!n) continue;
        const k = kabatKey(n); if (!names.has(k)) names.set(k, n);
        for (const c of codeKeys(L, r)) if (!byCode.has(c)) byCode.set(c, k);
      }
    }
    // מפקח עבודה בלי צבע שמור: הצבע הפנוי הבא (לפי א-ב, כדי שבכל מכשיר ייצא אותו דבר)
    const used = new Set([...colors.values()].map(c => c.toLowerCase()));
    for (const k of [...names.keys()].sort((a, b) => names.get(a).localeCompare(names.get(b), 'he'))) {
      if (colors.has(k)) continue;
      const c = KABAT_COLORS.find(x => !used.has(x)) || KABAT_COLORS[colors.size % KABAT_COLORS.length];
      colors.set(k, c); used.add(c);
    }
    return { byCode, colors, names, sp };
  }
  function rowKabatKey(L, r, ix) {
    if (hasKabatCol(L)) { let spl = ix.sp.get(L.id); if (!spl) { spl = kabatSpell(L); ix.sp.set(L.id, spl); } const n = kabatOfRow(L, r, spl); return n ? kabatKey(n) : ''; }
    for (const c of codeKeys(L, r)) { const k = ix.byCode.get(c); if (k) return k; }
    return '';
  }
  // ---------- מפקח עבודה כ"רשימת משנה" במפת המסלול (1.269, ori) ----------
  // ירושלים כללי (כלל kabatSubs בכישור): ב"🔢 מספרי סדר על" במפה בוחרים מפקח עבודה כמו רשימה משנית (wl-route.js). רק שם (ori, 1.270.2)
  // (1.270.1) רשימה בלי כישור (כמו "כללי ירושלים לייבוא לאפליקציה" אצל ori): כמו התיקייה לפי מפקח עבודה (kabatOn: ברירת מחדל דולק, לא באורנים/חדשים)
  const kabatRule = (l, k) => { const v = skillRule(l, k); return v !== undefined ? !!v : kabatOn(l); };
  const kabatSubsOn = l => !!l && l.type !== 'construction' && hasKabatCol(l) && kabatRule(l, 'kabatSubs');
  const kabatCapable = (L, ix) =>hasKabatCol(L) || L.rows.some(r => !r.deleted && codeKeys(L, r).some(c => ix.byCode.has(c)));
  // צבע למפקח עבודה: נשמר בכל הרשימות שיש בהן מפקח עבודה
  async function setKabatColor(k, c, lists, ix) {
    ix.colors.set(k, c);
    for (const L of lists) if (hasKabatCol(L)) { setF(L, 'kabatColors', Object.assign({}, L.kabatColors || {}, { [k]: c })); await save(L); }
  }
  // סקרים שנפתחו מהרשימה (גם כרשימה נוספת של סקר משותף): מפקח העבודה לסקר והעברת הקבצים. רשימה שכובתה / שורה שהוסרה: הסקר חוזר לתיקיית הפרויקט / שכונה
  let kabatRun = Promise.resolve();
  const relocTried = new Set();
  // (1.292, ori) כלל okMark בכישור "ירושלים כללי": "תקין" בשם הקובץ של מוסד שכולו תקין (reportBase ב-app-export.js), וגיליון מצב המוסדות
  // בדוח מנהלים (wl-pdf.js). הסימון s.odOkName נקבע בכל מכשיר לבד מהרשימות, ולא נחשב שינוי בסקר
  const okMarkOn = l => l.type !== 'construction' && skillOn(l, 'okMark');
  async function okNameToSurveys(local, lists) {
    const ids = new Set(lists.filter(okMarkOn).flatMap(L => L.rows.filter(r => !r.deleted && r.sid).map(r => r.sid)));
    for (const s of local.values()) {
      if (!s || s.deleted || Construction.isConstruction(s) || !!s.odOkName === ids.has(s.id)) continue;
      if (ids.has(s.id)) s.odOkName = true; else delete s.odOkName;
      await DB.putSurvey(s, false);
    }
  }
  async function kabatToSurveys(local) {
    const lists = await live(), want = new Map();
    await okNameToSurveys(local, lists).catch(e => console.warn('okName', e));
    for (const L of lists) {
      if (!kabatOn(L)) continue;
      const sp = kabatSpell(L);
      for (const r of L.rows) if (!r.deleted && r.sid && !want.has(r.sid)) want.set(r.sid, { proj: clean(L.project), kabat: kabatOfRow(L, r, sp) });
    }
    const projs = new Set(lists.map(L => clean(L.project)));
    const changed = [];
    for (const s of local.values()) {
      if (!s || s.deleted || Construction.isConstruction(s)) continue;
      const w = want.get(s.id);
      if (w) {
        // רק אם הסקר באמת שייך לפרויקט של הרשימה (ראשי או נוסף)
        if (![s.project, ...(s.extraProjects || [])].some(p => clean(p) === w.proj)) continue;
        if (s.kabatProj === w.proj && clean(s.kabat) === w.kabat) {
          // (1.280) השיוך כבר נכון אבל הקבצים עוד לא עברו (האפליקציה נסגרה באמצע / העברה שנכשלה): ניסיון אחד נוסף בכל הפעלה
          if (Sync.placePending(s) && !relocTried.has(s.id)) { relocTried.add(s.id); changed.push(s); }
          continue;
        }
        relocTried.add(s.id);
        s.kabatProj = w.proj; s.kabat = w.kabat;
      } else if (s.kabatProj != null && projs.has(s.kabatProj)) { delete s.kabatProj; delete s.kabat; }
      else continue;
      await DB.putSurvey(s, false); // (1.271.1) שינוי אוטומטי: לא "עודכן היום" (סקר שהסתיים לא חוזר לדף הבית)
      changed.push(s);
    }
    if (!changed.length) return 0;
    // אחד אחרי השני (כדי שתיקיות חדשות ייווצרו פעם אחת)
    kabatRun = kabatRun.then(async () => {
      let n = 0;
      for (const s of changed) n += await Sync.relocate(s).catch(e => { console.warn('kabat relocate', e); return 0; }) || 0;
      if (n) U().toast(`${n} קבצים הועברו לתיקיות לפי מפקח עבודה ושכונה`, 3500);
    });
    return changed.length;
  }
  // הערך לכל שורה ברשימה מגיליון בקובץ: { ok, none: [תיאור], set: Map(שורה -> ערך) }
  function colPlan(l, sh, vi) {
    const ci = sh.code.i;
    const isK = KABAT_RE.test(sh.head[vi] || '');
    const si = sh.head.findIndex(n => /כתובת|רחוב/.test(n)), ni = sh.head.findIndex(n => /מס['׳]?\s*ה?בית|^מספר\s*בית/.test(n));
    const nmi = sh.head.findIndex(n => /^\s*שם\s*ה?(מוסד|גן|בית\s*ספר)/.test(n));
    const akey = (st, city) => { const t = norm(st).split(' ').filter(Boolean).sort().join(' '); return t && /\d/.test(t) ? t + '|' + norm(city || 'ירושלים') : ''; };
    const fAddr = r => si < 0 ? '' : akey(clean(r[si]) + (ni >= 0 && !/\d/.test(r[si]) ? ' ' + clean(r[ni]) : ''), '');
    const byCode = new Map();
    for (const r of sh.rows) for (const c of codesIn(r[ci])) { if (!byCode.has(c)) byCode.set(c, []); byCode.get(c).push(r); }
    const cmp = v => isK ? kabatKey(kabatFirst(v)) : norm(v);
    // מחזיר ערך אחד, או '' כשאין / לא חד-משמעי
    const pick = rs => { const vals = rs.map(r => clean(r[vi])).filter(v => cmp(v)); const keys = new Set(vals.map(cmp)); if (keys.size !== 1) return { v: '', why: keys.size ? 'ערכים שונים' : 'ריק בקובץ' }; const same = new Set(vals); return { v: same.size === 1 ? vals[0] : isK ? kabatFirst(vals[0]) : vals[0] }; };
    const res = { ok: 0, none: [], set: new Map() };
    for (const r of l.rows) {
      if (r.deleted) continue;
      const v = valuesOf(l, r), myA = akey(v.street, '');
      let rs = codeKeys(l, r).flatMap(c => byCode.get(c) || []), m = rs.length ? pick(rs) : null;
      // אותו סמל לכמה מוסדות עם ערכים שונים / בלי סמל תואם: לפי הכתובת (רחוב ומספר)
      if ((!m || !m.v) && myA) { const ra = (rs.length ? rs : sh.rows).filter(x => fAddr(x) === myA); if (ra.length) { const m2 = pick(ra); if (m2.v || !m) m = m2; } }
      // (1.280) אותו סמל / אותה כתובת עם ערכים שונים (שני גנים באותו בניין): לפי השם המדויק של המוסד
      if ((!m || !m.v) && nmi >= 0 && clean(v.siteName)) {
        const c = rs.length ? rs : myA ? sh.rows.filter(x => fAddr(x) === myA) : [], me = ' ' + norm(v.siteName);
        const rn = c.filter(x => norm(x[nmi]) && me.endsWith(' ' + norm(x[nmi])));
        if (rn.length) { const m3 = pick(rn); if (m3.v) m = m3; }
      }
      if (m && m.v) { res.set.set(r.id, m.v); res.ok++; }
      else res.none.push([v.code ? 'סמל ' + v.code : 'בלי סמל', v.siteName, v.street].filter(Boolean).join(' · ') + ' (' + (m ? m.why : 'לא נמצא בקובץ') + ')');
    }
    return res;
  }

  // עמודה מקובץ אחר (1.163): למשל עמודת מפקחי העבודה מהאקסל המקורי, לפי סמל המוסד (ואם הסמל לא חד-משמעי לפי הכתובת)
  async function addColumnFromFile(l, file, after) {
    const ui = U(), { h } = ui;
    const sheets = (await readFile(file)).map(sh => {
      const hr = guessHeader(sh.rows), head = (sh.rows[hr] || []).map(cellText);
      return { name: sh.name, hr, head, rows: sh.rows.slice(hr + 1).map(r => (r || []).map(cellText)).filter(r => r.some(Boolean)) };
    }).filter(sh => sh.head.filter(Boolean).length >= 2 && sh.rows.length);
    if (!sheets.length) { ui.toast('לא נמצאה טבלה בקובץ', 3500); return; }
    const myCodes = new Set(l.rows.filter(r => !r.deleted).flatMap(r => codeKeys(l, r)));
    // עמודת הסמל: זו שהכי הרבה מהסמלים שלה ברשימה
    const codeColOf = sh => { let best = -1, bi = -1; sh.head.forEach((_, i) => { const n = sh.rows.filter(r => codesIn(r[i]).some(c => myCodes.has(c))).length; if (n > best) { best = n; bi = i; } }); return { i: bi, n: best }; };
    sheets.forEach(sh => { sh.code = codeColOf(sh); });
    sheets.sort((a, b) => b.code.n - a.code.n);
    const sheetSel = h('select', { class: 'in' }, sheets.map((sh, i) => h('option', { value: i }, `${sh.name} (${sh.rows.length} שורות, ${sh.code.n} סמלים תואמים)`)));
    const colSel = h('select', { class: 'in' });
    const nameIn = h('input', { class: 'in', placeholder: 'שם העמודה ברשימה' });
    const out = h('div', { class: 'small stack', style: 'gap:4px' });
    let plan = null;
    const sheet = () => sheets[+sheetSel.value];
    function fillCols() {
      const sh = sheet();
      colSel.replaceChildren(...sh.head.map((n, i) => n && i !== sh.code.i ? h('option', { value: i }, n) : null).filter(Boolean));
      const k = sh.head.findIndex((n, i) => i !== sh.code.i && KABAT_RE.test(n));
      if (k >= 0) colSel.value = k;
      calc();
    }
    function calc() {
      const sh = sheet(), vi = +colSel.value, isK = KABAT_RE.test(sh.head[vi] || '');
      nameIn.value = isK ? 'מפקח עבודה' : sh.head[vi] || '';
      const res = colPlan(l, sh, vi);
      plan = res;
      out.replaceChildren(h('b', {}, `✓ ${res.ok} שורות קיבלו ערך` + (res.none.length ? `, ${res.none.length} נשארות ריקות${isK ? ' (יישמרו ב"' + NO_KABAT + '")' : ''}:` : '')),
        ...res.none.slice(0, 40).map(t => h('div', { class: 'muted' }, '• ' + t)), ...(res.none.length > 40 ? [h('div', { class: 'muted' }, `ועוד ${res.none.length - 40}…`)] : []));
    }
    sheetSel.onchange = fillCols; colSel.onchange = calc;
    const close = () => ov.remove();
    const ok = h('button', { class: 'btn primary big', onclick: async () => {
      if (!plan) return;
      const name = clean(nameIn.value) || 'עמודה חדשה';
      const id = 'x' + uid();
      l.cols.push({ id, name });
      for (const r of l.rows) { if (r.deleted) continue; r.cells[id] = plan.set.get(r.id) || ''; r.u = Date.now(); }
      const f = l.type === 'construction' ? null : FIELDS.find(f => f.key === 'kabat' && f.re.test(name));
      l.map = l.map || {};
      if (f) { setSupCol(l, id); delete l.kabatOn; }
      await save(l);
      close();
      ui.toast(`העמודה "${name}" נוספה (${plan.ok} שורות)` + (kabatOn(l) ? '. הסקרים עוברים לתיקיות לפי מפקח עבודה' : ''), 4500);
      if (after) after();
    } }, '➕ הוסף את העמודה');
    const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) close(); } },
      h('div', { class: 'card stack', style: 'max-width:640px;width:96%;max-height:90vh;overflow:auto' },
        h('h2', { style: 'margin:0;font-size:20px' }, '➕ עמודה מקובץ: ' + file.name),
        h('div', { class: 'muted small' }, 'הערך לכל שורה נלקח מהשורה בקובץ עם אותו סמל מוסד. סמל שמופיע בקובץ עם ערכים שונים, או שורה בלי סמל: לפי אותה כתובת. מה שלא חד-משמעי נשאר ריק.'),
        h('label', { class: 'small' }, 'גיליון: ', sheetSel), h('label', { class: 'small' }, 'העמודה להוספה: ', colSel), h('label', { class: 'small' }, 'שם ברשימה: ', nameIn),
        out, h('div', { class: 'row', style: 'gap:8px' }, ok, h('button', { class: 'btn', onclick: close }, 'ביטול'))));
    document.body.append(ov);
    fillCols();
  }

  // ---------- סטטוס מוסד: "לא קיים" / "לבדיקה" (1.155, ori) ----------
  // r.flag = 'gone' (יורד מהמפה ומהמסלול) או 'check' (נשאר במפה בצהוב, דורש התייחסות), r.flagNote = מה לבדוק.
  // חל גם על אותו מוסד ברשימות האחרות (אותו סמל מוסד או אותו סקר)
  const FLAGS = { gone: 'לא קיים', check: 'לבדיקה' };
  const flagOf = r => r && FLAGS[r.flag] ? r.flag : null;
  async function sameInst(l, r) {
    const out = [{ L: l, r }], keys = new Set(codeKeys(l, r));
    for (const L of await live()) for (const x of L.rows) {
      if (x.deleted || x === r) continue;
      // (1.195, ori) באותה רשימה שתי שורות עם אותו סמל הן שני מוסדות (למשל תיכון וחטיבה באותו מבנה): סימון רק לשורה עצמה
      if ((r.sid && x.sid === r.sid) || (L.id !== l.id && codeSame(L, x, l, r, keys))) out.push({ L, r: x });
    }
    return out;
  }
  // ---------- אותו מוסד בכמה רשימות: תיקון עובר לכולן (1.170, ori) ----------
  // מיקום שתיקנת במפה (גרירה / סימון / חיפוש / "המיקום נכון") ותיקון בתא של שדה משויך (כתובת, שם, עיר, מנהל, שכונה…)
  // עוברים לשורות של אותו מוסד בשאר הרשימות: אותו סמל מוסד או אותו סקר. סמל המוסד עצמו לא מועתק (הוא מה שמזהה את המוסד)
  async function peersOf(l, r) {
    const keys = new Set(codeKeys(l, r)), out = [];
    if (!keys.size && !r.sid) return out;
    for (const L of await live()) {
      if (L.id === l.id) continue;
      for (const x of L.rows) if (!x.deleted && ((r.sid && x.sid === r.sid) || codeSame(L, x, l, r, keys))) out.push({ L, r: x });
    }
    return out;
  }
  const oneCol = (L, key) => { const cs = colsOf((L.map || {})[key]); return cs.length === 1 ? cs[0] : null; };

  // ---------- כמה סמלי מוסד בתא אחד (1.195, ori): שורה לכל סמל ----------
  // "629477 406512" / "629477, 406512" / "629477 ו-406512": כל סמל בשורה משלו, עם אותו שם, כתובת ושאר התאים.
  // השורה המקורית נשארת עם הסמל הראשון (אותו id: הסקר, הסדר במסלול, המיקום והסימון נשארים), והחדשות מקבלות עותק של כל אלה.
  // id קבוע לשורה החדשה (id המקורי + ~1, ~2…) כדי שפיצול בשני מכשירים לפני הסנכרון לא יוצר כפילויות
  function splitCodes(v) {
    const t = clean(v);
    if (!t || !/^[\d\s,;/\\|+&.\-–ו]+$/.test(t)) return null;
    const parts = t.match(/\d+/g) || [];
    if (parts.length < 2 || parts.some(x => x.length < 3)) return null;
    const out = parts.filter((x, i) => parts.indexOf(x) === i);
    return out.length > 1 ? out : null;
  }
  // מחזיר את השורות המקוריות שפוצלו ({ r, codes, added })
  function splitMulti(l) {
    if (!l || l.deleted || l.type === 'construction') return [];
    const col = oneCol(l, 'code');
    if (!col) return [];
    const out = [], now = Date.now(), ids = new Set(l.rows.map(r => r.id));
    for (let i = 0; i < l.rows.length; i++) {
      const r = l.rows[i];
      if (r.deleted) continue;
      const codes = splitCodes(r.cells[col]);
      if (!codes) continue;
      const base = JSON.parse(JSON.stringify(r)), added = [];
      r.cells[col] = codes[0];
      r.split = { codes, at: now }; r.u = now;
      let k = 1;
      // שורה שכבר פוצלה ממנה (למשל מכשיר אחר החזיר את התא המקורי): לא נוצרת שוב
      const have = new Set(l.rows.filter(x => !x.deleted && x.split && x.split.from === r.id).map(x => clean(x.cells[col])));
      for (const c of codes.slice(1)) {
        if (have.has(c)) continue;
        while (ids.has(r.id + '~' + k)) k++;
        const n = JSON.parse(JSON.stringify(base));
        n.id = r.id + '~' + k; ids.add(n.id);
        n.cells[col] = c; n.split = { from: r.id, codes, at: now }; n.u = now;
        added.push(n);
      }
      l.rows.splice(i + 1, 0, ...added);
      i += added.length;
      if (Array.isArray(l.route)) { const p = l.route.indexOf(r.id); if (p >= 0) l.route.splice(p + 1, 0, ...added.map(n => n.id)); }
      out.push({ r, codes, added });
    }
    return out;
  }
  // (1.195, ori) "גן סגור" (בעמודת סוג המוסד וכו'): הגן עבר למקום אחר, והשורה לא רלוונטית. מסומנת "⛔ לא קיים" (רק השורה הזו,
  // לא אותו סמל בשורות אחרות), יורדת מהמפה ומהמסלול ולא מוצגת ב"הכל" (רק בצ'יפ "לא קיים"). פעם אחת לשורה (r.closedSeen),
  // כך שאם החזרת אותה לרגיל היא לא תסומן שוב. שורה שכבר נפתח לה סקר לא מסומנת
  const CLOSED_RE = /^גנ?\S*(\s+\S+){0,3}\s+סגור$/;
  const isClosedRow = r => Object.values(r.cells || {}).some(v => { const t = clean(v); return t.length <= 30 && CLOSED_RE.test(t); });
  // (1.195, ori) בתא הסמל כתוב "אותו סמל מוסד" / כנ"ל: הסמל מהשורה שמעליה (למשל יסודי השלום א-ד וה-ו, האייל 72 והאייל 2)
  const SAME_RE = /^(אותו\s*(ה?סמל|מוסד)|כנ["״']?ל|כמו\s*(למעלה|מעל))/;
  function sameCodeFill(l) {
    if (!l || l.deleted || l.type === 'construction') return 0;
    const col = oneCol(l, 'code'); if (!col) return 0;
    let n = 0, prev = null;
    for (const r of l.rows) {
      if (r.deleted) continue;
      const t = clean(r.cells[col]);
      if (SAME_RE.test(t) && prev && /\d{3,}/.test(clean(prev.cells[col]))) { r.cells[col] = clean(prev.cells[col]); r.u = Date.now(); n++; }
      prev = r;
    }
    return n;
  }
  function closedMark(l) {
    if (!l || l.deleted || l.type === 'construction') return 0;
    let n = 0;
    for (const r of l.rows) {
      if (r.deleted || r.closedSeen || r.sid || r.flag || !isClosedRow(r)) continue;
      r.closedSeen = true; r.closedAuto = true;
      r.flag = 'gone'; r.flagNote = 'גן סגור'; r.flagAt = Date.now(); r.u = Date.now();
      if (Array.isArray(l.route)) l.route = l.route.filter(id => id !== r.id);
      n++;
    }
    return n;
  }
  // (1.203) בהפעלה: לרשימות שנוצרו לפני שאקסל המקור נשמר במסמכים, בונים אקסל מהרשימה
  async function srcAll() {
    if (!root.ListDocs) return;
    for (const l of await live()) await ListDocs.backfillSource(l, save).catch(() => {});
  }
  // בהפעלה (אחרי סנכרון הרשימות): פיצול בכל הרשימות הקיימות, ונשמר רק מה שהשתנה
  async function splitAll() {
    let n = 0;
    let closed = 0;
    for (const l of await live()) { const f = sameCodeFill(l), res = splitMulti(l), c = closedMark(l); if (f) await save(l); closed += c; if (res.length || c) { n += res.length; await save(l); } }
    const msg = [n ? `✂ ${n} שורות עם כמה סמלי מוסד פוצלו לשורה לכל סמל` : '', closed ? `⛔ ${closed} שורות של "גן סגור" ירדו מהרשימה, מהמפה ומהמסלול (בצ'יפ "לא קיים")` : ''].filter(Boolean).join('. ');
    if (msg) U().toast(msg, 7000);
    if (msg && /^#\/lists/.test(location.hash) && !/\/(route|setup)$/.test(location.hash)) render(location.hash).catch(() => {});
    return n;
  }
  // (1.217, ori: מוסד 405530 בוצע ב-24.11 וחזר במפה כ"טרם") סקר שנפתח משורה זוכר אותה (s.listRef). אם לשורה אין סקר
  // (מכשיר אחר שמר אותה בלי השיוך, או רשימה שסונכרנה לפני הסקר), מחזירים את השיוך. לא כשהשורה נותקה בכוונה אחרי שהסקר נפתח
  // (1.218.2, ori: 405530 עדיין במפה) סקר שהסתיים במכשיר אחר לפני יותר מיום לא יורד למכשיר הזה, אז גם "בוצע" וגם החזרת השיוך
  // צריכים את האינדקס בענן. עותק קטן שלו נשמר במכשיר (עובד גם בלי קליטה) ומתרענן בהפעלה
  const IDX_KV = 'wlCloudIdx';
  async function cloudIdx(fresh) {
    if (fresh && navigator.onLine !== false && root.OD && await OD.connected().catch(() => false)) {
      try { const l = await Sync.cloudIndex(); await DB.setKV(IDX_KV, l.map(e => ({ id: e.id, code: e.code, list: e.list, finished: e.finished, deleted: e.deleted, created: e.created, siteName: e.siteName, date: e.date }))); } catch (_) {}
    }
    let l = [];
    try { l = (await DB.getKV(IDX_KV, [])) || []; } catch (_) {}
    return new Map(l.map(e => [e.id, e]));
  }
  // סקר מהאינדקס שהסתיים ולא נמצא במכשיר: השורה שלו לפי שם הרשימה וסמל המוסד (רק כשיש בדיוק שורה אחת כזו ברשימה)
  function idxRefs(lists, local, idx) {
    const out = [];
    for (const e of idx.values()) {
      if (e.deleted || !e.finished || !e.list || local.has(e.id)) continue;
      const codes = new Set(Core.codesOf(e.code || '').map(c => c.replace(/\D+/g, '')).filter(c => c.length >= 3));
      if (!codes.size) continue;
      for (const L of lists) {
        if (L.deleted || clean(L.name) !== clean(e.list)) continue;
        const rs = L.rows.filter(x => !x.deleted && codeKeys(L, x).some(c => codes.has(c)));
        if (rs.length === 1) out.push({ id: e.id, created: e.created || 0, finished: true, siteName: e.siteName, listRef: { list: L.id, row: rs[0].id }, cloud: true });
      }
    }
    return out;
  }
  // (1.263, ori: 113399 ו-120212 "הסתיימו" וחזרו ל"טרם נפתחו") שורה מקושרת לסקר שלא נמצא במכשיר וגם לא באינדקס בענן
  // (רשומה שנמחקה כששני מכשירים כתבו לאינדקס יחד): הסקר נמצא בדרייב לפי המזהה ומוחזר לאינדקס (Sync.findLost)
  async function healLost(lists, local) {
    if (!root.Sync || !Sync.findLost || navigator.onLine === false || !(await OD.connected().catch(() => false))) return 0;
    const idx = await cloudIdx(false), sids = new Set();
    for (const L of lists) if (!L.deleted) for (const r of L.rows) if (r.sid && !r.deleted && !local.has(r.sid) && !idx.has(r.sid)) sids.add(r.sid);
    let n = 0;
    for (const id of sids) { try { if (await Sync.findLost(id)) n++; } catch (e) { console.warn('findLost', e); } }
    return n;
  }
  async function relinkRefs(lists, local) {
    let n = 0;
    const idx = await cloudIdx(false);
    const refs = [...local.values(), ...idxRefs(lists, local, idx)];
    const known = id => local.get(id) || (idx.get(id) && !idx.get(id).deleted ? idx.get(id) : null);
    // (1.217.2, ori: 405530) סקר שהסתיים, ואחריו נפתח מאותה שורה סקר חדש וריק (כי השורה נראתה "טרם"): הסקר הריק נמחק
    // והשורה חוזרת לסקר שהסתיים. רק סקר בלי עצים עם תוכן ובלי תמונות, שלא הסתיים
    // (1.218.1, ori: הסקר החדש של 405530 קיבל את העצים והתמונות של השנה שעברה) "ריק" = לא נעשתה בו עבודה: אין עצים עם תוכן ותמונות,
    // או שכל מה שיש בו הועתק מהסקר הקודם בפתיחה (עצים שנוצרו יחד עם הסקר, תמונות fromOld בלי עריכה) ולא שונה כמה דקות אחרי הפתיחה
    const copyOnly = x => (x.trees || []).every(t => Math.abs((t.created || 0) - (x.created || 0)) < 5000 && (t.photos || []).every(p => p.fromOld && !p.ver))
      && (x.updated || x.created || 0) - (x.created || 0) < 10 * 60000;
    const empty = x => !x.finished && !x.finishPending && (!(x.trees || []).some(t => Core.hasContent(t) || (t.photos || []).length) || copyOnly(x));
    for (const s of refs) {
      const ref = s.listRef;
      if (!ref || s.deleted || !(s.finished || s.finishPending)) continue;
      const L = lists.find(x => x.id === ref.list && !x.deleted), r = L && L.rows.find(x => x.id === ref.row && !x.deleted);
      const s2 = r && r.sid && r.sid !== s.id && local.get(r.sid);
      if (!s2 || s2.deleted || (s2.created || 0) <= (s.created || 0) || !empty(s2)) continue;
      try {
        if (s2.odDataId) { s2.deleted = Date.now(); await DB.putSurvey(s2); if (root.Sync) Sync.now(); }
        else { await DB.deleteSurvey(s2.id); s2.deleted = Date.now(); }
        U().toast('סקר ריק שנפתח שוב ל"' + (s.siteName || s.site || 'מוסד') + '" נמחק, והשורה חזרה לסקר שהסתיים', 6000);
      } catch (e) { console.warn('empty dup', e); }
    }
    for (const s of refs) {
      const ref = s.listRef;
      if (!ref || s.deleted) continue;
      const L = lists.find(x => x.id === ref.list && !x.deleted), r = L && L.rows.find(x => x.id === ref.row && !x.deleted);
      const now = r && r.sid && local.get(r.sid);
      if (!r || (r.sid && !(now && now.deleted)) || (r.unlinkAt && r.unlinkAt >= (s.created || 0))) continue;
      r.sid = s.id; r.u = Date.now(); n++;
      await save(L);
    }
    // (1.217, ori: 629477) אותו דבר לשורה-תאומה ברשימה אחרת (r.twins, "אותו מוסד" שאושר): הסקר נפתח מהשורה ברשימה אחת,
    // והשורה ברשימה השנייה איבדה אותו בסנכרון
    for (const L of lists) {
      if (L.deleted) continue;
      for (const r of L.rows) {
        if (r.deleted || !r.sid || !(r.twins || []).length) continue;
        const s = known(r.sid);
        if (!s || s.deleted) continue;
        for (const tw of r.twins) {
          const L2 = lists.find(x => x.id === tw.list && !x.deleted), x = L2 && L2.rows.find(y => y.id === tw.row && !y.deleted);
          const xs = x && x.sid && local.get(x.sid);
          if (!x || (x.sid && !(xs && xs.deleted)) || (x.unlinkAt && x.unlinkAt >= (s.created || 0))) continue;
          x.sid = s.id; x.u = Date.now(); n++;
          await save(L2);
        }
      }
    }
    return n;
  }
  // סטטוס לשורה (כמו בטבלת הרשימה): סימון ידני, ואז הסקר המשויך (בטאבלט או באינדקס בענן)
  function rowStatus(r, local, idx) {
    if (r.flag === 'gone') return { k: 'gone', t: '⛔ לא קיים' };
    if (r.flag === 'check') return { k: 'check', t: '🟡 לבדיקה' };
    if (!r.sid) return { k: 'todo', t: 'טרם בוצע' };
    const a = local.get(r.sid), c = idx.get(r.sid), s = a || c;
    if (!s || s.deleted) return { k: 'todo', t: 'טרם בוצע (הסקר נמחק)' };
    if ((a && a.finished) || (c && c.finished)) return { k: 'done', t: '✓ בוצע' };
    if (a && a.finishPending) return { k: 'done', t: '✓ בוצע (ממתין להעלאה)' };
    return { k: 'open', t: 'בעבודה' };
  }
  // כל השורות שפוצלו, מקובצות לפי השורה המקורית
  function splitGroups(lists) {
    const out = [];
    for (const L of lists) {
      if (L.deleted) continue;
      const by = new Map();
      for (const r of L.rows) {
        if (r.deleted || !r.split) continue;
        const k = r.split.from || r.id;
        if (!by.has(k)) by.set(k, []);
        by.get(k)[r.split.from ? 'push' : 'unshift'](r);
      }
      for (const [k, rs] of by) out.push({ L, key: L.id + ':' + k, rows: rs, codes: (rs[0].split || {}).codes || [], at: (rs[0].split || {}).at || 0 });
    }
    return out.sort((a, b) => b.at - a.at);
  }
  const SPLIT_SEEN = 'wlSplitSeen';
  async function splitReport(only) {
    const ui = U(), { h } = ui;
    const lists = only ? [only] : await live();
    const groups = splitGroups(lists);
    const local = new Map((await DB.allSurveys()).map(s => [s.id, s]));
    let idx = new Map();
    try { if (navigator.onLine !== false && await OD.connected()) idx = new Map((await Sync.cloudIndex()).map(e => [e.id, e])); } catch (_) {}
    const close = () => ov.remove();
    const box = h('div', { class: 'stack', style: 'max-height:60vh;overflow:auto' });
    for (const g of groups) {
      const v = valuesOf(g.L, g.rows[0]), sts = g.rows.map(r => rowStatus(r, local, idx));
      const sids = new Set(g.rows.map(r => r.sid).filter(Boolean));
      const col = oneCol(g.L, 'code');
      box.append(h('div', { class: 'card stack', style: 'gap:4px' },
        h('b', {}, [v.siteName, v.street, v.city].filter(Boolean).join(', ') || 'שורה'),
        only ? null : h('div', { class: 'muted small' }, 'רשימה: ' + (g.L.name || 'רשימה')),
        h('div', { class: 'small' }, `היה בתא אחד: ${g.codes.join(', ')} → ${g.rows.length} שורות` + (g.at ? ` (פוצל ${new Date(g.at).toLocaleDateString('he-IL')})` : '')),
        ...g.rows.map((r, i) => h('div', { class: 'small', style: 'font-weight:' + (sts[i].k === 'done' ? '700;color:var(--accent)' : '400') }, `סמל ${col ? clean(r.cells[col]) : g.codes[i] || ''}: ${sts[i].t}`)),
        sids.size === 1 && g.rows.every(r => r.sid) ? h('div', { class: 'muted small' }, 'כל השורות מחוברות לאותו סקר שכבר נפתח (סקר אחד לכל הסמלים, כמו שהיה). אם צריך סקר נפרד לסמל מסוים: "📁 שיוך" בשורה שלו.') : null,
        only ? null : h('button', { class: 'btn', style: 'align-self:flex-start', onclick: () => { close(); ui.go('#/lists/' + encodeURIComponent(g.L.id)); } }, 'פתח את הרשימה')));
    }
    const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) close(); } },
      h('div', { class: 'card stack', style: 'max-width:620px;width:96%' },
        h('h2', { style: 'margin:0;font-size:20px' }, '✂ שורות עם כמה סמלי מוסד'),
        h('div', { class: 'muted small' }, groups.length ? 'שורות שהיו בהן כמה סמלי מוסד בתא אחד פוצלו לשורה לכל סמל, עם אותו שם, כתובת ושאר הפרטים. השורות החדשות קיבלו את הסקר המשויך, המיקום במפה, הסימון והמקום במסלול של השורה המקורית.' : 'אין ברשימות שורות עם כמה סמלי מוסד בתא אחד.'),
        box, h('button', { class: 'btn', onclick: close }, 'סגור')));
    document.body.append(ov);
    try { const seen = new Set((await DB.getKV(SPLIT_SEEN, [])) || []); groups.forEach(g => seen.add(g.key)); await DB.setKV(SPLIT_SEEN, [...seen]); } catch (_) {}
  }
  // מיקום ידני של r לכל השורות של אותו מוסד ברשימות האחרות. מחזיר את השורות שעודכנו ({ L, r })
  async function mirrorGeo(l, r) {
    if (!r.geo || !r.geo.manual) return [];
    const done = [], lists = new Set();
    for (const p of await peersOf(l, r)) {
      const g = p.r.geo;
      if (g && g.manual && g.lat === r.geo.lat && g.lon === r.geo.lon) continue;
      p.r.geo = Object.assign({}, r.geo, { key: (g && g.key) || '' });
      p.r.u = Date.now(); lists.add(p.L); done.push(p);
    }
    for (const L of lists) await save(L);
    return done;
  }
  // תא שנערך ברשימה l: אם העמודה משויכת לשדה (לא סמל מוסד), אותו ערך עובר לעמודה של אותו שדה ברשימות האחרות
  // (1.253, ori) שואלים קודם: הפרטים (כתובת, מנהל/ת…) יכולים להיות שונים בכוונה בכל רשימה
  async function mirrorCell(l, r, colId) {
    const f = fieldsOf(l).find(f => f.key !== 'code' && oneCol(l, f.key) === colId);
    if (!f) return 0;
    const v = r.cells[colId] || '', lists = new Set();
    const todo = (await peersOf(l, r)).map(p => ({ p, c: oneCol(p.L, f.key) })).filter(x => x.c && (x.p.r.cells[x.c] || '') !== v);
    if (!todo.length) return 0;
    const names = [...new Set(todo.map(x => `"${x.p.L.name || 'רשימה'}"`))].join(', ');
    const was = [...new Set(todo.map(x => clean(x.p.r.cells[x.c])).filter(Boolean))].join(' / ');
    const ok = await U().askChoice('לעדכן גם ברשימות האחרות?', `אותו מוסד נמצא גם ב${names}${was ? `, ושם כתוב "${was}"` : ', ושם השדה ריק'}.`, [
      { value: true, primary: true, label: `כן, לעדכן גם שם ל-"${clean(v) || 'ריק'}"` },
      { value: false, label: 'לא, רק ברשימה הזו', hint: 'בכל רשימה נשאר הערך שלה' }]);
    if (!ok) return 0;
    for (const { p, c } of todo) { p.r.cells[c] = v; p.r.u = Date.now(); lists.add(p.L); }
    for (const L of lists) await save(L);
    return todo.length;
  }
  // (1.220, ori) סקר קודם שקושר לשורה ("קשר לשורה", כולל "הורד ברקע") עובר לשורות של אותו מוסד ברשימות האחרות,
  // כדי שגם שם יופיע "קושר" ולא יקשרו שוב. לא נוגע בשורה שכבר נפתח בה סקר, או שקושר בה סקר קודם חדש יותר
  const prevFill = (x, p) => !x.sid && !(x.prev && !x.prev.none && (x.prev.t || 0) >= (p.t || 0) && !(p.pre && !x.prev.pre && x.prev.t === p.t));
  async function mirrorPrev(l, r) {
    if (!r.prev || r.prev.none) return 0;
    const lists = new Set();
    for (const p of await peersOf(l, r)) {
      if (!prevFill(p.r, r.prev)) continue;
      p.r.prev = JSON.parse(JSON.stringify(r.prev)); p.r.u = Date.now(); lists.add(p.L);
    }
    for (const L of lists) await save(L);
    return lists.size;
  }
  // פעם אחת אחרי סנכרון הרשימות: קישורים שנעשו לפני 1.220 (או במכשיר אחר) עוברים לשורות של אותו מוסד
  async function mirrorPrevAll() {
    let n = 0;
    for (const L of await live()) for (const x of L.rows) if (!x.deleted && x.prev && !x.prev.none && x.prev.manual) n += await mirrorPrev(L, x);
    return n;
  }
  // פעם אחת (ואחרי כל סנכרון רשימות): מיקום שתוקן ביד באחת הרשימות נכנס לשורות של אותו מוסד ברשימות האחרות שאין להן מיקום ידני
  async function mirrorGeoAll() {
    const lists = await live(), changed = new Set();
    const byKey = new Map();
    const add = (k, it) => { if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(it); };
    for (const L of lists) for (const x of L.rows) {
      if (x.deleted) continue;
      const it = { L, r: x };
      const amb = ambigCodes(), a = addrParts(L, x);
      codeKeys(L, x).forEach(c => add('c' + c + (amb.has(c) ? '|' + a.n : ''), it));
      if (x.sid) add('s' + x.sid, it);
    }
    for (const grp of byKey.values()) {
      const man = grp.filter(it => it.r.geo && it.r.geo.manual).sort((a, b) => ((b.r.geo.at || 0) - (a.r.geo.at || 0)) || (b.r.u || 0) - (a.r.u || 0));
      if (!man.length) continue;
      const src = man[0];
      for (const it of grp) {
        if (it.L.id === src.L.id || (it.r.geo && it.r.geo.manual)) continue;
        it.r.geo = Object.assign({}, src.r.geo, { key: (it.r.geo && it.r.geo.key) || '' });
        it.r.u = Date.now(); changed.add(it.L);
      }
    }
    for (const L of changed) await save(L);
    return changed.size;
  }
  async function setFlag(l, r, flag, note) {
    const all = await sameInst(l, r), lists = new Set();
    for (const { L, r: x } of all) {
      if (flag) { x.flag = flag; x.flagAt = Date.now(); if (note != null) { if (clean(note)) x.flagNote = clean(note); else delete x.flagNote; } }
      else { delete x.flag; delete x.flagNote; delete x.flagAt; }
      // לא קיים: יורד מהמסלול. חזר לרגיל: חוזר לסוף המסלול (אם יש מסלול)
      if (flag === 'gone' && Array.isArray(L.route)) L.route = L.route.filter(id => id !== x.id);
      if (!flag && Array.isArray(L.route) && L.route.length && !L.route.includes(x.id)) L.route.push(x.id);
      x.u = Date.now(); lists.add(L);
    }
    for (const L of lists) await save(L);
    return all.length;
  }
  function flagDialog(l, r, after) {
    const ui = U(), { h } = ui, v = valuesOf(l, r), cur = flagOf(r);
    const note = h('input', { class: 'in', value: r.flagNote || '', placeholder: 'מה לבדוק? (לא חובה)', style: 'flex:1;min-width:180px' });
    const close = () => ov.remove();
    const pick = async f => {
      close();
      const n = await setFlag(l, r, f, f === 'check' ? note.value : f ? '' : null);
      ui.toast((f ? `סומן "${FLAGS[f]}"` : 'הסימון הוסר') + (n > 1 ? ` (גם ב-${n - 1} שורות של אותו מוסד ברשימות האחרות)` : '') + (f === 'gone' ? '. ירד מהמפה ומהמסלול' : ''), 3500);
      if (after) after(f);
    };
    const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) close(); } },
      h('div', { class: 'card stack', style: 'max-width:520px;width:96%' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'סטטוס: ' + ([v.siteName, v.street].filter(Boolean).join(', ') || 'שורה')),
        h('div', { class: 'muted small' }, 'חל גם על אותו מוסד (אותו סמל) ברשימות האחרות.'),
        h('div', { class: 'stack wl-flag-opt check' + (cur === 'check' ? ' on' : '') },
          h('b', {}, '🟡 לבדיקה'), h('div', { class: 'small' }, 'נשאר במפה ובמסלול בצהוב, כדי שתדע שזה דורש התייחסות.'),
          h('div', { class: 'row', style: 'gap:8px' }, note, h('button', { class: 'btn primary', onclick: () => pick('check') }, cur === 'check' ? 'עדכן' : 'סמן לבדיקה'))),
        h('div', { class: 'stack wl-flag-opt gone' + (cur === 'gone' ? ' on' : '') },
          h('b', {}, '⛔ לא קיים'), h('div', { class: 'small' }, 'יורד מהמפה ומהמסלול (נשאר בטבלה באפור, ואפשר להחזיר).'),
          h('div', { class: 'row' }, h('button', { class: 'btn danger', disabled: cur === 'gone' ? true : null, onclick: () => pick('gone') }, 'סמן לא קיים'))),
        cur ? h('button', { class: 'btn', onclick: () => pick(null) }, '↩ החזר לרגיל (בלי סימון)') : null,
        h('button', { class: 'btn', onclick: close }, 'ביטול')));
    document.body.append(ov);
  }
