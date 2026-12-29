# 崽记（Zaiji）

面向《阴阳师》PC 端的开源本地桌面助手，基于 **Tauri 2 + Rust + React 19 + TypeScript + Three.js** 构建。

> **设计原则**：只读核验、进程零干扰、隐私数据完全留存本机。不修改游戏数值、不模拟键鼠操作、不上传账号与快照数据。

## 核心功能

- **多开窗口托管与精密排版**：纯 Rust 多开引擎（`crates/multi-launch`），支持独立账号隔离配置、原生透明边框与多屏吸附/自定义网格排列、进程三重身份核验（`PID + 创建时间 + 进程路径`）、窗口标题与置顶图钉、以及按前台状态自动管理的独立音频控制。
- **只读账号资产盘点**：8 域细颗粒度只读读取（式神、御魂、契灵、资源、结界卡、外观、头像框、斗技等），支持多账号快照归档、历史对比与严格四态表达（真实零值 `0` / 未读取 / 未知 / 读取失败）。
- **御魂评分、计算与整理工作台**：内置可自定义评分体系、多套规则预设、独立 Worker 离线御魂配装计算与弃置方案；完整评分规则见 [御魂评分规则完整版](docs/soul-scoring-rulebook.md)。
- **3D 桌面宠与主题系统**：透明置顶 Three.js 3D 桌崽（安装包内置「不知火 · 蝶步韶华」，支持从 GitHub Releases 按需下载大天狗、笼梦祸津神等扩展模型并做 SHA-256 校验），以及多套主题配方与活体设计系统（`@zaiji/ui`）。
- **安全安装、增量更新与日志诊断**：全链路 NTFS 重解析点（Junction/Symlink）安全删除防护、英文安装目录（`Zaiji`）平滑兼容旧版迁移、基于 Ed25519 签名 + `ZJDELTA1` 二进制差分的应用增量更新（启动默认静默检查一次，帮助页可手动检查与配置国内镜像，跨版本或权限受限时自动回退完整 NSIS 覆盖升级），以及脱敏结构化日志与一键导出诊断包。

## 下载与使用

- **获取安装包**：前往 [GitHub Releases](https://github.com/YiStick/zaiji/releases) 下载 Windows x64 NSIS 安装包（未代码签名，Windows SmartScreen 首次提示时请按需核验 SHA-256 后运行）。
- **系统要求**：Windows 10 / 11 x64（缺失 WebView2 时安装程序将自动静默拉起微软官方引导安装器）。
- **扩展 3D 桌崽模型**：客户端默认下载源指向本仓库 `YiStick/zaiji` 的 `pet-models-v1` Release 标签，并支持在设置中自定义 GitHub 镜像加速前缀或离线本地导入；开发者可通过 `pnpm pack:pet-models` 打包模型 ZIP 与 `pet-catalog.json`。

## 反馈与交流

- **QQ 体验反馈群**：点击链接加入群聊 [【阴阳师崽记体验反馈群】](https://qm.qq.com/q/TpgmhMHjyK)（用于使用体验交流、问题反馈与功能建议）。
- **GitHub Issues**：缺陷报告与功能需求请前往 [GitHub Issues](https://github.com/YiStick/zaiji/issues) 按模板提交。
- **安全漏洞**：涉及安全问题请勿在群聊或公开 Issue 中披露，请按 [SECURITY.md](SECURITY.md) 通过私密通道报告。

## 工程目录

本目录是崽记的唯一 Git 仓库根目录，统一维护五大内部子包、桌面客户端、多开纯 Rust 核心库、游戏读取器及独立探针。

| 目录 | 职责 |
| --- | --- |
| `packages/` | 五大内部子包（运行态 `@zaiji/{logger,ui,game-assets,stage3d}` 源码直出 + 开发态 `@zaiji/asset-extractor` 离线提取台） |
| `apps/desktop/src/` | React 与 TypeScript 三窗口界面和业务逻辑（`@zaiji/desktop`） |
| `apps/desktop/src-tauri/` | Tauri 2 与 Rust 桌面后端（本地 BFF，crate `zaiji-desktop`，其中 `src/multi/` 仅为薄 IPC 适配层） |
| `crates/multi-launch/` | 零 Tauri 纯 Rust 多开核心库（`zaiji-multi-launch`：8 域调度/排版/进程/音频 + 6 维度性能基准，见 [说明](crates/multi-launch/README.md)） |
| `crates/live-reader/` | 8 域细颗粒度只读读取、身份读取、虚拟定位与离线测试 |
| `probes/` | 独立资源、渲染及进程读取探针（不随安装包分发，见 [探针说明](probes/README.md)） |
| `tools/` | 仓库级检查入口（不随安装包分发） |
| `docs/` | 产品演进文档、评分规则完整版与根目录配置说明 |

前端通过根目录 `pnpm-workspace.yaml` 纳入 `packages/*` 与 `apps/*`（含 `@zaiji/desktop`），统一维护根目录唯一 `pnpm-lock.yaml`；根 `package.json` 只编排命令，不额外引入业务依赖。
各 Rust 工程（`apps/desktop/src-tauri/`、`crates/multi-launch/`、`crates/live-reader/`、`packages/asset-extractor/unpacker-rs/`、`probes/*`）保持独立 `Cargo.toml`、`Cargo.lock` 与构建缓存，不强行合并 Rust 工作区。

## 环境与依赖

- Windows x64、PowerShell 7、Node.js 24 或更高版本、pnpm。
- Rust MSVC 工具链、Visual Studio C++ 构建工具，以及 Tauri 所需的 Windows 环境。
- 读取器完整检查另需真正可执行的 Python 3 和 Ruff 0.17.3。
- 测试安装包解压验收另需 7-Zip；仓库核心红线见 [AGENTS.md](AGENTS.md)。

首次检出后可先执行 `pnpm check:env` 检测本机工具链（只读；必需工具缺失时失败，Python、Ruff、7-Zip 缺失仅警告，支持 `-Python`、`-Ruff`、`-SevenZip` 指定路径）。
随后在仓库根目录执行 `pnpm install --frozen-lockfile`，一次性安装五大子包与客户端的全部前端依赖。

## 常用命令

以下命令均从仓库根目录执行：

| 命令 | 用途 |
| --- | --- |
| `pnpm dev` / `pnpm dev:fast` | 启动桌面开发客户端（`dev` 每次重建读取器；`dev:fast` 在 4 个读取组件齐备时智能跳过 `build:reader` 直启 Tauri，缺失时自动补构） |
| `pnpm dev:web` | 仅启动 Vite 前端开发服务 |
| `pnpm preview:ui` | 启动 `@zaiji/ui` 活体设计系统预览站（`127.0.0.1:1430`） |
| `pnpm build` | 构建前端 |
| `pnpm build:reader` | 构建正式读取组件 |
| `pnpm build:desktop` | 先构建读取器，再构建独立调试客户端 |
| `pnpm typecheck` | 运行全仓（五子包 + 客户端）TypeScript 类型检查 |
| `pnpm verify:repo` | 无需已有构建缓存，检查 Git 范围、全部 JSON、本地文档链接和资源映射 |
| `pnpm check` | 串行执行全仓门禁（仓库边界 → 多开核心库 → 读取器 → 客户端与五子包覆盖率 → 独立探针与解包器） |
| `pnpm check:multi-launch` | 检查 `crates/multi-launch` Rust 格式、默认与全特性 Clippy 及无窗口干扰离线回归 |
| `pnpm check:client` | 先构建必要的读取组件，再检查客户端静态、五子包与客户端覆盖率、原生与前端构建 |
| `pnpm check:reader` | Python、Rust 和模拟桥接完整检查 |
| `pnpm check:probes` | 自动发现独立探针与 `unpacker-rs`，检查 Rust 格式、Clippy 全目标及单元测试 |
| `pnpm test` / `pnpm test:multi-launch` / `pnpm test:reader` | 分别运行全仓前端（含五子包）、多开核心库无窗口回归与读取器单元测试 |
| `pnpm test:multi-launch:desktop` | 串行执行含真实 Win32 窗口/最大化的全量多开桌面集成回归（`win32-desktop-tests`，会短暂占用桌面） |
| `pnpm bench:multi-launch` / `pnpm bench:multi-launch:win32` | 运行多开核心库离线模拟 / 离屏原生 Win32 夹具 6 维度性能基准并对照默认基线阈值 |
| `pnpm test:coverage:packages` | 核验五大内部子包 V8 四项覆盖率硬门禁（均 `≥ 95%`） |
| `pnpm verify:ui` | 驱动本机无头 Edge 巡检多视口盒模型零溢出、深链路由与 `CLS` |
| `pnpm verify:ui:client` | 驱动本机无头 Edge 实测真实桌面客户端 23 页 × 3 风格 WCAG 对比度（≥ 4.5:1）、零抖动 `CLS < 0.005`、3 视口零溢出与交互浮层 |
| `pnpm verify:treeshake` | 核验 4 子包 `sideEffects`、零 `import * as THREE` 与生产构建三入口隔离及体积预算（已接入测试包产物验收闭环） |
| `pnpm assets:diff` / `extract` / `convert-3d` / `audit` / `studio` | 运行 `@zaiji/asset-extractor` 2D/3D 离线增量提取 CLI 与本地 Web 认领台 |
| `pnpm pack:pet-models` | 打包 `apps/desktop/public/assets/pets/*-3d` 为按需下载 ZIP 与 `pet-catalog.json` |
| `pnpm update:keygen` / `pnpm pack:update` | 生成 Ed25519 发布签名密钥对（私钥存于仓库外）并打包增量差分补丁与签名清单 `update-manifest.json` |
| `pnpm package:test` / `pnpm package:test:fast` | 执行完整前置门禁与解压验收，生成 `0.1.0-test.N` 测试安装包；`:fast` 启用 `-FastCompile` 加速内部 Rust 编译 |
| `pnpm package:release` | 先通过 `pnpm check`，再按 `tauri.conf.json` 构建正式 Windows x64 NSIS 安装包 |

Python 或 Ruff 不在 PATH 中时，通过 `pnpm check -Python "解释器完整路径" -Ruff "ruff完整路径"` 指定现有工具；`check:reader` 也支持相同参数。
`check:reader` 会先构建模拟桥接需要的正式读取组件；测试安装包可同样传入 `-Python`、`-Ruff`、`-SevenZip`。
已有同版本测试安装包不会被覆盖，打包前请递增 `apps/desktop/src-tauri/tauri.test.conf.json` 中的测试版本号。
`pnpm verify:repo --built` 额外确认读取组件已生成；`pnpm check:probes -Offline` 只使用本机 Cargo 缓存。
Cargo 构建与检查使用 `--locked`；前端首次安装使用 `--frozen-lockfile`，保持已提交的依赖版本。

## Git 管理范围

源码、测试、配置、锁文件、维护文档及客户端必需的静态资源进入 Git。
`target/`、`node_modules/`、`dist/`、图片缓存、`.extractor-cache/`、安装包和覆盖率保留在本机，由 `.gitignore` 排除。
读取器根目录中的请求、账号结果、锁定状态，以及探针的原始 JSON、PNG 输出也被排除。

## 开发规范与贡献

- **`main` 分支保护与 PR 协作**：`main` 分支已启用保护规则，禁止直接推送、强推或删除；所有开发人员与社区贡献者统一通过新建分支或 Fork 仓库向 `main` 发起 Pull Request，完成代码审查与讨论解决，并通过必需 CI 检查（`Windows 全仓静态、单测与构建校验`）后合入。
- 全部仓库级红线与自动化门禁统一收口于 [AGENTS.md](AGENTS.md)。
- 完整贡献流程、分支规范与 Conventional Commits 提交要求见 [CONTRIBUTING.md](CONTRIBUTING.md)。
- 仓库命令与根配置字段见 [根配置说明](docs/root-config.md)，客户端打包配置见 [config-guide.md](apps/desktop/src-tauri/config-guide.md)。
- `apps/desktop/docs/` 仅保留客户端各业务域的数据映射与功能参考手册。

## 许可证、免责与安全

- 本项目原创源码采用 [MIT License](LICENSE) 开源，按「现状（AS IS）」提供，不附带任何明示或暗示担保。
- 与《阴阳师》相关的游戏名称、商标、角色设计、图标、贴图与 3D 模型版权归网易公司及对应权利人所有；内置五档排版字体均为 **SIL OFL 1.1** 开源字库（上游来源与许可正文归档于 `apps/desktop/public/third-party/fonts/`）；`apps/desktop/references/` 下的社区参考资料归原作者所有，仅作离线规则核对参考。如权利人认为存在不妥，请通过 Issue 或安全渠道联系移除。
- 隐私声明、构建透明度、漏洞私密披露与安全边界见 [SECURITY.md](SECURITY.md)。
