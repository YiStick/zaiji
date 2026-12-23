// 读取结果与进度目录校验：拒绝重解析点（含全祖先链）、UNC 路径、盘符根及系统受保护目录，防止提权写入越界。
use std::{
    env, fs,
    io::Write,
    os::windows::fs::MetadataExt,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

/// Windows 重解析点属性位（`FILE_ATTRIBUTE_REPARSE_POINT`）。
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;

/// 剥离 Windows 扩展路径前缀，返回可供常规 API 与 Python 2.7 使用的规范路径。
fn strip_extended_prefix(path: &Path) -> PathBuf {
    let raw = path.to_string_lossy();
    if let Some(stripped) = raw.strip_prefix(r"\\?\") {
        PathBuf::from(stripped)
    } else {
        path.to_path_buf()
    }
}

/// 校验目录为已存在的绝对本地实体目录，全祖先链无重解析点且不位于系统关键目录内，返回规范化路径。
pub(crate) fn validate_output_dir(dir: &Path) -> Result<PathBuf, String> {
    let raw = dir.to_string_lossy();
    let lower_raw = raw.to_ascii_lowercase();
    if lower_raw.starts_with(r"\\?\unc\") {
        return Err("读取结果目录不支持网络 UNC 路径".into());
    }
    let normalized_input = strip_extended_prefix(dir);
    let check_raw = normalized_input.to_string_lossy();
    if check_raw.starts_with(r"\\") || check_raw.starts_with("//") {
        return Err("读取结果目录不支持网络 UNC 路径".into());
    }
    let trimmed = check_raw.trim_end_matches(['\\', '/']);
    if !normalized_input.is_absolute() || trimmed.len() <= 3 {
        return Err("读取结果目录无效".into());
    }
    for ancestor in normalized_input.ancestors() {
        let s = ancestor.to_string_lossy();
        if s.trim_end_matches(['\\', '/']).len() <= 3 {
            break;
        }
        let meta = fs::symlink_metadata(ancestor).map_err(|_| "读取结果目录无效".to_string())?;
        if (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return Err("读取结果目录及其祖先路径拒绝符号链接或重解析点".into());
        }
    }
    let meta =
        fs::symlink_metadata(&normalized_input).map_err(|_| "读取结果目录无效".to_string())?;
    if !meta.is_dir() || (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        return Err("读取结果目录必须是实体目录，拒绝符号链接或重解析点".into());
    }
    let canonical =
        fs::canonicalize(&normalized_input).map_err(|_| "读取结果目录无效".to_string())?;
    let canon_str = canonical.to_string_lossy();
    if canon_str.starts_with(r"\\?\UNC\") {
        return Err("读取结果目录不支持网络 UNC 路径".into());
    }
    let normalized = canon_str.trim_start_matches(r"\\?\").to_ascii_lowercase();
    for env_key in ["SystemRoot", "WINDIR", "ProgramFiles", "ProgramFiles(x86)"] {
        if let Some(sys_dir) = env::var_os(env_key) {
            let sys_norm = PathBuf::from(sys_dir)
                .to_string_lossy()
                .trim_end_matches(['\\', '/'])
                .to_ascii_lowercase();
            if !sys_norm.is_empty()
                && (normalized == sys_norm || normalized.starts_with(&format!("{sys_norm}\\")))
            {
                return Err("读取结果目录不能指向系统受保护目录".into());
            }
        }
    }
    Ok(strip_extended_prefix(&canonical))
}

/// 在已核验的实体目录内以防符号链接原子写入文件（先校验目标非链接，再 `create_new` 临时文件替换）。
pub(crate) fn safe_write_file(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Ok(meta) = fs::symlink_metadata(path) {
        if meta.is_dir() || (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return Err("拒绝覆盖符号链接或目录目标".into());
        }
    }
    let parent = path.parent().ok_or("目标文件路径无效")?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let tmp_name = format!(".zaiji-tmp-{}-{stamp}.part", std::process::id());
    let tmp_path = parent.join(tmp_name);
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&tmp_path)
        .map_err(|e| format!("创建临时输出文件失败：{e}"))?;
    if let Err(e) = file.write_all(bytes) {
        drop(file);
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("写入临时输出文件失败：{e}"));
    }
    drop(file);
    if let Err(e) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("原子提交输出文件失败：{e}"));
    }
    Ok(())
}

// args 为含程序名的参数，按位置无关方式提取 `--data-dir <目录>`，返回经安全校验的绝对实体目录。
pub(crate) fn parse(args: &mut Vec<String>) -> Result<PathBuf, String> {
    // root 不从固定盘符、游戏环境变量或安装位置推断。
    let root = if let Some(index) = args.iter().position(|arg| arg == "--data-dir") {
        if index + 1 >= args.len() {
            return Err("--data-dir 缺少目录参数".into());
        }
        let directory = PathBuf::from(args.remove(index + 1));
        args.remove(index);
        directory
    } else {
        env::current_dir().map_err(|e| e.to_string())?
    };
    validate_output_dir(&root)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_data_dir_regardless_of_trailing_options_and_extended_prefix() {
        let dir = env::temp_dir().join(format!("zaiji-datadir-test-{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let extended = format!(r"\\?\{}", dir.display());
        let mut args = vec![
            "zaiji-live-launcher".into(),
            "1234".into(),
            "agent.dll".into(),
            "--data-dir".into(),
            extended,
            "--expected-created".into(),
            "99".into(),
            "--expected-image".into(),
            r"C:\game\bin\onmyoji.exe".into(),
        ];
        let parsed = parse(&mut args).expect("应接受扩展前缀与后续标志共存");
        assert!(parsed.is_dir());
        assert_eq!(args.len(), 7);
        assert!(validate_output_dir(Path::new(r"\\server\share")).is_err());
        assert!(validate_output_dir(Path::new(r"\\?\UNC\server\share")).is_err());
        let _ = fs::remove_dir(&dir);
    }
}
