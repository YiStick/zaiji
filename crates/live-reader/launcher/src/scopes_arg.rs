// 解析可选的 --scopes 命令行参数并写入单次局部采集请求文件。
use crate::data_directory::safe_write_file;
use std::os::windows::fs::MetadataExt;
use std::path::Path;

/// 允许的 8 大只读数据采集域（与客户端及嵌入式 Python 探针严格对齐）。
pub(crate) const ALLOWED_SCOPES: [&str; 8] = [
    "profile",
    "resources",
    "shikigami",
    "souls",
    "presets",
    "realm",
    "cosmetics",
    "activity",
];

// 从命令行参数提取并移除 `--scopes <逗号分隔列表>`，未指定时返回 Ok(None)。
pub(crate) fn parse(args: &mut Vec<String>) -> Result<Option<Vec<String>>, String> {
    let Some(index) = args.iter().position(|item| item == "--scopes") else {
        return Ok(None);
    };
    if index + 1 >= args.len() {
        return Err("--scopes 缺少数据域列表参数".into());
    }
    let raw_csv = args.remove(index + 1);
    args.remove(index);
    let mut normalized: Vec<String> = Vec::new();
    for part in raw_csv.split(',') {
        let trimmed = part.trim();
        if trimmed.is_empty() {
            continue;
        }
        if !ALLOWED_SCOPES.contains(&trimmed) {
            return Err(format!("不支持的读取数据域：{trimmed}"));
        }
        if !normalized.iter().any(|existing| existing == trimmed) {
            normalized.push(trimmed.to_owned());
        }
    }
    if normalized.is_empty() {
        return Err("--scopes 不能为空".into());
    }
    if normalized.len() == ALLOWED_SCOPES.len() {
        return Ok(None);
    }
    Ok(Some(normalized))
}

// 当命令行显式传入 `--scopes` 时写入 `scopes-{pid}.json`；仅在运行完整资产读取组件且未传 `--scopes` 时清理残留局部文件，
// 避免并发执行的定位或身份探针误删进行中的局部读取请求。
pub(crate) fn write_if_present(
    root: &Path,
    pid: u32,
    agent_path: &Path,
    scopes: Option<&[String]>,
) -> Result<(), String> {
    let target = root.join(format!("scopes-{pid}.json"));
    let Some(list) = scopes else {
        let is_live_agent = agent_path
            .file_stem()
            .and_then(|s| s.to_str())
            .is_some_and(|s| s.to_ascii_lowercase().starts_with("zaiji_live_agent"));
        if is_live_agent {
            if let Ok(meta) = std::fs::symlink_metadata(&target) {
                if meta.is_file() && (meta.file_attributes() & 0x400) == 0 {
                    let _ = std::fs::remove_file(&target);
                }
            }
        }
        return Ok(());
    };
    let q = char::from(34);
    let quoted: Vec<String> = list.iter().map(|s| format!("{q}{s}{q}")).collect();
    let json = format!("{{{q}pid{q}:{pid},{q}scopes{q}:[{}]}}", quoted.join(","));
    safe_write_file(&target, json.as_bytes()).map_err(|err| format!("写入局部读取请求失败：{err}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_scopes_and_rejects_unknown() {
        let mut args = vec![
            "zaiji-live-launcher".into(),
            "1001".into(),
            "agent.dll".into(),
            "--scopes".into(),
            "souls,resources,souls".into(),
        ];
        let parsed = parse(&mut args).expect("valid scopes");
        assert_eq!(
            parsed,
            Some(vec!["souls".to_string(), "resources".to_string()])
        );
        assert_eq!(args.len(), 3);

        let mut bad = vec!["launcher".into(), "--scopes".into(), "hack".into()];
        assert!(parse(&mut bad).is_err());
    }

    #[test]
    fn cleans_stale_scopes_only_for_live_agent_and_preserves_for_location_agent() {
        let dir = std::env::temp_dir().join(format!("zaiji-scopes-test-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let pid = 42424u32;
        let scopes = vec!["souls".to_string()];
        write_if_present(
            &dir,
            pid,
            Path::new("zaiji_live_agent_v1.dll"),
            Some(&scopes),
        )
        .unwrap();
        let file = dir.join(format!("scopes-{pid}.json"));
        assert!(file.is_file());
        // 定位或身份探针未传 --scopes 时不得删除正在读取的 scopes 文件。
        write_if_present(&dir, pid, Path::new("zaiji_location_agent_v1.dll"), None).unwrap();
        assert!(file.is_file());
        // 完整资产探针全量模式（scopes=None）应清理残留局部文件。
        write_if_present(&dir, pid, Path::new("zaiji_live_agent_v1.dll"), None).unwrap();
        assert!(!file.exists());
        let _ = std::fs::remove_dir(&dir);
    }
}
