//! 提取环境变量与 Windows WinINet 系统代理中的企业域名正向代理主机，供连接期 DNS 守卫精确豁免。

use crate::autostart_registry::read_hkcu_string;
use reqwest::Url;
use std::{
    collections::HashSet, ffi::OsStr, net::IpAddr, os::windows::ffi::OsStrExt, sync::OnceLock,
};
use windows_sys::Win32::{
    Foundation::ERROR_SUCCESS,
    System::Registry::{
        HKEY, HKEY_CURRENT_USER, KEY_QUERY_VALUE, REG_DWORD, RegCloseKey, RegOpenKeyExW,
        RegQueryValueExW,
    },
};

const INTERNET_SETTINGS_SUBKEY: &str =
    "Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings";
const PROXY_ENV_VARS: [&str; 6] = [
    "HTTPS_PROXY",
    "https_proxy",
    "HTTP_PROXY",
    "http_proxy",
    "ALL_PROXY",
    "all_proxy",
];

static FORWARD_PROXY_HOSTS: OnceLock<HashSet<String>> = OnceLock::new();

fn encode_wide_nul(text: &str) -> Vec<u16> {
    OsStr::new(text)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

/// 读取 `HKCU\...\Internet Settings\ProxyEnable` 判断系统代理是否处于开启态。
fn is_wininet_proxy_enabled() -> bool {
    let subkey = encode_wide_nul(INTERNET_SETTINGS_SUBKEY);
    let name = encode_wide_nul("ProxyEnable");
    let mut handle: HKEY = std::ptr::null_mut();
    // SAFETY: `subkey` 为 NUL 结尾宽字符串，只读查询当前用户 Internet Settings 注册表键。
    let open_code = unsafe {
        RegOpenKeyExW(
            HKEY_CURRENT_USER,
            subkey.as_ptr(),
            0,
            KEY_QUERY_VALUE,
            &mut handle,
        )
    };
    if open_code != ERROR_SUCCESS || handle.is_null() {
        return false;
    }
    let mut reg_type: u32 = 0;
    let mut val: u32 = 0;
    let mut len = std::mem::size_of::<u32>() as u32;
    // SAFETY: `handle` 有效，`val` 为 4 字节栈上缓冲，读取后立即关闭注册表句柄。
    let read_code = unsafe {
        RegQueryValueExW(
            handle,
            name.as_ptr(),
            std::ptr::null_mut(),
            &mut reg_type,
            (&raw mut val).cast::<u8>(),
            &mut len,
        )
    };
    // SAFETY: `handle` 已成功打开且在此处仅关闭一次。
    unsafe {
        RegCloseKey(handle);
    }
    read_code == ERROR_SUCCESS && reg_type == REG_DWORD && val != 0
}

/// 解析代理配置串（支持完整 URL、`host:port` 及 `http=h1:80;https=h2:443` 分协议格式），提取非 IP 域名主机。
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
        let host = host_raw.to_ascii_lowercase();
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

fn load_system_proxy_hosts() -> HashSet<String> {
    let mut set = HashSet::new();
    for key in PROXY_ENV_VARS {
        if let Ok(val) = std::env::var(key) {
            for host in extract_proxy_hosts_from_spec(&val) {
                set.insert(host);
            }
        }
    }
    if is_wininet_proxy_enabled()
        && let Ok(Some(server)) = read_hkcu_string(INTERNET_SETTINGS_SUBKEY, "ProxyServer")
    {
        for host in extract_proxy_hosts_from_spec(&server) {
            set.insert(host);
        }
    }
    set
}

/// 判断指定域名是否为本机环境变量或系统设置显式配置的正向代理域名。
pub(crate) fn is_configured_forward_proxy_host(host: &str) -> bool {
    let lower = host.trim().to_ascii_lowercase();
    FORWARD_PROXY_HOSTS
        .get_or_init(load_system_proxy_hosts)
        .contains(&lower)
}
