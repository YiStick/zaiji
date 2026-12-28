//! 桌崽与更新下载 HTTPS URL 校验、正向代理目标 DNS 预检及 IPv4/IPv6 公网 SSRF 防护（兼容国内双栈 TUN Fake-IP 与公网 NAT64）。

use reqwest::Url;
use std::{
    net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr, ToSocketAddrs},
    sync::mpsc,
    thread,
    time::Duration,
};

const PROXY_DNS_PRECHECK_TIMEOUT: Duration = Duration::from_secs(3);

/// 判断 IPv4 是否属于国内 Clash/Mihomo/Sing-box TUN 默认 Fake-IPv4 段（`198.18.0.0/15`）。
pub(crate) fn is_tun_fake_ipv4(ip: Ipv4Addr) -> bool {
    let o = ip.octets();
    o[0] == 198 && (18..=19).contains(&o[1])
}

/// 判断 IPv6 是否属于 Sing-box/Mihomo 默认双栈 TUN Fake-IPv6 段（`fc00::/18`，严格不含真实内网 ULA `fd00::/8`）。
pub(crate) fn is_tun_fake_ipv6(ip: Ipv6Addr) -> bool {
    let seg = ip.segments();
    seg[0] == 0xfc00 && (seg[1] & 0xc000) == 0
}

/// 判断 IPv4 是否属于回环、私网、链路本地、CGNAT 或受保留网段（`allow_fake_ip` 控制是否放行 `198.18.0.0/15`）。
fn is_forbidden_ipv4(ip: Ipv4Addr, allow_fake_ip: bool) -> bool {
    let o = ip.octets();
    let is_cgnat = o[0] == 100 && (64..=127).contains(&o[1]);
    let is_reserved = o[0] == 0
        || (o[0] == 192 && o[1] == 0 && o[2] == 0)
        || (!allow_fake_ip && is_tun_fake_ipv4(ip))
        || o[0] >= 240;
    ip.is_loopback()
        || ip.is_private()
        || ip.is_link_local()
        || ip.is_unspecified()
        || ip.is_broadcast()
        || ip.is_multicast()
        || is_cgnat
        || is_reserved
}

/// 判断 IPv6 是否属于回环、链路本地、ULA（`fc00::/7`）或内嵌受禁 IPv4 的映射/NAT64 地址。
fn is_forbidden_ipv6(ip: Ipv6Addr, allow_fake_ip: bool) -> bool {
    if let Some(mapped) = ip.to_ipv4_mapped() {
        return is_forbidden_ipv4(mapped, allow_fake_ip);
    }
    let seg = ip.segments();
    if seg[0] == 0x0064 && seg[1] == 0xff9b {
        if seg[2..6] == [0, 0, 0, 0] {
            #[rustfmt::skip]
            let embedded = Ipv4Addr::new((seg[6] >> 8) as u8, (seg[6] & 0xff) as u8, (seg[7] >> 8) as u8, (seg[7] & 0xff) as u8);
            return is_forbidden_ipv4(embedded, allow_fake_ip);
        }
        return true;
    }
    let is_unique_local = (seg[0] & 0xfe00) == 0xfc00;
    let is_link_local = (seg[0] & 0xffc0) == 0xfe80;
    ip.is_loopback() || ip.is_unspecified() || ip.is_multicast() || is_unique_local || is_link_local
}

/// 判断 URL 主机名中的字面量 IP 是否受禁（字面量场景一律禁止直接填 `198.18.0.0/15` Fake-IP）。
fn is_forbidden_literal_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_forbidden_ipv4(v4, false),
        IpAddr::V6(v6) => is_forbidden_ipv6(v6, false),
    }
}

/// 判断单条连接期 DNS 解析出的目标 IP 是否受禁（放行 `198.18.0.0/15` 与公网 NAT64，拦截 `fc00::/7` ULA 与一切内网/回环）。
pub(crate) fn is_forbidden_dns_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_forbidden_ipv4(v4, true),
        IpAddr::V6(v6) => is_forbidden_ipv6(v6, true),
    }
}

/// 过滤并核验 DNS 解析出的地址列表：双栈 TUN 同时返回 `198.18.0.0/15` 与 `fc00::/18` 时剔除伴生 `fc00::/18`，继续严拦 `fd00::/8` 与孤立 `fc00::/18`。
pub(crate) fn filter_safe_dns_addrs(
    addrs: Vec<SocketAddr>,
    is_local_proxy_host: bool,
) -> Result<Vec<SocketAddr>, String> {
    if addrs.is_empty() {
        return Err("安全限制：模型下载域名未返回有效解析地址。".into());
    }
    if is_local_proxy_host {
        return Ok(addrs);
    }
    let has_fake_v4 = addrs
        .iter()
        .any(|addr| matches!(addr.ip(), IpAddr::V4(v4) if is_tun_fake_ipv4(v4)));
    let filtered: Vec<SocketAddr> = addrs
        .into_iter()
        .filter(|a| !(has_fake_v4 && matches!(a.ip(), IpAddr::V6(v6) if is_tun_fake_ipv6(v6))))
        .collect();
    if filtered.is_empty() || filtered.iter().any(|addr| is_forbidden_dns_ip(addr.ip())) {
        return Err("安全限制：模型下载域名解析到了受禁内网或回环地址。".into());
    }
    Ok(filtered)
}

/// 严格校验下载地址：仅允许标准 443 端口公网 HTTPS，剥离尾点后拦截 localhost、内网后缀、单标签主机、代理自身与非公网字面量 IP。
pub(crate) fn validate_download_url(raw: &str) -> Result<Url, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.chars().any(char::is_control) {
        return Err("模型下载地址无效。".into());
    }
    let parsed = Url::parse(trimmed).map_err(|_| "模型下载地址格式无效。".to_string())?;
    if parsed.scheme() != "https" {
        return Err("安全限制：仅允许通过 HTTPS 下载式神模型。".into());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("安全限制：下载地址不允许包含账号凭据。".into());
    }
    if parsed.port_or_known_default() != Some(443) {
        return Err("安全限制：仅允许通过标准 HTTPS 443 端口下载。".into());
    }
    let raw_host = parsed.host_str().ok_or("模型下载地址缺少有效主机名。")?;
    let clean_host = raw_host.trim_end_matches('.').to_ascii_lowercase();
    if clean_host.is_empty()
        || clean_host == "localhost"
        || clean_host.ends_with(".localhost")
        || clean_host.ends_with(".local")
        || clean_host.ends_with(".internal")
        || crate::pet_proxy_hosts::is_configured_forward_proxy_host(&clean_host)
    {
        return Err("安全限制：禁止向本机或内网域名发起模型下载。".into());
    }
    let bare_host = clean_host.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = bare_host.parse::<IpAddr>() {
        if is_forbidden_literal_ip(ip) {
            return Err("安全限制：禁止向内网、回环或保留 IP 地址下载模型。".into());
        }
    } else if !bare_host.contains('.') {
        return Err("安全限制：禁止向单标签内网主机名发起模型下载。".into());
    }
    Ok(parsed)
}

/// 判断裸域名是否属于 GitHub 官方模型/发布产物托管域（避免大陆常规系统代理模式下遭运营商 DNS 回环污染误拦）。
pub(crate) fn is_official_github_download_host(bare_host: &str) -> bool {
    matches!(
        bare_host,
        "github.com"
            | "codeload.github.com"
            | "raw.githubusercontent.com"
            | "objects.githubusercontent.com"
            | "release-assets.githubusercontent.com"
            | "github-releases.githubusercontent.com"
    )
}

/// 当启用正向代理（`CONNECT` 跳过本地 `SafePublicDnsResolver`）时，在有界超时内对自定义目标域名做本地 DNS 内网/回环预检。
#[rustfmt::skip]
pub(crate) fn precheck_proxied_target_sync(parsed: &Url) -> Result<(), String> {
    if !crate::pet_proxy_hosts::is_forward_proxy_active() { return Ok(()); }
    let host = parsed.host_str().unwrap_or("").trim_end_matches('.').to_ascii_lowercase();
    let bare = host.trim_start_matches('[').trim_end_matches(']');
    if bare.parse::<IpAddr>().is_ok() || is_official_github_download_host(bare) {
        return Ok(());
    }
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || { let _ = tx.send((host.as_str(), 443).to_socket_addrs().map(|i| i.collect::<Vec<_>>())); });
    if let Ok(Ok(addrs)) = rx.recv_timeout(PROXY_DNS_PRECHECK_TIMEOUT) && !addrs.is_empty() {
        let _ = filter_safe_dns_addrs(addrs, false)?;
    }
    Ok(())
}
