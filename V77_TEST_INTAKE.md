# V77 test-only intake

Upload the exact `LifeCare_V77_consolidated.zip` at the repository root on main. SHA-256: `d4a58e88f71b338d5c79d9109cb069ee234a038098ff1dbe0cd03034b203f1ab`. The workflow triggers on that archive's push, verifies all 282 source files by exact archive checksum, and builds only in an isolated CI runner. The root and archive Netlify skip-build guards remain enabled. No hosted credentials or data are used. All test data are synthetic.

The workflow also tests the actual JSZip/ExcelJS workbook-edit path independently under production CSP, audits dependencies, runs both browsers and synthetic AI/SQL/stress tests. A successful run is not production authorization. Do not upload database backups, participant data, credentials or environment files.
