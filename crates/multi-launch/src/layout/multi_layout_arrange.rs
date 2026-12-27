// 排列命令适配：核实实例身份与主窗口后，将完整占位交给原生排列引擎。
use super::DpiScope;
use crate::{
    multi_launch::LaunchState,
    multi_layout_math::{GridOptions, WindowSize, valid_size},
};

/// 先校验全部位置再移动，返回成功窗口数；失败时明确提示可能已部分移动。
/// windows 为客户区配置，active_ids 为请求操作的实例；mode、columns、gap、margin 为布局和物理像素间距。
/// monitor_id 指目标显示器；frame_hints 可缺失，只估算未运行占位；state 用于再次核实托管进程身份。
// 参数与现有命令或布局协议逐项对应，保持调用契约稳定。
#[allow(clippy::too_many_arguments)]
pub fn arrange_instances(
    windows: Vec<WindowSize>,
    active_ids: Vec<String>,
    mode: String,
    columns: usize,
    gap: i32,
    margin: i32,
    monitor_id: String,
    frame_hints: Option<
        std::collections::HashMap<String, crate::multi_layout_engine::WindowFrameHint>,
    >,
    state: &LaunchState,
) -> Result<usize, String> {
    arrange_instances_with_grid(
        windows,
        active_ids,
        mode,
        columns,
        gap,
        margin,
        GridOptions::default(),
        monitor_id,
        frame_hints,
        state,
    )
}

/// 支持整齐网格三模式（均分列槽/紧凑集中/自适应网格）与九向对齐的原生排列入口。
#[allow(clippy::too_many_arguments)]
pub fn arrange_instances_with_grid(
    mut windows: Vec<WindowSize>,
    active_ids: Vec<String>,
    mode: String,
    columns: usize,
    gap: i32,
    margin: i32,
    grid_options: GridOptions,
    monitor_id: String,
    frame_hints: Option<
        std::collections::HashMap<String, crate::multi_layout_engine::WindowFrameHint>,
    >,
    state: &LaunchState,
) -> Result<usize, String> {
    // _dpi 在整个操作期间保证物理像素口径；work 为目标工作区，active 为统一小写归一化的目标实例。
    let _dpi = DpiScope::new()?;
    let work = crate::multi_monitors::work_area(&monitor_id)?;
    let mut seen_windows = std::collections::HashSet::with_capacity(windows.len());
    for window in &mut windows {
        window.id = crate::multi_launch::normalize_id(&window.id)?;
        if !seen_windows.insert(window.id.clone()) {
            return Err("窗口排列列表存在重复标识。".into());
        }
    }
    let active: std::collections::HashSet<String> = active_ids
        .into_iter()
        .map(|id| crate::multi_launch::normalize_id(&id))
        .collect::<Result<_, _>>()?;
    let normalized_hints = match frame_hints {
        Some(map) => map
            .into_iter()
            .map(|(k, v)| Ok::<_, String>((crate::multi_launch::normalize_id(&k)?, v)))
            .collect::<Result<std::collections::HashMap<_, _>, _>>()?,
        None => std::collections::HashMap::new(),
    };
    if active.is_empty()
        || active
            .iter()
            .any(|id| !windows.iter().any(|window| &window.id == id))
    {
        return Err("没有可排列的运行窗口。".into());
    }
    // handles 保存配置下标与核实过的主窗口；index、window 用于保持计划顺序。
    let mut handles = Vec::new();
    let ids: Vec<_> = windows
        .iter()
        .filter(|window| active.contains(&window.id))
        .map(|window| window.id.clone())
        .collect();
    let found = crate::multi_layout_targets::resolve(&ids, state)?;
    for (index, window) in windows
        .iter()
        .enumerate()
        .filter(|(_, window)| active.contains(&window.id))
    {
        if !valid_size(window.width, window.height) {
            return Err("窗口宽高超出允许范围。".into());
        }
        // found来自同轮原进程身份和一次桌面枚举，缺失目标不移动其他窗口。
        handles.push((
            index,
            *found
                .get(&window.id)
                .ok_or("窗口尚未出现或进程已退出，请刷新状态。")?,
        ));
    }
    crate::multi_layout_engine::arrange_with_options(
        work,
        &mut windows,
        &handles,
        &mode,
        columns,
        gap,
        margin,
        grid_options,
        &normalized_hints,
        None,
        false,
        &monitor_id,
        true,
    )
    .map(|report| report.count)
}
