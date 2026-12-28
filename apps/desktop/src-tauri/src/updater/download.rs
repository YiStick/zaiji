//! 应用更新流式 HTTPS 传输层：复用 SSRF 校验客户端，支持清单拉取、独占防联接落盘与半成品即用即焚。

use super::download_guard::{UpdateGuard, UpdateProgress, emit_update_progress};
use crate::{
    pet_model_download_stream::{build_download_client, precheck_url_target_dns_if_proxied},
    protocol_utils::is_forbidden_file_reparse,
};
use std::{
    fs::{self, File, OpenOptions},
    io::{BufWriter, ErrorKind, Write},
    os::windows::fs::OpenOptionsExt,
    path::Path,
    time::{Duration, Instant},
};
use tauri::ipc::Channel;
use windows_sys::Win32::Storage::FileSystem::FILE_FLAG_OPEN_REPARSE_POINT;

const PROGRESS_INTERVAL: Duration = Duration::from_millis(80);
const MAX_MANIFEST_BYTES: usize = 2 * 1024 * 1024;

/// 暂存下载文件 RAII 守卫：未提交时（含超限、中断、取消或异步丢弃）先不刷盘关闭句柄再彻底删除半成品。
pub(crate) struct PartialDownloadGuard<'a> {
    writer: Option<BufWriter<File>>,
    path: &'a Path,
    committed: bool,
}

impl<'a> PartialDownloadGuard<'a> {
    /// 预清理既有普通旧文件并以 `create_new(true) + FILE_FLAG_OPEN_REPARSE_POINT` 独占创建受保护下载句柄。
    pub(crate) fn open_exclusive(dest_path: &'a Path) -> Result<Self, String> {
        match fs::symlink_metadata(dest_path) {
            Ok(meta) if !meta.is_file() || is_forbidden_file_reparse(dest_path, &meta) => {
                return Err("更新暂存目标路径形态异常，已拒绝写入。".into());
            }
            Ok(_) => match fs::remove_file(dest_path) {
                Ok(()) => {}
                Err(e) if e.kind() == ErrorKind::NotFound => {}
                Err(e) => return Err(format!("无法清理旧更新暂存文件：{e}")),
            },
            Err(e) if e.kind() == ErrorKind::NotFound => {}
            Err(e) => return Err(format!("无法核验更新暂存路径状态：{e}")),
        }
        let file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .open(dest_path)
            .map_err(|e| format!("无法独占创建更新暂存文件：{e}"))?;
        Ok(Self {
            writer: Some(BufWriter::with_capacity(64 * 1024, file)),
            path: dest_path,
            committed: false,
        })
    }

    /// 将单块流式下载字节写入受保护暂存缓冲流。
    pub(crate) fn write_chunk(&mut self, chunk: &[u8]) -> Result<(), String> {
        if let Some(w) = self.writer.as_mut() {
            w.write_all(chunk)
                .map_err(|e| format!("写入更新暂存文件失败：{e}"))?;
        }
        Ok(())
    }

    /// 刷盘提交完整下载内容并解除析构自动删除守卫。
    pub(crate) fn commit(mut self) -> Result<(), String> {
        if let Some(mut w) = self.writer.take() {
            w.flush()
                .map_err(|e| format!("刷新更新暂存文件失败：{e}"))?;
        }
        self.committed = true;
        Ok(())
    }
}

impl Drop for PartialDownloadGuard<'_> {
    fn drop(&mut self) {
        if !self.committed {
            if let Some(w) = self.writer.take() {
                let _ = w.into_parts();
            }
            let _ = fs::remove_file(self.path);
        }
    }
}

/// 通过 SSRF 防护客户端拉取远程更新信封 JSON（上限 2 MiB，15 秒超时）。
pub(crate) async fn fetch_manifest_text(url: &str) -> Result<String, String> {
    let verified_url = precheck_url_target_dns_if_proxied(url).await?;
    let client = build_download_client()?;
    let mut resp = client
        .get(verified_url)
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

/// 将更新资产流式下载至指定暂存路径，强制执行上限校验、实时进度上报与半成品自动销毁。
pub(crate) async fn download_asset_to_file(
    url: &str,
    dest_path: &Path,
    max_bytes: u64,
    mode: &'static str,
    guard: &UpdateGuard,
    on_event: &Channel<UpdateProgress>,
) -> Result<u64, String> {
    let verified_url = precheck_url_target_dns_if_proxied(url).await?;
    let client = build_download_client()?;
    let mut resp = guard
        .race_cancel(client.get(verified_url).send(), "下载更新文件请求失败：")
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
    let mut partial = PartialDownloadGuard::open_exclusive(dest_path)?;
    emit_update_progress(
        on_event,
        "downloading",
        mode,
        0,
        total_bytes,
        "正在下载更新包…",
    );
    let (mut downloaded, mut last_emit) = (0_u64, Instant::now());
    while let Some(chunk) = guard
        .race_cancel(resp.chunk(), "下载更新文件流中断：")
        .await?
    {
        downloaded = downloaded
            .checked_add(chunk.len() as u64)
            .ok_or_else(|| "下载字节数溢出。".to_string())?;
        if downloaded > max_bytes {
            return Err("更新包实际下载体积超出安全上限。".into());
        }
        partial.write_chunk(&chunk)?;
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
    partial.commit()?;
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
