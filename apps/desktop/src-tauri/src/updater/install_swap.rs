//! 安装目录同卷两阶段原子替换与落位前二次哈希核验（回滚与残留清理见 `install_rollback`）。

#[path = "install_rollback.rs"]
mod rollback;

pub(crate) use rollback::rollback_failed_swap;
use rollback::{BACKUP_PREFIX, STAGE_PREFIX};

#[rustfmt::skip]
use super::{manifest::{DeltaOpKind, DeltaPackage}, manifest_validate::validate_install_rel_path};
#[rustfmt::skip]
use crate::{
    diagnostics::dest_guard::ensure_existing_ancestors_safe,
    pet_model_archive::sha256_file, protocol_utils::is_symlink_or_reparse,
    win_security::{ensure_admin_locked_dir, ensure_safe_local_dir},
};
#[rustfmt::skip]
use std::{
    fs::{self, OpenOptions}, io::ErrorKind, os::windows::fs::OpenOptionsExt,
    path::{Path, PathBuf}, sync::atomic::{AtomicU64, Ordering}, time::{SystemTime, UNIX_EPOCH},
};
use windows_sys::Win32::Storage::FileSystem::FILE_FLAG_OPEN_REPARSE_POINT;
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

static SWAP_TMP_SEQ: AtomicU64 = AtomicU64::new(1);

/// 启动期安全清理上次增量更新遗留的 `.update-backup-*` 与 `.update-stage-*` 目录（先核验全祖先链无联接）。
pub(crate) fn cleanup_stale_backups(install_dir: &Path) {
    if ensure_existing_ancestors_safe(install_dir, "安装目录").is_ok()
        && ensure_no_reparse_in_tree(install_dir, install_dir).is_ok()
    {
        rollback::cleanup_stale_backups(install_dir);
    }
}

/// 启动期安全清理上次更新遗留的 `updater-staging/job-*` 临时目录（先核验本地数据目录全祖先链无联接）。
pub(crate) fn cleanup_stale_staging(local_data_dir: &Path) {
    let staging = local_data_dir.join("updater-staging");
    if ensure_existing_ancestors_safe(&staging, "更新暂存目录").is_ok()
        && fs::symlink_metadata(&staging).is_ok_and(|m| m.is_dir() && !is_symlink_or_reparse(&m))
    {
        rollback::cleanup_stale_staging(local_data_dir);
    }
}

/// 自顶向下 Fail-Closed 校验 `root` 至 `target` 之间无任何重解析点、无 `0-ACE` 权限拒绝且叶节点非目录/链接。
#[rustfmt::skip]
fn ensure_no_reparse_in_tree(root: &Path, target: &Path) -> Result<(), String> {
    match fs::symlink_metadata(root) {
        Ok(m) if m.is_dir() && !is_symlink_or_reparse(&m) => {}
        Ok(_) => return Err("安装目录本身为重解析点/联接或非目录，拒绝执行原地替换。".into()),
        Err(e) => return Err(format!("无法核验安装目录状态：{e}")),
    }
    if target == root { return Ok(()); }
    let rel = target.strip_prefix(root).map_err(|_| "目标路径偏离安装目录边界。")?;
    let parts: Vec<_> = rel.components().collect();
    let mut cur = root.to_path_buf();
    for (idx, part) in parts.iter().enumerate() {
        cur.push(part.as_os_str());
        let is_leaf = idx + 1 == parts.len();
        match fs::symlink_metadata(&cur) {
            Ok(m) if !is_leaf && m.is_dir() && !is_symlink_or_reparse(&m) => {}
            Ok(m) if is_leaf && m.is_file() && !is_symlink_or_reparse(&m) => {}
            Ok(_) => return Err(format!("检测到受禁重解析点或路径形态冲突，中止替换：{}", cur.display())),
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(()),
            Err(e) => return Err(format!("无法核验安装子路径状态（{}）：{e}", cur.display())),
        }
    }
    Ok(())
}

/// 独占创建同卷更新辅助目录并施加管理员写锁（`stage_dir` 开放 `AU` 只读执行以便同卷改名后正常启动，`backup_dir` 仅管理员可访问）。
#[rustfmt::skip]
fn create_locked_swap_dir(dir: &Path, allow_users_read_exec: bool, label: &str) -> Result<(), String> {
    fs::create_dir(dir).map_err(|e| format!("无法独占创建{label}：{e}"))?;
    if let Err(e) = ensure_admin_locked_dir(dir, allow_users_read_exec) {
        let _ = fs::remove_dir(dir);
        return Err(format!("无法锁定{label}：{e}"));
    }
    Ok(())
}

/// 探测安装目录当前进程是否具备创建/重命名写权限（先核验全祖先链与根目录无联接/SUBST，且绝不留下探测残留）。
#[rustfmt::skip]
pub(crate) fn probe_install_dir_writable(install_dir: &Path) -> bool {
    if ensure_existing_ancestors_safe(install_dir, "安装目录").is_err()
        || ensure_no_reparse_in_tree(install_dir, install_dir).is_err()
    {
        return false;
    }
    let (stamp, seq) = (SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos(), SWAP_TMP_SEQ.fetch_add(1, Ordering::Relaxed));
    let probe = install_dir.join(format!(".update-probe-{}-{stamp}-{seq}", std::process::id()));
    match OpenOptions::new().write(true).create_new(true).custom_flags(FILE_FLAG_OPEN_REPARSE_POINT).open(&probe) {
        Ok(file) => { drop(file); let _ = fs::remove_file(&probe); true }
        Err(_) => false,
    }
}

/// 将已校验的产出目录原子提交至安装目录：受保护同卷暂存 → 二次哈希核验 → 备份旧文件 → 替换新文件。
#[rustfmt::skip]
pub(crate) fn commit_install_dir_swap(install_dir: &Path, delta: &DeltaPackage, output_dir: &Path) -> Result<(), String> {
    ensure_existing_ancestors_safe(install_dir, "安装目录")?;
    ensure_no_reparse_in_tree(install_dir, install_dir)?;
    let (stamp, nonce) = (SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis(), super::runner::generate_job_nonce_hex()?);
    let stage_dir = install_dir.join(format!("{STAGE_PREFIX}{stamp}-{nonce}"));
    let backup_dir = install_dir.join(format!("{BACKUP_PREFIX}{stamp}-{nonce}"));
    create_locked_swap_dir(&stage_dir, true, "安装同卷暂存区")?;

    let stage_res: Result<Vec<(PathBuf, DeltaOpKind)>, String> = (|| {
        let (mut ops_rel, mut verify_list) = (Vec::with_capacity(delta.files.len()), Vec::with_capacity(delta.files.len()));
        for op in &delta.files {
            let rel = validate_install_rel_path(&op.path)?;
            ensure_no_reparse_in_tree(install_dir, &install_dir.join(&rel))?;
            if op.op != DeltaOpKind::Delete {
                let exp = op.target_sha256.as_deref().ok_or_else(|| format!("增量项缺少目标哈希：{}", op.path))?;
                let (src, dst) = (output_dir.join(&rel), stage_dir.join(&rel));
                if let Some(parent) = dst.parent() {
                    ensure_safe_local_dir(parent).map_err(|e| format!("创建同卷暂存子目录失败：{e}"))?;
                }
                fs::copy(&src, &dst).map_err(|e| format!("复制更新文件至安装目录同卷失败（{}）：{e}", op.path))?;
                verify_list.push((rel.clone(), exp));
            }
            ops_rel.push((rel, op.op));
        }
        for (rel, exp) in verify_list {
            let staged = stage_dir.join(&rel);
            if !fs::symlink_metadata(&staged).is_ok_and(|m| m.is_file() && !is_symlink_or_reparse(&m)) {
                return Err(format!("同卷暂存文件状态异常（{}），已中止更新。", rel.display()));
            }
            let actual = sha256_file(&staged).map_err(|e| format!("复核暂存文件哈希失败（{}）：{e}", rel.display()))?;
            if !actual.eq_ignore_ascii_case(exp) {
                return Err(format!("同卷暂存文件落位前二次 SHA-256 校验失配（{}），已中止替换。", rel.display()));
            }
        }
        create_locked_swap_dir(&backup_dir, false, "受保护旧版本备份目录")?;
        Ok(ops_rel)
    })();
    let ops_rel = match stage_res {
        Ok(v) => v,
        Err(e) => { let _ = safe_remove_tree(&stage_dir, install_dir); return Err(e); }
    };

    let (mut backed_up, mut placed_new) = (Vec::new(), Vec::new());
    let swap_result: Result<(), String> = (|| {
        for (rel, _) in &ops_rel {
            let live = install_dir.join(rel);
            ensure_no_reparse_in_tree(install_dir, &live)?;
            if fs::symlink_metadata(&live).is_ok() {
                let bak = backup_dir.join(rel);
                if let Some(parent) = bak.parent() {
                    ensure_safe_local_dir(parent).map_err(|e| format!("创建备份子目录失败：{e}"))?;
                }
                fs::rename(&live, &bak).map_err(|e| format!("移出旧文件失败（{}）：{e}", rel.display()))?;
                backed_up.push(rel.clone());
            }
        }
        for (rel, kind) in &ops_rel {
            if *kind == DeltaOpKind::Delete { continue; }
            let (staged, live) = (stage_dir.join(rel), install_dir.join(rel));
            if let Some(parent) = live.parent() {
                ensure_safe_local_dir(parent).map_err(|e| format!("创建目标子目录失败：{e}"))?;
            }
            fs::rename(&staged, &live).map_err(|e| format!("写入新文件失败（{}）：{e}", rel.display()))?;
            placed_new.push(rel.clone());
        }
        Ok(())
    })();

    if let Err(error) = swap_result {
        if !rollback_failed_swap(install_dir, &stage_dir, &backup_dir, &placed_new, &backed_up) {
            crate::diagnostics::backend_log::error("storage", &format!("增量更新回滚时部分旧文件被占用未能自动恢复，已保留备份目录：{}", backup_dir.display()));
            return Err(format!("{error}（部分旧文件被占用未能自动回迁，已保留备份目录 {}）", backup_dir.display()));
        }
        return Err(error);
    }
    let _ = safe_remove_tree(&stage_dir, install_dir);
    Ok(())
}
