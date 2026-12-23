//! 验证 PEB 确定性分类器对正式标识与旧版标识升级前遗留运行进程的兼容认领。

use super::classify_process;
use crate::{
    multi_process_claim::ClaimConfidence,
    multi_process_marker::{
        ENV_ACCOUNT_ID, ENV_APP_DATA, ENV_MODE, ENV_VERSION, ENV_WINDOW_ID, LaunchMode,
    },
    multi_process_peb::ProcessPebInfo,
};
use std::{
    collections::BTreeMap,
    fs,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};

static SEQ: AtomicU64 = AtomicU64::new(1);

fn temp_dir(tag: &str) -> PathBuf {
    let id = SEQ.fetch_add(1, Ordering::Relaxed);
    let dir = std::env::temp_dir().join(format!("zaiji-match-{tag}-{}-{id}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn claims_running_account_process_from_legacy_app_data_dir() {
    let root = temp_dir("legacy-peb");
    let current_app = root.join("com.zaiji.desktop");
    let legacy_app = root.join("com.stick.yys-tauri-smoke");
    let acct_id = "11111111-1111-4111-8111-111111111111";
    let win_id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    let profile = legacy_app
        .join("multi-accounts")
        .join(acct_id)
        .join("profile");
    let game = profile.join("game");
    let roaming = profile.join("AppData/Roaming");
    fs::create_dir_all(&current_app).unwrap();
    fs::create_dir_all(&game).unwrap();
    fs::create_dir_all(&roaming).unwrap();

    let mut env = BTreeMap::new();
    env.insert(ENV_VERSION.into(), "1".into());
    env.insert(
        ENV_APP_DATA.into(),
        legacy_app.to_string_lossy().into_owned(),
    );
    env.insert(ENV_WINDOW_ID.into(), win_id.into());
    env.insert(ENV_ACCOUNT_ID.into(), acct_id.into());
    env.insert(ENV_MODE.into(), "account".into());
    env.insert("USERPROFILE".into(), profile.to_string_lossy().into_owned());
    env.insert("APPDATA".into(), roaming.to_string_lossy().into_owned());
    let peb = ProcessPebInfo {
        current_dir: Some(game.to_string_lossy().into_owned()),
        env,
    };

    let claimed = classify_process(
        4242,
        99,
        "C:\\game\\bin\\onmyoji.exe".into(),
        &peb,
        &current_app,
        &[],
    )
    .expect("应确定性认领旧标识目录下仍在运行的账号进程");
    assert_eq!(claimed.confidence, ClaimConfidence::FullDeterministic);
    assert_eq!(claimed.mode, LaunchMode::Account);
    assert_eq!(claimed.account_id.as_deref(), Some(acct_id));
    assert_eq!(claimed.process.window_id, win_id);
    let _ = fs::remove_dir_all(&root);
}
