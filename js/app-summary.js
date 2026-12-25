// סיכום אורנים ומפות על פני כמה סקרים, סקרים מתוכננים
'use strict';
  // ---------- אורנים ומפות: סיכום על פני כמה סקרים ----------
  // תמונה ממוזערת לעץ במפה: מהטאבלט אם יש, אחרת מגוגל דרייב
  async function mapThumb(s, p) {
    const rec = await DB.getPhoto(p.id);
    if (rec && (rec.thumb || rec.blob)) return rec.thumb || await makeThumb(rec.blob);
    if (!navigator.onLine) return null;
    const g = p.odId && await OD.connected() ? await OD.thumb(p.odId) : null;
    if (g) return g;
    const b = await TGRead.photo(p, true).catch(() => null);
    return b ? makeThumb(b) : null;
  }
  // מפה כדף אינטרנט אחד: מורידים/משתפים, ונשמרת גם בתיקיית הפרויקט בגוגל דרייב. מחזיר הודעה למשתמש
  async function shareMap(surveys, title, onProgress) {
    const r = await Reports.mapHtml(surveys, title, mapThumb);
    if (!r.points) throw new Error('אין עצים עם נ"צ בסקרים שנבחרו');
    const name = safeName(`מפת עצים - ${title} - ${fmtDate(today()).replace(/\//g, '.')}`) + '.html';
    await deliver(r.blob, name);
    let msg = `✓ המפה הורדה: ${r.points} עצים` + (r.noGps ? ` (${r.noGps} עצים בלי נ"צ לא מופיעים)` : '') + '. אפשר לשלוח את הקובץ בוואטסאפ או במייל, והוא נפתח בכל דפדפן.';
    const saved = await saveSummaryToCloud(surveys, name, r.blob);
    if (saved) msg += ` נשמרה גם בגוגל דרייב: ${saved}.`;
    return msg;
  }
  // (1.191, ori) תיקיות פרויקט ישנות שעוד ישר ב"סקרי עצים": כפתור שמעביר אותן לתיקייה הראשית של הסוג שלהן (רק בלחיצה)
  function splitLine() {
    const box = h('div', { class: 'stack', style: 'gap:6px' });
    Sync.legacyProjects().then(m => {
      if (!m.size) return;
      const msg = h('div', { class: 'small' });
      const btn = h('button', { class: 'btn', onclick: async () => {
        if (!confirm(`להעביר ${m.size} תיקיות פרויקט (${[...m.keys()].join(', ')}) מ"סקרי עצים" לתוך "${Sync.TYPE_DIRS.safety}" או "${Sync.TYPE_DIRS.build}" לפי סוג הסקר?\nהקבצים לא משתנים, רק המקום שלהם בדרייב.`)) return;
        btn.disabled = true; msg.textContent = 'מעביר…';
        try {
          const r = await Sync.splitRoot();
          msg.textContent = `✓ הועברו: ${r.safety} ל"${Sync.TYPE_DIRS.safety}", ${r.build} ל"${Sync.TYPE_DIRS.build}"` + (r.errors ? `. ${r.errors} לא הועברו (פרטים בבקרת גיבוי)` : '');
        } catch (e) { msg.textContent = 'ההעברה נכשלה: ' + e.message; btn.disabled = false; }
      } }, '📁 סדר תיקיות קיימות לפי סוג סקר');
      box.append(h('div', { class: 'small' }, `ב"סקרי עצים" יש עוד ${m.size} תיקיות פרויקט מלפני החלוקה (${[...m.keys()].join(', ')}). עד שמסדרים, סקרים בפרויקטים האלה ממשיכים לשמור בהן.`), h('div', { class: 'row' }, btn), msg);
    }).catch(() => {});
    return box;
  }
  // קובץ סיכום לתיקיית הדוחות בגוגל דרייב (תיקיית הפרויקט אם כולם מאותו פרויקט)
  // proj (1.272): ריכוז של רשימה נשמר בתיקיית הפרויקט של הרשימה, גם כשיש בו סקרים מפרויקטים אחרים (מקושרים מרשימה אחרת)
  async function saveSummaryToCloud(surveys, name, blob, proj) {
    try {
      if (!navigator.onLine || !(await OD.connected())) return '';
      // (1.191) בתוך התיקייה הראשית של סוג הסקר (סקר בטיחות עצים / סקר עצים להיתר בנייה)
      const projects = proj ? [proj] : [...new Set(surveys.map(s => s.project || 'ללא פרויקט'))];
      const s0 = surveys[0] || {};
      const dir = projects.length === 1 ? await Sync.projDir(s0, projects[0]) : await OD.folder(await OD.folder(null, (await DB.getKV('odRoot', 'סקרי עצים')) || 'סקרי עצים'), Construction.isConstruction(s0) ? Sync.TYPE_DIRS.build : Sync.TYPE_DIRS.safety);
      await OD.upload(dir, name, blob, true);
      const names = await Sync.projNames(s0, projects[0]);
      const path = (projects.length === 1 ? names : [names[0], Construction.isConstruction(s0) ? Sync.TYPE_DIRS.build : Sync.TYPE_DIRS.safety]).join('/');
      Sync.log('ok', 'קובץ סיכום נשמר בגוגל דרייב: ' + name);
      return path;
    } catch (e) { Sync.log('error', 'שמירת קובץ סיכום בגוגל דרייב נכשלה: ' + e.message); return ''; }
  }

  // אורנים ומפות (מתוך "עבודה לפי רשימה", רלוונטי לירושלים): listId = הרשימה שממנה נכנסו, הסקרים שלה מסומנים מראש
  async function renderSummary(listId) {
    const wl = listId ? ((await DB.getKV('workLists', [])) || []).find(x => x.id === listId) : null;
    const back = wl ? '#/lists/' + encodeURIComponent(wl.id) : '#/lists';
    // רק מתוך רשימת עבודה: בלי רשימה אין מסך כללי של כל הסקרים
    if (!wl) { go('#/lists'); return; }
    const app = $('#app');
    const msg = h('div', { class: 'muted small', role: 'status' });
    const status = h('div', { class: 'small', role: 'status' });
    const q = h('input', { class: 'in', type: 'search', placeholder: 'סינון: פרויקט, סמל, שם, רחוב, עיר' });
    const latest = h('input', { type: 'checkbox', checked: true });
    const list = h('div', { class: 'stack' });
    const sel = new Set();
    let entries = [];
    const btnP = h('button', { class: 'btn primary big', disabled: true }, '🌲 ריכוז אורנים (אקסל)');
    const btnM = h('button', { class: 'btn primary big', disabled: true }, '🗺 מפה לשיתוף');
    app.replaceChildren(bar(wl ? { title: 'אורנים ומפות', sub: wl.name } : 'אורנים ומפות', back), h('main', { class: 'stack', style: 'max-width:820px;margin:0 auto' },
      h('div', { class: 'card stack' },
        await WorkLists.pinesAllBox(wl.id, () => renderSummary(listId)).catch(() => null),
        h('div', { class: 'small' }, 'כאן מופיעים רק סקרי האורנים שנפתחו מהרשימה הזו. ריכוז האורנים יוצא כאקסל עם שני גיליונות: "מוסדות" (שורה לכל מוסד עם הסמלים, הכתובת ומספר האורנים) ו"כל האורנים" (כל אורן עם המיקום, הגובה, הגזעים, נ"צ וקישור לגוגל מפות). המפה היא דף אינטרנט: נקודה ירוקה לעץ תקין, אדומה לעץ שדורש טיפול, ולחיצה על נקודה מציגה את פרטי העץ.'),
        h('label', { class: 'row small', style: 'gap:8px' }, latest, 'רק הסקר האחרון בכל מוסד (כדי לא לספור פעמיים)'),
        h('div', { class: 'row' }, btnP, btnM), status),
      q, msg, list));
    const key = e => e.id;
    const hay = e => [e.code, e.siteName, e.street, e.city, e.project, e.site].join(' ').toLowerCase();
    const upd = () => {
      btnP.disabled = btnM.disabled = !sel.size;
      msg.textContent = entries.length ? `נבחרו ${sel.size} סקרים מתוך ${entries.length}` : msg.textContent;
    };
    const draw = () => {
      const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const shown = entries.filter(e => words.every(w => hay(e).includes(w)));
      const groups = new Map();
      // (1.272) קבוצה אחת בשם הרשימה: סקרים מקושרים מרשימה אחרת (פרויקט אחר) לא נראים כקבוצה נפרדת
      for (const e of shown) { const pr = wl.name || 'רשימת עבודה'; if (!groups.has(pr)) groups.set(pr, []); groups.get(pr).push(e); }
      const names = [...groups.keys()].sort((a, b) => a.localeCompare(b, 'he'));
      list.replaceChildren(...names.map(pr => {
        const es = groups.get(pr).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        const all = h('input', { type: 'checkbox', checked: es.every(e => sel.has(key(e))), onchange: ev => {
          for (const e of es) ev.target.checked ? sel.add(key(e)) : sel.delete(key(e));
          draw();
        } });
        return h('div', { class: 'card stack' },
          h('label', { class: 'row', style: 'gap:10px;font-weight:600;font-size:18px' }, all, `${pr} (${es.length})`),
          ...es.map(e => h('label', { class: 'row small', style: 'gap:10px;align-items:flex-start' },
            h('input', { type: 'checkbox', checked: sel.has(key(e)), onchange: ev => { ev.target.checked ? sel.add(key(e)) : sel.delete(key(e)); draw(); } }),
            h('span', {}, h('b', {}, e.siteName || e.site || 'סקר ללא שם'), ' · ',
              [e.code ? 'סמל ' + e.code : null, [e.street, e.city].filter(Boolean).join(', '), fmtDate(e.date), `${e.trees || 0} עצים`].filter(Boolean).join(' · ')))));
      }));
      upd();
    };
    q.addEventListener('input', draw);
    // רשימת הסקרים: מהאינדקס בענן, ובנוסף סקרים שבטאבלט ועוד לא עלו
    msg.textContent = 'טוען…';
    const local = await DB.allSurveys();
    const fromLocal = s => ({ id: s.id, project: s.project, code: s.code, siteName: s.siteName || s.site, street: s.street, city: s.city, site: s.site, date: s.date, trees: s.trees.filter(Core.hasContent).length, updated: s.updated });
    let cloud = [];
    if (await OD.connected() && navigator.onLine) {
      try { cloud = await Sync.cloudIndex(); } catch (e) { msg.textContent = 'הטעינה מהענן נכשלה (' + e.message + '). מוצגים רק הסקרים שבטאבלט.'; }
    }
    const byId = new Map(cloud.filter(e => !e.deleted).map(e => [e.id, e]));
    for (const s of local) byId.set(s.id, Object.assign({}, byId.get(s.id) || {}, fromLocal(s)));
    // רק הסקרים שנפתחו מהרשימה הזו, ורק סקרי אורנים ("ריכוז אורנים" דולק). סקרים אחרים לא מוצגים בכלל
    const sids = new Set(wl.rows.filter(r => !r.deleted && r.sid).map(r => r.sid));
    // (1.272, ori) סקר שמקושר לשורת אורנים ברשימה נכנס תמיד, גם כשנפתח מרשימה אחרת ("כללי ירושלים") ובלי ריכוז אורנים דולק
    const linked = new Set(wl.rows.filter(r => !r.deleted && r.sid && pinesRow(wl, r)).map(r => r.sid));
    const mine = new Map(local.map(s => [s.id, s]));
    entries = [...byId.values()].filter(e => {
      const s = mine.get(e.id);
      if (!(sids.has(e.id) || (e.listRef && e.listRef.list === wl.id) || (s && s.listRef && s.listRef.list === wl.id))) return false;
      // (1.199) סקר מרשימה אחרת שהאורנים בו עוד לא הופקו מהסקר עצמו: לא נכנס לריכוז
      return linked.has(e.id) || (s ? Core.pinesOn(s) && !s.pinesHold : true);
    });
    for (const e of entries) sel.add(key(e));
    if (!entries.length) msg.textContent = 'עוד אין ברשימה הזו סקרי אורנים. סקר נכנס לכאן כשהוא נפתח משורה ברשימה ו"ריכוז אורנים" דולק בו.';
    draw();

    async function chosen() {
      const out = [];
      let i = 0;
      for (const e of entries.filter(e => sel.has(key(e)))) {
        status.textContent = `טוען סקרים… ${++i} מתוך ${sel.size}`;
        const s = await Sync.loadSurvey(e);
        if (s && (linked.has(s.id) || !s.pinesHold)) out.push(s);
      }
      return latest.checked ? Reports.latestPerPlace(out) : out;
    }
    const titleOf = list => {
      const pr = [...new Set(list.map(s => s.project || ''))].filter(Boolean);
      return list.length === 1 ? (list[0].site || 'סקר עצים') : wl.name || (pr.length === 1 ? pr[0] : `${list.length} סקרים`);
    };
    const run = (btn, fn) => async () => {
      btnP.disabled = btnM.disabled = true;
      try { status.textContent = await fn(); } catch (err) { console.error(err); status.textContent = 'נכשל: ' + err.message; }
      finally { upd(); }
    };
    btnP.onclick = run(btnP, async () => {
      const list = await chosen();
      const rows = Reports.pineRows(list);
      const name = safeName(`ריכוז אורנים - ${titleOf(list)} - ${fmtDate(today()).replace(/\//g, '.')}`) + '.xlsx';
      const blob = await Reports.pinesXlsx(list);
      await deliver(blob, name);
      const tot = rows[rows.length - 1];
      let m = `✓ האקסל הורד: ${list.length} מוסדות, ${tot[tot.length - 3]} אורנים.`;
      const saved = await saveSummaryToCloud(list, name, blob, list.length > 1 ? wl.project : '');
      if (saved) m += ` נשמר גם בגוגל דרייב: ${saved}.`;
      return m;
    });
    btnM.onclick = run(btnM, async () => {
      const list = await chosen();
      status.textContent = 'מכין מפה (טוען תמונות קטנות)…';
      return shareMap(list, titleOf(list));
    });
  }

  // סקר חדש: קודם בוחרים סוג (יציבות / לבנייה)
  function chooseType() {
    return new Promise(resolve => {
      const close = v => { ov.remove(); resolve(v); };
      const opt = (type, title, sub) => h('button', { class: 'btn big type-opt', onclick: () => close(type) },
        h('div', { style: 'font-size:20px;font-weight:700' }, title), h('div', { class: 'muted small' }, sub));
      const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) close(null); } },
        h('div', { class: 'card stack', style: 'max-width:440px;width:92%' },
          h('h2', { style: 'margin:0;font-size:22px' }, 'איזה סקר?'),
          opt('safety', '🌳 ' + Construction.TYPES.safety, 'דחיפות טיפול, אורנים, דוח בטיחות ומכתב אישור'),
          opt('construction', '🏗 ' + Construction.TYPES.construction, 'לפי התבנית "סקר עצים להיתר בניה": גובה, גזעים, ניקוד, סך ערך, אזור שורשים ושווי'),
          opt('taba', '📐 סקר עצים לתב"ע', 'אותו סקר כמו לבנייה, ובכותרת מספר תכנית במקום גוש וחלקה'),
          h('button', { class: 'btn', onclick: () => close(null) }, 'ביטול')));
      document.body.append(ov);
    });
  }

  async function newSurvey(preset) {
    preset = preset && preset.siteName != null ? preset : null; // לחיצה רגילה מעבירה אירוע, לא סקר מתוכנן
    let type = await chooseType();
    if (!type) return;
    const taba = type === 'taba'; if (taba) type = 'construction';
    // ori (1.98.0): פרויקט לא מתמלא לבד מהסקר האחרון. בוחרים מהרשימה (חץ בשדה), אלא אם המסך הראשי מסונן לפרויקט
    const project = preset && preset.project ? preset.project : (projectFilter != null ? projectFilter : '');
    const s = { id: uid(), type, project, site: '', siteName: '', street: '', city: '', code: '', manager: '', date: today(), trees: [], created: Date.now() };
    if (preset) {
      for (const k of ['siteName', 'street', 'city', 'manager']) if (preset[k]) s[k] = preset[k];
      if (preset.date) s.date = preset.date;
      s.plannedId = preset.id;
      if (preset.jobId) s.jobId = preset.jobId; // העבודה שכבר פתוחה בתוכנת מעקב ביקורות
      const used = await DB.getKV('plannedUsed', []);
      if (!used.includes(preset.id)) await DB.setKV('plannedUsed', [...used, preset.id].slice(-200));
    }
    if (taba) s.purpose = 'taba';
    s.site = composeSite(s);
    await DB.putSurvey(s);
    go('#/s/' + s.id + '/details');
  }

  // ---------- סקרים מתוכננים (מהמזכירה) ----------
  // המזכירה כותבת ל-OneDrive קובץ "סקרים מתוכננים.json" בתיקיית הגיבוי. כאן מציגים את מה שעוד לא נפתח,
  // ולחיצה פותחת סקר חדש עם הפרטים. בלי קליטה מוצגת הרשימה האחרונה שנטענה.
  const PLANNED_FILE = 'סקרים מתוכננים.json';
  async function plannedList(odOn) {
    let list = await DB.getKV('plannedCache', []);
    if (odOn && navigator.onLine !== false) {
      try {
        const root = await OD.folder(null, (await DB.getKV('odBackupRoot', 'גיבוי אפליקציית סקרי עצים')) || 'גיבוי אפליקציית סקרי עצים');
        const j = await OD.readJson(root, PLANNED_FILE);
        if (j && Array.isArray(j.planned)) { list = j.planned; await DB.setKV('plannedCache', list); }
      } catch (_) {}
    }
    const used = await DB.getKV('plannedUsed', []);
    return (list || []).filter(p => p && p.id && !used.includes(p.id) && !p.done);
  }
