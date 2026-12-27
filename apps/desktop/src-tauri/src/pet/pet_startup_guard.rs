// 桌崽启动恢复模型核查、手动开启前置校验与一次性启动提示状态。
use crate::{
    pet_character::validate_model_id,
    pet_model_store::{InstalledPetModel, META_FILE_NAME},
    protocol_utils::is_forbidden_ancestor_reparse,
};
use std::{fs, path::Path, sync::Mutex};

// 升级或模型缺失触发启动自动关闭时向主界面展示的一次性中文提示。
pub(crate) const AUTO_DISABLE_NOTICE: &str = "桌崽已升级为按需下载，本地暂无可用的式神模型，已自动关闭桌崽。请前往「桌崽」页面下载或导入模型后再开启。";
// 用户手动开启桌崽但当前选中模型未安装时返回的中文错误提示。
pub(crate) const MANUAL_ENABLE_MISSING_MODEL_ERROR: &str =
    "本地尚未下载当前桌崽模型，请先在「桌崽」页面下载或导入模型后再开启。";
// 递归查找 `.glb` / `.gltf` 资产时的最大目录深度，防止异常深层目录耗时。
const MAX_ASSET_SCAN_DEPTH: usize = 4;

// 配置只记录开启状态，不包含用户账号或实际式神实例数据。
#[derive(serde::Serialize, serde::Deserialize, Default)]
struct PetPreference {
    // 是否随助手启动显示桌宠。
    enabled: bool,
}

/// 托管的一次性启动提示状态；主窗挂载后经 `take_pet_startup_notice` 取走并清空。
#[derive(Default)]
pub(crate) struct PetStartupNotice(Mutex<Option<String>>);

impl PetStartupNotice {
    /// 写入待展示的一次性中文提示（重复写入时保留最新文案）。
    pub(crate) fn set(&self, message: impl Into<String>) {
        if let Ok(mut slot) = self.0.lock() {
            *slot = Some(message.into());
        }
    }

    /// 原子取走并清空一次性提示；无待展示提示时返回 None。
    pub(crate) fn take(&self) -> Option<String> {
        self.0.lock().ok().and_then(|mut slot| slot.take())
    }
}

/// 读取指定路径下的桌宠开关配置；新用户尚无配置文件时默认返回 false（关闭）。
pub(crate) fn read_preference_at(path: &Path) -> Result<bool, String> {
    if !path.exists() {
        return Ok(false);
    }
    let bytes = fs::read(path).map_err(|error| format!("无法读取桌宠设置：{error}"))?;
    let preference: PetPreference =
        serde_json::from_slice(&bytes).map_err(|error| format!("桌宠设置无法解析：{error}"))?;
    Ok(preference.enabled)
}

/// 原子保存指定路径下的桌宠开关配置。
pub(crate) fn save_preference_at(path: &Path, enabled: bool) -> Result<(), String> {
    let temporary = path.with_extension("tmp");
    fs::create_dir_all(path.parent().ok_or("桌宠配置目录无效")?)
        .map_err(|error| format!("无法创建桌宠设置目录：{error}"))?;
    let bytes =
        serde_json::to_vec(&PetPreference { enabled }).map_err(|error| error.to_string())?;
    fs::write(&temporary, bytes).map_err(|error| format!("无法保存桌宠设置：{error}"))?;
    fs::rename(temporary, path).map_err(|error| format!("无法更新桌宠设置：{error}"))
}

/// 递归检查目录中是否至少存在一个非空的 `.glb` 或 `.gltf` 模型文件（跳过符号链接）。
fn contains_model_asset(dir: &Path, depth: usize) -> bool {
    if depth > MAX_ASSET_SCAN_DEPTH {
        return false;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return false;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if is_forbidden_ancestor_reparse(&path, &meta) {
            continue;
        }
        if meta.is_dir() {
            if contains_model_asset(&path, depth + 1) {
                return true;
            }
            continue;
        }
        if meta.is_file() && meta.len() > 0 {
            let ext = path
                .extension()
                .and_then(|value| value.to_str())
                .map(str::to_ascii_lowercase);
            if matches!(ext.as_deref(), Some("glb" | "gltf")) {
                return true;
            }
        }
    }
    false
}

/// 检查指定模型目录是否已完整安装（合法 ID、可解析 `meta.json` 且含非空 `.glb`/`.gltf`）。
pub(crate) fn has_usable_model_in(models_root: &Path, model_id: &str) -> bool {
    if model_id.is_empty() || validate_model_id(model_id).is_err() {
        return false;
    }
    let dir = models_root.join(model_id);
    let Ok(dir_meta) = fs::symlink_metadata(&dir) else {
        return false;
    };
    if is_forbidden_ancestor_reparse(&dir, &dir_meta) || !dir_meta.is_dir() {
        return false;
    }
    let Ok(meta_bytes) = fs::read(dir.join(META_FILE_NAME)) else {
        return false;
    };
    if serde_json::from_slice::<InstalledPetModel>(&meta_bytes).is_err() {
        return false;
    }
    contains_model_asset(&dir, 0)
}

/// 启动恢复核查：若上次保存为开启但当前模型缺失，自动落盘关闭并记录一次性提示。
pub(crate) fn reconcile_preference_on_startup(
    pref_path: &Path,
    models_root: &Path,
    active_character: &str,
    notice: &PetStartupNotice,
) -> Result<bool, String> {
    let enabled = read_preference_at(pref_path)?;
    if !enabled {
        return Ok(false);
    }
    if has_usable_model_in(models_root, active_character) {
        return Ok(true);
    }
    save_preference_at(pref_path, false)?;
    notice.set(AUTO_DISABLE_NOTICE);
    Ok(false)
}

/// 手动开启桌崽前校验当前角色是否已有可用本地模型；缺失时拒绝弹窗并返回友好错误。
pub(crate) fn check_manual_enable_allowed(
    models_root: &Path,
    active_character: &str,
) -> Result<(), String> {
    if has_usable_model_in(models_root, active_character) {
        return Ok(());
    }
    Err(MANUAL_ENABLE_MISSING_MODEL_ERROR.into())
}

/// Tauri 命令：主窗口挂载后取走并清空一次性启动自动关闭提示。
#[tauri::command]
pub(crate) fn take_pet_startup_notice(
    notice: tauri::State<'_, PetStartupNotice>,
) -> Option<String> {
    notice.take()
}

#[cfg(test)]
#[path = "pet_startup_guard_tests.rs"]
mod tests;
