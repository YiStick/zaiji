//! Windows 特权边界安全基元：受保护管理员独占写（Owner+High MIC+DACL）目录、防联接本地目录原语与系统路径重导出。

#[path = "win_security_child.rs"]
mod child;
#[path = "win_handle_id.rs"]
mod handle_id;
#[path = "win_local_path.rs"]
mod local_path;
#[path = "win_security_lock.rs"]
mod lock;
#[path = "win_security_open.rs"]
mod open;
#[path = "win_privilege_guard.rs"]
mod priv_guard;
#[path = "win_security_scrub.rs"]
mod scrub;
#[path = "win_system_paths.rs"]
mod system_paths;
#[path = "win_token_sid.rs"]
mod token_sid;

pub(crate) use child::clear_node_readonly_by_handle;
#[allow(unused_imports)]
pub(crate) use local_path::has_ntfs_ads_colon;
pub(crate) use lock::build_admin_locked_sddl;
pub(crate) use system_paths::{
    current_user_profile_prefix, known_protected_system_prefixes, resolve_verified_explorer_exe,
};
#[cfg(test)]
use token_sid::current_process_user_sid_string;
use token_sid::is_current_process_elevated;

use crate::protocol_utils::is_symlink_or_reparse;
use lock::{PinnedDirChain, PinnedLeaf};
use std::{fs, io::ErrorKind, path::Path};
use windows_sys::Win32::Foundation::ERROR_ACCESS_DENIED;

/// 自真实本地盘符根 `<Disk>:\` 逐级交替持锁（hand-over-hand）递推核验驱动器类型、父归属与重解析标签并创建缺失目录。
fn walk_and_pin_dir_chain(
    raw_path: &Path,
    label: &str,
    strict: bool,
    elevated: bool,
) -> Result<PinnedDirChain, String> {
    let (path, drive) = local_path::parse_strict_local_dir_path(raw_path, label)?;
    let mut ancestors: Vec<&Path> = path.ancestors().collect();
    ancestors.reverse();
    let root = ancestors[0];
    let mut cur_pin = child::open_dir_pin_rescuing(root, elevated, handle_id::SHARE_ALL)
        .map_err(|e| format!("打开磁盘根目录句柄失败（{}）：{e}", root.display()))?;
    let _ = child::verify_dir_handle_attrs(&cur_pin, true, root)?;
    let mut cur_final = handle_id::final_path_key_by_handle(&cur_pin, root)?;
    local_path::verify_local_volume_root_key(drive, &cur_final, label)?;

    for (idx, &current) in ancestors.iter().enumerate().skip(1) {
        let is_leaf = idx + 1 == ancestors.len();
        let share = if strict && idx + 2 >= ancestors.len() {
            handle_id::SHARE_READ_WRITE
        } else {
            handle_id::SHARE_ALL
        };
        let open_res = match child::open_dir_pin_rescuing(current, elevated, share) {
            Ok(h) => Ok(h),
            Err(e) if e.kind() == ErrorKind::NotFound => {
                if let Err(ce) = fs::create_dir(current)
                    && ce.kind() != ErrorKind::AlreadyExists
                {
                    return Err(format!("创建{label}失败（{}）：{ce}", current.display()));
                }
                child::open_dir_pin_rescuing(current, elevated, share)
            }
            Err(e) => Err(e),
        };
        match open_res {
            Ok(step_h) => {
                handle_id::verify_handle_parent(&step_h, &cur_final, current)?;
                let info = child::verify_dir_handle_attrs(&step_h, !(is_leaf && strict), current)?;
                if is_leaf {
                    let leaf = if strict {
                        let id = handle_id::read_non_sentinel_node_id(&step_h, &info, current)?;
                        let final_key = handle_id::final_path_key_by_handle(&step_h, current)?;
                        Some(PinnedLeaf {
                            _handle: step_h,
                            id,
                            final_key,
                        })
                    } else {
                        None
                    };
                    return Ok(PinnedDirChain {
                        path,
                        _parent_pin: cur_pin,
                        parent_final: cur_final,
                        leaf,
                    });
                }
                cur_final = handle_id::final_path_key_by_handle(&step_h, current)?;
                cur_pin = step_h;
            }
            Err(e) if is_leaf && strict && e.raw_os_error() == Some(ERROR_ACCESS_DENIED as i32) => {
                let meta = fs::symlink_metadata(current).map_err(|me| {
                    format!(
                        "核验空 DACL 叶节点元数据失败（{}）：{me}",
                        current.display()
                    )
                })?;
                if is_symlink_or_reparse(&meta) || !meta.is_dir() {
                    return Err(format!("{label}叶节点不是实体目录：{}", current.display()));
                }
                return Ok(PinnedDirChain {
                    path,
                    _parent_pin: cur_pin,
                    parent_final: cur_final,
                    leaf: None,
                });
            }
            Err(e) => return Err(format!("访问{label}节点失败（{}）：{e}", current.display())),
        }
    }
    Err(format!("{label}缺少有效子目录层级：{}", path.display()))
}

/// 逐级交替持锁校验全祖先链无符号链接、目录联接、`SUBST` 别名或网络盘（兼容 OneDrive 云同步目录）后创建本地实体目录。
///
/// - 参数：`path` 为目标本地磁盘绝对子目录路径（禁止盘符根、UNC、`.`/`..`、段尾空格/句点与 NTFS ADS）。
/// - 返回：全链核验并创建成功返回 `Ok(())`，命中任何重解析逃逸或非法路径返回中文错误说明。
pub(crate) fn ensure_safe_local_dir(path: &Path) -> Result<(), String> {
    walk_and_pin_dir_chain(path, "本地安全目录", false, false).map(|_| ())
}

pub(super) fn ensure_admin_locked_dir_with_cache(
    raw_path: &Path,
    allow_users_read_exec: bool,
    use_cache: bool,
) -> Result<fs::File, String> {
    let elevated = is_current_process_elevated();
    let _rescue = elevated.then(priv_guard::acquire_rescue_privileges);
    let dev_sid = (!elevated)
        .then(token_sid::current_process_user_sid_string)
        .flatten();
    let sddl = build_admin_locked_sddl(elevated, allow_users_read_exec, dev_sid.as_deref());
    let psd = token_sid::parse_protected_sddl(&sddl, elevated)?;
    let chain = walk_and_pin_dir_chain(raw_path, "受保护暂存目录", true, elevated)?;
    let (root_pin, node_id) = lock::lock_pinned_root_dir(&chain, &psd, elevated)?;
    if use_cache && lock::check_or_invalidate_scrub_cache(node_id, allow_users_read_exec) {
        return Ok(root_pin);
    }
    scrub::scrub_and_lock_children(
        &chain.path,
        &psd,
        elevated,
        &chain.parent_final,
        Some(node_id),
        0,
    )?;
    if use_cache {
        lock::record_scrub_cache(node_id, allow_users_read_exec);
    }
    Ok(root_pin)
}

/// 核验已打开的子文件句柄真实内核父目录与已锚定的受保护目录句柄严格一致。
pub(crate) fn verify_child_of_pinned_dir(
    dir_pin: &fs::File,
    dir_path: &Path,
    child: &fs::File,
    child_path: &Path,
) -> Result<(), String> {
    let dir_final = handle_id::final_path_key_by_handle(dir_pin, dir_path)?;
    handle_id::verify_handle_parent(child, &dir_final, child_path)
}

/// 锁权清洗受保护目录并返回持续存活的 `FILE_LIST_DIRECTORY + SHARE_READ_WRITE` 目录锚定句柄（物理阻断自身及全祖先链重命名调包）。
pub(crate) fn ensure_admin_locked_dir_pinned(
    raw_path: &Path,
    allow_users_read_exec: bool,
) -> Result<fs::File, String> {
    let use_cache = is_current_process_elevated() && !cfg!(test);
    ensure_admin_locked_dir_with_cache(raw_path, allow_users_read_exec, use_cache)
}

/// 自本地盘符根交替持锁校验零重解析点后施加 `Owner(BA)+High MIC+Protected DACL`，并在防重命名共享锁跨越期内清洗存量子项。
///
/// - 参数：`raw_path` 为受保护目录绝对路径；`allow_users_read_exec` 为真时授予认证用户 `GRGX`（供读取组件/头像只读加载），为假时仅 `SYSTEM/BA` 可访问。
/// - 返回：目录锁权、空 DACL 自愈及内部多硬链接/重解析点清洗均成功时返回 `Ok(())`，否则 Fail-Closed 返回中文错误。
pub(crate) fn ensure_admin_locked_dir(
    raw_path: &Path,
    allow_users_read_exec: bool,
) -> Result<(), String> {
    ensure_admin_locked_dir_pinned(raw_path, allow_users_read_exec).map(|_| ())
}

#[cfg(test)]
#[path = "win_security_escape_tests.rs"]
mod escape_tests;
#[cfg(test)]
#[path = "win_security_tests.rs"]
mod tests;
