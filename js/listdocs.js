// מסמכים ברשימת עבודה (1.116.0): אישורי כניסה וכל קובץ שצריך להראות בשטח.
// הקובץ נשמר בטאבלט (נפתח מיד, גם בלי קליטה) ומגובה לגוגל דרייב, ומשם מגיע לשאר המכשירים.
// הצפייה בתוך האפליקציה: PDF (pdf.js), תמונות, אקסל, וורד (docx), טקסט.
(function (root) {
  'use strict';
  const U = () => App.ui;
  const DIR = 'מסמכי רשימות עבודה';
  const KEY = id => 'wlDoc:' + id;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const extOf = n => ((/\.([a-z0-9]{1,5})$/i.exec(n || '') || [])[1] || '').toLowerCase();
  const kindOf = d => {
    if (d.url) return 'link'; // (1.281) גוגל שיטס / דוקס: נפתח חי בגוגל, אין קובץ מקומי (gdoclink.js)
    const e = extOf(d.name), t = d.type || '';
    if (/^(dwg|dxf|dwf|dwfx)$/.test(e)) return 'plan'; // מדידה (1.267, לפני הסוג: DXF מגיע לפעמים כ-image/vnd.dxf). נפתחת במסך המדידה כשיש opts.openPlan
    if (e === 'pdf' || t === 'application/pdf') return 'pdf';
    if (/^image\//.test(t) || /^(jpe?g|png|gif|webp|bmp|heic|heif)$/.test(e)) return 'image';
    if (/^(xlsx|xlsm|xltx|xltm)$/.test(e)) return 'excel';
    if (e === 'csv') return 'csv';
    if (/^(docx|dotx|docm)$/.test(e)) return 'word';
    if (/^(txt|md|json|log)$/.test(e) || /^text\//.test(t)) return 'text';
    return 'other';
  };
  const ICON = { pdf: '📕', image: '🖼', excel: '📗', csv: '📗', word: '📘', text: '📄', plan: '📐', other: '📎' };
  const iconOf = d => d.url ? GDocLink.icon(d) : ICON[kindOf(d)];
  const sizeOf = d => d.url ? GDocLink.label(d) + ' · קישור לקובץ החי' : sizeText(d.size || 0);
  const sizeText = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
  const live = l => (l.docs || []).filter(d => !d.deleted);

  // מיזוג בין מכשירים: לפי מזהה, הגרסה שעודכנה אחרונה
  function merge(a, b) {
    if (!(a && a.length) && !(b && b.length)) return undefined;
    const m = new Map((b || []).map(d => [d.id, d]));
    for (const d of a || []) { const x = m.get(d.id); if (!x || (d.u || 0) >= (x.u || 0)) m.set(d.id, d); }
    return [...m.values()].sort((x, y) => (x.added || 0) - (y.added || 0));
  }

  const blobs = new Map(); // במטמון של הזיכרון: פתיחה שנייה מיידית
  async function localBlob(d) {
    if (blobs.has(d.id)) return blobs.get(d.id);
    const b = await DB.getKV(KEY(d.id), null);
    if (b) blobs.set(d.id, b);
    return b;
  }
  async function getBlob(d) {
    if (d.url) throw new Error('זה קישור לקובץ בגוגל, אין קובץ להורדה');
    const b = await localBlob(d);
    if (b) return b;
    if (!d.gid) throw new Error('הקובץ עוד לא הועלה לדרייב מהמכשיר שבו הוסף');
    if (navigator.onLine === false || !(await OD.connected())) throw new Error('הקובץ עוד לא ירד למכשיר הזה. צריך קליטה וחיבור לגוגל דרייב פעם אחת');
    const got = await OD.download(d.gid);
    if (!got) throw new Error('הקובץ לא נמצא בגוגל דרייב');
    const typed = got.type && got.type !== 'application/octet-stream' ? got : new Blob([got], { type: d.type || got.type });
    await DB.setKV(KEY(d.id), typed);
    blobs.set(d.id, typed);
    return typed;
  }

  async function dirOf(l) {
    const r = await OD.folder(null, (await DB.getKV('odBackupRoot', 'גיבוי אפליקציית סקרי עצים')) || 'גיבוי אפליקציית סקרי עצים');
    const d = await OD.folder(r, DIR);
    return OD.folder(d, U().safeName(l.name || 'רשימה') || 'רשימה');
  }

  // מעלה לדרייב מה שעוד לא עלה, מוריד מה שחסר במכשיר, ומפנה קבצים שנמחקו. save(l) שומר את הרשימה
  // (1.252, ori) l יכול להיות גם סקר (מסמכים של הסקר): dir() = התיקייה בדרייב (null = עוד אין, ננסה בפעם הבאה)
  const busyOf = new Map();
  async function syncDocs(l, save, onChange, dir_) {
    const key = l.id || l;
    if (busyOf.has(key)) return busyOf.get(key);
    const busy = (async () => {
      for (const d of l.docs || []) if (d.deleted && (blobs.has(d.id) || await DB.getKV(KEY(d.id), null))) { blobs.delete(d.id); await DB.delKV(KEY(d.id)).catch(() => {}); }
      if (navigator.onLine === false || !(await OD.connected())) return;
      let dir = null, changed = false;
      for (const d of live(l)) {
        if (d.url) continue;
        try {
          if (!d.gid) {
            const b = await localBlob(d); if (!b) continue;
            dir = dir || await (dir_ ? dir_(l) : dirOf(l));
            if (!dir) continue;
            const j = await OD.upload(dir, d.name, b, false);
            if (j && j.id) { d.gid = j.id; d.u = Date.now(); changed = true; }
          } else if (!(await localBlob(d))) { await getBlob(d); if (onChange) onChange(); }
        } catch (e) { console.warn('מסמך ברשימה:', d.name, e); }
      }
      if (changed) { await save(l); if (onChange) onChange(); }
    })();
    busyOf.set(key, busy);
    try { await busy; } finally { busyOf.delete(key); }
  }

  async function addFiles(l, files, save, names) {
    l.docs = l.docs || [];
    for (const [i, f] of files.entries()) {
      const d = { id: uid(), name: (names && names[i]) || f.name || 'מסמך', type: f.type || '', size: f.size, added: Date.now(), u: Date.now() };
      await DB.setKV(KEY(d.id), f.slice(0, f.size, f.type));
      blobs.set(d.id, f);
      l.docs.push(d);
    }
    await save(l);
  }

  // (1.281, ori) מסמכים שהם קישור לקובץ חי בגוגל. בלי gid: שינוי שם ומחיקה כאן לא נוגעים בקובץ בדרייב
  async function addLinks(l, links, save, names) {
    l.docs = l.docs || [];
    let n = 0;
    for (const [i, x] of links.entries()) {
      if (live(l).some(d => d.url && (GDocLink.parse(d.url) || {}).id === x.id)) continue;
      l.docs.push({ id: uid(), name: (names && names[i]) || x.name, type: x.type || '', url: x.url, size: 0, added: Date.now(), u: Date.now() });
      n++;
    }
    if (n) await save(l);
    return n;
  }
  // כמה קבצים בגוגל באותו שם: בוחרים אחד (null = ביטול)
  function chooseLink(name, links) {
    const { h } = U();
    return new Promise(done => {
      const end = v => { ov.remove(); window.removeEventListener('hashchange', cancel); done(v); };
      const cancel = () => end(null);
      const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) cancel(); } },
        h('div', { class: 'card stack', style: 'max-width:640px;width:96%' },
          h('h2', { style: 'margin:0;font-size:20px' }, `יש ${links.length} קבצים בשם "${name}". איזה להוסיף?`),
          h('div', { class: 'stack', style: 'max-height:55vh;overflow:auto;gap:6px' }, links.map(x => {
            const where = h('span', { class: 'muted small' }, '');
            const parent = x.item && (x.item.parents || [])[0];
            const when = x.item && x.item.lastModifiedDateTime ? 'עודכן ' + new Date(x.item.lastModifiedDateTime).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }) : '';
            where.textContent = when;
            if (parent) OD.folderPath(parent, 3).then(p => { where.textContent = [p.join(' / '), when].filter(Boolean).join(' · '); }).catch(() => {});
            return h('div', { class: 'wl-doc' }, h('button', { class: 'wl-doc-open', onclick: () => end(x) },
              h('span', { class: 'wl-doc-ic', 'aria-hidden': 'true' }, GDocLink.icon(x)), h('span', { class: 'wl-doc-name', dir: 'auto' }, x.name), where));
          })),
          h('button', { class: 'btn', onclick: cancel }, 'ביטול')));
      window.addEventListener('hashchange', cancel);
      document.body.append(ov);
    });
  }

  // (1.203) אקסל המקור: הקובץ שממנו נוצרה הרשימה נשמר אוטומטית במסמכים שלה (מזהה קבוע לכל רשימה, כדי ששני מכשירים לא יוסיפו אותו פעמיים)
  const SRC_ID = l => 'src-' + l.id;
  const srcDoc = l => (l.docs || []).find(d => d.source);
  const xlType = n => /\.csv$/i.test(n) ? 'text/csv' : /\.xls$/i.test(n) ? 'application/vnd.ms-excel' : /\.xlsm$/i.test(n) ? 'application/vnd.ms-excel.sheet.macroEnabled.12' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  // f: הקובץ שהועלה. לא שומר את הרשימה (מי שקורא שומר)
  async function addSource(l, f) {
    l.docs = (l.docs || []).filter(d => d.id !== SRC_ID(l));
    const type = f.type || xlType(f.name || '');
    const d = { id: SRC_ID(l), name: f.name || (l.file || 'רשימה.xlsx'), type, size: f.size, added: Date.now(), u: Date.now(), source: true };
    const b = f.slice(0, f.size, type);
    await DB.setKV(KEY(d.id), b);
    blobs.set(d.id, b);
    l.docs.unshift(d);
    return d;
  }
  // רשימות שנוצרו לפני 1.203 (הקובץ המקורי לא נשמר באפליקציה): בונים אקסל מהרשימה עצמה, שורה לכל מוסד, עם העמודות של הרשימה.
  // רץ אחרי סנכרון הרשימות ורק עם חיבור לדרייב, כדי שמכשיר אחר שכבר בנה אותו לא יבנה שוב. מסמך מקור שנמחק ביד לא חוזר.
  async function backfillSource(l, save) {
    if (!l || !l.file || l.temp || l.deleted || srcDoc(l) || !root.Reports) return false;
    if (navigator.onLine === false || !(await OD.connected().catch(() => false))) return false;
    const rs = (l.rows || []).filter(r => !r.deleted);
    const cols = l.cols || [];
    if (!cols.length || !rs.length) return false;
    const rows = [cols.map(c => c.name), ...rs.map(r => cols.map(c => { const v = (r.cells || {})[c.id]; const t = v == null ? '' : String(v); return /^[1-9]\d{0,8}$/.test(t) ? +t : t; }))];
    const blob = await Reports.xlsx(rows, { sheet: 'רשימה', widths: cols.map(() => 20) });
    const name = String(l.file).replace(/\.(xlsm|xls|csv|xltx|xltm)$/i, '').replace(/\.xlsx$/i, '') + '.xlsx';
    if (srcDoc(l)) return false;
    await addSource(l, new File([blob], name, { type: xlType(name) }));
    srcDoc(l).built = true;
    await save(l);
    syncDocs(l, save).catch(() => {});
    return true;
  }

  // מוסיף לרשימה עותק של מסמכים מרשימות אחרות (1.165.0). הקובץ מועתק במכשיר ומגובה לתיקיית הרשימה הזו בדרייב
  async function copyDocs(l, picks, save) {
    l.docs = l.docs || [];
    let ok = 0; const bad = [];
    for (const { d: src, list } of picks) {
      try {
        if (src.url) { l.docs.push({ id: uid(), name: src.name, type: src.type || '', url: src.url, size: 0, added: Date.now(), u: Date.now(), src: src.id, from: list.name || '' }); ok++; continue; }
        const b = await getBlob(src);
        const d = { id: uid(), name: src.name, type: src.type || b.type || '', size: src.size || b.size, added: Date.now(), u: Date.now(), src: src.id, from: list.name || '' };
        await DB.setKV(KEY(d.id), b);
        blobs.set(d.id, b);
        l.docs.push(d); ok++;
      } catch (e) { bad.push(src.name + ': ' + e.message); }
    }
    if (ok) await save(l);
    return { ok, bad };
  }
  const sameDoc = (a, b) => a.id === b.id || a.src === b.id || b.src === a.id || (a.src && a.src === b.src) || (a.name === b.name && (a.size || 0) === (b.size || 0));

  // חלון חיפוש במסמכים של רשימות פעילות אחרות
  async function pickOther(l, others, onPick) {
    const ui = U(), { h } = ui;
    const lists = (await others()).filter(x => live(x).length);
    const all = lists.flatMap(list => live(list).map(d => ({ d, list, have: live(l).some(x => sameDoc(x, d)) })));
    const chosen = new Set();
    const close = () => { ov.remove(); window.removeEventListener('hashchange', close); };
    const q = h('input', { type: 'search', placeholder: 'חיפוש לפי שם מסמך או שם רשימה', style: 'flex:1', oninput: () => draw() });
    const box = h('div', { class: 'stack', style: 'max-height:55vh;overflow:auto;gap:6px' });
    const addBtn = h('button', { class: 'btn primary', onclick: async () => {
      const picks = all.filter(x => chosen.has(x));
      if (!picks.length) return;
      addBtn.disabled = true; addBtn.textContent = 'מעתיק…';
      try { await onPick(picks); close(); } finally { addBtn.disabled = false; }
    } });
    function draw() {
      const words = (q.value || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
      const vis = all.filter(x => { const hay = (x.d.name + ' ' + (x.list.name || '') + ' ' + (x.list.project || '')).toLowerCase(); return words.every(w => hay.includes(w)); });
      addBtn.textContent = chosen.size ? `הוסף ${chosen.size === 1 ? 'מסמך אחד' : chosen.size + ' מסמכים'} לרשימה` : 'סמן מסמכים להוספה';
      addBtn.disabled = !chosen.size;
      if (!all.length) { box.replaceChildren(h('div', { class: 'muted' }, 'אין מסמכים ברשימות הפעילות האחרות.')); return; }
      if (!vis.length) { box.replaceChildren(h('div', { class: 'muted' }, 'לא נמצאו מסמכים בחיפוש הזה.')); return; }
      const groups = new Map();
      for (const x of vis) { if (!groups.has(x.list)) groups.set(x.list, []); groups.get(x.list).push(x); }
      box.replaceChildren(...[...groups].map(([list, xs]) => h('div', { class: 'stack', style: 'gap:4px' },
        h('div', { class: 'small', style: 'font-weight:700' }, '📋 ' + (list.name || 'רשימה') + (list.project ? ' · ' + list.project : '')),
        ...xs.map(x => h('div', { class: 'wl-doc' + (x.have ? ' muted' : '') },
          h('label', { class: 'wl-doc-open', style: 'cursor:' + (x.have ? 'default' : 'pointer') },
            h('input', { type: 'checkbox', checked: chosen.has(x), disabled: x.have, onchange: e => { e.target.checked ? chosen.add(x) : chosen.delete(x); draw(); } }),
            h('span', { class: 'wl-doc-ic', 'aria-hidden': 'true' }, iconOf(x.d)),
            h('span', { class: 'wl-doc-name', dir: 'auto' }, x.d.name),
            h('span', { class: 'muted small' }, x.have ? 'כבר ברשימה הזו' : sizeOf(x.d))),
          h('button', { class: 'icon-btn', title: 'הצג', 'aria-label': 'הצג: ' + x.d.name, onclick: () => open(x.d) }, '👁'))))));
    }
    const ov = h('div', { class: 'modal wl-docs-pick', onclick: e => { if (e.target === ov) close(); } },
      h('div', { class: 'card stack', style: 'max-width:640px;width:96%' },
        h('h2', { style: 'margin:0;font-size:20px' }, '🔎 מסמכים מרשימות פעילות'),
        h('div', { class: 'muted small' }, 'בוחרים מסמכים שכבר נמצאים ברשימות אחרות שעוד לא הסתיימו, והם מתווספים גם לרשימה הזו (עותק, נפתח גם בלי קליטה).'),
        h('div', { class: 'row', style: 'gap:8px' }, q),
        box,
        h('div', { class: 'row', style: 'gap:8px' }, addBtn, h('button', { class: 'btn', onclick: close }, 'ביטול'))));
    window.addEventListener('hashchange', close);
    document.body.append(ov);
    draw();
    q.focus();
  }

  // ---------- תצוגה ----------
  function overlay(d, blob) {
    const { h } = U();
    let zoom = 1;
    const body = h('div', { class: 'docv-body' });
    const close = () => { ov.remove(); window.removeEventListener('hashchange', close); document.removeEventListener('keydown', esc); cleanup.forEach(f => f()); };
    const esc = e => { if (e.key === 'Escape') close(); };
    const cleanup = [];
    const setZoom = z => { zoom = Math.max(0.5, Math.min(4, z)); body.style.setProperty('--z', zoom); };
    const share = async () => {
      const file = new File([blob], d.name, { type: blob.type || d.type || 'application/octet-stream' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: d.name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      U().downloadFile(blob, d.name);
    };
    const ov = h('div', { class: 'pdfv docv', role: 'dialog', 'aria-label': d.name },
      h('div', { class: 'annot-bar' },
        h('button', { class: 'txt', onclick: close }, 'סגור'),
        h('span', { class: 'sp pdfv-title' }, d.name),
        h('button', { class: 'txt', title: 'הקטן', 'aria-label': 'הקטן', onclick: () => setZoom(zoom / 1.25) }, '−'),
        h('button', { class: 'txt', title: 'הגדל', 'aria-label': 'הגדל', onclick: () => setZoom(zoom * 1.25) }, '+'),
        h('button', { class: 'txt', title: 'שיתוף', 'aria-label': 'שיתוף', onclick: share }, '✉'),
        h('button', { class: 'txt', title: 'הורדה', 'aria-label': 'הורדה', onclick: () => U().downloadFile(blob, d.name) }, '⬇')),
      body);
    window.addEventListener('hashchange', close);
    document.addEventListener('keydown', esc);
    document.body.append(ov);
    return { body, cleanup, h, share };
  }

  async function open(d) {
    if (d.url) { // לפני כל await, כדי שהדפדפן לא יחסום את החלון
      if (!GDocLink.parse(d.url)) U().toast('הקישור של המסמך לא תקין', 4000);
      else if (navigator.onLine === false) U().toast('זה קובץ חי בגוגל, צריך קליטה כדי לפתוח אותו', 4000);
      else window.open(d.url, '_blank', 'noopener');
      return;
    }
    let blob;
    try { blob = await getBlob(d); } catch (e) { U().toast(e.message, 4500); return; }
    const { body, cleanup, h, share } = overlay(d, blob);
    const k = kindOf(d);
    const msg = t => h('div', { class: 'docv-msg' }, t);
    try {
      if (k === 'image') {
        const u = URL.createObjectURL(blob); cleanup.push(() => URL.revokeObjectURL(u));
        body.append(h('img', { class: 'docv-page', src: u, alt: d.name }));
      } else if (k === 'pdf') await showPdf(body, blob, h);
      else if (k === 'excel' || k === 'csv') await showSheets(body, blob, k, h);
      else if (k === 'word') await showWord(body, blob, h, cleanup);
      else if (k === 'text') body.append(h('pre', { class: 'docv-sheet docv-text', dir: 'auto' }, await blob.text()));
      else if (k === 'plan') body.append(msg('קובץ מדידה. בהצעות מחיר הוא נפתח במסך המדידה; כאן אפשר להוריד או לשתף אותו.'), h('button', { class: 'btn primary', onclick: share }, 'פתח באפליקציה אחרת'));
      else body.append(msg('אי אפשר להציג את סוג הקובץ הזה בתוך האפליקציה.'), h('button', { class: 'btn primary', onclick: share }, 'פתח באפליקציה אחרת'));
    } catch (e) {
      console.error(e);
      body.replaceChildren(msg('לא הצלחתי להציג את הקובץ: ' + e.message), h('button', { class: 'btn primary', onclick: share }, 'פתח באפליקציה אחרת'));
    }
  }

  let pdfP = null;
  function pdfjs() {
    if (pdfP) return pdfP;
    const base = new URL('vendor/pdfjs/', root.location.href).href;
    pdfP = import(base + 'pdf.min.mjs').then(m => { m.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs'; return m; })
      .catch(e => { pdfP = null; throw new Error('קורא ה-PDF לא נטען (צריך קליטה בפעם הראשונה): ' + e.message); });
    return pdfP;
  }
  // PDF חד: כל עמוד מצויר בדיוק ברזולוציה שבה הוא מוצג (רוחב במסך × צפיפות פיקסלים × זום/צביטה),
  // ומצויר מחדש כשמגדילים, מסובבים או גוללים אליו. עמודים רחוקים חוזרים לרזולוציה בסיסית כדי לחסוך זיכרון.
  const PDF_MAX_PX = 16e6; // גבול שטח קנבס (iOS ~16.7M)
  async function showPdf(body, blob, h) {
    const lib = await pdfjs();
    // disableFontFace: pdf.js מצייר את האותיות בעצמו. בלי זה, ב-Windows גופנים מוטמעים חלקית (כמו David באישור משטרה)
    // עוברים "hinting" של מערכת ההפעלה ואותיות צרות (ו, י, נ) נעלמות.
    const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false, disableFontFace: true }).promise;
    const pages = [];
    const pinch = () => (root.visualViewport && root.visualViewport.scale) || 1;
    const dpr = () => Math.min(4, (root.devicePixelRatio || 1) * Math.max(1, pinch()));
    // רוחב בפיקסלים של המכשיר לעמוד, לפי הגודל שלו על המסך
    const want = (p, far) => {
      const cssW = p.c.clientWidth || Math.min(1000, (body.clientWidth || innerWidth) - 20);
      let w = Math.max(600, far ? Math.min(cssW, 1000) * Math.min(2, root.devicePixelRatio || 1) : cssW * dpr());
      const ar = p.vp1.height / p.vp1.width;
      if (w * w * ar > PDF_MAX_PX) w = Math.sqrt(PDF_MAX_PX / ar);
      return Math.round(w);
    };
    let busy = false, again = false, stop = false;
    const pump = async () => {
      if (busy) { again = true; return; }
      busy = true;
      try {
        do {
          again = false;
          // קודם עמודים שנראים, אחר כך מקטינים עמודים רחוקים שהוגדלו
          const order = pages.filter(p => p.vis).concat(pages.filter(p => !p.vis));
          for (const p of order) {
            if (stop || !body.isConnected) return;
            const w = want(p, !p.vis);
            const cur = p.c.width;
            const need = p.vis ? (cur < w * 0.92 || cur > w * 1.6) : (!cur || cur > w * 1.6);
            if (!need) continue;
            await draw(p, w);
          }
        } while (again && !stop);
      } finally { busy = false; }
    };
    const draw = async (p, w) => {
      const vp = p.page.getViewport({ scale: w / p.vp1.width });
      const off = document.createElement('canvas');
      off.width = Math.round(vp.width); off.height = Math.round(vp.height);
      const ctx = off.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, off.width, off.height);
      await p.page.render({ canvasContext: ctx, viewport: vp }).promise;
      // מחליפים רק בסוף כדי שלא יהבהב לבן בזמן הציור
      p.c.width = off.width; p.c.height = off.height;
      p.c.getContext('2d').drawImage(off, 0, 0);
      off.width = off.height = 0;
    };
    const kick = (() => { let t; return () => { clearTimeout(t); t = setTimeout(pump, 180); }; })();
    const io = 'IntersectionObserver' in root ? new IntersectionObserver(es => {
      for (const e of es) { const p = pages.find(x => x.c === e.target); if (p) p.vis = e.isIntersecting; }
      kick();
    }, { rootMargin: '600px 0px' }) : null;
    const ro = 'ResizeObserver' in root ? new ResizeObserver(kick) : null;
    const vv = root.visualViewport;
    if (vv) vv.addEventListener('resize', kick);
    const done = () => {
      if (body.isConnected) return false;
      stop = true; io && io.disconnect(); ro && ro.disconnect(); vv && vv.removeEventListener('resize', kick);
      doc.destroy && doc.destroy();
      return true;
    };
    const watch = setInterval(() => { if (done()) clearInterval(watch); }, 2000);
    // עמוד אחרי עמוד: הראשון מופיע מיד
    for (let i = 1; i <= doc.numPages; i++) {
      if (!body.isConnected) break;
      const page = await doc.getPage(i);
      const vp1 = page.getViewport({ scale: 1 });
      const c = h('canvas', { class: 'docv-page', 'aria-label': `עמוד ${i}` });
      c.style.aspectRatio = vp1.width + ' / ' + vp1.height;
      const p = { page, vp1, c, vis: i <= 2 };
      pages.push(p);
      body.append(c);
      await draw(p, want(p, false));
      io && io.observe(c); ro && ro.observe(c);
    }
    pump();
  }

  const colName = n => { let s = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
  const cellStr = v => v == null ? '' : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v);
  async function showSheets(body, blob, k, h) {
    let sheets;
    if (k === 'csv') {
      const text = await blob.text();
      const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
      sheets = [{ name: 'CSV', rows: text.split(/\r?\n/).map(r => r.split(sep)) }];
    } else sheets = await Importer.readTable(await blob.arrayBuffer());
    sheets = sheets.map(s => {
      const rows = s.rows.map(r => [...(r || [])].map(cellStr));
      while (rows.length && rows[rows.length - 1].every(v => !v)) rows.pop();
      const cols = Math.max(0, ...rows.map(r => { let n = r.length; while (n && !r[n - 1]) n--; return n; }));
      return { name: s.name, rows, cols };
    }).filter(s => s.rows.length);
    if (!sheets.length) { body.append(h('div', { class: 'docv-msg' }, 'הגיליון ריק')); return; }
    const box = h('div', { class: 'docv-sheet' });
    const tabs = h('div', { class: 'project-chips docv-tabs' });
    const show = i => {
      const s = sheets[i];
      tabs.querySelectorAll('.chip').forEach((c, j) => c.classList.toggle('on', j === i));
      box.replaceChildren(h('table', { class: 'docv-table' },
        h('thead', {}, h('tr', {}, h('th', {}), ...Array.from({ length: s.cols }, (_, c) => h('th', {}, colName(c))))),
        h('tbody', {}, s.rows.map((r, i) => h('tr', {}, h('th', {}, i + 1), ...Array.from({ length: s.cols }, (_, c) => h('td', { dir: 'auto' }, r[c] || '')))))));
    };
    if (sheets.length > 1) tabs.append(...sheets.map((s, i) => h('button', { class: 'chip', onclick: () => show(i) }, s.name)));
    body.append(tabs, box);
    show(0);
  }

  // ---------- וורד (docx) ל-HTML: פסקאות, הדגשות, יישור, טבלאות ותמונות ----------
  const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  async function showWord(body, blob, h, cleanup) {
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const read = async p => { const f = zip.file(p); return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null; };
    const doc = await read('word/document.xml');
    if (!doc) throw new Error('זה לא קובץ וורד תקין');
    const rels = await read('word/_rels/document.xml.rels');
    const target = {};
    if (rels) for (const r of rels.getElementsByTagName('Relationship')) target[r.getAttribute('Id')] = r.getAttribute('Target');
    const imgUrl = async rid => {
      let t = target[rid]; if (!t) return null;
      t = t.startsWith('/') ? t.slice(1) : 'word/' + t.replace(/^\.\//, '');
      const f = zip.file(t); if (!f) return null;
      const e = extOf(t), type = e === 'png' ? 'image/png' : e === 'gif' ? 'image/gif' : /^jpe?g$/.test(e) ? 'image/jpeg' : e === 'svg' ? 'image/svg+xml' : '';
      if (!type) return null; // emf/wmf: הדפדפן לא מציג
      const u = URL.createObjectURL(new Blob([await f.async('uint8array')], { type }));
      cleanup.push(() => URL.revokeObjectURL(u));
      return u;
    };
    const kids = (el, name) => [...el.childNodes].filter(n => n.nodeType === 1 && (!name || n.localName === name));
    const kid = (el, name) => kids(el, name)[0] || null;
    const val = el => el && (el.getAttributeNS(W_NS, 'val') || el.getAttribute('w:val'));
    const on = el => !!el && !/^(0|false|off|none)$/.test(val(el) || '');
    async function runs(el, out) {
      for (const n of kids(el)) {
        const ln = n.localName;
        if (ln === 'r') {
          const pr = kid(n, 'rPr');
          let css = '';
          if (pr) {
            if (on(kid(pr, 'b')) || on(kid(pr, 'bCs'))) css += 'font-weight:700;';
            if (on(kid(pr, 'i')) || on(kid(pr, 'iCs'))) css += 'font-style:italic;';
            if (kid(pr, 'u') && val(kid(pr, 'u')) !== 'none') css += 'text-decoration:underline;';
            const sz = val(kid(pr, 'szCs')) || val(kid(pr, 'sz'));
            if (sz) css += `font-size:${(+sz / 2 / 11).toFixed(2)}em;`;
            const col = val(kid(pr, 'color'));
            if (col && /^[0-9a-f]{6}$/i.test(col) && col !== '000000') css += `color:#${col};`;
            const hl = val(kid(pr, 'highlight'));
            if (hl && hl !== 'none') css += `background:${hl};`;
          }
          const span = h('span', css ? { style: css } : {});
          for (const c of kids(n)) {
            if (c.localName === 't') span.append(c.textContent);
            else if (c.localName === 'tab') span.append(' ');
            else if (c.localName === 'br' || c.localName === 'cr') span.append(h('br'));
            else if (c.localName === 'drawing' || c.localName === 'pict') {
              for (const b of [...c.getElementsByTagName('*')].filter(x => x.localName === 'blip' || x.localName === 'imagedata')) {
                const u = await imgUrl(b.getAttributeNS(R_NS, 'embed') || b.getAttributeNS(R_NS, 'id') || b.getAttribute('r:embed') || b.getAttribute('r:id'));
                if (u) span.append(h('img', { src: u, alt: '', class: 'docv-img' }));
              }
              for (const tb of [...c.getElementsByTagName('*')].filter(x => x.localName === 'txbxContent')) { const box = h('div', { class: 'docv-txbx' }); await blocks(tb, box); span.append(box); }
            }
          }
          if (span.childNodes.length) out.append(span);
        } else if (['hyperlink', 'ins', 'smartTag', 'fldSimple', 'sdt', 'sdtContent', 'customXml'].includes(ln)) await runs(n, out);
      }
    }
    async function para(p) {
      const pr = kid(p, 'pPr');
      const style = pr ? val(kid(pr, 'pStyle')) || '' : '';
      const jc = pr ? val(kid(pr, 'jc')) : '';
      const bidi = pr && kid(pr, 'bidi') ? on(kid(pr, 'bidi')) : null;
      const hm = /heading\s*(\d)|^(\d)$|title/i.exec(style);
      const el = h(hm ? 'h' + Math.min(4, +(hm[1] || hm[2] || 1) + 1) : 'p', { class: 'docv-p', dir: bidi === true ? 'rtl' : bidi === false ? 'ltr' : 'auto' });
      const align = { center: 'center', both: 'justify', distribute: 'justify', left: bidi ? 'right' : 'left', right: bidi ? 'left' : 'right', start: 'start', end: 'end' }[jc];
      if (align) el.style.textAlign = align;
      if (pr && kid(pr, 'numPr')) el.prepend('• ');
      await runs(p, el);
      if (!el.textContent.trim() && !el.querySelector('img')) el.append(h('br'));
      return el;
    }
    async function table(t) {
      const tb = h('tbody');
      for (const tr of kids(t, 'tr')) {
        const row = h('tr');
        for (const tc of kids(tr, 'tc')) {
          const pr = kid(tc, 'tcPr');
          const vm = pr && kid(pr, 'vMerge');
          if (vm && val(vm) !== 'restart') continue; // המשך של תא ממוזג לגובה
          const span = pr && val(kid(pr, 'gridSpan'));
          const td = h('td', span > 1 ? { colspan: span } : {});
          await blocks(tc, td);
          row.append(td);
        }
        tb.append(row);
      }
      return h('table', { class: 'docv-wtable' }, tb);
    }
    async function blocks(el, out) {
      for (const n of kids(el)) {
        if (n.localName === 'p') out.append(await para(n));
        else if (n.localName === 'tbl') out.append(await table(n));
        else if (['sdt', 'sdtContent', 'customXml'].includes(n.localName)) await blocks(n, out);
      }
    }
    const page = h('div', { class: 'docv-word' });
    await blocks(kid(doc.documentElement, 'body') || doc.documentElement, page);
    body.append(page);
  }

  // חלון מסמכים קטן (1.166.0): ממסך המפה. פותחים מסמך, וסגירתו מחזירה לחלון ולמפה
  // (1.196.0, ori) גם מפרטי הסקר: l יכול להיות מערך רשימות, ואז המסמכים מקובצים לפי רשימה
  function popup(l, listHref) {
    const ui = U(), { h } = ui;
    const ls = (Array.isArray(l) ? l : [l]).filter(Boolean);
    const many = ls.length > 1;
    const close = () => { ov.remove(); window.removeEventListener('hashchange', close); };
    const item = d => {
      return h('div', { class: 'wl-doc' },
        h('button', { class: 'wl-doc-open', title: 'פתח', onclick: ev => { const b = ev.currentTarget; b.disabled = true; open(d).finally(() => { b.disabled = false; }); } },
          h('span', { class: 'wl-doc-ic', 'aria-hidden': 'true' }, iconOf(d)),
          h('span', { class: 'wl-doc-name', dir: 'auto' }, d.name),
          h('span', { class: 'muted small' }, sizeOf(d))));
    };
    const all = ls.flatMap(x => live(x));
    const list = h('div', { class: 'wl-doc-list', style: 'max-height:60vh;overflow:auto' }, ls.flatMap(x => {
      const ds = live(x);
      if (!many) return ds.map(item);
      return ds.length ? [h('h3', { class: 'wl-docs-group', style: 'margin:8px 0 2px;font-size:16px' }, '📋 ' + (x.name || 'רשימה') + ` (${ds.length})`), ...ds.map(item)] : [];
    }));
    const href = many ? null : listHref;
    const ov = h('div', { class: 'modal wl-docs-pop', onclick: e => { if (e.target === ov) close(); } },
      h('div', { class: 'card stack', style: 'max-width:640px;width:96%' },
        h('h2', { style: 'margin:0;font-size:20px' }, '📁 מסמכים · ' + (many ? `${ls.length} רשימות` : (ls[0] && ls[0].name) || 'רשימה')),
        all.length ? list : h('div', { class: 'muted' }, 'אין מסמכים ברשימה הזו. מוסיפים אותם בדף הרשימה.'),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
          h('button', { class: 'btn primary', onclick: close }, 'סגור'),
          href ? h('button', { class: 'btn', onclick: () => ui.go(href) }, '➕ הוספה בדף הרשימה') : '')));
    window.addEventListener('hashchange', close);
    document.body.append(ov);
    // שאר המסמכים יורדים ברקע, ו-PDF נטען מראש כדי שייפתח גם בלי קליטה
    if (all.some(d => kindOf(d) === 'pdf') && navigator.onLine !== false) pdfjs().catch(() => {});
  }
  const count = l => live(l).length;

  // ---------- חלק במסך הרשימה ----------
  // others(): רשימות פעילות אחרות (לא הסתיימו), לחיפוש מסמכים שכבר הוספו שם
  // opts (1.252, מסמכים של סקר): dir = תיקייה בדרייב, of = 'מהסקר', hint = שורת ההסבר, empty = טקסט כשאין מסמכים
  // (1.267, הצעות מחיר) openPlan(d, blob) = פתיחה במסך המדידה: DWG/DXF/DWF/DWFx נפתחים שם, ול-PDF ותמונה יש כפתור 📐. onDelete(d) = ניקוי אחרי מחיקה
  const PLANABLE = /\.(dwg|dxf|dwf|dwfx|pdf|jpe?g|png|webp)$/i;
  function section(l, save, others, opts) {
    opts = opts || {};
    const ui = U(), { h } = ui;
    const box = h('div', { class: 'card stack wl-docs' });
    const input = h('input', { type: 'file', multiple: true, class: 'hidden' });
    input.addEventListener('change', async () => {
      const fs = [...input.files]; input.value = '';
      if (!fs.length) return;
      add(fs);
    });
    let open_ = null;
    const KV = 'wlDocsOpen:' + l.id;
    function draw() {
      const ds = live(l);
      if (open_ == null) open_ = true;
      const head = h('div', { class: 'row', style: 'gap:8px;align-items:center;flex-wrap:wrap' },
        h('button', { class: 'link-btn', style: 'font-weight:700;font-size:16px', 'aria-expanded': open_ ? 'true' : 'false', onclick: () => { open_ = !open_; DB.setKV(KV, open_).catch(() => {}); draw(); } },
          (open_ ? '▾ ' : '▸ ') + `📁 מסמכים (${ds.length})`),
        h('span', { class: 'muted small', style: 'flex:1' }, opts.hint || 'אישורי כניסה וכל מה שצריך להראות. נפתח בתוך האפליקציה, גם בלי קליטה'),
        h('button', { class: 'btn', title: 'קובץ מהזיכרון של המכשיר', onclick: () => input.click() }, opts.addLabel || '➕ הוסף מהמכשיר'),
        others ? h('button', { class: 'btn', title: 'מסמך שכבר נמצא ברשימה פעילה אחרת', onclick: () => pickOther(l, others, fromOthers) }, '🔎 מרשימות אחרות') : '');
      if (!open_) { box.replaceChildren(head, input); return; }
      // פתיחה במסך המדידה (רק כשמי שמחזיק את המסמכים יודע לפתוח מדידה)
      const asPlan = async (b, d) => {
        b.disabled = true;
        try { await opts.openPlan(d, await getBlob(d)); draw(); } catch (e) { ui.toast(e.message || String(e), 5000); } finally { b.disabled = false; }
      };
      const item = d => {
        const k = kindOf(d);
        const pending = !d.gid && !d.url;
        const plan = opts.openPlan && k === 'plan';
        const marked = (d.trees || []).length;
        return h('div', { class: 'wl-doc' },
          h('button', { class: 'wl-doc-open', title: plan ? 'פתח במסך המדידה' : 'פתח', onclick: ev => { const b = ev.currentTarget; if (plan) return asPlan(b, d); b.disabled = true; open(d).finally(() => { b.disabled = false; }); } },
            h('span', { class: 'wl-doc-ic', 'aria-hidden': 'true' }, iconOf(d)),
            h('span', { class: 'wl-doc-name', dir: 'auto' }, d.name),
            h('span', { class: 'muted small' }, sizeOf(d) + (marked ? ` · ${marked} עצים סומנו במדידה` : '') + (d.source ? (d.built ? ' · אקסל הרשימה (נבנה מהשורות ברשימה)' : ' · האקסל שממנו נוצרה הרשימה') : '') + (d.from ? ' · מהרשימה ' + d.from : '') + (pending ? ' · ממתין לגיבוי בדרייב' : ''))),
          opts.openPlan && !plan && !d.url && PLANABLE.test(d.name || '') ? h('button', { class: 'icon-btn', title: 'פתח כמדידה (סימון וספירת עצים, מרחקים, תצלום אוויר)', 'aria-label': 'פתח כמדידה: ' + d.name, onclick: ev => asPlan(ev.currentTarget, d) }, '📐') : '',
          d.url ? '' : h('button', { class: 'icon-btn', title: 'הורדה למכשיר', 'aria-label': 'הורדה: ' + d.name, onclick: async ev => {
            const b = ev.currentTarget; b.disabled = true;
            try { ui.downloadFile(await getBlob(d), d.name); } catch (e) { ui.toast(e.message || String(e), 5000); } finally { b.disabled = false; }
          } }, '⬇'),
          h('button', { class: 'icon-btn', title: 'שנה שם', 'aria-label': 'שנה שם: ' + d.name, onclick: async () => {
            const e = d.url ? '' : extOf(d.name);
            const n = prompt('שם המסמך', e ? d.name.slice(0, -(e.length + 1)) : d.name);
            if (n == null || !n.trim()) return;
            d.name = ui.safeName(n.trim()) + (e ? '.' + e : ''); d.u = Date.now(); await save(l); draw();
            if (d.gid && await OD.connected().catch(() => false)) OD.rename(d.gid, d.name).catch(() => {});
          } }, '✎'),
          h('button', { class: 'icon-btn', title: 'מחק', 'aria-label': 'מחק: ' + d.name, onclick: async () => {
            if (!confirm(`למחוק את "${d.name}" ${opts.of || 'מהרשימה'}? (בכל המכשירים. ${d.url ? 'הקובץ עצמו בגוגל לא נמחק' : 'העותק בגוגל דרייב נשאר'})`)) return;
            d.deleted = Date.now(); d.u = Date.now(); blobs.delete(d.id); DB.delKV(KEY(d.id)).catch(() => {});
            if (opts.onDelete) opts.onDelete(d);
            await save(l); draw();
          } }, '✕'));
      };
      box.replaceChildren(head, input,
        ds.length ? h('div', { class: 'wl-doc-list' }, ds.map(item))
          : h('div', { class: 'muted small' }, opts.empty || 'אין עדיין מסמכים. אפשר להוסיף PDF, אקסל, וורד, תמונות וכל קובץ אחר, או לגרור קבצים לכאן.'));
    }
    DB.getKV(KV, true).then(v => { open_ = v !== false; draw(); }).catch(() => draw());
    draw();
    // (1.260, ori) askName: שם המסמך נבחר לפני ההעלאה (ברירת מחדל: שם הקובץ). הסיומת נשמרת
    const names = files => {
      if (!opts.askName) return null;
      const out = [];
      for (const f of files) {
        const e = f.url ? '' : extOf(f.name), base = e ? f.name.slice(0, -(e.length + 1)) : (f.name || '');
        const n = prompt('שם המסמך' + (files.length > 1 ? ` (${f.name})` : '') + ', למשל: חוות דעת לכריתה', base);
        if (n == null) return false;
        out.push((ui.safeName(n.trim()) || base || 'מסמך') + (e ? '.' + e : ''));
      }
      return out;
    };
    // הדבקת קישור כשאי אפשר לזהות לבד: קישור, null = בוטל, false = לא קישור לגוגל
    const askLink = why => { const t = prompt(why + ' אפשר להדביק כאן את הקישור לקובץ (בגוגל: שיתוף > העתקת הקישור):', ''); return t && t.trim() ? GDocLink.parse(t) || false : null; };
    // (1.281) links: קישורים לגוגל שנגררו. קיצור .gsheet וכו' הופך לקישור, וקובץ שהמחשב לא נותן לקרוא מקבל הודעה במקום להיכשל בשקט
    const add = async (files, links) => {
      try {
        const good = [], bad = [], found = [...(links || [])];
        for (const f of files) {
          if (GDocLink.isShortcut(f)) {
            const got = await GDocLink.fromShortcut(f);
            let one = got.length > 1 ? await chooseLink(got[0].name, got) : got[0];
            if (!got.length) {
              one = askLink(`לא מצאתי את "${f.name}" בגוגל דרייב.`);
              if (one === false) bad.push(f.name + ': זה לא קישור לקובץ בגוגל');
            }
            if (one) found.push(one);
          } else if (await (f.size ? f.slice(0, 1) : f).arrayBuffer().then(() => true, () => false)) good.push(f);
          else bad.push(f.name + ': המחשב לא נותן לקרוא אותו (תיקייה, או קובץ שעוד לא ירד למחשב)');
        }
        const ls = [];
        for (const x of found) ls.push(await GDocLink.describe(x));
        const all = [...good, ...ls];
        const ns = all.length ? names(all) : null;
        if (ns === false) return;
        if (good.length) await addFiles(l, good, save, ns && ns.slice(0, good.length));
        const n = good.length + (ls.length ? await addLinks(l, ls, save, ns && ns.slice(good.length)) : 0);
        if (n) { open_ = true; draw(); }
        if (bad.length) ui.toast('לא נוסף: ' + bad.join(' · '), 8000);
        else if (n) ui.toast(n > 1 ? `נוספו ${n} מסמכים` : 'המסמך נוסף', 2500);
        else if (all.length) ui.toast('המסמך כבר נמצא כאן', 3000);
        if (good.length) syncDocs(l, save, draw, opts.dir);
      } catch (e) { console.error(e); ui.toast('לא הצלחתי להוסיף את המסמך: ' + (e.message || e), 7000); }
    };
    // dt = ה-dataTransfer של אירוע ה-drop
    const drop = dt => {
      const { files, links } = GDocLink.fromDrop(dt);
      if (files.length || links.length) return add(files, links);
      // setTimeout: חלון שנפתח באמצע הגרירה תוקע את החלון שממנו גררו
      setTimeout(() => {
        const one = askLink('מה שנגרר הגיע בלי קובץ ובלי קישור לגוגל, אז לא נוסף כלום.');
        if (one) add([], [one]); else if (one === false) ui.toast('לא נוסף: זה לא קישור לקובץ בגוגל', 5000);
      }, 50);
    };
    const fromOthers = async picks => {
      const { ok, bad } = await copyDocs(l, picks, save);
      open_ = true; draw();
      if (ok) ui.toast(ok > 1 ? `נוספו ${ok} מסמכים` : 'המסמך נוסף', 2500);
      if (bad.length) ui.toast(`${bad.length} לא נוספו: ` + bad.join(' · '), 6000);
      if (ok) syncDocs(l, save, draw, opts.dir);
    };
    syncDocs(l, save, draw, opts.dir);
    // PDF בלי קליטה: טוענים את קורא ה-PDF למטמון כבר עכשיו
    if (live(l).some(d => kindOf(d) === 'pdf') && navigator.onLine !== false) pdfjs().catch(() => {});
    if (opts.drop) { // גרירת קבצים על הכרטיס
      box.addEventListener('dragover', e => { if (GDocLink.accepts(e)) { GDocLink.allow(e); e.stopPropagation(); box.classList.add('drop-on'); } });
      box.addEventListener('dragleave', () => box.classList.remove('drop-on'));
      box.addEventListener('drop', e => { if (!GDocLink.accepts(e)) return; e.preventDefault(); e.stopPropagation(); box.classList.remove('drop-on'); drop(e.dataTransfer); });
    }
    return { el: box, redraw: draw, add, drop };
  }

  // מחיקת הקבצים מהמכשיר (סקר שנמחק)
  async function dropLocal(l) { for (const d of l.docs || []) { blobs.delete(d.id); await DB.delKV(KEY(d.id)).catch(() => {}); } }

  root.ListDocs = { section, merge, open, syncDocs, add: addFiles, popup, count, showPdf, addSource, backfillSource, dropLocal, _t: { kindOf, merge, copyDocs, sameDoc, SRC_ID } };
})(window);
