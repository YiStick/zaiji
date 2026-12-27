//! 恢复并持久化「游戏纯享模式」偏好（默认关闭），负责运行窗口同步及退出时恢复标题栏。

use crate::{
    multi_config_files,
    multi_launch::LaunchState,
    multi_layout_targets,
    runtime::{MultiServices, StoragePaths},
};
use std::{
    fs,
    path::Path,
    sync::{
        Mutex,
        atomic::{AtomicBool, Ordering},
    },
};
use windows_sys::Win32::Foundation::HWND;

// 全局内存缓存：默认关闭纯享模式，启动时由 settings/window-pure-mode.json 恢复。
static ENABLED: AtomicBool = AtomicBool::new(false);
// 串行化偏好读写、运行窗口批量切换及单窗准备，防止并发切换写回旧状态。
static UPDATE: Mutex<()> = Mutex::new(());
// 持久化文件名，位于客户端应用数据目录下的 settings 子目录。
const FILE_NAME: &str = "window-pure-mode.json";

/// 返回当前是否启用游戏纯享模式。
pub(crate) fn enabled() -> bool {
    ENABLED.load(Ordering::Acquire)
}

/// 更新进程内缓存的纯享模式开关状态，供启动恢复、命令提交及测试调用。
pub(crate) fn publish(value: bool) {
    ENABLED.store(value, Ordering::Release);
}

/// 从指定设置目录读取布尔开关；文件缺失时返回默认值 false，损坏时保留原件并报错。
pub fn load_at(root: &Path) -> Result<bool, String> {
    // path 固定为本偏好文件路径，拒绝目录联接或超长异常文件。
    let path = root.join(FILE_NAME);
    if !multi_config_files::ordinary(&path)? {
        return Ok(false);
    }
    let bytes = fs::read(path).map_err(|error| format!("无法读取游戏纯享模式设置：{error}"))?;
    if bytes.len() > 64 {
        return Err("游戏纯享模式设置文件过大，已保留原文件。".into());
    }
    serde_json::from_slice(&bytes).map_err(|_| "游戏纯享模式设置格式无效，已保留原文件。".into())
}

/// 将纯享模式开关状态原子保存到指定设置目录。
pub(crate) fn save_at(root: &Path, value: bool) -> Result<(), String> {
    let bytes = if value {
        b"true".as_slice()
    } else {
        b"false".as_slice()
    };
    multi_config_files::replace(root, FILE_NAME, bytes)
}

/// 客户端启动时恢复持久化开关；读取异常仅记录日志并保持默认关闭态。
pub fn restore(paths: &StoragePaths) {
    match load_at(&paths.settings_dir()) {
        Ok(value) => publish(value),
        Err(error) => crate::logging::warn("multi", &format!("恢复游戏纯享模式设置失败：{error}")),
    }
}

/// 对调用方已核实的托管主窗按当前已发布偏好应用纯享模式；默认关闭且未剥离时零写入返回。
pub(crate) fn apply_configured(hwnd: HWND) -> Result<(), String> {
    let _guard = UPDATE.lock().map_err(|_| "游戏纯享模式设置暂不可用。")?;
    crate::multi_window_pure_mode::apply(hwnd, enabled())
}

/// 遍历所有已托管的运行中游戏主窗应用目标纯享状态；单窗失败仅记录日志，不中断其他窗口。
fn apply_running(state: &LaunchState, target: bool) {
    // ids 在短锁内复制，窗口枚举与 Win32 样式切换全部在状态锁外执行。
    let Ok(guard) = state.0.lock() else {
        return;
    };
    let ids: Vec<String> = guard.keys().cloned().collect();
    drop(guard);
    for group in ids.chunks(50) {
        let Ok(windows) = multi_layout_targets::resolve(group, state) else {
            continue;
        };
        for hwnd in windows.into_values() {
            if !crate::multi_window_responsive::is_responsive_window(hwnd) {
                crate::logging::warn(
                    "multi",
                    "跳过暂未响应的游戏窗口纯享样式切换，避免挂起客户端。",
                );
                continue;
            }
            if let Err(error) = crate::multi_window_pure_mode::apply(hwnd, target) {
                crate::logging::warn("multi", &format!("应用游戏纯享模式失败：{error}"));
            }
        }
    }
}

/// 崽记退出时为全部托管窗口恢复原生标题栏，避免退出后残留无标题栏窗口；磁盘偏好保持不变。
pub fn restore_all_on_exit(state: &LaunchState) {
    let Ok(_guard) = UPDATE.lock() else {
        return;
    };
    // 退出期间仅在内存中关闭，防止后台准备流程重新剥离标题栏；不改写 settings 文件。
    publish(false);
    apply_running(state, false);
}

/// 统一执行退出时的多开窗口收尾：先恢复纯享窗口原生标题栏，再销毁自绘浮层并恢复原游戏图钉。
pub fn shutdown_windows(state: &LaunchState) {
    restore_all_on_exit(state);
    crate::multi_window_caption::shutdown();
}

/// 读取或更新「游戏纯享模式」设置；enabled 为 None 时只读取，非空时保存并同步运行窗口。
pub fn configure_window_pure_mode(
    services: &MultiServices,
    enabled: Option<bool>,
) -> Result<bool, String> {
    let _guard = UPDATE.lock().map_err(|_| "游戏纯享模式设置暂不可用。")?;
    let root = services.paths.settings_dir();
    let previous = load_at(&root)?;
    let Some(next) = enabled else {
        publish(previous);
        return Ok(previous);
    };
    save_at(&root, next)?;
    publish(next);
    apply_running(&services.launch, next);
    Ok(next)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 验证缺失时默认关闭、保存后可正确读回，以及损坏文件会明确报错并保留原件。
    #[test]
    fn loads_default_false_persists_and_rejects_corrupted_file() {
        let dir = std::env::temp_dir().join(format!(
            "zaiji-pure-pref-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        assert!(!load_at(&dir).unwrap());
        save_at(&dir, true).unwrap();
        assert!(load_at(&dir).unwrap());
        save_at(&dir, false).unwrap();
        assert!(!load_at(&dir).unwrap());
        fs::write(dir.join(FILE_NAME), b"{broken").unwrap();
        assert!(load_at(&dir).is_err());
        assert_eq!(fs::read(dir.join(FILE_NAME)).unwrap(), b"{broken");
        let _ = fs::remove_dir_all(&dir);
    }
}
