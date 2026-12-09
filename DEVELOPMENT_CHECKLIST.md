# LifeCare — current development checklist (V145)

V145 continues the exact Overnight 31 archive. The local vision model may emit headerless JSON string pairs; validate them through the existing strict name/barcode validator. The real two-row synthetic test remains pending. All overnight features retained.

V144: transfer owned workbook bytes to the import worker and permit same-origin blob reads in the synthetic harness; accept strictly validated string-valued table output, including agreeing redundant barcode fields. V143 main and Office jobs passed; Chromium imported 50,000 rows, while WebKit and local vision failed. V144 actual extended verification remains pending.

- V138 passed all four cloud verification jobs (run 48044608582), including production, browser and image AI smoke tests. Compact mobile controls remain intact.
- V139 improves reconnect/foreground update checks and synthetic staging request validation. V139 passed all four cloud verification jobs (run 48049521991).
- V140 bounds stalled release checks and adds release-matched synthetic physical-device checklists; V140 main verification passed; physical results remain pending.
- Pending: actual devices, hosted Supabase/auth, real backup restoration, Microsoft Office fidelity, local vision inference, production security and release approval.

Source implementation status, not production acceptance. The checklist incorporates the prior cumulative table and the latest changes; partial items still require further work or verification.

| Area | Requested item | Cumulative status after V133 |
|---|---|---|
| Excel | Optional encrypted automatic workspace recovery | Implemented; supported snapshot only |
| Excel | Faster large worksheet scrolling and editing | Partial; each worksheet retains its viewed row/column window when switching; direct cell edit flushed before switch; unchanged visible cells no longer rewritten after direct edits; no scrolling speed benchmark |
| Excel | Formula compatibility and calculation speed | Partial; six added local math functions, expanded safe formula export subset, faster NETWORKDAYS |
| Excel | Charts and PivotTable editing | Partial; retained PivotTable controls; configurable horizontal chart preview (up to 40 rows), no native chart export |
| Excel | Formatting preservation during import/export | Partial; imports styles on blank cells in populated rows; native fidelity still needs testing |
| Excel | Undo/redo for multiple worksheets | Partial; formatting snapshots are isolated from subsequent in-place changes; workbook-level history still pending |
| Word | DOCX import/export fidelity | Partial; invalid XML code points removed safely, valid Unicode retained |
| Word | Table editing and formatting | Partial; visual editor validates replacement before resetting draft; validates other tables before apply |
| Word | Page layout and print preview | Partial; selected paper dimensions, orientation and four margins applied to browser print through named page rule; print output not verified |
| Word | Headers, footers, page numbering | Partial; footer page-number field marked dirty for recalculation in Word |
| Word | Picture positioning and text wrapping | Partial; one wrapped picture per side, combined width <=70%; native rendering unverified |
| Word | Encrypted recovery reliability | Partial; stale snapshot guard and dual-picture recovery; V135 recovery browser checks passed; V136 exact-build retest pending |
| PDF | Compression quality/target size | Partial; JPEG retry lowers quality before reducing resolution; size/quality unverified |
| PDF | Large PDF preview performance | Partial; hidden previous page canvas released before new rendering; no measured speed gain |
| PDF | Searchable PDF using OCR | Partial; cumulative output bounds and cleanup; malformed TSV coordinate/confidence fields rejected; real OCR accuracy and placement unverified |
| PDF | Rearrangement and thumbnails | Partial; collapsed thumbnail canvas release; rearrangement functionality retained |
| PDF | Annotation and redaction reliability | Partial; individual queued mark undo and validated geometry; irreversible output needs testing |
| PDF | Unsaved-work protection | Partial; append validates source identity and page count before changing editor; existing unload warning retained |
| Image/Scan | OCR accuracy | Partial; automatic page, single-block and sparse text layout modes; accuracy gain not measured |
| Image/Scan | Automatic edge detection | Partial; both existing detectors operate on bounded temporary canvas and map suggested corners back to source; recognition accuracy not measured |
| Image/Scan | Perspective and shadow correction | Partial; reduced corner detection memory; malformed pixel buffers and output sizes rejected before perspective correction; existing perspective and shadow algorithms retained |
| Image/Scan | Sharpness and blur assessment | Implemented; advisory only |
| Image/Scan | Adaptive processing based on memory | Partial; scan import enforces 12MP/24MP/52MP active page pixel budget based on device memory hint, no silent quality reduction; AI model behavior unchanged |
| Image/Scan | Image enhancement quality | Pending; no new quality algorithm or recognition improvement |
| Image/Scan | Multi-photo recognition/cancellation | Pending |
| Design | Optional encrypted workspace recovery | Implemented; supported project state |
| Design | Object selection and alignment | Partial; elliptical shapes and masks no longer hit-test invisible corners |
| Design | Resizing and rotation | Partial; resize handle works on rotated unlocked independent layers, with fixed opposite corner |
| Design | Layers and grouping | Partial; existing layer list displays group name; fixes normal group dragging pointer tracking; other group manipulation unchanged |
| Design | High-resolution export | Partial; temporary canvas cleanup |
| Design | Mobile editing controls | Partial; isolates active pointer and resets lost capture; fixes missing pointer tracking for normal single/group drag; physical touch testing pending |
| QR/Barcode | Batch QR label arrangement | Partial; current label width applied at print time and long captions wrap; physical layout unverified |
| QR/Barcode | Print layout and paper sizes | Implemented; current width validated at print time; browser print verification pending |
| QR/Barcode | QR readability verification | Partial; existing exact decoding retained, contrast advisory added; camera canvas reuse and stale scan cancellation improved but recognition accuracy not measured |
| QR/Barcode | Customization and appearance presets | Partial; late single-generation completion no longer clears newer QR output; existing presets retained |
| Tally | Offline synchronization recovery | Partial; stop stale replay; late list responses and authorization errors ignored after session replacement |
| Tally | Simultaneous multi-staff scanning | Partial; session-isolated list and event refresh; concurrent server/device testing pending |
| Tally | Duplicate/outstanding reports | Partial; rejects duplicate receipts in export; reports outstanding participants without barcode separately |
| Tally | Barcode scanning accuracy | Pending |
| Tally | Event backup/restoration | Partial; existing archive restoration response guarded against replaced access session; no new backup format or live restoration test |
| UI | Standardize buttons/file selectors | Partial; shared recovery panel only |
| UI | Remove redundant controls/wording | Partial; unsupported Word picture placement controls disabled while wrapping; broader simplification pending |
| UI | Collapsible advanced settings | Partial; recovery panel |
| UI | Progress/cancellation controls | Partial; offline progress distinguishes downloaded and reused files |
| UI | Mobile navigation | Pending; navigation unchanged |
| UI | Workspace sizing/scrolling | Partial; selected Word paper dimensions retained in print and preview; PDF preview releases prior canvas; no platform-wide redesign |
| UI | Confirmation/error messages | Partial; consistent recovery controls |
| UI | Reduce clutter | Partial; collapsible recovery controls |
| Offline | Interrupted software download recovery | Partial; digest/read errors treated as invalid assets to permit re-fetch, never bypass integrity; reuse/download counts shown |
| Offline | Selective updates | Partial; existing selective prepare operation explicitly labelled update; verified assets reused and progress counts displayed |
| Offline | Cache/storage management | Partial; source hashes refreshed; unreadable cache entries fail closed |
| Offline | Initial website loading | Partial; redundant successful-load policy storage write removed; no measured startup speed improvement |
| Offline | Android memory consumption | Partial; bounded Scan corner sampling and active import pixel budgets; Android hardware performance not measured |
| Offline | Automatic online/offline switching | Partial; queued readiness refresh after busy operation; existing restricted-network policy retained |

## Latest implementation details and limits

| Module | V133 change | Remaining limitation |
|---|---|---|
| Excel | Local signed horizontal bar-chart preview, configurable title, columns and up to 40 data rows; blank styled cells within populated rows visited on style import | Preview only, not embedded native XLSX chart; chart formatting/series and large-sheet performance not benchmarked; style limits retained |
| Word | Two wrapped pictures, one per side and combined width <=70%; preview keeps picture order; encrypted recovery supports both; no-overlap native anchor retained | Placement remains before body text; actual Microsoft Word rendering not verified |
| PDF | Undo last queued redaction mark on current page; first JPEG target-size retry reduces quality before lowering resolution | Raster-only redaction restriction unchanged; image quality/size and irreversible redaction not newly runtime tested |
| Image/Scan | Three selectable local OCR segmentation modes (automatic page layout, single block, sparse text); cancellation retains previous review draft; image restoration validates RGBA and skips no-op filtering | Real OCR/model accuracy not measured; no new learned enhancement algorithm |
| Design | Proportional group resize handle, centre-anchored, preserving rotation; larger touch hit target | Actual touch and group manipulation browser testing pending |
| QR | Current batch label width updates preview; estimated minimum printed module width advisory for QR codes | Not an ISO print grade or verified physical readability; existing decoding required |
| Sample Tally | Restricted test-only backup restore rejects invalid archive/attendance flags, malformed history and nonfinite JSON | No live restoration or production credentials used; existing compare-and-swap, empty test target and credential revocation remain mandatory |
| UI | Compact chart panel; recognition options collapsed; shorter Design instructions, responsive controls | Incremental UI simplification; full platform visual redesign not complete |
| Offline | Readiness check exits immediately if a required common file is unavailable/invalid; all required assets still hashed for ready status | No measured startup/memory benchmark, production offline cache needs built vendor files |


## Remaining release gates

Full production build and browser tests; measured OCR and device performance; native Office output; synthetic multi-staff and backup restore; final interface polish and physical device tests. No company-specific matching function. LifeCare Form remains a separate project.
