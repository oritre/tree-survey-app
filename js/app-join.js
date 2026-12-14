  // ---------- מוסדות נוספים (1.253, ori) ----------
  // ברשימת האורנים יש שורה אחת לכתובת, אבל באותה כתובת יש כמה מוסדות (לכל אחד סקר משלו, למשל מרשימת "כללי").
  // מפרטי הסקר משייכים לו סקרים של מוסדות אחרים, ובוחרים לכל אחד מה לאסוף משם:
  //   'pines' = רק האורנים (מה שנרשם בפרטי האורנים): נכנסים לריכוז האורנים של הסקר הזה, לא לדוח הסקר (t.ref + t.refPines=false)
  //   'all'   = כל העצים עם התמונות: נכנסים לדוח, ל-PDF ולריכוז האורנים
  // העצים מועתקים לסקר הזה (כך כל הייצואים עובדים כרגיל), מסומנים t.joinFrom = { sid, tid, num, name },
  // ומקבלים מספרים אחרי העצים של הסקר (link.shift קבוע, כך שעדכון שומר על אותם מספרים). בריכוז האורנים מופיעים
  // המספר המקורי ושם המוסד. s.joins = [{ sid, what, name, shift, at }]. "🔄 עדכן" מעתיק שוב מהסקר של המוסד.
  // סקר שאסף מוסד אחר: הסקר של אותו מוסד לא נספר שוב בריכוז האורנים של הרשימה (pinesGroup ב-app-export.js)

  const joinName = s => String((s && (s.siteName || s.site)) || 'מוסד').trim();
  const joinAddr = s => [s.street, s.city].map(x => String(x || '').trim()).filter(Boolean).join(', ');
  const joinNorm = v => String(v || '').replace(/["'״׳`.,\-]/g, ' ').replace(/\s+/g, ' ').trim();
  const joinWhat = w => w === 'all' ? 'כל העצים' : 'רק אורנים';
  const joinShiftNum = (v, k) => v == null || v === '' ? v : String(v).replace(/\d+/g, d => String(+d + k));

  // העצים שנאספים מהסקר של המוסד (בלי עצים שהוא עצמו אסף ממוסד אחר)
  function joinSrcTrees(src, what) {
    const own = t => !t.joinFrom && Core.hasContent(t);
    return what === 'all' ? Core.sortTrees((src.trees || []).filter(own)) : Reports.pineTrees(src).filter(own);
  }

  async function joinCopyTree(src, t, link) {
    const all = link.what === 'all';
    const keep = all ? ['species', 'notes', 'urgency', 'pines', 'pineList', 'split', 'lat', 'lon', 'acc', 'gpsTime', 'gpsSrc', 'ref', 'refPines']
      : ['species', 'pines', 'pineList', 'lat', 'lon', 'acc', 'gpsTime', 'gpsSrc'];
    const nt = Object.assign({ id: uid(), photos: [], created: Date.now() },
      Object.fromEntries(keep.filter(k => t[k] !== undefined).map(k => [k, typeof t[k] === 'object' && t[k] ? JSON.parse(JSON.stringify(t[k])) : t[k]])));
    nt.num = joinShiftNum(t.num, link.shift);
    if (all && t.okNum) nt.okNum = joinShiftNum(t.okNum, link.shift);
    // רק אורנים: לא בדוח הסקר, כן בריכוז האורנים
    if (!all) { nt.ref = true; nt.refPines = false; }
    nt.joinFrom = { sid: src.id, tid: t.id, num: String(t.num || '').trim(), name: joinName(src) };
    if (all) for (const p of t.photos || []) {
      // כמו בסקר חוזר (copySurvey): התמונה מועתקת לסקר הזה, או נשארת בקובץ של הסקר השני בענן ונטענת כשצריך
      const np = Object.assign({}, p, { id: uid() });
      delete np.odName; delete np.tgMsgId; delete np.tgVer;
      const d = await DB.getPhoto(p.id);
      if (d && d.blob) { delete np.odId; delete np.odVer; delete np.odShared; await DB.putPhoto(Object.assign({}, d, { id: np.id })); }
      else if (p.odId) { np.odShared = true; await DB.putPhoto({ id: np.id, thumb: d && d.thumb, w: p.w, h: p.h, cloud: true }); }
      else continue;
      nt.photos.push(np);
    }
    return nt;
  }

  // חתימה של העצים שנאספו (בלי מזהים ותמונות): אם השתנתה, ערכו אותם כאן
  const joinSig = (s, sid) => { const x = JSON.stringify(s.trees.filter(t => t.joinFrom && t.joinFrom.sid === sid).map(t => Object.assign({}, t, { id: 0, created: 0, photos: (t.photos || []).length }))); let k = 0; for (let i = 0; i < x.length; i++) k = (k * 31 + x.charCodeAt(i)) | 0; return k; };
  // מוריד מהסקר את העצים שנאספו מהמוסד sid (והתמונות שהועתקו להם)
  async function joinDrop(s, sid) {
    const gone = s.trees.filter(t => t.joinFrom && t.joinFrom.sid === sid);
    for (const t of gone) for (const p of t.photos || []) await DB.deletePhoto(p.id).catch(() => {});
    s.trees = s.trees.filter(t => !gone.includes(t));
    return gone.length;
  }

  // מעתיק (או מעתיק שוב) את העצים מהסקר של המוסד לפי link
  async function joinPull(s, src, link) {
    await joinDrop(s, src.id);
    const add = [];
    for (const t of joinSrcTrees(src, link.what)) add.push(await joinCopyTree(src, t, link));
    s.trees.push(...add);
    Object.assign(link, { name: joinName(src), at: Date.now(), sig: joinSig(s, src.id) });
    return add.length;
  }

  async function joinAdd(s, srcs, what) {
    s.joins = s.joins || [];
    let n = 0;
    for (const src of srcs) {
      if (s.joins.some(j => j.sid === src.id)) continue;
      // המספרים של המוסד מתחילים אחרי המספר הגבוה בסקר (גם מספר ישן של עץ תקין)
      const link = { sid: src.id, what, shift: +Core.nextNum(s.trees, true) - 1 };
      n += await joinPull(s, src, link);
      s.joins.push(link);
    }
    return n;
  }

  // חלון בחירת המוסדות: הסקרים שבמכשיר, קודם אלה שבאותה כתובת
  async function joinPick() {
    const s = cur;
    const have = new Set((s.joins || []).map(j => j.sid));
    const st = joinNorm(s.street), city = joinNorm(s.city);
    const streetOnly = v => joinNorm(v).replace(/\d+\S*/g, '').trim();
    const rank = x => joinNorm(x.street) && joinNorm(x.street) === st && (!city || !joinNorm(x.city) || joinNorm(x.city) === city) ? 0
      : st && streetOnly(x.street) && streetOnly(x.street) === streetOnly(s.street) ? 1 : 2;
    const cands = (await DB.allSurveys()).filter(x => !x.deleted && x.id !== s.id && !have.has(x.id) && !Construction.isConstruction(x))
      .map(x => ({ x, r: rank(x), pines: Reports.pineTotal(x), n: (x.trees || []).filter(Core.hasContent).length }))
      .sort((a, b) => a.r - b.r || String(b.x.date || '').localeCompare(String(a.x.date || '')));
    const picked = new Set();
    const q = h('input', { class: 'in', type: 'search', placeholder: 'חיפוש: שם, רחוב, סמל', style: 'width:100%' });
    const box = h('div', { class: 'stack', style: 'gap:6px;max-height:50vh;overflow:auto' });
    const okBtn = h('button', { class: 'btn primary big', disabled: true }, 'המשך');
    const draw = () => {
      const w = joinNorm(q.value).split(' ').filter(Boolean);
      const list = cands.filter(c => !w.length || w.every(k => joinNorm([joinName(c.x), c.x.street, c.x.city, c.x.code].join(' ')).includes(k)));
      box.replaceChildren(...(list.length ? list.slice(0, 80).map(c => h('label', { class: 'set-row', style: 'align-items:flex-start' },
        h('input', { type: 'checkbox', checked: picked.has(c.x.id), onchange: e => { e.target.checked ? picked.add(c.x.id) : picked.delete(c.x.id); okBtn.disabled = !picked.size; okBtn.textContent = picked.size ? `המשך (${picked.size})` : 'המשך'; } }),
        h('span', {}, h('b', {}, joinName(c.x)), c.r === 0 ? h('span', { class: 'badge soft', style: 'margin-inline-start:6px' }, 'באותה כתובת') : null,
          h('div', { class: 'muted small' }, [joinAddr(c.x), c.x.code ? 'סמל ' + c.x.code : '', c.x.date ? fmtDate(c.x.date) : '', `${c.n} עצים`, c.pines ? `🌲${c.pines}` : 'אין אורנים'].filter(Boolean).join(' · ')))))
        : [h('div', { class: 'muted' }, 'לא נמצאו סקרים במכשיר. סקר שנמצא רק בענן: פותחים אותו פעם אחת (מהרשימה או מחיפוש בענן) ואז הוא יופיע כאן.')]));
    };
    q.addEventListener('input', draw);
    draw();
    const ids = await new Promise(resolve => {
      const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) { ov.remove(); resolve(null); } } },
        h('div', { class: 'card stack', style: 'max-width:560px;width:94%' },
          h('h2', { style: 'margin:0;font-size:21px' }, 'שיוך מוסדות לסקר הזה'),
          h('div', { class: 'muted small' }, 'סמן את המוסדות שהעצים שלהם ייאספו לסקר הזה. למעלה המוסדות שבאותה כתובת.'),
          q, box,
          h('div', { class: 'row' }, okBtn, h('button', { class: 'btn', onclick: () => { ov.remove(); resolve(null); } }, 'ביטול'))));
      okBtn.onclick = () => { ov.remove(); resolve([...picked]); };
      document.body.append(ov);
    });
    if (!ids || !ids.length) return;
    const what = await askChoice('מה לאסוף מהמוסדות?', `${ids.length > 1 ? ids.length + ' מוסדות' : 'מוסד אחד'}. העצים מקבלים מספרים אחרי העצים של הסקר הזה.`, [
      { value: 'pines', primary: true, label: '🌲 רק אורנים', hint: 'רק מה שנרשם בפרטי האורנים. נכנס לריכוז האורנים של הסקר הזה, לא לדוח הסקר.' },
      { value: 'all', label: '🌳 כל העצים', hint: 'כל העצים עם ההערות והתמונות. נכנסים לדוח הסקר, ל-PDF ולריכוז האורנים.' }]);
    if (!what || cur !== s) return;
    const srcs = ids.map(id => cands.find(c => c.x.id === id).x);
    const n = await joinAdd(s, srcs, what);
    await saveNow();
    toast(`נאספו ${n} ${what === 'all' ? 'עצים' : 'עצים עם אורנים'} מ-${srcs.length > 1 ? srcs.length + ' מוסדות' : joinName(srcs[0])}`, 3500);
    renderSurvey();
  }

  async function joinRefresh(link) {
    const s = cur, src = await DB.getSurvey(link.sid);
    if (!src || src.deleted) { toast('הסקר של המוסד לא נמצא במכשיר', 3000); return false; }
    if (link.sig != null && joinSig(s, link.sid) !== link.sig
      && !confirm('שינויים שעשית כאן בעצים של המוסד הזה יוחלפו במה שכתוב בסקר של המוסד. להמשיך?')) return false;
    const n = await joinPull(s, src, link);
    await saveNow();
    toast(`עודכן: ${n} עצים מ-${joinName(src)}`, 3000);
    renderSurvey();
    return true;
  }

  async function joinSetWhat(link, what) {
    const was = link.what;
    if (was === what) return;
    link.what = what;
    if (!(await joinRefresh(link))) link.what = was;
  }

  async function joinRemove(link) {
    if (!confirm(`לבטל את השיוך של ${link.name || 'המוסד'}? העצים שנאספו ממנו יוסרו מהסקר הזה (בסקר של המוסד הם נשארים).`)) return;
    const s = cur;
    await joinDrop(s, link.sid);
    s.joins = (s.joins || []).filter(j => j !== link);
    if (!s.joins.length) delete s.joins;
    await saveNow();
    renderSurvey();
  }

  // הכרטיס בפרטי הסקר
  function joinCard() {
    const s = cur, links = s.joins || [];
    const rows = links.map(link => {
      const n = s.trees.filter(t => t.joinFrom && t.joinFrom.sid === link.sid).length;
      const info = h('div', { class: 'muted small' }, `${joinWhat(link.what)} · ${n} עצים`);
      const row = h('div', { class: 'stack', style: 'gap:4px;border-top:1px solid var(--line);padding-top:6px' },
        h('div', {}, h('b', {}, link.name || 'מוסד'), info),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
          ...['pines', 'all'].map(w => h('button', { class: 'chip' + (link.what === w ? ' on' : ''), onclick: () => joinSetWhat(link, w) }, joinWhat(w))),
          h('button', { class: 'btn', onclick: () => joinRefresh(link) }, '🔄 עדכן'),
          h('button', { class: 'btn danger', onclick: () => joinRemove(link) }, 'בטל שיוך')));
      // הסקר של המוסד השתנה אחרי האיסוף
      DB.getSurvey(link.sid).then(src => {
        if (!src || src.deleted) info.append(' · ', h('span', { style: 'color:var(--danger)' }, 'הסקר של המוסד לא במכשיר'));
        else {
          info.prepend(joinAddr(src) ? joinAddr(src) + ' · ' : '');
          if ((src.updated || 0) > (link.at || 0)) info.append(' · ', h('span', { style: 'color:var(--danger);font-weight:700' }, 'יש שינויים בסקר של המוסד: לחץ "🔄 עדכן"'));
        }
      }).catch(() => {});
      return row;
    });
    return h('div', { class: 'card stack', style: 'background:var(--surface-2)' },
      h('h3', { style: 'margin:0;font-size:18px' }, '🏫 מוסדות נוספים' + (links.length ? ` (${links.length})` : '')),
      h('div', { class: 'muted small' }, 'כמה מוסדות באותה כתובת: אוספים לסקר הזה את העצים מהסקרים שלהם. "רק אורנים" נכנס לריכוז האורנים בלבד, "כל העצים" נכנס גם לדוח. בריכוז האורנים מופיעים מספר העץ המקורי ושם המוסד.'),
      ...rows,
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: joinPick }, '➕ שייך מוסדות')));
  }
