// 单次批量启动共享安装校验和公共设置快照；不跨批次缓存，不跳过逐实例目录及进程身份检查。
use super::{LaunchState, check_root, normalize_id};
use crate::{
    multi_game_settings::GameSettings, multi_game_update::UpdateWeek, runtime::MultiServices,
};
use std::{
    collections::HashSet,
    path::PathBuf,
    time::{Duration, Instant, SystemTime},
};

#[path = "multi_launch_stamp.rs"]
mod installation;
use installation::{VersionStamp, stamp};

// 批次最多存活两分钟；窗口数量沿用多开上限，版本标记变化时必须重新准备。
const BATCH_LIFETIME: Duration = Duration::from_secs(120);
const MAX_WINDOWS: usize = 50;

/// token与id必须属于仍存在的批次；单窗不复用批次许可。
pub(crate) fn gate(
    state: &LaunchState,
    token: Option<&str>,
    id: &str,
) -> Result<std::sync::Arc<crate::multi_startup_gate::InitializationGate>, String> {
    let Some(token) = token else {
        return Ok(std::sync::Arc::new(
            crate::multi_startup_gate::InitializationGate::new(1),
        ));
    };
    let token_norm = normalize_id(token)?;
    let id_norm = normalize_id(id)?;
    let prepared = state.3.lock().map_err(|_| "批次状态不可用。")?;
    let batch = prepared
        .as_ref()
        .filter(|batch| batch.token == token_norm && batch.ids.contains(&id_norm))
        .ok_or("初始化批次已失效。")?;
    Ok(std::sync::Arc::clone(&batch.gate))
}

// 一个批次的只读准备结果；ids 限定可消费快照的实例，绝不复用可写账号配置。
#[derive(Clone)]
pub(crate) struct PreparedLaunchBatch {
    // 预算覆盖创建、等待与最终排列；快照的最后一个持有者释放后恢复自身渲染。
    _workload: Option<std::sync::Arc<crate::multi_startup_workload::Workload>>,
    // 可选预读的实际成本，用于本轮对照，不含文件或账号路径。
    prefetch: crate::multi_launch_prefetch::PrefetchReport,
    // 初始化并发门只服务本批次，前端不再持有尺寸确认许可。
    gate: std::sync::Arc<crate::multi_startup_gate::InitializationGate>,
    // token 由调用方生成；requested_root 用于拒绝同批次切换目录，root 为已规范化安装路径。
    token: String,
    requested_root: String,
    root: PathBuf,
    // 本批次允许的配置、公共设置及准备完成时刻。
    ids: HashSet<String>,
    settings: GameSettings,
    prepared: Instant,
    // 批次发起时所在的周更时段；时段外发起的批次不等待首窗检查。
    update_week: Option<UpdateWeek>,
    // 官方文件的存在、大小及修改时间；每次消费重查，更新时不沿用过期准备结果。
    stamp: VersionStamp,
}

/// root、ids、token 是本批次快照及标识；services 提供公共设置与状态，成功返回真。
/// 目录校验、旧资源修复和公共设置只准备一次；与并发启动串行化，但不占用进程查询锁。
pub fn begin_launch_batch(
    root: String,
    ids: Vec<String>,
    token: String,
    services: &MultiServices,
    concurrency: Option<usize>,
    prefetch_mib: Option<u32>,
    requested_at: SystemTime,
) -> Result<bool, String> {
    // 固定本批次的周更时段，准备耗时不使时段外的请求进入检查。
    let update_week = UpdateWeek::at(requested_at);
    let token = normalize_id(&token)?;
    let concurrency = concurrency.unwrap_or(8);
    if !(1..=50).contains(&concurrency) {
        return Err("初始化并发数无效。".into());
    }
    if ids.is_empty() || ids.len() > MAX_WINDOWS {
        return Err("批次窗口数量无效。".into());
    }
    let requested = ids.len();
    let mut allowed = HashSet::with_capacity(requested);
    for raw_id in ids {
        allowed.insert(normalize_id(&raw_id)?);
    }
    if allowed.len() != requested {
        return Err("批次中存在重复窗口。".into());
    }
    let state = &services.launch;
    let _starting = state.1.lock().map_err(|_| "启动队列不可用。")?;
    let expired = {
        let slot = state.3.lock().map_err(|_| "批次准备状态不可用。")?;
        match slot.as_ref() {
            Some(batch) if batch.prepared.elapsed() < BATCH_LIFETIME => {
                return Err("已有启动批次尚未结束。".into());
            }
            Some(_) => true,
            None => false,
        }
    };
    if expired {
        crate::multi_launch_priority::restore_all_managed_priorities(state);
    }
    let canonical = check_root(std::path::Path::new(&root))?;
    let workload = std::sync::Arc::new(crate::multi_startup_workload::Workload::begin(
        &services.events,
    ));
    let before = stamp(&canonical)?;
    crate::multi_resource_repair::repair_existing(&canonical)?;
    let settings = crate::multi_game_settings::load(&services.paths)?;
    let prefetch = crate::multi_launch_prefetch::run(&canonical, prefetch_mib.unwrap_or(0))?;
    if before != stamp(&canonical)? {
        return Err("游戏资源准备期间发生更新，请重试。".into());
    }
    *state.3.lock().map_err(|_| "批次准备状态不可用。")? = Some(PreparedLaunchBatch {
        _workload: Some(workload),
        prefetch,
        gate: std::sync::Arc::new(crate::multi_startup_gate::InitializationGate::new(
            concurrency,
        )),
        token,
        requested_root: root,
        root: canonical,
        ids: allowed,
        settings,
        prepared: Instant::now(),
        update_week,
        stamp: before,
    });
    // 固定窗口尺寸会同步改写游戏窗口样式，加载期间做会拖慢启动；改为排列完成后统一应用。
    crate::multi_window_size_lock::preference::defer_until_batch_ends();
    Ok(true)
}

/// token只允许读取本批次的准备成本；仅访问短锁内的小型数值报告。
pub fn launch_batch_diagnostics(
    token: String,
    state: &LaunchState,
) -> Result<crate::multi_launch_prefetch::PrefetchReport, String> {
    let token = normalize_id(&token)?;
    state
        .3
        .lock()
        .map_err(|_| "批次状态不可用。")?
        .as_ref()
        .filter(|batch| batch.token == token)
        .map(|batch| batch.prefetch.clone())
        .ok_or("启动批次已失效。".into())
}

/// state 是启动状态；token、root、id 必须属于同一未过期批次。
/// now 为准备创建窗口时的系统时间，返回目录、公共设置及仍有效的周更时段。
pub(crate) fn prepared(
    state: &LaunchState,
    token: &str,
    root: &str,
    id: &str,
    now: SystemTime,
) -> Result<(PathBuf, GameSettings, Option<UpdateWeek>), String> {
    let token_norm = normalize_id(token)?;
    let id_norm = normalize_id(id)?;
    let batch = state
        .3
        .lock()
        .map_err(|_| "批次准备状态不可用。")?
        .clone()
        .ok_or("启动批次未准备，请重新启动。")?;
    if batch.token != token_norm
        || batch.requested_root != root
        || !batch.ids.contains(&id_norm)
        || batch.prepared.elapsed() >= BATCH_LIFETIME
    {
        return Err("启动批次已过期或配置不匹配，请重新启动。".into());
    }
    if batch.stamp != stamp(&batch.root)? {
        return Err("游戏资源版本已改变，请重新启动批次。".into());
    }
    // 发起和创建都须属于同一个符合条件的北京周三，跨过零点后再创建按常规启动。
    let update_week = batch
        .update_week
        .filter(|week| Some(*week) == UpdateWeek::at(now));
    Ok((batch.root, batch.settings, update_week))
}

/// token 是调用方拥有的批次；仅释放匹配快照，迟到清理不能删除新批次。
/// 批次结束并排列完成后，先兜底恢复全部托管进程正常优先级，再在后台应用固定窗口尺寸偏好。
pub fn end_launch_batch(token: String, services: &MultiServices) -> Result<(), String> {
    release(&services.launch, &token)?;
    crate::multi_window_size_lock::preference::resume_after_batch(services.launch.clone());
    Ok(())
}

/// state 为本客户端批次槽位；token 只清理它拥有的快照，并在无其他活跃批次时兜底恢复托管进程优先级。
pub(super) fn release(state: &LaunchState, token: &str) -> Result<(), String> {
    let token_norm = normalize_id(token)?;
    let should_restore = {
        let mut slot = state.3.lock().map_err(|_| "批次准备状态不可用。")?;
        match slot.as_ref() {
            Some(batch) if batch.token == token_norm => {
                *slot = None;
                crate::multi_window_size_lock::preference::cancel_deferral();
                true
            }
            None => true,
            Some(_) => false,
        }
    };
    if should_restore {
        crate::multi_launch_priority::restore_all_managed_priorities(state);
    }
    Ok(())
}

#[cfg(test)]
#[path = "multi_launch_batch_tests.rs"]
mod tests;
