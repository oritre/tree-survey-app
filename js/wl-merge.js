// wl-merge.js: מיזוג רשימות עבודה בין מכשירים, ובין עותקים של אותה רשימה באותו מכשיר (הופרד מ-wl-base.js ב-1.291).
// (1.291, ori: סימון "לא קיים" מהטאבלט לא הגיע לדרייב / נמחק) המיזוג הוא לפי שדה ולא לפי שורה שלמה: כל שדה ששונה מקבל זמן משלו
// ב-r.fu (תא: 'c:'+עמודה) או ב-l.fu (הגדרה של הרשימה). הזמנים נרשמים לבד ב-save/sync, מהשוואה למצב האחרון של אותו אובייקט (snap),
// כך שקוד שעורך שורה רק משנה אותה ומעדכן r.u כרגיל.
'use strict';
  // שדות שהם שינוי אחד ועוברים ביחד
  const ROW_GRP = { flagNote: 'flag', flagAt: 'flag', closedAuto: 'flag', unlinkAt: 'sid' };
  const LIST_SKIP = new Set(['id', 'rows', 'updated', 'fu', 'docs', 'raw', 'created']);
  // השוואה בלי תלות בסדר השדות, כדי ששני מכשירים עם אותו תוכן לא יעלו אותו שוב ושוב
  const canon = v => Array.isArray(v) ? '[' + v.map(x => canon(x === undefined ? null : x)).join(',') + ']'
    : v && typeof v === 'object' ? '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v);
  const sameVal = (a, b) => a === b || canon(a === undefined ? null : a) === canon(b === undefined ? null : b);
  // השורה כשדות שטוחים: { flag, geo, sid…, 'c:<עמודה>' }
  function flatRow(r) {
    const o = {};
    for (const k of Object.keys(r)) if (k !== 'id' && k !== 'u' && k !== 'fu' && k !== 'cells') o[k] = r[k];
    for (const k of Object.keys(r.cells || {})) o['c:' + k] = r.cells[k];
    return o;
  }
  const setFlat = (r, k, v) => { const o = k.startsWith('c:') ? (r.cells = r.cells || {}) : r, n = k.startsWith('c:') ? k.slice(2) : k; if (v === undefined) delete o[n]; else o[n] = v; };
  const grpOf = k => ROW_GRP[k] || k;

  // המצב האחרון הידוע של כל אובייקט רשימה (אחרי טעינה / מיזוג / שמירה)
  const snaps = new WeakMap();
  function snap(l) {
    const top = {};
    for (const k of Object.keys(l)) if (!LIST_SKIP.has(k)) top[k] = JSON.stringify(l[k]);
    snaps.set(l, { top, fu: Object.assign({}, l.fu), rows: new Map((l.rows || []).map(r => [r.id, JSON.stringify(r)])) });
    return l;
  }
  // רושם זמן לכל שדה ששונה מאז snap. שדה שכבר קיבל זמן חדש יותר (setF, או אותה שורה דרך אובייקט אחר) לא נרשם שוב
  function stampEdits(l) {
    const b = snaps.get(l);
    if (!b) return;
    const now = Date.now();
    const put = (o, bfu, k, t) => { const was = (bfu && bfu[k]) || 0; if (((o.fu && o.fu[k]) || 0) > was) return; o.fu = Object.assign({}, o.fu, { [k]: Math.max(t, was + 1) }); };
    for (const k of new Set([...Object.keys(b.top), ...Object.keys(l)])) if (!LIST_SKIP.has(k) && JSON.stringify(l[k]) !== b.top[k]) put(l, b.fu, k, now);
    for (const r of l.rows || []) {
      const j = b.rows.get(r.id);
      if (!j || j === JSON.stringify(r)) continue;
      const old = JSON.parse(j), x = flatRow(old), y = flatRow(r), t = (r.u || 0) > (old.u || 0) ? r.u : now;
      for (const g of new Set([...Object.keys(x), ...Object.keys(y)].filter(k => !sameVal(x[k], y[k])).map(grpOf))) put(r, old.fu, g, t);
    }
    snap(l);
  }

  // אותה שורה בשני עותקים: כל שדה מהעותק ששינה אותו אחרון. שדה בלי זמן (או עם אותו זמן) מהשורה החדשה יותר, a כשהן שוות
  function mergeRow(a, b) {
    if (!b || a === b) return a; if (!a) return b;
    const [w, x] = (a.u || 0) >= (b.u || 0) ? [a, b] : [b, a];
    if (sameVal(w, x)) return w;
    const fw = w.fu || {}, fx = x.fu || {}, W = flatRow(w), X = flatRow(x);
    const out = Object.assign({}, w, { cells: Object.assign({}, w.cells) });
    for (const k of new Set([...Object.keys(W), ...Object.keys(X)])) { const g = grpOf(k); if ((fx[g] || 0) > (fw[g] || 0)) setFlat(out, k, X[k]); }
    const fu = Object.assign({}, fx, fw);
    for (const k of Object.keys(fu)) fu[k] = Math.max(fw[k] || 0, fx[k] || 0);
    if (Object.keys(fu).length) out.fu = fu;
    return (fw.sid || 0) || (fx.sid || 0) ? out : keepSid(out, x);
  }
  // (1.217, ori: מוסד 405530 חזר כ"טרם בוצע") שורות מלפני 1.291, בלי זמן לשיוך: אם אין סקר משויך בשורה החדשה (w) ובשורה הישנה (x) יש,
  // זה כמעט תמיד מכשיר שעדכן את השורה (שכונה, תא…) לפני שקיבל את השיוך. הסקר נשאר, אלא אם נותק בכוונה (r.unlinkAt) אחרי השיוך
  function keepSid(w, x) {
    if (!x || w.sid || !x.sid || (w.unlinkAt && w.unlinkAt >= (x.u || 0))) return w;
    const out = Object.assign({}, w, { sid: x.sid });
    if (x.twins && !w.twins) out.twins = x.twins;
    if (x.twinsAsked && !w.twinsAsked) out.twinsAsked = x.twinsAsked;
    return out;
  }
  // מיזוג: רשימה שעודכנה אחרונה קובעת את הסדר ואת מה שאין לו זמן משלו, והשורות וההגדרות מתמזגות לפי שדה
  function mergeList(a, b) {
    if (!a) return b; if (!b) return a;
    const [n, o] = (b.updated || 0) > (a.updated || 0) ? [b, a] : [a, b];
    if (n.deleted) return n; // מחיקה שבוטלה (שמירה חדשה יותר בלי deleted) מחזירה את הרשימה
    const rows = new Map(o.rows.map(r => [r.id, r]));
    for (const r of n.rows) rows.set(r.id, mergeRow(r, rows.get(r.id)));
    const mine = new Set(n.rows.map(r => r.id));
    const order = [...mine, ...o.rows.map(r => r.id).filter(id => !mine.has(id))];
    const out = Object.assign({}, n, { rows: order.map(id => rows.get(id)) });
    // מסמכים (1.116.0): מתמזגים לפי מסמך, כמו השורות
    const docs = root.ListDocs ? ListDocs.merge(n.docs, o.docs) : n.docs;
    if (docs) out.docs = docs;
    // (1.211, ori) הגדרות הרשימה (צבע במפה, מסלול, עמודות…): לפי זמן השינוי של ההגדרה עצמה, לא של הרשימה כולה.
    // אחרת שמירה של הרשימה במכשיר אחר (למשל עדכון שורה) שעוד לא קיבל את הצבע החדש מחזירה את הצבע הישן
    const fu = Object.assign({}, o.fu, n.fu);
    for (const k of Object.keys(fu)) {
      const tn = (n.fu && n.fu[k]) || 0, to = (o.fu && o.fu[k]) || 0;
      if (to > tn) { if (o[k] === undefined) delete out[k]; else out[k] = o[k]; }
      fu[k] = Math.max(tn, to);
      if (!fu[k]) delete fu[k];
    }
    if (Object.keys(fu).length) out.fu = fu;
    if (out.supCol) {
      // (1.280) מפקח העבודה נקבע במכשיר אחר אחרי שהעותק הזה נשמר: העמודות והשיוך משם, והערך לשורה שנערכה כאן בלי לדעת עליו
      if (((o.fu && o.fu.supCol) || 0) > ((n.fu && n.fu.supCol) || 0)) { fixSup(out); delete out.numKabat; }
      const id = out.supCol.id, old = [new Map(n.rows.map(r => [r.id, r])), new Map(o.rows.map(r => [r.id, r]))];
      out.rows = out.rows.map(r => {
        if (!r.cells || r.cells[id] !== undefined) return r;
        const x = old.map(m => m.get(r.id)).find(x => x && x.cells && x.cells[id] !== undefined);
        return x ? Object.assign({}, r, { cells: Object.assign({}, r.cells, { [id]: x.cells[id] }) }) : r;
      });
    }
    return out;
  }
  // מכניס לרשימה פתוחה (l) את מה שהשתנה בינתיים בעותק אחר שלה, בלי להחליף את אובייקט הרשימה ואת השורות שהמסך מחזיק
  function mergeInto(l, other) {
    const m = mergeList(l, other);
    if (m === l) return;
    const fill = (to, from) => { for (const k of Object.keys(to)) if (!(k in from)) delete to[k]; Object.assign(to, from); };
    const own = new Map((l.rows || []).map(r => [r.id, r]));
    const rows = m.rows.map(r => { const x = own.get(r.id); if (!x || x === r) return r; fill(x, r); return x; });
    fill(l, Object.assign({}, m, { rows }));
  }
