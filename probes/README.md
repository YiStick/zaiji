# 独立维护探针

| 目录 | 用途 |
| --- | --- |
| `resource-probe/` | 契灵公共配置导出及历史资源维护脚本 |
| `hunling-render-probe/` | 已核实角色图像的公共资源导出 |
| `reader-probe/` | 历史进程访问验证程序（crate `zaiji-reader-probe`） |

这些工程各自保留 Cargo 清单、锁文件和构建输出，不随正式客户端安装包分发。
在仓库根执行 `pnpm check:probes` 自动发现各工程并检查格式、Clippy 全目标和单元测试，不运行实际探针入口；`-Offline` 只使用已有依赖缓存。

两个资源探针复用 `crates/live-reader/bridge-runtime.rs` 和 `probe-context.rs`，
通过构建时的清单目录定位本机结果；移动已编译 DLL 后须重新构建。
源码中的目录注入支持中文、空格、引号与反斜杠，不依赖游戏工作目录。

`resource-probe/` 原有四个 `.cjs` 文件保留既有 CommonJS 调用方式，本次只适配仓库路径；
它们是人工资源维护入口，部分操作需要本机旧参考资料或联网，不属于客户端构建步骤。
新增资源工具按项目规范使用 TypeScript；旧工具的业务迁移在相关功能变更时实施。

`cbg-config.js` 是原始第三方公共配置快照，按原格式保留，不按项目代码风格改写。
原始 JSON、PNG 和 `frames/` 输出在本机保留，由根 `.gitignore` 排除。
第三方 NeoXtractor 独立仓库保留在仓库外，不随本仓库分发。
