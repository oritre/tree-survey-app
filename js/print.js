// הפקת PDF של הדוח, כמו "הפק PDF" בתוכנה במחשב (שם זה ייצוא של אקסל):
// מכתב + טבלה + נספח תמונות, שורות צהובות מוסתרות, ורק עמודים שיש בהם משהו.
// סקר בלי אף עץ יוצא כמכתב אישור קצר, כמו "אישורי תקינות".
// הציור נעשה ב-HTML לפי מבנה התבנית (template/layout.json, נוצר ב-tools/extract_layout.py),
// ומומר לקובץ PDF בתוך האפליקציה (toPdf).
(function (root) {
  'use strict';
  // מדידות מתוך PDF אמיתי שאקסל הפיק מהתבנית (184838 גן בית הכרם)
  const PAGE_W = 595.2, PAGE_H = 841.68;
  const PT_PER_CHAR = 5.868; // רוחב עמודה: נקודות לכל יחידת רוחב של אקסל
  const Y0 = 90.7, KY = 0.918; // שורה 1 מתחילה ב-90.7 נק', וגובה שורה מודפס = 0.918 מהגובה בגיליון
  const PAGE_STARTS = [56, 111, 164];
  const SHEET_PAGE_H = 759; // כמה גובה גיליון נכנס בעמוד
  const RIGHT_EDGE = 578; // הקצה הימני של עמודה A / K
  const FONT_K = 0.93; // גודל הגופן המודפס ביחס לגודל בגיליון
  const PAD = 2.2;

  // ---------- טקסט ארוך בשורת עץ ----------
  // הקטנה מקסימלית של הכתב בעמודות מין העץ וההערות. מעבר לזה הטקסט נחתך בדוח
  const MIN_FIT = 0.7;
  // רוחב הטקסט בשורת עץ בדוח (נקודות): B:C מין העץ, D:H ההערות. לפי רוחבי העמודות בתבנית
  const FIT_W = { species: (9.875 + 9.05) * PT_PER_CHAR - 2 * PAD, notes: (8.875 + 9.05 + 10.25 + 9.875 + 9.05) * PT_PER_CHAR - 2 * PAD };
  const FIT_PT = 11 * FONT_K;
  let measureCtx = null;
  function textWidth(text, pt, bold) {
    if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
    measureCtx.font = `${bold ? 700 : 400} ${pt}pt RepArial, Arimo, Arial, sans-serif`;
    return measureCtx.measureText(text).width * 72 / 96; // פיקסלים → נקודות
  }
  function fitScale(text, pt, avail, bold) {
    if (!text) return 1;
    const w = textWidth(text, pt, bold) + 0.5;
    return w <= avail ? 1 : Math.max(MIN_FIT, avail / w);
  }
  // כמה נכנס בשורה בדוח: scale = הקטנת הכתב (1 = בלי), left = כמה תווים עוד אפשר להוסיף (שלילי = ייחתך)
  function textFit(text, kind) {
    text = String(text || '').trim();
    const avail = FIT_W[kind];
    const w = text ? textWidth(text, FIT_PT) : 0;
    const per = text ? w / text.length : textWidth('אבגדה הוזחט', FIT_PT) / 11;
    const max = avail / MIN_FIT;
    return { scale: w <= avail ? 1 : Math.max(MIN_FIT, avail / w), over: w > max, left: Math.floor((max - w) / per), normalLeft: Math.floor((avail - w) / per) };
  }

  let layoutP = null;
  // טעינה שנכשלה (בלי קליטה ובלי עותק במטמון) לא נשמרת: בפעם הבאה מנסים שוב, אחרת ה-PDF נכשל עד שפותחים מחדש את האפליקציה
  const getLayout = () => layoutP || (layoutP = fetch('template/layout.json')
    .then(r => { if (!r.ok) throw new Error('לא נמצא מבנה הדוח'); return r.json(); })
    .catch(e => { layoutP = null; throw e; }));

  const colLetter = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const fmtDate = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y.slice(2)}`; };

  // הערכים שהאפליקציה כותבת לגיליון (כמו excel.js), לפי כתובת תא
  function sheetValues(survey, slots) {
    const v = {}, imgs = {}, fit = new Set();
    const place = Core.placeOf(survey);
    if (survey.code) Core.codesOf(survey.code).forEach((c, i) => { v[String.fromCharCode(66 + i) + '5'] = c; }); else v.A5 = ''; // בלי סמל מוסד / מנהל: גם הכותרת לא מודפסת
    if (survey.manager) v.B6 = survey.manager; else v.A6 = '';
    if (place.name) v.F9 = place.name;
    if (place.address) v.D10 = place.address;
    if (survey.date) { v.F2 = fmtDate(survey.date); v.B14 = fmtDate(survey.date); }
    const trees = Core.sortTrees(survey.trees).filter(Core.hasContent).slice(0, Core.MAX_TREES);
    trees.forEach((t, i) => {
      const r = Core.TREE_ROWS[i];
      v['A' + r] = String(t.num || '').trim();
      v['B' + r] = (t.species || '').trim();
      v['D' + r] = Core.notesCell(t);
      v['I' + r] = Core.urgencyCell(t);
      fit.add('B' + r); fit.add('D' + r);
    });
    putSlots(v, imgs, slots.slice(0, Core.BASE_PRINTED));
    return { v, imgs, trees, fit };
  }
  // תמונות הנספח לפי הסדר (i מ-0 בתוך העמודים), במשבצות של התבנית. imgs[תא] = מפתח התמונה (slotKey)
  function putSlots(v, imgs, slots, firstBlock) {
    const SR = SurveyExcel.SLOT_ROWS;
    slots.forEach((slot, i) => {
      const block = (firstBlock || 0) + Math.floor(i / 4), col = colLetter(11 + (i % 4));
      v[col + SR[block].label] = slot.label;
      imgs[col + SR[block].img] = slotKey(slot);
    });
  }
  const slotKey = slot => 's' + slot.index;
  // בלוק התבנית שבו תמונה (מ-0) מצוירת: 24 הראשונות בבלוקים 0-5, ומשם עמודים נוספים בתבנית של עמוד 3 (בלוקים 4-5)
  const blockOf = i => i < Core.BASE_PRINTED ? Math.floor(i / 4) : 4 + Math.floor(((i - Core.BASE_PRINTED) % Core.PER_EXTRA_PAGE) / 4);
  // יחס רוחב/גובה של תא התמונה בבלוק, כמו שהוא מצויר ב-renderArea (התמונה בתוך התא פחות 1.5 נק' מכל צד)
  function boxAspect(L, block) {
    const r0 = SurveyExcel.SLOT_ROWS[block].img;
    const m = L.merges.find(mm => mm[0] === r0 && mm[1] === 11);
    const r1 = m ? m[2] : r0;
    let h = 0;
    for (let r = r0; r <= r1; r++) h += L.rows[r][0];
    const w = (L.cols[11] || 9.05) * PT_PER_CHAR;
    return (w - 3) / (KY * h - 3);
  }

  // כמו בתוכנה במחשב: שורות צהובות לא מודפסות; עמוד 2/3 נפתחים לפי כמות העצים והתמונות (כמו באקסל)
  // כל אזור נפתח לפי מה שיש בו: טבלת העצים (A:I) לפי מספר העצים, הנספח (K:N) לפי מספר התמונות,
  // כדי שלא יודפס עמוד טבלה ריק רק בגלל שיש הרבה תמונות (ולהפך)
  function visibleRows(L, n, per2, per3) {
    const show = {};
    for (let r = 1; r <= L.lastRow; r++) show[r] = !L.rows[r][1];
    if (n > per2) SurveyExcel.PAGE2_ROWS.forEach(r => { show[r] = true; });
    if (n > per3) SurveyExcel.PAGE3_ROWS.forEach(r => { show[r] = true; });
    for (const r of L.yellow) show[r] = false;
    return show;
  }

  // (ori, 1.242.0) בכל טבלה רק המסגרת החיצונית עבה; כל הקווים בפנים (גם הכותרת וגם תאי התמונות) דקים,
  // בלי קשר לעובי שבתבנית. --pdf-bw שומר את העובי המדויק ב-PDF (הדפדפן מעגל כל קו דק ל-1px)
  const LINE_IN = 0.6, LINE_OUT = 1.5;
  function lineDiv(horiz, a, s0, s1, w, style, color) {
    const css = `${w}pt ${style} #${color}`;
    return horiz
      ? `<div class="pb" style="left:${s0}pt;top:${a - w / 2}pt;width:${s1 - s0}pt;height:0;border-top:${css};--pdf-bw:${w}pt"></div>`
      : `<div class="pb" style="left:${a - w / 2}pt;top:${s0}pt;width:0;height:${s1 - s0}pt;border-left:${css};--pdf-bw:${w}pt"></div>`;
  }
  // segs: קווים {horiz, a (y לקו אופקי, x לאנכי), s0, s1}. קווים שנוגעים זה בזה הם טבלה אחת; לכל טבלה מסגרת עבה סביבה
  function tableLines(segs) {
    const seen = new Set();
    segs = segs.filter(g => { const k = [g.horiz, g.a, g.s0, g.s1].map(v => typeof v === 'number' ? v.toFixed(2) : v).join('|'); return !seen.has(k) && seen.add(k); });
    const E = 0.5, n = segs.length, par = segs.map((_, i) => i);
    const find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    const box = g => g.horiz ? [g.s0, g.a, g.s1, g.a] : [g.a, g.s0, g.a, g.s1];
    const bx = segs.map(box);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const p = bx[i], q = bx[j];
      if (p[0] - E <= q[2] && q[0] - E <= p[2] && p[1] - E <= q[3] && q[1] - E <= p[3]) par[find(i)] = find(j);
    }
    const groups = new Map();
    segs.forEach((g, i) => {
      const k = find(i), b = bx[i], cur = groups.get(k);
      if (!cur) groups.set(k, { x0: b[0], y0: b[1], x1: b[2], y1: b[3], color: g.color });
      else { cur.x0 = Math.min(cur.x0, b[0]); cur.y0 = Math.min(cur.y0, b[1]); cur.x1 = Math.max(cur.x1, b[2]); cur.y1 = Math.max(cur.y1, b[3]); }
    });
    const parts = segs.map(g => lineDiv(g.horiz, g.a, g.s0, g.s1, LINE_IN, g.style, g.color));
    for (const t of groups.values()) {
      if (t.x1 - t.x0 < 1 || t.y1 - t.y0 < 1) continue; // קו בודד, לא טבלה
      const o = LINE_OUT / 2; // הפינות נסגרות
      parts.push(lineDiv(true, t.y0, t.x0 - o, t.x1 + o, LINE_OUT, 'solid', t.color), lineDiv(true, t.y1, t.x0 - o, t.x1 + o, LINE_OUT, 'solid', t.color),
        lineDiv(false, t.x0, t.y0, t.y1, LINE_OUT, 'solid', t.color), lineDiv(false, t.x1, t.y0, t.y1, LINE_OUT, 'solid', t.color));
    }
    return parts;
  }

  function textHtml(cell, value, style) {
    if (value != null) return esc(value);
    if (cell && cell.rt) {
      return cell.rt.map(([t, f]) => {
        const st = [];
        if (f && f.b) st.push('font-weight:700'); else if (f) st.push('font-weight:400');
        if (f && f.sz) st.push(`font-size:${f.sz * FONT_K}pt`);
        return `<span style="${st.join(';')}">${esc(t)}</span>`;
      }).join('');
    }
    if (cell && cell.t != null) return esc(cell.t);
    return '';
  }

  // מצייר אזור הדפסה אחד (A:I או K:N) לעמודים
  function renderArea(L, area, show, vals, photoUrls) {
    const [c0, c1] = area;
    // עמודה J לא מודפסת, אבל המיזוגים A:J (ההמלצות) ממורכזים עליה. בדוחות של אורי J ברוחב 6.375
    const colW = c => (c === 10 ? 6.375 : (L.cols[c] || 9.05)) * PT_PER_CHAR;
    // מיקום הקצה הימני של כל עמודה (הגיליון מימין לשמאל)
    const xRight = {};
    let x = RIGHT_EDGE;
    for (let c = c0; c <= c1 + 1; c++) { xRight[c] = x; x -= colW(c); }
    const areaLeft = xRight[c1] - colW(c1);
    const PAGE_LEFT = L.margins.left || 18; // טקסט שגולש מעבר לאזור ההדפסה עדיין מודפס (כמו באקסל), עד שולי הדף

    const merges = new Map(); const inMerge = new Map();
    for (const m of L.merges) {
      const [r0, mc0, r1, mc1] = m;
      merges.set(colLetter(mc0) + r0, m);
      for (let r = r0; r <= r1; r++) for (let c = mc0; c <= mc1; c++) inMerge.set(colLetter(c) + r, m);
    }
    const cellAt = ref => L.cells[ref];
    const valueOf = ref => {
      if (vals.v[ref] != null) return vals.v[ref];
      const cell = cellAt(ref);
      if (!cell) return null;
      if (cell.fx) return null; // נוסחאות של התבנית: האפליקציה ממלאת את מה שצריך בעצמה
      return null;
    };
    const hasText = ref => {
      if (vals.v[ref] != null && vals.v[ref] !== '') return true;
      const cell = cellAt(ref);
      return !!(cell && (cell.t != null || cell.rt));
    };

    // חלוקה לעמודים
    const rows = [];
    for (let r = 1; r <= L.lastRow; r++) if (show[r]) rows.push(r);
    const pages = [];
    let page = [], acc = 0;
    for (const r of rows) {
      const hh = L.rows[r][0];
      // כל עמוד בתבנית (שורות 1-55, 56-110, 111-163) מתחיל עמוד חדש, כמו שהתבנית בנויה
      if (page.length && (acc + hh > SHEET_PAGE_H || PAGE_STARTS.includes(r))) { pages.push(page); page = []; acc = 0; }
      page.push(r); acc += hh;
    }
    if (page.length) pages.push(page);

    const out = [];
    for (const pr of pages) {
      const top = {}, bottom = {};
      let y = 0;
      for (const r of pr) { top[r] = Y0 + KY * y; y += L.rows[r][0]; bottom[r] = Y0 + KY * y; }
      const onPage = new Set(pr);
      const parts = [], segs = [];
      let content = false;

      // רקע ומסגרות לכל תא
      for (const r of pr) for (let c = c0; c <= c1; c++) {
        const ref = colLetter(c) + r;
        const cell = cellAt(ref);
        const st = cell && cell.s != null ? L.styles[cell.s] : null;
        if (!st) continue;
        const x1 = xRight[c], x0 = x1 - colW(c), y0 = top[r], y1 = bottom[r];
        if (st.bg) { parts.push(`<div class="pf" style="left:${x0}pt;top:${y0}pt;width:${x1 - x0}pt;height:${y1 - y0}pt;background:#${st.bg}"></div>`); content = true; }
        if (st.b) {
          // בגיליון מימין לשמאל, "שמאל" ו"ימין" של המסגרת מתהפכים
          const sides = { t: st.b.t, b: st.b.b, r: st.b.l, l: st.b.r };
          const mm = inMerge.get(ref);
          for (const [side, spec] of Object.entries(sides)) {
            if (!spec) continue;
            // בתוך תא ממוזג אין קווים פנימיים
            if (mm && ((side === 't' && r > mm[0]) || (side === 'b' && r < mm[2]) || (side === 'r' && c > mm[1]) || (side === 'l' && c < mm[3]))) continue;
            content = true;
            const style = /dash/i.test(spec[0]) ? 'dashed' : /dot/i.test(spec[0]) ? 'dotted' : 'solid', color = spec[1] || '000';
            if (side === 't' || side === 'b') segs.push({ horiz: true, a: side === 't' ? y0 : y1, s0: x0, s1: x1, style, color });
            else segs.push({ horiz: false, a: side === 'r' ? x1 : x0, s0: y0, s1: y1, style, color });
          }
        }
      }

      parts.push(...tableLines(segs));

      // טקסט ותמונות
      for (const r of pr) for (let c = c0; c <= c1; c++) {
        const ref = colLetter(c) + r;
        const m = inMerge.get(ref);
        if (m && (m[0] !== r && onPage.has(m[0]) || m[1] !== c)) continue; // לא התא הראשי של המיזוג
        const cell = cellAt(ref);
        const st = (cell && cell.s != null ? L.styles[cell.s] : null) || { f: {} };
        let x1 = xRight[c], x0 = x1 - colW(c), y0 = top[r], y1 = bottom[r];
        if (m) {
          x1 = xRight[m[1]];
          x0 = xRight[m[3]] - colW(m[3]);
          const mr = pr.filter(rr => rr >= m[0] && rr <= m[2]);
          y0 = top[mr[0]]; y1 = bottom[mr[mr.length - 1]];
        }
        const photoId = vals.imgs[ref];
        if (photoId && photoUrls[photoId]) {
          content = true;
          parts.push(`<div class="pi" style="left:${x0 + 1.5}pt;top:${y0 + 1.5}pt;width:${x1 - x0 - 3}pt;height:${y1 - y0 - 3}pt"><img src="${photoUrls[photoId]}"></div>`);
          continue;
        }
        if (st.nf === ';;;') continue;
        const html = textHtml(cell, valueOf(ref), st);
        if (!html) continue;
        content = true;
        const h = st.h || 'right';
        // טקסט שלא נכנס גולש לתאים ריקים שלידו (כמו באקסל), עד גבול אזור ההדפסה
        if (!m && !st.w) {
          const free = dir => { // dir=+1 שמאלה (עמודות הבאות), -1 ימינה
            let cc = c + dir, edge = dir > 0 ? x0 : x1;
            while (cc >= c0 && cc <= c1 && !hasText(colLetter(cc) + r) && !inMerge.get(colLetter(cc) + r)) {
              edge = dir > 0 ? xRight[cc] - colW(cc) : xRight[cc]; cc += dir;
            }
            if (dir > 0 && cc > c1) edge = PAGE_LEFT;
            return edge;
          };
          if (h === 'right' || h === 'general') x0 = free(1);
          else if (h === 'left') x1 = free(-1);
          else if (h === 'center' || h === 'centerContinuous') {
            const l = free(1), rr = free(-1), cx = (x0 + x1) / 2, half = Math.min(cx - l, rr - cx);
            x0 = cx - half; x1 = cx + half;
          }
        }
        x0 = Math.max(x0, PAGE_LEFT); x1 = Math.min(x1, RIGHT_EDGE);
        const f = st.f || {};
        let fsz = (f.sz || 11) * FONT_K;
        // מין עץ והערות בטבלה: טקסט ארוך מוקטן כדי להיכנס בשורה (כמו "התאם לגודל התא" באקסל), עד MIN_FIT
        if (vals.fit && vals.fit.has(ref)) fsz *= fitScale(String(valueOf(ref) || ''), fsz, x1 - x0 - 2 * PAD, f.b);
        const css = [`left:${x0}pt`, `top:${y0}pt`, `width:${x1 - x0}pt`, `height:${y1 - y0}pt`,
          `font-size:${fsz}pt`, f.b ? 'font-weight:700' : '', f.i ? 'font-style:italic' : '', f.u ? 'text-decoration:underline' : '',
          f.c ? `color:#${f.c}` : '',
          `justify-content:${{ left: 'flex-end', center: 'center', centerContinuous: 'center' }[h] || 'flex-start'}`,
          `align-items:${{ top: 'flex-start', center: 'center' }[st.v] || 'flex-end'}`,
          st.w ? 'white-space:pre-wrap' : 'white-space:pre'].filter(Boolean).join(';');
        parts.push(`<div class="pt" style="${css}"><span style="text-align:${{ left: 'left', center: 'center' }[h] || 'right'}">${html}</span></div>`);
      }

      // חותמת ותמונות שמעוגנות בגיליון
      for (const a of L.anchors) {
        if (!onPage.has(a.row) || a.col < c0 || a.col > c1) continue;
        const xr = xRight[a.col] - a.colOff * KY, yt = top[a.row] + a.rowOff * KY;
        parts.push(`<img class="pa" src="${a.img === 'stamp' ? Sig.src : `template/${a.img}.png`}" style="left:${xr - a.w * KY}pt;top:${yt}pt;width:${a.w * KY}pt;height:${a.h * KY}pt">`);
      }

      if (content) out.push(parts.join(''));
    }
    return out;
  }

  function pageHtml(L, inner) {
    const lh = L.images.letterhead, ft = L.images.footer;
    const mL = (L.margins.left || 18), hdr = (L.margins.header || 21.6), ftr = (L.margins.footer || 21.6);
    return `<section class="pg">` +
      (lh ? `<img class="pa" src="template/letterhead.png" style="left:${mL - 1}pt;top:${hdr}pt;width:${lh.w}pt;height:${lh.h}pt">` : '') +
      inner +
      (ft ? `<img class="pa" src="template/footer.png" style="left:${(PAGE_W - ft.w) / 2}pt;top:${PAGE_H - ftr - ft.h}pt;width:${ft.w}pt;height:${ft.h}pt">` : '') +
      `</section>`;
  }

  // מכתב אישור לסקר בלי עצים, כמו HealthySurveyPdfGenerator בתוכנה במחשב
  function letterHtml(L, survey) {
    const place = Core.placeOf(survey);
    const t = ref => { const c = L.cells[ref]; return c ? (c.t != null ? c.t : c.rt ? c.rt.map(x => x[0]).join('') : '') : ''; };
    const date = fmtDate(survey.date);
    const line = (txt, top, opts) => {
      opts = opts || {};
      return `<div class="pt" style="left:${opts.left || 30}pt;top:${top}pt;width:${opts.width || 535}pt;height:16pt;font-size:${opts.sz || 10.6}pt;${opts.b ? 'font-weight:700;' : ''}justify-content:${opts.align || 'center'};align-items:flex-end;white-space:pre"><span>${esc(txt)}</span></div>`;
    };
    const parts = [];
    parts.push(line('בס"ד', 104 - 13, { left: 400, width: 175.8, align: 'flex-start' }));
    parts.push(line('תאריך: ' + date, 117 - 13, { left: 200, width: 160, align: 'flex-start' }));
    let y = 156;
    if (survey.code) { parts.push(line('סמל מוסד: ' + survey.code, y - 13, { left: 300, width: 275.8, align: 'flex-start' })); y += 14; }
    if (survey.manager) parts.push(line('מנהל/ת: ' + survey.manager, y - 13, { left: 300, width: 275.8, align: 'flex-start' }));
    parts.push(line(`סקר בטיחות עצים  ${place.name}`.trim(), 216 - 17, { sz: 17.3, b: 1, left: 20, width: 555.2 }));
    if (place.address) parts.push(line(place.address, 241 - 17, { sz: 17.3, b: 1, left: 20, width: 555.2 }));
    y = 258;
    const body = [t('C14').replace(/^\s+|\s+$/g, ''), t('E15')];
    parts.push(line(`בתאריך ${date} ${body[0]}`, y - 12, { left: 70, width: 530 }));
    y += 14;
    parts.push(line(body[1], y - 12, { left: 70, width: 530 }));
    y += 14;
    for (const ref of ['E16', 'E17']) { parts.push(line(t(ref), y - 12, { b: 1, sz: 11.5, left: 70, width: 530 })); y += 14; }
    // המלצות (שורות 48 ואילך בתבנית) ממורכזות, ואז "ממצאי הבדיקה", חתימה וחותמת
    y = PAGE_H - 176;
    for (const ref of ['A48', 'A49', 'A50', 'A51']) { const s = t(ref); if (s) { parts.push(line(s, y - 12, { left: 38, width: 549 })); y += 13; } }
    parts.push(line(t('E52'), y - 12, { b: 1, sz: 11.5 })); y += 14;
    parts.push(line(t('E53'), y - 12));
    parts.push(`<img class="pa" src="${Sig.src}" style="left:67.2pt;top:${PAGE_H - 111.3 - 49.7}pt;width:58.8pt;height:49.7pt">`);
    return pageHtml(L, parts.join(''));
  }

  async function buildPages(survey, photoUrls) {
    const L = await getLayout();
    await Sig.load(); // החתימה נשמרת רק במכשיר ובדרייב, לא באתר
    const slots = Core.reportSlots(survey.trees).slice(0, Core.MAX_PRINTED);
    const vals = sheetValues(survey, slots);
    if (!vals.trees.length) return [letterHtml(L, survey)];
    const shows = [visibleRows(L, vals.trees.length, 22, 62), visibleRows(L, slots.length, 8, 16)];
    const pages = [];
    L.areas.forEach((area, i) => { for (const inner of renderArea(L, area, shows[i], vals, photoUrls)) pages.push(pageHtml(L, inner)); });
    // מעבר ל-24 תמונות: עוד עמודי נספח, כל אחד כמו עמוד 3 של הנספח (8 תמונות)
    const extra = slots.slice(Core.BASE_PRINTED);
    if (extra.length) {
      const show3 = {};
      const yellow = new Set(L.yellow);
      for (let r = 1; r <= L.lastRow; r++) show3[r] = false;
      SurveyExcel.PAGE3_ROWS.forEach(r => { show3[r] = !yellow.has(r); });
      const area = L.areas[L.areas.length - 1];
      for (let k = 0; k < extra.length; k += Core.PER_EXTRA_PAGE) {
        const ev = { v: {}, imgs: {}, trees: vals.trees };
        putSlots(ev.v, ev.imgs, extra.slice(k, k + Core.PER_EXTRA_PAGE), 4);
        for (const inner of renderArea(L, area, show3, ev, photoUrls)) pages.push(pageHtml(L, inner));
      }
    }
    return pages;
  }

  const CSS = `
@font-face{font-family:RepArial;src:url(fonts/arimo-hebrew-400-normal.woff2) format('woff2');font-display:swap;font-weight:400;unicode-range:U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F}
@font-face{font-family:RepArial;src:url(fonts/arimo-latin-400-normal.woff2) format('woff2');font-display:swap;font-weight:400;unicode-range:U+0000-00FF,U+2000-206F}
@font-face{font-family:RepArial;src:url(fonts/arimo-hebrew-700-normal.woff2) format('woff2');font-display:swap;font-weight:700;unicode-range:U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F}
@font-face{font-family:RepArial;src:url(fonts/arimo-latin-700-normal.woff2) format('woff2');font-display:swap;font-weight:700;unicode-range:U+0000-00FF,U+2000-206F}
#printRoot{display:none}
#printRoot .pg{position:relative;width:${PAGE_W}pt;height:${PAGE_H}pt;overflow:hidden;background:#fff;page-break-after:always;break-after:page;font-family:RepArial,Arial,sans-serif;color:#000;direction:rtl}
#printRoot .pg:last-child{page-break-after:auto;break-after:auto}
#printRoot .pa,#printRoot .pf,#printRoot .pb,#printRoot .pt,#printRoot .pi{position:absolute;box-sizing:border-box}
#printRoot .pt{display:flex;overflow:hidden;padding:0 ${PAD}pt 0.6pt;line-height:1.08;direction:rtl}
#printRoot .pi{display:flex;align-items:center;justify-content:center}
#printRoot .pi img{max-width:100%;max-height:100%;object-fit:contain}
@media print{
  @page{size:A4;margin:0}
  html,body{margin:0!important;padding:0!important;background:#fff!important}
  body>*:not(#printRoot){display:none!important}
  #printRoot{display:block}
}`;

  // הגופן נטען מראש כשהאפליקציה עולה, כדי שההדפסה תהיה מיידית
  function ensureStyle() {
    let style = document.getElementById('printStyle');
    if (!style) { style = document.createElement('style'); style.id = 'printStyle'; style.textContent = CSS; document.head.append(style); }
  }
  function preloadFonts() {
    ensureStyle();
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all(['400 10pt RepArial', '700 10pt RepArial'].map(f => document.fonts.load(f, 'אבג abc 123').catch(() => {})));
  }

  // ---------- קובץ PDF אמיתי ----------
  // כל עמוד מצויר לתמונה (SVG עם HTML בתוכו -> canvas -> JPEG) ונארז לקובץ PDF.
  // כך ה-PDF נוצר בתוך האפליקציה, בלי חלון הדפסה, ואפשר להעלות אותו ל-OneDrive ליד האקסל.
  const SCALE = 2; // ~190 DPI: חד בהדפסה, וקובץ קטן
  const PX = 96 / 72;
  const dataUrlCache = {};
  const blobToDataUrl = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
  const urlToDataUrl = u => dataUrlCache[u] || (dataUrlCache[u] = fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.blob(); }).then(blobToDataUrl)
    .catch(e => { delete dataUrlCache[u]; throw e; })); // טעינה שנכשלה: מנסים שוב בפעם הבאה

  async function fontCss() {
    const faces = [['hebrew', 400], ['latin', 400], ['hebrew', 700], ['latin', 700]];
    const urls = await Promise.all(faces.map(([sub, w]) => urlToDataUrl(`fonts/arimo-${sub}-${w}-normal.woff2`)));
    return faces.map(([sub, w], i) => `@font-face{font-family:RepArial;src:url(${urls[i]}) format('woff2');font-weight:${w};unicode-range:${sub === 'hebrew' ? 'U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F' : 'U+0000-00FF,U+2000-206F'}}`).join('');
  }

  // תמונה קטנה יותר לדוח: התא בנספח ברוחב ~5 ס"מ, אין טעם לשמור 4000 פיקסלים.
  // aspect (רוחב/גובה): התמונה נחתכת מהמרכז ליחס של התא, כדי שתמלא את כל התא כמו השאר
  // (1.215, ori) תמונות ב-PDF: 720 פיקסלים (~225 נקודות לאינץ' בתא, חד בהדפסה). היה 1100 ו-0.85, ריכוז דוחות יצא 59MB
  const PHOTO_SIDE = 720, PHOTO_Q = 0.72;
  async function shrink(blob, maxSide, aspect, quality) {
    const bmp = await createImageBitmap(blob);
    let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
    if (aspect > 0 && sw && sh) {
      if (sw / sh > aspect * 1.01) { sw = Math.round(sh * aspect); sx = Math.round((bmp.width - sw) / 2); }
      else if (sw / sh < aspect / 1.01) { sh = Math.round(sw / aspect); sy = Math.round((bmp.height - sh) / 2); }
    }
    const k = Math.min(1, maxSide / Math.max(sw, sh));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
    c.getContext('2d').drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
    bmp.close && bmp.close();
    return new Promise(r => c.toBlob(r, 'image/jpeg', quality || 0.85));
  }

  function loadImg(src) {
    return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('ציור העמוד נכשל')); im.src = src; });
  }

  async function pageToJpeg(xhtml, css) {
    const W = PAGE_W * PX, H = PAGE_H * PX;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject x="0" y="0" width="${W}" height="${H}">` +
      `<div xmlns="http://www.w3.org/1999/xhtml" id="printRoot" style="display:block"><style>${css}</style>${xhtml}</div></foreignObject></svg>`;
    // data: ולא blob: — אחרת כרום מסמן את הציור כ"לא בטוח" ולא מאפשר לשמור אותו
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    {
      const im = await loadImg(url);
      await new Promise(r => setTimeout(r, 30));
      const c = document.createElement('canvas');
      c.width = Math.round(W * SCALE); c.height = Math.round(H * SCALE);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(im, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
      return { bytes: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height };
    }
  }

  // כותב PDF פשוט: עמוד A4 לכל תמונה
  function makePdf(images) {
    const enc = new TextEncoder();
    const chunks = []; let len = 0; const offs = [];
    const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); len += b.length; };
    const obj = (n, body) => { offs[n] = len; put(`${n} 0 obj\n`); body(); put('\nendobj\n'); };
    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const n = images.length, kids = [];
    for (let i = 0; i < n; i++) kids.push(`${3 + i * 3} 0 R`);
    obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => put(`<< /Type /Pages /Count ${n} /Kids [${kids.join(' ')}] >>`));
    images.forEach((im, i) => {
      const pg = 3 + i * 3, cs = pg + 1, xo = pg + 2;
      obj(pg, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /XObject << /Im0 ${xo} 0 R >> >> /Contents ${cs} 0 R >>`));
      const content = `q ${PAGE_W} 0 0 ${PAGE_H} 0 0 cm /Im0 Do Q`;
      obj(cs, () => put(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
      obj(xo, () => { put(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`); put(im.bytes); put('\nendstream'); });
    });
    const total = 3 + n * 3;
    const xref = len;
    let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
    for (let k = 1; k < total; k++) x += String(offs[k]).padStart(10, '0') + ' 00000 n \n';
    put(x + `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(chunks, { type: 'application/pdf' });
  }

  const shrunk = new Map();
  // מפיק את הדוח כקובץ PDF אמיתי (טקסט וקווים וקטוריים, PdfVec). getPhotoBlob(id) מחזיר את התמונה (מהטאבלט או מהענן)
  async function toPdf(survey, getPhotoBlob, onProgress) {
    const photoUrls = {};
    const slots = Core.reportSlots(survey.trees).slice(0, Core.MAX_PRINTED);
    const L = await getLayout();
    // התמונות מוקטנות 3 במקביל, ותמונה שכבר הוקטנה (אותו קובץ ואותו יחס) לא מוקטנת שוב
    let n = 0, next = 0;
    const work = async () => {
      while (next < slots.length) {
        const i = next++, slot = slots[i], id = slot.photo.id;
        const aspect = boxAspect(L, blockOf(i));
        const b = await getPhotoBlob(id);
        if (b) {
          const key = id + ':' + b.size + ':' + aspect.toFixed(3);
          if (!shrunk.has(key)) shrunk.set(key, shrink(b, PHOTO_SIDE, aspect, PHOTO_Q).then(blobToDataUrl));
          photoUrls[slotKey(slot)] = await shrunk.get(key);
        }
        if (onProgress) onProgress(++n, slots.length + 1);
      }
    };
    await Promise.all([work(), work(), work()]);
    if (shrunk.size > 120) shrunk.clear();
    const pages = await buildPages(survey, photoUrls);
    ensureStyle();
    const blob = await PdfVec.fromHtml(pages, { rootId: 'printRoot', widthPt: PAGE_W });
    return { blob, pages: pages.length, html: pages };
  }

  // העמודים של PDF שהאפליקציה יצרה (כל עמוד הוא תמונת JPEG אחת), לתצוגה בתוך האפליקציה
  async function pdfPages(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const text = new TextDecoder('latin1').decode(bytes);
    const re = /\/Filter \/DCTDecode \/Length (\d+) >>\nstream\n/g;
    const out = [];
    let m;
    while ((m = re.exec(text))) {
      const start = m.index + m[0].length, n = +m[1];
      out.push(new Blob([bytes.subarray(start, start + n)], { type: 'image/jpeg' }));
      re.lastIndex = start + n;
    }
    return out;
  }

  function fileTitle(survey) {
    const place = Core.placeOf(survey);
    return (place.name ? `${survey.code ? survey.code + ' ' : ''}${place.name}` : 'סקר בטיחות עצים').replace(/[\\/:*?"<>|]+/g, ' ');
  }

  // ---------- PDF של תמונות בלבד (סקר לבנייה) ----------
  // כמו "תמונות עצים בניה" בתוכנה במחשב (image_sheets.generate_building_sheet): A4 לרוחב, 6x2 תמונות בעמוד,
  // מימין לשמאל. מעל כל תמונה מסגרת עם התווית (מספר העץ או שם התמונה), לוגו למעלה משמאל ושורה תחתונה במרכז.
  // items: [{ label, id }] לפי הסדר
  async function photosPdf(items, getPhotoBlob, onProgress) {
    const MM = 72 / 25.4;
    const W = PAGE_H, H = PAGE_W; // לרוחב
    const COLS = 6, ROWS = 2, ML = 12, MR = 12, MT = 33, MB = 18, NUMBOX = 8, PAD = 2;
    const pageWmm = W / MM, pageHmm = H / MM;
    const cellW = (pageWmm - ML - MR) / COLS, cellH = (pageHmm - MT - MB) / ROWS, imgH = cellH - NUMBOX;
    const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const pt = v => (v * MM).toFixed(2) + 'pt';
    // התמונות נחתכות ליחס של התא (מהמרכז), כמו בדוח היציבות: תמונה מלאה 3:4 מ-takePhoto ממלאת את התא כמו פריים 9:16
    // (ori) גודל התמונה לפי התא בעמוד הזה, באותו עיקרון כמו בדוח היציבות: ~225 נקודות לאינץ' (חד בהדפסה, קובץ קטן)
    const side = Math.min(PHOTO_SIDE, Math.round(Math.max(cellW, imgH) / 25.4 * 225));
    const pics = new Array(items.length);
    let n = 0, next = 0;
    const work = async () => {
      while (next < items.length) {
        const i = next++;
        const b = await getPhotoBlob(items[i].id);
        if (b) {
          const key = 'pp:' + items[i].id + ':' + b.size;
          if (!shrunk.has(key)) shrunk.set(key, shrink(b, side, (cellW - 2 * PAD) / (imgH - 2 * PAD), PHOTO_Q).then(async sb => ({ url: await blobToDataUrl(sb), bmp: await createImageBitmap(sb) })));
          const r = await shrunk.get(key);
          pics[i] = { url: r.url, w: r.bmp.width, h: r.bmp.height };
        }
        if (onProgress) onProgress(++n, items.length);
      }
    };
    await Promise.all([work(), work(), work()]);
    const logo = await new Promise(res => { const im = new Image(); im.onload = () => res(im.naturalHeight / im.naturalWidth); im.onerror = () => res(null); im.src = 'template/build-logo.png'; });
    // (ori, 1.242.0) קווים דקים בין התאים ובין התווית לתמונה, ומסגרת עבה רק סביב כל הרשת (גם כשהשורה האחרונה חלקית)
    const P = v => v * MM;
    const gridLines = (n) => {
      const segs = [], outer = [], o = LINE_OUT / 2;
      const at = i => { const row = Math.floor(i / COLS), col = COLS - 1 - (i % COLS); return { row, col, x: ML + col * cellW, y: MT + row * cellH }; };
      const has = (row, col) => row >= 0 && row < ROWS && col >= 0 && col < COLS && row * COLS + (COLS - 1 - col) < n;
      for (let i = 0; i < n; i++) {
        const { row, col, x, y } = at(i);
        const x0 = P(x), x1 = P(x + cellW), y0 = P(y), ym = P(y + NUMBOX), y1 = P(y + cellH);
        segs.push({ horiz: true, a: y0, s0: x0, s1: x1 }, { horiz: true, a: ym, s0: x0, s1: x1 }, { horiz: true, a: y1, s0: x0, s1: x1 },
          { horiz: false, a: x0, s0: y0, s1: y1 }, { horiz: false, a: x1, s0: y0, s1: y1 });
        if (!has(row - 1, col)) outer.push(lineDiv(true, y0, x0 - o, x1 + o, LINE_OUT, 'solid', '000'));
        if (!has(row + 1, col)) outer.push(lineDiv(true, y1, x0 - o, x1 + o, LINE_OUT, 'solid', '000'));
        if (!has(row, col - 1)) outer.push(lineDiv(false, x0, y0 - o, y1 + o, LINE_OUT, 'solid', '000'));
        if (!has(row, col + 1)) outer.push(lineDiv(false, x1, y0 - o, y1 + o, LINE_OUT, 'solid', '000'));
      }
      const seen = new Set();
      return segs.filter(g => { const k = [g.horiz, g.a.toFixed(2), g.s0.toFixed(2), g.s1.toFixed(2)].join('|'); return !seen.has(k) && seen.add(k); })
        .map(g => lineDiv(g.horiz, g.a, g.s0, g.s1, LINE_IN, 'solid', '000')).join('') + outer.join('');
    };
    const pages = [];
    const per = COLS * ROWS, total = Math.max(1, Math.ceil(items.length / per));
    const footW = pageWmm * 0.75;
    for (let pg = 0; pg < total; pg++) {
      let cells = '';
      items.slice(pg * per, pg * per + per).forEach((it, idx) => {
        const row = Math.floor(idx / COLS), col = COLS - 1 - (idx % COLS);
        const x = ML + col * cellW, y = MT + row * cellH;
        cells += `<div class="pt" style="left:${pt(x)};top:${pt(y)};width:${pt(cellW)};height:${pt(NUMBOX)};justify-content:center;align-items:center;font-size:10pt;padding:0">${esc(it.label)}</div>`;
        const p = pics[pg * per + idx];
        if (p) {
          const bw = cellW - 2 * PAD, bh = imgH - 2 * PAD, k = Math.min(bw / p.w, bh / p.h);
          const dw = p.w * k, dh = p.h * k;
          cells += `<img class="pa" src="${p.url}" style="left:${pt(x + PAD + (bw - dw) / 2)};top:${pt(y + NUMBOX + PAD + (bh - dh) / 2)};width:${pt(dw)};height:${pt(dh)}">`;
        }
      });
      pages.push(`<div class="pg" style="width:${W}pt;height:${H}pt">` +
        (logo ? `<img class="pa" src="template/build-logo.png" style="left:${pt(ML)};top:${pt(8)};width:${pt(40)};height:${pt(40 * logo)}">` : '') +
        cells + gridLines(Math.min(per, items.length - pg * per)) +
        `<img class="pa" src="template/build-footer.png" style="left:${pt((pageWmm - footW) / 2)};top:${pt(pageHmm - MB + 4)};width:${pt(footW)};height:${pt(footW * 44 / 1474)}">` +
        '</div>');
    }
    if (shrunk.size > 120) shrunk.clear();
    ensureStyle();
    return PdfVec.fromHtml(pages, { rootId: 'printRoot', widthPt: W });
  }

  root.ReportPrint = { textFit, photosPdf, toPdf, shrink, pdfPages, buildPages, preloadFonts, fileTitle, CSS, fontCss, pageToJpeg, makePdf };
})(self);
