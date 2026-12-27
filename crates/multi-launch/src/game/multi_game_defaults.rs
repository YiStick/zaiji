// 将公共游戏默认设置补入独立实例；窗口在游戏内保存的已有值始终优先。
use crate::multi_game_settings::GameSettings;
use serde_json::{Map, Value};
use std::path::Path;

// 记录用户在设置界面中显式修改的公共游戏设置项，用于只同步变更字段。
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) struct ChangedGameSettings {
    // 登录动画开关是否被显式修改。
    pub login_animation: bool,
    // 高清字体开关是否被显式修改。
    pub hd_font: bool,
    // 御魂属性详情开关是否被显式修改。
    pub soul_attribute_details: bool,
}

impl ChangedGameSettings {
    /// previous 是修改前公共设置，next 是修改后公共设置；返回发生变化的字段掩码。
    pub(crate) fn diff(previous: &GameSettings, next: &GameSettings) -> Self {
        Self {
            login_animation: previous.login_animation != next.login_animation,
            hd_font: previous.hd_font != next.hd_font,
            soul_attribute_details: previous.soul_attribute_details != next.soul_attribute_details,
        }
    }

    /// 返回是否存在至少一项被显式修改的设置。
    pub(crate) fn any(self) -> bool {
        self.login_animation || self.hd_font || self.soul_attribute_details
    }
}

// settings 是对象配置，key 与 desired 是缺失字段的默认值；已有字段保持原样。
fn fill(settings: &mut Map<String, Value>, key: &str, desired: Value) -> bool {
    if settings.contains_key(key) {
        return false;
    }
    settings.insert(key.to_owned(), desired);
    true
}

// settings 是对象配置，key 与 desired 是显式更新的目标值；值未变化时不触发重写。
fn overwrite(settings: &mut Map<String, Value>, key: &str, desired: Value) -> bool {
    if settings.get(key) == Some(&desired) {
        return false;
    }
    settings.insert(key.to_owned(), desired);
    true
}

// config 为独立实例配置，defaults 为公共初值；只补缺失项，不覆盖窗口自己的偏好。
fn configure(config: &mut Value, defaults: &GameSettings) -> Result<bool, String> {
    // settings 是顶层配置；changed 跟踪实际差异，避免每次启动重复生成备份。
    let settings = config
        .as_object_mut()
        .ok_or("游戏配置不是对象，原文件已保留。")?;
    let mut changed = false;
    // font 优先沿用窗口已保存的任一字体记录，使另一处缺失记录与本窗口一致。
    let font = settings
        .get("font_hd_new")
        .and_then(Value::as_bool)
        .or_else(|| {
            settings
                .get("graphics_quality_state")?
                .get("values")?
                .get("hd_font")?
                .as_u64()
                .filter(|value| *value <= 1)
                .map(|value| value == 1)
        })
        .unwrap_or(defaults.hd_font);
    if let Some(quality) = settings.get_mut("graphics_quality_state") {
        // quality 与 values 必须沿用游戏已有的对象，不创建不完整的画质预设。
        let quality = quality
            .as_object_mut()
            .ok_or("游戏画质配置格式发生变化，原文件已保留。")?;
        if let Some(values) = quality.get_mut("values") {
            let values = values
                .as_object_mut()
                .ok_or("游戏画质选项格式发生变化，原文件已保留。")?;
            changed |= fill(values, "hd_font", Value::from(u8::from(font)));
        }
    }
    // launchVideoState 的 true 在当前游戏中表示关闭登录动画，不能按字段名猜测取反。
    changed |= fill(
        settings,
        "launchVideoState",
        Value::Bool(!defaults.login_animation),
    );
    changed |= fill(settings, "font_hd_new", Value::Bool(font));
    changed |= fill(
        settings,
        "ShowAttrDetail",
        Value::Bool(defaults.soul_attribute_details),
    );
    Ok(changed)
}

// instance 是未运行的独立目录，defaults 是公共初值；游戏内的已有设置及原编码优先保留。
pub(crate) fn apply(instance: &Path, defaults: &GameSettings) -> Result<(), String> {
    // documents 必须保持独立；local 是本窗口配置，不读取或复制官方账号配置。
    let documents = instance.join("Documents");
    crate::multi_account_environment::private_directory_labeled(instance, "游戏实例配置目录")?;
    crate::multi_account_environment::private_directory_labeled(&documents, "游戏实例配置目录")?;
    let (mut local, hexadecimal) =
        crate::multi_config_files::read(&documents.join("clientconfig"))?
            .unwrap_or((serde_json::json!({}), true));
    if configure(&mut local, defaults)? {
        crate::multi_config_files::write(instance, &local, hexadecimal)?;
    }
    Ok(())
}

// config 是独立实例配置，defaults 是最新公共值，changed 指定被显式修改的开关；仅覆写变更项。
fn override_changed(
    config: &mut Value,
    defaults: &GameSettings,
    changed: ChangedGameSettings,
) -> Result<bool, String> {
    // settings 是顶层配置对象；modified 跟踪是否发生实际字节变化。
    let settings = config
        .as_object_mut()
        .ok_or("游戏配置不是对象，原文件已保留。")?;
    let mut modified = false;
    if changed.login_animation {
        // launchVideoState 取反逻辑已由实机双向核实：true 表示跳过登录动画。
        modified |= overwrite(
            settings,
            "launchVideoState",
            Value::Bool(!defaults.login_animation),
        );
    }
    if changed.hd_font {
        if let Some(quality) = settings.get_mut("graphics_quality_state") {
            // 仅在游戏已生成画质对象时联动同步 hd_font，绝不凭空伪造画质预设。
            let quality = quality
                .as_object_mut()
                .ok_or("游戏画质配置格式发生变化，原文件已保留。")?;
            if let Some(values) = quality.get_mut("values") {
                let values = values
                    .as_object_mut()
                    .ok_or("游戏画质选项格式发生变化，原文件已保留。")?;
                modified |= overwrite(values, "hd_font", Value::from(u8::from(defaults.hd_font)));
            }
        }
        modified |= overwrite(settings, "font_hd_new", Value::Bool(defaults.hd_font));
    }
    if changed.soul_attribute_details {
        modified |= overwrite(
            settings,
            "ShowAttrDetail",
            Value::Bool(defaults.soul_attribute_details),
        );
    }
    Ok(modified)
}

/// instance 为未运行的已有实例目录，defaults 为新公共偏好，changed 为变更掩码。
/// 仅对已存在 Documents/clientconfig 的目录同步变更项；返回本次是否实际写入文件。
pub(crate) fn apply_changed(
    instance: &Path,
    defaults: &GameSettings,
    changed: ChangedGameSettings,
) -> Result<bool, String> {
    if !changed.any() {
        return Ok(false);
    }
    // documents 与 config_path 对应当前独立实例的可写配置文件。
    let documents = instance.join("Documents");
    let config_path = documents.join("clientconfig");
    if !config_path.exists() {
        return Ok(false);
    }
    crate::multi_account_environment::private_directory_labeled(instance, "游戏实例配置目录")?;
    crate::multi_account_environment::private_directory_labeled(&documents, "游戏实例配置目录")?;
    let Some((mut local, hexadecimal)) = crate::multi_config_files::read(&config_path)? else {
        return Ok(false);
    };
    if !override_changed(&mut local, defaults, changed)? {
        return Ok(false);
    }
    crate::multi_config_files::write(instance, &local, hexadecimal)?;
    Ok(true)
}

#[cfg(test)]
#[path = "multi_game_defaults_tests.rs"]
mod tests;
