//! 残缺实例壳层非破坏性修复：补建缺失共享联接、顶层配置与就绪标记，保护已有 `Documents` 数据。

use crate::{
    multi_account_environment::private_directory_labeled, multi_launch::check_root,
    multi_resources::SHARED, storage::reparse_guard::is_forbidden_reparse,
};
use serde::Serialize;
use std::{fs, io::ErrorKind, os::windows::fs::MetadataExt, path::Path};

/// 顶层共享安装目录清单，与 `multi_instance::prepare_at` 保持严格一致。
const TOP_LEVEL_SHARED: [&str; 6] = ["bin", "bin_patch", "res", "thd", "thdext1", "zipres"];
/// Windows 重解析点文件属性位（`FILE_ATTRIBUTE_REPARSE_POINT`）。
const REPARSE_POINT: u32 = 0x400;

/// 一次实例壳层修复的诚实执行明细，便于宿主日志与界面反馈。
#[derive(Clone, Debug, Default, Serialize)]
pub struct InstanceRepairReport {
    /// 本次新补建的 NTFS Junction 相对路径清单。
    pub created_junctions: Vec<String>,
    /// 遇既有实体目录而主动跳过、保留原数据的相对路径清单。
    pub skipped_existing_dirs: Vec<String>,
    /// 本次补拷的缺失顶层普通文件数量。
    pub copied_files: usize,
    /// 本次是否补回了 `.pinganchong-ready` / `.resource-links-v2` 标记。
    pub marker_restored: bool,
}

/// 缺失时建立单个 NTFS 联接；若已是合法联接则核验指向，若已存在实体目录则跳过并保留原数据。
fn ensure_junction_non_destructive(
    source: &Path,
    target: &Path,
    label: &str,
    report: &mut InstanceRepairReport,
) -> Result<(), String> {
    if !source.is_dir() {
        return Ok(());
    }
    match fs::symlink_metadata(target) {
        Err(error) if error.kind() == ErrorKind::NotFound => {
            junction::create(source, target)
                .map_err(|error| format!("无法补建共享联接 {label}：{error}"))?;
            report.created_junctions.push(label.to_owned());
            Ok(())
        }
        Err(error) => Err(format!("无法检查实例目录 {label}：{error}")),
        Ok(meta) if (meta.file_attributes() & REPARSE_POINT) != 0 => {
            if fs::canonicalize(target).map_err(|error| error.to_string())?
                != fs::canonicalize(source).map_err(|error| error.to_string())?
            {
                return Err(format!(
                    "实例联接 {label} 指向其他游戏安装目录，已停止修复。"
                ));
            }
            Ok(())
        }
        Ok(meta) if meta.is_dir() => {
            report.skipped_existing_dirs.push(label.to_owned());
            Ok(())
        }
        Ok(_) => Err(format!("实例位置 {label} 存在非目录文件，已停止修复。")),
    }
}

/// 对已核实的游戏根目录与残缺实例目录执行非破坏性壳层修复（保护已有 `Documents` 数据）。
pub(crate) fn repair_verified_instance_shell(
    game_root: &Path,
    instance: &Path,
) -> Result<InstanceRepairReport, String> {
    private_directory_labeled(instance, "游戏实例目录")?;
    let documents = instance.join("Documents");
    private_directory_labeled(&documents, "游戏实例数据目录")?;
    let mut report = InstanceRepairReport::default();

    for name in TOP_LEVEL_SHARED {
        ensure_junction_non_destructive(
            &game_root.join(name),
            &instance.join(name),
            name,
            &mut report,
        )?;
    }
    for name in SHARED {
        let source = game_root.join("Documents").join(name);
        let target = documents.join(name);
        let label = format!("Documents/{name}");
        ensure_junction_non_destructive(&source, &target, &label, &mut report)?;
    }
    for entry in fs::read_dir(game_root).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let file_type = entry.file_type().map_err(|error| error.to_string())?;
        let name = entry.file_name();
        if !file_type.is_file()
            || name
                .to_string_lossy()
                .eq_ignore_ascii_case("cefclient_log.txt")
        {
            continue;
        }
        let destination = instance.join(&name);
        match fs::symlink_metadata(&destination) {
            Ok(meta) if meta.is_file() && !is_forbidden_reparse(&destination, &meta) => continue,
            Ok(meta) if is_forbidden_reparse(&destination, &meta) => {
                // 先摘除悬空或异常符号链接/重解析点外壳，严禁通过悬空链接跟随写外部文件。
                let res = if (meta.file_attributes() & 0x10) != 0 {
                    fs::remove_dir(&destination)
                } else {
                    fs::remove_file(&destination)
                };
                res.map_err(|error| {
                    format!("无法清理实例异常链接 {}：{error}", name.to_string_lossy())
                })?;
            }
            Ok(_) => {
                return Err(format!(
                    "实例顶层文件位置存在同名目录 {}，已停止修复。",
                    name.to_string_lossy()
                ));
            }
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            Err(error) => {
                return Err(format!(
                    "无法检查实例顶层文件 {}：{error}",
                    name.to_string_lossy()
                ));
            }
        }
        fs::copy(entry.path(), &destination)
            .map_err(|error| format!("无法补拷实例顶层文件 {}：{error}", name.to_string_lossy()))?;
        report.copied_files += 1;
    }
    for marker_name in [".resource-links-v2", ".pinganchong-ready"] {
        let marker = instance.join(marker_name);
        if !marker.is_file() {
            fs::write(&marker, b"1")
                .map_err(|error| format!("无法写入实例标记 {marker_name}：{error}"))?;
            report.marker_restored = true;
        }
    }
    Ok(report)
}

/// 对残缺实例目录执行非破坏性壳层修复（绝不删除既有实体目录或覆盖 `Documents` 下的游戏记录）。
pub fn repair_instance_shell(
    root: &Path,
    instance: &Path,
    is_running: bool,
) -> Result<InstanceRepairReport, String> {
    let _ = is_running;
    let game_root = check_root(root)?;
    repair_verified_instance_shell(&game_root, instance)
}

#[cfg(test)]
#[path = "multi_instance_repair_tests.rs"]
mod tests;
