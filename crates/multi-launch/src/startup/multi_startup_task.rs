// 一次原生任务连续等待窗口、取得初始化许可、提前定位和精确确认，避免前端接力造成排队。
use crate::runtime::MultiServices;
use serde::Serialize;
use std::time::{Duration, Instant};

pub use crate::multi_startup_protocol::{StartupInput, StartupOutcome, StartupTiming};

/// 校验启动初始化参数，拒绝非法标识、尺寸或采样预算。
pub fn validate(input: &StartupInput) -> Result<(), String> {
    crate::multi_launch::validate_id(&input.id)?;
    if !crate::multi_layout_math::valid_size(input.width, input.height) {
        return Err("窗口宽高无效。".into());
    }
    if input
        .plan_version
        .as_ref()
        .is_some_and(|version| version.is_empty() || version.len() > 80)
    {
        return Err("启动布局版本无效。".into());
    }
    if ![100, 500].contains(&input.discovery_interval_ms.unwrap_or(100)) {
        return Err("窗口观察间隔无效。".into());
    }
    if ![600, 750].contains(&input.confirmation_ms.unwrap_or(750)) {
        return Err("尺寸确认预算无效。".into());
    }
    Ok(())
}

/// input为当前配置快照；每个新建窗口仅调用一次，窗口等待不占初始化许可。
pub fn initialize_instance(
    input: StartupInput,
    services: &MultiServices,
    received: Instant,
    mut on_event: impl FnMut(StartupProgress),
) -> Result<StartupOutcome, String> {
    validate(&input)?;
    let mut outcome = StartupOutcome {
        visible: false,
        resize: None,
        error: None,
        placed: false,
        timing: StartupTiming::default(),
        position_trace: None,
        resources: Default::default(),
        observation: Default::default(),
        plan_version: input.plan_version.clone(),
    };
    outcome.timing.worker_queue_ms = milliseconds(received);
    let _workload = crate::multi_startup_workload::Workload::begin(&services.events);
    let _dpi = crate::multi_layout::DpiScope::new()?;
    let state = &services.launch;
    let (identity, _) = state.identity(&input.id)?.ok_or("游戏进程未登记。")?;
    let gate = crate::multi_launch::batch::gate(state, input.token.as_deref(), &input.id)?;
    let wait_began = Instant::now();
    let sampler = crate::multi_startup_resources::Sampler::begin(
        &identity,
        input.load_sampling.unwrap_or(true),
    );
    let waited = crate::multi_startup_wait::wait(
        &identity,
        Duration::from_secs(60),
        &mut outcome.observation,
        input.discovery_interval_ms.unwrap_or(100),
    );
    outcome.resources = sampler.finish();
    match waited {
        Err(error) => outcome.error = Some(error),
        Ok(hwnd) => {
            outcome.visible = true;
            outcome.timing.visible_ms = Some(milliseconds(received));
            on_event(StartupProgress {
                phase: "visible",
                elapsed_ms: milliseconds(received),
            });
            outcome.timing.wait_ms = milliseconds(wait_began);
            let queued = Instant::now();
            let result = (|| {
                let acquired = gate.acquire(|| crate::multi_account_process::is_running(&identity));
                outcome.timing.queue_ms = milliseconds(queued);
                // 退出或排队失败也保留真实等待成本；获得许可后才进入窗口操作。
                let _permit = acquired?;
                let began = Instant::now();
                // _operation保留跨客户端互斥；内部尺寸操作在本线程递归取得同一互斥是合法的。
                let _operation = crate::multi_window_operation::WindowOperation::claim(hwnd)?;
                let _caption_pause = crate::multi_caption_pause::Pause::new(&[hwnd]);
                if !crate::multi_account_process::is_running(&identity)? {
                    return Err("原游戏进程已退出。".into());
                }
                // SAFETY：只读取句柄归属；窗口销毁或复用时拒绝操作其他进程的窗口。
                let mut owner = 0;
                unsafe {
                    windows_sys::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId(
                        hwnd, &mut owner,
                    );
                }
                if owner != identity.pid {
                    return Err("原游戏窗口已失效。".into());
                }
                let initialized = crate::multi_startup_initialize::initialize(hwnd, &input);
                outcome.placed = initialized.placed;
                outcome.position_trace = initialized.trace;
                outcome.timing.resize_ms = milliseconds(began);
                initialized.resize
            })();
            match result {
                Ok(resized) => outcome.resize = Some(resized),
                Err(error) => outcome.error = Some(error),
            }
        }
    }
    // 窗口初始化确认或超时收尾后立即恢复正常调度优先级，失败仅记录非阻断日志，绝不影响启动结果。
    if let Err(error) = crate::multi_launch_priority::restore_normal_priority(&identity) {
        crate::logging::warn(
            "multi",
            &format!(
                "恢复窗口 {} 正常调度优先级失败：{error}",
                identity.window_id
            ),
        );
    }
    if !outcome.visible {
        outcome.timing.wait_ms = milliseconds(wait_began);
    }
    outcome.timing.total_ms = milliseconds(received);
    Ok(outcome)
}

/// began为本进程单调起点，返回有限毫秒诊断。
fn milliseconds(began: Instant) -> f64 {
    began.elapsed().as_secs_f64() * 1000.0
}

/// 可见通知仅驱动前端进度，最终状态仍由完整结果校验。
#[derive(Clone, Serialize)]
pub struct StartupProgress {
    // 仅传输可见里程碑和原生相对毫秒，不能用作尺寸完成证明。
    pub phase: &'static str,
    pub elapsed_ms: f64,
}
