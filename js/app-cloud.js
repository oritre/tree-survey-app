// חיפוש סקרים בענן, עותקי האקסל של סקר לבנייה, הארכיון בגוגל דרייב, ייבוא סקרים ישנים מאקסל
'use strict';
  // ---------- חיפוש סקרים בענן ----------
  // כל הסקרים שעלו לגוגל דרייב, מכל מכשיר. אפשר לפתוח סקר כמו שהוא, או להתחיל ממנו סקר חדש (למשל בשנה הבאה)
  let cloudCache = null;
  async function renderCloud() {
    const app = $('#app');
    const q = h('input', { class: 'in', type: 'search', placeholder: 'סמל מוסד, שם, רחוב, עיר או פרויקט', style: 'font-size:18px' });
    const list = h('div', { class: 'stack' });
    const msg = h('div', { class: 'muted small', role: 'status' });
    const arch = h('div', { class: 'stack' });
    // סקרים שהוסרו מהדף הראשי (בטאבלט, גם בלי קליטה): פתיחה או החזרה לדף הראשי
    const offBox = h('div', { class: 'stack' });
    const drawOff = async () => {
      const off = (await DB.allSurveys()).filter(s => s.offHome).sort((a, b) => (b.offHome || 0) - (a.offHome || 0));
      const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const shown = off.filter(s => { const t = [s.code, s.siteName, s.street, s.city, s.project, s.site].join(' ').toLowerCase(); return words.every(w => t.includes(w)); });
      offBox.replaceChildren(...(off.length ? [h('h2', { class: 'proj-head' }, `הוסרו מהדף הראשי (${off.length})`),
        ...shown.map(s => h('div', { class: 'card stack' },
          h('div', { class: 't', style: 'font-weight:600' }, s.site || 'סקר ללא שם'),
          h('div', { class: 'muted small' }, [s.code ? 'סמל ' + s.code : null, s.project, fmtDate(s.date)].filter(Boolean).join(' · ')),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', onclick: async () => { await setOffHome(s, false); toast('הסקר חזר לדף הראשי', 2500); drawOff(); } }, 'החזר לדף הראשי'),
            h('button', { class: 'btn', onclick: () => go('#/s/' + s.id) }, 'פתח'))))] : []));
    };
    q.addEventListener('input', drawOff);
    const archBtn = h('button', { class: 'btn primary', onclick: () => searchArchive(q.value, arch, archBtn) }, '🔎 חפש גם בארכיון בגוגל דרייב (קובצי אקסל)');
    // (1.240, ori) עיון בתיקיות של הארכיון: כשהקובץ רשום אחרת והחיפוש לא מוצא אותו
    const browseBtn = h('button', { class: 'btn', onclick: async () => {
      if (!navigator.onLine || !(await OD.connected())) { toast('העיון בתיקיות צריך קליטה וחיבור לגוגל דרייב', 3000); return; }
      // (1.282) גם PDF של סקר מהאפליקציה: לחיצה עליו מראה את הסקר השמור
      const byName = appByName([...(await appEntries({ type: 'safety' })).list, ...(await appEntries({ type: 'construction' })).list]);
      arch.replaceChildren(h('div', { class: 'muted small' }, 'עיון בתיקיות: 📁 נכנס לתיקייה, ⬆ עולה לתיקייה שמעל, → אחורה ← קדימה, ולחיצה על חלק בנתיב קופצת אליו. לחיצה על קובץ אקסל מראה מה אפשר לעשות איתו.'),
        browseDrive({ start: await DB.getKV('gdArchive', null), files: { test: n => /\.xls[xm]?$/i.test(n) || (/\.pdf$/i.test(n) && byName(n).length > 0) },
          onFile: (f, path) => /\.pdf$/i.test(f.name) ? h('div', { class: 'stack' }, ...byName(f.name).map(cloudCard)) : archCard(f, path.slice(-5)) }));
    } }, '📂 עיון בתיקיות');
    const archive = await DB.getKV('gdArchive', null);
    const more = archive && await OD.connected() ? await archiveMore().catch(() => []) : [];
    const archWhere = h('div', { class: 'muted small' }, 'הארכיון: ' + (archive ? [archive, ...more].map(x => '"' + x.name + '"').join(' + ') + (more.length ? ' ותתי התיקיות שלהן' : ' ותתי התיקיות שלה') : 'כל הדרייב') + ' · ',
      h('a', { href: '#/settings' }, 'שינוי בהגדרות'));
    q.addEventListener('keydown', e => { if (e.key === 'Enter') searchArchive(q.value, arch, archBtn); });
    app.replaceChildren(bar('חיפוש סקרים בענן', '#/'), h('main', { class: 'stack', style: 'max-width:820px;margin:0 auto' }, q,
      h('div', { class: 'row' }, archBtn, browseBtn, h('button', { class: 'btn', onclick: () => go('#/import') }, '📥 ייבוא סקרים ישנים מאקסל')), archWhere, arch, offBox, msg, list));
    drawOff();
    if (!(await OD.connected())) { msg.textContent = 'צריך לחבר את גוגל דרייב בהגדרות כדי לחפש בענן.'; return; }
    if (archive && navigator.onLine) { // מכין מראש את מבנה התיקיות של הארכיון (ושל התיקיות הנוספות), כדי שהחיפוש יהיה מהיר
      OD.folderTree(archive.id).catch(() => {});
      for (const x of more) if (x.id !== archive.id) OD.folderTree(x.id, 'gdTree:' + x.id).catch(() => {});
    }
    const local = new Map((await DB.allSurveys()).map(s => [s.id, s]));
    const draw = () => {
      const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const hay = e => [e.code, e.siteName, e.street, e.city, e.project, e.site, e.manager].join(' ').toLowerCase();
      const found = (cloudCache || []).filter(e => words.every(w => hay(e).includes(w)))
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      msg.textContent = cloudCache ? `${found.length} סקרים` + (words.length ? ` מתוך ${cloudCache.length}` : '') : '';
      list.replaceChildren(...found.slice(0, 100).map(cloudCard));
    };
    const cloudCard = e => h('div', { class: 'card stack' },
        h('div', { class: 't', style: 'font-weight:600' }, e.siteName || e.site || 'סקר ללא שם'),
        h('div', { class: 'muted small' }, [e.code ? 'סמל ' + e.code : null, [e.street, e.city].filter(Boolean).join(', '), e.project, fmtDate(e.date)].filter(Boolean).join(' · ')),
        h('div', { class: 'small' }, `${e.trees} עצים` + (e.photos == null ? '' : ` · ${e.photos} תמונות`) + (e.finished ? ' · ✓ הסתיים' : '')),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: ev => fromCloud(e, true, ev.currentTarget) }, 'סקר חדש על בסיסו'),
          h('button', { class: 'btn', onclick: ev => local.has(e.id) ? go('#/s/' + e.id) : fromCloud(e, false, ev.currentTarget) }, local.has(e.id) ? 'פתח (נמצא בטאבלט)' : 'פתח את הסקר הזה'),
          e.folderId ? h('button', { class: 'btn', onclick: ev => showVersions(e, ev.currentTarget) }, 'גרסאות קודמות') : null));
    q.addEventListener('input', draw);
    draw();
    msg.textContent = 'טוען מהענן…';
    try { cloudCache = (await Sync.cloudIndex()).filter(e => !e.deleted); draw(); setTimeout(() => q.focus(), 50); }
    catch (e) { msg.textContent = (e instanceof OD.AuthError ? 'צריך להתחבר מחדש לגוגל דרייב בהגדרות. ' : 'הטעינה נכשלה: ') + e.message; }
  }

  // ---------- עותקי האקסל שהסקר לבנייה מסונכרן איתם (1.84.0) ----------
  // ori מעביר את התיקייה (אקסל + קובצי BricsCAD) לשולחן העבודה או לתיקיית הלקוח ומשנה שמות: כאן רואים לאילו קבצים
  // הייעוד נכתב, ובוחרים פעם אחת קובץ נוסף (למשל העותק בשולחן העבודה). הייעוד נכתב לכל העותקים ונקרא מכל עותק שהשתנה
  function xlLinkCard(s) {
    const list = h('div', { class: 'stack' }, h('div', { class: 'muted small' }, 'בודק בגוגל דרייב…'));
    const found = h('div', { class: 'stack' });
    const q = h('input', { type: 'search', placeholder: 'שם הקובץ, רחוב או פרויקט', value: s.street || s.project || '', style: 'flex:1;min-width:180px' });
    const fileRow = (f, path, btn) => h('div', { class: 'row', style: 'align-items:center;gap:8px;flex-wrap:wrap' },
      h('div', { style: 'flex:1;min-width:200px' },
        h('div', { style: 'font-weight:600;overflow-wrap:anywhere' }, '📄 ' + f.name.replace(/\.xls[xm]$/i, '')),
        h('div', { class: 'muted small' }, [path.join(' / '), f.lastModifiedDateTime ? 'עודכן ' + new Date(f.lastModifiedDateTime).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''].filter(Boolean).join(' · '))),
      h('a', { class: 'btn', href: 'https://drive.google.com/file/d/' + encodeURIComponent(f.id) + '/view', target: '_blank', rel: 'noopener' }, 'פתח'),
      btn);
    async function draw(search) {
      try {
        const files = await Sync.xlLinked(s, search);
        const paths = await Promise.all(files.map(pathOf));
        list.replaceChildren(...(files.length ? files.map((f, i) => fileRow(f, paths[i],
          h('button', { class: 'btn', title: 'להפסיק לסנכרן עם הקובץ הזה', onclick: async ev => {
            if (!confirm(`להפסיק לסנכרן את הייעוד עם "${f.name}"? הקובץ עצמו לא נמחק.`)) return;
            ev.currentTarget.disabled = true; await Sync.xlUnpin(s, f.id); draw();
          } }, 'הסר')))
          : [h('div', { class: 'muted small' }, 'עדיין אין קובץ אקסל של הסקר בגוגל דרייב. הוא נוצר ב"סיום סקר", או בחר קובץ קיים למטה.')]));
      } catch (e) { list.replaceChildren(h('div', { class: 'small' }, (e instanceof OD.AuthError ? 'צריך להתחבר מחדש לגוגל דרייב בהגדרות. ' : 'הבדיקה נכשלה: ') + e.message)); }
    }
    async function search(btn) {
      const text = q.value.trim();
      if (!text) { toast('כתוב חלק משם הקובץ'); return; }
      btn.disabled = true; found.replaceChildren(h('div', { class: 'muted small' }, 'מחפש בכל הדרייב…'));
      try {
        const linked = new Set(s.xlIds || []);
        const files = (await OD.searchExcel(text, null)).filter(f => /\.xlsm$/i.test(f.name) && !/^טעינת עצים/.test(f.name) && !linked.has(f.id));
        const paths = await Promise.all(files.map(pathOf));
        const rows = files.map((f, i) => ({ f, path: paths[i] })).filter(r => !r.path.some(n => /^גיבוי אפליקציית סקרי עצים$/.test(n))).slice(0, 15);
        found.replaceChildren(...(rows.length ? rows.map(({ f, path }) => fileRow(f, path,
          h('button', { class: 'btn primary', onclick: async ev => {
            const b = ev.currentTarget; b.disabled = true; b.textContent = 'בודק את הקובץ…';
            try {
              const c = await Sync.xlCheck(s, f.id);
              if (!c.survey) { toast('זה לא אקסל של סקר לבנייה (אין בו גיליון "סקר")', 5000); b.disabled = false; b.textContent = 'סנכרן עם הקובץ'; return; }
              const warn = [!c.dateOk && 'התאריך בקובץ שונה מתאריך הסקר', c.total && c.matched < c.total / 2 && `רק ${c.matched} מתוך ${c.total} מספרי העצים נמצאים בקובץ`].filter(Boolean);
              if (warn.length && !confirm(warn.join('. ') + '.\nייתכן שזה קובץ של סקר אחר, והייעוד ייכתב אליו. לסנכרן בכל זאת?')) { b.disabled = false; b.textContent = 'סנכרן עם הקובץ'; return; }
              b.textContent = 'מסנכרן…';
              const r = await Sync.xlPin(s, f.id);
              toast(`✓ הסקר מסונכרן עכשיו גם עם "${f.name}"` + (r && r.pulled ? ` (ייעוד ${r.pulled} עצים נלקח מהקובץ)` : ''), 5000);
              found.replaceChildren(); draw();
            } catch (e) { toast('נכשל: ' + e.message, 5000); b.disabled = false; b.textContent = 'סנכרן עם הקובץ'; }
          } }, 'סנכרן עם הקובץ')))
          : [h('div', { class: 'muted small' }, 'לא נמצאו קבצים')]));
      } catch (e) { found.replaceChildren(h('div', { class: 'small' }, 'החיפוש נכשל: ' + e.message)); }
      finally { btn.disabled = false; }
    }
    const sbtn = h('button', { class: 'btn', onclick: ev => search(ev.currentTarget) }, 'חפש');
    q.addEventListener('keydown', e => { if (e.key === 'Enter') search(sbtn); });
    draw(false);
    return h('div', { class: 'card stack' },
      h('h2', { style: 'margin:0;font-size:20px' }, 'קובצי האקסל שהייעוד מסונכרן איתם'),
      h('div', { class: 'muted small' }, 'הייעוד נכתב לכל הקבצים ברשימה, ושינוי בכל אחד מהם (באקסל או ב-BricsCAD) חוזר לאפליקציה. עותקים חדשים של הסקר נמצאים לבד גם אחרי העברה או שינוי שם. קובץ ישן (למשל בשולחן העבודה) מוסיפים פעם אחת:'),
      list,
      h('div', { class: 'row', style: 'gap:8px' }, q, sbtn, h('button', { class: 'btn', onclick: () => { list.replaceChildren(h('div', { class: 'muted small' }, 'מחפש עותקים…')); draw(true); } }, 'רענן')),
      found);
  }

  // ---------- הארכיון בגוגל דרייב: כל קובצי האקסל של הסקרים (גם מהתוכנה במחשב) ----------
  // חיפוש לפי שם הקובץ או תוכן (שם מוסד, סמל), ופתיחה כסקר חדש להיום עם העצים, ההערות והתמונות מהקובץ
  // (1.256, ori) איפה מחפשים בארכיון: תיקיית הארכיון מההגדרות + תיקיות נוספות (KV gdArchiveMore). ברירת המחדל לנוספות
  // (כשלא נבחר כלום) = תיקיית "סקרי עצים" של האפליקציה, שאליה עולים כל הסקרים בסוף. ארכיון = כל הדרייב: אין סינון (null)
  async function archiveMore() {
    const more = await DB.getKV('gdArchiveMore', null);
    if (more) return more;
    const name = (await DB.getKV('odRoot', 'סקרי עצים')) || 'סקרי עצים';
    const f = await OD.findFolder(null, name).catch(() => null);
    return f ? [{ id: f.id, name, auto: true }] : [];
  }
  async function archiveRoots() {
    const archive = await DB.getKV('gdArchive', null);
    if (!archive) return null;
    const ids = [archive.id, ...(await archiveMore()).map(x => x.id)];
    return [...new Set(ids)];
  }
  const pathCache = new Map();
  async function pathOf(f) {
    const pid = f.parents && f.parents[0];
    if (!pid) return [];
    if (!pathCache.has(pid)) pathCache.set(pid, OD.folderPath(pid, 5).catch(() => []));
    return pathCache.get(pid);
  }
  // ---------- עיון בתיקיות בדרייב (1.239, ori) ----------
  // כשהחיפוש לא מוצא קובץ ששמו קצת אחר: נכנסים לתיקיות, ⬆ לתיקייה שמעל, → ← אחורה וקדימה כמו בדפדפן,
  // והנתיב המלא למעלה (כל חלק בו לחיץ). מתחיל בתיקייה שנותנים (למשל התיקייה של הרשימה) ומשם אפשר לעלות.
  // פרטי תיקייה (שם + תיקיית אב) נשמרים בזיכרון, ותיקיות שכבר ראינו ברשימה לא נקראות שוב
  const driveMeta = new Map();
  function driveMetaOf(id) {
    if (!driveMeta.has(id)) driveMeta.set(id, OD.api('GET', `/files/${encodeURIComponent(id)}?fields=id,name,parents&supportsAllDrives=true`)
      .catch(e => { driveMeta.delete(id); throw e; }));
    return driveMeta.get(id);
  }
  // הנתיב מהדרייב שלי עד התיקייה: [{id,name}], הראשון תמיד הדרייב שלי (id null)
  async function driveChain(id) {
    const top = { id: null, name: 'הדרייב שלי' };
    if (!id) return [top];
    const myRoot = await driveMetaOf('root').catch(() => null);
    const out = [];
    for (let i = 0; id && i < 20; i++) {
      if (myRoot && id === myRoot.id) break;
      const f = await driveMetaOf(id).catch(() => null);
      if (!f) break;
      out.unshift({ id: f.id, name: f.name });
      id = (f.parents || [])[0];
    }
    return [top, ...out];
  }
  // start: {id,name} או null. files: אילו קבצים להציג (regex על השם; בלי = רק תיקיות).
  // onFile(f, path): לחיצה על קובץ, מחזיר אלמנט שנפתח מתחתיו. onFolder({id,name}): בכל מעבר תיקייה (name = הנתיב)
  function browseDrive({ start, files, onFile, onFolder } = {}) {
    const hist = []; let pos = -1, seq = 0, chain = [], items = [], found = null, sq = 0; // sq: מונה החיפושים (תוצאה ישנה לא דורסת)
    const btn = (label, title, fn, off) => h('button', { class: 'btn', type: 'button', title, 'aria-label': title, disabled: !!off, onclick: fn }, label);
    const nav = h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;align-items:center' });
    const crumbs = h('div', { class: 'row', style: 'gap:4px;flex-wrap:wrap;align-items:center' });
    // (1.268, ori) התיבה מסננת מיד את מה שבתיקייה הזו; 🔍 (או Enter) מחפש את השם בכל התיקיות שבתוכה, לכל עומק
    const filt = h('input', { class: 'in', type: 'search', style: 'flex:1;min-width:0', placeholder: 'שם הקובץ או התיקייה (חלק מהשם)',
      oninput: () => { if (found) { found = null; sq++; } drawList(); },
      onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); deep(); } } });
    const findBtn = h('button', { class: 'btn primary', type: 'button', title: 'חיפוש השם בכל התיקיות שבתוך התיקייה הזו', onclick: () => deep() }, '🔍 חפש בכל התת-תיקיות');
    const findRow = h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:nowrap' }, filt, findBtn);
    const list = h('div', { class: 'drive-pick', style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;align-content:start;max-height:55vh;overflow-y:auto;overflow-x:hidden;scrollbar-gutter:stable;padding:2px' });
    const el = h('div', { class: 'card stack' }, nav, crumbs, findRow, list);
    const open = id => { hist.length = pos + 1; hist.push(id || null); pos = hist.length - 1; load(); };
    const norm = t => String(t || '').toLowerCase().replace(/["'״׳`]/g, '').replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();
    const cell = 'justify-content:flex-start;min-width:0;white-space:normal;text-align:start;overflow-wrap:anywhere';
    const drawNav = () => {
      const up = chain.length > 1 ? chain[chain.length - 2] : null;
      const here = chain[chain.length - 1] || {};
      nav.replaceChildren(
        btn('→ אחורה', 'אחורה (התיקייה הקודמת שהיית בה)', () => { pos--; load(); }, pos <= 0),
        btn('קדימה ←', 'קדימה', () => { pos++; load(); }, pos >= hist.length - 1),
        btn('⬆ למעלה', up ? 'לתיקייה ' + up.name : 'זו התיקייה העליונה', () => open(up.id), !up),
        start && start.id && start.id !== here.id ? btn('🏠 ' + start.name.split(' / ').pop(), 'חזרה לתיקייה שבה התחלת', () => open(start.id)) : ''); // '' = כלום (null היה נכתב כטקסט)
      crumbs.replaceChildren(...chain.flatMap((c, i) => [i ? h('span', { class: 'muted' }, '/') : null,
        h('button', { class: 'chip' + (i === chain.length - 1 ? ' on' : ''), type: 'button', onclick: () => { if (i < chain.length - 1) open(c.id); } }, (i ? '📁 ' : '') + c.name)]).filter(Boolean));
    };
    const fileBtn = (f, path, sub) => {
      const slot = h('div', { style: 'grid-column:1/-1' });
      const b = h('button', { class: 'btn', type: 'button', style: cell + ';grid-column:1/-1', onclick: () => {
        if (slot.firstChild) { slot.replaceChildren(); return; }
        const x = onFile && onFile(f, path);
        if (x) slot.replaceChildren(x);
      } }, h('span', { style: 'flex:1;min-width:0' }, '📄 ' + f.name, sub ? h('div', { class: 'muted small' }, '📁 ' + sub) : ''),
        f.lastModifiedDateTime ? h('span', { class: 'muted small' }, f.lastModifiedDateTime.slice(0, 10).split('-').reverse().join('.')) : null);
      return [b, slot];
    };
    const note = t => h('div', { class: 'muted small', style: 'grid-column:1/-1' }, t);
    // תוצאות החיפוש בתת-התיקיות: תיקיות (לחיצה נכנסת אליהן) ואז קבצים, עם הנתיב מתחת לתיקייה הנוכחית
    const drawFound = () => {
      const { rows, other, more } = found;
      const dirs = rows.filter(r => r.f.folder), fs = rows.filter(r => r.f.file);
      list.replaceChildren(note(rows.length ? `נמצאו ${rows.length} בכל התיקיות שבתוך "${(chain[chain.length - 1] || {}).name || ''}"` : 'לא נמצא קובץ או תיקייה בשם הזה כאן ובתת-התיקיות'),
        ...dirs.map(r => h('button', { class: 'btn', type: 'button', style: cell, onclick: () => open(r.f.id) },
          h('span', { style: 'min-width:0' }, '📁 ' + r.f.name, r.sub ? h('div', { class: 'muted small' }, r.sub) : ''))),
        ...fs.flatMap(r => fileBtn(r.f, r.path, r.sub)),
        other > 0 ? note(`${other} קבצים אחרים (PDF ועוד) נמצאו ולא מוצגים`) : '',
        more ? note('יש עוד תוצאות: כתוב עוד מילה מהשם כדי לצמצם') : '',
        note('גוגל מחפש לפי תחילת מילה בשם ("סוקו" מוצא "סוקולוב"); כל המילים צריכות להופיע'));
    };
    async function deep() {
      const text = filt.value.trim();
      if (!text) { toast('כתוב חלק משם הקובץ'); filt.focus(); return; }
      if (!navigator.onLine) { toast('אין קליטה'); return; }
      const my = ++sq, here = chain[chain.length - 1] || { id: null };
      findBtn.disabled = true;
      list.replaceChildren(note('מחפש בכל התיקיות שבפנים…'));
      try {
        const all = await OD.searchName(text);
        const keep = all.filter(f => f.folder || !files || (files.test(f.name) && !/^~\$/.test(f.name)));
        const other = files ? all.filter(f => f.file && !files.test(f.name)).length : 0;
        // הנתיב של כל תוצאה (תיקיות האב נקראות פעם אחת ונשמרות): רק מה שבתוך התיקייה הנוכחית
        const chains = await Promise.all(keep.map(f => driveChain((f.parents || [])[0]).catch(() => null)));
        if (my !== sq) return;
        const rows = keep.map((f, i) => ({ f, c: chains[i] }))
          .filter(r => r.c && (!here.id || r.c.some(x => x.id === here.id)))
          .map(r => {
            const at = here.id ? r.c.findIndex(x => x.id === here.id) : 0;
            return { f: r.f, path: r.c.slice(1).map(x => x.name), sub: r.c.slice(at + 1).map(x => x.name).join(' / ') };
          });
        found = { rows: rows.slice(0, 150), other, more: all.length >= 300 || rows.length > 150 };
        drawFound();
      } catch (e) {
        if (my !== sq) return;
        list.replaceChildren(note((e instanceof OD.AuthError ? 'צריך להתחבר לגוגל דרייב. ' : 'החיפוש נכשל: ') + e.message));
      } finally { findBtn.disabled = false; }
    }
    const drawList = () => {
      if (found) return drawFound();
      const w = norm(filt.value).split(' ').filter(Boolean);
      const ok = x => w.every(t => norm(x.name).includes(t));
      const dirs = items.filter(x => x.folder && ok(x)).sort((a, b) => a.name.localeCompare(b.name, 'he', { numeric: true }));
      const fs = files ? items.filter(x => x.file && files.test(x.name) && !/^~\$/.test(x.name) && ok(x)).sort((a, b) => a.name.localeCompare(b.name, 'he', { numeric: true })) : [];
      const other = items.filter(x => x.file).length - (files ? items.filter(x => x.file && files.test(x.name)).length : 0);
      const path = chain.slice(1).map(c => c.name);
      list.replaceChildren(...dirs.map(d => h('button', { class: 'btn', type: 'button', style: cell, onclick: () => open(d.id) }, '📁 ' + d.name)),
        ...fs.flatMap(f => fileBtn(f, path)),
        dirs.length || fs.length ? '' : note(w.length ? 'אין בתיקייה הזו שם שמתאים. לחץ "🔍 חפש בכל התת-תיקיות" כדי לחפש גם בתיקיות שבתוכה' : files ? 'אין כאן תיקיות או קובצי אקסל' : 'אין כאן תתי תיקיות'),
        files && other > 0 ? h('div', { class: 'muted small', style: 'grid-column:1/-1' }, `${other} קבצים אחרים (PDF ועוד) לא מוצגים`) : '');
    };
    async function load() {
      const id = hist[pos], my = ++seq; sq++;
      drawNav();
      list.replaceChildren(h('div', { class: 'muted small', style: 'grid-column:1/-1' }, 'טוען…'));
      try {
        const [kids, ch] = await Promise.all([OD.children(id), driveChain(id)]);
        if (my !== seq) return;
        for (const k of kids) if (k.folder && !driveMeta.has(k.id)) driveMeta.set(k.id, Promise.resolve({ id: k.id, name: k.name, parents: k.parents }));
        items = kids; chain = ch; filt.value = ''; found = null;
        drawNav(); drawList(); list.scrollTop = 0;
        if (onFolder) onFolder({ id: id || null, name: chain.slice(1).map(c => c.name).join(' / ') });
      } catch (e) {
        if (my !== seq) return;
        list.replaceChildren(h('div', { style: 'grid-column:1/-1' }, (e instanceof OD.AuthError ? 'צריך להתחבר לגוגל דרייב. ' : 'הטעינה נכשלה: ') + e.message));
      }
    }
    open(start && start.id || null);
    return el;
  }

  // כרטיס של קובץ אקסל מהארכיון (בחיפוש ובעיון בתיקיות)
  const archCard = (f, path) => h('div', { class: 'card stack' },
    h('div', { class: 't', style: 'font-weight:600;overflow-wrap:anywhere' }, '📄 ' + f.name.replace(/\.xls[xm]$/i, '')),
    h('div', { class: 'muted small' }, [path.join(' / '), f.lastModifiedDateTime ? fmtDate(f.lastModifiedDateTime.slice(0, 10)) : ''].filter(Boolean).join(' · ')),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: ev => fromArchive(f, path, ev.currentTarget) }, '📂 סקר חדש מהיום (עם העצים והתמונות)'),
      h('button', { class: 'btn', onclick: ev => fromArchive(f, path, ev.currentTarget, true) }, '✏️ ערוך את הסקר המקורי (בתאריך שלו)'),
      // הורדה אחרי המתנה לרשת נחסמת בדפדפן בטלפון, אז פותחים את הקובץ בגוגל דרייב (משם אפשר להוריד)
      h('a', { class: 'btn', href: 'https://drive.google.com/file/d/' + encodeURIComponent(f.id) + '/view', target: '_blank', rel: 'noopener' }, 'הצג את האקסל בדרייב')));
  async function searchArchive(text, box, btn) {
    text = text.trim();
    if (!text) { toast('כתוב שם מוסד, סמל או רחוב'); return; }
    if (!navigator.onLine) { toast('אין קליטה'); return; }
    btn.disabled = true;
    box.replaceChildren(h('div', { class: 'muted small' }, 'מחפש בארכיון…'));
    try {
      const files = await OD.searchExcel(text, await archiveRoots());
      const paths = await Promise.all(files.map(pathOf)); // במקביל
      const rows = files.map((f, i) => ({ f, path: paths[i] }))
        .filter(r => !r.path.some(n => /^גיבוי אפליקציית סקרי עצים$/.test(n))); // עותקים של האפליקציה עצמה מופיעים למעלה
      box.replaceChildren(h('div', { class: 'muted small' }, rows.length ? `${rows.length} קבצים בארכיון` : 'לא נמצאו קבצים בארכיון'),
        ...rows.slice(0, 40).map(({ f, path }) => archCard(f, path)));
    } catch (e) { box.replaceChildren(h('div', {}, (e instanceof OD.AuthError ? 'צריך להתחבר מחדש לגוגל דרייב בהגדרות. ' : 'החיפוש נכשל: ') + e.message)); }
    finally { btn.disabled = false; }
  }
  // keepDate: עריכה של הסקר המקורי בתאריך שלו (הקובץ בארכיון לא משתנה; הסקר נשמר כקובץ של האפליקציה בתאריך המקורי)
  // (1.222, ori: "פתח סקר" על שורה שקושרה לסקר מהארכיון והורד מראש לקח יותר מדקה) העבודה הכבדה: קריאת האקסל (עם התמונות),
  // התמונות מה-PDF והקטנת כל תמונה. בהורדה מראש מהרשימה היא נעשית כבר ברקע ונשמרת (KV wlPrevKit:<id>), ו"פתח" רק מעתיק
  const KIT_V = 1;
  const kitKey = id => 'wlPrevKit:' + id;
  async function archiveKit(f, step, keep) {
    const kept = await DB.getKV(kitKey(f.id), null).catch(() => null);
    if (kept && kept.v === KIT_V) return kept;
    // קובץ שהורד מראש מהרשימה ("סקרים קודמים"): בלי הורדה נוספת, עובד גם בלי קליטה
    // (1.233) או האקסל בלי התמונות (wlPrevLite): אז כל התמונות נלקחות מה-PDF (התנאי למטה: לעצים אין תמונות)
    let b = (await DB.getKV('wlPrev:' + f.id, null)) || (await DB.getKV('wlPrevLite:' + f.id, null));
    let lite = !!b && !(await DB.getKV('wlPrev:' + f.id, null));
    // (1.240, ori: "גם פה על אותו עיקרון") פתיחה מהארכיון / מהעיון בתיקיות: מהאקסל רק הנתונים (zipLite ב-wl-prev.js,
    // בלי xl/media), והתמונות רק מה-PDF שבאותו שם. אין PDF עם תמונות = מורידים את האקסל המלא (למטה)
    if (!b) {
      step('מוריד את נתוני האקסל (בלי התמונות)…');
      try { const z = await zipLite(f.id); if (z.lite) { b = z.lite; lite = true; } else if (z.whole) b = new Blob([z.whole]); } catch (e) { b = null; }
    }
    if (!b) { step('מוריד…'); b = await OD.download(f.id); lite = false; }
    if (!b) throw new Error('הקובץ לא נמצא');
    step('קורא את הקובץ…');
    let r = await Importer.parse(await b.arrayBuffer(), f.name, { photos: true });
    if (!r) throw new Error('הקובץ לא נראה כמו סקר בטיחות עצים');
    // אקסל בלי תמונות (מקושרות מהתיקייה Pictures ונכנסות רק בהדפסה): לוקחים אותן מה-PDF באותו שם שליד האקסל
    // (1.231, ori: "חלק מופיעות וחלק לא") גם כשרק לחלק מהעצים אין תמונה באקסל: ה-PDF משלים רק את העצים החסרים
    if (r.trees.some(t => !(t.images && t.images.length))) {
      step('מוריד את התמונות מה-PDF…');
      let n = 0;
      try { n = await photosFromPdf(f, r, keep); } catch (e) { r.warnings.push('התמונות מה-PDF לא נקראו: ' + e.message); }
      if (lite && !n && navigator.onLine !== false) {
        step('אין PDF עם תמונות: מוריד את האקסל המלא…');
        const full = await OD.download(f.id).catch(() => null);
        const r2 = full && await Importer.parse(await full.arrayBuffer(), f.name, { photos: true });
        if (r2) r = r2;
      }
    }
    const all = r.trees.reduce((a, t) => a + (t.images || []).length, 0);
    let i = 0;
    for (const t of r.trees) for (const im of t.images || []) {
      step(`מכין את התמונות… ${++i} מתוך ${all}`);
      const p = await processImage(im.blob);
      im.ready = { blob: p.blob, thumb: p.thumb, w: p.w, h: p.h }; delete im.blob;
    }
    const kit = { v: KIT_V, survey: r.survey, trees: r.trees, warnings: r.warnings, at: Date.now() };
    if (keep) await DB.setKV(kitKey(f.id), kit);
    return kit;
  }
  async function fromArchive(f, path, btn, keepDate, apply) {
    btn.disabled = true; const label = btn.textContent;
    // הכפתור לא תמיד על המסך (פתיחה מהמפה): ההתקדמות גם בחלון המתנה
    const wait = h('div', { class: 'modal' }, h('div', { class: 'card stack', style: 'max-width:420px;width:90%;text-align:center' }, h('b', {}, 'פותח סקר חדש על בסיס ' + f.name.replace(/\.xls[xm]$/i, '')), h('div', { class: 'muted' }, '')));
    const step = t => { btn.textContent = t; wait.querySelector('.muted').textContent = t; };
    const waitT = setTimeout(() => document.body.append(wait), 400);
    try {
      const r = await archiveKit(f, step, false);
      const yi = path.findIndex(n => /^\s*(19|20)\d\d\s*$/.test(n));
      const old = Object.assign({}, r.survey, { id: 'file', project: (yi >= 0 && path[yi + 1]) || path[path.length - 1] || '', date: r.survey.date || (f.lastModifiedDateTime || '').slice(0, 10) });
      old.trees = r.trees.map(t => Object.assign({ id: uid(), photos: [] }, t));
      const s = await copySurvey(old, false, false);
      if (keepDate) { delete s.prev; s.date = old.date || s.date; s.source = { file: f.name, fileId: f.id }; s.dateAskedDay = today(); } // בלי השאלה על עדכון התאריך
      else s.prev = { file: f.name, fileId: f.id, date: old.date };
      if (apply) apply(s);
      step('מוסיף את התמונות…');
      const n = await addOldPhotos(s, r.trees, old.date);
      const w = r.warnings.filter(x => !/^עץ בלי מספר/.test(x));
      toast((keepDate ? `נפתח הסקר המקורי ${f.name} בתאריך ${fmtDate(s.date)}: ${s.trees.length} עצים, ${n} תמונות. הקובץ בארכיון לא משתנה.`
        : `נפתח סקר חדש להיום על בסיס ${f.name} (${fmtDate(old.date)}): ${s.trees.length} עצים, ${n} תמונות.`) + (w.length ? ' ' + w.join('; ') : ''), 6000);
      go('#/s/' + s.id + '/details');
    } catch (e) { toast('נכשל: ' + e.message, 5000); btn.textContent = label; btn.disabled = false; }
    finally { clearTimeout(waitT); wait.remove(); }
  }

  // ה-PDF שליד האקסל בארכיון (אותו שם, סיומת pdf): הורדה מראש מהרשימה (wlPrev:<id>) או מגוגל דרייב
  // keep (הורדה מראש מרשימת עבודה, 1.231): ה-PDF שהורד נשמר במכשיר, כדי שהתמונות וכפתור "PDF" יעבדו גם בלי קליטה
  async function photosFromPdf(f, r, keep) {
    const base = f.name.replace(/\.xls[xm]?$/i, '');
    // (1.206) ה-PDF שהורד מראש עם האקסל מרשימת עבודה: בלי לחפש בדרייב, כך שזה עובד גם בלי קליטה
    let b = await DB.getKV('wlPrevPdf:' + f.id, null);
    if (!b) {
      let pf = null;
      for (const par of f.parents || []) { pf = await OD.findFile(par, base + '.pdf'); if (pf) break; }
      if (!pf) { r.warnings.push('אין תמונות באקסל ולא נמצא PDF באותו שם'); return 0; }
      b = (await DB.getKV('wlPrev:' + pf.id, null)) || await OD.download(pf.id);
      if (b && keep) await DB.setKV('wlPrevPdf:' + f.id, b);
    }
    if (!b) return 0;
    // עץ שכבר יש לו תמונה מהאקסל לא מקבל עוד אחת מה-PDF (אחרת התמונה תופיע פעמיים)
    const has = new Set(r.trees.filter(t => t.images && t.images.length));
    const n = await Importer.attachPdfPhotos(await b.arrayBuffer(), r.trees, r.warnings, has);
    if (!n) r.warnings.push('ב-PDF לא נמצאו תמונות של עצים');
    return n;
  }

  // גרסאות קודמות של סקר (נשמרות לפני עריכה ביום אחר): שחזור כסקר נפרד, או הורדה של האקסל/PDF הישן
  async function showVersions(e, btn) {
    const card = btn.closest('.card');
    let box = card.querySelector('.versions');
    if (box) { box.remove(); return; }
    box = h('div', { class: 'versions stack small' }, 'טוען…');
    card.append(box);
    try {
      const kids = await OD.children(e.folderId);
      const vf = kids.find(x => x.folder && x.name === 'גרסאות קודמות');
      const files = vf ? (await OD.children(vf.id)).filter(f => f.file) : [];
      if (!files.length) { box.replaceChildren('אין גרסאות קודמות לסקר הזה.'); return; }
      files.sort((a, b) => b.name.localeCompare(a.name, 'he'));
      box.replaceChildren(...files.map(f => h('div', { class: 'row', style: 'align-items:center' },
        h('span', { style: 'flex:1;min-width:0;overflow-wrap:anywhere' }, f.name),
        /\.json$/i.test(f.name)
          ? h('button', { class: 'btn', onclick: ev => restoreVersion(f, ev.currentTarget) }, 'שחזר כסקר נפרד')
          : h('button', { class: 'btn', onclick: async ev => {
            ev.currentTarget.disabled = true;
            try { const b = await OD.download(f.id); if (b) downloadFile(b, f.name); } catch (err) { toast('נכשל: ' + err.message, 4000); }
            finally { ev.currentTarget.disabled = false; }
          } }, 'הורד'))));
    } catch (err) { box.replaceChildren('הטעינה נכשלה: ' + err.message); }
  }
  // הגרסה הישנה נפתחת כסקר נוסף, עם התאריך והתמונות שלה. הסקר הנוכחי לא משתנה
  async function restoreVersion(f, btn) {
    btn.disabled = true;
    try {
      const b = await OD.download(f.id);
      if (!b) throw new Error('הקובץ לא נמצא');
      const old = JSON.parse(await b.text());
      const s = await copySurvey(old, true, false);
      s.date = old.date || s.date; s.restoredFrom = { id: old.id, file: f.name }; s.dateAskedDay = today(); // בלי השאלה על עדכון התאריך
      await DB.putSurvey(s);
      toast(`הגרסה שוחזרה כסקר נפרד מ-${fmtDate(s.date)}. הסקר הנוכחי לא השתנה.`, 5000);
      go('#/s/' + s.id + '/trees');
    } catch (err) { toast('השחזור נכשל: ' + err.message, 5000); }
    finally { btn.disabled = false; }
  }

  // ---------- ייבוא סקרים ישנים מאקסל ----------
  // מקור: תיקייה במחשב (למשל גוגל דרייב), או תיקייה בגוגל דרייב. רק קובצי אקסל נקראים, ובתיקייה המקורית לא משתנה כלום.
  // כל סקר נשמר ישר בגיבוי בגוגל דרייב (נתונים + עותק של האקסל המקורי, עם התמונות שבתוכו), בלי להישאר בטאבלט,
  // ואחר כך מופיע בחיפוש בענן. בסוף: דוח בקרה (מה יובא, מה עם אזהרות ומה נכשל ולמה), שנשמר וגם יורד כאקסל
  const XL = /\.xls[xm]$/i;
  // מזהה קבוע לכל קובץ מקור: ייבוא חוזר של אותו קובץ מעדכן את אותו סקר ולא יוצר כפול
  function srcId(key) {
    let a = 0x811c9dc5, b = 0x9e3779b9;
    for (let i = 0; i < key.length; i++) { const c = key.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519) ^ (b >>> 13); }
    return 'imp' + (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }
  // פרויקט לפי מיקום הקובץ: מדלגים על תיקיות שנה (2018…) ולוקחים את התיקייה הבאה (למשל האזור)
  const projectFromPath = (path, rootName) => path.find(p => !/^\s*(19|20)\d\d\s*$/.test(p)) || rootName;

  async function renderImport() {
    const app = $('#app');
    const main = h('main', { class: 'stack', style: 'max-width:820px;margin:0 auto' });
    app.replaceChildren(bar('ייבוא סקרים ישנים', '#/cloud'), main);
    if (!(await OD.connected())) { main.append(h('div', { class: 'card' }, 'צריך לחבר את גוגל דרייב בהגדרות.')); return; }
    const box = h('div', { class: 'stack' });
    const last = await DB.getKV('importLog', null);
    // תיקייה במחשב: הדפדפן נותן רק לקרוא את הקבצים, אין לו גישה לשנות בה משהו
    const pick = h('input', { type: 'file', webkitdirectory: '', multiple: true, style: 'display:none' });
    pick.onchange = () => {
      const all = [...pick.files];
      if (!all.length) return;
      const rootName = (all[0].webkitRelativePath || '').split('/')[0] || 'תיקייה';
      const files = all.filter(f => !/^~\$/.test(f.name) && /\.xls[xm]?$/i.test(f.name)).map(f => {
        const segs = (f.webkitRelativePath || f.name).split('/');
        const path = segs.slice(1, -1);
        return { key: 'loc:' + segs.slice(1).join('/') + '|' + f.size, name: f.name, path, size: f.size, when: f.lastModified || Date.now(), project: projectFromPath(path, rootName), get: async () => f, src: () => ({ blob: f, name: f.name }) };
      });
      choose(files, rootName, all.length - files.length);
      pick.value = '';
    };
    main.append(
      h('div', { class: 'card stack' },
        h('b', {}, '💻 מתיקייה במחשב (גם גוגל דרייב)'),
        h('div', { class: 'small' }, 'בכרום במחשב: בוחרים תיקייה (למשל "יציבות עצים" או תיקייה של שנה אחת). נקראים רק קובצי האקסל, כולל בתתי-התיקיות. קובצי PDF ושאר הקבצים לא נקראים, ובתיקייה לא משתנה כלום. כרום ישאל אם לאשר "העלאה" של הקבצים לאתר: זו רק קריאה שלהם בתוך האפליקציה.'),
        h('button', { class: 'btn primary big', onclick: () => pick.click() }, '📂 בחר תיקייה במחשב'), pick),
      h('div', { class: 'card stack' },
        h('b', {}, '☁️ מתיקייה בגוגל דרייב'),
        h('button', { class: 'btn big', onclick: () => browse() }, 'בחר תיקייה בגוגל דרייב')),
      last ? h('button', { class: 'btn', onclick: () => showReport(last) }, `📋 דוח הבקרה של הייבוא האחרון (${new Date(last.at).toLocaleDateString('he-IL')})`) : null,
      box);

    const trail = [{ id: null, name: 'גוגל דרייב' }];
    const browse = async () => {
      const here = trail[trail.length - 1];
      box.replaceChildren(h('div', { class: 'muted small' }, 'טוען…'));
      let items;
      try { items = await OD.children(here.id); } catch (e) { box.replaceChildren(h('div', {}, 'הטעינה נכשלה: ' + e.message)); return; }
      const dirs = items.filter(x => x.folder).sort((a, b) => a.name.localeCompare(b.name, 'he'));
      const xl = items.filter(x => x.file && XL.test(x.name)).length;
      box.replaceChildren(
        h('div', { class: 'card stack' },
          h('div', { class: 'row', style: 'align-items:center;flex-wrap:wrap;gap:4px' }, ...trail.map((t, i) => h('button', { class: 'chip' + (i === trail.length - 1 ? ' on' : ''), onclick: () => { trail.length = i + 1; browse(); } }, t.name))),
          h('div', { class: 'muted small' }, `${dirs.length} תיקיות${xl ? `, ${xl} קובצי אקסל` : ''} כאן`),
          here.id ? h('button', { class: 'btn primary big', onclick: () => scan(here) }, `🔎 סרוק את "${here.name}"`) : null),
        h('div', { class: 'stack' }, dirs.map(d => h('button', { class: 'btn', style: 'justify-content:flex-start', onclick: () => { trail.push({ id: d.id, name: d.name }); browse(); } }, '📁 ' + d.name))));
    };
    const scan = async here => {
      const status = h('div', { class: 'small', role: 'status' }, 'סורק…');
      box.replaceChildren(h('div', { class: 'card stack' }, status));
      const files = [];
      let other = 0;
      const walk = async (id, path, depth) => {
        for (const it of await OD.children(id)) {
          if (it.folder && depth < 6) await walk(it.id, path.concat(it.name), depth + 1);
          else if (it.file && /\.xls[xm]?$/i.test(it.name) && !/^~\$/.test(it.name)) files.push({ key: 'od:' + it.id, name: it.name, path, size: it.size || 0, when: it.lastModifiedDateTime ? new Date(it.lastModifiedDateTime).getTime() : Date.now(), project: projectFromPath(path, here.name), get: () => OD.download(it.id), src: () => ({ odId: it.id, name: it.name }) });
          else if (it.file) other++;
        }
        status.textContent = `סורק… נמצאו ${files.length} קובצי אקסל`;
      };
      try { await walk(here.id, [], 0); } catch (e) { status.textContent = 'הסריקה נכשלה: ' + e.message; return; }
      choose(files, here.name, other);
    };

    // בחירה לפי פרויקט (אלפי קבצים: לא מציגים כל קובץ, רק כמה יש בכל פרויקט)
    const choose = async (files, rootName, skipped) => {
      const done = await DB.getKV('importedSrc', {});
      const groups = new Map();
      for (const f of files) { if (!groups.has(f.project)) groups.set(f.project, []); groups.get(f.project).push(f); }
      const sel = new Set(groups.keys());
      let redo = false;
      const proj = h('input', { class: 'in', placeholder: 'פרויקט אחד לכל הקבצים (ריק = לפי התיקיות, כמו ברשימה)' });
      const go1 = h('button', { class: 'btn primary big' });
      const list = h('div', { class: 'stack small' });
      const todo = () => files.filter(f => sel.has(f.project) && (redo || !done[f.key]));
      const draw = () => {
        const n = todo().length;
        go1.textContent = `📥 ייבא ${n} קבצים`; go1.disabled = !n;
        list.replaceChildren(...[...groups].sort((a, b) => a[0].localeCompare(b[0], 'he')).map(([p, fs]) => {
          const old = fs.filter(f => done[f.key]).length;
          return h('label', { class: 'row', style: 'gap:8px;align-items:center' },
            h('input', { type: 'checkbox', checked: sel.has(p), onchange: e => { e.target.checked ? sel.add(p) : sel.delete(p); draw(); } }),
            h('span', {}, h('b', {}, p), ` · ${fs.length} קבצים` + (old ? ` (${old} יובאו כבר)` : '')));
        }));
      };
      box.replaceChildren(h('div', { class: 'card stack' },
        h('div', {}, `נמצאו ${files.length} קובצי אקסל ב"${rootName}"` + (skipped ? ` (${skipped} קבצים אחרים, כמו PDF, לא ייקראו)` : '') + '.'),
        files.length ? h('div', { class: 'muted small' }, 'הפרויקט של כל סקר נקבע לפי התיקייה שלו (תיקיות של שנה מדולגות, למשל 2023/ירושלים → ירושלים).') : null,
        files.length ? proj : null,
        files.length ? h('label', { class: 'row small', style: 'gap:8px' }, h('input', { type: 'checkbox', onchange: e => { redo = e.target.checked; draw(); } }), 'לייבא מחדש גם קבצים שכבר יובאו (מעדכן אותם, לא יוצר כפולים)') : null,
        files.length ? go1 : null, list));
      go1.onclick = () => runImport(todo(), f => proj.value.trim() || f.project);
      draw();
    };

    const runImport = async (files, projectOf) => {
      if (!navigator.onLine) { toast('אין אינטרנט'); return; }
      let stopReq = false;
      const status = h('div', { role: 'status' });
      const stopBtn = h('button', { class: 'btn', onclick: () => { stopReq = true; stopBtn.disabled = true; stopBtn.textContent = 'עוצר אחרי הקבצים שבטיפול…'; } }, '⏹ עצור');
      const lines = h('div', { class: 'stack small' });
      box.replaceChildren(h('div', { class: 'card stack' }, status, h('div', { class: 'muted small' }, 'אפשר לעצור ולהמשיך אחר כך: קבצים שיובאו לא ייובאו שוב. המסך צריך להישאר פתוח.'), stopBtn, lines));
      let lock = null;
      try { lock = await navigator.wakeLock.request('screen'); } catch (_) {}
      const done = await DB.getKV('importedSrc', {});
      const items = [];
      const seen = new Map(); // שם+תאריך שכבר יובאו בריצה הזו: אזהרה על קובץ כפול
      let pending = [], i = 0, next = 0;
      const flush = async () => {
        const batch = pending; pending = [];
        await Sync.flushImported(batch);
        await DB.setKV('importedSrc', done);
      };
      const one = async f => {
        const it = { file: f.name, path: f.path.join(' / '), project: projectOf(f), status: 'ok', msg: '', site: '', date: '', trees: 0, code: '' };
        try {
          if (/\.xls$/i.test(f.name)) throw new Error('פורמט xls ישן לא נתמך (אפשר לשמור אותו מחדש כ-xlsx)');
          let r, lastErr;
          const blob = await f.get();
          if (!blob) throw new Error('הקובץ לא נמצא');
          try { r = await Importer.parse(await blob.arrayBuffer(), f.name); }
          catch (e) { throw new Error('הקובץ לא נפתח (אולי פגום או מוגן בסיסמה)'); }
          if (!r) throw new Error('לא נראה כמו סקר בטיחות עצים');
          const s = Object.assign({ id: srcId(f.key), project: it.project, date: '' }, r.survey);
          if (!s.date) s.date = dayOf(f.when);
          s.site = composeSite(s);
          s.trees = r.trees.map((t, k) => Object.assign({ id: s.id + 't' + k, photos: [], created: f.when }, t));
          Object.assign(s, { created: f.when, odLayout: 2, finished: true, finishedAt: f.when, imported: { file: f.name, path: f.path.join('/'), at: Date.now() }, odSrcName: f.name, updated: Math.min(f.when, new Date(s.date + 'T12:00').getTime() || f.when) });
          const warn = r.warnings.slice();
          const dk = (s.siteName + '|' + s.date).trim();
          if (s.siteName && seen.has(dk)) warn.push('ייתכן שזה אותו סקר כמו ' + seen.get(dk));
          seen.set(dk, f.path.concat(f.name).join(' / '));
          // גוגל דרייב עמוס: מחכים ומנסים שוב
          for (let a = 0; ; a++) {
            try { pending.push(await Sync.importSurvey(s, f.src())); break; }
            catch (e) { lastErr = e; if (a >= 4 || !/עמוס|נסה שוב|Failed to fetch|NetworkError/i.test(e.message)) throw e; await new Promise(res => setTimeout(res, 5000 * (a + 1))); }
          }
          done[f.key] = s.id;
          Object.assign(it, { site: s.site || s.siteName, date: s.date, trees: s.trees.length, code: s.code, status: warn.length ? 'warn' : 'ok', msg: warn.join('; ') });
        } catch (e) { it.status = 'fail'; it.msg = e.message; }
        items.push(it);
        if (it.status !== 'ok') lines.prepend(reportLine(it));
      };
      const worker = async () => {
        while (!stopReq && next < files.length) {
          const f = files[next++];
          await one(f);
          i++;
          const c = count(items);
          status.textContent = `${i} מתוך ${files.length} · ✓ ${c.ok} · ⚠️ ${c.warn} · ✗ ${c.fail}`;
          if (pending.length >= 20) await flush();
        }
      };
      try { await Promise.all([worker(), worker(), worker()]); await flush(); }
      catch (e) { toast('שמירת האינדקס נכשלה: ' + e.message, 6000); }
      if (lock) lock.release().catch(() => {});
      const c = count(items);
      const log = { at: Date.now(), total: files.length, stopped: stopReq && i < files.length, items };
      await DB.setKV('importLog', log);
      Sync.log(c.fail ? 'error' : 'ok', `ייבוא סקרים ישנים: ${c.ok + c.warn} יובאו` + (c.warn ? ` (${c.warn} עם אזהרות)` : '') + (c.fail ? `, ${c.fail} נכשלו` : '') + (log.stopped ? ', נעצר באמצע' : ''));
      showReport(log);
    };
    const count = items => ({ ok: items.filter(x => x.status === 'ok').length, warn: items.filter(x => x.status === 'warn').length, fail: items.filter(x => x.status === 'fail').length });
    const ST = { ok: '✓', warn: '⚠️', fail: '✗' };
    const reportLine = it => h('div', { style: it.status === 'fail' ? 'color:var(--danger)' : '' }, `${ST[it.status]} `, h('b', {}, it.site || it.file),
      it.status !== 'fail' ? ` · ${fmtDate(it.date)} · ${it.trees} עצים` : '', ` · ${it.path || it.project}`, it.site ? h('span', { class: 'muted' }, ` · ${it.file}`) : null, it.msg ? h('div', { class: 'muted' }, it.msg) : null);

    // דוח בקרה: סיכום, רשימת הבעיות (או הכל), והורדה כאקסל
    function showReport(log) {
      const c = count(log.items);
      let filter = c.warn + c.fail ? 'bad' : 'all';
      const list = h('div', { class: 'stack small' });
      const chips = h('div', { class: 'row', style: 'gap:4px;flex-wrap:wrap' });
      const draw = () => {
        const shown = log.items.filter(x => filter === 'all' || (filter === 'bad' ? x.status !== 'ok' : x.status === filter));
        chips.replaceChildren(...[['bad', `בעיות (${c.warn + c.fail})`], ['fail', `נכשלו (${c.fail})`], ['warn', `אזהרות (${c.warn})`], ['all', `הכל (${log.items.length})`]]
          .map(([k, t]) => h('button', { class: 'chip' + (filter === k ? ' on' : ''), onclick: () => { filter = k; draw(); } }, t)));
        list.replaceChildren(...shown.slice(0, 500).map(reportLine), ...(shown.length > 500 ? [h('div', { class: 'muted' }, `ועוד ${shown.length - 500}… (כולם בקובץ האקסל)`)] : []));
      };
      const dl = async () => {
        const rows = [['מצב', 'שם המוסד', 'תאריך', 'עצים', 'סמל', 'פרויקט', 'קובץ', 'תיקייה', 'בעיה']].concat(
          log.items.slice().sort((a, b) => ({ fail: 0, warn: 1, ok: 2 })[a.status] - ({ fail: 0, warn: 1, ok: 2 })[b.status])
            .map(x => [({ ok: 'יובא', warn: 'יובא עם אזהרה', fail: 'נכשל' })[x.status], x.site, fmtDate(x.date), x.status === 'fail' ? '' : x.trees, x.code, x.project, x.file, x.path, x.msg]));
        downloadFile(await Reports.xlsx(rows, { sheet: 'בקרת ייבוא', widths: [14, 32, 11, 7, 10, 16, 36, 40, 50] }), `בקרת ייבוא ${today()}.xlsx`);
      };
      box.replaceChildren(h('div', { class: 'card stack' },
        h('b', {}, `דוח בקרה · ${new Date(log.at).toLocaleString('he-IL')}`),
        h('div', {}, `✓ ${c.ok} יובאו תקין · ⚠️ ${c.warn} יובאו עם אזהרה · ✗ ${c.fail} נכשלו` + (log.stopped ? ` · נעצר אחרי ${log.items.length} מתוך ${log.total}` : '')),
        c.ok + c.warn ? h('div', { class: 'muted small' }, 'הסקרים שיובאו נמצאים בגיבוי בגוגל דרייב ומופיעים בחיפוש בענן. כדאי לעבור על האזהרות (למשל שם או תאריך שלא נמצאו) ולבדוק את הסקר בחיפוש.') : null,
        h('button', { class: 'btn', onclick: dl }, '⬇️ הורד את הדוח כאקסל'), chips, list));
      draw();
    }
  }

  // asNew=true: סקר חדש עם אותם פרטי מוסד ואותם עצים (מספר, מין, הערות, אורנים, נ"צ), בתאריך של היום ובלי תמונות
  async function fromCloud(e, asNew, btn, apply) {
    btn.disabled = true;
    try {
      // (1.219) סקר קודם שהורד מראש מרשימת עבודה (KV wlPrevApp:<id>): בלי הורדה, עובד גם בלי קליטה
      const kept = asNew ? await DB.getKV('wlPrevApp:' + e.id, null).catch(() => null) : null;
      let old;
      if (kept) old = JSON.parse(kept);
      else {
        if (!e.dataId) throw new Error('לסקר הזה אין עדיין נתונים בענן');
        const blob = await OD.download(e.dataId);
        if (!blob) throw new Error('קובץ נתוני הסקר לא נמצא בגוגל דרייב');
        old = JSON.parse(await blob.text());
      }
      if (!asNew) {
        // פתיחת אותו סקר: הנתונים יורדים לטאבלט, והתמונות נשארות בענן ונטענות כשצריך
        for (const t of old.trees) for (const p of t.photos || []) {
          if (!(await DB.getPhoto(p.id))) await DB.putPhoto({ id: p.id, thumb: null, w: p.w, h: p.h, cloud: true });
        }
        await DB.putSurvey(old);
        go('#/s/' + old.id);
        return;
      }
      const s = await copySurvey(old, true, false);
      // סקר שיובא מאקסל ישן: התמונות נמצאות רק בתוך קובץ האקסל המקורי שבתיקיית הגיבוי
      if (old.imported && old.odFolderId && old.odSrcName && !s.trees.some(t => t.photos.length)) {
        btn.textContent = 'מוציא את התמונות מהאקסל…';
        try {
          // (1.222) הוכן כבר בהורדה מראש מהרשימה (prevApp): בלי הורדה וקריאה של האקסל
          const kit = (await DB.getKV(kitKey('src:' + old.id), null).catch(() => null))
            || await (async () => { const f = await OD.findFile(old.odFolderId, old.odSrcName); return f ? archiveKit(f, t => { btn.textContent = t; }, false) : null; })();
          if (kit) await addOldPhotos(s, kit.trees, old.date);
        } catch (err) { toast('התמונות מהאקסל הישן לא נקראו: ' + err.message, 5000); }
      }
      if (apply) apply(s);
      await DB.putSurvey(s);
      toast(`נפתח סקר חדש על בסיס הסקר מ-${fmtDate(old.date)}, עם התמונות שלו. עדכן את העצים והוסף תמונות חדשות.`, 5000);
      go('#/s/' + s.id + '/details');
    } catch (err) { toast('נכשל: ' + err.message, 5000); }
    finally { btn.disabled = false; }
  }
