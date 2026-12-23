//! 安装目录同卷两阶段原子替换、异常回滚、残留备份安全清理与 HKCU 版本号同步。

use super::{
    manifest::{DeltaOpKind, DeltaPackage},
    manifest_validate::validate_install_rel_path,
};
use crate::protocol_utils::is_symlink_or_reparse;
use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

const STAGE_PREFIX: &str = ".update-stage-";
const BACKUP_PREFIX: &str = ".update-backup-";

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

/// 将已校验的产出目录原子提交至安装目录：同卷暂存 → 备份旧文件 → 替换新文件；任一步失败全量回滚。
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
    fs::create_dir_all(&stage_dir).map_err(|e| format!("无法在安装目录创建同卷暂存区：{e}"))?;

    // 第一阶段：跨卷安全复制到安装目录同卷 `.update-stage-*`，未成功前绝不触碰线上文件。
    let mut ops_rel: Vec<(PathBuf, DeltaOpKind)> = Vec::with_capacity(delta.files.len());
    for op in &delta.files {
        let rel = validate_install_rel_path(&op.path)?;
        ensure_no_reparse_in_tree(install_dir, &install_dir.join(&rel))?;
        if op.op != DeltaOpKind::Delete {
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
        }
        ops_rel.push((rel, op.op));
    }

    if let Err(e) = fs::create_dir_all(&backup_dir) {
        let _ = safe_remove_tree(&stage_dir, install_dir);
        return Err(format!("无法创建旧版本备份目录：{e}"));
    }

    // 第二阶段：同卷原子重命名（Windows 允许同卷重命名运行中的 Zaiji.exe）；出错立即全量回滚。
    let mut backed_up: Vec<PathBuf> = Vec::new();
    let mut placed_new: Vec<PathBuf> = Vec::new();
    let swap_result: Result<(), String> = (|| {
        for (rel, _) in &ops_rel {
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
        for (rel, kind) in &ops_rel {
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
        for rel in placed_new.iter().rev() {
            let _ = fs::remove_file(install_dir.join(rel));
        }
        for rel in backed_up.iter().rev() {
            let _ = fs::rename(backup_dir.join(rel), install_dir.join(rel));
        }
        let _ = safe_remove_tree(&stage_dir, install_dir);
        let _ = safe_remove_tree(&backup_dir, install_dir);
        return Err(error);
    }

    let _ = safe_remove_tree(&stage_dir, install_dir);
    Ok(())
}

/// 启动期安全清理上次增量更新遗留的 `.update-backup-*` 与 `.update-stage-*` 目录（绝不穿透联接）。
pub(crate) fn cleanup_stale_backups(install_dir: &Path) {
    let Ok(entries) = fs::read_dir(install_dir) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(text) = name.to_str() else { continue };
        if text.starts_with(BACKUP_PREFIX) || text.starts_with(STAGE_PREFIX) {
            let _ = safe_remove_tree(&entry.path(), install_dir);
        }
    }
}

/// 启动期安全清理上次整包/增量更新遗留的 `updater-staging/job-*` 临时目录，避免磁盘残留大文件。
pub(crate) fn cleanup_stale_staging(local_data_dir: &Path) {
    let staging = local_data_dir.join("updater-staging");
    let Ok(entries) = fs::read_dir(&staging) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        if name.to_str().is_some_and(|text| text.starts_with("job-")) {
            let _ = safe_remove_tree(&entry.path(), &staging);
        }
    }
}
