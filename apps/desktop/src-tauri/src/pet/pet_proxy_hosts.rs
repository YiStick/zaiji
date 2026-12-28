//! 实时提取环境变量与 Windows WinINet 系统代理状态（配置指纹、HTTPS 正向代理启用态及企业代理域名白名单）。

use crate::autostart_registry::read_hkcu_string;
use reqwest::Url;
use std::{collections::HashSet, ffi::OsStr, net::IpAddr, os::windows::ffi::OsStrExt};
#[rustfmt::skip]
use windows_sys::Win32::{
    Foundation::ERROR_SUCCESS,
    System::Registry::{HKEY, HKEY_CURRENT_USER, KEY_QUERY_VALUE, REG_DWORD, REG_QWORD, RegCloseKey, RegOpenKeyExW, RegQueryValueExW},
};

const INTERNET_SETTINGS_SUBKEY: &str =
    "Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings";
#[rustfmt::skip]
const PROXY_ENV_VARS: [&str; 6] = ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"];
const HTTPS_PROXY_ENV_VARS: [&str; 4] = ["HTTPS_PROXY", "https_proxy", "ALL_PROXY", "all_proxy"];
const NO_PROXY_ENV_VARS: [&str; 2] = ["NO_PROXY", "no_proxy"];

/// 本机当前时刻的代理状态快照（零 `OnceLock` 固化，支持运行期开关系统代理动态生效）。
pub(crate) struct SystemProxySnapshot {
    /// 用于驱动 `reqwest::Client` 连接池按需重建的稳定配置指纹。
    pub(crate) fingerprint: String,
    /// 当前是否存在会接管 `https://` `CONNECT` 请求的正向代理。
    pub(crate) https_proxy_active: bool,
    /// 已配置的企业域名正向代理主机集合（小写、已剥离尾部句点）。
    pub(crate) hosts: HashSet<String>,
}

/// 将 UTF-8 字符串编码为以 NUL 结尾的 Win32 UTF-16 宽字符数组。
fn encode_wide_nul(text: &str) -> Vec<u16> {
    OsStr::new(text).encode_wide().chain([0]).collect()
}

/// 读取 `HKCU\...\Internet Settings\ProxyEnable`（兼容 `REG_DWORD` 与企业组策略 `REG_QWORD`）判断系统代理是否开启。
#[rustfmt::skip]
fn is_wininet_proxy_enabled() -> bool {
    let (subkey, name, mut handle) = (encode_wide_nul(INTERNET_SETTINGS_SUBKEY), encode_wide_nul("ProxyEnable"), std::ptr::null_mut() as HKEY);
    // SAFETY: `subkey` 为 NUL 结尾宽字符串，只读查询当前用户 Internet Settings 注册表键。
    let open_code = unsafe { RegOpenKeyExW(HKEY_CURRENT_USER, subkey.as_ptr(), 0, KEY_QUERY_VALUE, &mut handle) };
    if open_code != ERROR_SUCCESS || handle.is_null() { return false; }
    let (mut reg_type, mut buf, mut len) = (0_u32, [0_u8; 8], 8_u32);
    // SAFETY: `handle` 有效，`buf` 为 8 字节栈上缓冲，读取后立即关闭注册表句柄。
    let read_code = unsafe { RegQueryValueExW(handle, name.as_ptr(), std::ptr::null_mut(), &mut reg_type, buf.as_mut_ptr(), &mut len) };
    // SAFETY: `handle` 已成功打开且在此处仅关闭一次。
    unsafe { RegCloseKey(handle); }
    if read_code != ERROR_SUCCESS { return false; }
    match (reg_type, len) {
        (REG_DWORD, 4) => u32::from_ne_bytes([buf[0], buf[1], buf[2], buf[3]]) != 0,
        (REG_QWORD, 8) => u64::from_ne_bytes(buf) != 0,
        _ => false,
    }
}

/// 判断 WinINet `ProxyServer` 配置串是否包含适用于 `https://` 流量的代理项（无前缀全局项或 `https=`/`socks=`/`all=` 项）。
pub(crate) fn spec_applies_to_https(spec: &str) -> bool {
    for raw_part in spec.split([';', ' ']) {
        let entry = raw_part.trim();
        if entry.is_empty() {
            continue;
        }
        if let Some((lhs, rhs)) = entry.split_once('=')
            && !lhs.is_empty()
            && lhs.bytes().all(|b| b.is_ascii_alphanumeric())
        {
            if !rhs.trim().is_empty()
                && (lhs.eq_ignore_ascii_case("https")
                    || lhs.to_ascii_lowercase().starts_with("socks")
                    || lhs.eq_ignore_ascii_case("all"))
            {
                return true;
            }
            continue;
        }
        return true;
    }
    false
}

/// 解析代理配置串（支持完整 URL、`host:port` 及 `http=h1:80;https=h2:443` 分协议格式），提取剥离尾点后的非 IP 域名主机。
pub(crate) fn extract_proxy_hosts_from_spec(spec: &str) -> Vec<String> {
    let mut hosts = Vec::new();
    for raw_part in spec.split([';', ' ']) {
        let mut entry = raw_part.trim();
        if entry.is_empty() {
            continue;
        }
        if let Some((lhs, rhs)) = entry.split_once('=')
            && !lhs.is_empty()
            && lhs.bytes().all(|b| b.is_ascii_alphanumeric())
        {
            entry = rhs.trim();
        }
        if entry.is_empty() {
            continue;
        }
        let candidate = if entry.contains("://") {
            entry.to_owned()
        } else {
            format!("http://{entry}")
        };
        let Ok(parsed) = Url::parse(&candidate) else {
            continue;
        };
        let Some(host_raw) = parsed.host_str() else {
            continue;
        };
        let host = host_raw.trim_end_matches('.').to_ascii_lowercase();
        let bare = host.trim_start_matches('[').trim_end_matches(']');
        if bare.is_empty() || bare == "localhost" || bare.parse::<IpAddr>().is_ok() {
            continue;
        }
        if !hosts.contains(&host) {
            hosts.push(host);
        }
    }
    hosts
}

/// 采集当前实时环境变量与 WinINet 注册表代理快照。
#[rustfmt::skip]
pub(crate) fn snapshot_system_proxy() -> SystemProxySnapshot {
    let (mut fp, mut hosts, mut https_proxy_active) = (String::with_capacity(128), HashSet::new(), false);
    for key in PROXY_ENV_VARS {
        if let Ok(val) = std::env::var(key) {
            let trimmed = val.trim();
            if !trimmed.is_empty() {
                fp.push_str(&format!("{key}={trimmed}|"));
                if HTTPS_PROXY_ENV_VARS.contains(&key) { https_proxy_active = true; }
                for host in extract_proxy_hosts_from_spec(trimmed) { hosts.insert(host); }
            }
        }
    }
    for key in NO_PROXY_ENV_VARS {
        if let Ok(val) = std::env::var(key) && !val.trim().is_empty() {
            fp.push_str(&format!("{key}={}|", val.trim()));
        }
    }
    let enabled = is_wininet_proxy_enabled();
    let server = read_hkcu_string(INTERNET_SETTINGS_SUBKEY, "ProxyServer").ok().flatten().unwrap_or_default();
    let bypass = read_hkcu_string(INTERNET_SETTINGS_SUBKEY, "ProxyOverride").ok().flatten().unwrap_or_default();
    let pac = read_hkcu_string(INTERNET_SETTINGS_SUBKEY, "AutoConfigURL").ok().flatten().unwrap_or_default();
    let (eff_srv, eff_byp) = if enabled { (server.trim(), bypass.trim()) } else { ("", "") };
    fp.push_str(&format!("wininet:{enabled}|{eff_srv}|{eff_byp}|{}", pac.trim()));
    if enabled && spec_applies_to_https(&server) {
        https_proxy_active = true;
        for host in extract_proxy_hosts_from_spec(&server) { hosts.insert(host); }
    }
    if !pac.trim().is_empty() { https_proxy_active = true; }
    SystemProxySnapshot { fingerprint: fp, https_proxy_active, hosts }
}

/// 获取当前系统代理与环境变量配置指纹（供共享 HTTP 客户端动态刷新）。
pub(crate) fn current_proxy_fingerprint() -> String {
    snapshot_system_proxy().fingerprint
}

/// 判断当前是否启用了会跳过本地 `Resolve` 直接发送 `CONNECT` 的 HTTPS 正向代理。
pub(crate) fn is_forward_proxy_active() -> bool {
    snapshot_system_proxy().https_proxy_active
}

/// 判断指定域名（自动剥离尾部 FQDN 句点）是否为本机当前显式配置的正向代理域名。
pub(crate) fn is_configured_forward_proxy_host(host: &str) -> bool {
    let lower = host.trim().trim_end_matches('.').to_ascii_lowercase();
    !lower.is_empty() && snapshot_system_proxy().hosts.contains(&lower)
}
