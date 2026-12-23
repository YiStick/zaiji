// 为绑定账号的游戏子进程准备独立用户目录；支持在启动前按需无感接管旧版标识遗留账号目录。
use std::{
    fs,
    io::ErrorKind,
    os::windows::fs::MetadataExt,
    path::{Path, PathBuf},
    process::Command,
};

/// 历史与当前应用标识目录名，用于按需懒迁移及识别升级前遗留运行中的旧版账号进程。
pub(crate) const LEGACY_APP_DIR: &str = "com.stick.yys-tauri-smoke";
pub(crate) const CURRENT_APP_DIR: &str = "com.zaiji.desktop";
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;

/// 若当前数据目录为正式标识 `com.zaiji.desktop`，返回同级旧版标识目录 `com.stick.yys-tauri-smoke`。
pub(crate) fn legacy_app_data_dir(app_data_dir: &Path) -> Option<PathBuf> {
    let matches_current = app_data_dir
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.eq_ignore_ascii_case(CURRENT_APP_DIR));
    if !matches_current {
        return None;
    }
    Some(app_data_dir.parent()?.join(LEGACY_APP_DIR))
}

/// 若账号根目录位于 `com.zaiji.desktop/multi-accounts`，返回对应账号的旧版遗留目录路径。
pub(crate) fn legacy_account_dir(accounts_root: &Path, account_id: &str) -> Option<PathBuf> {
    if crate::multi_launch::validate_id(account_id).is_err() {
        return None;
    }
    let is_accounts_dir = accounts_root
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.eq_ignore_ascii_case("multi-accounts"));
    if !is_accounts_dir {
        return None;
    }
    Some(
        legacy_app_data_dir(accounts_root.parent()?)?
            .join("multi-accounts")
            .join(account_id),
    )
}

/// 判断路径是否为普通实体目录（拒绝符号链接与 NTFS 联接）。
fn is_plain_dir(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|meta| {
        meta.is_dir() && (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) == 0
    })
}

/// 判断系统错误是否属于 Windows 运行中进程句柄占用（`os error 5 / 32 / 33`）。
pub(crate) fn is_in_use_error(err: &std::io::Error) -> bool {
    err.kind() == ErrorKind::PermissionDenied || matches!(err.raw_os_error(), Some(5 | 32 | 33))
}

/// 清理已变空的旧版 `multi-accounts` 及旧版应用标识目录（先核验非重解析点再 `remove_dir`，绝不摘联接或递归删除）。
fn prune_empty_legacy_ancestors(legacy_account: &Path) {
    if let Some(old_accounts) = legacy_account.parent()
        && is_plain_dir(old_accounts)
    {
        let _ = fs::remove_dir(old_accounts);
        if let Some(old_app) = old_accounts.parent()
            && is_plain_dir(old_app)
        {
            let _ = fs::remove_dir(old_app);
        }
    }
}

/// 将单个旧版账号目录原子迁移至新目录；旧目录仍被运行中游戏占用时明确报错阻止新建空白目录。
pub(crate) fn adopt_legacy_dir_between(
    legacy_dir: &Path,
    target_dir: &Path,
) -> Result<bool, String> {
    if !is_plain_dir(legacy_dir) {
        return Ok(false);
    }
    const IN_USE_MSG: &str = "该账号的旧版登录目录正被运行中的游戏占用，请先关闭对应的旧版游戏窗口后再启动，以免新建空白登录目录。";
    match fs::symlink_metadata(target_dir) {
        Err(_) => {
            if let Some(parent) = target_dir.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("无法准备账号目录：{e}"))?;
            }
            match fs::rename(legacy_dir, target_dir) {
                Ok(()) => {
                    crate::logging::emit(
                        "INFO",
                        "storage",
                        "已按需将旧版账号登录目录原子迁移至新标识目录",
                    );
                    prune_empty_legacy_ancestors(legacy_dir);
                    Ok(true)
                }
                Err(err) if is_in_use_error(&err) => Err(IN_USE_MSG.into()),
                Err(err) => Err(format!("迁移该账号的旧版登录目录失败：{err}")),
            }
        }
        Ok(meta)
            if !meta.is_dir() || (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 =>
        {
            Ok(false)
        }
        Ok(_) => {
            let legacy_profile = legacy_dir.join("profile");
            let target_profile = target_dir.join("profile");
            if is_plain_dir(&legacy_profile) && fs::symlink_metadata(&target_profile).is_err() {
                return match fs::rename(&legacy_profile, &target_profile) {
                    Ok(()) => {
                        let _ = fs::remove_dir(legacy_dir);
                        prune_empty_legacy_ancestors(legacy_dir);
                        crate::logging::emit(
                            "INFO",
                            "storage",
                            "已按需补移旧版账号 profile 目录至新标识目录",
                        );
                        Ok(true)
                    }
                    Err(err) if is_in_use_error(&err) => Err(IN_USE_MSG.into()),
                    Err(err) => Err(format!("补移旧版账号登录目录失败：{err}")),
                };
            }
            Ok(false)
        }
    }
}

/// 当运行目录位于 `com.zaiji.desktop/multi-accounts` 时，在启动账号前按需将对应旧版账号目录迁入。
pub(crate) fn adopt_legacy_account_dir(
    accounts_root: &Path,
    account_id: &str,
) -> Result<bool, String> {
    let Some(legacy_dir) = legacy_account_dir(accounts_root, account_id) else {
        return Ok(false);
    };
    let Some(legacy_accounts) = legacy_dir.parent() else {
        return Ok(false);
    };
    let Some(legacy_app) = legacy_accounts.parent() else {
        return Ok(false);
    };
    if !is_plain_dir(legacy_app) || !is_plain_dir(legacy_accounts) {
        return Ok(false);
    }
    adopt_legacy_dir_between(&legacy_dir, &accounts_root.join(account_id))
}

// 拒绝将登录缓存放进目录联接，避免多个账号共享可写缓存。
pub(crate) fn private_directory(path: &Path) -> Result<(), String> {
    fs::create_dir_all(path).map_err(|error| format!("无法创建账号目录：{error}"))?;
    let metadata = fs::symlink_metadata(path).map_err(|error| error.to_string())?;
    if !metadata.is_dir() || metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
        return Err("账号登录目录不是独立目录，已停止启动。".into());
    }
    Ok(())
}

// command 为游戏命令，profile 为私有目录，desktop 为系统实际桌面；返回准备结果，父环境不变。
pub fn configure(
    command: &mut Command,
    profile: &Path,
    desktop: Option<&Path>,
) -> Result<(), String> {
    private_directory(profile)?;
    for relative in [
        "AppData",
        "AppData/Local",
        "AppData/LocalLow",
        "AppData/Roaming",
        "AppData/Local/Temp",
    ] {
        private_directory(&profile.join(relative))?;
    }
    crate::multi_profile_desktop::prepare(profile, desktop)?;
    crate::multi_profile_agreement::seed_from_host(profile);
    let text = profile.to_str().ok_or("账号目录编码无效。")?;
    command
        .env("USERPROFILE", profile)
        .env("APPDATA", profile.join("AppData/Roaming"))
        .env("LOCALAPPDATA", profile.join("AppData/Local"))
        .env("TEMP", profile.join("AppData/Local/Temp"))
        .env("TMP", profile.join("AppData/Local/Temp"));
    if text.as_bytes().get(1) == Some(&b':') {
        command
            .env("HOMEDRIVE", &text[..2])
            .env("HOMEPATH", &text[2..]);
    }
    Ok(())
}

#[cfg(test)]
#[path = "multi_account_environment_tests.rs"]
mod tests;
