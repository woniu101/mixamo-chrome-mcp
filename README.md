# Mixamo Chrome MCP

Control one already signed-in Mixamo tab in your normal Chrome profile using a local MCP server and a compact browser extension. No cookie, password or Adobe-token extraction. No separate automated sign-in browser. Unaffiliated with Adobe.

[中文说明](README.zh-CN.md) · [Workflow](WORKFLOW.zh-CN.md) · [Validation evidence](VALIDATION.md)

## Install / update

Requires Node.js 22+, Chrome 116+, and a normal Mixamo login.

```sh
npm ci
npm run setup
```

Load the generated `extension-local/` as an unpacked extension in `chrome://extensions`. Configure your MCP client with `node /absolute/path/src/mcp.js`, then connect the intended Mixamo tab using the extension popup. On updates, reload the extension, refresh Mixamo and reconnect. Restart the MCP client to discover newly added tools.

`extension-local/` contains a machine-local pairing token and is git-ignored. Never publish it. Windows configuration lives under `%LOCALAPPDATA%/MixamoChromeMCP/config.json`. The original compact 320px popup is preserved.

## Capabilities and status

Version 0.4.1 exposes 19 tools: connection/status; animation search/list/selection; parameter read/write with indexed trim; character search/pagination/selection; automatic export and exact download receipt polling; direct chunked local FBX/OBJ/ZIP upload; upload/rig status, constrained rig controls and experimental marker dragging; playback/frame/skeleton/camera controls; and active-bound-tab screenshots.

**Live verified:** signed-in tab reuse; animation search/selection; character switching and animation pagination; trim readback; rigged FBX and unrigged OBJ upload; skeleton LOD, five marker groups with symmetry, automatic rigging and character acceptance; skeleton screenshots and paused frame seeking; and unattended custom-character Idle/Running/Jump exports. Three completed downloads were parsed as binary FBX with 25 bones, identical bone hierarchy and valid animation curves. Idle includes mesh/skin; Running and Jump are animation-only. Repeating original request IDs returned the same completed receipts. Twenty-one Node tests pass. One successful humanoid workflow does not establish arbitrary-model quality or every Mixamo feature. See the validation record.

Keep Chrome awake and the connected tab active. An occluded/suspended window can stall WebGL loading; desktop automation may need to bring the existing window forward. Export preparation may exceed a short diagnostic wait: continue polling the original job instead of resubmitting. No browser security setting needs to be changed.

Use stable request IDs for uploads and downloads. Repeated submitted IDs never resubmit. Unknown outcomes must be inspected under the original ID, never automatically retried under a replacement ID. Uploads send the explicitly requested file to Adobe and can change the active character. File submission and a closed dialog are not proof of successful rigging.

Automatic exports save under `Mixamo/` inside Chrome’s download directory, with unique filenames. The extension matches only the bound tab and an observed vendor export host/path, then uses Chrome’s downloads API. Signed URLs remain private to the download callback. Browser security checks remain enabled. Other export format combinations are implemented but not all live verified. A read-only binary FBX inspection utility is available at `scripts/inspect-fbx.py` (Python standard library only).

## Development

```sh
npm test
npm run check
npm audit
node src/client.js mixamo_connection
node src/client.js
```

The final command lists registered tools. Screenshot diagnostics require an output PNG path rather than printing image data. Bridge listens only on 127.0.0.1:18767, authenticates a random token, rejects web origins, and does not expose arbitrary JavaScript execution. Screenshot requests require the connected Mixamo tab to be active. Rig controls use a current descriptor to reject stale selections.

MIT source license. Mixamo service and asset licenses remain applicable; models, animations, credentials and local pairing configuration are not included in this repository.
