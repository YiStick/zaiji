# Tauri NSIS 原始模板

本目录保存与客户端锁定的 Tauri CLI 2.12.4 对应的上游原文件。安装模板的项目改动由 [prepare-nsis-template.ts](../../tools/prepare-nsis-template.ts) 在封装前生成。

- [installer.nsi](installer.nsi) 来自 [Tauri CLI v2.12.4](https://github.com/tauri-apps/tauri/blob/tauri-cli-v2.12.4/crates/tauri-bundler/src/bundle/windows/nsis/installer.nsi)。
- [LICENSE-MIT](LICENSE-MIT) 来自同一版本的 [MIT 许可文件](https://github.com/tauri-apps/tauri/blob/tauri-cli-v2.12.4/LICENSE-MIT)。

更新 Tauri CLI 时核对模板的资源与维护页契约，更新上游副本及对应测试。
