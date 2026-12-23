// 恢复并持久化「保持游戏画面 16:9」偏好（默认开启），仅影响非最大化常规窗口。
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

// 全局内存缓存：默认开启客户区 16:9 保持，启动时由 settings/window-aspect-16-9.json 恢复。
static ENABLED: AtomicBool = AtomicBool::new(true);
// 串行化偏好读写与运行窗口回正，避免并发切换导致旧状态覆盖新状态。
static UPDATE: Mutex<()> = Mutex::new(());
// 持久化文件名，位于客户端应用数据目录下的 settings 子目录。
const FILE_NAME: &str = "window-aspect-16-9.json";

/// 返回当前是否开启非最大化窗口的 16:9 游戏画面保持。
pub(crate) fn enabled() -> bool {
    ENABLED.load(Ordering::Acquire)
}

/// 更新进程内缓存的开关状态，供启动恢复、命令提交及测试调用。
pub(crate) fn publish(value: bool) {
    ENABLED.store(value, Ordering::Release);
}

/// 从指定设置目录读取布尔开关；文件缺失时返回默认值 true，损坏时保留原件并报错。
pub fn load_at(root: &Path) -> Result<bool, String> {
    // path 为本偏好固定文件路径，禁止读取目录联接或超长损坏文件。
    let path = root.join(FILE_NAME);
    if !multi_config_files::ordinary(&path)? {
        return Ok(true);
    }
    let bytes = fs::read(path).map_err(|error| format!("无法读取 16:9 画面比例设置：{error}"))?;
    if bytes.len() > 64 {
        return Err("16:9 画面比例设置文件过大，已保留原文件。".into());
    }
    serde_json::from_slice(&bytes).map_err(|_| "16:9 画面比例设置格式无效，已保留原文件。".into())
}

/// 将开关状态原子保存到指定设置目录。
pub(crate) fn save_at(root: &Path, value: bool) -> Result<(), String> {
    let bytes = if value {
        b"true".as_slice()
    } else {
        b"false".as_slice()
    };
    multi_config_files::replace(root, FILE_NAME, bytes)
}

/// 客户端启动时恢复持久化开关；读取异常仅记录日志并保持默认开启态。
pub fn restore(paths: &StoragePaths) {
    match load_at(&paths.settings_dir()) {
        Ok(value) => publish(value),
        Err(error) => {
            crate::logging::warn("multi", &format!("恢复 16:9 画面比例设置失败：{error}"))
        }
    }
}

/// 由关切开时遍历已托管的运行中主窗，平滑回正偏离 16:9 的常规窗口（跳过最大化/最小化窗）。
fn snap_running_windows(state: &LaunchState) {
    // ids 先在短锁内复制，避免跨进程查找和尺寸调整期间持有全局状态锁。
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
            let _ = crate::multi_window_aspect_ratio::snap_window_now(hwnd);
        }
    }
}

/// 读取或更新「保持游戏画面 16:9」设置；enabled 为 None 时只读取，由关切开时回正非最大化窗口。
pub fn configure_window_aspect_16_9(
    services: &MultiServices,
    enabled: Option<bool>,
) -> Result<bool, String> {
    let _guard = UPDATE.lock().map_err(|_| "16:9 画面比例设置暂不可用。")?;
    let root = services.paths.settings_dir();
    let previous = load_at(&root)?;
    let Some(next) = enabled else {
        publish(previous);
        return Ok(previous);
    };
    save_at(&root, next)?;
    publish(next);
    if next && !previous {
        snap_running_windows(&services.launch);
    }
    Ok(next)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 验证缺失时默认开启、保存后可正确读回，以及损坏文件会明确报错并保留原件。
    #[test]
    fn loads_default_true_persists_and_rejects_corrupted_file() {
        let dir = std::env::temp_dir().join(format!(
            "zaiji-aspect-pref-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        assert!(load_at(&dir).unwrap());
        save_at(&dir, false).unwrap();
        assert!(!load_at(&dir).unwrap());
        save_at(&dir, true).unwrap();
        assert!(load_at(&dir).unwrap());
        fs::write(dir.join(FILE_NAME), b"{broken").unwrap();
        assert!(load_at(&dir).is_err());
        assert_eq!(fs::read(dir.join(FILE_NAME)).unwrap(), b"{broken");
        let _ = fs::remove_dir_all(&dir);
    }
}
