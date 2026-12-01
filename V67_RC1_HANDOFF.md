# LifeCare V67 RC1 — verified source freeze and cutover checklist

Status: development release candidate; not production approved or deployed.

## Exact verified baseline

- Source-producing commit: `895c4ce7f4c5f710be85c0ae14e25bafde7522ca`
- [Successful consolidated workflow](https://github.com/Felixk97/WechatLiked-Platform/actions/runs/46644115365)
- [Verified source artifact](https://github.com/Felixk97/WechatLiked-Platform/actions/runs/46644115365/artifacts/15486838210)
- [Verification reports](https://github.com/Felixk97/WechatLiked-Platform/actions/runs/46644115365/artifacts/15486698749)
- Extract the inner `lifecare-v67-consolidated-candidate.zip` from the Actions artifact. SHA-256: `e1655ab88bc3d48b12c7391d714e27a71085d94f8cc821b597aa9ebeec3ff55f`. Do not substitute the original V67 archive in the repository root.
- GitHub Actions artifacts can expire. Keep an authorized durable copy of the inner archive and its reports outside the artifact retention period.
- 233 JS + 34 Python tests passed; all core automated checks, seven model smoke tests and ten stress checks passed; npm/Python audits returned zero advisories in that run. Rebuilt ExcelJS passed both browser engines and independent worksheet hash verification.
- Isolated Supabase Auth/PostgREST integration and populated migration rehearsal passed in runs 46634558946 and 46636275306; these do not constitute hosted end-to-end acceptance.

## Remaining deployment gates (in order)

1. Keep Netlify skip-build configuration and legacy snapshot storage active. Do not rerun the empty-database SQL verification scripts on the existing project.
2. Obtain an independent, access-controlled logical backup of the hosted database using the official [Supabase backup/restore guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore). Verify restoration in a separate authorized environment. Store backup outside the database and never in this public repository, CI artifacts or chat. A protected same-database snapshot is not an independent backup. For free projects, use the CLI/pg_dump procedure; daily dashboard backups require an eligible plan. Do not change plan or restore over the existing database without approval.
3. Rotate any previously exposed API secret and retire the old one after replacing authorized server-side configurations. Do not paste secrets into chat, commits or browser code.
4. Configure an authorized HTTPS test deployment using synthetic records only, once approved. Use exact RC1 archive with Node 22. Inspect `audit/deployment_preflight.py` and validate environment variables privately. Use separate test-scoped secrets; keep email, automatic deletion, commercial AI and SQL workspace bootstrap disabled until explicitly reviewed. Minimum admin password is eight characters; use a strong unique password and random 64-hex tally administrator code.
5. Coordinate a maintenance window; drain offline queues and stop old application writes. Recheck hosted snapshot and backup against the current state immediately before migration. Permanent relational activation closes legacy RPC access; activate only with explicit cutover authorization and matching app settings (`TALLY_STORAGE_MODE=relational`, `TALLY_EVENT_TRANSACTIONS=true`, `TALLY_DATABASE_PREVIEW=true` for authorized synthetic testing). Do not reactivate stale snapshot data if relational writes have occurred. Recovery must preserve all accepted post-cutover scans.
6. Perform hosted REST, staff account binding, actual TOTP MFA and access revocation tests using separately authorized synthetic accounts. Use configured publishable key and server-only secret; never weaken permissions for testing. Confirm actual Netlify preview configuration before sending requests.
7. Complete physical Android camera, offline sync and two-device acceptance; native Excel PivotTable refresh; optional email delivery; independent security review, retention and commercial model licensing approval. Passing CI is not a clinical or production certification.

No source changes, production deployment, hosted data modification, paid service provisioning or activation are performed by this document.
