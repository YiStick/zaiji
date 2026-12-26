//! 进程存储写前唯一性守门、读盘存量重复 PID 自愈与认领请求去重回归单测。

use super::*;
use crate::{
    multi_process_recovery::{ClaimRequest, claim_processes},
    runtime::MultiServices,
    storage::safe_remove::safe_remove_tree,
};
use std::{
    collections::BTreeMap,
    time::{SystemTime, UNIX_EPOCH},
};

#[test]
fn save_blocks_duplicate_pids_while_load_heals_legacy_duplicates_and_claim_rejects_dup_requests() {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("zaiji-proc-heal-{}-{stamp}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();

    let p1 = AccountProcess {
        pid: 9999,
        created: 100,
        image: r"C:\Game\bin\onmyoji.exe".into(),
        window_id: "AAAAAAAA-1111-4111-8111-111111111111".into(),
    };
    let mut p2 = p1.clone();
    p2.window_id = "BBBBBBBB-2222-4222-8222-222222222222".into();

    // 1. 写端严格拦截同一 PID 绑定多个不同 window_id。
    let dup_file = ProcessFile {
        version: 1,
        processes: vec![p1.clone(), p2.clone()],
        update_window: None,
        completed_update_checks: BTreeMap::new(),
    };
    assert!(save(&dir, &dup_file).is_err());
    assert!(!dir.join("processes.json").exists());

    // 2. 存量历史脏文件若已出现重复 PID，读端保留最新一条并归一化小写自愈。
    let raw_legacy = serde_json::json!({
        "version": 1,
        "processes": [p1, p2],
        "update_window": "AAAAAAAA-1111-4111-8111-111111111111"
    });
    fs::write(
        dir.join("processes.json"),
        serde_json::to_vec(&raw_legacy).unwrap(),
    )
    .unwrap();
    let healed = load(&dir).unwrap();
    assert_eq!(healed.processes.len(), 1);
    assert_eq!(
        healed.processes[0].window_id,
        "bbbbbbbb-2222-4222-8222-222222222222"
    );
    assert!(healed.update_window.is_none());

    // 3. claim_processes 批次入口拦截重复 PID 与仅大小写不同的重复 window_id。
    let services = MultiServices::headless(dir.join("app-data"));
    assert!(
        claim_processes(
            &services,
            &[
                ClaimRequest {
                    pid: 123,
                    window_id: "11111111-1111-4111-8111-111111111111".into()
                },
                ClaimRequest {
                    pid: 123,
                    window_id: "22222222-2222-4222-8222-222222222222".into()
                }
            ]
        )
        .is_err()
    );
    assert!(
        claim_processes(
            &services,
            &[
                ClaimRequest {
                    pid: 123,
                    window_id: "AAAAAAAA-1111-4111-8111-111111111111".into()
                },
                ClaimRequest {
                    pid: 456,
                    window_id: "aaaaaaaa-1111-4111-8111-111111111111".into()
                }
            ]
        )
        .is_err()
    );

    let _ = safe_remove_tree(&dir, &std::env::temp_dir());
}
