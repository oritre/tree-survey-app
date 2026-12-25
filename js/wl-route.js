// מסך מפת מסלול הנסיעה (renderRoute)
'use strict';
  // (1.221) המקום והזום האחרונים של מפת המסלול, לכל רשימה, כדי לחזור אליהם מיד אחרי סקר
  const ROUTE_VIEW = new Map();
  async function renderRoute(host) {
    const ui = U(), { h } = ui;
    const back = '#/lists/' + encodeURIComponent(host.id);
    const local = new Map((await DB.allSurveys()).map(s => [s.id, s]));
    // רשימות משניות (l.sides, 1.145 ori): רשימות נפרדות לגמרי שהמוסדות שלהן מוצגים במפה, כדי לראות מי מהם קרוב לתחנה במסלול.
    // לכל רשימה מרחק "קרוב" וצבע סמנים משלה: [{ id, m, color }]. l.side / l.sideM נשארים = הראשונה, בשביל גרסאות ישנות במכשיר אחר
    // ההגדרות האלה תמיד של הרשימה שפתחת (host), גם כשהמספרים על רשימה משנית
    const SIDE_COLORS = ['#7a3fc4', '#d81b60', '#0097a7', '#3949ab', '#6d4c41', '#455a64', '#ef6c00'];
    const okC = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : null;
    if (!Array.isArray(host.sides)) host.sides = host.side ? [{ id: host.side, m: +host.sideM || 150 }] : [];
    host.sides = host.sides.filter((c, i, a) => c && c.id && c.id !== host.id && a.findIndex(o => o && o.id === c.id) === i);
    const freeColor = () => SIDE_COLORS.find(c => !host.sides.some(s => s.color === c)) || SIDE_COLORS[host.sides.length % SIDE_COLORS.length];
    host.sides.forEach(c => { if (!okC(c.color)) c.color = freeColor(); });
    const syncOld = () => { const f = host.sides[0]; if (f) { host.side = f.id; host.sideM = f.m; } else { delete host.side; delete host.sideM; } };
    const allLists = (await all()).filter(x => !x.deleted);
    // (1.217) שורה שאיבדה את הסקר שלה בסנכרון: מחזירים לפי הסקר (listRef), כדי שמוסד שבוצע לא יופיע שוב במפה
    await relinkRefs(allLists, local);
    // (1.194, ori) "מספרים על": רשימה ראשית עם משניות, בוחרים איזו רשימה מקבלת עכשיו את מספרי הסדר (host.numList).
    // הרשימה שנבחרה (l) מקבלת מסלול, מספרים וסידור אוטומטי משלה, והרשימה הראשית מופיעה במפה כמו רשימה משנית
    const numC = host.numList ? host.sides.find(c => c.id === host.numList) : null;
    const numL = numC ? allLists.find(x => x.id === numC.id) : null;
    if (host.numList && !numL) delete host.numList;
    const l = numL || host;
    // נקודת התחלה: רשימה משנית בלי נקודה משלה מקבלת את של הראשית
    if (l !== host && host.start && (!l.start || l.start.mode === 'none') && host.start.mode !== 'none') l.start = JSON.parse(JSON.stringify(host.start));
    const live = () => l.rows.filter(r => !r.deleted);
    // (1.218.2) סקר שהסתיים במכשיר אחר ולא נמצא כאן: לפי האינדקס בענן
    const cidx = await cloudIdx(false);
    const doneSid = sid => { const s = sid && local.get(sid); if (s) return !!(s.finished || s.finishPending); const e = sid && cidx.get(sid); return !!(e && e.finished && !e.deleted); };
    const done = r => doneSid(r.sid);
    // (1.155) "לא קיים" לא במפה ולא במסלול. "לבדיקה" נשאר, בצהוב
    const gone = r => !!(r && r.flag === 'gone');
    const isCheck = r => !!(r && r.flag === 'check');
    if (!Array.isArray(l.route) || !l.route.length) l.route = live().filter(r => !done(r) && !gone(r)).map(r => r.id);
    l.route = l.route.filter(id => live().some(r => r.id === id && !gone(r)));
    // סימון מכל מקום במסך: אחרי שינוי מציירים מחדש, ומה שחזר למסלול מאותר במפה
    const flagIt = (L, r) => flagDialog(L, r, () => { redraw(); locateAll().then(redraw).catch(() => {}); });
    const flagBtn = (L, r, after) => h('button', { class: 'btn', title: 'לא קיים / לבדיקה', onclick: e => { e.stopPropagation(); if (after) after(); flagIt(L, r); } }, flagOf(r) ? 'סטטוס ▾' : '⚑ סמן');
    const assignBtn = (r, after) => r.sid ? h('button', { class: 'btn', title: 'לאיזו רשימה הסקר שייך, שכונה ותיקייה בדרייב', onclick: e => { e.stopPropagation(); if (after) after(); assignBySid(r.sid); } }, '📁 שיוך') : null;
    // עבודה שהסתיימה יורדת מהמסלול והמספור מתעדכן (אפשר להחזיר אותה מ"לא במסלול")
    const doneOut = l.route.filter(id => done(l.rows.find(r => r.id === id)));
    if (doneOut.length) { l.route = l.route.filter(id => !doneOut.includes(id)); save(l); setTimeout(() => ui.toast(doneOut.length === 1 ? 'עבודה אחת שהסתיימה ירדה מהמסלול' : `${doneOut.length} עבודות שהסתיימו ירדו מהמסלול`, 3500), 300); }
    const nameColOf = L => L.cols.find(c => /שם\s*ה?(מוסד|מעון|גן|אתר|בית\s*ספר)/.test(c.name)) || null;
    const labelIn = (L, r) => { const v = valuesOf(L, r), nc = nameColOf(L); return { name: (nc && clean(r.cells[nc.id])) || v.siteName || 'שורה', addr: [geoStreet(v.street), fullCity(v.city)].filter(Boolean).join(', ') }; };
    const label = r => labelIn(l, r);
    // (1.148, ori) סמל מוסד ושם המנהל/ת (גננת) ליד שם המוסד
    // (1.148, ori) תגית בצבע הרשימה: מאיזו רשימה המוסד
    const srcTag = (name, css) => h('span', { class: 'wl-badge wl-src', style: css }, name);
    // (1.156, ori) גם סוג המוסד (גן / בית ספר / תיכון…) מעמודה "סוג מוסד" / "סוג"
    const typeCol = L => (L.cols || []).find(c => /^סוג(\s*(ה?מוסד|מסגרת))?$/.test(String(c.name || '').trim())) || null;
    const metaIn = (L, r) => { const v = valuesOf(L, r), tc = typeCol(L), t = tc ? clean(r.cells[tc.id]) : ''; return [t, v.code ? 'סמל ' + v.code : '', v.manager || ''].filter(Boolean).join(' · '); };
    const geo = new Map();
    const textOn = c => { const n = parseInt(c.slice(1), 16), y = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return y > 0.62 ? '#111' : '#fff'; };
    const otherLists = allLists.filter(x => x.id !== host.id && x.id !== l.id);
    const SIDES = [];
    // home: הרשימה הראשית כשהמספרים על רשימה משנית (המרחק והצבע של השיוך של הרשימה שנבחרה)
    if (l !== host) SIDES.push({ c: numC, L: host, home: true, geo: new Map(), pins: new Map() });
    for (const c of host.sides) { if (c === numC) continue; const L2 = otherLists.find(x => x.id === c.id); if (L2) SIDES.push({ c, L: L2, geo: new Map(), pins: new Map() }); }
    const mOf = S => S.self || S.other ? +l.selfM || 150 : +S.c.m || 150;
    // (1.174, ori) הצבע שייך לרשימה עצמה (L.mapColor): אותו צבע כשהיא ראשית וכשהיא משנית בכל מפה אחרת. צבע ישן של השיוך עובר לרשימה פעם אחת
    const MAIN_DEF = '#2e6b33';
    for (const S of SIDES) if (!S.home && !okC(S.L.mapColor) && okC(S.c.color)) { S.L.mapColor = S.c.color; save(S.L); }
    const mainCol = () => okC(l.mapColor) || MAIN_DEF;
    const colOf = S => S.self || S.other ? okC(S.c.color) : S.home ? okC(S.L.mapColor) || MAIN_DEF : okC(S.L.mapColor) || okC(S.c.color) || SIDE_COLORS[0];
    // (1.174, ori) צבע לפי מפקח עבודה (L.kabatPins), הצבעים משותפים לכל הרשימות
    let kix = kabatIndex(allLists);
    const kabCol = k => kix.colors.get(k) || null;
    // (1.184) בלי בחירה ברשימה: לפי הכישור (ירושלים כללי: דולק). כיבוי ברשימה נשמר כ-false וגובר על הכישור
    const pinsWanted = L => L.kabatPins != null ? !!L.kabatPins : !!skillRule(L, 'kabatPins');
    const kabOn = L => pinsWanted(L) && kabatCapable(L, kix);
    const pinKab = (L, r) => kabOn(L) ? rowKabatKey(L, r, kix) : '';
    const sideDone = r => doneSid(r.sid);
    // (1.194, ori) "מספרים על" מפקח עבודה אחד (l.numKabat): רק התחנות שלו ממוספרות ומסודרות, שאר תחנות המסלול כנקודות + רגילות (OTH)
    const NO_KAB = '∅';
    const kabKeyOf = new Map();
    const keyOfId = id => { if (!kabKeyOf.has(id)) { const r = l.rows.find(x => x.id === id); kabKeyOf.set(id, r ? rowKabatKey(l, r, kix) || NO_KAB : NO_KAB); } return kabKeyOf.get(id); };
    // רק ברשימה שהכישור שלה מפעיל את זה (ירושלים כללי)
    // (1.269) גם ברשימה עם רשימות משנה לפי מפקח עבודה (kabatSubs): מפקח העבודה שנבחר הוא "הרשימה שעובדים עליה"
    const kabFocusOk = (kabatRule(l, 'kabatNum') || kabatSubsOn(l)) && kabatCapable(l, kix);
    // (1.280) גם שם שכבר לא ברשימה (קב"ט מלפני המעבר למפקחי עבודה): חוזרים לכל הרשימה
    if (l.numKabat != null && (!kabFocusOk || (l.numKabat !== NO_KAB && !kix.names.has(l.numKabat)))) delete l.numKabat;
    const fk = kabFocusOk && l.numKabat != null ? l.numKabat : null;
    const inFocus = id => fk == null || keyOfId(id) === fk;
    const seq = () => fk == null ? l.route : l.route.filter(inFocus);
    const ix = id => seq().indexOf(id);
    // הזזה במספרים של מפקח העבודה: התחנות שלו מתחלפות רק במקומות שלהן במסלול המלא (moveInRoute עם inSeq, wl-pdf.js)
    const moveInSeq = (id, pos) => moveInRoute(l, id, pos, fk == null ? null : inFocus);
    const rnumHere = (id, onMove) => rnumInput(l, id, onMove, fk == null ? null : inFocus, fk == null ? null : 'המקום בסדר הנסיעה של ' + kabName(fk) + ': הקלד מספר אחר כדי להזיז');
    // (1.269, ori: "שלא יופיעו בתור אפורים") כל מפקח עבודה אחר = קבוצה משלו, כמו רשימה משנית: בצבע מפקח העבודה, עם התגית והקרובים שלו
    const OTHS = fk == null ? [] : [...new Set(l.route.filter(id => !inFocus(id)).map(keyOfId))]
      .sort((a, b) => (a === NO_KAB) - (b === NO_KAB) || (kix.names.get(a) || a).localeCompare(kix.names.get(b) || b, 'he'))
      .map(k => ({ other: true, k, c: { color: (k !== NO_KAB && kabCol(k)) || mainCol() }, L: l, geo, pins: new Map() }));
    const othOf = id => OTHS.find(S => S.k === keyOfId(id)) || null;
    const kabName = k => k === NO_KAB ? 'ללא מפקח עבודה' : 'מפקח עבודה ' + (kix.names.get(k) || k);
    const rowsOf = S => S.other ? l.route.filter(id => !inFocus(id) && keyOfId(id) === S.k).map(id => l.rows.find(r => r.id === id)).filter(r => r && !r.deleted && !done(r) && !gone(r))
      : S.L.rows.filter(r => !r.deleted && !sideDone(r) && !gone(r));
    const PLAIN = () => [...OTHS, ...SIDES];
    // (1.257, ori: "אם כבר הכל ירד, למה הוא לא פותח ישירות") גם שורה מרשימה משנית נפתחת ישר מהסקר הקודם שקושר אליה
    // (שהורד למכשיר); חלון החיפוש בדרייב רק כשאין לה סקר קודם (openRow מגיע אליו לבד)
    const openIn = (S, r) => openRow(S.L, r);
    // מוסדות מכל רשימה משנית שקרובים לתחנה (אותה כתובת או עד המרחק של אותה רשימה): [{ S, rs }]
    // (1.197) מוסדות באותה נקודה (עד SAME_M מטר) כבר מופיעים בחלון של הסיכה עצמה, אז לא נספרים כאן כ"קרובים"
    const SAME_M = 15, CLOSE_M = 40;
    // (1.222, ori: חזרה למפה מסקר איטית) בדיקה מהירה לפני חישוב המרחק המדויק: נקודה רחוקה יותר מהמרחק בקו רוחב או אורך לא נבדקת בכלל
    const farOff = (g, x, m) => Math.abs(g.lat - x.lat) * 111000 > m || Math.abs(g.lon - x.lon) * 92000 > m;
    const sameSpot = (a, b) => !farOff(a, b, SAME_M) && km(a, b) * 1000 <= SAME_M;
    const nearIn = (S, id) => { const g = geo.get(id), m = mOf(S); return g ? memoRows(S).filter(r => { const x = S.geo.get(r.id); return x && !farOff(g, x, m) && !sameSpot(g, x) && km(g, x) * 1000 <= m; }) : []; };
    // (1.164, ori) גם תחנות אחרות מאותה רשימה ראשית שקרובות (לא באותה נקודה בדיוק, אלה כבר מופיעות כ"באותה נקודה"): l.selfM מטר, 0 = כבוי
    if (l.selfM == null) l.selfM = 150;
    const SELF = { self: true, c: { color: '#222222' }, L: l, geo, pins: new Map() };
    const pkOf = g => g ? g.lat.toFixed(5) + ',' + g.lon.toFixed(5) : '';
    const nearSelf = id => {
      const g = geo.get(id), m = +l.selfM || 0; if (!g || !m) return [];
      const k0 = pkOf(g);
      return seq().filter(x => x !== id).map(x => rowById(x)).filter(r => { if (!r || r.deleted) return false; const x = geo.get(r.id); return x && !farOff(g, x, m) && !sameSpot(g, x) && km(g, x) * 1000 <= m; });
    };
    const nearOf0 = id => { const out = PLAIN().map(S => ({ S, rs: nearIn(S, id) })).filter(x => x.rs.length), me = nearSelf(id); return me.length ? [{ S: SELF, rs: me }, ...out] : out; };
    // (1.222) ציור אחד של המפה והרשימה שואל על הקרובים של כל תחנה כמה פעמים (סיכה, טבעת, חלון, שורה ברשימה), ועם רשימות משניות
    // של מאות מוסדות זה היה מאות אלפי חישובי מרחק בכל ציור. התשובה נשמרת עד סוף הציור הנוכחי בלבד (המיקומים לא משתנים באמצעו)
    let memo = null;
    const memoGet = (k, f) => { if (!memo) { memo = new Map(); setTimeout(() => { memo = null; }, 0); } if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };
    const memoRows = S => memoGet(S, () => rowsOf(S));
    const rowById = id => memoGet('rows', () => new Map(l.rows.map(r => [r.id, r]))).get(id);
    const nearOf = id => memoGet('n:' + id, () => nearOf0(id));
    const nearTxt = n => n === 1 ? '➕ מוסד קרוב אחד' : `➕ ${n} מוסדות קרובים`;
    const chipCss = S => `background:${colOf(S)};color:${textOn(colOf(S))};border-color:${colOf(S)}`;
    // כפתור לכל רשימה שיש בה מוסדות קרובים, בצבע שלה
    const nearChips = (id, cls, after) => nearOf(id).map(({ S, rs }) => h('button', { class: cls, style: chipCss(S), title: S.self ? 'תחנות אחרות במסלול של הרשימה הזו שקרובות לתחנה הזו' : S.other ? 'מוסדות של ' + kabName(S.k) + ' שקרובים לתחנה הזו' : 'מוסדות מהרשימה "' + S.L.name + '" שקרובים לתחנה הזו',
      onclick: e => { e.stopPropagation(); if (after) after(); showNear(id, S); } }, nearTxt(rs.length) + (S.self ? ' · מאותה רשימה' : S.other ? ' · ' + kabName(S.k) : SIDES.length > 1 || after ? ' · ' + (S.L.name || 'רשימה') : '')));
    // (1.144, ori) מעבר ל-50/150/300: "מרחק אחר…" = כל מספר מטרים. (1.145) לכל רשימה משנית בנפרד
    const PRESET_M = [50, 150, 300];
    // (1.174, ori) "צבע לפי מפקח עבודה" לרשימה (נשמר ברשימה עצמה, אז גם כשהיא משנית במפה אחרת)
    function kabToggle(L) {
      if (!kabatCapable(L, kix)) return null;
      return h('label', { class: 'row small', style: 'gap:4px;align-items:center', title: 'כל מפקח עבודה בצבע משלו. רשימה בלי עמודת מפקח עבודה: לפי סמל המוסד ברשימה שיש בה מפקח עבודה' },
        h('input', { type: 'checkbox', checked: pinsWanted(L), onchange: e => { setF(L, 'kabatPins', e.target.checked); save(L); drawSideCtl(); redraw(); } }), 'צבע לפי מפקח עבודה');
    }
    // מקרא מפקחי העבודה שבמפה, עם אפשרות לשנות צבע (משותף לכל הרשימות)
    function kabLegend() {
      const shown = [l, ...SIDES.map(S => S.L)].filter(kabOn);
      if (!shown.length) return null;
      const keys = new Map();
      for (const L of shown) for (const r of L.rows) { if (r.deleted) continue; const k = rowKabatKey(L, r, kix); if (k) keys.set(k, (keys.get(k) || 0) + 1); }
      let noK = 0; for (const L of shown) noK += L.rows.filter(r => !r.deleted && !rowKabatKey(L, r, kix)).length;
      const ks = [...keys.keys()].sort((a, b) => (kix.names.get(a) || a).localeCompare(kix.names.get(b) || b, 'he'));
      return h('div', { class: 'stack wl-kab-legend', style: 'gap:6px' },
        h('div', { class: 'small' }, 'צבעים לפי מפקח עבודה (לחיצה על הצבע משנה אותו בכל הרשימות):'),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, ...ks.map(k => {
          const inp = h('input', { type: 'color', class: 'wl-color', value: kabCol(k), 'aria-label': 'צבע מפקח העבודה ' + (kix.names.get(k) || k),
            onchange: async () => { if (!okC(inp.value)) return; await setKabatColor(k, inp.value, allLists, kix); drawSideCtl(); redraw(); } });
          return h('label', { class: 'row wl-kab', style: `gap:4px;align-items:center;border-inline-start:6px solid ${kabCol(k)}` }, inp, h('span', { class: 'small' }, `${kix.names.get(k) || k} (${keys.get(k)})`));
        })),
        noK ? h('div', { class: 'muted small' }, `${noK} מוסדות בלי מפקח עבודה מופיעים בצבע של הרשימה שלהם`) : null);
    }
    // (1.174, ori) שתי רשימות באותו צבע במפה: הערה, ובחירה למי לשנות ולאיזה צבע
    function clashBox() {
      const items = [{ L: l, c: mainCol(), set: v => { setF(l, 'mapColor', v); persist(); } }, ...SIDES.map(S => ({ L: S.L, c: colOf(S), set: v => { S.c.color = v; setF(S.L, 'mapColor', v); save(S.L); persist(); } }))];
      const by = new Map(); items.forEach(it => { const k = it.c.toLowerCase(); by.set(k, [...(by.get(k) || []), it]); });
      const dup = [...by.values()].filter(a => a.length > 1);
      if (!dup.length) return null;
      const usedC = new Set(items.map(it => it.c.toLowerCase()));
      const free = () => [...SIDE_COLORS, ...KABAT_COLORS].find(c => !usedC.has(c.toLowerCase())) || '#000000';
      return h('div', { class: 'stack wl-clash', style: 'gap:6px;padding:8px 10px;border-radius:10px;background:#fff4d6;border:1px solid #e0b000;color:#5a4300' },
        ...dup.map(a => h('div', { class: 'stack', style: 'gap:6px' },
          h('b', { class: 'small' }, `⚠ ${a.length} רשימות באותו צבע במפה: ${a.map(it => it.L.name || 'רשימה').join(', ')}. בחר לאיזו לשנות ולאיזה צבע:`),
          ...a.map(it => { const inp = h('input', { type: 'color', class: 'wl-color', value: free(), 'aria-label': 'צבע חדש ל' + (it.L.name || 'רשימה') });
            return h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap' },
              // (1.211) הצבע הנוכחי (המשותף) ליד השם, והחץ אל הצבע החדש שייבחר
              h('span', { title: 'הצבע הנוכחי', style: `display:inline-block;width:18px;height:18px;border-radius:4px;background:${it.c};border:1px solid #0004` }),
              h('span', { class: 'small', style: 'min-width:120px' }, it.L.name || 'רשימה'), h('span', { class: 'small' }, 'צבע חדש ←'), inp,
              h('button', { class: 'btn', style: 'min-height:36px', onclick: () => { if (!okC(inp.value)) return; it.set(inp.value); drawSideCtl(); redraw(); } }, 'שנה את הצבע של הרשימה הזו')); }))),
        h('div', { class: 'muted small' }, 'הצבע נשמר ברשימה עצמה, אז הוא משתנה גם בכל מפה אחרת שהיא מופיעה בה.'));
    }
    function sideRowCtl(S) {
      const c = S.c, cur = mOf(S), pre = PRESET_M.includes(cur);
      const num = h('input', { class: 'in', type: 'number', inputmode: 'numeric', min: 1, max: 5000, step: 1, style: 'width:90px;min-height:40px', 'aria-label': 'מרחק במטרים', placeholder: 'מטר',
        value: pre ? '' : cur, hidden: pre ? true : null,
        onkeydown: e => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); },
        onchange: () => { const m = Math.round(+num.value); if (!(m >= 1 && m <= 5000)) { num.value = mOf(S); ui.toast('מרחק בין 1 ל-5000 מטר', 3000); return; } c.m = m; syncOld(); persist(); redraw(); } });
      const mu = h('span', { class: 'small', hidden: pre ? true : null }, "מ'");
      const sel = h('select', { class: 'in', style: 'width:auto;min-height:40px', 'aria-label': 'מרחק שנחשב קרוב לרשימה ' + S.L.name, onchange: () => {
          if (sel.value === 'x') { num.hidden = mu.hidden = false; num.value = PRESET_M.includes(mOf(S)) ? '' : mOf(S); num.focus(); return; }
          num.hidden = mu.hidden = true; c.m = +sel.value; syncOld(); persist(); redraw(); } },
        PRESET_M.map(m => h('option', { value: m, selected: cur === m ? '' : null }, `קרוב = עד ${m} מ'`)),
        h('option', { value: 'x', selected: pre ? null : '' }, 'מרחק אחר…'));
      const wrap = h('div', { class: 'row wl-side-ctl', style: `gap:6px;align-items:center;flex-wrap:wrap;border-inline-start:6px solid ${colOf(S)}` });
      const color = h('input', { type: 'color', class: 'wl-color', value: colOf(S), title: 'צבע הסמנים של הרשימה במפה', 'aria-label': 'צבע הסמנים של ' + S.L.name,
        oninput: () => { wrap.style.borderInlineStartColor = color.value; },
        onchange: () => { if (!okC(color.value)) return; c.color = color.value; setF(S.L, 'mapColor', color.value); save(S.L); persist(); drawSideCtl(); redraw(); } });
      const rm = S.home ? null : h('button', { class: 'icon-btn', title: 'הסר את הרשימה המשנית מהמסלול (הרשימה עצמה לא נמחקת)', 'aria-label': 'הסר את ' + S.L.name, onclick: async () => {
        host.sides = host.sides.filter(x => x !== c); syncOld(); await persist(); renderRoute(host); } }, '✕');
      wrap.append(...[color, h('b', { class: 'small', style: 'max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, (S.home ? 'הרשימה הראשית: ' : '') + (S.L.name || 'רשימה')), sel, num, mu, kabToggle(S.L), rm].filter(Boolean));
      return wrap;
    }
    const sideCtl = h('div', { class: 'stack', style: 'gap:6px' });
    function drawSideCtl() {
      const used = new Set(host.sides.map(c => c.id)), free = otherLists.filter(x => !used.has(x.id));
      const add = h('select', { class: 'in', style: 'width:auto;min-height:40px;max-width:280px', 'aria-label': 'צרף רשימה משנית', onchange: async () => {
          if (!add.value) return; const L2 = otherLists.find(x => x.id === add.value);
          host.sides.push({ id: add.value, m: 150, color: (L2 && okC(L2.mapColor)) || freeColor() }); syncOld(); await persist(); renderRoute(host); } },
        h('option', { value: '' }, SIDES.length ? '➕ צרף עוד רשימה משנית…' : 'בלי רשימה משנית (➕ צרף…)'), ...free.map(x => h('option', { value: x.id }, x.name || 'רשימה')));
      // (1.164, ori) קרובים מאותה רשימה ראשית
      const selfSel = h('select', { class: 'in', style: 'width:auto;min-height:40px', 'aria-label': 'מרחק שנחשב קרוב בתוך אותה רשימה', onchange: () => { l.selfM = +selfSel.value; persist(); redraw(); } },
        [[0, 'בלי'], ...PRESET_M.map(m => [m, `עד ${m} מ'`])].concat(PRESET_M.includes(+l.selfM) || !+l.selfM ? [] : [[+l.selfM, `עד ${+l.selfM} מ'`]])
          .map(([v, t]) => h('option', { value: v, selected: +l.selfM === v ? '' : null }, t)));
      const selfRow = h('div', { class: 'row wl-side-ctl', style: 'gap:6px;align-items:center;flex-wrap:wrap;border-inline-start:6px solid #222' }, h('b', { class: 'small' }, 'קרובים מאותה רשימה:'), selfSel);
      // (1.174) צבע הרשימה הראשית עצמה + צבע לפי מפקח עבודה
      const mc = h('input', { type: 'color', class: 'wl-color', value: mainCol(), title: 'צבע הסמנים של הרשימה הזו במפה', 'aria-label': 'צבע הסמנים של ' + (l.name || 'הרשימה'),
        onchange: () => { if (!okC(mc.value)) return; setF(l, 'mapColor', mc.value); persist(); drawSideCtl(); redraw(); } });
      const mainRow = h('div', { class: 'row wl-side-ctl', style: `gap:6px;align-items:center;flex-wrap:wrap;border-inline-start:6px solid ${mainCol()}` },
        mc, h('b', { class: 'small' }, (l === host ? 'הרשימה הזו: ' : 'המספרים על: ') + (l.name || 'רשימה')), okC(l.mapColor) ? h('button', { class: 'btn', style: 'min-height:36px', title: 'חזרה לירוק הרגיל', onclick: () => { setF(l, 'mapColor', undefined); persist(); drawSideCtl(); redraw(); } }, '↺ רגיל') : null, kabToggle(l));
      sideCtl.replaceChildren(...[mainRow, clashBox(), kabLegend()].filter(Boolean), selfRow, h('div', { class: 'small' }, SIDES.length > 1 ? `רשימות משניות (מוסדות קרובים, ${SIDES.length}):` : 'רשימה משנית (מוסדות קרובים):'),
        ...SIDES.map(sideRowCtl), ...(free.length ? [add] : []));
    }
    const sideBox = h('div', { class: 'stack' });
    function showNear(id, only) {
      const r0 = l.rows.find(x => x.id === id), groups = nearOf(id).filter(x => !only || x.S === only);
      const pk = g => g ? g.lat.toFixed(5) + ',' + g.lon.toFixed(5) : '', k0 = pk(geo.get(id));
      const here = vis().map(x => l.rows.find(r => r.id === x)).filter(r => r && !r.deleted && (r.id === id || (k0 && geo.get(r.id) && sameSpot(geo.get(id), geo.get(r.id)))));
      const close = () => ov.remove();
      const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) close(); } },
        h('div', { class: 'card stack', style: 'max-width:560px;width:96%' },
          h('h2', { style: 'margin:0;font-size:20px' }, `קרובים ל${label(r0).name}`),
          // (1.148, ori) קודם כל המוסדות של הרשימה הראשית שעל אותה נקודה במפה (אותו מספר), ואחריהם הקרובים מהרשימות המשניות
          h('div', { class: 'stack', style: 'gap:6px;border-inline-start:6px solid var(--accent);padding-inline-start:8px' },
            h('div', { class: 'muted small' }, here.length > 1 ? `ברשימה "${l.name || 'הראשית'}", ${here.length} מוסדות בנקודה הזו במפה` : `ברשימה "${l.name || 'הראשית'}"`),
            ...here.map(r => { const lb = label(r), mt = metaIn(l, r), n = ix(r.id) + 1; return h('div', { class: 'wl-stop' },
              h('div', { style: 'flex:1;min-width:0' }, h('b', {}, (n ? n + '. ' : '') + lb.name + (done(r) ? ' ✓' : '')), srcTag(l.name || 'ראשית', 'background:var(--accent);color:var(--accent-ink)'), flagBadge(r, h), linkBadge(r, h), mt ? h('div', { class: 'small' }, mt) : null, h('div', { class: 'muted small' }, lb.addr)),
              flagBtn(l, r, close),
              h('button', { class: 'btn', onclick: () => { close(); jumpTo(r.id); } }, 'במפה'),
              h('button', { class: 'btn primary', onclick: () => { close(); openRow(l, r); } }, 'פתח סקר')); })),
          ...groups.map(({ S, rs }) => h('div', { class: 'stack', style: `gap:6px;border-inline-start:6px solid ${colOf(S)};padding-inline-start:8px` },
            h('div', { class: 'muted small' }, S.self ? `תחנות קרובות מאותה רשימה "${l.name || 'הראשית'}", עד ${mOf(S)} מ' מהתחנה` : S.other ? `${kabName(S.k)} (בלי מספרים עכשיו), עד ${mOf(S)} מ' מהתחנה` : `מהרשימה "${S.L.name}", עד ${mOf(S)} מ' מהתחנה`),
            ...rs.map(r => { const lb = labelIn(S.L, r), d = Math.round(km(geo.get(id), S.geo.get(r.id)) * 1000), n = S.self ? ix(r.id) + 1 : 0; return h('div', { class: 'wl-stop side', style: `border-color:${colOf(S)}` },
              h('div', { style: 'flex:1;min-width:0' }, h('b', {}, (n ? n + '. ' : '') + lb.name + (S.self && done(r) ? ' ✓' : '')), srcTag(S.self ? (l.name || 'ראשית') : S.other ? kabName(keyOfId(r.id)) : (S.L.name || 'רשימה'), S.self ? 'background:var(--accent);color:var(--accent-ink)' : chipCss(S)), flagBadge(r, h), linkBadge(r, h), metaIn(S.L, r) ? h('div', { class: 'small' }, metaIn(S.L, r)) : null, h('div', { class: 'muted small' }, lb.addr + (d < 15 ? ' · באותו מקום' : ` · ${d} מ'`))),
              flagBtn(S.L, r, close),
              h('button', { class: 'btn', onclick: () => { close(); S.self ? jumpTo(r.id) : jumpSide(S, r.id); } }, 'במפה'),
              h('button', { class: 'btn primary', onclick: () => { close(); S.self ? openRow(l, r) : openIn(S, r); } }, 'פתח סקר')); }))),
          only && nearOf(id).length > 1 ? h('button', { class: 'btn', onclick: () => { close(); showNear(id); } }, 'הצג קרובים מכל הרשימות') : null,
          h('button', { class: 'btn', onclick: close }, 'סגור')));
      document.body.append(ov);
    }
    function drawSide() {
      const opened = new Set([...sideBox.querySelectorAll('details[open]')].map(d => d.dataset.sid));
      // (1.269.1) גם מפקחי העבודה האחרים (OTHS) מקבלים כאן קבוצה כמו רשימה משנית: הקרובים, הלא מאותרים וכל המוסדות שלהם
      const GS = [...OTHS, ...SIDES], keyS = S => S.other ? 'k:' + S.k : S.L.id;
      const nearIds = new Map(GS.map(S => [S, new Set()]));
      vis().forEach(id => nearOf(id).forEach(({ S, rs }) => { const ns = nearIds.get(S); if (ns) rs.forEach(r => ns.add(r.id)); }));
      // (1.144) replaceChildren כותב null כטקסט: רק כשיש מה להציג
      sideBox.replaceChildren(...GS.map(S => {
        const rs = rowsOf(S), C = colOf(S), near = nearIds.get(S);
        const bad = rs.filter(r => !S.geo.get(r.id) || S.geo.get(r.id).approx);
        const row = r => { const lb = labelIn(S.L, r), g = S.geo.get(r.id); return h('div', { class: 'wl-stop side', style: `border-color:${C}` },
          h('div', { class: 'wl-stop-go', style: 'flex:1;min-width:0', role: 'button', tabindex: '0', title: 'הצג במפה', onclick: () => jumpSide(S, r.id) }, h('b', {}, lb.name), flagBadge(r, h), linkBadge(r, h), near.has(r.id) ? h('span', { class: 'wl-badge near', style: `margin-inline-start:6px;${chipCss(S)}` }, 'קרוב לתחנה') : null,
            h('div', { class: 'muted small' }, lb.addr + (g ? (g.manual ? ' · מיקום שתיקנת' : g.approx ? ' · ' + approxTxt(g) : '') : S.geo.has(r.id) ? ' · לא נמצא במפה, לחץ 📍' : ' · מאתר…'))),
          h('button', { class: 'icon-btn', title: 'תקן מיקום במפה', 'aria-label': 'תקן מיקום', onclick: () => fixLoc(r, S) }, '📍'),
          flagBtn(S.L, r),
          h('button', { class: 'btn', onclick: () => openIn(S, r) }, 'פתח סקר')); };
        return h('div', { class: 'stack', style: `border-inline-start:6px solid ${C};padding-inline-start:10px` },
          h('b', {}, `${S.other ? 'רשימת משנה' : S.home ? 'הרשימה הראשית' : 'רשימה משנית'}: ${S.other ? kabName(S.k) : S.L.name} (${rs.length} מוסדות, ${near.size} קרובים לתחנות במסלול, עד ${mOf(S)} מ')`),
          ...(bad.length ? [h('div', { class: 'small', style: 'color:#8a5200' }, `${bad.length} מוסדות לא אותרו או במיקום משוער. תקן אותם עם 📍:`)] : []),
          ...bad.map(row),
          h('details', { open: opened.has(keyS(S)) ? true : null, 'data-sid': keyS(S) }, h('summary', { class: 'small', style: 'cursor:pointer' }, 'כל המוסדות ב' + (S.other ? kabName(S.k) : 'רשימה ' + S.L.name)), h('div', { class: 'stack', style: 'margin-top:8px' }, ...rs.filter(r => !bad.includes(r)).map(row))));
      }));
    }
    function jumpSide(S, id) {
      const mk = S.pins.get(id);
      if (!map || !mk) { ui.toast('המוסד הזה עוד לא אותר במפה. לחץ 📍 כדי לסמן אותו', 3500); return; }
      userMoved = true; mapEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      map.setView(mk.getLatLng(), Math.max(map.getZoom(), 17));
      mk._one = (mk._all || []).find(m => m.side === S && m.r.id === id) || null;
      mk.openPopup();
    }
    // (1.197, ori) כמה מוסדות באותה כתובת (עד SAME_M מטר זה מזה): סיכה אחת, ולחיצה עליה מציגה את כולם, מכל הרשימות ומפקחי העבודה
    const sideTag = m => m.side.other ? kabName(keyOfId(m.r.id)) : (m.side.home ? 'ראשית: ' : 'משנית: ') + (m.side.L.name || 'רשימה');
    // חלון של מוסד אחד מרשימה משנית / ממפקח עבודה אחר
    function sidePop(m, mk) {
      const { side: S, r, g } = m, lb = labelIn(S.L, r), C0 = colOf(S), kk = pinKab(S.L, r);
      return h('div', { class: 'wl-popup', dir: 'rtl' },
        h('b', {}, lb.name), h('div', {}, lb.addr), h('div', { class: 'small', style: `color:${C0};font-weight:700` }, S.other ? 'רשימת משנה: ' + kabName(S.k) + ' · בלי מספר עכשיו (המספרים על ' + kabName(fk) + ')' : (S.home ? 'הרשימה הראשית: ' : 'רשימה משנית: ') + S.L.name + (kk ? ' · מפקח עבודה ' + (kix.names.get(kk) || kk) : '')), flagBadge(r, h), linkBadge(r, h), g.approx ? h('i', {}, approxTxt(g)) : null,
        h('div', { class: 'row', style: 'gap:8px;align-items:center;margin-top:6px;flex-wrap:wrap' },
          h('button', { class: 'btn primary', onclick: () => { map.closePopup(); openIn(S, r); } }, 'פתח סקר'),
          flagBtn(S.L, r, () => map.closePopup()), assignBtn(r, () => map.closePopup()),
          h('button', { class: 'btn', onclick: () => { map.closePopup(); fixLoc(r, S); } }, '📍 תקן מיקום'),
          h('a', { class: 'btn', href: gNav(g, lb.addr), target: '_blank', rel: 'noopener' }, '🚗 נווט בגוגל מפות')),
        h('div', { class: 'muted small' }, g.manual ? 'מיקום שתיקנת ביד' : 'אפשר גם להזיז: לחיצה ארוכה על הנקודה ואז גרירה'),
        backAll(mk));
    }
    // כפתור חזרה מחלון של מוסד אחד לרשימת כל המוסדות בנקודה
    const backAll = mk => mk && mk._all && mk._all.length > 1 ? h('button', { class: 'btn', style: 'margin-top:6px', onclick: e => { e.stopPropagation(); setTimeout(() => { mk._one = null; mk.setPopupContent(mk._pop()); }, 0); } }, `↩ כל ${mk._all.length} המוסדות בכתובת הזו`) : null;
    // שורה של מוסד מרשימה משנית / מפקח עבודה אחר בחלון "N מוסדות באותה כתובת"
    function sideItem(m, mk) {
      const { side: S, r } = m, lb = labelIn(S.L, r), mt = metaIn(S.L, r), C = colOf(S);
      const one = e => { e.stopPropagation(); setTimeout(() => { mk._one = m; mk.setPopupContent(mk._pop()); }, 0); };
      return h('div', { class: 'wl-stop wl-pop-item', style: 'margin-top:6px' },
        h('div', { style: 'flex:1;min-width:0' }, h('b', {}, lb.name + (sideDone(r) ? ' ✓' : '')), srcTag(sideTag(m), `background:${C};color:${textOn(C)}`), flagBadge(r, h), linkBadge(r, h),
          mt ? h('div', { class: 'small' }, mt) : null, h('div', { class: 'muted small' }, lb.addr + (m.d ? ` · ${m.d} מ'` : ''))),
        h('div', { class: 'stack', style: 'gap:4px' },
          h('button', { class: 'btn primary', onclick: e => { e.stopPropagation(); map.closePopup(); openIn(S, r); } }, 'פתח סקר'),
          flagBtn(S.L, r, () => map.closePopup()),
          h('button', { class: 'btn', title: 'תיקון מיקום, ניווט ועוד', onclick: one }, 'עוד…')));
    }
    // מוסדות הרשימות המשניות / מפקחי העבודה האחרים שיש להם מיקום: [{ side, r, g, id }]
    const sideItems = () => map ? PLAIN().flatMap(S => rowsOf(S).map(r => ({ side: S, r, g: S.geo.get(r.id), id: r.id })).filter(m => m.g)) : [];
    function drawSidePins(cls) {
      for (const S of PLAIN()) S.pins.clear();
      if (!map) return;
      for (const all of cls) {
        const m0 = all[0], { side: S, r, g } = m0, C0 = colOf(S);
        // (1.174) צבע לפי מפקח עבודה: המילוי בצבע מפקח העבודה והמסגרת בצבע הרשימה
        // (1.269) תחנה ממפקח עבודה אחר: כמו רשימה משנית, בצבע מפקח העבודה שלה
        const kk = pinKab(S.L, r), C = (kk && kabCol(kk)) || C0, bord = kk || S.other ? `border:2.5px solid ${C0};` : '';
        // מיקום משוער: מסגרת מקווקוות וסימן שאלה (הצבע נשאר של הרשימה)
        const ck = all.some(m => isCheck(m.r)), n = all.length;
        const cnt = n > 1 ? `<i class="wl-cnt">${n}</i>` : '';
        const mk = L.marker([g.lat, g.lon], { zIndexOffset: ck ? 200 : -500, icon: L.divIcon({ className: 'wl-pin side' + (g.approx ? ' approx' : '') + (ck ? ' check' : '') + (n > 1 ? ' multi' : ''), html: (ck ? `<span class="wl-sp" style="border-color:${C}">!</span>` : `<span class="wl-sp" style="background:${C};color:${textOn(C)};${bord}">${g.approx ? '?' : '+'}</span>`) + cnt, iconSize: [22, 22], iconAnchor: [11, 11] }) });
        if (all.every(m => m.g.src !== 'gps')) holdDrag(mk);
        mk.addTo(layer);
        mk._all = all; mk._one = null;
        mk._pop = () => mk._one || n === 1 ? sidePop(mk._one || m0, mk) : h('div', { class: 'wl-popup', dir: 'rtl' },
          h('b', {}, `${n} מוסדות באותה כתובת`), h('div', {}, labelIn(S.L, r).addr), h('div', { class: 'muted small' }, 'בחר מוסד כדי לפתוח את הסקר שלו:'),
          ...all.map(m => sideItem(m, mk)),
          h('div', { class: 'muted small', style: 'margin-top:6px' }, 'לחיצה ארוכה וגרירת הנקודה מזיזה את כולם יחד'));
        mk.bindPopup(() => mk._pop(), { minWidth: 220, maxWidth: 360 })
          .on('popupclose', () => { mk._one = null; })
          .on('dragend', e => { const p = e.target.getLatLng(); all.forEach(m => setManual(m.r, { lat: p.lat, lon: p.lng }, null, m.side)); ui.toast(n > 1 ? `המיקום של ${n} המוסדות עודכן` : 'המיקום של ' + labelIn(S.L, r).name + ' עודכן', 2500); });
        all.forEach(m => m.side.pins.set(m.r.id, mk));
      }
    }
    // (1.194, ori) "מספרים על": איזו רשימה (ראשית / משנית) ואיזה מפקח עבודה מקבלים עכשיו את מספרי הסדר
    function focusCtl() {
      const parts = [];
      const lists = [host, ...host.sides.map(c => allLists.find(x => x.id === c.id)).filter(Boolean)];
      // (1.269, ori) בחירה אחת "מספרי סדר על": הרשימה הראשית כולה, כל מפקח עבודה שלה (רשימות משנה, kabatSubs / kabatNum) או רשימה משנית.
      // מפקח עבודה = host.numKabat, רשימה משנית = host.numList. המספרים, הסידור האוטומטי ו"לא במסלול" הולכים רק לפי מה שנבחר
      const hostKab = (kabatRule(host, 'kabatNum') || kabatSubsOn(host)) && kabatCapable(host, kix);
      const kcnt = new Map();
      if (hostKab) for (const id of host.route || []) { const r = host.rows.find(x => x.id === id); if (!r || r.deleted || gone(r)) continue; const k = rowKabatKey(host, r, kix) || NO_KAB; kcnt.set(k, (kcnt.get(k) || 0) + 1); }
      const ks = [...kcnt.keys()].filter(k => k !== NO_KAB).sort((a, b) => (kix.names.get(a) || a).localeCompare(kix.names.get(b) || b, 'he'));
      if (ks.length && kcnt.has(NO_KAB)) ks.push(NO_KAB);
      if (host.numKabat != null && hostKab && !ks.includes(host.numKabat)) ks.push(host.numKabat);
      const curV = l !== host ? l.id : fk != null ? 'k:' + fk : host.id;
      if (lists.length > 1 || ks.length) {
        const sel = h('select', { class: 'in', style: 'width:auto;min-height:40px;max-width:300px', 'aria-label': 'איזו רשימה מקבלת את מספרי הסדר', onchange: async () => {
            const v = sel.value;
            if (v.startsWith('k:')) { host.numKabat = v.slice(2); delete host.numList; }
            else { delete host.numKabat; if (v === host.id) delete host.numList; else host.numList = v; }
            await save(host); renderRoute(host); } },
          h('option', { value: host.id, selected: curV === host.id ? '' : null }, ks.length ? `כל המפקחים (${(host.route || []).length})` : 'הרשימה הראשית: ' + (host.name || 'רשימה')),
          ks.length ? h('optgroup', { label: kabatSubsOn(host) ? 'רשימות משנה לפי מפקח עבודה' : 'מפקח עבודה' },
            ...ks.map(k => h('option', { value: 'k:' + k, selected: curV === 'k:' + k ? '' : null }, `${k === NO_KAB ? 'ללא מפקח עבודה' : 'מפקח עבודה ' + (kix.names.get(k) || k)} (${kcnt.get(k) || 0})`))) : null,
          lists.length > 1 ? h('optgroup', { label: 'רשימות משניות' }, ...lists.slice(1).map(L => h('option', { value: L.id, selected: curV === L.id ? '' : null }, 'משנית: ' + (L.name || 'רשימה')))) : null);
        const kc = fk != null && fk !== NO_KAB && kabCol(fk);
        parts.push(h('label', { class: 'row small', style: 'gap:6px;align-items:center;flex-wrap:wrap' + (kc ? `;border-inline-start:6px solid ${kc};padding-inline-start:6px` : '') }, h('b', {}, ks.length ? '👷 עובדים על מפקח עבודה:' : '🔢 מספרי סדר על:'), sel));
        // (1.280.1, ori לא מצא את הבחירה: כשהיא על כל הרשימה לא היה כתוב שבוחרים כאן מפקח)
        if (ks.length && curV === host.id) parts.push(h('div', { class: 'muted small' }, 'בחר מפקח: רק התחנות שלו ימוספרו ויסודרו, וכל השאר יופיעו כמו רשימות משניות בצבעים שלהם.'));
      }
      if (l !== host) parts.push(h('div', { class: 'muted small' }, `המספרים והסידור האוטומטי עכשיו על "${l.name || 'רשימה'}". "${host.name || 'הרשימה הראשית'}" מופיעה במפה בנקודות + כמו רשימה משנית.`));
      if (fk != null) parts.push(h('div', { class: 'muted small' }, `ממוספרות ומסודרות רק ${seq().length} התחנות של ${kabName(fk)}. שאר מפקחי העבודה מופיעים כמו רשימות משניות: בצבע שלהם, בנקודות + בלי מספר, ותחנה שיש לידה כזו מקבלת טבעת בצבע שלהם.`));
      return parts.length ? h('div', { class: 'stack wl-focus', style: 'gap:6px;padding:8px 10px;border-radius:10px;border:1px solid var(--line, #ccc)' }, ...parts) : null;
    }
    const status = h('div', { class: 'muted small', role: 'status' });
    const listBox = h('div', { class: 'stack wl-route-list' });
    // (1.147, ori) ליד "סדר אוטומטי": כמה מוסדות עוד נשאר לאתר מתוך כמה, לרשימה הראשית ולכל רשימה משנית
    const geoCount = h('div', { class: 'row small wl-geo-count', role: 'status', style: 'gap:6px;flex-wrap:wrap;align-items:center' });
    function showGeoCount() {
      const one = (name, ids, gm, css) => {
        const tot = ids.length, tried = ids.filter(id => gm.has(id)).length, found = ids.filter(id => gm.get(id)).length, left = tot - tried;
        const txt = left ? `📍 ${name}נשארו לאתר ${left} מתוך ${tot}` : found === tot ? `✓ ${name}כל ${tot} המוסדות אותרו` : `✓ ${name}אותרו ${found} מתוך ${tot}, ${tot - found} לא נמצאו`;
        return h('span', { class: 'wl-badge' + (left ? ' busy' : ''), style: css || '' }, txt);
      };
      const named = SIDES.length > 0;
      geoCount.replaceChildren(
        one(named ? (l.name || 'ראשית') + ': ' : '', l.route.filter(id => l.rows.some(r => r.id === id && !r.deleted)), geo),
        ...SIDES.map(S => one((S.L.name || 'רשימה') + ': ', rowsOf(S).map(r => r.id), S.geo, chipCss(S))));
    }
    const outBox = h('div', { class: 'stack' });
    const mapEl = h('div', { class: 'wl-mapview' });
    // נקודת התחלה לסידור האוטומטי ולקישור לגוגל מפות: בלי / המיקום שלי / כתובת שבוחרים (נשמר ברשימה)
    l.start = l.start || { mode: 'none', addr: '' };
    const startSel = h('select', { class: 'in', style: 'width:auto;min-height:40px', 'aria-label': 'נקודת התחלה', onchange: () => { l.start.mode = startSel.value; startWrap.hidden = startPick.hidden = startSel.value !== 'addr'; persist(); redraw(); if (startSel.value === 'addr') startAddr.focus(); } },
      [['none', 'בלי נקודת התחלה (מצפון לדרום)'], ['me', 'מהמיקום שלי (GPS)'], ['addr', 'מכתובת שאני בוחר…']].map(([v, t]) => h('option', { value: v, selected: l.start.mode === v ? '' : null }, t)));
    const startAddr = h('input', { class: 'in', style: 'min-width:200px', value: l.start.addr || '', placeholder: 'למשל: עינב, או רחוב ועיר', onchange: async () => {
      l.start.addr = clean(startAddr.value); delete l.start.geo; persist();
      const recent = (await DB.getKV('wlStarts', [])) || [];
      if (l.start.addr) DB.setKV('wlStarts', [l.start.addr, ...recent.filter(x => x !== l.start.addr)].slice(0, 12));
      redraw();
    } });
    const startWrap = ui.suggestCombo(startAddr, () => startRecent, { arrow: true });
    let startRecent = (await DB.getKV('wlStarts', [])) || [];
    startWrap.hidden = l.start.mode !== 'addr';
    const startPick = h('button', { class: 'btn', title: 'לחץ ואז לחץ על המפה במקום שממנו יוצאים', onclick: () => {
      l.start.addr = clean(startAddr.value) || 'נקודה במפה'; startAddr.value = l.start.addr;
      pickOnMap('לחץ על המפה במקום שממנו אתה יוצא', ll => { l.start.geo = { lat: ll.lat, lon: ll.lng, key: l.start.addr, manual: true }; persist(); redraw(); ui.toast('נקודת ההתחלה נשמרה', 2500); });
    } }, '📍 סמן במפה');
    startPick.hidden = l.start.mode !== 'addr';
    async function startPoint() {
      if (l.start.mode === 'me') {
        // לסידור מסלול מספיק מיקום גס: המיקום האחרון מה-GPS המשותף (עד 2 דקות), אחרת עד 8 שניות
        const p = me || (window.Geo && (Geo.last(120000) || await Geo.get({ good: 100, ok: 1000, settle: 2000, timeout: 8000 })));
        if (!p) ui.toast('המיקום שלך לא זמין, המסלול מסודר מצפון לדרום', 3500);
        return p;
      }
      if (l.start.mode === 'addr' && l.start.addr) {
        if (l.start.geo && l.start.geo.key === l.start.addr) return l.start.geo;
        const g = await geocode(l.start.addr).catch(() => null);
        if (!g) { ui.toast(`לא מצאתי במפה את "${l.start.addr}". נסה לכתוב גם עיר, או לחץ "📍 סמן במפה" ובחר את המקום`, 6000); return null; }
        l.start.geo = { lat: g.lat, lon: g.lon, key: l.start.addr }; persist();
        return l.start.geo;
      }
      return null;
    }
    // (1.223, ori) במקום קישורי גוגל מפות לחלקי המסלול (1 מ-32…): חיפוש מוסד, כמו החיפוש בטבלה. לחיצה על תוצאה מביאה אותו במפה ופותחת אותו
    // מחפש בתחנות המסלול, ברשימה הראשית וברשימות המשניות: שם, כתובת, סמל, מנהל וכל תא בשורה
    const normQ = v => clean(v).toLowerCase().replace(/["'׳״`]/g, '');
    const linksBox = h('div', { class: 'stack wl-route-find', style: 'gap:6px' });
    {
      const q = h('input', { class: 'in wl-search', type: 'search', placeholder: '🔎 חיפוש מוסד במסלול ובמפה (שם, כתובת, סמל, מנהל…)', 'aria-label': 'חיפוש מוסד במסלול', style: 'flex:1;min-width:200px' });
      const res = h('div', { class: 'stack', style: 'gap:6px' });
      const hay = (L, r) => normQ([labelIn(L, r).name, labelIn(L, r).addr, metaIn(L, r), ...Object.values(r.cells || {})].join(' '));
      const find = () => {
        const words = normQ(q.value).split(' ').filter(Boolean);
        if (!words.length) { res.replaceChildren(); return; }
        const hit = (L, r) => { const t = hay(L, r); return words.every(w => t.includes(w)); };
        const out = [], seen = new Set();
        // תחנות המסלול (גם של מפקח עבודה אחר כשהמספרים על מפקח עבודה אחד)
        for (const id of l.route) {
          const r = l.rows.find(x => x.id === id);
          if (!r || r.deleted || seen.has(r.id) || !hit(l, r)) continue;
          seen.add(r.id); out.push({ L: l, r, n: inFocus(id) ? ix(id) + 1 : 0, go: () => !inFocus(id) && othOf(id) ? jumpSide(othOf(id), id) : jumpTo(id), tag: l.name || 'הרשימה' });
        }
        for (const S of SIDES) for (const r of rowsOf(S)) {
          if (out.length >= 40) break;
          if (!hit(S.L, r)) continue;
          out.push({ L: S.L, r, n: 0, go: () => jumpSide(S, r.id), tag: S.L.name || 'רשימה', css: chipCss(S) });
        }
        // מהרשימה הזו אבל לא במסלול: אין סיכה במפה
        for (const r of live()) {
          if (out.length >= 40) break;
          if (seen.has(r.id) || gone(r) || !hit(l, r)) continue;
          seen.add(r.id); out.push({ L: l, r, n: 0, off: true, tag: l.name || 'הרשימה' });
        }
        res.replaceChildren(...(out.length ? out.slice(0, 30).map(o => {
          const lb = labelIn(o.L, o.r), mt = metaIn(o.L, o.r);
          const go = () => { if (o.off) { ui.toast('המוסד הזה לא במסלול ולכן אין לו סיכה במפה. אפשר להוסיף אותו מ"לא במסלול" למטה', 4500); return; } o.go(); };
          return h('div', { class: 'wl-stop' + (o.off ? ' out' : ''), role: 'button', tabindex: '0', style: 'cursor:pointer', onclick: go, onkeydown: e => { if (e.key === 'Enter') go(); } },
            h('div', { style: 'flex:1;min-width:0' }, h('b', {}, (o.n ? o.n + '. ' : '') + lb.name), SIDES.length ? srcTag(o.tag, o.css || 'background:var(--accent);color:var(--accent-ink)') : null,
              mt ? h('div', { class: 'small' }, mt) : null, h('div', { class: 'muted small' }, lb.addr + (o.off ? ' · לא במסלול' : ''))),
            o.off ? null : h('span', { class: 'small muted' }, '📍 במפה'));
        }) : [h('div', { class: 'muted small' }, 'לא נמצא מוסד מתאים')]));
      };
      q.addEventListener('input', find);
      q.addEventListener('keydown', e => { if (e.key === 'Enter') { const f = res.querySelector('.wl-stop:not(.out)'); if (f) f.click(); } });
      linksBox.append(h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, q,
        h('button', { class: 'btn', title: 'קובץ CSV עם כל התחנות ממוספרות, לייבוא ל-Google My Maps (המפות שלי)', onclick: () => exportMyMaps() }, '⬇ כל התחנות ל-Google My Maps')), res);
    }
    let map = null, layer = null, pickAfter = null, userMoved = false, extras = null;
    const persist = () => l === host ? save(l) : Promise.all([save(l), save(host)]);
    // (1.157, ori) מי שפתח לה מפה משלה היא רשימה ראשית: כפתור המפה במסך הרשימות יופיע לה גם אם היא משויכת כמשנית לרשימה אחרת
    if (!host.mapAt) { host.mapAt = Date.now(); save(host); }
    // יום עבודה שנבחר (עמודת "יום"): במפה, ברשימה ובקישורים רק התחנות שלו. המספרים נשארים לפי המסלול כולו
    const dc = dayCol(l), days = daysOf(l);
    let day = null;
    try { day = days.includes(sessionStorage.getItem('wlDay:' + l.id)) ? sessionStorage.getItem('wlDay:' + l.id) : null; } catch (_) {}
    const vis = () => day && dc ? seq().filter(id => { const r = l.rows.find(x => x.id === id); return r && clean(r.cells[dc.id]) === day; }) : seq();
    const dayBox = h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;align-items:center' });
    const drawDays = () => dayBox.replaceChildren(...(days.length > 1 ? [h('span', { class: 'small muted' }, 'יום:'),
      ...[null, ...days].map(d => h('button', { class: 'chip' + (day === d ? ' on' : ''), onclick: () => {
        day = d; try { sessionStorage.setItem('wlDay:' + l.id, d || ''); } catch (_) {}
        drawDays(); redraw();
      } }, d || 'כל הימים'))] : []));
        // ori (1.202): ניווט מהנקודה במפה פותח את גוגל מפות ישר בניווט (במקום וייז)
    const gNav = (g, addr) => 'https://www.google.com/maps/dir/?api=1&travelmode=driving&dir_action=navigate&destination=' + (g && (g.src === 'gps' || g.manual) ? `${(+g.lat).toFixed(6)},${(+g.lon).toFixed(6)}` : encodeURIComponent(addr));
    const gNavUrl = r => gNav(geo.get(r.id), label(r).addr);
    const stopOf = r => { const g = geo.get(r.id); return g && (g.src === 'gps' || g.manual) ? `${g.lat.toFixed(6)},${g.lon.toFixed(6)}` : label(r).addr; };
    // תיקון מיקום ביד: לחיצה במפה / גרירה / חיפוש כתובת אחרת. נשמר בשורה (manual) ולא נדרס באיתור הבא
    let pickLoc = null;
    function pickOnMap(msg, fn) {
      if (!map) { ui.toast('המפה לא נטענה', 3000); return; }
      pickLoc = fn; mapEl.classList.add('picking');
      mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      ui.toast(msg, 5000);
    }
    // S: רשימה משנית ({ L, geo }); בלי S: הרשימה של המסלול
    // (1.170) מיקום שתוקן עובר לאותו מוסד ברשימות האחרות, וגם הסיכות שלהן במפה הזו מתעדכנות
    async function mirrorHere(LL, rows) {
      let n = 0;
      for (const r of rows) for (const p of await mirrorGeo(LL, r).catch(() => [])) {
        n++;
        if (p.L.id === l.id) geo.set(p.r.id, p.r.geo);
        for (const S of SIDES) if (S.L.id === p.L.id) S.geo.set(p.r.id, p.r.geo);
      }
      if (n) { ui.toast(`המיקום עודכן גם ב-${n} ${n > 1 ? 'שורות' : 'שורה'} של אותו מוסד ברשימות האחרות`, 3000); redraw(); }
    }
    function setManual(r, p, q, S) {
      r.geo = { lat: p.lat, lon: p.lon, key: (r.geo && r.geo.key) || '', manual: true, at: Date.now() };
      if (q) r.geo.q = q;
      r.u = Date.now(); (S ? S.geo : geo).set(r.id, r.geo);
      // (1.139.1) שאר השורות באותה כתובת בדיוק (כמה גנים במתחם אחד) עוברות יחד, אם לא תוקנו ביד בעצמן ואין להן נ"צ מעצים
      const LL = S ? S.L : l, G = S ? S.geo : geo, ak = x => { const v = valuesOf(LL, x); return norm(v.street) + '|' + norm(v.city); }, k = ak(r);
      let n = 0;
      if (norm(valuesOf(LL, r).street)) for (const x of LL.rows) if (x !== r && !x.deleted && !(x.geo && (x.geo.manual || x.geo.src === 'gps')) && !(G.get(x.id) && G.get(x.id).src === 'gps') && ak(x) === k) {
        x.geo = { lat: p.lat, lon: p.lon, key: (x.geo && x.geo.key) || '', manual: true, at: Date.now() }; if (q) x.geo.q = q; x.u = Date.now(); G.set(x.id, x.geo); n++; }
      if (n) ui.toast(`המיקום עודכן גם ל-${n} שורות נוספות באותה כתובת`, 3500);
      save(LL); redraw();
      mirrorHere(LL, [r]);
    }
    function fixLoc(r, S) {
      const LL = S ? S.L : l, G = S ? S.geo : geo;
      const lb = labelIn(LL, r), g = G.get(r.id);
      const q = h('input', { class: 'in', type: 'search', value: (r.geo && r.geo.q) || lb.addr, style: 'flex:1;min-width:180px', placeholder: 'רחוב ומספר, עיר' });
      const msg = h('div', { class: 'muted small' }, 'כתוב את הכתובת אחרת (עם יוד / בלי יוד, שם חדש של הרחוב, שם מקום) ולחץ חפש, או סמן את המקום במפה.');
      const close = () => ov.remove();
      const search = async () => {
        const t = clean(q.value); if (!t) return;
        msg.textContent = 'מחפש…';
        try {
          const p = await geocode(t);
          if (!p) { msg.textContent = `לא מצאתי את "${t}". נסה לכתוב אחרת, או סמן במפה.`; return; }
          const use = () => { close(); setManual(r, p, t, S);
            if (map) { userMoved = true; map.setView([p.lat, p.lon], 17); }
            ui.toast('נמצא. אם הנקודה לא בדיוק במקום, לחץ עליה לחיצה ארוכה וגרור', 4000); };
          // התוצאה לא מכילה את כל מה שכתבת (רחוב אחר / בלי מספר): לא מזיזים לבד, מראים מה נמצא ואתה מחליט
          if (!p.fit) { msg.textContent = ''; msg.append(`לא מצאתי בדיוק את "${t}". הכי קרוב שנמצא: "${clean(p.label) || 'בלי שם'}". אם זה לא המקום, נסה כתיב אחר או סמן במפה. `,
            h('button', { class: 'btn', onclick: use }, 'השתמש בזה בכל זאת')); return; }
          use();
        } catch (e) { msg.textContent = e.message + '. אפשר לסמן במפה.'; }
      };
      q.addEventListener('keydown', e => { if (e.key === 'Enter') search(); });
      const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) close(); } },
        h('div', { class: 'card stack', style: 'max-width:560px;width:96%' },
          h('h2', { style: 'margin:0;font-size:20px' }, '📍 מיקום של ' + lb.name),
          h('div', { class: 'muted small' }, 'בטבלה: ' + (lb.addr || '—') + (g ? (g.manual ? ' · כרגע: מיקום שתיקנת' : g.approx ? ' · כרגע: ' + approxTxt(g) : '') : ' · כרגע: לא נמצא')),
          h('div', { class: 'row', style: 'gap:8px' }, q, h('button', { class: 'btn primary', onclick: search }, '🔎 חפש')),
          msg,
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
            // מיקום משוער שבדקת במפה והוא נכון: מאשרים, והוא נשמר כמיקום שלך (גם לשאר המוסדות באותה כתובת)
            g && g.approx && !g.manual && g.note !== 'מרכז העיר' ? h('button', { class: 'btn primary', onclick: () => {
              close();
              const same = LL.rows.filter(x => !x.deleted && x.geo && x.geo.key === g.key && x.geo.approx && !x.geo.manual);
              (same.length ? same : [r]).forEach(x => setManual(x, g, null, S));
              ui.toast(same.length > 1 ? `המיקום אושר ל-${same.length} מוסדות באותה כתובת` : 'המיקום אושר', 2500);
            } }, '✓ המיקום נכון') : null,
            h('button', { class: 'btn', onclick: () => { close(); pickOnMap('לחץ על המפה במקום של ' + lb.name, ll => { setManual(r, { lat: ll.lat, lon: ll.lng }, null, S); ui.toast('המיקום נשמר', 2500); }); } }, '👆 סמן במפה'),
            r.geo && r.geo.manual ? h('button', { class: 'btn', onclick: async () => { close(); delete r.geo; G.delete(r.id); r.u = Date.now(); try { const g2 = await locate(LL, r, local); G.set(r.id, g2 || null); } catch (e) { ui.toast(e.message, 4000); } save(LL); redraw(); } }, '↩ חזור לאיתור האוטומטי') : null,
            h('button', { class: 'btn', onclick: close }, 'ביטול'))));
      document.body.append(ov);
      q.focus(); q.select();
    }
    // סיכות המפה לפי תחנה, לקפיצה מהרשימה; pinDraws: ציור מחדש של הסיכות כשהזום משתנה
    const pinOf = new Map();
    let pinDraws = [], hlPin = null, zoomBand = null;
    function jumpTo(id) {
      const mk = pinOf.get(id);
      if (!map || !mk) { ui.toast(geo.get(id) ? 'המפה עוד לא מוכנה' : 'התחנה הזו עוד לא אותרה במפה. לחץ 📍 כדי לסמן אותה', 3500); return; }
      userMoved = true;
      mapEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      map.setView(mk.getLatLng(), Math.max(map.getZoom(), 17));
      hlPin = mk; pinDraws.forEach(f => f());
      mk._one = mk._grp.find(m => m.id === id) || null;
      mk.openPopup();
    }
    function drawMap() {
      if (!map || !window.L) return;
      if (layer) layer.remove();
      layer = L.layerGroup().addTo(map);
      const ll = [];
      if (l.start.mode === 'addr' && l.start.geo && l.start.geo.key === l.start.addr)
        holdDrag(L.marker([l.start.geo.lat, l.start.geo.lon], { icon: L.divIcon({ className: 'wl-pin start', html: '🏠', iconSize: [30, 30], iconAnchor: [15, 15] }) })).addTo(layer)
          .bindPopup('התחלה: ' + l.start.addr.replace(/</g, '&lt;') + '<br><i>לחיצה ארוכה ואז גרירה כדי לדייק</i>')
          .on('dragend', e => { const p = e.target.getLatLng(); l.start.geo = { lat: p.lat, lon: p.lng, key: l.start.addr, manual: true }; persist(); redraw(); });
      // כמה מוסדות באותה כתובת: סיכה אחת. מרחוק המספר הראשון (ונקודה קטנה שמסמנת שיש עוד), ובקירוב כל המספרים (1-2)
      // (1.197) אותה נקודה = עד SAME_M מטר (גאוקודר אחר / תיקון ביד של אחד הזיזו מעט), ומוסדות של רשימות משניות / מפקחי עבודה אחרים שם נכנסים לאותה סיכה
      const groups = [];
      vis().forEach(id => {
        const r = l.rows.find(x => x.id === id), g = geo.get(id);
        if (!r || !g) return;
        let ms = groups.find(x => sameSpot(x[0].g, g));
        if (!ms) groups.push(ms = []);
        ms.push({ id, r, g, i: ix(id) });
        ll.push([g.lat, g.lon]);
      });
      const extraOf = new Map(), sideCl = [];
      for (const m of sideItems()) {
        const ms = groups.find(x => sameSpot(x[0].g, m.g));
        if (ms) { if (!extraOf.has(ms)) extraOf.set(ms, []); extraOf.get(ms).push(m); continue; }
        let c = sideCl.find(x => sameSpot(x[0].g, m.g));
        if (!c) sideCl.push(c = []);
        c.push(m);
      }
      // (1.246, ori: גן בהשומר 5 לא הופיע ליד השומר 21) מוסד מרשימה משנית שקרוב מאוד לתחנה (עד CLOSE_M) אבל לא באותה נקודה:
      // הסיכה הקטנה שלו מוסתרת מתחת לסיכה של התחנה, אז הוא מופיע גם בחלון של התחנה, עם המרחק (הסיכה שלו נשארת, וגרירה לא מזיזה אותו)
      const closeOf = new Map();
      for (const c of sideCl) for (const m of c) {
        let best = null, bd = CLOSE_M + 1;
        for (const ms of groups) { const g0 = ms[0].g; if (farOff(g0, m.g, CLOSE_M)) continue; const d = km(g0, m.g) * 1000; if (d < bd) { bd = d; best = ms; } }
        if (best) { if (!closeOf.has(best)) closeOf.set(best, []); closeOf.get(best).push(Object.assign({}, m, { d: Math.round(bd) })); }
      }
      pinOf.clear(); pinDraws = [];
      const popOf = (m, mk) => {
        const { id, r, g, i } = m, lb = label(r);
        const mv = pos => { if (moveInSeq(id, pos)) { persist(); map.closePopup(); redraw(); } };
        return h('div', { class: 'wl-popup', dir: 'rtl' },
          h('b', {}, `${i + 1}. ${lb.name}`), flagBadge(r, h), linkBadge(r, h), metaIn(l, r) ? h('div', { class: 'small' }, metaIn(l, r)) : null, h('div', {}, lb.addr), g.approx ? h('i', {}, approxTxt(g)) : null,
          h('div', { class: 'row', style: 'gap:6px;align-items:center;margin-top:6px' }, 'מקום בסדר:',
            rnumHere(id, () => { persist(); map.closePopup(); redraw(); }),
            h('button', { class: 'btn', title: 'מוקדם יותר', disabled: i === 0 ? true : null, onclick: () => mv(i) }, '↑'),
            h('button', { class: 'btn', title: 'מאוחר יותר', disabled: i === seq().length - 1 ? true : null, onclick: () => mv(i + 2) }, '↓'),
            h('button', { class: 'btn', title: 'שים אחרי התחנה שנבחרה קודם', onclick: () => { if (pickAfter && pickAfter !== id) { const k = ix(pickAfter); if (k < 0) { pickAfter = null; return; } mv(k + (k < i ? 2 : 1)); pickAfter = null; } else { pickAfter = id; ui.toast('עכשיו לחץ על התחנה שתבוא מיד אחרי זו, ובחר "שים אחרי…"', 3500); map.closePopup(); } } }, pickAfter && pickAfter !== id ? 'שים אחרי ' + label(l.rows.find(x => x.id === pickAfter)).name : '📌 מה בא אחרי זו?')),
          h('div', { class: 'row', style: 'gap:10px;align-items:center;margin-top:6px;flex-wrap:wrap' },
            // (1.146, ori) פתיחת הסקר ישר מהנקודה במפה, כמו "פתח סקר" בטבלה
            h('button', { class: 'btn primary', onclick: () => { map.closePopup(); openRow(l, r); } }, done(r) ? 'פתח סקר ✓' : 'פתח סקר'),
            h('button', { class: 'btn', onclick: () => { map.closePopup(); fixLoc(r); } }, '📍 תקן מיקום'),
            flagBtn(l, r, () => map.closePopup()), assignBtn(r, () => map.closePopup()),
            h('a', { class: 'btn', href: gNavUrl(r), target: '_blank', rel: 'noopener' }, '🚗 נווט בגוגל מפות')),
          h('div', { class: 'muted small' }, g.manual ? 'מיקום שתיקנת ביד' : 'אפשר גם להזיז: לחיצה ארוכה על הנקודה ואז גרירה'),
          ...nearChips(id, 'btn wl-near-btn', () => map.closePopup()),
          backAll(mk));
      };
      for (const ms of groups) {
        ms.sort((a, b) => a.i - b.i);
        const ex = extraOf.get(ms) || [], all = [...ms, ...ex], n = all.length, cl = closeOf.get(ms) || [];
        const g = ms[0].g, nums = ms.map(m => m.i + 1);
        const consec = nums.every((n, k) => !k || n === nums[k - 1] + 1);
        const full = ms.length === 1 ? String(nums[0]) : consec ? nums[0] + '-' + nums[nums.length - 1] : nums.join(',');
        const cls = 'wl-pin' + (ms.every(m => done(m.r)) ? ' done' : '') + (g.approx ? ' approx' : '') + (n > 1 ? ' multi' : '') + (ms.some(m => nearOf(m.id).length) ? ' hasnear' : '') + (ms.some(m => isCheck(m.r)) ? ' check' : '');
        // טבעת בצבע של כל רשימה משנית שיש בה מוסד קרוב (כמה רשימות = כמה טבעות)
        const rings = [...new Set(ms.flatMap(m => nearOf(m.id).map(x => colOf(x.S))))];
        const ringHtml = rings.length ? `<b class="wl-ring" style="box-shadow:${rings.map((c, k) => `0 0 0 ${3 * (k + 1)}px ${c}`).join(',')}"></b>` : '';
        // (1.174) צבע הרשימה / צבע מפקח העבודה (לא במיקום משוער / לבדיקה, שיש להם צבע משלהם)
        const mk0 = pinKab(l, ms[0].r), pc = (mk0 && kabCol(mk0)) || mainCol();
        const bgHtml = pc !== MAIN_DEF && !g.approx && !ms.some(m => isCheck(m.r)) ? `<b class="wl-bg" style="background:${pc}"></b>` : '';
        const txtCss = bgHtml ? ` style="color:${textOn(pc)}"` : '';
        const iconFor = hl => {
          const z = map.getZoom(), near = z >= 15, big = z >= 17;
          const txt = near ? full : String(nums[0]);
          const hgt = big ? 38 : 30, w = Math.max(hgt, Math.round(txt.length * (big ? 12 : 9.5)) + 14);
          return L.divIcon({ className: cls + (near ? ' near' : '') + (big ? ' big' : '') + (hl ? ' hl' : ''), html: bgHtml + ringHtml + `<span dir="ltr"${txtCss}>${txt}</span>` + (!near && n > 1 ? `<i>+${n - 1}</i>` : near && ex.length ? `<i>+${ex.length}</i>` : ''), iconSize: [w, hgt], iconAnchor: [w / 2, hgt / 2] });
        };
        const mk = L.marker([g.lat, g.lon], { icon: iconFor(false) });
        if (g.src !== 'gps') holdDrag(mk);
        mk._grp = ms; mk._all = cl.length ? [...all, ...cl] : all; mk._one = null; mk._icon2 = iconFor;
        mk._pop = () => mk._one || n + cl.length === 1 ? (mk._one && mk._one.side ? sidePop(mk._one, mk) : popOf(mk._one || ms[0], mk)) : h('div', { class: 'wl-popup', dir: 'rtl' },
          h('b', {}, n === 1 ? label(ms[0].r).name : `${n} מוסדות באותה כתובת`), h('div', {}, label(ms[0].r).addr), h('div', { class: 'muted small' }, 'בחר מוסד כדי לפתוח את הסקר שלו:'),
          // (1.154, ori) כמו בחלון "קרובים": לכל מוסד שם, תגית הרשימה, סמל, גננת/מנהל וכתובת, ופתח סקר ישר מכאן
          ...ms.map(m => { const lb = label(m.r), mt = metaIn(l, m.r), one = e => { e.stopPropagation(); setTimeout(() => { mk._one = m; mk.setPopupContent(mk._pop()); }, 0); };
            return h('div', { class: 'wl-stop wl-pop-item', style: 'margin-top:6px' },
              h('div', { style: 'flex:1;min-width:0' }, h('b', {}, `${m.i + 1}. ${lb.name}` + (done(m.r) ? ' ✓' : '')), srcTag(l.name || 'ראשית', 'background:var(--accent);color:var(--accent-ink)'), flagBadge(m.r, h), linkBadge(m.r, h),
                mt ? h('div', { class: 'small' }, mt) : null, h('div', { class: 'muted small' }, lb.addr)),
              h('div', { class: 'stack', style: 'gap:4px' },
                h('button', { class: 'btn primary', onclick: e => { e.stopPropagation(); map.closePopup(); openRow(l, m.r); } }, 'פתח סקר'),
                flagBtn(l, m.r, () => map.closePopup()),
                h('button', { class: 'btn', title: 'מקום בסדר, תיקון מיקום, ניווט וקרובים', onclick: one }, 'עוד…'))); }),
          ...ex.map(m => sideItem(m, mk)),
          cl.length ? h('div', { class: 'muted small', style: 'margin-top:8px;font-weight:700' }, `צמודים, עד ${CLOSE_M} מ' מכאן:`) : null,
          ...cl.map(m => sideItem(m, mk)),
          ...[...new Set(ms.flatMap(m => nearOf(m.id).map(x => x.S)))].map(S => { const m = ms.find(x => nearOf(x.id).some(y => y.S === S)); return nearChips(m.id, 'btn wl-near-btn', () => map.closePopup()).find((_, k) => nearOf(m.id)[k].S === S); }),
          n > 1 ? h('div', { class: 'muted small', style: 'margin-top:6px' }, 'לחיצה ארוכה וגרירת הנקודה מזיזה את כולם יחד' + (cl.length ? ' (חוץ מהצמודים)' : '')) : null);
        mk.addTo(layer).bindPopup(() => mk._pop(), { minWidth: 220, maxWidth: 360 })
          .on('popupclose', () => { mk._one = null; })
          .on('dragend', e => { const p = e.target.getLatLng(); ms.forEach(m => { m.r.geo = { lat: p.lat, lon: p.lng, key: (m.r.geo && m.r.geo.key) || '', manual: true, at: Date.now() }; m.r.u = Date.now(); geo.set(m.id, m.r.geo); }); ex.forEach(m => setManual(m.r, { lat: p.lat, lon: p.lng }, null, m.side)); persist(); redraw(); mirrorHere(l, ms.map(m => m.r)); ui.toast(n > 1 ? `המיקום של ${n} המוסדות עודכן` : 'המיקום של ' + label(ms[0].r).name + ' עודכן', 2500); });
        ms.forEach(m => pinOf.set(m.id, mk));
        ex.forEach(m => m.side.pins.set(m.r.id, mk));
        pinDraws.push(() => mk.setIcon(iconFor(hlPin === mk)));
      }
      drawSidePins(sideCl);
      // (1.237, ori) קו הנסיעה מתחיל בנקודת ההתחלה (המיקום שלי / הכתובת שבחרתי) ומשם לתחנה 1 והלאה, לא רק מתחנה 1
      const sp = routeStart();
      if (sp && ll.length) ll.unshift([sp.lat, sp.lon]);
      if (ll.length && !userMoved) map.fitBounds(L.latLngBounds(ll).pad(0.15), { maxZoom: 15 });
      if (ll.length < 2) { drive = null; return; }
      const key = ll.map(x => x.join(',')).join(';');
      const air = L.polyline(ll, { color: '#2e6b33', weight: 3, opacity: .6, dashArray: '6 6' }).addTo(layer);
      const myLayer = layer;
      drive = driveCache.get(key) || null; showStatus();
      (driveCache.has(key) ? Promise.resolve(driveCache.get(key)) : driveRoute(ll.map(([lat, lon]) => ({ lat, lon }))).then(r => { driveCache.set(key, r); return r; }))
        .then(r => {
          if (layer !== myLayer) return;
          air.remove();
          L.polyline(r.line, { color: '#1a73e8', weight: 5, opacity: .8 }).addTo(layer);
          drive = r; showStatus();
        })
        .catch(() => { drive = null; showStatus(); });
    }
    function drawList() {
      const idx = new Map(l.route.map((id, i) => [id, i]));
      let tot = 0, prev = null;
      const vs = vis();
      for (const id of vs) { const g = geo.get(id); if (g && prev) tot += km(prev, g); if (g) prev = g; }
      listBox.replaceChildren(...vs.map((id, k) => {
        const i = l.route.indexOf(id);
        const r = l.rows.find(x => x.id === id); if (!r) return null;
        const lb = label(r), g = geo.get(id);
        // למעלה / למטה: מחליף עם התחנה הסמוכה ברשימה המוצגת (באותו יום)
        const move = dlt => { const o = vs[k + dlt]; if (!o) return; const j = l.route.indexOf(o); [l.route[i], l.route[j]] = [l.route[j], l.route[i]]; persist(); redraw(); };
        return h('div', { class: 'wl-stop' + (done(r) ? ' done' : '') + (isCheck(r) ? ' check' : '') },
          rnumHere(id, () => { persist(); redraw(); }),
          h('div', { class: 'wl-stop-go', style: 'flex:1;min-width:0', role: 'button', tabindex: '0', title: 'הצג במפה', onclick: () => jumpTo(id), onkeydown: e => { if (e.key === 'Enter') jumpTo(id); } }, h('b', {}, lb.name), done(r) ? h('span', { class: 'wl-badge done', style: 'margin-inline-start:6px' }, '✓ הסתיים') : null, flagBadge(r, h), linkBadge(r, h),
            h('div', { class: 'muted small' }, lb.addr + (g ? (g.manual ? ' · מיקום שתיקנת' : g.approx ? ' · ' + approxTxt(g) : '') : geo.has(id) ? ' · לא נמצא במפה, לחץ 📍' : '')),
            nearOf(id).length ? h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, ...nearChips(id, 'chip wl-near')) : null),
          h('button', { class: 'icon-btn', title: 'למעלה', 'aria-label': 'הזז למעלה', disabled: k === 0 ? true : null, onclick: () => move(-1) }, '↑'),
          h('button', { class: 'icon-btn', title: 'למטה', 'aria-label': 'הזז למטה', disabled: k === vs.length - 1 ? true : null, onclick: () => move(1) }, '↓'),
          h('button', { class: 'icon-btn', title: 'תקן מיקום במפה', 'aria-label': 'תקן מיקום', onclick: () => fixLoc(r) }, '📍'),
          h('a', { class: 'btn', href: gNavUrl(r), target: '_blank', rel: 'noopener' }, '🚗 גוגל מפות'),
          h('button', { class: 'icon-btn', title: 'לא קיים / לבדיקה', 'aria-label': 'סמן לא קיים או לבדיקה', onclick: () => flagIt(l, r) }, '⚑'),
          h('button', { class: 'icon-btn', title: 'הוצא מהמסלול', 'aria-label': 'הוצא מהמסלול', onclick: () => { l.route.splice(i, 1); persist(); redraw(); } }, '✕'));
      }));
      // עובדים על מפקח עבודה אחד: רק המוסדות שלו
      const mine = live().filter(r => fk == null || inFocus(r.id));
      const out = mine.filter(r => !idx.has(r.id) && !gone(r)), gn = mine.filter(gone);
      outBox.replaceChildren(...(out.length ? [h('b', {}, `לא במסלול (${out.length})`), ...out.map(r => h('div', { class: 'wl-stop out' + (isCheck(r) ? ' check' : '') },
        h('div', { style: 'flex:1;min-width:0' }, label(r).name, done(r) ? ' ✓' : '', flagBadge(r, h), linkBadge(r, h), h('div', { class: 'muted small' }, label(r).addr)),
        h('button', { class: 'btn', onclick: async () => { l.route.push(r.id); persist(); await locateAll(); redraw(); } }, '➕ הוסף')))] : []),
        // (1.155) "לא קיים": לא במפה, אפשר להחזיר מכאן
        ...(gn.length ? [h('details', {}, h('summary', { class: 'small', style: 'cursor:pointer' }, `⛔ לא קיימים (${gn.length}), לא מוצגים במפה`),
          h('div', { class: 'stack', style: 'margin-top:8px' }, ...gn.map(r => h('div', { class: 'wl-stop out' },
            h('div', { style: 'flex:1;min-width:0' }, label(r).name, h('div', { class: 'muted small' }, label(r).addr)),
            h('button', { class: 'btn', onclick: () => flagIt(l, r) }, 'סטטוס ▾')))))] : []));
      airKm = tot; showStatus();
    }
    let drive = null, airKm = 0;
    const driveCache = new Map();
    const hm = m => m >= 60 ? `${Math.floor(m / 60)} ש' ${Math.round(m % 60)} דק'` : `${Math.round(m)} דק'`;
    function showStatus() {
      status.textContent = (job && !job.done ? `מאתר כתובות במפה… ${job.i} מתוך ${job.n} (ממשיך גם אם יוצאים מהמסך) · ` : '') + (day ? `${day}: ` : '') + `${vis().length} תחנות במסלול` + (drive ? ` · ${Math.round(drive.km)} ק"מ נסיעה בכבישים${routeStart() ? ' מנקודת ההתחלה' : ''} · כ-${hm(drive.min)} (בלי עצירות)` : airKm ? ` · כ-${Math.round(airKm)} ק"מ בקו אווירי` : '');
    }
    const redraw = () => { drawList(); drawMap(); drawSide(); showGeoCount(); };
    // (1.222, ori: חזרה למפה מסקר איטית) עדכונים מהרקע (איתור כתובות, רשימות משניות, סוף האיתור) מגיעים כמה ביחד בפתיחת המסך,
    // וכל ציור בונה מחדש את כל הסיכות והרשימה. כמה בקשות קרובות = ציור אחד
    let soonT = 0;
    const redrawSoon = () => { if (soonT) return; soonT = setTimeout(() => { soonT = 0; if (mapEl.isConnected) redraw(); }, 150); };
    // כל התחנות (בלי הגבלה) ממוספרות לפי הסדר: CSV לייבוא ב-Google My Maps (שכבה חדשה > ייבוא, מיקום לפי Latitude/Longitude, כותרת לפי "שם")
    function exportMyMaps() {
      const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const lines = [['מספר', 'שם', 'כתובת', 'Latitude', 'Longitude', 'סטטוס'].map(q).join(',')];
      vis().forEach(id => {
        const r = l.rows.find(x => x.id === id); if (!r) return;
        const i = ix(id) + 1, lb = label(r), g = geo.get(id) || r.geo;
        lines.push([i, `${i}. ${lb.name}`, lb.addr, g ? g.lat.toFixed(6) : '', g ? g.lon.toFixed(6) : '', done(r) ? 'הסתיים' : ''].map(q).join(','));
      });
      ui.downloadFile(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), ui.safeName((l.name || 'רשימה') + ' - מסלול') + '.csv');
      ui.toast('הקובץ הורד. ב-My Maps: שכבה חדשה > ייבוא > בחר את הקובץ > מיקום לפי Latitude ו-Longitude > כותרת לפי "שם"', 8000);
    }
    // האיתור רץ ברקע (geoJob); המסך מתעדכן תוך כדי, כל כמה תחנות
    let lastDraw = 0, job = null;
    function locateAll() {
      job = geoJob(l, local);
      if (!job.subs.has(onGeo)) job.subs.add(onGeo);
      return job.p;
    }
    function onGeo(r, g) {
      if (!document.body.contains(status)) { job && job.subs.delete(onGeo); return; }
      if (r) geo.set(r.id, g);
      showGeoCount();
      if (!r || Date.now() - lastDraw > 2500) { lastDraw = Date.now(); redrawSoon(); }
      if (job.err && r) status.textContent = 'שגיאה באיתור: ' + job.err;
    }
    async function auto() {
      if (l.start.mode === 'addr') { l.start.addr = clean(startAddr.value); }
      const start0 = startPoint(); // נקודת ההתחלה קודם, לפני שאר הכתובות בתור
      const jb = geoJob(l, local);
      if (!jb.done) ui.toast(`מאתר עוד כתובות (${jb.i} מתוך ${jb.n}). הסידור יתבצע מיד כשזה ייגמר`, 4000);
      await locateAll();
      const scope = vis(), slots = scope.map(id => l.route.indexOf(id)); // יום שנבחר: מסדרים רק אותו, במקומות שלו במסלול
      const ids = scope.filter(id => geo.get(id));
      const rest = scope.filter(id => !geo.get(id));
      const start = await start0;
      if (start && l.start.mode === 'me') meStart = { lat: start.lat, lon: start.lon }; // הקו במפה יוצא מאותה נקודה שממנה סודר
      const pts = ids.map(id => geo.get(id));
      let cost = null, src = '';
      if (pts.length > 1 && pts.length < 99) {
        status.textContent = 'מחשב זמני נסיעה בכבישים…';
        const o = start ? 1 : 0;
        const t = await driveTableAny(l.id, start ? [start, ...pts] : pts, o);
        if (t) { cost = (i, j) => t.m[i + o][j + o]; src = t.src; }
      }
      const ord = bestOrder(pts, start, cost);
      const neu = [...ord.map(i => ids[i]), ...rest];
      if (day || fk != null) { const r2 = l.route.slice(); slots.forEach((p, k) => { r2[p] = neu[k]; }); l.route = r2; } else l.route = neu;
      persist(); redraw();
      ui.toast(src === 'local' ? 'המסלול סודר לפי זמן הנסיעה בכבישים (חושב בטאבלט, בלי אינטרנט)' : src === 'saved' ? 'אין קליטה: המסלול סודר לפי זמני הנסיעה בכבישים שנשמרו בטאבלט' : cost ? 'המסלול סודר לפי זמן הנסיעה בכבישים' : 'שירות הניתוב לא זמין' + (osrmWhy ? ': ' + osrmWhy : '') + '. המסלול סודר לפי קו אווירי, אפשר ללחוץ שוב כשיש קליטה', 5000);
    }
    // המיקום שלי על המפה (נקודה כחולה כמו בגוגל מפות) + כפתור למרכז אליו
    let me = null, meDot = null, meAcc = null, watch = null, follow = false;
    // (1.237) נקודת ההתחלה של קו הנסיעה. ב"מהמיקום שלי": המיקום נקבע פעם אחת ומתעדכן רק אחרי תזוזה של חצי ק"מ, כדי לא לחשב מסלול בכל עדכון GPS
    let meStart = null;
    function routeStart() {
      if (l.start.mode === 'addr') return l.start.geo && l.start.geo.key === l.start.addr ? l.start.geo : null;
      if (l.start.mode === 'me') return meStart || (meStart = me);
      return null;
    }
    function showMe() {
      if (!navigator.geolocation || !window.Geo || !map) return;
      const Btn = L.Control.extend({ options: { position: 'topleft' }, onAdd: () => {
        const b = L.DomUtil.create('button', 'wl-mebtn');
        b.type = 'button'; b.title = 'המיקום שלי'; b.setAttribute('aria-label', 'המיקום שלי'); b.textContent = '◎';
        L.DomEvent.disableClickPropagation(b);
        b.onclick = () => { follow = true; if (me) map.setView([me.lat, me.lon], Math.max(map.getZoom(), 15)); else ui.toast('מחפש את המיקום שלך…', 2000); };
        return b;
      } });
      new Btn().addTo(map);
      // GPS משותף (js/geo.js): אם הוא כבר חם, הנקודה מופיעה מיד
      const onFix = f => {
        if (!f) return;
        me = { lat: f.lat, lon: f.lon };
        if (l.start.mode === 'me' && (!meStart || km(meStart, me) > 0.5)) { meStart = me; redrawSoon(); }
        const ll = [me.lat, me.lon];
        if (!meDot) {
          meAcc = L.circle(ll, { radius: f.acc, color: '#1a73e8', weight: 1, fillOpacity: .12, interactive: false }).addTo(map);
          meDot = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#1a73e8', fillOpacity: 1 }).addTo(map).bindPopup('המיקום שלי');
        } else { meDot.setLatLng(ll); meAcc.setLatLng(ll).setRadius(f.acc); }
        if (follow) { map.panTo(ll); follow = false; }
      };
      const key = {};
      watch = Geo.on(onFix); Geo.hold(key);
      const f0 = Geo.last(60000); if (f0) onFix(f0);
      const stop = () => { if (watch != null) { watch(); Geo.release(key); } watch = null; window.removeEventListener('hashchange', stop); };
      window.addEventListener('hashchange', stop);
    }
    // (1.228 ori) אין כאן הורדת מפה: מפת כל הארץ יורדת פעם אחת רק מההגדרות ("מפה וניתוב לאופליין")
    // (1.210) כשיש קליטה: זמני הנסיעה בין כל התחנות נשמרים מראש, כדי ש"סדר אוטומטי" יעבוד בכבישים גם בלי קליטה
    let driveWarm = false;
    // (1.228) רשת הכבישים לניתוב בלי קליטה: יורדת רק מההגדרות. כאן רק נטענת לזיכרון אם כבר במכשיר (בלי רשת)
    function warmRoads() {
      if (!root.Roads) return Promise.resolve(false);
      return Roads.load({ local: true }).then(() => true, () => false);
    }
    async function warmDrive(force) {
      if ((driveWarm && !force) || navigator.onLine === false) return;
      const pts = l.route.map(id => geo.get(id)).filter(Boolean);
      if (pts.length < 2 || pts.length > 98) return;
      if (!force && await savedDriveCost(l.id, pts, 0).catch(() => null)) { const d = (await DB.getKV('driveT:' + l.id, null)) || {}, ks = pts.map(ptKey); if (ks.every((a, i) => ks.every((b, j) => i === j || a === b || d[a + '|' + b] != null))) { driveWarm = true; return; } }
      try { const m = await driveTable(pts); if (m) { await saveDrive(l.id, pts, m); driveWarm = true; } } catch (_) { /* ננסה בפעם הבאה */ }
    }
    ui.app().replaceChildren(ui.bar({ title: 'מסלול נסיעה', sub: fk != null ? kabName(fk) + ' · ' + (l.name || 'רשימה') : l.name }, back),
      h('main', { class: 'wl-route' },
        h('div', { class: 'wl-route-mapcol' }, mapEl,
          h('div', { class: 'row', style: 'gap:8px;align-items:center' },
            h('button', { class: 'btn small wl-route-docs', title: 'המסמכים של הרשימה (אישורי כניסה וכו\')', onclick: () => ListDocs.popup(l, back) }, `📁 מסמכים (${ListDocs.count(l)})`))),
        h('div', { class: 'stack' },
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' },
            h('button', { class: 'btn primary', onclick: ev => { ev.currentTarget.disabled = true; auto().finally(() => { ev.target.disabled = false; }); } }, '⚡ סדר אוטומטי (הכי מהר בכבישים)'),
            h('label', { class: 'row small', style: 'gap:6px;align-items:center' }, 'התחלה:', startSel), startWrap, startPick),
          ...[focusCtl()].filter(Boolean),
          geoCount,
          sideCtl,
          dayBox, linksBox, status, listBox,
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
            h('button', { class: 'btn', onclick: async () => { await DB.setKV('wlView:' + l.id, { sort: { col: '_route', dir: 1 }, filt: {} }); ui.go(back); } }, 'מיין את הטבלה לפי המסלול'),
            h('button', { class: 'btn', onclick: async () => { l.route = live().filter(r => !done(r) && !gone(r)).map(r => r.id); persist(); await locateAll(); redraw(); } }, 'כל מה שלא הסתיים')),
          outBox, sideBox)));
    drawDays();
    drawSideCtl();
    drawList();
    try {
      await ui.leaflet();
      // (1.218.1, ori) המפה זוכרת את הזום והמקום האחרונים (לכל רשימה), גם אחרי יציאה מהמסך או סגירת האפליקציה.
      // יש מקום שמור: נפתחים בו ולא מתאימים את המפה לכל התחנות. זום בכפתורים, בצביטה או בגלגלת נשמר גם הוא
      // (1.221, ori) גם אחרי כניסה לסקר וחזרה. הבאג: זום בצביטה או בכפתורים לא נחשב "הזזה", אז העדכון הבא של התחנות
      // (איתור כתובות כל כמה שניות) החזיר את המפה לכל התחנות ושמר את זה. עכשיו כל נגיעה במפה עוצרת את ההתאמה האוטומטית,
      // המקום נשמר מיד בכל תזוזה, נשמר גם בזיכרון, והמפה נפתחת ישר בו
      const viewKey = 'wlMapView:' + host.id;
      const okV = v => v && isFinite(v.lat) && isFinite(v.lon) && isFinite(v.z);
      let v0 = ROUTE_VIEW.get(host.id);
      if (!okV(v0)) { try { v0 = await DB.getKV(viewKey, null); } catch (_) { v0 = null; } }
      map = L.map(mapEl, { zoomControl: true });
      if (okV(v0)) { map.setView([v0.lat, v0.lon], v0.z, { animate: false }); userMoved = true; } else map.setView([32.3, 35.0], 8);
      map.on('dragstart', () => { userMoved = true; });
      const keepView = () => {
        if (!map || !mapEl.isConnected || !userMoved) return; // מפה של מסך שכבר נסגר, או התאמה אוטומטית לתחנות לפני שהזזת: לא דורסים
        const c = map.getCenter(), v = { lat: +c.lat.toFixed(6), lon: +c.lng.toFixed(6), z: map.getZoom(), at: Date.now() };
        if (!okV(v)) return;
        ROUTE_VIEW.set(host.id, v); DB.setKV(viewKey, v).catch(() => {});
      };
      map.on('moveend', keepView);
      // נגיעה / לחיצה במפה (צביטה, כפתורי הזום, גרירה, סיכה): מעכשיו המפה נשארת איפה שהשארת אותה
      mapEl.addEventListener('pointerdown', () => { userMoved = true; }, { passive: true, capture: true });
      // אם המסך קיבל את הגודל הסופי רק אחרי שהמפה נוצרה: מתקנים, והמרכז נשאר במקומו
      requestAnimationFrame(() => { if (map && mapEl.isConnected) map.invalidateSize(); });
      map.on('zoomend', () => { const z = map.getZoom(), b = z >= 17 ? 2 : z >= 15 ? 1 : 0; if (b !== zoomBand) { zoomBand = b; pinDraws.forEach(f => f()); } });
      map.on('popupclose', () => { if (hlPin) { hlPin = null; pinDraws.forEach(f => f()); } });
      map.on('click', e => { if (!pickLoc) return; const f = pickLoc; pickLoc = null; mapEl.classList.remove('picking'); userMoved = true; f(e.latlng); }); mapEl.addEventListener('wheel', () => { userMoved = true; }, { passive: true });
      const g = ui.mapLayers()['גוגל – מפה'];
      // (1.210) אריח של גוגל שלא נטען (קליטה חלשה / שרת לא עונה): אותו אריח ממפת הרחובות של Esri, ואם גם הוא לא - ניסיון חוזר אחרי כמה שניות
      const base = L.tileLayer(g[0], g[1]).addTo(map);
      const gUrl = c => L.Util.template(g[0], { s: '0123'[Math.abs(c.x + c.y) % 4], x: c.x, y: c.y, z: c.z });
      base.on('tileerror', e => {
        const t = e.tile, c = e.coords; if (!t || !c) return;
        const n = +(t.dataset.alt || 0); if (n >= 3) return;
        t.dataset.alt = n + 1;
        const esri = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${c.z}/${c.y}/${c.x}`;
        if (n === 0) t.src = esri; else setTimeout(() => { if (t.isConnected) t.src = (n === 1 ? gUrl(c) : esri) + (n === 1 ? '&r=' + Date.now() : ''); }, 4000);
      });
      if (root.OffMap) OffMap.attach(map, base); // (1.210) בלי קליטה: מפת כל הארץ השמורה מתחת
      // (1.142) חיפוש חופשי + חניות חינם (js/mapextras.js)
      if (root.MapExtras) extras = root.MapExtras.attach(map, { ui, search: searchAll, onMoved: () => { userMoved = true; } });
      showMe();
    } catch (e) { mapEl.replaceChildren(h('div', { class: 'muted small', style: 'padding:16px' }, 'המפה לא נטענה: ' + e.message)); }
    for (const S of SIDES) for (const r of rowsOf(S)) if (r.geo) S.geo.set(r.id, r.geo);
    if (navigator.onLine === false) { status.textContent = 'אין קליטה: אי אפשר לאתר כתובות במפה'; for (const id of l.route) { const r = l.rows.find(x => x.id === id); if (r && r.geo) geo.set(id, r.geo); } redraw(); return; }
    for (const id of l.route) { const r = l.rows.find(x => x.id === id); if (r && r.geo) geo.set(id, r.geo); }
    redraw();
    if (l.start.mode === 'addr' && l.start.addr && !(l.start.geo && l.start.geo.key === l.start.addr)) startPoint().then(g => { if (g) redrawSoon(); });
    let lastS = 0;
    for (const S of SIDES) {
      const sj = geoJob(S.L, local, true);
      const onS = (r, g) => { if (!document.body.contains(status)) { sj.subs.delete(onS); return; } if (r) S.geo.set(r.id, g || null); showGeoCount(); if (!r || Date.now() - lastS > 2500) { lastS = Date.now(); redrawSoon(); } };
      sj.subs.add(onS);
    }
    if (SIDES.length) redrawSoon();
    locateAll().then(() => { showStatus(); redrawSoon(); if (job && job.err) status.textContent += ' · שגיאה באיתור: ' + job.err; if (extras) extras.prefetch([...geo.values()]); warmDrive(); warmRoads(); });
  }
