// (1.296, ori) עריכת סקר מבחוץ, דרך שרת ה-MCP (tools/mcp): השרת כותב ישר ל"נתוני סקר.json" בתיקיית הדרייב שבמחשב,
// ומוסיף ל-s.odEdits מה בדיוק השתנה (ops) ועל איזו גרסה של הקובץ (from). אם התיקייה במחשב עוד לא קיבלה את מה שהטאבלט העלה,
// הקובץ שנכתב ישן, ומיזוג רגיל היה מחזיר את הסקר אחורה. fresh מזהה את זה ולוקח מהקובץ רק את העריכות עצמן.
// אותו קובץ רץ גם באפליקציה (sync.js) וגם בשרת (נארז ב-tools/mcp/build.js).
(function (root) {
  'use strict';
  // שדות של המכשיר הזה בלבד, שלא עוברים בין מכשירים
  const LOCAL_KEYS = new Set(['odDataVer', 'odDataHash', 'odSyncHash', 'odIndexKey', 'updated', 'snapshotFrom', 'finishPending', 'odOkName']);
  // טביעת אצבע לכל מה שעובר בין המכשירים
  function syncHash(s) {
    const strip = JSON.stringify(s, (k, v) => (LOCAL_KEYS.has(k) || k.startsWith('_')) ? undefined : v);
    let h = 5381;
    for (let i = 0; i < strip.length; i++) h = ((h << 5) + h + strip.charCodeAt(i)) | 0;
    return String(h >>> 0) + ':' + strip.length;
  }
  const copy = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const ids = a => Array.isArray(a) && a.every(x => plain(x) && x.id != null);
  const SKIP = new Set(['odEdits', 'updated']);

  // מה השתנה מ-a ל-b: [{ p: נתיב (ברשימה של עצים/תמונות: המזהה), o: היה, n: עכשיו }]. בלי o = לא היה, בלי n = נמחק
  function diff(a, b, p = [], out = []) {
    if (eq(a, b)) return out;
    if (ids(a) && ids(b) && a.length + b.length) {
      const A = new Map(a.map(x => [x.id, x])), B = new Set(b.map(x => x.id));
      for (const x of a) if (!B.has(x.id)) out.push({ p: [...p, x.id], o: copy(x) });
      for (const x of b) if (A.has(x.id)) diff(A.get(x.id), x, [...p, x.id], out); else out.push({ p: [...p, x.id], n: copy(x) });
    } else if (plain(a) && plain(b)) {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (p.length || !SKIP.has(k)) diff(a[k], b[k], [...p, k], out);
    } else out.push(Object.assign({ p }, a === undefined ? {} : { o: copy(a) }, b === undefined ? {} : { n: copy(b) }));
    return out;
  }
  const step = (o, k) => o == null ? undefined : Array.isArray(o) ? o.find(x => x && x.id === k) : o[k];
  // מחיל שינויים על s. עץ או תמונה שכבר לא קיימים: מדלגים. strict: רק אם הערך עכשיו הוא o (ביטול). מחזיר את מה שדולג
  function apply(s, ops, strict) {
    const skipped = [];
    for (const x of ops) {
      const k = x.p[x.p.length - 1], to = x.p.slice(0, -1).reduce(step, s), now = step(to, k);
      if (to == null || typeof to !== 'object' || (strict && !eq(now, x.o))) { skipped.push(x); continue; }
      if (Array.isArray(to)) {
        const i = to.findIndex(y => y && y.id === k);
        if (!('n' in x)) { if (i >= 0) to.splice(i, 1); } else if (i >= 0) to[i] = copy(x.n); else to.push(copy(x.n));
      } else if ('n' in x) to[k] = copy(x.n); else delete to[k];
    }
    return skipped;
  }
  const reverse = ops => ops.slice().reverse().map(x => Object.assign({ p: x.p }, 'n' in x ? { o: x.n } : {}, 'o' in x ? { n: x.o } : {}));

  // remote = הקובץ מהענן, base = הגרסה האחרונה שהמכשיר הזה ראה בענן, seen = טביעות האצבע של הגרסאות הקודמות שראה.
  // מחזיר את remote כמו שהוא, או, כשהעריכה מבחוץ נעשתה על גרסה ישנה: base עם העריכות (stale = צריך להעלות אותו שוב)
  function fresh(remote, base, seen) {
    const ed = (remote && remote.odEdits) || [];
    if (!ed.length || !base) return { remote, stale: false };
    const known = new Set((base.odEdits || []).map(x => x.id)), add = ed.filter(x => !known.has(x.id));
    if (!add.length || add[0].from === syncHash(base) || !(seen || []).includes(add[0].from)) return { remote, stale: false };
    const out = copy(base);
    for (const e of add) apply(out, e.ops || []);
    out.odEdits = (base.odEdits || []).concat(copy(add)).slice(-MAX);
    out.updated = Math.max(base.updated || 0, remote.updated || 0);
    return { remote: out, stale: true };
  }
  const MAX = 10; // עריכות אחרונות שנשמרות בקובץ הסקר (גם לביטול)

  root.McpEdits = { LOCAL_KEYS, syncHash, diff, apply, reverse, fresh, MAX };
})(typeof window !== 'undefined' ? window : globalThis);
