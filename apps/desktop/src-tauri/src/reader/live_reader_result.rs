// 解析并校验桥接读取生成的账号快照文件，转换头像缓存地址与头像框编号。
use crate::reader::avatar_cache::resolve_avatar_url;
use serde::Serialize;
use std::path::Path;
use std::time::SystemTime;

#[path = "workbench_data.rs"]
mod workbench_data;

// VERSION_HINT 附在读取失败信息后：游戏大版本更新后内部结构可能变化，读取组件需要同步适配。
pub(super) const VERSION_HINT: &str = "若游戏刚刚更新，可能是游戏版本与读取组件不兼容，请确认已安装最新版崽记；管理员授权被取消时也会失败";

// LivePlayer：传给前端的账号与读取结果。
#[derive(Serialize)]
pub(crate) struct LivePlayer {
    // 游戏进程编号。
    pid: u32,
    // 游戏角色名称。
    pub(crate) name: Option<String>,
    // 读取结果解析后的本地角色头像路径（/assets/... 或 http://avatar.localhost/...）；无有效头像时省略。
    #[serde(skip_serializing_if = "Option::is_none")]
    avatar_url: Option<String>,
    // 游戏 player.headSkin 当前佩戴的头像框配置编号；未读取或无效时省略。
    #[serde(skip_serializing_if = "Option::is_none")]
    avatar_frame_id: Option<u64>,
    // 游戏 head_skin 配置对应的头像框道具资源编号；默认框或未读取时省略。
    #[serde(skip_serializing_if = "Option::is_none")]
    avatar_frame_item_id: Option<u64>,
    // 角色等级。
    level: Option<u64>,
    // 区服编号。
    pub(crate) server_id: Option<u64>,
    // 合区前的角色所属区服，仅用于展示；旧快照缺失时为空。
    pub(crate) old_server_id: Option<u64>,
    // 角色编号。
    pub(crate) short_id: Option<u64>,
    // 游戏记录的累计签到天数，读取失败时为空。
    #[serde(rename = "signTotal")]
    sign_total: Option<u64>,
    // 游戏风姿百物记录中的风姿度。
    #[serde(rename = "gracefulScore")]
    graceful_score: Option<u64>,
    // 玩家当前个人斗技积分，不使用阴阳寮斗技积分。
    #[serde(rename = "pvpScore")]
    pvp_score: Option<u64>,
    // 读取时间。
    captured_at: Option<String>,
    // 角色数据。
    heroes: Option<Vec<serde_json::Value>>,
    // 游戏历史收录的类型编号；旧读取结果缺失或数据损坏时为空。
    collected_hero_ids: Option<Vec<u64>>,
    // 御魂数据。
    souls: Option<Vec<serde_json::Value>>,
    // 契灵实例；未读取或失败时为空值。
    hunlings: Option<Vec<serde_json::Value>>,
    // 游戏内队伍预设及按具体实例关联的御魂方案；旧读取结果缺失时为空。
    team_presets: Option<serde_json::Value>,
    // 游戏内完整御魂方案库；空数组是已读取的空库，未读取时为空值。
    soul_plans: Option<Vec<serde_json::Value>>,
    // 游戏原始御魂方案分组，读取结果没有提供时为空。
    soul_plan_groups: Option<Vec<serde_json::Value>>,
    // 资源数据。
    items: Option<Vec<serde_json::Value>>,
    // 结界卡实例数据。
    realm_cards: Option<Vec<serde_json::Value>>,
    // 工作台寄养累计、纸人手札寄养记录和公共活动时间，旧快照或读取失败保持空值。
    unclaimed_foster_reward: Option<workbench_data::FosterIncome>,
    foster_records: Option<workbench_data::FosterRecords>,
    activity_calendar: Option<Vec<workbench_data::CalendarActivity>>,
    // 成就及角色空间徽章，缺失表示未读取。
    achievements: Option<Vec<serde_json::Value>>,
    badges: Option<Vec<serde_json::Value>>,
    // 各分类读取错误。
    errors: serde_json::Value,
}

// 验证并解析某个进程的最新快照，不启用外部头像缓存（供离线测试使用）。
#[cfg(test)]
pub(crate) fn read_result(
    pid: u32,
    output: &Path,
    before: Option<SystemTime>,
) -> Result<LivePlayer, String> {
    read_result_with_avatar_dir(pid, output, before, None)
}

// 验证并解析某个进程的最新快照；avatar_dir 为本机自定义头像缓存目录，缺失时仅放行内置路径。
pub(crate) fn read_result_with_avatar_dir(
    pid: u32,
    output: &Path,
    before: Option<SystemTime>,
    avatar_dir: Option<&Path>,
) -> Result<LivePlayer, String> {
    // modified：读取后的结果文件修改时间。
    let modified = std::fs::metadata(output)
        .and_then(|m| m.modified())
        .map_err(|_| "读取组件未生成账号结果")?;
    if before == Some(modified) {
        return Err("读取组件未更新结果，请重试。".into());
    }
    // content：结果文件原始文本。
    let content = std::fs::read_to_string(output).map_err(|e| format!("无法读取结果：{e}"))?;
    // data：解析后的桥接结果。
    let data: serde_json::Value =
        serde_json::from_str(&content).map_err(|e| format!("结果格式错误：{e}"))?;
    if data["pid"].as_u64() != Some(pid as u64) || data["ok"].as_bool() != Some(true) {
        return Err(format!(
            "未定位到唯一账号对象（候选数：{}）。{VERSION_HINT}",
            data["candidate_count"]
        ));
    }
    // player：账号基础信息；array：按键提取读取结果数组。
    let player = &data["player"];
    let array = |key: &str| data[key].as_array().cloned();
    // 新分类损坏时保留分类错误，不能在转换为空值后伪装成尚未读取。
    let unclaimed_foster_reward = workbench_data::foster_income(&data["unclaimed_foster_reward"]);
    let foster_records = workbench_data::foster_records(&data["foster_records"]);
    let activity_calendar = workbench_data::activity_calendar(&data["activity_calendar"]);
    let mut errors = data["errors"].as_object().cloned().unwrap_or_default();
    // 损坏的方案库字段保留读取错误，区别于旧快照缺少该字段。
    let soul_plans = array("soul_plans");
    if soul_plans.is_none() && data.get("soul_plans").is_some_and(|value| !value.is_null()) {
        errors.insert(
            "soul_plans".into(),
            serde_json::json!("Invalid soul plan library"),
        );
    }
    for (key, invalid) in [
        ("unclaimed_foster_reward", unclaimed_foster_reward.is_none()),
        ("foster_records", foster_records.is_none()),
        ("activity_calendar", activity_calendar.is_none()),
    ] {
        if invalid && data.get(key).is_some_and(|value| !value.is_null()) {
            errors.insert(key.into(), serde_json::json!("Invalid workbench field"));
        }
    }
    Ok(LivePlayer {
        pid,
        name: player["name"].as_str().map(str::to_owned),
        avatar_url: resolve_avatar_url(player["avatar_url"].as_str(), avatar_dir),
        avatar_frame_id: player["avatar_frame_id"].as_u64().filter(|id| *id > 0),
        avatar_frame_item_id: player["avatar_frame_item_id"].as_u64().filter(|id| *id > 0),
        level: player["level"].as_u64(),
        server_id: player["server_id"].as_u64(),
        old_server_id: player["old_server_id"].as_u64().filter(|id| *id > 0),
        short_id: player["short_id"].as_u64(),
        sign_total: player["signTotal"].as_u64(),
        graceful_score: player["gracefulScore"].as_u64(),
        pvp_score: player["pvpScore"].as_u64(),
        captured_at: data["captured_at"].as_str().map(str::to_owned),
        heroes: array("heroes"),
        collected_hero_ids: parse_collected_hero_ids(&data["collected_hero_ids"]),
        souls: array("souls"),
        hunlings: array("hunlings"),
        team_presets: data
            .get("team_presets")
            .filter(|value| value.is_object())
            .cloned(),
        soul_plans,
        soul_plan_groups: array("soul_plan_groups"),
        items: array("items"),
        realm_cards: array("realm_cards"),
        unclaimed_foster_reward,
        foster_records,
        activity_calendar,
        achievements: array("achievements"),
        badges: array("badges"),
        errors: serde_json::Value::Object(errors),
    })
}

// value 为历史图鉴编号数组；任一编号损坏则返回未知，不输出部分收录数量。
fn parse_collected_hero_ids(value: &serde_json::Value) -> Option<Vec<u64>> {
    // MAX_SAFE_HERO_ID 为 JavaScript 可精确表示的最大整数，单位为式神类型编号。
    const MAX_SAFE_HERO_ID: u64 = 9_007_199_254_740_991;
    value
        .as_array()?
        .iter()
        .map(|id| id.as_u64().filter(|id| *id > 0 && *id <= MAX_SAFE_HERO_ID))
        .collect()
}
