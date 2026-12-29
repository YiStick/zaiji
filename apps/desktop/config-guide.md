# 客户端工具配置

## package.json

- `name`、`version`：本地客户端包标识和版本；`private` 防止发布为公共 npm 包。
- `type`：使用 ES 模块；`engines.node` 要求 Node.js 24 或更高版本。
- `dependencies`：客户端运行所需的 React 和 Tauri 接口。
- `devDependencies`：构建、类型检查、规则检查、组件测试、覆盖率及无头浏览器验收工具；Sharp 0.35.5 仅用于生成与核对发布图片，`playwright-core` 仅用于在本地验收时驱动系统自带 Microsoft Edge（免浏览器二进制下载、不进入运行态构建产物）。
- `scripts.dev`：启动固定端口的 Vite 开发服务；`build`：生成前端产物；`tauri`：桌面开发与构建入口。
- `scripts.lint`：检查前端、全部 TS/TSX 测试、`tools` 构建工具以及 Vite、Vitest、ESLint 配置。
- `scripts.typecheck`：使用严格 TypeScript 配置验证类型，不生成文件。
- `scripts.test`、`test:ui`、`test:coverage`、`test:packages:coverage`：完整前端测试、组件测试、客户端覆盖率及五大内部子包四项 `≥ 95%` 覆盖率硬门禁统计。
- `scripts.test:native`：运行 Rust 后端库单元测试。
- `scripts.check:static`：运行格式、源码行数、UI 令牌与防重排护栏、面板资料、规则和类型检查。
- `scripts.verify:ui-browser`：驱动本机无头 Edge 校验预览站多视口零横向溢出、卡片零越界、History 深链路由及 `CLS` 性能指标。
- `scripts.check:prebuild`：并行等待静态检查与后端测试通过，然后运行前端覆盖率。
- `scripts.check`：完整检查通过后构建前端。
- `scripts.verify:images`：构建后核对真实图片字节、原始及 sRGB RGBA、ICC、映射和离线类别分片。

## eslint.config.ts

`checkedFiles` 统一定义 TypeScript 和 TSX 检查范围；工具配置与测试共用源码行数、禁止 `any` 和 React Hook 规则。资料分片与构建输出不参与代码检查。

## vite.config.ts 与 tools

- `optimizedPublicAssets` 构建时使用 `.asset-cache/published/` 发布副本，开发仍读取原始 `public/`；界面使用相同逻辑 URL，生产由 `AssetImage` 映射到真实格式和内容地址。
- `tools/png-metadata.ts` 仅移除合法 PNG 中关键字精确为 `XML:com.adobe.xmp` 的 `iTXt` 块。所有非 XMP 块、颜色信息、透明度、动画和尾部数据原样保留；格式或 CRC 异常时保留整个原文件。
- `tools/image-codec.ts` 采用 WebP 视觉无损（`lossless` + `exact: false`，`q100/m5`），逐字节核对全部可见像素（`alpha>0`）与 ICC（含忽略 ICC 原始通道对照），特殊颜色解释及未缩略 16 位原图保留原件；缩略图策略与原尺寸无损编码分开记录。
- `tools/image-publication.ts` 按运行引用、完整静态家族及 GLB 外部依赖生成发布清单，原稿和维护输出保留于开发目录。逻辑游戏编号不因内容重复而合并，映射按类别离线加载。
- `tools/public-assets.ts` 保留元数据清理副本能力，与正式发布流程共用 `asset-files.ts` 的目录边界、文件枚举和原子缓存写入。
- `.asset-cache/` 是可重新生成的构建输出，不提交；`.asset-cache/image-codec/` 按源内容、编码器及尺寸缓存结果，首次编码后重复构建复用。完整阶段统计与验收流程见 `docs/图片资源优化.md`。
- `server.watch.ignored` 排除 Rust 的 `target`、`target-*`、后端目录、覆盖率报告、artifacts 验收包、资源缓存、临时前端产物及日志，避免监听编译产物。
- `tsconfig.json` 的 `include` 同时覆盖 `tools/**/*.ts` 和 `tools/**/*.tsx`，构建工具与独立界面预览参与严格类型检查；ESLint 同样覆盖两种扩展名。

## 新增格式与验证配置

- prettier.config.ts：printWidth 100、缩进 2 空格、单引号、分号和 LF；.prettierignore 排除依赖、构建与生成资料。
- scripts.format / format:check：写入或检查维护 TS、TSX、CSS、预览 HTML 及工具配置。
- scripts.verify:source：核对两个项目维护代码的 200 行限制，空行计入、纯注释行排除。
- scripts.test:native：Rust 格式、Clippy 全目标和客户端库单测；scripts.check 包含上述格式与行数检查。
- tools/feature-public-modules.ts：显式跨功能公开入口，由架构测试核对，根级文件不天然公开。
- 读取器 ruff.toml：固定工具版本、100 列、单引号、LF 和基础错误检查，保留真实拼接名称与宿主兼容边界。
- 测试安装包使用 release 配置和 target/release 下的三个指定读取组件；版本及 SHA-256 记录随产物交付。
