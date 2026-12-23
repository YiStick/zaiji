//! 原生 Win32 窗口夹具综合回归测试：验证零像素误差、句柄无泄漏与阈值门禁（须通过 `win32-desktop-tests` 特性显式启用）。
#![cfg(feature = "win32-desktop-tests")]

use std::path::PathBuf;
use zaiji_multi_launch::metrics::{
    BenchMode, MetricVerdict, evaluate_thresholds, format_summary, load_thresholds,
    run_win32_fixture_benchmark,
};

#[test]
fn win32_fixture_benchmark_achieves_zero_pixel_error_and_bounded_handles() {
    let baseline_path =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("baselines/default-thresholds.json");
    let thresholds = load_thresholds(&baseline_path).expect("读取默认性能阈值失败");
    let mut report = run_win32_fixture_benchmark(2).expect("离屏 Win32 夹具基准运行失败");
    evaluate_thresholds(&mut report, &thresholds);

    assert_eq!(report.environment.mode, BenchMode::Win32Fixture);
    assert!(report.geometry.total_windows >= 12);
    assert_eq!(report.geometry.max_abs_dx, 0);
    assert_eq!(report.geometry.max_abs_dy, 0);
    assert_eq!(report.geometry.max_abs_dw, 0);
    assert_eq!(report.geometry.max_abs_dh, 0);
    assert_eq!(report.geometry.zero_false_positive_rate, 1.0);
    assert_eq!(report.geometry.overlap_area_ratio, 0.0);
    assert_eq!(report.geometry.success_rate, 1.0);
    assert!(report.gpu.dwm.dwm_flush_ms.is_measured());
    assert!(report.handles.kernel_delta.is_measured());
    assert!(report.handles.gdi_delta.is_measured());
    assert!(report.handles.user_delta.is_measured());
    assert_ne!(
        report.verdict,
        MetricVerdict::Fail,
        "Win32 离屏夹具门禁失败:\n{}",
        format_summary(&report)
    );
}
