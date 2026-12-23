// 启动前网易接口连通性探测：只测 DNS 解析与 TCP 连接耗时，判断网络或代理是否拖慢游戏启动。
// 不发送任何请求内容，不保存解析出的 IP 地址，只报告耗时和是否落入代理的假 IP 网段。
use serde::Serialize;
use std::net::{IpAddr, TcpStream, ToSocketAddrs};
use std::time::{Duration, Instant};

// 探测目标均为公开域名；与游戏登录、服务器列表使用的网易接口同属一个域名族。
const HOSTS: &[&str] = &["mpay.netease.com", "g37.gdl.netease.com", "www.163.com"];
// 单次连接最长等待 3 秒，超时按失败记录，三个目标并行探测，总耗时不超过此值加解析时间。
const CONNECT_TIMEOUT: Duration = Duration::from_secs(3);
// 游戏接口使用 HTTPS，只建立 TCP 连接，不做 TLS 握手。
const HTTPS_PORT: u16 = 443;

/// 单个目标的探测结果；未知值为空，失败原因只用固定短语，不含地址或系统错误文本。
#[derive(Serialize, Debug, PartialEq)]
pub struct NetworkProbeItem {
    // 目标域名。
    pub host: &'static str,
    // 域名解析耗时，单位毫秒；解析失败为空。
    pub dns_ms: Option<f64>,
    // TCP 连接耗时，单位毫秒，不含解析；未连接或失败为空。
    pub connect_ms: Option<f64>,
    // 解析结果是否落在 198.18.0.0/15，通常说明域名流量被代理软件的假 IP 模式接管。
    pub fake_ip: bool,
    // dns_failed、connect_timeout、connect_failed 之一；成功为空。
    pub error: Option<&'static str>,
}

/// ip 为解析得到的地址；代理软件的假 IP 通常取自 198.18.0.0/15 基准测试网段。
fn is_fake_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => v4.octets()[0] == 198 && matches!(v4.octets()[1], 18 | 19),
        IpAddr::V6(_) => false,
    }
}

/// host 与 port 为目标；timeout 为连接上限。解析和连接分别计时，失败不会 panic。
fn probe_host(host: &'static str, port: u16, timeout: Duration) -> NetworkProbeItem {
    let mut item = NetworkProbeItem {
        host,
        dns_ms: None,
        connect_ms: None,
        fake_ip: false,
        error: None,
    };
    let dns_began = Instant::now();
    let resolved = (host, port).to_socket_addrs();
    let Some(address) = resolved
        .ok()
        .and_then(|mut addresses| addresses.find(|address| address.is_ipv4()))
    else {
        item.error = Some("dns_failed");
        return item;
    };
    item.dns_ms = Some(dns_began.elapsed().as_secs_f64() * 1000.0);
    item.fake_ip = is_fake_ip(address.ip());
    let connect_began = Instant::now();
    match TcpStream::connect_timeout(&address, timeout) {
        Ok(_) => item.connect_ms = Some(connect_began.elapsed().as_secs_f64() * 1000.0),
        Err(error) if error.kind() == std::io::ErrorKind::TimedOut => {
            item.error = Some("connect_timeout")
        }
        Err(_) => item.error = Some("connect_failed"),
    }
    item
}

// 并行探测全部目标；返回顺序与 HOSTS 一致。探测失败只体现在结果里，不影响游戏启动。
pub fn probe_netease_network() -> Result<Vec<NetworkProbeItem>, String> {
    let handles: Vec<_> = HOSTS
        .iter()
        .copied()
        .map(|host| std::thread::spawn(move || probe_host(host, HTTPS_PORT, CONNECT_TIMEOUT)))
        .collect();
    handles
        .into_iter()
        .map(|handle| {
            handle
                .join()
                .map_err(|_| "网络探测线程异常退出".to_string())
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    #[test]
    fn recognizes_only_the_proxy_fake_ip_range() {
        assert!(is_fake_ip("198.18.0.84".parse().unwrap()));
        assert!(is_fake_ip("198.19.255.1".parse().unwrap()));
        assert!(!is_fake_ip("198.20.0.1".parse().unwrap()));
        assert!(!is_fake_ip("123.58.180.7".parse().unwrap()));
        assert!(!is_fake_ip("::1".parse().unwrap()));
    }

    #[test]
    fn reports_connect_time_for_a_reachable_local_port() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let item = probe_host("127.0.0.1", port, Duration::from_secs(2));
        assert_eq!(item.error, None);
        assert!(item.dns_ms.is_some() && item.connect_ms.is_some());
        assert!(!item.fake_ip);
    }

    #[test]
    fn reports_failure_without_connect_time_for_a_closed_port() {
        let port = TcpListener::bind("127.0.0.1:0")
            .unwrap()
            .local_addr()
            .unwrap()
            .port();
        let item = probe_host("127.0.0.1", port, Duration::from_millis(500));
        assert!(item.connect_ms.is_none());
        assert!(matches!(
            item.error,
            Some("connect_failed" | "connect_timeout")
        ));
    }
}
