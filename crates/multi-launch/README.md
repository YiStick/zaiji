# `crates/multi-launch`（`zaiji-multi-launch`）

崽记多开窗口调度、多屏 DPI 排版、账号隔离、进程托管与音频控制的**纯 Rust 核心库**（Rust Edition 2024），**零 Tauri、零前端/UI 运行时依赖**。

- 桌面壳薄适配边界：UI 由 `@zaiji/ui` + `@zaiji/game-assets` 承担，`apps/desktop/src-tauri/src/multi/` 仅保留 10 个薄 IPC 适配文件（命令路由、`spawn_blocking`、宿主路径与事件注入），严禁在客户端壳层回流业务算法。
- 全仓治理与红线遵循 [AGENTS.md](../../AGENTS.md)、[Rust 开发规范](../../AGENTS.md) 与 [测试与发布验收规范](../../AGENTS.md)。

## 目录与 8 大领域模块

| 路径 | 职责 |
| :--- | :--- |
| [Cargo.toml](Cargo.toml) / `Cargo.lock` | 独立包清单与离线锁文件（零 `tauri` 依赖，仅依赖 `serde`/`serde_json`/`quick-xml`/`junction`/`windows-sys`/`windows`） |
| [src/lib.rs](src/lib.rs) | 核心库入口与对外稳定再导出 |
| `src/runtime.rs` | 零 Tauri 宿主抽象契约（`MultiServices`、`StoragePaths`、`MultiEventSink`、`BindingReaderLocator`、`PlayerIdentity`、区服目录注入） |
| `src/account/` | 多开账号档案持久化、绑定状态机、区服识别、只读同步与监听 |
| `src/audio/` | 受管实例 COM 音频会话静音/恢复策略及异常退出守护恢复 |
| `src/game/` | `neox.xml` 启动前窗口尺寸写入、共享资源目录联接（Junction）与桌面兼容入口恢复 |
| `src/launch/` | 实例启动编排、批量创建序列、阶段追踪、强退与网络探测 |
| `src/layout/` | 多屏工作区枚举、多档 DPI 边框估算、网格/级联/自定义排布算法、批量移窗与跨屏 `dpi_retries` 纠偏 |
| `src/process/` | ToolHelp 进程快照、PID + 创建时间 + 路径三重核验与进程恢复持久化 |
| `src/startup/` | 窗口发现轮询、FIFO 并发初始化门、资源采样、启动负载信号与就绪排版 |
| `src/window/` | 16:9 锁比例、自适应尺寸收敛、纯净无边框模式、最大化状态机、置顶与离屏原生测试夹具 `Fixture` |
| `src/metrics/` | 6 维度性能采集、几何精度评估、虚拟时钟离线模拟与基线报告生成 |
| `tests/` | 共享单仓库 `window-tiling.json` 集成回归与指标套件综合回归 |
| `examples/perf_bench.rs` | 独立零外部依赖 CLI 基准运行器（支持 `offline` 与 `win32-fixture` 双模式，不进入安装包） |
| `baselines/` | 默认性能基线阈值 `default-thresholds.json` 与中文阈值说明 |

## 6 维度性能指标与诚实数据契约

指标体系统一采用四态诚实枚举 `MetricValue<T>`（`Measured` / `NotRead` / `Unsupported` / `ReadFailed`），严禁将读取失败或无头环境不支持折叠为 `0`：

1. **CPU**：进程 `user` / `kernel` / 总 CPU 占用与整机逻辑核归一化占比（启动期与稳态平均/峰值）。
2. **GPU 与合成开销**：DXGI 硬件/软件适配器识别、Local/NonLocal 显存占用与预算，以及 DWM 合成刷新与丢帧增量（无头或软件适配场景诚实降级）。
3. **内存**：Working Set、Peak Working Set、Private Bytes 基线/峰值/增量与 PageFaults。
4. **句柄与图形对象**：内核句柄数、GDI / USER 对象数与峰值（调用 `GetGuiResources` 前清零 `SetLastError(0)` 区分真实零值与读取失败）。
5. **DPI 与窗口几何精度**：覆盖 100% / 125% / 150% / 175% / 200% 五档混合 DPI、负坐标副屏与 `window-tiling.json`，量化 `Δw / Δh / Δx / Δy`（max / p95）、零误判率、扣除共享细边框后的重叠面积比、排版重试与 `dpi_retries` 纠偏次数及成功率。
6. **启动与排版时延分布**：冷/热端到端编排、批量创建、窗口发现轮询、就绪确认与批量排版吞吐的 P50 / P95 / P99。

## 安全与进程边界

- 本库所有单测与基准运行器仅操作内存模拟对象或同进程离屏原生 Win32 `Fixture` 窗口，**绝不扫描、修改、干扰或结束任何游戏进程**。
- 受管实例运行时严格核验「PID + 创建时间 + 可执行路径」三要素，只管理由本宿主启动的实例。

## 常用验证与基准命令

以下命令均在仓库根目录执行（离线 `--locked`，零网络依赖）：

| 命令 | 用途 |
| :--- | :--- |
| `pnpm test:multi-launch` | 运行 `crates/multi-launch` 全部单元测试与集成回归测试 |
| `pnpm check:multi-launch` | 串行执行 `cargo fmt --check`、`cargo clippy --locked --all-targets -- -D warnings` 与全量 `cargo test --locked`（已接入 `pnpm check`） |
| `pnpm bench:multi-launch` | 运行离线多屏混合 DPI 与虚拟状态机基准，并按 `crates/multi-launch/baselines/default-thresholds.json` 判定门禁退出码 |
| `pnpm bench:multi-launch:win32` | 运行离屏原生 Win32 `Fixture` 窗口排版与资源稳态压测，并按默认基线判定门禁退出码 |

自定义迭代次数或导出 JSON 报告时，可直接向运行器传参（输出路径建议指向临时目录，勿在仓库遗留运行产物）：

```powershell
cargo run --locked --release --manifest-path crates/multi-launch/Cargo.toml --example perf_bench -- --mode offline --iterations 20 --baseline crates/multi-launch/baselines/default-thresholds.json
```

架构边界与宿主集成详见 [客户端、读取器与运行时架构](../../AGENTS.md)。
