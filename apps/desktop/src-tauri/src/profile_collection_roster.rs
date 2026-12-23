//! 从网易公开的式神面板模拟器读取角色档案需要的图鉴范围。

use crate::http_fetch::{fetch_bounded_bytes, shared_https_no_redirect_client};
use serde::Deserialize;
use std::{collections::BTreeMap, time::Duration};

// 官方面板工具的完整名单地址，请求参数固定且不包含账号信息。
const OFFICIAL_ROSTER_URL: &str =
    "https://g37simulator.webapp.163.com/get_heroid_list?rarity=0&page=1&per_page=1000";
// 超时覆盖连接和下载，响应上限为 256 KiB。
const ROSTER_TIMEOUT: Duration = Duration::from_secs(8);
const MAX_ROSTER_BYTES: usize = 256 * 1024;
// 呱式神独立收录，官方接口在素材字段中使用这个值标识。
const FROG_MATERIAL_TYPE: u32 = 101;

/// 官方名单的分页及资料字段，只解码统计必需的内容。
#[derive(Deserialize)]
struct OfficialRoster {
    /// 本次查询是否成功。
    success: bool,
    /// 以游戏式神类型编号索引的公开名单。
    data: BTreeMap<u32, OfficialHero>,
    /// 官方名单中当前页的序号，从 1 开始。
    page: u32,
    /// 官方名单的总页数。
    total_page: u32,
    /// 所有页包含的条目总数。
    total_num: usize,
}

/// 官网返回的式神分类字段。
#[derive(Deserialize)]
struct OfficialHero {
    /// N、R、SR、SSR、SP 和 UR 分别编码为 1 至 6。
    rarity: u8,
    /// 普通式神为 0，联动式神为 1。
    interactive: u8,
    /// 0 对应常规式神，101 对应呱，其他值不计入当前图鉴范围。
    material_type: u32,
}

/// 查询官方名单并返回图鉴范围，连接、响应或名单不完整时返回错误。
pub(crate) async fn fetch_official_collection_ids() -> Result<Vec<u32>, String> {
    let client = shared_https_no_redirect_client()?;
    let body = fetch_bounded_bytes(
        client,
        OFFICIAL_ROSTER_URL,
        ROSTER_TIMEOUT,
        MAX_ROSTER_BYTES,
        "官方式神名单",
    )
    .await?;
    let roster =
        serde_json::from_slice(&body).map_err(|err| format!("解析官方式神名单失败：{err}"))?;
    collection_ids(roster)
}

/// 校验 roster 覆盖了全部名单，按角色档案的图鉴范围返回唯一类型编号。
fn collection_ids(roster: OfficialRoster) -> Result<Vec<u32>, String> {
    if !roster.success
        || roster.page != 1
        || roster.total_page != 1
        || roster.data.len() != roster.total_num
        || roster.data.is_empty()
    {
        return Err("官方式神名单不完整".into());
    }

    // ids 只保存可统计的式神类型，联动式神和养成素材排除在外。
    let mut ids = Vec::new();
    for (id, hero) in roster.data {
        if id == 0 || hero.interactive > 1 {
            return Err("官方式神名单含有未知编号或分类".into());
        }
        if hero.interactive == 0
            && (1..=6).contains(&hero.rarity)
            && matches!(hero.material_type, 0 | FROG_MATERIAL_TYPE)
        {
            ids.push(id);
        }
    }
    Ok(ids)
}
