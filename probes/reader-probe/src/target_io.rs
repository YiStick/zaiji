// 独立探针的客户端可执行名白名单、Windows 路径前缀归一化与防重解析点原子输出辅助。
use std::fs;
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};

const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;

/// 判定可执行文件名是否为受支持的桌面版阴阳师客户端（`onmyoji.exe` 或 `onmyoji_future.exe`）。
pub(crate) fn is_supported_game_exe(exe_name: &str) -> bool {
    exe_name.eq_ignore_ascii_case("onmyoji.exe")
        || exe_name.eq_ignore_ascii_case("onmyoji_future.exe")
}

/// 剥离 Windows 扩展盘符前缀（`\\?\` 或内核 `\??\`）并统一反斜杠分隔符，保留 UNC 路径完整性。
pub(crate) fn normalize_win_path(raw: &str) -> String {
    let stripped = if raw.len() >= 8
        && (raw[..8].eq_ignore_ascii_case(r"\\?\UNC\")
            || raw[..8].eq_ignore_ascii_case(r"\??\UNC\"))
    {
        raw
    } else {
        raw.strip_prefix(r"\\?\")
            .or_else(|| raw.strip_prefix(r"\??\"))
            .unwrap_or(raw)
    };
    stripped.replace('/', "\\")
}

/// 解析输出目标路径（优先采用 `--out`，否则写入程序同级目录）。
pub(crate) fn resolve_output_path(explicit_out: Option<&str>) -> Result<PathBuf, String> {
    if let Some(raw) = explicit_out {
        return Ok(PathBuf::from(raw));
    }
    let executable =
        std::env::current_exe().map_err(|error| format!("无法定位诊断程序：{error}"))?;
    let directory = executable.parent().ok_or("诊断程序缺少有效目录")?;
    Ok(directory.join("memory-probe-result.txt"))
}

/// 校验输出路径及父目录非重解析点后，经同目录临时文件原子落盘并在失败时清理临时文件。
pub(crate) fn safe_write_probe_output(output: &Path, text: &str) -> Result<(), String> {
    let parent = output.parent().ok_or("诊断输出路径缺少有效父目录")?;
    let parent_meta = fs::symlink_metadata(parent).map_err(|e| format!("诊断输出目录无效：{e}"))?;
    if !parent_meta.is_dir() || (parent_meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0
    {
        return Err("诊断输出目录必须是普通实体目录，拒绝重解析点".into());
    }
    if let Ok(existing) = fs::symlink_metadata(output) {
        if !existing.is_file() || (existing.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return Err("诊断输出目标不能是目录或符号链接".into());
        }
    }
    let name = output
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or("诊断输出文件名无效")?;
    let tmp = parent.join(format!("{name}.{}.tmp", std::process::id()));
    fs::write(&tmp, text).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("无法写入诊断临时文件：{e}")
    })?;
    fs::rename(&tmp, output).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("无法替换诊断结果文件：{e}")
    })
}

#[cfg(test)]
mod tests {
    use super::{is_supported_game_exe, normalize_win_path};

    #[test]
    fn supports_dual_executables_and_normalizes_nt_prefixes() {
        assert!(is_supported_game_exe("onmyoji.exe"));
        assert!(is_supported_game_exe("ONMYOJI_FUTURE.EXE"));
        assert!(!is_supported_game_exe("notepad.exe"));
        assert_eq!(
            normalize_win_path(r"\??\D:\Games\Onmyoji/bin/onmyoji_future.exe"),
            r"D:\Games\Onmyoji\bin\onmyoji_future.exe"
        );
        assert_eq!(
            normalize_win_path(r"\\?\C:\Onmyoji\bin\onmyoji.exe"),
            r"C:\Onmyoji\bin\onmyoji.exe"
        );
    }
}
