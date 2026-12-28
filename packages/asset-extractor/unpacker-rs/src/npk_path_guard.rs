//! 静态资源包路径只读打开安全守卫（拦截设备命名空间、UNC 管道、越界跳转、NTFS ADS、DOS 保留设备与符号链接/联接）。

use std::fs::File;
use std::path::Path;

/// 判断单个文件名段是否为 Windows DOS / NT 保留设备节点（含多点扩展名、尾空格/点及 Latin-1 上标数字）。
fn is_dos_reserved_segment(segment: &str) -> bool {
    let stem = segment
        .split('.')
        .next()
        .unwrap_or("")
        .trim_end_matches([' ', '.']);
    if stem.is_empty() {
        return false;
    }
    let upper = stem.to_ascii_uppercase();
    if matches!(
        upper.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$" | "CLOCK$"
    ) {
        return true;
    }
    let Some(rest) = upper
        .strip_prefix("COM")
        .or_else(|| upper.strip_prefix("LPT"))
    else {
        return false;
    };
    matches!(
        rest,
        "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "\u{00B9}" | "\u{00B2}" | "\u{00B3}"
    )
}

/// 统一校验普通 UNC 与扩展 `\\?\UNC\` 路径：要求 `<server>\<share>\<subpath>`，拒绝 `.`/`?` 主机与 `pipe`/`mailslot`/`ipc$` 共享。
fn extract_unc_subpath(unc: &str) -> Result<&str, String> {
    if unc.starts_with('\\') {
        return Err("拒绝读取含空主机段的非法 UNC 路径".to_string());
    }
    let Some((server, after_server)) = unc.split_once('\\') else {
        return Err("拒绝读取不完整的 UNC 路径".to_string());
    };
    if after_server.starts_with('\\') {
        return Err("拒绝读取含空共享名段的非法 UNC 路径".to_string());
    }
    let Some((share, subpath)) = after_server.split_once('\\') else {
        return Err("拒绝读取缺少文件子路径的裸 UNC 共享根".to_string());
    };
    let clean_server = server.trim_end_matches([' ', '.']);
    let clean_share = share.trim_end_matches([' ', '.']);
    if clean_server.is_empty()
        || matches!(server, "." | ".." | "?")
        || clean_server == "?"
        || is_dos_reserved_segment(server)
    {
        return Err("拒绝读取非法主机的 UNC 路径".to_string());
    }
    if clean_share.is_empty()
        || matches!(share, "." | "..")
        || clean_share.eq_ignore_ascii_case("pipe")
        || clean_share.eq_ignore_ascii_case("mailslot")
        || clean_share.eq_ignore_ascii_case("ipc$")
    {
        return Err("拒绝读取 UNC 命名管道或设备共享路径".to_string());
    }
    Ok(subpath)
}

/// 剥离合法盘符、UNC 或带子路径的 Volume GUID 前缀，返回 `(subpath, is_extended, is_rooted)`。
fn strip_allowed_namespace_prefix(norm: &str) -> Result<(&str, bool, bool), String> {
    if matches!(norm, r"\\." | r"\\?" | r"\??")
        || norm.starts_with(r"\\.\")
        || norm.starts_with(r"\??\")
    {
        return Err("拒绝读取设备命名空间静态包路径".to_string());
    }
    if let Some(rest) = norm.strip_prefix(r"\\?\") {
        if matches!(
            rest.as_bytes(),
            [b'A'..=b'Z' | b'a'..=b'z', b':', b'\\', ..]
        ) {
            return Ok((&rest[3..], true, true));
        }
        if rest
            .get(..4)
            .is_some_and(|p| p.eq_ignore_ascii_case(r"UNC\"))
        {
            return Ok((extract_unc_subpath(&rest[4..])?, true, true));
        }
        if rest
            .get(..7)
            .is_some_and(|p| p.eq_ignore_ascii_case("Volume{"))
        {
            if let Some(close_idx) = rest.find('}') {
                if let Some(sub) = rest[close_idx + 1..].strip_prefix('\\') {
                    return Ok((sub, true, true));
                }
            }
        }
        return Err("拒绝读取设备命名空间静态包路径".to_string());
    }
    if let Some(unc) = norm.strip_prefix(r"\\") {
        return Ok((extract_unc_subpath(unc)?, false, true));
    }
    if matches!(norm.as_bytes(), [b'A'..=b'Z' | b'a'..=b'z', b':', ..]) {
        let after_drive = &norm[2..];
        if let Some(rooted) = after_drive.strip_prefix('\\') {
            return Ok((rooted, false, true));
        }
        return Ok((after_drive, false, false));
    }
    Ok((norm, false, norm.starts_with('\\')))
}

/// 校验剥离前缀后的子路径：拦截 ADS `:`、尾斜杠、扩展前缀 `.`/`..`、越过根/共享的 `..`、空终态与 DOS 保留设备段。
fn validate_package_subpath(
    subpath: &str,
    is_extended: bool,
    is_rooted: bool,
) -> Result<(), String> {
    if subpath.contains(':') {
        return Err("拒绝读取含 NTFS 备用数据流（ADS）的静态包路径".to_string());
    }
    if subpath.is_empty() || subpath.ends_with('\\') {
        return Err("静态包路径缺少有效文件名".to_string());
    }
    let mut depth = 0usize;
    let mut ends_with_normal = false;
    for seg in subpath.split('\\').filter(|s| !s.is_empty()) {
        if is_dos_reserved_segment(seg) {
            return Err("拒绝读取 DOS 保留设备节点".to_string());
        }
        if seg == "." {
            if is_extended {
                return Err("拒绝读取含相对段的扩展命名空间路径".to_string());
            }
            ends_with_normal = false;
        } else if seg == ".." {
            if is_extended || (is_rooted && depth == 0) {
                return Err("拒绝读取越出根或共享前缀的上级跳转路径".to_string());
            }
            depth = depth.saturating_sub(1);
            ends_with_normal = false;
        } else if seg.trim_end_matches([' ', '.']).is_empty() {
            return Err("静态包路径包含非法纯点号或空白路径段".to_string());
        } else {
            depth += 1;
            ends_with_normal = true;
        }
    }
    if !ends_with_normal || (is_rooted && depth == 0) {
        return Err("静态包路径未指向有效普通文件".to_string());
    }
    Ok(())
}

/// 拦截 Windows 设备命名空间、越界相对跳转、UNC `pipe`/`ipc$`、NTFS ADS（`:`）与保留设备名。
pub(crate) fn reject_special_package_path(path: &Path) -> Result<(), String> {
    let norm: String = path
        .to_string_lossy()
        .chars()
        .map(|c| if c == '/' { '\\' } else { c })
        .collect();
    if norm.contains('\0') {
        return Err("静态包路径包含非法空字符".to_string());
    }
    let (subpath, is_extended, is_rooted) = strip_allowed_namespace_prefix(&norm)?;
    validate_package_subpath(subpath, is_extended, is_rooted)
}

/// 校验非符号链接/目录联接后以只读模式打开普通静态包文件并返回 `(File, file_len)`。
pub(crate) fn open_verified_regular_package(path: &Path) -> Result<(File, u64), String> {
    reject_special_package_path(path)?;
    let sym_meta =
        std::fs::symlink_metadata(path).map_err(|e| format!("读取静态包路径元信息失败：{e}"))?;
    if sym_meta.file_type().is_symlink() {
        return Err("拒绝读取符号链接或目录联接静态包".to_string());
    }
    if !sym_meta.is_file() {
        return Err("静态包路径不是普通文件".to_string());
    }
    let file = File::open(path).map_err(|e| format!("只读打开静态包失败：{e}"))?;
    let file_meta = file
        .metadata()
        .map_err(|e| format!("读取静态包元信息失败：{e}"))?;
    if !file_meta.is_file() {
        return Err("静态包句柄不是普通文件".to_string());
    }
    Ok((file, file_meta.len()))
}
