# tree-survey-app: code map for Claude

Read this first. It says where each feature lives so you can open only the relevant file.
Files are 100-900 lines; grep for the function name, then read around it.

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
- Checks: `node tools/split-check.js` (no duplicate top-level names) and `node tools/offline-test.js`.
- Never change ori's notes/species lists content (seeds or settings) unless asked.

## Architecture conventions
- Library modules (`core.js`, `sync.js`, `planview.js`…) are IIFEs that publish one global:
  `root.X = {...}` (see table). Load order is the `<script>` order in `index.html`.
- The app screens (`app-*.js` + `app.js`) and work lists (`wl-*.js` + `worklists.js`) are NOT
  wrapped: they are plain scripts whose top-level `function`/`const`/`let` live in the shared
  global scope, so a function in app-trees.js can call one in app-export.js directly (split from
  two big IIFEs in v1.216.0, code unchanged). Consequences:
  - A new top-level name must be unique across all app-*/wl-* files (redeclaring = SyntaxError
    that breaks the whole app). `node tools/split-check.js` checks this.
  - Code that runs at load (not inside a function) may only use names from files loaded
    before it. Load order: app-base.js → wl-*.js → worklists.js → other app-*.js → app.js.
    Put new startup code in app.js "הפעלה".
  - `$`, `uid`, `h`, `toast`, `cur` etc. come from app-base.js. wl files reach the UI also
    via `App.ui` (`U()`).
- UI is built with `h(tag, attrs, ...kids)` (DOM helper in app-base.js) and re-rendered on
  navigation. No framework. Small one-liners like `esc`/`fmtDate` are local per file on purpose
  (they differ: quote escaping, 2- vs 4-digit year).
- Routing: hash routes in `route()` in app-base.js: `#/` home, `#/s/<id>/<tab>[/t/<treeId>]`
  survey (tabs: details, trees, photos, export…), `#/cloud`, `#/health`, `#/summary/…`,
  `#/import`, `#/settings`, `#/skills/…`, `#/multi`, `#/quotes…` (QuotesUI), `#/lists…` (WorkLists).
- Storage: `DB` (js/db.js) stores `surveys`, `photos` (blobs by photo id), `kv` (settings).
  Survey `s` has `trees[]`, each tree `photos[]` (metadata; blob in photos store).
- Naming legacy: everything called `kabat` (`l.map.kabat`, `kabatOn`, `s.kabat`, `s.kabatProj`, `numKabat`, `kabatColors`, skill rules
  `kabat*`) is the WORK SUPERVISOR (מפקח/ת עבודה) since 1.280 (ori: supervisors replace the קב"ט everywhere, past surveys too). Column header
  regex = `SUP_RE` in wl-base.js; `setSupCol(l, colId)` maps the column and drops the old קב"ט column (`l.supCol.old`, values stay in the row
  cells), `mergeList` re-applies it over a stale copy from another device (`fixSup`). `Sync.placePending(s)` = files not yet in the folders of
  the current supervisor/שכונה (retried once per app start by `kabatToSurveys`).
- Naming legacy: the Drive client is the global `OD` and Drive ids are stored in fields named
  `od*` (`s.odFolderId`, `p.odId`…). They are Google Drive, not OneDrive (switched in v1.16).

## Files (global → purpose)
| File | Global | What's in it |
|---|---|---|
| core.js | Core | `oneLine` (multi-line street → one line for file names, D10, search), tree numbers, ranges/split, pines, appendix photo slots (mirrors safety template formulas) |
| excel.js | SurveyExcel | safety survey .xlsm from template/survey.xltm (sheet XML editing) |
| db.js | DB | IndexedDB wrapper |
| undo.js | Undo | undo/redo everywhere (Ctrl+Z/Y, ↶ ↷ in `bar()`): wraps `DB.putSurvey` (touch≠false) + `DB.deletePhoto` (keeps deleted photos), work lists via `save()` in wl-base.js + `Undo.handler('wl')`; steps per screen context |
| telegram.js | TG | Bot API: sendPhoto/editPhoto/editCaption/findChat |
| gis.js | Gis | GeoJSON / KML export |
| geo.js | Geo | shared always-on GPS (watchPosition), accuracy |
| gdrive.js | OD | Google Drive v3 client, OAuth PKCE, folder/file helpers, id cache, `searchName` (every word `name contains`). No built-in Client ID (1.255): typed per device with the secret (`parseCreds` takes Google's JSON); `keepOldId` keeps the old ID on already-connected devices; `upload(…, replace=true)` queues uploads of the same name+folder (`_upQ`, 1.279.1: two at once each created a file, so every price quote PDF was doubled) |
| signature.js | Sig | ori's signature/stamp image kept off the public site |
| sync.js | Sync | background sync: photos→Telegram, surveys→Drive; Drive folder layout (project/שכונה/type folders); device-to-device sync (pull+merge); safety report folders `project / [work supervisor] / [שכונה]` (`subOf`/`placeKey`, kabat only when `s.kabatProj` = that project), `relocate` moves files when the place changes and keeps a place whose move failed (1.278), `strayKeys` also finds a copy left in `project / שכונה` (uploaded before the survey got its kabat) and moves it into the kabat folder; `kabatStrays(dry)` = Settings > Drive "🔍 קבצים מחוץ לתיקיות מפקחי העבודה" (list first, move on second press, button in app-settings.js `kabatStrayLine`); designation ↔ Drive Excel; a photo with no local blob and no `odId` is matched to a same-name file in the survey's photos folder or marked `odLost` after סיום סקר (`noBlob`, 1.257.1) so finish never waits forever; the survey index is read+written whole, so two devices writing at once can drop an entry (1.263): `discover` clears `odIndexKey` of a local survey missing from the index (re-written that round), `findLost(id)` finds a survey's `נתוני סקר.json` in Drive by id (fullText) and puts it back (used by `healLost` in wl-same.js at startup and `openRow`); a local copy with `odFolderId` but no `odDataId` adopts the folder's `נתוני סקר.json` and merges before any upload (`adoptData`, 1.266: a stale copy used to overwrite the finished survey in the cloud), `discover` sets `odDataId` from the index; safety "סיום סקר" uploads ONLY the PDF to the report folders, no Excel (1.279, ori: `uploadReport(s, {pdf:true, noXl:true})`; the Excel goes up only from the export-tab button "⬆ העלה אקסל לענן"); construction "סיום סקר" = `uploadMarks` (photos upload once, only new/redrawn ones again): the marks DXF is updated in place every time (1.276, `s.odMarksId` + exact-name copies anywhere, a copy re-saved by BricsCAD (not our AC1009 header, `ourDxf`) is never overwritten, new file only when none exists); `updateMarks(id)` = export-tab button "🔄 עדכן רק את קובץ הסימונים" without photos/finish |
| annotate.js | Annotate, BackGuard | photo markup editor (strokes, brightness, optional ⬇ download button `opts.onDownload`); Android back handling |
| print.js | ReportPrint | safety report PDF, photo appendix pages, fonts |
| camera.js | Camera | in-app camera |
| reports.js | Reports | pines summary Excel, share map HTML, managers report |
| importer.js | Importer | import old safety Excels (+ photos from same-name PDF) |
| construction-data.js | ConstructionData | tables generated from the construction template (don't hand-edit) |
| construction.js | Construction | construction survey fields/formulas, fill template, `siteText` = B7/PDF address line, street may hold 2 lines (1.265: B7 wraps, rows 8-9 = 24pt, page-1 tree rows 11.75 so the signature stays on page 1), BF:BK photo appendix, row insertion, Yaala Excel, designation sync with Drive Excel |
| construction-pdf.js | ConstructionPdf | full construction PDF in-app |
| dwgplan.js | Plan | DWG/DXF read (libredwg wasm, lazy), ITM coords, Hebrew text order by final letters not font (`hebOrder`/`hebLgs`, 1.273: a text with no evidence follows the drawing's majority; used by planview/plangl/planpdf at draw time so stored plans are fixed too), DIMENSION (*D block), SPLINE (`splinePts`), LEADER, WIPEOUT hides what was drawn before it inside its outline (1.273, geometry v7 = `GEOM_V` in app-plan.js re-reads stored plans), surveyor trees (`TREE_BLOCK_RE`: M2801, ATS/ETZ, symb-60 (1.274), tree/עץ), statuses, DXF markup; place a plan by 2 points with real coords (1.274, `plan.geo` = file coords → ITM similarity, `geoSync(p, g)` brings the stored geometry to it in `planGeom`/`openDocPlan` (also after re-read / on the other device), `geoTransform`, `tableXY` = coords of a named point from the drawing's own point table); `workArea`/`workView` = the plan's working area (largest point cluster, ignores far sheets in the same model, keeps nearby pieces of a long line; recomputed on open for old stored geometry) |
| planformats.js | PlanFormats | DXF / PDF (any page, `pdfPages` names from bookmarks) / image plans; heavy paper pages (>600k coords) drop duplicate + tiny paths (`paperLite`, `g.lite`), a page image that rendered blank/black (tablet out of memory) is retried smaller or dropped (`blankCanvas`/`blankImage`); `planGeom` in app-plan.js applies both once to plans stored before 1.258.1; `makeClip` = convex clip (lines/fills) shared with plandwf.js; PDF keeps only painted paths (not `re W n` clip frames) clipped to the current clip path (1.259, `g.clip`); `pdfRaster(bytes, page)` = page kept open, `render(box, ppu)` draws just the on-screen rectangle at screen resolution (1.261) |
| plandwf.js | PlanDwf | DWF (ePlot 6 ZIP, own W2D/WHIP! binary reader `readW2d`) and DWFx (XPS fpage + W2X `Units`): a Model sheet goes back to drawing coords (ITM) via descriptor transform + Units, colours/texts kept; output = libredwg-like db for `Plan.extract`; `pages`/`parse(bytes, page)`; clipped to sheet viewports (DWF `(Viewport (Contour))`, DWFx Canvas `Clip`), DWFx paths filled with a `{StaticResource}` ImageBrush = image tiles: not drawn as lines, kept as `g.tiles` (corners in drawing coords; TileMode=Tile origin snapped onto the path) and drawn by `raster(bytes, tiles)` (1.261; DWF W2D images still skipped) (1.259 `g.clip`, 1.261 `g.tilesV`; older stored plans are re-read once in `planGeom`) |
| planview.js | PlanView | the plan screen: tap surveyor tree / empty spot, numbers, areas, renumber; own finger gestures (pan, pinch, two-finger rotate, right-drag rotate) — the map box is CSS-rotated, touches mapped back by `toCont`, trees/numbers drawn upright via `toScr`, north button resets; CAD drawn by PlanGL (WebGL pane `cadPane` under the 2D trees canvas, `glDraw` re-renders live during gestures, falls back to `drawCad` 2D; toggle ⋯ "ציור מהיר", KV `planNoGL`); a new marker that started as an unplaced tree ("עץ הבא" opened from the card) and got another number (typed or "מספר") renumbers THAT tree (`srcOf`/`renumSource`, 1.253.1), no empty leftover; tap hits via grid `hitsNear`, surveyor trees culled by `gridIndex`; ⋯ > "בדיקת ציור" (`drawInfo`, `diag`: mode, paths in view, draw errors) + reload plan geometry from Drive; "✋ הזזה" mode `pan` (1.259): taps add/select nothing; sharp raster layer `ctx.raster` (1.261, `sharpNow`): after each move renders the visible rectangle (PDF page / DWFx image tiles) as an imageOverlay in tilePane under the CAD lines, plus `overview()` for far zoom; ⋯ > "מיקום לפי 2 נקודות עם נ"צ" (non-paper plans, `geoBox`/`geoTap`/`geoApply`, 1.274): tap snaps to the nearest named surveyor point, coords prefilled from the drawing's table, marks/areas on the plan move with it, screen reopens in ITM (aerial, GPS); paper plans keep `p.cal` (`paperBox`); נ.צ mode: tap shows ITM + Google lat/lon, typed coordinate (`goCoord` → `Plan.parseCoord` in dwgplan.js: ITM, decimal lat/lon, DMS, Google Maps link) marks and centres the point |
| planpdf.js | PlanPdf | plan screen "PDF" button: sharp PDF of the measurement to send. Default (ori, 1.249): ONE page of what is on screen (`view`), or of a rectangle dragged on the map (1.250, `pickPdfRect` in planview.js → `planBox`) or of all trees (`one`), page size automatic (`layout`: detail of 1:500, page grows with the area up to 4 m, info strip scales with `--z`), size/MB shown before (`estimate`); "דפים להדפסה" = A3/A4 sheets at a chosen scale only where trees are (`tile`: greedy chain along long lines vs fixed grid, fewer wins), key-map page, north arrow, scale bar, legend by designation, location inset. CAD lines/fills/texts, trees and numbers are vector (`drawMap` via `PdfVec.fromHtml` `onPage`), aerial = map tiles embedded as-is with a per-tile affine (Mercator→ITM); a big page (long line, 1:4000) gets a general aerial plus sharp z≤19 tiles only around the drawing/trees (`detailOf`, ≤800 tiles, 1.264). Prefs in KV `planPdf` |
| plangl.js | PlanGL | WebGL renderer for DWG/DXF geometry: lines (dash in shader), fills (stencil even-odd), texts as SDF atlas (prepared once, cached in photos store `planprep:<planId>`) |
| planworker.js | (worker) | parses DWG/DXF/DWF/DWFx (1.274.1) off the main thread (importScripts jszip + planformats.js + dwgplan.js + plandwf.js); used by `Plan.parseFileBg(file, page)` |
| pdfvec.js | PdfVec | vector PDF from HTML pages (pdf-lib + fontkit) used by all PDFs; in-app PDF viewer. Browsers round thin borders to 1px, so a page sets `--pdf-bw` (e.g. 0.3pt) for the exact PDF line width. `opts.onPage({page, el, k, H, doc, text})` lets a caller draw vectors on each page; `text` writes a line in any angle with Hebrew/latin font runs (`visual` = logical→visual order). Table rule (ori): only the outer frame is bold (1.5pt), inner lines thin — print.js `tableLines`/`gridLines`, construction-pdf.js CSS |
| quotes.js / quote-print.js / quotes-ui.js | Quotes / QuotePrint / QuotesUI | price quotes from Word templates (template/quotes/*.dotx): parse/build docx, PDF, screens; quote documents + measurements (1.267, `docsCard`: `q.docs` via `ListDocs.section`, Drive `<year>/<type>/מסמכים/<quote name>`, plan files open in the plan screen via `openDocPlan`; duplicate copies docs with new ids `copyDocs`) |
| cadlink.js | CadLink | BricsCAD sync via tsv files + `oritrees://` link (desktop helper in tools/bricscad) |
| listdocs.js | ListDocs | documents per work list (entry permits…) and per survey (`s.docs`, 1.260: `section(l, save, others, {dir, of, hint, empty, drop, askName})`), blobs in KV `wlDoc:<id>`, viewer, ⬇ download per row, Drive sync; `add(l, files, save, names)` (1.275); kind `plan` (DWG/DXF/DWF/DWFx) + section `opts.openPlan(d, blob)` (row opens the plan screen, 📐 on PDF/image rows) and `opts.onDelete` (1.267, quotes) |
| threats.js | Threats | (1.275) forest-officer dangerous-tree form (THREATS method) for a safety-survey tree: official form text (`FAILS` stage B, `PFAIL`/`ENV`/`HIT` stage C, `RISK` stage D, `TREAT` stage E), `risk(f)` = failure×environment×hit (env one level up with `f.envUp`), `value(f,t)` = replacement value via `Construction.compute`, species matched to the construction list by `matchSpecies` (exact, else word prefixes + `GENUS` synonyms); value row without diameter/root zone, value 0 when none; page 1 empty fields = "-"; signature never moves to a new page (shrinks, 1.275.1), `build`/`pdf` = landscape pages auto-paginated by measuring (`paginate`, table header repeated, stage-B category rowspan per page), red frames on what is marked (`.mk`), Jerusalem page 1 "תנאים למתן היתר כריתה" only when `f.region==='jlm'`, photo appendix on letterhead (2 or 4 per page). Logos in template/threats/ |
| roads.js | Roads | offline road routing (Israel road network from tools/build-roads.py): drive-time table, route line |
| offmap.js | OffMap | offline Israel base map (PMTiles from tools/build-basemap.sh), download in Settings, under every map |
| mapextras.js | MapExtras | route map extras: free search, parking layer, own spots |
| skills.js | Skills | per-job rules ("כישורים לעבודות"), e.g. ירושלים כללי, work supervisor colors; `rule(l,k)` falls back to the seed for a rule a saved skill lacks (how new rules reach devices) |

Vendor (don't edit): `vendor/` jszip, pdf-lib, fontkit, leaflet, proj4; lazy-loaded
`vendor/libredwg` (11MB) and `vendor/pdfjs` (own cache `tree-survey-readers-1` in sw.js).
`template/layout.json` is generated by `tools/extract_layout.py`.

## App screens (shared global scope, in load order)
| File | What's in it |
|---|---|
| app-base.js | helpers (`h`, `$`, `toast`, `busy`, `icon`, `uid`), state (`cur`, `tab`, `curTreeId`, settings, suggestions, `saveNow`), navigation `route()`/`go()`, clear-X on inputs |
| app-home.js | `renderHome` (survey cards, filters, offHome), `renderHealth` (backup check), power button, map accuracy for coordinates |
| app-plan.js | load/switch DWG plans of a construction survey; `openPlan(focusId, planId)` opens any plan file without changing the main one (Proxy of `cur` with that `plan`) (screen itself: planview.js); multi-page PDF/DWF/DWFx: on load the first page with lines opens (no page question, 1.262) and the other pages load in the background one by one (`bgPages` → `loadPage(sid, p, k)`, dedup per page, live survey re-fetched each step, failed pages kept in owner `p.pageBad`; also started by `openPlan` for older files and at app start for every unfinished survey whose file is on the device (`bgAllPages`, from app.js, 1.274.2), only after the opened page is ready; a file >25MB (`BG_BIG`) starts each page only at a quiet moment (`bgQuiet`: 15 s without touch, no camera/markup), 1.274.1: 70MB DWFx froze the tablet; `planGeom` re-reads an old-version plan only when its format changed (DWG/DXF `GEOM_V`, DWF/DWFx `DWF_V`)); each page = own plan (`p.page`, `p.pageNames`, extra pages point to the first page's stored file `p.src`, `planBlob`), `planRaster(p, g)` builds `ctx.raster` from the stored file (DWFx overview cached in photos store `planovr:<id>`); not-yet-loaded pages listed in the plan-screen title (`planChoices(plan)` → `pg:<id>:<k>` → `planPage`); 1.259: a multi-page file is ONE row in survey details (`planGroups`/`groupLabel`/`removeGroup`, group key `p.src || p.id`), the plan-screen title lists the open file's pages first, then other files one row each; Android picker has no `accept` filter (unknown MIME greyed DWG/DWF/DWFx out); `openDocPlan(d, blob, save, page)` = a measurement that is a document (price quote, 1.267): geom cached `plan:qd-<doc>-<page>`, pages in `d.pages`, marked trees/areas in `d.trees`/`d.planPolys`/`d.planBound`, PlanView gets a small survey-like object; `dropDocPlan(d)` clears the cache |
| app-cloud.js | `renderCloud` (cloud/archive search), construction Excel copies (Drive/Desktop), Drive archive index, `browseDrive` (Drive folder browser: back/forward, up to parent, clickable path; the box filters this folder live, 🔍/Enter = name search in all its subfolders (`deep` → `OD.searchName`, kept only under the current folder via `driveChain`, 1.268); used by `pickDriveFolder`, the cloud search screen and the link-previous-survey dialog `openRow` in wl-assign.js; `archCard` = archive file card; archive search = `gdArchive` + extra folders `archiveRoots`/`archiveMore` (KV `gdArchiveMore`, default the app's own "סקרי עצים" folder, edited in Settings, 1.256) → `OD.searchExcel` takes several roots), `renderImport` (old Excels) |
| app-summary.js | `renderSummary` (pines across surveys, share map; 1.272: surveys linked to a pines row always in, one group named after the list, file title/folder = list name/project), `saveSummaryToCloud(list, name, blob, proj)`, planned surveys from Drive json |
| app-survey.js | `renderSurvey` (frame, tabs), `renderDetails` (street = auto-grow textarea, max 2 lines, `streetArea`; `s.site` stays one line), `newSurvey`; `surveyDocs` = this survey's own documents card, all survey types (cutting opinions etc., name asked on add, Drive: survey folder/מסמכים) + list docs button; `threatsCard()` (app-threats.js) for safety surveys |
| app-join.js | (1.253) survey details card "🏫 מוסדות נוספים": collect trees from other institutions' surveys (same address first) into this survey, per institution `pines` (pine details only: `t.ref`+`refPines=false` → pines summary, not the report) or `all` (trees+photos); copies marked `t.joinFrom`, numbers shifted after this survey's max (`s.joins[].shift`), 🔄 re-copy; pines Excel shows original number + institution (reports.js `pineLines`), `listPines` skips joined sources |
| app-trees.js | `renderTrees`, `renderTreeList`, species/genus/plural helpers, add/delete/duplicate/insert-after, multi-select; tree numbers: `newNum`, repeat survey `keepNums` (only when trees came from the previous survey, `markPainted` → `t.fromPrev`; only their old תקין numbers stay reserved, `heldOk` in core.js) |
| app-editor.js | `renderEditor` (tree card: species, notes, urgency, designation…), per-pine popup; grey copied values (1.254): `ghostCopy`/`ghostInput`/`isGhost` = value kept in data and shown grey (`o.ghost`), tap empties the field to type, leaving it empty restores; changing urgency clears grey notes (1.254.2); once something is written in a field (typing or chip) `ghostDrop` ends its grey state for good, so a later tap never empties it (1.267.1) (pine ⧉ copy, and `copySurvey` in app-home.js for species/notes/measures/pines from a previous survey) |
| app-photos.js | tree GPS (`renderGps`, `pickOnMap`), `renderPhotos`, capture, markup, move photo between trees; photo download (1.251): `downloadPhotos([{t,p}])` = one jpg or ZIP (`tree_<num>_<k>.jpg`), tree photo pick bar `photoPickBar`, editor ⬇ button (`Annotate` `opts.onDownload`), tree list pick bar "⬇ תמונות" in app-trees.js |
| app-threats.js | (1.275) THREATS form UI, safety surveys only: `threatsCard` in survey details (list + new form → `thrPickTree`), screen `#/s/<id>/threats/t/<treeId>` (`renderThreats`, dispatched from `renderSurvey`), one form per tree in `s.threats[]` (`thrNew` prefills from survey/tree + KV `thrLast` = surveyor/owner/planting place only; מיקום העץ is per tree and never carried, grey notes from a previous survey (`isGhost`) don't pick a treatment, 1.275.2); photos `f.photos[{t,p,cap}]`: taken in the form go into the form's tree (`thrShoot` via `takePhotos`, gallery via `addPhoto`), or picked from any tree (`thrPickPhotos`); `thrPreview` = HTML preview + PDF download/share/save to survey docs (`ListDocs.add`, replaces the previous one `f.docId`) |
| app-export.js | `renderExport`, `renderConstructionExport`, `buildReport`/`buildPdf`/ZIP/DXF, Yaala, approval letter, `viewPdf`, combined PDF, `renderMultiSend`; list-wide pines file (1.272): `pinesGroups(s)` = one `listPines(L)` per list the survey belongs to (opened from it OR linked to a row `r.sid`, so a survey opened from "כללי ירושלים" and linked to a pines-list row counts there; a survey linked to a pines row always enters, zero pines = "אין אורנים"), `uploadPines` saves each in the list's project folder |
| app-settings.js | `renderSettings` (lists, Telegram, Drive, camera, tablet memory card `memCard`, backup/restore); `renderWelcome` (1.255): a never-connected device (public site) shows ONLY a Drive sign-in screen, `appLocked` in app-base.js gates `route()`, decided by `lockCheck` in app.js (KV `appUnlocked`; devices with data/connection never lock) |
| app.js | `APP_VERSION`, `window.App` (API used by sync/cadlink/worklists), startup, one-time list migrations, SW update check. Loaded last |

## Work lists (shared global scope, in load order)
| File | What's in it |
|---|---|
| wl-base.js | long-press marker drag, storage + Drive sync of lists, reading Excel/CSV |
| wl-open.js | previous survey lookup, open survey from a row |
| wl-same.js | same institution in several lists (mirror; a hand-edited table cell asks before copying to the other lists, 1.253), pines rows (`pinesRow`; 1.270 "ריכוז אורנים בכל הסקרים של הרשימה" `pinesAllOn` = list `l.pinesAll` over skill rule `pinesAll` (on in ירושלים כללי), `pinesAllBox` in list screen + אורנים ומפות, `pinesAllApply` turns it on in open surveys), שכונה, folder/colors per work supervisor, kabat as sub-list on the route map (1.269: `kabatSubsOn`/`kabatRule` = skill rule `kabatSubs`/`kabatNum`, without a skill like `kabatOn`, 1.270.1), institution status, split rows with several codes; automatic survey writes (`hoodToSurveys`, `kabatToSurveys`, `linkTwins`; 1.278: `linkTwinsNow` sets `s.kabatProj`/`s.kabat` at once when a twin row is in a kabat list, and "סיום סקר" calls `WorkLists.kabatSync(s)` first, so a pines/new-list survey's copy never lands in `project / שכונה` without the kabat) save with `DB.putSurvey(s, false)` so `updated` stays and a finished survey does not come back to home (1.271.1); `linkTwins` also saves pinesMode and, for a finished survey, re-uploads the pines files of its lists (1.272; same after "שמור שיוך" in wl-assign.js) |
| wl-assign.js | add institution by hand, assign survey to lists/project/שכונה, link rows to previous-year surveys; `openRow` ("פתח סקר" from table/map) → `openFromPrev` straight from the downloaded previous survey, also a same-institution row's in another list (`peerPrev`, 1.257); search dialog only without one |
| wl-screens.js | `render`, `renderLists`, `renderSetup`, `renderList`, `importFile` |
| wl-prev.js | previous-surveys manager of a list (auto link, approve+download), background pre-download (`prevAuto`, pill; failures kept in `pre.fail`/`pre.why` → red pill with reason + retry/connect, row badge "⚠ לא ירד" via `prevState` in wl-assign.js; Excel without photos via Drive byte ranges `zipLite`/`prevLite`, photos from the same-name PDF; per-row "📷 תמונות מהאקסל" = full Excel), cleanup of downloads no row needs (`prevCleanup`/`prevStorage`), managers report |
| wl-pdf.js | one PDF for several surveys, send several by mail, managers report (`combinedPdfDialog`: 1.277 all list rows, filter + sort by any column inside the dialog (kabat, hood…), table filter as start, files in dialog order; "📊 דוח מנהלים" = same dialog with only the managers report ticked, `filesDialog` in wl-screens.js; `buildManagersReport(l, say, ids)` keeps the ids order); `moveInRoute`/`rnumInput` (route position, `inSeq` = part of the route: one kabat) |
| wl-geo.js | geocoding, stop order, drive times (OSRM / offline Roads), map tiles warmup |
| wl-route.js | `renderRoute` (route map screen; one select "👷 עובדים על מפקח עבודה" (or "🔢 מספרי סדר על" when the list has no supervisors, 1.280.1) = whole list / a kabat sub-list (`host.numKabat`) / a secondary list (`host.numList`), numbers+auto order only on the chosen one, every other kabat shown like a secondary list in its kabat color with its own near box (`OTHS`, 1.269); ori: kabat sub-lists ONLY here, no chips/tables elsewhere (1.270.2), pins, numbers, nearby stops; secondary-list institutions within `SAME_M` join a stop's pin, within `CLOSE_M` are listed in its popup as "צמודים") |
| worklists.js | file drag-drop, list skill, `WorkLists` API. Loaded last of the wl files |

## Where to look for common asks
- Tree list → app-trees.js; tree card → app-editor.js.
- Excel output: safety → excel.js (+ core.js slots); construction → construction.js.
- PDF look → print.js (safety), construction-pdf.js, quote-print.js; all go through pdfvec.js.
- Drive folders / file names → sync.js (folder layout) + gdrive.js (API).
- Phone↔tablet sync conflicts → sync.js "סנכרון בין מכשירים".
- Export / PDF / mail buttons → app-export.js. Settings screen → app-settings.js.
- Route map / pins / parking → wl-route.js + wl-geo.js + mapextras.js.
- Offline / update problems → sw.js + app.js + tools/offline-test.js.
- Tablet storage: finished surveys free full photos (`cleanupOld` app-home.js → `Sync.freeLocal`); pre-downloaded previous surveys (KV `wlPrev*`, index `wlPrevIdx`) → `prevCleanup` in wl-prev.js.
