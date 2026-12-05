# معمارية ميدان

## الطبقات
| الطبقة | الملفات | المسؤولية |
|---|---|---|
| الواجهة والنواة | `src/app.js` + `src/index.src.html` | العرض الآمن (`html```)، الجلسات والدخول، الفرق والمعدات، الوثائق، الإعدادات، اللغة والسمات |
| وحدات الميزات | `src/modules/*.js` | تُدمج عند البناء داخل نطاق التطبيق نفسه (علامة `/*MODULES*/`) بترتيب الاسم |
| — محرك المعاملات | `10-flow-core.js` | المراحل، بوابة الرخصة، التوجيه حسب الدور، التنسيق الجغرافي، الكلاستر، الجدولة |
| — الواجهات | `20-flow-views.js` | دورة المعاملات، خريطة الكلاستر، مركز التنسيق، البلاغات، بطاقات الفريق، البيانات التجريبية |
| التخزين | المتصفح · Google Sheets/Drive · الخادم | يُختار من الإعدادات ← التخزين والربط |
| الخادم (اختياري) | `server/` | Cloud Run: جلسات HttpOnly، OTP، Firestore، Cloud Storage، دخول Google، Webhook للـ ERP، وسيط الذكاء الاصطناعي |
| البناء | `scripts/build.py` | ملف HTML واحد مع بصمة CSP للسكربت |

## الأدوار والنطاق (`src/modules/05-roles.js`)
| الدور | يرى | يعدّل |
|---|---|---|
| مدير العمليات | كل المنصة والمواقع والفرق | يرسل التنبيهات والتنسيق فقط |
| مدير المنصة | الكل | الكل: المستخدمون، الإعدادات، البيانات |
| مدير المشروع | مكاتبه/مشاريعه (أو الكل إن لم يُقيَّد) | المكاتب والفرق والمشاريع، نقل الأفراد بين الفرق والفرق بين المكاتب، الكروت والتأهيل، التصاريح |
| المهندس المسؤول | فرقه (يُربط تلقائياً بالإقامة/الجوال/الاسم كمهندس للفرقة) | إعدادات فرقه، الكروت، التصاريح، النقل بين فرقه |
| المراقب | فرقته (كمراقب لها) | بيانات العمال والإقامات والكروت وTUV والرخص |
- كل إجراء يمر بفحصين: الصلاحية (`ACT_RULES`) ثم أن الفرقة/المعاملة/الموظف داخل شجرة المستخدم.
- **على الخادم** (`guardState` في `server/index.js`): يُرفض أي تعديل لفرقة خارج نطاق المهندس/المراقب، أو للإعدادات والهيكل لغير مدير المشروع/المنصة، ومدير العمليات لا يغيّر إلا التنبيهات.
- في النسخة المستقلة (بلا خادم) الفحص داخل المتصفح فقط؛ للإلزام الكامل استخدم الخادم.

## دورة المعاملة الميدانية
```
مجدولة → بوابة الرخصة → تأمين السلامة → الحفر → الكهرباء → الردم والأسفلت → مختبر URS → الاستشاري PDC → مركز المشاريع RIPC → مغلقة
```
- **بوابة الرخصة:** لا تنفيذ دون صورة الرخصة أو التعهد. تجاوز المهندس مسموح بمبرر وموعد إرفاق (≤ 3 أيام)، ويُبلَّغ مشرف التصاريح ويُنبَّه عند التأخر.
- **السلامة:** للحفر المفتوح؛ طلب توريد الصبات (خرسانية/بلاستيكية) وإنارة LED مع رابط ملاحة، وفحص HSE لبطاقات المراقب والعمالة (الإقامة، الأمن الصناعي، TUV، الرخصة).
- **بعد الحفر:** تنبيه مهندس الكهرباء ← يحوّله لمراقبي الكهرباء. **بعد تمديد الكابل:** تنبيه مهندس الأسفلت للتنفيذ بالتوالي.
- **المعادات:** راسب المختبر ← الأسفلت؛ إعادة الاستشاري ← 60 يوماً جديدة؛ إعادة المركز ← الاستشاري أولاً.
- كل تنبيه يحمل رقم الأساس والمعاملة والرخصة وتاريخ انتهائها والأيام المتبقية.

## التنسيق الجغرافي
- **الجيران:** نفس الحي أو المحطة أو المخطط أو القطعة، أو ضمن 2 كم / 5 كم (قابلة للتعديل في `settings.flow`).
- **قبل التنفيذ بيوم (مجدول تلقائياً عند الدخول وكل يوم):** تنبيه لقسم الرخص (م. عبدالله السيد) ومشرف التصاريح (علي الجدع)، وإذا وُجدت معاملات قريبة فتنبيه موحّد لمهندسي المدني والكهرباء ← تحويل للمراقبين لتنسيق واحد.
- **الكلاستر:** تجميع بالربط الأحادي ضمن 1/2/5 كم أو نفس المحطة/المخطط، مع تقدير الزيارات الموفّرة (توريد وإزالة السلامة، فحص HSE، زيارة المراقب، تعبئة الأسفلت).

## نموذج البيانات (إضافات)
- `jobs[]` بـ `flow:true`: `kind, office, baseNo, txNo, permit, permitType, permitExp, district, station, plan, plot, lat, lng, lengthM, stage, gate, safety, pdc, alerts, log`
- `roster[]`: `role, name, phone, offices[]` — جدول المسؤوليات والتوجيه
- `inbox[]`: التنبيهات الموجّهة (`to[]` بالاسم والجوال، `fwdRole`، `st: new|fwd|done`)
- `reports[]`: البلاغات والمعادات بمهلها
- `settings.google.jobFolders`: مجلد Drive لكل معاملة باسم `الأساس - المعاملة - الرخصة` داخل مجلد «المعاملات»

## الذكاء الاصطناعي
مزودون متوافقون مع OpenAI (OpenRouter، Groq، Gemini، DeepSeek، 9Router) بترتيب احتياطي؛ وعلى الخادم تبقى المفاتيح في Secret Manager. عند عدم توفر مزود يعمل تحليل محلي.

## Documented approval system (v8)
- `src/modules/03-riyadh.js`: 175 Riyadh districts grouped by area, plus approximate centres. They feed a searchable `combo` field (input + datalist). Districts users add are kept in `DB.lists.districts`.
- `src/modules/30-docsys.js`:
  - **Unified ID:** `CAT-YY-XXXX`, where CAT is C civil/802, M meters/402·801, F LV/MV faults, P33 pilot cables, or X emergencies.
  - **Work-order and SAP numbers** are recorded on every transaction.
  - **One permit-status rule** for every chip and report:
    - expired = black
    - under 5 days = red
    - under 14 days = amber
    - otherwise green
  - The scheduler sends a yellow-zone alert once a permit is under 14 days, and red alerts daily from under 5 days.
  - **Critical-permits report** (`permits` view): the top 10 permits nearest to expiry, the 60-day closure rule, and visual-evidence status. It can be printed.
  - **Stage photos:** finishing the civil, electrical or asphalt stage requires a photo. The photo is geo-tagged and renamed `ID_STAGE_YYYYMMDD_SAP.ext`.
  - **QA checklist:** location, length, permit and its attachment, WO, SAP, and geo-tagged stage photos. It must be approved («اعتماد الجودة») before a file moves from the lab to PDC.
  - **Kanban drag and drop:** elements use `data-drag` / `data-drop`. A flow ticket can only be dropped on the next stage. Task columns map to the start / hold / resume / close actions.

## Occupational health & safety (v9)
`src/modules/40-hse.js` condenses the supplied SEC documents into a knowledge base:
- DHSEM 01-012 (distribution safety rules)
- DHSEM 01-002 (safety documents, durations and authority)
- the Golden Rules
- the LV work-permit training
- the Contractor Team Work Form

It feeds the following features:
- **Recommendations per transaction:** required safety documents, PTW duration authority (120-day maximum), team authorization gaps, excavation depth, heat season, cranes, and library items.
- **Site checklist before HSE approval:** EXC items plus library site items; every item is mandatory.
- **Three bilingual generators (Arabic/English):** the Contractor Team Work Form (same layout as the SEC form), the Safe Work Procedure (JSP), and the Risk Assessment (5×5 matrix with residual risk).
- **Procedure / risk-assessment analyser:**
  - Accepts .docx, text-based PDF, txt, xlsx, or pasted text.
  - Runs a local keyword analysis, plus the AI provider (FreeLLMAPI first) when one is configured. The AI returns JSON.
  - The user picks the items to keep, and they are stored in `DB.hseLib[workType]`.
- **Employee authorization:** `authCat` / `authType` / `authNo` fields, plus the «بطاقة التأهيل» card with its expiry date.

## Need-to-know access (v10)
- **Server (`server/index.js`)**
  - `viewState`: a scoped user (engineer, supervisor, scoped project manager, viewer) receives only their crews, and the transactions, employees, documents and reports of those crews. The HR roster is never sent to them.
  - `mergeState`: when such a user saves, everything hidden from them is put back exactly as it was stored.
  - `guardJobs`: a transaction is edited only by those who own it now:
    - its crew is in their tree;
    - for an electrical engineer, it is assigned to them (`elecEng`);
    - or they hold an approved, time-limited grant.
    - Anyone else may only add their own access request. Only the project manager or the platform admin can grant access.
  - `guardEmployees`: an engineer or supervisor edits only the cards of people in their own crews.
  - New role `hr` (إدارة الموارد البشرية): sees every card and edits only employees, documents and lists.
- **Client (`src/modules/50-access.js`)**
  - Team cards are visible to the platform admin, operations manager, HR, project manager, and each engineer for his own crews only.
  - An engineer edits the cards of the supervisor and the people under him, never another engineer's card.
  - Moving a person to another engineer's crew records `xfer` on the person, and the renewal / file-update right moves with them.
  - Supervisors are labelled `مراقب <trade> <n> · مكتب <office>` in place of the iqama.
  - Contacts (iqama, phone, WhatsApp) are shown only on «بيانات التواصل». The reveal is audited.
  - Equipment, cars and dynas are hidden behind «إظهار المعدات»; the choice is remembered on the device.
  - In demo mode, a role switcher lets you try each permission level.

## Field documentation (v11) — `src/modules/60-field.js`
- **Uploads:** new field type `files` (multiple; images, PDF, Word, Excel). `flAttachMany` geo-tags images and names each file `ID_STAGE_DATE_SAP.ext`.
- **Pledge:** every stage move or closing of a transaction asks for «أتعهد» (`PLEDGE_FIELD`), logged with the user's name.
- **Leaving the site:** at least 5 photos, a confirmation that the open site is secured, and the pledge.
- **Returns:**
  - Lab report number and test type, consultant and reviewer name, and reason of return or failure. The report and photos are attached.
  - Can link finished transactions too. By default, lab, 940 and violation returns send the transaction back to asphalt & repairs.
- **Fonts:** three per-device choices (IBM Plex Sans Arabic, Tajawal, Cairo), set from Settings.
- **Team cards:** the header shows the full three-part name, with the status badge under it.
- **Task details:** selecting a task card scrolls its details into view.

## Assignment, supply control and quantities (v12) — `src/modules/70-supply.js`
- **Assignment:** `assignWatch` runs on every save. When a task or transaction's crew changes, the crew engineer, the supervisor and the project manager are notified that this crew is authorised to finish the work. The crew acknowledges with «استلام الإسناد».
- **Supply chain:** safety & lighting, backfill, sand, subbase, concrete, asphalt and waste removal.
  - The supervisor requests.
  - The engineer or project manager approves and links a registered supplier (number / PO).
  - The supervisor receives on site with the receipt photo, the delivered quantity and a pledge.
  - A variance above the tolerance alerts the project manager and the admin. The approver then matches and closes.
  - The server refuses approvals by a supervisor, and supplier-registry edits by anyone but the engineer, project manager or admin.
- **Quantities:** `qtyEstimate` computes backfill, sand, subbase, concrete, asphalt tonnage and waste from each transaction's length (and its width and depth, or the defaults). The parameters are under Settings → «معاملات الحساب». The defaults are approximate and must be checked against the unified contract.
- **Sortable lists:** a drag handle (mouse and touch via pointer events, plus arrow keys) replaces the ▲▼ buttons for tasks, AI providers and logos.

## New transaction from the permit PDF (v13)
- «+ معاملة ميدانية» first asks for the permit file (optional).
- **Extraction:** `pdfText` (40-hse.js) reads text PDFs: Flate / ASCII85 streams, literal and hex strings, and per-font ToUnicode CMaps, so embedded Arabic fonts are read.
- **Parsing:** `permitParse` fills these fields when present:
  - permit number, expiry and start dates (gregorian only);
  - base, transaction, work-order and SAP numbers;
  - district, length, width and depth, coordinates;
  - permit type (normal / emergency) and work type.
- **AI:** fills only the missing fields, when a provider is configured.
- **Review and attach:** the user reviews and edits the filled form. The file is attached as the transaction's «تصريح», which satisfies the permit gate.
- **Limit:** scanned permits carry no text. The user enters the data, and the file is still attached.

## Phase 17 · Global search (`src/modules/80-search.js`)
- **Who:** `SEARCH_ROLES = pm, admin, hr` → `canSearch()`. Other roles never see the menu item, the mobile-bar button or the boxes; `render()` sends them back to `dash` if they reach `#search`.
- **Where:** main menu item «البحث الشامل» (first in «القيادة»), magnifier in the mobile bar, `Ctrl+K`, and a compact `searchBox(true)` on crews, equipment register and team cards.
- **Index (`searchIndex`)**: crew people (engineer, supervisor, workers — merged across crews by empId/iqama), units (supervisor car, equipment, dynas: `code`, new `regNo` = رقم الاستمارة, `vin`, driver iqama/name, model) and employees not already listed. Built from the already role-scoped data (`crewsV`, `empInScope`).
- **Matching (`srchHit`)**: ignores spaces/dashes/dots, Arabic-Indic digits = Latin digits, Saudi plate letters mapped to Latin (`PLATE_AR`). Each result says which field matched.
- **Results:** «في سجل المعدات» (sets `UI.eqQ`), «فتح الفرقة» (one button per crew), «البطاقة» (sets `UI.cardQ`).
- **Data:** units gain `regNo` (unit form + supervisor-car form); the equipment-register filter also matches `regNo`/`vin`/driver iqama.
- Test: `test/v17.py`.

## Phase 18 · Qualifications & branch structure (`src/modules/90-quals.js`)
- **Import:** `scripts/import_certs.py <Employee_Certificates.xlsx> private/certs.json` reads the HSE workbook (sheets الاساس / الإعمار / NG for courses + TUV, «C5, C6, A5 …» for SEC authorization cards, «Mobile Phone Receving Form»). `scripts/build.py --preload=private/employees.json --certs=private/certs.json private/…html` injects it as `PRELOAD_CERTS` — **private builds only**; `private/` is git-ignored (iqama numbers).
- **Merge (`certsMigrate`)**: by iqama into `DB.employees` (new people are added), once per workbook date (`DB.certsGen`). Keeps files attached in the platform when the attached certificate is the newer one. Called after every load (`let DB`, demo exit, cloud load, Sheets restore).
- **Employee fields:** `certs[{code, exp, src, fileId?}]`, `auth{type A5|C5, level, net, permits, cardBranch, card, locks, en, site}`, `folder` (Drive folder), `phoneForm`, `nat`, `company`.
- **Status:** `certState` — منتهية (<0 days), قريبة (≤ `CERT_SOON`=60), سارية. Groups: safety / tech / tuv (`certGroup`).
- **View «الشهادات والتأهيل» (`quals`)**: KPI filters, type/company/course filters, search (name, iqama, emp no., lock no.), paged table, detail per employee (groups, SEC card, Drive folder link, renew/upload per certificate, add course), CSV export, «إرسال التنبيهات الآن». Visible to `canSeeCards()` roles; editing via `cardEditable`.
- **Alerts:** `certAlerts` feeds `smartAlerts` (people linked to crews); `certTick` (daily, from `flTick`) notifies each crew's engineer + supervisor at 60/30/14/7/3/1 days and on expiry, and HR/PM/admin with a daily summary.
- **Team cards:** each card shows a certificate summary button that opens the detail.
- **View «هيكل الفروع والفرق» (`org`)**: branch → PM (projects/users scope) → engineer → supervisor (`supTag`) → technicians/drivers, with open jobs, certificate problems and hold state; search; «إسناد عمل لهذه الفرقة» (`org-assign`). `crewAssignOpts()` labels every crew picker «م. المهندس ← المراقب (التخصص) · الفرقة · N مفتوح».
- **Server:** HR/ops may save `certTick`, `certSumTm`, `certsGen`, `certsImport`.
- Test: `test/v18.py`.

## Phase 19 · Lean AI routing + certificate files from Google Drive
- **Token budget (`server/integrations.js` → `aiChat(messages, { tier, maxTokens })`)**: `aiCompress` (whitespace, repeated lines, oldest turns dropped, system context trimmed to `AI_MAX_CHARS`), `max_tokens` cap (`AI_MAX_TOKENS`), 1-hour answer cache (300 entries), `tier` → FreeLLMAPI `auto:fast` / `auto:smart`. Order: free gateways (`AI_ORDER`) → **Claude last** (`AI_CLAUDE=fallback|smart|off`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`) with prompt caching on the system block. `GET /api/ai/stats` (audit permission): calls, cache hits, characters saved, per-provider count.
- **Client:** `aiContext(q)` sends compact pipe-separated lines instead of JSON and only the crews/jobs the question names (falls back to all); certificate lines only when the question is about certificates. `askAI` uses `fast` (800 tokens) for questions, `smart` (1,500) for reviews.
- **Google Drive (`driveOn/driveList/driveFile`)**: read-only REST adapter following OmniCloud's GoogleDriveAdapter pattern (MIT, no SDK). OAuth refresh token or service-account JWT. Routes: `GET /api/drive/folder?id=` (JSON list) and `GET /api/drive/file?folder=&id=` (stream ≤ 25 MB; file must be a direct child of the folder). Roles admin/ops/pm/hr/eng and only folders of employees visible to the user (`viewState`). Audited.
- **`src/modules/95-drive.js`**: «ملفات المجلد على Google Drive» panel in the certificate detail (server mode with Drive configured). «قراءة التواريخ»: browser `pdfText` → `certExtract` (keyword → expiry date rules, zero tokens) → only if nothing found, `certAiExtract` sends ≤ 2,500 chars of date/keyword lines with `tier: fast, maxTokens: 300`. Suggestions are approved one by one or all; the PDF is attached to each approved certificate.
- Tests: `server/test/ai-drive.test.js`, `test/v19.py` (mock Drive API via `GDRIVE_API_BASE`/`GDRIVE_TOKEN_URL`, honoured only with `NODE_ENV=test`).

## Phase 20 · Real data: Odoo baskets, permits, structure, profile card, trial release
- **Odoo pipeline (`FL_SHEET`, `src/modules/85-sheet.js`)**: stages follow the company Odoo «سلات» — الكشفية → ملحوظات المسح → التصاريح → حفر وتمديد → التنفيذ → التطفيات LV → التطفيات MV → تقرير المختبر → تسليم PAC → كشفية تكاليف فعلية → مغلقة. Jobs carry `pipe:'sheet'`; `flPath` picks the path; the board switches «سلات أودو / مراحل الميدان». `permit` behaves like the licence gate, `digx`/`exec` need site photos like `dig`/`elec`.
- **Import «معاملات أودو» (project.task CSV)**: `sheetRecords` (RFC-4180 parser, extra rows = extra permits, DMS coordinates, office/branch from project) → `sheetPlan` preview → `sheetApply` merges by Odoo id, then transaction no.; re-import moves stages and logs «تحديث من أودو». Fields: `odooId, txNo, baseNo, cert (= work order «txNo-type»), woType, assignEng, prio, notes{survey,site,civil,elec,coord,closure}, permits[], mapUrl`.
- **Import «تصاريح أوامر العمل» (work.order.permission CSV)**: `permRecords` → linked by `cert === work_order_id`, else transaction no., else permit no.; unknown work orders get a job in «التصاريح» flagged `orphan`. Expiry = `date_from + num_of_days`; the permit PDF (base64) is attached as the licence (`j.gate`).
- **Search** (`80-search.js`) also indexes transactions: unified id, transaction no., base no., work order, permit, SADAD, SAP, engineer, district → «فتح المعاملة» / «إسناد فرقة». Notes: `fl-note` (log, newest first).
- **Structure** (`90-quals.js`): `DEPTS` civil/elec/equip/om, `autoDept(job)` (editable per employee: `e.dept`), responsible engineer `e.engName` (else the crew's engineer), `orgDeptPanel` (branch × department table, people per engineer, CSV). A technician/worker can be in one crew only (`workerCrew`).
- **Demo data**: real installs start empty (`realDB`); `demoPurge` removes seeded crews/jobs/people once (copy kept in `localStorage.maydan_backup_before_demo_purge`); demo stays at `#demo`. Tests opt in with `localStorage.maydan_seed=1`.
- **Profile card** (`97-profile.js`): click a name → overlay with photo, data, certificate ring, documents; motion per the design-engineering rules (ease-out, ≤ 320 ms, stagger 45 ms, reduced-motion = fades).
- **Google Drive (local mode)**: existing «Google Sheets + Drive» storage now finds the folder/sheet this app already made for the same Google account (`gwFind`) and offers to restore it on a new device instead of creating a duplicate.
- **PWA**: `public/manifest.webmanifest`, `public/sw.js` (network-first, offline fallback), icons; CSP adds `manifest-src 'self'; worker-src 'self'`.
- **Private build**: `build.py --preload=… --certs=… --sheet=private/transactions.csv --perm=private/permits.csv` (permits without PDFs; PDFs are imported in the app).

## Phase 21 · Work-focused header, dashboard work panel, profile export, staff moves, issuer/receiver support (`src/modules/98-work.js`)
- **Login header**: company + SEC contractor line, «من الكشفية حتى كشفية التكاليف», the 8 work stages, four module tiles (transactions, permits, crews & equipment, safety & qualifications), partner logos, security line. No data before sign-in.
- **Dashboard `dashWork()`**: open transactions per basket (click → board column), unassigned and high-priority counts, permit expiry buckets, per office and per engineer bars.
- **Profile export (`profileExport`)**: choose sections (data, certificates, documents & cards, SEC card, stored files, photo, phone, full iqama for pm/admin/hr) → share sheet with files (Web Share), WhatsApp text, e-mail text, or print/PDF. Buttons on each team card and in the profile card. Audited.
- **Staff moves (`staffMove`, `orgPeople`)**: select one or many people in «هيكل الفروع والفرق» → move department / branch / responsible engineer with a reason; history kept on `e.moves` (last 20). Engineer names filter the list.
- **Support requests (`DB.supportReqs`)**: an engineer short of a permit issuer or receiver asks; PM/admin/engineers are notified; filling it suggests qualified people (SEC authorization data) and notifies the requester; or decline with a reason.

## Phase 22 · Procore gap pass: crew loans, person profile from crew lists, crew dossier, site daily log, formal login (`src/modules/99-crewops.js`)
Gap review against Procore's field modules (Project Management, Quality & Safety, Financials, Analytics, mobile):

| Procore area | Maydan before | Phase 22 |
|---|---|---|
| Daily Log (manpower, equipment, weather, work, delays, photos) | none | `dlog` per crew per day; safety notes notify the crew; last 7 days go into the crew dossier |
| Resource/crew management across projects | move only (permanent) | **loans** `DB.loans` {kind worker/eq/sup, from, to, item, until, st req→on→back / no} |
| Directory / people records visible to the owner's rep | profile from cards page only | every name in a crew (engineer, supervisor, worker, driver) opens the profile; card/cert images in a gallery with full-size view |
| Sharing with consultant / authority | single profile export | **crew dossier**: members, certificates, documents, equipment + registration, card images (resized JPEG), daily logs; iqama masked unless the user opts in (PM/search roles or the crew engineer); share / download / print; audited |
| Observations / incidents | HSE requests on transactions | safety notes in the daily log alert the crew |
| Financials, BIM, tender | out of scope (Odoo stays the system of record for cost) | — |

Loan rules: request by the borrowing crew's supervisor/engineer or PM; approval by the lending crew's engineer or PM/admin (the move happens on approval); return by either engineer or PM/admin; overdue loans raise a dashboard alert and a daily notification (`loanTick`). The server (`guardLoans` + `loanStrip` in `server/index.js`) lets a loan touch a crew outside the user's scope **only** for the loaned item itself, checks every status transition against the acting user's scope, and refuses deleting loan records. Unit test in `server/test/server.test.js`.

Login/header: formal two-pane login (`.hero-formal`): partner logos, platform name, the 8-step transaction cycle, four capability facts and the access notice; primary button in navy. The in-app header overlay is darker and calmer.

Note: form fields must not be named `item` (it collides with `HTMLFormControlsCollection.item()`).
Tests: `test/v22.py` (20 checks).

## Phase 23 · Review pass: follow-up center, one search, slim header, profile files, priorities, contact (`src/modules/86-followup.js`)
- **Follow-up center** (`reports` view, now in 86-followup.js; the old view in 20-flow-views was removed): kinds lab / pdc / ripc / b940 / viol + new **exp** (permit expired on the platform, due = expiry + 60 days, created automatically by `fuSync` from `j.permitExp` / `j.permits[].exp`). Buckets: overdue, ≤7, 8–15, >15 days; filters by status, office, district, kind; group by bucket/district/office/kind; assign a crew; route to a role; call/WhatsApp/Telegram the crew. Import CSV / XLSX / JSON (header aliases in `FU_COLS`, Excel serial dates, coordinates from text or a maps link, duplicate-safe); export XLSX / CSV / JSON (CSV cells guarded against formula injection).
- **Alerts without repeats**: `fuTick` notifies once per threshold (15, 7, 3, 0 days, then weekly when overdue); permit-expiry alerts once at <5 days and weekly after expiry; `inboxPush` merges an open item with the same kind + title + transactions within 24 h (counter ×n) instead of adding a new one. Inbox sorted by priority (`INBOX_PRIO`: permits, gates, reports, HSE first).
- **Work priorities** (`workPriorities` / `prioPanel` on the dashboard): one ranked list across follow-ups, expiring permits, today's unassigned work, overdue loans and pending requests, with open + contact buttons.
- **One search field** (`topSearch` in 80-search.js): in the header on every page; it fills every page filter (`TOPQ_KEYS`), and for PM/admin/HR also shows platform-wide results. Per-page search inputs were removed. Ctrl+K focuses it; navigating to another page clears it.
- **Header**: full header on the first screen after sign-in, then a slim bar (app + company logo + search + theme/language). The logo brings the full header back (`hero-show`).
- **Profile card**: photo upload from the card, a single list of cards + certificates with thumbnail, expiry, status, download, attach/update; "download all"; warning banner for expired / ≤30-day items; call/WhatsApp/Telegram.
- **Certificates from the crews page**: status chip next to every worker and supervisor opens the profile; the certificates registry (`quals`) left the menu and opens from the crews page.
- **Contact** (`contactLinks` in 50-access.js): call (`tel:`), WhatsApp (pre-filled text), Telegram (share with text, or chat by number). Per-device choice in the side menu: WhatsApp app or WhatsApp Web on the computer (`WA_MODE`, localStorage `maydan_wa`).
- Tests: `test/v23.py` (34 checks); older suites updated for the single search field and slim header.

## Phase 24 · Supplier registry, materials & prices, excavation calculator, cluster linking (`88-supply-reg.js`, `87-cluster.js`)
- **Suppliers** (`DB.suppliers`): company, contact, phone, 10-digit commercial registration (`CR_RX`), CR expiry, VAT (15 digits, starts and ends with 3), city, own code, materials and per-material prices, a copy of the CR (file store) and a manual check by the PM/admin. Credibility (`suplTrust`): no CR / expired → red; CR + copy + check → «موثوق» (amber 30 days before expiry). Add, edit, suspend; duplicate CR refused. Server: suppliers stay PM/engineer/admin.
- **Materials & prices**: default prices in `DB.matPrices` (data, not settings, so the PM maintains them — server lets only PM/admin change them); best offer = cheapest active, non-red supplier price.
- **Calculator** (supply → «حاسبة الكميات والتكلفة»): trench (default width/depth from settings) or open cut (`openW`/`openD`); asphalt surface, protection tiles and spoil removal toggles. Quantities: excavation L×W×D; sand L×W×sandT; tiles L×W×concT; subbase L×(W+2·overlap)×subT; asphalt L×(W+2·overlap)×asphT×density; backfill = excavation − sand − tiles − surface layers; backfill/sand/subbase × compaction `comp`; spoil × swell. Priced per line, total + 15 % VAT, Excel export, AI review (falls back to local rule checks), and one click to raise supply requests on a transaction (they go to the normal approval chain).
- **Cluster linking** (`87-cluster.js`): coordination kind per transaction — excavation (802, 804, 402, 360) or electrical (801, 334, faults), switchable. Plan / station / plot numbers are read from the Odoo notes. Pairs of not-yet-dug transactions with the same plan, station, plot or ≤ 350 m apart are listed («تأصيل المعاملات»), notified once per pair (`DB.clPairs`, daily tick), and can be linked: one date, one crew, logged on both and notified. Clusters are split into 21-day batches by survey date with the earliest permit expiry; filters by kind, work-order type and a 21-day cycle; AI search over the notes with a local fallback.
- The daily tick no longer runs for HR, ops and viewers (their saves cannot change transactions).
- Tests: `test/v24.py` (33 checks), server unit test for material prices.

## Phase 25 · Animated header scene (`src/modules/02-scene.js`)
`towerScene()` draws an original SVG scene — lattice transmission towers in perspective with catenary cables — behind the login pane and the full in-app header. Motion is CSS only (slow camera drift via `transform`, current pulses via `stroke-dashoffset`), masked so text stays readable, and stops under `prefers-reduced-motion`. No video file, no network request. The platform name is larger on the login (40–64 px), the full header (26–36 px) and the slim bar (22 px).
