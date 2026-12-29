# 客户端名称与打包配置

- `tauri.conf.json` 的 `productName` 是产品显示名，当前为“崽记”。
- `mainBinaryName` 是主程序对外文件名，不带扩展名；配置为 `Zaiji` 后，Tauri build 生成并打包 `Zaiji.exe`。NSIS 安装模板默认安装目录为英文 `Zaiji`（显示名称、快捷方式与卸载列表仍保持「崽记」）。
- `identifier` 为 `com.zaiji.desktop`，用户本地数据目录为 `%LOCALAPPDATA%\com.zaiji.desktop`；首次升级时自动将旧版 `com.stick.yys-tauri-smoke` 目录中的配置与档案安全迁移至新目录。
- Cargo 中的工程名与库名（`zaiji-desktop` / `zaiji_desktop_lib`）是内部编译标识，不作为交付程序名称。
- Windows 主程序和单元测试链接 `rlib`。桌面构建因此只生成一种 Rust 库，沿用现有发布优化参数。
- 原生调试构建使用 Tauri CLI，使文件名覆盖配置与正式打包一致；不要仅手动改名某个生成文件。
- `tauri.conf.json` 已内置正式发布所需的 Windows NSIS 参数（`perMachine` 系统级安装、简体中文、`lzma` 固实压缩与 WebView2 静默内嵌引导器）；`tauri.test.conf.json` 覆盖测试版本号（每次打新测试包前递增）。`tools/verify-config-invariants.ts` 与 `tools/verify-test-installer.ts` 强制守护 `lzma` 固实压缩与安装包分项体积红线。
- 测试包只保留在 `target/release/bundle/nsis/test.N/`。Tauri 生成后在同一 NSIS 输出树内重命名归档，不复制到 `artifacts` 或其他交付目录。
- `tools/build-test-installer.ps1` 统一构建、归档及验收，并行检查前端产物与实际解包内容。`build.log` 和同名哈希清单跟随版本目录。已有同版本安装包时拒绝覆盖。
- 打包脚本先运行 `pnpm check:prebuild` 完成全部检查，原生检查复用 `target/package-native-check/` 来避开开发目录的资源文件锁。Tauri 的 `beforeBuildCommand` 随后生成前端生产产物。独立 `pnpm check` 仍包含检查和生产构建。
- 编译开始前先检查 Python、Ruff 和 7-Zip 的可执行命令；工具缺失时立即退出，不创建该版本日志或安装包。
- `tools/verify-test-installer.ts` 从主配置读取程序名，并核对生成的 NSIS 主程序声明及实际组件。
- `build.beforeBundleCommand` 从[原始 Tauri 模板](../references/tauri-nsis-2.12.4/README.md)生成 `bundle.windows.nsis.template` 指定的模板。`bundle.windows.nsis.installerHooks` 加载[安装钩子](windows/installer-hooks.nsh)。同产品 NSIS 升级默认选中「请勿卸载」，原目录覆盖时保留仍在使用的旧文件，避免先运行旧版卸载器。用户仍可显式选择卸载。必需文件写入失败时提供重试或取消。
- 新版完整读取、身份与定位组件安装名为 `zaiji-live-launcher.exe`、`zaiji_live_agent_v1.dll`、`zaiji_identity_agent_v1.dll` 和 `zaiji_location_agent_v1.dll`（安装包 `installer-hooks.nsh` 负责清理改名前旧版 DLL）。读取任务首次使用时，从当前安装组件在 LocalAppData 的 `reader-runtime/` 发布带内容哈希的运行副本。游戏使用该副本，安装器更新 `readers/`。同内容复用已有副本，内容变化时发布新文件。读取结果仍使用同级的 `reader-results/`。
- 读取组件改名时同步核对 Cargo 库名、Tauri 资源、客户端读取路径、安装输入清单和模拟桥接用例。
- `bundle.resources` 除 4 个 `readers/*` 读取组件外，还随安装包内置默认桌崽「不知火 · 蝶步韶华」的 17 个运行期文件至 `pet-models/shiranui/`（含主模型、贴图、动作清单与 `backdrop/`、`butterfly/` 子目录，排除开发溯源与说明文档）；首次启动由 `pet_builtin_model.rs` 一次性释放至用户模型目录并写入 `desktop-pet-builtin-seeded.json` 标记，避免用户手动删除后重启被强制复原。
- 程序改名不改变代码签名状态；内部测试安装包仍未签名。
