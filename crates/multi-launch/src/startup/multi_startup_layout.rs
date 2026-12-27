// 一次原生收尾完成批量找窗、规划、精确排列与最终几何，避免前后端再次接力。
use crate::{
    multi_layout_engine::WindowFrameHint, multi_layout_math::WindowSize,
    multi_layout_report::LayoutReport, runtime::MultiServices,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    time::Instant,
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StartupLayoutInput {
    // 全部持久窗口配置和本轮勾选项；仅本次选中的目标窗口参与收尾，未启动勾选项保留占位。
    // 本轮版本只回传核验，移窗提交模式固定不在观察时切换。
    pub plan_version: Option<String>,
    pub asynchronous_movement: Option<bool>,
    pub windows: Vec<WindowSize>,
    pub selected_ids: Vec<String>,
    // 排列策略、列数、像素间距和目标显示器，与手动排列使用相同计算规则。
    pub mode: String,
    pub columns: usize,
    pub gap: i32,
    pub margin: i32,
    // 整齐网格三模式与九向对齐可选字段，缺失时保持旧版紧凑左上行为。
    #[serde(default)]
    pub grid_style: Option<String>,
    #[serde(default)]
    pub align_x: Option<String>,
    #[serde(default)]
    pub align_y: Option<String>,
    #[serde(default)]
    pub keep_aspect: Option<bool>,
    pub monitor_id: String,
    // 自身同屏历史装饰和公共兜底；实时测量仍优先，不跨屏套用。
    pub frame_hints: HashMap<String, WindowFrameHint>,
    pub fallback_hint: Option<WindowFrameHint>,
}

#[derive(Serialize)]
pub struct StartupLayoutReport {
    // engine含最终结果和阶段耗时；其余字段为同一原生命令内的单调毫秒。
    pub engine: LayoutReport,
    pub plan_version: Option<String>,
    pub worker_queue_ms: f64,
    pub resolve_ms: f64,
    pub operation_ms: f64,
    pub total_ms: f64,
}

/// input限定本轮配置快照；所有外部窗口操作在工作线程执行，成功才返回最终几何。
pub fn arrange_ready_instances(
    input: StartupLayoutInput,
    services: &MultiServices,
    received: Instant,
) -> Result<StartupLayoutReport, String> {
    input.validate()?;
    let worker_queue_ms = received.elapsed().as_secs_f64() * 1000.0;
    let _workload = crate::multi_startup_workload::Workload::begin(&services.events);
    execute(input, &services.launch, received, worker_queue_ms)
}

impl StartupLayoutInput {
    /// 校验完整输入后才找窗；重复配置、未知勾选项及非法策略不得触发部分移动。
    pub fn validate(&self) -> Result<(), String> {
        if self
            .plan_version
            .as_ref()
            .is_some_and(|value| value.len() > 80 || value.is_empty())
        {
            return Err("启动布局版本无效。".into());
        }
        for window in &self.windows {
            crate::multi_launch::validate_id(&window.id)?;
            if !crate::multi_layout_math::valid_size(window.width, window.height) {
                return Err("窗口宽高无效。".into());
            }
            if self.mode == "custom" && !crate::multi_layout_math::valid_coord(window.x, window.y) {
                return Err("窗口自定义坐标超出允许范围。".into());
            }
        }
        let norm = |s: &str| s.trim().to_ascii_lowercase();
        let ids: HashSet<String> = self.windows.iter().map(|w| norm(&w.id)).collect();
        let selected_norm: Vec<String> = self.selected_ids.iter().map(|s| norm(s)).collect();
        let hint_keys: Vec<String> = self.frame_hints.keys().map(|s| norm(s)).collect();
        if self.windows.is_empty()
            || self.windows.len() > 50
            || ids.len() != self.windows.len()
            || selected_norm.iter().collect::<HashSet<_>>().len() != self.selected_ids.len()
            || selected_norm.iter().any(|id| !ids.contains(id))
            || self.frame_hints.len() > 50
            || hint_keys.len() != self.frame_hints.len()
            || hint_keys.iter().any(|id| !ids.contains(id))
        {
            return Err("启动排列配置无效。".into());
        }
        crate::multi_layout_math::validate_layout(
            self.windows.len(),
            &self.mode,
            self.columns,
            self.gap,
            self.margin,
        )?;
        crate::multi_layout_math::GridOptions::parse(
            self.grid_style.as_deref(),
            self.align_x.as_deref(),
            self.align_y.as_deref(),
            self.keep_aspect,
        )?;
        for hint in self.frame_hints.values().chain(self.fallback_hint.iter()) {
            hint.frame()?;
        }
        Ok(())
    }
}

/// 执行内部收尾，state只提供托管身份；不信任前端缓存的运行状态或裸窗口句柄。
pub(crate) fn execute(
    mut input: StartupLayoutInput,
    state: &crate::multi_launch::LaunchState,
    received: Instant,
    worker_queue_ms: f64,
) -> Result<StartupLayoutReport, String> {
    input.validate()?;
    for window in &mut input.windows {
        window.id = crate::multi_launch::normalize_id(&window.id)?;
    }
    input.selected_ids = input
        .selected_ids
        .iter()
        .map(|id| crate::multi_launch::normalize_id(id))
        .collect::<Result<Vec<_>, _>>()?;
    input.frame_hints = input
        .frame_hints
        .into_iter()
        .map(|(k, v)| Ok::<_, String>((crate::multi_launch::normalize_id(&k)?, v)))
        .collect::<Result<HashMap<_, _>, _>>()?;
    let _dpi = crate::multi_layout::DpiScope::new()?;
    let began = Instant::now();
    // 严格仅解析本次目标/勾选窗口，避免将其他显示器或未勾选的运行窗口卷入重排。
    let found = crate::multi_layout_targets::resolve(&input.selected_ids, state)?;
    let mut windows = planned(input.windows, &input.selected_ids);
    let handles: Vec<_> = windows
        .iter()
        .enumerate()
        .filter_map(|(index, window)| found.get(&window.id).map(|hwnd| (index, *hwnd)))
        .collect();
    if handles.is_empty() {
        return Err("启动后未找到可排列的游戏窗口。".into());
    }
    let work = crate::multi_monitors::work_area(&input.monitor_id)?;
    let resolve_ms = began.elapsed().as_secs_f64() * 1000.0;
    let began = Instant::now();
    let grid_options = crate::multi_layout_math::GridOptions::parse(
        input.grid_style.as_deref(),
        input.align_x.as_deref(),
        input.align_y.as_deref(),
        input.keep_aspect,
    )?;
    let arranged = crate::multi_layout_engine::arrange_with_options(
        work,
        &mut windows,
        &handles,
        &input.mode,
        input.columns,
        input.gap,
        input.margin,
        grid_options,
        &input.frame_hints,
        input.fallback_hint,
        true,
        &input.monitor_id,
        input.asynchronous_movement.unwrap_or(true),
    );
    // 收尾排列结束后对本轮选中托管进程补扫一次优先级恢复，确保未经过单窗初始化的窗口不滞留低优先级。
    crate::multi_launch_priority::restore_batch_priorities(state, &input.selected_ids);
    let engine = arranged?;
    Ok(StartupLayoutReport {
        engine,
        plan_version: input.plan_version,
        worker_queue_ms,
        resolve_ms,
        operation_ms: began.elapsed().as_secs_f64() * 1000.0,
        total_ms: received.elapsed().as_secs_f64() * 1000.0,
    })
}

/// 保持原配置相对顺序，仅保留本次选中的目标窗口集合（未启动勾选项保留占位）。
fn planned(windows: Vec<WindowSize>, selected: &[String]) -> Vec<WindowSize> {
    let selected: HashSet<String> = selected
        .iter()
        .map(|id| id.trim().to_ascii_lowercase())
        .collect();
    windows
        .into_iter()
        .filter(|w| selected.contains(&w.id.trim().to_ascii_lowercase()))
        .collect()
}

#[cfg(test)]
#[path = "multi_startup_layout_tests.rs"]
mod tests;
