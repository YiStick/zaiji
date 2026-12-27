// 单次原生任务连续创建本批窗口，复用既有逐窗创建/持久身份核实，不依赖前端 IPC 接力。
use crate::{
    multi_creation_control::CreationState,
    multi_creation_protocol::{CreationInput, CreationProgress, CreationReport},
    multi_creation_sequence::Creator,
    multi_launch::LaunchResult,
    runtime::MultiServices,
};
use std::{
    collections::HashSet,
    sync::Arc,
    time::{Duration, Instant},
};

/// 在工作线程内校验、归一化 UUID 并执行批量创建；notify 仅汇报已登记进程数量，不作游戏就绪证明。
pub fn create_batch_instances(
    mut input: CreationInput,
    services: &MultiServices,
    received: Instant,
    notify: impl Fn(CreationProgress),
) -> Result<CreationReport, String> {
    validate(&input)?;
    input.token = crate::multi_launch::normalize_id(&input.token)?;
    for entry in &mut input.entries {
        entry.id = crate::multi_launch::normalize_id(&entry.id)?;
        entry.account_id = entry
            .account_id
            .as_deref()
            .map(crate::multi_launch::normalize_id)
            .transpose()?;
    }
    let lease = services.creation.begin(&input.token)?;
    let cancelled = Arc::clone(&lease.flag);
    let worker_queue_ms = received.elapsed().as_secs_f64() * 1000.0;
    let began = Instant::now();
    // 在拉起首个进程前统一预同步本批未运行实例的资源联接，避免首窗启动后干扰后续窗口同步。
    crate::multi_creation_presync::presync_batch_resources(&input, services, &cancelled);
    let mut creator = NativeCreator {
        input: &input,
        services,
        phases: Vec::new(),
        notify: &notify,
    };
    let mut report = crate::multi_creation_sequence::run(
        &mut creator,
        input.entries.len(),
        input.group_size,
        input.stagger_ms,
        &cancelled,
    );
    report.worker_queue_ms = worker_queue_ms;
    report.operation_ms = began.elapsed().as_secs_f64() * 1000.0;
    report.launch_phases = creator.phases;
    Ok(report)
}

/// token 只能取消对应任务的后续创建，不触碰已经运行的窗口。
pub fn cancel_batch_creation(token: String, state: &CreationState) -> Result<bool, String> {
    crate::multi_launch::validate_id(&token)?;
    state.cancel(&token)
}

/// 全部请求先校验，禁止非法后续项在前几窗已经创建后才被发现。
pub fn validate(input: &CreationInput) -> Result<(), String> {
    crate::multi_launch::validate_id(&input.token)?;
    if input.entries.is_empty()
        || input.entries.len() > 50
        || !(1..=50).contains(&input.group_size)
        || input.stagger_ms > 1000
        || input
            .entries
            .iter()
            .map(|entry| entry.id.trim().to_ascii_lowercase())
            .collect::<HashSet<_>>()
            .len()
            != input.entries.len()
    {
        return Err("批量创建参数无效。".into());
    }
    for entry in &input.entries {
        crate::multi_launch::validate_id(&entry.id)?;
        if let Some(id) = &entry.account_id {
            crate::multi_launch::validate_id(id)?;
        }
        if !crate::multi_layout_math::valid_size(entry.width, entry.height) {
            return Err("窗口尺寸无效。".into());
        }
    }
    Ok(())
}

struct NativeCreator<'a> {
    // 取消标记的 RAII 不持有 GUI 运行时。
    input: &'a CreationInput,
    services: &'a MultiServices,
    notify: &'a dyn Fn(CreationProgress),
    // 只在本批工作线程保留已登记创建的数字明细。
    phases: Vec<crate::multi_launch_phases::CreationPhases>,
}

impl Creator for NativeCreator<'_> {
    fn existing(&mut self, index: usize) -> Result<Option<u32>, String> {
        let status = crate::multi_launch::instance_status(
            self.input.entries[index].id.clone(),
            &self.services.launch,
        )?;
        Ok(if status.running { status.pid } else { None })
    }

    fn create(&mut self, index: usize) -> Result<LaunchResult, String> {
        let entry = &self.input.entries[index];
        // 只有首窗产生更新通知，此时尚无计入后续初始化的新进程。
        let mut notify = |stage| {
            (self.notify)(CreationProgress {
                slot: index + 1,
                created: 0,
                update: Some(stage),
            });
        };
        let (result, phases) = crate::multi_launch::launch_recorded(
            self.input.root.clone(),
            entry.id.clone(),
            Some(self.input.high_dpi),
            entry.account_id.clone(),
            Some(self.input.token.clone()),
            Some(crate::multi_launch_size::LaunchSize {
                width: entry.width,
                height: entry.height,
            }),
            Some(self.input.priority),
            self.services,
            Some(&mut notify),
        )?;
        if matches!(result, LaunchResult::Started(_)) {
            self.phases
                .push(crate::multi_launch_phases::CreationPhases {
                    slot: index + 1,
                    phases,
                });
        }
        Ok(result)
    }

    fn progress(&mut self, value: CreationProgress) {
        (self.notify)(value);
    }

    fn sleep(&mut self, milliseconds: u64) {
        std::thread::sleep(Duration::from_millis(milliseconds));
    }
}
