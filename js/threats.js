// (1.275, ori) טופס "נוהל פקיד היערות להערכת עצים מסוכנים" (שיטת THREATS) לעץ מסקר בטיחות.
// כאן: נוסח הטופס (כמו בטופס הרשמי של אגף יער ואילנות), חישוב הסיכון, ובניית ה-PDF (HTML → PdfVec, וקטורי).
// מה שסומן בטופס מוקף במסגרת אדומה, כמו ש-ori מסמן ביד. עמוד "תנאים למתן היתר כריתה" רק בירושלים (region 'jlm').
// המסך שממלא את הטופס: js/app-threats.js. הנתונים: s.threats[] (f.tree = מזהה העץ).
// (1.289, ori) כמה עצים בטופס אחד = הערכה אחת לכולם (אותם סימונים, בלי עמודים נוספים). לכל עץ רק הפרטים שלו (PART: מספר, מין, ערך):
// העץ הראשון יושב על f עצמו (כמו תמיד), והנוספים ב-f.more[] = { id = tree, tree, שדות PART }
(function (root) {
  'use strict';
  const PW = 842, PH = 595;          // עמודי הטופס: A4 לרוחב (נקודות)
  const QW = 595.2, QH = 841.68;     // עמוד ירושלים ונספח התמונות: A4 לאורך
  const MX = 42, TOP = 86, BOT = 34; // שוליים בעמוד לרוחב; TOP = מתחת לסמלים
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const br = v => esc(v).replace(/\n/g, '<br>');
  const fmtDate = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso || ''); };
  const fmtNum = v => (Math.round(v * 100) / 100).toLocaleString('en-US');

  // ---------- נוסח הטופס ----------
  // שלב ב': [מס"ד כמו בטופס (22 מופיע בו פעמיים), מיון כללי, נושא הבדיקה, תיאור המפגע]. המפתח לסימון = המיקום ברשימה (0-35)
  const FAILS = [
    ['1', 'תכונות מין העץ', 'גיל העץ', 'קיימת השפעה לגיל העץ על נטייתו לשבר. עצים מסוימים נוטים להישבר רק בגילאים מבוגרים, כמו: מיש דרומי, אורן הצנובר וכו\'.'],
    ['2', 'תכונות מין העץ', 'רגישות מין העץ (ניתן להיעזר בדרגת השבירות של המין, ראו הלר 2019)', 'העצים מתפלגים לפי רגישותם לנטייה לשבר, ריקבון או כשל אחר, זאת בהתבסס על ניסיון ארוך שנים במעקב אחרי המינים השונים.\nלדוגמה: אורן ירושלים ואיקליפטוס המקור נמצאים בדרגה הגבוהה ביותר להיתכנות לכשל. לעומתם אלה אטלנטית, אלון התבור, אלון מצוי, מיני ארז ואראוקריה רמה הנמצאים בדרגה הנמוכה ביותר להיתכנות לכשל.\nקיימים עצים רבים בעלי נטייה להתהפכות על בית שורשיהם, כמו: מיני אורן, ברוש מצוי וכו\'.\nחלק מהעצים נוטים לשבר כתוצאה מרגישות לפצעי גיזום, כמו: אדר מילני, אלמוגן רחב-עלים, מיני אשל וכו\'.\nקיימים עצים בעלי רגישות לשבר עקב פעילות מחלות ומזיקים, כמו: מילה ירוקת-עד, שזיף פיסרדי, מיני תות, פקאן, פיקוס השדרות, מיני קזוארינה וכו\'.'],
    ['3', 'סביבה', 'חשיפה לרוחות', 'סיכון לנזק בעץ החשוף לרוחות/סופות. לדוגמה: עקב כריתת עצים שהיו בסביבת העצים הנבדקים היוו מחסום רוח, או היווצרות מערבולות אוויר עקב מבנה גבוה בסמוך.'],
    ['4', 'סביבה', 'אירועי רוחות לא קבועים', 'קיימים עצים הרגישים לאירועי רוח לא קבועים.'],
    ['5', 'סביבה', 'אזורים מושלגים', 'קיימים עצים רבים רגישים לאירועי שלג ונוטים לשבר.'],
    ['6', 'סביבה', 'עודף/חוסר השקיה', 'עצים הרגישים לעודף השקיה ונוטים לשבר באזורים מושקים או סמוכים למקורות מים, או עצים הרגישים לחוסר בהשקיה, שנת בצורת וכו\'.'],
    ['7', 'שורשים', 'מבנה שורשים לא יציב/לא תקין', 'עץ בסיכון של התמוטטות. לעיתים בא לידי ביטוי בהתרוממות קרקע.\nלדוגמה: קרקע חולית, סלע פריך, עירוץ של מים, שיפוע קרקע תלול.'],
    ['8', 'שורשים', 'נזק לשורשים: חיתוך שורשים, עבודות תשתית/פיתוח/בניה בקרבת שורשים', 'סכנה להתמוטטות העץ ולחדירת פתוגנים. בנוסף, יש לשקול בריאות ירודה.'],
    ['9', 'שורשים', 'ריקבון במערכת השורש. נוכחות מחלות (פטריה) או מזיקים', 'העץ בסיכון לקריסה וזאת ללא התרעה מוקדמת.\nגילוי פטריות הגורמות לרקבונות שורש לא תמיד ניתנות לזיהוי בבדיקה חזותית בלבד.'],
    ['10', 'שורשים', 'מרחב מחיה של בית השורשים', 'מרחב מחיה לא תקין (כגון מרחב שורשים קטן, קרבה למסעה, הידוק קרקע) עלול לגרום לכשל בהתפתחות העץ.'],
    ['11', 'צוואר השורש', 'סימני ריקבון', 'סימני ריקבון מעלים את החשש לקריסת העץ.'],
    ['12', 'Taper (התחדדות הגזע)', 'Taper (התחדדות) לא תקין', 'Taper (התחדדות) לא תקין, מעלה את החשש לכשל בעץ, לקריסתו או לשבר, עקב יחס גובה/קוטר לא תקין.'],
    ['13', 'גזע', 'לחץ על קליפת העץ', 'שקיעת קליפה המצביעה על קריסה קרובה אפשרית או פגיעה מכנית כדוגמת חיגור או פציעה כתוצאה מפגיעה בזמן עבודות הנעשות בסמוך לעץ או מהישענות על גדר/קיר, היכולים להצביע על אפשרות לשבר עתידי.'],
    ['14', 'גזע', 'היצרות בולטת בגזע העץ', 'אזור כשל פיזי לאו דווקא עקב ריקבון.'],
    ['15', 'גזע ונוף', 'גזע חלול, מנוון, סדוק כולל סדקי גזירה, סדקי פיתול, סדקי פיצול (הנוצרים בזוויות חיבור), סדקי עקמומיות (הנוצרים בזמן מתיחה בענף קשתי) וכו\'', 'כשלים אלה עלולים לגרום לקריסת העץ ונופו. יש המציעים לבדוק את היחס שבין הרקמה הפעילה והבריאה לבין רדיוס גזע העץ.'],
    ['16', 'גזע ונוף', 'נטיית הגזע', ''],
    ['17', 'גזע ונוף', 'נוכחות כיבים או ריקבון פטרייתי במקטע רציף בגזע, בגזע משני, בענף שלד או נוכחות גופי פרי של פטריות', 'כשל זה, בהתאם לסוג הפטרייה (או גורם אחר), עלול להחליש את העץ ולגרום לשבר וקריסה בחלקי נוף העץ השונים. במיוחד כאשר הוא ממוקם בנקודות קריטיות (לדוגמה: בפיצול בין גזעים, בתחתית גזע/ענף כבד).'],
    ['18', 'גזע ונוף', 'נוכחות מזיקים', ''],
    ['19', 'גזע ונוף', 'הפרשות שונות', 'הפרשות עלולות להצביע על הפרעה פנימית במערכות ההובלה, עקב נוכחות פטריות או מזיקים אחרים. הפרשות אלה יכולות להתבטא בצמג (Latex) שרף (Resin), זיבה, או רטיבות.'],
    ['20', 'גזע ונוף', 'יחס T/R לקוי', 'היחס בין הרקמה הלא יציבה לרדיוס הגזע גבוה מ-30% בדרך כלל עקב ריקבון פטרייתי.'],
    ['21', 'גזע ונוף', 'רקמת תגובה', 'במקרים בהם רקמת התגובה לא צלחה (חוסר יכולת לשקם פגמים ואזורים פגועים), קיים סיכוי סביר לכשל.'],
    ['22', 'גזע ונוף', 'קליפה כלואה', 'קליפה כלואה בזוויות חיבור צרות עלולה לגרום לכשל, שבר בנקודת החיבור בין הענפים.'],
    ['22', 'גזע ונוף', 'נמק בקליפה, קליפה מנוונת (פגיעה בקמביום)', 'תמותת קמביום הגורמת לתפקוד לקוי של צינורות העצה. האזור המושפע מת, נרקב ונופל.\nפגיעה ברקמות השיפה עלולה להשפיע על תפקוד העץ ופגיעה באזורים נרחבים עד תמותה, ריקבונות וכשלים, שבר וקריסה.'],
    ['23', 'גזע ונוף', 'חלקי עץ מתים', 'נפילת ענפים.'],
    ['24', 'גזע ונוף', 'צמחיה מטפסת', 'פגיעה בגזעים ובענפים, הגדלת העומס על העץ.'],
    ['25', 'גזע ונוף', 'יחס גובה/קוטר (תמירות) לא תקין', 'כשלים הנובעים בעקבות דקיקות הגזע יחסית לגובה העץ.\nH/D = 30 - אופטימלי. H/D≥50 - מסוכן.'],
    ['26', 'גזע ונוף', 'זוויות חיבור צרות', ''],
    ['27', 'גזע ונוף', 'גיזום שגוי, כמו גרדום, גיזום פולארד לקוי, \'הרמת נוף\' מוגזמת', 'בגרדום או גיזום פולרד לקוי יתכן צימוח מחודש של ענפים על בסיס רקמה חלשה ו/או חולשת חיבור של הענף החדש, דבר שעלול לגרום לשבר וקריסת ענף.\nבהרמת נוף מוגזמת תיתכן יצירת מומנט של מנוף בצמרת העץ.'],
    ['28', 'נוף', 'משקל יתר של ענפים, גידול לא מאוזן של הנוף "זנב אריה", ענפים קשתיים רוכנים', 'היתכנות כשל של ענפים בגלל משקל יתר בקצה הענף.'],
    ['29', 'נוף', 'ענפים שבורים, נזק מסופה או גורם אחר', 'ענפים שבורים (אולי תלויים) שעלולים לקרוס, נוף העץ מוחלש וכד\'.'],
    ['30', 'נוף', 'ניוון קצות ענפים בצמרת העץ', 'כתוצאה מסיבות ביוטיות/א-ביוטיות או כתוצאה מפגיעה במערכת השורש או ההובלה, מהווה מדד למצב עקה ולכשל אפשרי.'],
    ['31', 'נוף', 'בריאות העלווה', 'בריאות העלווה נמוכה (גוון, צפיפות/כמות, חיוניות, סימני עקה לעודף/מחסור, צימוח נמרץ) ו/או תמותת ענפים כתוצאה מסיבות ביוטיות/א-ביוטיות או כתוצאה מפגיעה במערכת השורש, מהווה אינדיקציה לכשל אפשרי.'],
    ['32', 'נוף', 'פצעי גיזום', 'פצעי גיזום שלא הגלידו ו/או פצעי גיזום בקטרים גדולים, עלולים לגרום לכשל עתידי עקב חדירת מזיקים ומחלות לרקמות חיות וחדירת מזיקים ספרופיטים לרקמות מתות.'],
    ['33', 'נוף', 'שלד לא מאוזן', 'נגרם בעיקר עקב גיזום לקוי בשלב הצעיר של העץ או גידול עצים בתנאי צפיפות או הצללה הדדית. עלול לגרום לכשלים עתידיים בעיקר עקב משקל יתר או זוויות חיבור חדות/רחבות מידי.'],
    ['34', 'נוף', 'ענפים מצטלבים', ''],
    ['35', 'אחר', 'סיבות אחרות לכשל', ''], // התיאור: מה שכותבים בטופס (f.otherText)
  ];
  const OTHER = FAILS.length - 1;
  // שלב ג' 1: סבירות לכשל
  const PFAIL = [
    [50, 'בטוח, מידי', 'שורשים עקורים, אובדן שורשים קיצוני, קריסת העץ, (לדוגמה: כשל ראשוני כבר התרחש)'],
    [8, 'ודאי (probable) (בקרוב)', 'שינוי בחשיפה, ריקבון ראשוני הנובע מפטרייה, קליפה כלואה ברמה חמורה/אובדן שורשים, חלקי עץ מתים ושבירים'],
    [2, 'סביר (likely) (ניתן לחיזוי)', 'גיזום פולארד לקוי, משקל יתר, ענפים לא מאוזנים/רוכנים, יחס גובה/קוטר לקוי, ניוון קצות ענפים בצמרת העץ'],
    [0.8, 'יקרה עם הזמן', 'התפתחות מוקדמת של קליפה כלואה, עצה מתה נוקשה'],
    [0, 'לא נראה לעין', 'ללא סממנים משמעותיים נראים לעין'],
  ];
  // שלב ג' 2: אפיון הסביבה [ניקוד, ערכיות, סביבה סטטית, סביבה מאוכלסת]
  const ENV = [
    [40, 'גבוהה מאוד', 'בניין בשימוש 24/7', 'תנועה רכבים רציפה/קבועה\nגן משחקים פעיל'],
    [25, 'גבוהה', 'בניין בשימוש של כ-12 שעות, קווי מתח חשמלי גבוה', 'תנועת רכבים רציפה\nתנועת הולכי רגל רציפה וקבועה'],
    [20, 'בינונית', 'בניין/מבנה בשימוש מזדמן, קווי מתח חשמלי נמוך', 'תנועת רכבים בשעות שיא\nשימוש מזדמן של הולכי רגל'],
    [15, 'נמוכה', 'חניון, בית נופש', 'תנועת רכבים מזדמנת\nשימוש אנושי לא סדיר או קבוע'],
    [7, 'נמוכה מאוד', 'ריצוף, מתקני גן, אזור תנועה מוגבל', 'בשימוש לעיתים רחוקות ע"י הולכי רגל ורכבים'],
    [0, 'ללא', 'שטחים פתוחים, מדשאות', 'בשימוש לעיתים נדירות, למשל שביל או שטח מרוחק'],
  ];
  // שלב ג' 3: פוטנציאל הפגיעה [ניקוד, רמת הפגיעה, מידת הנזק, גודל האיבר, משקל, קוטר]
  const HIT = [
    [10, 'חמורה', 'נזקים חמורים למבנה, רכבים מעוכים - סבירות גבוהה לנוסעים הרוגים', 'גדול מאד', '> 500 ק"ג', '> 750 מ"מ'],
    [6, 'מתונה', 'נזקים מתונים למבנים, נזקים חמורים לרכבים - אפשרות לפגיעות קטלניות/משתקות להולכי רגל', 'גדול', '50-500 ק"ג', '350-750 מ"מ'],
    [4, 'קלה', 'נזקים קלים, אפשרות לפגיעות משתקות או כאלה שדורשות אשפוז להולכי רגל', 'בינוני', '10-50 ק"ג', '100-350 מ"מ'],
    [1, 'שטחית', 'הרס לפרטים עדינים, פגיעה שטחית/ניתנת לשיקום להולכי רגל', 'קטן', '< 10 ק"ג', '< 100 מ"מ'],
  ];
  // שלב ד': [מינימום, טווח ניקוד, רמת הסיכון, פעולה מומלצת ולוח זמנים, זמן תגובה והתערבות, מעקב]
  const RISK = [
    [4000, '+4000', '7 - חמורה', 'כריתה ומניעת כניסה לשטח, קריאה דחופה לטיפול', 'מיידי', 'מעקב יומי עד להסרת הסכנה'],
    [2000.01, '2001-3999', '6 - רצינית', 'מומלץ לסגור את השטח, יש לסיים טיפול תוך 7 ימים', 'עד 7 ימים', 'בקרה כל 6 חודשים'],
    [1000, '1000-2000', '5 - משמעותית', 'יש לסיים את הטיפול מקסימום תוך 4 שבועות', 'עד 28 יום', 'בקרה כל 12 חודשים'],
    [330, '330-999', '4 - בינונית', 'יש לטפל תוך 13 שבועות, אולם יש לבצע בקרה חוזרת במהלך הזמן עד לביצוע העבודות. במקרה של תחזית לאירועי מזג אוויר קיצוניים - רוחות חזקות (שמהירותן מעל 51 קמ"ש) או במהלך רוח חזקה, יש לפעול באופן מידי', 'עד 13 שבועות', 'בקרה כל 12 חודשים'],
    [160, '160-329', '3 - נמוכה', 'יש לבצע טיפול במידה ויש כזה, תוך שנה או אחרי מזג סוער מאד (רוחות שמהירותן מעל 88 קמ"ש)', 'שנה', 'בקרה כל 24 חודשים'],
    [50, '50-159', '2 - נמוכה מאד', 'לבצע טיפול במידה ויש כזה תוך 3 שנים.\nלתכנן טיפול לפי הצורך', 'תוך 3 שנים', 'בקרה המשכית כל 3 שנים'],
    [-Infinity, '0-49', '1 - לא משמעותית', 'לתכנן טיפול לפי הצורך.\nאם מדובר במקום ציבורי, יש לבצע בקרה חוזרת כל 5 שנים.\nאם מדובר במקום בו יש נוכחות של ילדים, יש לבצע בדיקת חוזרת כל 3 שנים.', '3 עד 5 שנים', 'בין 3 ל-5 שנים'],
  ];
  // שלב ה'
  const TREAT = [
    ['ניהול הסביבה', 'לדוגמה: סילוק ספסלי ישיבה, מניעת התגודדות או תיחום האזור'],
    ['בדיקה נוספת', 'מיפוי הפגם/ריקבון על מנת לקבוע כמה משמעותי הפגם ובהתאם לתוצאות שתתקבלנה בבדיקה הנוספת לקבוע תוכנית פעולה למניעה'],
    ['התקנת תמיכה', 'התקנת תמיכה לא פולשנית כדי לתמוך בחלק הפגוע'],
    ['גיזום מקומי', 'הפחתת משקל מהענף הפגוע'],
    ['פעולות סניטציה', 'ביצוע פעולות סניטציה בענפים המתים/פגומים/פגיעים'],
    ['גיזום כללי', 'גיזום נוף העץ לפי הנחיות'],
    ['כריתת העץ', 'כריתת העץ למפלס הקרקע או עקירת העץ על שורשיו'],
  ];
  const AGES = ['צעיר', 'בוגר', 'בוגר מאד', 'ותיק'];
  const SIZES = ['קטן', 'בינוני', 'גדול', 'מאד גדול'];

  // ---------- עצי הטופס ----------
  // השדות ששייכים לעץ ולא לטופס כולו
  const PART = ['treeNum', 'species', 'val'];
  // [{ a, t }] לפי סדר ההוספה: a = האובייקט שמחזיק את השדות של העץ (f או רשומה ב-f.more), t = העץ. עץ שנמחק מהסקר לא נכנס
  const parts = (f, s) => [f, ...(f.more || [])].map(a => ({ a, t: s.trees.find(t => t.id === a.tree) })).filter(x => x.t);
  const numsText = ps => ps.map(x => String(x.a.treeNum || '').trim()).filter(Boolean).join(', ');
  // (1.289.1, ori) המין של עץ בטופס = מין מדויק מרשימת סקר לבנייה (חובה, המסך לא מפיק PDF בלעדיו): מה שנבחר (val.species),
  // אחרת התאמה ודאית של המין מהסקר ("ברוש" לבד לא ודאי). '' = עוד לא נבחר
  function speciesOf(a, t) {
    const C = root.Construction, own = C.canonSpecies((a.val && a.val.species) || '');
    return (C.SPECIES.has(own) && own) || matchSpecies(a.species) || matchSpecies(t && t.species) || '';
  }
  // "אורן קנרי (2), ברוש מצוי". raw = לפי מה שכתוב בסקר, בלי הרשימה
  function speciesText(ps, raw) {
    const m = new Map();
    for (const { a, t } of ps) { const k = String((!raw && speciesOf(a, t)) || a.species || '').replace(/\s+/g, ' ').trim(); if (k) m.set(k, (m.get(k) || 0) + 1); }
    return [...m].map(([k, n]) => n > 1 ? `${k} (${n})` : k).join(', ');
  }

  // ---------- חישוב ----------
  // אפיון הסביבה: f.env = הרמה שנבחרה (0 = גבוהה מאוד), f.envUp = ילדים ללא השגחה / קשישים / מוגבלויות → רמה אחת למעלה
  const envIdx = f => f.env == null ? null : Math.max(0, f.env - (f.envUp ? 1 : 0));
  function risk(f) {
    const a = f.pfail == null ? null : PFAIL[f.pfail][0], ei = envIdx(f), b = ei == null ? null : ENV[ei][0], c = f.hit == null ? null : HIT[f.hit][0];
    if (a == null || b == null || c == null) return { a, b, c, score: null, level: null };
    const score = Math.round(a * b * c * 100) / 100;
    const level = RISK.findIndex(r => score >= r[0]);
    return { a, b, c, score, level, text: `${fmtNum(a)}×${fmtNum(b)}×${fmtNum(c)}=${fmtNum(score)}` };
  }
  // ערך חליפי: כמו בסקר לבנייה (Construction.compute), עם הגדרות ברירת המחדל של התבנית
  // (1.275.1, ori) ערך המין מרשימת סקר לבנייה: שם המין מהסקר מותאם לשם ברשימה (מדויק, ואחרת לפי תחילת המילים:
  // "אולמוס אמריקאי" → "בוקיצה אמריקנית"). רק התאמה אחת ודאית, אחרת ריק (בוחרים ידנית במסך)
  const GENUS = { 'אולמוס': 'בוקיצה' };
  function matchSpecies(name) {
    const C = root.Construction, n = C.canonSpecies(name || '');
    if (!n || C.SPECIES.has(n)) return n;
    const words = x => String(x).replace(/[-\u05be]/g, ' ').trim().split(/\s+/).filter(Boolean);
    const w = words(n); if (!w.length) return '';
    w[0] = GENUS[w[0]] || w[0];
    const pre = (a, b) => a.slice(0, 3) === b.slice(0, 3);
    let best = [], top = 0;
    for (const k of C.SPECIES.keys()) {
      const kw = words(k);
      if (kw[0] !== w[0]) continue;
      const sc = 1 + w.slice(1).filter((x, i) => kw[i + 1] && pre(x, kw[i + 1])).length + (kw.length === w.length ? 0.5 : 0);
      if (sc > top) { top = sc; best = [k]; } else if (sc === top) best.push(k);
    }
    return best.length === 1 && (w.length === 1 || top > 1.5) ? best[0] : '';
  }
  // (1.288.1, ori) הערך החליפי בטופס כמו בשטח ציבורי: מגזע 10 ס"מ, ובלי הפטור של ייעוד מגורים (דקלים). הסקר לבנייה לא מושפע
  const PUBLIC = { repl10: true, resExempt: false };
  function value(f, t) {
    const v = f.val || {};
    const C = root.Construction;
    const tt = Object.assign({}, v, { species: speciesOf(f, t) || (t && t.species) || '' });
    const c = C.compute(tt, C.settingsOf({ cset: PUBLIC }));
    return Object.assign({ v: tt }, c);
  }
  const money = v => v == null ? '' : Math.round(v).toLocaleString('en-US');

  // ---------- פיצוי נופי (1.288, ori): כמה עצים לשתול ומאיזה גודל, לפי מחירון שפ"ע של עיריית ירושלים ----------
  // המחירון בכישור "ירושלים כללי" (כלל compPrices, "גודל: מחיר" בפסיקים), כדי שאפשר יהיה לעדכן אותו בהגדרות
  function parsePrices(txt) {
    const m = new Map();
    for (const x of String(txt || '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1').matchAll(/(\d+)\s*[:=]\s*(\d+)/g)) if (+x[1] && +x[2]) m.set(+x[1], +x[2]);
    return [...m].map(([size, price]) => ({ size, price })).sort((a, b) => a.price - b.price);
  }
  function compPrices() {
    const K = root.Skills; if (!K) return [];
    const mine = K.get('jlm-general'), seed = K.SEEDS.find(x => x.id === 'jlm-general');
    const own = parsePrices(mine && mine.rules && mine.rules.compPrices);
    return own.length ? own : parsePrices(seed.rules.compPrices);
  }
  // ערך חליפי של כל עצי הטופס יחד
  const total = ps => ps.reduce((n, x) => n + Math.round(value(x.a, x.t).P || 0), 0);
  // הסכום שמפצים עליו: מה שמודפס ב"ערך חליפי" (מה שנכתב ביד, אחרת מהחישוב)
  function compBase(f, ps) {
    const own = String(f.jRepl || '').trim();
    if (own) { const m = own.replace(/,/g, '').match(/\d+(\.\d+)?/); return m ? Math.round(+m[0]) : 0; }
    return total(ps);
  }
  // שילובים של עצים שסכומם קרוב ל-base, הטוב ראשון: [{ sum, n, items: [{ size, price, n }] }].
  // לכל סכום אפשרי: מספר העצים הקטן ביותר. כל עץ נוסף "עולה" TREE_COST ש"ח מרחק, כדי שלא יוצעו הרבה עצים קטנים בשביל כמה שקלים
  const TREE_COST = 25, COMP_NEAR = 200;
  function compOptions(base, prices, max = 4) {
    if (!(base > 0) || !prices.length) return [];
    const top = Math.round(base) + prices[prices.length - 1].price;
    const cnt = new Int32Array(top + 1).fill(-1), last = new Int16Array(top + 1);
    cnt[0] = 0;
    for (let s = 1; s <= top; s++) prices.forEach((p, i) => {
      if (s >= p.price && cnt[s - p.price] >= 0 && (cnt[s] < 0 || cnt[s - p.price] + 1 < cnt[s])) { cnt[s] = cnt[s - p.price] + 1; last[s] = i; }
    });
    const all = [];
    for (let s = 1; s <= top; s++) if (cnt[s] > 0) all.push({ sum: s, n: cnt[s], score: Math.abs(s - base) + TREE_COST * cnt[s] });
    all.sort((a, b) => a.score - b.score || a.n - b.n);
    return all.filter((o, i) => !i || Math.abs(o.sum - base) <= COMP_NEAR).slice(0, max).map(({ sum, n }) => {
      const by = new Map();
      for (let s = sum; s > 0; s -= prices[last[s]].price) by.set(last[s], (by.get(last[s]) || 0) + 1);
      return { sum, n, items: [...by].sort((a, b) => a[0] - b[0]).map(([i, k]) => ({ size: prices[i].size, price: prices[i].price, n: k })) };
    });
  }
  const compText = o => !o ? '' : o.items.map(x => (x.n === 1 ? 'עץ אחד' : x.n + ' עצים') + ' גודל ' + x.size).join(' + ') + (o.n > 1 ? ', סה"כ ' : ', ') + money(o.sum) + ' ₪';
  // הפיצוי של הטופס: מה שנכתב ביד (jComp), אחרת מה שנבחר בלחיצה (jCompPick, תקף כל עוד הערך לא השתנה), אחרת הקרוב ביותר
  function comp(f, ps) {
    const base = compBase(f, ps), options = compOptions(base, compPrices()), pk = f.jCompPick;
    const auto = (pk && pk.base === base && options.find(o => o.sum === pk.sum)) || options[0] || null;
    return { base, options, auto, text: String(f.jComp || '').trim() || compText(auto) };
  }

  function treeTitle(t) { return [t && t.species, t && t.num ? `מס' ${t.num}` : ''].filter(Boolean).join(' '); }

  // ---------- CSS ----------
  const CSS = `
#thrRoot .pg{position:relative;overflow:hidden;background:#fff;font-family:RepArial,Arial,sans-serif;color:#000;direction:rtl;box-sizing:border-box;font-size:11pt;line-height:1.3}
#thrRoot .L{width:${PW}pt;height:${PH}pt}
#thrRoot .P{width:${QW}pt;height:${QH}pt}
#thrRoot .abs{position:absolute}
#thrRoot .body{position:absolute;top:${TOP}pt;left:${MX}pt;right:${MX}pt}
#thrRoot .hd{position:absolute;top:12pt;left:0;right:0;height:66pt}
#thrRoot .hd img{position:absolute;top:0;height:62pt}
#thrRoot .hd .m{left:${PW / 2 + 70}pt}
#thrRoot .hd .f{left:${PW / 2 - 125}pt}
#thrRoot .hd .t{position:absolute;top:10pt;left:${PW / 2 - 70}pt;width:140pt;text-align:center;font-weight:700;font-size:9.5pt;line-height:1.25}
#thrRoot .hd .t small{font-size:7.5pt}
#thrRoot .pn{position:absolute;bottom:14pt;left:${MX}pt;font-size:8pt}
#thrRoot p{margin:0 0 6pt}
#thrRoot h1{font-size:14pt;text-align:center;margin:0 0 4pt;text-decoration:underline;font-weight:700}
#thrRoot h2{font-size:12pt;margin:6pt 0 6pt;text-decoration:underline;font-weight:700}
#thrRoot h3{font-size:11pt;margin:6pt 0 5pt;font-weight:700}
#thrRoot ol{margin:0 0 6pt;padding:0 18pt 0 0}
#thrRoot li{margin:0 0 4pt}
#thrRoot table{border-collapse:collapse;table-layout:fixed;width:100%;border:1pt solid #000;--pdf-bw:1pt}
#thrRoot td,#thrRoot th{border:0.4pt solid #000;--pdf-bw:0.4pt;padding:2pt 4pt;vertical-align:middle;text-align:right;font-size:10pt;line-height:1.25;position:relative;font-weight:400}
#thrRoot th{background:#BFBFBF;text-align:center;font-weight:700}
#thrRoot td.c{text-align:center}
#thrRoot td.lb{background:#fff}
#thrRoot td.v{font-size:10.5pt}
#thrRoot .mk{position:absolute;top:1.2pt;bottom:1.2pt;left:1.2pt;right:1.2pt;border:1.3pt solid #E00000;--pdf-bw:1.3pt}
#thrRoot .mk.rm{left:0;border-left:none}
#thrRoot .mk.mm{left:0;right:0;border-left:none;border-right:none}
#thrRoot .mk.lm{right:0;border-right:none}
#thrRoot .ring{border:1.3pt solid #E00000;--pdf-bw:1.3pt;padding:0 3pt}
#thrRoot .opts div{line-height:1.6;white-space:nowrap}
#thrRoot .formula{display:inline-block;border:1pt solid #000;--pdf-bw:1pt;padding:3pt 10pt;font-weight:700;margin:2pt 0 6pt}
#thrRoot .res{color:#C00000;font-weight:700;font-size:12pt;margin:0 0 6pt}
#thrRoot .tnote{font-size:9.5pt;margin:3pt 0 0}
#thrRoot table.val{border:1pt solid #000}
#thrRoot table.val th{background:#00B0F0;font-weight:400;font-size:8pt;line-height:1.1;padding:1pt 2pt;vertical-align:bottom}
#thrRoot table.val th.y{background:#FFFF00}
#thrRoot table.val td{font-size:9pt;padding:1pt 2pt;text-align:center}
#thrRoot .sig{display:flex;justify-content:flex-end;margin-top:8pt}
#thrRoot .sig img{width:120pt}
#thrRoot .j{position:absolute;left:60pt;right:60pt;top:70pt;font-size:12pt}
#thrRoot .j .dt{position:absolute;left:0;top:0}
#thrRoot .j h1{margin-top:70pt;margin-bottom:46pt;font-size:13pt}
#thrRoot .j .r{display:flex;align-items:flex-end;gap:6pt;margin:0 0 26pt}
#thrRoot .j .r b{font-weight:700;white-space:nowrap}
#thrRoot .j .r span{border-bottom:0.6pt solid #000;--pdf-bw:0.6pt;min-width:200pt;padding:0 4pt 1pt;text-align:center}
#thrRoot .lh{position:absolute;left:0;top:0;width:${QW}pt;height:${QH}pt}
#thrRoot .ft{position:absolute;left:${(QW - 552.75) / 2}pt;top:${QH - 34}pt;width:552.75pt;height:17.25pt}
#thrRoot .tph{position:absolute;text-align:center}
#thrRoot .tph .cap{font-size:10pt;line-height:1.2;height:26pt;display:flex;align-items:flex-end;justify-content:center;overflow:hidden}
#thrRoot .tph img{position:absolute}
#thrRoot .apx{position:absolute;top:138pt;left:0;right:0;text-align:center;font-weight:700;font-size:14pt}
`;

  // ---------- בניית העמודים ----------
  const header = n => `<div class="hd"><img class="m" src="template/threats/ministry.jpg"><div class="t">מדינת ישראל<br>משרד החקלאות ופיתוח הכפר<br><small>אגף יער ואילנות</small></div><img class="f" src="template/threats/forest-officer.jpg"></div><div class="pn">${n}</div>`;
  const mark = (cls) => `<i class="mk${cls ? ' ' + cls : ''}"></i>`;
  // שורה שכולה מסומנת: מסגרת אחת לאורך כל התאים (בטבלה מימין לשמאל התא הראשון מימין)
  const rowMark = (i, n) => mark(n === 1 ? '' : i === 0 ? 'rm' : i === n - 1 ? 'lm' : 'mm');
  const cell = (html, cls, attrs) => `<td${cls ? ` class="${cls}"` : ''}${attrs || ''}>${html}</td>`;
  const markedRow = cells => '<tr>' + cells.map((c, i) => `<td${c[1] ? ` class="${c[1]}"` : ''}${c[2] || ''}>${c[0]}${rowMark(i, cells.length)}</td>`).join('') + '</tr>';
  const plainRow = cells => '<tr>' + cells.map(c => cell(c[0], c[1], c[2])).join('') + '</tr>';
  const colgroup = ws => '<colgroup>' + ws.map(w => `<col style="width:${w}%">`).join('') + '</colgroup>';

  function blocks(f, ps, opts) {
    const many = ps.length > 1;
    const B = [];
    const P = html => B.push({ html });
    const H = html => B.push({ html, keep: true });
    const T = (cols, head, rows, after) => B.push({ table: { cols, head, rows }, after });
    const brk = () => B.push({ brk: true });
    // עמוד 1-3: מבוא (נוסח הטופס)
    H('<h1>נוהל פקיד היערות להערכת עצים מסוכנים</h1>');
    P('<p>קיימים מקרים בהם מוגשות לפקיד היערות בקשות לכריתת עצים בנימוק כי עצים אלו מסוכנים.</p>');
    H('<h3>מהו סיכון ומהם ההיבטים לפיהם מעריכים סיכונים בעצים?</h3>');
    P('<p>סיכון (Risk) קיים כאשר ישנו כשל של העץ או של אחד מאיבריו, אשר בגללו הם עלולים לפגוע בגורם מאוים פגיעה שתוצאותיה יהיו נזק לנפש, לרכוש או לתשתיות או שיבוש של פעילות קיימת. סיכון בעצים מורכב משלושה היבטים:</p>');
    P('<ol><li><b>הסבירות לכשל</b> - הסיכוי שבעץ ייגרם כשל כלשהו (כמו התהפכות על שורשיו או שבירת ענף) כתוצאה מפגמים קיימים (כגון ריקבון) ו/או כתוצאה מכוחות עומס (למשל רוחות).</li>' +
      '<li><b>פוטנציאל הפגיעה</b> – עוצמת פגיעה על ידי האיבר הפוגע במקרה שמתרחש כשל (לדוגמה: אם נשבר ונופל ענף דק - שמשקלו נמוך יחסית - על אדם או רכוש, ישנו אומנם כשל אך פוטנציאל הפגיעה אינו גבוה; לעומת זאת, ענף כבד, או ענף קל הנופל מגובה רב וצובר מהירות, עלולים לגרום לנזק משמעותי).<br>פוטנציאל הפגיעה מושפע גם מחסמים לאיבר הפוגע (ענפים בחלק התחתון או מכשול כגון פרגולה, שחוצצים ובולמים את עוצמת הפגיעה בגורם המאוים) ומההסתברות של הימצאות גורמים מאוימים בנקודת הפגיעה ובזמן הפגיעה.</li>' +
      '<li><b>חומרת התוצאות</b> - נקבעת בהתאם לרמת הנזק (כגון מוות, חבלה, נזק לרכוש וכיו"ב) ועל פי מספר הגורמים המאוימים החשופים לסיכון או להפרעה מהותית לפעילות (כגון שיבוש בתנועת רכבות, הפסקת חשמל וכיו"ב).</li></ol>');
    P('<p style="text-align:center">ככל שהסתברות לכשל גדלה, פוטנציאל הפגיעה גבוה וככל שחומרת התוצאות הצפויה גדלה, כן גדל הסיכון.</p>');
    P('<p>כאשר פקיד היערות בוחן בקשה שכזאת עליו לוודא כי העץ הנדון אכן מסוכן ולכן לעיתים נדרשת חוות דעת של מומחה המעידה על מצבו של העץ. פקיד יערות יחליט בהתאם לחוות הדעת ולשיקולים נוספים, אם יינתן היתר לכריתת העץ.</p>');
    P('<p>כדי לוודא שאכן חוות הדעת מבוססת מבחינה מקצועית נקבע ע"י פקיד היערות במשרד החקלאות כי חוות הדעת תוגש באחת משתי שיטות המקובלות בעולם להערכת סיכונים בעצים (ראו נספח א\'). הבחירה בשיטות אלו נעשתה על סמך סקר ספרות נרחב ובעקבות העובדה כי הן עצמן מבוססות על גישה כוללת להערכת סיכונים.<br>הבחירה בשיטות אלו מאפשרת גם סטנדרטיזציה של הבקשה. דבר המאפשר בדיקה שווה ואחידה לבקשות שונות שמוגשות.</p>');
    P('<p>חוות הדעת יכולה לסייע לבעל העץ לנהל אותו באמצעות טיפול מניעתי ובכך לשמר אותו. זאת בנוסף לשתי המטרות שהן מניעת נזק אפשרי (לנפש ולרכוש), וסיוע לפקיד היערות לקבל החלטה מבוססת.</p>');
    H('<h3>נספחים: שיטות להערכת סיכונים</h3>');
    P('<ol><li>שיטת ISA - BMP להערכת סיכונים שהינה שיטה איכותית (Dunster, Smiley, Mathney, &amp; Lilly, 2013; Smiley, Mathney, &amp; Lilly, 2011)</li><li>שיטת THREATS - של חברת יועצי אילנאות אנגלית לזיהוי, מיפוי וניהול של סיכונים בעצים, שהינה שיטה כמותית (Forbes-Laird, 2010)</li></ol>');
    brk();
    H('<h1>נספח א\' - טופס הערכת סיכונים המבוסס על מודל THREATS</h1><h1 style="font-size:12pt">הכולל התאמות שבוצעו למודל זה על ידי אגרונום חנוך בורגר (יועץ לפקיד היערות) ועל ידי אביגיל הלר</h1>');
    H('<h2>השיטה</h2>');
    P('<p>פרוטוקול זה מבוסס על מודל אנגלי של Forbes-Laird Arboricultural Consultancy, ומציע תהליך לבחינת אופן ניהול הסיכונים.</p>');
    P('<p>בכל עץ קיים פוטנציאל סכנה וזאת בדומה לכל אלמנט דומם בסביבה אורבנית. הסיבות לכשל ומימוש פוטנציאל הסכנה הטמון בעצים משתנה ותלוי בגורמים רבים, שחלקם אינם ניתנים לצפייה מראש, כמו מזג אוויר קיצוני, תנאי סביבה משתנים (עבודות פיתוח, מרחב מחייה מופר, התחממות גלובלית וכיו"ב), חלקם נובעים מנוכחות מזיקים ומחלות.</p>');
    P('<p>יש לקחת בחשבון כי זיהוי הפוטנציאל ברובו מתבסס על סקירה חזותית (שאינה יכולה לקחת בחשבון את מצבו הפנימי של העץ, כמו למשל תפטיר פטרייתי במערכות ההובלה של העץ), ניסיון וידע מקצועי מצטבר של הסוקר, המשתנה בהתאם לדעתו הסובייקטיבית של הסוקר, כך שלא ניתן להגיע לנוסחה מתמטית אחידה.</p>');
    P('<p>הסקירה החזותית אינה מבטיחה איתור מוחלט של פוטנציאל הסכנה וכמו כן, הסקירה נכונה ליום ביצועה ועלולה להשתנות בטווח קצר. מפה נובעת החשיבות לביצוע מעקב שוטף אחר שינויים במצב העץ, על ידי מנהל האתר.</p>');
    P('<p>בעולם קיימים מודלים נוספים להערכת סיכונים. מודל זה נותן כלים מקצועיים להגדרת מצבו הכללי של העץ ותיאור הכשלים האפשריים וכך להעריך את רמת מסוכנות העץ בהתאם למדדים שונים, שחלקם סביבתיים/גיאוגרפיים וחלקם קשורים לפנולוגיה של העץ.</p>');
    P('<p>הערכה זו תיתן למקבלי ההחלטות בתחום תחזוקת העצים, כלים באמצעותם יוכלו לקבל החלטות מושכלות בנוגע לאופן וזמן הטיפול.</p>');
    P('<p><b>מנהלי האתר הינם הגורם המרכזי בקבלת ההחלטות</b>, כמובן בהסתמכות על הערכת הסוקר.</p>');
    P('<p><b>הפרוטוקול מורכב ממספר שלבים שיש לבצעם באופן עוקב וזאת על מנת להגיע להערכה נכונה.</b></p>');
    brk();
    // שלב א'
    H('<h2>שלב א\' - תיאור כללי</h2><h3>1. פרטי הסקר</h3>');
    const W7 = [19, 8, 17, 13, 15, 13, 15];
    B.push({ html: '<table>' + colgroup(W7) + '<tbody>' +
      plainRow([['פרטי הסוקר', 'lb'], [br(f.surveyor), 'v c', ' colspan="6"']]) +
      plainRow([['מיקום, תאריך והמועד בו נשלחה בקשה לביצוע סקר', 'lb'], [br(f.reqPlace) + (f.reqDate ? '<br>' + esc(fmtDate(f.reqDate)) : ''), 'v c', ' colspan="3"'], ['תאריך וזמן ביצוע הסקר', 'c'], [esc([fmtDate(f.surveyDate), f.surveyTime].filter(Boolean).join(' ')), 'v c', ' colspan="2"']]) +
      plainRow([['תנאי מזג אויר', 'lb'], ['במועד הבדיקה' + (f.weather ? ': ' + esc(f.weather) : ''), 'c', ' colspan="3"'], ['המצויים במקום (ממוצעים שנתיים)' + (f.climate ? ': ' + esc(f.climate) : ''), 'c', ' colspan="3"']]) +
      plainRow([['הערות נוספות', 'lb'], [br(f.notes1), 'v', ' colspan="6"']]) +
      '</tbody></table>' });
    H('<h3 style="margin-top:16pt">2. תיאור העץ</h3>');
    const choice = (list, on) => '<div class="opts">' + list.map(x => `<div>${x === on ? `<span class="ring">${esc(x)}</span>` : esc(x)}</div>`).join('') + '</div>';
    B.push({ html: '<table>' + colgroup(W7) + '<tbody>' +
      plainRow([['בעל העץ במידה וידוע', 'lb'], [br(f.owner), 'v c', ' colspan="6"']]) +
      plainRow([['מספר העץ, במידה ויש/ידוע', 'lb'], [esc(many ? numsText(ps) : f.treeNum), 'v c'], ['מיקום', 'c'], [br(f.treePlace), 'v c', ' colspan="4"']]) +
      plainRow([['מין', 'lb'], [esc(speciesText(ps)), 'v c', ' colspan="2"'], ['סיווג הגיל<br>(הקף בעיגול)', 'c'], [choice(AGES, f.age), 'c'], ['סיווג הגודל<br>(הקף בעיגול)', 'c'], [choice(SIZES, f.size), 'c']]) +
      plainRow([['הערות נוספות', 'lb'], [br(f.notes2), 'v', ' colspan="6"']]) +
      '</tbody></table>' });
    brk();
    // שלב ב'
    H('<h2>שלב ב\' - תיאור גורמי הסיכון</h2>');
    P('<p>להלן טבלה המפרטת את הכשלים האפשריים בהתאם למיקום הכשל. טבלה זו מהווה המלצה לאופן הבדיקה של העץ וזיהוי הכשלים<br>(הטבלה אינה מושלמת וניתנת לשינוי או תוספת).</p>');
    const fails = new Set(f.fails || []);
    T([6, 12, 20, 62], ['<tr><th>מס"ד</th><th>מיון כללי</th><th>נושא הבדיקה</th><th>תיאור המפגע</th></tr>'],
      FAILS.map((r, i) => ({ cat: r[1], cells: [[esc(r[0]), 'c'], null, [esc(r[2]) + (fails.has(i) ? mark() : ''), 'c'], [br(i === OTHER ? f.otherText || '' : r[3])]] })));
    // שלב ג'
    H('<h2 style="margin-top:12pt">שלב ג\' - הערכת הסיכון</h2>');
    P('<p>לאחר שזוהו (או לא זוהו) בעיות אגרונומיות בבריאות העץ, במבנהו או בתנאי הסביבה אשר משפיעים לרעה על התפתחותו, מתבצעת הערכת סיכונים המחולקת ל-3 שלבים:</p>');
    H('<h3>1. הערכת סבירות הכשל</h3><p>הערכת הטווח להתרחשות הכשל מחולקת ל-5 קטגוריות שונות כפי שמופיע בטבלה שלהלן, כאשר לכל קטגוריה ניקוד משלה:</p>');
    const sc = (v, on) => [esc(fmtNum(v)) + (on ? mark() : ''), 'c'];
    T([8, 20, 10, 62], ['<tr><th>סימון</th><th>סבירות לכשל</th><th>ניקוד</th><th>דוגמאות לסממנים</th></tr>'],
      PFAIL.map((r, i) => ({ cells: [[String(i + 1), 'c'], [esc(r[1]), 'c'], sc(r[0], f.pfail === i), [esc(r[2])]] })));
    H('<h3 style="margin-top:10pt">2. אפיון הסביבה</h3>');
    P('<p>הסתכלות ואפיון הסביבה הקרובה לעץ במונחים של תדירות השימוש, מי הם המשתמשים, כמותם וכד\'.<br><b>במקרים בהם הסביבה שעלולה להיפגע מכילה ילדים ללא השגחה ו/או קשישים ו/או אנשים עם מוגבלויות, יש להעלות את רמת ההערכה ברמה אחת.</b></p>');
    P('<p>הערכה זו מחולקת ל-6 קטגוריות שונות כפי שמופיע בטבלה שלהלן: מבניין בשימוש רציף ועמוס של 24/7 ועד לשטחי מדשאות או אחרים בו תדירות השימוש הינה לעיתים רחוקות. לכל קטגוריה יש ניקוד משלה, כמפורט:</p>');
    const ei = envIdx(f);
    T([8, 14, 10, 34, 34], ['<tr><th>סימון</th><th>ערכיות</th><th>ניקוד</th><th>דוגמאות לפגיעה בסביבה סטטית</th><th>דוגמאות לפגיעה בסביבה מאוכלסת</th></tr>'],
      ENV.map((r, i) => ({ cells: [[String(i + 1), 'c'], [esc(r[1]), 'c'], sc(r[0], ei === i), [br(r[2])], [br(r[3])]] })),
      f.envUp && f.env != null && f.env !== ei ? `<p class="tnote">הסביבה הוערכה ברמה ${f.env + 1} (${esc(ENV[f.env][1])}) והועלתה ברמה אחת: ילדים ללא השגחה ו/או קשישים ו/או אנשים עם מוגבלויות.</p>` : '');
    H('<h3 style="margin-top:10pt">3. פוטנציאל הפגיעה ברכוש או בנפש</h3>');
    P('<p>הערכה לעוצמת הפגיעה ובמידת הנזק.<br>הערכה זו מחולקת ל-4 קטגוריות שונות כפי שמופיע בטבלה שלהלן: מפגיעה חמורה למבנים ובני אדם ועד להרס קל ברכוש או פגיעות קלות בבני אדם.<br>כדי להעריך זאת יש לקחת בחשבון את גודל ומשקל הענפים וגזעים שזוהו כמסוכנים.</p>');
    T([9, 8, 35, 16, 16, 16], ['<tr><th rowspan="2">רמת הפגיעה</th><th rowspan="2">ניקוד</th><th rowspan="2">מידת הנזק והתוצאות (דוגמאות)</th><th colspan="3">גודל האיבר הפוגע<br><span style="font-weight:400">העץ כולו או חלקים ממנו, כגון: גזע, צמרת חלקית, ענפי שלד או ענפים בודדים<br>יש לציין לפחות אחד מן המדדים הבאים:</span></th></tr><tr><th>קוטר הגזע בגובה 1.5 מ\' מעל הקרקע</th><th>משקל משוער של האיבר הפוגע</th><th>גודל האיבר הפוגע</th></tr>'],
      HIT.map((r, i) => ({ cells: [[esc(r[1]), 'c'], sc(r[0], f.hit === i), [esc(r[2])], [esc(r[5]), 'c'], [esc(r[4]), 'c'], [esc(r[3]), 'c']] })));
    // שלב ד'
    const R = risk(f);
    H('<h2 style="margin-top:12pt">שלב ד\' - חישוב רמת הסיכון</h2>');
    P('<p>לאחר שזוהו הבעיות הפוטנציאליות והוערך המצב בכללותו, מתבצעת מכפלת הניקוד בין המדדים השונים: סבירות הכשל (בין 0-50 נקודות), אפיון הסביבה (בין 0-40 נקודות) ופוטנציאל הפגיעה (בין 1-10 נקודות).</p>' +
      '<div style="text-align:center"><div class="formula">סבירות הכשל × אפיון הסביבה × פוטנציאל הפגיעה = רמת הסיכון</div></div>' +
      (R.score != null ? `<p class="res" style="text-align:center"><span dir="ltr">${esc(R.text)}</span> · רמת סיכון ${esc(RISK[R.level][2])}</p>` : '') +
      '<p>תוצאת מכפלה זו קובעת את רמת הסיכון הכללית של העץ.<br>התוצאה מחולקות לרמות שונות של סיכון ונותנת תשובה, בין השאר, גם לטווח הנדרש לטיפול בכשלים ולבקרה חוזרת בעץ.<br>הערכים נקבעים לפי הטבלה הבאה:</p>');
    T([11, 13, 42, 14, 20], ['<tr><th>טווח ניקוד</th><th>רמת הסיכון</th><th>פעולה מומלצת ולוח זמנים</th><th>זמן תגובה והתערבות</th><th>מעקב</th></tr>'],
      RISK.map((r, i) => ({ mark: R.level === i, cells: [[`<span dir="ltr">${esc(r[1])}</span>`, 'c'], [esc(r[2]), 'c'], [br(r[3])], [esc(r[4]), 'c'], [esc(r[5]), 'c']] })));
    // שלב ה'
    H('<h2 style="margin-top:12pt">שלב ה\' - המלצה לטיפול נדרש מתוך שאיפה להפחית סיכונים ולהותיר את העץ על כנו</h2>');
    P('<p>המלצה מקצועית לפעולות שיש לבצע בעץ לאחר בחינה חזותית, ניתוח ובחינה יסודית של המדדים השונים ועל פי ההבנה המקצועית.<br>יש להתחשב בעת מתן ההמלצות, אם העץ הינו עץ לשימור בעל ערך נופי גבוה או עץ מורשת.</p>');
    const tr = new Set(f.treat || []);
    T([8, 28, 64], ['<tr><th>מס"ד</th><th>סוג טיפול</th><th>דוגמאות</th></tr>'],
      TREAT.map((r, i) => ({ mark: tr.has(i), cells: [[String(i + 1), 'c'], [esc(r[0]), 'c'], [esc(r[1])]] })));
    if ((f.treatNote || '').trim()) P(`<p style="margin-top:6pt"><b>הערות:</b> ${br(f.treatNote)}</p>`);
    if (f.valRow) for (let i = 0; i < ps.length; i += VAL_ROWS) {
      const last = i + VAL_ROWS >= ps.length;
      B.push({ html: '<div style="margin-top:10pt">' + valueTable(ps.slice(i, i + VAL_ROWS), many && last ? total(ps) : null) + '</div>', room: many && last && opts.sig ? 52 : 0 });
    }
    // (1.275.1, ori) החתימה תמיד באותו עמוד של סוף שלב ה' (מתחת לטבלה): כשאין מקום היא מוקטנת, לא עוברת לעמוד חדש
    if (opts.sig) B.push({ html: `<div class="sig"><img src="${opts.sig}"></div>`, sig: opts.sig });
    return B;
  }
  const VAL_ROWS = 15; // שורות בטבלת הערך בעמוד אחד

  // שורת העץ מהסקר לבנייה: גובה, גזעים, ציונים ושווי (ערך חליפי). sum = שורת סה"כ (כמה עצים), null = בלי
  function valueTable(ps, sum) {
    const n = x => x == null || x === '' ? '' : esc(x);
    const CAT_BG = { 'גבוה מאוד': '#FF0000', 'גבוה': '#92D050', 'בינונית': '#A6A6A6', 'נמוכה': '#FFFF00' };
    // (1.275.1, ori) בלי "קוטר גזע" ו"אזור שורשים מוגן"; שווי עץ 0 כשאין שווי
    const heads = ['מספר עץ', 'מין העץ', 'כמות עצים', 'גובה עץ (מ\')', 'גזע 1', 'גזע 2', 'גזע 3', 'מצב בריאותי (0-5)', 'מקום העץ (0-5)', 'ערך מין (0-5)', 'חופת העץ (0-5)', 'סך ערך (0-20)', 'שווי עץ (₪)'];
    const ws = [6, 17, 6, 6, 5, 5, 5, 8, 7.5, 7.5, 7.5, 7.5, 12];
    const row = ({ a, t }) => {
      const c = value(a, t), v = c.v;
      const cells = [n(t && t.num || a.treeNum), n(c.name), n(v.qty), n(v.height), n(v.f1), n(v.f2), n(v.f3), n(v.health), n(v.loc), c.L == null ? '' : c.L, n(v.canopy),
        c.N == null ? '' : c.N, money(c.P || 0) + ' ₪'];
      return '<tr>' + cells.map((x, i) => `<td${i === 1 ? ' style="text-align:right"' : ''}${i === 11 && c.cat ? ` style="background:${CAT_BG[c.cat]};color:#9C0006"` : ''}>${x}</td>`).join('') + '</tr>';
    };
    return '<table class="val">' + colgroup(ws) + '<tr>' + heads.map((x, i) => `<th${i >= 4 && i <= 6 ? ' class="y"' : ''}>${x}</th>`).join('') + '</tr>' + ps.map(row).join('') +
      (sum == null ? '' : `<tr><td colspan="12" style="text-align:left;font-weight:700">סה"כ</td><td style="font-weight:700">${money(sum)} ₪</td></tr>`) + '</table>';
  }

  // עמוד ירושלים: תנאים למתן היתר כריתה (A4 לאורך, בלי סמלים)
  function jlmPage(f, ps) {
    const repl = (f.jRepl || '').trim() || money(total(ps) || null);
    const row = (label, v) => `<div class="r"><b>${label}:</b><span>${br(v)}</span></div>`;
    const dash = v => String(v || '').trim() || '-'; // (1.275.1, ori) שדה ריק = מקף
    return `<div class="pg P"><div class="j"><div class="dt"><b>תאריך:</b> <span style="border-bottom:0.6pt solid #000;--pdf-bw:0.6pt;padding:0 6pt">${esc(fmtDate(f.jDate))}</span></div>` +
      '<h1>תנאים למתן היתר כריתה בשטח פרטי/ציבורי</h1>' +
      row('מס\' בקשה מקוונת', f.jReq) + row('עץ בשטח ציבורי/פרטי', f.jPublic === false ? 'פרטי' : 'ציבורי') + row('כתובת העקירה', f.jAddr) +
      row('סוג העץ / עצים', f.jSpecies) + row('ערך חליפי', dash(repl)) + row('פיצוי נופי', dash(comp(f, ps).text)) + row('מיקום הנטיעה החילופית', dash(f.jPlant)) +
      row('הנטיעה תבוצע עד לתאריך', dash(fmtDate(f.jPlantBy))) + '</div></div>';
  }

  // ---------- חלוקה לעמודים: מודדים כל בלוק ושורה בדפדפן, וממלאים עמוד אחרי עמוד ----------
  const PX = 96 / 72;
  async function paginate(B) {
    const holder = document.createElement('div');
    holder.id = 'thrRoot';
    holder.style.cssText = 'position:fixed;left:-100000px;top:0;pointer-events:none';
    holder.innerHTML = `<style>${CSS}</style><div class="pg L"><div class="body" style="position:static;width:${PW - 2 * MX}pt"></div></div>`;
    document.body.append(holder);
    const box = holder.querySelector('.body');
    const pages = [];
    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const avail = (PH - TOP - BOT) * PX;
      let cur = [], used = 0;
      const flush = () => { if (cur.length) pages.push(cur.join('')); cur = []; used = 0; };
      const measure = html => { box.innerHTML = `<div style="display:flow-root">${html}</div>`; return box.firstChild.getBoundingClientRect().height; };
      const rowHtml = (r, catSpan) => {
        if (r.mark) return markedRow(r.cells.filter(Boolean));
        return '<tr>' + r.cells.map(c => {
          if (c) return cell(c[0], c[1], c[2]);
          return catSpan === 0 ? '' : cell(esc(r.cat), 'c', catSpan > 1 ? ` rowspan="${catSpan}"` : '');
        }).join('') + '</tr>';
      };
      // מדידה מראש: גובה כל בלוק, וכותרת הטבלה וכל שורה בה
      for (const b of B) {
        if (b.html != null) b.h = measure(b.html);
        else if (b.table) {
          const tb = b.table;
          box.innerHTML = `<div style="display:flow-root"><table>${colgroup(tb.cols)}<thead>${tb.head.join('')}</thead><tbody>${tb.rows.map(r => rowHtml(r, 1)).join('')}</tbody></table></div>`;
          const tbl = box.querySelector('table');
          b.hh = tbl.tHead.getBoundingClientRect().height;
          b.rh = [...tbl.tBodies[0].rows].map(x => x.getBoundingClientRect().height);
          b.ah = b.after ? measure(b.after) : 0;
        }
      }
      for (let i = 0; i < B.length; i++) {
        const b = B[i];
        if (b.brk) { flush(); continue; }
        if (b.html != null) {
          // כותרת: עוברת לעמוד הבא יחד עם הפסקאות שאחריה ותחילת הטבלה שלה
          let need = b.h;
          if (b.keep) {
            for (let j = i + 1; j < B.length; j++) {
              const n = B[j];
              if (n.table) { need += n.hh + n.rh[0]; break; }
              if (n.brk || n.html == null) break;
              need += n.h;
              if (!n.keep && B[j + 1] && !B[j + 1].table) break;
            }
            if (need > avail) need = b.h + 70 * PX;
          }
          if (b.sig && used + b.h > avail && used > 0) {
            const hpt = Math.max((avail - used) / PX - 10, 48);
            cur.push(`<div class="sig" style="margin-top:4pt"><img src="${b.sig}" style="width:auto;height:${hpt}pt"></div>`);
            used = avail;
            continue;
          }
          if (used + need + (b.room || 0) * PX > avail && used > 0) flush(); // room: מקום לחתימה שאחרי הטבלה
          cur.push(`<div style="display:flow-root">${b.html}</div>`); used += b.h;
          continue;
        }
        const tb = b.table, head = tb.head.join(''), hh = b.hh, rh = b.rh, afterH = b.ah;
        let k = 0;
        while (k < tb.rows.length) {
          if (used + hh + rh[k] > avail && used > 0) flush();
          let n = 0, hgt = hh;
          while (k + n < tb.rows.length && (n === 0 || hgt + rh[k + n] <= avail - used)) { hgt += rh[k + n]; n++; }
          const part = tb.rows.slice(k, k + n);
          // מיון כללי (שלב ב'): תא אחד לכל רצף באותו עמוד
          const spans = part.map((r, j) => {
            if (r.cat == null) return 1;
            if (j > 0 && part[j - 1].cat === r.cat) return 0;
            let m = 1; while (j + m < part.length && part[j + m].cat === r.cat) m++;
            return m;
          });
          cur.push(`<table style="margin-bottom:4pt">${colgroup(tb.cols)}<thead>${head}</thead><tbody>${part.map((r, j) => rowHtml(r, spans[j])).join('')}</tbody></table>`);
          used += hgt + 4 * PX; k += n;
          if (k < tb.rows.length) flush();
        }
        if (b.after) { if (used + afterH > avail) flush(); cur.push(b.after); used += afterH; }
      }
      flush();
    } finally { holder.remove(); }
    return pages;
  }

  // נספח התמונות: A4 לאורך על נייר המכתבים, 2 תמונות זו לצד זו או 4 בעמוד. items: [{ url, w, h, cap }]
  function photoPages(items, per) {
    const out = [];
    const cols = 2, rows = per === 4 ? 2 : 1;
    const X0 = 40, X1 = QW - 40, Y0 = 162, Y1 = QH - 48, GAP = 12, CAP = 28;
    const cw = (X1 - X0 - GAP * (cols - 1)) / cols, ch = (Y1 - Y0 - GAP * (rows - 1)) / rows;
    for (let i = 0; i < items.length; i += per) {
      let cells = '';
      items.slice(i, i + per).forEach((it, j) => {
        const r = Math.floor(j / cols), c = j % cols;
        const x = X1 - (c + 1) * cw - c * GAP, y = Y0 + r * (ch + GAP);
        const bw = cw, bh = ch - CAP, k = Math.min(bw / it.w, bh / it.h), dw = it.w * k, dh = it.h * k;
        cells += `<div class="tph" style="left:${x}pt;top:${y}pt;width:${cw}pt;height:${ch}pt"><div class="cap">${br(it.cap)}</div>` +
          `<img src="${it.url}" style="left:${(bw - dw) / 2}pt;top:${CAP}pt;width:${dw}pt;height:${dh}pt"></div>`;
      });
      out.push(`<div class="pg P"><img class="lh" src="template/letterhead.png"><div class="apx">נספח תמונות</div>${cells}<img class="ft" src="template/footer.png"></div>`);
    }
    return out;
  }

  // כל העמודים כ-HTML (לתצוגה ול-PDF). getPhoto(photoId) → Blob
  async function build(f, s, getPhoto, onProgress) {
    const ps = parts(f, s);
    if (root.ReportPrint && ReportPrint.preloadFonts) await ReportPrint.preloadFonts();
    let sig = null;
    if (f.sig !== false && root.Sig) { try { if (await Sig.load()) sig = Sig.src; } catch (_) {} }
    const B = blocks(f, ps, { sig });
    const body = await paginate(B);
    const pages = [];
    if (f.region === 'jlm') pages.push(jlmPage(f, ps));
    body.forEach((html, i) => pages.push(`<div class="pg L">${header(i + 1)}<div class="body">${html}</div></div>`));
    const items = [];
    const list = (f.photos || []).filter(p => p && p.p);
    for (const [i, p] of list.entries()) {
      if (onProgress) onProgress(i, list.length);
      const b = await getPhoto(p.p, p.t).catch(() => null);
      if (!b) continue;
      const sb = root.ReportPrint && ReportPrint.shrink ? await ReportPrint.shrink(b, 1400, 0, 0.8) : b;
      const bmp = await createImageBitmap(sb);
      items.push({ url: await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(sb); }), w: bmp.width, h: bmp.height, cap: p.cap || '' });
      if (bmp.close) bmp.close();
    }
    if (items.length) pages.push(...photoPages(items, f.per === 4 ? 4 : 2));
    return pages;
  }
  async function pdf(f, s, getPhoto, onProgress) {
    const pages = await build(f, s, getPhoto, onProgress);
    const blob = await PdfVec.fromHtml(pages, { rootId: 'thrRoot', css: CSS });
    return { blob, pages };
  }
  const view = pages => PdfVec.view(pages, { rootId: 'thrRoot', css: CSS });

  root.Threats = { matchSpecies, FAILS, OTHER, PFAIL, ENV, HIT, RISK, TREAT, AGES, SIZES, PART, parts, speciesOf, speciesText, envIdx, risk, value, total, comp, compOptions, compText, parsePrices, money, treeTitle, build, pdf, view, CSS };
})(typeof window !== 'undefined' ? window : globalThis);
