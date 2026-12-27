//! PEB 强系统特征纯分类器：执行指纹与隔离路径双重交叉印证，杜绝按昵称/标题猜测。

use super::{ClaimConfidence, ClaimedProcess};
use crate::multi_account_process::AccountProcess;
use crate::multi_launch::validate_id;
use crate::multi_process_marker::{
    ENV_ACCOUNT_ID, ENV_APP_DATA, ENV_MODE, ENV_VERSION, ENV_WINDOW_ID, LaunchMode, canonical_text,
    canonical_windows_key, parse_env_pairs,
};
use crate::multi_process_peb::ProcessPebInfo;
use std::{
    ffi::OsStr,
    fs,
    path::{Path, PathBuf},
};

/// 校验路径为已存在且非受禁重解析点（兼容 OneDrive 云同步标签，阻断符号链接与 NTFS Junction）的实体目录。
fn is_plain_dir(path: &Path) -> bool {
    matches!(
        fs::symlink_metadata(path),
        Ok(meta) if meta.is_dir() && !crate::storage::reparse_guard::is_forbidden_reparse(path, &meta)
    )
}

/// 核验实体非重解析点目录并生成展开 8.3 短路径后的小写比较键。
fn plain_dir_key(path: &Path) -> Option<String> {
    is_plain_dir(path).then(|| canonical_windows_key(path))
}

/// 将已核实的实体目录转换为剥离 `\\?\` 前缀的规范长路径，避免短路径写入运行状态。
fn clean_long_dir(path: &Path) -> PathBuf {
    let raw = canonical_text(path);
    PathBuf::from(raw.strip_prefix(r"\\?\").unwrap_or(&raw))
}

/// 判断目标进程映像文件名是否为阴阳师桌面客户端。
pub(super) fn is_game_image(name: Option<&OsStr>) -> bool {
    name.and_then(|value| value.to_str()).is_some_and(|value| {
        value.eq_ignore_ascii_case("onmyoji.exe")
            || value.eq_ignore_ascii_case("onmyoji_future.exe")
    })
}

/// 从 `USERPROFILE`/`APPDATA`/`CWD` 三重交叉匹配 `<app_data_dir>\multi-accounts\<uuid>\profile`。
#[rustfmt::skip]
fn match_account_profile(app_data_dir: &Path, peb: &ProcessPebInfo) -> Option<(String, PathBuf, PathBuf)> {
    let user_profile = Path::new(peb.env.get("USERPROFILE")?.trim());
    let appdata = Path::new(peb.env.get("APPDATA")?.trim());
    let cwd = Path::new(peb.current_dir.as_deref()?.trim());
    let accounts_root = app_data_dir.join("multi-accounts");
    let expected_prefix = format!("{}\\", plain_dir_key(&accounts_root)?);
    let rest = plain_dir_key(user_profile)?.strip_prefix(&expected_prefix)?.to_owned();
    let (account_id, tail) = rest.split_once('\\')?;
    if tail != "profile" || validate_id(account_id).is_err() { return None; }
    let account_dir = accounts_root.join(account_id);
    let profile_dir = account_dir.join("profile");
    let (game_dir, roaming_dir) = (profile_dir.join("game"), profile_dir.join("AppData/Roaming"));
    if !is_plain_dir(&account_dir) || !is_plain_dir(&profile_dir)
        || plain_dir_key(cwd)? != plain_dir_key(&game_dir)?
        || plain_dir_key(appdata)? != plain_dir_key(&roaming_dir)?
    {
        return None;
    }
    Some((account_id.to_owned(), clean_long_dir(&profile_dir), clean_long_dir(&game_dir)))
}

/// 从常规多开工作目录 `<game_root>\.pinganchong-instances\<window_id>` 提取窗口 UUID。
#[rustfmt::skip]
fn match_standard_instance(cwd: &str, known_game_roots: &[PathBuf]) -> Option<(String, PathBuf)> {
    let raw_instance = PathBuf::from(cwd.trim().trim_end_matches(['\\', '/']));
    let window_id = crate::multi_launch::normalize_id(raw_instance.file_name()?.to_str()?).ok()?;
    let instances_parent = raw_instance.parent()?;
    if !instances_parent.file_name()?.to_str()?.eq_ignore_ascii_case(".pinganchong-instances") {
        return None;
    }
    let game_root = instances_parent.parent()?;
    if !is_plain_dir(&raw_instance)
        || !is_plain_dir(instances_parent)
        || !crate::storage::reparse_guard::is_plain_or_volume_mount_dir(game_root)
    {
        return None;
    }
    let game_root_key = canonical_windows_key(game_root);
    let root_valid = known_game_roots.iter().any(|k| canonical_windows_key(k) == game_root_key)
        || (game_root.join("Launch.exe").is_file() && crate::multi_launch::resolve_game_binary(game_root).is_some());
    if !root_valid || !crate::storage::reparse_guard::has_plain_file(&raw_instance.join(".pinganchong-ready")) {
        return None;
    }
    Some((window_id, clean_long_dir(&raw_instance)))
}

/// 组装确定性常规多开进程认领记录。
#[rustfmt::skip]
fn standard_claim(process: AccountProcess, instance_dir: PathBuf) -> ClaimedProcess {
    ClaimedProcess {
        process, account_id: None, mode: LaunchMode::Standard,
        confidence: ClaimConfidence::FullDeterministic, profile_dir: None, instance_dir,
    }
}

/// 判断环境块是否携带任一受管进程标记键；存在但损坏或跨目录时严禁降级误认为旧版无标记进程。
#[rustfmt::skip]
fn has_managed_env_key(peb: &ProcessPebInfo) -> bool {
    [ENV_VERSION, ENV_APP_DATA, ENV_WINDOW_ID, ENV_ACCOUNT_ID, ENV_MODE]
        .iter().any(|key| peb.env.contains_key(*key))
}

/// 带短退避读取文件字节，抵御并发原子替换或杀软扫描引发的瞬时 `os error 5/32/33`。
#[rustfmt::skip]
fn read_bytes_retry(path: &Path) -> std::io::Result<Vec<u8>> {
    for i in 0..4 {
        match fs::read(path) {
            Err(e) if i < 3 && (e.kind() == std::io::ErrorKind::PermissionDenied || matches!(e.raw_os_error(), Some(5 | 32 | 33))) => {
                std::thread::sleep(std::time::Duration::from_millis(15));
            }
            res => return res,
        }
    }
    fs::read(path)
}

/// 核对磁盘账号档案：判断携带 `LaunchMode::Binding` 指纹的进程是否已完成核实转正或脱离待绑定态。
#[rustfmt::skip]
fn is_binding_promoted_on_disk(app_data_dir: &Path, account_id: &str, window_id: &str) -> bool {
    let dir = app_data_dir.join("multi-accounts");
    let raw = read_bytes_retry(&dir.join("accounts.json")).or_else(|e| {
        if e.kind() == std::io::ErrorKind::NotFound { read_bytes_retry(&dir.join("accounts.previous.json")) } else { Err(e) }
    });
    let Some(file) = raw.ok().and_then(|b| crate::multi_account_store::parse_bytes(&b).ok()) else { return false; };
    file.accounts.into_iter().find(|r| r.id.eq_ignore_ascii_case(account_id)).is_some_and(|rec| {
        let other = rec.binding_window_id.as_deref().is_none_or(|b| !b.eq_ignore_ascii_case(window_id));
        rec.binding_verified || rec.binding_window_id.is_none() || (rec.role.is_some() && other)
    })
}

/// 在单个候选 `app_data_dir` 命名空间下按 PEB 指纹或账号隔离目录匹配候选进程。
#[rustfmt::skip]
fn classify_for_app_data(
    pid: u32, created: u64, image: &str, peb: &ProcessPebInfo,
    app_data_dir: &Path, known_game_roots: &[PathBuf],
) -> Option<ClaimedProcess> {
    if !is_plain_dir(app_data_dir) { return None; }
    let make_proc = |window_id| AccountProcess { pid, created, image: image.to_owned(), window_id };
    let expected_app_data = canonical_windows_key(app_data_dir);
    if has_managed_env_key(peb) {
        let marker = parse_env_pairs(&peb.env)?;
        if plain_dir_key(Path::new(&marker.app_data_dir)).as_deref() != Some(&expected_app_data) {
            return None;
        }
        return match marker.mode {
            LaunchMode::Account | LaunchMode::Binding => {
                let (account_id, profile_dir, instance_dir) = match_account_profile(app_data_dir, peb)?;
                if !marker.account_id.as_deref().is_some_and(|id| id.eq_ignore_ascii_case(&account_id)) {
                    return None;
                }
                let promoted = marker.mode == LaunchMode::Binding
                    && is_binding_promoted_on_disk(app_data_dir, &account_id, &marker.window_id);
                let mode = if promoted { LaunchMode::Account } else { marker.mode };
                Some(ClaimedProcess {
                    process: make_proc(marker.window_id), account_id: Some(account_id), mode,
                    confidence: ClaimConfidence::FullDeterministic, profile_dir: Some(profile_dir), instance_dir,
                })
            }
            LaunchMode::Standard => {
                let (cwd_wid, dir) = match_standard_instance(peb.current_dir.as_deref()?, known_game_roots)?;
                cwd_wid.eq_ignore_ascii_case(&marker.window_id).then(|| standard_claim(make_proc(marker.window_id), dir))
            }
        };
    }
    let (account_id, profile_dir, instance_dir) = match_account_profile(app_data_dir, peb)?;
    Some(ClaimedProcess {
        process: make_proc(String::new()), account_id: Some(account_id), mode: LaunchMode::Account,
        confidence: ClaimConfidence::LegacyAccountOnly, profile_dir: Some(profile_dir), instance_dir,
    })
}

/// 依据 PEB 指纹与路径双重交叉印证决定候选进程是否属于本客户端（兼容旧标识升级前残留运行进程）。
#[rustfmt::skip]
pub(super) fn classify_process(
    pid: u32, created: u64, image: String, peb: &ProcessPebInfo,
    app_data_dir: &Path, known_game_roots: &[PathBuf],
) -> Option<ClaimedProcess> {
    let legacy_dir = crate::multi_account_environment::legacy_app_data_dir(app_data_dir);
    for candidate in std::iter::once(app_data_dir).chain(legacy_dir.as_deref()) {
        if let Some(found) =
            classify_for_app_data(pid, created, &image, peb, candidate, known_game_roots)
        {
            return Some(found);
        }
    }
    if has_managed_env_key(peb) {
        return None;
    }
    let cwd = peb.current_dir.as_deref()?;
    let (window_id, instance_dir) = match_standard_instance(cwd, known_game_roots)?;
    #[rustfmt::skip]
    let proc_id = AccountProcess { pid, created, image, window_id };
    Some(standard_claim(proc_id, instance_dir))
}

#[cfg(test)]
#[path = "multi_process_claim_match_tests.rs"]
mod tests;
