//! 应用标识从历史 `com.stick.yys-tauri-smoke` 迁移至 `com.zaiji.desktop` 的启动前置兼容迁移。
//! 在 Tauri/WebView2 与早期日志落盘之前执行同卷原子移动与递归降级补移，完整保留旧版账号档案、
//! 多开配置、日志与 IndexedDB，且全程不穿透任何 NTFS 联接或符号链接。

use crate::protocol_utils::is_symlink_or_reparse;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::{
    Mutex, OnceLock,
    atomic::{AtomicUsize, Ordering},
};

/// 历史版本使用的应用标识。
const LEGACY_IDENTIFIER: &str = "com.stick.yys-tauri-smoke";
/// 开源版本统一使用的正式应用标识。
const CURRENT_IDENTIFIER: &str = "com.zaiji.desktop";

/// 迁移阶段暂存的真正异常告警，待 `backend_log::init` 就绪后统一落盘，防止提前创建目标目录破坏原子改名。
static PENDING_WARNINGS: OnceLock<Mutex<Vec<String>>> = OnceLock::new();
/// 因运行中旧版游戏进程占用句柄而安全跳过的旧目录计数，启动后汇总输出单条清晰提示。
static BUSY_SKIPPED: AtomicUsize = AtomicUsize::new(0);

/// 判断系统错误是否属于 Windows 运行中进程句柄占用（`os error 5 / 32 / 33`）。
pub(crate) fn is_in_use_error(error: &std::io::Error) -> bool {
    error.kind() == ErrorKind::PermissionDenied || matches!(error.raw_os_error(), Some(5 | 32 | 33))
}

fn record_warning(msg: String) {
    PENDING_WARNINGS
        .get_or_init(|| Mutex::new(Vec::new()))
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .push(msg);
}

/// 将迁移前置阶段暂存的占用汇总与真正告警刷入结构化日志。
pub(crate) fn flush_pending_warnings() {
    let busy = BUSY_SKIPPED.swap(0, Ordering::AcqRel);
    if busy > 0 {
        crate::diagnostics::backend_log::info(
            "storage",
            &format!(
                "检测到 {busy} 个旧版数据目录正被运行中的进程占用，已安全跳过；待对应游戏关闭后启动账号或重启客户端时将自动完成迁移"
            ),
        );
    }
    let Some(lock) = PENDING_WARNINGS.get() else {
        return;
    };
    let items: Vec<String> = {
        let mut guard = lock.lock().unwrap_or_else(|e| e.into_inner());
        std::mem::take(&mut *guard)
    };
    for msg in items {
        crate::diagnostics::backend_log::warn("storage", &msg);
    }
}

/// 在 Tauri 与早期日志初始化前检查 `%APPDATA%`、`%LOCALAPPDATA%` 及影子恢复目录中的历史标识目录并平滑迁移。
pub(crate) fn migrate_legacy_identifier_dirs() {
    if let Some(roaming) = std::env::var_os("APPDATA").map(PathBuf::from) {
        migrate_dir_pair(
            &roaming.join(LEGACY_IDENTIFIER),
            &roaming.join(CURRENT_IDENTIFIER),
        );
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
        migrate_dir_pair(
            &local.join(LEGACY_IDENTIFIER),
            &local.join(CURRENT_IDENTIFIER),
        );
        let backup_root = local.join("ZaijiRecoveryBackup");
        migrate_dir_pair(
            &backup_root.join(LEGACY_IDENTIFIER),
            &backup_root.join(CURRENT_IDENTIFIER),
        );
    }
}

/// 判断某子目录是否允许递归进入其内部逐项补移。
/// `multi-accounts/<uuid>` 单个账号目录与 `EBWebView` 必须整体原子迁移，无论首次启动还是二次重启均绝不半拆或混并。
fn can_descend_into_dir(parent_old_dir: &Path, child_old_dir: &Path) -> bool {
    let parent_is_accounts = parent_old_dir
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.eq_ignore_ascii_case("multi-accounts"));
    if parent_is_accounts {
        return false;
    }
    let child_is_webview = child_old_dir
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.eq_ignore_ascii_case("EBWebView"));
    !child_is_webview
}

/// 将旧目录内容安全迁移至新目录：前置核验父级全祖先链无联接/SUBST/UNC，优先同卷改名，失败或已存在时仅补移非联接子项。
#[rustfmt::skip]
pub(crate) fn migrate_dir_pair(old_dir: &Path, new_dir: &Path) {
    let (Some(old_parent), Some(new_parent)) = (old_dir.parent(), new_dir.parent()) else { return; };
    let anc_check = crate::diagnostics::dest_guard::ensure_existing_ancestors_safe(old_parent, "旧版数据父目录")
        .and_then(|()| crate::diagnostics::dest_guard::ensure_existing_ancestors_safe(new_parent, "新版数据父目录"));
    if let Err(err) = anc_check {
        record_warning(format!("旧版数据迁移祖先路径安全校验未通过（{} -> {}）：{err}", old_dir.display(), new_dir.display()));
        return;
    }
    let Ok(old_meta) = fs::symlink_metadata(old_dir) else { return; };
    if !old_meta.is_dir() || is_symlink_or_reparse(&old_meta) { return; }

    match fs::symlink_metadata(new_dir) {
        Err(e) if e.kind() == ErrorKind::NotFound => {
            if fs::rename(old_dir, new_dir).is_ok() { return; }
            if let Err(error) = crate::win_security::ensure_safe_local_dir(new_dir) {
                record_warning(format!("旧版数据目录整目录迁移失败且无法安全创建目标目录（{} -> {}）：{error}", old_dir.display(), new_dir.display()));
                return;
            }
        }
        Ok(new_meta) if new_meta.is_dir() && !is_symlink_or_reparse(&new_meta) => {}
        Ok(_) | Err(_) => return,
    }

    let Ok(entries) = fs::read_dir(old_dir) else { return; };
    let mut has_remaining = false;
    for entry in entries.flatten() {
        let (src, dest) = (entry.path(), new_dir.join(entry.file_name()));
        let Ok(src_meta) = fs::symlink_metadata(&src) else { has_remaining = true; continue; };
        if is_symlink_or_reparse(&src_meta) { has_remaining = true; continue; }
        let src_plain_dir = src_meta.is_dir();
        match fs::symlink_metadata(&dest) {
            Ok(dest_meta) => {
                if src_plain_dir && dest_meta.is_dir() && !is_symlink_or_reparse(&dest_meta) && can_descend_into_dir(old_dir, &src) {
                    migrate_dir_pair(&src, &dest);
                    if !matches!(fs::symlink_metadata(&src), Err(e) if e.kind() == ErrorKind::NotFound) { has_remaining = true; }
                } else {
                    has_remaining = true;
                }
                continue;
            }
            Err(e) if e.kind() == ErrorKind::NotFound => {}
            Err(_) => { has_remaining = true; continue; }
        }
        if let Err(error) = fs::rename(&src, &dest) {
            if src_plain_dir && is_in_use_error(&error) && can_descend_into_dir(old_dir, &src) {
                migrate_dir_pair(&src, &dest);
                if !matches!(fs::symlink_metadata(&src), Err(e) if e.kind() == ErrorKind::NotFound) { has_remaining = true; }
                continue;
            }
            if is_in_use_error(&error) { BUSY_SKIPPED.fetch_add(1, Ordering::Relaxed); }
            else { record_warning(format!("旧版数据子项迁移跳过（{} -> {}）：{error}", src.display(), dest.display())); }
            has_remaining = true;
        }
    }
    if !has_remaining { let _ = fs::remove_dir(old_dir); }
}

#[cfg(test)]
#[path = "legacy_data_migration_tests.rs"]
mod tests;
