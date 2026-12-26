//! 安装目录同卷两阶段原子替换与落位前二次哈希核验（回滚与残留清理见 `install_rollback`）。

#[path = "install_rollback.rs"]
mod rollback;

use rollback::{BACKUP_PREFIX, STAGE_PREFIX};
pub(crate) use rollback::{cleanup_stale_backups, cleanup_stale_staging, rollback_failed_swap};

use super::{
    manifest::{DeltaOpKind, DeltaPackage},
    manifest_validate::validate_install_rel_path,
};
use crate::{pet_model_archive::sha256_file, protocol_utils::is_symlink_or_reparse};
use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

/// 检查目标目录及其到 `root` 之间的所有祖先均不是 NTFS 重解析点或符号链接。
fn ensure_no_reparse_in_tree(root: &Path, target: &Path) -> Result<(), String> {
    if let Ok(meta) = fs::symlink_metadata(root)
        && is_symlink_or_reparse(&meta)
    {
        return Err("安装目录本身为重解析点/联接，拒绝执行增量原地替换。".into());
    }
    let mut cur = Some(target);
    while let Some(path) = cur {
        if path == root {
            break;
        }
        if let Ok(meta) = fs::symlink_metadata(path)
            && is_symlink_or_reparse(&meta)
        {
            return Err(format!("检测到受禁重解析点，中止替换：{}", path.display()));
        }
        cur = path.parent();
    }
    Ok(())
}

/// 探测安装目录当前进程是否具备创建/重命名写权限（绝不留下探测残留）。
pub(crate) fn probe_install_dir_writable(install_dir: &Path) -> bool {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let probe = install_dir.join(format!(".update-probe-{}-{stamp}", std::process::id()));
    match fs::File::create(&probe) {
        Ok(file) => {
            drop(file);
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

/// 将已校验的产出目录原子提交至安装目录：受保护同卷暂存 → 二次哈希核验 → 备份旧文件 → 替换新文件。
pub(crate) fn commit_install_dir_swap(
    install_dir: &Path,
    delta: &DeltaPackage,
    output_dir: &Path,
) -> Result<(), String> {
    ensure_no_reparse_in_tree(install_dir, install_dir)?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let stage_dir = install_dir.join(format!("{STAGE_PREFIX}{stamp}"));
    let backup_dir = install_dir.join(format!("{BACKUP_PREFIX}{stamp}"));
    crate::win_security::ensure_admin_locked_dir(&stage_dir, false)
        .map_err(|e| format!("无法在安装目录创建受保护同卷暂存区：{e}"))?;

    // 第一阶段：跨卷复制到受管理员独占 DACL 保护的 `.update-stage-*`，未核验前绝不触碰线上文件。
    let mut ops_rel: Vec<(PathBuf, DeltaOpKind, Option<String>)> =
        Vec::with_capacity(delta.files.len());
    for op in &delta.files {
        let rel = validate_install_rel_path(&op.path)?;
        ensure_no_reparse_in_tree(install_dir, &install_dir.join(&rel))?;
        if op.op != DeltaOpKind::Delete {
            let expected_sha = op
                .target_sha256
                .as_ref()
                .ok_or_else(|| format!("增量项缺少目标哈希：{}", op.path))?
                .clone();
            let src = output_dir.join(&rel);
            let dst = stage_dir.join(&rel);
            if let Some(parent) = dst.parent()
                && let Err(e) = fs::create_dir_all(parent)
            {
                let _ = safe_remove_tree(&stage_dir, install_dir);
                return Err(format!("创建同卷暂存子目录失败：{e}"));
            }
            if let Err(e) = fs::copy(&src, &dst) {
                let _ = safe_remove_tree(&stage_dir, install_dir);
                return Err(format!(
                    "复制更新文件至安装目录同卷失败（{}）：{e}",
                    op.path
                ));
            }
            ops_rel.push((rel, op.op, Some(expected_sha)));
        } else {
            ops_rel.push((rel, op.op, None));
        }
    }

    // 落位前二次校验：在受管理员 DACL 保护的同卷暂存目录内逐文件复核非重解析点与目标 SHA-256。
    for (rel, kind, expected_sha) in &ops_rel {
        if *kind == DeltaOpKind::Delete {
            continue;
        }
        let staged = stage_dir.join(rel);
        let valid_file =
            fs::symlink_metadata(&staged).is_ok_and(|m| m.is_file() && !is_symlink_or_reparse(&m));
        if !valid_file {
            let _ = safe_remove_tree(&stage_dir, install_dir);
            return Err(format!(
                "同卷暂存文件状态异常（{}），已中止更新。",
                rel.display()
            ));
        }
        let actual_sha = match sha256_file(&staged) {
            Ok(sha) => sha,
            Err(e) => {
                let _ = safe_remove_tree(&stage_dir, install_dir);
                return Err(format!("复核暂存文件哈希失败（{}）：{e}", rel.display()));
            }
        };
        if expected_sha
            .as_deref()
            .is_none_or(|exp| !actual_sha.eq_ignore_ascii_case(exp))
        {
            let _ = safe_remove_tree(&stage_dir, install_dir);
            return Err(format!(
                "同卷暂存文件落位前二次 SHA-256 校验失配（{}），已中止替换。",
                rel.display()
            ));
        }
    }

    if let Err(e) = crate::win_security::ensure_admin_locked_dir(&backup_dir, false) {
        let _ = safe_remove_tree(&stage_dir, install_dir);
        return Err(format!("无法创建受保护旧版本备份目录：{e}"));
    }

    // 第二阶段：同卷原子重命名（Windows 允许同卷重命名运行中的 Zaiji.exe）；出错立即全量回滚。
    let mut backed_up: Vec<PathBuf> = Vec::new();
    let mut placed_new: Vec<PathBuf> = Vec::new();
    let swap_result: Result<(), String> = (|| {
        for (rel, _, _) in &ops_rel {
            ensure_no_reparse_in_tree(install_dir, &install_dir.join(rel))?;
            let live = install_dir.join(rel);
            if live.exists() {
                let bak = backup_dir.join(rel);
                if let Some(parent) = bak.parent() {
                    fs::create_dir_all(parent).map_err(|e| format!("创建备份子目录失败：{e}"))?;
                }
                fs::rename(&live, &bak)
                    .map_err(|e| format!("移出旧文件失败（{}）：{e}", rel.display()))?;
                backed_up.push(rel.clone());
            }
        }
        for (rel, kind, _) in &ops_rel {
            if *kind == DeltaOpKind::Delete {
                continue;
            }
            let staged = stage_dir.join(rel);
            let live = install_dir.join(rel);
            if let Some(parent) = live.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("创建目标子目录失败：{e}"))?;
            }
            fs::rename(&staged, &live)
                .map_err(|e| format!("写入新文件失败（{}）：{e}", rel.display()))?;
            placed_new.push(rel.clone());
        }
        Ok(())
    })();

    if let Err(error) = swap_result {
        if !rollback_failed_swap(
            install_dir,
            &stage_dir,
            &backup_dir,
            &placed_new,
            &backed_up,
        ) {
            crate::diagnostics::backend_log::error(
                "storage",
                &format!(
                    "增量更新回滚时部分旧文件被占用未能自动恢复，已保留备份目录：{}",
                    backup_dir.display()
                ),
            );
            return Err(format!(
                "{error}（部分旧文件被占用未能自动回迁，已保留备份目录 {}）",
                backup_dir.display()
            ));
        }
        return Err(error);
    }

    let _ = safe_remove_tree(&stage_dir, install_dir);
    Ok(())
}
