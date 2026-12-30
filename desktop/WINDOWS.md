# Windows 桌面开发

本机的桌面快捷方式名为 **Stark Desktop (Dev)**。它直接打开当前仓库的 Electron 客户端。重复打开同一个开发目录会切回已有窗口。

## 使用 Freedive 操作 Windows

点击左下角头像旁的 **打开 Freedive**，或进入 **设置 → Freedive**。浮窗支持文字指令。拖动左侧圆球可以移动浮窗。浮窗有焦点时，按 Esc 停止当前任务，空闲时按 Esc 关闭浮窗。设置中可以指定全局快捷键。

| 在浮窗中输入 | 执行效果 |
| --- | --- |
| `现在几点`、`列出窗口` | 在本机查询时间、列出当前可见的窗口标题 |
| `打开记事本` | 启动系统记事本。还支持画图、文件资源管理器、计算器和系统设置，应用需要能在当前 Windows 账户下正常启动 |
| `切换到记事本`、`查看记事本的控件` | 根据窗口标题匹配目标。有多个匹配时请使用完整标题 |
| `在记事本输入 你好` | 核对浮窗显示的目标和文字，点允许后在该窗口的文本框输入。不会提交或保存 |
| `在窗口名点击控件名` | 将窗口名和控件名换成上一步查到的名称，确认后操作匹配的控件 |

这些内置指令由本机 Windows PowerShell 和 UI Automation 执行，无需下载 macOS 的 Freefall。Windows 版不启用语音监听、屏幕截图或锁屏操作。只支持系统能识别的窗口和控件。密码框、管理员权限窗口、自绘控件和没有输入焦点的编辑器可能无法操作。请保持桌面解锁。

其他指令会连同自定义指令发给 **设置 → Freedive → 指令模型** 选定的服务。默认用当前服务商的首个模型，也可以单独选 DeepSeek。首个请求若遇到 HTTP 429 限流且已配置 DeepSeek，浮窗会询问本次是否改用 DeepSeek。切换需要确认，不会更改主聊天的模型。向模型发送窗口标题列表和控件名称前会分别询问，操作目标窗口前也会询问。确认时请核对目标和内容。每项任务最多执行 12 步。

## 使用 F.R.I.D.A.Y 机器人团队

点击左上角 **S.T.A.R.K. → F.R.I.D.A.Y**，左侧会显示 Chief 和 DeepSeek Bot。Chief 是团队主控。DeepSeek Bot 独立使用设置中的 DeepSeek 官方账户，优先选择 `deepseek-flash`。它和主工作区分开保存会话，配置失效时会报错。新成员不会自动加入已有群聊。

1. 点击 **DeepSeek Bot** 可单聊。点击 **新建群聊** 选择成员和默认管理员。
2. 群里直接发消息由管理员回复。输入 `@DeepSeek Bot 请列出方案的三个风险` 指定成员，或输入 `@所有人` 让群内成员依次回答。后回答的成员会看到前一位的回复摘要。群聊和单聊的会话分开。
3. `/remember 先给结论，再列数据` 会写入当前成员或群的长期记忆。`/new-part` 开启新一段对话，保留历史和记忆。修改记忆后可换段，让新会话读取最新内容。
4. `/goal 完成本月店铺复盘` 在群里设置阶段目标。团队共享记忆可通过侧栏 **团队记忆** 编辑。对话、角色指令和相关记忆会发给参与回复的成员所使用的模型服务，请勿在共享记忆中存放密钥等私密资料。

Windows 开发版把团队资料和聊天记录保存在 `D:\StarkDesktop-Data\.stark\bots`，把 DeepSeek 的独立后端会话保存在同级的 `deepseek-agent` 目录。删除成员后重新启动不会自动添加回来。

## 改完代码后如何运行

在 PowerShell 中进入 `D:\StarkDesktop\desktop`。平时修改代码后，关闭现有开发窗口，再运行以下命令。它会重新构建前端并打开程序。

```powershell
npm.cmd start
```

桌面快捷方式会加载上一次构建好的 `dist`。只改 React 或 CSS 时也可以执行 `npm.cmd run build`，然后在打开的开发窗口按 Ctrl+R。修改 `electron/` 后需要退出再启动。

要让前端随代码修改自动刷新，先退出开发窗口，在第一个 PowerShell 里运行 `npm.cmd run dev:vite`。在同目录的第二个 PowerShell 里运行下面两行。关闭这两个终端即可结束这次开发。

```powershell
$env:ELECTRON_DEV = '1'
.\node_modules\.bin\electron.cmd .
```

## 首次在另一台电脑上搭建

安装 Git 和 Node.js（这次使用 Node.js 24），从仓库根目录执行以下命令。

```powershell
Set-Location .\desktop
npm.cmd ci
npm.cmd run build
.\scripts\create-windows-shortcut.ps1
```

还需要一个支持 `agent --no-leader stdio` 的 Windows 后端。桌面端按以下顺序查找。

1. 当前进程的 `STARK_BACKEND_BIN`。如果显式指定，启动失败时直接报告错误。
2. 仓库中的 `target\release\xai-grok-pager.exe` 或 `target\debug\xai-grok-pager.exe`。
3. 开发数据目录中的 `.grok\bin\grok.exe`。
4. PATH 中的 `grok.exe`。

本机第一阶段使用签名验证通过的 Grok CLI 1.0.122 预编译版。要调试本仓库的 Rust 代码，需要单独构建并切换后端。使用其他兼容程序时，可以在运行 `npm.cmd start` 的同一个终端内设置 `$env:STARK_BACKEND_BIN`。

## 数据和首次登录

Windows 开发版默认使用仓库同级的 `<仓库名>-Data` 目录。本机为 `D:\StarkDesktop-Data`。其中 `.stark` 保存桌面状态，`.grok` 保存后端配置和会话，`Electron` 保存浏览器及窗口数据。需要另开一份开发环境时，可在启动前指定 `STARK_DEV_HOME`。不要把这个目录加入 Git。

开发进程会把 `USERPROFILE` 和 `GROK_HOME` 指向开发数据目录及其中的 `.grok`，同时为 Git 保留原来的 `HOME`。这只影响程序及其子进程。它用来隔离配置，不限制程序访问其他目录。

### 一键配置模型

在新聊天里点击 **配置模型**，或进入 **设置 → 编码 → 模型提供商**。在快速配置区填写 DeepSeek、OpenAI (GPT)、Gemini 的一项或多项官方 API 密钥。选定默认服务商后点 **一键配置**。也可以不选，使用列表中第一家验证成功的服务商。服务商切换会重启后端，请在当前回复结束后操作。

应用会向对应的接口获取模型列表，筛选对话模型并自动启用。这个步骤不发送对话，无法验证推理额度或某个模型的所有权限。留空或验证失败会保留原密钥，已保存的密钥不会回填。点击服务商下方的模型名即可切换并返回聊天。也可在 **设置 → 账户** 使用 Grok 的浏览器登录。

### GPT 内网网关

可在开发数据目录的 `.stark\quick-gateways.json` 指定本机默认地址。只在这个文件填写地址和协议，不要写入密钥。以下示例适用于本地兼容服务。

```json
{
  "openai": {
    "baseUrl": "http://127.0.0.1:8000/v1",
    "apiBackend": "chat_completions"
  }
}
```

重新打开模型设置后，先核对 GPT 输入框下显示的地址，再填该地址签发的密钥。可选择 Chat Completions 或 Responses。网关验证失败时不会自动尝试官方地址。更换接入地址会清空尚未提交的 GPT 密钥。HTTP 会明文传输密钥和请求内容，优先使用 HTTPS。

快速配置使用 Electron 的系统加密存储。在 Windows 上，密钥经 DPAPI 加密后保存到开发数据目录的 `.stark\providers.json`，由本地代理为选定接口添加认证。不要将开发数据目录上传或共享。原有手动配置单独保留，未迁移到快速配置。手动添加自定义网关时，直接填写的密钥仍会写入本地明文配置，建议改用环境变量。

## 让 Chief 自动分派

切到 **F.R.I.D.A.Y → Chief**，保持 **自动分派** 开启，直接描述目标和交付要求。例如「请团队分析这份销售表，找出三个异常，最后给我一份改进建议」。Chief 根据成员的角色选择执行人，依次收集子任务结果，最后回复一条汇总。简单问答或要求 Chief 亲自回答时可以不派工。点开分工记录可查看各成员的任务、结果或失败原因。停止后不会继续派发，已发生的操作不会撤销。

单聊 Chief 时可选所有非隐私成员。群聊只用本群的非隐私成员。群管理员是 Chief 时直接发消息即可，否则只需 @Chief 一次。手动点名其他成员仍按原来的方式处理。单聊和群聊可以分别关闭自动分派。

每位成员使用自己的模型和工具审批设置。子任务使用新会话，单聊派工使用成员的工作目录，群聊派工使用群工作目录。分工会产生额外模型调用，任务内容会交给选中的成员及其模型服务商。DeepSeek Bot 需要有效的 DeepSeek 官方配置。请在成员设置里检查工作目录和权限。

在 Chief 私聊中发送「帮我招募一个写文案高手」，可直接打开本地成员草稿，修改名称、模型和角色后点 **创建 F.R.I.D.A.Y**。取消不会创建成员。若最近一次相同请求因 HTTP 502 失败，点击错误提示中的 **打开成员草稿** 即可继续。

分工规划遇到 HTTP 502、503 或 504 时，Chief 会使用同一服务商和模型自动重试一次。若仍失败，任务不会发给任何成员。这次重试只用于规划，不会重跑成员已执行的操作。

## 本地验证

```powershell
node .\node_modules\typescript\bin\tsc --noEmit
node --test test/*.test.cjs
npm.cmd run build
```

若要验证真实点击、中文输入、按键和滚动，可在 PowerShell 设置 `$env:FREEDIVE_LIVE_TEST = '1'`，再执行 `node --test test/freedive-native.test.cjs`。这个测试会短暂激活一个专用的 Windows 窗口并在完成后关闭它。

桌面端切换模型后会重新载入当前会话的系统指令，等待恢复成功再发消息。使用支持 ACP 指令覆盖的预编译后端也可走这条路径。更新代码后重新构建并重启桌面端。要验证预编译后端，在 PowerShell 将 `STARK_BACKEND_BIN` 设为实际的后端程序路径，安装或用 `STARK_PLAYWRIGHT_CORE` 指定本机的 `playwright-core` 模块，运行 `node test/chief-electron.smoke.cjs`。测试使用临时资料目录和本地模拟模型，覆盖切换模型、立即发送、后端重启、恢复会话、单聊和群聊分工以及停止任务。

打开应用，确认左侧项目、输入框上方的项目和 Git 分支符合预期。在内置终端执行 `Get-Location` 和 `git branch --show-current` 核对工作目录。Windows 集成终端使用 PowerShell 管道模式，不支持全屏交互。按 Ctrl+C 会重启当前标签页的 PowerShell，重置目录和会话变量。
