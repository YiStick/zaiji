// 复用原生 TLS HTTP 客户端连接池（支持 WinINet 系统代理指纹动态刷新），并提供禁重定向、限时、限体积的流式字节读取辅助。
use reqwest::{Client, redirect::Policy};
use std::{
    collections::HashMap,
    sync::{Mutex, OnceLock},
    time::Duration,
};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(6);
const USER_AGENT: &str = concat!("Zaiji/", env!("CARGO_PKG_VERSION"));
const MAX_CACHED_PROXY_STATES: usize = 64;

type ClientPoolMap = Mutex<HashMap<String, &'static Client>>;

static NO_REDIRECT_HTTPS: OnceLock<ClientPoolMap> = OnceLock::new();
static NO_REDIRECT_ANY: OnceLock<ClientPoolMap> = OnceLock::new();

/// 构造禁重定向且复用系统 TLS 证书与当前时刻系统代理快照的 HTTP 客户端。
fn build_no_redirect_client(https_only: bool) -> Result<Client, String> {
    let mut builder = Client::builder()
        .tls_backend_native()
        .redirect(Policy::none())
        .connect_timeout(CONNECT_TIMEOUT)
        .user_agent(USER_AGENT);
    if https_only {
        builder = builder.https_only(true);
    }
    builder
        .build()
        .map_err(|error| format!("初始化网络客户端失败：{error}"))
}

/// 按代理配置指纹从受限连接池获取或创建共享客户端；超出状态槽位上限时严格 Fail-Closed 拒绝错配旧代理。
pub(super) fn resolve_pooled_client_for_fp(
    pool_lock: &'static OnceLock<ClientPoolMap>,
    https_only: bool,
    fp: String,
) -> Result<&'static Client, String> {
    let pool = pool_lock.get_or_init(|| Mutex::new(HashMap::new()));
    let mut map = pool.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(&cached) = map.get(&fp) {
        return Ok(cached);
    }
    if map.len() >= MAX_CACHED_PROXY_STATES {
        return Err("系统代理切换次数已达当前会话安全上限，请重启应用刷新网络连接池。".into());
    }
    let built = build_no_redirect_client(https_only)?;
    let leaked: &'static Client = Box::leak(Box::new(built));
    map.insert(fp, leaked);
    Ok(leaked)
}

/// 读取当前实时系统代理指纹并解析对应的共享 HTTP 客户端。
fn resolve_pooled_client(
    pool_lock: &'static OnceLock<ClientPoolMap>,
    https_only: bool,
) -> Result<&'static Client, String> {
    resolve_pooled_client_for_fp(
        pool_lock,
        https_only,
        crate::pet_proxy_hosts::current_proxy_fingerprint(),
    )
}

/// 获取仅允许 HTTPS 且禁用重定向的共享客户端（代理配置不变时 O(1) 复用同一实例，运行期开关代理自动切换）。
pub(crate) fn shared_https_no_redirect_client() -> Result<&'static Client, String> {
    resolve_pooled_client(&NO_REDIRECT_HTTPS, true)
}

/// 获取禁用重定向的共享客户端（供已白名单校验的头像下载复用连接池，运行期开关代理自动切换）。
pub(crate) fn shared_no_redirect_client() -> Result<&'static Client, String> {
    resolve_pooled_client(&NO_REDIRECT_ANY, false)
}

/// 使用指定客户端流式读取响应体，强制校验成功状态码与最大字节上限。
pub(crate) async fn fetch_bounded_bytes(
    client: &Client,
    url: &str,
    timeout: Duration,
    max_bytes: usize,
    label: &str,
) -> Result<Vec<u8>, String> {
    let mut response = client
        .get(url)
        .timeout(timeout)
        .send()
        .await
        .map_err(|error| format!("获取{label}失败：{error}"))?;
    if !response.status().is_success() {
        return Err(format!("{label}返回 HTTP {}", response.status()));
    }
    if response
        .content_length()
        .is_some_and(|len| len > max_bytes as u64)
    {
        return Err(format!("{label}超出响应大小限制"));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|error| format!("读取{label}失败：{error}"))?
    {
        if chunk.len() > max_bytes - bytes.len() {
            return Err(format!("{label}响应超出大小限制"));
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

#[cfg(test)]
#[path = "http_fetch_tests.rs"]
mod tests;
