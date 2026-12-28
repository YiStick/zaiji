// 验证局部读取作用域（expected_scopes）双向一致性及全分类非空损坏诚实四态错误登记（M-24）。
use super::{read_result, read_result_with_scopes};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

fn temp_result_path(tag: &str) -> PathBuf {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    std::env::temp_dir().join(format!(
        "zaiji-pr06b-reader-{tag}-{}-{ts}.json",
        std::process::id()
    ))
}

#[test]
fn enforces_expected_scopes_consistency_between_full_and_partial_reads() {
    let path = temp_result_path("scopes");
    let partial_doc = serde_json::json!({
        "pid": 321,
        "ok": true,
        "scopes": ["realm", "souls"],
        "player": {"name": "局部读取测试"},
        "souls": [],
        "realm_cards": []
    });
    std::fs::write(&path, partial_doc.to_string()).unwrap();

    // 反向放行：请求 ["souls", "realm"] 与返回顺序无关地精确匹配。
    let req_scopes = vec!["souls".to_string(), "realm".to_string()];
    let ok_val = serde_json::to_value(
        read_result_with_scopes(321, &path, None, None, Some(&req_scopes)).unwrap(),
    )
    .unwrap();
    assert_eq!(ok_val["souls"], serde_json::json!([]));
    assert!(ok_val["heroes"].is_null());

    // 正向阻断 1：全量读取（expected_scopes = None）绝不接受陈旧局部结果，防止未读域被误当空数据。
    let full_mismatch = read_result_with_scopes(321, &path, None, None, None)
        .err()
        .expect("全量读取收到局部结果必须拒绝");
    assert!(full_mismatch.contains("局部数据域"));

    // 正向阻断 2：请求不同的局部域列表必须拒绝。
    let wrong_req = vec!["profile".to_string()];
    let partial_mismatch = read_result_with_scopes(321, &path, None, None, Some(&wrong_req))
        .err()
        .expect("局部域集合不一致必须拒绝");
    assert!(partial_mismatch.contains("不一致"));

    // 正向阻断 3：请求局部域但返回无 scopes 标记的全量结果（请求未生效）必须拒绝。
    let full_doc = serde_json::json!({"pid": 321, "ok": true, "player": {"name": "全量"}});
    std::fs::write(&path, full_doc.to_string()).unwrap();
    assert!(read_result_with_scopes(321, &path, None, None, Some(&req_scopes)).is_err());

    let _ = std::fs::remove_file(path);
}

#[test]
fn records_errors_for_all_non_null_corrupted_categories_without_masking_unread_nulls() {
    let path = temp_result_path("corrupt-4state");
    let corrupt_doc = serde_json::json!({
        "pid": 777,
        "ok": true,
        "player": {"name": "四态校验"},
        "heroes": "bad-heroes",
        "collected_hero_ids": [200, -5],
        "souls": [123],
        "hunlings": {},
        "team_presets": {"teams": ["not-an-object"], "groups": []},
        "soul_plans": false,
        "soul_plan_groups": [null],
        "items": 42,
        "realm_cards": "bad-cards",
        "unclaimed_foster_reward": {"jade": -1, "energy": 0},
        "foster_records": {"my_records": "bad", "friend_records": []},
        "activity_calendar": [{}],
        "achievements": "bad-ach",
        "badges": [99],
        "errors": {"souls": "Python 原生异常详情"}
    });
    std::fs::write(&path, corrupt_doc.to_string()).unwrap();

    let parsed = serde_json::to_value(read_result(777, &path, None).unwrap()).unwrap();
    for key in [
        "heroes",
        "collected_hero_ids",
        "souls",
        "hunlings",
        "team_presets",
        "soul_plans",
        "soul_plan_groups",
        "items",
        "realm_cards",
        "unclaimed_foster_reward",
        "foster_records",
        "activity_calendar",
        "achievements",
        "badges",
    ] {
        assert!(parsed[key].is_null(), "损坏分类 {key} 应置为 null");
        assert!(
            parsed["errors"][key]
                .as_str()
                .is_some_and(|s| !s.is_empty()),
            "非 null 损坏分类 {key} 必须记入 errors 而非伪装成未读取"
        );
    }
    // 已由 Python 写入的具体错误原因不得被泛化文案覆盖。
    assert_eq!(parsed["errors"]["souls"], "Python 原生异常详情");

    // 反向校验：真实未读取（null 或缺省）不得误产生错误项。
    let unread_doc = serde_json::json!({
        "pid": 777,
        "ok": true,
        "heroes": null,
        "souls": null,
        "collected_hero_ids": null
    });
    std::fs::write(&path, unread_doc.to_string()).unwrap();
    let unread = serde_json::to_value(read_result(777, &path, None).unwrap()).unwrap();
    assert_eq!(unread["errors"], serde_json::json!({}));

    let _ = std::fs::remove_file(path);
}
