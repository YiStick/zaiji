# 根目录配置说明

## package.json

- `name`、`version`：单仓库本地命令包的名称和版本，不替代客户端发布版本。
- `private`：禁止将命令包发布到公共 npm 仓库；`type` 为 ES 模块约定。
- `engines.node`：与客户端保持 Node.js 24 或更高版本。
- `scripts.dev`：先构建读取组件，再启动桌面开发入口；`dev:web` 只启动前端开发服务；`preview:ui` 启动 `@zaiji/ui` 活体设计系统预览站。
- `scripts.assets:*`：`assets:diff`、`assets:extract`、`assets:convert-3d`、`assets:audit` 与 `assets:studio` 转发开发态 `@zaiji/asset-extractor` 2D/3D 离线提取 CLI 与本地 Web 认领台。
- `scripts.build`：转发前端生产构建；`build:reader` 构建正式读取组件并显式使用静态运行库配置。
- `scripts.build:desktop`：先构建读取器，再构建不打安装包的桌面调试客户端。
  Tauri 构建使用已安装的 Node 入口转发 Cargo 参数，保留 `--locked` 的参数分隔符。
- `scripts.check`：先检查工具和源码边界，再顺序验收读取器、客户端与全部探针；支持 `-Python`、`-Ruff`，任一步失败即停止。
- `scripts.check:client`：先准备正式读取组件，避免首次检出时 Tauri 构建缺少资源。
- `scripts.check:probes`：自动发现独立探针与 `packages/asset-extractor/unpacker-rs`，检查格式、Clippy 全目标和单元测试；`-Offline` 可禁止获取缺失依赖。
- `scripts.check:reader`：先构建正式读取组件，再执行 Python、Rust 与模拟桥接检查，工具参数透传给原脚本。
- `scripts.typecheck`、`scripts.test`、`test:coverage:packages`、`test:reader`：分别运行全仓 TS 类型检查、前端（含五子包）测试、五大内部子包四项 `≥ 95%` 覆盖率分层门禁及读取器测试。
- `scripts.verify:ui`：调用本机无头 Microsoft Edge 执行多视口盒模型零溢出、History 路由深链与 `CLS` 浏览器自动化验收。
- `scripts.verify:repo`：无构建缓存时检查 Git、必要源码、JSON、本地链接与资源映射；`--built` 增加组件存在性检查。
- `scripts.package:test` / `package:test:fast`：调用既有测试安装包脚本，支持透传本机工具参数。
- `scripts.package:release`：先执行完整 `pnpm check`，再按 `tauri.conf.json` 构建 Windows NSIS 正式安装包。
- `scripts.pack:pet-models`：将 `apps/desktop/public/assets/pets/*-3d` 打包为按需模型 ZIP 与 `pet-catalog.json`（用于上传至 GitHub Release `pet-models-v1`）。
- `scripts.update:keygen`：生成应用增量更新专用 Ed25519 密钥对（私钥强制写入仓库外路径，公钥写入 `apps/desktop/src-tauri/updater.pub`）。
- `scripts.pack:update`：对比历史安装目录与新版目录，生成 `ZJDELTA1` 增量补丁 ZIP、完整安装包副本与 Ed25519 签名信封 `update-manifest.json`。

根目录 `package.json` 只提供编排命令，没有业务 `dependencies`；前端通过根 `pnpm-workspace.yaml` 纳入 `packages/*` 与 `apps/*`（含 `@zaiji/desktop`），统一维护根目录唯一 `pnpm-lock.yaml`（首次检出在仓库根目录执行 `pnpm install --frozen-lockfile`），各子包共享根目录 `tsconfig.base.json` 严格类型基线。
各 Rust 工程保持独立 `Cargo.toml` 与 `Cargo.lock`，构建和测试显式使用 `--locked`，读取器入口统一使用已有静态运行库配置，不隐式更新依赖。

## .gitignore 与 .gitattributes

`.gitignore` 排除依赖、输出、账号运行资料、原始探测结果和本机配置；不使用全局 `*.json` 或 `*.lock` 排除源码及依赖锁文件。
各子工程既有忽略规则继续生效。

`.gitattributes` 为维护文本规定 LF，常用图片与 GLB 模型按二进制存储；不改写磁盘上的原始素材。
