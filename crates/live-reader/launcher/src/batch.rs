// 一次授权后按完整三元组身份顺序调用读取桥接，并在钉死目录内通过安全原子文件报告各进程状态。
use crate::bridge::run;
use crate::data_directory::{safe_write_in_pinned, validate_and_pin_output_dir};
use crate::pinned_dir::PinnedDir;
use crate::scopes_arg::clean_stale_if_live_agent;
use crate::validate::{AllowedTargetKind, TargetExpectation};
use std::{
    collections::HashSet,
    fs::{self, OpenOptions},
    io::Read,
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::Path,
};

/// 单个批量读取目标进程的完整三元组身份清单项。
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct BatchTargetSpec {
    pub(crate) pid: u32,
    pub(crate) created: u64,
    pub(crate) image: String,
}

/// Windows 重解析点属性位（`FILE_ATTRIBUTE_REPARSE_POINT`）。
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
/// 仅允许只读共享（`FILE_SHARE_READ`），防止读取清单时被篡改。
const FILE_SHARE_READ_ONLY: u32 = 1;
/// 批量目标清单最大允许字节数（256 KiB）与最大目标进程数（64）。
const MAX_TARGETS_FILE_BYTES: u64 = 256 * 1024;
const MAX_BATCH_TARGETS: usize = 64;

/// 以只读锁句柄读取并校验 `--targets-file` JSON 三元组清单。
pub(crate) fn load_batch_targets_file(path: &Path) -> Result<Vec<BatchTargetSpec>, String> {
    let meta = fs::symlink_metadata(path).map_err(|e| format!("批量目标清单无效：{e}"))?;
    if !meta.is_file() || (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        return Err("批量目标清单必须是普通实体文件，拒绝符号链接或重解析点".into());
    }
    let locked = OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ_ONLY)
        .open(path)
        .map_err(|e| format!("打开批量目标清单失败：{e}"))?;
    let len = locked
        .metadata()
        .map_err(|e| format!("读取批量目标清单元信息失败：{e}"))?
        .len();
    if len == 0 || len > MAX_TARGETS_FILE_BYTES {
        return Err("批量目标清单体积异常".into());
    }
    let mut buf = Vec::with_capacity(len as usize);
    (&locked)
        .take(MAX_TARGETS_FILE_BYTES + 1)
        .read_to_end(&mut buf)
        .map_err(|e| format!("读取批量目标清单失败：{e}"))?;
    parse_batch_targets_json(&buf)
}

/// 解析 JSON 数组形式的批量三元组清单（强制包含非空 `image` 与正数 `created`）。
pub(crate) fn parse_batch_targets_json(bytes: &[u8]) -> Result<Vec<BatchTargetSpec>, String> {
    let raw: serde_json::Value =
        serde_json::from_slice(bytes).map_err(|e| format!("批量目标清单 JSON 格式无效：{e}"))?;
    let Some(items) = raw.as_array() else {
        return Err("批量目标清单根结构必须是数组".into());
    };
    if items.is_empty() || items.len() > MAX_BATCH_TARGETS {
        return Err("批量目标数量超出 1..=64 允许范围".into());
    }
    let mut seen = HashSet::with_capacity(items.len());
    let mut specs = Vec::with_capacity(items.len());
    for item in items {
        let Some(pid_u64) = item.get("pid").and_then(serde_json::Value::as_u64) else {
            return Err("批量目标项缺少有效 pid".into());
        };
        let pid = u32::try_from(pid_u64).map_err(|_| "批量目标 pid 超出 u32 范围")?;
        if !seen.insert(pid) {
            return Err("批量目标清单存在重复 pid".into());
        }
        let Some(created) = item.get("created").and_then(serde_json::Value::as_u64) else {
            return Err("批量目标项缺少有效 created 时间戳".into());
        };
        let Some(image) = item.get("image").and_then(serde_json::Value::as_str) else {
            return Err("批量目标项缺少有效 image 路径".into());
        };
        let trimmed_image = image.trim();
        if created == 0 || trimmed_image.is_empty() {
            return Err("批量目标项 created 或 image 不能为空".into());
        }
        specs.push(BatchTargetSpec {
            pid,
            created,
            image: trimmed_image.to_owned(),
        });
    }
    Ok(specs)
}

// 执行批量任务；每个目标进程均携带完整 (pid, created, image) 三元组进行句柄身份核验。
pub(crate) fn run_batch(
    dll: &Path,
    directory: &Path,
    targets: &[BatchTargetSpec],
    expected_kind: AllowedTargetKind,
    root: &PinnedDir,
) -> Result<(), String> {
    if targets.is_empty() {
        return Err("批量任务参数无效".into());
    }
    let pinned_progress = validate_and_pin_output_dir(directory)?;
    for spec in targets {
        let pid = spec.pid;
        clean_stale_if_live_agent(root, pid, dll);
        safe_write_in_pinned(&pinned_progress, &format!("{pid}.start"), b"")
            .map_err(|error| format!("无法写入读取进度：{error}"))?;
        let target = TargetExpectation {
            kind: expected_kind,
            created: Some(spec.created),
            image: Some(spec.image.as_str()),
        };
        // SAFETY: dll、完整三元组 target 与已钉死句柄的实体目录 root 在桥接调用期间全程有效。
        let result = unsafe { run(pid, dll, &target, root.path()) };
        let status = match result {
            Ok(()) => serde_json::json!({"ok": true, "error": null}),
            Err(error) => serde_json::json!({"ok": false, "error": error}),
        };
        safe_write_in_pinned(
            &pinned_progress,
            &format!("{pid}.done"),
            status.to_string().as_bytes(),
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::parse_batch_targets_json;

    #[test]
    fn validates_triple_fields_and_rejects_duplicate_or_missing_identity() {
        let ok = parse_batch_targets_json(
            br#"[{"pid":101,"created":999,"image":"D:\\Onmyoji\\bin\\onmyoji.exe"}]"#,
        )
        .unwrap();
        assert_eq!(ok.len(), 1);
        assert_eq!(ok[0].pid, 101);
        assert!(parse_batch_targets_json(b"[]").is_err());
        assert!(parse_batch_targets_json(br#"[{"pid":101}]"#).is_err());
        assert!(parse_batch_targets_json(
            br#"[{"pid":1,"created":9,"image":"a"},{"pid":1,"created":9,"image":"a"}]"#
        )
        .is_err());
    }
}
