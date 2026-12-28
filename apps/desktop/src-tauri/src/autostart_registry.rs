//! Windows `HKCU` 字符串注册表值 UTF-16 安全读写、当前令牌用户 SID/账户名解析与活动代码页无损解码原语。

use std::{ffi::OsStr, os::windows::ffi::OsStrExt, ptr};
#[rustfmt::skip]
use windows_sys::Win32::{
    Foundation::{CloseHandle, ERROR_FILE_NOT_FOUND, ERROR_SUCCESS, HANDLE, LocalFree},
    Security::{Authorization::ConvertSidToStringSidW, GetTokenInformation, LookupAccountSidW, SID_NAME_USE, TOKEN_QUERY, TOKEN_USER, TokenUser},
    System::{
        Registry::{HKEY, HKEY_CURRENT_USER, KEY_QUERY_VALUE, KEY_SET_VALUE, REG_SZ, RegCloseKey, RegCreateKeyExW, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW},
        Threading::{GetCurrentProcess, OpenProcessToken},
    },
};

// SAFETY: 绑定 Windows kernel32.dll 导出的 MultiByteToWideChar，ABI 与签名同 Win32 StringApiset.h 严格一致。
#[link(name = "kernel32")]
#[rustfmt::skip]
unsafe extern "system" {
    fn MultiByteToWideChar(cp: u32, flags: u32, src: *const u8, slen: i32, dst: *mut u16, dlen: i32) -> i32;
}

/// 当前访问令牌所属用户身份标识（兼容 Task Scheduler 注册后将 SID 规范化为 `DOMAIN\Username`）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CurrentUserIdentity {
    /// 标准 SID 文本（如 `S-1-5-21-...-1001`）。
    pub(crate) sid: String,
    /// 本机 LSA 解析出的 `DOMAIN\Username`（如 `DESKTOP-PC\player`）。
    pub(crate) domain_user: Option<String>,
    /// 本地短账户名（仅当 XML `<UserId>` 不含 `\` 域前缀时参与匹配）。
    pub(crate) user_name: Option<String>,
}

#[rustfmt::skip]
impl CurrentUserIdentity {
    /// 仅凭标准 SID 文本构造最小身份标识（供单测构造隔离身份向量使用）。
    #[cfg(test)]
    pub(crate) fn from_sid(sid: impl Into<String>) -> Self {
        Self { sid: sid.into(), domain_user: None, user_name: None }
    }

    /// 校验计划任务 XML 中的 `<UserId>`（SID 或被 Windows 规范化后的 `DOMAIN\User`）是否归属当前用户。
    pub(crate) fn matches_user_id(&self, raw_user_id: &str) -> bool {
        let clean = raw_user_id.trim();
        !clean.is_empty() && (clean.eq_ignore_ascii_case(&self.sid)
            || self.domain_user.as_deref().is_some_and(|du| clean.eq_ignore_ascii_case(du))
            || (!clean.contains('\\') && self.user_name.as_deref().is_some_and(|u| clean.eq_ignore_ascii_case(u))))
    }
}

fn encode_wide(text: &str) -> Vec<u16> {
    OsStr::new(text).encode_wide().chain([0]).collect()
}

/// 无损解码 Windows 子进程输出或任务 XML 字节（依次兼容 UTF-16LE BOM、UTF-8 与本机活动代码页如 CP936/GBK）。
#[rustfmt::skip]
pub(crate) fn decode_windows_bytes(bytes: &[u8]) -> String {
    if let Some(body) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        let units: Vec<u16> = body.as_chunks::<2>().0.iter().copied().map(u16::from_le_bytes).collect();
        return String::from_utf16_lossy(&units);
    }
    if let Ok(utf8) = std::str::from_utf8(bytes) { return utf8.to_owned(); }
    if bytes.is_empty() || bytes.len() > i32::MAX as usize { return String::new(); }
    // SAFETY: 传 `dlen = 0` 仅探测当前系统 ACP 转换所需的 UTF-16 码元长度，不写目标内存。
    let needed = unsafe { MultiByteToWideChar(0, 0, bytes.as_ptr(), bytes.len() as i32, ptr::null_mut(), 0) };
    if needed <= 0 { return String::from_utf8_lossy(bytes).into_owned(); }
    let mut wide = vec![0_u16; needed as usize];
    // SAFETY: `wide` 已按探测容量精确分配可写缓冲区，`written` 不超过 `wide.len()`。
    let written = unsafe { MultiByteToWideChar(0, 0, bytes.as_ptr(), bytes.len() as i32, wide.as_mut_ptr(), needed) };
    if written <= 0 { return String::from_utf8_lossy(bytes).into_owned(); }
    wide.truncate(written as usize);
    String::from_utf16_lossy(&wide)
}

/// 读取当前进程访问令牌所属用户的标准 SID 与本机 `DOMAIN\Username` 身份。
#[rustfmt::skip]
pub(crate) fn current_token_user_identity() -> Result<CurrentUserIdentity, String> {
    let mut token: HANDLE = ptr::null_mut();
    // SAFETY: 打开当前进程只读 `TOKEN_QUERY` 令牌，成功后必然配对 `CloseHandle`。
    if unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) } == 0 {
        return Err("无法打开当前进程令牌读取用户 SID。".into());
    }
    let mut len = 0_u32;
    // SAFETY: 首次传空缓冲探测 `TokenUser` 结构体所需字节数。
    unsafe { let _ = GetTokenInformation(token, TokenUser, ptr::null_mut(), 0, &mut len); }
    let words = (len.clamp(64, 4096) as usize).div_ceil(std::mem::size_of::<usize>());
    let mut buf = vec![0_usize; words];
    let cap_bytes = (buf.len() * std::mem::size_of::<usize>()) as u32;
    // SAFETY: `buf` 按 `usize` 对齐，严格满足 `TOKEN_USER` 指针对齐要求，调用后立即关闭 `token`。
    let ok = unsafe { GetTokenInformation(token, TokenUser, buf.as_mut_ptr().cast(), cap_bytes, &mut len) };
    // SAFETY: 关闭前面 `OpenProcessToken` 成功获取的令牌句柄。
    unsafe { let _ = CloseHandle(token); }
    if ok == 0 { return Err("无法查询当前登录用户 SID 信息。".into()); }
    // SAFETY: `GetTokenInformation(TokenUser)` 成功后对齐缓冲区首部存放有效 `TOKEN_USER`。
    let sid_ptr = unsafe { (*buf.as_ptr().cast::<TOKEN_USER>()).User.Sid };
    if sid_ptr.is_null() { return Err("当前进程令牌缺少有效用户 SID。".into()); }
    let mut wide_ptr: *mut u16 = ptr::null_mut();
    // SAFETY: `sid_ptr` 在 `buf` 存活期内有效；成功后返回系统分配宽串并立即由 `LocalFree` 释放。
    if unsafe { ConvertSidToStringSidW(sid_ptr, &mut wide_ptr) } == 0 || wide_ptr.is_null() {
        return Err("无法格式化当前用户 SID 文本。".into());
    }
    // SAFETY: `ConvertSidToStringSidW` 返回以 NUL 结尾的宽串，复制后立即释放。
    let sid = unsafe {
        let mut n = 0_usize;
        while *wide_ptr.add(n) != 0 { n += 1; }
        let s = String::from_utf16_lossy(std::slice::from_raw_parts(wide_ptr, n));
        let _ = LocalFree(wide_ptr.cast());
        s
    };
    if !sid.starts_with("S-1-") || !sid.bytes().all(|b| b.is_ascii_digit() || b == b'-' || b == b'S') {
        return Err("当前用户 SID 格式异常。".into());
    }
    let (mut n_len, mut d_len, mut use_kind) = (0_u32, 0_u32, 0 as SID_NAME_USE);
    // SAFETY: 本机当前令牌 SID 缓存于本地 LSA，传空缓冲探测账户名与域名宽字符容量。
    unsafe { let _ = LookupAccountSidW(ptr::null(), sid_ptr, ptr::null_mut(), &mut n_len, ptr::null_mut(), &mut d_len, &mut use_kind); }
    let (mut domain_user, mut user_name) = (None, None);
    if (1..=512).contains(&n_len) && d_len <= 512 {
        let (mut n_buf, mut d_buf) = (vec![0_u16; n_len as usize], vec![0_u16; d_len.max(1) as usize]);
        // SAFETY: `n_buf` 与 `d_buf` 按探测容量分配，成功后长度更新为不含结尾 NUL 的码元数。
        if unsafe { LookupAccountSidW(ptr::null(), sid_ptr, n_buf.as_mut_ptr(), &mut n_len, d_buf.as_mut_ptr(), &mut d_len, &mut use_kind) } != 0 {
            let (u, d) = (String::from_utf16_lossy(&n_buf[..n_len as usize]), String::from_utf16_lossy(&d_buf[..d_len as usize]));
            if !u.is_empty() {
                domain_user = Some(if d.is_empty() { u.clone() } else { format!("{d}\\{u}") });
                user_name = Some(u);
            }
        }
    }
    Ok(CurrentUserIdentity { sid, domain_user, user_name })
}

/// 读取指定 `HKCU` 子键下的 `REG_SZ` 字符串值（用于检测迁移历史 `Run` 键；不存在返回 `Ok(None)`）。
#[rustfmt::skip]
pub(crate) fn read_hkcu_string(subkey: &str, value_name: &str) -> Result<Option<String>, String> {
    let (sub_w, val_w) = (encode_wide(subkey), encode_wide(value_name));
    let (mut h, mut rtype, mut blen) = (ptr::null_mut::<core::ffi::c_void>() as HKEY, 0_u32, 0_u32);
    // SAFETY: 传入 NUL 结尾宽串，打开成功时配对 `RegCloseKey`。
    let code = unsafe { RegOpenKeyExW(HKEY_CURRENT_USER, sub_w.as_ptr(), 0, KEY_QUERY_VALUE, &mut h) };
    if code == ERROR_FILE_NOT_FOUND { return Ok(None); }
    if code != ERROR_SUCCESS { return Err(format!("无法读取启动项注册表（错误码 {code}）。")); }
    // SAFETY: `h` 有效，首次传空缓冲探测字节数，随后按容量读取并在末尾关闭 `h`。
    let res = unsafe {
        let p = RegQueryValueExW(h, val_w.as_ptr(), ptr::null_mut(), &mut rtype, ptr::null_mut(), &mut blen);
        if p == ERROR_FILE_NOT_FOUND { Ok(None) }
        else if p != ERROR_SUCCESS || rtype != REG_SZ { Err(format!("查询启动项注册表值异常（码 {p}）。")) }
        else if blen == 0 { Ok(Some(String::new())) }
        else {
            let mut buf = vec![0_u16; (blen as usize).div_ceil(2)];
            let r = RegQueryValueExW(h, val_w.as_ptr(), ptr::null_mut(), &mut rtype, buf.as_mut_ptr().cast(), &mut blen);
            if r != ERROR_SUCCESS { Err(format!("读取启动项注册表值失败（码 {r}）。")) }
            else { Ok(Some(String::from_utf16_lossy(&buf[..buf.iter().position(|&c| c == 0).unwrap_or(buf.len())]))) }
        }
    };
    // SAFETY: 配对关闭已打开的 `h`。
    unsafe { let _ = RegCloseKey(h); }
    res
}

/// 写入或幂等删除指定 `HKCU` 子键下的 `REG_SZ` 字符串值（删除模式绝不无故创建空子键）。
#[rustfmt::skip]
pub(crate) fn write_hkcu_string(subkey: &str, value_name: &str, value: Option<&str>) -> Result<(), String> {
    let (sub_w, val_w, mut h) = (encode_wide(subkey), encode_wide(value_name), ptr::null_mut());
    if let Some(text) = value {
        // SAFETY: 传入 NUL 结尾宽串创建或打开子键，成功后配对 `RegCloseKey`。
        let c = unsafe { RegCreateKeyExW(HKEY_CURRENT_USER, sub_w.as_ptr(), 0, ptr::null(), 0, KEY_SET_VALUE, ptr::null(), &mut h, ptr::null_mut()) };
        if c != ERROR_SUCCESS { return Err(format!("无法打开启动项注册表（错误码 {c}）。")); }
        let data = encode_wide(text);
        let blen = u32::try_from(data.len() * 2).map_err(|_| "注册表值超出长度上限。".to_string())?;
        // SAFETY: `h` 与 `data` 缓冲区均有效，长度以字节精确计算。
        let sc = unsafe { RegSetValueExW(h, val_w.as_ptr(), 0, REG_SZ, data.as_ptr().cast(), blen) };
        // SAFETY: 配对关闭 `h`。
        unsafe { let _ = RegCloseKey(h); }
        return if sc == ERROR_SUCCESS { Ok(()) } else { Err(format!("写入注册表值失败（错误码 {sc}）。")) };
    }
    // SAFETY: 删除模式下仅 `RegOpenKeyExW` 打开已有键，绝不无故创建空子键。
    let oc = unsafe { RegOpenKeyExW(HKEY_CURRENT_USER, sub_w.as_ptr(), 0, KEY_SET_VALUE, &mut h) };
    if oc == ERROR_FILE_NOT_FOUND { return Ok(()); }
    if oc != ERROR_SUCCESS { return Err(format!("打开注册表清理旧启动项失败（错误码 {oc}）。")); }
    // SAFETY: `h` 有效，删除指定值后立即 `RegCloseKey`。
    let dc = unsafe { RegDeleteValueW(h, val_w.as_ptr()) };
    // SAFETY: 配对关闭 `h`。
    unsafe { let _ = RegCloseKey(h); }
    if dc == ERROR_SUCCESS || dc == ERROR_FILE_NOT_FOUND { Ok(()) } else { Err(format!("清理旧启动项失败（错误码 {dc}）。")) }
}
