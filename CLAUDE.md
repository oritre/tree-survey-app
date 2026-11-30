# tree-survey-app: code map for Claude

Read this first. It says where each feature lives so you can open only the relevant part
instead of reading whole files. app.js and worklists.js are large: grep for the section header
or function name below, then read ~100-300 lines around it. Don't read them top to bottom.

Owner: ori (reply in Hebrew). Code, commits and PRs in English. Code comments are in Hebrew.

## What it is
Static offline PWA (Hebrew RTL), no build step, no npm deps at runtime. Hosted on GitHub Pages
(https://oritre.github.io/tree-survey-app/) from `main` by `.github/workflows/pages.yml`.
Two survey types: safety survey (סקר בטיחות/יציבות, Excel from `template/survey.xltm`) and
construction survey (סקר עצים להיתר בנייה, `template/construction.xltm`). Plus work lists,
route map, price quotes, BricsCAD link. Data lives on the device (IndexedDB) and syncs to
Google Drive; photos also back up to a Telegram bot.

## Removed (don't look for them)
Voice mode + Gemini (voice.js, gemini.js), OneDrive client (onedrive.js) and the one-time
OneDrive→Drive migration were removed in v1.212.0. Old `geminiKey`/`voiceLog` values may still
sit in user data; they are ignored.

## Rules for every change
- Several threads work in parallel. Before merge/deploy: pull latest `main`, rebase, re-run
  checks, bump the version ABOVE the newest on main, never force-push main.
- Version bump = two places that must match: `APP_VERSION` in `js/app.js` (top) and
  `CACHE = 'tree-survey-vX.Y.Z'` in `sw.js`. `tools/offline-test.js` fails if they differ.
- New file loaded at startup? Add it to `index.html` AND to `FILES` in `sw.js` (offline cache),
  or the offline test fails / the app breaks without reception.
- Check: `node tools/offline-test.js` (Playwright, also runs in CI before deploy).
- Never change ori's notes/species lists content (seeds or settings) unless asked.

## Architecture conventions
- Each `js/*.js` is an IIFE that publishes one global: `root.X = {...}` (see table).
  Load order is the `<script>` order in `index.html`; `app.js` is last and uses all of them.
- UI is built with `h(tag, attrs, ...kids)` (DOM helper in app.js "עזרים") and re-rendered on
  navigation. No framework. Small one-liners like `esc`/`fmtDate` are local per file on purpose
  (they differ: quote escaping, 2- vs 4-digit year).
- Routing: hash routes in `route()` in app.js: `#/` home, `#/s/<id>/<tab>[/t/<treeId>]`
  survey (tabs: details, trees, photos, export…), `#/cloud`, `#/health`, `#/summary/…`,
  `#/import`, `#/settings`, `#/skills/…`, `#/multi`, `#/quotes…` (QuotesUI), `#/lists…` (WorkLists).
- Storage: `DB` (js/db.js) stores `surveys`, `photos` (blobs by photo id), `kv` (settings).
  Survey `s` has `trees[]`, each tree `photos[]` (metadata; blob in photos store).
- Naming legacy: the Drive client is the global `OD` and Drive ids are stored in fields named
  `od*` (`s.odFolderId`, `p.odId`…). They are Google Drive, not OneDrive (switched in v1.16).

## Files (global → purpose)
| File | Global | What's in it |
|---|---|---|
| core.js | Core | tree numbers, ranges/split, pines, appendix photo slots (mirrors safety template formulas) |
| excel.js | SurveyExcel | safety survey .xlsm from template/survey.xltm (sheet XML editing) |
| db.js | DB | IndexedDB wrapper |
| telegram.js | TG | Bot API: sendPhoto/editPhoto/editCaption/findChat |
| gis.js | Gis | GeoJSON / KML export |
| geo.js | Geo | shared always-on GPS (watchPosition), accuracy |
| gdrive.js | OD | Google Drive v3 client, OAuth PKCE, folder/file helpers, id cache |
| signature.js | Sig | ori's signature/stamp image kept off the public site |
| sync.js | Sync | background sync: photos→Telegram, surveys→Drive; Drive folder layout (project/שכונה/type folders); device-to-device sync (pull+merge); designation ↔ Drive Excel |
| annotate.js | Annotate, BackGuard | photo markup editor (strokes, brightness); Android back handling |
| print.js | ReportPrint | safety report PDF, photo appendix pages, fonts |
| camera.js | Camera | in-app camera |
| reports.js | Reports | pines summary Excel, share map HTML, managers report |
| importer.js | Importer | import old safety Excels (+ photos from same-name PDF) |
| construction-data.js | ConstructionData | tables generated from the construction template (don't hand-edit) |
| construction.js | Construction | construction survey fields/formulas, fill template, BF:BK photo appendix, row insertion, Yaala Excel, designation sync with Drive Excel |
| construction-pdf.js | ConstructionPdf | full construction PDF in-app |
| dwgplan.js | Plan | DWG/DXF read (libredwg wasm, lazy), ITM coords, surveyor trees, statuses, DXF markup |
| planformats.js | PlanFormats | DXF / PDF / DWFx / image plans |
| planview.js | PlanView | the plan screen: tap surveyor tree / empty spot, numbers, areas, renumber |
| pdfvec.js | PdfVec | vector PDF from HTML pages (pdf-lib + fontkit) used by all PDFs; in-app PDF viewer |
| quotes.js / quote-print.js / quotes-ui.js | Quotes / QuotePrint / QuotesUI | price quotes from Word templates (template/quotes/*.dotx): parse/build docx, PDF, screens |
| cadlink.js | CadLink | BricsCAD sync via tsv files + `oritrees://` link (desktop helper in tools/bricscad) |
| listdocs.js | ListDocs | documents per work list (entry permits…), viewer, Drive sync |
| roads.js | Roads | offline road routing (Israel road network from tools/build-roads.py): drive-time table, route line |
| offmap.js | OffMap | offline Israel base map (PMTiles from tools/build-basemap.sh), download in Settings, under every map |
| mapextras.js | MapExtras | route map extras: free search, parking layer, own spots |
| skills.js | Skills | per-job rules ("כישורים לעבודות"), e.g. ירושלים כללי, קב"ט colors |
| worklists.js | WorkLists | work lists (see sections below) |
| app.js | (none) | everything else: screens, trees, photos, export, settings (see sections) |

Vendor (don't edit): `vendor/` jszip, pdf-lib, fontkit, leaflet, proj4; lazy-loaded
`vendor/libredwg` (11MB) and `vendor/pdfjs` (own cache `tree-survey-readers-1` in sw.js).
`template/layout.json` is generated by `tools/extract_layout.py`.

## js/app.js sections (grep the header text `// ---------- <name>`)
| Section header | Main functions |
|---|---|
| עזרים | `h`, `$`, `toast`, `busy`, `icon` |
| מצב | settings/state, suggestions |
| ניווט | `route()`, `go()` |
| מסך הבית | `renderHome` (survey cards, filters, offHome) |
| בקרת גיבוי | `renderHealth` |
| כיבוי | power button / exit |
| דיוק נ"צ במפה | map pick for coordinates |
| מדידה (DWG) בסקר לבנייה | load/switch plans for a construction survey |
| חיפוש סקרים בענן | `renderCloud` (archive search) |
| עותקי האקסל… (1.84.0) | Drive/Desktop Excel copies of construction survey |
| הארכיון בגוגל דרייב | archive index of all survey Excels |
| ייבוא סקרים ישנים מאקסל | `renderImport` |
| אורנים ומפות | `renderSummary` (pines across surveys, share map) |
| סקרים מתוכננים (מהמזכירה) | planned surveys list from Drive json |
| מסך הסקר | `renderSurvey`, `renderDetails`, `newSurvey` |
| עצים | `renderTrees`, `renderTreeList`, `renderEditor` (tree card: species, notes, urgency, duplicate, insert-after, multi-delete) |
| פרטי אורנים (1.116, ori) | per-pine popup |
| GPS | `renderGps`, `pickOnMap` |
| תמונות | `renderPhotos`, capture, move photo between trees |
| הפקה | `renderExport`, `renderConstructionExport`, Excel/PDF/ZIP/DXF, Yaala, approval letter |
| צפייה ב-PDF ושליחה | PDF view/share |
| PDF אחד לכמה סקרים | combined PDF |
| שליחת כמה סקרים במייל אחד | `renderMultiSend` |
| הגדרות וגיבוי | `renderSettings` (lists, Telegram, Drive, backup/restore) |
| הפעלה | startup, one-time list migrations, SW update check |

## js/worklists.js sections (grep `// ---------- <name>`)
אחסון וסנכרון · קריאת קובץ (import Excel) · סקרים קודמים · פתיחת סקר משורה ·
אותו מוסד בכמה רשימות · שכונה · תיקייה לפי קב"ט · צבע סמנים לפי קב"ט · סטטוס מוסד ·
כמה סמלי מוסד בתא אחד (split codes) · הוספת מוסד ביד · שיוך סקר לרשימות ·
קישור שורות לסקרים משנים קודמות · מסכים (`render`, `renderLists`, `renderSetup`, `renderList`) ·
סקרים קודמים של הרשימה (1.128) · דוח מנהלים · PDF אחד לכמה סקרים / שליחה במייל ·
מסלול נסיעה (`renderRoute`: route map, pins, numbers, nearby stops).

## Where to look for common asks
- Tree card / tree list behaviour → app.js "עצים".
- Excel output: safety → excel.js (+ core.js slots); construction → construction.js.
- PDF look → print.js (safety), construction-pdf.js, quote-print.js; all go through pdfvec.js.
- Drive folders / file names → sync.js (folder layout) + gdrive.js (API).
- Phone↔tablet sync conflicts → sync.js "סנכרון בין מכשירים".
- Route map / pins / parking → worklists.js "מסלול נסיעה" + mapextras.js.
- Offline / update problems → sw.js + app.js "הפעלה" + tools/offline-test.js.
