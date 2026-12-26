// 解析可选的 --scopes 命令行参数并在已钉死句柄的目录内安全写入或清理局部采集请求文件。
use crate::data_directory::safe_write_in_pinned;
use crate::pinned_dir::PinnedDir;
use std::os::windows::{ffi::OsStrExt, fs::MetadataExt};
use std::path::Path;
use std::ptr;
use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
use windows_sys::Win32::Storage::FileSystem::{
    CreateFileW, GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_DIRECTORY,
    FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_OPEN_REPARSE_POINT, FILE_READ_ATTRIBUTES,
    FILE_SHARE_DELETE, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
};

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

/// 以 `FILE_FLAG_OPEN_REPARSE_POINT` 核实目标确为普通非重解析点文件后再移除残留请求文件。
fn remove_plain_file_if_present(target: &Path) {
    let Ok(meta) = std::fs::symlink_metadata(target) else {
        return;
    };
    if !meta.is_file() || (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        return;
    }
    let wide: Vec<u16> = target.as_os_str().encode_wide().chain(Some(0)).collect();
    // SAFETY: `wide` 以 NUL 结尾且显式设置 OPEN_REPARSE_POINT，句柄在核验后立即关闭。
    let handle = unsafe {
        CreateFileW(
            wide.as_ptr(),
            FILE_READ_ATTRIBUTES,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            ptr::null(),
            OPEN_EXISTING,
            FILE_FLAG_OPEN_REPARSE_POINT,
            ptr::null_mut(),
        )
    };
    if handle.is_null() || handle == INVALID_HANDLE_VALUE {
        return;
    }
    // SAFETY: `info` 零初始化，`handle` 为有效打开句柄。
    let is_plain = unsafe {
        let mut info: BY_HANDLE_FILE_INFORMATION = std::mem::zeroed();
        let ok = GetFileInformationByHandle(handle, &mut info);
        CloseHandle(handle);
        ok != 0
            && (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) == 0
            && (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) == 0
    };
    if is_plain {
        let _ = std::fs::remove_file(target);
    }
}

// 当命令行显式传入 `--scopes` 时写入 `scopes-{pid}.json`；仅在运行完整资产读取组件且未传 `--scopes` 时清理残留局部文件。
pub(crate) fn write_if_present(
    root: &PinnedDir,
    pid: u32,
    agent_path: &Path,
    scopes: Option<&[String]>,
) -> Result<(), String> {
    let file_name = format!("scopes-{pid}.json");
    let Some(list) = scopes else {
        let is_live_agent = agent_path
            .file_stem()
            .and_then(|s| s.to_str())
            .is_some_and(|s| s.to_ascii_lowercase().starts_with("zaiji_live_agent"));
        if is_live_agent {
            remove_plain_file_if_present(&root.path().join(&file_name));
        }
        return Ok(());
    };
    let q = '"';
    let quoted: Vec<String> = list.iter().map(|s| format!("{q}{s}{q}")).collect();
    let json = format!("{{{q}pid{q}:{pid},{q}scopes{q}:[{}]}}", quoted.join(","));
    safe_write_in_pinned(root, &file_name, json.as_bytes())
        .map_err(|err| format!("写入局部读取请求失败：{err}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::data_directory::validate_and_pin_output_dir;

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
        let pinned = validate_and_pin_output_dir(&dir).unwrap();
        let pid = 42424u32;
        let scopes = vec!["souls".to_string()];
        write_if_present(
            &pinned,
            pid,
            Path::new("zaiji_live_agent_v1.dll"),
            Some(&scopes),
        )
        .unwrap();
        let file = dir.join(format!("scopes-{pid}.json"));
        assert!(file.is_file());
        write_if_present(&pinned, pid, Path::new("zaiji_location_agent_v1.dll"), None).unwrap();
        assert!(file.is_file());
        write_if_present(&pinned, pid, Path::new("zaiji_live_agent_v1.dll"), None).unwrap();
        assert!(!file.exists());
        drop(pinned);
        let _ = std::fs::remove_dir(&dir);
    }
}
