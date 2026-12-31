# Stark 团队引擎更新

此流程仅在 `324768/StarkDesktop` 的 `dev` 运行。请保持 `dev` 为默认分支。仓库同步、发布引擎和桌面端启用引擎分别是三个步骤。合并上游后，桌面端仍需等到签名包发布并通过本机启动检查。

## 一次性启用

1. 由维护者在仓库根目录运行 `node desktop/scripts/engine-signing.cjs`。只提交生成的 `desktop/electron/engine-signing-public.pem` 和经过审核的程序、工作流。私钥保存在本机 `~/.stark/signing/engine-private.pem`，请安全备份，勿放入仓库、聊天或日志。已有团队密钥时沿用原密钥。
2. 在 [Settings → Environments](https://github.com/324768/StarkDesktop/settings/environments) 创建 `stark-engine`。将部署分支限制为 `dev`，在此环境的 **Environment secrets** 添加 `STARK_ENGINE_SIGNING_KEY`，值为包含首尾标记与换行的完整 Ed25519 私钥 PEM。若由运维统一分发公钥，可改在该环境的 **Variables** 配置 `STARK_ENGINE_PUBLIC_KEY`，并给各客户端配置同名环境变量，内容为同一个公钥 PEM。默认建议随程序提交公钥。更换密钥前应先更新客户端的信任配置。
3. 在 [Settings → Actions → General](https://github.com/324768/StarkDesktop/settings/actions) 启用工作流。建议保留默认权限，无需开启全局读写或允许 Actions 创建和批准 PR。启用 Issues 以接收手动建 PR 链接与失败通知。建议保护 `dev` 并要求人工审查，尤其是 `.github/`、构建脚本和公钥变动。仓库应允许 **Create a merge commit**。
4. 先配置好密钥，再将公钥与工作流经审核合入 `dev`。公钥文件变动会自动触发首次签发。若仅使用环境变量分发公钥，或要手动验证，从 [Release Stark engine](https://github.com/324768/StarkDesktop/actions/workflows/release-engine.yml) 选择 **Run workflow**，分支选 `dev`。保持 `publish` 未勾选时只验证构建，勾选时会签发。已发布的相同提交无需重复运行。
5. 在桌面端设置中选择团队引擎并检查更新。确保使用带有团队公钥的客户端。只要新版已通过签名、文件摘要与版本检查，它就可以在下次启动时接受 ACP 连接验证。安装过程中不应手动替换正在使用的可执行文件。

## Codex CLI

桌面端在「设置 → 应用 → 关于与更新」分别显示 Grok Build 和 Codex CLI。每个引擎独立保存来源、开关、检查时间、推迟记录、待安装版本和回退版本。两个引擎同时更新时，只需完全退出并重新打开一次。更新不会改写用户的全局 npm 包、工作目录或登录配置。

### 团队发布

- [Sync Codex CLI into Stark](https://github.com/324768/StarkDesktop/actions/workflows/sync-codex.yml) 按 UTC 00、06、12、18 时的第 37 分钟检查 [OpenAI 官方 npm 包](https://www.npmjs.com/package/@openai/codex) 的 latest 稳定版，并核对 [官方源码](https://github.com/openai/codex) 的 `rust-vX.Y.Z` 标签。也可在 `dev` 手动运行。它会在 `sync/codex-X.Y.Z` 更新 npm 依赖、锁文件中的六个平台包及 `engines/codex` 子模块指针。不会自动合并。
- macOS ARM64 和 Windows x64 使用锁文件安装官方包，禁止执行安装脚本，检查 CLI 版本并运行真实的 app-server 连接测试。验证通过后提交 PR。若仓库禁止 Actions 创建 PR，工作流会在 Issues 提醒维护者，并提供手动创建 PR 的链接。
- [Release Stark Codex CLI](https://github.com/324768/StarkDesktop/actions/workflows/release-codex.yml) 在首次合入或依赖更新后核对已审核的源码标签、版本和 npm 包摘要，重新验证两种平台。可从 `dev` 手动运行，勾选 `publish` 才会签发。独立发布任务沿用 `stark-engine` 环境的签名密钥，将 `stark-codex.json` 和 `stark-codex.json.sig` 一起发布为 `stark-codex-X.Y.Z`。已发布版本不覆盖。发布的清单包含两个已测平台对应的 SHA-512 摘要。
- 桌面端默认使用「Stark 团队签名」，先验证签名、引擎标识、版本及平台，再从固定的 npm 官方地址下载清单指定的原始包。首次正式发布前继续使用当前引擎。签名或网络失败时不会自动改用其他来源。

### 直接跟随官方稳定版

在 Codex CLI 更新来源中选择「OpenAI 官方稳定版」，再按需打开自动更新。此选项直接读取 npm 的 latest 和对应平台元数据，跳过团队审核。只接受形如 X.Y.Z 的稳定版，按数字比较版本，避免自动降级。适用于官方包支持的 macOS、Windows 和 Linux 的 x64 与 ARM64 版本。

两种来源都会在使用前核对包的 SHA-512，保留官方配套工具和资源，并检查 `codex --version`。重新打开 Stark 时核验整个安装目录，通过 app-server 初始化和 `account/read` 检查后才通知更新成功。无需为更新登录 Codex。出现错误会尝试恢复原版，并暂停自动安装。显式设置 `STARK_CODEX_BIN` 时暂停 Codex 更新，不影响 Grok。

在仓库根目录运行 `node .github/scripts/codex-source.cjs preview` 可查询最新版本及源码标签。维护者可用 `node .github/scripts/codex-source.cjs bump X.Y.Z` 在干净的独立分支准备并暂存升级。运行 `npm ci --prefix desktop` 后可执行 `node --test .github/scripts/codex.test.cjs desktop/test/codex-*.test.cjs`。如需编译 Codex 源码，先运行 `git submodule update --init --depth 1 -- engines/codex`。

## Grok Build 日常流程

- [Sync Grok Build into Stark](https://github.com/324768/StarkDesktop/actions/workflows/sync-grok.yml) 在 UTC 00、06、12、18 时的第 17 分钟计划检查，也可从 `dev` 手动启动。比较 [官方 main](https://github.com/xai-org/grok-build/tree/main) 的完整 Git 提交与 `dev` 历史。`SOURCE_REV` 指向官方内部源版本，只用来交叉检查。上游已合入时跳过。
- 官方 Rust 工作区位于仓库根目录。Stark 将它保存在 `engines/grok/`。本机构建和团队同步都用同一个三方合并逻辑，基于共同祖先、Stark 定制和官方更新，只替换 Grok 子目录。同步前核对 `engines/grok/SOURCE_REV`，同步后校验其他路径未变。根目录的项目文档、许可证和忽略规则由维护者单独审核，Codex 的子模块指针独立管理。
- 有新版时，工作流在 `sync/grok-build-<官方提交>` 准备双父提交，不会向 `dev` 或个人开发分支直接推送。macOS ARM64 和 Windows x64 均通过锁定依赖构建、版本检查、桥接单元测试和真实 ACP 握手后，才创建发往 `dev` 的 PR 并提醒仓库所有者。验证在同一运行内完成，不依赖机器人创建 PR 后再触发 CI。
- 如仓库未允许机器人创建 PR，工作流会在 Issues 提醒 @324768，并提供直接对比和创建 PR 的链接。Actions 运行页面也会显示该链接。同一上游版本已有待处理的 PR 或建 PR 提醒时，定时检查不会重复构建。需重新运行时先处理并关闭提醒。
- 维护者检查 PR 的上游改动与 Stark 定制，选择 **Create a merge commit**。压缩或变基合并会丢失官方提交的祖先关系，后续检查会拒绝与 `SOURCE_REV` 不一致的历史。
- `dev` 上的 Rust 源码、依赖、工具链或 `SOURCE_REV` 变动会自动重新构建合入后的实际提交。纯桌面 UI 改动无需重复发包。构建任务只读且不接触发布密钥。独立发布任务会校验密钥匹配，先将两个引擎文件、原始清单 `stark-engine.json` 与其 Ed25519 签名 `stark-engine.json.sig` 上传到草稿，完成后一起发布到 [Releases](https://github.com/324768/StarkDesktop/releases)。
- 发布标签为 `stark-engine-<Stark 40 位提交>`。签名是清单原始 UTF-8 字节的 Ed25519 签名，以 Base64 文本保存。清单记录上游提交、Stark 提交以及每个引擎的文件名、字节数和 SHA-256。团队签名用于桌面端验证，不能替代系统代码签名或公证。

## 失败处理

- GitHub Actions 失败会报告运行链接，通知任务会在 Issues 创建或更新对应的失败记录。若 Issues 被关闭，可从 [Actions](https://github.com/324768/StarkDesktop/actions) 查看。修复并重试成功后关闭对应 issue。
- 如有冲突、官方增加未知顶层目录或修改了 `.github/`，请从最新 `dev` 创建独立分支，审核差异，把运行时改动合入 `engines/grok` 并保留官方祖先历史后提交 PR。请勿直接把官方根目录检出到 Stark 根目录。请勿直接用官方二进制覆盖 Stark 定制。
- 如果检查期间 `dev` 已变化，工作流可能拒绝沿用旧的同步分支。先核对分支及 PR，妥善保留任何团队改动，再从最新 `dev` 重试。工作流不会强推。若有人更改了上游历史，须先核对来源。
- 未配置密钥时可验证构建，发布会停止。标签已存在时不覆盖。上传中断时先检查同标签草稿及其附件，排查后再重试。桌面端只读取已公开的正式发布。
- 在 macOS 或 Linux 上可用 `node --test .github/scripts/engine.test.cjs` 离线检查模拟 Git 同步、冲突、签名及桌面端互通。用 `actionlint .github/workflows/*.yml` 检查工作流语法。以上离线检查不会发布或签署真实引擎。

## Grok Build 桌面端设置

打开「设置 → 应用 → 关于与更新」。桌面版本来自应用的 `package.json`，运行中的引擎版本来自实际程序的 `version --json`。这里独立更新 Rust 引擎，Electron 界面仍需跟随应用本身升级。首次使用此功能时应先获取含更新功能的 Stark 版本。

- **团队发布**适合团队成员使用。随桌面端提供受信公钥时默认启用自动更新。客户端在启动后约 15 秒及其后每 6 小时检查团队正式版，无需为每个人安装 Git 和 Rust。支持 Apple 芯片 Mac、Windows x64。团队版尚未发布时可以继续使用原引擎。
- **本机构建**适合维护源码的开发者。需要 Git、仓库指定的 Rust 工具链、DotSlash 或 protoc 以及足够的磁盘空间。切换来源后请按需重新打开自动更新。只在可信的 Stark 源码副本中启用，编译会执行 Rust 构建脚本。每次在临时目录克隆当前已提交版本、合并指定的官方 main 提交并编译。不会修改开发分支或把未提交文件打进引擎。冲突、分支变化或构建失败会保留原版。即使官方提交未变，也可以手动构建已提交的本地定制。
- **更新时机**。发现可用更新时先发应用内通知，应用在后台时也会尝试系统通知。自动模式预留 60 秒可推迟 24 小时。准备完成后请等任务结束，完全退出并重新打开 Stark。新引擎通过启动和 ACP 初始化后才发完成通知。失败会尝试恢复原版并暂停自动安装。可在设置中选择「恢复上一版引擎」。手动指定 `STARK_BACKEND_BIN` 的实例会暂停更新并保持指定程序优先。
- **本地数据**。引擎按项目目录分开保存在 Stark 用户数据目录下的 `engines`，保留当前和上一版。重启时会重新核对文件摘要。原有的 `engines/grok/target`、旧版根目录的 `target` 和系统安装的 Grok 均不被覆盖。

在仓库根目录运行 `node --test desktop/test/engine-*.test.cjs` 验证更新状态、隔离构建、签名、回退与 IPC。界面测试使用 `node desktop/test/engine-updates-ui.smoke.cjs`，需安装桌面依赖及 Playwright Core，或设置 `STARK_PLAYWRIGHT_CORE` 和 `STARK_CHROMIUM_PATH`。测试不会创建真实发布。
