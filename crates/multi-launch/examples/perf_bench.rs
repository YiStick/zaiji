//! 崽记多开核心独立性能基准 CLI：支持离线多屏混合 DPI 与离屏 Win32 Fixture 双模式。

use std::{
    env,
    path::{Path, PathBuf},
    process::ExitCode,
};
use zaiji_multi_launch::metrics::{
    BenchMode, MetricVerdict, evaluate_thresholds, format_summary, load_thresholds,
    run_offline_benchmark, run_win32_fixture_benchmark, write_report,
};

/// 命令行解析后的基准运行参数。
struct CliConfig {
    mode: BenchMode,
    iterations: Option<usize>,
    out_path: Option<PathBuf>,
    baseline_path: Option<PathBuf>,
    tiling_fixture: Option<PathBuf>,
}

fn main() -> ExitCode {
    let config = match parse_args(env::args().skip(1)) {
        Ok(cfg) => cfg,
        Err(message) => {
            eprintln!("{message}");
            print_usage();
            return ExitCode::from(2);
        }
    };
    let tiling = config.tiling_fixture.or_else(default_tiling_fixture_path);
    let mut report = match config.mode {
        BenchMode::Offline => {
            let iters = config.iterations.unwrap_or(20);
            run_offline_benchmark(iters, tiling.as_deref())
        }
        BenchMode::Win32Fixture => {
            let iters = config.iterations.unwrap_or(3);
            match run_win32_fixture_benchmark(iters) {
                Ok(report) => report,
                Err(error) => {
                    eprintln!("Win32 Fixture 基准执行失败：{error}");
                    return ExitCode::from(1);
                }
            }
        }
    };

    if let Some(baseline_path) = &config.baseline_path {
        match load_thresholds(baseline_path) {
            Ok(thresholds) => evaluate_thresholds(&mut report, &thresholds),
            Err(error) => {
                eprintln!("{error}");
                return ExitCode::from(1);
            }
        }
    }

    println!("{}", format_summary(&report));

    if let Some(out_path) = &config.out_path
        && let Err(error) = write_report(out_path, &report)
    {
        eprintln!("{error}");
        return ExitCode::from(1);
    }

    if report.verdict == MetricVerdict::Fail {
        eprintln!("性能基准门禁未通过（verdict = FAIL）。");
        ExitCode::from(1)
    } else {
        ExitCode::SUCCESS
    }
}

/// 纯标准库解析命令行参数，避免引入额外 CLI 依赖。
fn parse_args(mut args: impl Iterator<Item = String>) -> Result<CliConfig, String> {
    let mut cfg = CliConfig {
        mode: BenchMode::Offline,
        iterations: None,
        out_path: None,
        baseline_path: None,
        tiling_fixture: None,
    };
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--mode" => {
                let value = args.next().ok_or("--mode 缺少模式参数")?;
                cfg.mode = match value.as_str() {
                    "offline" => BenchMode::Offline,
                    "win32-fixture" => BenchMode::Win32Fixture,
                    other => return Err(format!("不支持的模式：{other}")),
                };
            }
            "--iterations" => {
                let raw = args.next().ok_or("--iterations 缺少正整数参数")?;
                let parsed: usize = raw
                    .parse()
                    .map_err(|_| format!("--iterations 参数无效：{raw}"))?;
                if parsed == 0 {
                    return Err("--iterations 必须大于 0".into());
                }
                cfg.iterations = Some(parsed);
            }
            "--out" => {
                let path = args.next().ok_or("--out 缺少输出路径")?;
                cfg.out_path = Some(PathBuf::from(path));
            }
            "--baseline" => {
                let path = args.next().ok_or("--baseline 缺少阈值文件路径")?;
                cfg.baseline_path = Some(PathBuf::from(path));
            }
            "--tiling-fixture" => {
                let path = args.next().ok_or("--tiling-fixture 缺少夹具路径")?;
                cfg.tiling_fixture = Some(PathBuf::from(path));
            }
            "--help" | "-h" => {
                print_usage();
                std::process::exit(0);
            }
            other => return Err(format!("未知参数：{other}")),
        }
    }
    Ok(cfg)
}

/// 自动探测单仓库内共享的 `window-tiling.json` 物理像素排版夹具。
fn default_tiling_fixture_path() -> Option<PathBuf> {
    let candidate = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../apps/desktop/tests/fixtures/window-tiling.json");
    candidate.is_file().then_some(candidate)
}

/// 打印简明 CLI 用法。
fn print_usage() {
    eprintln!(
        "用法: perf_bench [--mode offline|win32-fixture] [--iterations N] [--out report.json] [--baseline thresholds.json] [--tiling-fixture window-tiling.json]"
    );
}
