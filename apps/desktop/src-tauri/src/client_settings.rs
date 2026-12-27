// 将关键界面设置保存到独立文件，WebView 缓存重建后仍可恢复；不保存游戏登录资料。
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, fs, path::Path, sync::Mutex};
use tauri::{AppHandle, Manager};

// 与前端一致的固定设置白名单；不允许任意路径或存储键。
const KEYS: [&str; 14] = [
    "pinganchong-multi-v1",
    "pinganchong-multi-layout-v1",
    "pinganchong-window-frames-v1",
    "pinganchong-layout-monitor",
    "zaiji-binding-feedback-v1",
    "zaiji-soul-scoring-v1",
    "zaiji-soul-rule-presets-v1",
    "zaiji-multi-presets-v1",
    "zaiji-startup-page-v1",
    "zaiji-close-behavior-v1",
    "zaiji-primary-account-v1",
    "zaiji-pet-menu-config-v1",
    "zaiji-pet-download-source-v1",
    "zaiji-app-updater-v1",
];

// 串行处理读写，防止不同窗口或重试覆盖正在提交的设置。
#[derive(Default)]
pub(crate) struct SettingsControl(pub Mutex<()>);

// 明确文件版本；每个值沿用已有界面设置格式，不引入账号密码字段。
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ClientSettings {
    // 只有版本一可读写，未来版本不得作为空配置覆盖。
    pub version: u32,
    // 固定设置名称与原始字符串值。
    pub values: BTreeMap<String, String>,
}

// 检查设置键、长度和基本 JSON 结构；各功能继续验证业务字段。
fn validate(settings: &ClientSettings) -> Result<(), String> {
    if settings.version != 1 || settings.values.len() > KEYS.len() {
        return Err("本机设置文件版本或条目数量无效。".into());
    }
    for (key, value) in &settings.values {
        if !KEYS.contains(&key.as_str()) || value.len() > 262_144 {
            return Err("本机设置名称或长度无效。".into());
        }
        // 屏幕标识、启动页标识、关闭行为与主玩号稳定身份均按纯文本保存；其余白名单项校验对应 JSON 顶层结构。
        let plain = matches!(
            key.as_str(),
            "pinganchong-layout-monitor"
                | "zaiji-startup-page-v1"
                | "zaiji-close-behavior-v1"
                | "zaiji-primary-account-v1"
        );
        if plain {
            if key == "zaiji-close-behavior-v1"
                && !matches!(value.as_str(), "ask" | "minimize" | "quit")
            {
                return Err("窗口关闭行为设置无效。".into());
            }
            if matches!(
                key.as_str(),
                "zaiji-startup-page-v1" | "zaiji-primary-account-v1"
            ) && value.chars().any(char::is_control)
            {
                return Err("本机设置包含非法控制字符。".into());
            }
        } else {
            let parsed: serde_json::Value =
                serde_json::from_str(value).map_err(|_| "本机设置包含损坏的内容。".to_string())?;
            let array = matches!(
                key.as_str(),
                "pinganchong-window-frames-v1" | "zaiji-binding-feedback-v1"
            );
            if (array && !parsed.is_array()) || (!array && !parsed.is_object()) {
                return Err("本机设置结构无效。".into());
            }
        }
    }
    Ok(())
}

/// 解析并校验原始本机设置 JSON 字节，拒绝超限、损坏或未知版本。
fn parse_bytes(bytes: &[u8]) -> Result<ClientSettings, String> {
    if bytes.len() > 1_048_576 {
        return Err("本机设置文件过大，已保留原文件。".into());
    }
    let settings = serde_json::from_slice(bytes)
        .map_err(|error| format!("本机设置无法解析，已保留原文件：{error}"))?;
    validate(&settings)?;
    Ok(settings)
}

/// 读取本机设置：主文件存在但损坏时直接失败并保留原件；仅 `NotFound` 时回查 `.previous.json` 与 L2 影子快照。
pub(crate) fn read_with_backup(
    path: &Path,
    backup_dir: Option<&Path>,
) -> Result<ClientSettings, String> {
    let bytes = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return crate::client_settings_backup::recover_missing(
                path,
                backup_dir,
                || ClientSettings {
                    version: 1,
                    values: BTreeMap::new(),
                },
                parse_bytes,
            );
        }
        Err(error) => return Err(format!("无法读取本机设置：{error}")),
    };
    parse_bytes(&bytes)
}

/// 兼容默认读取入口：仅回查同目录 `.previous.json`，不触碰跨目录快照。
pub(crate) fn read(path: &Path) -> Result<ClientSettings, String> {
    read_with_backup(path, None)
}

// 提交前校验已有文件，再保留上一份完整版本；写入失败不替换正式文件。
pub(crate) fn save(path: &Path, settings: &ClientSettings) -> Result<(), String> {
    validate(settings)?;
    if path.exists() {
        read(path)?;
    }
    let parent = path.parent().ok_or("本机设置目录无效。")?;
    fs::create_dir_all(parent).map_err(|error| format!("无法创建设置目录：{error}"))?;
    let temporary = path.with_extension("next.json");
    let previous = path.with_extension("previous.json");
    let bytes = serde_json::to_vec_pretty(settings).map_err(|error| error.to_string())?;
    if bytes.len() > 1_048_576 {
        return Err("本机设置文件过大，未覆盖已有设置。".into());
    }
    fs::write(&temporary, bytes).map_err(|error| format!("无法保存本机设置：{error}"))?;
    if path.exists() {
        fs::copy(path, previous).map_err(|error| format!("无法备份已有设置：{error}"))?;
    }
    fs::rename(temporary, path).map_err(|error| format!("无法提交本机设置：{error}"))
}

// 配置与已有账号档案位于同一应用数据目录，安装位置或 WebView 缓存变化不改变此路径。
fn path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|root| root.join("settings/multi-launch.json"))
        .map_err(|error| error.to_string())
}

// 启动保护先恢复文件，再允许前端配置组件挂载。
#[tauri::command]
pub(crate) async fn get_client_settings(
    // app 定位应用目录，control 串行处理所有设置读写。
    app: AppHandle,
    control: tauri::State<'_, SettingsControl>,
) -> Result<ClientSettings, String> {
    let _guard = control.0.lock().map_err(|_| "本机设置暂不可用。")?;
    let backup_dir = crate::multi::host::recovery_backup_dir(&app);
    read_with_backup(&path(&app)?, backup_dir.as_deref())
}

// 接收已验证的完整设置快照，实际落盘成功后同步更新 L2 影子快照（快照失败不阻断主保存）。
#[tauri::command]
pub(crate) async fn save_client_settings(
    // settings 为固定白名单快照，不接受目标文件路径；仅允许主工作台窗口修改全局设置。
    window: tauri::WebviewWindow,
    app: AppHandle,
    control: tauri::State<'_, SettingsControl>,
    settings: ClientSettings,
) -> Result<(), String> {
    crate::window_acl::require_main_window(&window)?;
    let _guard = control.0.lock().map_err(|_| "本机设置暂不可用。")?;
    let target = path(&app)?;
    save(&target, &settings)?;
    let services = crate::multi::host::services_from(&app).ok();
    let backup_dir = crate::multi::host::recovery_backup_dir(&app);
    crate::client_settings_backup::sync_after_save(
        &target,
        services.as_ref().map(|item| item.paths.as_ref()),
        backup_dir.as_deref(),
        true,
    );
    Ok(())
}

#[cfg(test)]
#[path = "client_settings_tests.rs"]
mod tests;
