//! 受保护节点安全句柄打开契约、精确节点形态校验、同句柄多硬链接无条件阻断与安全描述符写入。

use super::{
    handle_id::{
        NodeFileId, final_path_key_by_handle, nt_open_reparse, read_handle_info,
        read_non_sentinel_node_id, read_standard_link_info, verify_handle_parent,
    },
    priv_guard::{acquire_rescue_privileges, with_scoped_restore_privilege},
    token_sid::ParsedProtectedSd,
};
use crate::protocol_utils::is_symlink_or_reparse;
use std::{fs, io::ErrorKind, os::windows::io::AsRawHandle, path::Path, ptr};
use windows_sys::Win32::{
    Foundation::ERROR_ACCESS_DENIED,
    Security::{
        Authorization::{SE_FILE_OBJECT, SetSecurityInfo},
        OWNER_SECURITY_INFORMATION,
    },
    Storage::FileSystem::{
        FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT, FILE_READ_ATTRIBUTES, READ_CONTROL,
        WRITE_DAC, WRITE_OWNER,
    },
};

/// 受保护节点锁权时的精确内核形态契约，防止普通文件被并发替换为子目录后漏递归清洗。
#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum ExpectedNodeKind {
    /// 必须为非重解析点的普通实体目录。
    PlainDir,
    /// 必须为非重解析点的普通单链接实体文件。
    PlainFile,
    /// 重解析点外壳本身（仅用于摘除空 DACL 重解析点外壳前的救援解锁）。
    ReparseShell,
}

/// 根目录先验钉死的内核文件标识与最终规范路径键锚点。
pub(super) struct ExpectedPin<'a> {
    /// 先验钉死的 128/64 位非哨兵内核文件唯一标识。
    pub(super) id: NodeFileId,
    /// 先验钉死的大写 UTF-16 最终规范路径键。
    pub(super) final_key: &'a [u16],
}

/// 打开待写安全描述符句柄的校验规格参数。
pub(super) struct SecurityOpenSpec<'a> {
    /// 待施加的受保护安全描述符视图。
    pub(super) psd: &'a ParsedProtectedSd,
    /// 当前进程是否处于管理员提权态。
    pub(super) elevated: bool,
    /// 句柄共享模式掩码。
    pub(super) share: u32,
    /// 可选的先验节点身份锚点（根目录锁权时传入）。
    pub(super) expected_pin: Option<&'a ExpectedPin<'a>>,
    /// 已钉死父目录的大写 UTF-16 规范路径键。
    pub(super) expected_parent: &'a [u16],
    /// 期望的目标节点形态契约。
    pub(super) kind: ExpectedNodeKind,
}

/// 安全句柄打开与前置核验结果。
pub(super) enum SecurityOpenOutcome {
    /// 核验通过并返回可安全执行 `SetSecurityInfo` 的句柄。
    Opened(fs::File),
    /// 目标节点已不存在。
    Missing,
    /// 目标为多硬链接非目录文件（已阻断任何 `SetSecurityInfo`，交由上层直接摘链）。
    MultiHardlink,
}

impl SecurityOpenOutcome {
    fn from_guarded(file: fs::File, multi: bool) -> Self {
        if multi {
            Self::MultiHardlink
        } else {
            Self::Opened(file)
        }
    }
}

fn open_with_optional_attrs(
    path: &Path,
    access: u32,
    share: u32,
) -> std::io::Result<(fs::File, bool)> {
    match nt_open_reparse(path, access | FILE_READ_ATTRIBUTES, share) {
        Ok(h) => Ok((h, true)),
        Err(_) => nt_open_reparse(path, access, share).map(|h| (h, false)),
    }
}

/// 在执行任何 `SetSecurityInfo` 前于同一句柄 Fail-Closed 核验父目录、节点形态、重解析点及硬链接数。
fn guard_handle(
    file: &fs::File,
    path: &Path,
    spec: &SecurityOpenSpec<'_>,
    has_attrs: bool,
) -> Result<bool, String> {
    verify_handle_parent(file, spec.expected_parent, path)?;
    let (is_dir, links) = read_standard_link_info(file)
        .ok_or_else(|| format!("读取受保护节点标准链接信息失败：{}", path.display()))?;
    match spec.kind {
        ExpectedNodeKind::PlainDir if !is_dir => {
            return Err(format!("受保护目录节点被替换为非目录：{}", path.display()));
        }
        ExpectedNodeKind::PlainFile if is_dir => {
            return Err(format!(
                "受保护文件节点被并发替换为目录：{}",
                path.display()
            ));
        }
        _ => {}
    }
    if !is_dir && links > 1 {
        return Ok(true);
    }
    if has_attrs {
        let info = read_handle_info(file, path)?;
        if spec.kind != ExpectedNodeKind::ReparseShell
            && (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0
        {
            return Err(format!("受保护节点被替换为重解析点：{}", path.display()));
        }
        if (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) == 0 && info.nNumberOfLinks > 1 {
            return Ok(true);
        }
        if let Some(pin) = spec.expected_pin
            && read_non_sentinel_node_id(file, &info, path)? != pin.id
        {
            return Err(format!("受保护节点句柄身份偏离：{}", path.display()));
        }
    } else {
        if spec.kind != ExpectedNodeKind::ReparseShell {
            let meta = fs::symlink_metadata(path).map_err(|e| {
                format!("核验空 DACL 节点重解析属性失败（{}）：{e}", path.display())
            })?;
            if is_symlink_or_reparse(&meta) {
                return Err(format!("空 DACL 受保护节点为重解析点：{}", path.display()));
            }
        }
        if let Some(pin) = spec.expected_pin
            && final_path_key_by_handle(file, path)? != pin.final_key
        {
            return Err(format!("受保护节点最终路径偏离：{}", path.display()));
        }
    }
    Ok(false)
}

pub(super) use super::lock::write_psd_to_handle;

/// 打开并校验可写安全属性的受保护节点句柄；遇 `0-ACE` 空 DACL 或 `OWNER_RIGHTS` 抑制 `WRITE_DAC` 时在严格核验后自愈接管。
pub(super) fn open_verified_for_security(
    path: &Path,
    spec: &SecurityOpenSpec<'_>,
) -> Result<SecurityOpenOutcome, String> {
    let base_sec = READ_CONTROL | WRITE_DAC | if spec.elevated { WRITE_OWNER } else { 0 };
    match nt_open_reparse(path, base_sec | FILE_READ_ATTRIBUTES, spec.share) {
        Ok(f) => {
            guard_handle(&f, path, spec, true).map(|m| SecurityOpenOutcome::from_guarded(f, m))
        }
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(SecurityOpenOutcome::Missing),
        Err(e) if e.raw_os_error() == Some(ERROR_ACCESS_DENIED as i32) => {
            let _rescue = spec.elevated.then(acquire_rescue_privileges);
            if spec.elevated
                && let Ok((take, has_attr)) =
                    open_with_optional_attrs(path, WRITE_OWNER, spec.share)
            {
                if guard_handle(&take, path, spec, has_attr)? {
                    return Ok(SecurityOpenOutcome::MultiHardlink);
                }
                // SAFETY: `take` 已通过 `guard_handle` 核验父目录归属、精确形态与单链接且不跟随叶级重解析点。
                #[rustfmt::skip]
                let rc = unsafe { SetSecurityInfo(take.as_raw_handle(), SE_FILE_OBJECT, OWNER_SECURITY_INFORMATION, spec.psd.owner, ptr::null_mut(), ptr::null(), ptr::null()) };
                if rc != 0 {
                    return Err(format!("接管所有权失败（{}，{rc}）。", path.display()));
                }
            }
            let reopened = open_with_optional_attrs(path, base_sec, spec.share).or_else(|re| {
                if spec.elevated && re.raw_os_error() == Some(ERROR_ACCESS_DENIED as i32) {
                    with_scoped_restore_privilege(|| {
                        open_with_optional_attrs(path, base_sec, spec.share)
                    })
                } else {
                    Err(re)
                }
            });
            match reopened {
                Ok((f, has_attr)) => guard_handle(&f, path, spec, has_attr)
                    .map(|m| SecurityOpenOutcome::from_guarded(f, m)),
                Err(re) if re.kind() == ErrorKind::NotFound => Ok(SecurityOpenOutcome::Missing),
                Err(re) => Err(format!(
                    "打开受限 DACL 节点失败（{}）：{re}",
                    path.display()
                )),
            }
        }
        Err(e) => Err(format!("打开受保护节点句柄失败（{}）：{e}", path.display())),
    }
}
