// 验证桌宠委托主窗多开操作与反馈载荷的边界校验规则。
use super::{validate_pet_preset_action, validate_pet_preset_feedback};

#[test]
fn validates_pet_preset_action_payload() {
    let valid = validate_pet_preset_action("start", " preset-1 ").expect("合法启停应通过");
    assert_eq!(valid.action, "start");
    assert_eq!(valid.preset_id, "preset-1");
    assert!(validate_pet_preset_action("close", "preset-default").is_ok());
    assert!(validate_pet_preset_action("front", "preset-default").is_ok());
    assert!(validate_pet_preset_action("delete", "preset-1").is_err());
    assert!(validate_pet_preset_action("start", "   ").is_err());
    assert!(validate_pet_preset_action("start", "bad\nid").is_err());
}

#[test]
fn validates_pet_preset_feedback_payload() {
    let valid = validate_pet_preset_feedback("info", " 正在启动 ").expect("合法反馈应通过");
    assert_eq!(valid.level, "info");
    assert_eq!(valid.message, "正在启动");
    assert!(validate_pet_preset_feedback("error", "未配置游戏目录").is_ok());
    assert!(validate_pet_preset_feedback("warn", "消息").is_err());
    assert!(validate_pet_preset_feedback("info", "").is_err());
    assert!(validate_pet_preset_feedback("info", "a\0b").is_err());
}
