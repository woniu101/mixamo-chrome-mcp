# Mixamo Chrome MCP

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

**角色上传、自动绑骨关节点和 FBX 下载尚未实现**，这些步骤仍在 Mixamo 网页完成。Trim 两端目前只读。选择动画后部分控件会稍晚出现，可以再次读取参数；控件没有提供 min/max 属性时，本地服务不能据此强制范围。参数验证指 DOM 控件值，不等于验证骨骼动画计算结果。当前登录判断使用英文 Log in / Log out 标签。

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
