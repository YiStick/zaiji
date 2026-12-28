// 独立探针的客户端可执行名白名单、Windows 路径前缀安全归一化、非哨兵 FileId（兼容 exFAT/FAT32）与防重解析点原子输出辅助。
#[rustfmt::skip]
use std::{
    fs::{self, OpenOptions}, mem::size_of,
    os::windows::{fs::{MetadataExt, OpenOptionsExt}, io::AsRawHandle},
    path::{Path, PathBuf},
};
use windows_sys::Win32::Foundation::HANDLE;

const FILE_READ_ATTRIBUTES: u32 = 0x0080;
const FILE_FLAG_OPEN_REPARSE_POINT: u32 = 0x0020_0000;
const FILE_ATTRIBUTE_DIRECTORY: u32 = 0x0010;
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;
const FILE_ATTRIBUTE_TAG_INFO_CLASS: i32 = 9;
const FILE_ID_INFO_CLASS: i32 = 18;

#[repr(C)]
#[rustfmt::skip]
struct RawByHandleFileInfo {
    file_attributes: u32, creation_time: [u32; 2], last_access_time: [u32; 2], last_write_time: [u32; 2],
    volume_serial_number: u32, file_size_high: u32, file_size_low: u32, number_of_links: u32,
    file_index_high: u32, file_index_low: u32,
}

const _: () = assert!(size_of::<RawByHandleFileInfo>() == 52);

#[repr(C)]
#[rustfmt::skip]
struct RawFileAttributeTagInfo { file_attributes: u32, reparse_tag: u32 }

#[repr(C)]
#[rustfmt::skip]
struct RawFileIdInfo { volume_serial_number: u64, file_id: [u8; 16] }

// SAFETY: 链接 Windows kernel32.dll 稳定导出的句柄元信息查询 API，签名与 Win32 SDK ABI 严格一致。
#[link(name = "kernel32")]
#[rustfmt::skip]
unsafe extern "system" {
    fn GetFileInformationByHandle(h_file: HANDLE, lp_file_information: *mut RawByHandleFileInfo) -> i32;
    fn GetFileInformationByHandleEx(h_file: HANDLE, info_class: i32, lp_buf: *mut core::ffi::c_void, buf_size: u32) -> i32;
}

/// 非全零、非全 `0xFF` 哨兵的可执行映像文件唯一标识（优先 128 位 `FileIdInfo`，exFAT/FAT32 回退 64 位卷号与文件索引）。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum ProbeFileId {
    V128(u64, [u8; 16]),
    V64(u32, u64),
}

/// 判断 NTFS 重解析点标签是否属于 Windows Cloud Files / OneDrive 按需同步节点。
fn is_cloud_reparse_tag(tag: u32) -> bool {
    tag == 0x8000_001A || tag == 0x8000_0021 || (tag & 0xFFFF_0FFF) == 0x9000_001A
}

/// 判定可执行文件名是否为受支持的桌面版阴阳师客户端（`onmyoji.exe` 或 `onmyoji_future.exe`）。
pub(crate) fn is_supported_game_exe(exe_name: &str) -> bool {
    exe_name.eq_ignore_ascii_case("onmyoji.exe")
        || exe_name.eq_ignore_ascii_case("onmyoji_future.exe")
}

/// 剥离 Windows 扩展盘符或内核对象前缀（将 `\??\UNC\` 与 `\\?\UNC\` 转为 `\\` UNC 路径，零 UTF-8 越界切片）并统一反斜杠。
pub(crate) fn normalize_win_path(raw: &str) -> String {
    let trimmed = raw.trim().replace('/', "\\");
    if trimmed
        .get(..8)
        .is_some_and(|p| p.eq_ignore_ascii_case(r"\\?\UNC\") || p.eq_ignore_ascii_case(r"\??\UNC\"))
    {
        format!(r"\\{}", trimmed.get(8..).unwrap_or(""))
    } else {
        trimmed
            .strip_prefix(r"\\?\")
            .or_else(|| trimmed.strip_prefix(r"\??\"))
            .unwrap_or(&trimmed)
            .to_owned()
    }
}

/// 提取非哨兵文件标识（排除 `[0; 16]`、`[0xFF; 16]`、`0` 与 `u64::MAX`，兼容 exFAT/FAT32 移动硬盘）。
#[rustfmt::skip]
pub(crate) fn resolve_probe_file_id(ext_128: Option<(u64, [u8; 16])>, vol32: u32, idx_high: u32, idx_low: u32) -> Option<ProbeFileId> {
    if let Some((vol, id128)) = ext_128.filter(|(_, id)| *id != [0; 16] && *id != [0xFF; 16]) {
        return Some(ProbeFileId::V128(vol, id128));
    }
    let id64 = (u64::from(idx_high) << 32) | u64::from(idx_low);
    (id64 != 0 && id64 != u64::MAX).then_some(ProbeFileId::V64(vol32, id64))
}

/// 在已打开的 `FILE_FLAG_OPEN_REPARSE_POINT` 句柄上复核非目录、非符号链接/联接后提取非哨兵内核 `ProbeFileId`。
#[rustfmt::skip]
pub(crate) fn read_plain_file_id(raw_path: &str) -> Option<ProbeFileId> {
    let norm = normalize_win_path(raw_path);
    let file = OpenOptions::new().access_mode(FILE_READ_ATTRIBUTES).share_mode(7)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT).open(&norm).ok()?;
    let h = file.as_raw_handle();
    // SAFETY: 三个 POD 缓冲区均按精确字节大小初始化，`h` 为有效只读属性文件句柄。
    unsafe {
        let mut bhfi: RawByHandleFileInfo = std::mem::zeroed();
        if GetFileInformationByHandle(h, &mut bhfi) == 0 || (bhfi.file_attributes & FILE_ATTRIBUTE_DIRECTORY) != 0 { return None; }
        if (bhfi.file_attributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            let mut tag = RawFileAttributeTagInfo { file_attributes: 0, reparse_tag: 0 };
            let tag_ok = GetFileInformationByHandleEx(h, FILE_ATTRIBUTE_TAG_INFO_CLASS, (&raw mut tag).cast(), size_of::<RawFileAttributeTagInfo>() as u32);
            if tag_ok == 0 || !is_cloud_reparse_tag(tag.reparse_tag) { return None; }
        }
        let mut info = RawFileIdInfo { volume_serial_number: 0, file_id: [0; 16] };
        let ok = GetFileInformationByHandleEx(h, FILE_ID_INFO_CLASS, (&raw mut info).cast(), size_of::<RawFileIdInfo>() as u32);
        resolve_probe_file_id((ok != 0).then_some((info.volume_serial_number, info.file_id)), bhfi.volume_serial_number, bhfi.file_index_high, bhfi.file_index_low)
    }
}

/// 解析输出目标路径（优先采用 `--out`，否则写入程序同级目录）。
pub(crate) fn resolve_output_path(explicit_out: Option<&str>) -> Result<PathBuf, String> {
    if let Some(raw) = explicit_out {
        return Ok(PathBuf::from(raw));
    }
    let executable = std::env::current_exe().map_err(|e| format!("无法定位诊断程序：{e}"))?;
    let directory = executable.parent().ok_or("诊断程序缺少有效目录")?;
    Ok(directory.join("memory-probe-result.txt"))
}

/// 校验输出路径及父目录非重解析点后，经同目录临时文件原子落盘并在失败时清理临时文件。
#[rustfmt::skip]
pub(crate) fn safe_write_probe_output(output: &Path, text: &str) -> Result<(), String> {
    let parent = output.parent().ok_or("诊断输出路径缺少有效父目录")?;
    let parent_meta = fs::symlink_metadata(parent).map_err(|e| format!("诊断输出目录无效：{e}"))?;
    if !parent_meta.is_dir() || (parent_meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        return Err("诊断输出目录必须是普通实体目录，拒绝重解析点".into());
    }
    if let Ok(existing) = fs::symlink_metadata(output) {
        if !existing.is_file() || (existing.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return Err("诊断输出目标不能是目录或符号链接".into());
        }
    }
    let name = output.file_name().and_then(|n| n.to_str()).ok_or("诊断输出文件名无效")?;
    let tmp = parent.join(format!("{name}.{}.tmp", std::process::id()));
    fs::write(&tmp, text).map_err(|e| { let _ = fs::remove_file(&tmp); format!("无法写入诊断临时文件：{e}") })?;
    fs::rename(&tmp, output).map_err(|e| { let _ = fs::remove_file(&tmp); format!("无法替换诊断结果文件：{e}") })
}

#[cfg(test)]
mod tests {
    use super::{
        is_supported_game_exe, normalize_win_path, read_plain_file_id, resolve_probe_file_id,
        ProbeFileId,
    };

    #[test]
    fn normalizes_multibyte_unc_paths_and_resolves_non_sentinel_file_ids() {
        assert!(is_supported_game_exe("onmyoji.exe"));
        assert!(is_supported_game_exe("ONMYOJI_FUTURE.EXE"));
        assert!(!is_supported_game_exe("notepad.exe"));
        assert_eq!(
            normalize_win_path(r"\??\D:\Games\Onmyoji/bin/onmyoji_future.exe"),
            r"D:\Games\Onmyoji\bin\onmyoji_future.exe"
        );
        assert_eq!(
            normalize_win_path(r"\??\UNC\a阴阳\Share/Onmyoji/bin/onmyoji.exe"),
            r"\\a阴阳\Share\Onmyoji\bin\onmyoji.exe"
        );
        assert_eq!(
            normalize_win_path(r"\\a阴阳\share\onmyoji.exe"),
            r"\\a阴阳\share\onmyoji.exe"
        );
        assert_eq!(
            normalize_win_path("阴阳师/bin/onmyoji.exe"),
            r"阴阳师\bin\onmyoji.exe"
        );
        assert_eq!(
            resolve_probe_file_id(Some((5, [0xFF; 16])), 12, 0, 99),
            Some(ProbeFileId::V64(12, 99))
        );
        assert_eq!(resolve_probe_file_id(Some((5, [0; 16])), 12, 0, 0), None);
        assert_eq!(resolve_probe_file_id(None, 12, u32::MAX, u32::MAX), None);
        let self_exe = std::env::current_exe().unwrap();
        assert!(read_plain_file_id(&self_exe.to_string_lossy()).is_some());
    }
}
