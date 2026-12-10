# V149 — Staff scanner deployment (synthetic preview only)

## Purpose

The protected administrator preview remains intact. A separate public **software shell** on a new Netlify site can open a staff invitation directly when tapped from messaging apps. This is not public access to participant data. Each request must present a valid, unexpired, unrevoked staff invitation and is restricted to the assigned event. The invitation is a bearer credential and must not be forwarded; do not use real participant information in this preview.

The consolidated repository includes `staff-site/` as an independent Netlify project. It contains only the scanner shell and a dedicated API function; no launcher or administrative API is deployed there. The public function does not accept an administrator code, PIC code, or any manager route, and requires shared workspace authorization, rate limits and the existing persistent database. Its server secret never belongs in the browser. Both sites use the same event storage and revocation state. Only invitations explicitly issued for the configured public scanner origin are accepted there; old protected-only invitations cannot be converted merely by changing the link hostname.

## Before changing anything

1. Keep the existing Netlify `appsplatform` protected preview and its branch `lifecare-v145-netlify-preview` working. Do not deploy `main` or remove existing site protection.
2. Review the existing synthetic Supabase workspace configuration. Both sites must use the **same initialized SQL workspace** (`ADMIN_WORKSPACE_SQL=true`) and same synthetic tally project/storage mode. If the existing administrator site still uses Blob workspace storage, stop here: review and verify the existing workspace migration/initialization workflow before switching either site. V149 does not run any migrations or initialize a workspace automatically.
3. Keep the existing MFA policy. The new link-only staff site is deliberately unavailable when MFA is enabled; never turn MFA off merely to make this work. This preview is for fictional test data only, not approved for real screening records.
4. Create a separate GitHub branch with the full V149 source. Do not replace main or the verified V148 preview until reviewed. Create a new Netlify site from the reviewed branch and set Base directory to `staff-site`, so its own `netlify.toml` takes precedence. Its build command is `node scripts/build-staff.mjs`, publish directory `public`, functions `netlify/functions`, relative to that base. The public staff site needs no Netlify visitor account. Keep the admin site protected.

## Staff site configuration (Functions unless noted)

| Variable | Required value |
|---|---|
| `LC_STAFF_SITE` | `yes` (build and functions) |
| `TALLY_DATABASE_PREVIEW` | `true` |
| `TALLY_STAFF_LINKS_ENABLED` | `true` only when ready for synthetic testing |
| `ADMIN_WORKSPACE_SQL` | `true` — verified shared SQL workspace required |
| `TALLY_ALLOWED_ORIGIN` | Exact new HTTPS staff site origin, no trailing slash |
| `TALLY_SUPABASE_URL` | Existing dedicated synthetic project URL |
| `TALLY_SUPABASE_SECRET` | Server-only secret for that project (prefer separate revocable secret) |
| `TALLY_STORAGE_MODE` | Same mode as existing synthetic administrator site |
| `TALLY_EVENT_TRANSACTIONS` | Same setting as existing synthetic administrator site |
| `TALLY_REQUIRE_MFA` | Must not be `true` for this specifically link-only synthetic environment; do not change an existing MFA requirement |

Do not set `TALLY_ADMIN_CODE` on the staff site. Do not put secrets in GitHub, static assets, browser variables, screenshots or chats. The public endpoint refuses to run if the required preview, staff-link, or shared SQL flags are missing. It also fails closed if the shared workspace cannot be read or Sample Tally is disabled/restricted. The database project must be synthetic-only.

## Administrator preview configuration (after staff site is verified)

Deploy the reviewed V149 source on the protected administrator preview branch. Retain existing settings and verify the shared SQL workspace described above. Set `TALLY_STAFF_ORIGIN` to the exact HTTPS origin of the new site, and `TALLY_STAFF_LINKS_ENABLED=true` in the Functions environment for that preview only. Newly generated staff invitations will point to this origin. PIC invitations still point to the protected site. Old invitation links are not rewritten; revoke/reissue them as appropriate. If the staff origin is not configured, the admin site still generates the existing protected-preview invitation URL; it is not one-tap staff access.

## Acceptance checks

- Open public staff site without invitation: no event data, no staff code requested.
- Generate a new staff invitation in the administrator preview. Send it only to the named fictional scanner. Tap directly from WhatsApp on a phone without Netlify authorization. Verify scanner tab opens and camera permission works. Android/iOS webview support is not yet verified; do not claim all messaging apps work until tested.
- Scan a fictional barcode, check administrator tally and leading zeros. Test repeated scan, offline pending scan, reconnect. Do not clear site storage when pending scans exist. Offline cached data on previously authorized devices may remain accessible until expiry/revalidation; revocation blocks server requests immediately after revocation is committed, not retroactive deletion of offline data.
- Verify another event, expired/revoked link, PIC/admin codes, manager routes and missing credentials are rejected.
- Disable the tool in the shared workspace and verify staff access stops; verify the server rejects requests if the workspace is unavailable. Check CORS/origin, rate limit and security headers.
- Re-test normal administrator login speed, which was reported slow; V149 retains the earlier request optimization but makes no measured speed claim.

## Rollback

Disable `TALLY_STAFF_LINKS_ENABLED` on both sites, redeploy/restart as required, and revoke outstanding staff invitations. The protected V148 deployment was not changed by preparing this package. Never remove the separate admin preview protection. Production use requires an independent security/privacy review, physical mobile and browser tests, and confirmation that the shared workspace is initialized in the correct synthetic project.

## Known limitations

Full Netlify build, live Supabase integration and actual messaging-app tap/camera tests were not run here. Vendor libraries are generated by the configured Netlify build; the source ZIP is not a standalone static deployment. The staff shell reuses existing offline scanner code; optional OCR and administrator-only tools are not supported by the staff site. Invitation links are bearer credentials, not identity-bound device authentication. Public shell source includes hidden manager UI code for compatibility, but no manager API is accessible through the public endpoint. Site URLs and secrets are intentionally not prefilled.
