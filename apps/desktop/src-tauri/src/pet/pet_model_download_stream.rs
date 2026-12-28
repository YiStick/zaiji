// 模型与更新 HTTPS 流式下载客户端：动态感知 WinINet 代理切换、双栈 Fake-IP 过滤、正向代理目标 DNS 预检与 Range 续传。
#[rustfmt::skip]
use crate::pet_model_download_guard::{
    DownloadGuard, filter_safe_dns_addrs, precheck_proxied_target_sync, validate_download_url,
};
use reqwest::{
    Client, StatusCode, Url,
    dns::{Addrs, Name, Resolve, Resolving},
    header,
    redirect::Policy,
};
use serde::Serialize;
#[rustfmt::skip]
use std::{
    fs::{self, OpenOptions}, io::{BufWriter, Write}, net::{SocketAddr, ToSocketAddrs},
    path::Path, sync::{Arc, Mutex}, time::{Duration, Instant},
};
use tauri::ipc::Channel;

const PROGRESS_EMIT_INTERVAL: Duration = Duration::from_millis(80);

/// 经 Tauri Channel 推送给前端的下载与安装阶段进度。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PetDownloadProgress {
    pub model_id: String,
    pub stage: &'static str,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
}

static DOWNLOAD_CLIENT: Mutex<Option<(String, Client)>> = Mutex::new(None);

/// 连接期 DNS 解析守卫：拦截 DNS 重绑定至内网/回环/云元数据 IP；兼容国内双栈 TUN Fake-IP、公网 NAT64 及显式配置的正向代理主机。
struct SafePublicDnsResolver;

impl Resolve for SafePublicDnsResolver {
    fn resolve(&self, name: Name) -> Resolving {
        let host = name.as_str().trim_end_matches('.').to_owned();
        Box::pin(async move {
            let is_local_proxy_host = host.eq_ignore_ascii_case("localhost")
                || crate::pet_proxy_hosts::is_configured_forward_proxy_host(&host);
            let addrs = tauri::async_runtime::spawn_blocking(move || {
                (host.as_str(), 0)
                    .to_socket_addrs()
                    .map(|iter| iter.collect::<Vec<SocketAddr>>())
            })
            .await
            .map_err(|err| -> Box<dyn std::error::Error + Send + Sync> { Box::new(err) })?
            .map_err(|err| -> Box<dyn std::error::Error + Send + Sync> { Box::new(err) })?;
            let safe = filter_safe_dns_addrs(addrs, is_local_proxy_host).map_err(
                |msg| -> Box<dyn std::error::Error + Send + Sync> {
                    Box::new(std::io::Error::new(
                        std::io::ErrorKind::PermissionDenied,
                        msg,
                    ))
                },
            )?;
            let boxed: Addrs = Box::new(safe.into_iter());
            Ok(boxed)
        })
    }
}

/// 异步校验下载 URL 并在正向代理开启时执行首跳目标域名本地 DNS 内网/回环预检。
pub(crate) async fn precheck_url_target_dns_if_proxied(raw_url: &str) -> Result<Url, String> {
    let parsed = validate_download_url(raw_url)?;
    let check_url = parsed.clone();
    tauri::async_runtime::spawn_blocking(move || precheck_proxied_target_sync(&check_url))
        .await
        .map_err(|e| format!("下载目标地址安全预检中止：{e}"))??;
    Ok(parsed)
}

/// 获取按 WinINet/环境变量代理指纹动态刷新的共享 HTTPS 客户端（最多跟随 6 跳公开 HTTPS 重定向并逐跳预检）。
pub(crate) fn build_download_client() -> Result<Client, String> {
    let fp = crate::pet_proxy_hosts::current_proxy_fingerprint();
    let mut cache = DOWNLOAD_CLIENT.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((saved_fp, client)) = cache.as_ref()
        && saved_fp == &fp
    {
        return Ok(client.clone());
    }
    let policy = Policy::custom(|attempt| {
        if attempt.previous().len() >= 6 {
            return attempt.error("模型下载重定向次数过多。");
        }
        let next_url = match validate_download_url(attempt.url().as_str()) {
            Ok(u) => u,
            Err(message) => return attempt.error(message),
        };
        if let Err(message) = precheck_proxied_target_sync(&next_url) {
            return attempt.error(message);
        }
        attempt.follow()
    });
    let client = Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(30))
        .dns_resolver(Arc::new(SafePublicDnsResolver))
        .redirect(policy)
        .user_agent("Zaiji-Desktop-Pet-Downloader/1.0")
        .build()
        .map_err(|error| format!("初始化下载客户端失败：{error}"))?;
    *cache = Some((fp, client.clone()));
    Ok(client)
}

/// 从 `Content-Range: bytes start-end/total` 响应头中提取完整文件总字节数。
fn parse_content_range_total(headers: &header::HeaderMap) -> Option<u64> {
    let value = headers.get(header::CONTENT_RANGE)?.to_str().ok()?;
    let (_, total) = value.rsplit_once('/')?;
    total.trim().parse::<u64>().ok()
}

/// 向前端推送一次下载阶段进度；前端窗口关闭或忽略时不中断任务。
#[rustfmt::skip]
pub(crate) fn emit_progress(
    on_event: &Channel<PetDownloadProgress>, model_id: &str, stage: &'static str,
    downloaded_bytes: u64, total_bytes: Option<u64>,
) {
    let _ = on_event.send(PetDownloadProgress { model_id: model_id.to_owned(), stage, downloaded_bytes, total_bytes });
}

/// 执行流式下载写入 `.part`（含正向代理首跳目标 DNS 预检、Range 续传、416 回退重下与取消检查）。
#[allow(clippy::too_many_arguments)]
#[rustfmt::skip]
pub(crate) async fn stream_to_part(
    client: &Client, url: &str, part_path: &Path, mut resume_offset: u64, max_bytes: u64,
    guard: &DownloadGuard, model_id: &str, on_event: &Channel<PetDownloadProgress>,
) -> Result<u64, String> {
    let verified_url = precheck_url_target_dns_if_proxied(url).await?;
    let mut request = client.get(verified_url.clone());
    if resume_offset > 0 { request = request.header(header::RANGE, format!("bytes={resume_offset}-")); }
    let mut response = guard.race_cancel(request.send(), "模型下载请求失败：").await?;
    if response.status() == StatusCode::RANGE_NOT_SATISFIABLE && resume_offset > 0 {
        let _ = fs::remove_file(part_path);
        resume_offset = 0;
        response = guard.race_cancel(client.get(verified_url).send(), "模型重试下载失败：").await?;
    }
    let status = response.status();
    if status != StatusCode::OK && status != StatusCode::PARTIAL_CONTENT {
        return Err(format!("模型下载服务器返回异常状态码：{status}"));
    }
    let append = status == StatusCode::PARTIAL_CONTENT && resume_offset > 0;
    let mut downloaded = if append { resume_offset } else { 0 };
    let total_bytes = if append {
        parse_content_range_total(response.headers()).or_else(|| response.content_length().map(|len| downloaded.saturating_add(len)))
    } else {
        response.content_length()
    };
    if total_bytes.is_some_and(|total| total > max_bytes) {
        return Err("模型包声明体积超出安全下载上限。".into());
    }
    let file = OpenOptions::new().create(true).write(true).append(append).truncate(!append).open(part_path)
        .map_err(|error| format!("无法打开模型暂存文件：{error}"))?;
    let mut writer = BufWriter::with_capacity(64 * 1024, file);
    emit_progress(on_event, model_id, "downloading", downloaded, total_bytes);
    let mut last_emit = Instant::now();
    loop {
        let next = match guard.race_cancel(response.chunk(), "读取模型下载流中断：").await {
            Ok(v) => v,
            Err(err) => { let _ = writer.flush(); return Err(err); }
        };
        let Some(chunk) = next else { break };
        downloaded = downloaded.checked_add(chunk.len() as u64).ok_or("下载字节数溢出。")?;
        if downloaded > max_bytes {
            let _ = fs::remove_file(part_path);
            return Err("模型包实际下载体积超出安全上限。".into());
        }
        writer.write_all(&chunk).map_err(|error| format!("写入模型暂存文件失败：{error}"))?;
        if last_emit.elapsed() >= PROGRESS_EMIT_INTERVAL {
            emit_progress(on_event, model_id, "downloading", downloaded, total_bytes);
            last_emit = Instant::now();
        }
    }
    writer.flush().map_err(|error| format!("刷新模型暂存文件失败：{error}"))?;
    emit_progress(on_event, model_id, "downloading", downloaded, total_bytes);
    Ok(downloaded)
}
