//! 维护受管主窗的最大化/还原协调状态表、抑制守卫与铺满进行中代际守卫。

use super::{NormalSnapshot, budget::SelfHealBudget};
use std::{
    collections::HashMap,
    sync::{Mutex, OnceLock},
    time::Instant,
};
use windows_sys::Win32::{Foundation::HWND, UI::WindowsAndMessaging::IsWindow};

// 受管窗口记录表上限，与事件监听上界保持一致，超限时清理失效句柄。
const MAX_ENTRIES: usize = 128;

/// 单个受管主窗的最大化/还原协调状态。
#[derive(Default)]
struct Entry {
    /// 最近一次核实过的常规态客户区与位置，供还原后精确恢复。
    normal: Option<NormalSnapshot>,
    /// 单调递增代际号，新切换或客户端主动操作到来时立即作废旧后台任务。
    generation: u64,
    /// 客户端主动调用 restore_normal 期间的抑制引用计数。
    suppressed: usize,
    /// 当前正在执行铺满观察的后台任务代际号；非空时跳过重复自愈触发。
    expanding_gen: Option<u64>,
    /// 已最大化态下的自愈熔断预算。
    self_heal: SelfHealBudget,
}

/// 全局受管窗口最大化状态表，仅保存数值键与像素快照，不跨线程持有系统资源。
static STATES: OnceLock<Mutex<HashMap<usize, Entry>>> = OnceLock::new();

/// 获取全局状态表引用。
fn states() -> &'static Mutex<HashMap<usize, Entry>> {
    STATES.get_or_init(Mutex::default)
}

/// 抑制作用域守卫：客户端主动排列、调整尺寸或拖动还原期间暂停自动还原与自愈任务。
pub(crate) struct SuppressRestoreGuard {
    /// 对应主窗口句柄数值，仅用于索引状态表。
    key: usize,
}

impl Drop for SuppressRestoreGuard {
    fn drop(&mut self) {
        if let Ok(mut map) = states().lock()
            && let Some(entry) = map.get_mut(&self.key)
        {
            entry.suppressed = entry.suppressed.saturating_sub(1);
        }
    }
}

/// 最大化铺满工作线程守卫：线程退出或创建失败时按代际安全清除进行中标记。
pub(super) struct ExpandGuard {
    /// 对应主窗口句柄数值。
    key: usize,
    /// 本次铺满任务对应的代际号，避免旧线程退出时误清较新任务的进行中标记。
    generation: u64,
}

impl Drop for ExpandGuard {
    fn drop(&mut self) {
        if let Ok(mut map) = states().lock()
            && let Some(entry) = map.get_mut(&self.key)
            && entry.expanding_gen == Some(self.generation)
        {
            entry.expanding_gen = None;
        }
    }
}

/// 在容量达到上限时清理已销毁窗口的条目，避免长期运行后残留无效键。
fn prune_dead(map: &mut HashMap<usize, Entry>) {
    if map.len() >= MAX_ENTRIES {
        // SAFETY: IsWindow 只读取窗口是否存活，允许任意旧句柄值。
        map.retain(|&key, _| unsafe { IsWindow(key as HWND) != 0 });
    }
}

/// 写入或补写常规态快照；overwrite 为真时覆盖旧值、递增代际号并结束旧铺满态。
pub(super) fn store_normal(hwnd: HWND, snapshot: NormalSnapshot, overwrite: bool) {
    let key = hwnd as usize;
    let Ok(mut map) = states().lock() else {
        return;
    };
    if !map.contains_key(&key) {
        prune_dead(&mut map);
    }
    let entry = map.entry(key).or_default();
    if overwrite || entry.normal.is_none() {
        entry.normal = Some(snapshot);
        if overwrite {
            entry.generation = entry.generation.wrapping_add(1);
            entry.expanding_gen = None;
        }
    }
}

/// 返回该主窗已保存的最大化前常规态快照（若存在）。
pub(super) fn snapshot(hwnd: HWND) -> Option<NormalSnapshot> {
    states()
        .lock()
        .ok()
        .and_then(|map| map.get(&(hwnd as usize)).and_then(|entry| entry.normal))
}

/// 在主动调用 ShowWindow(SW_RESTORE) 期间抑制后台自动还原与自愈并作废旧任务。
pub(super) fn suppress_restore(hwnd: HWND) -> SuppressRestoreGuard {
    let key = hwnd as usize;
    if let Ok(mut map) = states().lock() {
        if !map.contains_key(&key) {
            prune_dead(&mut map);
        }
        let entry = map.entry(key).or_default();
        entry.suppressed = entry.suppressed.saturating_add(1);
        entry.generation = entry.generation.wrapping_add(1);
        entry.expanding_gen = None;
    }
    SuppressRestoreGuard { key }
}

/// 清理已退出或不再追踪的窗口记录。
pub(super) fn forget(key: usize) {
    if let Ok(mut map) = states().lock() {
        map.remove(&key);
    }
}

/// 查询后台任务对应的代际号是否仍有效且未被客户端操作抑制。
pub(super) fn is_current(key: usize, generation: u64) -> bool {
    states().lock().is_ok_and(|map| {
        map.get(&key)
            .is_some_and(|entry| entry.generation == generation && entry.suppressed == 0)
    })
}

/// 撕裂还原仅恢复客户区尺寸后，同步更新快照中的落放位置供下次最大化还原使用。
pub(super) fn update_position(hwnd: HWND, visible_left: i32, visible_top: i32) {
    if let Ok(mut map) = states().lock()
        && let Some(entry) = map.get_mut(&(hwnd as usize))
        && let Some(normal) = &mut entry.normal
    {
        normal.visible_left = visible_left;
        normal.visible_top = visible_top;
    }
}

/// 快速判断是否值得对已最大化主窗测量边界；正在铺满、被抑制或已熔断时返回假。
pub(super) fn can_check_self_heal(key: usize, now: Instant) -> bool {
    states().lock().is_ok_and(|map| {
        map.get(&key).is_none_or(|entry| {
            entry.expanding_gen.is_none()
                && entry.suppressed == 0
                && entry.self_heal.can_trigger(now)
        })
    })
}

/// 新一轮最大化事件到来时重置自愈熔断器、递增代际并标记铺满进行中。
pub(super) fn begin_maximize(key: usize) -> Option<(u64, ExpandGuard)> {
    let mut map = states().lock().ok()?;
    if !map.contains_key(&key) {
        prune_dead(&mut map);
    }
    let entry = map.entry(key).or_default();
    if entry.suppressed > 0 {
        return None;
    }
    entry.self_heal.reset();
    entry.generation = entry.generation.wrapping_add(1);
    entry.expanding_gen = Some(entry.generation);
    Some((
        entry.generation,
        ExpandGuard {
            key,
            generation: entry.generation,
        },
    ))
}

/// 实测已最大化主窗出现留缝后扣减一次自愈预算、递增代际并标记铺满进行中。
pub(super) fn begin_self_heal(key: usize, now: Instant) -> Option<(u64, ExpandGuard)> {
    let mut map = states().lock().ok()?;
    if !map.contains_key(&key) {
        prune_dead(&mut map);
    }
    let entry = map.entry(key).or_default();
    if entry.suppressed > 0
        || entry.expanding_gen.is_some()
        || !entry.self_heal.allow_and_record(now)
    {
        return None;
    }
    entry.generation = entry.generation.wrapping_add(1);
    entry.expanding_gen = Some(entry.generation);
    Some((
        entry.generation,
        ExpandGuard {
            key,
            generation: entry.generation,
        },
    ))
}

/// 退出最大化态且存在常规态快照时，递增代际并作废进行中的铺满观察任务。
pub(super) fn begin_restore(key: usize) -> Option<(u64, NormalSnapshot)> {
    let mut map = states().lock().ok()?;
    let entry = map.get_mut(&key)?;
    if entry.suppressed > 0 {
        return None;
    }
    let normal = entry.normal?;
    entry.generation = entry.generation.wrapping_add(1);
    entry.expanding_gen = None;
    Some((entry.generation, normal))
}
