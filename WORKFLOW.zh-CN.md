# Mixamo 自动工作流

本文说明当前 19 个工具如何组成角色和动作流程。实测记录见 [VALIDATION.md](VALIDATION.md)，功能状态见 [README.zh-CN.md](README.zh-CN.md)。

## 开始与恢复

先检查 `mixamo_connection` 的扩展版本和连接，再检查 `mixamo_status` 的登录、角色、动作和 `preview_ready`。只操作用户主动连接的 Mixamo 标签页。登录过期时让用户在正常浏览器完成登录，不读取 Cookie 或密码。

Chrome 应保持窗口开启、目标标签页活动。窗口隐藏或被系统暂停时，WebGL 动作加载可能停滞，截图也可能仍显示旧画面。操作方可通过桌面自动化唤醒已连接的 Chrome 窗口，随后重新读取状态；不要通过修改浏览器安全或后台节流配置解决。工具出现选择超时时先检查原选择，不能据此认定操作未发生。

当前 Codex 会话若仍缓存旧工具列表，可用项目诊断客户端调用新工具；重新启动 MCP 客户端后可发现全部 19 项。`node src/client.js` 列出实际注册工具。诊断客户端需先进入本项目目录。

## 角色与动作库

- `mixamo_catalog`：选择 `characters` / `animations`、查询词和页码。返回当前页角色 UUID 或动作 ID。
- `mixamo_select_character`：只选择当前页中的角色，处理网站的角色切换确认。
- `mixamo_search_animations`、`mixamo_list_animations`、`mixamo_select_animation`：搜索、读取和选择动作。参考动作说明区分同名动画。

动作选择成功应同时具备正确的 ID、活动动画标题和已就绪的预览。0.4.1 等待这些信号，避免卡片已选中而下载仍使用旧动作。网站加载超过工具等待时间时，检查原页面并等待，不要连续重复点击。

## 上传与自动绑骨

1. 使用 `mixamo_upload_character(file_path, request_id)` 上传明确指定的 FBX、OBJ 或 ZIP，绝对路径、最多 128 MiB。GLB 不在 Mixamo 文件输入支持范围，需先由建模工具转换。
2. 轮询 `mixamo_upload_status`，可传原 `request_id` 查询提交记录。上传记录的 `submitted` 只表示文件输入已提交。
3. 到达朝向页面后，用 `mixamo_screenshot` 检查 T 姿和正面。需要调整时，从当前 `controls` 获取旋转按钮的 index/key，再调用 `mixamo_rig_control`。不可复用旧页面描述。
4. 使用 `mixamo_rig_action(next)` 进入关节点页。按模型选择对称和骨架 LOD；无手指测试模型使用 No Fingers (25)。
5. 截图判断下巴、左右手腕、手肘、膝盖和胯部位置，用 `mixamo_rig_drag` 放置。坐标相对于**当前对话框**归一化。每个模型重新判断，不能复制测试模型像素坐标。拖动后再次截图，确认位置与镜像效果。
6. Next 提交绑定后轮询，遇到报错停止并保留原任务。进入 Review 后检查角色运动，需要重调可 Back 返回。
7. Next 审核后可能还有 Change Character 确认。读取提示、确认预期角色，再推进。最终需读取当前角色名称及动作预览；对话框消失本身不构成绑定成功证据。

真实 T 姿测试模型已完成以上流程；不同模型的拓扑、姿态、比例和手指仍需逐个检查。骨架绑定完成不代表动作变形已经达到产品质量。

## 参数与预览

`mixamo_get_parameters` 读取动作实际支持的参数，再用 `mixamo_set_parameter` 修改。控件名称区分大小写。Trim 起止分别使用 `name=trim,index=0/1`，百分比在 0–100 且起点不晚于终点。修改后单独读回；数值输入没有 DOM 范围时，不擅自采用超出网站常规范围的值。

`mixamo_preview` 支持播放、暂停、指定帧、骨骼显示、相机重置、跟随切换及旋转/平移/缩放模式。跟随操作是切换，避免盲目重复。跳帧后应停留在指定帧并暂停。`mixamo_screenshot` 只捕获已连接且活动的 Mixamo 标签页；骨骼和相机的实际效果要通过截图观察。

## 导出与文件验收

对每个角色/动作/导出配置使用稳定的 `request_id`。调用 `mixamo_download_animation` 后只轮询同一 `mixamo_download_status`；`awaiting_export` 和提交成功均不等于文件已下载。只有 Chrome 回执 `complete`、文件存在且没有错误，才认定保存完成。

支持 FBX for Unity、其他 FBX 版本和 Collada，以及皮肤、24/30/60 FPS 和关键帧压缩选项。当前完整实测使用 Unity FBX、30 FPS、无关键帧压缩。其他组合的工具支持不等于所有组合已经实测。

一个 Unity 角色常见导出组合是 Idle 带皮肤，Running / Jump 不带皮肤；同一角色骨架应一致。`inplace` 只在动作确实提供该控件时设置。文件位于 Chrome 下载目录的 `Mixamo/`，重名自动编号。无需手动点击最后的 Download。

0.4.1 同时匹配内置角色和上传角色的明确导出路径，并在 Chrome 下载 API 调用前核对文件名中的角色/动作，阻止旧动作混入。遇到 `unconfirmed`、中断或缺失回执时检查原任务，禁止自动换 ID 重试。扩展重载、Chrome 重启可能清空会话任务记录，记录消失不代表任务没有发生。

本项目提供可选的 Python 只读检查工具（仅标准库）：

```sh
python scripts/inspect-fbx.py /路径/角色动作.fbx
```

它检查二进制 FBX 结构并统计骨骼、网格、蒙皮、动画曲线及 SHA-256；面向带动画的骨骼 FBX。无皮肤动作文件没有网格和蒙皮是预期结果。结构检查不替代 Unity 导入和播放测试。

## 项目与隐私

不要将 `extension-local/`、本地配对配置、签名下载地址、账号路径、私人截图或 Mixamo 下载资产提交到 GitHub。项目源码 MIT，资产与服务继续受其各自许可约束。只需保留脱敏的版本、参数、任务回执和文件结构统计作为公共验证证据。
