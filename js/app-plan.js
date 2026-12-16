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
  async function planBlob(p) {
    for (const id of [p.id, p.src].filter(Boolean)) {
      const o = await DB.getPhoto('plandwg:' + id).catch(() => null);
      if (o && o.blob) return o.blob;
    }
    const src = planList(cur).find(q => q.id === p.src) || p, od = [p.odDwgId, src.odDwgId].find(x => x && x !== 'none');
    return od ? OD.download(od) : null;
  }
  // src: דף נוסף מקובץ שכבר שמור (בלי לשמור את הקובץ שוב)
  async function readPlanFile(f, scale, page, src) {
    let r;
    try { r = await Plan.parseFileBg(f, page); }
    catch (e) { console.error(e); alert(`לא הצלחתי לקרוא את ${f.name}: ` + e.message); return null; }
    const g = r.geom;
    if (!g.paths.length && !g.image) { alert(`לא נמצאו קווים בקובץ ${f.name}`); return null; }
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
  // בחירת דף מקובץ עם כמה דפים. all: גם "כל הדפים"
  function askPage(file, names, all) {
    return new Promise(resolve => {
      const done = v => { ov.remove(); resolve(v); };
      const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) done(null); } },
        h('div', { class: 'card stack', style: 'max-width:460px;width:92%;max-height:86vh' },
          h('h2', { style: 'margin:0;font-size:21px' }, 'איזה דף לפתוח?'),
          h('div', { class: 'muted small' }, `ב-${file} יש ${names.length} דפים. אפשר לעבור לדף אחר בכל רגע מהכותרת במסך המדידה.`),
          h('div', { class: 'stack', style: 'gap:6px;overflow:auto;min-height:0' },
            names.map((n, k) => h('button', { class: 'btn big block' + (k === 0 ? ' primary' : ''), style: 'text-align:right', onclick: () => done([k]) }, n))),
          all ? h('button', { class: 'btn block', onclick: () => done(names.map((_, k) => k)) }, `כל הדפים (${names.length})`) : null));
      document.body.append(ov);
    });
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
    const had = !!cur.plan, added = [];
    const add = r => { added.push(r); if (!cur.plan) cur.plan = r.p; else cur.planAlt = [...(cur.planAlt || []), r.p]; };
    for (const f of files) {
      // PDF / DWF / DWFx עם כמה דפים: שואלים באיזה דף להתחיל. כל דף שנפתח נשמר כמדידה משלו, אבל בפרטי הסקר הקובץ הוא שורה אחת
      // והדפים מתחלפים בתוך מסך המדידה (ori 1.259: 22 שורות מקובץ אחד היו קשות לעבודה)
      const names = await Plan.filePages(f);
      if (names.length > 1) {
        const pick = await askPage(f.name, names, false);
        if (!pick) continue;
        if (pick.length > 1) toast(`קורא ${pick.length} דפים…`, 2500);
        let first = null;
        for (const k of pick) {
          const r = await readPlanFile(f, cur.plan && cur.plan.scale, k, { id: first && first.id, names });
          if (!r) continue;
          if (!first) first = r.p;
          add(r);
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
    return true;
  }
  // דף אחר מקובץ שכבר בסקר: אם כבר נטען פותחים אותו, אחרת קוראים אותו מהקובץ השמור ומוסיפים (הראשי לא משתנה). מחזיר את המזהה
  async function planPage(p, k) {
    const srcId = p.src || p.id;
    const have = planList(cur).find(q => (q.src || q.id) === srcId && q.page === k);
    if (have) return have.id;
    toast('קורא את הדף…', 2500);
    const blob = await planBlob(p);
    if (!blob) { toast('הקובץ המקורי לא נמצא במכשיר. צריך קליטה (גוגל דרייב)', 4000); return null; }
    const r = await readPlanFile(new File([blob], p.file || 'מדידה'), p.scale, k, { id: srcId, names: p.pageNames || [] });
    if (!r) return null;
    cur.planAlt = [...(cur.planAlt || []), r.p];
    await saveNow(); Sync.kick();
    return r.p.id;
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
    window.addEventListener('drop', async e => {
      if (!hasFiles(e)) return;
      e.preventDefault(); hide();
      if (!planDropOk()) return;
      const fs = [...e.dataTransfer.files].filter(x => PLAN_EXT.test(x.name));
      if (!fs.length) { toast('הקובץ הזה לא נתמך. אפשר DWG, DXF, DWF, DWFx, PDF או תמונה', 3500); return; }
      if (await loadPlanFile(fs)) renderSurvey();
    });
  }
  const GEOM_V = 6; // 2: צבעים, סוגי קו, טקסטים ומילויים מהקובץ. 3: עצי המודד לפי שכבה (2TREE_PT). 4: בלי בלוקי כיתוב (ANOT0) בשכבת העצים. 5: בלוק שמצויר רחוק (TREE בקפלן 6) נחשב עץ רק ליד סמל עץ. 6: בלי קווים זעירים וכפולים (Revit בתוך המדידה הפיל את הטאבלט)
  async function planGeom(p) {
    let d = await DB.getPhoto(planKey(p)), g = d && d.geom;
    // מדידה שנקראה בגרסה קודמת: קוראים שוב מהקובץ המקורי ששמור במכשיר, כדי שתיראה כמו ב-BricsCAD
    // גם מדידת DWG/DXF שנקראה לפני שנשמרו בה קווי הגבול (גבול חלקה) והשכבות
    const old = g && ((g.v || 1) < GEOM_V || ((!g.bounds || !g.layers) && /\.(dwg|dxf)$/i.test(p.file || '')));
    if (old && !Plan.isPaper(p)) {
      const blob = await planBlob(p).catch(() => null);
      if (blob) {
        try {
          const r = await Plan.parseFileBg(new File([blob], p.file || 'plan.dwg'), p.page);
          if (r.geom.paths.length) {
            g = r.geom;
            await DB.putPhoto({ id: planKey(p), geom: g });
            p.gv = GEOM_V; p.odGeoId = null; // עולה שוב לגוגל דרייב, כדי שגם המכשיר השני יקבל
            await saveNow(); Sync.kick();
          }
        } catch (e) { console.warn('plan re-read', e); }
      } else if ((g.v || 1) < GEOM_V && p.gv >= GEOM_V && p.odGeoId) g = null; // במכשיר אחר כבר נקראה מחדש: מורידים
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
    if (lighter) await DB.putPhoto({ id: planKey(p), geom: g });
    return { g, img };
  }
  // ori 1.261 ("ה-PDF באיכות נמוכה", "לא כל השרטוט של ה-DWF עלה"): מקור לתמונה החדה שבמסך המדידה, לפי הזום.
  // PDF: הדף מצויר ב-pdf.js מהקובץ השמור. DWFx: אריחי התמונה שבגיליון (g.tiles), ותמונה מוקטנת של כולם לזום רחוק (planovr:<id>)
  async function planRaster(p, g) {
    const pdf = /\.pdf$/i.test(p.file || '') && g.crs === 'paper', dwfx = /\.dwfx$/i.test(p.file || '') && g.tiles && g.tiles.length;
    if (!pdf && !dwfx) return null;
    const blob = await planBlob(p).catch(() => null);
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
  async function openPlan(focusId, planId) {
    if (!cur.plan && !(await loadPlanFile())) return;
    const plan = (planId && planList(cur).find(p => p.id === planId)) || cur.plan;
    const sv = plan === cur.plan ? cur : new Proxy(cur, { get: (t, k) => k === 'plan' ? plan : Reflect.get(t, k) });
    let pg;
    try { pg = await planGeom(plan); } catch (e) { console.error(e); }
    const g = pg && pg.g;
    if (!g) { toast(plan.odGeoId ? 'לא הצלחתי להוריד את המדידה מגוגל דרייב. צריך קליטה' : 'המדידה עוד לא עלתה מהמכשיר שבו נטענה', 4000); return; }
    try { await loadLeaflet(); } catch (e) { toast(e.message, 3000); return; }
    const before = cur.trees.length;
    const imageUrl = pg.img ? URL.createObjectURL(pg.img) : null;
    const raster = await planRaster(plan, g).catch(e => { console.warn('plan raster', e); return null; });
    const openId = await PlanView.open({
      survey: sv, geom: g, imageUrl, raster, h, toast, uid, makeTree, focusId,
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
      return openPlan(focusId, id || plan.id);
    }
    if (openId && openId.switchTo) { await setMainPlan(openId.switchTo); return openPlan(focusId); }
    if (openId && treeById(openId)) { curTreeId = openId; go(`#/s/${cur.id}/trees/t/${encodeURIComponent(openId)}`); return; }
    if (!treeById(curTreeId)) autoPickTree();
    if (before !== cur.trees.length || tab !== 'trees') { renderSurvey(); return; }
    renderTreeList(); renderEditor();
  }
