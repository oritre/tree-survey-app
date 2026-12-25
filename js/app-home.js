// מסך הבית, בקרת גיבוי, כיבוי, דיוק נ"צ במפה
'use strict';
  // ---------- מסך הבית ----------
  let projectFilter = null;
  async function renderHome() {
    const app = $('#app');
    // במסך הבית: רק סקרים שעבדו עליהם היום, וכל סקר שעוד לא גובה במלואו לענן (כדי שלא ייעלם לפני שעלה).
    // סקרים קודמים נמצאים ב"חיפוש סקרים בענן"
    const all = (await DB.allSurveys()).sort((a, b) => (b.updated || 0) - (a.updated || 0));
    const odOn = await OD.connected();
    // סקר שעוד לא לחצו בו "סיום סקר" נשאר במסך הבית גם בימים הבאים (ממשיכים אותו מכאן), והתמונות שלו נשארות בטאבלט
    // סקרים שיובאו מאקסל ישן לא מוצגים כאן (הם בחיפוש בענן), אלא אם עבדו עליהם היום
    // סקר שהוסר מהדף הראשי (offHome) לא מוצג כאן, אבל לא נמחק: הוא ב"חיפוש סקרים בענן" תחת "הוסרו מהדף הראשי"
    const surveys = all.filter(s => !s.offHome && (dayOf(s.updated || s.created) === today() || (!s.imported && (!inCloud(s, odOn) || !s.finished))));
    const offN = all.filter(s => s.offHome).length;
    const hiddenN = all.length - surveys.length - offN;
    cleanupOld(all.filter(s => !surveys.includes(s)));
    const projects = [...new Set(surveys.map(s => s.project || ''))].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b, 'he'));
    if (projectFilter != null && !projects.includes(projectFilter)) projectFilter = null;
    const card = s => {
      const n = s.trees.filter(Core.hasContent).length;
      const ph = s.trees.reduce((a, t) => a + (t.photos || []).length, 0);
      const status = s.finished ? h('span', { class: 'status-chip done' }, icon('check'), 'הסתיים, בענן')
        : s.finishPending ? h('span', { class: 'status-chip wait' }, 'ממתין להעלאה')
        : dayOf(s.updated || s.created) !== today() ? h('span', { class: 'status-chip open' }, 'בתהליך') : null;
      return h('div', { class: 'card survey-item', role: 'button', tabindex: 0, onclick: () => go('#/s/' + s.id),
        onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go('#/s/' + s.id); } } },
        h('div', { style: 'flex:1;min-width:0' },
          h('div', { class: 't' }, s.site || 'סקר ללא שם', Construction.isConstruction(s) ? h('span', { class: 'badge type-badge' }, 'לבנייה') : null),
          h('div', { class: 'muted small' }, [s.code ? 'סמל ' + s.code : null, fmtDate(s.date)].filter(Boolean).join(' · ')),
          h('div', { class: 'meta' },
            h('span', {}, icon('tree'), `${n} עצים`),
            h('span', {}, icon('camera'), `${ph} תמונות`),
            status)),
        h('button', { class: 'icon-btn hide-btn', title: 'הסר מהדף הראשי', 'aria-label': 'הסר מהדף הראשי (בלי למחוק)',
          onclick: e => { e.stopPropagation(); setOffHome(s, true); }, onkeydown: e => e.stopPropagation() }, icon('hide')),
        h('span', { class: 'arrow', 'aria-hidden': 'true' }, '‹'));
    };
    const shown = projectFilter == null ? projects : [projectFilter];
    // (1.155.1, ori) בתוך כל פרויקט: חלוקה לפי שכונה (התיקייה בדרייב), כשיש בפרויקט סקרים עם שכונה
    // (1.163) ירושלים כללי: מפקח עבודה / שכונה, כמו התיקיות בדרייב
    const hoodOfS = s => Construction.isConstruction(s) ? '' : [s.kabatProj != null && String(s.kabatProj).trim() === String(s.project || '').trim() ? String(s.kabat || '').trim() || 'ללא שיוך' : '', String(s.hood || '').trim()].filter(Boolean).join(' / ');
    const projBody = ss => {
      const hoods = [...new Set(ss.map(hoodOfS))];
      if (hoods.length === 1 && !hoods[0]) return h('div', { class: 'grid-list' }, ss.map(card));
      hoods.sort((a, b) => (a === '') - (b === '') || a.localeCompare(b, 'he'));
      return h('div', { class: 'stack' }, hoods.map(hd => h('div', { class: 'hood-group' },
        h('h3', { class: 'hood-head' }, '📁 ' + (hd || 'ללא שיוך לשכונה') + ` (${ss.filter(s => hoodOfS(s) === hd).length})`),
        h('div', { class: 'grid-list' }, ss.filter(s => hoodOfS(s) === hd).map(card)))));
    };
    const list = surveys.length ? shown.map(pr => h('section', {},
      h('h2', { class: 'proj-head' }, (pr || 'ללא פרויקט') + ` (${surveys.filter(s => (s.project || '') === pr).length})`),
      projBody(surveys.filter(s => (s.project || '') === pr))))
      : h('div', { class: 'empty' }, icon('sprout'), all.length ? 'אין סקרים מהיום. סקרים קודמים נמצאים ב"חיפוש סקרים בענן".' : 'עוד אין סקרים. לחץ על "סקר חדש" כדי להתחיל.');
    const chips = projects.length > 1 ? h('div', { class: 'project-chips', role: 'group', 'aria-label': 'סינון לפי פרויקט' },
      h('button', { class: 'chip' + (projectFilter == null ? ' on' : ''), onclick: () => { projectFilter = null; renderHome(); } }, 'כל הפרויקטים'),
      projects.map(pr => h('button', { class: 'chip' + (projectFilter === pr ? ' on' : ''), onclick: () => { projectFilter = pr; renderHome(); } }, pr || 'ללא פרויקט'))) : null;

    app.replaceChildren(
      bar('סקרי עצים', null, h('button', { class: 'icon-btn', title: 'הגדרות', 'aria-label': 'הגדרות', onclick: () => go('#/settings') }, icon('gear'))),
      h('main', { class: 'stack' },
        h('div', { class: 'home-actions' },
          h('button', { class: 'tile primary', onclick: newSurvey }, icon('plus'), 'סקר חדש'),
          h('button', { class: 'tile', onclick: () => go('#/cloud') }, icon('search'), 'חיפוש סקרים בענן'),
          h('button', { class: 'tile', onclick: () => go('#/quotes') }, icon('money'), 'הצעות מחיר'),
          h('button', { class: 'tile', onclick: () => go('#/lists') }, icon('list'), 'עבודה לפי רשימה')),
        await odLostBanner(),
        h('div', { id: 'plannedBox' }),
        chips, list,
        hiddenN ? h('div', { class: 'muted small', style: 'text-align:center' }, `עוד ${hiddenN} סקרים מימים קודמים שמורים בענן. `,
          h('a', { href: '#/cloud' }, 'לחיפוש סקרים בענן')) : null,
        offN ? h('div', { class: 'muted small', style: 'text-align:center' }, `${offN} סקרים הוסרו מהדף הראשי (לא נמחקו). `,
          h('a', { href: '#/cloud' }, 'להצגה ולהחזרה')) : null,
        h('p', { class: 'muted small', style: 'text-align:center', id: 'homeFoot' }, 'סקר פתוח נשמר בטאבלט (כדי לעבוד גם בלי קליטה) ומגובה לטלגרם ולגוגל דרייב. אחרי "סיום סקר" התמונות מפונות מהטאבלט ונשארות בענן. גרסה ' + APP_VERSION)));
    plannedList(odOn).then(pl => {
      const box = $('#plannedBox');
      if (!box || !pl.length) return;
      box.replaceChildren(h('section', {},
        h('h2', { class: 'proj-head' }, `מתוכננים (${pl.length})`),
        h('div', { class: 'grid-list' }, pl.map(p => h('button', { class: 'card survey-card', style: 'text-align:right', onclick: () => newSurvey(p) },
          h('div', { style: 'font-weight:600' }, [p.siteName, p.street, p.city].filter(Boolean).join(', ') || 'סקר מתוכנן'),
          h('div', { class: 'muted small' }, [p.date ? fmtDate(p.date) : null, p.contact, p.phone, p.note].filter(Boolean).join(' · ')))))));
    }).catch(() => {});
    if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(e => {
      const el = $('#homeFoot'); if (el && e.usage != null) el.append(` · בשימוש בטאבלט: ${(e.usage / 1048576).toFixed(0)} MB`);
    }).catch(() => {});
  }

  // (1.244.1, ori) החיבור לגוגל דרייב נותק: התראה בראש דף הבית, עם הסיבה וכפתור להתחבר מחדש
  // (בלי חיבור לא עולים גיבויים ולא מגיעים סקרים ממכשיר אחר, וקל לא לשים לב לזה)
  async function odLostBanner() {
    const a = await DB.getKV('odAuth', null);
    if (!Sync.state.odNeedsLogin && !(a && !a.refresh)) return null;
    const lost = await DB.getKV('odAuthLost', null);
    return h('div', { id: 'odLost', class: 'card stack', role: 'alert', style: 'border:2px solid var(--danger, #c62828)' },
      h('div', { style: 'font-weight:700' }, '⚠ החיבור לגוגל דרייב נותק'),
      h('div', { class: 'small' }, 'עד שמתחברים מחדש: הסקרים לא מגובים לדרייב, וסקרים ממכשיר אחר לא מגיעים לכאן.'
        + (lost ? ` נותק ב-${new Date(lost.at).toLocaleString('he-IL')}. גוגל כתב: ${lost.msg}` : '')),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: async () => {
          if (!navigator.onLine) { toast('צריך קליטה כדי להתחבר'); return; }
          try { await OD.beginLogin(); } catch (e) { toast(e.message + ' (אפשר להתחבר מההגדרות)', 5000); }
        } }, 'התחבר מחדש לגוגל דרייב')));
  }
  let odLostShown = null;
  Sync.onChange(() => { // הסבב גילה עכשיו שהחיבור נותק (או חזר): מרעננים את דף הבית
    const need = !!Sync.state.odNeedsLogin;
    if (need !== odLostShown && /^#\/?$/.test(location.hash || '#/') && !cur && $('main')) { odLostShown = need; if (need !== !!$('#odLost')) renderHome(); }
  });

  // הסרה מהדף הראשי בלי מחיקה (או החזרה). עובר גם למכשיר השני בסנכרון; זה לא מחיקה, והסקר נשאר בטאבלט ובענן כמו שהוא
  async function setOffHome(s, off) {
    if (off) s.offHome = Date.now(); else delete s.offHome;
    await DB.putSurvey(s, false); // לא נחשב לעבודה על הסקר היום
    Sync.kick();
    if (off) toast('הסקר הוסר מהדף הראשי ולא נמחק. אפשר להחזיר אותו מ"חיפוש סקרים בענן"', 4000, 'בטל', () => setOffHome(s, false));
    if (/^#\/?$/.test(location.hash || '#/')) renderHome();
  }

  const dayOf = t => { const d = new Date(t || 0); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  // הסקר כולו בענן: נתונים ותמונות בגוגל דרייב (ובטלגרם אם מחובר), בלי "סיום סקר" שממתין
  function inCloud(s, odOn) {
    if (!odOn) return false;
    if (s.finishPending || s.odDataHash !== Sync.hashSurvey(s)) return false;
    return Sync.allInCloud(s);
  }
  // סקרים מימים קודמים שכבר בענן: התמונות המלאות מפונות מהטאבלט (הנתונים עצמם קטנים ונשארים)
  let cleaning = false; const freedIds = new Set();
  async function cleanupOld(list) {
    if (cleaning) return; cleaning = true;
    try {
      const kept = await prevIndex(); // (1.282) סקר שהורד מראש כסקר קודם לשורה ברשימה: התמונות נשארות עד ש-prevCleanup מפנה אותו
      for (const s of list) if (!freedIds.has(s.id) && !kept['app:' + s.id]) {
        await Sync.freeLocal(s); freedIds.add(s.id);
        // ה-PDF השמור לצפייה ושליחה נמחק מהטאבלט אחרי שבוע (עותק שלו נמצא בגוגל דרייב)
        if (Date.now() - (s.updated || 0) > 7 * 864e5) await DB.delKV('pdf:' + s.id);
      }
    } catch (_) {} finally { cleaning = false; }
  }

  // חלון בחירה: מחזיר את value של הכפתור שנלחץ.
  // (1.214, ori) ✕, "אחורה" של אנדרואיד או לחיצה מחוץ לחלון = ביטול: מחזיר null (וכל מי ששואל לא עושה כלום)
  function askChoice(title, sub, options) {
    return new Promise(resolve => {
      const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) { ov.remove(); resolve(null); } } },
        h('div', { class: 'card stack', style: 'max-width:440px;width:92%;max-height:90vh;overflow:auto' },
          h('h2', { style: 'margin:0;font-size:21px' }, title),
          sub ? h('div', { class: 'muted small' }, sub) : null,
          ...options.map(o => h('button', { class: 'btn big block' + (o.primary ? ' primary' : ''), style: 'text-align:right', onclick: () => { ov.remove(); resolve(o.value); } },
            o.label, o.hint ? h('div', { class: 'small', style: 'font-weight:400;opacity:.8' }, o.hint) : null))));
      document.body.append(ov);
    });
  }

  // סקר שהפתיחה שלו בוטלה: אחורה למסך הקודם; אם אין לאן (נפתח ישר מקישור), לדף הבית
  async function leaveCancelled(id) {
    if (window.BackGuard) await BackGuard.settled();
    history.back();
    setTimeout(() => { if (location.hash.startsWith('#/s/' + id)) location.replace('#/'); }, 500);
  }

  // פתיחת סקר קיים מיום אחר: שואלים אם לעדכן את התאריך. עדכון תאריך = סקר חדש, והסקר הקודם נשאר כמו שהוא
  async function onOpenSurvey(s) {
    const t = today();
    if (s.date && s.date !== t && s.dateAskedDay !== t) {
      const choice = await askChoice('לעדכן את תאריך הסקר להיום?', `הסקר מתאריך ${fmtDate(s.date)}. הסקר הקודם לא יידרס בשום מקרה.`, [
        { value: 'keep', label: `לא, להמשיך את הסקר מ-${fmtDate(s.date)}`, hint: 'הגרסה הקודמת נשמרת בענן לפני העריכה' },
        { value: 'new', primary: true, label: `כן, סקר חדש בתאריך ${fmtDate(t)}`, hint: 'העצים, ההערות והתמונות מועתקים (סקר חוזר)' },
      ]);
      if (choice == null) return null; // בוטל: לא פותחים את הסקר
      if (choice !== 'keep') {
        const n = await copySurvey(s, true);
        toast(`נפתח סקר חדש בתאריך ${fmtDate(t)}. הסקר מ-${fmtDate(s.date)} נשאר כמו שהוא.`, 4000);
        return n;
      }
      s.dateAskedDay = t;
    }
    // פתיחה ביום אחר מהיום שבו הסקר נוצר: לפני העריכה של היום, הגרסה שבענן (נתונים, אקסל, PDF) נשמרת ב"גרסאות קודמות".
    // פעם אחת בכל יום, בלי קשר לזמן העדכון האחרון (שמשתנה גם מהגיבוי עצמו)
    if (s.odDataId && dayOf(s.created) !== t && s.snapDay !== t && !s.snapshotFrom) { s.snapshotFrom = t; s.snapDay = t; }
    // סקר שהוסר מהדף הראשי ונפתח שוב: חוזר לדף הראשי
    if (s.offHome) { delete s.offHome; toast('הסקר חזר לדף הראשי', 2500); }
    await DB.putSurvey(s, false);
    return s;
  }

  // סקר חדש להיום על בסיס סקר קיים. withPhotos: התמונות מועתקות (בטאבלט, או קישור לקובץ שכבר בגוגל דרייב)
  // save=false: הסקר לא נשמר כאן, והקורא שומר אותו כשהוא שלם. אחרת הגיבוי לענן יכול להתחיל לעבוד על הסקר החלקי
  // (בלי התמונות מהאקסל) ולשמור אותו מעל הגרסה המלאה, וכך התמונות נעלמות מהסקר
  async function copySurvey(old, withPhotos, save = true) {
    // גם המיקום על המדידה (סקר לבנייה): בלי זה הסקר החדש נפתח בלי המדידה ובלי סימוני העצים
    const keep = ['num', 'okNum', 'species', 'notes', 'urgency', 'pines', 'pineList', 'split', 'lat', 'lon', 'acc', 'gpsTime', 'gpsSrc', ...Construction.FIELDS,
      'px', 'py', 'pref', 'pname', 'polyId'];
    const s = { id: uid(), type: Construction.typeOf(old), project: old.project || '', siteName: old.siteName != null ? old.siteName : (old.site || ''), street: old.street || '', city: old.city || '',
      code: old.code || '', manager: old.manager || '', gush: old.gush || '', helka: old.helka || '', purpose: old.purpose || undefined, planNo: old.planNo || undefined, cset: old.cset ? Object.assign({}, old.cset) : undefined, warnGps: !!old.warnGps, pinesMode: old.pinesMode || undefined, pinesHold: old.pinesHold || undefined, date: today(), created: Date.now(), prev: { id: old.id, date: old.date }, odLayout: 2, trees: [] };
    // (1.254.1) העצים שהועתקו = המספרים שעל הגזעים (fromPrev, keepNums ב-app-trees.js). מספר ישן של עץ תקין עובר רק
    // אם הוא עצמו היה על גזע בסקר הקודם: בסקר רגיל המספר עבר לעץ הבא, ועץ תקין שנוסף בסקר חוזר לא קיבל מספר על הגזע
    const oldPainted = !Construction.isConstruction(old) && (old.prev || old.source || old.imported) && markPainted(old);
    s.paintV = 1;
    for (const t of old.trees || []) {
      const nt = Object.assign({ id: uid(), photos: [], created: Date.now(), fromPrev: true }, Object.fromEntries(keep.filter(k => t[k] !== undefined && (k !== 'okNum' || (oldPainted && t.fromPrev))).map(k => [k, k === 'pineList' ? JSON.parse(JSON.stringify(t[k])) : t[k]])));
      // (1.254, ori) מה שהגיע מהסקר הקודם מוצג באפור בכרטיס העץ: לחיצה מרוקנת לכתיבה, בלי לגעת נשאר (ghostCopy ב-app-editor.js)
      ghostCopy(nt, ['species', 'notes', ...Construction.MEASURES.map(m => m[0])]);
      for (const p of nt.pineList || []) ghostCopy(p);
      if (withPhotos) for (const p of t.photos || []) {
        // תמונה מהסקר הקודם: מסומנת בתאריך שלו, לא נשלחת שוב לטלגרם, ונכנסת לדוח עד שמצלמים תמונה חדשה לאותו עץ
        const np = Object.assign({}, p, { id: uid(), fromOld: p.fromOld || old.date || '' });
        delete np.odName; delete np.tgMsgId; delete np.tgVer;
        const d = await DB.getPhoto(p.id);
        if (d && d.blob) { delete np.odId; delete np.odVer; delete np.odShared; await DB.putPhoto(Object.assign({}, d, { id: np.id })); } // יעלה לתיקיית הסקר החדש
        else if (p.odId) { np.odShared = true; await DB.putPhoto({ id: np.id, thumb: d && d.thumb, w: p.w, h: p.h, cloud: true }); } // נשאר בקובץ של הסקר הקודם בענן, נטען כשצריך
        else continue;
        nt.photos.push(np);
      }
      s.trees.push(nt);
    }
    // המדידה: עותק עם מזהה חדש (מחיקת המדידה באחד הסקרים לא תמחק אותה מהשני). הקבצים בגוגל דרייב משותפים,
    // והקבצים שבמכשיר מועתקים, כך שהמדידה נפתחת מיד גם בלי קליטה
    if (old.plan) {
      s.plan = Object.assign({}, old.plan, { id: uid() });
      for (const k of ['plan:', 'plandwg:', 'planimg:']) {
        const d = await DB.getPhoto(k + old.plan.id).catch(() => null);
        if (d) await DB.putPhoto(Object.assign({}, d, { id: k + s.plan.id }));
      }
      s.planAlt = [];
      for (const op of old.planAlt || []) {
        const np = Object.assign({}, op, { id: uid() });
        for (const k of ['plan:', 'plandwg:', 'planimg:']) {
          const d = await DB.getPhoto(k + op.id).catch(() => null);
          if (d) await DB.putPhoto(Object.assign({}, d, { id: k + np.id }));
        }
        s.planAlt.push(np);
      }
      // דפים נוספים מאותו קובץ מפנים לקובץ המקורי לפי המזהה (src): המזהים החדשים
      const ids = new Map([[old.plan.id, s.plan.id], ...(old.planAlt || []).map((op, k) => [op.id, s.planAlt[k].id])]);
      for (const np of [s.plan, ...s.planAlt]) if (np.src) np.src = ids.get(np.src) || np.src;
      if (!s.planAlt.length) delete s.planAlt;
      s.planPolys = JSON.parse(JSON.stringify(old.planPolys || []));
      if (old.planBound) s.planBound = JSON.parse(JSON.stringify(old.planBound));
    }
    s.site = composeSite(s);
    if (save) await DB.putSurvey(s);
    return s;
  }

  // תמונות שהוצאו מקובץ אקסל ישן (Importer.parse עם photos) -> לעצים של הסקר החדש, לפי מספר העץ (או המין בעץ בלי מספר)
  async function addOldPhotos(s, parsedTrees, oldDate) {
    let n = 0;
    // כמה עצים עם אותו מספר או אותו מין (בלי מספר): העץ ה-k מהקובץ הוא העץ ה-k בסקר
    const keyOf = x => x.num ? '#' + x.num : '~' + (x.species || '');
    const seen = new Map();
    for (const pt of parsedTrees) {
      const k = keyOf(pt), j = seen.get(k) || 0;
      seen.set(k, j + 1);
      if (!pt.images || !pt.images.length) continue;
      const t = s.trees.filter(x => keyOf(x) === k)[j];
      if (!t) continue;
      for (const im of pt.images) {
        // (1.222) תמונה שכבר הוקטנה בהורדה מראש (archiveKit): רק מזהה חדש
        const p = im.ready ? Object.assign({ id: uid() }, im.ready) : await processImage(im.blob);
        await DB.putPhoto({ id: p.id, blob: p.blob, thumb: p.thumb, w: p.w, h: p.h });
        const sub = im.sub != null && Core.splitActive(t) ? im.sub : null;
        const np = { id: p.id, w: p.w, h: p.h, sub, inReport: false, note: '', taken: Date.now(), fromOld: oldDate || '' };
        np.inReport = !t.photos.some(x => Core.groupKey(t, x) === Core.groupKey(t, np));
        t.photos.push(np); n++;
      }
    }
    await DB.putSurvey(s);
    return n;
  }

  // ---------- בקרת גיבוי ----------
  async function renderHealth() {
    const app = $('#app');
    const tgOn = !!((await DB.getKV('tgToken', '')) && (await DB.getKV('tgChat', '')));
    const odOn = await OD.connected();
    const surveys = (await DB.allSurveys()).sort((a, b) => (b.updated || 0) - (a.updated || 0));
    const L = (await DB.getKV('syncLog', [])).slice().reverse();
    const st = Sync.state;
    const ago = t => { if (!t) return 'אף פעם'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'עכשיו' : m < 60 ? `לפני ${m} דק'` : new Date(t).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
    const checks = [
      [odOn, odOn ? 'גוגל דרייב מחובר' : 'גוגל דרייב לא מחובר: הסקרים לא מגובים לענן'],
      [!st.odNeedsLogin, st.odNeedsLogin ? 'גוגל דרייב: צריך להתחבר מחדש (בהגדרות)' : 'ההתחברות לגוגל דרייב תקפה'],
      [tgOn, tgOn ? 'טלגרם מחובר' : 'טלגרם לא מחובר: התמונות לא מגובות לטלגרם'],
      [!st.offline, st.offline ? 'אין קליטה כרגע: הכל נשמר בטאבלט ויעלה כשתחזור' : 'יש קליטה'],
      [!st.error, st.error ? 'שגיאה אחרונה: ' + st.error : 'אין שגיאות בגיבוי האחרון'],
      [!!st.lastOk && Date.now() - st.lastOk < 30 * 60000 || !(st.tgPending + st.odPending), `גיבוי מלא אחרון: ${ago(st.lastOk)}`],
    ];
    let persisted = null;
    try { persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch (_) {}
    if (persisted === false) checks.push([false, 'הדפדפן לא אישר אחסון קבוע: מומלץ להתקין את האפליקציה למסך הבית']);
    app.replaceChildren(bar('בקרת גיבוי', '#/'),
      h('main', { class: 'stack', style: 'max-width:820px;margin:0 auto' },
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'מצב כללי'),
          h('ul', { class: 'checks' }, checks.map(([ok, txt]) => h('li', { class: ok ? 'ok' : 'bad' }, (ok ? '✓ ' : '⚠ ') + txt))),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', onclick: () => { Sync.now(); toast('מגבה עכשיו…'); setTimeout(renderHealth, 4000); } }, 'גבה עכשיו'),
            h('button', { class: 'btn', onclick: () => go('#/settings') }, 'הגדרות'))),
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'סקרים בטאבלט'),
          surveys.length ? h('table', { class: 'htable' },
            h('tr', {}, h('th', {}, 'סקר'), h('th', {}, 'נתונים בענן'), h('th', {}, 'תמונות בגוגל דרייב'), h('th', {}, 'תמונות בטלגרם'), h('th', {}, 'אקסל / PDF')),
            surveys.map(s => {
              const p = Sync.pendingOf(s, tgOn, odOn);
              const mark = (ok, txt) => h('td', { class: ok ? 'ok' : 'bad' }, txt);
              return h('tr', {},
                h('td', {}, h('a', { href: '#/s/' + s.id + '/export' }, s.site || 'סקר ללא שם'), h('div', { class: 'muted small' }, fmtDate(s.date))),
                odOn ? mark(p.data, p.data ? '✓' : 'ממתין') : h('td', {}, '—'),
                odOn ? mark(!p.od, p.od ? `${p.photos - p.od}/${p.photos}` : `✓ ${p.photos}`) : h('td', {}, '—'),
                tgOn ? mark(!p.tg, p.tg ? `${p.photos - p.tg}/${p.photos}` : `✓ ${p.photos}`) : h('td', {}, '—'),
                h('td', {}, s.finished ? '✓ הסתיים' : s.finishPending ? 'ממתין להעלאה' : s.odReportAt ? 'אקסל ' + ago(s.odReportAt) : '—'));
            })) : h('div', { class: 'muted' }, 'אין סקרים בטאבלט.')),
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'יומן גיבוי'),
          L.length ? h('ul', { class: 'log' }, L.slice(0, 100).map(e => h('li', { class: e.level },
            h('span', { class: 'muted small' }, new Date(e.t).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' '),
            (e.level === 'error' ? '⚠ ' : e.level === 'ok' ? '✓ ' : '') + e.msg + (e.n > 1 ? ` (×${e.n})` : '') + (e.survey ? ' · ' + e.survey : ''))))
            : h('div', { class: 'muted' }, 'אין אירועים.'))));
  }

  // ---------- כיבוי ----------
  // שומר הכל בטאבלט, מנסה להעלות את מה שממתין (עד דקה וחצי), ואז סוגר
  // כיבוי: שומר, מחכה לגיבוי (עד דקה וחצי), ואז עוצר את הגיבוי ומנסה לסגור את החלון.
  // אנדרואיד לא תמיד מרשה לאתר לסגור את עצמו, ולכן במקרה כזה מוצג מסך "כבוי" מלא, שאפשר פשוט להשאיר.
  async function shutdown() {
    await saveNow();
    const msg = h('div', {}, 'שומר ומגבה…');
    const closeBtn = h('button', { class: 'btn primary block', onclick: () => finish(true) }, 'סגור עכשיו');
    const ov = h('div', { class: 'modal', style: 'z-index:100', 'data-noback': true }, h('div', { class: 'card stack', style: 'max-width:420px;width:92%' },
      h('h2', { style: 'margin:0;font-size:21px' }, 'כיבוי'), msg, closeBtn));
    document.body.append(ov);
    let done = false;
    const finish = () => {
      if (done) return; done = true; off();
      const st = Sync.state, n = st.tgPending + st.odPending;
      Sync.log(n ? 'info' : 'ok', n ? `כיבוי: ${n} פריטים ממתינים לגיבוי, יעלו בפתיחה הבאה` : 'כיבוי: הכל גובה');
      Sync.stop();
      const text = n
        ? `הכל שמור בטאבלט. ${n} פריטים עוד לא עלו לענן${st.offline ? ' (אין קליטה)' : ''}, והם יעלו לבד בפעם הבאה שהאפליקציה תיפתח עם קליטה.`
        : 'הכל שמור בטאבלט ובענן.';
      // מסך כבוי מלא: מחליף את כל האפליקציה, כך שגם אם החלון לא נסגר אי אפשר לגעת בסקר בטעות
      $('#app').replaceChildren();
      ov.replaceWith(h('div', { class: 'off-screen' },
        h('div', { class: 'off-icon', 'aria-hidden': 'true' }),
        h('h2', {}, 'האפליקציה כבויה'),
        h('p', {}, '✓ ' + text),
        h('p', { class: 'muted small' }, 'אפשר לסגור את החלון (החלקה למעלה ממסך האפליקציות האחרונות) או פשוט להשאיר אותו כך.'),
        h('button', { class: 'btn', onclick: () => location.reload() }, 'הפעל מחדש')));
      document.querySelector('.off-screen .off-icon').innerHTML = powerBtn().innerHTML;
      window.close();
    };
    const check = st => {
      if (done) return;
      const n = st.tgPending + st.odPending;
      if (st.offline || st.odNeedsLogin) return finish();
      msg.textContent = st.busy ? `מגבה… ${n ? n + ' ממתינים' : ''}` : 'בודק…';
      if (!st.busy && !n && started) finish();
    };
    let started = false;
    const off = Sync.onChange(check);
    Sync.now(); setTimeout(() => { started = true; check(Sync.state); }, 1500);
    setTimeout(finish, 90000);
  }


  // ---------- דיוק נ"צ במפה ----------
  let leafletP = null;
  // proj4: המרה לרשת ישראל החדשה (לתצלום של עיריית ירושלים)
  let proj4P = null;
  function loadProj4() {
    if (window.proj4) return Promise.resolve();
    return proj4P || (proj4P = new Promise((res, rej) => {
      const sc = h('script', { src: 'vendor/proj4.min.js' });
      sc.onload = res; sc.onerror = () => { proj4P = null; rej(new Error('proj4')); };
      document.head.append(sc);
    }));
  }
  function loadLeaflet() {
    if (window.L) return loadProj4().catch(() => {});
    return leafletP || (leafletP = new Promise((res, rej) => {
      document.head.append(h('link', { rel: 'stylesheet', href: 'vendor/leaflet/leaflet.css' }));
      const sc = h('script', { src: 'vendor/leaflet/leaflet.js' });
      sc.onload = () => loadProj4().catch(() => {}).then(res); sc.onerror = () => { leafletP = null; rej(new Error('טעינת המפה נכשלה')); };
      document.head.append(sc);
    }));
  }
  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  // תצלומי אוויר של עיריות (חדים מאוד, רק בתחום העיר). מחוץ לתחום רואים את Esri מתחת
  const CITY_ORTHO = [
    ['https://gisn.tel-aviv.gov.il/arcgis/rest/services/WM/IView2Ortho2026WM/MapServer/tile/{z}/{y}/{x}', [[32.0265, 34.6711], [32.1484, 34.9179]], '© עיריית תל אביב-יפו'],
    ['https://tiles.arcgis.com/tiles/BtqYDIRT3FCK6rgL/arcgis/rest/services/city_ortho/MapServer/tile/{z}/{y}/{x}', [[29.4864, 34.8992], [29.6014, 34.9801]], '© עיריית אילת'],
    ['https://tiles.arcgis.com/tiles/7gJtYYpezyRvI0Jk/arcgis/rest/services/OldJerusalem20062024WML21/MapServer/tile/{z}/{y}/{x}', [[31.7665, 35.2148], [31.7952, 35.2535]], '© רשות העתיקות'],
  ];
  // עיריית ירושלים: תצלום אוויר 05/2026, עד 3 ס"מ לפיקסל, ברשת ישראל החדשה (ITM). כל אריח של המפה מצויר מאריחי ITM
  const JLM = { url: 'https://gisviewer.jerusalem.muni.il/arcgis/rest/services/Ortho052026/MapServer/tile/', ox: 205000, oy: 645000,
    res: [67.73346880027094, 33.86673440013547, 16.933367200067735, 8.466683600033868, 4.233341800016934, 2.116670900008467, 1.0583354500042335, 0.5291677250021167, 0.26458386250105836, 0.13229193125052918, 0.06614596562526459, 0.033072982812632296],
    bounds: [[31.5877, 35.0253], [32.0723, 35.5393]] };
  const ITM = '+proj=tmerc +lat_0=31.7343936111111 +lon_0=35.2045169444444 +k=1.0000067 +x_0=219529.584 +y_0=626907.39 +ellps=GRS80 +towgs84=-24.0024,-17.1032,-17.8444,-0.33077,-1.85269,1.66969,5.4248 +units=m +no_defs';
  function itmLayer(L) {
    return L.GridLayer.extend({
      createTile(c, done) {
        const cv = document.createElement('canvas'); cv.width = cv.height = 256;
        const map = this._map, P = ll => window.proj4('WGS84', ITM, [ll.lng, ll.lat]);
        const px = c.scaleBy(L.point(256, 256));
        const tl = P(map.unproject(px, c.z)), tr = P(map.unproject(px.add([256, 0]), c.z)), bl = P(map.unproject(px.add([0, 256]), c.z)), br = P(map.unproject(px.add([256, 256]), c.z));
        // ITM -> פיקסלים באריח (מטריצה הפוכה של שני צלעות האריח)
        const ux = tr[0] - tl[0], uy = tr[1] - tl[1], vx = bl[0] - tl[0], vy = bl[1] - tl[1], det = ux * vy - vx * uy;
        const m11 = 256 * vy / det, m12 = -256 * vx / det, m21 = -256 * uy / det, m22 = 256 * ux / det;
        const need = Math.hypot(ux, uy) / 256; // מטר לפיקסל במפה
        let lv = JLM.res.findIndex(r => r <= need * 1.15); if (lv < 0) lv = JLM.res.length - 1;
        const r = JLM.res[lv], S = r * 256;
        const xs = [tl[0], tr[0], bl[0], br[0]], ys = [tl[1], tr[1], bl[1], br[1]];
        const c0 = Math.floor((Math.min(...xs) - JLM.ox) / S), c1 = Math.floor((Math.max(...xs) - JLM.ox) / S);
        const r0 = Math.floor((JLM.oy - Math.max(...ys)) / S), r1 = Math.floor((JLM.oy - Math.min(...ys)) / S);
        const ctx = cv.getContext('2d'); let left = 0;
        const finish = () => { if (--left <= 0) done(null, cv); };
        for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
          if (row < 0 || col < 0) continue;
          left++;
          const img = new Image();
          img.onload = () => {
            const dx = JLM.ox + col * S - tl[0], dy = JLM.oy - row * S - tl[1];
            ctx.setTransform(m11 * r, m21 * r, -m12 * r, -m22 * r, m11 * dx + m12 * dy, m21 * dx + m22 * dy);
            ctx.drawImage(img, 0, 0, 256.6, 256.6); // חפיפה קטנה, בלי קווים דקים בין האריחים
            finish();
          };
          img.onerror = finish;
          img.src = JLM.url + lv + '/' + row + '/' + col;
        }
        if (!left) setTimeout(() => done(null, cv), 0);
        return cv;
      },
    });
  }
  const EMPTY_TILE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  // תצלומי אוויר: גוגל (הכי חד בישראל) ו-Bing (ב-zoom עמוק ממשיך להגדיל את התמונה האחרונה במקום להיעלם)
  const LAYERS = {
    'גוגל – לוויין': ['https://mt{s}.google.com/vt/lyrs=y&hl=iw&x={x}&y={y}&z={z}', { subdomains: '0123', maxZoom: 22, maxNativeZoom: 21, attribution: '© Google' }],
    'Bing – תצלום אוויר': ['bing', { maxZoom: 22, maxNativeZoom: 19, attribution: '© Microsoft' }],
    'Esri – תצלום אוויר': [ESRI, { maxZoom: 22, maxNativeZoom: 19, attribution: '© Esri, Vantor' }],
    'עירייה – תצלום אוויר': ['city', { maxZoom: 22 }],
    'גוגל – מפה': ['https://mt{s}.google.com/vt/lyrs=m&hl=iw&x={x}&y={y}&z={z}', { subdomains: '0123', maxZoom: 22, maxNativeZoom: 21, attribution: '© Google' }],
  };
  // (1.210) כל שכבת רקע: כשאין קליטה או שהאריחים נכשלים, מפת כל הארץ השמורה בטאבלט מופיעה מתחת (js/offmap.js)
  const offWrap = ly => { if (window.OffMap && ly && ly.on) ly.on('add', () => { if (ly._map) OffMap.attach(ly._map, ly); }); return ly; };
  function tileLayer(url, o) {
    const L = window.L;
    if (url === 'city') return L.layerGroup([L.tileLayer(ESRI, { maxZoom: 22, maxNativeZoom: 19, attribution: '© Esri, Vantor' }),
      ...CITY_ORTHO.map(([u, b, a]) => L.tileLayer(u, { bounds: b, maxZoom: 22, maxNativeZoom: 21, minZoom: 12, errorTileUrl: EMPTY_TILE, attribution: a })),
      ...(window.proj4 ? [new (itmLayer(L))({ bounds: JLM.bounds, minZoom: 13, maxZoom: 22, attribution: '© עיריית ירושלים' })] : [])]);
    if (url !== 'bing') return offWrap(L.tileLayer(url, o));
    const quad = (x, y, z) => { let q = ''; for (let i = z; i > 0; i--) { const m = 1 << (i - 1); q += ((x & m) ? 1 : 0) + ((y & m) ? 2 : 0); } return q; };
    const Bing = L.TileLayer.extend({ getTileUrl: c => `https://ecn.t${(c.x + c.y) % 4}.tiles.virtualearth.net/tiles/a${quad(c.x, c.y, c.z)}.jpeg?g=1` });
    return offWrap(new Bing('', o));
  }
  // (1.151) כמו באורנים: סמן אדום שגוררים אל העץ (או נוגעים במפה), עם המיקום והכיוון שלי
  async function refineOnMap(t) {
    const others = cur.trees.filter(x => x !== t && x.lat != null);
    const start = t.lat != null ? [t.lat, t.lon] : others.length ? [others[0].lat, others[0].lon] : null;
    const res = await pickOnMap({ start, title: `נ"צ לעץ ${t.num || ''}`,
      others: others.map(o => ({ lat: o.lat, lon: o.lon, label: 'עץ ' + (o.num || '') })) });
    if (!res) return;
    t.lat = res[0]; t.lon = res[1]; t.acc = null; t.gpsSrc = 'map'; t.gpsTime = Date.now();
    saveSoon(); refreshRow(t); renderGps(t);
    toast('המיקום עודכן מהמפה', 2000);
  }
