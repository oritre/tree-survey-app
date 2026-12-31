// מסך הסקר: מסגרת, לשוניות, פרטי הסקר, סקר חדש
'use strict';
  // ---------- מסך הסקר ----------
  function renderSurvey() {
    const app = $('#app');
    const tabs = [['trees', 'עצים', 'tree'], ['details', 'פרטי הסקר', 'info'], ['export', 'הפקת דוח', 'file']];
    const body = h('main', {});
    const n = cur.trees.filter(Core.hasContent).length;
    app.replaceChildren(
      bar({ title: cur.site || 'סקר חדש', sub: [cur.project, fmtDate(cur.date), n ? `${n} עצים` : null, Construction.isConstruction(cur) ? 'סקר לבנייה' : null].filter(Boolean).join(' · ') }, surveyBack(cur.id)),
      h('nav', { class: 'tabs', 'aria-label': 'חלקי הסקר' }, tabs.map(([k, label, ic]) =>
        h('button', { class: 'tab' + (tab === k ? ' on' : ''), 'aria-current': tab === k ? 'page' : null, onclick: () => go(`#/s/${cur.id}/${k}`) }, icon(ic), label))),
      body);
    if (tab === 'details') renderDetails(body);
    else if (tab === 'export') renderExport(body);
    else if (tab === 'threats') renderThreats(body);
    else renderTrees(body);
  }

  // שם המוסד, רחוב ועיר נשמרים בנפרד, ובכותרת הדוח (F9) מופיעים יחד: "שם, רחוב, עיר"
  const composeSite = s => [Construction.isConstruction(s) ? '' : s.siteName, s.street, s.city].map(Core.oneLine).filter(Boolean).join(', ');
  function migrateSite(s) {
    if (s.siteName == null && s.street == null && s.city == null) { s.siteName = s.site || ''; s.street = ''; s.city = ''; }
  }

  function field(label, input) { return h('div', {}, h('label', { class: 'f' }, label), input); }

  function renderDetails(body) {
    const build = Construction.isConstruction(cur);
    if (build) cur.site = composeSite(cur);
    // ori: "הר/מק/1400/2א" התהפך בזמן ההקלדה (1400/2 מתחבר למספר אחד). בכתובת ובמספר תכנית השדה מציג סימן כיוון (RLM)
    // סביב כל "/", והסמן נשאר במקומו. בסקר נשמר הטקסט בלי הסימנים (שמות קבצים, חיפוש); באקסל ובדוח הם נוספים שוב
    const RTL_SLASH = new Set(['street', 'planNo']);
    const slashView = el => {
      const v = el.value, pos = el.selectionStart == null ? v.length : el.selectionStart;
      const before = Construction.plainSlash(v.slice(0, pos)).length, nv = Construction.rtlSlash(v);
      if (nv === v) return;
      let np = 0, cnt = 0; while (np < nv.length && cnt < before) { if (nv[np] !== '\u200f') cnt++; np++; }
      if (nv[np] === '\u200f' && nv[np - 1] === '/') np++;
      el.value = nv;
      try { if (document.activeElement === el) el.setSelectionRange(np, np); } catch (_) {}
    };
    const inp = (key, attrs, tag) => h(tag || 'input', Object.assign({
      class: 'in', value: RTL_SLASH.has(key) ? Construction.rtlSlash(cur[key] || '') : cur[key] || '',
      oninput: e => {
        if (RTL_SLASH.has(key)) { slashView(e.target); cur[key] = Construction.plainSlash(e.target.value); } else
        cur[key] = e.target.value; saveSoon();
        if (key === 'siteName' || key === 'street' || key === 'city') {
          cur.site = composeSite(cur);
          $('.bar h1').textContent = cur.site || 'סקר חדש';
        }
        if (key === 'project') DB.setKV('lastProject', cur.project.trim());
      },
    }, attrs));
    // הצעות מסקרים קודמים (בלי הסקר הנוכחי, כדי שמה שמקלידים עכשיו לא יופיע כהצעה)
    // (1.155.1, ori) הצעת שכונה לפי עמודת השכונות ברשימה. סקר מרשימה שהשכונה דולקת בה ובלי שכונה: נכנסת לבד
    const hoodHint = async () => {
      const box = document.getElementById('hoodSug');
      if (!box || !window.WorkLists || Construction.isConstruction(cur)) return;
      const sg = await WorkLists.suggestHood(cur).catch(() => null);
      if (sg && sg.auto && !String(cur.hood || '').trim() && !cur.hoodManual) {
        cur.hood = sg.hood; saveSoon(); const el = document.getElementById('hoodIn'); if (el) el.value = sg.hood;
      }
      const now = String(cur.hood || '').trim();
      box.replaceChildren(...(sg && sg.hood !== now ? ['💡 לפי ' + sg.src + ': ', h('b', {}, sg.hood), ' ',
        h('button', { class: 'btn', onclick: () => { cur.hood = sg.hood; delete cur.hoodManual; saveSoon(); const el = document.getElementById('hoodIn'); if (el) el.value = sg.hood; hoodHint(); toast('השכונה עודכנה. הקבצים יעברו לתיקייה ' + sg.hood + ' בהעלאה הבאה', 3000); if (window.Sync) DB.putSurvey(cur).then(() => Sync.relocate(cur)).catch(() => {}); } }, 'שייך לשכונה הזו')]
        : sg && now ? [h('span', { class: 'muted' }, '✓ לפי ' + sg.src)]
        : !now ? [h('span', { class: 'muted' }, 'ללא שיוך: לא נמצאה שכונה ודאית לפי הסמל או הכתובת. הקבצים נשמרים בתיקיית הפרויקט')] : []));
    };
    setTimeout(hoodHint, 0);
    const used = { project: [], city: [], street: [] };
    DB.allSurveys().then(all => { all = all.filter(x => x.id !== cur.id); for (const k in used) used[k] = usedValues(all, k); });
    projectsRecent(cur.id).then(v => { used.projectRecent = v; });
    const sugg = (key, attrs) => key === 'project' ? suggestCombo(inp(key, attrs), () => used.projectRecent || used.project, { arrow: true }) : suggestCombo(inp(key, attrs), () => used[key]);
    // (1.265, ori) רחוב ומספר: Enter = שורה חדשה (למשל שם תכנית ארוך). השדה גדל עם השורות. בכותרת האקסל (B7) וב-PDF של
    // סקר לבנייה השורות נשמרות; בכל השאר (שם הקובץ, כותרת המסך, חיפוש, דוח בטיחות) הן מתחברות לשורה אחת
    const streetArea = () => {
      const ta = inp('street', { rows: 1, class: 'in oneline', 'data-clear': '', placeholder: 'למשל: הנרקיס 5 (Enter = שורה נוספת)' }, 'textarea');
      const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 2 + 'px'; };
      // עד שתי שורות (יותר לא נכנס בכותרת האקסל): Enter שלישי לא עושה כלום, והדבקה עם עוד שורות מתחברת לשורה השנייה
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && ta.value.includes('\n')) e.preventDefault(); }, true);
      ta.addEventListener('input', () => {
        const v = ta.value, i = v.indexOf('\n');
        if (i >= 0 && v.indexOf('\n', i + 1) >= 0) { const p = ta.selectionStart; ta.value = v.slice(0, i + 1) + v.slice(i + 1).replace(/\n/g, ' '); try { ta.setSelectionRange(p, p); } catch (_) {} }
        fit();
      }, true);
      // ה-X שבפוקוס מצר את השדה (שורה ארוכה נשברת): מחשבים גובה שוב בכניסה וביציאה
      for (const ev of ['focus', 'blur']) ta.addEventListener(ev, () => setTimeout(fit, 0));
      setTimeout(fit, 0);
      return suggestCombo(ta, () => used.street);
    };
    // (1.196.0, ori) מסמכי הרשימות שהסקר שייך אליהן (אישורי כניסה וכו'): נפתחים כאן, וסגירה חוזרת לפרטי הסקר
    const docsBtn = h('span', { class: 'survey-docs', style: 'display:contents' });
    if (window.WorkLists && WorkLists.docLists) WorkLists.docLists(cur).then(ls => {
      if (!ls.length) return;
      const n = ls.reduce((a, L) => a + ListDocs.count(L), 0);
      docsBtn.append(h('button', { class: 'btn', title: 'המסמכים של ' + (ls.length > 1 ? 'הרשימות' : 'הרשימה') + ': ' + ls.map(L => L.name || 'רשימה').join(', '),
        onclick: () => ListDocs.popup(ls, ls.length === 1 ? '#/lists/' + encodeURIComponent(ls[0].id) : null) }, `📋 מסמכי ${ls.length > 1 ? 'הרשימות' : 'הרשימה'} (${n})`));
    }).catch(() => {});
    // (1.241.0, ori) טלפון המנהל/ת מהשורה ברשימה: להצגה בלבד (לא נשמר בסקר), לחיצה מחייגת
    const phonesBox = h('div', { class: 'small hidden', style: 'margin-top:-6px' });
    if (!build && window.WorkLists && WorkLists.phones) WorkLists.phones(cur).then(ps => { if (ps.length) phonesBox.classList.remove('hidden');
      phonesBox.append(...ps.map(p => h('div', {}, '📞 ' + p.label + ': ', h('a', { href: 'tel:' + p.num.replace(/[^\d+]/g, ''), dir: 'ltr' }, p.num))));
    }).catch(() => {});
    body.append(h('div', { class: 'card stack', style: 'max-width:720px;margin:0 auto' },
      surveyDocs(),
      field('סוג הסקר', h('select', { class: 'in', onchange: e => { cur.type = e.target.value; cur.site = composeSite(cur); saveSoon(); renderSurvey(); } },
        Object.entries(Construction.TYPES).map(([k, v]) => h('option', { value: k, selected: Construction.typeOf(cur) === k ? '' : null }, v)))),
      cur.listRef ? h('div', { class: 'small' }, '📋 נפתח מהרשימה ', h('a', { href: '#/lists/' + encodeURIComponent(cur.listRef.list) }, cur.listRef.name || 'רשימה'),
        (cur.extraProjects || []).length ? ' · עותק גם בתיקייה ' + cur.extraProjects.join(', ') : '') : null,
      field('פרויקט (למשל: ירושלים)', sugg('project', { placeholder: 'לניהול וסינון הסקרים, לא מופיע בדוח' })),
      // (1.155, ori) שכונה = תיקייה בתוך תיקיית הפרויקט בדרייב. שיוך לרשימות וסטטוס המוסד (לא קיים / לבדיקה)
      build ? null : field('שכונה (תיקייה בדרייב בתוך הפרויקט, לא מופיע בדוח)', inp('hood', { id: 'hoodIn', placeholder: 'ללא שיוך (אפשר לכתוב, למשל: גונן)', oninput: e => { cur.hood = e.target.value; cur.hoodManual = true; saveSoon(); hoodHint(); } })),
      build ? null : h('div', { id: 'hoodSug', class: 'small' }),
      !window.WorkLists ? null : build ? h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, docsBtn) : h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
        h('button', { class: 'btn', title: 'לאיזו רשימה הסקר שייך (אפשר כמה), שכונה ותיקייה בדרייב. קבצים שכבר עלו עוברים לתיקייה החדשה', onclick: async () => { await DB.putSurvey(cur); WorkLists.assign(cur, () => renderSurvey()); } }, '📁 שיוך לרשימות ותיקייה'),
        cur.listRef ? h('button', { class: 'btn', title: 'סימון המוסד ברשימה: לא קיים / לבדיקה', onclick: () => WorkLists.flagRow(cur.listRef.list, cur.listRef.row, () => renderSurvey()) }, '⚑ לא קיים / לבדיקה') : null,
        docsBtn),
      build ? null : field('שם המוסד / האתר', inp('siteName', { placeholder: 'למשל: גן חצב' })),
      h('div', { class: 'row', style: 'align-items:stretch' },
        h('div', { style: 'flex:2;min-width:200px' }, field('רחוב ומספר', streetArea())),
        h('div', { style: 'flex:1;min-width:160px' }, field('עיר', sugg('city', { placeholder: 'למשל: ירושלים' })))),
      h('div', { class: 'muted small' }, build ? 'בכותרת האקסל (B7): רחוב ועיר. כתובת או שם תכנית ארוכים: Enter = שורה שנייה.' : 'בכותרת הדוח: שם המוסד בשורה הראשונה, ומתחתיו רחוב ועיר.'),
      h('div', { class: 'row', style: 'align-items:stretch' },
        build ? null : h('div', { style: 'flex:1;min-width:200px' }, field('סמל מוסד (אם יש)', inp('code', { inputmode: 'numeric' }))),
        h('div', { style: 'flex:1;min-width:200px' }, field('תאריך הסקר', inp('date', { type: 'date' })))),
      build ? constructionDetails(inp) : field('מנהל/ת', inp('manager')),
      build ? null : phonesBox,
      build ? null : h('label', { class: 'set-row' },
        h('input', { type: 'checkbox', checked: !!cur.pinesMode, onchange: async e => {
          const s = cur, on = e.target.checked;
          s.pinesMode = on || undefined;
          // (1.199.0, ori) סקר מרשימה אחרת (לא רשימת האורנים): האורנים נשמרים, אבל לא נכנסים לריכוז האורנים של רשימה
          // ולא עולים ב"סיום סקר", עד שמפיקים ריכוז אורנים מהסקר הזה (בלשונית ההפקה)
          if (on && window.WorkLists) { const k = await WorkLists.pinesListKind(s).catch(() => 'none'); if (k === 'other') s.pinesHold = true; else delete s.pinesHold; }
          saveSoon(); if (s === cur) renderSurvey();
        } }),
        h('span', {}, h('b', {}, '🌲 ריכוז אורנים'), h('div', { class: 'muted small' }, 'רק לסקר הזה: כשבוחרים אורן נפתח חלון לפרטי כל אורן (מיקום, גובה, גזעים, נ"צ), יש תזכורות למה שחסר, ובסוף יוצא גם אקסל ריכוז אורנים. נדלק לבד בסקר שנפתח משורה ברשימה שכתוב בה "אורנים".'),
          cur.pinesMode && cur.pinesHold ? h('div', { class: 'small', style: 'color:var(--danger)' }, '🔒 הסקר מרשימה שאינה רשימת האורנים: פרטי האורנים נשמרים, אבל לא ייכנסו לריכוז האורנים הכללי ולא יעלו ב"סיום סקר", עד שתפיק ריכוז אורנים מהסקר הזה (בלשונית "הפקה").') : null)),
      // (1.253) כמה מוסדות באותה כתובת: איסוף העצים / האורנים שלהם לסקר הזה (app-join.js)
      build ? null : joinCard(),
      // (1.275) טופס פקיד היערות להערכת עץ מסוכן (THREATS), רק בסקר בטיחות (app-threats.js)
      build ? null : threatsCard(),
      // התראה על עצים בלי נ"צ בבדיקה לפני הפקה: לפי סקר, כבויה כברירת מחדל
      h('label', { class: 'set-row' },
        h('input', { type: 'checkbox', checked: !!cur.warnGps, onchange: e => { cur.warnGps = e.target.checked; saveSoon(); } }),
        h('span', {}, h('b', {}, 'להתריע על עצים בלי נ"צ'), h('div', { class: 'muted small' }, 'בבדיקה לפני הפקה תופיע הערה לכל עץ שאין לו נ"צ.'))),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary big', onclick: () => go(`#/s/${cur.id}/trees`) }, 'המשך לעצים'),
        h('span', { style: 'flex:1' }),
        h('button', { class: 'btn', onclick: async () => { const s = cur; await saveNow(); cur = null; go('#/'); await setOffHome(s, true); } }, icon('hide'), 'הסר מהדף הראשי'),
        h('button', { class: 'btn danger', onclick: deleteSurvey }, 'מחק סקר'))));
  }

  // (1.252.0/1.260.0, ori) מסמכים של הסקר הזה בלבד, בכל סוגי הסקרים: חוות דעת לכריתה, הנחיות וכל קובץ אחר. נשמר במכשיר (נפתח בלי קליטה),
  // עובר בין המכשירים עם נתוני הסקר, והקובץ עצמו מגובה לתיקיית הסקר בדרייב / "מסמכים"
  const surveyDocsDir = x => x.odFolderId ? OD.folder(x.odFolderId, 'מסמכים') : null;
  function surveyDocs() {
    const s = cur;
    const sec = ListDocs.section(s, async () => { if (s === cur) await saveNow(); else await DB.putSurvey(s); }, null, {
      of: 'מהסקר', drop: true, askName: true, addLabel: '➕ הוסף מסמך',
      hint: 'רק לסקר הזה: חוות דעת לכריתה, הנחיות וכל קובץ. נפתח בתוך האפליקציה, גם בלי קליטה',
      empty: 'אין עדיין מסמכים לסקר הזה. אפשר להוסיף PDF, וורד, אקסל, תמונות וכל קובץ אחר, או לגרור קבצים לכאן.',
      dir: surveyDocsDir });
    sec.el.classList.add('survey-own-docs');
    return sec.el;
  }

  // פרטי סקר לבנייה: גוש וחלקה (B3), והגדרות הסקר מגיליון "חד גזעי"
  function constructionDetails(inp) {
    cur.cset = Construction.settingsOf(cur);
    const toggle = x => h('label', { class: 'set-row' },
      h('input', { type: 'checkbox', checked: !!cur.cset[x.key], onchange: e => { cur.cset[x.key] = e.target.checked; saveSoon(); if (x.key === 'oliveCarob') diam.classList.toggle('hidden', !e.target.checked); } }),
      h('span', {}, h('b', {}, x.label), h('div', { class: 'muted small' }, x.help)));
    const diam = h('div', { class: cur.cset.oliveCarob ? '' : 'hidden', style: 'margin-inline-start:36px' },
      field('קוטר נדרש לזית וחרוב (ס"מ)', h('input', { class: 'in', inputmode: 'decimal', value: cur.cset.oliveDiam || '', style: 'max-width:160px',
        oninput: e => { cur.cset.oliveDiam = e.target.value.trim(); saveSoon(); } })));
    return h('div', { class: 'stack' },
      // להיתר בניה (גוש וחלקה) או לתב"ע (מספר תכנית): משנה את הכותרת באקסל ובדוח
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' },
        h('span', { class: 'muted' }, 'הסקר:'),
        ...[['', 'להיתר בניה'], ['taba', 'לתב"ע']].map(([v, label]) => h('button', { class: 'btn' + ((cur.purpose || '') === v ? ' primary' : ''),
          onclick: () => { if (v) cur.purpose = v; else delete cur.purpose; saveSoon(); renderSurvey(); } }, label))),
      Construction.isTaba(cur)
        ? (() => {
          // תצוגה כמו בכותרת באקסל (החלקים מימין לשמאל)
          const pv = h('div', { class: 'muted small', dir: 'rtl' });
          const upd = () => { const l = Construction.idLine(cur); pv.textContent = l ? 'בכותרת: ' + l : ''; };
          const el = inp('planNo', { placeholder: 'למשל הר/מק/1400/2א', dir: 'rtl' });
          el.addEventListener('input', upd); upd();
          return h('div', {}, field('מספר תכנית', el), pv);
        })()
        : h('div', { class: 'row', style: 'align-items:stretch' },
          h('div', { style: 'flex:1;min-width:160px' }, field('גוש', inp('gush', { inputmode: 'numeric' }))),
          h('div', { style: 'flex:1;min-width:160px' }, field('חלקה', inp('helka', { inputmode: 'numeric' })))),
      planCard(),
      h('div', { class: 'card stack', style: 'background:var(--surface-2)' },
        h('label', { class: 'set-row' },
          h('input', { type: 'checkbox', checked: !!cur.cset.embedPhotos, onchange: e => { cur.cset.embedPhotos = e.target.checked; saveSoon(); } }),
          h('span', {}, h('b', {}, 'לצרף את התמונות לאקסל'), h('div', { class: 'muted small' }, 'התמונות שסומנו לדוח נכנסות לנספח (עמודות BF:BK, ומעבר ל-12 תמונות ממשיכות ימינה ב-BL:BQ וכן הלאה) ליד מספר העץ. בלי סימון: רק מספרי העצים, והתמונות מתיקיית Pictures במחשב.'))),
        toggle({ key: 'cutCol', label: 'עמודת "סיבת כריתה" בדוח', help: `מוסיפה לטבלה "${Construction.STATUS_TITLE}" עמודה משמאל לסטטוס המוצע, ובכרטיס של כל עץ שדה למלל חופשי.` }),
        h('h3', { style: 'margin:8px 0 0;font-size:18px' }, 'הגדרות הסקר'),
        h('div', { class: 'muted small' }, 'כמו בלשונית "חד גזעי" באקסל. חלות על כל העצים בסקר.'),
        Construction.SETTINGS.map(toggle), diam));
  }

  // מדידה של המודד (DWG): טעינה, החלפה והסרה
  function planCard() {
    const p = cur.plan, gs = planGroups(cur), mg = gs.find(g => g.main);
    const marked = cur.trees.filter(t => t.px != null).length;
    const sub = q => q.crs === 'itm' ? '' : q.crs === 'paper' ? `שרטוט על דף, ${q.cal ? 'מכויל' : '1:' + (q.scale || 250)}` : 'לא ברשת ישראל';
    // קובץ עם כמה דפים = שורה אחת (1.259); "הסר" מסיר את הקובץ עם כל הדפים שנפתחו ממנו
    const del = g => h('button', { class: 'btn danger', onclick: async () => {
      const many = g.plans.length > 1 ? ' (כל הדפים)' : '';
      if (!confirm(gs.length > 1 ? `להסיר את ${groupLabel(g)}${many} מהסקר? העצים והמיקומים שלהם נשארים.` : `להסיר את המדידה${many} מהסקר? העצים והמיקומים שלהם נשארים.`)) return;
      await removeGroup(g); renderSurvey();
    } }, 'הסר');
    const pages = g => g.names && g.names.length > 1 ? `דף פתוח: ${(g.rep.pageName || '').replace(/^דף \d+ · /, '') || 'דף ' + ((g.rep.page || 0) + 1)}` : '';
    return h('div', { class: 'card stack', style: 'background:var(--surface-2)' },
      h('h3', { style: 'margin:0;font-size:18px' }, gs.length > 1 ? `מדידה (${gs.length} קבצים)` : 'מדידה (DWG)'),
      p ? h('div', {}, h('b', {}, groupLabel(mg)), gs.length > 1 ? h('span', { style: 'margin-inline-start:8px;padding:1px 8px;border-radius:999px;background:var(--accent-soft);color:var(--chip-ink);font-size:13px;font-weight:700' }, 'ראשי') : null,
        h('div', { class: 'muted small' }, [`${marked} עצים מסומנים במדידה`, pages(mg), sub(p)].filter(Boolean).join(' · ')))
        : h('div', { class: 'muted small' }, 'קובץ המדידה של המודד: DWG, DXF, DWF או DWFx (עם קואורדינטות), או PDF ותמונה (שרטוט על דף). קובץ עם כמה דפים הוא שורה אחת, ועוברים בין הדפים מהכותרת במסך המדידה. בטאבלט מסמנים עליו את העצים, והמיקומים יוצאים באקסל לגיליון "מדידה". אפשר לטעון כמה קבצים ולבחור את הראשי. במחשב אפשר גם לגרור את הקבצים לכאן.'),
      h('div', { class: 'row' },
        p ? h('button', { class: 'btn primary', onclick: () => openPlan() }, 'פתח מדידה') : null,
        h('button', { class: 'btn', onclick: async () => { if (await loadPlanFile()) renderSurvey(); } }, p ? 'הוסף קובץ' : 'טען מדידה (DWG / PDF)'),
        p ? del(mg) : null),
      gs.length > 1 ? h('div', { class: 'stack', style: 'gap:6px' },
        h('div', { class: 'muted small' }, 'קבצים נוספים. "פתח" פותח את הקובץ בלי לשנות את הראשי. הראשי הוא זה שיוצא לאקסל ול-DXF. העצים שסימנת מופיעים בכל הקבצים, באותן קואורדינטות.'),
        gs.filter(g => !g.main).map(g => h('div', { class: 'row', style: 'align-items:center;gap:8px;flex-wrap:wrap' },
          h('div', { class: 'sp', style: 'min-width:0;overflow-wrap:anywhere' }, groupLabel(g), sub(g.rep) ? h('div', { class: 'muted small' }, sub(g.rep)) : null),
          h('button', { class: 'btn primary', onclick: () => openPlan(null, g.rep.id) }, 'פתח'),
          h('button', { class: 'btn', onclick: async () => { await setMainPlan(g.rep.id); renderSurvey(); } }, 'קבע כראשי'),
          del(g)))) : null);
  }

  async function deleteSurvey() {
    if (!confirm('למחוק את כל הסקר, כולל התמונות? אי אפשר לבטל.')) return;
    if (cur.odDataId) {
      // הסקר כבר בענן: המחיקה עוברת לכל המכשירים בגיבוי הבא (הגיבוי עצמו נשאר בגוגל דרייב)
      cur.deleted = Date.now();
      await DB.putSurvey(cur);
      Sync.now();
    } else {
      for (const t of cur.trees) for (const p of t.photos || []) await DB.deletePhoto(p.id);
      for (const r of cur.recordings || []) await DB.deletePhoto(r.id);
      await ListDocs.dropLocal(cur);
      await DB.deleteSurvey(cur.id);
    }
    if (window.WorkLists && WorkLists.surveyDeleted) await WorkLists.surveyDeleted(cur.id).catch(() => {});
    cur = null;
    go('#/');
  }
