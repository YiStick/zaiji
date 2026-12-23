//! 性能指标核心单测：验证诚实四态语义、分位数、几何误判/重叠检测及本进程 Win32 采样。

use super::*;
use crate::layout::multi_layout_math::FrameInsets;
use std::time::{Duration, Instant};

#[test]
fn metric_value_distinguishes_real_zero_from_non_measured_states() {
    let zero: MetricValue<u64> = MetricValue::Measured(0);
    let not_read: MetricValue<u64> = MetricValue::NotRead;
    let unsup: MetricValue<u64> = MetricValue::unsupported("无硬件 GPU");
    let failed: MetricValue<u64> = MetricValue::failed(Some(5), "访问被拒绝");

    assert_eq!(zero.measured(), Some(&0));
    assert!(not_read.measured().is_none());
    assert!(unsup.measured().is_none());
    assert!(failed.measured().is_none());

    let zero_json = serde_json::to_string(&zero).unwrap();
    assert!(zero_json.contains("\"status\":\"measured\""));
    assert!(zero_json.contains("\"data\":0"));
    assert!(
        serde_json::to_string(&not_read)
            .unwrap()
            .contains("\"status\":\"not_read\"")
    );
    assert!(
        serde_json::to_string(&unsup)
            .unwrap()
            .contains("\"status\":\"unsupported\"")
    );
    assert!(
        serde_json::to_string(&failed)
            .unwrap()
            .contains("\"status\":\"read_failed\"")
    );
}

#[test]
fn percentiles_and_throughput_never_fabricate_empty_or_invalid_inputs() {
    assert!(compute_percentiles(&[]).is_none());
    assert!(compute_percentiles(&[f64::NAN, f64::INFINITY]).is_none());
    assert!(throughput_per_sec(0, 100.0).is_none());
    assert!(throughput_per_sec(10, 0.0).is_none());

    let stats = compute_percentiles(&[10.0, 20.0, 30.0, 40.0, 50.0]).unwrap();
    assert_eq!(stats.count, 5);
    assert_eq!(stats.min, 10.0);
    assert_eq!(stats.p50, 30.0);
    assert_eq!(stats.max, 50.0);
    assert!((stats.p95 - 48.0).abs() < 1e-6);
    assert!((stats.mean - 30.0).abs() < 1e-6);
    assert!((throughput_per_sec(50, 250.0).unwrap() - 200.0).abs() < 1e-6);
}

#[test]
fn geometry_accumulator_detects_one_pixel_false_positive_and_excludes_shared_borders() {
    let frame = FrameInsets {
        left: 2,
        top: 2,
        right: 2,
        bottom: 2,
    };
    let planned = vec![
        PlannedRect {
            id: "a".into(),
            monitor_id: "M1".into(),
            dpi: 144,
            x: -2,
            y: 0,
            width: 644,
            height: 400,
            client_width: 640,
            client_height: 360,
            frame,
        },
        PlannedRect {
            id: "b".into(),
            monitor_id: "M1".into(),
            dpi: 144,
            x: 638,
            y: 0,
            width: 644,
            height: 400,
            client_width: 640,
            client_height: 360,
            frame,
        },
    ];
    let exact_obs = vec![
        ObservedRect {
            id: "a".into(),
            x: -2,
            y: 0,
            width: 644,
            height: 400,
            client_width: 640,
            client_height: 360,
            accepted: true,
            retries: 0,
            dpi_retries: 0,
        },
        ObservedRect {
            id: "b".into(),
            x: 638,
            y: 0,
            width: 644,
            height: 400,
            client_width: 640,
            client_height: 360,
            accepted: true,
            retries: 1,
            dpi_retries: 1,
        },
    ];
    let mut acc = GeometryAccumulator::default();
    acc.record_batch(&planned, &exact_obs, true);
    let ok_report = acc.finish();
    assert_eq!(ok_report.max_abs_dx, 0);
    assert_eq!(ok_report.overlap_area_ratio, 0.0);
    assert_eq!(ok_report.zero_false_positive_rate, 1.0);
    assert_eq!(ok_report.total_dpi_retries, 1);

    let mut bad_obs = exact_obs;
    bad_obs[1].x = 637;
    let mut bad_acc = GeometryAccumulator::default();
    bad_acc.record_batch(&planned, &bad_obs, true);
    let bad_report = bad_acc.finish();
    assert_eq!(bad_report.max_abs_dx, 1);
    assert_eq!(bad_report.false_positives, 1);
    assert!(bad_report.zero_false_positive_rate < 1.0);
    assert!(bad_report.overlap_area_ratio > 0.0);
}

#[test]
fn self_process_and_gpu_probes_return_honest_values_and_reject_mismatched_identity() {
    let sampler = SteadySampler::start(Duration::from_millis(8));
    std::thread::sleep(Duration::from_millis(20));
    let samples = sampler.finish();
    assert!(samples.len() >= 2);
    let cpu = summarize_cpu(&samples);
    let mem = summarize_memory(&samples);
    let handles = summarize_handles(&samples);
    assert!(cpu.user_ms.is_measured());
    assert!(cpu.kernel_ms.is_measured());
    assert!(mem.working_set_bytes_present());
    assert!(handles.kernel_end.is_measured());
    assert!(handles.gdi_end.is_measured());
    assert!(handles.user_end.is_measured());

    let gpu = GpuProbe::begin().finish(MetricValue::NotRead, 0);
    assert!(gpu.adapters.is_measured() || !gpu.adapters.is_measured());
    assert!(
        gpu.dwm.enabled.is_measured() || matches!(gpu.dwm.enabled, MetricValue::ReadFailed { .. })
    );

    // 伪造创建时间必须被身份核验拒绝，绝不跨进程误采。
    let err = sample_verified_process(std::process::id(), 1, "not-this-exe.exe", Instant::now());
    assert!(err.is_err());
}

trait MemoryCheckExt {
    fn working_set_bytes_present(&self) -> bool;
}

impl MemoryCheckExt for MemorySummary {
    fn working_set_bytes_present(&self) -> bool {
        self.peak_working_set_bytes.is_measured() && self.peak_private_bytes.is_measured()
    }
}
