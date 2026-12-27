// מדידה (DWG) בסקר לבנייה: טעינה והחלפה של קובצי מדידה (המסך עצמו ב-planview.js)
'use strict';
  // ---------- מדידה (DWG) בסקר לבנייה ----------
  // הקובץ נקרא פעם אחת לגאומטריה קטנה שנשמרת בטאבלט ובגוגל דרייב, כך שבשטח עובד גם בלי קליטה
  const planKey = p => 'plan:' + p.id;
  function pickFile(accept, multiple) {
    return new Promise(res => {
      const inp = h('input', { type: 'file', accept, class: 'hidden', multiple: !!multiple });
      inp.onchange = () => { res(multiple ? [...inp.files] : inp.files[0] || null); inp.remove(); };
      document.body.append(inp); inp.click();
    });
  }
  // באנדרואיד הבוחר מסנן לפי סוג קובץ (MIME), וסיומות שהוא לא מכיר (DWF, DWFx, DWG) יוצאות אפורות: שם בלי סינון,
  // וקובץ מסוג אחר נדחה אחרי הבחירה בהודעה
  const PLAN_ACCEPT = /Android/i.test(navigator.userAgent) ? '' : '.dwg,.dxf,.pdf,.dwfx,.dwf,.jpg,.jpeg,.png,.webp,image/*,application/pdf';
  const PLAN_EXT = /\.(dwg|dxf|pdf|dwfx|dwf|jpe?g|png|webp)$/i;
  // כמה קובצי מדידה בסקר: cur.plan = הראשי (עליו מסמנים ומשמש לאקסל ול-DXF), cur.planAlt = הנוספים
  const planList = s => [s.plan, ...(s.planAlt || [])].filter(Boolean);
  const planLabel = p => (p.file || p.name || 'מדידה') + (p.pageName ? ' · ' + p.pageName : '');
  // הקובץ המקורי של מדידה. דף נוסף מאותו קובץ (PDF / DWF / DWFx עם כמה דפים) לא שומר עותק משלו אלא מפנה לדף שנטען ראשון (p.src)
  async function planBlob(p, sv = cur) {
    for (const id of [p.id, p.src].filter(Boolean)) {
      const o = await DB.getPhoto('plandwg:' + id).catch(() => null);
      if (o && o.blob) return o.blob;
    }
    const src = (sv ? planList(sv) : []).find(q => q.id === p.src) || p, od = [p.odDwgId, src.odDwgId].find(x => x && x !== 'none');
    return od ? OD.download(od) : null;
  }
  // src: דף נוסף מקובץ שכבר שמור (בלי לשמור את הקובץ שוב)
  // quiet: בלי הודעה כשנכשל (טעינת דפים ברקע, דף שער ריק)
  async function readPlanFile(f, scale, page, src, quiet) {
    let r;
    try { r = await Plan.parseFileBg(f, page); }
    catch (e) { console.error(e); if (!quiet) alert(`לא הצלחתי לקרוא את ${f.name}: ` + e.message); return null; }
    const g = r.geom;
    if (!g.paths.length && !g.image) { if (!quiet) alert(`לא נמצאו קווים בקובץ ${f.name}`); return null; }
    const id = uid();
    await DB.putPhoto({ id: planKey({ id }), geom: g });
    if (!src || !src.id) await DB.putPhoto({ id: 'plandwg:' + id, blob: new Blob([f], { type: f.type || 'application/octet-stream' }), name: f.name });
    if (r.image) await DB.putPhoto({ id: 'planimg:' + id, blob: r.image });
    const p = { id, name: g.name, file: f.name, crs: g.crs, treeBlock: g.treeBlock, added: Date.now(), gv: g.v || 1 };
    if (page != null && src !== undefined) {
      // קובץ עם כמה דפים: איזה דף, ושמות כל הדפים (למעבר בין דפים במסך המדידה)
      p.page = page; p.pageName = src.names[page] || 'דף ' + (page + 1); p.pageNames = src.names;
      p.name = g.name + ' · ' + p.pageName;
      if (src.id) { p.src = src.id; p.odDwgId = 'none'; }
    }
    if (g.crs === 'paper') p.scale = scale || 250;
    return { p, g };
  }
  // טעינת קובץ אחד או כמה. כשכבר יש מדידה, הקבצים החדשים נוספים לסקר ושואלים איזה מהם הראשי
  async function loadPlanFile(file) {
    let files = file ? (Array.isArray(file) ? file : [file]) : await pickFile(PLAN_ACCEPT, true);
    files = (files || []).filter(Boolean);
    if (!files.length) return false;
    const bad = files.filter(f => !PLAN_EXT.test(f.name));
    if (bad.length) { toast(`${bad.map(f => f.name).join(', ')}: סוג קובץ לא נתמך. אפשר DWG, DXF, DWF, DWFx, PDF או תמונה`, 4500); files = files.filter(f => PLAN_EXT.test(f.name)); }
    if (!files.length) return false;
    toast(files.length > 1 ? `קורא ${files.length} קובצי מדידה…` : 'קורא את המדידה…', 2500);
    const had = !!cur.plan, added = [], bgStart = [];
    const add = r => { added.push(r); if (!cur.plan) cur.plan = r.p; else cur.planAlt = [...(cur.planAlt || []), r.p]; };
    for (const f of files) {
      // PDF / DWF / DWFx עם כמה דפים: שואלים באיזה דף להתחיל. כל דף שנפתח נשמר כמדידה משלו, אבל בפרטי הסקר הקובץ הוא שורה אחת
      // והדפים מתחלפים בתוך מסך המדידה (ori 1.259: 22 שורות מקובץ אחד היו קשות לעבודה)
      // ori 1.262: בלי לשאול: נטען הדף הראשון (שיש בו קווים, דף שער ריק מדלגים), והשאר נטענים ברקע אחרי שהוא נפתח (bgPages)
      const names = await Plan.filePages(f);
      if (names.length > 1) {
        for (let k = 0; k < names.length; k++) {
          const r = await readPlanFile(f, cur.plan && cur.plan.scale, k, { id: null, names }, k < names.length - 1);
          if (!r) continue;
          add(r); bgStart.push(r.p);
          if (names.length > 1) toast(`בקובץ ${names.length} דפים. שאר הדפים נטענים ברקע, ועוברים ביניהם מהכותרת במסך המדידה`, 4500);
          break;
        }
        continue;
      }
      const r = await readPlanFile(f, cur.plan && cur.plan.scale);
      if (r) add(r);
    }
    if (!added.length) return false;
    await saveNow(); Sync.kick(true);
    const gs = planGroups(cur);
    if (gs.length > 1) {
      const last = had ? added[added.length - 1].p : cur.plan;
      const pick = await askChoice('על איזה קובץ עובדים?', 'הקובץ הראשי הוא זה שנפתח במסך המדידה ועליו מסמנים את העצים. אפשר להחליף בכל רגע, והעצים שסימנת נשארים באותן קואורדינטות.',
        gs.map(g => ({ value: g.rep.id, label: groupLabel(g), primary: g.plans.includes(last), hint: g.main ? 'הראשי עכשיו' : added.some(a => g.plans.includes(a.p)) ? 'חדש' : null })));
      if (pick) await setMainPlan(pick, true);
    }
    const r = added.find(a => a.p === cur.plan) || added[added.length - 1], g = r.g;
    const nsv = Plan.surveyorTrees(g).length;
    toast(added.length > 1 && cur.plan !== r.p ? `נוספו ${added.length} קובצי מדידה`
      : g.crs === 'paper' ? 'השרטוט נטען. קנה מידה וכיול: בכפתור ⋯ במסך המדידה' : `המדידה נטענה${nsv ? `: ${nsv} עצים של המודד` : ''}${g.crs === 'itm' ? '' : ' (לא ברשת ישראל, בלי תצלום אוויר ו-GPS)'}`, 4500);
    for (const p of bgStart) bgPages(cur.id, p); // שאר הדפים ברקע (1.262)
    return true;
  }
  // דף אחר מקובץ שכבר בסקר: אם כבר נטען פותחים אותו, אחרת קוראים אותו מהקובץ השמור ומוסיפים (הראשי לא משתנה). מחזיר את המזהה
  async function planPage(p, k) {
    const have = planList(cur).find(q => planGroupKey(q) === planGroupKey(p) && q.page === k);
    if (have) return have.id;
    toast('קורא את הדף…', 2500);
    const id = await loadPage(cur.id, p, k, false);
    if (id === false) toast('הקובץ המקורי לא נמצא במכשיר. צריך קליטה (גוגל דרייב)', 4000);
    return id || null;
  }
  // דף אחד מקובץ שכבר בסקר -> מדידה חדשה בסקר sid. אותו דף שכבר נקרא (ברקע או מהכותרת) לא נקרא פעמיים.
  // הסקר נלקח חי בכל פעם (cur אם הוא פתוח, אחרת מהמכשיר), כדי לא לדרוס שינויים שנעשו בינתיים. מחזיר מזהה, null (נכשל) או false (אין קובץ)
  const pageJobs = new Map();
  function loadPage(sid, p, k, quiet) {
    const key = sid + ':' + planGroupKey(p) + ':' + k;
    if (pageJobs.has(key)) return pageJobs.get(key);
    const job = (async () => {
      const blob = await planBlob(p, cur && cur.id === sid ? cur : await DB.getSurvey(sid)).catch(() => null);
      if (!blob) return false;
      const r = await readPlanFile(new File([blob], p.file || 'מדידה'), p.scale, k, { id: planGroupKey(p), names: p.pageNames || [] }, quiet);
      const s = cur && cur.id === sid ? cur : await DB.getSurvey(sid);
      if (!s || s.deleted || !planList(s).some(q => planGroupKey(q) === planGroupKey(p))) return null; // הקובץ הוסר בינתיים
      const have = planList(s).find(q => planGroupKey(q) === planGroupKey(p) && q.page === k);
      if (have) return have.id;
      if (!r) { // לא לנסות שוב ברקע בכל פתיחה (דף שער ריק וכד')
        const own = planList(s).find(q => q.id === planGroupKey(p));
        if (own) { own.pageBad = [...new Set([...(own.pageBad || []), k])]; s === cur ? await saveNow() : await DB.putSurvey(s); }
        return null;
      }
      s.planAlt = [...(s.planAlt || []), r.p];
      s === cur ? await saveNow() : await DB.putSurvey(s);
      Sync.kick();
      return r.p.id;
    })().finally(() => pageJobs.delete(key));
    pageJobs.set(key, job);
    return job;
  }
  // ori 1.262: אחרי שהדף הראשון נטען, כל שאר הדפים של הקובץ נטענים ברקע, אחד אחד (גם לקבצים שהועלו קודם, בפתיחת המדידה)
  const bgRun = new Set();
  // קובץ ענק (1.274.1, ori: אקספו, DWFx של 70MB תקע את הטאבלט): נקרא ב-Worker, וכל דף מתחיל רק ברגע שקט
  // (15 שניות בלי מגע, בלי מצלמה / עריכת תמונה). ori: "שימשיך ברקע, ואם זה מפריע לעבודה שיחכה למנוחה"
  const BG_BIG = 25e6;
  let touchAt = 0, touchOn = false;
  async function bgQuiet() {
    if (!touchOn) { touchOn = true; for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { touchAt = Date.now(); }, true); }
    while (Date.now() - touchAt < 15000 || document.querySelector('.cam, .annot')) await new Promise(r => setTimeout(r, 5000));
  }
  async function bgPages(sid, p) {
    const names = p.pageNames || [], key = sid + ':' + planGroupKey(p);
    if (names.length < 2 || bgRun.has(key)) return;
    bgRun.add(key);
    try {
      const b = await planBlob(p, cur && cur.id === sid ? cur : await DB.getSurvey(sid)).catch(() => null), big = !!b && b.size > BG_BIG;
      let n = 0;
      for (let k = 0; k < names.length; k++) {
        const s = cur && cur.id === sid ? cur : await DB.getSurvey(sid);
        if (!s) break;
        const all = planList(s).filter(q => planGroupKey(q) === planGroupKey(p)), own = all.find(q => q.id === planGroupKey(p));
        if (!all.length) break;
        if (all.some(q => q.page === k) || (own && (own.pageBad || []).includes(k))) continue;
        if (big) { touchAt = Math.max(touchAt, Date.now()); await bgQuiet(); }
        const id = await loadPage(sid, p, k, true);
        if (id === false) break;
        if (id) n++;
      }
      if (n && cur && cur.id === sid) toast(`נטענו עוד ${n} דפים של ${p.file || 'הקובץ'}`, 2500);
    } catch (e) { console.warn('bg pages', e); }
    finally { bgRun.delete(key); }
  }
  async function setMainPlan(id, quiet) {
    const alt = cur.planAlt || [], np = alt.find(p => p.id === id);
    if (!np) return false;
    cur.planAlt = [cur.plan, ...alt.filter(p => p !== np)].filter(Boolean);
    cur.plan = np;
    await saveNow(); Sync.kick();
    if (!quiet) toast('הקובץ הראשי עכשיו: ' + planLabel(np), 2500);
    return true;
  }
  async function removePlan(p) {
    // הקובץ המקורי נשאר כשדף אחר מאותו קובץ עדיין בסקר
    const used = planList(cur).some(q => q !== p && q.src === p.id);
    for (const k of [planKey(p), used ? null : 'plandwg:' + p.id, 'planimg:' + p.id, 'planprep:' + p.id, 'planovr:' + p.id].filter(Boolean)) DB.deletePhoto(k).catch(() => {});
    const alt = (cur.planAlt || []).filter(x => x !== p);
    if (cur.plan === p) { cur.plan = alt[0] || null; cur.planAlt = alt.slice(1); }
    else cur.planAlt = alt;
    if (!cur.planAlt.length) delete cur.planAlt;
    await saveNow(); Sync.kick();
  }
  // גרירת קובץ מדידה מהמחשב אל מסך הסקר לבנייה
  function planDropOk() {
    return cur && Construction.isConstruction(cur) && location.hash.startsWith('#/s/') && !document.querySelector('.plan-ov, .modal');
  }
  function initPlanDrop() {
    let depth = 0, mark = null;
    const hasFiles = e => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
    const hide = () => { depth = 0; if (mark) { mark.remove(); mark = null; } };
    window.addEventListener('dragenter', e => {
      if (!hasFiles(e) || !planDropOk()) return;
      e.preventDefault(); depth++;
      if (!mark) { mark = h('div', { class: 'drop-plan' }, h('div', {}, icon('pin'), cur.plan ? 'שחרר כדי להוסיף קובץ מדידה' : 'שחרר כדי לטעון את המדידה')); document.body.append(mark); }
    });
    window.addEventListener('dragover', e => { if (hasFiles(e) && planDropOk()) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    window.addEventListener('dragleave', e => { if (mark && --depth <= 0) hide(); });
    window.addEventListener('drop', hide, true); // גם כשכרטיס המסמכים קלט את השחרור ועצר אותו
    window.addEventListener('drop', async e => {
      if (!hasFiles(e)) return;
      e.preventDefault(); hide();
      if (!planDropOk()) return;
      const fs = [...e.dataTransfer.files].filter(x => PLAN_EXT.test(x.name));
      if (!fs.length) { toast('הקובץ הזה לא נתמך. אפשר DWG, DXF, DWF, DWFx, PDF או תמונה', 3500); return; }
      if (await loadPlanFile(fs)) renderSurvey();
    });
  }
  const GEOM_V = 8; // 8 (1.290): עץ לפי הכיתוב של המודד בכל שכבה, עברית שהוקלדה במקלדת אנגלית בגופנים נוספים (kbdFonts), והסמלים שבכל שכבה (g.lp) לבחירה ביד. 7 (1.273): מידות, SPLINE, LEADER, כיסויים (WIPEOUT), סגנון של ATTRIB. 2: צבעים, סוגי קו, טקסטים ומילויים מהקובץ. 3: עצי המודד לפי שכבה (2TREE_PT). 4: בלי בלוקי כיתוב (ANOT0) בשכבת העצים. 5: בלוק שמצויר רחוק (TREE בקפלן 6) נחשב עץ רק ליד סמל עץ. 6: בלי קווים זעירים וכפולים (Revit בתוך המדידה הפיל את הטאבלט)
  const DWF_V = 6;
  const LAYERS_V = 8; // 8 (1.290): הסמלים שבכל שכבה (g.lp). DWF/DWFx נקרא מחדש רק כשבוחרים בו שכבות עצים (p.treeLayers)
  async function planGeom(p) {
    let d = await DB.getPhoto(planKey(p)), g = d && d.geom;
    // מדידה שנקראה בגרסה קודמת: קוראים שוב מהקובץ המקורי ששמור במכשיר, כדי שתיראה כמו ב-BricsCAD
    // גם מדידת DWG/DXF שנקראה לפני שנשמרו בה קווי הגבול (גבול חלקה) והשכבות
    // DWF/DWFx: השינויים מ-7 (מידות, SPLINE, כיסויים) הם רק ב-DWG/DXF. ori 1.274.1: DWFx של 70MB נקרא מחדש בכל פתיחה ונתקע
    const cad = /\.(dwg|dxf)$/i.test(p.file || ''), need = p.treeLayers ? LAYERS_V : cad ? GEOM_V : DWF_V;
    const old = g && ((g.v || 1) < need || ((!g.bounds || !g.layers) && cad));
    if (old && (!Plan.isPaper(p) || p.treeLayers)) {
      const blob = await planBlob(p).catch(() => null);
      if (blob) {
        try {
          toast('מעדכן את המדידה לגרסה החדשה…', 4000);
          const r = await Plan.parseFileBg(new File([blob], p.file || 'plan.dwg'), p.page);
          if (r.geom.paths.length) {
            g = r.geom;
            await DB.putPhoto({ id: planKey(p), geom: g });
            p.gv = g.v || need; p.odGeoId = null; // עולה שוב לגוגל דרייב, כדי שגם המכשיר השני יקבל
            await saveNow(); Sync.kick();
          }
        } catch (e) { console.warn('plan re-read', e); }
      } else if ((g.v || 1) < need && p.gv >= need && p.odGeoId) g = null; // במכשיר אחר כבר נקראה מחדש: מורידים
    }
    // נטענה במכשיר אחר: מגוגל דרייב
    if (!g) {
      if (!p.odGeoId) return null;
      const blob = await OD.download(p.odGeoId);
      if (!blob) return null;
      g = JSON.parse(await blob.text());
      await DB.putPhoto({ id: planKey(p), geom: g });
    }
    // DWF/DWFx/PDF שנקרא לפני 1.259: בלי חיתוך לחלונות התצוגה של הגיליון, ומסגרות של אריחי תמונה ציירו רשת על כל הדף.
    // קוראים שוב פעם אחת מהקובץ ששמור במכשיר (הקואורדינטות של הדף לא משתנות, העצים נשארים במקום)
    if ((!g.clip && /\.(pdf|dwfx?)$/i.test(p.file || '')) || (!g.tilesV && /\.dwfx$/i.test(p.file || ''))) { // tilesV: אריחי התמונה (1.261)
      const blob = await planBlob(p).catch(() => null);
      if (blob) {
        try {
          toast('מעדכן את השרטוט (בלי הרשת שברקע)…', 3000);
          const r = await Plan.parseFileBg(new File([blob], p.file), p.page);
          if (r.geom.paths.length || r.geom.image) {
            g = r.geom;
            await DB.putPhoto({ id: planKey(p), geom: g });
            if (r.image) { await DB.putPhoto({ id: 'planimg:' + p.id, blob: r.image }); p.odImgId = null; }
            p.odGeoId = null; // עולה שוב לגוגל דרייב, כדי שגם המכשיר השני יקבל
            await saveNow(); Sync.kick();
          }
        } catch (e) { console.warn('plan re-clip', e); }
      }
    }
    // דף PDF כבד שנשמר לפני 1.258.1: מורידים קווים זעירים/כפולים פעם אחת (הטאבלט קרס מזיכרון)
    let lighter = false;
    if (g.crs === 'paper' && !g.lite && g.paths && g.view && window.PlanFormats && PlanFormats.paperLite) {
      const n = g.paths.length;
      g.paths = PlanFormats.paperLite(g.paths, g.view[2], g.view[3]);
      g.lite = 1; lighter = g.paths.length < n;
    }
    // שרטוט שהוא תמונה: התמונה נשמרת לחוד
    let img = null;
    if (g.image) {
      const di = await DB.getPhoto('planimg:' + p.id);
      img = di && di.blob;
      if (!img && p.odImgId) { img = await OD.download(p.odImgId); if (img) await DB.putPhoto({ id: 'planimg:' + p.id, blob: img }); }
      // תמונת דף שיצאה שחורה כולה (נגמר הזיכרון בציור): בלי תמונה, רק הקווים
      if (img && g.crs === 'paper' && PlanFormats.blankImage && await PlanFormats.blankImage(img).catch(() => false)) {
        delete g.image; img = null; lighter = true;
      }
    }
    // מיקום לפי 2 נקודות עם נ"צ (1.274, p.geo): השרטוט השמור מובא לרשת ישראל (גם אחרי קריאה מחדש, וגם במכשיר שקיבל את הכיול בסנכרון)
    if (geoFix(p, g)) lighter = true;
    if (lighter) await DB.putPhoto({ id: planKey(p), geom: g });
    return { g, img };
  }
  function geoFix(p, g) {
    if (!Plan.geoSync(p, g)) return false;
    if (p.crs !== g.crs) { p.crs = g.crs; saveSoon(); }
    for (const k of ['planprep:' + p.id, 'planovr:' + p.id]) DB.deletePhoto(k).catch(() => {});
    return true;
  }
  // ori 1.261 ("ה-PDF באיכות נמוכה", "לא כל השרטוט של ה-DWF עלה"): מקור לתמונה החדה שבמסך המדידה, לפי הזום.
  // PDF: הדף מצויר ב-pdf.js מהקובץ השמור. DWFx: אריחי התמונה שבגיליון (g.tiles), ותמונה מוקטנת של כולם לזום רחוק (planovr:<id>)
  // blobOf: מאיפה הקובץ המקורי (ברירת מחדל: מדידה של הסקר. מדידה של הצעת מחיר: המסמך עצמו)
  async function planRaster(p, g, blobOf) {
    const pdf = /\.pdf$/i.test(p.file || '') && g.crs === 'paper', dwfx = /\.dwfx$/i.test(p.file || '') && g.tiles && g.tiles.length;
    if (!pdf && !dwfx) return null;
    const blob = await (blobOf || planBlob)(p).catch(() => null);
    if (!blob) return null;
    const bytes = await blob.arrayBuffer();
    if (pdf) { const r = await PlanFormats.pdfRaster(bytes, p.page); if (!g.image) r.basePpu = 0; return r; }
    const r = await PlanDwf.raster(bytes, g.tiles);
    const w = r.box[2] - r.box[0], hh = r.box[3] - r.box[1], ppu = Math.min(4096 / w, 4096 / hh, Math.sqrt(8e6 / (w * hh)));
    r.basePpu = ppu;
    r.overview = async () => {
      const key = 'planovr:' + p.id, d = await DB.getPhoto(key);
      let b = d && d.blob;
      if (!b) {
        const cv = await r.render(r.box, ppu);
        if (!cv) return null;
        b = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.85)); cv.width = cv.height = 0;
        if (!b) return null;
        await DB.putPhoto({ id: key, blob: b });
      }
      return URL.createObjectURL(b);
    };
    return r;
  }
  // קובץ עם כמה דפים = קבוצה אחת (ori 1.258.2): הדפים שנפתחו הם מדידות נפרדות בנתונים (p.src -> הדף שמחזיק את הקובץ),
  // אבל בפרטי הסקר יש שורה אחת לקובץ, והמעבר בין הדפים בתוך מסך המדידה
  const planGroupKey = p => p.src || p.id;
  function planGroups(s) {
    const m = new Map();
    for (const p of planList(s)) { const k = planGroupKey(p); if (!m.has(k)) m.set(k, []); m.get(k).push(p); }
    return [...m.entries()].map(([key, ps]) => {
      ps.sort((a, b) => (a.page || 0) - (b.page || 0));
      const main = ps.find(p => p === s.plan), withNames = ps.find(p => p.pageNames);
      return { key, plans: ps, rep: main || ps[0], names: withNames ? withNames.pageNames : null, main: !!main };
    });
  }
  const groupLabel = g => { const p = g.rep; return g.names && g.names.length > 1 ? `${p.file || p.name || 'מדידה'} · ${g.names.length} דפים` : planLabel(p); };
  // מסירים קובץ על כל הדפים שלו: קודם הדפים שמצביעים על הקובץ, ואחרון הדף שמחזיק אותו
  async function removeGroup(g) {
    for (const p of g.plans.filter(p => p.src)) await removePlan(p);
    for (const p of g.plans.filter(p => !p.src)) await removePlan(p);
  }
  // הרשימה שבכותרת מסך המדידה: קודם הדפים של הקובץ הפתוח (גם שעוד לא נפתחו), אחריהם שאר הקבצים, שורה לכל קובץ
  function planChoices(plan) {
    const gs = planGroups(cur), g = gs.find(x => x.key === planGroupKey(plan)), out = [];
    if (g && g.names && g.names.length > 1) {
      g.names.forEach((n, k) => {
        const q = g.plans.find(p => p.page === k);
        out.push(q ? { id: q.id, label: n, main: q === cur.plan } : { id: `pg:${g.rep.id}:${k}`, label: n, page: true });
      });
    } else if (g) out.push({ id: plan.id, label: planLabel(plan), main: g.main });
    for (const x of gs) if (x !== g) out.push({ id: x.rep.id, label: groupLabel(x), main: x.main, file: true });
    return out;
  }
  // planId: לפתוח קובץ מדידה מסוים בלי להחליף את הראשי (ori 1.246.3). המסך מקבל את הסקר עם plan = הקובץ הזה,
  // וכל השאר (עצים, תחומים, שמירה) הולך לסקר עצמו
  // לחיצה נוספת בזמן שהמדידה נטענת לא מתחילה קריאה שנייה (1.274.1)
  let planOpening = false;
  async function openPlan(focusId, planId, pickLayers) {
    if (planOpening) { toast('המדידה נפתחת…', 2000); return; }
    if (!cur.plan && !(await loadPlanFile())) return;
    const plan = (planId && planList(cur).find(p => p.id === planId)) || cur.plan;
    const sv = plan === cur.plan ? cur : new Proxy(cur, { get: (t, k) => k === 'plan' ? plan : Reflect.get(t, k) });
    let pg;
    planOpening = true;
    const slow = setTimeout(() => toast('פותח את המדידה…', 3000), 600);
    try { pg = await planGeom(plan); } catch (e) { console.error(e); }
    finally { clearTimeout(slow); planOpening = false; }
    const g = pg && pg.g;
    if (!g) { toast(plan.odGeoId ? 'לא הצלחתי להוריד את המדידה מגוגל דרייב. צריך קליטה' : 'המדידה עוד לא עלתה מהמכשיר שבו נטענה', 4000); return; }
    // דפים שעוד לא נטענו: ברקע (1.262), רק אחרי שהדף הזה מוכן (1.274.1: לפני כן שתי קריאות של אותו קובץ ענק במקביל)
    if (plan.pageNames && plan.pageNames.length > 1) bgPages(cur.id, plan);
    try { await loadLeaflet(); } catch (e) { toast(e.message, 3000); return; }
    const before = cur.trees.length;
    const imageUrl = pg.img ? URL.createObjectURL(pg.img) : null;
    const raster = await planRaster(plan, g).catch(e => { console.warn('plan raster', e); return null; });
    const openId = await PlanView.open({
      survey: sv, geom: g, imageUrl, raster, h, toast, uid, makeTree, focusId, pickLayers,
      plans: planChoices(plan),
      askNumber, askChoice, save: saveSoon, fileBase: () => fileBase(cur),
      tileLayer: name => tileLayer(...(LAYERS[name] || LAYERS['גוגל – לוויין'])),
    });
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    await saveNow();
    // קובץ אחר מתוך מסך המדידה: נפתח מיד עליו (הראשי לא משתנה)
    if (openId && openId.viewPlan) {
      // דף שעוד לא נטען מקובץ עם כמה דפים
      const pg = /^pg:(.+):(\d+)$/.exec(openId.viewPlan);
      const id = pg ? await planPage(planList(cur).find(q => q.id === pg[1]), +pg[2]) : openId.viewPlan;
      return openPlan(focusId, id || plan.id, openId.pickLayers);
    }
    if (openId && openId.switchTo) { await setMainPlan(openId.switchTo); return openPlan(focusId); }
    if (openId && treeById(openId)) { curTreeId = openId; go(`#/s/${cur.id}/trees/t/${encodeURIComponent(openId)}`); return; }
    if (!treeById(curTreeId)) autoPickTree();
    if (before !== cur.trees.length || tab !== 'trees') { renderSurvey(); return; }
    renderTreeList(); renderEditor();
  }

  // ori 1.274.2: "ברגע שהאפליקציה פתוחה, שיתחיל לעבוד" - דפים שעוד לא נטענו בכל הסקרים שלא הסתיימו, כבר בעליית האפליקציה
  // (לא רק כשפותחים את המדידה). רק קובץ ששמור במכשיר הזה (בלי להוריד קבצים כבדים מהדרייב), סקר אחרי סקר, קובץ ענק ברגע שקט (bgPages)
  async function bgAllPages() {
    for (const s0 of await DB.allSurveys().catch(() => [])) {
      if (s0.finished || !s0.plan) continue;
      for (const g of planGroups(s0)) {
        const own = g.plans.find(p => !p.src) || g.rep, n = (g.names || []).length;
        if (n < 2) continue;
        const bad = own.pageBad || [];
        if (g.names.every((_, k) => g.plans.some(p => p.page === k) || bad.includes(k))) continue;
        const local = await DB.getPhoto('plandwg:' + own.id).catch(() => null);
        if (local && local.blob) await bgPages(s0.id, own);
      }
    }
  }

  // ---------- מדידה שהיא מסמך (הצעת מחיר, 1.267) ----------
  // ori: בהצעת מחיר מעלים מדידה (DWG / DXF / DWF / DWFx / PDF / תמונה) בלי שתגיע לסקר. הקובץ עצמו שמור כמסמך (ListDocs),
  // השרטוט שנקרא נשמר במכשיר (plan:qd-<doc>-<page>), והעצים שסומנו עליו (ספירה להצעה) נשמרים במסמך: d.trees, d.planPolys, d.planBound.
  // d.pages[k] = פרטי המדידה של כל דף שנפתח, d.pageNames = שמות הדפים. save() שומר את מי שמחזיק את המסמך
  const docPlanKeys = d => Object.values(d.pages || {}).flatMap(p => [planKey(p), 'planimg:' + p.id, 'planprep:' + p.id, 'planovr:' + p.id]);
  async function dropDocPlan(d) { for (const k of docPlanKeys(d)) await DB.deletePhoto(k).catch(() => {}); }
  async function openDocPlan(d, blob, save, k, pickLayers) {
    if (!PLAN_EXT.test(d.name || '')) { toast('אפשר לפתוח כמדידה רק DWG, DXF, DWF, DWFx, PDF או תמונה', 3500); return; }
    const file = new File([blob], d.name, { type: blob.type || d.type || 'application/octet-stream' });
    d.pages = d.pages || {};
    if (!d.pageNames) { d.pageNames = await Plan.filePages(file); }
    const names = d.pageNames, multi = names.length > 1;
    if (k == null) k = d.page != null ? d.page : 0;
    // דף שכבר נקרא במכשיר הזה: מהמטמון. אחרת קוראים (בקובץ עם כמה דפים: מדלגים על דף שער בלי קווים)
    let p = d.pages[k], got = p && await DB.getPhoto(planKey(p)).catch(() => null), g = got && got.geom;
    if (g && p.treeLayers && (g.v || 1) < LAYERS_V) g = null; // נקראה לפני 1.290, ובחרו בה שכבות עצים
    if (!g) {
      toast('קורא את המדידה…', 2500);
      for (let i = k; i < (multi ? names.length : k + 1); i++) {
        let r;
        try { r = await Plan.parseFileBg(file, multi ? i : undefined); } catch (e) { console.error(e); if (!multi || i === names.length - 1) { alert(`לא הצלחתי לקרוא את ${d.name}: ` + e.message); return; } continue; }
        if (!r.geom.paths.length && !r.geom.image) { if (multi && i < names.length - 1) continue; toast(`לא נמצאו קווים בקובץ ${d.name}`, 3500); return; }
        k = i; g = r.geom;
        const old = d.pages[k];
        p = { id: 'qd-' + d.id + '-' + k, name: g.name, file: d.name, crs: g.crs, treeBlock: g.treeBlock, gv: g.v || 1 };
        if (multi) { p.page = k; p.pageName = names[k] || 'דף ' + (k + 1); p.name = g.name + ' · ' + p.pageName; }
        if (g.crs === 'paper') { p.scale = (old && old.scale) || 250; if (old && old.cal) p.cal = old.cal; }
        if (old && old.geo) p.geo = old.geo;
        if (old && old.treeLayers) p.treeLayers = old.treeLayers;
        await DB.putPhoto({ id: planKey(p), geom: g });
        if (r.image) await DB.putPhoto({ id: 'planimg:' + p.id, blob: r.image });
        d.pages[k] = p;
        break;
      }
      if (!g) return;
    }
    if (geoFix(p, g)) await DB.putPhoto({ id: planKey(p), geom: g });
    d.page = k;
    await save();
    try { await loadLeaflet(); } catch (e) { toast(e.message, 3000); return; }
    const im = g.image ? await DB.getPhoto('planimg:' + p.id).catch(() => null) : null;
    const imageUrl = im && im.blob ? URL.createObjectURL(im.blob) : null;
    const raster = await planRaster(p, g, async () => blob).catch(e => { console.warn('plan raster', e); return null; });
    // "סקר" קטן בשביל מסך המדידה: רק העצים והתחומים של המסמך
    const sv = { id: 'qdoc:' + d.id, plan: p, trees: d.trees || [], planPolys: d.planPolys || [], planBound: d.planBound };
    const keep = () => { d.trees = sv.trees; d.planPolys = sv.planPolys; d.planBound = sv.planBound; d.u = Date.now(); };
    const stem = (d.name || 'מדידה').replace(/\.[a-z0-9]{1,5}$/i, '');
    const res = await PlanView.open({
      survey: sv, geom: g, imageUrl, raster, h, toast, uid, pickLayers,
      makeTree: () => ({ id: uid(), num: '', species: '', notes: '', urgency: '', pines: null, split: false, photos: [], created: Date.now() }),
      plans: multi ? names.map((n, i) => ({ id: i === k ? p.id : 'pg:' + i, label: n })) : [],
      askNumber, askChoice, save: () => { keep(); save(); }, fileBase: () => stem,
      tileLayer: name => tileLayer(...(LAYERS[name] || LAYERS['גוגל – לוויין'])),
    });
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    keep(); await save();
    const pg = res && res.viewPlan && /^pg:(\d+)$/.exec(res.viewPlan);
    if (pg) return openDocPlan(d, blob, save, +pg[1]);
    if (res && res.viewPlan === p.id) return openDocPlan(d, blob, save, k, res.pickLayers); // אחרי מיקום לפי נ"צ או בחירת שכבות עצים
    const n = sv.trees.length;
    if (n) toast(`סומנו במדידה ${n} עצים`, 2500);
  }
