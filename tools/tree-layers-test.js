// בדיקה: זיהוי עצי המודד ובחירת שכבות עצים (1.290), על שרטוט קטן שנבנה כאן. הרצה: node tools/tree-layers-test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = { console, URL }; ctx.window = ctx.self = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'dwgplan.js'), 'utf8'), ctx);
const Plan = ctx.Plan;
let fail = 0, hn = 0;
const eq = (a, b, msg) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? '✓ ' : '✗ ') + msg + (ok ? '' : ` (יצא ${JSON.stringify(a)}, צריך ${JSON.stringify(b)})`)); if (!ok) fail++; };

const X = 201500, Y = 744100, pt = (x, y) => ({ x: X + x, y: Y + y });
const ins = (name, layer, x, y, att) => ({ type: 'INSERT', handle: 'h' + (++hn), name, layer, colorIndex: 256, insertionPoint: pt(x, y),
  attribs: Object.entries(att || {}).map(([tag, t]) => ({ tag, layer: '0', flags: 1, text: { text: t } })) });
const poly = (layer, pts, flag) => ({ type: 'LWPOLYLINE', handle: 'h' + (++hn), layer, colorIndex: 256, flag: flag ? 1 : 0, vertices: pts.map(p => pt(...p)) });
const sq = (layer, x, y, r) => poly(layer, [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]], true);
const sym = (name, layer) => ({ name, basePoint: { x: 0, y: 0 }, entities: [{ type: 'CIRCLE', layer: layer || '0', colorIndex: 256, center: { x: 0, y: 0 }, radius: 0.5 }] });
const layers = ['0', 'PNT', 'PNT_OLD', 'GREEN', 'TRUNK', 'GAN', 'KAV'].map(name => ({ name, colorIndex: 7 }));
const entities = [
  // כמו אשר 14: אותו בלוק של עץ בכמה שכבות, בתוך שכבות של נקודות גובה. "ץע" / "שורב" = הפוך, כמו בקובץ
  ins('TRP0670', 'PNT', 0, 0, { NAME: '29' }), ins('TRP0670', 'PNT_OLD', 5, 0, { NAME: '30' }),
  ins('X1', 'PNT_OLD', 10, 0, { MARK: 'ברוש', NAME: '3' }), ins('X2', 'PNT', 15, 0, { MARK: 'ץע', NAME: '4' }),
  ins('X3', 'PNT', 20, 0, { MARK: 'גדר עץ', NAME: '5' }), ins('M2801_E', 'KAV', 25, 0, { NAME: '6' }),
  ...[0, 5, 10, 15, 20].map((x, i) => ins('PT', 'PNT', x, 10, { NAME: String(100 + i) })),
  // צמרות מפורקות לקווים: שתיים נושקות, וקו ארוך שהוא לא עץ
  sq('GREEN', 0, 20, 2), sq('GREEN', 4, 20, 2), sq('GREEN', 20, 20, 2), poly('GREEN', [[0, 30], [60, 30]]),
  // הגזע של אותם עצים בשכבה אחרת
  { type: 'CIRCLE', handle: 'c1', layer: 'TRUNK', colorIndex: 256, center: pt(0.1, 20), radius: 0.2 }, { type: 'CIRCLE', handle: 'c2', layer: 'TRUNK', colorIndex: 256, center: pt(30, 20), radius: 0.2 },
];
const g = Plan.extract({ entities, header: {}, tables: { BLOCK_RECORD: { entries: ['TRP0670', 'X1', 'X2', 'X3', 'PT', 'M2801_E'].map(n => sym(n)) }, LAYER: { entries: layers }, LTYPE: { entries: [] }, STYLE: { entries: [] } } });
const nums = p => Plan.surveyorTrees(g, g.treeBlock, p).map(t => t.name).sort();
eq(nums(), ['29', '3', '30', '4', '6'], 'אוטומטי: בלוק של עץ או כיתוב של עץ, בכל שכבה; "גדר עץ" ונקודות גובה לא');
const n = p => nums(p).length;
eq(n(['GREEN']), 8, 'שכבה של קווים: כל צמרת היא עץ, גם כשהן נושקות, בלי הקו הארוך');
eq(n(['GREEN', 'TRUNK']), 9, 'שתי שכבות יחד: גזע בתוך צמרת הוא אותו עץ');
eq(n(['PNT\tX3']), 6, 'סמל אחד מתוך שכבה, בלי שאר השכבה');
eq(n(['PNT']), 11, 'שכבה שלמה');
eq(n(['אין כזו']), 5, 'שכבה שלא קיימת במדידה: לא משנה כלום');
const ch = Plan.treeLayerChoices(g, g.treeBlock), pnt = ch.find(L => L.name === 'PNT');
eq(pnt.subs.map(b => [b.name, b.n, b.auto]), [['PT', 5, false], ['TRP0670', 1, true], ['X2', 1, true], ['X3', 1, false]], 'חלון הבחירה: סוגי הסמלים בשכבה');
eq(ch.find(L => L.name === 'KAV').auto, true, 'שכבה שכולה עצים מסומנת כזוהתה');
const ids = L => Plan.surveyorTrees(g, g.treeBlock, L).map(t => t.h).sort(), before = ids(['GREEN']);
const c = [1, 0, 0, 1, 1000, 2000]; g.geo = c; Plan.geoTransform(g, c);
eq(ids(['GREEN']), before, 'המזהים נשארים אחרי מיקום המדידה לפי נ"צ (סימונים לא מתנתקים)');
// עברית שהוקלדה במקלדת אנגלית (קובץ הגשה, אשר 14): גופן מוכר, גופן לא מוכר לפי הטקסטים, ואנגלית אמיתית
const text = (styleName, t) => ({ type: 'TEXT', handle: 'h' + (++hn), layer: '0', colorIndex: 256, startPoint: pt(0, 0), textHeight: 1, text: t, styleName });
const heb = [',fbh, vdav habv- napj, tcbr- kt rkuubyh', ',fbh, vdav jsav- nnsho+nrpx, ceunv t', 'jsr ahbv', 'p,j hmhtv knrpx,'], eng = ['north door window level', 'kitchen building plan', 'main entrance floor section'];
const read = font => Plan.extract({ entities: [sq('0', 0, 0, 5), ...(font === 'ENG.shx' ? eng : heb).map(t => text('S', t))], header: {}, tables: { BLOCK_RECORD: { entries: [] }, LAYER: { entries: layers }, LTYPE: { entries: [] }, STYLE: { entries: [{ name: 'S', font }] } } }).texts.map(t => t[4]);
const want = 'תכנית הגשה ישנה- משפחת אבנר- לא רלוונטי';
eq([...read('TECHNO_M.SHX')[0]].reverse().join(''), want, 'גופן TECHNO_M: עברית');
eq([...read('newfont.shx')[0]].reverse().join(''), want, 'גופן לא מוכר: מזוהה לפי הטקסטים');
eq(read('ENG.shx')[0], eng[0], 'אנגלית נשארת אנגלית');
process.exit(fail ? 1 : 0);
