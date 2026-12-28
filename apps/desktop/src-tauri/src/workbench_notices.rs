//! 只下载网易《阴阳师》官网的公告目录及正式服维护公告。

use crate::http_fetch::{fetch_bounded_bytes, shared_https_no_redirect_client};
use std::time::Duration;

/// 网易《阴阳师》官网唯一固定受信任 HTTPS 源站。
const SITE: &str = "https://yys.163.com";
/// 官网正式服维护更新公告列表页固定目录路径。
const INDEX_PATH: &str = "/news/update/";
/// 正式服维护公告文章文件名固定栏目编号前缀。
const ARTICLE_PREFIX: &str = "23024_";
/// 单次官网公告 HTTP 请求总超时上限。
const REQUEST_TIMEOUT: Duration = Duration::from_secs(8);
/// 单篇官网公告 HTML 响应允许读取的最大字节数（512 KiB）。
const MAX_HTML_BYTES: usize = 512 * 1024;

/// 检查 article_path 是公告目录内的日期与文章编号，不接受完整网址、参数或跳转地址。
fn valid_article_path(article_path: &str) -> bool {
    // rest 是栏目前缀后的路径，date、file 分别对应发布日和文章文件名。
    let Some(rest) = article_path.strip_prefix(INDEX_PATH) else {
        return false;
    };
    let Some((date, file)) = rest.split_once('/') else {
        return false;
    };
    // id 只保留栏目编号和文件后缀之间的数字。
    let id = file
        .strip_prefix(ARTICLE_PREFIX)
        .and_then(|file| file.strip_suffix(".html"));
    date.len() == 8
        && date.bytes().all(|byte| byte.is_ascii_digit())
        && id.is_some_and(|id| {
            !id.is_empty() && id.len() <= 12 && id.bytes().all(|byte| byte.is_ascii_digit())
        })
}

/// article_path 省略时下载目录，否则下载已核实格式的公告页（仅允许主工作台窗口调用）。
/// 公开内容以 UTF-8 HTML 返回；命令不接收账号或任何身份参数。
#[tauri::command]
pub(crate) async fn fetch_workbench_notice(
    window: tauri::WebviewWindow,
    article_path: Option<String>,
) -> Result<String, String> {
    crate::window_acl::require_main_window(&window)?;
    // path 在拼接之前校验，固定主机之外无法指定其他请求目标。
    let path = match article_path.as_deref() {
        Some(path) if valid_article_path(path) => path,
        Some(_) => return Err("官方维护公告的地址无效".into()),
        None => INDEX_PATH,
    };
    let client = shared_https_no_redirect_client()?;
    let bytes = fetch_bounded_bytes(
        client,
        &format!("{SITE}{path}"),
        REQUEST_TIMEOUT,
        MAX_HTML_BYTES,
        "官方公告",
    )
    .await?;
    String::from_utf8(bytes).map_err(|_| "官方公告编码无效".into())
}

#[cfg(test)]
mod tests {
    use super::valid_article_path;

    /// 只接受官网维护公告的相对路径，禁止经参数、编码或其他目录绕过。
    #[test]
    fn validates_official_article_paths() {
        assert!(valid_article_path(
            "/news/update/20261124/23024_1320575.html"
        ));
        assert!(!valid_article_path("/news/update/"));
        assert!(!valid_article_path(
            "//other.example/news/update/20261124/23024_1320575.html"
        ));
        assert!(!valid_article_path(
            "/news/update/20261124/23024_1320575.html?url=x"
        ));
        assert!(!valid_article_path(
            "/news/update/20261124/../23024_1320575.html"
        ));
        assert!(!valid_article_path(
            "/news/update/20261124/23024_%2f1320575.html"
        ));
    }
}
