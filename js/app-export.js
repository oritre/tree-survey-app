// הפקה: אקסל / PDF / ZIP / DXF, יעלה, דוח תקינות, צפייה ב-PDF, PDF אחד לכמה סקרים, שליחה במייל
'use strict';
  // ---------- הפקה ----------
  // עצים בלי תמונה (ובעץ מפוצל: מספר בלי תמונה), כדי לגלות עוד בשטח עץ שלא צולם בטעות
  function treesWithoutPhoto(s) {
    const trees = Core.sortTrees(s.trees.filter(Core.hasContent));
    const build = Construction.isConstruction(s);
    const covered = build ? Construction.coveredNums(trees) : new Set();
    const out = [];
    for (const t of trees) {
      const ph = t.photos || [];
      const name = t.num || (Core.isOk(t) ? 'תקין' : '');
      const label = [name, (t.species || '').trim()].filter(Boolean).join(' · ') || 'עץ בלי מספר';
      if (!ph.length) { if (!(build && covered.has(Core.firstNum(t.num)))) out.push({ t, label }); continue; }
      if (!build && Core.splitActive(t)) {
        const miss = Core.expandNum(t.num).filter(n => !ph.some(p => Core.photoSub(t, p) === n));
        if (miss.length) out.push({ t, label: `${miss.join(', ')} (מתוך ${t.num})` });
      }
    }
    return out;
  }
  // בדיקת שלמות לפני סיום סקר: קבוצות של עצים שחסר בהם משהו, כל עץ כפתור שפותח אותו
  function treeLabel(t) {
    const name = t.num || (Core.isOk(t) ? 'תקין' : '');
    return [name, (t.species || '').trim()].filter(Boolean).join(' · ') || 'עץ בלי מספר';
  }
  function completenessGroups(s) {
    const build = Construction.isConstruction(s);
    const trees = Core.sortTrees(s.trees.filter(t => Core.hasContent(t) && !t.ref));
    const groups = [];
    const add = (icn, one, many, list) => { if (list.length) groups.push({ icn, title: list.length === 1 ? one : many.replace('#', list.length), list }); };
    add('camera', 'עץ אחד בלי תמונה:', '# עצים בלי תמונה:', treesWithoutPhoto(s).filter(x => !x.t.ref));
    // מספר שמופיע ביותר מעץ אחד (גם בתוך טווח כמו 7-9); 4.1 אינו כפול של 4
    const byNum = new Map();
    for (const t of trees) for (const n of new Set(Core.numKeys(t.num))) { if (!byNum.has(n)) byNum.set(n, []); byNum.get(n).push(t); }
    const dupNums = [...byNum.entries()].filter(([, ts]) => ts.length > 1).sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]));
    const dup = [];
    for (const [n, ts] of dupNums) for (const t of ts) dup.push({ t, label: String(t.num).trim() === String(n) ? treeLabel(t) : [`${n} (מתוך ${t.num})`, (t.species || '').trim()].filter(Boolean).join(' · ') });
    add('copy', 'מספר כפול:', 'מספרים כפולים:', dup);
    const plain = list => list.map(t => ({ t, label: treeLabel(t) }));
    if (build) {
      add('list', 'עץ אחד בלי גובה או קוטר:', '# עצים בלי גובה או קוטר:',
        plain(trees.filter(t => !String(t.height || '').trim() || !String(t.f1 || '').trim())));
    } else {
      const notOk = trees.filter(t => !Core.isOk(t));
      add('list', 'עץ אחד בלי מספר:', '# עצים בלי מספר:', plain(notOk.filter(t => !String(t.num || '').trim())));
      add('tree', 'עץ אחד בלי מין:', '# עצים בלי מין:', plain(trees.filter(t => !String(t.species || '').trim())));
      add('info', 'עץ אחד בלי דחיפות:', '# עצים בלי דחיפות:', plain(notOk.filter(t => !String(t.urgency || '').trim())));
      add('file', 'עץ אחד בלי טיפול או הערה:', '# עצים בלי טיפול או הערה:', plain(notOk.filter(t => !String(t.notes || '').trim())));
      // סקר אורנים: אורן שלא מולאו לו פרטי אורנים (או שחסר בהם מיקום / גובה / קוטר גזע)
      add('tree', '🌲 אורן אחד בלי פרטי אורנים מלאים:', '🌲 # שורות אורנים בלי פרטי אורנים מלאים:', pineGaps(s));
    }
    return groups;
  }
  // אורנים בלי פרטים (רק בסקר שהודלק בו ריכוז אורנים): { t, label } לכל עץ, עם מה שחסר
  function pineGaps(s) {
    if (!Core.pinesOn(s)) return [];
    return Core.sortTrees(s.trees.filter(t => Core.hasContent(t) && !Core.pineRef(t) && Core.isPine(t.species))).map(t => {
      const list = t.pineList || [];
      if (!list.length) return { t, label: treeLabel(t) + ' · אין פרטים' };
      const bad = list.map((p, i) => Core.pineMissing(p).length ? i + 1 : 0).filter(Boolean);
      return bad.length ? { t, label: treeLabel(t) + (list.length > 1 ? ` · אורן ${bad.join(', ')}` : '') + ' · חסר ' + [...new Set(bad.flatMap(i => Core.pineMissing(list[i - 1])))].join(', ') } : null;
    }).filter(Boolean);
  }
  // אחרי "לסיים בכל זאת?": עוד חלון שמזכיר במפורש אורנים בלי פרטים
  function confirmPineGaps(s) {
    const g = pineGaps(s);
    if (!g.length) return true;
    return confirm(`🌲 שים לב: ב-${g.length === 1 ? 'שורת אורנים אחת' : g.length + ' שורות אורנים'} חסרים פרטי אורנים:\n\n${g.slice(0, 12).map(x => '• עץ ' + x.label).join('\n')}${g.length > 12 ? `\n…ועוד ${g.length - 12}` : ''}\n\nבלי הפרטים האלה ריכוז האורנים לא יהיה שלם. לסיים בכל זאת?`);
  }
  function noPhotoBox(s) {
    const groups = completenessGroups(s);
    if (!groups.length) return h('div', { class: 'okbox' }, '✓ כל העצים מלאים: יש תמונה, מספר' + (Construction.isConstruction(s) ? ', גובה וקוטר.' : ', מין, דחיפות וטיפול.'));
    return h('div', { class: 'nophoto-box', role: 'alert' },
      groups.map(g => h('div', { class: 'stack', style: 'gap:6px' },
        h('div', { class: 'nophoto-title' }, icon(g.icn), g.title),
        h('div', { class: 'chips' }, g.list.map(({ t, label }) => h('button', { class: 'chip nophoto-chip', type: 'button', title: 'פתח את העץ',
          onclick: () => { curTreeId = t.id; go(`#/s/${s.id}/trees/t/${encodeURIComponent(t.id)}`); } }, label))))),
      h('div', { class: 'small muted' }, 'לחיצה על עץ פותחת אותו להשלמה. אם זה בכוונה, אפשר לסיים בכל זאת.'));
  }
  const NO_SIG = 'אין במכשיר הזה חתימה וחותמת, והדוח ייצא בלעדיהן. מוסיפים בהגדרות, או מתחברים לגוגל דרייב והיא תיטען משם.';
  // ריכוז אורנים לסקר (1.116): אקסל נפרד עם פרטי המוסד וכל אורן. עולה גם לגוגל דרייב ב"סיום סקר", ליד הדוח
  // סקר אורנים (הודלק בפרטי הסקר / מהרשימה), או סקר שכבר הוזנו בו פרטי אורנים
  // (1.245, ori) סקר אורנים בלי אף אורן נכנס גם הוא: המוסד מופיע בריכוז עם כל הפרטים ו"אין אורנים"
  function hasPines(s) { return !Construction.isConstruction(s) && (Core.pinesOn(s) || Reports.pineTrees(s).length > 0); }
  // ריכוז אורנים אחד לכל המוסדות (1.160): כל סקרי האורנים מאותה רשימת עבודה (או מאותו פרויקט כשאין רשימה), האחרון לכל מוסד
  // (1.199) סקר עם s.pinesHold (מרשימה אחרת, עוד לא הופק ממנו ריכוז אורנים) לא נכנס לריכוז של אף סקר אחר
  // (1.272, ori) סקר של רשימה = נפתח ממנה (listRef) או מקושר לאחת השורות שלה (r.sid), גם כשנפתח מרשימה אחרת ("כללי ירושלים").
  // סקר שמקושר לשורת אורנים נכנס תמיד (גם בלי pinesMode / עם pinesHold), ובלי אורנים מופיע עם "אין אורנים"
  const pinesLinked = (L, x) => L.rows.some(r => !r.deleted && r.sid === x.id && pinesRow(L, r));
  function listPines(L, all) {
    const sids = new Set(L.rows.filter(r => !r.deleted && r.sid).map(r => r.sid));
    let g = all.filter(x => (sids.has(x.id) || (x.listRef && x.listRef.list === L.id)) && !Construction.isConstruction(x)
      && (pinesLinked(L, x) || (hasPines(x) && !x.pinesHold)));
    const joined = new Set(g.flatMap(x => (x.joins || []).map(j => j.sid)));
    g = g.filter(x => !joined.has(x.id));
    return { title: L.name || 'רשימת עבודה', project: L.project || '', list: Reports.latestPerPlace(g) };
  }
  // הרשימות שהסקר שייך אליהן (נפתח ממנה או מקושר לשורה בה): ריכוז אורנים לכל אחת שהסקר נכנס לריכוז שלה
  async function pinesGroups(s) {
    const all = (await DB.allSurveys()).filter(x => x.id !== s.id);
    all.push(s);
    const lists = window.WorkLists ? (await WorkLists.allLists().catch(() => [])).filter(L => !L.deleted && L.type !== 'construction') : [];
    const mine = lists.filter(L => (s.listRef && s.listRef.list === L.id) || L.rows.some(r => !r.deleted && r.sid === s.id));
    if (mine.length || s.listRef) return mine.map(L => listPines(L, all)).filter(g => g.list.some(x => x.id === s.id));
    // בלי רשימה: לפי הפרויקט, כמו קודם
    if (!hasPines(s) || s.pinesHold) return [];
    let g = all.filter(x => !x.listRef && (x.project || '') === (s.project || '') && hasPines(x) && !x.pinesHold);
    const joined = new Set(g.flatMap(x => (x.joins || []).map(j => j.sid)));
    g = g.filter(x => !joined.has(x.id));
    return [{ title: s.project || 'ללא פרויקט', project: s.project || '', list: Reports.latestPerPlace(g) }];
  }
  const pinesName = g => safeName('ריכוז אורנים - ' + g.title) + '.xlsx';
  async function pinesFile(s) {
    const g = (await pinesGroups(s))[0];
    return g ? { name: pinesName(g), blob: await Reports.pinesXlsx(g.list), list: g.list } : null;
  }
  // נשמר בתיקיית הפרויקט בגוגל דרייב ודורס את הגרסה הקודמת, כך שיש תמיד קובץ אחד מעודכן (לכל רשימה של הסקר)
  async function uploadPines(s) {
    const out = [];
    for (const g of await pinesGroups(s)) {
      const r = await saveSummaryToCloud(g.list, pinesName(g), await Reports.pinesXlsx(g.list), g.project);
      if (r) out.push(r);
    }
    return out.join(', ');
  }
  function pineCard(s, status) {
    const rows = Reports.pineTrees(s);
    if (!hasPines(s)) return null;
    const n = Reports.pineTotal(s);
    const miss = rows.reduce((a, t) => a + ((t.pineList || []).length ? t.pineList.filter(p => Core.pineMissing(p).length).length : 1), 0);
    const run = (drive) => async e => {
      const btn = e.currentTarget; btn.disabled = true;
      try {
        // (1.199) הפקה מהסקר עצמו: מכאן והלאה האורנים שלו נכנסים לריכוז כרגיל
        if (s.pinesHold) { delete s.pinesHold; s.updated = Date.now(); }
        await saveNow();
        // (1.221, ori) מהסקר עצמו: ריכוז האורנים של המוסד הזה בלבד. ריכוז של כמה מוסדות רק מהרשימה ("אורנים ומפות")
        const name = safeName('ריכוז אורנים - ' + fileBase(s)) + '.xlsx';
        const blob = await Reports.surveyPinesXlsx(s);
        if (!drive) { await deliver(blob, name); status.textContent = `✓ ריכוז האורנים של המוסד הורד: ${name}`; return; }
        if (!(await OD.connected())) { toast('צריך לחבר את גוגל דרייב בהגדרות', 4000); return; }
        status.textContent = 'שומר את ריכוז האורנים בגוגל דרייב…';
        const r = await Sync.uploadFile(s, name, blob);
        status.textContent = `✓ ריכוז האורנים של המוסד נשמר בגוגל דרייב${r && r.path ? ' בתיקייה "' + r.path + '"' : ', בתיקיית הסקר'}.`;
      } catch (err) { console.error(err); status.textContent = 'נכשל: ' + err.message; }
      finally { btn.disabled = false; }
    };
    return h('div', { class: 'card stack' },
      h('h2', { style: 'margin:0;font-size:20px' }, '🌲 ריכוז אורנים'),
      h('div', { class: 'muted small' }, `${n ? `במוסד הזה ${n} אורנים ב-${rows.length} שורות.` : 'במוסד הזה אין אורנים: בריכוז יופיעו פרטי המוסד עם "אין אורנים".'} כאן יוצא אקסל ריכוז אורנים של המוסד הזה בלבד: פרטי המוסד וכל אורן (מיקום, גובה, גזעים, נ"צ וקישור לגוגל מפות). ריכוז של כמה מוסדות יחד מורידים מהרשימה, בכפתור "אורנים ומפות".`),
      s.pinesHold ? h('div', { class: 'small', style: 'color:var(--danger)' }, '🔒 הסקר מרשימה שאינה רשימת האורנים, ולכן האורנים שלו עוד לא נכנסים לריכוז האורנים הכללי ולא עולים ב"סיום סקר". לחיצה על אחד הכפתורים כאן מפיקה את ריכוז האורנים שלו, ומאז הסקר נכנס לריכוז הכללי כרגיל.') : null,
      miss ? h('div', { class: 'small', style: 'color:var(--danger)' }, `ב-${miss} אורנים חסרים פרטים (ראה "בדיקה לפני הפקה").`) : null,
      h('div', { class: 'row' },
        h('button', { class: 'btn primary big', onclick: run(false) }, 'הורד ריכוז אורנים של המוסד'),
        h('button', { class: 'btn big', onclick: run(true) }, '⬆ שמור בגוגל דרייב')));
  }

  async function renderExport(body) {
    if (Construction.isConstruction(cur)) return renderConstructionExport(body);
    const warns = Core.warnings(cur).concat(fitWarnings(cur));
    if (!(await Sig.load())) warns.push(NO_SIG);
    const rs = Core.reportSlots(cur.trees);
    const status = h('div', { class: 'small muted', role: 'status' });
    const syncBox = h('div', { class: 'small', role: 'status' });
    const finishBox = h('div', { class: 'stack' });
    const tgOn = !!(await DB.getKV('tgChat', ''));
    const odOn = await OD.connected();
    const hm = t => new Date(t).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const drawSync = () => {
      const all = cur.trees.flatMap(t => t.photos || []);
      const tgLeft = all.filter(Sync.tgMissing).length, odLeft = all.filter(p => !p.odId && !p.odLost && !Sync.onlyTg(p)).length;
      syncBox.replaceChildren(
        h('div', {}, tgOn ? (tgLeft ? `טלגרם: ${tgLeft} מתוך ${all.length} תמונות ממתינות לגיבוי.` : `טלגרם: כל ${all.length} התמונות מגובות.`) : 'טלגרם לא מחובר.'),
        h('div', {}, odOn ? (odLeft ? `גוגל דרייב: ${odLeft} תמונות ממתינות.` : 'גוגל דרייב: התמונות ונתוני הסקר שמורים.') : 'גוגל דרייב לא מחובר.'),
        ...(cur.odPdfAt ? [h('div', {}, `PDF הועלה לגוגל דרייב: ${hm(cur.odPdfAt)}`)] : []),
        ...(Sync.state.error ? [h('div', { style: 'color:var(--danger)' }, Sync.state.error)] : []));
      finishBox.replaceChildren(cur.finished
        ? h('div', { class: 'okbox' }, `✓ הסקר הסתיים ב-${hm(cur.finishedAt)}. ה-PDF בתיקיית הפרויקט בגוגל דרייב, והתמונות פונו מהטאבלט (הן נטענות מהענן כשצריך).`)
        : cur.finishPending
          ? h('div', { class: 'small' }, Sync.state.offline ? '⏸ אין קליטה. הסקר יעלה לבד (PDF) כשהקליטה תחזור.' : '⟳ מעלה את התמונות, ואז את ה-PDF…')
          : h('div', { class: 'muted small' }, 'מעלה את כל התמונות, ואז שומר PDF בתיקיית הפרויקט בגוגל דרייב (בלי אקסל) ומפנה את התמונות מהטאבלט. בלי קליטה זה יקרה לבד כשהקליטה תחזור.'));
    };
    drawSync();
    const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (err) { console.error(err); status.textContent = 'נכשל: ' + err.message; } finally { btn.disabled = false; drawSync(); } };

    body.append(h('div', { class: 'stack', style: 'max-width:820px;margin:0 auto' },
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'סיום סקר'),
        noPhotoBox(cur),
        finishBox,
        h('div', { class: 'row' },
          h('button', { class: 'btn primary big', onclick: async e => {
            const btn = e.currentTarget;
            if (!odOn) { toast('צריך לחבר את גוגל דרייב בהגדרות', 4000); return; }
            if ((warns.length || completenessGroups(cur).length) && !confirm('יש פרטים חסרים (ראה בתיבה האדומה וב"בדיקה לפני הפקה" למטה). לסיים בכל זאת?')) return;
            if (!confirmPineGaps(cur)) return;
            // (1.278) מפקח העבודה מהרשימות לפני ההעלאה (סקר מרשימת האורנים שמקושר גם ל"כללי ירושלים")
            if (window.WorkLists && WorkLists.kabatSync) await WorkLists.kabatSync(cur).catch(e => console.warn('kabat', e));
            cur.finishPending = true; cur.finished = false;
            const sid = cur.id; Sync.preparing.add(sid);
            await saveNow(); Sync.now(); drawSync();
            // ה-PDF מוכן כבר עכשיו בטאבלט, בזמן שהתמונות עולות, ונפתח מיד לצפייה ולשליחה
            btn.disabled = true;
            try {
              const s = refSets(cur)[0][0];
              const pdf = await buildPdf(s, (i, n) => { status.textContent = `מכין PDF… עמוד ${i} מתוך ${n}`; });
              if (pdf) viewPdf(s, pdf);
              // (1.279, ori) לגוגל דרייב עולה רק ה-PDF, בלי אקסל
              status.textContent = Sync.state.offline ? '✓ ה-PDF מוכן. יעלה לגוגל דרייב כשהקליטה תחזור.' : '✓ ה-PDF מוכן, ועולה עכשיו לגוגל דרייב יחד עם התמונות.';
            } catch (err) { console.error(err); status.textContent = 'הכנת הקבצים נכשלה, הם יוכנו בזמן ההעלאה: ' + err.message; }
            finally { Sync.preparing.delete(sid); Sync.finishNow(sid); btn.disabled = false; drawSync(); }
          } }, cur.finished ? '✔ סיים שוב (אחרי עריכה)' : '✔ סיום סקר'))),
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'דוח PDF'),
        h('div', { class: 'muted small' }, cur.trees.some(Core.hasContent)
          ? `הסקר המלא כמו באקסל: מכתב, טבלת העצים ונספח תמונות (${Math.min(rs.length, Core.MAX_PRINTED)} תמונות), בלי השורות הצהובות.`
          : 'אין עצים בטבלה, ולכן יוצא מכתב אישור קצר, כמו "אישורי תקינות" בתוכנה במחשב.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary big', onclick: e => busy(e.currentTarget, async () => {
            await saveNow();
            status.textContent = 'מפיק PDF…';
            const s = cur;
            // רק הגרסה הנקייה (בלי "לא להתייחסות")
            const sets = refSets(s);
            const pdf = await buildPdf(sets[0][0], (i, n) => { status.textContent = `מפיק PDF… ${i}/${n}`; });
            let full = null;
            if (sets[1]) {
              full = await buildPdf(sets[1][0], (i, n) => { status.textContent = `מפיק PDF כולל לא להתייחסות… ${i}/${n}`; });
              full.name = refName(full.name);
              if (!odOn) await deliver(full.blob, full.name);
            }
            const two = full ? ' שני קבצים: נקי, ו"כולל לא להתייחסות".' : '';
            status.textContent = `✓ ה-PDF מוכן (${pdf.pages} עמודים).` + two;
            viewPdf(s, pdf);
            if (odOn) {
              status.textContent += ' מעלה לגוגל דרייב…';
              await Sync.uploadPdf(s, pdf);
              if (full) await Sync.uploadPdf(s, full);
              status.textContent = `✓ ה-PDF מוכן (${pdf.pages} עמודים) ונשמר גם בגוגל דרייב.` + two;
            }
          }) }, 'הפק PDF'),
          // לפי ori: דוח תקינות (מכתב אישור בלי טבלה ובלי הערות), בלי למחוק דבר מהסקר. לא נשמר בטאבלט ולא עולה לגוגל דרייב,
          // כדי שבשנה הבאה אפשר יהיה לעבור על העצים מול ההערות של השנה הזו
          cur.trees.some(Core.hasContent) ? h('button', { class: 'btn big', title: 'מכתב אישור תקינות של עמוד אחד, בלי טבלת העצים, ההערות והתמונות. הסקר לא משתנה, והקובץ לא נשמר באפליקציה ולא בגוגל דרייב', onclick: e => busy(e.currentTarget, async () => {
            status.textContent = 'מפיק דוח תקינות…';
            const pdf = await buildCleanPdf(cur);
            status.textContent = '✓ דוח תקינות מוכן. לא נשמר באפליקציה, והסקר לא השתנה.';
            viewPdf(cur, pdf);
          }) }, 'הפק דוח תקינות') : null,
          h('button', { class: 'btn big', onclick: () => exportZip(status) }, 'תמונות בקובץ ZIP')),
        pdfBox(cur),
        status),
      pineCard(cur, status),
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'גיבוי וסנכרון'),
        h('div', { class: 'muted small' }, 'כל שינוי נשמר מיד בטאבלט. נתוני הסקר עולים לגוגל דרייב אחרי כל שינוי, והתמונות לטלגרם ולגוגל דרייב מיד אחרי הצילום.'),
        syncBox,
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: () => { Sync.now(); toast('מגבה עכשיו…'); } }, 'גבה עכשיו'),
          (!tgOn || !odOn) ? h('button', { class: 'btn', onclick: () => go('#/settings') }, 'להגדרות') : null)),
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'שכבת GIS'),
        h('div', { class: 'muted small' }, `${cur.trees.filter(t => t.lat != null).length} עצים עם נ"צ. GeoJSON נפתח ב-QGIS וב-ArcGIS, ו-KML בגוגל ארת'.`),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => deliver(new Blob([Gis.geojson([cur])], { type: 'application/geo+json' }), fileBase() + '.geojson') }, 'GeoJSON'),
          h('button', { class: 'btn', onclick: () => deliver(new Blob([Gis.kml([cur], cur.site)], { type: 'application/vnd.google-earth.kml+xml' }), fileBase() + '.kml') }, 'KML'),
          h('button', { class: 'btn primary', onclick: e => busy(e.currentTarget, async () => {
            await saveNow();
            status.textContent = 'מכין מפה…';
            status.textContent = await shareMap([cur], cur.site || 'סקר עצים');
          }) }, '🗺 מפת עצים לשיתוף'))),
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'בדיקה לפני הפקה'),
        warns.length ? h('ul', { class: 'warn-list' }, warns.map(w => h('li', {}, w))) : h('div', { class: 'okbox' }, 'הכול מלא.'))));
    const off = Sync.onChange(() => { if (!document.body.contains(syncBox)) { if (off) off(); return; } drawSync(); });
  }

  // הפקה לסקר לבנייה: טבלת אקסל, תמונות ו-GIS. "סיום סקר" מעלה את האקסל לגוגל דרייב ומפנה את התמונות
  async function renderConstructionExport(body) {
    const warns = Construction.warnings(cur);
    if (!(await Sig.load())) warns.push(NO_SIG);
    const status = h('div', { class: 'small muted', role: 'status' });
    const splitStatus = h('div', { class: 'small muted', role: 'status' });
    const odOn = await OD.connected();
    const n = cur.trees.filter(Core.hasContent).length;
    const st = Construction.settingsOf(cur);
    const calc = cur.trees.filter(Core.hasContent).map(t => Construction.compute(t, st));
    const byCat = k => calc.filter(c => c.cat === k).length;
    const totalP = calc.reduce((a, c) => a + (c.P || 0), 0);
    const busy = async (btn, fn, out) => { btn.disabled = true; try { await fn(); } catch (err) { console.error(err); (out || status).textContent = 'נכשל: ' + err.message; } finally { btn.disabled = false; } };
    // (1.276) מה עוד יעלה בסיום: רק תמונות שעוד לא בגוגל דרייב או שצוירו מחדש
    const photosLeft = cur.trees.reduce((a, t) => a + (t.photos || []).filter(p => !p.odLost && !p.odShared && (!p.odId || (p.ver || 0) !== (p.odVer || 0))).length, 0);
    const hasMarks = cur.trees.some(t => t.px != null) || (cur.planPolys || []).length > 0 || !!cur.planBound;
    const marksStatus = h('div', { class: 'small muted', role: 'status' });
    // אפשרות 2: אקסל הטבלאות או PDF התמונות, כל אחד בנפרד, להורדה או לגוגל דרייב
    const splitAction = (e, kind, drive) => busy(e.currentTarget, async () => {
      if (drive && !odOn) { toast('צריך לחבר את גוגל דרייב בהגדרות', 4000); return; }
      await saveNow();
      const say = m => { splitStatus.textContent = m; };
      // רק הגרסה הנקייה (בלי "לא להתייחסות")
      const files = [];
      for (const [v, suf] of refSets(cur)) {
        const f = kind === 'xlsx' ? await buildTablesFile(v, say) : await buildPhotosPdfFile(v, say);
        if (f) files.push(suf ? { blob: f.blob, name: refName(f.name) } : f);
      }
      if (!files.length) { say('אין תמונות שסומנו לדוח.'); return; }
      const names = files.map(f => f.name).join('", "');
      if (!drive) { for (const f of files) await deliver(f.blob, f.name); say(`✓ הורד: "${names}"`); return; }
      let where = null;
      for (const f of files) { say(`מעלה לגוגל דרייב: ${f.name}…`); where = await Sync.uploadFile(cur, f.name, f.blob); }
      // התיקייה המדויקת ולינק אליה, כדי שלא יצטרכו לחפש
      splitStatus.replaceChildren(
        h('div', {}, `✓ "${names}" נשמר בגוגל דרייב בתיקייה "${where.path}".`),
        h('a', { href: 'https://drive.google.com/drive/folders/' + where.folderId, target: '_blank', rel: 'noopener', class: 'btn' }, 'פתח את התיקייה בגוגל דרייב'));
    }, splitStatus);
    const pdfStatus = h('div', { class: 'small muted', role: 'status' });
    // bare (1.294.0, ori) = כל הדוח בלי נספח התמונות
    const fullPdfAction = (e, drive, bare) => busy(e.currentTarget, async () => {
      if (drive && !odOn) { toast('צריך לחבר את גוגל דרייב בהגדרות', 4000); return; }
      await saveNow();
      const say = m => { pdfStatus.textContent = m; };
      say('בודק ייעוד באקסל שבגוגל דרייב…');
      await Sync.pullStatus(cur).catch(() => null);
      const f = await buildFullPdf(cur, say, bare);
      if (!drive) { await deliver(f.blob, f.name); say(`✓ הורד: "${f.name}" (${f.pages} עמודים)`); return; }
      say('מעלה לגוגל דרייב…');
      const where = await Sync.uploadFile(cur, f.name, f.blob);
      pdfStatus.replaceChildren(h('div', {}, `✓ "${f.name}" נשמר בגוגל דרייב בתיקייה "${where.path}".`),
        h('a', { href: 'https://drive.google.com/drive/folders/' + where.folderId, target: '_blank', rel: 'noopener', class: 'btn' }, 'פתח את התיקייה בגוגל דרייב'));
    }, pdfStatus);
    const yaalaStatus = h('div', { class: 'small muted', role: 'status' });
    const yaalaAction = (e, drive) => busy(e.currentTarget, async () => {
      if (drive && !odOn) { toast('צריך לחבר את גוגל דרייב בהגדרות', 4000); return; }
      await saveNow();
      const say = m => { yaalaStatus.textContent = m; };
      say('בודק ייעוד באקסל שבגוגל דרייב…');
      await Sync.pullStatus(cur).catch(() => null);
      say('מכין את האקסל ליעלה…');
      const f = await buildYaalaFile(cur);
      const skip = f.skipped ? ` ${f.skipped} עצים בלי מין לא נכנסו.` : '';
      if (!drive) { await deliver(f.blob, f.name); say(`✓ הורד: "${f.name}" (${f.count} עצים).` + skip); return; }
      say('מעלה לגוגל דרייב…');
      const where = await Sync.uploadFile(cur, f.name, f.blob);
      yaalaStatus.replaceChildren(h('div', {}, `✓ "${f.name}" (${f.count} עצים) נשמר בגוגל דרייב בתיקייה "${where.path}".` + skip),
        h('a', { href: 'https://drive.google.com/drive/folders/' + where.folderId, target: '_blank', rel: 'noopener', class: 'btn' }, 'פתח את התיקייה בגוגל דרייב'));
    }, yaalaStatus);
    const hm = t => new Date(t).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    body.append(h('div', { class: 'stack', style: 'max-width:820px;margin:0 auto' },
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'סיכום'),
        h('div', {}, `${n} עצים · ` + ['גבוה מאוד', 'גבוה', 'בינונית', 'נמוכה'].map(k => `${k}: ${byCat(k)}`).join(' · ')),
        h('div', {}, `סה"כ שווי עצים: ₪${Math.round(totalP).toLocaleString('he-IL')}`),
        (() => { const cnt = k => cur.trees.filter(t => Core.hasContent(t) && !t.ref && Construction.statusOf(t, Construction.settingsOf(cur)) === k).length;
          return h('div', {}, 'ייעוד: ' + Construction.STATUSES.map(x => `${x.key}: ${cnt(x.key)}`).concat(`בלי ייעוד: ${cnt('')}`).join(' · ')); })(),
        h('div', { class: 'muted small' }, 'הייעוד נכתב לעמודה BC (סטטוס מוצע) באקסל שבגוגל דרייב, ומשם מתעדכנים אזור השורשים, הטבלה המסכמת והצבעים ב-BricsCAD. שינוי באקסל או ב-BricsCAD חוזר לאפליקציה תוך כמה שניות כשהסקר פתוח.')),
      odOn ? xlLinkCard(cur) : null,
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'סיום סקר'),
        noPhotoBox(cur),
        // ori (1.112.0): בלי אקסל ו-PDF בסיום, רק הסימונים על המדידה. אקסל או PDF: "הורדת קבצים" למטה
        cur.finished ? h('div', { class: 'okbox' }, `✓ הסקר הסתיים ב-${hm(cur.finishedAt)}.` + (cur.odMarksAt ? ' קובץ הסימונים (DXF) בגוגל דרייב.' : ''))
          : cur.finishPending ? h('div', { class: 'small' }, photosLeft ? `⟳ מעלה ${photosLeft} תמונות חדשות או שצוירו מחדש, ואז את קובץ הסימונים…` : '⟳ מעדכן את קובץ הסימונים…')
          : h('div', { class: 'muted small' }, 'מעלה רק מה שהשתנה: תמונה עולה פעם אחת, ובסיום נוסף עולות רק תמונות חדשות או שצוירו מחדש. מעדכן את הסימונים על המדידה (DXF, להעתקה לשרטוט ב-BricsCAD) במקום שבו הקובץ נמצא בגוגל דרייב (בסיום הראשון נוצר בתיקיית הסקר), ומפנה את התמונות מהטאבלט. אקסל או PDF: מ"הורדת קבצים" למטה.'),
        h('div', { class: 'small' }, photosLeft ? `📷 ${photosLeft} תמונות עוד לא בגוגל דרייב (חדשות או שצוירו מחדש). שאר התמונות לא יעלו שוב.` : '📷 כל התמונות כבר בגוגל דרייב: בסיום לא תעלה אף תמונה.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary big', onclick: async () => {
            if (!odOn) { toast('צריך לחבר את גוגל דרייב בהגדרות', 4000); return; }
            if ((warns.length || completenessGroups(cur).length) && !confirm('יש פרטים חסרים (ראה בתיבה האדומה וב"בדיקה לפני הפקה" למטה). לסיים בכל זאת?')) return;
            cur.finishPending = true; cur.finished = false;
            await saveNow(); Sync.finishNow(cur.id); go(`#/s/${cur.id}/export`);
            toast(Sync.state.offline ? 'אין קליטה. יעלה לבד כשהקליטה תחזור' : 'מעלה לגוגל דרייב…', 3000);
          } }, cur.finished ? '✔ סיים שוב (אחרי עריכה)' : '✔ סיום סקר'),
          // (1.276, ori) אחרי שינוי פרטים (ייעוד וכו'): רק קובץ הסימונים, בלי תמונות ובלי לסיים שוב
          hasMarks ? h('button', { class: 'btn big', onclick: e => busy(e.currentTarget, async () => {
            if (!odOn) throw new Error('צריך לחבר את גוגל דרייב בהגדרות');
            await saveNow();
            marksStatus.textContent = 'מעדכן את קובץ הסימונים בגוגל דרייב…';
            const r = await Sync.updateMarks(cur.id);
            marksStatus.textContent = (r.created ? '✓ קובץ הסימונים נשמר בתיקיית הסקר בגוגל דרייב.' : `✓ קובץ הסימונים עודכן בגוגל דרייב${r.updated > 1 ? ` (${r.updated} עותקים)` : ''}.`)
              + (r.kept ? ` ${r.kept} עותקים ששונו ב-BricsCAD לא נדרסו.` : '') + ' גם TREES ב-BricsCAD יצייר לפי השינויים.';
          }, marksStatus) }, '🔄 עדכן רק את קובץ הסימונים') : null),
        marksStatus),
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'הורדת קבצים'),
        h('div', { class: 'muted small' }, 'התבנית "סקר עצים להיתר בניה" עם כל העצים וההגדרות, והנוסחאות שלה מחשבות את השאר. אפשר לבחור באחת משתי הדרכים:'),
        // אפשרות 1: אקסל אחד עם התמונות בנספח
        h('div', { class: 'card stack', style: 'background:var(--surface-2)' },
          h('b', {}, '1. אקסל עם התמונות'),
          h('div', { class: 'muted small' }, 'קובץ אחד: הטבלאות, ובנספח התמונות שסומנו לדוח ליד מספר העץ.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary big', onclick: e => busy(e.currentTarget, async () => {
              await saveNow();
              status.textContent = 'מכין את האקסל…';
              // רק הגרסה הנקייה (בלי "לא להתייחסות")
              for (const [v, suf] of refSets(cur)) {
                const withPhotos = Object.assign({}, v, { cset: Object.assign({}, Construction.settingsOf(cur), { embedPhotos: true }) });
                const r = await buildReport(withPhotos);
                await deliver(r.blob, suf ? refName(r.name) : r.name);
              }
              status.textContent = '✓ האקסל עם התמונות הורד.';
              if (odOn) { status.textContent += ' מעלה לגוגל דרייב…'; await Sync.uploadReport(cur); status.textContent = '✓ האקסל עם התמונות הורד ונשמר גם בגוגל דרייב.'; }
            }) }, 'הורד אקסל עם התמונות')),
          status),
        // אפשרות 2: אקסל של הטבלאות + PDF של התמונות
        h('div', { class: 'card stack', style: 'background:var(--surface-2)' },
          h('b', {}, '2. אקסל בלי תמונות, ו-PDF של התמונות בנפרד'),
          h('div', { class: 'muted small' }, 'כל קובץ לבד: האקסל בלי התמונות, או PDF של התמונות שסומנו לדוח (6 בעמוד, עם מספר העץ מעל כל תמונה).'),
          // כל קובץ לבד (לפי ori: שלא יהיו תלויים אחד בשני)
          h('div', { class: 'row' },
            h('button', { class: 'btn primary big', onclick: e => splitAction(e, 'xlsx', false) }, 'הורד אקסל בלי תמונות'),
            h('button', { class: 'btn primary big', onclick: e => splitAction(e, 'pdf', false) }, 'הורד PDF תמונות')),
          h('div', { class: 'row' },
            h('button', { class: 'btn big', onclick: e => splitAction(e, 'xlsx', true) }, 'שמור אקסל בגוגל דרייב'),
            h('button', { class: 'btn big', onclick: e => splitAction(e, 'pdf', true) }, 'שמור PDF בגוגל דרייב')),
          splitStatus),
        // אפשרות 3: דוח PDF מלא, כמו ה-PDF שמפיקים מהאקסל (1.82.0)
        h('div', { class: 'card stack', style: 'background:var(--surface-2)' },
          h('b', {}, '3. דוח PDF, עם התמונות או בלי'),
          h('div', { class: 'muted small' }, 'כמו ה-PDF מהאקסל: טבלת הסקר, ערכיות העצים, טבלת מידע מרכזת עם הייעוד, טבלת הסטאטוס, ונספח התמונות. "בלי תמונות" = אותו דוח בלי נספח התמונות.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary big', onclick: e => fullPdfAction(e, false) }, 'הורד PDF מלא'),
            h('button', { class: 'btn primary big', onclick: e => fullPdfAction(e, false, true) }, 'הורד PDF בלי תמונות')),
          h('div', { class: 'row' },
            h('button', { class: 'btn big', onclick: e => fullPdfAction(e, true) }, 'שמור PDF מלא בגוגל דרייב'),
            h('button', { class: 'btn big', onclick: e => fullPdfAction(e, true, true) }, 'שמור PDF בלי תמונות בגוגל דרייב')),
          pdfStatus),
        // אפשרות 4: אקסל לטעינת העצים במערכת יעלה, כמו "טעינת עצים למערכת יעלה" בתוכנה במחשב (1.86.0)
        h('div', { class: 'card stack', style: 'background:var(--surface-2)' },
          h('b', {}, '4. אקסל למערכת יעלה'),
          h('div', { class: 'muted small' }, 'תבנית הטעינה של מערכת יעלה ("טבלת סקר עצים - גרסה 12.25") עם כל העצים: מספר, כמות, מין, גובה, גזעים, ניקוד, אזור שורשים, הערות וייעוד. כמו "טעינת עצים למערכת יעלה" בתוכנה במחשב.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary big', onclick: e => yaalaAction(e, false) }, 'הורד אקסל ליעלה'),
            h('button', { class: 'btn big', onclick: e => yaalaAction(e, true) }, 'שמור בגוגל דרייב')),
          yaalaStatus),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => exportZip(status) }, 'כל התמונות בקובץ ZIP'))),
      cur.plan || cur.trees.some(t => t.px != null) ? h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'עדכון המדידה ב-BricsCAD'),
        h('div', { class: 'small' }, `${cur.trees.filter(t => t.px != null).length} עצים סומנו על המדידה${(cur.planPolys || []).length ? `, ${cur.planPolys.length} תחומים` : ''}.`),
        // ori (1.112.4): בלי אקסל. ה-DXF צריך רק פעם אחת, ואחר כך TREES מתעדכן מקובץ הנתונים (סקרי עצים/bricscad_data)
        h('ol', { class: 'small', style: 'margin:0;padding-inline-start:20px;line-height:1.7' },
          h('li', {}, '"סיום סקר" שומר בתיקיית הסקר ב"סקרי עצים" את "סימונים במדידה.dxf". אפשר להעביר אותו לכל מקום: כל סיום נוסף, או "🔄 עדכן רק את קובץ הסימונים", מעדכן אותו במקום שבו הוא נמצא (גם עותקים באותו שם), ולא נוגע בעותק ששמרת ב-BricsCAD.'),
          h('li', {}, 'מעתיקים את הסימונים מה-DXF לשרטוט ב-BricsCAD ומקלידים TREES.'),
          h('li', {}, 'מאז כל שינוי באפליקציה (גם מהטאבלט) מגיע לשרטוט: TREES מצייר מחדש לפי האפליקציה.')),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: e => busy(e.currentTarget, async () => {
            await saveNow();
            const f = (await planFiles(cur)).find(x => x.marks);
            if (!f) throw new Error('אין סימונים על המדידה');
            await deliver(f.blob, f.name);
            status.textContent = '✓ קובץ הסימונים הורד.';
          }) }, 'הורד קובץ סימונים (DXF)'),
          h('a', { class: 'btn', href: 'tools/bricscad/trees.lsp', download: 'trees.lsp' }, 'הורד את trees.lsp'))) : null,
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'שכבת GIS'),
        h('div', { class: 'muted small' }, `${cur.trees.filter(t => t.lat != null).length} עצים עם נ"צ.`),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => deliver(new Blob([Gis.geojson([cur])], { type: 'application/geo+json' }), fileBase() + '.geojson') }, 'GeoJSON'),
          h('button', { class: 'btn', onclick: () => deliver(new Blob([Gis.kml([cur], cur.site)], { type: 'application/vnd.google-earth.kml+xml' }), fileBase() + '.kml') }, 'KML'),
          h('button', { class: 'btn primary', onclick: e => busy(e.currentTarget, async () => {
            await saveNow();
            status.textContent = 'מכין מפה…';
            status.textContent = await shareMap([cur], cur.site || 'סקר עצים');
          }) }, '🗺 מפת עצים לשיתוף'))),
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'בדיקה לפני הפקה'),
        warns.length ? h('ul', { class: 'warn-list' }, warns.map(w => h('li', {}, w))) : h('div', { class: 'okbox' }, 'הכול מלא.'))));
  }

  async function templateBytes() {
    const res = await fetch('template/survey.xltm');
    if (!res.ok) throw new Error('לא נמצאה התבנית');
    return Sig.patch(new Uint8Array(await res.arrayBuffer()));
  }

  // החלפות בשם הקובץ מהרשימה (s.nameRepl): גנ"י -> גן. גרשיים וגרש מכל סוג נחשבים זהים
  function nameRepl(s, text) {
    for (const x of (s.nameRepl || [])) {
      if (!x || !x.from) continue;
      const re = x.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/["״”“]/g, '["״”“]').replace(/['׳’]/g, "['׳’]");
      text = text.replace(new RegExp(re, 'g'), x.to || '');
    }
    return text.replace(/\s+/g, ' ').trim();
  }
  function fileBase(s) {
    s = s || cur;
    // שני סקרים עם אותו שם ותאריך (באותה תיקיית פרויקט) מקבלים שמות קבצים שונים
    const k = (s.odFolderK || 1) > 1 ? ' - ' + s.odFolderK : '';
    // סקר לבנייה (ori, 1.66): שם הקובץ הוא רק הכתובת, למשל "הרב קוק 82 קרית מוצקין"
    // בלי פסיק בין הרחוב לעיר (ori, 1.67.4)
    if (Construction.isConstruction(s)) return safeName(`${[s.street, s.city].map(x => (x || '').trim()).filter(Boolean).join(' ') || (s.site || '').replace(/,/g, ' ') || 'סקר עצים לבנייה'}${k}`);
    // סקר בטיחות (כללים של ori):
    // עריכה של קובץ מהארכיון / סקר ישן שיובא: אותו שם כמו בדרייב
    const orig = (s.source && s.source.file) || (s.imported && s.odSrcName);
    if (orig) return safeName(orig.replace(/\.xls[xm]?$/i, ''));
    const proj = s.project || '';
    // ויצו: סמל_התאריך בעוד שנה מיום הסקר_26
    // (1.184) כלל השם מהכישור של הרשימה שממנה נפתח הסקר (s.nameRule). בלי כישור: לפי שם הפרויקט
    const nr = s.nameRule || '';
    if ((nr === 'wizo' || (!nr && /ויצ"?ו/.test(proj))) && s.code) {
      const d = new Date((s.date || today()) + 'T12:00'); d.setFullYear(d.getFullYear() + 1);
      return safeName(`${s.code}_${d.getFullYear()}_${String(d.getMonth() + 1).padStart(2, '0')}_${String(d.getDate()).padStart(2, '0')}_26`) + k;
    }
    // ירושלים: סמל מוסד, שם מוסד וכתובת בלי עיר. אחרים: שם מוסד, כתובת ועיר
    const parts = (nr === 'jlm' || (!nr && /ירושלים/.test(proj)) ? [s.code, s.siteName, s.street] : [s.siteName, s.street, s.city]).map(Core.oneLine);
    return safeName(nameRepl(s, parts.filter(Boolean).join(' ')) || s.site || 'סקר בטיחות עצים') + k;
  }

  // (1.292, ori) שם קובץ הדוח של הסקר (PDF / אקסל): "תקין" לפני השם כשכל המוסד תקין. s.odOkName = הסקר ברשימה
  // שהכישור שלה מדליק את זה (כלל okMark, נקבע ב-okNameToSurveys ב-wl-same.js). fileBase = השם בלי הסימון
  function reportBase(s) {
    const b = fileBase(s);
    return s.odOkName && !Construction.isConstruction(s) && Reports.siteState(s) === Core.OK && !b.startsWith(Core.OK + ' ') ? Core.OK + ' ' + b : b;
  }

  async function deliver(blob, name) {
    const file = new File([blob], shareName(name), { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && await DB.getKV('shareFiles', false)) {
      try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  // עצים ותחומים "לא להתייחסות": נשמרים בסקר לגיבוי. בהפקה יוצאת רק הגרסה הנקייה (v1.71.0)
  const hasRef = s => (s.trees || []).some(t => t.ref) || (s.planPolys || []).some(p => p.ref);
  function reportView(s) {
    if (!hasRef(s) || s.inclRef === true) return s;
    return Object.assign({}, s, { trees: s.trees.filter(t => !t.ref), planPolys: (s.planPolys || []).filter(p => !p.ref) });
  }
  // גרסה להפקה: רק הנקייה (עצים "לא להתייחסות" לא נכנסים לקבצים)
  function refName(name) { return name.replace(/(\.[^.]+)$/, ' - ' + REF_SUFFIX + '$1'); }
  function refSets(s) {
    const clean = [Object.assign({}, s, { inclRef: false }), ''];
    // ori (v1.71.0): רק הגרסה הנקייה. "לא להתייחסות" נשמרים בסקר באפליקציה בלבד, בלי קובץ "כולל לא להתייחסות"
    return [clean];
  }

  // סקר לבנייה עם מדידה: קובץ המדידה המקורי וקובץ DXF של הסימונים, לתיקיית הסקר בגוגל דרייב ב"סיום סקר"
  async function planFiles(s) {
    if (!s || !Construction.isConstruction(s)) return [];
    const out = [];
    // (1.293.1) סימונים יש גם בלי קובץ מדידה במכשיר (סקר ששוחזר מגיבוי עם מיקומי עצים)
    const o = s.plan && (await DB.getPhoto('plandwg:' + s.plan.id).catch(() => null) || (s.plan.src && await DB.getPhoto('plandwg:' + s.plan.src).catch(() => null))); // דף נוסף: הקובץ של הדף הראשון
    if (o && o.blob) out.push({ name: s.plan.file || o.name || 'מדידה.dwg', blob: o.blob });
    // סימונים נקיים בלבד (בלי "לא להתייחסות")
    const dxf = (v, suffix) => { if (v.trees.some(t => t.px != null) || (v.planPolys || []).length || v.planBound)
      out.push({ marks: true, name: fileBase(s) + ' - סימונים במדידה' + suffix + '.dxf', blob: new Blob([Plan.markupDxf(v)], { type: 'application/dxf' }) }); };
    dxf(reportView(Object.assign({}, s, { inclRef: false })), '');
    return out;
  }

  // בונה את קובץ האקסל של סקר (משמש גם להורדה וגם לגוגל דרייב)
  async function buildReport(s) {
    // סקר לבנייה: קודם הייעוד שאולי שונה באקסל שבגוגל דרייב או ב-BricsCAD (עד כמה שניות)
    if (Construction.isConstruction(s) && s.id) { const live = (cur && cur.id === s.id) ? cur : s; await Sync.pullStatus(live).catch(() => null); }
    s = reportView(s);
    if (Construction.isConstruction(s)) {
      const res = await fetch('template/construction.xltm');
      if (!res.ok) throw new Error('לא נמצאה תבנית סקר הבנייה');
      const bytes = await Construction.buildWorkbook(await Sig.patch(new Uint8Array(await res.arrayBuffer())), s, async id => {
        // נחתכת ליחס של תא התמונה בנספח (כמו בסקר יציבות), כדי שתמונה 3:4 תמלא את התא כמו תמונה 9:16.
        // (ori) גודל לפי התא: התא בנספח בגובה ~7.7 ס"מ, 900 פיקסלים = ~300 נקודות לאינץ' (חד בהדפסה ובהגדלה). היה 2000 ו-0.9
        const b = await photoBlob(s, id);
        return b && ((await ReportPrint.shrink(b, 900, Construction.PHOTO_ASPECT, 0.8).catch(() => null)) || b);
      });
      return { blob: new Blob([bytes], { type: 'application/vnd.ms-excel.sheet.macroEnabled.12' }), name: fileBase(s) + '.xlsm', placed: 0 };
    }
    const r = await SurveyExcel.buildWorkbook(await templateBytes(), s, async (id, aspect) => {
      const p = await DB.getPhoto(id);
      let blob = await photoBlob(s, id);
      if (!blob) return null;
      // נחתכת ליחס של התא בנספח, כדי שכל התמונות ימלאו את התא באותה צורה
      if (aspect) blob = (await ReportPrint.shrink(blob, 2000, aspect, 0.9).catch(() => null)) || blob;
      return { blob, w: p && p.w, h: p && p.h };
    }, { embedPhotos: true });
    return { blob: new Blob([r.bytes], { type: 'application/vnd.ms-excel.sheet.macroEnabled.12' }), name: reportBase(s) + '.xlsm', placed: r.placed };
  }

  // סקר לבנייה, טבלאות ותמונות בנפרד: אקסל בלי תמונות + PDF של התמונות שסומנו לדוח (באותו סדר ובאותן תוויות כמו בנספח באקסל)
  async function buildTablesFile(s, say) {
    s = reportView(s);
    say('מכין את האקסל בלי התמונות…');
    const res = await fetch('template/construction.xltm');
    if (!res.ok) throw new Error('לא נמצאה תבנית סקר הבנייה');
    const noPhotos = Object.assign({}, s, { cset: Object.assign({}, Construction.settingsOf(s), { embedPhotos: false }) });
    const bytes = await Construction.buildWorkbook(await Sig.patch(new Uint8Array(await res.arrayBuffer())), noPhotos, () => null);
    return { name: fileBase(s) + ' - טבלאות.xlsm', blob: new Blob([bytes], { type: 'application/vnd.ms-excel.sheet.macroEnabled.12' }) };
  }
  // PDF של התמונות שסומנו לדוח (באותו סדר ובאותן תוויות כמו בנספח באקסל). null כשאין תמונות
  async function buildPhotosPdfFile(s, say) {
    s = reportView(s);
    const items = Construction.photoSlots(s.trees).map(sl => ({ label: sl.label, id: sl.photo.id }));
    if (!items.length) return null;
    const pdf = await ReportPrint.photosPdf(items, id => photoBlob(s, id), (i, n) => say(`מכין PDF של התמונות… ${i}/${n}`));
    // שם הקובץ לפי ori: "תמונות" ושם הפרויקט (הכתובת של הסקר)
    return { name: safeName(`תמונות - ${s.site || s.project || 'סקר עצים לבנייה'}`) + '.pdf', blob: pdf };
  }

  // סקר לבנייה: אקסל לטעינה במערכת יעלה (בלי "לא להתייחסות"). השם כמו בתוכנה במחשב: "טעינת עצים <שם הסקר>.xlsx"
  async function buildYaalaFile(s) {
    const v = reportView(Object.assign({}, s, { inclRef: false }));
    const res = await fetch('template/yaala.xlsx');
    if (!res.ok) throw new Error('לא נמצאה תבנית יעלה');
    const r = await Construction.buildYaala(new Uint8Array(await res.arrayBuffer()), v);
    return { blob: new Blob([r.bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name: 'טעינת עצים ' + fileBase(s) + '.xlsx', count: r.count, skipped: r.skipped };
  }

  // סקר לבנייה: דוח PDF מלא (טבלאות + נספח תמונות), באותו שם כמו האקסל.
  // bare = בלי נספח התמונות, בשם נפרד כדי שלא ידרוס את המלא בגוגל דרייב
  async function buildFullPdf(s, say, bare) {
    const v = reportView(Object.assign({}, s, { inclRef: false }));
    const r = await ConstructionPdf.build(v, bare ? null : id => photoBlob(s, id), say);
    return { blob: r.blob, name: fileBase(s) + (bare ? ' - בלי תמונות' : '') + '.pdf', pages: r.pages };
  }

  // דוח PDF (אותו שם כמו האקסל, כדי שיופיעו אחד ליד השני בגוגל דרייב)
  async function buildPdf(s, onProgress, noSave) {
    if (Construction.isConstruction(s)) return null; // בסקר לבנייה יש רק אקסל
    const r = await ReportPrint.toPdf(reportView(s), id => photoBlob(s, id), onProgress);
    const pdf = { blob: r.blob, name: reportBase(s) + '.pdf', pages: r.pages, html: r.html };
    // ה-PDF האחרון של כל סקר נשמר בטאבלט, כדי שאפשר יהיה לפתוח ולשלוח אותו מתוך האפליקציה
    if (!noSave && (!s.inclRef || !hasRef(s))) try { await DB.setKV('pdf:' + s.id, Object.assign({ at: Date.now(), hash: Sync.hashSurvey(s) }, pdf)); pdfChanged(s.id); } catch (_) {}
    return pdf;
  }
  // דוח תקינות (לפי ori, 2026-11-12): מכתב אישור של עמוד אחד כמו באקסל "אישור תקינות" — בלי טבלת עצים, בלי מקרא ובלי נספח תמונות.
  // לא נשמר ב-'pdf:' ולא עולה לענן, והסקר עצמו לא משתנה
  async function buildCleanPdf(s, onProgress) {
    const v = reportView(Object.assign({}, s, { inclRef: false }));
    const r = await ReportPrint.toPdf(Object.assign({}, v, { trees: [] }), id => photoBlob(s, id), onProgress);
    return { blob: r.blob, name: fileBase(s) + ' - דוח תקינות.pdf', pages: r.pages, html: r.html };
  }
  const pdfListeners = new Set();
  function pdfChanged(id) { for (const f of [...pdfListeners]) f(id); }

  // ---------- צפייה ב-PDF ושליחה ----------
  // מייל / וואטסאפ: אתר לא יכול לצרף קובץ ישירות למייל או לוואטסאפ, אז נפתח חלון השיתוף של אנדרואיד עם הקובץ מצורף,
  // ובוחרים בו את Gmail או את וואטסאפ. את הבחירה האחרונה אנדרואיד מציג ראשונה
  // לפי ori: נושא = "סקר עצים <השנה שבה נשלח> <שם הגן> <כתובת> <עיר>", בגוף: שורה ריקה ואז "רצ"ב סקר עצים וחשבונית לתשלום".
  // כמה סקרים: "סקרי עצים <שנה> <מקום>, <מקום>…", ובגוף רשימת המקומות
  function whereOf(s) {
    const place = Core.placeOf(s);
    return [s.siteName, s.street, s.city].map(Core.oneLine).filter(Boolean).join(' ') || [place.name, place.address].filter(Boolean).join(' ') || s.site || '';
  }
  function mailText(surveys) {
    const y = new Date().getFullYear();
    if (surveys.length === 1) return { subject: `סקר עצים ${y} ${whereOf(surveys[0])}`.trim(), body: '\nרצ"ב סקר עצים וחשבונית לתשלום' };
    const ws = surveys.map(whereOf).filter(Boolean);
    const head = ws.length > 3 ? ws.slice(0, 2).join(', ') + ` ועוד ${ws.length - 2}` : ws.join(', ');
    return { subject: `סקרי עצים ${y} ${head}`.trim(), body: '\nרצ"ב סקרי עצים וחשבוניות לתשלום:\n' + ws.map(w => '- ' + w).join('\n') };
  }
  async function sharePdf(s, pdf, via) {
    const file = new File([pdf.blob], shareName(pdf.name), { type: 'application/pdf' });
    const { subject, body } = mailText([s]);
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      // בוואטסאפ אין נושא, אז הנושא נכנס כשורה ראשונה בהודעה
      const data = { files: [file], title: subject, text: via === 'mail' ? body : subject + '\n' + body };
      try { await navigator.share(data); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    // אין שיתוף קבצים בדפדפן הזה: מורידים את הקובץ, ובמייל פותחים הודעה חדשה עם נושא (את הקובץ מצרפים מההורדות)
    downloadFile(pdf.blob, pdf.name);
    if (via === 'mail') location.href = 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    toast('הקובץ הורד. צרף אותו מתיקיית ההורדות.', 5000);
  }
  // שיתוף כמה קבצים יחד בחלון השיתוף של אנדרואיד (או הורדה, כשאין שיתוף קבצים)
  async function shareFilesTogether(files, subject, body) {
    if (navigator.canShare && navigator.canShare({ files })) {
      try { await navigator.share({ files, title: subject, text: body }); return true; }
      catch (e) { if (e.name === 'AbortError') return true; if (e.name !== 'NotAllowedError') throw e; return false; }
    }
    for (const f of files) downloadFile(f, f.name);
    location.href = 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    toast('הקבצים הורדו. צרף אותם מתיקיית ההורדות.', 5000);
    return true;
  }

  // ה-PDF של סקר לשליחה: השמור בטאבלט אם הסקר לא השתנה, אחרת מגוגל דרייב, ואם אין שם, מפיקים מחדש
  async function savedPdf(s) {
    const clean = refSets(s)[0][0], last = await DB.getKV('pdf:' + s.id, null);
    return last && last.blob && (last.hash === Sync.hashSurvey(clean) || last.hash === Sync.hashSurvey(s)) ? Object.assign({}, last, { name: reportBase(clean) + '.pdf' }) : null;
  }
  // dirs: Map משותף להורדה של הרבה סקרים (surveyPdfs ב-app-bulk.js), ראה Sync.cloudPdf
  async function drivePdf(s, dirs) {
    const clean = refSets(s)[0][0], name = reportBase(clean) + '.pdf', plain = fileBase(clean) + '.pdf';
    const b = await Sync.cloudPdf(s, name, dirs) || (name !== plain ? await Sync.cloudPdf(s, plain, dirs) : null); // קובץ שעלה לפני הסימון "תקין"
    return b && b.size ? { blob: new Blob([b], { type: 'application/pdf' }), name } : null;
  }
  async function pdfForSend(s, say) {
    const last = await savedPdf(s);
    if (last) return last;
    say('מוריד מגוגל דרייב…');
    return await drivePdf(s) || buildPdf(refSets(s)[0][0], (i, n) => say(`מפיק PDF… ${i}/${n}`));
  }

  // ---------- PDF אחד לכמה סקרים (1.175, ori) ----------
  // מתוך רשימת עבודה: הסקרים שנבחרו, אחד אחרי השני, בקובץ PDF אחד. גם סקר שלא נעשה לו "סיום סקר".
  // לכל סקר: ה-PDF השמור אם הסקר לא השתנה, אחרת מגוגל דרייב, אחרת מופק מחדש (כמו בשליחה). סקר לבנייה: ה-PDF המלא
  // ready = התוצאה של surveyPdfs (app-bulk.js), כשה-PDF של כל סקר כבר הוכן
  async function combinedPdf(surveys, name, say, ready) {
    say = say || (() => {});
    ready = ready || await surveyPdfs(surveys, say);
    await PdfVec.loadLibs();
    const { PDFDocument } = window.PDFLib;
    const out = await PDFDocument.create();
    const html = [], failed = [], used = [];
    let allHtml = true;
    for (let i = 0; i < surveys.length; i++) {
      const s = surveys[i], tag = `${i + 1}/${surveys.length} ${s.siteName || s.site || ''}`.trim();
      try {
        say(`מאחד ${tag}…`);
        const { pdf, err } = ready.get(s.id) || {};
        if (!pdf) throw new Error(err || 'אין PDF');
        const src = await PDFDocument.load(new Uint8Array(await pdf.blob.arrayBuffer()), { ignoreEncryption: true });
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach(pg => out.addPage(pg));
        if (Array.isArray(pdf.html) && pdf.html.length === pages.length) html.push(...pdf.html); else allHtml = false;
        used.push(s);
      } catch (e) { failed.push({ s, err: (e && e.message) || String(e) }); }
    }
    if (!used.length) return { failed };
    say('מאחד לקובץ אחד…');
    // פס התחתית, הלוגו ורקע העמוד של כל סקר נשמרים פעם אחת בקובץ המאוחד
    await PdfVec.compact(out);
    const bytes = await out.save();
    return { blob: new Blob([bytes], { type: 'application/pdf' }), name: safeName(name || 'סקרי עצים') + '.pdf', pages: out.getPageCount(), html: allHtml ? html : null, surveys: used, failed };
  }
  // צפייה ב-PDF המאוחד: תמיד בתוך האפליקציה (ori, 1.177). כשיש את עמודי ה-HTML — כמו אחרי סיום סקר,
  // אחרת (PDF מגוגל דרייב / סקר לבנייה) העמודים מצוירים מתוך הקובץ עצמו (pdf.js), בלי לפתוח אפליקציה חיצונית
  function viewCombined(pdf) {
    const share = async () => {
      const file = new File([pdf.blob], shareName(pdf.name), { type: 'application/pdf' });
      const { subject, body } = mailText(pdf.surveys);
      if (!(await shareFilesTogether([file], subject, body))) downloadFile(pdf.blob, pdf.name);
    };
    const view = pdf.html ? PdfVec.view(pdf.html, { rootId: 'printRoot' }) : null;
    const pages = view ? null : h('div', { class: 'pdfv-pages', style: '--z:1' });
    const close = () => { ov.remove(); if (view) view.cleanup(); window.removeEventListener('hashchange', close); };
    window.addEventListener('hashchange', close);
    const ov = h('div', { class: 'pdfv' },
      h('div', { class: 'annot-bar' },
        h('button', { class: 'txt', onclick: close }, 'סגור'),
        h('span', { class: 'sp pdfv-title' }, `${pdf.surveys.length} סקרים · ${pdf.pages} עמודים`),
        h('button', { class: 'txt', onclick: share }, '✉ שליחה'),
        h('button', { class: 'txt', title: 'הורדה', 'aria-label': 'הורדה', onclick: () => downloadFile(pdf.blob, pdf.name) }, '⬇')),
      view || pages);
    document.body.append(ov);
    if (pages) {
      const wait = h('div', { class: 'small', style: 'color:#fff' }, 'טוען עמודים…');
      pages.append(wait);
      ListDocs.showPdf(pages, pdf.blob, h).then(() => wait.remove())
        .catch(e => { wait.textContent = '⚠ ' + ((e && e.message) || e); });
    }
  }

  // ---------- שליחת כמה סקרים במייל אחד ----------
  async function renderMultiSend(pre) {
    const app = $('#app');
    const msg = h('div', { class: 'muted small', role: 'status' });
    const status = h('div', { class: 'small', role: 'status' });
    const q = h('input', { class: 'in', type: 'search', placeholder: 'סינון: סמל, שם, רחוב, עיר, פרויקט' });
    const list = h('div', { class: 'stack' });
    const picked = h('div', { class: 'small' });
    const sel = new Set(pre ? [pre] : []);
    let entries = [];
    const btnMail = h('button', { class: 'btn primary big', disabled: true }, '✉ שליחה במייל');
    app.replaceChildren(bar('שליחת כמה סקרים', pre ? '#/s/' + encodeURIComponent(pre) + '/export' : '#/'), h('main', { class: 'stack', style: 'max-width:820px;margin:0 auto' },
      h('div', { class: 'card stack' },
        h('div', { class: 'small' }, 'בחר את הסקרים ששולחים לאותו אדם. ה-PDF של כל סקר מצורף לאותו מייל (סקרי בנייה לא נכללים, יש בהם רק אקסל).'),
        picked, h('div', { class: 'row' }, btnMail), status),
      q, msg, list));
    const hay = e => [e.code, e.siteName, e.street, e.city, e.project, e.site].join(' ').toLowerCase();
    const byId = new Map();
    const upd = () => {
      btnMail.disabled = !sel.size;
      picked.replaceChildren(...(sel.size ? [h('b', {}, `נבחרו ${sel.size}: `), [...sel].map(id => byId.get(id)).filter(Boolean).map(e => e.siteName || e.site || 'סקר ללא שם').join(' · ')] : ['עוד לא נבחרו סקרים']));
    };
    const LIMIT = 80;
    const draw = () => {
      const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const shown = entries.filter(e => sel.has(e.id) || words.every(w => hay(e).includes(w)));
      const more = shown.length - LIMIT;
      list.replaceChildren(...shown.slice(0, LIMIT).map(e => h('label', { class: 'card row', style: 'gap:12px;align-items:flex-start;cursor:pointer' },
        h('input', { type: 'checkbox', checked: sel.has(e.id), style: 'width:24px;height:24px;flex:none', onchange: ev => { ev.target.checked ? sel.add(e.id) : sel.delete(e.id); upd(); } }),
        h('span', {}, h('b', {}, e.siteName || e.site || 'סקר ללא שם'), h('br'),
          h('span', { class: 'muted small' }, [e.project, e.code ? 'סמל ' + e.code : null, [e.street, e.city].filter(Boolean).join(', '), fmtDate(e.date), `${e.trees || 0} עצים`].filter(Boolean).join(' · '))))),
        more > 0 ? h('div', { class: 'muted small', style: 'text-align:center' }, `ועוד ${more} סקרים. הקלד בסינון כדי למצוא סקר.`) : '');
      upd();
    };
    q.addEventListener('input', draw);
    msg.textContent = 'טוען…';
    // הסקרים שבטאבלט, ובנוסף כל הסקרים שבענן
    const local = await DB.allSurveys();
    let cloud = [];
    if (await OD.connected() && navigator.onLine) {
      try { cloud = await Sync.cloudIndex(); } catch (e) { msg.textContent = 'הטעינה מהענן נכשלה (' + e.message + '). מוצגים רק הסקרים שבטאבלט.'; }
    }
    for (const e of cloud) if (!e.deleted) byId.set(e.id, e);
    for (const s of local) {
      if (s.deleted) { byId.delete(s.id); continue; }
      byId.set(s.id, Object.assign({}, byId.get(s.id) || {}, { id: s.id, project: s.project, code: s.code, siteName: s.siteName || s.site, street: s.street, city: s.city, site: s.site, date: s.date, type: Construction.typeOf(s), trees: s.trees.filter(Core.hasContent).length, updated: s.updated }));
    }
    for (const [id, e] of byId) if (e.type === 'construction') byId.delete(id);
    entries = [...byId.values()].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updated || 0) - (a.updated || 0));
    if (!/נכשלה/.test(msg.textContent)) msg.textContent = entries.length ? '' : 'אין סקרים.';
    draw();

    async function prepare() {
      const out = [];
      let i = 0;
      for (const id of sel) {
        const e = byId.get(id); i++;
        const label = e.siteName || e.site || 'סקר';
        const say = t => { status.textContent = `${i}/${sel.size} ${label}: ${t}`; };
        say('טוען…');
        const s = await Sync.loadSurvey(e);
        if (!s) throw new Error(`הסקר "${label}" לא נמצא`);
        try { out.push({ s, pdf: await pdfForSend(s, say) }); }
        catch (err) { throw new Error(`ה-PDF של "${label}" לא הופק: ${err.message}`); }
      }
      status.textContent = `✓ ${out.length} קבצי PDF מוכנים.`;
      return out;
    }
    const run = fn => async () => {
      btnMail.disabled = true;
      try { await fn(await prepare()); } catch (err) { console.error(err); status.textContent = 'נכשל: ' + err.message; }
      finally { upd(); }
    };
    // כמו בשליחה של סקר אחד: חלון השיתוף של אנדרואיד עם כל הקבצים מצורפים, ובוחרים בו Gmail (ושם מוסיפים נמען וחשבונית)
    const shareAll = via => run(async items => {
      const files = items.map(it => new File([it.pdf.blob], shareName(it.pdf.name), { type: 'application/pdf' }));
      const t = mailText(items.map(it => it.s));
      const text = via === 'mail' ? t.body : t.subject + '\n' + t.body;
      // אחרי הכנה ארוכה הדפדפן לא מאפשר לפתוח שיתוף בלי לחיצה נוספת
      if (!(await shareFilesTogether(files, t.subject, text))) {
        const b = h('button', { class: 'btn primary big', onclick: async () => { b.remove(); await shareFilesTogether(files, t.subject, text); } }, via === 'mail' ? 'לחץ לפתיחת המייל' : 'לחץ לשליחה בוואטסאפ');
        status.append(' ', b);
      }
    });
    btnMail.onclick = shareAll('mail');
  }

  // בחירת תיקייה בגוגל דרייב לחיפוש בארכיון: נכנסים לתיקיות ובוחרים
  // onPick: במקום תיקיית הארכיון בהגדרות (למשל תיקייה של רשימת עבודה). start: תיקייה להתחיל בה
  async function pickDriveFolder(onPick, start, note) {
    if (!navigator.onLine) { toast('אין קליטה'); return; }
    // העיון עצמו (אחורה/קדימה, למעלה, נתיב) ב-browseDrive (app-cloud.js)
    let cur = null;
    if (!start && !onPick) start = await DB.getKV('gdArchive', null);
    const title = h('b', {});
    const close = () => ov.remove();
    const choose = h('button', { class: 'btn primary', onclick: async () => {
      const val = cur && cur.id ? cur : null;
      if (onPick) { close(); onPick(val); return; }
      await DB.setKV('gdArchive', val);
      close(); renderSettings();
    } }, 'בחר את התיקייה הזו');
    const ov = h('div', { class: 'modal', style: 'z-index:90', onclick: e => { if (e.target === ov) close(); } },
      h('div', { class: 'card stack', style: 'width:min(560px,100%)' },
        h('div', { class: 'muted small' }, note || 'הסקרים הישנים יחופשו רק בתיקייה שתבחר ובכל התיקיות שבתוכה'),
        browseDrive({ start, onFolder: f => { cur = f; title.textContent = 'נבחרת: ' + (f.name || 'הדרייב שלי'); } }),
        title, h('div', { class: 'row' }, choose, h('button', { class: 'btn', onclick: close }, 'ביטול'))));
    document.body.append(ov);
  }

  function downloadFile(blob, name) {
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  async function viewPdf(s, pdf) {
    // PDF חדש (וקטורי): מציגים את העמודים מה-HTML שממנו נוצר. PDF ישן (תמונות): מחלצים את התמונות
    const view = pdf.html ? PdfVec.view(pdf.html, { rootId: 'printRoot' }) : null;
    const urls = view ? [] : (await ReportPrint.pdfPages(pdf.blob)).map(b => URL.createObjectURL(b));
    const close = () => { ov.remove(); urls.forEach(u => URL.revokeObjectURL(u)); if (view) view.cleanup(); window.removeEventListener('hashchange', close); };
    window.addEventListener('hashchange', close);
    const ov = h('div', { class: 'pdfv' },
      h('div', { class: 'annot-bar' },
        h('button', { class: 'txt', onclick: close }, 'סגור'),
        h('span', { class: 'sp pdfv-title' }, `${pdf.pages} עמודים`),
        h('button', { class: 'txt', onclick: () => sharePdf(s, pdf, 'mail') }, '✉ שליחה'),
        h('button', { class: 'txt', title: 'הורדה', 'aria-label': 'הורדה', onclick: () => downloadFile(pdf.blob, pdf.name) }, '⬇')),
      view || h('div', { class: 'pdfv-pages' }, urls.map((u, i) => h('img', { src: u, alt: `עמוד ${i + 1}` }))));
    document.body.append(ov);
  }

  // בלשונית הפקת דוח: ה-PDF האחרון של הסקר (גם זה שנוצר ב"סיום סקר"), עם צפייה ושליחה
  function pdfBox(s) {
    const box = h('div', { class: 'stack' });
    let drawn = false;
    const draw = async () => {
      if (drawn && !box.isConnected) { pdfListeners.delete(onCh); return; }
      drawn = true;
      const pdf = await DB.getKV('pdf:' + s.id, null);
      // שליחה של כמה סקרים יחד: מופיעה בכל סקר, גם לפני שהופק לו PDF
      const multi = h('button', { class: 'btn', onclick: () => go('#/multi/' + encodeURIComponent(s.id)) }, '✉ שליחת כמה סקרים ביחד');
      if (!pdf || !pdf.blob) { box.replaceChildren(h('div', { class: 'row' }, multi)); return; }
      const hm = new Date(pdf.at).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      const stale = pdf.hash !== Sync.hashSurvey(s);
      box.replaceChildren(
        h('div', { class: 'small' }, `PDF אחרון: ${hm}, ${pdf.pages} עמודים.`, stale ? h('span', { style: 'color:var(--danger)' }, ' הסקר השתנה מאז. לחץ "הפק PDF" כדי לעדכן.') : null),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: () => viewPdf(s, pdf) }, '👁 הצג PDF'),
          // לפי ori: כפתור שליחה אחד. בחלון השיתוף בוחרים Gmail, וואטסאפ או כל אפליקציה אחרת
          h('button', { class: 'btn', onclick: () => sharePdf(s, pdf, 'mail') }, '✉ שליחה במייל'),
          multi));
    };
    const onCh = id => { if (id === s.id) draw(); };
    pdfListeners.add(onCh);
    draw();
    return box;
  }

  async function exportZip(status) {
    await saveNow();
    status.textContent = 'אורז את התמונות…';
    try {
      const zip = new JSZip();
      const used = new Set();
      // מספור כמו בנספח: עם תמונות בקובץ, לפי התמונות שסומנו; בלי, לפי משבצות התבנית
      // סקר לבנייה: שם הקובץ = מספר העץ, כמו הנתיב בתבנית (Pictures\<מספר>.jpg)
      const seenN = new Map();
      const constructionName = sl => {
        const n = Construction.pictureName(sl.label).replace(/[\\/:*?"<>|]/g, '_') || 'x';
        const k = (seenN.get(n) || 0) + 1; seenN.set(n, k);
        return k === 1 ? n : `${n}_${k}`;
      };
      const pairs = Construction.isConstruction(cur) ? Construction.photoSlots(cur.trees).map(sl => [constructionName(sl), sl.photo])
        : true ? Core.reportSlots(cur.trees).map(sl => [sl.index, sl.photo])
        : Core.slotsOf(cur.trees).map(sl => [sl.index, Core.photoForSlot(sl)]);
      for (const [n, p] of pairs) {
        if (!p) continue;
        const b = await photoBlob(cur, p.id);
        if (b) { zip.file(n + '.jpg', b); used.add(p.id); }
      }
      // שאר התמונות בתיקייה extra, לפי מספר העץ (שמות באנגלית כדי שווינדוס יפתח את ה-ZIP בלי ג'יבריש)
      for (const t of Core.sortTrees(cur.trees)) {
        let k = 1;
        for (const p of t.photos || []) {
          if (used.has(p.id)) continue;
          const b = await photoBlob(cur, p.id);
          if (b) zip.file(`extra/tree_${String(t.num || 'x').replace(/[^0-9,-]+/g, '') || 'x'}${Core.photoSub(t, p) ? '_' + Core.photoSub(t, p) : ''}_${k++}.jpg`, b);
        }
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      await deliver(blob, fileBase() + ' - תמונות.zip');
      status.textContent = 'קובץ התמונות הורד. התמונות ממוספרות לפי סדר הנספח, כמו בתיקיית Pictures במחשב.';
    } catch (e) {
      status.textContent = 'נכשל: ' + e.message;
    }
  }
