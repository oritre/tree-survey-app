// רשימות עבודה: הוספת מוסד ביד, שיוך סקר לרשימות/פרויקט/שכונה, קישור לסקרים משנים קודמות
'use strict';
  // ---------- הוספת מוסד ביד לרשימה קיימת (1.192, ori) ----------
  // טופס עם כל העמודות של הרשימה (קודם העמודות המשויכות: שם, כתובת, עיר, סמל...). שורה חדשה = כמו שורה מיובאת:
  // נכנסת לסוף המסלול, מקבלת מיקום במפה (חיפוש כתובת במסך המסלול), סטטוס, פתיחת סקר, וסנכרון לשאר המכשירים.
  // סמל שכבר קיים ברשימה אחרת: כפתור שממלא את השדות הריקים משם (וגם המיקום שתוקן ביד עובר אחרי השמירה)
  function addRowDialog(l, onAdded) {
    const ui = U(), { h } = ui;
    const fieldOfCol = new Map();
    for (const f of fieldsOf(l)) colsOf((l.map || {})[f.key]).forEach((c, i, cs) => fieldOfCol.set(c, f.label + (cs.length > 1 ? ` (${i + 1})` : '')));
    const rs = l.rows.filter(r => !r.deleted);
    const cols = [...(l.cols || [])].sort((a, b) => (fieldOfCol.has(b.id) - fieldOfCol.has(a.id)));
    const codeCol = oneCol(l, 'code'), cityCol = oneCol(l, 'city');
    const inputs = new Map();
    const lists = [];
    const fieldsBox = h('div', { class: 'stack', style: 'gap:8px' });
    for (const c of cols) {
      const vals = [...new Set(rs.map(r => clean(r.cells[c.id])).filter(Boolean))];
      // עמודה עם ערך אחד בכל השורות (עיר "ירושלים", יום אחד וכו'): ממולאת מראש
      const one = vals.length === 1 && rs.length > 1 && (c.id === cityCol || (l.hide || []).includes(c.id)) ? vals[0] : '';
      const dl = vals.length > 1 && vals.length <= 80 ? h('datalist', { id: 'wl-add-' + c.id }, ...vals.sort((a, b) => a.localeCompare(b, 'he', { numeric: true })).map(v => h('option', { value: v }))) : null;
      if (dl) lists.push(dl);
      const inp = h('input', { class: 'in', value: one, list: dl ? dl.id : null, 'aria-label': c.name });
      inputs.set(c.id, inp);
      fieldsBox.append(h('label', { class: 'stack', style: 'gap:2px' },
        h('span', { class: 'small' }, h('b', {}, c.name), fieldOfCol.has(c.id) ? h('span', { class: 'muted' }, ' ← ' + fieldOfCol.get(c.id)) : null, (l.hide || []).includes(c.id) ? h('span', { class: 'muted' }, ' (מוסתרת בטבלה)') : null),
        inp));
    }
    const cellsNow = () => { const o = {}; for (const [id, inp] of inputs) { const v = clean(inp.value); if (v) o[id] = v; } return o; };
    const info = h('div', { class: 'stack small', style: 'gap:6px' });
    // סמל מוסד: כפילות ברשימה הזו / אותו מוסד ברשימה אחרת
    let lastKey = '';
    const checkCode = async () => {
      const probe = { id: '_new', cells: cellsNow() };
      const mine = new Set(codeKeys(l, probe));
      // רק כשהסמל השתנה (אחרת לחיצה על "מלא פרטים" אחרי הקלדה הייתה נבלעת בבנייה מחדש)
      const key = [...mine].join(',');
      if (key === lastKey) return;
      lastKey = key;
      info.replaceChildren();
      if (!mine.size) return;
      const dup = rs.find(x => codeKeys(l, x).some(k => mine.has(k)));
      if (dup) { const v = valuesOf(l, dup); info.append(h('div', { class: 'card', style: 'background:var(--warn-soft, #fff3cd);padding:8px' }, '⚠ הסמל הזה כבר ברשימה: ' + ([v.siteName, v.street, v.city].filter(Boolean).join(', ') || 'שורה קיימת'))); }
      for (const p of await twinsOf(l, probe)) {
        const v = valuesOf(p.L, p.r);
        info.append(h('div', { class: 'row', style: 'gap:8px;align-items:center;flex-wrap:wrap' },
          h('span', { style: 'flex:1;min-width:180px' }, `נמצא ברשימה "${p.L.name}": `, h('b', {}, [v.siteName, v.street, v.city].filter(Boolean).join(', '))),
          h('button', { class: 'btn', onclick: () => {
            let n = 0;
            for (const f of fieldsOf(l)) {
              const to = oneCol(l, f.key), from = oneCol(p.L, f.key);
              if (!to || !from || !inputs.has(to) || clean(inputs.get(to).value)) continue;
              const val = clean(p.r.cells[from]); if (val) { inputs.get(to).value = val; n++; }
            }
            // עמודות עם אותו שם בשתי הרשימות (טלפון, נייד, סוג מוסד...)
            for (const c of l.cols) {
              const inp = inputs.get(c.id); if (!inp || clean(inp.value)) continue;
              const pc = (p.L.cols || []).find(x => clean(x.name) === clean(c.name)); const val = pc ? clean(p.r.cells[pc.id]) : '';
              if (val) { inp.value = val; n++; }
            }
            ui.toast(n ? `מולאו ${n} שדות מהרשימה "${p.L.name}"` : 'אין שדות ריקים למלא', 2500);
          } }, 'מלא פרטים משם')));
      }
    };
    if (codeCol && inputs.has(codeCol)) inputs.get(codeCol).addEventListener('change', () => checkCode().catch(() => {}));
    const close = () => ov.remove();
    const add = async more => {
      const cells = cellsNow();
      if (!Object.keys(cells).length) { ui.toast('לא מולא אף שדה', 2500); return; }
      const nr = { id: uid(), cells, u: Date.now() };
      l.rows.push(nr);
      if (Array.isArray(l.route) && l.route.length) l.route.push(nr.id);
      await save(l);
      // מיקום שתוקן ביד לאותו מוסד ברשימה אחרת
      mirrorGeoAll().catch(() => {});
      const v = valuesOf(l, nr);
      ui.toast('נוסף לרשימה: ' + ([v.siteName, v.street].filter(Boolean).join(', ') || 'שורה חדשה'), 3000);
      if (more) { for (const [id, inp] of inputs) if (id !== cityCol && !(l.hide || []).includes(id)) inp.value = ''; info.replaceChildren(); lastKey = ''; const f0 = inputs.values().next().value; if (f0) f0.focus(); }
      else close();
      if (onAdded) onAdded(nr, more);
    };
    const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) close(); } },
      h('div', { class: 'card stack', style: 'max-width:560px;width:96%;max-height:92vh;overflow:auto' },
        h('h2', { style: 'margin:0;font-size:20px' }, '➕ הוספת מוסד לרשימה'),
        h('div', { class: 'muted small' }, `"${l.name || 'רשימה'}". ממלאים מה שידוע (לא חובה הכל). אחרי השמירה זו שורה רגילה: מפה, מסלול, סטטוס ופתיחת סקר.`),
        ...lists, fieldsBox, info,
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
          h('button', { class: 'btn primary', onclick: () => add(false) }, 'הוסף'),
          h('button', { class: 'btn', onclick: () => add(true) }, 'הוסף והמשך לעוד אחד'),
          h('button', { class: 'btn', onclick: close }, 'ביטול'))));
    document.body.append(ov);
    const f0 = inputs.values().next().value; if (f0) setTimeout(() => f0.focus(), 50);
  }
  const flagBadge = (r, h) => flagOf(r) ? h('span', { class: 'wl-badge flag-' + r.flag, title: r.flagNote || null }, (r.flag === 'gone' ? '⛔ ' : '🟡 ') + FLAGS[r.flag] + (r.flagNote ? ': ' + r.flagNote : '')) : null;

  // ---------- שיוך סקר לרשימות, לפרויקט ולשכונה (1.155, ori) ----------
  // סקר אחד יכול להיות משויך לשורות בכמה רשימות (אותו מוסד). הרשימה הראשית קובעת את הפרויקט (התיקייה הראשית),
  // והפרויקטים של שאר הרשימות מקבלים עותק (s.extraProjects). בתוך כל תיקיית פרויקט: תיקיית השכונה.
  // שמירה מעבירה את הקבצים שכבר עלו לדרייב (Sync.relocate)
  async function linkedRows(sid) {
    const out = [];
    for (const L of await live()) for (const x of L.rows) if (!x.deleted && x.sid === sid) out.push({ L, r: x });
    return out;
  }
  async function surveyFor(sid) {
    const s = await DB.getSurvey(sid);
    if (s && !s.deleted) return s;
    return null;
  }
  async function assignBySid(sid, after) {
    const s = await surveyFor(sid);
    const ui = U();
    if (!s) {
      ui.toast('הסקר לא נמצא במכשיר הזה. פותח אותו, ואז לחץ "📁 שיוך לרשימות ותיקייה" בפרטי הסקר', 5000);
      const idx = navigator.onLine !== false && await OD.connected() ? await Sync.cloudIndex().catch(() => []) : [];
      const e = idx.find(x => x.id === sid && !x.deleted);
      if (e) await ui.lists.fromCloud(e, false, ui.h('button'));
      return;
    }
    return assignDialog(s, after);
  }
  async function assignDialog(s, after) {
    const ui = U(), { h } = ui;
    const linked = await linkedRows(s.id);
    // השורות שמסומנות להיות משויכות לסקר (Set של "רשימה|שורה"), והראשית
    const K = (L, r) => L.id + '|' + r.id;
    const sel = new Map(linked.map(x => [K(x.L, x.r), x]));
    let main = linked.find(x => s.listRef && x.L.id === s.listRef.list && x.r.id === s.listRef.row) || linked.find(x => clean(x.L.project) === clean(s.project)) || linked[0] || null;
    // מועמדים: אותו סמל מוסד ברשימות אחרות
    const codes = new Set(Core.codesOf(s.code || '').map(c => c.replace(/\D+/g, '')).filter(c => c.length >= 3));
    for (const x of linked) codeKeys(x.L, x.r).forEach(c => codes.add(c));
    const cands = [];
    for (const L of await live()) for (const x of L.rows) if (!x.deleted && !sel.has(K(L, x)) && codeKeys(L, x).some(c => codes.has(c))) cands.push({ L, r: x });
    const extra = new Map(); // שורות שנוספו מחיפוש
    // 1.162 (ori): שם ותאריך של הסקר האחר שמחובר לשורה, וסמל הסקר הפתוח (אזהרה כשהשורה נערכה לסמל אחר)
    const fmtD = d => { const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${+m[3]}.${+m[2]}.${m[1]}` : ''; };
    const sLabel = x => [x.siteName || x.site || 'סקר', x.code ? 'סמל ' + x.code : '', fmtD(x.date)].filter(Boolean).join(' · ');
    const otherName = new Map();
    const loadOthers = async xs => { for (const x of xs) if (x.r.sid && x.r.sid !== s.id && !otherName.has(x.r.sid)) { const o = await surveyFor(x.r.sid); otherName.set(x.r.sid, o ? sLabel(o) : ''); } };
    const sCodes = new Set(Core.codesOf(s.code || '').map(c => c.replace(/\D+/g, '')).filter(c => c.length >= 3));
    await loadOthers(cands);
    const hoods = await allHoods();
    const rowHood = async () => { for (const x of [main, ...sel.values()].filter(Boolean)) { const hh = await hoodOfRow(x.L, x.r); if (hh) return hh; } return ''; };
    const hoodIn = h('input', { class: 'in', value: clean(s.hood), placeholder: 'למשל: גונן, עיר דוד', style: 'flex:1;min-width:160px' });
    const hoodWrap = ui.suggestCombo(hoodIn, () => hoods, { arrow: true });
    const fromRow = h('button', { class: 'btn', onclick: async () => { hoodIn.value = await rowHood(); drawPaths(); } }, 'מהרשימה');
    hoodIn.addEventListener('input', () => drawPaths());
    hoodIn.addEventListener('change', () => drawPaths());
    const rowsBox = h('div', { class: 'stack', style: 'gap:6px' });
    const paths = h('div', { class: 'small wl-paths' });
    const root0 = (await DB.getKV('odRoot', 'סקרי עצים')) || 'סקרי עצים';
    // (1.191) "סקר בטיחות עצים" בין "סקרי עצים" לפרויקט, חוץ מתיקיית פרויקט ישנה שעוד ישר ב"סקרי עצים"
    const legacy = await Sync.legacyProjects().catch(() => new Map());
    const baseOf = p => legacy.has(OD.clean(p)) ? [root0] : [root0, Sync.TYPE_DIRS.safety];
    const projOf = x => clean(x.L.project) || clean(s.project) || 'ללא פרויקט';
    // (1.163) רשימה עם מפקח עבודה (ירושלים כללי): תיקיית מפקח העבודה מעל השכונה בפרויקט שלה
    const kabRow = () => [...sel.values()].find(x => kabatOn(x.L)) || null;
    const kabOf = p => { const x = kabRow(); return x && projOf(x) === p ? kabatOfRow(x.L, x.r) || NO_KABAT : ''; };
    function drawPaths() {
      const hood = clean(hoodIn.value);
      const mp = main ? projOf(main) : clean(s.project) || 'ללא פרויקט';
      const ps = [mp, ...new Set([...sel.values()].filter(x => x !== main).map(projOf).filter(p => p !== mp))];
      paths.replaceChildren(h('b', {}, 'הקבצים יהיו ב:'), ...ps.map((p, i) => h('div', {}, `📁 ${[...baseOf(p), p, kabOf(p), hood].filter(Boolean).join(' / ')}` + (i ? ' (עותק)' : ' (ראשי)'))));
    }
    const rowLine = (x, on) => {
      const v = valuesOf(x.L, x.r), k = K(x.L, x.r), other = x.r.sid && x.r.sid !== s.id;
      return h('div', { class: 'wl-stop' + (on ? '' : ' out') },
        h('div', { style: 'flex:1;min-width:0' }, h('b', {}, x.L.name || 'רשימה'), clean(x.L.project) ? h('span', { class: 'muted small' }, ' · פרויקט ' + clean(x.L.project)) : null,
          h('div', { class: 'small' }, [v.code ? 'סמל ' + v.code : '', v.siteName, v.street].filter(Boolean).join(' · ')),
          other ? h('div', { class: 'small', style: 'color:#8a5200' }, (otherName.get(x.r.sid) ? `לשורה הזו משויך עכשיו הסקר "${otherName.get(x.r.sid)}". ` : 'לשורה הזו כבר משויך סקר אחר. ') + (on ? 'ב"שמור שיוך" היא תעבור לסקר הזה' : 'שיוך כאן יעביר אותה לסקר הזה') + ' (הסקר האחר לא נמחק)') : null,
          on && sCodes.size && codeKeys(x.L, x.r).length && !codeKeys(x.L, x.r).some(c => sCodes.has(c)) ? h('div', { class: 'small', style: 'color:#c62828;font-weight:700' }, `⚠ הסמל בשורה שונה מהסמל של הסקר הזה (${s.code}). אם ערכת את השורה למוסד אחר: לחץ "הסר" כאן, ושייך אותה מחלון השיוך של הסקר הנכון`) : null),
        on ? h('label', { class: 'row small', style: 'gap:4px;align-items:center;white-space:nowrap' }, h('input', { type: 'radio', name: 'wlmain', checked: main === x, onchange: () => { main = x; drawPaths(); } }), 'תיקייה ראשית') : null,
        on ? h('button', { class: 'btn', onclick: () => { sel.delete(k); if (main === x) main = [...sel.values()][0] || null; drawRows(); } }, '✕ הסר')
          : h('button', { class: 'btn primary', onclick: () => { sel.set(k, x); if (!main) main = x; drawRows(); } }, '➕ שייך'));
    };
    function drawRows() {
      const out = [...cands, ...extra.values()].filter(x => !sel.has(K(x.L, x.r)));
      rowsBox.replaceChildren(h('b', {}, `משויך לרשימות (${sel.size}):`),
        ...(sel.size ? [...sel.values()].map(x => rowLine(x, true)) : [h('div', { class: 'muted small' }, 'לא משויך לאף שורה ברשימה')]),
        ...(out.length ? [h('b', { style: 'margin-top:6px' }, 'אפשר לשייך גם ל:'), ...out.map(x => rowLine(x, false))] : []));
      drawPaths();
    }
    // חיפוש שורה בכל הרשימות (כשאין סמל תואם)
    const q = h('input', { class: 'in', type: 'search', placeholder: 'חפש שורה בכל הרשימות: שם, רחוב או סמל', style: 'flex:1;min-width:180px' });
    const found = h('div', { class: 'stack', style: 'gap:6px' });
    const search = async () => {
      const words = norm(q.value).split(' ').filter(Boolean);
      if (!words.length) { found.replaceChildren(); return; }
      const res = [];
      for (const L of await live()) for (const x of L.rows) {
        if (x.deleted || sel.has(K(L, x))) continue;
        const hay = norm(Object.values(x.cells || {}).join(' ') + ' ' + (L.name || ''));
        if (words.every(w => hay.includes(w))) res.push({ L, r: x });
      }
      await loadOthers(res.slice(0, 12));
      found.replaceChildren(...(res.length ? res.slice(0, 12).map(x => { const ln = rowLine(x, false); ln.querySelector('.btn').onclick = () => { sel.set(K(x.L, x.r), x); if (!main) main = x; found.replaceChildren(); q.value = ''; drawRows(); }; return ln; })
        : [h('div', { class: 'muted small' }, 'לא נמצאה שורה')]));
    };
    q.addEventListener('keydown', e => { if (e.key === 'Enter') search(); });
    let unBack = () => {};
    const close = back => { ov.remove(); unBack(back !== false); };
    const saveBtn = h('button', { class: 'btn primary big', onclick: async () => {
      const others = [...sel.values()].filter(x => x.r.sid && x.r.sid !== s.id);
      if (others.length && !confirm(`ל-${others.length} מהשורות כבר משויך סקר אחר. לשייך אותן לסקר הזה במקום? (הסקר האחר לא נמחק)`)) return;
      saveBtn.disabled = true;
      const changedL = new Set();
      // שורות שהוסרו
      for (const x of linked) if (!sel.has(K(x.L, x.r))) { delete x.r.sid; delete x.r.twins; x.r.u = x.r.unlinkAt = Date.now(); changedL.add(x.L); }
      const rows = [...sel.values()];
      for (const x of rows) {
        x.r.sid = s.id; x.r.twinsAsked = true;
        const tw = rows.filter(y => y !== x).map(y => ({ list: y.L.id, row: y.r.id }));
        if (tw.length) x.r.twins = tw; else delete x.r.twins;
        x.r.u = Date.now(); changedL.add(x.L);
      }
      for (const L of changedL) await save(L);
      if (main) {
        s.listRef = { list: main.L.id, row: main.r.id, name: main.L.name };
        if (clean(main.L.project)) s.project = clean(main.L.project);
      } else delete s.listRef;
      const projs = [...new Set(rows.filter(x => x !== main).map(x => clean(x.L.project)).filter(p => p && p !== clean(s.project)))];
      if (projs.length) s.extraProjects = projs; else delete s.extraProjects;
      if (rows.some(x => pinesRow(x.L, x.r))) { s.pinesMode = true; delete s.pinesHold; }
      const hood = clean(hoodIn.value), rh = await rowHood();
      if (hood) s.hood = hood; else delete s.hood;
      if (hood !== rh) s.hoodManual = true; else delete s.hoodManual;
      const kx = kabRow();
      if (kx) { s.kabatProj = clean(kx.L.project); s.kabat = kabatOfRow(kx.L, kx.r); } else { delete s.kabatProj; delete s.kabat; }
      s.site = ui.composeSite(s);
      await DB.putSurvey(s);
      close();
      ui.toast('השיוך נשמר' + (s.odReportDir ? '. מעביר את הקבצים בדרייב…' : ''), 3000);
      if (after) after(s);
      // (1.272, ori) סקר שהסתיים ועכשיו מקושר לרשימה נוספת: ריכוז האורנים של כל רשימה שלו מתעדכן מיד בדרייב
      if (s.finished && window.App && App.uploadPines) App.uploadPines(s).catch(e => console.warn('pines upload', e));
      Sync.relocate(s).then(n => ui.toast(n ? `${n} קבצים הועברו לתיקייה ${[s.project, s.kabatProj != null && clean(s.kabatProj) === clean(s.project) ? clean(s.kabat) || NO_KABAT : '', s.hood].filter(Boolean).join(' / ')}` : 'הקבצים בדרייב כבר במקום הנכון (הבאים יישמרו לפי השיוך)', 3500))
        .catch(e => ui.toast('העברת הקבצים בדרייב נכשלה: ' + e.message + '. ינסה שוב בהעלאה הבאה', 5000));
    } }, 'שמור שיוך');
    const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) close(); } },
      h('div', { class: 'card stack', style: 'max-width:640px;width:96%' },
        xBtn(h, close),
        h('h2', { style: 'margin:0;font-size:20px' }, '📁 שיוך: ' + (s.siteName || s.site || 'סקר')),
        h('div', { class: 'small', style: 'font-weight:700' }, 'הסקר הפתוח: ' + [sLabel(s), clean(s.street)].filter(Boolean).join(' · ')),
        h('div', { class: 'muted small' }, 'לאיזו רשימה הסקר שייך ובאיזו תיקייה הקבצים. לסקר אחד לכמה רשימות: הקבצים בתיקייה הראשית ועותק בתיקיית הפרויקט של כל רשימה נוספת.'),
        rowsBox,
        h('div', { class: 'row', style: 'gap:8px' }, q, h('button', { class: 'btn', onclick: search }, '🔎')), found,
        h('label', { class: 'small', style: 'font-weight:700' }, 'שכונה (תיקייה בתוך תיקיית הפרויקט):'),
        h('div', { class: 'row', style: 'gap:8px;align-items:center' }, hoodWrap, fromRow),
        paths,
        h('div', { class: 'row', style: 'gap:8px' }, saveBtn, h('button', { class: 'btn', onclick: close }, 'ביטול'))));
    document.body.append(ov);
    unBack = backClose(ov, () => ov.remove());
    drawRows();
  }

  // ---------- קישור שורות לסקרים משנים קודמות (1.109) ----------
  // סקר קודם שבחרת לשורה (בחיפוש): "פתח" ממשיך ממנו ישר
  // (1.282) בלי "נמצא במכשיר" (local): הקישור מסתנכרן למכשירים אחרים, ושם הסקר לא נמצא; ובסקר שהסתיים התמונות כבר פונו גם כאן
  function prevOf(x) {
    return x.kind === 'file'
      ? { kind: 'file', year: x.year, name: x.f.name.replace(/\.xls[xm]$/i, ''), f: { id: x.f.id, name: x.f.name, parents: x.f.parents, lastModifiedDateTime: x.f.lastModifiedDateTime }, path: x.path, t: Date.now() }
      : { kind: 'app', year: (x.date || '').slice(0, 4), name: x.siteName || x.site || 'סקר', e: { id: x.id, type: x.type, dataId: x.dataId, code: x.code, siteName: x.siteName, street: x.street, city: x.city, site: x.site, date: x.date, project: x.project }, t: Date.now() };
  }
  // תיקייה בדרייב לרשימה: שם מחפשים קודם את הסקרים הקודמים
  async function pickListFolder(l, done) {
    const ui = U();
    const start = l.folder || await DB.getKV('gdArchive', null);
    ui.pickDriveFolder(async val => {
      if (val) l.folder = val; else delete l.folder;
      await save(l);
      ui.toast(val ? `החיפוש של הרשימה יהיה בתיקייה "${val.name}"` : 'החיפוש של הרשימה בארכיון הרגיל', 3000);
      if (done) done();
    }, start, 'הסקרים הקודמים של הרשימה יחופשו קודם בתיקייה שתבחר ובכל התיקיות שבתוכה (למשל אמונה 2025)');
  }
  // (1.257) סקר קודם שהורד למכשיר ושקושר לאותו מוסד ברשימה אחרת (peersOf ב-wl-same.js)
  async function peerPrev(l, r) {
    await prevIndex();
    for (const p of await peersOf(l, r)) if (!p.r.sid && p.r.prev && !p.r.prev.none && prevHere(p.r.prev)) return p.r.prev;
    return null;
  }
  async function openFromPrev(l, r) {
    const ui = U(), v = valuesOf(l, r), p = r.prev, b = ui.h('button');
    // (1.257) הסקר הקודם עוד לא ירד ואין קליטה: אומרים את זה, במקום לנסות את הדרייב ולפתוח את חלון החיפוש
    if (navigator.onLine === false && (await prevIndex()) && !prevHere(p) && !(p.kind === 'app' && p.e && await DB.getSurvey(p.e.id).catch(() => null))) {
      ui.toast(`הסקר הקודם (מ-${p.year || 'שנה קודמת'}) עוד לא ירד למכשיר ואין קליטה. אפשר לפתוח סקר חדש ריק, או לחכות לקליטה.`, 6000);
      return openRow(l, r, true);
    }
    ui.toast(prevHere(p) ? `פותח סקר חדש מהיום על בסיס הסקר מ-${p.year || 'שנה קודמת'} (מהמכשיר): העצים וההערות משם, הפרטים מהרשימה…`
      : `הסקר מ-${p.year || 'שנה קודמת'} עוד לא ירד למכשיר: מוריד אותו עכשיו מגוגל דרייב…`, 4000);
    try {
      if (p.kind === 'file') await ui.lists.fromArchive(p.f, p.path || [], b, applier(l, r, v, true));
      else await ui.lists.fromApp(p.e, b, applier(l, r, v, true));
    } catch (e) { ui.toast('הפתיחה מהסקר הקודם נכשלה: ' + e.message + '. בחר סקר אחר.', 5000); openRow(l, r, true); }
  }
  // (1.219, ori) אחרי "קשר לשורה": כמו אחרי שיוך, שואלים מה עכשיו. "הורד ברקע" מוריד את הסקר הקודם עם התמונות
  // למכשיר (r.prev.pre מסתנכרן, אז גם המכשיר השני מוריד לבד), כדי שיהיה מוכן לפני שמגיעים. השורה לא מסומנת כבוצעה:
  // היא נשארת במפה כמו שהיא עד "סיום סקר" בסקר החדש
  async function afterLink(l, r, onLinked) {
    const ui = U(), p = r.prev, yr = p.year || 'שנה קודמת';
    const here = prevHere(p);
    const c = await ui.askChoice('השורה קושרה לסקר מ-' + yr, 'במפה המוסד נשאר "לא בוצע" עד שתלחץ "סיום סקר" בסקר החדש.', [
      here ? null : { value: 'pre', primary: true, label: '⬇ הורד את הסקר עם התמונות ברקע', hint: 'יישמר במכשיר ויהיה מוכן לפני שתגיע, גם בלי קליטה. גם הטאבלט / הטלפון יורידו אותו לבד כשהאפליקציה תיפתח שם.' },
      { value: 'open', primary: here, label: '📂 פתח את הסקר עכשיו', hint: 'סקר חדש מהיום על בסיס הסקר מ-' + yr + ', עם העצים והתמונות' },
      { value: null, label: 'לא עכשיו', hint: here ? 'הסקר הקודם כבר במכשיר' : '"פתח סקר" בשורה ימשיך מהסקר הזה' }].filter(Boolean));
    if (c === 'pre') {
      if (!p.pre) { p.pre = true; r.u = Date.now(); await save(l); await mirrorPrev(l, r).catch(() => 0); }
      ui.toast(navigator.onLine === false ? 'אין קליטה: הסקר יורד ברקע כשהרשת תחזור' : 'מוריד ברקע את הסקר הקודם עם התמונות…', 3500);
      prevAuto(null, onLinked);
    } else if (c === 'open') openFromPrev(l, r);
    else ui.toast('השורה קושרה לסקר מ-' + yr, 2500);
  }
  // (1.219, ori) במפה ובחלון "מוסדות באותה כתובת": סימון שהשורה כבר שויכה, כדי לא לשייך אותה שוב
  const linkBadge = (r, h) => r.sid ? h('span', { class: 'wl-badge linked', title: 'לשורה משויך סקר' }, '📋 שויך סקר')
    : r.prev && !r.prev.none ? h('span', { class: 'wl-badge linked', title: [r.prev.name, preFail(r.prev) || (pre.why && r.prev.pre && !prevHere(r.prev) ? pre.why : '')].filter(Boolean).join(' · ') || null },
      '🔗 קושר לסקר מ-' + (r.prev.year || 'שנה קודמת') + prevState(r.prev)) : null;
  // (1.246, ori: "שויך אבל לא ירד") מצב ההורדה של הסקר הקודם: במכשיר / יורד / ⚠ לא ירד (עם הסיבה)
  const prevState = p => prevHere(p) ? ' · ⬇ במכשיר' : !p.pre ? '' : preFail(p) || pre.why ? ' · ⚠ לא ירד' + (pre.why ? ': ' + pre.why : '') : ' · ⬇ יורד';
  let hoodIx = null;
  async function openRow(l, r, choose, onLinked) {
    if (l.type !== 'construction') hoodIx = await hoodIndex(l).catch(() => null);
    const joined = await askTwins(l, r);
    if (joined === false) return;
    if (joined && joined.cloud) {
      const b = U().h('button'); await U().lists.fromCloud(joined.cloud, false, b);
      if (await DB.getSurvey(joined.id)) await linkTwins(r, joined.id, l);
      return;
    }
    if (joined) { U().go('#/s/' + joined.id); return; }
    if (!choose && !r.sid && r.prev && !r.prev.none) return openFromPrev(l, r);
    // (1.257, ori) לשורה אין קישור, אבל אותו מוסד ברשימה אחרת קושר לסקר קודם שכבר הורד למכשיר: פותחים ממנו ישר, בלי חיפוש בדרייב
    if (!choose && !r.sid && !r.prev) {
      const pr = await peerPrev(l, r).catch(() => null);
      if (pr) { r.prev = JSON.parse(JSON.stringify(pr)); r.u = Date.now(); await save(l); return openFromPrev(l, r); }
    }
    const ui = U();
    if (r.sid) {
      const s = await DB.getSurvey(r.sid);
      if (s && !s.deleted) { ui.go('#/s/' + s.id); return; }
      const idx = navigator.onLine !== false && await OD.connected() ? await Sync.cloudIndex().catch(() => []) : [];
      // (1.263) חסר באינדקס: מחפשים אותו בדרייב לפי המזהה (ומחזירים לאינדקס)
      const e = idx.find(x => x.id === r.sid && !x.deleted) || (idx.length ? await Sync.findLost(r.sid).catch(() => null) : null);
      if (e) { const b = ui.h('button'); await ui.lists.fromCloud(e, false, b); return; }
    }
    const v = valuesOf(l, r);
    const title = [v.siteName, v.street, v.city].filter(Boolean).join(', ') || 'שורה ברשימה';
    const status = ui.h('div', { class: 'muted small' }, 'בחר לפי מה לחפש (אפשר כמה), או הקלד בעצמך, ולחץ חפש. החיפוש כמו ב"חיפוש סקרים בענן": בסקרים באפליקציה ובארכיון בדרייב.');
    const box = ui.h('div', { class: 'stack' });
    let unBack = () => {};
    const close = back => { ov.remove(); unBack(back === true); };
    // חיפוש חופשי בארכיון, כמו ב"חיפוש סקרים בענן", אם התוצאה הנכונה לא הופיעה
    const q = ui.h('input', { class: 'in', type: 'search', value: '', placeholder: 'שם, רחוב, עיר, סמל או שם קובץ', style: 'flex:1;min-width:160px' });
    // כפתור לכל עמודה בשורה (סמל, כתובת, שם המוסד…): בחירה מכניסה את הערך שלה לחיפוש
    const colVal = c => { const x = clean(r.cells[c.id]); return c.id === (l.map.street || {}).col ? geoStreet(x) : x; };
    const cols = l.cols.filter(c => colVal(c) && !/^\+?[\d\s\-()]{7,}$/.test(colVal(c)) && !/^\d{1,3}$/.test(colVal(c)));
    const picked = new Set();
    const first = cols.find(c => c.id === (l.map.code || {}).col) || cols.find(c => c.id === (l.map.street || {}).col) || cols[0];
    if (first) picked.add(first.id);
    const chipsEl = ui.h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' });
    const drawChips = () => chipsEl.replaceChildren(ui.h('span', { class: 'small', style: 'font-weight:700' }, 'חפש לפי:'), ...cols.map(c => ui.h('button', { class: 'chip' + (picked.has(c.id) ? ' on' : ''), title: c.name, onclick: () => {
      picked.has(c.id) ? picked.delete(c.id) : picked.add(c.id);
      q.value = cols.filter(x => picked.has(x.id)).map(colVal).join(' ');
      drawChips(); if (q.value) freeSearch();
    } }, ui.h('span', { class: 'muted' }, c.name + ': '), colVal(c))));
    q.value = cols.filter(x => picked.has(x.id)).map(colVal).join(' ');
    drawChips();
    // איפה לחפש בדרייב: בתיקייה של הרשימה (ברירת מחדל, אם נבחרה) או בארכיון הרגיל
    let scope = l.folder ? 'list' : 'all';
    const scopeEl = ui.h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;align-items:center' });
    const drawScope = async () => {
      const arch = await DB.getKV('gdArchive', null);
      const set = v => { scope = v; drawScope(); if (q.value.trim()) freeSearch(); };
      scopeEl.replaceChildren(ui.h('span', { class: 'small', style: 'font-weight:700' }, 'בדרייב:'),
        l.folder ? ui.h('button', { class: 'chip' + (scope === 'list' ? ' on' : ''), onclick: () => set('list') }, '📁 ' + l.folder.name) : null,
        ui.h('button', { class: 'chip' + (scope === 'all' ? ' on' : ''), onclick: () => set('all') }, '🗂 הארכיון הרגיל' + (arch ? ` (${arch.name.split(' / ').pop()})` : ' (כל הדרייב)')),
        ui.h('button', { class: 'link-btn small', onclick: () => pickListFolder(l, () => { scope = 'list'; drawScope(); }) }, l.folder ? 'החלף תיקייה לרשימה' : '📁 בחר תיקייה לרשימה'));
    };
    drawScope();
    const qBtn = ui.h('button', { class: 'btn', onclick: () => freeSearch() }, '🔎 חפש סקר קודם');
    // (1.239, ori) עיון בתיקיות: כשהקובץ רשום קצת אחרת והחיפוש לא מוצא. מתחיל בתיקייה של הרשימה (או בארכיון),
    // ומשם נכנסים, עולים למעלה, אחורה וקדימה. לחיצה על קובץ אקסל פותחת מתחתיו את אותם כפתורים כמו בתוצאות החיפוש
    const browseBtn = ui.h('button', { class: 'btn', onclick: async () => {
      if (navigator.onLine === false || !(await OD.connected())) { ui.toast('העיון בתיקיות צריך קליטה וחיבור לגוגל דרייב', 3000); return; }
      const start = scope === 'list' && l.folder ? l.folder : await DB.getKV('gdArchive', null);
      status.textContent = 'עיון בתיקיות בדרייב: 📁 נכנס לתיקייה, ⬆ עולה לתיקייה שמעל, → אחורה ← קדימה, ולחיצה על חלק בנתיב קופצת אליו. לחיצה על קובץ (אקסל, או PDF של סקר מהאפליקציה) מראה מה אפשר לעשות איתו.';
      // (1.282) גם PDF של סקר מהאפליקציה: לחיצה עליו מראה את הסקר השמור (נתונים ותמונות מקוריות), לא את הקובץ
      const byName = appByName((await appEntries(l)).list);
      box.replaceChildren(ui.browseDrive({ start, files: { test: n => /\.xls[xm]?$/i.test(n) || (/\.pdf$/i.test(n) && byName(n).length > 0) },
        onFile: (f, path) => /\.pdf$/i.test(f.name) ? ui.h('div', { class: 'stack' }, ...byName(f.name).map(e => appCard(Object.assign({}, e, { sc: 0 })))) : fileCard({ kind: 'file', f, path: path.slice(-5), year: yearOf(path, f), sc: 0 }) }));
    } }, '📂 עיון בתיקיות');
    q.addEventListener('keydown', e => { if (e.key === 'Enter') freeSearch(); });
    const ov = ui.h('div', { class: 'modal', onclick: e => { if (e.target === ov) close(true); } },
      ui.h('div', { class: 'card stack', style: 'max-width:720px;width:96%' },
        xBtn(ui.h, () => close(true)),
        ui.h('h2', { style: 'margin:0;font-size:21px' }, 'סקר עבור ' + title),
        ui.h('div', { class: 'muted small' }, [v.code ? 'סמל ' + v.code : null, v.manager ? 'מנהל/ת: ' + v.manager : null, l.project ? 'פרויקט ' + l.project : null].filter(Boolean).join(' · ')),
        ui.h('button', { class: 'btn big block', onclick: () => { close(); ui.lists.blank(l.type || 'safety', applier(l, r, v, false)); } }, '➕ סקר חדש ריק (בלי סקר קודם)'),
        chipsEl, scopeEl,
        ui.h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, q, qBtn, browseBtn),
        status, box,
        ui.h('button', { class: 'btn', onclick: () => close(true) }, 'ביטול')));
    document.body.append(ov);
    unBack = backClose(ov, () => ov.remove());

    const busy = async (btn, fn) => { for (const b of ov.querySelectorAll('button')) b.disabled = true; try { await fn(); } finally { if (document.body.contains(ov)) { close(); } } };
    // רק לקשר (בלי לפתוח עכשיו): "פתח" בטבלה ימשיך מהסקר הזה
    const linkBtn = x => r.sid ? null : ui.h('button', { class: 'btn', title: 'השורה תזכור את הסקר הזה, ו"פתח" ימשיך ממנו', onclick: async () => {
      r.prev = Object.assign(prevOf(x), { manual: true }); r.u = Date.now(); await save(l); close();
      const nOther = await mirrorPrev(l, r).catch(() => 0); if (onLinked) onLinked();
      if (nOther) ui.toast(`הקישור עבר גם לאותו מוסד ב-${nOther} רשימות נוספות`, 3000);
      afterLink(l, r, onLinked);
    } }, '🔗 קשר לשורה');
    const recent = e => e.date && (Date.now() - new Date(e.date).getTime()) < 120 * 864e5;
    const appCard = e => {
      const sub = [e.code ? 'סמל ' + e.code : null, [e.street, e.city].filter(Boolean).join(', '), e.finished ? '✓ הסתיים' : null].filter(Boolean).join(' · ');
      const cont = recent(e);
      return ui.h('div', { class: 'card stack wl-cand' + (e.sc >= 7 ? ' best' : '') },
        ui.h('div', { class: 'row', style: 'gap:8px;align-items:center' }, ui.h('span', { class: 'wl-year' }, (e.date || '').slice(0, 4) || '—'),
          ui.h('b', { style: 'flex:1;min-width:0' }, (e.siteName || e.site || 'סקר')), ui.h('span', { class: 'muted small' }, ui.fmtDate(e.date))),
        ui.h('div', { class: 'muted small' }, 'באפליקציה · ' + sub),
        ui.h('div', { class: 'row' },
          cont ? ui.h('button', { class: 'btn primary', onclick: ev => busy(ev.currentTarget, async () => {
            r.sid = e.id; r.u = Date.now(); await save(l); await linkTwins(r, e.id, l);
            if (e.local) ui.go('#/s/' + e.id); else await ui.lists.fromCloud(e, false, ev.currentTarget);
          }) }, 'המשך את הסקר הזה') : null,
          ui.h('button', { class: 'btn' + (cont ? '' : ' primary'), onclick: ev => busy(ev.currentTarget, () => ui.lists.fromApp(e, ev.currentTarget, applier(l, r, v, true))) },
            'סקר חדש מהיום על בסיסו'), linkBtn(e)));
    };
    const fileCard = x => ui.h('div', { class: 'card stack wl-cand' + (x.sc >= 7 ? ' best' : '') },
      ui.h('div', { class: 'row', style: 'gap:8px;align-items:center' }, ui.h('span', { class: 'wl-year' }, x.year || '—'),
        ui.h('b', { style: 'flex:1;min-width:0;overflow-wrap:anywhere' }, '📄 ' + x.f.name.replace(/\.xls[xm]$/i, ''))),
      ui.h('div', { class: 'muted small' }, [x.path.join(' / '), x.f.lastModifiedDateTime ? 'עודכן ' + ui.fmtDate(x.f.lastModifiedDateTime.slice(0, 10)) : ''].filter(Boolean).join(' · ')),
      ui.h('div', { class: 'row' },
        ui.h('button', { class: 'btn primary', onclick: ev => busy(ev.currentTarget, () => ui.lists.fromArchive(x.f, x.path, ev.currentTarget, applier(l, r, v, true))) }, '📂 סקר חדש מהיום (עם העצים והתמונות)'),
        ui.h('a', { class: 'btn', href: 'https://drive.google.com/file/d/' + encodeURIComponent(x.f.id) + '/view', target: '_blank', rel: 'noopener' }, 'הצג את האקסל'), linkBtn(x)));
    // חיפוש חופשי כמו ב"חיפוש סקרים בענן": בסקרים של האפליקציה (שם, סמל, רחוב, עיר, פרויקט) ובארכיון בדרייב
    async function freeSearch() {
      const t = q.value.trim();
      if (!t) return;
      qBtn.disabled = true; status.textContent = 'מחפש…';
      try {
        const words = norm(t).split(' ').filter(Boolean);
        const { odOn, list } = await appEntries(l);
        const app = list.filter(e => { const hay = norm([e.code, e.siteName, e.street, e.city, e.project, e.site, e.manager].join(' ')); return words.every(w => hay.includes(w)); })
          .sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 25).map(e => Object.assign(e, { sc: 0 }));
        let found = [];
        if (odOn) {
          status.textContent = scope === 'list' ? `מחפש גם בתיקייה "${l.folder.name}" בדרייב…` : 'מחפש גם בארכיון בגוגל דרייב…';
          found = dropCopies(await archiveFiles([t], scope === 'list' ? l.folder : null), list).sort((a, b) => (b.year || '').localeCompare(a.year || '') || (b.f.lastModifiedDateTime || '').localeCompare(a.f.lastModifiedDateTime || ''));
        }
        const n = app.length + found.length;
        status.textContent = n ? `${app.length} סקרים באפליקציה ו-${found.length} קבצים בארכיון עבור "${t}" (מהחדש לישן):`
          : `לא נמצא דבר עבור "${t}"` + (odOn ? '' : ' (בלי חיבור לגוגל דרייב החיפוש רק בטאבלט)');
        box.replaceChildren(...app.map(appCard), ...found.slice(0, 40).map(x => fileCard(Object.assign(x, { sc: words.every(w => hasWord(norm(x.f.name), w)) ? 7 : 0 }))));
      } catch (e) { status.textContent = 'החיפוש נכשל: ' + e.message; }
      finally { qBtn.disabled = false; }
    }
  }
