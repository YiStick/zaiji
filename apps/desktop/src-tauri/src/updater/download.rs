//! 应用更新流式 HTTPS 传输层：复用 SSRF 校验客户端，支持清单拉取与限体积流式下载。

use super::download_guard::{UpdateGuard, UpdateProgress, emit_update_progress};
use crate::pet_model_download_stream::build_download_client;
use std::{
    fs::{self, File},
    io::{BufWriter, Write},
    path::Path,
    time::{Duration, Instant},
};
use tauri::ipc::Channel;

const PROGRESS_INTERVAL: Duration = Duration::from_millis(80);
const MAX_MANIFEST_BYTES: usize = 2 * 1024 * 1024;

/// 通过 SSRF 防护客户端拉取远程更新信封 JSON（上限 2 MiB，15 秒超时）。
pub(crate) async fn fetch_manifest_text(url: &str) -> Result<String, String> {
    let client = build_download_client()?;
    let mut resp = client
        .get(url)
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| format!("检查更新网络请求失败：{e}"))?;
    let status = resp.status();
    if !status.is_success() {
        return Err(format!(
            "检查更新服务器返回异常状态（HTTP {}）。",
            status.as_u16()
        ));
    }
    if resp
        .content_length()
        .is_some_and(|len| len > MAX_MANIFEST_BYTES as u64)
    {
        return Err("更新清单体积超出安全上限。".into());
    }
    let mut body = Vec::new();
    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("读取更新清单失败：{e}"))?
    {
        if body.len().saturating_add(chunk.len()) > MAX_MANIFEST_BYTES {
            return Err("更新清单体积超出安全上限。".into());
        }
        body.extend_from_slice(&chunk);
    }
    String::from_utf8(body).map_err(|_| "更新清单不是有效的 UTF-8 JSON 文本。".into())
}

/// 将更新资产流式下载至指定暂存路径，强制执行上限校验与实时进度上报。
pub(crate) async fn download_asset_to_file(
    url: &str,
    dest_path: &Path,
    max_bytes: u64,
    mode: &'static str,
    guard: &UpdateGuard,
    on_event: &Channel<UpdateProgress>,
) -> Result<u64, String> {
    let client = build_download_client()?;
    let mut resp = guard
        .race_cancel(client.get(url).send(), "下载更新文件请求失败：")
        .await?;
    if !resp.status().is_success() {
        return Err(format!(
            "下载更新文件失败（HTTP {}）。",
            resp.status().as_u16()
        ));
    }
    let total_bytes = resp.content_length();
    if total_bytes.is_some_and(|total| total > max_bytes) {
        return Err("更新包声明体积超出安全下载上限。".into());
    }
    let file = File::create(dest_path).map_err(|e| format!("无法创建更新暂存文件：{e}"))?;
    let mut writer = BufWriter::with_capacity(64 * 1024, file);
    let mut downloaded = 0_u64;
    emit_update_progress(
        on_event,
        "downloading",
        mode,
        0,
        total_bytes,
        "正在下载更新包…",
    );
    let mut last_emit = Instant::now();
    loop {
        let next = match guard
            .race_cancel(resp.chunk(), "下载更新文件流中断：")
            .await
        {
            Ok(chunk) => chunk,
            Err(err) => {
                let _ = writer.flush();
                let _ = fs::remove_file(dest_path);
                return Err(err);
            }
        };
        let Some(chunk) = next else { break };
        downloaded = downloaded
            .checked_add(chunk.len() as u64)
            .ok_or("下载字节数溢出。")?;
        if downloaded > max_bytes {
            let _ = fs::remove_file(dest_path);
            return Err("更新包实际下载体积超出安全上限。".into());
        }
        writer
            .write_all(&chunk)
            .map_err(|e| format!("写入更新暂存文件失败：{e}"))?;
        if last_emit.elapsed() >= PROGRESS_INTERVAL {
            emit_update_progress(
                on_event,
                "downloading",
                mode,
                downloaded,
                total_bytes,
                "正在下载更新包…",
            );
            last_emit = Instant::now();
        }
    }
    writer
        .flush()
        .map_err(|e| format!("刷新更新暂存文件失败：{e}"))?;
    let done_total = total_bytes.or(Some(downloaded));
    emit_update_progress(
        on_event,
        "downloading",
        mode,
        downloaded,
        done_total,
        "更新包下载完成",
    );
    Ok(downloaded)
}
