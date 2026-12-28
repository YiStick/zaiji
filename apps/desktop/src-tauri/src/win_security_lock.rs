//! 自盘符根逐级钉死目录链模型、受保护 SDDL 生成与根目录防重命名持锁锁权。

use super::{
    child::verify_dir_handle_attrs,
    handle_id::{
        NodeFileId, PIN_DIR_ACCESS, SHARE_READ_WRITE, nt_open_reparse, read_non_sentinel_node_id,
        verify_handle_parent,
    },
    open::{
        ExpectedNodeKind, ExpectedPin, SecurityOpenOutcome, SecurityOpenSpec,
        open_verified_for_security,
    },
    token_sid::ParsedProtectedSd,
};
use std::{
    collections::HashMap,
    fs,
    os::windows::io::AsRawHandle,
    path::{Path, PathBuf},
    ptr,
    sync::{Mutex, OnceLock},
};
use windows_sys::Win32::Security::Authorization::{SE_FILE_OBJECT, SetSecurityInfo};

/// 记录当前进程已完成子项清洗的受保护目录最新访问模式（`NodeFileId -> allow_users_read_exec`）。
static SCRUBBED_DIRS: OnceLock<Mutex<HashMap<NodeFileId, bool>>> = OnceLock::new();

/// 查询受保护目录清洗缓存：同模式命中返回 `true`；模式不同时先行移除旧记录（防止中途清洗失败残留陈旧模式缓存）。
pub(super) fn check_or_invalidate_scrub_cache(node_id: NodeFileId, mode: bool) -> bool {
    let mut map = SCRUBBED_DIRS
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    if map.get(&node_id) == Some(&mode) {
        return true;
    }
    map.remove(&node_id);
    false
}

/// 在受保护目录全部子项清洗与锁权完整成功后，写入当前生效的 `allow_users_read_exec` 模式缓存。
pub(super) fn record_scrub_cache(node_id: NodeFileId, mode: bool) {
    let mut map = SCRUBBED_DIRS
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    map.insert(node_id, mode);
}

/// 已钉死的受保护叶目录先验句柄与身份快照。
pub(super) struct PinnedLeaf {
    /// 保持打开的叶目录句柄（防止锁权前叶目录被移走）。
    pub(super) _handle: fs::File,
    /// 叶目录的非哨兵内核文件唯一标识。
    pub(super) id: NodeFileId,
    /// 叶目录的大写 UTF-16 最终规范路径键。
    pub(super) final_key: Vec<u16>,
}

/// 自真实本地盘符根逐级交替持锁（hand-over-hand）构建的目录链锚点。
pub(super) struct PinnedDirChain {
    /// 统一带 `\\?\` 逐字前缀、单反斜杠无尾斜杠的目标目录路径。
    pub(super) path: PathBuf,
    /// 持续保持存活的直接父目录句柄（封堵父目录及上级祖先重命名替换）。
    pub(super) _parent_pin: fs::File,
    /// 直接父目录的大写 UTF-16 最终规范路径键。
    pub(super) parent_final: Vec<u16>,
    /// 若叶目录在锁权前可读，保存其先验钉死句柄与身份。
    pub(super) leaf: Option<PinnedLeaf>,
}

/// 生成受保护（禁用继承）的 NTFS SDDL 字符串。
///
/// - 参数：`elevated` 指示当前是否为提权管理员态；`allow_users_read_exec` 控制是否授予认证用户只读执行；`dev_user_sid` 为非提权单测环境当前用户 SID。
/// - 返回：包含 `Owner=BA + High MIC (NW) + Protected DACL`（提权态）或开发态受保护 DACL 的 SDDL 字符串。
pub(crate) fn build_admin_locked_sddl(
    elevated: bool,
    allow_users_read_exec: bool,
    dev_user_sid: Option<&str>,
) -> String {
    if elevated {
        if allow_users_read_exec {
            "O:BAD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;GRGX;;;AU)S:(ML;OICI;NW;;;HI)".into()
        } else {
            "O:BAD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)S:(ML;OICI;NW;;;HI)".into()
        }
    } else if let Some(sid) = dev_user_sid.filter(|s| s.starts_with("S-1-")) {
        format!("D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FA;;;{sid})")
    } else {
        "D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FA;;;AU)".into()
    }
}

/// 在已通过全部前置归属与单链接校验的句柄上写入受保护安全描述符（`Owner+High MIC+Protected DACL`）。
pub(super) fn write_psd_to_handle(
    handle: &fs::File,
    psd: &ParsedProtectedSd,
    path: &Path,
) -> Result<(), String> {
    // SAFETY: `handle` 已在同一句柄上核验父目录、精确形态、非多硬链接（及可选 `ExpectedPin`）且带 `FILE_OPEN_REPARSE_POINT`。
    #[rustfmt::skip]
    let rc = unsafe { SetSecurityInfo(handle.as_raw_handle(), SE_FILE_OBJECT, psd.flags, psd.owner, ptr::null_mut(), psd.dacl, psd.sacl) };
    (rc == 0)
        .then_some(())
        .ok_or_else(|| format!("锁定节点安全属性失败（{}，{rc}）。", path.display()))
}

/// 在已钉死父句柄链的前提下锁定根目录，并以 `FILE_LIST_DIRECTORY` + `SHARE_READ_WRITE` 激活内核防 `DELETE` 共享锁。
pub(super) fn lock_pinned_root_dir(
    chain: &PinnedDirChain,
    psd: &ParsedProtectedSd,
    elevated: bool,
) -> Result<(fs::File, NodeFileId), String> {
    let exp_pin = chain.leaf.as_ref().map(|l| ExpectedPin {
        id: l.id,
        final_key: &l.final_key,
    });
    let spec = SecurityOpenSpec {
        psd,
        elevated,
        share: SHARE_READ_WRITE,
        expected_pin: exp_pin.as_ref(),
        expected_parent: &chain.parent_final,
        kind: ExpectedNodeKind::PlainDir,
    };
    let SecurityOpenOutcome::Opened(sec_h) = open_verified_for_security(&chain.path, &spec)? else {
        return Err(format!(
            "受保护目录锁权时状态异常：{}",
            chain.path.display()
        ));
    };
    write_psd_to_handle(&sec_h, psd, &chain.path)?;
    let post_pin = nt_open_reparse(&chain.path, PIN_DIR_ACCESS, SHARE_READ_WRITE)
        .map_err(|e| format!("钉死目录共享锁失败（{}）：{e}", chain.path.display()))?;
    verify_handle_parent(&post_pin, &chain.parent_final, &chain.path)?;
    let post_info = verify_dir_handle_attrs(&post_pin, false, &chain.path)?;
    let post_id = read_non_sentinel_node_id(&post_pin, &post_info, &chain.path)?;
    if chain.leaf.as_ref().is_some_and(|pre| post_id != pre.id) {
        return Err(format!("受保护目录发生切换：{}", chain.path.display()));
    }
    Ok((post_pin, post_id))
}
