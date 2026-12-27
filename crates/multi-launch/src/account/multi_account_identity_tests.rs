// 离线验证多开账号身份收窄、角色一致性校验与档案落盘字段更新，不访问真实游戏进程。
use super::{ensure_role, finish_record, role_from_player};
use crate::{
    multi_account_store::{AccountRecord, AccountRole},
    runtime::PlayerIdentity,
};

/// 构造默认空白账号档案。
fn base_record() -> AccountRecord {
    AccountRecord {
        id: "11111111-1111-4111-8111-111111111111".into(),
        label: "初始备注".into(),
        role: None,
        active: None,
        expected_role: None,
        binding_window_id: None,
        binding_verified: false,
        auto_label: true,
        binding_logged_in: false,
        binding_closed: false,
        binding_reminded: false,
        binding_error: None,
    }
}

#[test]
fn role_from_player_validates_name_server_id_and_short_id() {
    let valid = PlayerIdentity {
        name: Some("晴明大人".into()),
        server_id: Some(10001),
        old_server_id: Some(10002),
        short_id: Some(8888),
    };
    let role = role_from_player(&valid).unwrap();
    assert_eq!(role.name, "晴明大人");
    assert_eq!(role.server_id, 10001);
    assert_eq!(role.old_server_id, Some(10002));
    assert_eq!(role.short_id, 8888);

    // 空白、缺失或含控制字符的昵称必须报错。
    for bad_name in [None, Some("   ".into()), Some("非法\n换行".into())] {
        let sample = PlayerIdentity {
            name: bad_name,
            server_id: Some(10001),
            old_server_id: None,
            short_id: Some(8888),
        };
        assert!(
            role_from_player(&sample)
                .unwrap_err()
                .contains("未读取到有效角色名称")
        );
    }

    // 缺失或非正数区服编号报错。
    for bad_server in [None, Some(0)] {
        let sample = PlayerIdentity {
            name: Some("晴明".into()),
            server_id: bad_server,
            old_server_id: None,
            short_id: Some(8888),
        };
        assert!(
            role_from_player(&sample)
                .unwrap_err()
                .contains("未读取到有效区服编号")
        );
    }

    // 缺失或非正数角色编号报错。
    for bad_short in [None, Some(0)] {
        let sample = PlayerIdentity {
            name: Some("晴明".into()),
            server_id: Some(10001),
            old_server_id: None,
            short_id: bad_short,
        };
        assert!(
            role_from_player(&sample)
                .unwrap_err()
                .contains("未读取到有效角色编号")
        );
    }
}

#[test]
fn ensure_role_allows_rename_and_rejects_server_or_short_id_mismatch() {
    let old = AccountRole {
        name: "旧名字".into(),
        server_id: 10001,
        old_server_id: None,
        short_id: 12345,
    };
    let renamed = AccountRole {
        name: "新名字".into(),
        server_id: 10001,
        old_server_id: Some(10009),
        short_id: 12345,
    };
    assert!(ensure_role(None, &renamed).is_ok());
    assert!(ensure_role(Some(&old), &renamed).is_ok());

    let diff_server = AccountRole {
        server_id: 10099,
        ..renamed.clone()
    };
    assert!(
        ensure_role(Some(&old), &diff_server)
            .unwrap_err()
            .contains("新名字")
    );

    let diff_short = AccountRole {
        short_id: 54321,
        ..renamed
    };
    assert!(
        ensure_role(Some(&old), &diff_short)
            .unwrap_err()
            .contains("与档案已核对角色不一致")
    );
}

#[test]
fn finish_record_enforces_expected_role_and_updates_binding_verification() {
    let role = AccountRole {
        name: "神乐".into(),
        server_id: 999_999,
        old_server_id: None,
        short_id: 777,
    };

    // 1) expected_role 不一致时拒绝写入且保持原记录不变。
    let mut mismatched = base_record();
    mismatched.expected_role = Some(AccountRole {
        short_id: 888,
        ..role.clone()
    });
    assert!(finish_record(&mut mismatched, &role, "win-1").is_err());
    assert!(mismatched.role.is_none());
    assert!(!mismatched.binding_verified);
    assert_eq!(mismatched.label, "初始备注");

    // 2) 绑定窗口匹配时标记 binding_verified，清空 expected_role，未知区服回退“区服待识别”。
    let mut matching = base_record();
    matching.binding_window_id = Some("win-1".into());
    matching.expected_role = Some(role.clone());
    finish_record(&mut matching, &role, "win-1").unwrap();
    assert!(matching.binding_verified);
    assert!(matching.expected_role.is_none());
    assert_eq!(matching.role.as_ref().unwrap().short_id, 777);
    assert_eq!(matching.label, "神乐-区服待识别");

    // 3) 非绑定窗口核对时不误置 binding_verified，仍正常刷新角色身份。
    let mut other_win = base_record();
    other_win.binding_window_id = Some("win-other".into());
    finish_record(&mut other_win, &role, "win-1").unwrap();
    assert!(!other_win.binding_verified);
    assert_eq!(other_win.role.as_ref().unwrap().name, "神乐");

    // 4) 用户关闭 auto_label 并填写自定义备注时，finish_record 与 store::view 均保留自定义备注。
    let mut custom = base_record();
    custom.auto_label = false;
    custom.label = "斗技一号机".into();
    finish_record(&mut custom, &role, "win-1").unwrap();
    assert_eq!(custom.label, "斗技一号机");
    assert_eq!(
        crate::multi_account_store::view(&custom).unwrap().label,
        "斗技一号机"
    );
}
