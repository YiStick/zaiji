// 保存全窗口共用的三项游戏默认设置；文件不包含账号信息，独立窗口已有值优先。
use crate::runtime::StoragePaths;
use serde::{Deserialize, Serialize};
use std::{fs, path::Path};

// 公共偏好使用界面语义，登录动画的游戏字段反向转换留给实例配置合并模块。
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameSettings {
    // 是否开启登录动画；默认关闭。
    pub login_animation: bool,
    // 是否开启高清字体及御魂属性详情；默认均开启。
    pub hd_font: bool,
    pub soul_attribute_details: bool,
}

impl Default for GameSettings {
    // 返回用户指定的初始公共偏好，首次生成公共文件时使用。
    fn default() -> Self {
        Self {
            login_animation: false,
            hd_font: true,
            soul_attribute_details: true,
        }
    }
}

// 公共文件独立版本化；未知版本及损坏内容均保留原件，不静默恢复默认。
#[derive(Deserialize, Serialize)]
struct SettingsFile {
    // 文件结构版本及三项偏好，其他未知字段读取时保留在原文件内。
    version: u32,
    #[serde(flatten)]
    settings: GameSettings,
}

// paths 提供客户端应用数据目录，读取公共偏好并返回经类型校验的设置。
pub fn load(paths: &StoragePaths) -> Result<GameSettings, String> {
    load_at(paths.game_settings_dir())
}

// directory 是受控应用目录；仅首次创建 game-settings.json，已有文件读取时不重写。
pub(crate) fn load_at(directory: &Path) -> Result<GameSettings, String> {
    crate::multi_account_environment::private_directory_labeled(directory, "游戏默认设置目录")?;
    // path 与 file 分别是公共文件路径和已经校验结构的内容。
    let path = directory.join("game-settings.json");
    let file: SettingsFile = if crate::multi_config_files::ordinary(&path)? {
        let bytes = fs::read(&path).map_err(|error| error.to_string())?;
        if bytes.len() > 16 * 1024 {
            return Err("公共游戏设置过大，原文件已保留。".into());
        }
        serde_json::from_slice(&bytes).map_err(|_| "公共游戏设置无法解析，原文件已保留。")?
    } else {
        let defaults = SettingsFile {
            version: 1,
            settings: GameSettings::default(),
        };
        let bytes = serde_json::to_vec_pretty(&defaults).map_err(|error| error.to_string())?;
        crate::multi_config_files::replace(directory, "game-settings.json", &bytes)?;
        defaults
    };
    if file.version != 1 {
        return Err("公共游戏设置版本不受支持，原文件已保留。".into());
    }
    Ok(file.settings)
}

// paths 提供客户端应用数据目录，settings 是待保存的公共偏好；原子写入 game-settings.json。
pub fn save(paths: &StoragePaths, settings: &GameSettings) -> Result<(), String> {
    save_at(paths.game_settings_dir(), settings)
}

// directory 是受控应用目录，settings 是待保存的公共偏好；以版本 1 结构原子替换保存。
pub(crate) fn save_at(directory: &Path, settings: &GameSettings) -> Result<(), String> {
    crate::multi_account_environment::private_directory_labeled(directory, "游戏默认设置目录")?;
    // payload 封装当前结构版本与公共偏好，bytes 为格式化后的 JSON 字节流。
    let payload = SettingsFile {
        version: 1,
        settings: settings.clone(),
    };
    let bytes = serde_json::to_vec_pretty(&payload).map_err(|error| error.to_string())?;
    crate::multi_config_files::replace(directory, "game-settings.json", &bytes)
}
