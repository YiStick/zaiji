// 离线验证普通读取的账号档案更新，只使用虚构的身份和窗口记录。
use super::{AccountProcess, AccountRecord, AccountRole, ReadBinding, store};

/// 构造读取开始时的已核对绑定及同一档案，测试会模拟读取期间的变化。
fn verified_binding() -> (ReadBinding, AccountRecord) {
    // role 使用合区编号、原区服编号和虚构的角色编号。
    let role = AccountRole {
        name: "原昵称".into(),
        server_id: 10017,
        short_id: 4321,
        old_server_id: Some(10022),
    };
    // process 只作为待比对的记录，不访问该进程。
    let process = AccountProcess {
        pid: 100,
        created: 200,
        image: r"D:\fixture\onmyoji.exe".into(),
        window_id: "11111111-1111-4111-8111-111111111111".into(),
    };
    // account 是读取开始时的档案，可区分用户备注与角色昵称。
    let account = AccountRecord {
        id: "22222222-2222-4222-8222-222222222222".into(),
        label: "自定义备注".into(),
        role: Some(role.clone()),
        active: Some(process.clone()),
        expected_role: None,
        binding_window_id: None,
        binding_verified: false,
        auto_label: false,
        binding_logged_in: false,
        binding_closed: false,
        binding_reminded: false,
        binding_error: None,
    };
    (
        ReadBinding {
            account_id: account.id.clone(),
            process,
            role,
        },
        account,
    )
}

/// 改名后的读取保留已知原区服：自定义备注模式保留用户备注，自动命名模式展示最新昵称。
#[test]
fn refreshes_verified_name_and_keeps_original_server() {
    // binding 为读取前快照，record 为待写档案，role 为改名后的同一角色。
    let (binding, mut record) = verified_binding();
    let role = AccountRole {
        name: "新昵称".into(),
        old_server_id: None,
        ..binding.role.clone()
    };

    assert!(binding.apply(&mut record, role));
    assert_eq!(record.role.as_ref().unwrap().old_server_id, Some(10022));
    assert_eq!(record.label, "自定义备注");
    // 解除测试进程占用后：关闭 auto_label 时保留用户自定义备注；开启 auto_label 时使用最新角色昵称。
    let _ = crate::runtime::init_server_catalog(r#"{"10022":"追月逐兔"}"#);
    record.active = None;
    assert_eq!(store::view(&record).unwrap().label, "自定义备注");
    record.auto_label = true;
    assert_eq!(store::view(&record).unwrap().label, "新昵称-追月逐兔");
}

/// 同名但编号不同、没有核对记录或进程已更换时，不允许修改档案。
#[test]
fn rejects_other_roles_and_expired_bindings() {
    // binding 与 record 以相同档案及进程开始，other_role 模拟同名角色。
    let (binding, mut record) = verified_binding();
    let other_role = AccountRole {
        short_id: 9876,
        ..binding.role.clone()
    };
    assert!(!binding.apply(&mut record, other_role));

    // renamed 是同一角色的新昵称，但旧进程及未核对档案都不能接收该结果。
    let renamed = AccountRole {
        name: "新昵称".into(),
        ..binding.role.clone()
    };
    record.active.as_mut().unwrap().created += 1;
    assert!(!binding.apply(&mut record, renamed.clone()));
    record.active = Some(binding.process.clone());
    record.role = None;
    assert!(!binding.apply(&mut record, renamed));
    assert!(record.role.is_none());
}

/// 重复读取相同身份无需写盘，读取期间已更新的昵称保留。
#[test]
fn skips_unchanged_and_outdated_results() {
    // binding 保留读取前的身份，record 模拟更早完成核对的档案。
    let (binding, mut record) = verified_binding();
    assert!(!binding.apply(&mut record, binding.role.clone()));

    // stale 来自已经过期的读取，用于复现两个读取先后提交。
    let stale = AccountRole {
        name: "旧任务读取结果".into(),
        ..binding.role.clone()
    };
    record.role.as_mut().unwrap().name = "已核对的新昵称".into();
    assert!(!binding.apply(&mut record, stale));
    assert_eq!(record.role.unwrap().name, "已核对的新昵称");
}
