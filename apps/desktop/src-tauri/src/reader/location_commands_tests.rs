// 虚拟定位命令的离线测试：坐标校验、请求生成、还原记录维护与结果归属，不连接游戏。
use super::*;
use crate::location_bridge::{check_result, launcher_error};

// 构造 apply 请求。
fn apply(pid: u32) -> LocationRequest {
    LocationRequest {
        pid,
        action: "apply".into(),
        lat: Some(39.9),
        lng: Some(116.4),
    }
}

fn update_sessions(sessions: &mut Vec<Session>, request: &LocationRequest, result: &mut Value) {
    let stub = AccountProcess {
        window_id: String::new(),
        pid: request.pid,
        created: 1,
        image: r"C:\Games\Onmyoji\bin\onmyoji.exe".into(),
    };
    update_sessions_for_process(sessions, request, &stub, result);
}

#[test]
fn rejects_invalid_coordinates() {
    assert!(validate(Some(91.0), Some(0.0)).is_err());
    assert!(validate(Some(0.0), Some(181.0)).is_err());
    assert!(validate(Some(f64::NAN), Some(0.0)).is_err());
    assert!(validate(None, Some(0.0)).is_err());
    assert_eq!(validate(Some(31.3), Some(121.5)).unwrap(), (31.3, 121.5));
}

#[test]
fn restore_and_unknown_actions_need_valid_input() {
    let restore = LocationRequest {
        pid: 1,
        action: "restore".into(),
        lat: None,
        lng: None,
    };
    // 原值保存在游戏进程内，没有客户端记录时仍可发起还原，由脚本决定能否还原。
    assert!(build_payload(&restore, None).unwrap()["original"].is_null());
    let unknown = LocationRequest {
        pid: 1,
        action: "inject".into(),
        lat: None,
        lng: None,
    };
    assert!(build_payload(&unknown, None).is_err());
    assert!(build_payload(&apply(1), None).is_ok());
}

#[test]
fn first_apply_keeps_original_and_restore_clears_it() {
    let mut sessions = Vec::new();
    let mut first = json!({"status": "ok", "identity": [7, 1], "original": {"a": 1}});
    update_sessions(&mut sessions, &apply(5), &mut first);
    assert_eq!(first["applied"], true);
    assert!(first.get("original").is_none());
    // 第二次写入不覆盖首次原值。
    let mut second = json!({"status": "ok", "identity": [7, 1], "original": {"a": 2}});
    update_sessions(&mut sessions, &apply(5), &mut second);
    assert_eq!(sessions[0].original, json!({"a": 1}));
    let payload = build_payload(
        &LocationRequest {
            pid: 5,
            action: "restore".into(),
            lat: None,
            lng: None,
        },
        sessions.first(),
    )
    .unwrap();
    assert_eq!(payload["original"], json!({"a": 1}));
    let restore = LocationRequest {
        pid: 5,
        action: "restore".into(),
        lat: None,
        lng: None,
    };
    let mut done = json!({"status": "ok"});
    update_sessions(&mut sessions, &restore, &mut done);
    assert_eq!(done["applied"], false);
    assert!(sessions.is_empty());
}

#[test]
fn failures_do_not_create_records_and_character_change_drops_them() {
    let mut sessions = Vec::new();
    let mut busy = json!({"status": "busy"});
    update_sessions(&mut sessions, &apply(5), &mut busy);
    assert!(sessions.is_empty());
    let mut ok = json!({"status": "ok", "identity": [7, 1], "original": {}});
    update_sessions(&mut sessions, &apply(5), &mut ok);
    let mut changed = json!({"status": "character-changed"});
    update_sessions(&mut sessions, &apply(5), &mut changed);
    assert_eq!(changed["applied"], false);
}

#[test]
fn flight_allows_one_operation_and_releases_on_drop() {
    let guard = Flight::enter().unwrap();
    assert!(Flight::enter().is_err());
    drop(guard);
    assert!(Flight::enter().is_ok());
}

#[test]
fn result_must_belong_to_this_request() {
    let bytes = br#"{"pid":9,"request":"r1","status":"ok"}"#;
    assert!(check_result(9, "r1", bytes).is_ok());
    assert!(check_result(10, "r1", bytes).is_err());
    assert!(check_result(9, "r2", bytes).is_err());
    assert!(launcher_error("桥接运行失败，错误码 3").contains("尚未完成初始化"));
}

#[test]
fn game_side_restorable_flag_decides_whether_restore_is_available() {
    let mut sessions = Vec::new();
    // 客户端没有记录（例如重启过），但游戏进程里仍保存着原值。
    let mut probe = json!({"status": "ok", "restorable": true});
    let request = LocationRequest {
        pid: 8,
        action: "probe".into(),
        lat: None,
        lng: None,
    };
    update_sessions(&mut sessions, &request, &mut probe);
    assert_eq!(probe["applied"], true);
    // 游戏进程里没有原值时，即使客户端有过期记录也不能当作可还原。
    let mut apply_ok =
        json!({"status": "ok", "identity": [7, 1], "original": {}, "restorable": true});
    update_sessions(&mut sessions, &apply(8), &mut apply_ok);
    let mut gone = json!({"status": "ok", "restorable": false});
    update_sessions(&mut sessions, &request, &mut gone);
    assert_eq!(gone["applied"], false);
    // 还原时脚本报告没有记录，客户端丢弃过期记录。
    let mut missing = json!({"status": "no-record"});
    let restore = LocationRequest {
        pid: 8,
        action: "restore".into(),
        lat: None,
        lng: None,
    };
    update_sessions(&mut sessions, &restore, &mut missing);
    assert!(sessions.is_empty());
}

#[test]
fn status_without_session_degrades_to_probe_avoiding_false_overwrite_warning() {
    let status_req = LocationRequest {
        pid: 8,
        action: "status".into(),
        lat: None,
        lng: None,
    };
    // 冷启动或未应用过虚拟定位时无内存目标基线，必须下发纯只读 probe（不传空 lat/lng 伪造 matches=false）。
    let cold_payload = build_payload(&status_req, None).unwrap();
    assert_eq!(cold_payload, json!({"action": "probe"}));

    // 同会话应用后存在目标基线时，status 下发精确目标坐标供脚本校验是否被游戏覆盖。
    let mut sessions = Vec::new();
    let mut applied = json!({"status": "ok", "identity": [7, 1], "original": {"a": 1}});
    update_sessions(&mut sessions, &apply(8), &mut applied);
    let active_payload = build_payload(&status_req, sessions.first()).unwrap();
    assert_eq!(active_payload["action"], "status");
    assert_eq!(active_payload["lat"], 39.9);
    assert_eq!(active_payload["lng"], 116.4);
}
