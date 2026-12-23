// 复用原生 TLS HTTP 客户端连接池，并提供禁重定向、限时、限体积的流式字节读取辅助。
use reqwest::{Client, redirect::Policy};
use std::{sync::OnceLock, time::Duration};

// 连接阶段默认超时，单次请求总超时由调用方传入。
const CONNECT_TIMEOUT: Duration = Duration::from_secs(6);
// 统一客户端标识，便于服务端识别正常桌面请求。
const USER_AGENT: &str = concat!("Zaiji/", env!("CARGO_PKG_VERSION"));

static NO_REDIRECT_HTTPS: OnceLock<Result<Client, String>> = OnceLock::new();
static NO_REDIRECT_ANY: OnceLock<Result<Client, String>> = OnceLock::new();

/// 构造禁重定向且复用系统 TLS 证书与代理的共享 HTTP 客户端。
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

/// 获取仅允许 HTTPS 且禁用重定向的共享客户端（复用 TLS 会话与连接池）。
pub(crate) fn shared_https_no_redirect_client() -> Result<&'static Client, String> {
    NO_REDIRECT_HTTPS
        .get_or_init(|| build_no_redirect_client(true))
        .as_ref()
        .map_err(Clone::clone)
}

/// 获取禁用重定向的共享客户端（供已白名单校验的头像下载复用连接池）。
pub(crate) fn shared_no_redirect_client() -> Result<&'static Client, String> {
    NO_REDIRECT_ANY
        .get_or_init(|| build_no_redirect_client(false))
        .as_ref()
        .map_err(Clone::clone)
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
