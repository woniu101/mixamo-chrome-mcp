# Mixamo Chrome MCP

通过本地 MCP 和 Chrome 扩展控制日常浏览器里已经登录的 Mixamo 标签页。复用原有登录，不提取 Cookie、密码或 Adobe 访问令牌，不启动独立登录浏览器。项目与 Adobe 无隶属关系。

## 0.4.1 功能与验证状态

| 功能 | 工具 | 状态 |
| --- | --- | --- |
| 连接、登录指示、当前选择 | `mixamo_connection` / `mixamo_status` | 真实网页已验证 |
| 动作搜索、列表、选择 | `mixamo_search_animations` / `mixamo_list_animations` / `mixamo_select_animation` | 真实网页已验证 |
| 动作参数、镜像、原地动作 | `mixamo_get_parameters` / `mixamo_set_parameter` | 参数读写已实测；渲染效果须观察 |
| 自动导出并保存文件 | `mixamo_download_animation` / `mixamo_download_status` | 内置角色与上传角色的 Unity FBX 下载均已实测 |
| 角色搜索、分页、切换 | `mixamo_catalog` / `mixamo_select_character` | 0.4.0 真实角色切换与动作分页已验证 |
| 裁剪起止 | `mixamo_set_parameter` 的 `index: 0/1` | 真实修改、独立读回和恢复已验证 |
| 本地 FBX / OBJ / ZIP 直接上传 | `mixamo_upload_character` | 真实 FBX 和未绑骨 OBJ 上传已验证 |
| 打开上传、检查进度和绑定状态 | `mixamo_open_character_upload` / `mixamo_upload_status` | 对话框识别已检查；不以关闭推断成功 |
| 绑定步骤、朝向和选项 | `mixamo_rig_action` / `mixamo_rig_control` | 审核、Next、骨架选项已实测；其他朝向操作待验收 |
| 关节点拖动 | `mixamo_rig_drag` | 已在真实模型上放置关节点并完成自动绑骨 |
| 播放、暂停、逐帧、骨骼与相机 | `mixamo_preview` | 播放、暂停、骨骼、跳帧暂停已实测；部分相机操作待验收 |
| 预览截图 | `mixamo_screenshot` | 真实预览和绑骨截图已验证；仅连接的活动标签页 |

当前共 19 个 MCP 工具，21 项本地测试通过。0.4.0 已真实完成未绑骨人形的上传、关节点放置、骨架处理与角色确认。0.4.1 已真实完成这个自定义角色的 Idle（带皮肤）、Running 和 Jump（不带皮肤）全自动下载，三个 FBX 都有有效动画，25 根骨骼的名称和层级一致。跳到第 10 帧并保持暂停也已独立读回验证。**尚未宣称任意未绑定模型都能全自动绑骨，也未宣称网站全部功能已通过验收。** 详细证据见 [VALIDATION.md](VALIDATION.md)，操作顺序见 [WORKFLOW.zh-CN.md](WORKFLOW.zh-CN.md)。Aero、账号管理、付费、批量资产再分发不属于本工具的建模/动作工作流。

## 安装与升级

需要 Node.js 22+、Chrome 116+ 和正常登录的 Mixamo 账号。

```sh
npm ci
npm run setup
```

1. 在 `chrome://extensions` 开启开发者模式，加载 setup 输出的 `extension-local/`。
2. 为 MCP 客户端配置绝对路径：`node /项目绝对路径/src/mcp.js`。
3. 在 Mixamo 标签页点击扩展，选择连接当前页面。只操作主动连接的标签页。
4. 升级时运行 setup，重新加载该扩展，**刷新 Mixamo 页面**后重新连接。客户端需重新启动才能发现新增工具。原有 320px 紧凑面板保持不变。

`extension/` 为源码；实际加载 `extension-local/`，后者包含本机随机配对令牌，已被 git 忽略，禁止上传或分享。Windows 配置位于 `%LOCALAPPDATA%/MixamoChromeMCP/config.json`。无需将 Adobe 登录信息写入配置。

## 自动动作流程

1. `mixamo_connection`、`mixamo_status` 确认连接和登录。
2. 角色可用 `mixamo_catalog(kind=characters, query=..., page=1)` 搜索，再按返回 UUID 选择。
3. 用动画搜索或 `mixamo_catalog(kind=animations, ...)` 取得当前页 ID，再选择动作。
4. 读取当前参数后修改。裁剪用 `name=trim`、`index=0/1`，值为 0–100 百分比且起点不得晚于终点。
5. 用预览/截图检查动作。DOM 值读回不等于骨骼渲染正确。
6. 用稳定且唯一的 `request_id` 提交导出，轮询同一 ID 至 `complete`，检查 `exists`、`danger` 和错误。文件保存至 Chrome 下载目录的 `Mixamo/`，重名自动编号。无需最后手动点击 Download。

导出支持 FBX for Unity、FBX 二进制/ASCII、旧版 FBX 和 Collada，以及皮肤、24/30/60 FPS、关键帧压缩选项。仅 Unity FBX 配置已真实下载验证，其他组合仍需验收。任务不明时检查原任务，禁止自动改 ID 重试。

## 自定义角色与绑定

`mixamo_upload_character` 接收明确指定的本地绝对路径和稳定 `request_id`，最多 128 MiB。文件在本机分块传给扩展，完整 SHA-256 校验后设置网站正常文件输入，交给 Adobe 上传；本地路径不传给网页。重复 ID 不会重新提交已提交或状态不明的上传。

上传后轮询 `mixamo_upload_status`：检查进度、报错、朝向、关节点或审核提示。用 `mixamo_screenshot` 观察画面，绑定选项必须取自当前 `controls` 返回的 index/key；无手指测试模型选用 No Fingers (25)。关节点工具的坐标相对于当前对话框归一化，拖动后必须再次截图检查；合成拖动已在一个原始 T 姿测试模型上被网站接受，仍需逐个模型检查位置和结果。按钮点击、文件已提交或对话框消失均不代表绑定成功。

Chrome 需保持唤醒、目标标签页活动；窗口隐藏或被系统暂停可能使 WebGL 预览加载停滞。操作者可通过桌面自动化唤醒原 Chrome 窗口。导出准备较慢时持续查询原任务，不能把短时间等待结束视为失败并另建任务。

## 本地诊断

```sh
npm test
npm run check
npm audit
node src/client.js mixamo_connection
node src/client.js
```

最后一条列出当前源码实际注册的工具。截图诊断需额外指定输出 PNG 路径，避免将图像数据打印到日志。

服务只监听 `127.0.0.1:18767`，随机令牌认证，拒绝网页跨域调用。不提供任意 JavaScript 执行。自动下载只匹配连接标签页、明确导出域名和路径、单个活动任务；签名地址不进入日志、MCP 结果或持久存储。Chrome 安全检查继续生效，不自动接受危险文件或修改安全设置。

关闭标签页或点击断开即可停止网页控制；重新启动 Chrome 后需重新连接。下载/上传任务元数据可跨扩展后台重启保留，但不跨 Chrome 重启，重启不代表旧任务未执行。源代码 MIT；Mixamo 模型、动作和服务许可仍归其权利人，资产不包含在本仓库。
