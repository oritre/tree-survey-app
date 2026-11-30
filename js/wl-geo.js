// מסלול נסיעה: איתור כתובות (geocode), סדר עצירות, זמני נסיעה (OSRM / ניתוב אופליין), אריחי מפה
'use strict';
  // ---------- מסלול נסיעה (1.97.0): מפה עם המוסדות ממוספרים, סידור אוטומטי (הדרך הקצרה) או ידני, ופתיחה בגוגל מפות / וייז ----------
  // הכתובת לחיפוש במפה: הרחוב והמספר בלבד ("שכ' טירת צבי רח' חנה סנש 6" -> "חנה סנש 6"), והעיר
  function geoStreet(street) {
    let st = clean(street);
    const parts = st.split(/רח(?:וב|['׳])\s*/);
    if (parts.length > 1) st = parts[parts.length - 1];
    st = st.split(',').map(clean).find(x => /\d/.test(x)) || st.split(',')[0];
    const m = /^(.*?\d+)/.exec(st);
    return clean(m ? m[1] : st);
  }
  // איתור כתובות: כמה שירותים חינמיים בתור. אם אחד חוסם או לא מוצא, עוברים לבא.
  // ArcGIS מכיר טוב כתובות בישראל; Photon ו-OpenStreetMap (Nominatim) לגיבוי. kind='street': רק תוצאה ברמת רחוב/בית
  const NOMI = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=il&accept-language=he&q=';
  const ARC = 'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?f=json&maxLocations=5&countryCode=ISR&langCode=he&outFields=Addr_type&SingleLine=';
  const PHOTON = 'https://photon.komoot.io/api/?limit=5&bbox=34.2,29.4,35.95,33.4&q=';
  let lastGeo = 0, geoQueue = Promise.resolve();
  // Nominatim: לכל היותר בקשה אחת בשנייה (מדיניות השירות), גם כשכמה חיפושים רצים ביחד: בתור
  function nominatim(q) {
    const run = async () => {
      const wait = 1100 - (Date.now() - lastGeo);
      if (wait > 0) await new Promise(r => setTimeout(r, wait));
      lastGeo = Date.now();
      const res = await fetch(NOMI + encodeURIComponent(q));
      if (!res.ok) throw new Error('OpenStreetMap ' + res.status);
      const j = await res.json();
      return (j || []).map(x => ({ lat: +x.lat, lon: +x.lon, label: x.display_name || '', kind: /^(house|building|residential|road|street|primary|secondary|tertiary|footway|pedestrian)$/.test(x.type) || x.category === 'building' || x.category === 'amenity' ? 'street' : 'place' }));
    };
    const p = geoQueue.then(run, run);
    geoQueue = p.catch(() => {});
    return p;
  }
  // c: מרכז המפה, כדי שחיפוש חופשי יעדיף תוצאות קרובות
  async function arcgis(q, c) {
    const res = await fetch(ARC + encodeURIComponent(q) + (c ? `&location=${c.lng},${c.lat}` : ''));
    if (!res.ok) throw new Error('ArcGIS ' + res.status);
    const j = await res.json();
    if (j.error) throw new Error('ArcGIS ' + (j.error.message || j.error.code));
    return (j.candidates || []).filter(c => c.score >= 75).map(c => { const t = (c.attributes && c.attributes.Addr_type) || '';
      return { lat: +c.location.y, lon: +c.location.x, label: c.address || '', kind: /^(PointAddress|StreetAddress|StreetAddressExt|StreetInt|StreetName|StreetMidBlock|Subaddress|POI|DistanceMarker)$/.test(t) ? 'street' : 'place' }; });
  }
  async function photon(q, c) {
    const res = await fetch(PHOTON + encodeURIComponent(q) + (c ? `&lat=${c.lat}&lon=${c.lng}` : ''));
    if (!res.ok) throw new Error('Photon ' + res.status);
    const j = await res.json();
    return (j.features || []).map(f => { const pp = f.properties || {}, t = pp.type || '';
      return { lat: +f.geometry.coordinates[1], lon: +f.geometry.coordinates[0], label: [pp.street || pp.name, pp.housenumber, pp.city].filter(Boolean).join(' '), kind: /^(house|street|other)$/.test(t) ? 'street' : 'place' }; });
  }
  const GEOS = [['ArcGIS', arcgis], ['Photon', photon], ['OpenStreetMap', nominatim]];
  const geoFails = new Map(); // שירות שנכשל 3 פעמים ברצף: מדלגים עליו עד הטעינה הבאה
  async function geocode(q, kind, ok) {
    const errs = [];
    let tried = 0, fb = null;
    // (1.140) כל שירות מחזיר עד 5 תוצאות. נבחרת הראשונה שבה מופיעות כל מילות הרחוב ומספר הבית שביקשנו;
    // אם באף שירות אין כזו, חוזרת התוצאה הראשונה שנמצאה עם fit=false (המיקום יסומן משוער)
    const part = norm(String(q).split(',')[0]).split(' '), ws = part.filter(w => w.length >= 3 && !/\d/.test(w)), num = (part.find(w => /^\d+/.test(w)) || '').replace(/\D+/g, '');
    const fits = c => { const lab = norm(c.label || ''); return ws.every(w => hasWord(lab, w)) && (!num || hasWord(lab, num)); };
    for (const [name, fn] of GEOS) {
      if ((geoFails.get(name) || 0) >= 3) continue;
      tried++;
      try {
        const cs = ((await fn(q)) || []).filter(g => isFinite(g.lat) && isFinite(g.lon) && (kind !== 'street' || g.kind === 'street') && (!ok || ok(g)));
        geoFails.set(name, 0);
        const g = cs.find(fits);
        if (g) return { lat: g.lat, lon: g.lon, label: g.label || '', fit: true };
        if (!fb && cs[0]) fb = { lat: cs[0].lat, lon: cs[0].lon, label: cs[0].label || '', fit: false };
      } catch (e) { geoFails.set(name, (geoFails.get(name) || 0) + 1); errs.push(e.message); }
    }
    if (!fb && (!tried || (errs.length && errs.length === tried))) throw new Error('שירותי המפה לא זמינים' + (errs.length ? ' (' + errs.join(', ') + ')' : ''));
    return fb;
  }
  // (1.142) חיפוש חופשי במפת המסלול: כמה תוצאות מכמה שירותים, קרובות למרכז המפה קודם
  async function searchAll(q, c) {
    const out = [], errs = [];
    for (const [, fn] of GEOS) {
      if (out.length >= 3) break;
      try { for (const g of (await fn(q, c)) || []) if (isFinite(g.lat) && isFinite(g.lon) && !out.some(o => km(o, g) < 0.03)) out.push({ lat: g.lat, lon: g.lon, label: g.label || q }); }
      catch (e) { errs.push(e.message); }
    }
    if (!out.length && errs.length === GEOS.length) throw new Error('שירותי המפה לא זמינים (' + errs.join(', ') + ')');
    return out.slice(0, 8);
  }
  // אותה כתובת בכמה שורות (כמה גנים באותו מבנה): מחפשים פעם אחת
  const geoMem = new Map();
  // שמות קצרים של ערים שבשירות המפה מתבלבלים עם מקום אחר (חצור -> חצור אשדוד)
  const CITY_FULL = { 'חצור': 'חצור הגלילית', 'מעלות': 'מעלות תרשיחא', 'קרית מוצקין': 'קריית מוצקין', 'קרית שמונה': 'קריית שמונה', 'קרית גת': 'קריית גת', 'קרית ביאליק': 'קריית ביאליק', 'קרית אתא': 'קריית אתא', 'קרית ים': 'קריית ים', 'קרית מלאכי': 'קריית מלאכי', 'קרית ארבע': 'קריית ארבע', 'קרית טבעון': 'קריית טבעון', 'קרית עקרון': 'קריית עקרון' };
  const fullCity = c => CITY_FULL[clean(c)] || clean(c);
  const cityCenter = new Map();
  async function cityGeo(city) {
    if (!cityCenter.has(city)) cityCenter.set(city, await geocode(city));
    return cityCenter.get(city);
  }
  // מיקום לשורה: נ"צ של עצים בסקר המקושר, אחרת חיפוש הכתובת (נשמר בשורה, ומתחדש כשהכתובת משתנה).
  // תוצאה של רחוב שרחוקה מהעיר (רחוב "טבריה" בירושלים במקום רחוב ירושלים בטבריה) נפסלת ונשאר מרכז העיר
  const approxTxt = g => 'מיקום משוער (' + (g.note || 'מרכז העיר') + ')';
  async function locate(l, r, local) {
    // מיקום שתוקן ביד (גרירה / סימון במפה / חיפוש בכתובת אחרת) נשאר תמיד
    if (r.geo && r.geo.manual) return r.geo;
    const s = r.sid && local.get(r.sid);
    const pts = s ? s.trees.filter(t => typeof t.lat === 'number' && typeof t.lon === 'number') : [];
    if (pts.length) return { lat: pts.reduce((a, t) => a + t.lat, 0) / pts.length, lon: pts.reduce((a, t) => a + t.lon, 0) / pts.length, src: 'gps' };
    const v = valuesOf(l, r);
    const st = geoStreet(v.street), city = fullCity(v.city);
    const key = 'v4|' + st + '|' + city; // v4 (1.140): בחירה מתוך כמה תוצאות; v3 (1.138): בודקים שהכתובת שהשירות מצא היא באמת הרחוב והמספר שביקשנו
    if (r.geo && r.geo.key === key) return r.geo;
    if (geoMem.has(key)) { const m = geoMem.get(key); if (m) r.geo = Object.assign({}, m); return m ? r.geo : null; }
    if (!st && !city) return null;
    let c = null, cErr = null;
    if (city) { try { c = await cityGeo(city); } catch (e) { cErr = e; } }
    const near = g => g && (!c || km(c, g) <= 12);
    let g = null, approx = false, note = '';
    // מדויק (ירוק) רק כשבכתובת שהשירות החזיר מופיעים שם הרחוב וגם מספר הבית. אחרת המיקום מסומן משוער (כתום) עם הסיבה
    const check = x => {
      const lab = norm(x.label || ''), ws = streetWords(st), num = streetKey(st).num;
      if (!/[א-ת]/.test(lab)) return 'לא אומת מול שם הרחוב';
      if (ws.length && !ws.every(w => hasWord(lab, w))) return (ws.some(w => hasWord(lab, w)) ? 'שם הרחוב תואם רק בחלקו, נמצא: ' : 'נמצא רחוב אחר: ') + clean(x.label).split(',')[0];
      if (num && !hasWord(lab, num)) return 'נמצא הרחוב, בלי מספר הבית';
      return '';
    };
    if (st && city) { g = await geocode(st + ', ' + city, 'street', near); if (!near(g)) g = null; else { note = check(g); approx = !!note; } }
    if ((!g || /^נמצא רחוב אחר/.test(note)) && st && city) {
      const w = st.replace(/\s*\d+\s*$/, '');
      if (w && w !== st) { const g2 = await geocode(w + ', ' + city, 'street', near); if (near(g2)) { const n2 = check(g2); if (!g || !/^נמצא רחוב אחר/.test(n2)) { g = g2; note = n2 || 'נמצא הרחוב, בלי מספר הבית'; approx = true; } } }
    }
    if (!g && c) { g = c; approx = true; note = 'מרכז העיר'; }
    if (!g && st && !city) { g = await geocode(st); if (g) { note = check(g); approx = !!note; } }
    if (!g && cErr) throw cErr;
    if (!g) { geoMem.set(key, null); return null; }
    r.geo = { lat: g.lat, lon: g.lon, key, approx };
    if (note) r.geo.note = note;
    geoMem.set(key, r.geo);
    return r.geo;
  }
  // איתור כל התחנות ברקע: ממשיך גם כשיוצאים ממסך המסלול, נשמר כל כמה שורות, ומסך שנפתח שוב מצטרף אליו
  const geoJobs = new Map();
  function geoJob(l, local, allRows) {
    const jk = l.id + (allRows ? '|all' : '');
    let j = geoJobs.get(jk);
    if (j && !j.done) return j;
    j = { i: 0, n: 0, subs: new Set(), done: false };
    geoJobs.set(jk, j);
    j.p = (async () => {
      const need = allRows ? l.rows.filter(r => !r.deleted) : l.route.map(id => l.rows.find(r => r.id === id)).filter(r => r && !r.deleted);
      j.n = need.length;
      let dirty = 0;
      for (const r of need) {
        j.i++;
        const before = JSON.stringify(r.geo || null);
        let g = null;
        try { g = await locate(l, r, local); } catch (e) { j.err = e.message; }
        if (JSON.stringify(r.geo || null) !== before) { r.u = Date.now(); if (++dirty >= 5) { dirty = 0; await save(l); } }
        j.subs.forEach(f => f(r, g));
      }
      if (dirty) await save(l);
      j.done = true;
      j.subs.forEach(f => f(null));
    })();
    return j;
  }
  const rad = d => d * Math.PI / 180;
  function km(a, b) {
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(x));
  }
  // הדרך הקצרה (בקו אווירי) שעוברת בכל הנקודות: שכן קרוב מכל נקודת התחלה + שיפור 2-opt. start: נקודה קבועה בהתחלה (המיקום שלי)
  // cost(i, j): זמן/מרחק נסיעה מנקודה i לנקודה j (i = -1 = נקודת ההתחלה). בלי cost: קו אווירי
  function bestOrder(pts, start, cost) {
    const n = pts.length;
    if (n < 2) return pts.map((_, i) => i);
    const d = cost || ((i, j) => km(i < 0 ? start : pts[i], pts[j]));
    const len = o => (start ? d(-1, o[0]) : 0) + o.slice(1).reduce((a, x, i) => a + d(o[i], x), 0);
    const improve = o => {
      let better = true;
      while (better) {
        better = false;
        for (let i = 0; i < n - 1; i++) for (let k = i + 1; k < n; k++) {
          const nw = [...o.slice(0, i), ...o.slice(i, k + 1).reverse(), ...o.slice(k + 1)];
          if (len(nw) < len(o) - 1e-9) { o = nw; better = true; }
        }
        // העברת תחנה או 2-3 תחנות סמוכות למקום אחר במסלול (גם הפוך): מונע חזרה מאוחרת לאזור שכבר עברנו בו
        for (let L = 1; L <= Math.min(3, n - 1); L++) for (let i = 0; i + L <= n; i++) {
          const seg = o.slice(i, i + L), rest = [...o.slice(0, i), ...o.slice(i + L)];
          for (let p = 0; p <= rest.length; p++) {
            if (p === i) continue;
            for (const sg of L > 1 ? [seg, seg.slice().reverse()] : [seg]) {
              const nw = [...rest.slice(0, p), ...sg, ...rest.slice(p)];
              if (len(nw) < len(o) - 1e-9) { o = nw; better = true; }
            }
          }
        }
      }
      return o;
    };
    let best = null;
    // בלי נקודת התחלה: מנסים להתחיל מהקצוות (צפון, דרום, מזרח, מערב), ובמסלול קצר מכל נקודה
    const ext = () => { const by = f => pts.reduce((b, p, i) => f(p) > f(pts[b]) ? i : b, 0); return [...new Set([by(p => p.lat), by(p => -p.lat), by(p => p.lon), by(p => -p.lon)])]; };
    const starts = start ? [-1] : n <= 30 ? pts.map((_, i) => i) : ext();
    for (const s0 of starts) {
      const left = new Set(pts.map((_, i) => i));
      const o = [];
      let cur = s0;
      if (cur >= 0) { o.push(cur); left.delete(cur); }
      while (left.size) {
        let bi = -1, bd = Infinity;
        for (const j of left) { const x = d(cur, j); if (x < bd) { bd = x; bi = j; } }
        if (bi < 0) bi = left.values().next().value; // מרחק לא תקין (NaN): לא להיתקע בלולאה
        o.push(bi); left.delete(bi); cur = bi;
      }
      const im = improve(o);
      if (!best || len(im) < len(best)) best = im;
    }
    // מוסדות צמודים ברצף (1.131): תחנה שיש לה שכנה עד 300 מ' אבל במסלול היא רחוקה ממנה (נאספת "בדרך הלוך" והשכנה "בדרך חזור")
    // עוברת להיות צמודה לשכנה, אם זה כמעט לא מאריך את הדרך (עד 1% לכל העברה, 3% בסך הכול, בלי הקטע מנקודת ההתחלה)
    const inner = o => len(o) - (start ? d(-1, o[0]) : 0);
    const base = len(best), tol = inner(best) * 0.01;
    for (let pass = 0, moved = true; moved && pass < n; pass++) {
      moved = false;
      for (let i = 0; i < n && !moved; i++) {
        const a = best[i], near = j => j !== a && km(pts[a], pts[j]) <= 0.3;
        if (!pts.some((_, j) => near(j)) || (i > 0 && near(best[i - 1])) || (i < n - 1 && near(best[i + 1]))) continue;
        const rest = best.filter(x => x !== a);
        let top = null;
        for (let p = 0; p <= rest.length; p++) {
          if (!((p > 0 && near(rest[p - 1])) || (p < rest.length && near(rest[p])))) continue;
          const nw = [...rest.slice(0, p), a, ...rest.slice(p)], ln = len(nw);
          if (!top || ln < top.ln) top = { nw, ln };
        }
        if (top && top.ln <= len(best) + tol && top.ln <= base + tol * 3) { best = top.nw; moved = true; }
      }
    }
    // בלי נקודת התחלה: מצפון לדרום
    if (!start && pts[best[0]].lat < pts[best[n - 1]].lat) best.reverse();
    return best;
  }
  // נסיעה בכבישים (OSRM, שירות חינמי בלי מפתח): טבלת זמני נסיעה לסידור, ומסלול לציור על המפה
  // (1.210 ori: "שירות הניתוב לא זמין" בטאבלט בקליטה חלשה) שני שרתי OSRM: אם הראשון לא עונה או נכשל, מנסים את השני,
  // וכל שרת שנכשל מיד מקבל ניסיון שני אחרי שנייה. שרת שלא ענה תוך 15 שניות: עוברים לבא
  const OSRM = ['https://router.project-osrm.org/', 'https://routing.openstreetmap.de/routed-car/'];
  const coordsOf = pts => pts.map(p => p.lon.toFixed(6) + ',' + p.lat.toFixed(6)).join(';');
  let osrmWhy = '';
  async function osrmOnce(base, path, ms) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
    try {
      const res = await fetch(base + path, { signal: ctl.signal });
      if (!res.ok) throw new Error('שירות הניתוב לא זמין (' + res.status + ')');
      const j = await res.json();
      if (j.code !== 'Ok') { const e = new Error('שירות הניתוב: ' + (j.message || j.code)); e.final = j.code === 'NoRoute' || j.code === 'InvalidQuery'; throw e; }
      return j;
    } catch (e) {
      if (e.name === 'AbortError') { const x = new Error('השרת לא ענה, כנראה קליטה חלשה'); x.slow = true; throw x; }
      if (e instanceof TypeError) throw new Error(navigator.onLine === false ? 'אין קליטה' : 'אין חיבור לשרת, כנראה קליטה חלשה');
      throw e;
    } finally { clearTimeout(t); }
  }
  async function osrm(path, ms = 15000) {
    let err = null;
    for (const base of OSRM) for (let k = 0; k < 2; k++) {
      if (navigator.onLine === false) { osrmWhy = 'אין קליטה'; throw new Error(osrmWhy); }
      try { const j = await osrmOnce(base, path, ms); osrmWhy = ''; return j; }
      catch (e) { err = e; if (e.final) { osrmWhy = e.message; throw e; } if (e.slow) break; if (!k) await new Promise(r => setTimeout(r, 1000)); }
    }
    osrmWhy = err ? err.message : '';
    throw err;
  }
  async function driveTable(pts) {
    const j = await osrm('table/v1/driving/' + coordsOf(pts) + '?annotations=duration');
    return j.durations;
  }
  // (1.210 ori: ניתוב גם בלי קליטה) כל טבלת זמני נסיעה שהתקבלה נשמרת בטאבלט לכל רשימה (KV driveT:<id>, זוגות נקודות).
  // בלי קליטה "סדר אוטומטי" משתמש בזמנים השמורים. נקודה שלא נשמרה (למשל המיקום שלי ב-GPS): הנקודה השמורה הכי קרובה עד 400 מ',
  // וזוג שחסר: הערכה לפי קו אווירי. הזמנים השמורים משמשים רק אם יש לפחות 80% מהזוגות בין התחנות
  const ptKey = p => p.lat.toFixed(5) + ',' + p.lon.toFixed(5);
  async function saveDrive(lid, pts, m) {
    let d = (await DB.getKV('driveT:' + lid, null)) || {};
    if (Object.keys(d).length > 40000) d = {};
    const ks = pts.map(ptKey);
    m.forEach((row, i) => row.forEach((x, j) => { if (x != null && i !== j) d[ks[i] + '|' + ks[j]] = Math.round(x); }));
    await DB.setKV('driveT:' + lid, d);
  }
  async function savedDriveCost(lid, pts, o) {
    const d = (await DB.getKV('driveT:' + lid, null)) || {};
    const known = [...new Set(Object.keys(d).map(k => k.split('|')[0]))].map(k => { const [lat, lon] = k.split(',').map(Number); return { k, lat, lon }; });
    if (!known.length) return null;
    const ks = pts.map(p => {
      const k = ptKey(p); if (known.some(x => x.k === k)) return { k, add: 0 };
      let best = null, bd = 0.4; for (const x of known) { const dd = km(p, x); if (dd < bd) { bd = dd; best = x; } }
      return best ? { k: best.k, add: bd / 25 * 3600 } : { k: null, add: 0 };
    });
    const air = (i, j) => km(pts[i], pts[j]) * 1.4 / 30 * 3600;
    let hit = 0, all = 0;
    const m = pts.map((_, i) => pts.map((_, j) => {
      if (i === j) return 0;
      const a = ks[i], b = ks[j], v = a.k && b.k ? (a.k === b.k ? 0 : d[a.k + '|' + b.k]) : undefined;
      if (i >= o && j >= o) { all++; if (v != null) hit++; }
      return v != null ? v + a.add + b.add : air(i, j);
    }));
    return all && hit / all >= 0.8 ? m : null;
  }
  // טבלה מהרשת (ונשמרת), ואם אין: מהשמורה. src = 'net' / 'saved'
  // (1.210 ori: ניתוב מלא בלי קליטה) אם רשת הכבישים של הארץ כבר בטאבלט (js/roads.js): בלי קליטה מחשבים בה מיד,
  // ובקליטה חלשה מחכים לשרת רק 6 שניות. src = 'net' / 'local' (רשת הכבישים בטאבלט) / 'saved'
  const roadsHave = async () => !!(root.Roads && (Roads.ready() || await Roads.have().catch(() => false)));
  const fullM = m => m && m.length && m.every(row => row.every(x => x != null));
  async function driveTableAny(lid, pts, o) {
    const local = await roadsHave();
    if (navigator.onLine !== false || !local) {
      try {
        const j = await osrm('table/v1/driving/' + coordsOf(pts) + '?annotations=duration', local ? 6000 : 15000);
        const m = j.durations;
        if (fullM(m)) { saveDrive(lid, pts, m).catch(() => {}); return { m, src: 'net' }; }
      } catch (e) { /* בלי קליטה: בטאבלט */ }
    }
    if (local) {
      try {
        const m = await Roads.table(pts);
        // זוג בלי דרך (נקודה רחוקה מכביש): הערכה לפי קו אווירי
        if (m) return { m: m.map((row, i) => row.map((x, j) => x != null ? x : km(pts[i], pts[j]) * 1.4 / 30 * 3600)), src: 'local' };
      } catch (e) { /* הקובץ לא נטען */ }
    }
    const m = await savedDriveCost(lid, pts, o).catch(() => null);
    return m ? { m, src: 'saved' } : null;
  }
  // מסלול ארוך: בחלקים של עד 80 נקודות (מגבלת השירות), מחוברים
  async function driveRoute(pts) {
    const local = await roadsHave();
    if (local && navigator.onLine === false) return Roads.route(pts);
    try { return await driveRouteNet(pts, local ? 6000 : 15000); }
    catch (e) { if (local) return Roads.route(pts); throw e; }
  }
  async function driveRouteNet(pts, ms) {
    const out = { line: [], km: 0, min: 0 };
    for (let i = 0; i < pts.length - 1; i += 79) {
      const part = pts.slice(i, i + 80);
      const j = await osrm('route/v1/driving/' + coordsOf(part) + '?overview=full&geometries=geojson', ms);
      const r = j.routes[0];
      out.line.push(...r.geometry.coordinates.map(([lo, la]) => [la, lo]));
      out.km += r.distance / 1000; out.min += r.duration / 60;
    }
    return out;
  }

  // (1.210) כשיש קליטה טובה: מורידים מראש את אריחי מפת הרקע של אזור התחנות (זום 11-16), כדי שבשטח המפה תופיע גם בקליטה חלשה.
  // נשמרים ב-Service Worker (sw.js, מטמון האריחים). פעם אחת לכל אזור בשבוע, ורק כשהחיבור לא חלש/חוסך נתונים.
  // (1.210) כפתור "הורד מפה לאופליין": אותו דבר עכשיו, עד זום 17 (רמת בתים), כל הסמנים כולל רשימות משניות, עם התקדמות
  const tilesWarmed = new Set();
  function tileUrls(map, urlOf, b, zMax, cap) {
    const urls = [];
    for (let z = 11; z <= zMax && urls.length < cap; z++) {
      const a = map.project(b.getNorthWest(), z).divideBy(256).floor(), c = map.project(b.getSouthEast(), z).divideBy(256).floor();
      for (let x = a.x; x <= c.x; x++) for (let y = a.y; y <= c.y; y++) urls.push(urlOf({ x, y, z }));
    }
    if (urls.length > cap) urls.length = cap;
    return urls;
  }
  const markerBounds = map => { const pts = []; map.eachLayer(m => { if (m instanceof L.Marker) pts.push(m.getLatLng()); }); return pts.length > 1 ? L.latLngBounds(pts).pad(0.1) : null; };
  async function fetchTiles(urls, onProg) {
    let i = 0, done = 0, bad = 0;
    const worker = async () => { while (i < urls.length && bad < 30) { const u = urls[i++]; try { const r = await fetch(u, { mode: 'cors', credentials: 'omit' }); if (!r.ok) bad++; else { await r.blob(); bad = 0; } } catch (_) { bad++; } done++; if (onProg) onProg(done, urls.length); } };
    await Promise.all([worker(), worker(), worker(), worker()]);
    return bad < 30;
  }
  function tilesWarm(map, urlOf) {
    let tm = null;
    const run = async () => {
      const cn = navigator.connection || {};
      if (navigator.onLine === false || cn.saveData || /2g/.test(cn.effectiveType || '') || !navigator.serviceWorker || !navigator.serviceWorker.controller) return;
      const b = markerBounds(map); if (!b) return;
      const key = 'tilesWarm:' + [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(v => v.toFixed(2)).join(',');
      if (tilesWarmed.has(key)) return; tilesWarmed.add(key);
      const last = await DB.getKV(key).catch(() => 0);
      if (last && Date.now() - last < 7 * 864e5) return;
      if (await fetchTiles(tileUrls(map, urlOf, b, 16, 2500))) DB.setKV(key, Date.now()).catch(() => {});
      else tilesWarmed.delete(key);
    };
    // אחרי שהסמנים עלו והמפה נרגעה
    const later = () => { clearTimeout(tm); tm = setTimeout(() => run().catch(() => {}), 8000); };
    later(); map.on('moveend', later);
  }
