# Mixamo Chrome MCP

> **0.3.0 全自动下载（实测成功）：MCP 提交导出 → 扩展接收 Mixamo 导出导航 → Chrome 官方下载 API 保存 → MCP 查询完成状态。** 不需要手动点最后一次 Download。文件保存到 Chrome 下载目录的 `Mixamo/` 子目录，重名自动编号。12 项本地测试通过，真实 X Bot / Running 全自动导出取得 Chrome 完成回执，已检查 1,813,648 字节的本地二进制 FBX 文件。升级时需重新加载扩展、允许新增的 webNavigation 权限、刷新 Mixamo 网页并连接。下文 0.2.3 的手动确认说明仅为旧版行为。

导航监听只配置 Mixamo 已观察到的存储域名和导出路径，并且只处理连接标签页中的单个活动任务。生成地址会检查 HTTPS、域名、路径、文件类型和附件名，不写入日志或持久存储。下载仍由 Chrome 安全检查；扩展不会自动接受危险文件、修改安全设置或自动重试未确认任务。网站更改地址规则时会停止匹配，不会扩大允许范围。

一个实验性的本地 MCP：通过 Chrome 扩展连接你**日常浏览器中已经登录的 Mixamo 标签页**。不启动自动化登录浏览器，不提取 Cookie，也不调用 Adobe 私有 API。

已于 2026-12-09 在 Windows 上实测：复用登录、搜索动画、选中动画、读取参数、修改复选框与数字参数，并通过另一次 MCP 调用读回。详细记录见 [VALIDATION.md](VALIDATION.md)。项目与 Adobe 无隶属关系。

## 安装

需要 Node.js 22+、Chrome 116+、一个正常登录的 Mixamo 账号。

```sh
npm ci
npm run setup
```

1. 在日常 Chrome 打开 `chrome://extensions`，开启开发者模式，加载输出路径中的 `extension-local/` 文件夹。
2. 配置 MCP 客户端。例如 Codex：

   ```sh
   codex mcp add mixamo-chrome -- node /项目绝对路径/src/mcp.js
   ```

3. 打开新的 MCP 客户端会话，或先运行 `npm run bridge` 启动本地桥接服务。
4. 在已登录的 Mixamo 标签页点击扩展图标，选择 **Connect this tab**。扩展只操作你主动连接的这一个标签页。
5. 先调用 `mixamo_connection`、`mixamo_status`，再搜索、选择动画和读取参数。

`extension/` 是源代码，**实际应加载 setup 生成的 `extension-local/`**。后者含有本机随机连接令牌，已被 git 忽略，禁止上传或分享。令牌不属于 Adobe 登录凭证。Windows 配置保存在 `%LOCALAPPDATA%/MixamoChromeMCP/config.json`。

## 目前支持

- `mixamo_connection`：检查连接。
- `mixamo_status`：读取登录指示、角色与动画选择。
- `mixamo_list_animations`：列出当前页可见动画及 ID。
- `mixamo_search_animations`：改变当前标签页的搜索条件，等待新结果。
- `mixamo_select_animation`：按当前结果页中的 ID 选择动画。
- `mixamo_get_parameters`：读取当前控件与参数值。
- `mixamo_set_parameter`：修改并读回单个复选框或数字参数。

**0.2.0 新增下载提交/进度查询，以及辅助角色上传**，目前通过本地测试，需重新加载扩展后做真实传输验证。角色文件选择和自动绑骨关节点仍由用户在网页完成。Trim 两端目前只读。选择动画后部分控件会稍晚出现，可以再次读取参数；控件没有提供 min/max 属性时，本地服务不能据此强制范围。参数验证指 DOM 控件值，不等于验证骨骼动画计算结果。当前登录判断使用英文 Log in / Log out 标签。

## 连接与安全

本地服务只监听 `127.0.0.1:18767`，使用随机令牌认证。扩展只获得 Mixamo 网站和本地桥接地址权限，不提供任意 JavaScript 执行功能。任何拿到本地令牌的程序或扩展均能控制连接的标签页，请保持令牌私密。

在扩展里点击 **Disconnect** 可停止浏览器控制。关闭标签页会断开连接，重新启动 Chrome 后需要重新连接目标标签页。桥接服务作为独立后台进程保留，MCP 会话退出不会自动关闭它。

## 开发与验证

```sh
npm test
npm run check
npm audit
```

修改扩展源代码后运行 `npm run setup`，在 Chrome 扩展页重新加载扩展并重新连接。诊断工具：`node src/client.js mixamo_connection`。

扩展界面 0.1.1 提供中文面板、原创图标、连接状态卡片和可展开的连接详情。更新后需在 Chrome 扩展页点击该扩展的重新加载按钮，随后回到 Mixamo 页面重新连接。

源代码采用 MIT 许可证。Mixamo 网站、模型和动作资产不包含在本项目中，其服务条款和资产许可仍然适用。

## 0.2.0 传输工具

重新加载扩展并允许新增的下载权限，刷新 Mixamo 页面再连接；旧 MCP 客户端也需要重启加载新工具。

- `mixamo_download_animation`：带稳定的 `request_id` 提交一次导出，支持 FBX for Unity、带/不带皮肤、24/30/60 FPS 和关键帧压缩选项。
- `mixamo_download_status`：用原 ID 查询。只有匹配到 Chrome 下载记录且状态为 complete 才表示文件已下载，提交本身不等于完成。文件保存在 Chrome 配置的目录，可能出现正常的另存为窗口。
- `mixamo_open_character_upload`：打开上传对话框，由你选择 FBX/OBJ/ZIP 文件。工具本身不读取或上传本机文件。
- `mixamo_upload_status`：读取处理进度、关节点和审核提示；对话框关闭不等于上传成功。

同一下载 ID 不会重复点击。回执按 Mixamo 来源、文件类型和三分钟开始时间窗口匹配，因此测试期间不要手动并行下载其他 Mixamo 文件。来源缺失、多个候选或提交不明时，保留原任务并人工检查 Chrome，不能自动换 ID 重试。未确认任务会阻止本次浏览器会话继续导出。任务记录可跨扩展后台重启保留，但不跨 Chrome 重启；重启也不能证明旧任务未执行。

新增下载权限允许访问 Chrome 下载元数据；当前实现仅查询任务时间窗口或明确下载 ID，并只返回匹配的 Mixamo 文件记录，不返回带签名的下载链接。完成状态只证明 Chrome 保存了文件，不证明 FBX 内容正确。
