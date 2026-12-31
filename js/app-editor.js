// כרטיס העץ (renderEditor) ופרטי אורנים
'use strict';
  function renderEditor(pane) {
    pane = pane || $('.editor');
    if (!pane) return;
    const t = treeById(curTreeId);
    if (pane.parentElement) pane.parentElement.classList.toggle('no-tree', !t);
    if (!t) {
      pane.replaceChildren(h('div', { class: 'card empty' }, 'לחץ על "עץ חדש" כדי להוסיף עץ, או בחר עץ מהרשימה.'));
      return;
    }
    const sug = sugCache;
    const changed = () => { saveSoon(); refreshRow(t); };

    // מספר העץ + פיצול
    const splitWrap = h('label', { class: 'row', style: 'margin-top:8px;cursor:pointer' },
      h('input', { type: 'checkbox', checked: t.split, style: 'width:24px;height:24px', onchange: e => { t.split = e.target.checked; changed(); renderPhotos(); } }),
      h('span', {}, 'פצל: תמונה נפרדת לכל עץ בטווח'));
    // פצל: תמיד מוצג, פעיל כשמספר העץ הוא טווח או רשימה (2-5, 7--9, 3,4)
    const showSplit = () => {
      const multi = /[-,–]/.test(t.num || '');
      splitWrap.classList.toggle('dim', !multi && !t.split);
      splitWrap.title = multi ? '' : 'פעיל כשמספר העץ הוא טווח, למשל 2-5';
    };
    const numIn = h('input', { class: 'in', value: t.num || '', inputmode: 'text', 'aria-label': 'מספר העץ', placeholder: Core.isOk(t) ? 'תקין, בלי מספר' : '',
      oninput: e => { t.num = e.target.value; showSplit(); showDup(); changed(); }, onchange: () => { renderTreeList(); renderPhotos(); } });
    // מספר שכבר קיים בעץ אחר: אזהרה מיד מתחת לשדה (לא חוסם, כמו בבדיקת השלמות בסיום הסקר)
    const dupHint = h('div', { class: 'small', style: 'color:var(--danger);font-weight:700', role: 'status' });
    const showDup = () => {
      const mine = new Set(Core.numKeys(t.num));
      const hit = mine.size ? cur.trees.find(o => o !== t && !o.ref && Core.numKeys(o.num).some(n => mine.has(n))) : null;
      dupHint.textContent = hit ? `המספר כבר קיים: עץ ${hit.num}${(hit.species || '').trim() ? ' · ' + hit.species.trim() : ''}` : '';
    };
    showSplit(); showDup();

    // מין העץ + אורנים: כפתור "פרטי אורנים" (חלון לכל אורן בשורה: מיקום, גובה, גזעים, נ"צ)
    const pineInfo = h('span', { class: 'small' });
    const pineBtn = h('button', { class: 'btn', type: 'button', onclick: () => openPines(t, () => { markPine(); changed(); }) }, '🌲 פרטי אורנים');
    const pineWrap = h('div', { class: 'row pine-box', style: 'gap:10px;align-items:center;flex-wrap:wrap' }, pineBtn, pineInfo);
    // "לא להתייחסות" בעץ אורן: בסקר / בפרטי אורנים / בשניהם
    const REF_OPTS = [['survey', 'לא מופיע בדוח הסקר'], ['pines', 'לא מופיע בדוח אורנים'], ['both', 'לא מופיע בשניהם']];
    const refChk = h('input', { type: 'checkbox', style: 'width:24px;height:24px' });
    const refBox = h('div', { class: 'chips ref-scope', style: 'margin-top:6px', role: 'group', 'aria-label': 'לא להתייחסות איפה' });
    const updRef = () => {
      const pine = isPineTree(t);
      if (!pine && !t.ref && t.refPines != null) delete t.refPines;
      refChk.checked = pine ? !!refScope(t) : !!t.ref;
      refBox.classList.toggle('hidden', !(pine && refChk.checked));
      const k = refScope(t);
      for (const b of refBox.children) b.classList.toggle('on', b.dataset.k === k);
    };
    refBox.append(...REF_OPTS.map(([k, label]) => h('button', { class: 'chip', type: 'button', 'data-k': k,
      title: k === 'survey' ? 'לא בדוח הסקר, אבל כן בטבלת ריכוז האורנים' : k === 'pines' ? 'כן בדוח הסקר, אבל לא בטבלת ריכוז האורנים' : 'לא בדוח הסקר ולא בריכוז האורנים',
      onclick: () => { setRefScope(t, k); updRef(); changed(); } }, label)));
    refChk.onchange = e => {
      if (isPineTree(t)) setRefScope(t, e.target.checked ? 'both' : '');
      else { t.ref = e.target.checked || undefined; delete t.refPines; }
      const pl = t.polyId && (cur.planPolys || []).find(p => p.id === t.polyId); if (pl) pl.ref = t.ref;
      updRef(); changed();
    };
    updRef();
    const markPine = () => {
      updRef();
      const pine = Core.isPine(t.species) && Core.pinesOn(cur);
      const has = (t.pineList || []).length > 0;
      pineWrap.classList.toggle('hidden', !pine && !has);
      const miss = pine && (!has || t.pineList.some(p => Core.pineMissing(p).length));
      pineBtn.classList.toggle('alert', miss);
      pineInfo.textContent = pineSummary(t);
    };
    // כשנכתב אורן (גם עם עוד מינים או בשגיאת כתיב) ועוד אין פרטים: החלון נפתח מיד (רק בעבודות בירושלים)
    const askPines = async () => {
      if (!Core.pinesOn(cur)) return; // רק בסקר שהודלק בו ריכוז אורנים
      if (!Core.isPine(t.species) || (t.pineList || []).length || t._askedPines === t.species) return;
      t._askedPines = t.species;
      await openPines(t, () => { markPine(); changed(); });
    };
    const spIn = h('input', { class: 'in', value: t.speciesAuto ? '' : t.species || '', placeholder: t.speciesAuto ? t.species.trim() : '', 'aria-label': 'מין עץ',
      oninput: e => { t.species = e.target.value; if (t.speciesAuto) { delete t.speciesAuto; spIn.placeholder = ''; } markPine(); changed(); if (Construction.isConstruction(cur) && constructionFields.refresh) constructionFields.refresh(); if (e.inputType === 'insertReplacementText' || !e.inputType) askPines(); },
      onchange: askPines });
    // (1.254) מין מסקר קודם: באפור, לחיצה מרוקנת לכתיבה
    if (!t.speciesAuto) ghostInput(spIn, t, 'species', null, v => { t.species = v; markPine(); changed(); });
    markPine();
    const chipSpecies = Construction.isConstruction(cur)
      ? heSort([...new Set(sug.speciesAll.map(Construction.canonSpecies).filter(x => Construction.SPECIES.has(x)))].slice(0, 16))
      : sug.speciesTop || SPECIES_SEED.map(genusOf).filter((g, i, a) => g && a.indexOf(g) === i);
    // הצ'יפ של המין שכבר נבחר מסומן
    const markSpChips = () => {
      const v = (t.species || '').trim();
      const gs = Construction.isConstruction(cur) ? [v] : v.split(',').map(genusOf).filter(Boolean);
      for (const c of spChips.children) c.classList.toggle('on', c.textContent === v || gs.includes(c.textContent));
      if (spIn !== document.activeElement) ghostMark(spIn, t, 'species');
      if (spExtra.refresh) spExtra.refresh();
      spIn.dispatchEvent(new Event('fit'));
    };
    const spExtra = {};
    const spChip = s => h('button', { class: 'chip', type: 'button',
      onclick: () => {
        // בסקר בטיחות, אחרי "עוד מין" (השדה נגמר בפסיק) הצ'יפ מתווסף, ולא מחליף
        const v0 = (spIn.value || '').trim();
        const v = !Construction.isConstruction(cur) && /,$/.test(v0) ? v0 + ' ' + s : s;
        t.species = v; spIn.value = v; ghostDrop(t, 'species'); markPine(); markSpChips(); changed(); askPines(); if (Construction.isConstruction(cur) && constructionFields.refresh) constructionFields.refresh();
      } }, s);
    const spChips = h('div', { class: 'chips' });
    // בטיחות: שתי שורות של המינים שנבחרו הכי הרבה, לפי א-ב
    if (Construction.isConstruction(cur)) spChips.append(...chipSpecies.map(spChip));
    else fitChipRows(spChips, chipSpecies, spChip, markSpChips);
    spIn.addEventListener('input', markSpChips);
    // סקר בטיחות: יחיד/רבים למין האחרון שבשדה, "עוד מין" לכמה מינים באותה שורה, וכמה מקום נשאר בשורה בדוח
    const spMeter = fitMeter(spIn, 'species');
    if (!Construction.isConstruction(cur)) {
      const setSp = v => { spIn.value = v; spIn.dispatchEvent(new Event('input', { bubbles: true })); spIn.dispatchEvent(new Event('change', { bubbles: true })); };
      const lastTok = () => { const v = spIn.value, i = v.lastIndexOf(','); return { head: i < 0 ? '' : v.slice(0, i + 1) + ' ', tok: v.slice(i + 1).trim() }; };
      const plBtn = h('button', { class: 'chip', type: 'button', 'aria-pressed': 'false', title: 'יחיד / רבים למין האחרון (שיטה ↔ שיטים)',
        onclick: () => {
          const { head, tok } = lastTok();
          if (!tok) return toast('בחר קודם מין עץ');
          const sg = singularOf(tok);
          if (sg) return setSp(head + sg);
          const g = genusOf(tok), pl = g && pluralInfo().toPl.get(g);
          if (!pl) return toast('אין צורת רבים למין הזה. אפשר לכתוב אותה בשדה');
          setSp(head + pl + tok.slice(rawGenus(tok).length).replace(/^\s*$/, ''));
        } }, 'רבים');
      const moreBtn = h('button', { class: 'chip', type: 'button', title: 'עוד מין באותה שורה, למשל: שיטים, סיגלונים',
        onclick: () => {
          const v = spIn.value.trim();
          if (!v) { spIn.focus(); return; }
          if (!/,$/.test(v)) spIn.value = v + ', ';
          t.species = spIn.value; changed(); markSpChips();
          spIn.focus();
          toast('הקלד או בחר עוד מין');
        } }, icon('plus'), 'עוד מין');
      spExtra.refresh = () => {
        const { tok } = lastTok();
        const on = !!singularOf(tok);
        plBtn.classList.toggle('on', on); plBtn.setAttribute('aria-pressed', String(on));
        plBtn.textContent = on ? 'רבים ✓' : 'רבים';
      };
      spExtra.row = h('div', { class: 'row sp-tools' }, plBtn, moreBtn, spMeter);
    }
    markSpChips();

    // הערות. צ'יפ של הערה שכבר כתובה מסומן, ולחיצה עליו מסירה אותה
    const notesIn = h('textarea', { class: 'in', 'data-clear': '', 'aria-label': 'הערות וטיפול מומלץ', oninput: e => { t.notes = e.target.value; markNoteChips(); changed(); } });
    notesIn.value = t.notes || '';
    // (1.254) הערות מסקר קודם: באפור, לחיצה מרוקנת לכתיבה, יציאה בלי לכתוב מחזירה
    ghostInput(notesIn, t, 'notes', null, v => { t.notes = v; markNoteChips(); changed(); });
    const noteParts = () => notesIn.value.split(/\s*[,.]\s*/).map(s => s.trim()).filter(Boolean);
    const markNoteChips = () => { const parts = noteParts(); for (const c of notesChips.children) c.classList.toggle('on', parts.includes(c.textContent)); };
    // בסקר מוצגות לפי א-ב, בלי קשר לסדר שבהגדרות
    const isCons = Construction.isConstruction(cur);
    const notesChips = h('div', { class: isCons ? 'chips' : 'chips safety-notes' }, heSort(isCons ? sug.constructionNotes || CONSTRUCTION_NOTES_SEED : sug.phrasesTop)
      // האות הראשונה של ההערה הראשונה בכל אות מודגשת קצת, כדי למצוא מהר איפה מתחילה כל אות
      .map((p, i, arr) => h('button', { class: !isCons && sug.phrasesHot && sug.phrasesHot.has(p) ? 'chip chip-top' : 'chip', type: 'button',
      onclick: () => {
        if (isGhost(t, 'notes')) notesIn.value = ''; // הערה מסקר קודם (אפור): צ'יפ מתחיל הערה חדשה
        const parts = noteParts();
        if (parts.includes(p)) notesIn.value = parts.filter(x => x !== p).join(', ');
        else { const cur0 = notesIn.value.trim(); notesIn.value = cur0 ? cur0.replace(/[,.]$/, '') + ', ' + p : p; }
        t.notes = notesIn.value; ghostDrop(t, 'notes'); markNoteChips(); ghostMark(notesIn, t, 'notes'); changed(); notesIn.dispatchEvent(new Event('fit'));
        refreshSuggestions();
      } }, i && arr[i - 1].trim()[0] === p.trim()[0] ? p : [h('b', { class: 'chip-l' }, p.slice(0, 1)), p.slice(1)])));
    markNoteChips();

    // דחיפות
    // תקין = בלי מספר עץ, והספירה של העצים הבאים ממשיכה בלעדיו
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'דחיפות' }, [[Core.OK, 'תקין'], ['כ', 'כ - כריתה'], ['1', '1 - מיידי'], ['2', '2 - חצי שנה'], ['', 'ללא']].map(([v, label]) =>
      h('button', { type: 'button', class: (v ? 'v-' + (v === Core.OK ? 'ok' : v) : '') + ((t.urgency || '') === v ? ' on' : ''), onclick: e => {
        const num0 = t.num, notes0 = t.notes;
        // (1.254.2, ori) הערות אפורות מסקר קודם שלא נגעו בהן: שינוי דחיפות מוחק אותן (הסקר של היום קובע)
        if (isGhost(t, 'notes')) { t.notes = ''; delete t.ghost.notes; }
        const others = applyUrgency(t, v); changed();
        [...seg.children].forEach(b => b.classList.toggle('on', b === e.currentTarget));
        if (t.num !== num0 || t.notes !== notes0) { renderTreeList(); renderEditor(); }
        if (others.length) toast(`מספרי העצים עודכנו (${others.length} עצים)`);
      } }, label)));

    // נ"צ
    const gpsBox = h('span', { class: 'gps-inline', id: 'gpsBox' });
    renderGps(t, gpsBox);

    const photosBox = h('div', { id: 'photosBox' });
    const build = Construction.isConstruction(cur) ? constructionFields(t, changed, spIn) : null;

    pane.replaceChildren(
      h('div', { class: 'card stack' },
        // הצילום ראשון בטופס, כדי לא לפספס אותו (ori, כל סוגי הסקרים)
        h('div', {},
          h('label', { class: 'f' }, 'תמונות'),
          h('div', { class: 'row', style: 'margin-bottom:10px' },
            h('button', { class: 'btn primary big', id: 'shootBtn', onclick: takePhotos }, icon('camera'), 'צלם'),
            h('button', { class: 'btn big', onclick: () => pickPhoto('galInput') }, icon('image'), 'מהגלריה'),
            gpsBox),
          photosBox),
        h('div', { class: 'grid2' },
          h('div', {}, field('מספר העץ', numIn), dupHint, splitWrap,
            h('label', { class: 'row', style: 'margin-top:6px;cursor:pointer', title: 'נשמר בסקר לגיבוי. בהפקת דוח שואלים אם לכלול אותו' },
              refChk,
              h('span', {}, 'לא להתייחסות (גיבוי בלבד)')), refBox),
          h('div', {}, field('מין עץ', build ? speciesCombo(spIn, t) : safetySpeciesCombo(spIn)), build ? null : spExtra.row)),
        // כפתור מדידה בכל עץ בסקר לבנייה: עץ שסומן נפתח במקומו, ועץ שלא סומן נפתח לסימון (הנגיעה הבאה מסמנת אותו)
        build ? h('div', { class: 'row plan-tag' },
          h('span', { class: 'muted small' }, t.px != null ? (t.pref ? `במדידה: עץ של המודד${t.pname ? ' ' + t.pname : ''}` : 'במדידה: עץ שסימנתי')
            : cur.plan ? 'לא סומן במדידה' : 'אין מדידה בסקר'),
          h('button', { class: 'btn', onclick: () => openPlan(t.id) }, icon('pin'), t.px != null ? 'הצג במדידה' : cur.plan ? 'סמן במדידה' : 'טען מדידה')) : null,
        build ? null : spChips,
        build ? null : pineWrap,
        build,
        field(build ? 'הערות' : 'הערות וטיפול מומלץ', notesIn),
        build ? null : fitMeter(notesIn, 'notes'),
        notesChips,
        build ? null : field('דחיפות', seg),
        h('div', { class: 'editor-foot' },
          h('button', { class: 'btn danger', onclick: deleteTree }, icon('trash'), 'מחק עץ'),
          build ? null : h('button', { class: 'btn', onclick: () => duplicateTree(t) }, icon('copy'), 'שכפל עץ'),
          h('button', { class: 'btn primary', onclick: addTree }, icon('plus'), 'עץ הבא'))));
    renderPhotos();
  }

  // כמה מקום נשאר בשורה בדוח (מין העץ / ההערות בסקר בטיחות). טקסט ארוך מוקטן בדוח, ומעבר למקסימום נחתך
  function fitMeter(input, kind) {
    const el = h('span', { class: 'fit-meter small', role: 'status' });
    if (Construction.isConstruction(cur) || !window.ReportPrint || !ReportPrint.textFit) return el;
    const upd = () => {
      const v = (input.value || '').trim();
      const f = ReportPrint.textFit(v, kind);
      el.classList.toggle('over', f.over);
      el.classList.toggle('shrink', !f.over && f.scale < 1);
      el.textContent = !v ? '' : f.over ? `ארוך מדי לשורה בדוח: ייחתך. לקצר בכ-${-f.left} תווים`
        : f.scale < 1 ? `נשארו כ-${f.left} תווים (הכתב בדוח יוקטן)` : `נשארו כ-${f.left} תווים`;
    };
    input.addEventListener('input', upd);
    input.addEventListener('change', upd);
    input.addEventListener('fit', upd);
    upd();
    return el;
  }
  // לפני הפקת דוח: עצים שהמין או ההערות שלהם ארוכים מדי לשורה בדוח
  function fitWarnings(survey) {
    if (!window.ReportPrint || !ReportPrint.textFit) return [];
    const w = [];
    for (const t of Core.sortTrees(survey.trees).filter(Core.hasContent)) {
      const name = 'עץ ' + (t.num || t.species);
      if (ReportPrint.textFit(t.species, 'species').over) w.push(`${name}: מין העץ ארוך מדי לשורה בדוח ויחתך.`);
      if (ReportPrint.textFit(Core.notesCell(t), 'notes').over) w.push(`${name}: ההערות ארוכות מדי לשורה בדוח ויחתכו.`);
    }
    return w;
  }

  // מין עץ בסקר לבנייה: רשימה נפתחת (חץ), חיפוש לפי חלק מהשם, ו-X שמנקה. רק שמות מהתבנית
  function speciesCombo(input, t) {
    input.removeAttribute('list');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('data-noclear', ''); // יש לו X משלו
    // Unknown ראשון, כמו ברשימה בתבנית
    const names = [...Construction.SPECIES.keys()].filter(n => n.trim());
    const menu = h('div', { class: 'combo-menu hidden', role: 'listbox' });
    const show = all => {
      const norm = v => v.replace(/[\u00a0\s]+/g, ' ').trim().toLowerCase();
      const q = all ? '' : norm(input.value);
      const list = q ? names.filter(n => norm(n).includes(q)) : names;
      menu.replaceChildren(...(list.length ? list.map(n => h('button', { type: 'button', class: 'combo-opt', role: 'option',
        onmousedown: e => e.preventDefault(),
        onclick: () => { input.value = n; t.species = n; hide(); input.dispatchEvent(new Event('change')); input.dispatchEvent(new Event('input')); } }, n.trim()))
        : [h('div', { class: 'muted small', style: 'padding:10px' }, 'אין מין כזה ברשימה')]));
      menu.classList.remove('hidden');
    };
    const hide = () => menu.classList.add('hidden');
    input.addEventListener('input', e => { if (e.isTrusted) show(false); });
    input.addEventListener('focus', () => show(!input.value.trim() || Construction.SPECIES.has(Construction.canonSpecies(input.value))));
    input.addEventListener('blur', () => setTimeout(hide, 150));
    const arrow = h('button', { type: 'button', class: 'combo-btn', 'aria-label': 'פתח רשימת מינים', onmousedown: e => e.preventDefault(),
      onclick: () => { if (menu.classList.contains('hidden')) { show(true); input.focus(); } else hide(); } }, '▾');
    const clear = h('button', { type: 'button', class: 'combo-btn', 'aria-label': 'נקה', onmousedown: e => e.preventDefault(),
      onclick: () => { input.value = ''; t.species = ''; input.dispatchEvent(new Event('input')); input.dispatchEvent(new Event('change')); input.focus(); show(true); } }, '✕');
    return h('div', { class: 'combo' }, h('div', { class: 'combo-row' }, input, clear, arrow), menu);
  }

  // סקר לבנייה: מה שממלאים בשטח (כמו בגיליון סקר בתבנית), ומתחת הערכים שהאקסל מחשב
  function constructionFields(t, changed, spIn) {
    const autoBox = h('div', { class: 'value-box', role: 'status' });
    const showAuto = () => {
      const c = Construction.compute(t, Construction.settingsOf(cur));
      const fmt = (v, d) => v == null ? '—' : (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('he-IL');
      const item = (label, v) => h('span', { class: 'auto-item' }, label + ': ', h('b', {}, v));
      autoBox.replaceChildren(...[
        h('div', { class: 'muted small' }, 'מחושב אוטומטית, כמו באקסל'),
        h('div', { class: 'auto-grid' },
          item('קוטר גזע', fmt(c.I, 1) + ' ס"מ'),
          item('ערך מין', c.L == null ? '—' : c.L),
          item('סך ערך', c.N == null ? '—' : c.N + '/20' + (c.N != null ? ' · ' + c.cat : '')),
          item('אזור שורשים מוגן', fmt(c.O, 2) + " מ'"),
          item('שווי עץ', c.P == null ? '—' : '₪' + fmt(c.P, 0))),
        (t.species || '').trim() && !c.known ? h('div', { class: 'small', style: 'color:var(--danger)' }, 'המין לא ברשימת המינים של התבנית. בחר מהרשימה כדי שיחושבו ערך מין ושווי.') : null,
        c.exempt ? h('div', { class: 'small muted' }, 'מין פטור מרישיון: סך ערך 0.') : null,
        c.palm ? h('div', { class: 'small muted' }, cur.cset && cur.cset.resExempt === false ? 'דקל: השווי לפי הגובה.' : 'דקל: פטור בתכנית בייעוד מגורים (ניתן לשנות בפרטי הסקר).') : null,
        c.P === 0 && c.N ? h('div', { class: 'small muted' }, 'שווי 0 (עץ מתחת ל-2 מ\' או קוטר קטן מהסף), ולכן אין אזור שורשים אלא אם הייעוד שימור.') : null].filter(Boolean));
      autoBox.dataset.cat = c.cat;
    };
    showAuto();
    const upd = () => { changed(); showAuto(); drawSt(); };
    const measure = ([k, label]) => field(label, ghostInput(h('input', { class: 'in', inputmode: 'decimal', value: t[k] == null ? '' : t[k],
      oninput: e => { t[k] = e.target.value.trim(); upd(); } }), t, k, null, v => { t[k] = v; upd(); }));
    const score = ([k, label]) => {
      const seg = h('div', { class: 'seg score', role: 'group', 'aria-label': label }, [0, 1, 2, 3, 4, 5].map(v =>
        h('button', { type: 'button', class: String(t[k]) === String(v) ? 'on' : '', onclick: e => {
          t[k] = String(t[k]) === String(v) ? null : v; upd();
          [...seg.children].forEach(b => b.classList.toggle('on', b === e.currentTarget && t[k] != null));
        } }, String(v))));
      return field(label + ' (0-5)', seg);
    };
    const curTr = Construction.transplantOf(t);
    const trSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'היתכנות העתקה' }, Construction.TRANSPLANT.map(v =>
      h('button', { type: 'button', class: curTr === v ? 'on' : '', onclick: e => {
        t.transplant = Construction.transplantOf(t) === v ? '' : v; changed();
        [...trSeg.children].forEach(b => b.classList.toggle('on', b === e.currentTarget && !!t.transplant));
      } }, v)));
    // ייעוד (סטטוס מוצע, עמודה BC באקסל): לחיצה על הנבחר מנקה. משם TREES ב-BricsCAD צובע את העץ.
    // בלי בחירה ידנית: ייעוד אוטומטי (פטור בתכנית מגורים, קוטר קטן מהסף), מסומן כ"אוטומטי" (1.81.0)
    const stSeg = h('div', { class: 'seg status-seg', role: 'group', 'aria-label': 'ייעוד' });
    const stNote = h('div', { class: 'small muted' });
    let lastEff;
    const drawSt = () => {
      const st = Construction.settingsOf(cur), eff = Construction.statusOf(t, st), auto = Construction.autoStatus(t, st), man = Construction.manualStatus(t);
      // ייעוד אוטומטי שהשתנה (למשל אחרי הקלדת קוטר): גם הוא נכתב לאקסל מיד
      if (lastEff !== undefined && lastEff !== eff) Sync.statusChanged(cur);
      lastEff = eff;
      stSeg.replaceChildren(...Construction.STATUSES.map(x => h('button', { type: 'button', class: (eff === x.key ? 'on' : '') + (eff === x.key && !man ? ' auto' : ''),
        style: `--c:${x.color};--ci:${x.ink}`, onclick: () => {
          t.status = Construction.statusOf(t, Construction.settingsOf(cur)) === x.key ? '' : x.key; t.statusAt = Date.now(); upd(); saveNow(); Sync.statusChanged(cur);
        } }, x.key)));
      stNote.replaceChildren(...(!man && auto ? ['אוטומטי: ' + auto.why + '. אפשר לבחור ייעוד אחר.']
        : man && auto && auto.status !== eff ? [h('button', { type: 'button', class: 'linkish', onclick: () => { delete t.status; t.statusAt = Date.now(); upd(); saveNow(); Sync.statusChanged(cur); } }, `חזרה לייעוד האוטומטי (${auto.status})`)] : []));
    };
    drawSt();
    // עץ מחוץ לגבולות המגרש: בלי פטור אוטומטי לעץ לא בוגר (קוטר קטן מהסף), 1.236.0
    const outLot = h('label', { class: 'row', style: 'cursor:pointer;gap:8px' },
      h('input', { type: 'checkbox', checked: !!t.outLot, style: 'width:24px;height:24px', onchange: e => {
        if (e.target.checked) t.outLot = true; else delete t.outLot;
        t.statusAt = Date.now(); upd(); saveNow();
      } }),
      h('span', {}, 'העץ מחוץ לגבולות המגרש (בלי פטור אוטומטי לעץ לא בוגר)'));
    // מין העץ: כשנבחר שם מהרשימה, נשמר בדיוק כמו בתבנית
    spIn.addEventListener('change', () => { const c = Construction.canonSpecies(t.species); if (c !== t.species) { t.species = c; spIn.value = c; changed(); } showAuto(); drawSt(); });
    constructionFields.refresh = showAuto;
    // סיבת כריתה (1.295.0): רק כשהעמודה נבחרה בפרטי הסקר. החץ פותח סיבות שכבר נכתבו בסקר הזה
    const cutField = () => {
      const ta = h('textarea', { class: 'in', rows: 1, style: 'min-height:52px;field-sizing:content', 'data-clear': '', 'aria-label': Construction.CUT_TITLE, oninput: e => { t.cutReason = e.target.value; changed(); } });
      ta.value = t.cutReason || '';
      return field(Construction.CUT_TITLE, suggestCombo(ta, () => [...new Set(cur.trees.filter(x => x !== t).map(Construction.cutReasonOf).filter(Boolean))], { arrow: true }));
    };
    return h('div', { class: 'stack' },
      h('div', { class: 'grid4' }, Construction.MEASURES.map(measure)),
      h('div', { class: 'grid2 scores' }, Construction.SCORES.map(score)),
      field('היתכנות העתקה', trSeg),
      field('ייעוד (סטטוס מוצע)', h('div', { class: 'stack', style: 'gap:4px' }, h('div', { class: 'row cad-row' }, stSeg, planBtn(t)), stNote, Construction.AUTO_STATUS ? outLot : null)),
      Construction.settingsOf(cur).cutCol ? cutField() : null,
      autoBox);
  }

  async function deleteTree() {
    const t = treeById(curTreeId);
    if (!t) return;
    if (!confirm(`למחוק את עץ ${t.num || ''}${t.photos.length ? ' ואת ' + t.photos.length + ' התמונות שלו' : ''}?`)) return;
    const sorted = Core.sortTrees(cur.trees), idx = sorted.indexOf(t);
    for (const p of t.photos) await DB.deletePhoto(p.id);
    cur.trees = cur.trees.filter(x => x !== t);
    curTreeId = neighborTree(sorted, idx);
    history.replaceState(null, '', `#/s/${cur.id}/trees` + (curTreeId ? `/t/${encodeURIComponent(curTreeId)}` : ''));
    await saveNow();
    renderTreeList();
    renderEditor();
  }

  // חלון קטן עם מקלדת מספרים. מחזיר מספר, או null אם דילגו
  function askNumber(title, sub) {
    return new Promise(resolve => {
      const inp = h('input', { class: 'in', type: 'number', inputmode: 'numeric', min: 0, style: 'font-size:28px;text-align:center' });
      const close = v => { ov.remove(); resolve(v); };
      const ok = () => { const v = inp.value.trim(); if (v !== '' && !isNaN(+v)) close(Number(v)); else inp.focus(); };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
      const ov = h('div', { class: 'modal' },
        h('div', { class: 'card stack', style: 'max-width:360px;width:90%' },
          h('h2', { style: 'margin:0;font-size:22px' }, title),
          sub ? h('div', { class: 'muted small' }, sub) : null,
          inp,
          h('div', { class: 'row', style: 'justify-content:space-between' },
            h('button', { class: 'btn', onclick: () => close(null) }, 'אחר כך'),
            h('button', { class: 'btn primary big', onclick: ok }, 'שמור'))));
      ov.__back = () => close(null); // ✕ / אחורה = "אחר כך"
      document.body.append(ov);
      setTimeout(() => inp.focus(), 50);
    });
  }

  // ---------- ערכים באפור (1.254, ori) ----------
  // ערך שהועתק (שכפול אורן, סקר חוזר מסקר קודם) נשמר בנתונים ומוצג באפור כל עוד לא שינו אותו.
  // o.ghost שומר את הערך שהועתק לכל שדה (trunks: מערך), והשדה אפור כל עוד הערך שבו זהה לזה.
  // לחיצה על שדה אפור מרוקנת אותו כדי לכתוב ישר; יציאה בלי לכתוב (או מחיקה של כל מה שנכתב) מחזירה את האפור
  const ghostSame = (a, b) => String(a == null ? '' : a).trim() === String(b == null ? '' : b).trim();
  function ghostVal(o, key, j) {
    const g = o && o.ghost; if (!g || !(key in g)) return undefined;
    return j == null ? g[key] : (g[key] || [])[j];
  }
  function isGhost(o, key, j) {
    const g = ghostVal(o, key, j);
    return g != null && g !== '' && ghostSame(j == null ? o[key] : (o[key] || [])[j], g);
  }
  // מסמן ערכים שהועתקו כאפורים. keys: אילו שדות (ברירת מחדל: loc, h, trunks של אורן)
  function ghostCopy(o, keys = ['loc', 'h', 'trunks']) {
    const g = {};
    for (const k of keys) {
      const v = o[k];
      if (Array.isArray(v)) { if (v.some(x => x != null && x !== '')) g[k] = v.slice(); }
      else if (v != null && String(v).trim() !== '') g[k] = v;
    }
    if (Object.keys(g).length) o.ghost = g; else delete o.ghost;
    return o;
  }
  const ghostMark = (el, o, key, j) => el.classList.toggle('ghost', isGhost(o, key, j));
  // (1.267.1, ori) מרגע שכתבו בשדה (הקלדה או צ'יפ) הערך שלו ולא אפור יותר, גם אם זהה לקודם:
  // נגיעה בפעם הבאה לא מוחקת את מה שנכתב. רק בנגיעה הראשונה בערך שהגיע מהסקר הקודם השדה מתרוקן
  function ghostDrop(o, key, j) {
    const g = o && o.ghost; if (!g || !(key in g)) return;
    if (j == null) delete g[key]; else if (Array.isArray(g[key])) g[key][j] = null;
    if (Object.keys(g).every(k => Array.isArray(g[k]) ? !g[k].some(x => x != null && x !== '') : g[k] == null || g[k] === '')) delete o.ghost;
  }
  // write=true: השדה כותב לנתונים דרך set. write=false: לשדה יש oninput משלו, ו-set רק מחזיר את הערך האפור
  function ghostInput(el, o, key, j, set, write) {
    let held = null; // הערך האפור, מרגע הלחיצה עד היציאה מהשדה
    ghostMark(el, o, key, j);
    el.addEventListener('focus', () => { if (!isGhost(o, key, j)) return; held = ghostVal(o, key, j); el.value = ''; el.classList.remove('ghost'); });
    el.addEventListener('input', () => {
      if (held != null && el.value === '') { set(held); return; } // השדה ריק: בנתונים נשאר האפור
      held = null; ghostDrop(o, key, j); // כתבו משהו: מעכשיו זה הערך של הסקר הזה
      if (write) set(el.value);
      if (el !== document.activeElement) ghostMark(el, o, key, j);
    });
    el.addEventListener('blur', () => { if (held != null && el.value === '') el.value = String(held); held = null; ghostMark(el, o, key, j); });
    return el;
  }

  // ---------- פרטי אורנים (1.116, ori) ----------
  // כשמין העץ הוא אורן (בירושלים): חלון שבו לכל אורן בשורה מיקום, גובה, קוטר לכל גזע ונ"צ (סמן על תצלום אוויר).
  // ההערות של העץ נשארות נפרדות. מזה יוצא "ריכוז אורנים" באקסל, בנוסף לדוח הרגיל
  const newPine = () => ({ id: uid(), loc: '', h: '', trunks: [''] });
  const pineNum = v => { const x = String(v == null ? '' : v).replace(',', '.').trim(); return x === '' || isNaN(+x) ? '' : +x; };
  // משנה את מספר האורנים בשורה (גם מהדיבור). t.pines נשאר מספר, לעמודה J באקסל (לא מודפסת)
  function setPineCount(t, n) {
    n = Math.max(0, Math.round(+n || 0));
    const list = Array.isArray(t.pineList) ? t.pineList : [];
    while (list.length < n) list.push(newPine());
    while (list.length > n) list.pop();
    t.pineList = list;
    t.pines = n || null;
  }
  function pineSummary(t) {
    const list = t.pineList || [];
    if (!list.length) return Core.pineCount(t) ? `${Core.pineCount(t)} אורנים, בלי פרטים` : 'אין פרטי אורנים';
    const miss = list.filter(p => Core.pineMissing(p).length).length;
    return `${list.length === 1 ? 'אורן אחד' : list.length + ' אורנים'}` + (miss ? ` · חסרים פרטים ב-${miss}` : ' · הכול מלא');
  }
  function toItm(lat, lon) {
    if (!window.proj4) return null;
    const p = window.proj4('WGS84', ITM, [lon, lat]);
    return { x: Math.round(p[0] * 10) / 10, y: Math.round(p[1] * 10) / 10 };
  }
  async function setPinePos(p, lat, lon, src) {
    await loadProj4().catch(() => {});
    p.lat = +lat.toFixed(7); p.lon = +lon.toFixed(7); p.src = src;
    const i = toItm(lat, lon);
    if (i) { p.itmX = i.x; p.itmY = i.y; } else { delete p.itmX; delete p.itmY; }
  }
  const gmapsUrl = (lat, lon) => `https://www.google.com/maps/search/?api=1&query=${(+lat).toFixed(6)},${(+lon).toFixed(6)}`;
  // מיקום מה-GPS המשותף (js/geo.js): מיידי כשה-GPS חם ומדויק, אחרת עד כמה שניות. מחזיר בצורה של GeolocationPosition
  async function myPos(o) {
    if (!window.Geo) return null;
    const b = await Geo.get(Object.assign({ good: 8, ok: 20, settle: 4000, timeout: 20000 }, o || {}));
    return b ? { coords: { latitude: b.lat, longitude: b.lon, accuracy: b.acc }, timestamp: b.t } : null;
  }

  // (1.151) המיקום שלי במפת סימון: נקודה כחולה + עיגול דיוק + אלומה לכיוון שאני מסתכל (מצפן, ובלי מצפן כיוון ההליכה),
  // וכפתור ◎ למרכז את המפה אליי. המצפן מתחיל מיד (באייפון צריך אישור בתוך הלחיצה), המפה מתחברת אחר כך עם attach
  function liveMe() {
    let map = null, dot = null, acc = null, pos = null, compass = null, wid = null, onOrient = null, raf = 0;
    const st = { follow: false };
    const hd = () => compass != null ? compass : pos && pos.hd != null && pos.spd > 0.6 ? pos.hd : null;
    const html = () => '<div class="me-rot"><svg viewBox="-60 -60 120 120" width="120" height="120">'
      + (hd() != null ? '<defs><radialGradient id="meG" r="1" cx="0" cy="0" gradientUnits="userSpaceOnUse" gradientTransform="scale(58)"><stop offset="0" stop-color="#1a73e8" stop-opacity=".65"/><stop offset="1" stop-color="#1a73e8" stop-opacity=".05"/></radialGradient></defs><path d="M0 0 L-28 -49 A56 56 0 0 1 28 -49 Z" fill="url(#meG)"/>' : '')
      + '<circle r="9" fill="#1a73e8" stroke="#fff" stroke-width="3"/></svg></div>';
    const draw = () => {
      if (!map || !pos) return;
      const ll = [pos.lat, pos.lon];
      if (!dot) {
        acc = L.circle(ll, { radius: pos.acc || 0, color: '#1a73e8', weight: 1, fillOpacity: .1, interactive: false }).addTo(map);
        dot = L.marker(ll, { interactive: false, keyboard: false, zIndexOffset: 500,
          icon: L.divIcon({ className: 'me-pin', iconSize: [120, 120], iconAnchor: [60, 60], html: html() }) }).addTo(map);
      } else { dot.setLatLng(ll); acc.setLatLng(ll).setRadius(pos.acc || 0); }
      const el = dot.getElement(), r = el && el.querySelector('.me-rot');
      if (r) {
        const cone = hd() != null;
        if (cone !== !!r.querySelector('path')) r.outerHTML = html();
        const r2 = el.querySelector('.me-rot'); if (r2) r2.style.transform = `rotate(${hd() || 0}deg)`;
      }
    };
    const redraw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };
    onOrient = e => {
      let h0 = null;
      if (e.webkitCompassHeading != null) h0 = e.webkitCompassHeading;
      else if (e.absolute && e.alpha != null) h0 = 360 - e.alpha;
      if (h0 == null) return;
      const so = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
      h0 = (h0 + so + 360) % 360;
      if (compass != null && Math.abs(((h0 - compass + 540) % 360) - 180) < 2) return;
      compass = h0; redraw();
    };
    const add = () => {
      if (!onOrient) return;
      if ('ondeviceorientationabsolute' in window) window.addEventListener('deviceorientationabsolute', onOrient);
      else window.addEventListener('deviceorientation', onOrient);
    };
    const D = window.DeviceOrientationEvent;
    try { if (D && typeof D.requestPermission === 'function') D.requestPermission().catch(() => null).then(add); else add(); } catch (_) { add(); }
    // GPS משותף: אם הוא כבר חם, הנקודה מופיעה מיד
    const key = {};
    const onFix = f => {
      if (!f) return;
      pos = f;
      if (st.follow && map) { st.follow = false; map.setView([pos.lat, pos.lon], Math.max(map.getZoom(), 19)); }
      redraw();
    };
    if (window.Geo) { pos = Geo.last(15000); wid = Geo.on(onFix); Geo.hold(key); }
    return {
      get pos() { return pos; },
      follow() { st.follow = true; },
      attach(m) {
        map = m;
        const Btn = L.Control.extend({ options: { position: 'topleft' }, onAdd: () => {
          const b = L.DomUtil.create('button', 'wl-mebtn');
          b.type = 'button'; b.title = 'המיקום שלי'; b.setAttribute('aria-label', 'המיקום שלי'); b.textContent = '◎';
          L.DomEvent.disableClickPropagation(b);
          b.onclick = () => { if (pos) map.setView([pos.lat, pos.lon], Math.max(map.getZoom(), 19)); else { st.follow = true; toast('מחפש את המיקום שלך…', 2000); } };
          return b;
        } });
        new Btn().addTo(map);
        draw();
      },
      stop() {
        if (wid) { wid(); Geo.release(key); } wid = null;
        if (onOrient) { window.removeEventListener('deviceorientationabsolute', onOrient); window.removeEventListener('deviceorientation', onOrient); onOrient = null; }
        if (raf) cancelAnimationFrame(raf); map = null;
      },
    };
  }

  // מפה עם סמן שגוררים בדיוק אל העץ (גם כשעומדים קצת רחוק). נגיעה במפה מעבירה את הסמן לשם. מחזיר [lat, lon] או null
  async function pickOnMap({ start, title, others }) {
    if (!navigator.onLine) { toast('אין קליטה: המפה צריכה אינטרנט', 3000); return null; }
    const me = liveMe(); // מתחיל כבר עכשיו, בתוך הלחיצה (אישור מצפן באייפון)
    try { await loadLeaflet(); } catch (e) { me.stop(); toast(e.message, 3000); return null; }
    let at = start;
    // בלי נקודת התחלה: המיקום שלי עכשיו. לא מחכים ל-GPS מדויק כדי לפתוח את המפה (עד 3 שניות, אחרת המיקום האחרון שנשמר),
    // והמפה עוברת אליי כשמגיעה מדידה
    if (!at) {
      const p = me.pos || (window.Geo && (await Geo.get({ good: 30, ok: 150, settle: 1500, timeout: 3000 }) || Geo.lastSaved()));
      at = p ? [p.lat, p.lon] : [31.7683, 35.2137];
      if (!me.pos) me.follow();
    }
    const L = window.L;
    const mapEl = h('div', { class: 'map-box' });
    const info = h('div', { class: 'small' });
    let close;
    const ov = h('div', { class: 'annot map-ov' },
      h('div', { class: 'annot-bar' },
        h('span', { class: 'sp', style: 'font-weight:600' }, title),
        h('button', { class: 'txt', onclick: () => close() }, 'ביטול'),
        h('button', { class: 'txt', onclick: async () => {
          const p = await myPos({ good: 10, ok: 30, settle: 2500 });
          if (!p) return toast('לא התקבל מיקום מה-GPS', 2500);
          const ll = [p.coords.latitude, p.coords.longitude];
          mk.setLatLng(ll); map.setView(ll, Math.max(map.getZoom(), 19)); upd();
        } }, '📍 אני כאן'),
        h('button', { class: 'txt save', onclick: () => { const c = mk.getLatLng(); close([c.lat, c.lng]); } }, 'שמור מיקום')),
      h('div', { class: 'annot-stage', style: 'position:relative;padding:0' }, mapEl),
      h('div', { class: 'map-info' }, info));
    document.body.append(ov);
    const map = L.map(mapEl, { zoomControl: true, attributionControl: true, maxZoom: 22 }).setView(at, 20);
    const base = {};
    for (const [name, [url, o]] of Object.entries(LAYERS)) base[name] = tileLayer(url, o);
    const pref = await DB.getKV('mapLayer', 'גוגל – לוויין');
    (base[pref] || base['גוגל – לוויין']).addTo(map);
    L.control.layers(base, null, { position: 'topleft', collapsed: false }).addTo(map);
    map.on('baselayerchange', e => DB.setKV('mapLayer', e.name));
    for (const o of others || []) L.circleMarker([o.lat, o.lon], { radius: 6, color: '#fff', weight: 2, fillColor: o.color || '#2e7d32', fillOpacity: 1 })
      .bindTooltip(o.label, { permanent: true, direction: 'top', offset: [0, -6] }).addTo(map);
    const pin = L.divIcon({ className: 'pine-pin', iconSize: [36, 48], iconAnchor: [18, 46],
      html: '<svg viewBox="0 0 36 48" width="36" height="48"><path d="M18 47C18 47 33 29 33 17A15 15 0 0 0 3 17C3 29 18 47 18 47Z" fill="#e53935" stroke="#fff" stroke-width="2.5"/><circle cx="18" cy="17" r="5.5" fill="#fff"/></svg>' });
    const mk = L.marker(at, { draggable: true, icon: pin, autoPan: true, zIndexOffset: 1000 }).addTo(map);
    const upd = () => {
      const c = mk.getLatLng(), i = toItm(c.lat, c.lng);
      info.textContent = 'גרור את הסמן האדום בדיוק אל העץ (או גע במפה במקום העץ). הנקודה הכחולה = אתה, האלומה = לאן אתה מסתכל. '
        + (i ? `רשת ישראל: ${Math.round(i.x)} / ${Math.round(i.y)} · ` : '') + `${c.lat.toFixed(6)}, ${c.lng.toFixed(6)}`;
    };
    mk.on('drag dragend', upd);
    map.on('click', e => { mk.setLatLng(e.latlng); upd(); });
    me.attach(map);
    upd();
    setTimeout(() => map.invalidateSize(), 50);
    const res = await new Promise(r => { close = r; });
    me.stop(); map.remove(); ov.remove();
    return res || null;
  }

  // החלון: לפי מספר האורנים בשורה. בלי שאלת "כמה" (ori, 1.271): נפתח ישר על אורן אחד, מוסיפים עוד מתוך החלון. onChange נקרא בכל שינוי
  async function openPines(t, onChange) {
    if (!(t.pineList || []).length) {
      setPineCount(t, Core.pineCount(t) || 1); // סקר ישן: הכמות שנרשמה
      onChange();
    }
    await loadProj4().catch(() => {});
    const list = h('div', { class: 'stack pine-list' });
    const countEl = h('b', { style: 'font-size:22px;min-width:2ch;text-align:center' });
    // מיקומים שכבר נכתבו בסקר הזה, לבחירה מהירה
    const locs = () => [...new Set(cur.trees.flatMap(x => (x.pineList || []).map(p => (p.loc || '').trim())).filter(Boolean))].slice(0, 10);
    const numIn = (p, k, ph) => ghostInput(h('input', { class: 'in', type: 'text', inputmode: 'decimal', placeholder: ph, value: p[k] == null ? '' : p[k], style: 'width:100%' }),
      p, k, null, v => { p[k] = pineNum(v); onChange(); }, true);
    const card = (p, i) => {
      const missEl = h('span', { class: 'small', style: 'color:var(--danger)' });
      const showMiss = () => { const m = Core.pineMissing(p); missEl.textContent = m.length ? 'חסר: ' + m.join(', ') : ''; };
      const ch = () => { onChange(); showMiss(); };
      const locIn = ghostInput(h('input', { class: 'in', value: p.loc || '', placeholder: 'למשל: בחצר האחורית, ליד השער' }), p, 'loc', null, v => { p.loc = v; ch(); }, true);
      const chips = h('div', { class: 'chips' }, ...locs().filter(l => l !== (p.loc || '').trim()).map(l => h('button', { class: 'chip', type: 'button', onclick: () => { p.loc = l; locIn.value = l; ghostDrop(p, 'loc'); ghostMark(locIn, p, 'loc'); ch(); } }, l)));
      const trunks = h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;align-items:center' });
      const drawTrunks = () => {
        if (!(p.trunks || []).length) p.trunks = [''];
        trunks.replaceChildren(...p.trunks.map((v, j) => h('span', { class: 'row', style: 'gap:2px;align-items:center' },
          ghostInput(h('input', { class: 'in', type: 'text', inputmode: 'decimal', value: v == null ? '' : v, placeholder: p.trunks.length > 1 ? `גזע ${j + 1}` : 'ס"מ', style: 'width:128px' }), // (1.205) רחב מספיק ל-3-4 ספרות גם כשה-X מוצג
            p, 'trunks', j, x => { p.trunks[j] = pineNum(x); ch(); }, true),
          p.trunks.length > 1 ? h('button', { class: 'icon-btn', type: 'button', title: 'הסר גזע', style: 'font-size:22px', onclick: () => {
            p.trunks.splice(j, 1); if (p.ghost && p.ghost.trunks) p.ghost.trunks.splice(j, 1);
            drawTrunks(); ch(); } }, '×') : null)),
          h('button', { class: 'btn small', type: 'button', onclick: () => { p.trunks.push(''); drawTrunks(); ch(); const ins = trunks.querySelectorAll('input'); ins[ins.length - 1].focus(); } }, icon('plus'), 'גזע נוסף'));
      };
      drawTrunks();
      const posEl = h('div', { class: 'small' });
      const drawPos = () => {
        const has = p.lat != null;
        posEl.replaceChildren(...(has ? [
          h('span', {}, (p.itmX != null ? `רשת ישראל: ${Math.round(p.itmX)} / ${Math.round(p.itmY)} · ` : '') + `גוגל: ${p.lat.toFixed(6)}, ${p.lon.toFixed(6)} `),
          h('a', { href: gmapsUrl(p.lat, p.lon), target: '_blank', rel: 'noopener' }, 'פתח בגוגל מפות')] : [h('span', { class: 'muted' }, 'אין נ"צ לאורן')]));
      };
      drawPos();
      const others = () => cur.trees.flatMap(x => (x.pineList || []).map((q, k) => ({ q, label: `${x.num || ''}${(x.pineList || []).length > 1 ? '/' + (k + 1) : ''}` })))
        .filter(o => o.q !== p && o.q.lat != null).map(o => ({ lat: o.q.lat, lon: o.q.lon, label: 'אורן ' + o.label, color: '#1b5e20' }))
        .concat(cur.trees.filter(x => x.lat != null && !(x.pineList || []).length).map(x => ({ lat: x.lat, lon: x.lon, label: 'עץ ' + (x.num || ''), color: '#607d8b' })));
      const gpsBtn = h('button', { class: 'btn', type: 'button', onclick: async () => {
        gpsBtn.disabled = true; gpsBtn.lastChild.textContent = 'מאתר…';
        const r = await myPos({ onProgress: b => { gpsBtn.lastChild.textContent = `מאתר… ±${Math.round(b.acc)}מ'`; } });
        gpsBtn.disabled = false; gpsBtn.lastChild.textContent = 'נ"צ כאן';
        if (!r) return toast('לא התקבל מיקום מה-GPS', 2500);
        await setPinePos(p, r.coords.latitude, r.coords.longitude, 'gps'); p.acc = Math.round(r.coords.accuracy);
        drawPos(); ch(); toast(`נ"צ נשמר (±${p.acc} מ'). אפשר לדייק בתצ"א`, 2500);
      } }, icon('pin'), h('span', {}, 'נ"צ כאן'));
      const mapBtn = h('button', { class: 'btn', type: 'button', onclick: async () => {
        const first = cur.trees.flatMap(x => x.pineList || []).find(q => q.lat != null);
        const start = p.lat != null ? [p.lat, p.lon] : t.lat != null ? [t.lat, t.lon] : first ? [first.lat, first.lon] : null;
        const ll = await pickOnMap({ start, title: `אורן ${i + 1}${t.num ? ' בעץ ' + t.num : ''}`, others: others() });
        if (!ll) return;
        await setPinePos(p, ll[0], ll[1], 'map'); delete p.acc;
        drawPos(); ch();
      } }, '🗺 סמן על תצ"א');
      const del = (t.pineList || []).length > 1
        ? h('button', { class: 'btn small danger', type: 'button', onclick: () => {
          if ((p.loc || p.h !== '' || p.lat != null) && !confirm(`למחוק את אורן ${i + 1} ואת הפרטים שלו?`)) return;
          t.pineList.splice(t.pineList.indexOf(p), 1); t.pines = t.pineList.length || null; onChange(); draw();
        } }, icon('trash'), 'מחק אורן') : null;
      // (1.161) שכפול: אורן חדש מיד אחרי זה, עם אותו מיקום, גובה וקטרי גזעים (בלי נ"צ).
      // (1.254) הערכים המשוכפלים באפור (ghostCopy), לחיצה מרוקנת לכתיבה
      const dup = h('button', { class: 'btn small', type: 'button', title: 'אורן חדש עם אותם פרטים, בלי נ"צ', onclick: () => {
        const k = t.pineList.indexOf(p) + 1;
        const np = Object.assign(newPine(), { loc: p.loc || '', h: p.h == null ? '' : p.h, trunks: (p.trunks || ['']).slice() });
        t.pineList.splice(k, 0, ghostCopy(np));
        t.pines = t.pineList.length; onChange(); draw();
        const c = list.children[k]; if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' });
        toast(`נוצר אורן ${k + 1} עם אותם פרטים. צריך לסמן לו נ"צ`, 2500);
      } }, '⧉ שכפל אורן');
      showMiss();
      return h('div', { class: 'card stack pine-card' },
        h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px' }, h('b', { style: 'font-size:18px' }, `🌲 אורן ${i + 1}`), missEl,
          h('span', { class: 'row', style: 'gap:6px' }, dup, del)),
        field('מיקום', locIn), chips,
        field('גובה (מ\')', numIn(p, 'h', 'מטר')),
        field('קוטר גזע (ס"מ), לכל גזע בנפרד', trunks),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, gpsBtn, mapBtn), posEl);
    };
    const draw = () => {
      countEl.textContent = t.pineList.length;
      list.replaceChildren(...t.pineList.map(card));
    };
    let done;
    const ov = h('div', { class: 'modal', style: 'align-items:stretch' },
      h('div', { class: 'card stack', style: 'max-width:640px;width:100%;margin:auto' },
        h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px' },
          h('h2', { style: 'margin:0;font-size:21px' }, `פרטי אורנים${t.num ? ' · עץ ' + t.num : ''}`),
          h('div', { class: 'row', style: 'gap:6px;align-items:center' }, h('span', { class: 'small' }, 'מספר אורנים:'),
            h('button', { class: 'btn', type: 'button', 'aria-label': 'פחות אורנים', onclick: () => {
              if (t.pineList.length <= 1) return;
              const last = t.pineList[t.pineList.length - 1];
              if ((last.loc || last.h !== '' || last.lat != null) && !confirm(`לאורן ${t.pineList.length} יש פרטים. למחוק אותו?`)) return;
              setPineCount(t, t.pineList.length - 1); onChange(); draw();
            } }, '−'), countEl,
            h('button', { class: 'btn', type: 'button', 'aria-label': 'עוד אורן', onclick: () => { setPineCount(t, t.pineList.length + 1); onChange(); draw(); list.lastChild.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, '+'))),
        h('div', { class: 'muted small' }, `מין העץ: ${(t.species || '').trim()}. הפרטים כאן נכנסים לריכוז האורנים בלבד, וההערות של העץ נשארות כמו שהן.`),
        list,
        h('div', { class: 'row', style: 'justify-content:flex-end' }, h('button', { class: 'btn primary big', onclick: () => done() }, 'סיום'))));
    draw();
    ov.__back = () => done(); // ✕ / אחורה = "סיום" (השינויים כבר נשמרו תוך כדי)
    document.body.append(ov);
    await new Promise(r => { done = r; });
    ov.remove();
    onChange();
  }
