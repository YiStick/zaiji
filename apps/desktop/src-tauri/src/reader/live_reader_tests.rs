// 验证读取结果的文件新鲜度、进程身份和字段映射。
use super::read_result;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

// 生成独立的临时测试文件路径；返回绝对路径。
fn temporary_path() -> PathBuf {
    // timestamp 用于避免不同测试之间互相覆盖。
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    std::env::temp_dir().join(format!(
        "yys-reader-test-{}-{timestamp}.json",
        std::process::id()
    ))
}

// 缺少结果文件或文件未更新时不能接受旧快照。
#[test]
fn rejects_missing_and_unchanged_results() {
    // path 是测试专用路径，初始时不存在。
    let path = temporary_path();
    assert!(read_result(123, &path, None).is_err());
    std::fs::write(&path, "{}").unwrap();
    let modified = std::fs::metadata(&path).unwrap().modified().unwrap();
    assert!(read_result(123, &path, Some(modified)).is_err());
    std::fs::remove_file(path).unwrap();
}

// 结果中的进程编号和成功状态必须与当前请求一致。
#[test]
fn rejects_invalid_or_mismatched_results() {
    // path 保存可控的测试内容。
    let path = temporary_path();
    std::fs::write(&path, "not-json").unwrap();
    assert!(read_result(123, &path, None).is_err());
    std::fs::write(&path, r#"{"pid":456,"ok":true}"#).unwrap();
    assert!(read_result(123, &path, None).is_err());
    std::fs::write(&path, r#"{"pid":123,"ok":false}"#).unwrap();
    assert!(read_result(123, &path, None).is_err());
    std::fs::remove_file(path).unwrap();
}

// 新快照的角色字段和分类错误必须完整传递给前端。
#[test]
fn maps_verified_fields_and_preserves_missing_categories() {
    // path 和 data 分别为测试文件及桥接程序的模拟结果。
    let path = temporary_path();
    let data = serde_json::json!({
        "pid": 123, "ok": true,
        "player": {"name":"测试", "avatar_url":"/assets/roles/10.png", "avatar_frame_id":243, "avatar_frame_item_id":901163, "server_id":10017, "old_server_id":10022, "short_id":1234, "signTotal":50, "gracefulScore":800, "pvpScore":1000},
        "heroes": [], "collected_hero_ids": [200, 201], "souls": null, "hunlings": [{"uid":"q1", "id":103, "marks":[31,30]}], "items": [], "realm_cards": [],
        "errors": {"souls":"读取失败"}
    });
    std::fs::write(&path, data.to_string()).unwrap();
    let result = serde_json::to_value(read_result(123, &path, None).unwrap()).unwrap();
    assert_eq!(result["hunlings"][0]["id"], 103);
    assert_eq!(result["hunlings"][0]["marks"], serde_json::json!([31, 30]));
    assert_eq!(result["name"], "测试");
    assert_eq!(result["avatar_url"], "/assets/roles/10.png");
    assert_eq!(result["avatar_frame_id"], 243);
    assert_eq!(result["avatar_frame_item_id"], 901163);
    assert_eq!(result["server_id"], 10017);
    assert_eq!(result["old_server_id"], 10022);
    assert_eq!(result["signTotal"], 50);
    assert_eq!(result["gracefulScore"], 800);
    assert_eq!(result["pvpScore"], 1000);
    assert_eq!(result["collected_hero_ids"], serde_json::json!([200, 201]));
    assert!(result["souls"].is_null());
    assert_eq!(result["errors"]["souls"], "读取失败");
    assert!(result["team_presets"].is_null());
    assert!(result["soul_plans"].is_null());
    assert!(result["soul_plan_groups"].is_null());
    std::fs::remove_file(path).unwrap();
}

// 预设御魂、契灵和完整方案库均须穿过原生读取边界。
#[test]
fn preserves_team_presets_and_equipment_sources() {
    // path、presets、plans 与 groups 验证队伍和独立御魂方案字段。
    let path = temporary_path();
    let presets = serde_json::json!({
        "groups": [{"id":"g1","name":"御魂|真蛇","teamIds":["t1","t2"]}],
        "teams": [{"id":"t1","name":"原名","heroUids":["h1"],"onmyojiUid":"role1",
            "hunlingUid":"q1","loadouts":{"h1":{"source":"preset","uids":[]}}},
            {"id":"t2","name":"无需契灵","heroUids":[],"onmyojiUid":"role1",
            "hunlingUid":null,"loadouts":{}}],
        "equipmentError": null
    });
    let plans = serde_json::json!([{"index":3,"name":"示例","uids":[null,"equip1"],"bindings":[]}]);
    let groups = serde_json::json!([{"id":"group","name":"示例分组","planIndices":[3]}]);
    let data = serde_json::json!({
        "pid":123,"ok":true,"team_presets":presets,"soul_plans":plans,"soul_plan_groups":groups
    });
    std::fs::write(&path, data.to_string()).unwrap();
    let result = serde_json::to_value(read_result(123, &path, None).unwrap()).unwrap();
    assert_eq!(result["team_presets"], presets);
    assert_eq!(result["soul_plans"], plans);
    assert_eq!(result["soul_plan_groups"], groups);
    assert!(result["collected_hero_ids"].is_null());
    std::fs::remove_file(path).unwrap();
}

// 历史图鉴空列表保留为空，非法编号和部分损坏不能变成可靠进度。
#[test]
fn validates_collection_ids_without_partial_counts() {
    // path、ids、expected 分别是独立测试文件、输入历史和期望的 JSON 结果。
    let path = temporary_path();
    for (ids, expected) in [
        (serde_json::json!([]), serde_json::json!([])),
        (serde_json::json!(null), serde_json::json!(null)),
        (serde_json::json!([200, -1]), serde_json::json!(null)),
        (serde_json::json!([200, true]), serde_json::json!(null)),
        (serde_json::json!([200, 1.5]), serde_json::json!(null)),
        (
            serde_json::json!([9_007_199_254_740_992u64]),
            serde_json::json!(null),
        ),
    ] {
        // data、result 必须经过真实读取结果转换，而非只检查辅助函数。
        let data = serde_json::json!({"pid":123,"ok":true,"collected_hero_ids":ids});
        std::fs::write(&path, data.to_string()).unwrap();
        let result = serde_json::to_value(read_result(123, &path, None).unwrap()).unwrap();
        assert_eq!(result["collected_hero_ids"], expected);
    }
    std::fs::remove_file(path).unwrap();
}

// 新分类通过真实结果文件转换及序列化，累计和账号钱包保持独立，空值不能变成零。
#[test]
fn preserves_workbench_income_calendar_and_legacy_unknowns() {
    // path、activity、data 使用匿名夹具，不读取游戏或本地真实账号档案。
    let path = temporary_path();
    let activity = serde_json::json!({"id":"a1","title":"测试活动","category":"活动总览",
        "start":"2026-11-10","end":"2026-11-17","startTime":"08:00","endTime":"23:59"});
    let foster_records = serde_json::json!({
        "my_records":[{"uid":"u1","name":"夏瑾凉安","level":58,"timestamp":1796600000,"card_item_id":200036,"card_name":"太鼓","card_star":6,"jade":67}],
        "friend_records":[{"uid":"u2","name":"新男神","level":60,"timestamp":1796610000,"card_item_id":200026,"card_name":"斗鱼","card_star":6}]
    });
    let data = serde_json::json!({"pid":123,"ok":true,
        "unclaimed_foster_reward":{"jade":0,"energy":151},"foster_records":foster_records,
        "activity_calendar":[activity],"items":[{"id":900002,"amount":9999}]});
    std::fs::write(&path, data.to_string()).unwrap();
    let result = serde_json::to_value(read_result(123, &path, None).unwrap()).unwrap();
    assert_eq!(
        result["unclaimed_foster_reward"],
        serde_json::json!({"jade":0,"energy":151})
    );
    assert_eq!(result["foster_records"], foster_records);
    assert_eq!(result["activity_calendar"][0], activity);
    std::fs::write(&path, r#"{"pid":123,"ok":true}"#).unwrap();
    let legacy = serde_json::to_value(read_result(123, &path, None).unwrap()).unwrap();
    assert!(legacy["unclaimed_foster_reward"].is_null());
    assert!(legacy["foster_records"].is_null());
    assert!(legacy["activity_calendar"].is_null());
    std::fs::remove_file(path).unwrap();
}

// 反序列化不能将非法数量、重复活动或日期损坏转换为零或部分成功。
#[test]
fn rejects_invalid_workbench_fields_with_category_errors() {
    // path、invalid 遍历损坏输入，均经过正式跨语言结果转换。
    let path = temporary_path();
    for invalid in [
        serde_json::json!(-1),
        serde_json::json!(true),
        serde_json::json!(1.5),
        serde_json::json!(9_007_199_254_740_992u64),
    ] {
        let data = serde_json::json!({"pid":123,"ok":true,
            "unclaimed_foster_reward":{"jade":7,"energy":invalid},
            "foster_records":{"my_records":[{"uid":"","timestamp":0}],"friend_records":[]},
            "activity_calendar":[{"id":"a1","title":"坏日期","category":"活动总览",
                "start":"2026-02-30","end":"2026-11-17","startTime":"08:00","endTime":"23:59"}]});
        std::fs::write(&path, data.to_string()).unwrap();
        let result = serde_json::to_value(read_result(123, &path, None).unwrap()).unwrap();
        assert!(result["unclaimed_foster_reward"].is_null());
        assert!(result["foster_records"].is_null());
        assert!(result["activity_calendar"].is_null());
        assert!(result["errors"]["unclaimed_foster_reward"].is_string());
        assert!(result["errors"]["foster_records"].is_string());
        assert!(result["errors"]["activity_calendar"].is_string());
    }
    std::fs::remove_file(path).unwrap();
}

// 局部读取域白名单去重、全 8 域归一与非法域名拒绝校验。
#[test]
fn normalizes_and_validates_read_scopes() {
    use super::{ALLOWED_READ_SCOPES, normalize_read_scopes};
    assert_eq!(normalize_read_scopes(None).unwrap(), None);
    assert!(normalize_read_scopes(Some(vec![])).is_err());
    assert!(normalize_read_scopes(Some(vec!["invalid".into()])).is_err());
    assert_eq!(
        normalize_read_scopes(Some(vec!["souls".into(), "souls".into(), "realm".into()])).unwrap(),
        Some(vec!["souls".into(), "realm".into()])
    );
    let all: Vec<String> = ALLOWED_READ_SCOPES.iter().map(|s| (*s).into()).collect();
    assert_eq!(normalize_read_scopes(Some(all)).unwrap(), None);
}
