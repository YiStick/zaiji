//! 虚拟定位 Nominatim 地点检索后端受控代理：固定端点、有界排队 1 req/s 进程级限速、64 KiB 响应上限与零 Referer 泄露。

use crate::http_fetch::{fetch_bounded_bytes, shared_https_no_redirect_client};
use reqwest::Url;
use serde::{Deserialize, Serialize};
use std::{
    sync::{Mutex, OnceLock},
    time::{Duration, Instant},
};
use tauri::WebviewWindow;

const NOMINATIM_SEARCH_URL: &str = "https://nominatim.openstreetmap.org/search";
const MAX_GEOCODE_QUERY_CHARS: usize = 120;
const MAX_GEOCODE_RESPONSE_BYTES: usize = 64 * 1024;
const MIN_REQUEST_INTERVAL: Duration = Duration::from_millis(1000);
/// 最大允许预约排队等待时长（与单次最小间隔一致，超出时立即快速拒绝且不推进水位，数学保证最多 1 个睡眠等待线程）。
const MAX_GEOCODE_QUEUE_WAIT: Duration = Duration::from_millis(1000);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(10);

static LAST_GEOCODE_AT: OnceLock<Mutex<Option<Instant>>> = OnceLock::new();

/// 返回给前端的标准化 WGS84 坐标检索结果（与前端 `Place` 契约严格一致）。
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GeocodedPlace {
    pub name: String,
    pub lat: f64,
    pub lng: f64,
}

#[derive(Deserialize)]
struct NominatimRow {
    lat: String,
    lon: String,
    display_name: Option<String>,
}

/// 校验 WGS84 十进制度数坐标是否有限且位于地球合法区间。
pub(crate) fn is_valid_wgs84(lat: f64, lng: f64) -> bool {
    lat.is_finite() && lng.is_finite() && lat.abs() <= 90.0 && lng.abs() <= 180.0
}

/// 解析 Nominatim `jsonv2` 响应字节，提取首条合法地点（空数组或越界坐标返回 `Ok(None)`）。
pub(crate) fn parse_nominatim_response(
    raw_bytes: &[u8],
    fallback_query: &str,
) -> Result<Option<GeocodedPlace>, String> {
    if raw_bytes.len() > MAX_GEOCODE_RESPONSE_BYTES {
        return Err("地点搜索响应超出大小限制".into());
    }
    let rows: Vec<NominatimRow> =
        serde_json::from_slice(raw_bytes).map_err(|e| format!("解析地点响应失败：{e}"))?;
    let Some(first) = rows.first() else {
        return Ok(None);
    };
    let (Ok(lat), Ok(lng)) = (first.lat.parse::<f64>(), first.lon.parse::<f64>()) else {
        return Ok(None);
    };
    if !is_valid_wgs84(lat, lng) {
        return Ok(None);
    }
    let name = first
        .display_name
        .as_deref()
        .and_then(|d| d.split(',').next())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(fallback_query)
        .to_owned();
    Ok(Some(GeocodedPlace { name, lat, lng }))
}

/// 校验并构造固定指向 `nominatim.openstreetmap.org` 的安全查询 URL。
pub(crate) fn build_nominatim_query_url(raw_query: &str) -> Result<Option<(String, Url)>, String> {
    let trimmed = raw_query.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    if trimmed.chars().any(char::is_control) || trimmed.chars().count() > MAX_GEOCODE_QUERY_CHARS {
        return Err("地点搜索关键词包含非法字符或超出长度上限。".into());
    }
    let url = Url::parse_with_params(
        NOMINATIM_SEARCH_URL,
        &[
            ("format", "jsonv2"),
            ("limit", "1"),
            ("accept-language", "zh-CN"),
            ("q", trimmed),
        ],
    )
    .map_err(|e| format!("构造地点搜索地址失败：{e}"))?;
    Ok(Some((trimmed.to_owned(), url)))
}

/// 纯同步预约限速槽位：当预计等待 `> 1000ms` 时不推进 `*next_allowed` 并直接快速拒绝。
pub(crate) fn reserve_geocode_delay(
    next_allowed: &mut Option<Instant>,
    now: Instant,
) -> Result<Duration, String> {
    let scheduled = match *next_allowed {
        Some(ts) if ts > now => ts,
        _ => now,
    };
    let wait = scheduled.saturating_duration_since(now);
    if wait > MAX_GEOCODE_QUEUE_WAIT {
        return Err("地点搜索请求过于频繁，请稍候片刻再试。".into());
    }
    *next_allowed = Some(scheduled + MIN_REQUEST_INTERVAL);
    Ok(wait)
}

/// 遵循 OSMF 公共接口规范执行有界预约式进程级 `>= 1000ms` 限速（全进程最多 1 个排队线程，锁内零 `.await`）。
async fn acquire_rate_limit_slot() -> Result<(), String> {
    let gate = LAST_GEOCODE_AT.get_or_init(|| Mutex::new(None));
    let wait = {
        let mut next_allowed = gate.lock().unwrap_or_else(|e| e.into_inner());
        reserve_geocode_delay(&mut next_allowed, Instant::now())?
    };
    if !wait.is_zero() {
        let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(wait)).await;
    }
    Ok(())
}

/// Tauri 命令：经后端受控 HTTPS 客户端检索虚拟定位地点名称（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) async fn search_location_place(
    window: WebviewWindow,
    query: String,
) -> Result<Option<GeocodedPlace>, String> {
    crate::window_acl::require_main_window(&window)?;
    let Some((clean_query, url)) = build_nominatim_query_url(&query)? else {
        return Ok(None);
    };
    acquire_rate_limit_slot().await?;
    let client = shared_https_no_redirect_client()?;
    let bytes = match fetch_bounded_bytes(
        client,
        url.as_str(),
        REQUEST_TIMEOUT,
        MAX_GEOCODE_RESPONSE_BYTES,
        "地点搜索",
    )
    .await
    {
        Ok(body) => body,
        Err(reason) => {
            crate::diagnostics::backend_log::warn(
                "network",
                &format!("虚拟定位 Nominatim 地点搜索失败：{reason}"),
            );
            return Err("地点搜索失败，请检查网络后重试，或直接粘贴“纬度, 经度”。".into());
        }
    };
    parse_nominatim_response(&bytes, &clean_query).map_err(|reason| {
        crate::diagnostics::backend_log::warn(
            "network",
            &format!("虚拟定位 Nominatim 响应无效：{reason}"),
        );
        "地点搜索失败，请检查网络后重试，或直接粘贴“纬度, 经度”。".into()
    })
}
