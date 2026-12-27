// 音频偏好与恢复记录；修改会话前落盘，强制退出后仍可恢复真实原值。
use crate::multi_account_process::AccountProcess;
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, fs, path::Path, time::Duration};

// 未配置前不自动静音；界面与后台共用配置，启动时从原生存储恢复。
#[derive(Clone, Copy, Serialize, Deserialize)]
pub struct Settings {
    pub enabled: bool,
    pub volume: u8,
}

// 会话原值包含进程创建时间与路径，避免 PID 复用后修改其他应用。
#[derive(Clone, Serialize, Deserialize)]
pub struct Original {
    pub process: AccountProcess,
    pub volume: f32,
    pub muted: bool,
}
#[derive(Serialize, Deserialize)]
struct RecoveryFile {
    version: u32,
    sessions: HashMap<String, Original>,
}

// 新客户端可等待旧监护释放锁，监护进程不能抢占新客户端的管理权。
pub fn lock(root: &Path, wait: bool) -> Result<fs::File, String> {
    crate::multi_account_environment::private_directory_labeled(root, "音频配置目录")?;
    let file = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(root.join("audio.lock"))
        .map_err(|e| e.to_string())?;
    for attempt in 0..20 {
        match file.try_lock() {
            Ok(()) => return Ok(file),
            Err(_) if wait && attempt < 19 => std::thread::sleep(Duration::from_millis(100)),
            Err(_) => return Err("另一个崽记正在管理或恢复游戏声音。".into()),
        }
    }
    unreachable!()
}

fn is_valid_recovery_entry(entry: &Original) -> bool {
    entry.volume.is_finite()
        && (0.0..=1.0).contains(&entry.volume)
        && Path::new(&entry.process.image)
            .file_name()
            .is_some_and(|name| {
                let s = name.to_string_lossy();
                s.eq_ignore_ascii_case("onmyoji.exe")
                    || s.eq_ignore_ascii_case("onmyoji_future.exe")
            })
}

// 不按当前已被静音的状态覆盖历史基线；JSON 损坏或版本未知时保留原件报错，个别历史脏项自动剔除自愈。
pub fn load(root: &Path) -> Result<HashMap<String, Original>, String> {
    let bytes = match fs::read(root.join("recovery.json")) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(HashMap::new()),
        Err(e) => return Err(e.to_string()),
    };
    let mut file: RecoveryFile =
        serde_json::from_slice(&bytes).map_err(|e| format!("声音恢复记录损坏，已保留：{e}"))?;
    if file.version != 1 {
        return Err("声音恢复记录版本或内容无效。".into());
    }
    let before_len = file.sessions.len();
    file.sessions
        .retain(|_, entry| is_valid_recovery_entry(entry));
    if file.sessions.len() > 500 {
        let keep_keys: Vec<String> = file.sessions.keys().take(500).cloned().collect();
        file.sessions.retain(|k, _| keep_keys.contains(k));
    }
    if file.sessions.len() != before_len {
        crate::logging::warn(
            "audio",
            &format!(
                "已清理声音恢复记录中的 {} 条异常或超限历史项",
                before_len - file.sessions.len()
            ),
        );
        let _ = save(root, &file.sessions);
    }
    Ok(file.sessions)
}

// 修改会话前原子提交，调用者持有音频独占锁。
pub fn save(root: &Path, sessions: &HashMap<String, Original>) -> Result<(), String> {
    atomic_write(
        root,
        "recovery.json",
        &serde_json::to_vec(&RecoveryFile {
            version: 1,
            sessions: sessions.clone(),
        })
        .map_err(|e| e.to_string())?,
    )
}

fn atomic_write(root: &Path, name: &str, bytes: &[u8]) -> Result<(), String> {
    crate::multi_account_environment::private_directory_labeled(root, "音频配置目录")?;
    crate::storage::json_store::write_atomic_synced(&root.join(name), bytes, name)
}

// 后台启动前恢复偏好，避免界面尚未挂载就使用默认开启状态。
pub fn settings(root: &Path) -> Result<Option<Settings>, String> {
    match fs::read(root.join("settings.json")) {
        Ok(bytes) => {
            let settings: Settings = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
            if settings.volume > 100 {
                return Err("已保存的音量超出范围。".into());
            }
            Ok(Some(settings))
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}
pub fn save_settings(root: &Path, settings: Settings) -> Result<(), String> {
    atomic_write(
        root,
        "settings.json",
        &serde_json::to_vec(&settings).map_err(|e| e.to_string())?,
    )
}

#[cfg(test)]
#[path = "multi_audio_store_tests.rs"]
mod tests;
