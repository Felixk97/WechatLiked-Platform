# LifeCare V144 Night 3
This private source package continues the exact V144 release. Deployment and Office components are unchanged.

## Local vision diagnostics
The existing local vision worker now reports an allowlisted failure stage, not raw model output, error details, images, names, barcodes or filenames. It cleans up its pixel buffer even when image-model construction fails. This does not change what the model accepts or fix the failed real two-row recognition test.

A real Chromium integration test uses a substitute model to exercise the application client and Worker, including exact fictional readiness, a successful result with a leading-zero barcode, and four phase-specific failures. This is interface evidence, not proof of OCR accuracy. Real model inference remains unverified for this package.

## PDF redaction regression
A new test uses a fictional PDF in actual PDF Studio: ordinary export and partial rasterization are blocked while masks are queued. Full rasterization preserves page count and paints the mask without retaining the original text, attachment, metadata or link. The original file is unchanged. Existing PDF app behavior was verified, not rewritten.

Use the locked production build before running the browser tests. Set LIFECARE_CHROMIUM to your Chromium executable. Run audit/v144_night_vision_diagnostics_browser.py directly. For audit/v144_night_pdf_raster_redaction_browser.py, serve public/ on loopback (default http://127.0.0.1:18792 or LIFECARE_TEST_URL). Browser test dependencies: Python Playwright and PyMuPDF.

## Keep unfinished PDF edits while downloading another file
With auto-clean on, Quick Merge or other unrelated downloads no longer dispose of the editor if it has unsaved edits or queued redaction marks. The workspace tells you when it was kept open. A complete Editor Export or all-page raster export still ends the session, and clean workspaces still auto-clean as before. The inactivity and manual privacy controls are unchanged.

The new regression uses fictional PDFs in actual Chromium. Before the fix, Quick Merge ended the session and discarded the queued mask. After the fix, Quick Merge preserves masks and rotation edits; a full raster or normal editor export still ends the session, as does Quick Merge on a clean workspace.

## Keep worksheet layout when deleting rows
Deleting a row now shifts custom heights and unrelated merged ranges below it alongside their cells. A merge that crossed the removed row is cleared with a notice instead of covering a neighboring row. Undo and Redo restore the layout on the correct sheet. Values-only XLSX now includes custom heights, matching the existing working workbook and range exports. Deleting a row retains formula results as values, as before; this does not add structural formula rewriting.

Actual Chromium plus independent XLSX parsing verified the before/after error, correct merge range and height in the output, preserved neighboring content, both worksheet histories, and safe removal when deleting the merged row itself.

## Keep your place during worksheet Undo and Redo
Undo and Redo no longer send you back to the top of a large worksheet. Each sheet keeps its own current row and column window, clamped if the restored layout is smaller.

Actual Chromium on a fictional 25-column, two-sheet XLSX reproduced the old jump from rows 61–90 to rows 1–30. The revised build retained row windows starting at data rows 61 and 31 on the two sheets, restored edit values independently while interleaving both sheets, and selected the last valid window when Undo removed a final row block. The row layout/XLSX regression also passed. The Node 22 production build, 1,098 JavaScript tests, and 77 Python tests passed. No new real-model, physical-device, or Microsoft Office result is claimed.

## Keep the Design Studio image cutout attached to the first touch
A second finger no longer moves or replaces a rectangle/lasso in progress. The source canvas stops dragging when it loses pointer capture, preserving the last visible selection rather than continuing on an unrelated move. This does not change the main Design canvas.

Actual mobile-width Chromium reproduced a rectangle changing after trusted pointer capture was released. After the fix, a second browser touch no longer changed the first selection; Extract produced the expected 29 × 30 pixel cutout, and a new touch and cancellation worked. This is not a physical Android result.

## Verify QR batch pages and codes
Actual Chromium captured QR Studio’s print layout and rendered that print state to PDF. Ten fictional labels on A4 with captions and on Letter without captions fit on two pages (6 + 4); all QR codes decoded independently from the rasterized pages. This checks the browser print layout, not a physical printer. The three browser audits (cutout, multi-sheet Undo/Redo, QR print), the Node 22 production build, 1,098 JavaScript checks, and 77 Python checks passed. The real vision-model test is still unresolved.

## Preserve Word drafts that only contain running fields
Word Studio's encrypted backup and portable draft now preserve a custom title, header, footer or page numbering even when there is no body text. A restore refuses to overwrite a document that already has a custom title or page number. Moving between these flows does not enable sharing or automatic recovery; local backup still requires opt-in, and an untouched blank document does not create backup storage.

Actual Chromium reproduced the skipped first backup. The fixed build passed explicit opt-in, blank first interval, encrypted local and portable round trips, page-number-only restore, title and page-number overwrite protection, and older wrong-password, cross-tab, private-mode, deletion and browser process restart checks. Chromium-to-LibreOffice exports also passed; this does not verify Microsoft Word. Node 22 production build, 1,098 JavaScript and 77 Python checks passed.

## Keep the current PDF until a replacement is ready
Opening a replacement PDF no longer discards edits just because the file parses. PDF Studio waits for a usable first preview before switching documents. If the replacement preview fails, the current page, rotation and undo history stay available. Selecting a newer file cancels the pending preview for the previous replacement without adding a second initial render for the accepted document.

Actual Chromium demonstrated the old editor replacing page 2 of 3 with page 1 of 1 when the new PDF's preview worker failed. The revised build retained the rotated page and original contents intact in export, allowed Undo, successfully retried a valid replacement and ignored a superseded worker. All fixtures were ordinary fictional PDFs; the failed preview was injected by the test, not by a malformed file. Existing PDF auto-clean/queued marks and full raster-redaction checks, the Node 22 production build, 1,098 JavaScript and 77 Python checks passed. No change to physical test status.

## Keep verified offline tools available after a failed download
When preparing one tool fails, the Offline Tools screen now rechecks the local software cache and keeps only tools verified by the active service worker available. If the cache cannot be checked, links stay disabled. The original failure remains visible, and a later retry reuses unchanged verified files. Updating this screen refreshes its shell without clearing the shared tool pack; changed files still need to be prepared again.

Actual Chromium and the built service worker reproduced a fictional 503 making prepared Text Studio disappear. The new flow kept it available and opened it with browser transport offline, later prepared Word without fetching shared CSS again, and correctly disabled both when required cached CSS was unavailable. A separate browser update verified that an updated shell retained identical verified shared software. No real documents or online software hosts were used.

## Keep each Design cutout on its own layer
Reordering a different image layer or switching selection no longer applies the previous image’s crop outline to the new layer. A fresh crop is needed on the newly selected image. Same-layer align operations leave that crop intact.

Actual browser drag and drop with fictional red and green layers reproduced the old cross-layer outline and verified the fresh selection’s pixels and dimensions. The earlier touch and lost-capture check also passed. Node 22 production, 1,098 JavaScript and 77 Python checks passed. No new physical hardware result.

## Preserve Excel calendar dates with Save XLSX
Values-only Save XLSX now keeps validated calendar dates typed as dates when they already have a supported date format (DD/MM/YYYY or YYYY-MM-DD). General-format strings that happen to resemble a date, invalid dates, leading-zero codes and the formulas export policy are unchanged.

Actual Chromium reproduced a formatted leap day becoming General text. The corrected browser file reopened as native date cells with both original formats, while independently parsed codes and plain/invalid date-looking cells remained text. Row layout, export and Chromium-to-LibreOffice checks passed, as did the Node 22 production build, 1,098 JavaScript and 77 Python checks. This is not a physical Microsoft Excel validation.

## Ignore accidental extra taps when selecting scan corners
Scan Studio now only records a left-click or the primary touch when selecting manual perspective corners. Right-clicks and an extra finger no longer advance the four-corner selection. Cancellation and the actual image correction algorithm are unchanged.

Actual mobile-width Chromium reproduced a trusted right-click advancing the old picker. The revised app ignored the right-click and a trusted secondary touch, accepted all four deliberate taps, produced the perspective preview, and left the original image pixels unchanged after cancellation. The values XLSX and real service-worker offline download checks, Node 22 production build, 1,098 JavaScript and 77 Python checks also passed. This does not verify physical touchscreen behavior or recognition quality.

## Preserve native paragraph page breaks in basic DOCX import
Basic DOCX import now keeps the direct paragraph “Page break before” setting as an editable page-break marker. A disabled setting remains off, an ordinary inline break still works, and a setting at the document start or immediately after a break does not add a redundant blank page. This is not support for style-inherited breaks or advanced layouts.

Actual Chromium reproduced the old import merging text across a native paragraph break. Independently parsed output kept two native page breaks, and LibreOffice put the original and round-trip content on the same three pages. Existing native TOC and encrypted running-field draft checks passed along with the Node 22 build, 1,098 JavaScript and 77 Python checks. Native Microsoft Word has not been checked.

## Prevent printing or downloading an outdated code batch
QR & Barcode Studio now refuses to print or download the last generated batch after its codes, format or relevant appearance settings change. Regenerate first, or restore the previous settings. Paper, spacing, captions and label width can still be adjusted at print time. A change while preparing the ZIP prevents the pending old batch from downloading.

Actual Chromium reproduced the old Print labels handler accepting edited inputs without requiring generation. The fixed flow blocked stale printing and ZIP downloads after edits, an appearance or format change, CSV import, and an edit while a ZIP was pending. Regenerated PNGs were independently decoded to the expected fictional codes. Existing A4/Letter print-PDF pagination and code decoding, DOCX round-trip/LibreOffice, Node 22 production, 1,098 JavaScript and 77 Python checks passed. No physical print or device result.

## Keep the last restorable encrypted Excel backup
Excel recovery now checks the combined size of working sheets and saved results before serializing or encrypting a new backup. The existing limits and encryption are unchanged. If the workspace is over the recovery limit, it reports that the new backup was not saved and leaves the previous encrypted copy in place.

Actual Chromium showed the old workflow replace a valid encrypted snapshot with one it could not restore after saving a fictional 260,000-cell result alongside a 260,000-cell workbook. The fixed workflow preserved the exact previous encrypted bytes and restored the workbook from a fresh page. A focused test also verified the combined UTF-16 text-size limit before serialization. Earlier local recovery and date export checks passed. Node 22 production build, 1,099 JavaScript and 77 Python checks passed. No real records or physical devices used.

## Keep PDF form controls in sync with Undo and Redo
PDF Studio now refreshes the selected form field’s displayed value after Undo or Redo. It clears old names, hints and values when the document is successfully replaced, flattened or cleared. A failed replacement still keeps the current document and its form controls.

Actual Chromium reproduced the stale form value after Undo. The fixed app matched independently read values in exported fictional AcroForms after Undo and Redo, preserved them after a tested preview failure, and cleared them after successful flatten, replacement and Clear. Previous PDF replacement and auto-clean checks still passed, along with the Node 22 production build, 1,099 JavaScript and 77 Python checks. No physical-device or production verification.

## Preserve cell styles when deleting an Excel row
Deleting a row now removes just that row’s cell formats and moves the formats below it along with their cells. Colors, fonts, and native date display/typing on other rows remain intact. Existing behavior still keeps calculated formula results as values for this action; conditional rule behavior has not changed.

Actual Chromium reproduced the old date format loss. The fixed editor, Undo/Redo, and independently read XLSX showed the header and nearby color/bold styles retained, the correct date and original date format, and the leading-zero code unchanged. Existing row-height/merge, viewport and values-date checks passed, along with Node 22 production, 1,099 JavaScript and 77 Python tests. No real records or native Microsoft Excel verification.

## Keep keyboard focus when switching PDF pages by thumbnail
Selecting a focused page thumbnail now returns focus to that page’s rebuilt thumbnail, so Tab stays in the page controls. If you focus a different control while loading, it keeps focus. The change does not alter PDF contents, page order or exports.

Actual Chromium reproduced focus dropping to the page body. The fixed tool passed Enter, Space, Tab and Shift+Tab with a synthetic PDF, including a held render that did not steal focus from the page-number control. AcroForm state, replacement safety and Excel style regressions stayed green. Node 22 production build, 1,099 JavaScript and 77 Python checks passed. Physical devices and screen readers were not verified.

## Don't save an editable design the app cannot reopen
Design Studio now applies the same image-size limit when saving and reopening editable projects. It counts identical embedded images once. If the project is too large, it explains how to remove or reduce large images or export the rendered design. It does not resize or discard the open work; the last valid encrypted backup remains available.

Actual Chromium showed the old app save an under-2-MB fictional project that its own image-memory limit rejected. The revised app retained six open layers without downloading an invalid file, and a separate edit-ready five-layer project with a duplicate image still opened. Enabled encrypted backup bytes remained identical after the oversized edit and the previous snapshot restored. Earlier cutout and pointer checks, Node 22 production, 1,099 JavaScript and 77 Python checks passed. No release or physical-device verification.

## Keep Word header and footer text in browser print
Word Studio’s browser print now includes your entered document header and footer while still hiding the application header. It no longer prints the example “Page [number]” text. The screen preview still shows that example, and DOCX export still writes a native PAGE field. This does not add repeating browser headers or browser page counters.

Actual Chromium reproduced the missing header and placeholder in a browser PDF. The fixed print output kept the header/body/footer without the placeholder or app chrome, and independent DOCX parsing confirmed both texts and the native PAGE field. Word paragraph-break round-trip, A4/Letter QR print, Node 22 production, 1,099 JavaScript and 77 Python checks passed. No physical printer or Microsoft Word verification.

## Honor the printed barcode caption option
Linear barcode labels no longer include a second copy of the code baked into the print image. They show one optional caption when enabled and no visible code text when disabled. The barcode bars, canvas dimensions, and original preview and ZIP PNGs stay unchanged.

Actual Chromium reproduced digits printing with captions off. Both output settings now show the correct caption count, preserve the exact raster bars and existing margins, and restore the original screen image. The fictional Code 128 payloads decoded from the printed PDF raster with white test padding for the independent decoder; no physical scanner or native print-dialog result is claimed. A4/Letter QR and stale-batch regressions passed, as did the Node 22 production build, 1,099 JavaScript and 77 Python tests.

## Keep leading zeros in Excel formula references
Excel Studio now keeps zero-padded integer text as text when referenced by a formula. Text operations and exact comparisons preserve the original digits, and a range sum does not count those identifiers as numbers. Explicit arithmetic can still convert them; ordinary numeric cells are unchanged.

Actual Chromium reproduced a six-digit fictional code appearing as length three. The new checks passed text length, concatenation, exact matching, range sums and arithmetic. The exported XLSX kept the text IDs, formulas and correct cached results when read independently. Native date and row-style checks, Node 22 production, 1,100 JavaScript and 77 Python checks passed. No native Microsoft Excel or device verification.

## Protect existing Word edits when opening a DOCX
Opening a basic DOCX now asks before replacing a document with only a custom title. If you make a change while the incoming file is loading, Word Studio keeps your current work and asks you to choose the file again. It does not change the supported import formats or what is retained on a confirmed retry.

Actual Chromium reproduced the missing prompt and title loss. The fixed workflow respected cancellation, kept a fictional later header while the local ZIP library was held, exported the preserved text, and imported the new file on an explicit retry. Word paragraph-break and print, plus XLSX formula regression checks passed with the Node 22 production build, 1,100 JavaScript and 77 Python checks. No native Microsoft Word or physical-device claim.

## Protect Image Studio work while opening a replacement
Image Studio now asks before replacing a source that has an unsaved result, and checks the new image before changing the editor. A broken replacement keeps both the current source and result. A slower old decode cannot overtake a newer file, clear action, or image result made while waiting.

Actual Chromium reproduced the missing confirmation. The fixed editor preserved both canvases after denial or a bad file, exported the retained fictional PNG with the expected pixels, kept a new result made during a held read, and ignored late decoding after a newer file or Clear. PDF replacement and scan-corner regressions and the Node 22 build, 1,100 JavaScript and 77 Python tests passed. No change to image format, image processing, or physical devices.

## Preserve native Excel TRUE/FALSE cells in review imports
The working XLSX import now keeps actual TRUE and FALSE cells as logical values. The literal words “true” and “false,” leading-zero identifiers, CSV behavior and ordinary numeric/date rules stay unchanged.

Actual Chromium reproduced a true cell being treated like text in IF. The updated working sheet, values-only Save XLSX and Save formulas kept native logical types, while independent XLSX reads verified the original text flags and correct formula caches. Padded-identifier formulas and encrypted recovery regressions passed with the Node 22 production build, 1,100 JavaScript and 77 Python checks. No native Microsoft Excel/device or live-data test.

## Keep calculated dates in an Excel values download
Save XLSX now preserves an explicitly date-formatted formula result as a native calendar day. The download still contains values, not formulas. General-format numbers, fractional or unsupported serials, literal text and existing native dates retain their prior treatment. The separate Save formulas path remains unchanged.

Actual Chromium on the Night 23 archive showed a fictional DATE result displayed as 29/02/2028 but downloaded as an unformatted 46812. The corrected values XLSX and the unchanged formula XLSX were independently read with openpyxl: native calendar date and format, correct cached formula, unchanged General/fractional numbers, literal ISO text, and imported native date. Prior date and Boolean browser checks, Node 22 production build, 1,100 JavaScript and 77 Python tests passed. No native Microsoft Excel/device, model, or real-data verification.

## Warn before exporting with an unapplied cell edit
The three main Excel Save actions now ask you to apply or cancel the pending formula-bar edit. This prevents downloading older committed content while the bar displays a newer value. The app does not apply a draft automatically or change what the export contains after a deliberate Apply or Escape.

Actual Chromium reproduced that the old XLSX contained the fictional previous value while the formula bar displayed a newer one. The updated XLSX, CSV and Save formulas actions made no download until that draft was resolved. Independently checked the newer value in XLSX after Enter, the retained value in CSV after Escape, and the original formula and its result of 42 after explicit Apply. Calculated-date and Boolean browser checks, Node 22 production, 1,100 JavaScript and 77 Python tests remained green. No native Microsoft Office/device, live model, real-data, deployment or public push.

## Protect pending visual-table edits when printing or exporting a Word document
Print, Word download and mail-merge download now ask you to Apply or Cancel when a visual table has edits not yet in the document. Opening the visual editor without editing does not block export. Applying updates the document. Cancel preserves the already saved table. No automatic edits or output format changes.

Actual Chromium reproduced an old DOCX with the fictional prior table value while the visual editor displayed an unapplied edit. Fixed print, DOCX and mail-merge controls refused that draft without discarding it. An unchanged visual editor still exported, the applied value was independently read in DOCX XML, and after Cancel the browser-generated print PDF retained the applied value rather than the discarded edit. Prior Excel draft and Word print/recovery checks, Node 22 production build, 1,100 JavaScript and 77 Python tests passed. Mail merge refusal was browser-verified; completed mail merge output, native Word, physical devices and deployments were not part of this pass.

## Match vector and PNG gradients on wide and tall shapes
Design Studio SVG export now uses the same shape-size gradient coordinates as the canvas and PNG export. Shapes remain editable vectors; gradient colors, stops and placement are unchanged.

Actual Chromium exported a wide rectangle and tall ellipse to both formats. The old SVG and PNG differed by 30–61 RGB channel levels at four sampled points; the corrected SVG matched all four PNG samples exactly and kept native vector shapes. Existing crop ownership and touch-cancellation regressions, Node 22 production, 1,100 JavaScript and 77 Python tests passed. No physical or other SVG viewer claims.

## Place PDF marks where you click on cropped pages
PDF Studio now uses the displayed page's actual coordinate system when placing a mark. A visible page with an offset crop no longer draws the mark elsewhere. Full-page placement, rotated-page guard, and the separate relative coordinates used for raster redaction are unchanged.

Actual Chromium reproduced a quarter-page rectangle drawn roughly 56 points left and 15 points above the click on a cropped synthetic page. Corrected export matched expected bounds on both cropped and full-size pages within one point when independently read in PyMuPDF; the crop remained intact. Existing raster redaction and safe replacement browser checks, Node 22 production, 1,100 JavaScript and 77 Python tests passed. No physical device, production or real records tested.

## Keep the words of a linked passage on basic Word import
Basic DOCX import now keeps the displayed words of direct hyperlinks in a paragraph, including supported direct styling. It does not follow, preserve or create active links or import complex fields and embedded objects.

Actual Chromium reproduced both an external link's visible label and an internal bookmark label disappearing from the middle of a fictional paragraph. The fixed import kept the labels in order and the direct bold formatting, made no external requests, and independent DOCX XML verified the exported text contained no active links or copied target relationships. Existing direct paragraph breaks and safe DOCX replacement checks, Node 22 production, 1,100 JavaScript and 77 Python checks passed. No native Microsoft Word or physical-device verification.

## Keep PDF Redo history after rejecting an incomplete mark
PDF Studio now validates basic text and image input before adding a history entry. Missing text, a text size outside the supported range, or a missing or oversize image no longer erases a previous Redo. Existing valid marks, font and image handling, and rendering are unchanged.

Actual Chromium reproduced typing an empty mark after undoing page rotation: the app warned about the text but lost the earlier Redo. After the fix, an empty text mark and missing image both showed warnings while preserving Redo. Independent PDF readback verified the first page could still rotate 90 degrees and the second page remained unchanged. Prior cropped placement and AcroForm browser checks, Node 22 production, 1,100 JavaScript and 77 Python passed. Malformed encoded images, unsupported glyphs, and physical devices were not tested.

## Keep the previous Image Studio result when a rerun fails
An invalid new resize no longer clears the previous unsaved preview or disables its download. A valid new render replaces it when ready. Output limits and local image processing are unchanged.

Actual Chromium reproduced an oversized-width retry hiding the last completed image. The fixed app kept its exact preview, and independent PNG readback confirmed the original 120×95 output and a later valid 72×55 resize. Prior image replacement and PDF Redo checks passed, along with Node 22 production build, 1,100 JavaScript and 77 Python tests. No physical device, real data, live model, public push or deployment.
