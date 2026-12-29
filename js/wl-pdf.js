// רשימות עבודה: PDF אחד לכמה סקרים, שליחה במייל
'use strict';
  // ---------- PDF אחד לכמה סקרים / שליחה במייל (1.175, 1.178, ori) ----------
  // בוחרים שורות מהרשימה (לפי הסינון והמיון שעל המסך), או את כולן. גם סקר שלא נעשה לו "סיום סקר" (בעבודה) נכלל.
  // "הפק PDF": קובץ אחד "ריכוז דוחות" שנפתח בתוך האפליקציה.
  // "שליחה במייל": חלון השיתוף (Gmail) עם PDF אחד "ריכוז דוחות" או קובץ לכל סקר, ואפשר לצרף את דוח המנהלים של הרשימה
  const COMBINED_NAME = 'ריכוז דוחות';
  // מחשב (לא טלפון/טאבלט): שם חלון השיתוף לא פותח את Gmail
  const isDesktop = () => !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  // חלון השיתוף (Gmail): 'ok', 'gesture' (צריך לחיצה נוספת) או הודעת שגיאה
  async function shareOut(files, subject, body) {
    if (!(navigator.canShare && navigator.share)) { await App.shareFiles(files, subject, body); return 'ok'; }
    const badType = files.filter(f => !/\.(pdf|jpe?g|png|webp|gif|txt|csv)$/i.test(f.name));
    if (badType.length) return `אנדרואיד לא מאפשר לשתף מהדפדפן את הקבצים: ${badType.map(f => f.name).join(', ')}. הורד אותם וצרף ב-Gmail.`;
    if (!navigator.canShare({ files })) return `הדפדפן לא מאפשר לשתף את הקבצים האלה (${files.length} קבצים). הורד אותם וצרף ב-Gmail.`;
    try { await navigator.share({ files, title: subject, text: body }); return 'ok'; }
    catch (e) {
      if (e.name === 'AbortError') return 'ok';
      if (e.name === 'NotAllowedError') return 'gesture';
      return 'השיתוף נכשל: ' + ((e && e.message) || e);
    }
  }
  const SHARE_MAX_FILES = 10, SHARE_MAX_BYTES = 45 * 1048576;
  // (1.184) אנדרואיד משתף מהדפדפן רק סוגי קבצים מסוימים (PDF, תמונות, טקסט…), לא אקסל ולא ZIP — אחרת חלון השיתוף לא נפתח בכלל.
  // לכן דוח המנהלים (אקסל) יורד לטאבלט, ומעל 10 קבצים (או 45MB) קבצי ה-PDF של כל סקר נארזים ב-ZIP שיורד לטאבלט
  // (מצרפים אותו ב-Gmail מ"הורדות"), וריכוז הדוחות ודוח המנהלים נפתחים ב-Gmail כקבצים רגילים
  // force: (1.188, ori) בחר בעצמו "ZIP אחד" לקבצים של כל סקר
  async function packForShare(files, say, force) {
    const total = files.reduce((a, f) => a + f.size, 0);
    if (!force && files.length <= SHARE_MAX_FILES && total <= SHARE_MAX_BYTES) return { share: files, zip: null };
    const keep = files.filter(f => f.name.startsWith(COMBINED_NAME) || !/\.pdf$/i.test(f.name));
    const each = files.filter(f => !keep.includes(f));
    if (!each.length) return { share: files, zip: null };
    say(`אורז ${each.length} קבצי PDF לקובץ ZIP אחד…`);
    const zip = new JSZip(), used = new Set();
    for (const f of each) { let n = f.name, k = 2; while (used.has(n)) n = f.name.replace(/(\.pdf)?$/i, ` (${k++}).pdf`); used.add(n); zip.file(n, f); }
    const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
    return { share: keep, zip: new File([blob], 'דוחות לפי סקר.zip', { type: 'application/zip' }) };
  }
  // opt (1.277, ori: "שאוכל למיין גם לפי הקב"ט וגם לפי השכונה וכל האפשרויות, וגם לבחור את הכל"):
  // all = כל שורות הרשימה במיון של הטבלה, filt = הסינון שעל הטבלה (נקודת התחלה), only = 'mgr' (כפתור דוח מנהלים: מסומן רק דוח מנהלים), hide = עמודות מוסתרות
  function combinedPdfDialog(l, shownRows, stateOf, mode, opt) {
    const ui = U(), { h } = ui;
    opt = opt || {};
    const seen = new Set();
    const base = (opt.all || shownRows).filter(r => r.sid && !r.deleted && stateOf(r).k !== 'todo' && !seen.has(r.sid) && seen.add(r.sid));
    const sel = new Set(base.map(r => r.id));
    // סינון ומיון בתוך החלון: לפי כל עמודה של הרשימה (מפקח עבודה, שכונה, סוג מוסד…). סינון שעל הטבלה עובר לכאן בפתיחה
    const cols = l.cols.filter(c => base.some(r => clean(r.cells[c.id])));
    const colsOrd = [...cols.filter(c => !(opt.hide || []).includes(c.id)), ...cols.filter(c => (opt.hide || []).includes(c.id))];
    const vOf = (r, cid) => clean(r.cells[cid]);
    const cmpV = (a, b) => (a === '') - (b === '') || a.localeCompare(b, 'he', { numeric: true, sensitivity: 'base' });
    const dfilt = {};
    for (const [cid, set] of Object.entries(opt.filt || {})) if (cols.some(c => c.id === cid)) dfilt[cid] = new Set(set);
    let dsort = null; // {col, dir}; null = הסדר של הטבלה
    let rows = base;
    const filtBox = h('div', { class: 'stack', style: 'gap:6px' });
    const listEl = h('div', { class: 'stack', style: 'overflow:auto;flex:1;min-height:0' });
    const nameOf = r => { const t = labelOf(l, r); return t !== 'שורה' ? t : (Object.values(r.cells || {}).map(clean).find(Boolean) || t); };
    const status = h('div', { class: 'small', role: 'status' });
    const count = h('b');
    // (1.189, ori) במקום "הפק PDF": הורדת הקבצים שסומנו (ריכוז דוחות / כל סקר נפרד או ZIP / דוח מנהלים)
    const btnPdf = h('button', { class: 'btn' + (mode === 'mail' ? '' : ' primary big') }, '⬇ הורדת קבצים');
    const btnMail = h('button', { class: 'btn' + (mode === 'mail' ? ' primary big' : '') }, '✉ שליחה במייל');
    // (1.180, ori) בחירה מרובה: ריכוז דוחות, PDF לכל סקר, דוח מנהלים — אפשר כמה ביחד
    const cbOne = h('input', { type: 'checkbox', checked: opt.only !== 'mgr', style: 'width:20px;height:20px' });
    const cbEach = h('input', { type: 'checkbox', style: 'width:20px;height:20px' });
    const cbRow = (cb, t) => h('label', { class: 'row small', style: 'gap:6px;cursor:pointer' }, cb, t);
    // (1.188, ori) הקבצים של כל סקר: אחד אחד או בתוך ZIP אחד (בטאבלט מעל 10 קבצים תמיד ZIP — מגבלה של אנדרואיד)
    const zipR = (v, t, on) => h('label', { class: 'row small', style: 'gap:6px;cursor:pointer' }, h('input', { type: 'radio', name: 'wlEachZip', value: v, checked: on || null }), t);
    const eachHow = h('div', { class: 'stack', style: 'gap:2px;margin-inline-start:28px' }, zipR('sep', 'כל סקר כקובץ PDF נפרד', true), zipR('zip', 'כל הסקרים בתוך קובץ ZIP אחד'));
    const syncHow = () => { eachHow.style.display = cbEach.checked ? '' : 'none'; };
    cbEach.addEventListener('change', syncHow); syncHow();
    const kindBox = h('div', { class: 'stack', style: 'gap:4px' }, cbRow(cbOne, `PDF אחד לכל הסקרים ("${COMBINED_NAME}")`), cbRow(cbEach, 'קובץ PDF נפרד לכל סקר'), eachHow);
    const mgr = h('input', { type: 'checkbox', checked: opt.only === 'mgr' || null, style: 'width:20px;height:20px' });
    const mailOpts = h('div', { class: 'stack', style: 'gap:6px;border-top:1px solid var(--line, #ddd);padding-top:8px' },
      h('b', { class: 'small' }, mode === 'mail' ? 'לצרף למייל (אפשר לסמן כמה):' : 'מה להוריד (אפשר לסמן כמה):'), kindBox,
      h('label', { class: 'row small', style: 'gap:6px;cursor:pointer' }, mgr, mode === 'mail' ? 'דוח מנהלים (אקסל) של הסקרים שסימנת: יורד לטאבלט, ומצרפים אותו ב-Gmail' : 'דוח מנהלים (אקסל) של הסקרים שסימנת'), okMarkOn(l) ? stateColsBox(l, cols, mgr) : null);
    const boxes = new Map(base.map(r => [r.id, h('input', { type: 'checkbox', checked: true, style: 'width:22px;height:22px;flex:none', onchange: e => { e.target.checked ? sel.add(r.id) : sel.delete(r.id); upd(); } })]));
    let busy = false;
    // מה שנבחר בפועל = מסומן וגם מוצג אחרי הסינון, לפי הסדר שבחלון
    const chosen = () => rows.filter(r => sel.has(r.id));
    const upd = () => { const n = chosen().length; count.textContent = `נבחרו ${n} מתוך ${rows.length}` + (rows.length < base.length ? ` (מוצגים ${rows.length} מתוך ${base.length})` : ''); btnPdf.disabled = btnMail.disabled = !n || busy; };
    const setAll = on => { rows.forEach(r => { boxes.get(r.id).checked = on; on ? sel.add(r.id) : sel.delete(r.id); }); upd(); };
    const colName = cid => (l.cols.find(c => c.id === cid) || {}).name || '';
    // הערכים של עמודה, עם מספר השורות לכל ערך (בתוך שאר הסינונים)
    function valuesPanel(cid) {
      const others = base.filter(r => Object.entries(dfilt).every(([k, set]) => k === cid || set.has(vOf(r, k))));
      const cnt = new Map();
      for (const r of others) { const v = vOf(r, cid); cnt.set(v, (cnt.get(v) || 0) + 1); }
      const vals = [...cnt.keys()].sort(cmpV);
      const pick = new Set(dfilt[cid] ? vals.filter(v => dfilt[cid].has(v)) : vals);
      const apply = () => { if (vals.every(v => pick.has(v))) delete dfilt[cid]; else dfilt[cid] = new Set(pick); refresh(); };
      const all = h('input', { type: 'checkbox', checked: vals.every(v => pick.has(v)), onchange: e => { vals.forEach(v => e.target.checked ? pick.add(v) : pick.delete(v)); panel.querySelectorAll('input[data-v]').forEach(x => { x.checked = e.target.checked; }); } });
      const panel = h('div', { class: 'card stack', style: 'gap:2px;padding:8px;max-height:38vh;overflow:auto' },
        h('b', { class: 'small' }, 'סינון לפי "' + colName(cid) + '"'),
        h('label', { class: 'row small', style: 'gap:6px;cursor:pointer;font-weight:700' }, all, '(בחר הכל)'),
        ...vals.map(v => h('label', { class: 'row small', style: 'gap:6px;cursor:pointer' },
          h('input', { type: 'checkbox', 'data-v': '1', checked: pick.has(v), onchange: e => { e.target.checked ? pick.add(v) : pick.delete(v); all.checked = vals.every(x => pick.has(x)); } }), `${v || '(ריקים)'} (${cnt.get(v)})`)),
        h('div', { class: 'row', style: 'gap:6px;margin-top:4px' },
          h('button', { class: 'btn primary', onclick: apply }, 'אישור'),
          h('button', { class: 'btn', onclick: () => { delete dfilt[cid]; refresh(); } }, 'נקה'),
          h('button', { class: 'btn', onclick: () => refresh() }, 'ביטול')));
      return panel;
    }
    function drawFilters(openCid) {
      const colSel = h('select', { class: 'in', style: 'flex:1;min-width:150px', 'aria-label': 'סינון לפי עמודה', onchange: e => { if (e.target.value) drawFilters(e.target.value); } },
        h('option', { value: '' }, '🔽 סינון לפי עמודה (מפקח עבודה, שכונה…)'), ...colsOrd.map(c => h('option', { value: c.id }, c.name + (dfilt[c.id] ? ' ⧩' : ''))));
      const sortSel = h('select', { class: 'in', style: 'flex:1;min-width:150px', 'aria-label': 'מיון', onchange: e => {
        const [cid, dir] = e.target.value.split('|'); dsort = cid ? { col: cid, dir: +dir } : null; refresh(); } },
        h('option', { value: '', selected: !dsort || null }, '↕ מיון: כמו בטבלה'),
        ...colsOrd.flatMap(c => [1, -1].map(d => h('option', { value: c.id + '|' + d, selected: dsort && dsort.col === c.id && dsort.dir === d ? '' : null }, `↕ מיון: ${c.name} ${d === 1 ? '(א→ת)' : '(ת→א)'}`))));
      const chips = Object.entries(dfilt).map(([cid, set]) => h('span', { class: 'chip on', style: 'gap:4px' },
        h('button', { style: 'background:none;border:0;color:inherit;cursor:pointer;padding:0', onclick: () => drawFilters(cid) }, `${colName(cid)}: ${[...set].map(v => v || '(ריקים)').join(', ')}`),
        h('button', { 'aria-label': 'הסר סינון', style: 'background:none;border:0;color:inherit;cursor:pointer;padding:0 2px', onclick: () => { delete dfilt[cid]; refresh(); } }, '✕')));
      filtBox.replaceChildren(...[h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, colSel, sortSel),
        chips.length ? h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, ...chips, h('button', { class: 'btn', onclick: () => { for (const k in dfilt) delete dfilt[k]; refresh(); } }, 'נקה סינון')) : null,
        openCid ? valuesPanel(openCid) : null].filter(Boolean));
    }
    function refresh() {
      rows = base.filter(r => Object.entries(dfilt).every(([cid, set]) => set.has(vOf(r, cid))));
      if (dsort) { const { col, dir } = dsort; rows = rows.slice().sort((a, b) => { const x = vOf(a, col), y = vOf(b, col); return (x === '') - (y === '') || dir * cmpV(x, y); }); }
      drawFilters();
      listEl.replaceChildren(...(rows.length ? rows.map(r => {
        const st = stateOf(r);
        return h('label', { class: 'row', style: 'gap:10px;align-items:flex-start;cursor:pointer;padding:4px 0' }, boxes.get(r.id),
          h('span', {}, h('b', {}, nameOf(r)), h('br'), h('span', { class: 'muted small' }, [st.t, st.d].filter(Boolean).join(' · '))));
      }) : [h('div', { class: 'muted small' }, base.length ? 'אין סקרים שמתאימים לסינון.' : 'אין ברשימה סקרים שנפתחו.')]));
      upd();
    }
    const close = () => { if (!busy) ov.remove(); };
    const say = t => { status.replaceChildren(t); };
    // הסקרים שנבחרו, מהטאבלט או מגוגל דרייב, לפי הסדר שבטבלה
    async function loadSel() {
      const want = chosen();
      let idx = null;
      const surveys = [], missing = [];
      for (let i = 0; i < want.length; i++) {
        const r = want[i];
        say(`טוען סקרים… ${i + 1}/${want.length}`);
        let s = await DB.getSurvey(r.sid);
        if (!s || !s.trees) {
          if (!idx) idx = navigator.onLine !== false && await OD.connected() ? await Sync.cloudIndex().catch(() => []) : [];
          const e = idx.find(x => x.id === r.sid);
          s = e ? await Sync.loadSurvey(e).catch(() => null) : null;
        }
        if (!s || s.deleted || !s.trees) missing.push(nameOf(r)); else { if (okMarkOn(l)) s.odOkName = true; surveys.push(s); }
      }
      return { surveys, missing };
    }
    const run = fn => async () => {
      busy = true; upd();
      try { await fn(); } catch (e) { say('⚠ ' + ((e && e.message) || e)); }
      finally { busy = false; upd(); }
    };
    btnPdf.onclick = run(async () => {
      const c = await collect('סמן אילו קבצים להוריד');
      if (!c) return;
      const { files, mgrFile, bad } = c;
      const wantZip = cbEach.checked && (eachHow.querySelector('input:checked') || {}).value === 'zip';
      const pk = wantZip && files.length ? await packForShare(files, say, true) : { share: files, zip: null };
      const dl = (pk.zip ? [...pk.share, pk.zip] : files).concat(mgrFile ? [mgrFile] : []);
      if (!dl.length) { say('לא נוצרו קבצים. ' + [...new Set(bad)].join(', ')); return; }
      say('מוריד את הקבצים…');
      for (const f of dl) { ui.downloadFile(f, f.name); await new Promise(r => setTimeout(r, 350)); }
      if (bad.length) ui.toast('לא נכללו: ' + [...new Set(bad)].join(', '), 7000);
      status.replaceChildren(h('div', {}, `✓ ${dl.length} קבצים ירדו ל"הורדות": ${dl.map(f => f.name).join(', ')}` + (bad.length ? `. לא נכללו: ${[...new Set(bad)].join(', ')}` : '')),
        h('div', { class: 'muted small' }, 'אם הדפדפן שאל אם להתיר הורדה של כמה קבצים, אשר.'),
        h('button', { class: 'btn', onclick: () => dl.forEach((f, i) => setTimeout(() => ui.downloadFile(f, f.name), i * 350)) }, '⬇ הורד שוב'));
    });
    // הקבצים שנבחרו (ריכוז דוחות, PDF לכל סקר, דוח מנהלים) — למייל ולהורדה
    async function collect(what) {
      if (!cbOne.checked && !cbEach.checked && !mgr.checked) { say(what); return null; }
      // דוח מנהלים לבד: לא טוענים את הסקרים פעמיים (הדוח טוען אותם בעצמו)
      const pdfs = cbOne.checked || cbEach.checked;
      const { surveys, missing } = pdfs ? await loadSel() : { surveys: [], missing: [] };
      if (pdfs && !surveys.length) { say('לא נמצאו סקרים' + (missing.length ? ': ' + missing.join(', ') : '')); return null; }
      const files = [], bad = missing.slice(), sentIds = new Set();
      const asFile = (b, n, type) => new File([b], ui.shareName(n), { type });
      const badOf = (s, e) => (s.siteName || s.site || 'סקר') + ' (' + e + ')';
      if (cbOne.checked) {
        const pdf = await App.combinedPdf(surveys, supTitleOn(l) ? supFile(COMBINED_NAME, supNames(l, chosen().filter(r => surveys.some(s => s.id === r.sid)))) : COMBINED_NAME, say);
        (pdf.failed || []).forEach(f => bad.push(badOf(f.s, f.err)));
        if (pdf.blob) { files.push(asFile(pdf.blob, pdf.name, 'application/pdf')); pdf.surveys.forEach(s => sentIds.add(s.id)); }
      }
      if (cbEach.checked) {
        for (let i = 0; i < surveys.length; i++) {
          const s = surveys[i], tag = `${i + 1}/${surveys.length} ${s.siteName || s.site || ''}`.trim();
          try {
            const pdf = await App.surveyPdf(s, t => say(`${tag}: ${t}`));
            if (!pdf || !pdf.blob) throw new Error('אין PDF');
            files.push(asFile(pdf.blob, pdf.name, 'application/pdf')); sentIds.add(s.id);
          } catch (e) { bad.push(badOf(s, (e && e.message) || e)); }
        }
      }
      const sent = surveys.filter(s => sentIds.has(s.id) || (!cbOne.checked && !cbEach.checked));
      let mgrFile = null;
      if (mgr.checked) {
        const r = await buildManagersReport(l, say, chosen().map(x => x.id)).catch(e => { bad.push('דוח מנהלים (' + e.message + ')'); return null; });
        // (1.186, ori) דוח המנהלים נשאר אקסל ויורד לטאבלט (אנדרואיד לא משתף אקסל); מצרפים אותו ב-Gmail מ"הורדות"
        if (r) mgrFile = new File([r.blob], ui.shareName(r.name), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      }
      return { files, mgrFile, sent, bad };
    }
    btnMail.onclick = run(async () => {
      const c = await collect('סמן מה לצרף למייל');
      if (!c) return;
      const { files, mgrFile, sent, bad } = c;
      if (mgrFile) ui.downloadFile(mgrFile, mgrFile.name);
      const mgrNote = mgrFile ? `. דוח המנהלים (אקסל) ירד ל"הורדות": "${mgrFile.name}"` : '';
      if (!files.length) { say((mgrFile ? '✓ אין קובצי PDF למייל' : 'לא נוצרו קבצים לשליחה') + mgrNote + (bad.length ? '. ' + [...new Set(bad)].join(', ') : '')); return; }
      // (1.181, 1.183, 1.184 ori) חלון השיתוף של אנדרואיד: עד 10 קבצים, ורק PDF/תמונות (לא ZIP ולא אקסל). מעל 10: ה-PDF של כל סקר ב-ZIP שיורד לטאבלט.
      // ריכוז דוחות ודוח מנהלים תמיד קבצים רגילים. לא לחלק לכמה מיילים (ori ביטל)
      // (1.187, ori) במחשב חלון השיתוף של Windows לא מגיע ל-Gmail: כל הקבצים יורדים ל"הורדות" (בלי ZIP, אין מגבלה), ונפתח Gmail בדפדפן עם נושא וגוף
      if (isDesktop()) {
        const { subject, body } = App.mailText(sent);
        const url = 'https://mail.google.com/mail/?view=cm&fs=1&su=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
        const wantZip = cbEach.checked && (eachHow.querySelector('input:checked') || {}).value === 'zip';
        const pk = wantZip ? await packForShare(files, say, true) : { share: files, zip: null };
        const dlFiles = pk.zip ? [...pk.share, pk.zip] : files;
        say('מוריד את הקבצים…');
        for (const f of dlFiles) { ui.downloadFile(f, f.name); await new Promise(r => setTimeout(r, 350)); }
        const names = dlFiles.map(f => f.name).concat(mgrFile ? [mgrFile.name] : []);
        const info = `✓ ${names.length} קבצים ירדו ל"הורדות": ${names.join(', ')}` + (bad.length ? `. לא נכללו: ${[...new Set(bad)].join(', ')}` : '');
        if (bad.length) ui.toast('לא נכללו: ' + [...new Set(bad)].join(', '), 7000);
        const opened = window.open(url, '_blank', 'noopener');
        status.replaceChildren(h('div', {}, info),
          h('div', { class: 'small', style: 'font-weight:600' }, 'Gmail בדפדפן לא מאפשר לאתר אחר לצרף אליו קבצים, אז צריך לצרף אותם ביד: גרור את הקבצים מ"הורדות" לחלון ההודעה (או 📎 ← סמן אותם ב"הורדות"). אם הדפדפן שאל אם להתיר הורדה של כמה קבצים, אשר.'),
          h('div', { class: 'row' },
            h('a', { class: 'btn' + (opened ? '' : ' primary big'), href: url, target: '_blank', rel: 'noopener' }, '✉ פתח את Gmail'),
            h('button', { class: 'btn', onclick: () => dlFiles.concat(mgrFile ? [mgrFile] : []).forEach((f, i) => setTimeout(() => ui.downloadFile(f, f.name), i * 350)) }, '⬇ הורד שוב את הקבצים')));
        return;
      }
      const packed = await packForShare(files, say, cbEach.checked && (eachHow.querySelector('input:checked') || {}).value === 'zip'), out = packed.share;
      const { subject, body } = App.mailText(sent);
      const mb = Math.round(out.reduce((a, f) => a + f.size, 0) / 1048576 * 10) / 10;
      const zipNote = (packed.zip ? `. קבצי ה-PDF של כל סקר נשמרו ב"הורדות" בקובץ "${packed.zip.name}" (אנדרואיד לא מצרף ZIP דרך השיתוף)` : '') + mgrNote
        + (packed.zip || mgrFile ? '. ב-Gmail לחץ 📎 ← צרף קובץ ← הורדות' : '');
      if (packed.zip) ui.downloadFile(packed.zip, packed.zip.name);
      const info = `${out.length} קבצים במייל (${mb}MB): ${out.map(f => f.name).join(', ')}` + zipNote + (bad.length ? `. לא נכללו: ${[...new Set(bad)].join(', ')}` : '');
      if (bad.length) ui.toast('לא נכללו: ' + [...new Set(bad)].join(', '), 7000);
      const fail = msg => status.replaceChildren(h('div', {}, info), h('div', { style: 'color:var(--danger)' }, '⚠ ' + msg),
        h('button', { class: 'btn', onclick: () => out.forEach(f => ui.downloadFile(f, f.name)) }, '⬇ הורד את הקבצים'));
      // ההכנה לוקחת זמן, ואז הדפדפן כבר לא מרשה לפתוח את חלון השיתוף בלי לחיצה נוספת
      const r = await shareOut(out, subject, body);
      if (r === 'ok') { say('✓ ' + info); return; }
      if (r !== 'gesture') { fail(r); return; }
      status.replaceChildren(h('div', {}, info), h('button', { class: 'btn primary big', onclick: async () => {
        const r2 = await shareOut(out, subject, body);
        if (r2 === 'ok') say('✓ ' + info);
        else fail(r2 === 'gesture' ? 'הטאבלט לא פתח את חלון השיתוף. נסה שוב, או הורד את הקבצים וצרף אותם ב-Gmail.' : r2);
      } }, '✉ לחץ לפתיחת המייל'));
    });
    const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) close(); } },
      h('div', { class: 'card stack', style: 'max-width:620px;width:96%;max-height:92vh;display:flex;flex-direction:column' },
        h('h2', { style: 'margin:0;font-size:20px' }, mode === 'mail' ? 'שליחת כמה סקרים במייל' : opt.only === 'mgr' ? 'דוח מנהלים' : 'הורדת קבצים של כמה סקרים'),
        h('div', { class: 'muted small' }, 'סמן את הסקרים. אפשר לסנן ולמיין לפי כל עמודה (מפקח עבודה, שכונה…); הסינון שעל הטבלה כבר מופעל כאן. הקבצים נוצרים לפי הסדר שבחלון. נכללים גם סקרים שעוד לא נעשה להם "סיום סקר".'),
        base.length ? filtBox : null,
        base.length ? h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => setAll(true) }, '☑ סמן הכל'), h('button', { class: 'btn', onclick: () => setAll(false) }, '☐ נקה הכל'), count) : null,
        listEl,
        mailOpts,
        h('div', { class: 'row' }, ...(mode === 'mail' ? [btnMail, btnPdf] : [btnPdf, btnMail]), h('button', { class: 'btn', onclick: close }, 'סגור')),
        status));
    document.body.append(ov);
    refresh();
  }

  // (1.289, ori) כלל supTitle בכישור "ירושלים כללי": שם מפקח העבודה במקום שם הרשימה, בדוח מנהלים (שורה מתחת לכותרת + שם הקובץ) ובשם הקובץ של ריכוז דוחות. בלי שנה.
  const supTitleOn = l => skillOn(l, 'supTitle');
  // מפקחי העבודה של השורות rs: עד 3 בשמם, יותר = המספר שלהם. '' כשאין
  function supNames(l, rs) {
    const sp = kabatSpell(l), names = [...new Set(rs.map(r => kabatOfRow(l, r, sp)).filter(Boolean))];
    return names.length > 3 ? names.length + ' מפקחי עבודה' : names.join(', ');
  }
  const supFile = (base, sup) => U().safeName([base, sup].filter(Boolean).join(' - '));

  // ---------- גיליון "מצב המוסדות" בדוח מנהלים (1.292, ori) ----------
  // עמודות פרטי המוסד שנבחרו לגיליון, לפי הסדר: מזהי עמודות של הרשימה + STATE_DATE. נשמר ברשימה (l.stateCols), לכל המכשירים.
  // בלי בחירה: סמל, שם, כתובת ועיר. "מצב" תמיד העמודה האחרונה
  const STATE_DATE = '*date';
  const siteNameCol = l => l.cols.find(c => /שם\s*ה?(מוסד|מעון|גן|אתר|בית\s*ספר)/.test(c.name)) || null;
  const stateColName = (l, id) => id === STATE_DATE ? 'תאריך הסקר' : (l.cols.find(c => c.id === id) || {}).name;
  function stateCols(l) {
    const m = k => (l.map[k] || {}).col;
    return [...new Set(l.stateCols || [m('code'), (siteNameCol(l) || {}).id || m('siteName'), m('street'), m('city')])].filter(id => id && stateColName(l, id));
  }
  // הבחירה בחלון ההורדה: לחיצה על עמודה מוסיפה אותה בסוף או מורידה אותה, והמספר = הסדר בגיליון
  function stateColsBox(l, cols, mgr) {
    const { h } = U();
    const chips = h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;max-height:24vh;overflow:auto;padding:6px 0' }), sum = h('summary', { class: 'small', style: 'cursor:pointer;padding:4px 0' });
    const draw = () => {
      const on = stateCols(l);
      sum.textContent = 'עמודות בגיליון תקין / לא תקין: ' + [...on.map(id => stateColName(l, id)), 'מצב'].join(', ');
      const set = ids => { setF(l, 'stateCols', ids); save(l); draw(); };
      const ids = [...new Set([...on, ...cols.map(c => c.id), STATE_DATE])];
      chips.replaceChildren(...ids.map(id => { const i = on.indexOf(id); return h('button', { class: 'chip' + (i >= 0 ? ' on' : ''), 'aria-pressed': String(i >= 0),
        onclick: () => set(i >= 0 ? on.filter(x => x !== id) : [...on, id]) }, (i >= 0 ? `${i + 1}. ` : '+ ') + stateColName(l, id)); }),
        l.stateCols ? h('button', { class: 'link-btn small', onclick: () => set(undefined) }, '↺ חזרה לרגיל') : null);
    };
    draw();
    const box = h('details', { style: 'margin-inline-start:28px' }, sum, h('div', { class: 'muted small' }, 'לחיצה מוסיפה או מורידה עמודה. המספר הוא הסדר בגיליון, ו"מצב" תמיד אחרון.'), chips);
    const show = () => { box.style.display = mgr.checked ? '' : 'none'; };
    mgr.addEventListener('change', show); show();
    return box;
  }
  // items: [{r, s, code, name, street, city}] = המוסדות שבדוח, לפי הסדר שלו
  function stateSheet(l, items, title) {
    const ids = stateCols(l), m = k => (l.map[k] || {}).col, nameId = (siteNameCol(l) || {}).id || m('siteName');
    const cell = (x, id) => {
      if (id === STATE_DATE) return x.s.date ? x.s.date.split('-').reverse().join('/') : '';
      // פרטים שתוקנו בסקר: כמו בגיליון הראשון
      for (const [col, v] of [[nameId, x.name], [m('code'), x.code], [m('street'), x.street], [m('city'), x.city], [m('manager'), clean(x.s.manager)]]) if (id === col && v) return v;
      return clean(x.r.cells[id]);
    };
    const rows = [[...ids.map(id => stateColName(l, id)), 'מצב'], ...items.map(x => [...ids.map(id => cell(x, id)), Reports.siteState(x.s) || 'טרם נסקר'])];
    const widths = rows[0].map((_, i) => Math.min(34, Math.max(11, ...rows.map(r => String(r[i]).length + 3))));
    return { name: 'מצב המוסדות', widths, headRow: 3, rows: [[{ v: 'מצב המוסדות', s: 1 }], [{ v: title, s: 3 }], [], ...rows] };
  }

  // דוח מנהלים (אקסל) של הרשימה: null כשאין עדיין סקרים
  // only: מערך מזהי שורות — רק הסקרים שנבחרו, בסדר שלהם (בלי only: כל הרשימה)
  async function buildManagersReport(l, say, only) {
    const ui = U();
    {
      const nameCol = siteNameCol(l);
      let idx = null;
      const rows = [], missing = [], done = [], items = [];
      let inst = 0, trees = 0, i = 0;
      // only = מזהי השורות שנבחרו, לפי הסדר שבחלון הבחירה (1.277)
      const rs = only ? only.map(id => l.rows.find(r => r.id === id && !r.deleted)).filter(Boolean) : l.rows.filter(r => !r.deleted);
      for (const r of rs) {
        say(`דוח מנהלים: טוען סקרים… ${++i}/${rs.length}`);
        if (!r.sid) { missing.push(r); continue; }
        let s = await DB.getSurvey(r.sid);
        if (!s || !s.trees) {
          if (!idx) idx = navigator.onLine !== false && await OD.connected() ? await Sync.cloudIndex().catch(() => []) : [];
          const e = idx.find(x => x.id === r.sid);
          s = e ? await Sync.loadSurvey(e).catch(() => null) : null;
        }
        if (!s || s.deleted) { missing.push(r); continue; }
        const v = valuesOf(l, r);
        const name = (nameCol && clean(r.cells[nameCol.id])) || s.siteName || v.siteName || '';
        const care = Reports.careTrees(s), code = s.code || v.code || '', street = Core.oneLine(s.street) || geoStreet(v.street), city = s.city || v.city || '';
        inst++; done.push(r);
        items.push({ r, s, code, name, street, city });
        for (const t of care) {
          trees++;
          const num = String(t.num || '').trim();
          rows.push([code, name, street, city, /^\d+$/.test(num) ? +num : num, t.species || '', (t.notes || '').trim(), String(t.urgency || '').trim()]);
        }
      }
      if (!inst) return null;
      const d = new Date(), date = `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
      const bySup = supTitleOn(l), sub = bySup ? supNames(l, done) : [l.project, l.name].filter(Boolean).join(' - ');
      const head = ['סמל מוסד', 'שם המוסד', 'כתובת', 'עיר', 'מספר עץ', 'מין העץ', 'הערות וטיפול מומלץ', 'דחיפות'];
      const more = okMarkOn(l) ? [stateSheet(l, items, [sub, date].filter(Boolean).join(' · '))] : [];
      const out = [
        [{ v: 'בס"ד', s: 0 }, '', '', '', '', '', { v: 'תאריך', s: 3 }, { v: date, s: 3 }],
        [{ v: 'דו"ח מנהלים, סקר יציבות עצים', s: 1 }],
        [{ v: sub, s: 3 }],
        [],
        head, ...rows];
      const blob = await reportXlsx(out, [11, 24, 22, 14, 9, 16, 50, 9], 4, more);
      return { blob, name: (bySup ? supFile('דוח מנהלים', sub) : ui.safeName('דוח מנהלים - ' + (l.project || l.name || 'רשימה')) + ' ' + date.replace(/\//g, '.')) + '.xlsx', inst, trees, missing: missing.length,
        table: { head, rows, date, sub } };
    }
  }

  // שינוי מקום בסדר הנסיעה (מהטבלה, מהרשימה או מהמפה)
  // inSeq (1.269): רק חלק מהמסלול (מפקח עבודה אחד / רשימת משנה): המספרים 1..n של החלק, והתחנות שלו מתחלפות רק במקומות שלהן במסלול המלא
  function moveInRoute(l, id, pos, inSeq) {
    const sq = inSeq ? l.route.filter(inSeq) : l.route.slice(), slots = sq.map(x => l.route.indexOf(x)), i = sq.indexOf(id);
    if (i < 0 || !(pos >= 1)) return false;
    pos = Math.min(Math.round(pos), sq.length);
    if (pos - 1 === i) return false;
    sq.splice(i, 1); sq.splice(pos - 1, 0, id);
    slots.forEach((p, k) => { l.route[p] = sq[k]; });
    return true;
  }
  const seqPos = (l, id, inSeq) => (inSeq ? l.route.filter(inSeq) : l.route).indexOf(id) + 1;
  const rnumInput = (l, id, onMove, inSeq, title) => U().h('input', { class: 'wl-rnum wl-rin', type: 'number', inputmode: 'numeric', min: 1, max: inSeq ? l.route.filter(inSeq).length : l.route.length, value: seqPos(l, id, inSeq),
    title: title || 'המקום בסדר הנסיעה: הקלד מספר אחר כדי להזיז', 'aria-label': 'מקום בסדר הנסיעה',
    onclick: e => { e.stopPropagation(); e.target.select(); },
    onchange: e => { if (moveInRoute(l, id, +e.target.value, inSeq)) onMove(); else e.target.value = seqPos(l, id, inSeq); },
    onkeydown: e => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); } });
