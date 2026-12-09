LIFECARE OFFLINE STUDIOS (V19)
The archive contains software only. No cloud storage and no server-side document processing.
1. On an approved computer download this archive before selecting client files. Extract it into a non-synced folder.
2. Disconnect Wi-Fi, Ethernet, mobile data, VPN and any other external network access. For stronger assurance ask IT to block all outbound connections. Do not rely on navigator.onLine alone.
3. For simple PDF merge/extraction open pdf-offline.html directly in an approved desktop browser. No Python required. If local HTML execution is restricted, use the full desktop toolkit below.
4. For the full toolkit, install approved Python 3 beforehand. Open a terminal in this folder and run: python start.py (or python3 start.py). Open http://127.0.0.1:8765. This server is loopback-only and does not log requests or accept uploads.
5. Work on local, non-synced files. Keep the device disconnected. Export directly to an approved non-synced folder. Close all studio tabs and stop the local server with Ctrl+C before reconnecting.
6. Disable browser extensions, cloud spell checking, translation, clipboard syncing and automatic upload/backup of the working and download folders according to IT policy. Do not use unapproved devices. Deleting or clearing a session is not secure erasure.
Offline downloads are independent copies: later administrator visibility changes do not revoke them. Do not redistribute without approval. The online Studio's CSP blocks scripted connections but is not a substitute for a network firewall. Neither mode removes traces already present on a device or website access logs generated before disconnection.
No actual client records should be used until IT verifies the exact deployed build and offline workflow. Runtime libraries, PDF compatibility and phone browsers must be tested with synthetic documents. AI enhancement is disabled until a fully local model is verified. The full desktop toolkit requires Python; standalone PDF merge/extract is intended for desktop browsers. Mobile local HTML handling varies.

V31 optional desktop-only advanced utilities (not browser or mobile features):
Prepare IT-approved PyMuPDF, python-docx (visual Word only), Tesseract and chosen language packs before disconnecting. No auto-installation. Use new output paths in a non-synced folder.
python advanced.py protect input.pdf protected.pdf
python advanced.py ocr input.pdf extracted.txt --lang eng
python advanced.py visual-word input.pdf visual.docx
Add --source-password if the input is encrypted. Passwords are prompted, not supplied on the command line. OCR writes text only, not a searchable PDF. Visual Word conversion places page images in DOCX; text is not editable. No guarantees of secure erasure or absence of operating system traces.

V35 additional optional desktop utilities (not yet browser tools):
python advanced.py replace-text input.pdf revised.pdf
python advanced.py editable-word input.pdf editable.docx
Text replacement accepts one unique exact horizontal PDF text span, printable ASCII replacement, and only text that fits within the original span. It removes the matching text and inserts editable/searchable Helvetica text in the original location; original font and layout may differ. It is not a secure redaction tool. Input password, when needed, is prompted with --source-password. Review all pages. Editable Word conversion preserves approximate page dimensions, text sizes/styles, detected simple tables and embedded raster images in reading order. It does not preserve exact layout, original image coordinates, vector graphics, merged cells or all complex tables. Test only on copies. Review PyMuPDF licensing before organization-wide distribution.

V36 desktop clean-copy / raster redaction (optional, locally tested with synthetic data):
python advanced.py raster-clean input.pdf clean.pdf --dpi 150
python advanced.py raster-clean input.pdf redacted.pdf --marks rectangles.json --dpi 200
The optional JSON file is a list of rectangles: [[1,0.1,0.1,0.9,0.25]], meaning page 1, normalized left/top/right/bottom in the rendered view. Review the entire output. Original selectable text, embedded files, metadata, links, forms and signatures are not copied; any visible unmarked sensitive content remains. Not certified redaction. Use only approved devices and keep external connections disconnected.

V37 optional native Excel PivotTable file generation (desktop Python, openpyxl 3.1.x):
python pivot.py source.xlsx output.xlsx --row Company --column Month --value Sales --operation sum
CSV is also supported. All selected source rows must have two nonempty grouping fields and a finite numeric value. Output includes a real OOXML PivotTable definition, pivot cache, selected source data and precomputed totals. Refresh/interaction in Microsoft Excel still requires testing. Because the workbook contains the underlying data, treat it as confidential; do not share it as a summary-only file. Use a new output path, non-synced folder and approved disconnected computer.
V37 browser PDF text edit: supports only a single equal-length plain ASCII literal Tj fragment in a supported content stream. Rejects unknown syntax and verifies selectable output text. Not secure redaction; source objects may remain in the exported document. Runtime PDF library testing is still required.
