//! UTF-16 无损严格本地目录解析（统一输出 `\\?\` 逐字前缀防 DOS 尾句点/设备名分裂）、ADS 拦截与句柄父路径核验。

use std::{
    ffi::OsString,
    fs::File,
    os::windows::{
        ffi::{OsStrExt, OsStringExt},
        io::AsRawHandle,
    },
    path::{Path, PathBuf},
    ptr,
};
use windows_sys::Win32::{
    Storage::FileSystem::{GetDriveTypeW, GetFinalPathNameByHandleW},
    UI::WindowsAndMessaging::CharUpperBuffW,
};

const BS: u16 = b'\\' as u16;
const FS: u16 = b'/' as u16;

fn is_sep(u: u16) -> bool {
    u == BS || u == FS
}

/// 判断路径在剥离合法盘符（仅 `X:` 或 `X:\` / `X:/`，含可选 `\\?\` / `//?/`）后是否仍携带 NTFS 备用数据流（ADS `:`）。
///
/// - 参数：`raw` 为待校验的原始路径字符串。
/// - 返回：若盘符冒号之外仍出现 `:`（包括 `a:Zone.Identifier` 等单字母相对 ADS）返回 `true`，否则返回 `false`。
#[allow(dead_code)]
pub(crate) fn has_ntfs_ads_colon(raw: &str) -> bool {
    let trimmed = raw
        .strip_prefix(r"\\?\")
        .or_else(|| raw.strip_prefix("//?/"))
        .unwrap_or(raw);
    let after_drive = match trimmed.as_bytes() {
        [b'A'..=b'Z' | b'a'..=b'z', b':'] => "",
        [b'A'..=b'Z' | b'a'..=b'z', b':', b'\\' | b'/', ..] => &trimmed[2..],
        _ => trimmed,
    };
    after_drive.contains(':')
}

/// 纯 UTF-16 无损校验并统一输出 `\\?\<Drive>:\...` 单反斜杠无尾斜杠逐字路径（彻底消除后续枚举子项的 Win32 DOS 尾句点/设备名分歧）。
pub(super) fn parse_strict_local_dir_path(
    raw_path: &Path,
    label: &str,
) -> Result<(PathBuf, u8), String> {
    let units: Vec<u16> = raw_path.as_os_str().encode_wide().collect();
    if units.is_empty()
        || units
            .iter()
            .any(|&u| u <= 0x1F || (0x7F..=0x9F).contains(&u))
    {
        return Err(format!("{label}路径为空或包含非法控制字符。"));
    }
    let rest = if units.len() >= 4
        && is_sep(units[0])
        && is_sep(units[1])
        && units[2] == b'?' as u16
        && is_sep(units[3])
    {
        &units[4..]
    } else {
        units.as_slice()
    };
    let Some(&drive) = rest.first().filter(|&&d| {
        (b'A' as u16..=b'Z' as u16).contains(&d) || (b'a' as u16..=b'z' as u16).contains(&d)
    }) else {
        return Err(format!("{label}必须为本地磁盘绝对路径。"));
    };
    if rest.get(1) != Some(&(b':' as u16)) || !rest.get(2).copied().is_some_and(is_sep) {
        return Err(format!("{label}必须为本地磁盘绝对路径。"));
    }
    let mut after_root = &rest[3..];
    while after_root.last().copied().is_some_and(is_sep) {
        after_root = &after_root[..after_root.len() - 1];
    }
    if after_root.is_empty() {
        return Err(format!("{label}不能直接指向磁盘根目录。"));
    }
    let mut out = Vec::with_capacity(units.len() + 4);
    out.extend_from_slice(&[BS, BS, b'?' as u16, BS, drive, b':' as u16]);
    for seg in after_root.split(|&u| is_sep(u)) {
        if seg.is_empty()
            || seg == [b'.' as u16]
            || seg == [b'.' as u16, b'.' as u16]
            || matches!(seg.last(), Some(0x20 | 0x2E))
        {
            return Err(format!("{label}路径包含非法跳转段、空段或段尾空格/句点。"));
        }
        if seg.contains(&(b':' as u16)) {
            return Err(format!("{label}不允许包含 NTFS 备用数据流（ADS）。"));
        }
        out.push(BS);
        out.extend_from_slice(seg);
    }
    Ok((PathBuf::from(OsString::from_wide(&out)), drive as u8))
}

/// 强验驱动器为本地磁盘（拒绝映射 SMB 网络盘）且根句柄规范键精确等于 `\\?\<DRIVE>:`（拦截 `SUBST` 虚拟盘联接穿透）。
pub(super) fn verify_local_volume_root_key(
    drive_ascii: u8,
    root_final: &[u16],
    label: &str,
) -> Result<(), String> {
    let upper = drive_ascii.to_ascii_uppercase() as u16;
    let root_w = [upper, b':' as u16, BS, 0];
    // SAFETY: `root_w` 为 NUL 结尾 `X:\` 宽串，`GetDriveTypeW` 仅查询本地卷管理器设备类型不发起远端 I/O。
    let dtype = unsafe { GetDriveTypeW(root_w.as_ptr()) };
    if !matches!(dtype, 2 | 3 | 6) {
        return Err(format!("{label}所在驱动器不是受信任的本地磁盘卷。"));
    }
    (root_final == [BS, BS, b'?' as u16, BS, upper, b':' as u16])
        .then_some(())
        .ok_or_else(|| format!("{label}所在盘符为 SUBST 虚拟别名或重定向卷，已拒绝访问。"))
}

/// 将 `GetFinalPathNameByHandleW` 返回的 UTF-16 路径执行反斜杠归一、Win32 大写折叠并统一剥离索引 6 之后的尾斜杠（盘符根收敛为 6 码元 `\\?\X:`）。
fn normalize_wide_key(mut units: Vec<u16>) -> Vec<u16> {
    for u in &mut units {
        if *u == FS {
            *u = BS;
        }
    }
    if !units.is_empty() {
        // SAFETY: `units` 为独占可写 `u16` 切片，`CharUpperBuffW` 原地大小写折叠且保留未配对代理项。
        unsafe { CharUpperBuffW(units.as_mut_ptr(), units.len() as u32) };
    }
    while units.len() > 6 && units.last() == Some(&BS) {
        units.pop();
    }
    units
}

/// 查询已打开内核句柄的 UTF-16 大写规范最终路径键（零 UTF-8 有损转换，无需 `FILE_READ_ATTRIBUTES` 权限）。
pub(super) fn final_path_key_by_handle(file: &File, path: &Path) -> Result<Vec<u16>, String> {
    // SAFETY: 首次传空缓冲区探测该有效句柄规范路径所需宽字符容量。
    let needed = unsafe { GetFinalPathNameByHandleW(file.as_raw_handle(), ptr::null_mut(), 0, 0) };
    if needed == 0 || needed > 32_768 {
        let err = std::io::Error::last_os_error();
        return Err(format!("查询句柄最终路径失败（{}）：{err}", path.display()));
    }
    let mut buf = vec![0_u16; needed as usize + 1];
    // SAFETY: `buf` 按探测容量分配可写缓冲，返回值 `len` 为不含终止 NUL 的写入长度。
    let len = unsafe {
        GetFinalPathNameByHandleW(file.as_raw_handle(), buf.as_mut_ptr(), buf.len() as u32, 0)
    };
    if len == 0 || len as usize >= buf.len() {
        let err = std::io::Error::last_os_error();
        return Err(format!("读取句柄最终路径异常（{}）：{err}", path.display()));
    }
    buf.truncate(len as usize);
    Ok(normalize_wide_key(buf))
}

/// 核验已打开子项句柄的真实内核父目录严格等于已钉死父目录规范键（支持 `\\?\X:` 盘符一级子目录且根不自指）。
pub(super) fn verify_handle_parent(
    child: &File,
    expected_dir_final: &[u16],
    path: &Path,
) -> Result<(), String> {
    let child_final = final_path_key_by_handle(child, path)?;
    let mut end = child_final.iter().rposition(|&c| c == BS).unwrap_or(0);
    while end > 6 && child_final.get(end - 1) == Some(&BS) {
        end -= 1;
    }
    (&child_final[..end] == expected_dir_final)
        .then_some(())
        .ok_or_else(|| format!("子项真实父目录偏离受保护边界：{}", path.display()))
}
