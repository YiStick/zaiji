//! 桌崽模型下载 HTTPS URL 与 IPv4/IPv6 公网 SSRF 防护校验（兼容国内 TUN Fake-IP 与 IPv6 NAT64）。

use reqwest::Url;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

/// 判断 IPv4 地址是否属于回环、内网、链路本地或保留网段。
/// `allow_fake_ip` 为 `true` 时放行 `198.18.0.0/15`（国内 Clash/Mihomo/Sing-box TUN Fake-IP 段），仅用于连接期 DNS 解析。
fn is_forbidden_ipv4(ip: Ipv4Addr, allow_fake_ip: bool) -> bool {
    let o = ip.octets();
    let is_cgnat = o[0] == 100 && (64..=127).contains(&o[1]);
    let is_fake_ip_bench = o[0] == 198 && (18..=19).contains(&o[1]);
    let is_reserved = o[0] == 0
        || (o[0] == 192 && o[1] == 0 && o[2] == 0)
        || (!allow_fake_ip && is_fake_ip_bench)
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

/// 判断 IPv6 地址是否属于回环、本地单播、链路本地、映射内网 IPv4 或嵌入内网 IPv4 的 NAT64（`64:ff9b::/96`）。
fn is_forbidden_ipv6(ip: Ipv6Addr, allow_fake_ip: bool) -> bool {
    if let Some(mapped) = ip.to_ipv4_mapped() {
        return is_forbidden_ipv4(mapped, allow_fake_ip);
    }
    let seg = ip.segments();
    // NAT64 `64:ff9b::/32`：仅对 Well-Known Prefix `64:ff9b::/96` 提取嵌入 IPv4 按公网规则判定；
    // RFC 8215 局部 NAT64（如 `64:ff9b:1::/48`）一律拒绝，防止经局部转换访问内网/回环地址。
    if seg[0] == 0x0064 && seg[1] == 0xff9b {
        if seg[2..6] == [0, 0, 0, 0] {
            let embedded = Ipv4Addr::new(
                (seg[6] >> 8) as u8,
                (seg[6] & 0xff) as u8,
                (seg[7] >> 8) as u8,
                (seg[7] & 0xff) as u8,
            );
            return is_forbidden_ipv4(embedded, allow_fake_ip);
        }
        return true;
    }
    let is_unique_local = (seg[0] & 0xfe00) == 0xfc00;
    let is_link_local = (seg[0] & 0xffc0) == 0xfe80;
    ip.is_loopback() || ip.is_unspecified() || ip.is_multicast() || is_unique_local || is_link_local
}

/// 判断 URL 字面量 IP 是否受禁（严格拦截包含 `198.18.0.0/15` 在内的所有非公网字面量 IP）。
fn is_forbidden_literal_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_forbidden_ipv4(v4, false),
        IpAddr::V6(v6) => is_forbidden_ipv6(v6, false),
    }
}

/// 判断连接期 DNS 解析出的目标 IP 是否受禁（允许国内 TUN Fake-IP 与公网 NAT64 映射，仍拦截一切内网/回环/云元数据地址）。
pub(crate) fn is_forbidden_dns_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_forbidden_ipv4(v4, true),
        IpAddr::V6(v6) => is_forbidden_ipv6(v6, true),
    }
}

/// 严格校验下载地址：仅允许公网 HTTPS，禁止凭据、控制字符、localhost 与内网地址。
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
    let host = parsed
        .host_str()
        .ok_or("模型下载地址缺少有效主机名。")?
        .to_ascii_lowercase();
    if host == "localhost"
        || host.ends_with(".localhost")
        || host.ends_with(".local")
        || host.ends_with(".internal")
        || crate::pet_proxy_hosts::is_configured_forward_proxy_host(&host)
    {
        return Err("安全限制：禁止向本机或内网域名发起模型下载。".into());
    }
    let bare_host = host.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = bare_host.parse::<IpAddr>()
        && is_forbidden_literal_ip(ip)
    {
        return Err("安全限制：禁止向内网、回环或保留 IP 地址下载模型。".into());
    }
    Ok(parsed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_tun_fake_ip_and_public_nat64_in_dns_while_blocking_private_targets() {
        let fake_ip: IpAddr = "198.18.0.42".parse().unwrap();
        assert!(!is_forbidden_dns_ip(fake_ip));
        assert!(validate_download_url("https://198.18.0.42/model.zip").is_err());

        // IPv6 NAT64 嵌入公网 IPv4 放行，嵌入回环/云元数据及 RFC 8215 局部 NAT64 必须拦截。
        assert!(!is_forbidden_dns_ip(
            "64:ff9b::140.82.112.4".parse().unwrap()
        ));
        assert!(is_forbidden_dns_ip("64:ff9b::127.0.0.1".parse().unwrap()));
        assert!(is_forbidden_dns_ip(
            "64:ff9b::169.254.169.254".parse().unwrap()
        ));
        assert!(is_forbidden_dns_ip("64:ff9b:1::127.0.0.1".parse().unwrap()));
        assert!(validate_download_url("https://[64:ff9b:1::127.0.0.1]/model.zip").is_err());

        for blocked in [
            "127.0.0.1",
            "10.0.0.1",
            "172.16.0.1",
            "192.168.1.1",
            "169.254.169.254",
            "100.64.0.1",
            "::1",
            "fc00::1",
            "fe80::1",
        ] {
            assert!(
                is_forbidden_dns_ip(blocked.parse().unwrap()),
                "should block {blocked}"
            );
        }
    }
}
