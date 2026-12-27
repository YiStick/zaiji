//! 离屏原生 Win32 窗口夹具基准：实测真实 SetWindowPos/DWM/句柄/GDI/USER/DXGI 开销，零游戏干扰。

use crate::{
    layout::multi_monitors::{id_for_window, list_layout_monitors, work_for_window},
    metrics::{
        fixture_round::run_fixture_arrange_round,
        geometry::GeometryAccumulator,
        gpu_win32::GpuProbe,
        latency::LatencyCollector,
        process_agg::{summarize_handles, summarize_memory},
        process_cpu_agg::summarize_cpu,
        process_sampler::SteadySampler,
        process_win32::{logical_processor_count, sample_current_process},
        report::{BenchmarkReport, EnvironmentInfo},
        types::{BenchMode, MetricValue, MetricVerdict},
    },
    window::{
        multi_test_window::Fixture,
        multi_window_resize::{ResizeTuning, exact},
    },
};
use std::time::{Duration, Instant};

/// 运行离屏 Win32 原生窗口基准：仅操作本测试创建的离屏 `Fixture` 窗口，退出前完整销毁。
pub fn run_win32_fixture_benchmark(iterations: usize) -> Result<BenchmarkReport, String> {
    let rounds = iterations.max(1);
    let window_count = 4_usize;
    let client_size = (320_i32, 200_i32);
    // 预热一次 Windows GUI/DWM/DXGI 与图钉/缩放后台单例子系统，使差值精确反映本轮净增量。
    warmup_win32_subsystems(client_size)?;
    let origin = Instant::now();
    let baseline_sample = sample_current_process(origin);
    let mut gpu_probe = GpuProbe::begin();
    let mut geometry = GeometryAccumulator::default();
    let mut latency = LatencyCollector::default();
    let mut total_dwm_flush_ms = 0.0_f64;
    let mut total_flush_failures = 0_u32;

    // 阶段 1：启动期采样（创建离屏原生窗口 + 首次精确客户区收敛 + 冷排版）。
    let startup_sampler = SteadySampler::start(Duration::from_millis(15));
    let cold_began = Instant::now();
    let create_began = Instant::now();
    let fixtures: Vec<Fixture> = (0..window_count)
        .map(|idx| {
            if idx == 0 {
                Fixture::with_initial_delay(Duration::from_millis(20))
            } else {
                Fixture::new()
            }
        })
        .collect();
    latency.record_batch_create(create_began.elapsed().as_secs_f64() * 1000.0, window_count);
    let _dpi = crate::layout::multi_layout::DpiScope::new()?;

    for fixture in &fixtures {
        let resize_began = Instant::now();
        let measured = exact(
            fixture.hwnd,
            client_size.0,
            client_size.1,
            false,
            ResizeTuning::default(),
        )?;
        latency.record_readiness_confirm(resize_began.elapsed().as_secs_f64() * 1000.0);
        total_dwm_flush_ms += measured.timing.dwm_flush_ms;
        total_flush_failures += measured.timing.flush_failures;
    }

    let work = work_for_window(fixtures[0].hwnd)?;
    let monitor_id = id_for_window(fixtures[0].hwnd)?;
    let monitor_dpi = list_layout_monitors()
        .ok()
        .and_then(|list| list.into_iter().find(|m| m.id == monitor_id).map(|m| m.dpi))
        .unwrap_or(96);
    let handles: Vec<_> = fixtures
        .iter()
        .enumerate()
        .map(|(i, f)| (i, f.hwnd))
        .collect();

    run_fixture_arrange_round(
        work,
        &monitor_id,
        monitor_dpi,
        &handles,
        client_size,
        0,
        &mut geometry,
        &mut latency,
    )?;
    latency.record_cold_e2e(cold_began.elapsed().as_secs_f64() * 1000.0);
    gpu_probe.sample_peak();
    let startup_samples = startup_sampler.finish();

    // 阶段 2：稳态采样（热路径交替留白移位，真实检验 SetWindowPos 与零误差）。
    let steady_sampler = SteadySampler::start(Duration::from_millis(15));
    for round in 0..rounds {
        let hot_began = Instant::now();
        let margin = if round % 2 == 0 { 12 } else { 0 };
        run_fixture_arrange_round(
            work,
            &monitor_id,
            monitor_dpi,
            &handles,
            client_size,
            margin,
            &mut geometry,
            &mut latency,
        )?;
        latency.record_hot_e2e(hot_began.elapsed().as_secs_f64() * 1000.0);
    }
    gpu_probe.sample_peak();
    let steady_samples = steady_sampler.finish();

    // 显式销毁全部离屏测试窗口并同步回收图钉事件订阅（不锁死终态停机门闩）后再采终止快照，精准检测泄漏。
    drop(fixtures);
    crate::layout::multi_caption_watch::clear_all_sync();
    std::thread::sleep(Duration::from_millis(20));
    let final_sample = sample_current_process(origin);

    let mut leak_series = Vec::with_capacity(startup_samples.len() + steady_samples.len() + 2);
    leak_series.push(baseline_sample);
    leak_series.extend(startup_samples.iter().cloned());
    leak_series.extend(steady_samples.iter().cloned());
    leak_series.push(final_sample);

    let gpu = gpu_probe.finish(
        MetricValue::Measured(total_dwm_flush_ms),
        total_flush_failures,
    );

    Ok(BenchmarkReport {
        schema_version: 1,
        environment: EnvironmentInfo {
            os: std::env::consts::OS.into(),
            arch: std::env::consts::ARCH.into(),
            logical_cores: logical_processor_count(),
            mode: BenchMode::Win32Fixture,
            iterations: rounds,
        },
        cpu_startup: summarize_cpu(&startup_samples),
        cpu_steady: summarize_cpu(&steady_samples),
        memory: summarize_memory(&leak_series),
        handles: summarize_handles(&leak_series),
        gpu,
        geometry: geometry.finish(),
        latency: latency.finish(),
        checks: Vec::new(),
        verdict: MetricVerdict::Pass,
    })
}

/// 预热一次单窗完整 resize + arrange + DXGI + shutdown 周期，排除进程首次加载系统 DLL 句柄噪音。
fn warmup_win32_subsystems(client_size: (i32, i32)) -> Result<(), String> {
    {
        let warmup = Fixture::new();
        let _dpi = crate::layout::multi_layout::DpiScope::new()?;
        let _ = exact(
            warmup.hwnd,
            client_size.0,
            client_size.1,
            false,
            ResizeTuning::default(),
        )?;
        let work = work_for_window(warmup.hwnd)?;
        let monitor_id = id_for_window(warmup.hwnd)?;
        let mut geom = GeometryAccumulator::default();
        let mut lat = LatencyCollector::default();
        run_fixture_arrange_round(
            work,
            &monitor_id,
            96,
            &[(0, warmup.hwnd)],
            client_size,
            0,
            &mut geom,
            &mut lat,
        )?;
        let _ = crate::metrics::dxgi_win32::enumerate_dxgi_adapters();
    }
    crate::layout::multi_caption_watch::clear_all_sync();
    std::thread::sleep(Duration::from_millis(15));
    Ok(())
}
