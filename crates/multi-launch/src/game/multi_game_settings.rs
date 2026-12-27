// 保存全窗口共用的三项游戏默认设置；文件不包含账号信息，独立窗口已有值优先。
use crate::{
    runtime::StoragePaths,
    storage::reparse_guard::{default_trust_anchor, is_forbidden_reparse},
};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::ErrorKind,
    path::{Component, Path, PathBuf},
};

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

/// 纯只读校验目标目录及已存在祖先均未跨越受禁联接/符号链接，缺失子段时零建目录直接返回 `Ok(false)`。
fn verify_existing_dir_plain_readonly(target: &Path) -> Result<bool, String> {
    if target.as_os_str().is_empty() {
        return Err("游戏默认设置目录路径无效：路径不能为空。".into());
    }
    let anchor = default_trust_anchor(target);
    let mut cur = PathBuf::new();
    for comp in target.components() {
        match comp {
            Component::Prefix(p) => cur.push(p.as_os_str()),
            Component::RootDir => cur.push(comp.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                return Err("游戏默认设置目录路径无效：包含非法父级跳转（..）".into());
            }
            Component::Normal(seg) => {
                cur.push(seg);
                let above_or_at_anchor = anchor.as_deref().is_some_and(|anc| anc.starts_with(&cur));
                match fs::symlink_metadata(&cur) {
                    Ok(_) if above_or_at_anchor && cur.is_dir() => {}
                    Ok(meta) => {
                        if !meta.is_dir() || is_forbidden_reparse(&cur, &meta) {
                            return Err("游戏默认设置目录不是独立目录，已停止操作。".into());
                        }
                    }
                    Err(err) if err.kind() == ErrorKind::NotFound => return Ok(false),
                    Err(err) => {
                        return Err(format!(
                            "无法检查游戏默认设置目录（{}）：{err}",
                            cur.display()
                        ));
                    }
                }
            }
        }
    }
    let meta = fs::symlink_metadata(target)
        .map_err(|err| format!("无法检查游戏默认设置目录（{}）：{err}", target.display()))?;
    if !meta.is_dir() || is_forbidden_reparse(target, &meta) {
        return Err("游戏默认设置目录不是独立目录，已停止操作。".into());
    }
    Ok(true)
}

// directory 是受控应用目录；纯只读读取公共偏好，文件或目录尚未创建时零写盘副作用返回默认值。
pub(crate) fn load_at(directory: &Path) -> Result<GameSettings, String> {
    if !verify_existing_dir_plain_readonly(directory)? {
        return Ok(GameSettings::default());
    }
    let path = directory.join("game-settings.json");
    if !crate::multi_config_files::ordinary(&path)? {
        return Ok(GameSettings::default());
    }
    let bytes = fs::read(&path).map_err(|error| error.to_string())?;
    if bytes.len() > 16 * 1024 {
        return Err("公共游戏设置过大，原文件已保留。".into());
    }
    let file: SettingsFile =
        serde_json::from_slice(&bytes).map_err(|_| "公共游戏设置无法解析，原文件已保留。")?;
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
