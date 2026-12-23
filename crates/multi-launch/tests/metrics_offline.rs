//! 离线全维度性能基准与阈值门禁集成回归测试（零实机游戏、覆盖 5 档 DPI 与共享夹具）。

use std::path::PathBuf;
use zaiji_multi_launch::metrics::{
    BenchMode, MetricVerdict, evaluate_thresholds, format_summary, load_thresholds,
    run_offline_benchmark, write_report,
};

#[test]
fn offline_benchmark_covers_five_dpis_shared_fixtures_and_passes_thresholds() {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let tiling_path = manifest_dir.join("../../apps/desktop/tests/fixtures/window-tiling.json");
    let baseline_path = manifest_dir.join("baselines/default-thresholds.json");

    let thresholds = load_thresholds(&baseline_path).expect("读取默认性能阈值失败");
    let mut report = run_offline_benchmark(8, Some(&tiling_path));
    evaluate_thresholds(&mut report, &thresholds);

    assert_eq!(report.environment.mode, BenchMode::Offline);
    assert_eq!(
        report.geometry.dpi_levels_tested,
        vec![96, 120, 144, 168, 192]
    );
    assert_eq!(report.geometry.max_abs_dx, 0);
    assert_eq!(report.geometry.max_abs_dy, 0);
    assert_eq!(report.geometry.max_abs_dw, 0);
    assert_eq!(report.geometry.max_abs_dh, 0);
    assert_eq!(report.geometry.zero_false_positive_rate, 1.0);
    assert_eq!(report.geometry.overlap_area_ratio, 0.0);
    assert_eq!(report.geometry.success_rate, 1.0);
    assert!(report.latency.cold_e2e_ms.is_measured());
    assert!(report.latency.hot_e2e_ms.is_measured());
    assert!(report.latency.batch_create_ms.is_measured());
    assert!(report.latency.window_discovery_ms.is_measured());
    assert!(report.latency.readiness_confirm_ms.is_measured());
    assert!(report.latency.batch_layout_ms.is_measured());
    assert!(report.latency.batch_layout_throughput_wps.is_measured());
    assert_ne!(
        report.verdict,
        MetricVerdict::Fail,
        "离线门禁失败:\n{}",
        format_summary(&report)
    );

    // 验证 JSON 报告读写闭环（写入系统临时目录，绝不污染仓库）。
    let out_file = std::env::temp_dir().join(format!(
        "zaiji-multi-launch-offline-test-{}.json",
        std::process::id()
    ));
    write_report(&out_file, &report).expect("写出临时性能报告失败");
    let raw = std::fs::read_to_string(&out_file).expect("回读临时性能报告失败");
    let _ = std::fs::remove_file(&out_file);
    assert!(raw.contains("\"schema_version\": 1"));
    assert!(raw.contains("\"dpi_levels_tested\""));
}
