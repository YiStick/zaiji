# 崽记应用配置

- `tauri.conf.json` 的 `productName` 是系统和安装信息中的应用显示名称，保持为「崽记」；`app.windows[].title` 是主工作台标题。
- `mainBinaryName` 为英文 `Zaiji`（构建并打包 `Zaiji.exe`），NSIS 默认安装目录为英文 `Zaiji`（如 `%LOCALAPPDATA%\Zaiji` / `Program Files\Zaiji`），减少非 ASCII 路径引发的外部工具兼容问题。
- `identifier` 为 `com.zaiji.desktop`；用户本地数据位于 `%LOCALAPPDATA%\com.zaiji.desktop` 与 `%APPDATA%\com.zaiji.desktop`。首次启动如检测到旧版 `%LOCALAPPDATA%\com.stick.yys-tauri-smoke` 或 `%APPDATA%\com.stick.yys-tauri-smoke` 目录而新目录尚无有效数据时，自动执行安全的兼容迁移（绝不穿透 NTFS 联接）。
- `pet_character.rs` 按桌宠形象提供「崽记 · 高天铁羽」或「崽记 · 蝶步韶华」窗口标题，由 `desktop_pet.rs` 创建透明窗口。
- `pet_pointer.rs` 返回鼠标相对桌宠窗口的逻辑坐标 `x`、`y`，`pressed` 表示左键或右键按住；只在内存使用当前采样，不记录轨迹。
- `set_pet_passthrough` 的 `ignore` 表示该窗口是否忽略鼠标。前端依据角色画布的真实 Alpha 判断，模型以外仅打开的右键菜单接收鼠标。
- `app_windows.rs` 拦截主窗口关闭并提示选择「最小化到系统托盘」或「完全退出」；托盘模式保持当前页面和桌宠状态，完全退出关闭所有窗口并保留桌宠偏好。
- `Cargo.toml` 中 `tauri.features` 的 `tray-icon` 启用系统托盘；`system_tray.rs` 在启动时创建唯一图标，沿用应用图标，左键恢复当前页面，右键提供「打开崽记」「完全退出」。

## 品牌与分发

- 显示名称为「崽记」，侧栏、窗口标题、托盘菜单、桌宠右键菜单及网页标题同步使用此名称。品牌图标的源稿与派生尺寸说明见 [素材说明](../public/assets/branding/素材说明.md)。
- Rust Cargo 内部包名为 `zaiji-desktop`（库名 `zaiji_desktop_lib`），作为内部编译标识。
- 基础配置 `bundle.resources` 明确只包含启动器 `zaiji-live-launcher.exe`、完整读取 `zaiji_live_agent_v1.dll`、身份读取 `zaiji_identity_agent_v1.dll`、虚拟定位 `zaiji_location_agent_v1.dll`（安装到 `readers/`），以及内置默认桌崽模型（`pet-models/shiranui/`）；不携带账号结果、请求、登录缓存或开发源码。
- 安装副本的程序组件来自应用资源目录；读取请求、锁和结果位于当前用户 LocalAppData 下 `com.zaiji.desktop/reader-results`。原开发可执行文件可使用读取器 `crates/live-reader/target/debug`，安装副本缺组件时不会回退到开发路径。
- 启动器 `--data-dir` 显式传入上述目录，DLL 在同次调用中传给 Python；中文、空格、反斜杠和引号以 UTF-8 字节转义，不依赖游戏的工作目录或隔离账号的环境变量。
- WebView2 已存在时直接使用；缺失时安装程序下载微软引导安装器，需要网络。
