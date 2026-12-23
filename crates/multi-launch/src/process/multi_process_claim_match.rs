//! PEB 强系统特征纯分类器：执行指纹与隔离路径双重交叉印证，杜绝按昵称/标题猜测。

use super::{ClaimConfidence, ClaimedProcess};
use crate::{
    multi_account_process::AccountProcess,
    multi_launch::validate_id,
    multi_process_marker::{LaunchMode, canonical_text, normalize_windows_path, parse_env_pairs},
    multi_process_peb::ProcessPebInfo,
};
use std::{
    ffi::OsStr,
    fs,
    os::windows::fs::MetadataExt,
    path::{Path, PathBuf},
};

/// 校验路径为已存在且非重解析点的实体目录。
fn is_plain_dir(path: &Path) -> bool {
    matches!(
        fs::symlink_metadata(path),
        Ok(meta) if meta.is_dir() && (meta.file_attributes() & 0x400) == 0
    )
}

/// 判断目标进程映像文件名是否为阴阳师桌面客户端。
pub(super) fn is_game_image(name: Option<&OsStr>) -> bool {
    name.and_then(|value| value.to_str()).is_some_and(|value| {
        value.eq_ignore_ascii_case("onmyoji.exe")
            || value.eq_ignore_ascii_case("onmyoji_future.exe")
    })
}

/// 从 `USERPROFILE`/`APPDATA`/`CWD` 三重交叉匹配 `<app_data_dir>\multi-accounts\<uuid>\profile`。
fn match_account_profile(
    app_data_dir: &Path,
    peb: &ProcessPebInfo,
) -> Option<(String, PathBuf, PathBuf)> {
    let user_profile = peb.env.get("USERPROFILE")?;
    let appdata = peb.env.get("APPDATA")?;
    let cwd = peb.current_dir.as_deref()?;
    let accounts_root = app_data_dir.join("multi-accounts");
    let expected_prefix = format!(
        "{}\\",
        normalize_windows_path(&canonical_text(&accounts_root))
    );
    let rest = normalize_windows_path(user_profile)
        .strip_prefix(&expected_prefix)?
        .to_owned();
    let (account_id, tail) = rest.split_once('\\')?;
    if tail != "profile" || validate_id(account_id).is_err() {
        return None;
    }
    let profile_dir = accounts_root.join(account_id).join("profile");
    let game_dir = profile_dir.join("game");
    if !is_plain_dir(&profile_dir) || !is_plain_dir(&game_dir) {
        return None;
    }
    if normalize_windows_path(cwd) != normalize_windows_path(&canonical_text(&game_dir)) {
        return None;
    }
    let expected_roaming =
        normalize_windows_path(&canonical_text(&profile_dir.join("AppData/Roaming")));
    if normalize_windows_path(appdata) != expected_roaming {
        return None;
    }
    Some((account_id.to_owned(), profile_dir, game_dir))
}

/// 从常规多开工作目录 `<game_root>\.pinganchong-instances\<window_id>` 提取窗口 UUID。
fn match_standard_instance(cwd: &str, known_game_roots: &[PathBuf]) -> Option<(String, PathBuf)> {
    let instance_dir = PathBuf::from(cwd.trim().trim_end_matches(['\\', '/']));
    let window_id = instance_dir.file_name()?.to_str()?;
    validate_id(window_id).ok()?;
    let instances_parent = instance_dir.parent()?;
    if !instances_parent
        .file_name()?
        .to_str()?
        .eq_ignore_ascii_case(".pinganchong-instances")
    {
        return None;
    }
    let game_root = instances_parent.parent()?;
    let root_valid = known_game_roots.iter().any(|known| {
        normalize_windows_path(&canonical_text(known))
            == normalize_windows_path(&canonical_text(game_root))
    }) || (game_root.join("Launch.exe").is_file()
        && game_root.join("bin/onmyoji.exe").is_file());
    if !root_valid
        || !is_plain_dir(&instance_dir)
        || !instance_dir.join(".pinganchong-ready").is_file()
    {
        return None;
    }
    Some((window_id.to_owned(), instance_dir))
}

/// 在单个候选 `app_data_dir` 命名空间下按 PEB 指纹或账号隔离目录匹配候选进程。
fn classify_for_app_data(
    pid: u32,
    created: u64,
    image: &str,
    peb: &ProcessPebInfo,
    app_data_dir: &Path,
    known_game_roots: &[PathBuf],
) -> Option<ClaimedProcess> {
    let make_proc = |window_id| AccountProcess {
        pid,
        created,
        image: image.to_owned(),
        window_id,
    };
    let expected_app_data = normalize_windows_path(&canonical_text(app_data_dir));
    if let Some(marker) = parse_env_pairs(&peb.env)
        && normalize_windows_path(&marker.app_data_dir) == expected_app_data
    {
        return match marker.mode {
            LaunchMode::Account | LaunchMode::Binding => {
                let (account_id, profile_dir, instance_dir) =
                    match_account_profile(app_data_dir, peb)?;
                (marker.account_id.as_deref() == Some(account_id.as_str())).then_some(
                    ClaimedProcess {
                        process: make_proc(marker.window_id),
                        account_id: Some(account_id),
                        mode: marker.mode,
                        confidence: ClaimConfidence::FullDeterministic,
                        profile_dir: Some(profile_dir),
                        instance_dir,
                    },
                )
            }
            LaunchMode::Standard => {
                let (cwd_wid, instance_dir) =
                    match_standard_instance(peb.current_dir.as_deref()?, known_game_roots)?;
                cwd_wid
                    .eq_ignore_ascii_case(&marker.window_id)
                    .then_some(ClaimedProcess {
                        process: make_proc(marker.window_id),
                        account_id: None,
                        mode: LaunchMode::Standard,
                        confidence: ClaimConfidence::FullDeterministic,
                        profile_dir: None,
                        instance_dir,
                    })
            }
        };
    }
    let (account_id, profile_dir, instance_dir) = match_account_profile(app_data_dir, peb)?;
    Some(ClaimedProcess {
        process: make_proc(String::new()),
        account_id: Some(account_id),
        mode: LaunchMode::Account,
        confidence: ClaimConfidence::LegacyAccountOnly,
        profile_dir: Some(profile_dir),
        instance_dir,
    })
}

/// 依据 PEB 指纹与路径双重交叉印证决定候选进程是否属于本客户端（兼容旧标识升级前残留运行进程）。
pub(super) fn classify_process(
    pid: u32,
    created: u64,
    image: String,
    peb: &ProcessPebInfo,
    app_data_dir: &Path,
    known_game_roots: &[PathBuf],
) -> Option<ClaimedProcess> {
    let legacy_dir = crate::multi_account_environment::legacy_app_data_dir(app_data_dir);
    for candidate in std::iter::once(app_data_dir).chain(legacy_dir.as_deref()) {
        if let Some(found) =
            classify_for_app_data(pid, created, &image, peb, candidate, known_game_roots)
        {
            return Some(found);
        }
    }
    let (window_id, instance_dir) =
        match_standard_instance(peb.current_dir.as_deref()?, known_game_roots)?;
    Some(ClaimedProcess {
        process: AccountProcess {
            pid,
            created,
            image,
            window_id,
        },
        account_id: None,
        mode: LaunchMode::Standard,
        confidence: ClaimConfidence::FullDeterministic,
        profile_dir: None,
        instance_dir,
    })
}

#[cfg(test)]
#[path = "multi_process_claim_match_tests.rs"]
mod tests;
