// 桌崽位置配置的清洗与原子文件持久化（与纯坐标几何计算分离，便于各自保持精简）。
use crate::pet_position_math::{PetPositionConfig, is_valid_saved_position};
use std::{fs, path::Path};

/// 清洗反序列化后的配置，丢弃非法历史坐标并确保其余字段完整可用。
fn sanitize_position_config(mut config: PetPositionConfig) -> PetPositionConfig {
    if let Some(pos) = config.last_position
        && !is_valid_saved_position(pos)
    {
        config.last_position = None;
    }
    config
}

/// 从指定路径读取位置配置；文件缺失或损坏时安全回退默认配置，不阻断桌崽启动。
pub(crate) fn read_position_config_at(path: &Path) -> PetPositionConfig {
    let Ok(bytes) = fs::read(path) else {
        return PetPositionConfig::default();
    };
    serde_json::from_slice::<PetPositionConfig>(&bytes)
        .map(sanitize_position_config)
        .unwrap_or_default()
}

/// 原子持久化桌崽位置配置到指定路径。
pub(crate) fn save_position_config_at(
    path: &Path,
    config: &PetPositionConfig,
) -> Result<(), String> {
    let clean = sanitize_position_config(config.clone());
    let parent = path.parent().ok_or("桌宠位置配置目录无效")?;
    fs::create_dir_all(parent).map_err(|error| format!("无法创建桌宠位置配置目录：{error}"))?;
    let bytes = serde_json::to_vec_pretty(&clean).map_err(|error| error.to_string())?;
    let temporary = path.with_extension("json.tmp");
    fs::write(&temporary, bytes).map_err(|error| format!("无法写入桌宠位置配置：{error}"))?;
    fs::rename(&temporary, path).map_err(|error| format!("无法更新桌宠位置配置：{error}"))
}
