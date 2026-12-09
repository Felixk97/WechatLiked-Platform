# LifeCare — consolidated platform guide (V145)

V145 continues the exact Overnight 31 archive. The local vision model may emit headerless JSON string pairs; validate them through the existing strict name/barcode validator. The real two-row synthetic test remains pending. All overnight features retained.

V144: transfer owned workbook bytes to the import worker and permit same-origin blob reads in the synthetic harness; accept strictly validated string-valued table output, including agreeing redundant barcode fields. V143 main and Office jobs passed; Chromium imported 50,000 rows, while WebKit and local vision failed. V144 actual extended verification remains pending.

V138 cloud run 48044608582 passed all four jobs (source, production, browser and AI). V140 keeps the compact mobile interface and improves reconnect/foreground update notices for the AI pages, with bounded repeat checks, duplicate suppression and no forced reload. The synthetic staging server now validates request targets and body lengths before proxying. No new tools, live database or deployment changes. V140 requires its own cloud retest.

## Current source and scope
The latest application includes the general-purpose Excel, Word, PDF, Image AI/Scan, Design, QR/Barcode, finance and local productivity Studios, Sample Tally and offline tooling. Dedicated company/subsidiary reconciliation was removed in V125; general matching, cleaning and reconciliation remain. LifeCare Form is separate. No deployment or database change is included.

## Latest functionality and boundaries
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


## Recovery and confidentiality
Excel and Design: 
- Excel and Design: optional automatic encrypted local checkpoints, off by default. Five-second interval when the committed workspace changes; single IndexedDB slot per Studio; Web Locks guard concurrent writers; AES-256-GCM, PBKDF2 key derivation, distinct Studio identity, 24 MB plaintext limit. Password and key are not persisted. Recovery requires a compatible secure browser and is disabled in private/offline workspaces. Excel captures supported workbook state and saved sheets, not undo history or imported file inputs. Restore into an empty Excel workspace. Synthetic browser persistence/restore passed in V138; physical-device behavior remains to be verified.
Word Studio:  Automatic encrypted recovery (optional) is off by default. After
explicit opt-in, save one encrypted copy inside this browser's profile on this
device. The browser never receives plaintext, a password, or an encryption key
in persistent storage. Each saved revision uses a fresh random AES-GCM IV.
The feature is disabled in private/protected workspace modes. One tab can write
at a time. Manual encrypted draft downloads and older draft restores still work.

On reopening Word Studio, enter the recovery password and choose Restore local
backup. Recovery does not restart automatic backup. To remove the stored copy,
choose Delete local backup. Closing the tab or stopping the feature retains
the last encrypted copy; clearing the editor is not the same as deleting it.
The last few seconds of edits may not yet have been saved, browser data removal
deletes the backup, and no copy goes to the cloud. Keep an independent export
for anything important. Not a new deployment.


Recovery is not a substitute for an independent export. Use approved devices and synthetic data until exact-build privacy, network and security verification are complete. Local-only processing does not guarantee absence of OS/browser traces; clearing a session is not secure erasure. Offline copies cannot be revoked through launcher visibility settings. See `offline/README.txt` for desktop utilities and precautions.

## Operations and database safety
The following retained operations guidance describes optional SQL features. It is not an instruction to migrate a live project. Use the current source configuration and isolated SQL checks; keep migrations 001–018 in their original order. Do not use real records or enable production data access until approval. Automatic retention deletion must remain disabled unless separately authorized.

### Administrator policy and optional SQL backend

`ADMIN_PASSWORD` accepts 8 or more characters; longer passwords still work. Prefer a unique randomly generated password; eight characters is a minimum, not a strength guarantee. Session HMAC binding, secure cookies, CSRF checking, lockout and optional atomic rate limiter are unchanged. Existing password need not be changed unless desired; changing it invalidates sessions. Historical V54 notes specifying 20 characters are superseded by this rule.

## Distributed workspace storage

Optional SQL workspace backend, with one atomic UUID revision compare-and-set, returns the committed state and refuses stale saves even from independent function instances. All policy readers (launcher, status, image AI, tally) use the same configured backend. No automatic stale Blob fallback on SQL error. History remains last 50 saves. Old clients must reload when switching backends. Default remains Blob-compatible until the SQL backend is explicitly enabled; distributed protection is not active in legacy mode. This backend covers shared launcher configuration, not a new Sample Tally data model.

### Isolated preview setup

1. Build with Node 22 (`npm ci && npm run build`). Keep current production/test database untouched. Provision a disposable Supabase test project; apply 001 before 011, and run `012_verify_operations_v55.sql` in the SQL editor on an unused synthetic workspace (transaction rolls back). Existing 009/010 guard still applies if atomic login enabled. Verify two independent simultaneous requests against the same revision; exactly one must commit.
2. On a separate Netlify preview, use server-only `TALLY_SUPABASE_URL` and `TALLY_SUPABASE_SECRET`. Export a launcher configuration backup and freeze all old deployment/admin writes before switching. Set `ADMIN_WORKSPACE_SQL=true` and temporarily `ADMIN_WORKSPACE_BOOTSTRAP=true` to import the legacy Blob workspace on first read. Ensure this Blob store contains the expected configuration; a fresh store may be empty. Confirm apps/settings/history and revision; remove `ADMIN_WORKSPACE_BOOTSTRAP` after initial import. Initialization never overwrites an existing SQL workspace. Do not flip back to legacy mode after SQL writes; Blob data is stale. Rollback requires a coordinated export/restore of the latest configuration and a write freeze. SQL workspace must be included in future independent database backup/restore drills; existing tally backup utility does not cover it. No live migration performed.
3. Set `PLATFORM_DIAGNOSTICS_SQL=true` to activate persistent diagnostics. Manage apps → System error monitoring → Refresh error report. The admin-only endpoint exposes at most 100 recent records, containing only component, allowlisted route, HTTP status, reference UUID, elapsed time and server timestamp. No request bodies, raw URLs, participant data, credentials or IP addresses. Rate budget is 100 accepted records/component/hour, so high-volume failures may not all be persisted; logs retain support references. Seven-day viewing window, opportunistic pruning on subsequent writes; no scheduler enabled. This is operational metadata retention, not screening-record deletion. Monitoring failures must not replace the original API error. Client-side browser error capture and external alerting are not implemented.
4. Confirm no anonymous diagnostics access, correct shared policy enforcement, backup/restore of launcher SQL workspace, monitoring write/read, SQL permission restrictions, and live concurrency. Keep `TALLY_DATABASE_PREVIEW` disabled until independent staging checks pass. Do not use real participant data yet.


## Android synthetic device check
Build successfully before this check. The fixture `V79_ANDROID_FICTIONAL_CODES.png` is retained because it is a test asset, not an older application. The versioned script name is unchanged for compatibility.

1. Enable Developer options on the Android phone (tap Build number seven times; menu names vary). Enable USB debugging. Use a data-capable USB cable and authorize only your trusted Mac.
2. From the built project folder, start `python3 audit/v79_android_device_server.py`. Keep Terminal open. It binds only to 127.0.0.1:8765; rejects API requests, POST and unknown paths. It is not a full app or backend server.
3. On Mac Chrome open `chrome://inspect/#devices`; enable Discover USB devices, choose Port forwarding and map device port `8765` to `localhost:8765`, then enable port forwarding. If Chrome cannot see the phone, confirm USB debugging, unlock phone, accept its RSA prompt, and try a data cable. Alternative with installed Android SDK platform-tools: `adb reverse tcp:8765 tcp:8765`.
4. On Android Chrome open `http://localhost:8765/sample-tally/ocr-check.html`. Localhost is a secure context on supporting browsers. Do not use an insecure LAN IP or disable browser security.
5. Prepare English OCR; run both fictional OCR tests. Expected: each 3/3 exact, no warnings. Open Camera and barcode device check, display `V79_ANDROID_FICTIONAL_CODES.png` on Mac (or print), scan QR then Code 128 separately. Cover the other code if necessary. Record actual results and confirm camera indicator turns off after exact match, manual stop and switching apps. Deny permission once, then allow it and retry. A QR pass does not establish Code 128 support. Source package has optional HTML5 scanner placeholder; if linear scanning fails, native BarcodeDetector may lack support. Approved optional scanner preparation: `npm run prepare:tally-camera` then `npm run build` and repeat; requires internet and license approval. Do not install if not required.
6. For offline test, return to OCR page after preparing English. Stop server (Ctrl+C) and unplug USB, turn off Wi-Fi/mobile data. Reload and run both tests, close Chrome fully and reopen at same localhost URL; test again. Note if reload fails, retain screenshot. Do not clear browser storage during this test.
7. Record phone model, Android and Chrome versions, each test result and screenshots; no real patient records. After testing clear site data for this localhost origin if desired, turn off USB debugging, remove/revoke USB debug authorization. If adb reverse used: `adb reverse --remove tcp:8765` before unplugging. Do not clear all browser data or remove other projects.

Full Sample Tally authentication, real backend permissions, concurrent staff synchronization, patient workflow privacy, independent network review, and full-platform acceptance need isolated HTTPS staging with fictional data and approved test credentials. USB static test does not establish these gates. Direct browser PaddleOCR and automatic handwriting remain unavailable. No production approval.

## Security and licensing review (historical evidence; approval still required)
# Dependency security candidate (not production approved)

Transformers.js 4.3.2 and ExcelJS scoped UUID 11.1.1 override. Exact new npm lockfile included.
The npm audit covers the installed dependency graph. ExcelJS ships an upstream prebuilt browser bundle; the UUID override alone does not rebuild that bundle. Review its embedded UUID code and reachability of the advisory before production approval.
All candidate verification must pass; the original V67 archive and prior successful reports remain unchanged.

# AI model commercial-use review — V52 (2026-11-30)

This is a preliminary source/license inventory, not legal approval. All models remain experimental and administrator-disabled by default under the existing policy. Do not use patient, confidential or diagnostic images with either AI mode. Model downloads presently use mutable `main` revisions; exact weight hashes and applicable notices must be captured before commercial rollout.

| Feature | Actual model from source | Preliminary license evidence | Remaining gate |
|---|---|---|---|
| Portrait cutout | Xenova/modnet | [Converted card: Apache-2.0](https://huggingface.co/Xenova/modnet); [upstream license clarification](https://github.com/ZHKKKe/MODNet/issues/25) | Confirm exact ONNX checkpoint and training/image restrictions; retain notices |
| General background removal | onnx-community/ormbg-ONNX | [Converted card: Apache-2.0](https://huggingface.co/onnx-community/ormbg-ONNX); [original card](https://huggingface.co/schirrmacher/ormbg) | Verify exact artifact provenance, base model and data terms |
| 2× upscaling | Xenova/swin2SR-classical-sr-x2-64 | [Conversion](https://huggingface.co/Xenova/swin2SR-classical-sr-x2-64); [upstream Apache-2.0](https://github.com/mv-lab/swin2sr/blob/main/LICENSE) | Confirm weight license and exact revision; retain notices |
| 4× upscaling | Xenova/swin2SR-classical-sr-x4-64 | [Conversion](https://huggingface.co/Xenova/swin2SR-classical-sr-x4-64); [upstream license](https://github.com/mv-lab/swin2sr/blob/main/LICENSE) | Same |
| Photo enhancement | onnx-community/swin2SR-realworld-sr-x4-64-bsrgan-psnr-ONNX | [Conversion](https://huggingface.co/onnx-community/swin2SR-realworld-sr-x4-64-bsrgan-psnr-ONNX); upstream Apache-2.0 code evidence | Exact converted checkpoint, BSRGAN provenance and license need confirmation |
| Object selection | Xenova/sam-vit-base | [Model card: Apache-2.0](https://huggingface.co/Xenova/sam-vit-base/tree/main) | Verify original SAM weights and notices |
| Restoration | opencv/deblurring_nafnet | [Model repository states MIT](https://huggingface.co/opencv/deblurring_nafnet) | Verify exact ONNX artifact and included notices |
| Online AI | Stability AI API | [Terms](https://stability.ai/terms-of-service), [use policy](https://stability.ai/use-policy) | Confirm organizational contract/account, usage rights, data processing, credits and policy; keep disabled for confidential records |

Apache-2.0 and MIT are generally permissive for commercial use, subject to applicable obligations. Upstream source-code license alone is not proof of rights for all model weights, training data, converted artifacts or dependencies. Do not make a blanket commercial-use claim. Before approval: pin revisions, record SHA-256 of downloaded files, archive actual license/NOTICE files, audit direct and transitive dependencies (including Transformers.js, ONNX Runtime, WASM, OCR packages and camera fallback), assess organizational policy and obtain written approval. No downloaded model files or third-party license text are redistributed in this preview.

## Final acceptance
Run the current verification runner as documented in README. Review all test outputs before release. Verify full document import/export (including native Office), OCR on representative fictional records, irreversible raster redaction, device cameras and touch controls, PWA offline, startup/memory performance, synthetic multi-staff operations, independent backup/restore, production HTTPS and data access permissions. Obtain licensing, security and organizational approval before use with confidential or clinical records. No production approval is claimed. No external service was modified during this consolidation.

## V140 release readiness
Release metadata checks now time out after ten seconds, aborting the request and allowing a later foreground/reconnect retry. Late results cannot display an update notification. This does not force reload or clear workspace data. The local device acceptance tool in `audit/device_acceptance.py` creates fixed eight-check templates for each supported device. MacBook: navigation, Excel/Word roundtrip, PDF redaction, design export, QR print, encrypted recovery and offline reopen. Android: mobile layout, touch editing, fictional OCR, QR and Code 128 camera, camera release, permission retry and offline OCR reopen. Run the tests using the applicable synthetic staging or USB device-check procedure; the USB OCR server alone does not test all Studios. Templates start PENDING and reject a different release version or release metadata hash; these checks validate the form, not independently verify actual physical results.
