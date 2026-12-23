//! 离线全维度多屏混合 DPI 基准执行器：协调冷/热端到端编排与 6 维度资源采样。

use crate::{
    layout::multi_monitor_frame::estimate_for_dpi,
    metrics::{
        geometry::GeometryAccumulator,
        gpu_win32::GpuProbe,
        latency::LatencyCollector,
        offline_fixtures::{
            TilingFixtureSample, load_tiling_samples, replay_tiling_fixtures,
            run_high_density_layout,
        },
        offline_grid::{VirtualMonitor, run_monitor_grid_batch, virtual_monitors},
        offline_machines::{
            bench_gate_concurrency, bench_mock_batch_creation, bench_mock_discovery,
        },
        offline_resize::{bench_mock_adaptive_resize, bench_mock_baseline_resize},
        process_agg::{summarize_handles, summarize_memory},
        process_cpu_agg::summarize_cpu,
        process_sampler::SteadySampler,
        process_win32::logical_processor_count,
        report::{BenchmarkReport, EnvironmentInfo},
        types::{BenchMode, MetricValue, MetricVerdict},
    },
};
use std::{
    path::Path,
    time::{Duration, Instant},
};

/// 执行纯离线综合性能基准，不依赖实机游戏、不创建真实桌面窗口。
pub fn run_offline_benchmark(iterations: usize, tiling_fixture: Option<&Path>) -> BenchmarkReport {
    let rounds = iterations.max(1);
    let monitors = virtual_monitors();
    let fixtures = tiling_fixture.and_then(load_tiling_samples);
    let mut gpu_probe = GpuProbe::begin();
    let mut geometry = GeometryAccumulator::default();
    let mut latency = LatencyCollector::default();

    // 阶段 1：启动期冷路径采样（首轮全量编排 + 并发门 + 共享夹具）。
    let startup_sampler = SteadySampler::start(Duration::from_millis(10));
    run_e2e_round(&monitors, &fixtures, &mut geometry, &mut latency, true);
    let _gate_ms = bench_gate_concurrency(8, 16);
    gpu_probe.sample_peak();
    let startup_samples = startup_sampler.finish();

    // 阶段 2：稳态热路径采样（多轮混合 DPI 编排 + 高密度 50 窗排版压测）。
    let steady_sampler = SteadySampler::start(Duration::from_millis(10));
    for _ in 0..rounds {
        run_e2e_round(&monitors, &fixtures, &mut geometry, &mut latency, false);
        run_high_density_layout(
            monitors[2].id,
            monitors[2].dpi,
            monitors[2].work,
            50,
            &mut geometry,
            &mut latency,
        );
    }
    gpu_probe.sample_peak();
    let steady_samples = steady_sampler.finish();

    let mut all_samples = startup_samples.clone();
    all_samples.extend(steady_samples.iter().cloned());
    let gpu = gpu_probe.finish(MetricValue::NotRead, 0);

    BenchmarkReport {
        schema_version: 1,
        environment: EnvironmentInfo {
            os: std::env::consts::OS.into(),
            arch: std::env::consts::ARCH.into(),
            logical_cores: logical_processor_count(),
            mode: BenchMode::Offline,
            iterations: rounds,
        },
        cpu_startup: summarize_cpu(&startup_samples),
        cpu_steady: summarize_cpu(&steady_samples),
        memory: summarize_memory(&all_samples),
        handles: summarize_handles(&all_samples),
        gpu,
        geometry: geometry.finish(),
        latency: latency.finish(),
        checks: Vec::new(),
        verdict: MetricVerdict::Pass,
    }
}

/// 运行一轮端到端离线编排：创建 -> 窗口发现 -> 尺寸确认 -> 5 档 DPI 多屏排版 + 夹具回放。
fn run_e2e_round(
    monitors: &[VirtualMonitor],
    fixtures: &Option<Vec<TilingFixtureSample>>,
    geometry: &mut GeometryAccumulator,
    latency: &mut LatencyCollector,
    cold: bool,
) {
    let e2e_began = Instant::now();
    let (created, create_ms) = bench_mock_batch_creation(12, if cold { 0 } else { 4 });
    latency.record_batch_create(create_ms, created);

    for (idx, interval) in [(0_usize, 100_u64), (1, 100), (2, 500)] {
        let ev = if idx == 0 { Some(180) } else { None };
        let (checks, disc_ms) = bench_mock_discovery(220, ev, interval);
        latency.record_window_discovery(disc_ms, checks);
    }

    for monitor in monitors {
        let hint = estimate_for_dpi(monitor.dpi);
        let adaptive =
            bench_mock_adaptive_resize(640, 360, hint.extra_width, hint.extra_height, cold);
        latency.record_readiness_confirm(adaptive.elapsed_ms);
        let baseline = bench_mock_baseline_resize(640, 360, hint.extra_width, hint.extra_height);
        latency.record_readiness_confirm(baseline.elapsed_ms);
        run_monitor_grid_batch(monitor, 6, 3, adaptive.retries, geometry, latency);
    }

    if let Some(samples) = fixtures {
        replay_tiling_fixtures(samples, geometry, latency);
    }

    let e2e_ms = e2e_began.elapsed().as_secs_f64() * 1000.0;
    if cold {
        latency.record_cold_e2e(e2e_ms);
    } else {
        latency.record_hot_e2e(e2e_ms);
    }
}
