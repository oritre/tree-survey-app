// סקר עצים להיתר בנייה: אותן נוסחאות כמו בתבנית "סקר עצים להיתר בניה" (גיליון סקר + הגדרות בגיליון חד גזעי),
// ומילוי התבנית עצמה (template/construction.xltm) לקובץ אקסל. סטטוס מוצע (BC) נבחר בכרטיס העץ (t.status) או ידנית באקסל.
(function (root) {
  'use strict';
  const TYPES = { safety: 'סקר יציבות עצים', construction: 'סקר עצים לבנייה' };
  // סקר לבנייה: להיתר בניה (גוש וחלקה) או לתב"ע (מספר תכנית). survey.purpose = 'taba' לתב"ע
  const plainSlash = v => String(v || '').replace(/[\u200e\u200f]/g, '');
  // רק במילה שיש בה גם "/" וגם אות עברית (מספר תכנית כמו הר/מק/1400/2א). כתובת כמו "הנרקיס 5/3" נשארת כמו שהיא
  const rtlSlash = v => plainSlash(v).replace(/[^\s,]+/g, w => w.includes('/') && /[\u05d0-\u05ea]/.test(w) ? w.replace(/\//g, '\u200f/\u200f') : w);
  const isTaba = s => !!s && s.purpose === 'taba';
  const titleOf = s => isTaba(s) ? 'סקר עצים לתב"ע' : 'סקר  עצים להיתר בניה';
  // (1.265, ori) שורת הכתובת בכותרת (B7, PDF): רחוב ומספר בכמה שורות (Enter בשדה) נשאר בשורות, והעיר אחרי השורה האחרונה
  // (עד שתי שורות: יותר לא נכנס בעמוד 1 של האקסל. השדה עצמו לא מקבל שורה שלישית)
  const siteText = s => {
    const st = String(s.street || '');
    if (!st.includes('\n')) return s.site || '';
    const ls = st.split('\n').map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const lines = ls.length > 2 ? ls[0] + '\n' + ls.slice(1).join(' ') : ls.join('\n');
    return [lines, String(s.city || '').trim()].filter(Boolean).join(', ');
  };
  // שורה 2 בכותרת: גוש וחלקה, או מספר תכנית. כשלא מולא כלום: ריקה
  function idLine(s) {
    // מספר תכנית כמו "הר/מק/1400/2א": סימן כיוון מימין לשמאל (RLM) סביב כל "/", כדי שהחלקים יוצגו לפי הסדר מימין לשמאל
    // ולא יתחברו למספר אחד ("1400/2" היה מתהפך)
    if (isTaba(s)) { const n = plainSlash(s.planNo).trim(); return n ? `תכנית מס' ${rtlSlash(n)}` : ''; }
    const gush = String(s.gush || '').trim(), helka = String(s.helka || '').trim();
    if (!gush && !helka) return '';
    return 'גוש' + (gush ? ' ' + gush + ' ' : '  ') + 'חלקה' + (helka ? ' ' + helka : '');
  }
  const typeOf = s => (s && s.type) || 'safety';
  const isConstruction = s => typeOf(s) === 'construction';
  const D = root.ConstructionData;

  // ---------- טבלאות מהתבנית ----------
  const SPECIES = new Map(D.SPECIES.map(([name, r, s, v]) => [name, { r, s, v }]));
  // שם כפי שנכתב בטאבלט -> השם המדויק ברשימה. ברשימה יש שמות עם רווח בסוף ושמות עם רווח קשיח (NBSP),
  // והאקסל משווה בדיוק, ולכן תמיד נשמר השם כמו שהוא ברשימה
  const clean = v => String(v || '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
  const key = v => clean(v).replace(/[\u00a0\s]+/g, ' ').trim().toLowerCase();
  const byKey = new Map(D.SPECIES.map(([name]) => [key(name), name]));
  const canonSpecies = name => { const n = clean(name); return SPECIES.has(n) ? n : (byKey.get(key(n)) || n.replace(/\u00a0/g, ' ')); };
  const ALWAYS_EXEMPT = new Set(D.ALWAYS_EXEMPT);
  const PALMS = new Map(Object.entries(D.PALMS));
  const COLUMNAR = new Set(D.COLUMNAR);
  const OLIVE_CAROB = ['זית אירופי', 'חרוב מצוי'];

  // ---------- הגדרות הסקר ('חד גזעי'!AM2:AM7, AN7) ----------
  const SETTINGS = [
    { key: 'repl10', cell: 'AM2', def: false, label: 'ערך חליפי מ-10 ס"מ', help: 'כן: שווי לעצים שגזע 1 שלהם 10 ס"מ ומעלה. לא: רק מ-20 ס"מ.' },
    { key: 'root4', cell: 'AM3', def: true, label: "אזור שורשים עד 4 מ'", help: "אזור השורשים המוגן לא עולה על 4 מ'." },
    { key: 'columnar', cell: 'AM4', def: false, label: 'אזור שורשים מוגן מיוחד לעצים צריפיים', help: 'לעצים צריפיים (ברושים, ארזים וכו\'): חצי מגובה העץ במקום לפי הקוטר.' },
    { key: 'resExempt', cell: 'AM5', def: true, label: 'פטור מרישיון בתכנית בייעוד מגורים', help: 'דקלים מהרשימה מקבלים סך ערך 0 (פטורים).' },
    { key: 'openArea', cell: 'AM6', def: false, label: 'אזור שורשים מוגן בשטח פתוח', help: 'אזור השורשים 15% מקוטר הגזע במקום 10%.' },
    { key: 'oliveCarob', cell: 'AM7', def: false, label: 'זית וחרוב בכל קוטר', help: 'זית אירופי וחרוב מצוי מקבלים שווי מהקוטר שנקבע כאן.' },
  ];
  const settingsOf = s => {
    const st = Object.assign({}, ...SETTINGS.map(x => ({ [x.key]: x.def })), { oliveDiam: '', embedPhotos: true, cutCol: false }, (s && s.cset) || {});
    return st;
  };

  // ---------- שדות לכל עץ ----------
  // מה שממלאים בשטח (העמודה בגיליון סקר בסוגריים). כל השאר מחושב
  const MEASURES = [['qty', 'כמות עצים', 'D'], ['height', "גובה עץ (מ')", 'E'], ['f1', 'גזע 1 (ס"מ)', 'F'], ['f2', 'גזע 2', 'G'], ['f3', 'גזע 3', 'H']];
  const SCORES = [['health', 'מצב בריאותי', 'J'], ['loc', 'מקום העץ', 'K'], ['canopy', 'חופת העץ', 'M']];
  // היתכנות העתקה (Q): רק אחד מאלה, ברירת מחדל ריק
  const TRANSPLANT = ['נמוכה', 'בינונית', 'גבוהה', '-'];
  const transplantOf = t => TRANSPLANT.includes(t.transplant) ? t.transplant : '';
  // ייעוד = סטטוס מוצע (BC), הרשימה "יעוד עצים" בתבנית ('חד גזעי'!AB5:AB8), וריק. נכתב לאקסל, ומשם TREES ב-BricsCAD
  // צובע את העצים (1.80.0). הצבעים כמו בעיצוב המותנה בתבנית
  const STATUSES = [
    { key: 'שימור', color: '#FF0000', ink: '#fff' },
    { key: 'כריתה', color: '#FFFF00', ink: '#000' },
    { key: 'העתקה', color: '#FFC000', ink: '#000' },
    { key: 'לא נדרש ברישיון', color: '#0070C0', ink: '#fff' },
  ];
  const validStatus = v => { v = String(v || '').trim(); return STATUSES.some(x => x.key === v) ? v : ''; };
  // ייעוד אוטומטי (ori, 1.81.0), כל עוד לא נבחר ייעוד ידנית (t.status לא מוגדר):
  // 1. "פטור מרישיון בתכנית בייעוד מגורים": המינים הפטורים, כל הדקלים, ויוקה דרומית/פילית -> לא נדרש ברישיון
  // 2. גזע 1 קטן מ-20 ס"מ (עם "ערך חליפי מ-10 ס"מ": קטן מ-10) -> לא נדרש ברישיון, חוץ מזית אירופי וחרוב מצוי
  //    עץ מחוץ לגבולות המגרש (t.outLot, סימון בכרטיס העץ) לא מקבל את הפטור הזה (ori, 1.236.0)
  const NOT_REQ = 'לא נדרש ברישיון';
  const nkey = v => key(v).replace(/[-\u05be\u2010-\u2014]/g, ' ').replace(/\s+/g, ' ').trim();
  const RES_EXEMPT = new Set([...D.ALWAYS_EXEMPT, ...Object.keys(D.PALMS), 'יוקה דרומית', 'יוקה פילית'].map(nkey));
  // ori (1.238.0): בינתיים בלי ייעוד אוטומטי בכלל, הייעוד רק ידני. להחזרה: true
  const AUTO_STATUS = false;
  function autoStatus(t, st) {
    if (!t || !AUTO_STATUS) return null;
    st = st || settingsOf(null);
    if (st.resExempt && (t.species || '').trim() && RES_EXEMPT.has(nkey(t.species))) return { status: NOT_REQ, why: 'פטור בתכנית בייעוד מגורים' };
    const F = num(t.f1);
    if (F == null || t.outLot || OLIVE_CAROB.includes(canonSpecies(t.species))) return null;
    const lim = st.repl10 ? 10 : 20;
    return F < lim ? { status: NOT_REQ, why: `גזע 1 קטן מ-${lim} ס"מ` } : null;
  }
  const manualStatus = t => !!t && t.status != null;
  // הייעוד בפועל: ידני אם נבחר (גם ריק), אחרת האוטומטי. בלי הגדרות הסקר (st) רק הידני
  const statusOf = (t, st) => manualStatus(t) ? validStatus(t.status) : st ? ((autoStatus(t, st) || {}).status || '') : '';
  const FIELDS = MEASURES.map(m => m[0]).concat(SCORES.map(s => s[0]), ['transplant', 'status', 'outLot', 'cutReason']);
  // טבלת AS:BC בדוח (PDF ואקסל). cset.cutCol (פרטי הסקר, 1.295.0) מוסיף לה את העמודה "סיבת כריתה" (t.cutReason), משמאל לסטטוס
  const STATUS_TITLE = 'טבלת מידע סטטוס עצים', CUT_TITLE = 'סיבת כריתה';
  const cutReasonOf = t => String(t.cutReason || '').replace(/\s+/g, ' ').trim();

  const num = v => (v == null || v === '' || isNaN(+v)) ? null : Number(v);
  const z = v => num(v) || 0; // תא ריק באקסל = 0
  const area = d => 3.14 * (d / 2) * (d / 2);

  function category(n) {
    if (n == null) return '';
    return n > 16 ? 'גבוה מאוד' : n > 13 ? 'גבוה' : n > 6 ? 'בינונית' : 'נמוכה';
  }

  // חישוב שורה, נוסחה אחר נוסחה כמו בגיליון "סקר" (BC = סטטוס מוצע מהכרטיס, t.status)
  function compute(t, st) {
    st = st || settingsOf(null);
    const name = canonSpecies(t.species);
    const sp = SPECIES.get(name);
    const qty = z(t.qty), E = z(t.height), F = z(t.f1), G = z(t.f2), H = z(t.f3);
    const J = z(t.health), K = z(t.loc), M = z(t.canopy);
    const I = F + G / 2 + H / 2;                                     // קוטר גזע
    const L = sp ? sp.v : null;                                      // ערך מין 0-5
    let N;                                                           // סך ערך 0-20
    if (ALWAYS_EXEMPT.has(name)) N = 0;
    else if (st.resExempt && PALMS.has(name)) N = 0;
    else N = L == null ? null : J + K + L + M;
    // שווי: עץ רגיל לפי שטח הגזעים, דקל לפי הגובה
    const AG = sp ? (st.resExempt ? sp.s : sp.r) : null;
    const AF = AG == null ? null : (area(F) + area(G) + area(H)) * AG * (J * 0.2) * (K * 0.2) * 20;
    const pv = PALMS.has(name) ? PALMS.get(name) : null;
    const V = pv != null ? pv * E * (J * 0.2) * (0.2 * K) * 1500 : AF;
    const W = V == null ? null : (qty === 0 ? V : qty * V);
    const Zv = st.oliveCarob && OLIVE_CAROB.includes(name) && z(st.oliveDiam) <= F ? W : 0;
    let P;                                                           // שווי עץ (₪)
    if (E < 2) P = 0;
    else if (Zv > 0) P = Zv;
    else if (N == null) P = null;
    else if (N === 0) P = 0;
    else if (!st.repl10) P = F > 19 ? W : 0;
    else P = F > 9 ? W : 0;
    // אזור שורשים מוגן: כשאין שווי, רק לעץ בסטטוס שימור (BC="שימור" בדיוק, כמו בנוסחה T)
    const fac = st.openArea ? 0.15 : 0.1;
    const base = st.columnar ? (COLUMNAR.has(name) ? E * 0.5 : I * fac) : (J === 0 ? 0 : I * fac);
    const status = statusOf(t, st);
    let T;
    if (P == null) T = null;
    else if (P === 0) T = status === 'שימור' ? base : 0;
    else T = base;
    const O = T == null ? null : st.root4 ? Math.min(T, 4) : T;
    return { name, known: !!sp, I, L, N, O, P, palm: PALMS.has(name), exempt: ALWAYS_EXEMPT.has(name), columnar: COLUMNAR.has(name), cat: category(N), status };
  }

  function warnings(s) {
    const w = [];
    const trees = s.trees.filter(Core.hasContent);
    if (trees.length > MAX_TREES) w.push(`יש ${trees.length} עצים, ובקובץ יש מקום ל-${MAX_TREES} בלבד.`);
    const covered = coveredNums(trees);
    for (const t of Core.sortTrees(trees)) {
      const name = 'עץ ' + (t.num || t.species);
      // מין ריק מותר (התא נשאר ריק באקסל)
      if ((t.species || '').trim() && !SPECIES.has(canonSpecies(t.species))) w.push(`${name}: "${t.species}" לא ברשימת המינים של התבנית, ולכן אין ערך מין ושווי.`);
      if (num(t.height) == null) w.push(`${name}: אין גובה.`);
      if (num(t.f1) == null) w.push(`${name}: אין קוטר גזע 1.`);
      const miss = SCORES.filter(([k]) => num(t[k]) == null).map(x => x[1]);
      if (miss.length) w.push(`${name}: חסר ניקוד ${miss.join(', ')}.`);
      if (!(t.photos || []).length && !covered.has(Core.firstNum(t.num))) w.push(`${name}: אין תמונה.`);
      // ori (1.108.0): גם עץ בלי היתכנות העתקה
      if (!transplantOf(t)) w.push(`${name}: אין היתכנות העתקה.`);
      if (s.warnGps && t.lat == null) w.push(`${name}: אין נ"צ.`);
    }
    return w;
  }

  // שם התמונה בסקר לבנייה: שדה אחד לאקסל, לטלגרם ולשם הקובץ. שם שנכתב ידנית (p.trees, ובתמונות ישנות ההערה p.note),
  // ואם לא נכתב: מספר העץ, שמתעדכן לבד כשמספר העץ משתנה
  const manualName = p => String(p.trees || p.note || '').trim();
  const photoName = (t, p) => manualName(p) || String((t && t.num) || '').trim();

  // ---------- מילוי התבנית ----------
  // שורות העצים בגיליון סקר: עמוד 1 שורות 11-35, ואז עמודים של 32 עצים (53-84, 99-130, ...).
  // עמוד נוסף k תופס את השורות 45+46k עד 90+46k. בתבנית יש 18 עמודים מוסתרים; כשצריך יותר,
  // מוסיפים עמודים זהים לפני הטבלאות המסכמות (שורה 873), כך שהמבנה נשאר אחיד
  // אין מגבלה מעשית: עמודים נוספים מועתקים לפי הצורך, וגם שורות ב"טעינת עצים" (בתבנית 2-1226) נוספות מעבר לזה
  const TPL_PAGES = 18, MAX_PAGES = 150;
  const PAGE1 = 25;
  const MAX_TREES = PAGE1 + 32 * MAX_PAGES;   // 4825
  const TREE_ROWS = [];
  for (let r = 11; r <= 35; r++) TREE_ROWS.push(r);
  for (let k = 0; k < MAX_PAGES; k++) for (let r = 53 + 46 * k; r <= 84 + 46 * k; r++) TREE_ROWS.push(r);
  const pagesFor = n => Math.min(MAX_PAGES, Math.max(0, Math.ceil((n - PAGE1) / 32)));

  // ---------- נספח תמונות (עמודות BF:BK) ----------
  // בכל עמוד 2 שורות של 6 משבצות. לכל משבצת: תווית (מספר העץ), תא תמונה ממוזג (img עד end), ושרשרת נוסחאות
  // (מספר -> נתיב Pictures -> העתק) שהמאקרו ReplacePathWithImage הופך לתמונה במחשב.
  // רוחב/גובה של תא תמונה בנספח: עמודה 22.71 תווים (~123 נק'), שורות 8-22 (~218 נק')
  const PHOTO_ASPECT = 123 / 218;
  const PHOTO_COLS = ['BF', 'BG', 'BH', 'BI', 'BJ', 'BK'];
  const PHOTO_ROWS = [{ page: 0, label: 4, img: 8, end: 22, chain: [5, 6, 7] }, { page: 0, label: 23, img: 24, end: 40, chain: [41, 42, 43] }];
  for (let k = 0; k < MAX_PAGES; k++) {
    const b = 46 * k;
    PHOTO_ROWS.push({ page: k + 1, label: 50 + b, img: 51 + b, end: 67 + b, chain: [46 + b, 47 + b, 48 + b] },
      { page: k + 1, label: 68 + b, img: 69 + b, end: 85 + b, chain: [86 + b, 87 + b, 88 + b] });
  }
  const SLOT_CELLS = PHOTO_ROWS.flatMap((r, ri) => PHOTO_COLS.map(c => ({ row: ri, page: r.page, label: c + r.label, img: c + r.img, chain: r.chain.map(x => c + x) })));
  // אקסל עם התמונות בתוך התאים: כל 12 תמונות הן "דף תמונות" שממשיך ימינה ולא למטה (1.72.0):
  // BF:BK, אחר כך BL:BQ, BR:BW... תמיד בשורות של העמוד הראשון (תוויות 4/23, תמונות 8-22/24-40)
  const PHOTO_COL0 = 58;   // BF
  function embedCell(i) {
    const blk = Math.floor(i / 12), j = i % 12, c = colName(PHOTO_COL0 + 6 * blk + j % 6), top = j < 6;
    return { block: blk, label: c + (top ? 4 : 23), img: c + (top ? 8 : 24) };
  }
  // שורות צהובות (שרשרת הנוסחאות של התמונות): תמיד מוסתרות
  const yellowRows = pages => [5, 6, 7, 41, 42, 43, ...Array.from({ length: pages }, (_, k) => [46, 47, 48, 86, 87, 88].map(r => r + 46 * k)).flat()];
  // תמונות שסומנו לדוח, לפי סדר העצים (כמו בסקר יציבות: פצל = משבצת לכל מספר בטווח)
  function photoSlots(trees) {
    const slots = [];
    for (const t of Core.sortTrees(trees).filter(Core.hasContent).slice(0, MAX_TREES)) {
      const photos = (t.photos || []).filter(p => p.inReport);
      if (Core.splitActive(t)) {
        for (const n of Core.expandNum(t.num)) for (const p of photos.filter(x => Core.photoSub(t, x) === n)) slots.push({ tree: t, sub: n, label: String(n), photo: p });
      } else {
        // תמונה אחת לכמה עצים: "עצים בתמונה" (למשל 7-9) היא התווית בנספח
        for (const p of photos) slots.push({ tree: t, sub: null, label: photoName(t, p) || String(t.species || ''), photo: p });
      }
    }
    return slots.slice(0, SLOT_CELLS.length).map((x, i) => Object.assign(x, { index: i + 1 }));
  }
  // שם קובץ התמונה כמו בנוסחה של התבנית: מה שלפני "--" או ",", אחרת כל התווית (7-9 -> 7-9.jpg)
  const pictureName = label => { const l = String(label || ''); return l.includes('--') ? l.split('--')[0] : l.includes(',') ? l.split(',')[0] : l; };
  // מספרי עצים שמופיעים בתמונה של עץ אחר ("עצים בתמונה")
  function coveredNums(trees) {
    const set = new Set();
    for (const t of trees) for (const p of t.photos || []) if (p.inReport && manualName(p)) for (const n of Core.expandNum(pictureName(manualName(p))) || []) set.add(n);
    return set;
  }

  // תמונות בתוך התא: בתבנית כבר יש 2 ערכי rich (שגיאות של FILTER), מוסיפים אחריהם
  const RD = 'http://schemas.microsoft.com/office/spreadsheetml/2017/richdata';
  // התאים refs מקבלים עותק של הסגנון שלהם עם יישור אופקי לימין (סגנון חדש בסוף cellXfs)
  const alignRight = (zip, sheet, refs) => alignCells(zip, sheet, refs, 'horizontal="right"');
  async function alignCells(zip, sheet, refs, attrs) {
    let st = await zip.file('xl/styles.xml').async('string');
    const m = /<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/.exec(st);
    const xfs = m[2].match(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g);
    const made = new Map(), add = [];
    const right = s => {
      if (!made.has(s)) {
        const x = xfs[+s].replace(/\/>$|>[\s\S]*<\/xf>$/, '').replace(/ applyAlignment="\d"/, '');
        made.set(s, String(xfs.length + add.length));
        add.push(`${x} applyAlignment="1"><alignment ${attrs}/></xf>`);
      }
      return made.get(s);
    };
    for (const ref of refs) sheet.edit(ref, (s, inner, whole) => {
      const ns = ` s="${right(s || '0')}"`;
      return whole ? whole.replace(/ s="\d+"/, '').replace(/^<c r="[A-Z]+\d+"/, '$&' + ns) : `<c r="${ref}"${ns}/>`;
    });
    if (!add.length) return;
    st = st.replace(m[0], `<cellXfs count="${xfs.length + add.length}">${m[2]}${add.join('')}</cellXfs>`);
    zip.file('xl/styles.xml', st);
  }

  async function addCellImages(zip, images) {
    if (!images.length) return;
    const base = 2, n = images.length;
    // JPEG כבר דחוס: נשמר בקובץ כמו שהוא (STORE) בלי לנסות לדחוס שוב, מה שחוסך הרבה זמן בהפקה ובקושי משנה את הגודל
    images.forEach((b, i) => zip.file(`xl/media/survey_photo_${i + 1}.jpg`, b, { compression: 'STORE' }));
    let rv = await zip.file('xl/richData/rdrichvalue.xml').async('string');
    const baseCount = +/count="(\d+)"/.exec(rv)[1];
    if (baseCount !== base) throw new Error('מבנה התבנית השתנה (richData)');
    rv = rv.replace(/count="\d+"/, `count="${base + n}"`).replace('</rvData>', images.map((_, i) => `<rv s="2"><v>${i}</v><v>5</v></rv>`).join('') + '</rvData>');
    zip.file('xl/richData/rdrichvalue.xml', rv);
    let st = await zip.file('xl/richData/rdrichvaluestructure.xml').async('string');
    st = st.replace(/count="\d+"/, 'count="3"').replace('</rvStructures>', '<s t="_localImage"><k n="_rvRel:LocalImageIdentifier" t="i"/><k n="CalcOrigin" t="i"/></s></rvStructures>');
    zip.file('xl/richData/rdrichvaluestructure.xml', st);
    let md = await zip.file('xl/metadata.xml').async('string');
    md = md.replace(/<futureMetadata name="XLRICHVALUE" count="\d+">([\s\S]*?)<\/futureMetadata>/, (m, inner) => `<futureMetadata name="XLRICHVALUE" count="${base + n}">` + inner +
      images.map((_, i) => `<bk><extLst><ext uri="{3e2802c4-a4d2-4d8b-9148-e3be6c30e623}"><xlrd:rvb i="${base + i}"/></ext></extLst></bk>`).join('') + '</futureMetadata>');
    md = md.replace(/<valueMetadata count="\d+">([\s\S]*?)<\/valueMetadata>/, (m, inner) => `<valueMetadata count="${base + n}">` + inner +
      images.map((_, i) => `<bk><rc t="2" v="${base + i}"/></bk>`).join('') + '</valueMetadata>');
    zip.file('xl/metadata.xml', md);
    zip.file('xl/richData/richValueRel.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<richValueRels xmlns="http://schemas.microsoft.com/office/spreadsheetml/2022/richvaluerel" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      images.map((_, i) => `<rel r:id="rId${i + 1}"/>`).join('') + '</richValueRels>');
    zip.file('xl/richData/_rels/richValueRel.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      images.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/survey_photo_${i + 1}.jpg"/>`).join('') + '</Relationships>');
    let rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    rels = rels.replace('</Relationships>', '<Relationship Id="rIdRvr" Type="http://schemas.microsoft.com/office/2022/10/relationships/richValueRel" Target="richData/richValueRel.xml"/></Relationships>');
    zip.file('xl/_rels/workbook.xml.rels', rels);
    let ct = await zip.file('[Content_Types].xml').async('string');
    if (!/Extension="jpg"/i.test(ct)) ct = ct.replace('<Default Extension="png"', '<Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="png"');
    ct = ct.replace('</Types>', '<Override PartName="/xl/richData/richValueRel.xml" ContentType="application/vnd.ms-excel.richvaluerel+xml"/></Types>');
    zip.file('[Content_Types].xml', ct);
  }

  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const colNum = l => { let n = 0; for (const ch of l) n = n * 26 + (ch.charCodeAt(0) - 64); return n; };

  const colName = n => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };

  // ---------- הפניות בנוסחאות (להוספת שורות, כמו "הוספת שורות מועתקות" באקסל) ----------
  const SHEET = 'סקר';
  const REF = /(?<![\w.$'!֐-׿])(?:('(?:[^']|'')+'|[A-Za-z_֐-׿][\w.֐-׿]*)!)?(\$?)([A-Z]{1,3})(\$?)(\d+)(?::(\$?)([A-Z]{1,3})(\$?)(\d+))?(?![\w(!֐-׿])/g;
  // fn({sheet, col, colAbs, row, rowAbs}) -> {col, row}. מחרוזות בתוך מרכאות לא נוגעים
  function mapRefs(f, cur, fn) {
    return f.split(/("(?:[^"]|"")*")/).map((part, i) => i % 2 ? part : part.replace(REF, (m, sh, ca, c, ra, r, ca2, c2, ra2, r2) => {
      const sheet = sh ? sh.replace(/^'|'$/g, '').replace(/''/g, "'") : cur;
      const one = (cAbs, col, rAbs, row) => { const o = fn({ sheet, col: colNum(col), colAbs: !!cAbs, row: +row, rowAbs: !!rAbs }); return cAbs + colName(o.col) + rAbs + o.row; };
      return (sh ? sh + '!' : '') + one(ca, c, ra, r) + (c2 ? ':' + one(ca2, c2, ra2, r2) : '');
    })).join('');
  }
  // הוספת n שורות לפני at בגיליון target: כל הפניה לשורה at ומטה זזה ב-n (טווח שעובר את at מתרחב)
  const shiftFn = (target, at, n) => x => ({ col: x.col, row: x.sheet === target && x.row >= at ? x.row + n : x.row });
  // העתקה: הפניות יחסיות זזות, מוחלטות ($) נשארות
  const moveFn = (dr, dc) => x => ({ col: x.colAbs ? x.col : x.col + dc, row: x.rowAbs ? x.row : x.row + dr });
  const rangeRows = a => { const [p, q = p] = a.split(':'); const m1 = /^\$?([A-Z]+)\$?(\d+)$/.exec(p), m2 = /^\$?([A-Z]+)\$?(\d+)$/.exec(q); return { c1: m1[1], r1: +m1[2], c2: m2[1], r2: +m2[2] }; };
  // שורה בגיליון: מספר חדש לשורה ולתאים, והפניות הנוסחאות לפי fn
  function mapRow(row, newR, fn, cur = SHEET) {
    return row.replace(/^<row r="\d+"/, `<row r="${newR}"`).replace(/<c r="([A-Z]+)\d+"/g, `<c r="$1${newR}"`)
      .replace(/<f\b([^>]*?)>([^<]*)<\/f>/g, (m, a, t) => `<f${a.replace(/ ref="([^"]+)"/, (x, v) => ` ref="${mapRefs(v, cur, fn)}"`)}>${mapRefs(t, cur, fn)}</f>`);
  }
  // נוסחאות בגיליון אחר שמפנות לסקר
  const shiftOtherSheet = (xml, at, n) => xml.replace(/(<(f|formula|formula1|formula2|xm:f)\b[^>]*>)([^<]+)(<\/\2>)/g,
    (m, a, tag, t, b) => t.includes(SHEET) ? a + mapRefs(t, '', shiftFn(SHEET, at, n)) + b : m);

  // גיליון גדול (3.5MB): מפרקים פעם אחת לשורות ועורכים כל שורה לבד
  class RowSheet {
    constructor(xml) {
      const a = xml.indexOf('<sheetData>') + '<sheetData>'.length, b = xml.indexOf('</sheetData>');
      this.head = xml.slice(0, a); this.tail = xml.slice(b);
      this.rows = xml.slice(a, b).match(/<row [^>]*?(?:\/>|>[\s\S]*?<\/row>)/g) || [];
      this.idx = new Map(this.rows.map((x, i) => [+/ r="(\d+)"/.exec(x)[1], i]));
    }
    row(r) {
      const i = this.idx.get(r);
      if (i == null) throw new Error('row ' + r + ' missing');
      if (this.rows[i].endsWith('/>')) this.rows[i] = this.rows[i].slice(0, -2) + '></row>';
      return i;
    }
    // fn(style, oldCellXml) -> תא חדש
    edit(ref, fn) {
      const m = /^([A-Z]+)(\d+)$/.exec(ref);
      const i = this.row(+m[2]);
      const row = this.rows[i];
      const cm = new RegExp('<c r="' + ref + '"([^>]*?)(?:/>|>([\\s\\S]*?)</c>)').exec(row);
      if (cm) {
        const s = /\ss="(\d+)"/.exec(cm[1]);
        this.rows[i] = row.replace(cm[0], fn(s ? s[1] : null, cm[2] || '', cm[0]));
      } else {
        const target = colNum(m[1]);
        const after = [...row.matchAll(/<c r="([A-Z]+)\d+"/g)].find(c => colNum(c[1]) > target);
        const xml = fn(null, '', '');
        this.rows[i] = after ? row.slice(0, after.index) + xml + row.slice(after.index) : row.replace('</row>', xml + '</row>');
      }
    }
    set(ref, v) {
      this.edit(ref, s => {
        const st = s ? ` s="${s}"` : '';
        if (v == null || v === '') return `<c r="${ref}"${st}/>`;
        if (typeof v === 'number') return `<c r="${ref}"${st}><v>${v}</v></c>`;
        return `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
      });
    }
    // ערך מחושב שמור לתא נוסחה (אקסל מחשב שוב בפתיחה; זה למציגים שלא מחשבים)
    cached(ref, v) {
      this.edit(ref, (s, inner, whole) => {
        const f = (/<f[\s\S]*?(?:\/>|<\/f>)/.exec(inner) || [''])[0];
        if (!f) return whole;
        const st = s ? ` s="${s}"` : '';
        if (v == null) return `<c r="${ref}"${st} t="e">${f}<v>#N/A</v></c>`;
        if (typeof v === 'number') return `<c r="${ref}"${st}>${f}<v>${v}</v></c>`;
        return `<c r="${ref}"${st} t="str">${f}<v>${esc(v)}</v></c>`;
      });
    }
    unhide(r) {
      const i = this.idx.get(r);
      if (i != null) this.rows[i] = this.rows[i].replace(/^(<row [^>]*?) hidden="1"/, '$1');
    }
    height(r, ht) {
      const i = this.idx.get(r);
      if (i != null) this.rows[i] = this.rows[i].replace(/^<row [^>]*?>/, m => m.replace(/ (ht|customHeight)="[^"]*"/g, '').replace(/^<row r="\d+"/, `$& ht="${ht}" customHeight="1"`));
    }
    hide(r) {
      const i = this.idx.get(r);
      if (i != null && !/^<row [^>]*? hidden="1"/.test(this.rows[i])) this.rows[i] = this.rows[i].replace(/^<row r="\d+"/, '$& hidden="1"');
    }
    // "נקה הכל" על העמודות c1..c2 בשורות rows: בלי ערכים, בלי נוסחאות ובלי עיצוב (גם העיצוב המותנה יוצא משם)
    clearAll(rows, c1, c2) {
      for (const r of rows) {
        const i = this.idx.get(r);
        if (i == null) continue;
        this.rows[i] = this.rows[i].replace(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>[\s\S]*?<\/c>)/g, (m, c) => {
          const n = colNum(c);
          return n < c1 || n > c2 ? m : `<c r="${c}${r}"/>`;
        });
      }
      // טווח עיצוב מותנה שכולו בתוך c1..c2 מתפצל סביב השורות שנוקו; טווח שנשאר ריק נמחק
      const cut = ref => ref.split(/\s+/).flatMap(p => {
        const { c1: a, r1, c2: b, r2 } = rangeRows(p);
        if (colNum(a) < c1 || colNum(b) > c2) return [p];
        const out = [];
        for (let r = r1, s = null; r <= r2 + 1; r++) {
          const keep = r <= r2 && !rows.has(r);
          if (keep && s == null) s = r;
          if (!keep && s != null) { out.push(a === b && s === r - 1 ? a + s : `${a}${s}:${b}${r - 1}`); s = null; }
        }
        return out;
      }).join(' ');
      this.tail = this.tail
        .replace(/<conditionalFormatting sqref="([^"]+)"[\s\S]*?<\/conditionalFormatting>/g, (m, v) => {
          const n = cut(v);
          return n ? m.replace(v, n) : '';
        })
        .replace(/<x14:conditionalFormatting\b[\s\S]*?<xm:sqref>([^<]+)<\/xm:sqref><\/x14:conditionalFormatting>/g, (m, v) => {
          const n = cut(v);
          return n ? m.replace('<xm:sqref>' + v, '<xm:sqref>' + n) : '';
        });
    }
    // נוסחאות משותפות שמגיעות לשורה from ומטה הופכות לנוסחאות רגילות, כדי שאפשר להזיז ולהעתיק את השורות
    unshare(from) {
      const groups = new Map();
      for (const row of this.rows) {
        if (!row.includes('t="shared"')) continue;
        for (const m of row.matchAll(/<c r="([A-Z]+)(\d+)"[^>]*?><f\b([^>]*?)>([^<]*)<\/f>/g)) {
          const ref = / ref="([^"]+)"/.exec(m[3]), si = / si="(\d+)"/.exec(m[3]);
          if (/ t="shared"/.test(m[3]) && ref && si && rangeRows(ref[1]).r2 >= from) groups.set(si[1], { col: colNum(m[1]), row: +m[2], text: m[4] });
        }
      }
      if (!groups.size) return;
      this.rows = this.rows.map(row => !row.includes('t="shared"') ? row : row.replace(/<c r="([A-Z]+)(\d+)"([^>]*?)>(<f\b([^>]*?)(?:\/>|>([^<]*)<\/f>))/g, (m, c, r, a, f, fa) => {
        const si = / si="(\d+)"/.exec(fa), g = si && / t="shared"/.test(fa) && groups.get(si[1]);
        if (!g) return m;
        return `<c r="${c}${r}"${a}><f>${mapRefs(g.text, SHEET, moveFn(+r - g.row, colNum(c) - g.col))}</f>`;
      }));
    }
    // מוסיפה לפני at את השורות s0..s1, times פעמים, עם הנוסחאות, העיצוב, המיזוגים, העיצוב המותנה ורשימות הבחירה
    insertCopies(at, s0, s1, times) {
      const block = s1 - s0 + 1, n = block * times, shift = shiftFn(SHEET, at, n);
      this.unshare(s0);
      const out = [], src = [];
      for (const row of this.rows) {
        const r = +/ r="(\d+)"/.exec(row)[1];
        const x = mapRow(row, r >= at ? r + n : r, shift);
        if (r >= s0 && r <= s1) src.push([r, x]);
        out.push([r >= at ? r + n : r, x]);
      }
      for (let j = 0; j < times; j++) for (const [r, x] of src) {
        const nr = r + at - s0 + j * block;
        out.push([nr, mapRow(x, nr, moveFn(nr - r, 0))]);
      }
      out.sort((a, b) => a[0] - b[0]);
      this.rows = out.map(x => x[1]);
      this.idx = new Map(out.map((x, i) => [x[0], i]));
      // טווחים: הזזה, ואז העתקה של מה שבתוך השורות המועתקות
      const sq = v => mapRefs(v, SHEET, shift);
      const copies = a => { const { c1, r1, c2, r2 } = rangeRows(a), lo = Math.max(r1, s0), hi = Math.min(r2, s1), res = [];
        if (lo <= hi) for (let j = 0; j < times; j++) { const d = at - s0 + j * block; res.push(c1 + (lo + d) + (a.includes(':') ? ':' + c2 + (hi + d) : '')); }
        return res; };
      const extend = v => {
        const parts = sq(v).split(/\s+/).filter(Boolean), have = parts.map(rangeRows);
        const add = parts.flatMap(copies).filter(a => { const x = rangeRows(a); return !have.some(h => colNum(h.c1) <= colNum(x.c1) && colNum(h.c2) >= colNum(x.c2) && h.r1 <= x.r1 && h.r2 >= x.r2); });
        return parts.concat(add).join(' ');
      };
      this.head = this.head.replace(/(\s(?:sqref|ref|activeCell|topLeftCell)=")([^"]+)"/g, (m, a, v) => a + sq(v) + '"');
      let tail = this.tail.replace(/(<(formula|formula1|formula2|xm:f)>)([^<]*)/g, (m, a, t, v) => a + mapRefs(v, SHEET, shift));
      tail = tail.replace(/<mergeCell ref="([^"]+)"\/>/g, (m, v) => {
        const nv = sq(v), { r1, r2 } = rangeRows(nv);
        return `<mergeCell ref="${nv}"/>` + (r1 >= s0 && r2 <= s1 ? copies(nv).map(a => `<mergeCell ref="${a}"/>`).join('') : '');
      });
      tail = tail.replace(/<mergeCells count="\d+">/, () => `<mergeCells count="${(tail.match(/<mergeCell /g) || []).length}">`);
      tail = tail.replace(/(\ssqref=")([^"]+)"/g, (m, a, v) => a + extend(v) + '"').replace(/(<xm:sqref>)([^<]+)/g, (m, a, v) => a + extend(v));
      this.tail = tail;
    }
    toXml() { return this.head + this.rows.join('') + this.tail; }
  }

  const numOrText = v => { const s = String(v == null ? '' : v).trim(); return s === '' ? null : /^\d+(\.\d+)?$/.test(s) ? Number(s) : s; };
  function dateSerial(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
  }

  // דפי תמונות נוספים מימין ל-BF:BK: העתק של העיצוב והמיזוגים של BF:BK בשורות 2-40 (בלי שרשרת הנוסחאות),
  // רוחב עמודות זהה, ומימד הגיליון מתרחב
  function addPhotoBlocks(sheet, blocks) {
    if (blocks <= 1) return;
    const last = PHOTO_COL0 + 6 * blocks - 1;
    for (let r = 2; r <= 40; r++) {
      if (sheet.idx.get(r) == null) continue;
      const i = sheet.row(r);
      const src = [];
      // תאים מעבר ל-BK בשורות האלה (בתבנית רק BS9:BU9 ריקים) מוחלפים; spans לא מעודכן ולכן יורד
      let row = sheet.rows[i].replace(/^<row [^>]*?>/, m => m.replace(/ spans="[^"]*"/, ''))
        .replace(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>[\s\S]*?<\/c>)/g, (m, c, a) => {
          const n = colNum(c);
          if (n >= PHOTO_COL0 && n < PHOTO_COL0 + 6) { const st = / s="(\d+)"/.exec(a); src[n - PHOTO_COL0] = st ? st[1] : null; }
          return n >= PHOTO_COL0 + 6 ? '' : m;
        });
      let add = '';
      for (let b = 1; b < blocks; b++) for (let j = 0; j < 6; j++) {
        const s = src[j];
        add += `<c r="${colName(PHOTO_COL0 + 6 * b + j)}${r}"${s ? ` s="${s}"` : ''}/>`;
      }
      sheet.rows[i] = row.replace(/<\/row>$/, add + '</row>');
    }
    // מיזוגים: כותרת הנספח (שורה 2) ותאי התמונות
    const merges = [];
    for (let b = 1; b < blocks; b++) {
      const c = j => colName(PHOTO_COL0 + 6 * b + j);
      merges.push(`${c(0)}2:${c(5)}2`);
      for (let j = 0; j < 6; j++) merges.push(`${c(j)}8:${c(j)}22`, `${c(j)}24:${c(j)}40`);
    }
    sheet.tail = sheet.tail.replace(/<mergeCells count="(\d+)">/, (m, n) => `<mergeCells count="${+n + merges.length}">` + merges.map(x => `<mergeCell ref="${x}"/>`).join(''));
    sheet.head = sheet.head
      .replace(/<col min="58" max="69"/, `<col min="58" max="${Math.max(69, last)}"`)
      .replace(/(<dimension ref="A1:)([A-Z]+)(\d+)"/, (m, a, c, r) => a + colName(Math.max(colNum(c), last)) + r + '"');
  }

  // עמודת "סיבת כריתה" ב-BD (פנויה בתבנית): כותרות וקווים כמו BC, ומקום לטקסט על חשבון עמודות השוליים הריקות AP:AR
  async function addCutColumn(zip, sheet, trees, pages) {
    const like = (from, ref, v) => {
      const s = (new RegExp(`<c r="${from}"[^>]*? s="(\\d+)"`).exec(sheet.rows[sheet.row(+/\d+/.exec(from)[0])]) || [])[1];
      sheet.edit(ref, () => `<c r="${ref}"${s ? ` s="${s}"` : ''}/>`);
      if (v) sheet.set(ref, v);
    };
    like('BC10', 'BD10', CUT_TITLE);
    const merges = [];
    for (let k = 0; k < pages; k++) {
      const r = 50 + 46 * k;
      like('BC' + r, 'BD' + r, CUT_TITLE); like('BC' + (r + 1), 'BD' + (r + 1)); like('BC' + (r + 2), 'BD' + (r + 2));
      merges.push(`<mergeCell ref="BD${r}:BD${r + 2}"/>`);
    }
    sheet.tail = sheet.tail.replace(/<mergeCells count="(\d+)">/, (m, n) => `<mergeCells count="${+n + merges.length}">` + merges.join(''));
    trees.forEach((t, i) => like('BC' + TREE_ROWS[i], 'BD' + TREE_ROWS[i], cutReasonOf(t)));
    await alignCells(zip, sheet, trees.map((t, i) => 'BD' + TREE_ROWS[i]), 'horizontal="right" shrinkToFit="1" readingOrder="2"');
    sheet.head = sheet.head.replace(/<col min="42" max="42"[^>]*\/>/, '<col min="42" max="44" width="2" customWidth="1"/>')
      .replace(/<col min="55" max="55"[^>]*\/>/, '$&<col min="56" max="56" width="36" customWidth="1"/>');
  }

  // getPhoto(id) -> Blob של התמונה (או null)
  const markOf = s => 'TSID' + String(s.id).replace(/[^A-Za-z0-9]/g, '');
  async function buildWorkbook(templateBytes, survey, getPhoto) {
    const zip = await JSZip.loadAsync(templateBytes);
    const st = settingsOf(survey);
    const sheet = new RowSheet(await zip.file('xl/worksheets/sheet1.xml').async('string'));   // סקר
    const trees = Core.sortTrees(survey.trees).filter(Core.hasContent).slice(0, MAX_TREES);
    const slots = photoSlots(survey.trees);
    const embed = !!st.embedPhotos;
    // עמודים פתוחים: לפי העצים, ובאקסל עם התמונות גם לפי התמונות
    // (באקסל עם התמונות הן ממשיכות ימינה, ולכן לא פותחות עמודים)
    const pages = pagesFor(trees.length);
    const blocks = embed ? Math.max(1, Math.ceil(slots.length / 12)) : 1;   // דפי תמונות (6 עמודות כל אחד)
    const extra = Math.max(0, pages - TPL_PAGES), off = 46 * extra;
    if (extra) {
      // עמודים נוספים: העתק של העמוד האחרון בתבנית (827-872) לפני שורה 873. הנוסחאות בגיליונות האחרים
      // (חד גזעי, טעינת עצים) שמפנות לטווחי הסקר מתרחבות בהתאם
      sheet.insertCopies(873, 827, 872, extra);
      for (const f of Object.keys(zip.files).filter(f => /^xl\/worksheets\/sheet\d+\.xml$/.test(f) && f !== 'xl/worksheets/sheet1.xml')) {
        const x = await zip.file(f).async('string');
        if (x.includes(SHEET + '!')) zip.file(f, shiftOtherSheet(x, 873, 46 * extra));
      }
    }
    // טבלאות מסכמות: שורה לכל מין (FILTER), 34 שורות בתבנית (885-918). כשיש יותר מינים מוסיפים שורות לפני 918
    const species = new Set(trees.map(t => compute(t, st).name).filter(n => SPECIES.has(n))).size;
    const moreSp = Math.max(0, species - 34);
    if (moreSp) sheet.insertCopies(918 + off, 917 + off, 917 + off, moreSp);
    const params = new RowSheet(await zip.file('xl/worksheets/sheet4.xml').async('string'));  // חד גזעי

    // כותרת: B3 גוש וחלקה, B7 כתובת, Q1 תאריך קבוע (בתבנית NOW() שמתעדכן)
    // גוש וחלקה: תמיד בשורה, גם כשלא מולאו. מספר חסר = 2 רווחים במקומו, כדי להקליד אותו ידנית באקסל
    // ori (1.105.0): בלי גוש וחלקה השורה ריקה. בסקר לתב"ע: "תכנית מס'" במקום גוש וחלקה, והכותרת "סקר עצים לתב"ע"
    sheet.set('B2', titleOf(survey));
    sheet.set('B3', idLine(survey) || null);
    const site = siteText(survey);
    sheet.set('B7', site ? rtlSlash(site) : null);
    // כתובת בשתי שורות: גלישת טקסט בתא הממוזג B7:R9. שורה 7 מוסתרת (צהובה), אז שורות 8-9 גדלות (גופן 18 מודגש ≈ 22pt לשורה).
    // בעמוד 1 אין מקום פנוי (החתימה בשורה 40 עוברת לעמוד 2), אז 25 שורות העצים בעמוד 1 יורדות מ-12.75 ל-11.75 (הגופן 10)
    if (site.includes('\n')) {
      await alignCells(zip, sheet, ['B7'], 'horizontal="center" vertical="center" wrapText="1" readingOrder="2"');
      for (const r of [8, 9]) sheet.height(r, 24);
      for (const r of TREE_ROWS.slice(0, PAGE1)) sheet.height(r, 11.75);
    }
    if (survey.date) sheet.set('Q1', dateSerial(survey.date));
    sheet.set('AP7', STATUS_TITLE);

    // סימון הסקר (מחוץ לאזור ההדפסה): גוגל דרייב מאנדקס את הטקסט שבקובץ, וכך האפליקציה מוצאת את האקסל
    // לסנכרון הייעוד גם אחרי ששינו את שמו או העבירו אותו (1.82.0)
    if (survey.id) sheet.set('CA1', markOf(survey));

    // הגדרות הסקר
    for (const x of SETTINGS) params.set(x.cell, st[x.key] ? 'כן' : 'לא');
    params.set('AN7', num(st.oliveDiam));

    // עצים
    trees.forEach((t, i) => {
      const r = TREE_ROWS[i];
      const c = compute(t, st);
      sheet.set('B' + r, numOrText(t.num));
      sheet.set('C' + r, c.name.trim() ? c.name : null);
      for (const [k, , col] of MEASURES) sheet.set(col + r, num(t[k]));
      for (const [k, , col] of SCORES) sheet.set(col + r, num(t[k]));
      sheet.set('Q' + r, transplantOf(t) || null);
      sheet.set('R' + r, (t.notes || '').trim() || null);
      // סטטוס מוצע: מה שנבחר בכרטיס. ריק = התא נשאר ריק (אפשר למלא באקסל או בטבלת העצים ב-BricsCAD)
      sheet.set('BC' + r, c.status || null);
      sheet.cached('I' + r, c.I); sheet.cached('L' + r, c.L); sheet.cached('N' + r, c.N);
      sheet.cached('O' + r, c.O); sheet.cached('P' + r, c.P);
    });
    if (st.cutCol) await addCutColumn(zip, sheet, trees, TPL_PAGES + extra);
    // לשונית "טעינת עצים": שורה לכל עץ (2-602 בתבנית). מעבר לזה מעתיקים את שורה 602 ומפנים לשורת העץ
    if (trees.length > 601) {
      const load = new RowSheet(await zip.file('xl/worksheets/sheet2.xml').async('string'));
      load.unshare(603);   // נוסחה משותפת שחלק מהתאים שלה נכתבים מחדש: אקסל מבקש לתקן את הקובץ
      const tpl = load.rows[load.row(602)].replace(/<f t="shared" si="\d+"\/>/, '<f>IF(SUM(K602:N602)=0,"",SUM(K602:N602))</f>');
      let last = 0;
      for (let i = 601; i < trees.length; i++) {
        const r = 2 + i, tr = TREE_ROWS[i];
        const row = mapRow(tpl, r, x => ({ col: x.col, row: x.sheet === SHEET ? tr : x.row === 602 ? r : x.row }), 'טעינת עצים')
          .replace(/<row r="\d+"[^>]*>/, m => m.replace(/ hidden="1"/, ''));
        // מעבר לשורה 1226 של התבנית: שורה חדשה בסוף הגיליון
        if (load.idx.get(r) == null) { load.idx.set(r, load.rows.length); load.rows.push(row); last = r; }
        else load.rows[load.idx.get(r)] = row;
      }
      if (last) {
        load.head = load.head.replace(/<dimension ref="A1:([A-Z]+)\d+"/, `<dimension ref="A1:$1${last}"`);
        load.tail = load.tail.replace(/(<conditionalFormatting sqref=")([^"]+)"/g, (m, a, v) => a + v.replace(/:([A-Z]+)1226\b/g, `:$1${last}`) + '"');
      }
      zip.file('xl/worksheets/sheet2.xml', load.toXml());
    }
    // נספח תמונות: תוויות לפי מספר העץ. עם "צרף תמונות" התמונות עצמן נכנסות לתאים,
    // ובלי — נשארות נוסחאות הנתיב של התבנית (C:\\Users\\origr\\Pictures\\<מספר>.jpg) למאקרו במחשב
    const images = [];
    const avail = TPL_PAGES + extra;   // עמודים שקיימים בקובץ
    if (embed) {
      for (const c of SLOT_CELLS) if (c.page <= avail) { for (const x of c.chain) sheet.set(x, null); sheet.set(c.img, null); }
      addPhotoBlocks(sheet, blocks);
      // ליד עמודי העצים הנוספים אין יותר תמונות: המסגרות הריקות של BF:BK שם נמחקות, אחרת הן מודפסות כדפים ריקים
      const rows = new Set();
      for (let k = 0; k < pages; k++) for (let r = 45 + 46 * k; r <= 90 + 46 * k; r++) rows.add(r);
      if (rows.size) {
        sheet.clearAll(rows, PHOTO_COL0, PHOTO_COL0 + 5);
        sheet.tail = sheet.tail.replace(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)\d+"\/>/g, (m, c1, r1, c2) =>
          rows.has(+r1) && colNum(c1) >= PHOTO_COL0 && colNum(c2) < PHOTO_COL0 + 6 ? '' : m);
        sheet.tail = sheet.tail.replace(/<mergeCells count="\d+">/, () => `<mergeCells count="${(sheet.tail.match(/<mergeCell /g) || []).length}">`);
      }
    }
    // התמונות מוכנות (פענוח, חיתוך, דחיסה) 3 קדימה במקביל, ונכנסות לפי הסדר: מהיר יותר מאחת אחרי השנייה
    const ahead = new Map(); let nextPre = 0;
    const photoAt = i => {
      while (nextPre < slots.length && nextPre <= i + 3) { const k = nextPre++; ahead.set(k, Promise.resolve(getPhoto(slots[k].photo.id)).catch(() => null)); }
      const p = ahead.get(i); ahead.delete(i); return p;
    };
    for (const [si, slot] of slots.entries()) {
      const c = embed ? embedCell(slot.index - 1) : SLOT_CELLS[slot.index - 1];
      if (!embed && c.page > avail) break;
      sheet.set(c.label, numOrText(slot.label));
      if (!embed || !getPhoto) continue;
      const blob = await photoAt(si);
      if (!blob) continue;
      images.push(blob);
      const vm = 2 + images.length;
      sheet.edit(c.img, s => `<c r="${c.img}"${s ? ` s="${s}"` : ''} t="e" vm="${vm}"><v>#VALUE!</v></c>`);
    }
    await addCellImages(zip, images);
    // תוויות התמונות מיושרות תמיד לימין (בלי זה מספר נצמד לימין וטקסט כמו 2-5 לשמאל)
    await alignRight(zip, sheet, embed ? Array.from({ length: 12 * blocks }, (_, i) => embedCell(i).label) : SLOT_CELLS.filter(c => c.page <= avail).map(c => c.label));

    // "סה"כ ערך חליפי" בטבלת הסטאטוס: סכום גדול לא נכנס לתא ואקסל מציג ### (ori). מתכווץ להתאים לתא (1.82.0)
    { const r = 920 + off + moreSp; await alignCells(zip, sheet, ['AU', 'AW', 'AY', 'BB'].map(c => c + r), 'horizontal="center" shrinkToFit="1"'); }
    // מה מוצג: העמודים שצריך, בלי השורות הצהובות ובלי שורות מינים ריקות
    for (let k = 0; k < pages; k++) for (let r = 45 + 46 * k; r <= 90 + 46 * k; r++) sheet.unhide(r);
    for (const r of yellowRows(avail)) sheet.hide(r);
    // שורות עצים ריקות בעמודים המוצגים לא מוסתרות (הסתרה מקטינה את התמונות שלידן), אלא עוברות "נקה הכל" ב-B:BC.
    // קודם מפרקים נוסחאות משותפות שמגיעות לשורות האלה, כדי שלא יימחק תא אב של קבוצה
    if (trees.length < PAGE1 + 32 * pages) {
      sheet.unshare(TREE_ROWS[trees.length]);
      sheet.clearAll(new Set(TREE_ROWS.slice(trees.length, PAGE1 + 32 * pages)), 2, 55);
    }
    if (!embed) sheet.hide(4);   // שורת התוויות של התמונות, ריקה באקסל בלי תמונות: עוד מקום בעמוד 1
    // בעמודים הנוספים: שורות ריקות בראש העמוד ובסופו (45, 89, 90) מוסתרות, כדי שהעמוד ייכנס לדף אחד
    for (let k = 0; k < avail; k++) for (const r of [45, 89, 90]) sheet.hide(r + 46 * k);
    // הלוגו בכותרת העליונה גבוה מהשוליים העליונים: בעמודים הנוספים שורת הרווח שמעל הטבלה (49) גבוהה מספיק
    // כדי שכותרת הטבלה תתחיל מתחת ללוגו ולא עליו (בעמוד 1 יש מעליה את כותרת הסקר)
    for (let k = 0; k < avail; k++) sheet.height(49 + 46 * k, 51);
    const spLast = 918 + off + moreSp;
    for (let r = 885 + off + Math.max(1, species); r <= spLast; r++) sheet.hide(r);
    // אקסל בלי התמונות: מסתירים את עמודות הנספח BF:BK
    // מעברי עמוד: כל עמוד של הסקר בדף משלו, והטבלאות המסכמות בדף חדש
    // אחרי עמוד העצים האחרון אין מעבר לפני הטבלאות המסכמות (882): השורות שביניהם מוסתרות, ומעבר שם יצר
    // באקסל דף ריק (העמוד האחרון נגמר אוטומטית אחרי השורות המוצגות, והשורות המוסתרות נשארו לדף משלהן) (1.72.0)
    const breaks = [44, ...Array.from({ length: pages }, (_, k) => 90 + 46 * k)];
    sheet.tail = sheet.tail.replace(/<rowBreaks[\s\S]*?<\/rowBreaks>/, '').replace(/<colBreaks[\s\S]*?<\/colBreaks>/, '').replace(/(<\/headerFooter>|<headerFooter\/>)/, '$1' +
      `<rowBreaks count="${breaks.length}" manualBreakCount="${breaks.length}">` + breaks.map(r => `<brk id="${r}" max="16383" man="1"/>`).join('') + '</rowBreaks>' +
      // מעבר עמוד קבוע לפני עמודת התמונות BF: אחרת אקסל מכניס את BF (תמונות 1, 8...) לעמוד של הטבלאות שלפניה (1.68.3)
      // ובאקסל עם התמונות: מעבר עמוד גם לפני כל דף תמונות נוסף (BL, BR...)
      // עם "סיבת כריתה" עמודות השוליים AP:AR צרות, ומעבר לפני AP שומר אותן בעמוד של הטבלה
      (cols => `<colBreaks count="${cols.length}" manualBreakCount="${cols.length}">` + cols.map(c => `<brk id="${c}" max="1048575" man="1"/>`).join('') + '</colBreaks>')(
        [...(st.cutCol ? [41] : []), ...Array.from({ length: blocks }, (_, j) => PHOTO_COL0 - 1 + 6 * j)]));
    // עמודות F-H הצהובות (גזע 1-3) מוסתרות תמיד. הנתונים נשארים בתאים והנוסחאות מחשבות מהם
    sheet.head = sheet.head.replace(/<col min="5" max="8"([^>]*?)\/>/, (m, a) => `<col min="5" max="5"${a}/><col min="6" max="8"${a.replace(/ hidden="1"/, '')} hidden="1"/>`);
    // שוליים: ימין 0.65", שמאל כמו בתבנית (0.236"). "שמור בשם PDF" של אקסל חותך תמונות בערך 0.57" מהקצה הימני
    // (שם התמונות הימניות בנספח), ושמאל נשאר צר כדי שעמודה R (הערות) תיכנס לעמוד הראשון. 0.7" בשני הצדדים (1.67.1) הוציא את R
    sheet.tail = sheet.tail.replace(/<pageMargins([^>]*?)\/>/, (m, a) => '<pageMargins' + a.replace(/\sright="[^"]*"/, ' right="0.65"').replace(/\sleft="[^"]*"/, ' left="0.23622047244094491"') + '/>');
    // דף A4 קבוע (לא לפי ברירת המחדל של המדפסת) והדפסה ב-95%: אקסל מחשב את רוחב העמודות בהדפסה
    // בערך 8% יותר ממה שמצויר, ועם השוליים הימניים עמודה R ועמודת התמונה השישית יצאו לעמוד נפרד (1.68.2)
    sheet.tail = sheet.tail.replace(/<pageSetup([^>]*?)\/>/, (m, a) => '<pageSetup paperSize="9" scale="95"' + a.replace(/\s(paperSize|scale)="[^"]*"/g, '') + '/>');
    if (!embed) sheet.head = sheet.head.replace(/<col min="58" max="69"([^>]*?)\/>/, (m, a) => / hidden="1"/.test(a) ? m : `<col min="58" max="69"${a} hidden="1"/>`);

    zip.file('xl/worksheets/sheet1.xml', sheet.toXml());
    zip.file('xl/worksheets/sheet4.xml', params.toXml());
    // עצים שסומנו על מדידת המודד: גיליון "מדידה" עם המיקומים, בשביל הפקודה שמעדכנת את ה-DWG ב-BricsCAD
    if (root.Plan && survey.trees.some(t => t.px != null)) await root.Plan.addSheet(zip, survey);
    // חישוב מלא בפתיחה
    let wb = await zip.file('xl/workbook.xml').async('string');
    // אזור הדפסה: הטבלאות (A:BE) ודפי התמונות בשורות 1-44 בלבד. בלי זה אקסל מדפיס דפים ריקים מתחת לתמונות
    // (שורות הטבלאות המסכמות בעמודות BF והלאה) (1.72.0)
    const area = `'${SHEET}'!$A$1:$BE$${spLast + 3}` + (embed ? `,'${SHEET}'!$BF$1:$${colName(PHOTO_COL0 + 6 * blocks - 1)}$44` : '');
    wb = wb.replace(/<definedName name="_xlnm\.Print_Area" localSheetId="0"[^>]*>[^<]*<\/definedName>/, '')
      .replace('<definedNames>', `<definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">${area}</definedName>`);
    wb = wb.replace(/<calcPr([^>]*?)\s*\/>/, (m, a) => `<calcPr${a.replace(/\sfullCalcOnLoad="\d"/, '')} fullCalcOnLoad="1"/>`);
    zip.file('xl/workbook.xml', wb);
    // calcChain של התבנית מצביע גם על תאים שהאפליקציה מחקה מהם נוסחה (שרשרת התמונות), ואז אקסל "מתקן" את הקובץ.
    // מוחקים אותו, ואקסל בונה אותו מחדש בפתיחה (יש fullCalcOnLoad)
    zip.remove('xl/calcChain.xml');
    let rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    rels = rels.replace(/<Relationship\b[^>]*Target="[^"]*calcChain\.xml"[^>]*\/>/g, '');
    zip.file('xl/_rels/workbook.xml.rels', rels);
    let ct = await zip.file('[Content_Types].xml').async('string');
    ct = ct.replace('application/vnd.ms-excel.template.macroEnabled.main+xml', 'application/vnd.ms-excel.sheet.macroEnabled.main+xml');
    ct = ct.replace(/<Override\b[^>]*PartName="\/xl\/calcChain\.xml"[^>]*\/>/g, '');
    zip.file('[Content_Types].xml', ct);
    for (const [p, f] of Object.entries(zip.files)) if (f.dir) delete zip.files[p];
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/vnd.ms-excel.sheet.macroEnabled.12' });
  }

  // ---------- אקסל לטעינה במערכת יעלה (1.86.0) ----------
  // כמו "טעינת עצים למערכת יעלה" בתוכנה במחשב (tree_loader.py): הערכים של גיליון "טעינת עצים" (נוסחאות מול גיליון "סקר")
  // נכתבים לתבנית יעלה (template/yaala.xlsx), גיליון "טבלת סקר עצים - גרסה 12.25", החל משורה 3 (שורה 2 היא שורת ההנחיה).
  // העמודות: A→A B→B C→C D→E G→G H→H I→I J→J L→L M→M N→N P→P R→R S→S. עץ בלי מין לא נכנס (בתוכנה במחשב הוא עוצר את ההעתקה)
  const YAALA_SHEET = 'טבלת סקר עצים - גרסה 12.25';
  const YAALA_FIRST = 3, YAALA_LAST = 1500;
  function yaalaRow(t, st) {
    const c = compute(t, st);
    const qty = z(t.qty);
    const B = numOrText(t.num);
    // B2>0 באקסל: מספר חיובי, או טקסט (טקסט תמיד "גדול" ממספר)
    const bpos = typeof B === 'number' ? B > 0 : B != null;
    const one = v => (z(v) === 0 ? 1 : Number(v));
    return {
      A: qty < 2 ? 'עץ' : 'פוליגון',
      B,
      C: qty < 2 ? 1 : qty,
      E: c.name.trim() ? c.name : null,
      G: bpos ? one(t.height) : 0,
      H: bpos ? one(t.f1) : 0,
      I: z(t.f2), J: z(t.f3),
      L: one(t.canopy), M: z(t.health), N: one(t.loc),
      P: !bpos ? 0 : c.O == null ? null : c.O <= 1 ? 1 : c.O,
      R: (t.notes || '').trim() || null,
      S: c.status || null,
    };
  }
  function yaalaTrees(survey) {
    return Core.sortTrees(survey.trees).filter(Core.hasContent);
  }
  async function buildYaala(templateBytes, survey) {
    const zip = await JSZip.loadAsync(templateBytes);
    const st = settingsOf(survey);
    // הגיליון לפי השם (לא בהנחה שהוא sheet1)
    const wbXml = await zip.file('xl/workbook.xml').async('string');
    const rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    const sm = new RegExp('<sheet [^>]*name="' + esc(YAALA_SHEET).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"[^>]*r:id="([^"]+)"').exec(wbXml);
    if (!sm) throw new Error('בתבנית יעלה אין את הגיליון "' + YAALA_SHEET + '"');
    const target = new RegExp('<Relationship [^>]*Id="' + sm[1] + '"[^>]*Target="([^"]+)"').exec(rels) || new RegExp('<Relationship [^>]*Target="([^"]+)"[^>]*Id="' + sm[1] + '"').exec(rels);
    const path = 'xl/' + target[1].replace(/^\/?xl\//, '');
    const sheet = new RowSheet(await zip.file(path).async('string'));
    const all = yaalaTrees(survey);
    const trees = all.filter(t => (t.species || '').trim());
    const max = YAALA_LAST - YAALA_FIRST + 1;
    if (trees.length > max) throw new Error(`יש ${trees.length} עצים, ובתבנית יעלה יש מקום ל-${max} בלבד`);
    trees.forEach((t, i) => {
      const r = YAALA_FIRST + i, v = yaalaRow(t, st);
      for (const col of Object.keys(v)) sheet.set(col + r, v[col]);
    });
    zip.file(path, sheet.toXml());
    // חישוב מלא בפתיחה: מין לועזי, ערכיות ושווי בתבנית מחושבים מהערכים שנכתבו
    zip.file('xl/workbook.xml', wbXml.replace(/<calcPr([^>]*?)\s*\/>/, (m, a) => `<calcPr${a.replace(/\sfullCalcOnLoad="\d"/, '')} fullCalcOnLoad="1"/>`));
    const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    return { bytes, count: trees.length, skipped: all.length - trees.length };
  }

  // ---------- סנכרון הייעוד עם האקסל שבגוגל דרייב (1.81.0) ----------
  // האקסל אחרי שנשמר באקסל: הגיליון "סקר" לפי השם (לא בהכרח sheet1), מספרים כמספר או כמחרוזת משותפת
  async function surveySheet(zip) {
    const wb = await zip.file('xl/workbook.xml').async('string');
    const rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    const unesc = v => v.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const sh = [...wb.matchAll(/<sheet\b[^>]*>/g)].map(m => m[0]).find(x => unesc((/name="([^"]*)"/.exec(x) || [])[1] || '') === SHEET);
    if (!sh) return null;
    const rid = (/r:id="([^"]*)"/.exec(sh) || [])[1];
    const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m => m[0]).find(x => x.includes(`Id="${rid}"`));
    if (!rel) return null;
    let target = (/Target="([^"]*)"/.exec(rel) || [])[1] || '';
    target = target.startsWith('/') ? target.slice(1) : 'xl/' + target;
    let strs = [];
    const ss = zip.file('xl/sharedStrings.xml');
    if (ss) strs = [...(await ss.async('string')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => unesc([...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(x => x[1]).join('')));
    return { path: target, strs, unesc };
  }
  function cellVal(c, strs, unesc) {
    if (!c) return '';
    const t = (/^<c\b[^>]*\st="([^"]*)"/.exec(c) || [])[1];
    if (t === 'inlineStr') return unesc([...c.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(x => x[1]).join(''));
    const v = (/<v>([^<]*)<\/v>/.exec(c) || [])[1];
    if (v == null) return '';
    if (t === 's') return strs[+v] || '';
    if (t === 'e') return '';
    return unesc(v);
  }
  // שורות העצים: מספר (B) -> שורה, מתחת לכותרת (שורה 11 והלאה)
  function treeRowsOf(xml, strs, unesc) {
    const out = new Map();
    for (const m of xml.matchAll(/<row\b[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
      const r = +m[1];
      if (r < 11) continue;
      const cB = (new RegExp(`<c r="B${r}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`).exec(m[2]) || [])[0];
      const n = Core.normNum(String(cellVal(cB, strs, unesc)).trim());
      if (!n || n === '0' || out.has(n)) continue;
      const cBC = (new RegExp(`<c r="BC${r}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`).exec(m[2]) || [])[0];
      out.set(n, { r, v: validStatus(cellVal(cBC, strs, unesc)) });
    }
    return out;
  }
  // מספר עץ -> הייעוד בעמודה BC
  async function readStatuses(bytes) {
    const zip = await JSZip.loadAsync(bytes);
    const sh = await surveySheet(zip);
    if (!sh || !zip.file(sh.path)) return null;
    const xml = await zip.file(sh.path).async('string');
    const rows = treeRowsOf(xml, sh.strs, sh.unesc);
    const m = new Map([...rows].map(([n, x]) => [n, x.v]));
    // תאריך הסקר (Q1), לזיהוי הקובץ כשהוא הועבר בדרייב
    const q1 = (/<c r="Q1"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/.exec(xml) || [])[0];
    const d = parseFloat(cellVal(q1, sh.strs, sh.unesc));
    m.date = isNaN(d) ? null : d;
    return m;
  }
  // כותב ייעוד (מספר עץ -> ערך) לעמודה BC בלבד, בלי לגעת בשאר הקובץ. מחזיר null אם אין מה לשנות
  async function patchStatuses(bytes, want) {
    const zip = await JSZip.loadAsync(bytes);
    const sh = await surveySheet(zip);
    if (!sh || !zip.file(sh.path)) return null;
    let xml = await zip.file(sh.path).async('string');
    const rows = treeRowsOf(xml, sh.strs, sh.unesc);
    const fix = new Map();
    for (const [n, v] of want) { const x = rows.get(n); if (x && x.v !== v) fix.set(x.r, v); }
    if (!fix.size) return null;
    xml = xml.replace(/<row\b[^>]*\br="(\d+)"[^>]*>[\s\S]*?<\/row>/g, (row, r) => {
      if (!fix.has(+r)) return row;
      const ref = 'BC' + r, v = fix.get(+r);
      const old = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`).exec(row);
      const s = old ? (/\ss="(\d+)"/.exec(old[1]) || [])[1] : null;
      const cell = `<c r="${ref}"${s ? ` s="${s}"` : ''}` + (v ? ` t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>` : '/>');
      if (old) return row.replace(old[0], cell);
      const after = [...row.matchAll(/<c r="([A-Z]+)\d+"/g)].find(c => colNum(c[1]) > colNum('BC'));
      return after ? row.slice(0, after.index) + cell + row.slice(after.index) : row.replace('</row>', cell + '</row>');
    });
    zip.file(sh.path, xml);
    let wb = await zip.file('xl/workbook.xml').async('string');
    wb = /<calcPr\b/.test(wb) ? wb.replace(/<calcPr([^>]*?)\s*\/>/, (m, a) => `<calcPr${a.replace(/\sfullCalcOnLoad="\d"/, '')} fullCalcOnLoad="1"/>`) : wb;
    zip.file('xl/workbook.xml', wb);
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/vnd.ms-excel.sheet.macroEnabled.12' });
  }

  root.Construction = {
    TYPES, typeOf, isTaba, rtlSlash, plainSlash, titleOf, idLine, siteText, TRANSPLANT, transplantOf, STATUSES, statusOf, autoStatus, AUTO_STATUS, manualStatus, validStatus, STATUS_TITLE, CUT_TITLE, cutReasonOf, readStatuses, patchStatuses, dateSerial, markOf, isConstruction, SETTINGS, settingsOf, MEASURES, SCORES, FIELDS, SPECIES, canonSpecies,
    compute, category, warnings, buildWorkbook, buildYaala, yaalaRow, PHOTO_ASPECT, TREE_ROWS: TREE_ROWS.slice(0, MAX_TREES), MAX_TREES, pagesFor, photoSlots, SLOT_CELLS, pictureName, coveredNums, photoName, manualName,
  };
})(this);
