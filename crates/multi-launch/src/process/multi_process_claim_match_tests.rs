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
const GAME_EXE: &str = "C:\\game\\bin\\onmyoji.exe";

fn temp_dir(tag: &str) -> PathBuf {
    let id = SEQ.fetch_add(1, Ordering::Relaxed);
    let dir = std::env::temp_dir().join(format!("zaiji-match-{tag}-{}-{id}", std::process::id()));
    let _ = safe_remove_tree(&dir, &std::env::temp_dir());
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[rustfmt::skip]
fn make_peb(cwd: String, pairs: &[(&str, String)]) -> ProcessPebInfo {
    let env = pairs.iter().map(|(k, v)| ((*k).to_owned(), v.clone())).collect();
    ProcessPebInfo { current_dir: Some(cwd), env }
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
    let (game, roaming) = (profile.join("game"), profile.join("AppData/Roaming"));
    fs::create_dir_all(&current_app).unwrap();
    fs::create_dir_all(&game).unwrap();
    fs::create_dir_all(&roaming).unwrap();

    let peb = make_peb(
        game.to_string_lossy().into_owned(),
        &[
            (ENV_VERSION, "1".into()),
            (ENV_APP_DATA, legacy_app.to_string_lossy().into_owned()),
            (ENV_WINDOW_ID, win_id.into()),
            (ENV_ACCOUNT_ID, acct_id.into()),
            (ENV_MODE, "account".into()),
            ("USERPROFILE", profile.to_string_lossy().into_owned()),
            ("APPDATA", roaming.to_string_lossy().into_owned()),
        ],
    );
    let claimed = classify_process(4242, 99, GAME_EXE.into(), &peb, &current_app, &[]).unwrap();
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
    let (game, roaming) = (profile.join("game"), profile.join("AppData/Roaming"));
    fs::create_dir_all(&game).unwrap();
    fs::create_dir_all(&roaming).unwrap();

    // 进程 PEB 携带短路径/斜杠与大写 UUID 变体，而宿主传入展开后的长路径 app_long。
    let peb = make_peb(
        to_short_or_variant_path(&game),
        &[
            (ENV_VERSION, "1".into()),
            (ENV_APP_DATA, to_short_or_variant_path(&app_long)),
            (ENV_WINDOW_ID, win_id.to_ascii_uppercase()),
            (ENV_ACCOUNT_ID, acct_id.to_ascii_uppercase()),
            (ENV_MODE, "account".into()),
            ("USERPROFILE", to_short_or_variant_path(&profile)),
            ("APPDATA", to_short_or_variant_path(&roaming)),
        ],
    );
    let claimed = classify_process(5151, 88, GAME_EXE.into(), &peb, &app_long, &[]).unwrap();
    assert_eq!(claimed.account_id.as_deref(), Some(acct_id));
    assert_eq!(claimed.instance_dir, game);
    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}

#[test]
fn rejects_ntfs_junction_spoofing_account_or_profile_directory() {
    let root = temp_dir("junction-spoof");
    let (app_dir, external) = (root.join("com.zaiji.desktop"), root.join("external-target"));
    fs::create_dir_all(external.join("game")).unwrap();
    fs::create_dir_all(external.join("AppData/Roaming")).unwrap();

    let acct_dir = app_dir.join("multi-accounts/33333333-3333-4333-8333-333333333333");
    fs::create_dir_all(&acct_dir).unwrap();
    let spoof_profile = acct_dir.join("profile");
    junction::create(&external, &spoof_profile).unwrap();

    let spoof_roam = spoof_profile.join("AppData/Roaming");
    let peb = make_peb(
        spoof_profile.join("game").to_string_lossy().into_owned(),
        &[
            ("USERPROFILE", spoof_profile.to_string_lossy().into_owned()),
            ("APPDATA", spoof_roam.to_string_lossy().into_owned()),
        ],
    );
    assert!(classify_process(6262, 77, GAME_EXE.into(), &peb, &app_dir, &[]).is_none());
    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}

#[test]
fn isolates_cross_client_and_malformed_markers_while_allowing_unmarked_legacy_standard() {
    let root = temp_dir("env-isolation");
    let (app_dir, foreign_app, game_root) =
        (root.join("app-a"), root.join("app-b"), root.join("game"));
    let wid = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    let aid = "44444444-4444-4444-8444-444444444444";
    let std_inst = game_root.join(".pinganchong-instances").join(wid);
    let prof = app_dir.join("multi-accounts").join(aid).join("profile");
    let roam = prof.join("AppData/Roaming");
    fs::create_dir_all(&foreign_app).unwrap();
    fs::create_dir_all(&std_inst).unwrap();
    fs::write(std_inst.join(".pinganchong-ready"), b"ok").unwrap();
    fs::create_dir_all(prof.join("game")).unwrap();
    fs::create_dir_all(&roam).unwrap();

    // 反向放行：无受管标记的旧版常规实例目录仍可确定性认领。
    let std_cwd = std_inst.to_string_lossy().into_owned();
    #[rustfmt::skip]
    let unmarked = ProcessPebInfo { current_dir: Some(std_cwd.clone()), env: BTreeMap::new() };
    let roots = std::slice::from_ref(&game_root);
    let ok = classify_process(71, 1, GAME_EXE.into(), &unmarked, &app_dir, roots);
    assert_eq!(ok.unwrap().mode, LaunchMode::Standard);

    // 正向阻断 1：携带其他客户端 ENV_APP_DATA 的常规目录进程不得降级混入当前客户端。
    let f_str = foreign_app.to_string_lossy().into_owned();
    let foreign = make_peb(std_cwd, &[(ENV_APP_DATA, f_str)]);
    assert!(classify_process(72, 1, GAME_EXE.into(), &foreign, &app_dir, &[game_root]).is_none());

    // 正向阻断 2：携带未知版本/损坏受管标记的绑定进程不得降级误判为 LegacyAccountOnly。
    let bad_ver = make_peb(
        prof.join("game").to_string_lossy().into_owned(),
        &[
            (ENV_VERSION, "2".into()),
            (ENV_MODE, "binding".into()),
            ("USERPROFILE", prof.to_string_lossy().into_owned()),
            ("APPDATA", roam.to_string_lossy().into_owned()),
        ],
    );
    assert!(classify_process(73, 1, GAME_EXE.into(), &bad_ver, &app_dir, &[]).is_none());
    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}
