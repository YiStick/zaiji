//! 扫码绑定同锁原子准备与子进程启动失败零僵尸残留回归测试（PR-07A / H-15）。

use super::{BindingInput, begin_multi_account_binding};
use crate::{
    multi_account_store::{self as accounts, AccountFile, AccountRecord},
    runtime::MultiServices,
    storage::safe_remove::safe_remove_tree,
};
use std::{
    fs,
    time::{SystemTime, UNIX_EPOCH},
};

#[test]
fn failed_binding_spawn_leaves_zero_zombie_binding_state_in_accounts_json() {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root = std::env::temp_dir().join(format!("zaiji-bind-rb-{}-{ts}", std::process::id()));
    let app_data = root.join("app-data");
    let bad_game = root.join("broken-game");
    fs::create_dir_all(&app_data).unwrap();
    fs::create_dir_all(bad_game.join("bin")).unwrap();
    fs::write(bad_game.join("Launch.exe"), b"stub").unwrap();
    // 非合法 PE 文件确保 check_root 通过但在 spawn_detached_game 阶段确定性失败。
    fs::write(bad_game.join("bin/onmyoji_future.exe"), b"not-a-valid-pe").unwrap();

    let services = MultiServices::headless(app_data);
    let acct_root = accounts::root(&services.paths);
    let existing_id = "30000000-0000-4000-8000-000000000001";
    accounts::save(
        &acct_root,
        &AccountFile {
            version: 1,
            accounts: vec![AccountRecord {
                id: existing_id.into(),
                label: "原有档案".into(),
                role: None,
                active: None,
                expected_role: None,
                binding_window_id: None,
                binding_verified: false,
                auto_label: false,
                binding_logged_in: false,
                binding_closed: false,
                binding_reminded: false,
                binding_error: None,
            }],
        },
    )
    .unwrap();

    // 1) 新建账号绑定启动失败：不得向 accounts.json 写入半成品新档案。
    let new_id = "30000000-0000-4000-8000-000000000002";
    assert!(
        begin_multi_account_binding(
            BindingInput {
                account_id: new_id.into(),
                window_id: "40000000-0000-4000-8000-000000000002".into(),
                root: bad_game.to_string_lossy().into_owned(),
                label: "新建失败号".into(),
                expected_role: None,
                auto_label: false,
                high_dpi: true,
            },
            &services,
        )
        .is_err()
    );
    // 2) 既有档案继续绑定启动失败：不得残留未启动的僵尸 binding_window_id。
    assert!(
        begin_multi_account_binding(
            BindingInput {
                account_id: existing_id.into(),
                window_id: "40000000-0000-4000-8000-000000000001".into(),
                root: bad_game.to_string_lossy().into_owned(),
                label: "原有档案".into(),
                expected_role: None,
                auto_label: false,
                high_dpi: true,
            },
            &services,
        )
        .is_err()
    );

    let after = accounts::load(&acct_root).unwrap();
    assert_eq!(after.accounts.len(), 1);
    assert_eq!(after.accounts[0].id, existing_id);
    assert!(
        after.accounts[0].binding_window_id.is_none(),
        "进程拉起失败时既有档案不得残留僵尸 binding_window_id"
    );
    assert!(
        !acct_root.join(new_id).exists(),
        "新建账号绑定启动失败时必须回收刚创建的空隔离目录与联接，防止遗留伪孤儿目录"
    );

    // 3) 跨会话冷启动恢复往返校验：不得因失败的新建绑定误报 orphan_account_ids 或触发 config_loss_guard。
    crate::multi_process_recovery::restore(&services);
    let summary = services.recovery.summary();
    assert!(
        summary.orphan_account_ids.is_empty() && !summary.config_loss_guard,
        "启动失败回滚后跨会话冷启动不得误报孤儿账号或冻结快照备份: {summary:?}"
    );

    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}
