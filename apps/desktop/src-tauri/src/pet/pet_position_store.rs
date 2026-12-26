// 桌崽位置配置的清洗与叶子锁保护原子持久化（持文件锁期间严禁调用任何 Tauri Window/Monitor API）。
use crate::pet_position_math::{PetPositionConfig, PetSavedPosition, is_valid_saved_position};
use std::{
    fs,
    path::Path,
    sync::{
        Mutex, OnceLock,
        atomic::{AtomicU64, Ordering},
    },
};

static POSITION_IO_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
static TMP_SEQ: AtomicU64 = AtomicU64::new(1);

fn lock_position_io() -> std::sync::MutexGuard<'static, ()> {
    POSITION_IO_LOCK
        .get_or_init(|| Mutex::new(()))
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

/// 清洗反序列化后的配置，丢弃非法历史坐标并确保其余字段完整可用。
fn sanitize_position_config(mut config: PetPositionConfig) -> PetPositionConfig {
    if let Some(pos) = config.last_position
        && !is_valid_saved_position(pos)
    {
        config.last_position = None;
    }
    config
}

fn read_position_unlocked(path: &Path) -> PetPositionConfig {
    let Ok(bytes) = fs::read(path) else {
        return PetPositionConfig::default();
    };
    serde_json::from_slice::<PetPositionConfig>(&bytes)
        .map(sanitize_position_config)
        .unwrap_or_default()
}

fn save_position_unlocked(path: &Path, config: &PetPositionConfig) -> Result<(), String> {
    let clean = sanitize_position_config(config.clone());
    let parent = path.parent().ok_or("桌宠位置配置目录无效")?;
    fs::create_dir_all(parent).map_err(|error| format!("无法创建桌宠位置配置目录：{error}"))?;
    let bytes = serde_json::to_vec_pretty(&clean).map_err(|error| error.to_string())?;
    let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let temporary = path.with_extension(format!("json.{}.{seq}.tmp", std::process::id()));
    fs::write(&temporary, bytes).map_err(|error| format!("无法写入桌宠位置配置：{error}"))?;
    if let Err(error) = fs::rename(&temporary, path) {
        let _ = fs::remove_file(&temporary);
        return Err(format!("无法更新桌宠位置配置：{error}"));
    }
    Ok(())
}

/// 从指定路径读取位置配置；文件缺失或损坏时安全回退默认配置，不阻断桌崽启动。
pub(crate) fn read_position_config_at(path: &Path) -> PetPositionConfig {
    let _guard = lock_position_io();
    read_position_unlocked(path)
}

/// 原子持久化桌崽位置配置到指定路径。
pub(crate) fn save_position_config_at(
    path: &Path,
    config: &PetPositionConfig,
) -> Result<(), String> {
    let _guard = lock_position_io();
    save_position_unlocked(path, config)
}

/// 在叶子文件锁内原子读改写 `last_position`（坐标未变时返回 `Ok(None)`，绝不等待 `PetControl` 异步锁）。
pub(crate) fn update_last_position_atomic(
    path: &Path,
    saved: PetSavedPosition,
) -> Result<Option<PetPositionConfig>, String> {
    if !is_valid_saved_position(saved) {
        return Ok(None);
    }
    let _guard = lock_position_io();
    let mut config = read_position_unlocked(path);
    if config.last_position == Some(saved) {
        return Ok(None);
    }
    config.last_position = Some(saved);
    save_position_unlocked(path, &config)?;
    Ok(Some(config))
}
