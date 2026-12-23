//! 验证 PEB 确定性分类器对旧标识兼容、Windows 8.3 短路径展开及 NTFS 联接伪造拦截。

use super::classify_process;
use crate::{
    multi_process_claim::ClaimConfidence,
    multi_process_marker::{
        ENV_ACCOUNT_ID, ENV_APP_DATA, ENV_MODE, ENV_VERSION, ENV_WINDOW_ID, LaunchMode,
        canonical_text, canonical_windows_key,
    },
    multi_process_peb::ProcessPebInfo,
    storage::safe_remove::safe_remove_tree,
};
use std::{
    collections::BTreeMap,
    fs,
    os::windows::ffi::OsStrExt,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};

#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetShortPathNameW(long: *const u16, short: *mut u16, cch: u32) -> u32;
}

static SEQ: AtomicU64 = AtomicU64::new(1);

fn temp_dir(tag: &str) -> PathBuf {
    let id = SEQ.fetch_add(1, Ordering::Relaxed);
    let dir = std::env::temp_dir().join(format!("zaiji-match-{tag}-{}-{id}", std::process::id()));
    let _ = safe_remove_tree(&dir, &std::env::temp_dir());
    fs::create_dir_all(&dir).unwrap();
    dir
}

/// 若所在卷启用了 NTFS 8.3 短名，返回真实短路径；否则返回带 `\\?\` 与斜杠大小写变体的等价路径。
fn to_short_or_variant_path(path: &Path) -> String {
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut buf = vec![0u16; 32768];
    // SAFETY: `wide` 以 NUL 结尾，`buf` 在本次只读系统调用期间可写且容量与 `cch` 一致。
    let len = unsafe { GetShortPathNameW(wide.as_ptr(), buf.as_mut_ptr(), buf.len() as u32) };
    if len > 0 && (len as usize) < buf.len() {
        String::from_utf16_lossy(&buf[..len as usize])
    } else {
        path.to_string_lossy().replace('\\', "/").to_uppercase()
    }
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
    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}

#[test]
fn claims_when_peb_has_short_8dot3_paths_and_canonicalizes_uncreated_children() {
    let root = temp_dir("Long Runner Directory Name For 8dot3");
    let long_root_raw = canonical_text(&root);
    let long_root = PathBuf::from(
        long_root_raw
            .strip_prefix(r"\\?\")
            .unwrap_or(&long_root_raw),
    );
    // 验证未创建子目录也能从已存在祖先展开为统一长路径规范键。
    assert_eq!(
        canonical_windows_key(&root.join("not-created-yet/child")),
        canonical_windows_key(&long_root.join("not-created-yet/child"))
    );

    let app_long = long_root.join("com.zaiji.desktop");
    let acct_id = "22222222-2222-4222-8222-222222222222";
    let win_id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    let profile = app_long
        .join("multi-accounts")
        .join(acct_id)
        .join("profile");
    let game = profile.join("game");
    let roaming = profile.join("AppData/Roaming");
    fs::create_dir_all(&game).unwrap();
    fs::create_dir_all(&roaming).unwrap();

    // 进程 PEB 携带短路径/斜杠大小写变体，而宿主传入展开后的长路径 app_long。
    let mut env = BTreeMap::new();
    env.insert(ENV_VERSION.into(), "1".into());
    env.insert(ENV_APP_DATA.into(), to_short_or_variant_path(&app_long));
    env.insert(ENV_WINDOW_ID.into(), win_id.into());
    env.insert(ENV_ACCOUNT_ID.into(), acct_id.into());
    env.insert(ENV_MODE.into(), "account".into());
    env.insert("USERPROFILE".into(), to_short_or_variant_path(&profile));
    env.insert("APPDATA".into(), to_short_or_variant_path(&roaming));
    let peb = ProcessPebInfo {
        current_dir: Some(to_short_or_variant_path(&game)),
        env,
    };

    let claimed = classify_process(
        5151,
        88,
        "C:\\game\\bin\\onmyoji.exe".into(),
        &peb,
        &app_long,
        &[],
    )
    .expect("短路径或变体 PEB 必须与长路径宿主数据目录对称认领");
    assert_eq!(claimed.account_id.as_deref(), Some(acct_id));
    assert_eq!(claimed.instance_dir, game);
    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}

#[test]
fn rejects_ntfs_junction_spoofing_account_or_profile_directory() {
    let root = temp_dir("junction-spoof");
    let app_dir = root.join("com.zaiji.desktop");
    let external = root.join("external-target");
    fs::create_dir_all(external.join("game")).unwrap();
    fs::create_dir_all(external.join("AppData/Roaming")).unwrap();

    let acct_id = "33333333-3333-4333-8333-333333333333";
    let acct_dir = app_dir.join("multi-accounts").join(acct_id);
    fs::create_dir_all(&acct_dir).unwrap();
    let spoof_profile = acct_dir.join("profile");
    junction::create(&external, &spoof_profile).unwrap();

    let mut env = BTreeMap::new();
    env.insert(
        "USERPROFILE".into(),
        spoof_profile.to_string_lossy().into_owned(),
    );
    env.insert(
        "APPDATA".into(),
        spoof_profile
            .join("AppData/Roaming")
            .to_string_lossy()
            .into_owned(),
    );
    let peb = ProcessPebInfo {
        current_dir: Some(spoof_profile.join("game").to_string_lossy().into_owned()),
        env,
    };

    assert!(
        classify_process(
            6262,
            77,
            "C:\\game\\bin\\onmyoji.exe".into(),
            &peb,
            &app_dir,
            &[]
        )
        .is_none(),
        "NTFS Junction 伪造的 profile 目录必须被拒绝认领"
    );
    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}
