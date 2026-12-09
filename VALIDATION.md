# Validation status

## 0.4.0 expansion — live acceptance pending

Eighteen local tests and syntax checks pass; npm audit reports zero vulnerabilities. Tests cover file chunk offsets/resume, absolute path/type/size checks, whole-file SHA-256 verification before submission, duplicate file-input dispatch prevention, playback pause-before-seek, out-of-clip frame rejection, character ID parsing, indexed trim and existing download/bridge protections. Implemented 19 MCP tools. New character catalog/selection, upload, rig controls/marker dragging, trim, preview and screenshot features require extension 0.4.0/protocol 4 and actual webpage acceptance; no real model upload or rigging success is claimed yet. Marker dragging is experimental. Existing 0.3.0 automatic FBX evidence below remains valid for that tested version. Historical sections describe their own versions only.


## Automatic downloads 0.3.0 (live verified)

Replaced manual final confirmation with automatic export submission plus a narrowly filtered webNavigation listener and chrome.downloads.download. Only the bound tab's top-level navigation to the observed Mixamo S3 export host/path can trigger a download, and only while exactly one automatic export job is active. Signed URL stays in memory within the callback; Chrome receives it directly. The Mixamo tab is restored to its previous route, and the returned download ID is persisted for exact polling instead of heuristic receipt matching.

Twelve local tests passed, including exact tab/frame/host/path validation, spoofed URL rejection, output filename filtering, one automatic API call under duplicate navigation events, uncertain initiation without replay, no URL leakage in results, and exact download-ID completion polling. Live verification succeeded on 2026-12-09: extension 0.3.0, protocol 3 and the existing signed-in Chrome tab automatically exported X Bot / Running as FBX for Unity, with skin, 30 FPS and no keyframe reduction. No user click was requested or used during export. The original job resolved to Chrome download ID 37, state complete, exists true, danger safe, no error, and 1,813,648 bytes received. The saved file had the binary FBX signature and format version 7700. Repeating the same request ID returned the same completed job and download ID without another export. The Mixamo tab was restored, remained signed in and answered status afterward. This verifies one real end-to-end unattended export; Unity import, skeletal animation playback and cross-platform reliability are not covered. File paths, credentials and signed URLs are omitted from this public report. Applying this change requires reloading extension 0.3.0, allowing the webNavigation permission and refreshing the Mixamo page. Previous assisted-flow verification below applies to 0.2.3.

## Assisted download 0.2.3 (historical)

**Live assisted flow passed on 2026-12-09.** Extension 0.2.3 prepared FBX for Unity, with skin, 30 FPS and no keyframe reduction for X Bot / Running. The tool returned awaiting_user_confirmation. After the user clicked the final Download button in Mixamo, the same request ID resolved to Chrome download ID 36 with state complete, exists true, 1,813,648 bytes received and no error. A local file check confirmed a matching size and a binary FBX header. This verifies preparation, trusted confirmation, receipt correlation and file saving; skeletal animation playback and Unity import are not covered by this check. File paths and account data are omitted from this public report.

The user supplied a screenshot of a completed manual X Bot@Running.fbx download (about 1.7 MB). This confirms manual downloading works in that environment; it does not establish the exact cause of the previous synthetic-click failure. The content script previously used HTMLElement.click() for final confirmation, which does not create trusted user activation.

The current download tool prepares settings only and returns awaiting_user_confirmation. A real page click arms receipt matching. Ten tests passed, including preparation without clicking the final button and rejection of premature receipt matching. Syntax checks passed. Live verification of this updated assisted flow is pending extension reload and page refresh. The successful manual download is not silently assigned to the earlier uncertain automatic export. Earlier automatic-submission notes below are historical.

Live verification passed on 2026-12-09 using Windows, the user's normal signed-in Chrome profile, a locally loaded Manifest V3 extension, and the real stdio MCP client. No Adobe cookies or credentials were copied into the bridge.

Verified acceptance path:

1. `mixamo_connection` reported `connected: true`.
2. `mixamo_status` reported `logged_in: true` and 48 visible animation cards.
3. `mixamo_search_animations` changed the existing walking search to running and returned a new page of 48 cards (228 results reported by the page).
4. `mixamo_select_animation` selected the public catalog item Running, ID `117750901`. `mixamo_get_parameters` returned Overdrive, arm-space, trim endpoints, mirror and inplace.
5. `mixamo_set_parameter` changed mirror from false to true; a separate MCP read returned true. It was then restored to false.
6. A numeric arm-space change from 50 to 55 was read back by a separate MCP call and then restored to 50.
7. An independent browser DOM observation confirmed the Running selection and restored controls. This validates visible page state, not the correctness of rendered skeletal motion.

Automated checks: 5 tests passed; JavaScript syntax checks passed; npm audit reported 0 vulnerabilities after updating Zod to 4.6.7 or newer.

Limits: this is an experimental prototype verified in one local environment, not a cross-platform or long-duration reliability claim. Upload, rigging markers and animation downloads are not implemented. Trim endpoints are read-only. Selection may return while extra motion-specific controls are still arriving; call `mixamo_get_parameters` after selection for the latest controls. Numeric fields without DOM min/max attributes cannot provide server-enforced bounds. No model files, account identifiers, cookies, screenshots or pairing tokens are included in this report.

## Extension UI 0.1.1

Redesigned the popup with a Chinese interface, an original M/node icon, connection status card, action states and expandable diagnostic details. PNG icons are included at 16, 32, 48 and 128 pixels, with an editable SVG source. The same popup HTML/CSS/JS was served locally with a mock Chrome runtime and inspected in a browser: connected and disconnected rendering, reconnect/disconnect buttons, translated error messaging and expanded details all worked with no horizontal overflow at 368px. This visual check does not claim the installed Chrome extension was reloaded; reload it in chrome://extensions to apply the generated extension-local update.

## Extension UI 0.1.2

Increased panel width to 400px and readable type sizes: 22px state heading, 14px descriptions, 15px buttons, and at least 12px for supporting text. Replaced the tiny English caption with Chinese, shortened button and guidance copy, increased spacing and contrast, and removed decorative rings and arrows. Connected, disconnected and error states were inspected in the same local browser preview. No horizontal overflow was observed. Long error/detail content scrolls within the 600px popup height limit. JavaScript syntax checks passed and the machine-local extension folder was regenerated.

## Extension UI 0.1.3

Implemented the user-approved compact concept: 320px wide and about 235px tall with details collapsed. Removed the large status card and onboarding steps; kept a single status line, short description, connect/disconnect actions and expandable diagnostics. Inspected the actual popup files in a browser with a mock Chrome runtime: dimensions matched, details expanded, connect updated the status, and disconnect cleared the tab ID and disabled its button. Syntax checks passed and extension-local was regenerated. Applying this update to an already loaded Chrome extension still requires a manual reload.

## Transfers 0.2.0

Live Mixamo download options were inspected: FBX for Unity, skin, frame rate and keyframe reduction matched the implementation. Ten local tests passed, including synthetic export option application, upload marker-state detection, safe receipt matching and the background job lifecycle (duplicate-ID replay, conflicting options, active-job exclusion and completion readback). New tools have not yet been exercised against a reloaded real extension. No successful file download or model upload is claimed for this version.

## Live transfer probe / 0.2.1

The live connection and search succeeded, but transfer actions returned Unsupported action. A version handshake confirmed that Chrome was still running a legacy extension (no protocol version advertised). No download was submitted. Added explicit extension protocol negotiation and page-script version checks: old code is rejected before transfer submission with reload/refresh guidance. Ten tests passed, including rejection of a legacy peer. The browser must load extension 0.2.1 and refresh Mixamo before live export verification can continue.

## Live export submission / 0.2.2

The reloaded extension advertised version 0.2.1 and content protocol 2. Using the existing signed-in tab, the MCP selected Running on X Bot and submitted one FBX for Unity export with skin, 30 FPS, no keyframe reduction. Mixamo displayed Preparing download and navigated to its storage host. Chrome then showed ERR_BLOCKED_BY_CLIENT. No completed file download or FBX validity is claimed. The tab was returned to Mixamo; no replacement export was submitted. The original request ID is retained for status inspection.

Fixed status routing so download_status can read the original receipt even when the connected tab has navigated outside Mixamo. Other commands still require the tab to be on Mixamo. This routing fix requires an extension reload to take effect; it does not bypass browser blocking. Signed export URLs and account data are excluded from this report.
