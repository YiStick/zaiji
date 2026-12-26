//! 验证 Win32 `explorer.exe` 真实路径核验、系统受保护目录集合、管理员独占 DACL 与联接祖先拦截。

use super::{
    build_admin_locked_sddl, current_process_user_sid_string, ensure_admin_locked_dir,
    known_protected_system_prefixes, resolve_verified_explorer_exe,
};
use std::{
    fs,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};

static SEQ: AtomicU64 = AtomicU64::new(1);

fn temp_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "zaiji-win-sec-{tag}-{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn resolves_real_windows_explorer_and_system_prefixes() {
    let (win_dir, explorer) = resolve_verified_explorer_exe().unwrap();
    assert!(win_dir.is_dir());
    assert!(explorer.is_file());
    assert_eq!(
        explorer
            .file_name()
            .and_then(|s| s.to_str())
            .map(str::to_ascii_lowercase),
        Some("explorer.exe".into())
    );

    let prefixes = known_protected_system_prefixes();
    assert!(prefixes.iter().any(|p| p.ends_with(r"\windows")));
    assert!(prefixes.iter().any(|p| p.contains("program files")));
    assert!(prefixes.iter().any(|p| p.ends_with("programdata")));
}

#[test]
fn builds_strict_protected_sddl_for_elevated_and_dev_contexts() {
    assert_eq!(
        build_admin_locked_sddl(true, false, None),
        "D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)"
    );
    assert_eq!(
        build_admin_locked_sddl(true, true, None),
        "D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;GRGX;;;AU)"
    );
    let sid = current_process_user_sid_string();
    assert!(sid.as_deref().is_some_and(|s| s.starts_with("S-1-5-")));
    let dev_sddl = build_admin_locked_sddl(false, false, sid.as_deref());
    assert!(dev_sddl.starts_with("D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)"));
}

#[test]
fn locks_directory_dacl_and_rejects_ntfs_junction_ancestors() {
    let root = temp_dir("dacl");
    let staging = root.join("nested/updater-staging");
    ensure_admin_locked_dir(&staging, false).unwrap();
    assert!(staging.is_dir());
    fs::write(staging.join("probe.txt"), b"ok").unwrap();

    let runtime = root.join("nested/reader-runtime");
    ensure_admin_locked_dir(&runtime, true).unwrap();
    assert!(runtime.is_dir());

    let real_target = root.join("real-target");
    let junction_parent = root.join("junction-parent");
    fs::create_dir_all(&real_target).unwrap();
    junction::create(&real_target, &junction_parent).unwrap();
    assert!(ensure_admin_locked_dir(&junction_parent.join("sub"), false).is_err());
    assert!(ensure_admin_locked_dir(&junction_parent, false).is_err());
    let _ = junction::delete(&junction_parent);
    let _ = fs::remove_dir_all(&root);
}
