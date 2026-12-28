//! 官网首屏绘卷周期同步、本地多版本绘卷库管理与 `zaiji-banner://` 协议入口。

pub(crate) mod manifest;
pub(crate) mod protocol;
pub(crate) mod sync;

#[cfg(test)]
mod official_banner_tests;

use manifest::{
    BannerManifest, load_banner_manifest, remove_cached_banner_in_dir, set_active_banner_in_dir,
};
use std::path::PathBuf;
use sync::sync_banner_with_fallback;
use tauri::{AppHandle, Manager, WebviewWindow};

/// 解析 `%LOCALAPPDATA%/com.zaiji.desktop/banners/`（Tauri `app_local_data_dir/banners`）本地绘卷缓存目录。
pub(crate) fn resolve_banners_dir<R: tauri::Runtime>(
    app: &AppHandle<R>,
) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map(|root| root.join("banners"))
        .map_err(|err| format!("无法解析绘卷缓存目录：{err}"))
}

/// 异步同步官网首屏绘卷（仅允许主工作台窗口调用；`force=true` 忽略周三 `07:00` 周期锁立即检查；断网静默返回缓存）。
#[tauri::command]
pub(crate) async fn sync_official_banner(
    window: WebviewWindow,
    app: AppHandle,
    force: Option<bool>,
) -> Result<BannerManifest, String> {
    crate::window_acl::require_main_window(&window)?;
    let banners_dir = resolve_banners_dir(&app)?;
    sync_banner_with_fallback(&banners_dir, force.unwrap_or(false)).await
}

/// 读取本地已缓存的多版本绘卷清单及内置保底绘卷（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) fn list_official_banners(
    window: WebviewWindow,
    app: AppHandle,
) -> Result<BannerManifest, String> {
    crate::window_acl::require_main_window(&window)?;
    let banners_dir = resolve_banners_dir(&app)?;
    Ok(load_banner_manifest(&banners_dir))
}

/// 切换当前激活展示的绘卷版本编号。
#[tauri::command]
pub(crate) fn set_active_official_banner(
    window: WebviewWindow,
    app: AppHandle,
    banner_id: String,
) -> Result<BannerManifest, String> {
    crate::window_acl::require_main_window(&window)?;
    let banners_dir = resolve_banners_dir(&app)?;
    set_active_banner_in_dir(&banners_dir, banner_id.trim())
}

/// 删除非当前激活且非内置的历史缓存绘卷文件。
#[tauri::command]
pub(crate) fn remove_cached_banner(
    window: WebviewWindow,
    app: AppHandle,
    banner_id: String,
) -> Result<BannerManifest, String> {
    crate::window_acl::require_main_window(&window)?;
    let banners_dir = resolve_banners_dir(&app)?;
    remove_cached_banner_in_dir(&banners_dir, banner_id.trim())
}
