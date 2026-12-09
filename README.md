# Mixamo Chrome MCP

> **0.3.0 automatic download (live verified):** MCP submits the export, observes the bound tab's navigation to the exact Mixamo export host, and saves it using `chrome.downloads.download`. No final manual click is required. Poll the original request ID until Chrome reports complete. Files are stored in `Mixamo/` within Chrome's downloads directory, with unique filenames. Twelve local tests passed. A real unattended X Bot / Running export completed through Chrome download ID 37, and its local 1,813,648-byte binary FBX file was checked. Reload the extension, allow its new webNavigation permission, refresh Mixamo and reconnect when upgrading. Older manual-confirmation instructions below describe 0.2.3 and are superseded for 0.3.0.

The navigation listener is filtered to the exact observed Mixamo storage host and `/system/tmp/export_` path, and only acts for the connected tab with one active automatic job. The generated URL is validated for HTTPS, host, path, file type and attachment name. It is never logged or persisted. Chrome's security scanning remains in effect; the extension does not accept dangerous downloads or modify security settings. A rejected download remains uncertain/interrupted and is not replayed automatically. If Mixamo changes its export host/path, the parser stops matching instead of broadening access.

[简体中文](README.zh-CN.md)

Connect an **already signed-in Mixamo tab in your normal Chrome browser** to an MCP client. This independent project uses a small Manifest V3 extension and a loopback-only Node.js bridge. It does not launch an automated login browser, extract cookies, or use Adobe's private API.

**Experimental, not an Adobe product.** Mixamo's webpage can change. This prototype handles catalog browsing, animation controls, download submission/status, and assisted character upload. The new 0.2.0 transfer tools have passed synthetic tests; live transfer verification is pending an extension reload. Auto-rig markers and file selection remain manual.

Live Windows verification passed on 2026-12-09: existing login reuse, search, selection, parameter reads, and checkbox/numeric edits with readback. See [VALIDATION.md](VALIDATION.md) for evidence and limits.

## Requirements

- Node.js 22+ and Chrome 116+
- A Mixamo account, signed in normally at https://www.mixamo.com
- An MCP client supporting stdio (including Codex)

## Install

```sh
npm ci
npm run setup
```

Setup generates `extension-local/` containing a machine-specific local bridge token. **Load that generated folder, not `extension/`. Never publish or share `extension-local/`.** The token is stored under `%LOCALAPPDATA%/MixamoChromeMCP/config.json` on Windows or `~/.config/MixamoChromeMCP/config.json` elsewhere; it is unrelated to your Adobe login.

1. Open `chrome://extensions` in your normal Chrome profile. Enable Developer mode and choose **Load unpacked**, selecting the printed `extension-local/` path.
2. Add the MCP server using absolute paths:

   ```sh
   codex mcp add mixamo-chrome -- node /absolute/path/to/mixamo-chrome-mcp/src/mcp.js
   ```

   Or configure another client with `command: "node"` and `args: ["/absolute/path/to/src/mcp.js"]`.
3. Start a new MCP client session, or run `npm run bridge` while checking the extension. The MCP entry starts the local bridge automatically when needed.
4. Open your signed-in Mixamo tab, click this extension's toolbar icon, and choose **Connect this tab**. Exactly one tab is bound. Multiple tabs are never guessed.
5. Run `mixamo_connection`, then `mixamo_status` and `mixamo_list_animations`. Search for `walking`, select an ID from those results, then read its parameters.

The bridge is a background process independent of an MCP session. Disconnect in the extension to stop browser control. `npm run bridge` runs it in the foreground and prints errors when troubleshooting; do not start another while port 18767 is in use. Closing the bound tab disconnects it. Restarting Chrome requires selecting the intended tab again.

## Tools

| Tool | Behavior |
|---|---|
| `mixamo_connection` | Check extension/bridge connectivity |
| `mixamo_status` | Read login indicator, character and selection |
| `mixamo_list_animations` | Read visible cards and IDs |
| `mixamo_search_animations` | Change the search in the bound tab and await new results |
| `mixamo_select_animation` | Select a visible result ID and await controls |
| `mixamo_get_parameters` | Read values, types and DOM-provided limits |
| `mixamo_set_parameter` | Change and verify one checkbox/numeric control |
| `mixamo_download_animation` | Submit an export with a stable request ID |
| `mixamo_download_status` | Inspect the original job and matched Chrome download |
| `mixamo_open_character_upload` | Open the dialog for manual file selection |
| `mixamo_upload_status` | Read processing/marker/review prompts |

Trim endpoints are read-only because two inputs share their name. A reported parameter change verifies the DOM control value; it does not prove the rendered animation has recomputed. Search/selection timeouts are explicit: inspect the page rather than blindly retrying a write. Account login, CAPTCHA, and Google sign-in are always handled normally by you in Chrome.

Some animation-specific controls arrive after selection; call `mixamo_get_parameters` again for the latest controls. Numeric bounds are enforced only when the live DOM exposes them. The parser currently expects Mixamo's English login/logout labels.

## Local access

The server binds only `127.0.0.1:18767`. HTTP requires a random bearer token and rejects Origin-bearing requests. WebSockets accept Chrome extension origins and require the same token. Commands are an allowlist, one at a time, with correlated responses and bounded waits. There is no arbitrary JavaScript execution command, cookie/storage-reading command, remote upload, or account credential collection. Any local process or extension with this token can operate the bound tab; keep the generated token private.

Source is in `extension/`. After editing it, run `npm run setup`, reload the unpacked extension and reconnect the tab. Re-run setup after changing the local config. The default CSP pins WebSocket access to port 18767; changing the port also requires updating `extension/manifest.json`.

## Development

```sh
npm test
npm run check
npm audit
```

Tests cover bridge authentication, origin rejection, message correlation, disconnects, concurrent calls, and DOM parsing/control validation using synthetic HTML. They do not replace a real signed-in Chrome test. See `VALIDATION.md` for the actual verification status of this checkout.

## License

MIT for this original implementation. Mixamo and Adobe are trademarks of Adobe; their website and assets are not part of this repository. You are responsible for following the service's terms and the licenses of models/animations you use.

## Transfers (0.2.0, live verification pending)

Reload the generated extension and grant Chrome's added `downloads` permission. Reload the Mixamo page too, then reconnect, so it uses the new content script. Restart existing MCP clients to load the new tools.

Pass a stable `request_id` to `mixamo_download_animation`, for example `running-unity-export-001`, with `format: "fbx_unity"`, `skin: true`, `fps: 30`, `keyframe_reduction: "none"`. Poll `mixamo_download_status` using that same ID. Reusing it does not click Download again; different options on that ID are rejected. Chrome saves to its configured download location (or displays its normal Save As prompt). Completion reports a Chrome download ID, filename, state and received bytes, not FBX content validity. No download URLs or signed query strings are returned.

Matching uses the exact Mixamo referrer host, supported file extension, and a three-minute start window. Do not initiate other manual Mixamo downloads during this period. If the browser omits the referrer, there are multiple candidates, or submission is uncertain, inspect Chrome manually; the server does not replay automatically. Unconfirmed jobs block additional exports for the current Chrome session. Job records persist across extension service worker restarts in session storage, not across browser restarts. Do not use a browser restart as evidence that an uncertain export failed.

`mixamo_open_character_upload` opens the normal upload dialog without reading or transmitting any local file. Choose the intended FBX/OBJ/ZIP yourself in Chrome, then inspect `mixamo_upload_status`. Marker placement and review stay manual. Dialog disappearance is not an upload-success claim.

The downloads permission technically permits Chrome download metadata access; this implementation queries only the time window or specific ID of an initiated export and only exposes matched Mixamo records.
