// מסך ההגדרות והגיבוי
'use strict';
  // ---------- הגדרות וגיבוי ----------
  // (1.210 ori) מפה וניתוב לאופליין: מפת כל הארץ (js/offmap.js) + רשת הכבישים (js/roads.js). משמשות לבד כשאין קליטה
  // (1.228 ori) רק כאן מורידים, פעם אחת בכל מכשיר. נשמרות קבוע (גם אחרי עדכוני גרסה), ומצב ברור: ירד / לא ירד
  function offlineCard() {
    const mb = b => Math.round(b / 1048576) + 'MB';
    const head = h('div', { style: 'font-weight:700;font-size:17px' }, 'בודק…');
    const mapSt = h('div', { class: 'small' }), roadSt = h('div', { class: 'small' }), keepSt = h('div', { class: 'small muted' });
    const bar = h('progress', { max: 100, value: 0, style: 'width:100%', hidden: true });
    let busy = false;
    const persisted = async () => { try { return !!(navigator.storage && navigator.storage.persisted && await navigator.storage.persisted()); } catch (_) { return false; } };
    async function show() {
      const m = window.OffMap ? await OffMap.status().catch(() => ({})) : {};
      const r = !!(window.Roads && await Roads.have().catch(() => false));
      const ri = window.Roads && Roads.info();
      mapSt.textContent = m.have ? `✓ מפת כל הארץ במכשיר (${mb(m.ix.bytes || 0)}, מעודכנת ל-${m.ix.built || '?'})` : '✗ מפת כל הארץ עוד לא במכשיר';
      roadSt.textContent = r ? '✓ רשת הכבישים לניתוב במכשיר' + (ri && ri.built ? ` (מעודכנת ל-${ri.built})` : '') : '✗ רשת הכבישים לניתוב עוד לא במכשיר';
      const all = m.have && r;
      head.textContent = all ? '✓ הכל במכשיר הזה. אין צורך להוריד שוב' : 'צריך להוריד פעם אחת במכשיר הזה';
      head.style.color = all ? 'var(--ok, #2e7d32)' : '';
      dl.textContent = all ? '↻ בדוק עדכון למפה ולניתוב' : '⬇ הורד מפה וניתוב לאופליין';
      dl.className = 'btn ' + (all ? '' : 'primary');
      del.style.display = m.have ? '' : 'none';
      keepSt.textContent = m.have || r ? (await persisted() ? '🔒 שמור קבוע במכשיר: לא נמחק בעדכוני גרסה ולא כשהמכשיר מפנה מקום' : 'שמור במכשיר ולא נמחק בעדכוני גרסה') : '';
    }
    const dl = h('button', { class: 'btn primary', onclick: async () => {
      if (busy) return; busy = true; dl.disabled = true; bar.hidden = false;
      try {
        if (navigator.onLine === false) throw new Error('צריך קליטה (עדיף Wi‑Fi)');
        try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (_) {}
        mapSt.textContent = 'מוריד את מפת כל הארץ…';
        await OffMap.download((d, n) => { bar.value = Math.round(d / n * 100); mapSt.textContent = `מוריד את מפת כל הארץ… ${mb(d)} מתוך ${mb(n)}`; });
        roadSt.textContent = 'מוריד את רשת הכבישים…';
        try { await Roads.load({ check: true }); } catch (e) { throw new Error('רשת הכבישים: ' + e.message); }
        toast('המפה והניתוב לאופליין במכשיר. כשאין קליטה הם ישמשו לבד', 4000);
      } catch (e) { toast('ההורדה נעצרה: ' + e.message + '. לחיצה נוספת ממשיכה מאיפה שנעצר', 6000); }
      busy = false; dl.disabled = false; bar.hidden = true; show();
    } }, '⬇ הורד מפה וניתוב לאופליין');
    const del = h('button', { class: 'btn', style: 'display:none', onclick: async () => { if (!confirm('למחוק מהמכשיר את מפת כל הארץ? (רשת הכבישים נשארת)')) return; await OffMap.remove(); show(); } }, 'מחק מפה');
    show();
    return h('div', { class: 'card stack' },
      h('h2', { style: 'margin:0;font-size:20px' }, 'מפה וניתוב לאופליין'),
      head, mapSt, roadSt, keepSt, bar, h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, dl, del),
      h('div', { class: 'muted small' }, 'מפת כל הארץ כולל יהודה ושומרון והגולן (OpenStreetMap, כ-170MB) ורשת הכבישים לסידור המסלול. מורידים רק כאן, פעם אחת בכל מכשיר (עדיף ב-Wi‑Fi). כשאין קליטה או שגוגל לא נטען, המפה מופיעה לבד בכל המפות באפליקציה, והסידור האוטומטי מחושב במכשיר. עם קליטה רואים את גוגל כרגיל.'));
  }
  // הדבקה בשדה אחד של טקסט שמכיל את שני פרטי החיבור (למשל קובץ ה-JSON מגוגל): ממלא את שני השדות
  function credPaste(idIn, secretIn) {
    for (const el of [idIn, secretIn]) el.addEventListener('input', () => {
      const c = OD.parseCreds(el.value);
      if (c.id && c.secret) { idIn.value = c.id; secretIn.value = c.secret; }
      else if (el === idIn && c.id) idIn.value = c.id;
      else if (el === secretIn && c.secret) secretIn.value = c.secret;
    });
  }

  // (1.256, ori) מכשיר חדש: האתר ציבורי, אז עד ההתחברות לגוגל דרייב לא מוצג כלום (לא סקרים, לא רשימות, לא הגדרות).
  // רק התחברות. אחרי ההתחברות הכל נטען מהדרייב: הטלגרם, הרשימות, הכישורים, החתימה והסקרים (app.js "הפעלה")
  async function renderWelcome() {
    const idIn = h('input', { class: 'in', value: await OD.clientId(), dir: 'ltr', placeholder: 'Client ID', autocomplete: 'off' });
    const secretIn = h('input', { class: 'in', value: await OD.clientSecret(), dir: 'ltr', placeholder: 'Client secret', autocomplete: 'off' });
    credPaste(idIn, secretIn);
    const st = h('div', { class: 'small', role: 'status' });
    const lost = await DB.getKV('welcomeErr', '');
    if (lost) { st.textContent = 'החיבור לגוגל דרייב נכשל: ' + lost; await DB.setKV('welcomeErr', ''); }
    app.replaceChildren(h('main', { class: 'stack', style: 'max-width:520px;margin:40px auto;padding:0 16px' },
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:22px' }, 'התחברות'),
        h('div', { class: 'muted small' }, 'כדי להתחיל, מתחברים לגוגל דרייב. ההגדרות והסקרים נטענים משם.'),
        field('Client ID', idIn),
        field('Client secret', secretIn),
        h('button', { class: 'btn primary', onclick: async () => {
          const id = idIn.value.trim(), sec = secretIn.value.trim();
          if (!id || !sec) { st.textContent = 'חסר מזהה או סוד.'; (id ? secretIn : idIn).focus(); return; }
          if (!navigator.onLine) { st.textContent = 'צריך קליטה כדי להתחבר.'; return; }
          await DB.setKV('gdClientId', id); await DB.setKV('gdClientSecret', sec);
          try { await OD.beginLogin(); } catch (e) { st.textContent = e.message; }
        } }, 'התחבר לגוגל דרייב'),
        st)));
  }

  // קריאת תמונות בחזרה מהבוט (js/tgread.js): מפתחות מ-my.telegram.org, פעם אחת לכל המכשירים
  async function tgReadBox(token, chat) {
    const idIn = h('input', { class: 'in', value: await DB.getKV('tgApiId', ''), placeholder: 'api_id (מספר)', dir: 'ltr', inputmode: 'numeric', autocomplete: 'off' });
    const hashIn = h('input', { class: 'in', value: await DB.getKV('tgApiHash', ''), placeholder: 'api_hash', dir: 'ltr', autocomplete: 'off' });
    const st = h('div', { class: 'small', role: 'status' }, (await TGRead.ready()) ? '✓ האפליקציה יכולה להביא תמונות ישנות מהבוט' : '');
    return h('details', {}, h('summary', {}, 'הבאת תמונות ישנות מהבוט'),
      h('div', { class: 'stack' },
        h('div', { class: 'small' }, 'נכנסים ל-my.telegram.org, בוחרים API development tools, ומעתיקים משם את api_id ואת api_hash.'),
        field('api_id', idIn), field('api_hash', hashIn),
        h('button', { class: 'btn', onclick: async () => {
          const apiId = idIn.value.trim(), apiHash = hashIn.value.trim();
          if (!/^\d{4,12}$/.test(apiId) || !/^[0-9a-f]{32}$/i.test(apiHash)) { st.textContent = 'api_id הוא מספר, ו-api_hash הוא 32 אותיות ומספרים.'; return; }
          st.textContent = 'בודק…';
          try {
            await TGRead.test({ apiId, apiHash, token, chat });
            await DB.setKV('tgApiId', apiId); await DB.setKV('tgApiHash', apiHash);
            Sync.settingsChanged();
            st.textContent = '✓ מחובר. האפליקציה יכולה להביא תמונות ישנות מהבוט';
          } catch (e) { st.textContent = 'החיבור נכשל: ' + (/API_ID/.test(e.text || e.message) ? 'api_id או api_hash לא נכונים' : e.message); }
        } }, 'שמור ובדוק'), st));
  }

  async function renderSettings() {
    const app = $('#app');
    const token = await DB.getKV('tgToken', '');
    const chatName = await DB.getKV('tgChatName', '');
    const chat = await DB.getKV('tgChat', '');
    const tgStatus = h('div', { class: 'small', role: 'status' }, chat ? `✓ מחובר לצ'אט: ${chatName || chat}` : '');
    const tokenIn = h('input', { class: 'in', value: token, placeholder: '123456:ABC…', dir: 'ltr', autocomplete: 'off' });
    const chk = (key, def, label) => h('label', { class: 'row', style: 'cursor:pointer' },
      h('input', { type: 'checkbox', style: 'width:24px;height:24px', checked: undefined, onchange: e => DB.setKV(key, e.target.checked), oncreate: null }), label);
    const annotateAfter = chk('annotateAfter', true, 'אחרי צילום לפתוח מסך סימון על התמונה (קווים וחצים)');
    annotateAfter.firstChild.checked = await DB.getKV('annotateAfter', true);
    const inAppCamera = chk('inAppCamera', true, 'מצלמה מהירה בתוך האפליקציה (צילום ברצף). כבוי = אפליקציית המצלמה של המכשיר');
    inAppCamera.firstChild.checked = await DB.getKV('inAppCamera', true);
    const camFast = chk('camFast', true, 'צילום מיידי: התמונה נלקחת ברגע הלחיצה (הפריים החד ביותר מהמצלמה). כבוי = הצילום של המצלמה עצמה, שלוקח כמה שניות');
    camFast.firstChild.checked = await DB.getKV('camFast', true);
    const curOrient = await DB.getKV('orientLock', 'start');
    const orientSel = h('select', { class: 'in', onchange: async e => { await DB.setKV('orientLock', e.target.value); applyOrientation(); toast('נשמר'); } },
      [['start', 'נעול בכיוון שבו האפליקציה נפתחה'], ['portrait', 'תמיד לאורך'], ['landscape', 'תמיד לרוחב'], ['any', 'מסתובב עם הטאבלט']]
        .map(([v, l]) => h('option', { value: v, selected: v === curOrient ? '' : null }, l)));
    const shareFiles = chk('shareFiles', false, 'במקום הורדה, לפתוח את תפריט השיתוף (לשליחה לדרייב, וואטסאפ וכו\')');
    shareFiles.firstChild.checked = await DB.getKV('shareFiles', false);
    const speciesTa = h('textarea', { class: 'in', style: 'min-height:140px' });
    speciesTa.value = (await DB.getKV('species', null) || SPECIES_SEED).join('\n');
    const cNotesTa = h('textarea', { class: 'in', style: 'min-height:110px' });
    cNotesTa.value = (await DB.getKV('constructionNotes', null) || CONSTRUCTION_NOTES_SEED).join('\n');
    const phrasesTa = h('textarea', { class: 'in', style: 'min-height:140px' });
    phrasesTa.value = (await DB.getKV('phrases', null) || PHRASE_SEED).join('\n');
    const backupStatus = h('div', { class: 'small', role: 'status' });
    const odClientIn = h('input', { class: 'in', value: await OD.clientId(), dir: 'ltr', placeholder: '1234567890-xxxx.apps.googleusercontent.com', autocomplete: 'off' });
    const odSecretIn = h('input', { class: 'in', value: await OD.clientSecret(), dir: 'ltr', placeholder: 'GOCSPX-…', autocomplete: 'off' });
    const hasSecret = !!(await OD.clientSecret()) && !!(await OD.clientId());
    credPaste(odClientIn, odSecretIn);
    // פרטי החיבור לגוגל מוסתרים; נפתחים רק בלחיצה על "החלף" (או כשעוד חסרים במכשיר הזה)
    const credBox = h('div', { class: 'stack', hidden: hasSecret },
      field('מזהה הלקוח מגוגל (Client ID). מקלידים פעם אחת בכל מכשיר', odClientIn),
      field('הסוד מגוגל (Client secret). מקלידים פעם אחת בכל מכשיר', odSecretIn));
    const credLine = h('div', { class: 'row small' },
      h('span', {}, 'פרטי החיבור לגוגל: ' + (hasSecret ? 'שמורים במכשיר' : 'חסרים (Client ID / Client secret)')),
      h('button', { class: 'btn', onclick: () => { credBox.hidden = !credBox.hidden; } }, 'החלף'));
    const archive = await DB.getKV('gdArchive', null);
    const archLine = h('div', { class: 'row small' },
      h('span', {}, 'תיקיית הארכיון לחיפוש סקרים ישנים: ', h('b', {}, archive ? archive.name : 'כל הדרייב')),
      h('button', { class: 'btn', onclick: () => pickDriveFolder() }, 'בחר תיקייה'),
      archive ? h('button', { class: 'btn', onclick: async () => { await DB.setKV('gdArchive', null); renderSettings(); } }, 'כל הדרייב') : null);
    // (1.256, ori) תיקיות נוספות לחיפוש בארכיון. ברירת מחדל: "סקרי עצים" של האפליקציה, שאליה עולים כל הסקרים
    const moreBox = h('div', { class: 'stack small' });
    const drawMore = async () => {
      if (!archive) { moreBox.replaceChildren(); return; }
      const more = (await OD.connected()) && navigator.onLine !== false ? await archiveMore().catch(() => []) : (await DB.getKV('gdArchiveMore', null)) || [];
      const save = async list => { await DB.setKV('gdArchiveMore', list.map(({ id, name }) => ({ id, name }))); drawMore(); };
      moreBox.replaceChildren(h('div', {}, 'חיפוש גם בתיקיות (בנוסף לתיקיית הארכיון):'),
        ...more.map((x, i) => h('div', { class: 'row', style: 'align-items:center;gap:6px' },
          h('b', {}, '📁 ' + x.name), x.auto ? h('span', { class: 'muted' }, '(תיקיית הסקרים של האפליקציה)') : null,
          h('button', { class: 'btn', title: 'לא לחפש בתיקייה הזו', onclick: () => save(more.filter((_, k) => k !== i)) }, 'הסר'))),
        more.length ? null : h('div', { class: 'muted' }, 'אין תיקיות נוספות'),
        h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => pickDriveFolder(f => {
          if (!f || more.some(x => x.id === f.id) || f.id === archive.id) return;
          save([...more, f]);
        }, null, 'בחר תיקייה נוספת לחיפוש סקרים (למשל "סקרי עצים", שאליה האפליקציה מעלה את הסקרים)') }, '➕ הוסף תיקייה לחיפוש')));
    };
    drawMore();
    const odRootIn = h('input', { class: 'in', value: await DB.getKV('odRoot', 'סקרי עצים') });
    const odConnected = await OD.connected();
    const odUser = await DB.getKV('odUser', '');
    const hasSig = await Sig.load();
    const sigInput = h('input', { type: 'file', accept: 'image/png', hidden: true, onchange: async e => {
      const f = e.target.files[0]; if (!f) return;
      try { await Sig.set(f); toast('החתימה נשמרה במכשיר ובגוגל דרייב'); renderSettings(); } catch (err) { toast(err.message, 4000); }
    } });
    const odLost = await DB.getKV('odAuthLost', null);
    const odStatus = h('div', { class: 'small', role: 'status' },
      Sync.state.odNeedsLogin ? 'צריך להתחבר מחדש.' + (odLost ? ` (גוגל ביטל את ההרשאה ב-${new Date(odLost.at).toLocaleString('he-IL')}: ${odLost.msg})` : '') : odConnected ? `✓ מחובר${odUser ? ' כ-' + odUser : ''}` : '');

    app.replaceChildren(
      bar('הגדרות', '#/'),
      h('main', { class: 'stack', style: 'max-width:820px;margin:0 auto' },
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'בוט טלגרם'),
          h('ol', { class: 'small', style: 'margin:0;padding-inline-start:20px' },
            h('li', {}, 'פותחים בוט חדש לגיבוי ב-BotFather (/newbot) ומדביקים כאן את הטוקן שלו. אפשר להדביק את כל ההודעה של BotFather.'),
            h('li', {}, 'שולחים לבוט בטלגרם הודעה כלשהי, למשל /start, מהחשבון או מהקבוצה שאליה התמונות צריכות להגיע.'),
            h('li', {}, 'לוחצים "חבר".')),
          field('טוקן הבוט', tokenIn),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', onclick: async () => {
              // הטוקן נראה כך: 123456789:AAH...  מחלצים אותו גם מתוך הודעה שלמה של BotFather או עם רווחים
              const raw = tokenIn.value;
              const mt = raw.match(/\d{6,12}:[A-Za-z0-9_-]{30,}/) || raw.replace(/\s+/g, '').match(/\d{6,12}:[A-Za-z0-9_-]{35}/);
              if (!mt) { tgStatus.textContent = raw ? 'זה לא נראה כמו טוקן. טוקן נראה כך: 123456789:AAH... (מספר, נקודתיים, אותיות)' : ''; return; }
              const tk = mt[0];
              tokenIn.value = tk;
              tgStatus.textContent = 'בודק…';
              try {
                const me = await TG.getMe(tk);
                const c = await TG.findChat(tk);
                if (!c) { tgStatus.textContent = `הבוט @${me.username} תקין, אבל לא מצאתי הודעה אליו. שלח לו /start ולחץ שוב.`; return; }
                await DB.setKV('tgToken', tk); await DB.setKV('tgChat', c.id); await DB.setKV('tgChatName', c.name || '');
                Sync.settingsChanged(); // אותו טוקן בכל המכשירים
                await TG.sendText(tk, c.id, '✓ אפליקציית סקר העצים מחוברת. כל תמונה שמצלמים באפליקציה תגובה לכאן.');
                Sync.kick(true);
                tgStatus.textContent = `✓ מחובר לצ'אט: ${c.name || c.id} דרך @${me.username}`;
              } catch (e) { tgStatus.textContent = 'החיבור נכשל: ' + e.message; }
            } }, 'חבר'),
            token ? h('button', { class: 'btn', onclick: async () => {
              if (!confirm('לנתק את הטלגרם בכל המכשירים?')) return;
              await DB.setKV('tgToken', ''); await DB.setKV('tgChat', ''); await DB.setKV('tgChatName', ''); Sync.settingsChanged(); renderSettings();
            } }, 'נתק') : null),
          h('div', { class: 'muted small' }, 'הטוקן נשמר גם בגוגל דרייב, כך שבכל מכשיר שמתחבר לגוגל דרייב הטלגרם מתחבר לבד. החלפת טוקן כאן מעדכנת את כל המכשירים.'),
          tgStatus,
          token && chat ? await tgReadBox(token, chat) : null),
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'גוגל דרייב'),
          h('div', { class: 'muted small' }, `ה-PDF של סקר בטיחות (וקובצי סקר לבנייה) נשמרים בתיקיית הדוחות, בשתי תיקיות ראשיות: "${Sync.TYPE_DIRS.safety}" (תיקייה לכל פרויקט, ובתוכה מפקח עבודה ושכונה לפי הרשימה) ו"${Sync.TYPE_DIRS.build}" (תיקייה לכל פרויקט, ובתוכה תיקייה לכל סקר). הנתונים, התמונות וההגדרות המשותפות נשמרים בתיקייה "גיבוי אפליקציית סקרי עצים".`),
          odConnected ? splitLine() : null,
          odConnected ? kabatStrayLine() : null,
          odStatus,
          credLine, credBox,
          archLine, moreBox,
          field('תיקיית הדוחות בגוגל דרייב (PDF; הגיבוי נשמר בנפרד ב"גיבוי אפליקציית סקרי עצים")', odRootIn),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', onclick: async () => {
              await DB.setKV('gdClientId', odClientIn.value.trim()); await DB.setKV('gdClientSecret', odSecretIn.value.trim());
              const miss = !odClientIn.value.trim() ? odClientIn : !odSecretIn.value.trim() ? odSecretIn : null;
              if (miss) { credBox.hidden = false; miss.focus(); odStatus.textContent = 'הדבק את מזהה הלקוח ואת הסוד (Client ID + Client secret) מגוגל ולחץ שוב.'; return; }
              await DB.setKV('odRoot', odRootIn.value.trim() || 'סקרי עצים');

              if (!navigator.onLine) { odStatus.textContent = 'צריך קליטה כדי להתחבר.'; return; }
              await saveNow();
              try { await OD.beginLogin(); } catch (e) { odStatus.textContent = e.message; }
            } }, odConnected && !Sync.state.odNeedsLogin ? 'התחבר מחדש' : 'התחבר לגוגל דרייב'),
            odConnected ? h('button', { class: 'btn', onclick: async () => { await OD.logout(); renderSettings(); } }, 'נתק') : null,
            h('button', { class: 'btn', onclick: async () => { await DB.setKV('odRoot', odRootIn.value.trim() || 'סקרי עצים'); toast('נשמר'); } }, 'שמור תיקייה'))),
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'חתימה וחותמת'),
          h('div', { class: 'muted small' }, 'נכנסת לדוחות ולהצעות המחיר. נשמרת רק במכשיר ובתיקיית הגיבוי בגוגל דרייב, לא באתר של האפליקציה. מכשיר שמתחבר לגוגל דרייב טוען אותה לבד. קובץ PNG עם רקע שקוף.'),
          hasSig ? h('img', { src: Sig.src, alt: 'חתימה וחותמת', style: 'max-width:180px;max-height:160px;background:#fff;border:1px solid var(--line, #ddd);border-radius:8px;padding:6px' })
            : h('div', { class: 'small' }, 'אין חתימה במכשיר הזה.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', onclick: () => { sigInput.value = ''; sigInput.click(); } }, hasSig ? 'החלף' : 'הוסף חתימה')),
          sigInput),
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'עבודה בשטח'),
          inAppCamera, camFast, annotateAfter, shareFiles, field('כיוון המסך באפליקציה', orientSel)),
        offlineCard(),
        cadCard(),
        Skills.settingsCard(),
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'רשימות בחירה'),
          h('div', { class: 'muted small' }, 'שורה לכל פריט. ההערות מתחת לשדה ההערות הן רק מה שכתוב כאן (בלי למידה מהסקרים). מין שתכתוב כאן ואינו ברשימה נוסף לרשימת המינים בסקר בטיחות במקומו לפי א-ב (בסקר לבנייה לא).'),
          field('מיני עצים', speciesTa),
          field('הערות וטיפול מומלץ בסקר בטיחות (כפתורים מתחת להערות)', phrasesTa),
          field('הערות בסקר לבנייה (כפתורים מתחת להערות)', cNotesTa),
          h('button', { class: 'btn primary', onclick: async () => {
            const lines = ta => ta.value.split('\n').map(s => s.trim()).filter(Boolean);
            await DB.setKV('species', lines(speciesTa)); await DB.setKV('phrases', lines(phrasesTa)); await DB.setKV('constructionNotes', lines(cNotesTa)); refreshSuggestions(); Sync.listsChanged();
            toast('נשמר');
          } }, 'שמור רשימות')),
        memCard(),
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'גיבוי'),
          h('div', { class: 'muted small' }, 'כל הסקרים והתמונות בקובץ אחד. כדאי לשמור אותו בדרייב מדי פעם, ובטח לפני החלפת טאבלט או ניקוי של כרום.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', onclick: () => backup(backupStatus) }, 'גיבוי מלא'),
            h('button', { class: 'btn', onclick: () => { $('#restoreInput').value = ''; $('#restoreInput').click(); } }, 'שחזור מגיבוי')),
          backupStatus),
        h('p', { class: 'muted small', style: 'text-align:center' }, 'גרסה ' + APP_VERSION)));
  }

  // (1.232, ori) זיכרון בטאבלט: כמה תופסים הסקרים הקודמים שהורדו מרשימות העבודה, ופינוי של מה שכבר לא צריך.
  // הפינוי נעשה גם לבד (prevCleanup ב-wl-prev.js) אחרי שהסקר החדש של השורה הסתיים ועלה לדרייב
  function memCard() {
    const info = h('div', { class: 'small' }, 'בודק…');
    const btn = h('button', { class: 'btn', style: 'display:none', onclick: async () => {
      btn.disabled = true; info.textContent = 'מפנה…';
      try { const r = await prevCleanup(); toast(r.n ? `פונו ${r.n} סקרים קודמים (בערך ${r.mb} MB)` : 'אין מה לפנות', 3500); } catch (e) { toast('הפינוי נכשל: ' + e.message, 4000); }
      btn.disabled = false; draw();
    } }, '🧹 פנה את מה שכבר לא צריך');
    async function draw() {
      try {
        const [p, est] = await Promise.all([prevStorage(), navigator.storage && navigator.storage.estimate ? navigator.storage.estimate().catch(() => null) : null]);
        info.replaceChildren(
          est && est.usage != null ? h('div', {}, `בשימוש בטאבלט בסך הכול: ${Math.round(est.usage / 1048576)} MB` + (est.quota ? ` מתוך ${Math.round(est.quota / 1048576)} MB שמותרים לאפליקציה` : '')) : '',
          h('div', {}, `סקרים קודמים שהורדו מראש מהרשימות: ${p.n}` + (p.n ? `, בערך ${p.mb} MB` : '')),
          p.extra ? h('div', { class: 'muted' }, `${p.extra} מהם כבר לא נחוצים (הסקר החדש הסתיים ועלה לדרייב, או שהשורה / הרשימה כבר לא פעילה)`) : '');
        btn.style.display = p.extra ? '' : 'none';
      } catch (e) { info.textContent = 'לא הצלחתי לבדוק: ' + e.message; }
    }
    draw();
    return h('div', { class: 'card stack' },
      h('h2', { style: 'margin:0;font-size:20px' }, 'זיכרון בטאבלט'),
      h('div', { class: 'muted small' }, 'סקר קודם שהורד מרשימת עבודה נמחק מהטאבלט לבד אחרי שהסקר החדש שלו הסתיים ועלה לדרייב, או כשהרשימה הסתיימה. הוא נשאר בדרייב. תמונות של סקרים שהסתיימו מפונות לבד מהיום שאחרי (נשארת תמונה קטנה, המלאה בדרייב).'),
      info, h('div', { class: 'row' }, btn));
  }

  async function backup(status) {
    status.textContent = 'מכין גיבוי…';
    const zip = new JSZip();
    const surveys = await DB.allSurveys();
    zip.file('data.json', JSON.stringify({ app: 'tree-survey', version: APP_VERSION, surveys }, null, 1));
    let n = 0;
    for (const s of surveys) for (const t of s.trees) for (const p of t.photos || []) {
      const d = await DB.getPhoto(p.id);
      if (d && d.blob) { // תמונות שפונו מהטאבלט כבר נמצאות בגוגל דרייב
        zip.file('photos/' + p.id + '.jpg', d.blob); n++;
        if (d.orig) zip.file('photos/' + p.id + '.orig.jpg', d.orig);
        if (d.strokes && d.strokes.length) zip.file('photos/' + p.id + '.strokes.json', JSON.stringify(d.strokes));
      }
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    await deliver(blob, `גיבוי סקרי עצים ${fmtDate(today()).replace(/\//g, '.')}.zip`);
    status.textContent = `גובו ${surveys.length} סקרים ו-${n} תמונות.`;
  }

  $('#restoreInput').addEventListener('change', async e => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const zip = await JSZip.loadAsync(f);
      const data = JSON.parse(await zip.file('data.json').async('string'));
      const existing = new Set((await DB.allSurveys()).map(s => s.id));
      let added = 0, skipped = 0;
      for (const s of data.surveys) {
        if (existing.has(s.id) && !confirm(`הסקר "${s.site}" כבר קיים בטאבלט. להחליף אותו בגרסה מהגיבוי?`)) { skipped++; continue; }
        for (const t of s.trees) for (const p of t.photos || []) {
          const pf = zip.file('photos/' + p.id + '.jpg');
          // אין את קובץ התמונה בגיבוי אבל היא בגוגל דרייב: נטענת משם כשצריך
          if (!pf) { if (p.odId && !(await DB.getPhoto(p.id))) await DB.putPhoto({ id: p.id, thumb: null, w: p.w, h: p.h, cloud: true }); continue; }
          const blob = new Blob([await pf.async('uint8array')], { type: 'image/jpeg' });
          const of = zip.file('photos/' + p.id + '.orig.jpg'), sf = zip.file('photos/' + p.id + '.strokes.json');
          const orig = of ? new Blob([await of.async('uint8array')], { type: 'image/jpeg' }) : null;
          const strokes = sf ? JSON.parse(await sf.async('string')) : null;
          await DB.putPhoto({ id: p.id, blob, orig, strokes, thumb: null, w: p.w, h: p.h });
        }
        await DB.putSurvey(s); added++;
      }
      toast(`שוחזרו ${added} סקרים` + (skipped ? `, ${skipped} דולגו` : ''), 4000);
    } catch (err) { toast('השחזור נכשל: ' + err.message, 4000); }
  });

// (1.278, ori: "השכונות אמורות להיות בתוך הקבטים") קבצים של סקר שעלו ל"פרויקט / שכונה" לפני שהסקר קיבל קב"ט:
// קודם בדיקה (בלי לשנות כלום) ורשימה, ורק בלחיצה שנייה הם עוברים ל"פרויקט / מפקח עבודה / שכונה" (עותק כפול באותו שם לפח, תיקיית שכונה שהתרוקנה לפח)
function kabatStrayLine() {
  const box = h('div', { class: 'stack', style: 'gap:6px' }), msg = h('div', { class: 'small' }), list = h('div', { class: 'small' });
  const check = h('button', { class: 'btn', onclick: async () => {
    check.disabled = true; msg.textContent = 'בודק…'; list.replaceChildren();
    try {
      const r = await Sync.kabatStrays(true);
      if (!r.surveys.length) { msg.textContent = '✓ כל הקבצים בתוך תיקיות מפקחי העבודה'; return; }
      msg.textContent = `${r.surveys.length} סקרים עם קבצים מחוץ לתיקיית מפקח העבודה:`;
      list.append(...r.surveys.map(x => h('div', {}, `• ${x.name} → ${x.to} (${x.files.length} קבצים)`)));
      const go = h('button', { class: 'btn primary', onclick: async () => {
        go.disabled = true; msg.textContent = 'מעביר…';
        try {
          const m = await Sync.kabatStrays(false);
          msg.textContent = `✓ ${m.moved} קבצים הועברו לתיקיות מפקחי העבודה (עותק כפול באותו שם עבר לפח)`; list.replaceChildren();
        } catch (e) { msg.textContent = 'ההעברה נכשלה: ' + e.message; go.disabled = false; }
      } }, '📁 העבר לתיקיות מפקחי העבודה');
      list.append(h('div', { class: 'row' }, go));
    } catch (e) { msg.textContent = 'הבדיקה נכשלה: ' + e.message; }
    finally { check.disabled = false; }
  } }, '🔍 קבצים מחוץ לתיקיות מפקחי העבודה');
  box.append(h('div', { class: 'row' }, check), msg, list);
  return box;
}
