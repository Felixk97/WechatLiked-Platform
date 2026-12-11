# LifeCare Platform — consolidated V153 source

V153: Gated public PIC sign-in, optional 90-day sessions, event assignment and reset, and on-demand Excel software. See `V153_PIC_PREVIEW.md`. Synthetic preview only; public PIC gate disabled unless explicitly configured.

V149: separate staff-only scanner deployment for direct private-link access. Existing protected preview remains separate. Read `V149_STAFF_ACCESS_SETUP.md` before enabling. Synthetic testing only.

V148: signed-out screen hides event data and scanning controls; sign out preserves waiting scans, clears previous details and releases locks; participant export controls restricted to managers. API access isolation regression checks. Existing protected preview remains unchanged.

V147: safer additional namelist review, confirmed-only report exports guarded through download, separate waiting-scan statistics, stale barcode dialog invalidation. No deployment or database changes.

V146: link-only staff invitation display, no invitation QR, event-specific Stats with separate manager overview in Setup, safer camera cancellation during barcode replacement. Preview only.

V145 continues the exact Overnight 31 archive. The local vision model may emit headerless JSON string pairs; validate them through the existing strict name/barcode validator. The real two-row synthetic test remains pending. All overnight features retained.

V144: transfer owned workbook bytes to the import worker and permit same-origin blob reads in the synthetic harness; accept strictly validated string-valued table output, including agreeing redundant barcode fields. V143 main and Office jobs passed; Chromium imported 50,000 rows, while WebKit and local vision failed. V144 actual extended verification remains pending.

One current application, not a collection of earlier builds. This is the consolidated V153 release-readiness update; it is not production approval.

## Start here
- `PLATFORM_GUIDE.md`: current capabilities, limits, operations, security, device checks and release gates.
- `DEVELOPMENT_CHECKLIST.md`: current 54-item improvement roadmap.
- `TEST_REPORT.json`: local source and printed OCR self-test for this consolidated package.
- `Verify-LifeCare.command`: current macOS verification entry point.

## Structure
- `public/`: latest browser application and Studios.
- `netlify/`, `netlify.toml`, `supabase/`: unchanged functions, deployment configuration and ordered database migrations.
- `scripts/`, `finance/`, `offline/`, `ui/`: build inputs and supporting tools.
- `tests/`, `audit/`, `.github/workflows/`: cumulative regression and verification code. Older numbers in filenames identify the tests or migrations, not alternative application versions. Do not delete or rename them individually.

## Build and verification (synthetic data only)
Use Node.js 22, Python 3.11+ (CI uses 3.12), and Tesseract with its English language pack (e.g. on Linux: sudo apt-get install tesseract-ocr tesseract-ocr-eng). From the extracted project root:

```sh
python -m pip install -r offline/requirements-tested.txt
python audit/complete_verification.py --source-only --report source-report.json
```
For the full isolated verification, install Playwright, its Chromium and WebKit browsers, and Docker if running the database stage:

```sh
python -m pip install playwright
python -m playwright install chromium webkit
python audit/complete_verification.py --install --database
```
Linux browser hosts may require `python -m playwright install --with-deps chromium webkit`. The runner installs locked npm dependencies and builds the application; `npm ci && npm run build` is the standalone build command. Optional AI model downloads require separate approval. Do not use live data or production credentials.

The existing CI workflow can be run by manual dispatch. The separate archive verification branch `v134-archive-verification` checks the exact source manifest for each candidate. V143 passed all four main cloud jobs (run 48073681418) and independent Office interoperability; its extended WebKit workbook and vision tests failed. V144 requires a fresh retest. Netlify auto-build remains disabled; this package does not deploy or change Supabase.

## Physical-device acceptance (fictional data only)
After a successful build, run `python3 audit/tally_local.py` for the local synthetic platform on `http://127.0.0.1:8766`. The version is read from the current release file. Stop with Ctrl+C. For Android USB camera and OCR testing, follow the separate device-check instructions in PLATFORM_GUIDE.md. Record the device, browser, version and pass/fail for each workflow. Do not use actual participant records or production credentials. A passing synthetic test is not live service approval.

### Record physical-device acceptance
Generate the current release's blank checklist once per device:

```sh
python3 audit/device_acceptance.py new macbook macbook-results.json
python3 audit/device_acceptance.py new android android-results.json
```
Edit each PENDING value to PASS, FAIL or BLOCKED only after performing the corresponding synthetic test. Review with `python3 audit/device_acceptance.py review macbook-results.json` (or the Android filename). The review checks the release metadata version/hash and exact test IDs. A complete self-reported pass is not independently verified and does not approve production use. Do not enter participant data, credentials or other personal information. Existing result files are never overwritten by the template command.
