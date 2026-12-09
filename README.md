# Mixamo Chrome MCP

[简体中文](README.zh-CN.md)

Connect an **already signed-in Mixamo tab in your normal Chrome browser** to an MCP client. This independent project uses a small Manifest V3 extension and a loopback-only Node.js bridge. It does not launch an automated login browser, extract cookies, or use Adobe's private API.

**Experimental, not an Adobe product.** Mixamo's webpage can change. This MVP handles catalog browsing and animation controls. Character upload, auto-rig markers, and FBX downloads are not implemented yet; use the Mixamo page for those operations.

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
