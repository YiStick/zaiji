// 验证 reader-results 启动清扫、单槽锁防删除、目录锚定阻断祖先重命名与交换槽位前置强验。
use super::sweep_stale_reader_results_with;
use crate::location_bridge::{LOCATION_BRIDGE_LOCK_FILE, clear_exchange_slot};
use std::{
    fs::{self, OpenOptions},
    os::windows::fs::OpenOptionsExt,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};
use windows_sys::Win32::Storage::FileSystem::{
    FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_READ, FILE_SHARE_WRITE,
};

static SEQ: AtomicU64 = AtomicU64::new(1);

fn temp_results_dir() -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "zaiji-reader-cleanup-{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn sweeps_dead_identity_and_partial_files_while_preserving_live_and_persistent_locks() {
    let root = temp_results_dir();
    let dead_files = [
        "result-101.json",
        "launch-101.txt",
        "scopes-101.json",
        "identity-request-101.json",
        "identity-result-101.json",
        "identity-101.lock",
        "location-request-101.json",
        "location-result-101.json",
        "location-101.lock",
        "identity-result-101.json.999.tmp",
        "orphan-download.part",
    ];
    let keep_files = [
        "result-202.json",
        "identity-result-202.json",
        "identity-result-202.json.888.tmp",
        "identity-reader.lock",
        LOCATION_BRIDGE_LOCK_FILE,
    ];
    for name in dead_files.into_iter().chain(keep_files) {
        fs::write(root.join(name), b"{}").unwrap();
    }

    sweep_stale_reader_results_with(&root, |pid| pid == 202);

    for dead in dead_files {
        assert!(
            !root.join(dead).exists(),
            "已退出进程残留 {dead} 必须被清扫"
        );
    }
    for keep in keep_files {
        assert!(
            root.join(keep).is_file(),
            "活跃进程或持久单槽锁 {keep} 必须保留"
        );
    }

    let lock_path = root.join(LOCATION_BRIDGE_LOCK_FILE);
    let handle = OpenOptions::new()
        .read(true)
        .write(true)
        .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(&lock_path)
        .unwrap();
    assert!(fs::remove_file(&lock_path).is_err());
    drop(handle);
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn pinned_runtime_dir_blocks_ancestor_rename_and_exchange_slot_blocks_dir_or_locked_file() {
    let base = temp_results_dir();
    let app_local = base.join("com.zaiji.desktop");
    let runtime_dir = app_local.join("reader-runtime");
    let evil_dir = base.join("evil-runtime");
    fs::create_dir_all(&evil_dir).unwrap();

    // 1. 持 ensure_admin_locked_dir_pinned 期间，任何重命名自身或上级祖先目录（模拟调包 com.zaiji.desktop）均被内核拒绝
    let dir_pin = crate::win_security::ensure_admin_locked_dir_pinned(&runtime_dir, true).unwrap();
    assert!(fs::rename(&runtime_dir, base.join("moved-rt")).is_err());
    assert!(fs::rename(&app_local, base.join("com.zaiji.desktop.real")).is_err());

    // 伪造目录内的同名文件即使被打开，其父目录内核归属校验也必须拒绝
    let evil_exe = evil_dir.join("zaiji-live-launcher.exe");
    fs::write(&evil_exe, b"MZ").unwrap();
    let evil_handle = fs::File::open(&evil_exe).unwrap();
    assert!(
        crate::win_security::verify_child_of_pinned_dir(
            &dir_pin,
            &runtime_dir,
            &evil_handle,
            &evil_exe,
        )
        .is_err()
    );
    drop(evil_handle);

    // 伪装为当前进程前缀但非 .tmp 后缀的侧载文件必须被 scrub_runtime_dir 清扫（占锁时报错）
    let fake_tmp_dll = runtime_dir.join(format!(".reader-{}-bcrypt.dll", std::process::id()));
    fs::write(&fake_tmp_dll, b"MZ-fake").unwrap();
    crate::reader_paths::scrub_runtime_dir(&runtime_dir, &[]).unwrap();
    assert!(!fake_tmp_dll.exists());
    drop(dir_pin);

    // 2. 定位交换槽位预检：目录或占锁文件立即 Fail-Closed，只读普通旧文件自动剥离 +R 清理
    let dir_slot = base.join("location-result-999.json");
    fs::create_dir_all(&dir_slot).unwrap();
    assert!(clear_exchange_slot(&dir_slot, "定位结果").is_err());
    fs::remove_dir(&dir_slot).unwrap();

    fs::write(&dir_slot, b"{}").unwrap();
    let mut perm = fs::metadata(&dir_slot).unwrap().permissions();
    perm.set_readonly(true);
    fs::set_permissions(&dir_slot, perm).unwrap();
    let held = OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ)
        .open(&dir_slot)
        .unwrap();
    assert!(clear_exchange_slot(&dir_slot, "定位结果").is_err());
    drop(held);
    clear_exchange_slot(&dir_slot, "定位结果").unwrap();
    assert!(!dir_slot.exists());

    let _ = fs::remove_dir_all(&base);
}

#[test]
fn separates_installed_components_from_user_results() {
    let paths = crate::reader_paths::ReaderPaths::at(
        PathBuf::from("C:/用户/读取"),
        PathBuf::from("C:/用户/头像"),
        PathBuf::from("D:/安装 测试/readers"),
    );
    assert_eq!(paths.root, PathBuf::from("C:/用户/读取"));
    assert_eq!(paths.avatars_dir, PathBuf::from("C:/用户/头像"));
    assert_ne!(paths.root, paths.launcher.parent().unwrap());
}
