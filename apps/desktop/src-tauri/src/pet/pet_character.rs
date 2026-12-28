// 保存桌崽当前选中的模型标识；优先使用默认角色不知火 · 蝶步韶华，并兼容旧版配置与空选中态。
use crate::{
    desktop_pet::{PET_LABEL, PetControl},
    pet_model_store::models_root,
    pet_startup_guard::has_usable_model_in,
};
use std::path::Path;
use tauri::{AppHandle, Emitter, Manager};

// 默认桌崽模型标识：不知火 · 蝶步韶华（典藏）。
pub const DEFAULT_PET_CHARACTER_ID: &str = "shiranui";

/// 校验非空模型标识（仅允许小写字母、数字、短横线与下划线，长度 1..=64，防路径穿越）。
pub(crate) fn validate_model_id(id: &str) -> Result<(), String> {
    let bytes = id.as_bytes();
    if bytes.is_empty() || bytes.len() > 64 {
        return Err("桌崽模型标识长度无效。".into());
    }
    if !bytes[0].is_ascii_lowercase() && !bytes[0].is_ascii_digit() {
        return Err("桌崽模型标识必须以小写字母或数字开头。".into());
    }
    if !bytes
        .iter()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || *b == b'-' || *b == b'_')
    {
        return Err("桌崽模型标识包含非法字符。".into());
    }
    Ok(())
}

/// 校验可持久化的当前选中角色：允许空字符串表示尚未选中任何桌崽。
fn validate_character_selection(character: &str) -> Result<(), String> {
    if character.is_empty() {
        return Ok(());
    }
    validate_model_id(character)
}

/// 根据模型标识生成桌宠窗口标题；保留既有三角色的中文标题，其余使用统一后缀。
pub(crate) fn window_title(character: &str) -> String {
    match character {
        "ootengu" => "崽记 · 高天铁羽".into(),
        "shiranui" => "崽记 · 蝶步韶华".into(),
        "sp-huojinshen" => "崽记 · 笼梦祸津神 · 初始".into(),
        "" => "崽记 · 桌崽".into(),
        other => format!("崽记 · {other}"),
    }
}

// 定位只含模型标识的本机设置；app 为当前应用。
pub(crate) fn preference_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|folder| folder.join("desktop-pet-character.json"))
        .map_err(|error| format!("无法定位桌宠形象设置：{error}"))
}

// 读取指定路径的形象选择；缺失或为空且默认模型已安装时返回 `shiranui`，其余保留显式配置。
pub(crate) fn read_character_at(
    pref_path: &Path,
    models_root: Option<&Path>,
) -> Result<String, String> {
    let saved = if !pref_path.exists() {
        String::new()
    } else {
        let bytes =
            std::fs::read(pref_path).map_err(|error| format!("无法读取桌宠形象：{error}"))?;
        let parsed: String = serde_json::from_slice(&bytes)
            .map_err(|error| format!("桌宠形象配置无法解析：{error}"))?;
        validate_character_selection(&parsed)?;
        parsed
    };
    if !saved.is_empty() {
        return Ok(saved);
    }
    if let Some(root) = models_root
        && has_usable_model_in(root, DEFAULT_PET_CHARACTER_ID)
    {
        return Ok(DEFAULT_PET_CHARACTER_ID.to_owned());
    }
    Ok(String::new())
}

// 读取选择：缺失或为空时优先回退至已安装的默认模型；旧版三角色 JSON 字符串无缝兼容。
pub(crate) fn read_character(app: &AppHandle) -> Result<String, String> {
    let path = preference_path(app)?;
    let root = models_root(app).ok();
    read_character_at(&path, root.as_deref())
}

// 原子保存选择；不包含账号资料，也不修改桌宠开关。
fn save_character(app: &AppHandle, character: &str) -> Result<(), String> {
    validate_character_selection(character)?;
    let path = preference_path(app)?;
    let temporary = path.with_extension("tmp");
    crate::win_security::ensure_safe_local_dir(path.parent().ok_or("桌宠形象目录无效")?)?;
    let bytes = serde_json::to_vec(character).map_err(|error| error.to_string())?;
    std::fs::write(&temporary, bytes).map_err(|error| format!("无法保存桌宠形象：{error}"))?;
    std::fs::rename(temporary, path).map_err(|error| format!("无法更新桌宠形象：{error}"))
}

/// 内部切角并广播（供模型删除回退调用，调用方已持有 PetControl 互斥锁）。
pub(crate) fn apply_character_locked(app: &AppHandle, character: &str) -> Result<(), String> {
    validate_character_selection(character)?;
    let existing = app.get_webview_window(PET_LABEL);
    if let Some(window) = &existing {
        window
            .set_title(&window_title(character))
            .map_err(|error| error.to_string())?;
    }
    if let Err(error) = save_character(app, character) {
        if let Some(window) = existing {
            let previous = read_character(app).unwrap_or_default();
            let _ = window.set_title(&window_title(&previous));
        }
        return Err(error);
    }
    let _ = app.emit("desktop-pet-character", character);
    Ok(())
}

// 读取设置不创建窗口，允许关闭桌宠时管理形象。
#[tauri::command]
pub(crate) async fn get_desktop_pet_character(
    app: AppHandle,
    control: tauri::State<'_, PetControl>,
) -> Result<String, String> {
    let _guard = control.0.lock().await;
    read_character(&app)
}

// 保存选择并通知两个窗口（仅允许主工作台或桌崽右键菜单发起）；模型由桌宠页面卸载旧场景后重新载入。
#[tauri::command]
pub(crate) async fn set_desktop_pet_character(
    caller: tauri::WebviewWindow,
    app: AppHandle,
    control: tauri::State<'_, PetControl>,
    character: String,
) -> Result<String, String> {
    crate::window_acl::require_main_or_pet_window(&caller)?;
    let _guard = control.0.lock().await;
    apply_character_locked(&app, &character)?;
    Ok(character)
}

#[cfg(test)]
#[path = "pet_character_tests.rs"]
mod tests;
