// 验证历史角色只是预期身份，专用窗口创建和重试不会伪造已完成绑定。
use super::*;

// 构造不含登录凭据的绑定输入。
fn request() -> BindingInput {
    BindingInput {
        account_id: "11111111-1111-4111-8111-111111111111".into(),
        window_id: "22222222-2222-4222-8222-222222222222".into(),
        root: "unused".into(),
        label: "历史角色".into(),
        expected_role: Some(AccountRole {
            old_server_id: None,
            name: "历史角色".into(),
            server_id: 10017,
            short_id: 345,
        }),
        auto_label: true,
        high_dpi: true,
    }
}

// 历史快照不能当作独立登录窗口已经核对成功的证明。
#[test]
fn archived_identity_remains_pending_until_actual_game_read() {
    let mut file = store::AccountFile {
        version: 1,
        accounts: vec![],
    };
    let input = request();
    prepare(&mut file, &input).unwrap();
    let record = &file.accounts[0];
    assert!(record.role.is_none());
    assert_eq!(record.expected_role.as_ref().unwrap().short_id, 345);
    assert!(!record.binding_verified);
    assert_eq!(
        record.binding_window_id.as_deref(),
        Some(input.window_id.as_str())
    );
}

// 不完整的历史身份会被拒绝，原列表不产生半条记录。
#[test]
fn rejects_incomplete_archive_identity_before_creating_a_record() {
    let mut file = store::AccountFile {
        version: 1,
        accounts: vec![],
    };
    let mut input = request();
    input.expected_role.as_mut().unwrap().server_id = 0;
    assert!(prepare(&mut file, &input).is_err());
    assert!(file.accounts.is_empty());
}

// 重新打开绑定窗口仍使用原档案，已核对身份不会被新请求覆盖。
#[test]
fn retries_preserve_existing_identity_and_reset_only_current_binding_progress() {
    let mut file = store::AccountFile {
        version: 1,
        accounts: vec![],
    };
    let mut input = request();
    prepare(&mut file, &input).unwrap();
    file.accounts[0].role = input.expected_role.clone();
    file.accounts[0].binding_verified = true;
    input.window_id = "33333333-3333-4333-8333-333333333333".into();
    input.expected_role.as_mut().unwrap().short_id = 999;
    prepare(&mut file, &input).unwrap();
    assert_eq!(file.accounts.len(), 1);
    assert_eq!(file.accounts[0].role.as_ref().unwrap().short_id, 345);
    assert!(!file.accounts[0].binding_verified);
}

// 旧版档案没有绑定向导字段时仍能读取，不能据此标记新一轮绑定成功。
#[test]
fn previous_account_record_format_remains_compatible() {
    let record: AccountRecord = serde_json::from_str(r#"{"id":"11111111-1111-4111-8111-111111111111","label":"旧档案","role":null,"active":null}"#).unwrap();
    assert!(record.binding_window_id.is_none());
    assert!(!record.binding_verified);
    assert!(record.expected_role.is_none());
}

// 真实角色不匹配时保留原草稿；匹配后才填入角色、自动备注并标记本轮成功。
#[test]
fn completion_is_atomic_with_respect_to_expected_identity() {
    let _ = crate::runtime::init_server_catalog(r#"{"10022":"追月逐兔"}"#);
    let mut file = store::AccountFile {
        version: 1,
        accounts: vec![],
    };
    let input = request();
    prepare(&mut file, &input).unwrap();
    let record = &mut file.accounts[0];
    let mut actual = input.expected_role.as_ref().unwrap().clone();
    actual.short_id += 1;
    assert!(
        crate::multi_account_identity::finish_record(record, &actual, &input.window_id).is_err()
    );
    assert!(record.role.is_none());
    assert!(!record.binding_verified);
    assert!(record.expected_role.is_some());
    actual.short_id -= 1;
    actual.name = "当前真实昵称".into();
    actual.old_server_id = Some(10022);
    crate::multi_account_identity::finish_record(record, &actual, &input.window_id).unwrap();
    assert!(record.binding_verified);
    assert!(record.expected_role.is_none());
    assert_eq!(record.label, "当前真实昵称-追月逐兔");
    assert_eq!(record.role.as_ref().unwrap().server_id, 10017);
    assert_eq!(record.role.as_ref().unwrap().old_server_id, Some(10022));
    assert_eq!(record.role.as_ref().unwrap().short_id, 345);
}
