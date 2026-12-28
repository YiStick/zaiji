// 管理桌崽三维渲染精度（4 档：eco / balanced / high / ultra，兼容旧 low/medium 迁移）的持久化与跨窗口同步。
use crate::desktop_pet::PetControl;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager};

// 默认渲染精度档位（均衡高清模式）。
pub(crate) const DEFAULT_RENDER_PRECISION: &str = "balanced";
// 跨窗口同步渲染精度变更的 Tauri 事件名。
pub(crate) const RENDER_PRECISION_EVENT: &str = "desktop-pet-render-precision-changed";
// 持久化在应用配置目录下的文件名。
const PRECISION_FILE_NAME: &str = "desktop-pet-render-precision.json";

/// 校验渲染精度档位是否为允许的四档之一（`eco` / `balanced` / `high` / `ultra`）。
pub(crate) fn validate_render_precision(precision: &str) -> Result<(), String> {
    match precision {
        "eco" | "balanced" | "high" | "ultra" => Ok(()),
        _ => Err("桌崽渲染精度仅支持 eco、balanced、high 或 ultra。".into()),
    }
}

/// 规范化存储中的渲染精度，将历史三档（`low` / `medium` / `high`）无损迁移至统一四档。
pub(crate) fn normalize_stored_render_precision(precision: &str) -> Result<&'static str, String> {
    match precision {
        "eco" | "low" => Ok("eco"),
        "balanced" | "medium" => Ok("balanced"),
        "high" => Ok("high"),
        "ultra" => Ok("ultra"),
        _ => Err("桌崽渲染精度仅支持 eco、balanced、high 或 ultra。".into()),
    }
}

/// 定位渲染精度配置文件 `app_config_dir()/desktop-pet-render-precision.json`。
fn precision_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|folder| folder.join(PRECISION_FILE_NAME))
        .map_err(|error| format!("无法定位桌崽渲染精度设置：{error}"))
}

/// 从指定路径读取渲染精度；配置文件缺失时返回默认档位 `balanced`，旧存档无损迁移。
pub(crate) fn read_precision_at(path: &Path) -> Result<String, String> {
    if !path.exists() {
        return Ok(DEFAULT_RENDER_PRECISION.to_owned());
    }
    let bytes = std::fs::read(path).map_err(|error| format!("无法读取桌崽渲染精度：{error}"))?;
    let parsed: String = serde_json::from_slice(&bytes)
        .map_err(|error| format!("桌崽渲染精度配置无法解析：{error}"))?;
    Ok(normalize_stored_render_precision(&parsed)?.to_owned())
}

/// 原子写入渲染精度配置，避免异常中断留下半截文件。
pub(crate) fn save_precision_at(path: &Path, precision: &str) -> Result<(), String> {
    validate_render_precision(precision)?;
    let temporary = path.with_extension("tmp");
    crate::win_security::ensure_safe_local_dir(path.parent().ok_or("桌崽渲染精度目录无效")?)?;
    let bytes = serde_json::to_vec(precision).map_err(|error| error.to_string())?;
    std::fs::write(&temporary, bytes).map_err(|error| format!("无法保存桌崽渲染精度：{error}"))?;
    std::fs::rename(temporary, path).map_err(|error| format!("无法更新桌崽渲染精度：{error}"))
}

/// Tauri 命令：读取当前桌崽渲染精度档位，默认返回 `balanced`。
#[tauri::command]
pub(crate) async fn get_desktop_pet_render_precision(
    app: AppHandle,
    control: tauri::State<'_, PetControl>,
) -> Result<String, String> {
    let _guard = control.0.lock().await;
    read_precision_at(&precision_path(&app)?)
}

/// Tauri 命令：校验、原子保存并向主窗口与独立桌宠窗口广播渲染精度变更（仅允许主工作台窗口发起）。
#[tauri::command]
pub(crate) async fn set_desktop_pet_render_precision(
    window: tauri::WebviewWindow,
    app: AppHandle,
    control: tauri::State<'_, PetControl>,
    precision: String,
) -> Result<String, String> {
    crate::window_acl::require_main_window(&window)?;
    let _guard = control.0.lock().await;
    let normalized = normalize_stored_render_precision(&precision)?;
    save_precision_at(&precision_path(&app)?, normalized)?;
    let _ = app.emit(RENDER_PRECISION_EVENT, normalized);
    Ok(normalized.to_owned())
}

#[cfg(test)]
mod tests {
    use super::{
        DEFAULT_RENDER_PRECISION, normalize_stored_render_precision, read_precision_at,
        save_precision_at, validate_render_precision,
    };
    use std::{
        fs,
        path::PathBuf,
        sync::atomic::{AtomicU64, Ordering},
    };

    static SEQ: AtomicU64 = AtomicU64::new(0);

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "zaiji-pet-precision-{tag}-{}-{}",
            std::process::id(),
            SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn defaults_to_balanced_when_file_is_missing() {
        let dir = temp_dir("default");
        let path = dir.join("desktop-pet-render-precision.json");
        assert_eq!(read_precision_at(&path).unwrap(), DEFAULT_RENDER_PRECISION);
        assert_eq!(DEFAULT_RENDER_PRECISION, "balanced");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn saves_and_reloads_all_four_tiers() {
        let dir = temp_dir("roundtrip");
        let path = dir.join("desktop-pet-render-precision.json");
        for tier in ["eco", "balanced", "high", "ultra"] {
            save_precision_at(&path, tier).unwrap();
            assert_eq!(read_precision_at(&path).unwrap(), tier);
        }
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn migrates_legacy_three_tier_files_losslessly() {
        let dir = temp_dir("migrate");
        let path = dir.join("desktop-pet-render-precision.json");
        for (legacy, expected) in [("low", "eco"), ("medium", "balanced"), ("high", "high")] {
            assert_eq!(normalize_stored_render_precision(legacy).unwrap(), expected);
            fs::write(&path, serde_json::to_vec(legacy).unwrap()).unwrap();
            assert_eq!(read_precision_at(&path).unwrap(), expected);
        }
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_invalid_precision_values_on_save_and_read() {
        let dir = temp_dir("invalid");
        let path = dir.join("desktop-pet-render-precision.json");
        for bad in [
            "",
            "extreme",
            "ECO",
            "High",
            " balanced ",
            "1",
            "low",
            "medium",
        ] {
            assert!(validate_render_precision(bad).is_err());
            assert!(save_precision_at(&path, bad).is_err());
        }
        assert!(!path.exists());
        fs::write(&path, br#""extreme""#).unwrap();
        assert!(read_precision_at(&path).is_err());
        fs::write(&path, b"{not-json").unwrap();
        assert!(read_precision_at(&path).is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}
