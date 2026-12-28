//! 验证 `explorer.exe` 核验、本地卷根防 `SUBST`/网络盘、盘符一级父边界、防重命名共享锁与线程模拟令牌特权守卫。

use super::{
    build_admin_locked_sddl, current_process_user_sid_string, ensure_admin_locked_dir,
    ensure_admin_locked_dir_with_cache, ensure_safe_local_dir, handle_id, has_ntfs_ads_colon,
    known_protected_system_prefixes, local_path, priv_guard, resolve_verified_explorer_exe,
};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};
use windows_sys::Win32::{
    Foundation::ERROR_SHARING_VIOLATION,
    Storage::FileSystem::{DELETE, FILE_READ_ATTRIBUTES},
};

static SEQ: AtomicU64 = AtomicU64::new(1);

fn temp_dir(tag: &str) -> PathBuf {
    let id = SEQ.fetch_add(1, Ordering::Relaxed);
    let dir =
        std::env::temp_dir().join(format!("zaiji-win-base-{tag}-{}-{id}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn resolves_explorer_sddl_volume_root_guard_share_pin_and_scoped_thread_privileges() {
    let (win_dir, explorer) = resolve_verified_explorer_exe().unwrap();
    assert!(win_dir.is_dir() && explorer.is_file());
    let prefixes = known_protected_system_prefixes();
    assert!(prefixes.iter().any(|p| p.ends_with(r"\windows")));

    // 1. 实机核验真实本地卷根 `\\?\X:` 校验放行、SUBST 别名/盘符篡改拦截，以及盘符一级子目录父路径核验零误杀
    let drive_root = win_dir.parent().unwrap();
    let drive_byte = drive_root.to_string_lossy().as_bytes()[0];
    let root_h =
        handle_id::nt_open_reparse(drive_root, FILE_READ_ATTRIBUTES, handle_id::SHARE_ALL).unwrap();
    let root_final = handle_id::final_path_key_by_handle(&root_h, drive_root).unwrap();
    assert_eq!(root_final.len(), 6);
    assert!(local_path::verify_local_volume_root_key(drive_byte, &root_final, "测试目录").is_ok());
    let win_h =
        handle_id::nt_open_reparse(&win_dir, FILE_READ_ATTRIBUTES, handle_id::SHARE_ALL).unwrap();
    let win_final = handle_id::final_path_key_by_handle(&win_h, &win_dir).unwrap();
    assert!(
        local_path::verify_local_volume_root_key(drive_byte, &win_final, "测试目录").is_err(),
        "SUBST 映射至子目录/联接时根规范键长度 > 6 必须立即拒绝"
    );
    let wrong_drive = if drive_byte.eq_ignore_ascii_case(&b'C') {
        b'D'
    } else {
        b'C'
    };
    assert!(
        local_path::verify_local_volume_root_key(wrong_drive, &root_final, "测试目录").is_err()
    );
    assert!(handle_id::verify_handle_parent(&win_h, &root_final, &win_dir).is_ok());
    assert!(handle_id::verify_handle_parent(&root_h, &root_final, drive_root).is_err());

    // 2. 验证 `PIN_DIR_ACCESS` (`FILE_LIST_DIRECTORY | FILE_READ_ATTRIBUTES`) + `SHARE_READ_WRITE` 激活内核防 DELETE/重命名冲突
    let root = temp_dir("pin");
    let staging = root.join("locked-pin");
    ensure_admin_locked_dir(&staging, false).unwrap();
    let dir_pin = handle_id::nt_open_reparse(
        &staging,
        handle_id::PIN_DIR_ACCESS,
        handle_id::SHARE_READ_WRITE,
    )
    .unwrap();
    let del_err = handle_id::nt_open_reparse(&staging, DELETE, handle_id::SHARE_ALL).unwrap_err();
    assert_eq!(
        del_err.raw_os_error(),
        Some(ERROR_SHARING_VIOLATION as i32),
        "持锁期间必须由 IoCheckShareAccess 物理阻断任何 DELETE/重命名句柄"
    );
    drop(dir_pin);
    let _ = fs::remove_dir_all(&root);

    // 3. 验证 `!Send + !Sync` 线程模拟令牌特权守卫：绝不污染进程主令牌与其他并发线程，退出后立即 RevertToSelf
    assert!(priv_guard::is_effective_privilege_enabled(
        "SeChangeNotifyPrivilege"
    ));
    let init_proc_backup = priv_guard::is_process_privilege_enabled("SeBackupPrivilege");
    let init_eff_backup = priv_guard::is_effective_privilege_enabled("SeBackupPrivilege");
    let t1 = std::thread::spawn(move || {
        let _g = priv_guard::acquire_rescue_privileges();
        assert_eq!(
            priv_guard::is_process_privilege_enabled("SeBackupPrivilege"),
            init_proc_backup
        );
        priv_guard::with_scoped_restore_privilege(|| 1_u32)
    });
    let t2 = std::thread::spawn(move || {
        let _g = priv_guard::acquire_rescue_privileges();
        assert_eq!(
            priv_guard::is_process_privilege_enabled("SeBackupPrivilege"),
            init_proc_backup
        );
        priv_guard::with_scoped_restore_privilege(|| 2_u32)
    });
    assert_eq!(t1.join().unwrap() + t2.join().unwrap(), 3);
    assert_eq!(
        priv_guard::is_effective_privilege_enabled("SeBackupPrivilege"),
        init_eff_backup
    );
    assert_eq!(
        priv_guard::is_process_privilege_enabled("SeBackupPrivilege"),
        init_proc_backup
    );

    assert_eq!(
        build_admin_locked_sddl(true, false, None),
        "O:BAD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)S:(ML;OICI;NW;;;HI)"
    );
    assert_eq!(
        build_admin_locked_sddl(true, true, None),
        "O:BAD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;GRGX;;;AU)S:(ML;OICI;NW;;;HI)"
    );
    assert!(
        current_process_user_sid_string()
            .as_deref()
            .is_some_and(|s| s.starts_with("S-1-5-"))
    );

    let check_root = temp_dir("paths");
    ensure_safe_local_dir(&check_root.join("safe-appdata/banners/")).unwrap();
    assert!(has_ntfs_ads_colon("a:Zone.Identifier") && !has_ntfs_ads_colon("C:"));
    for bad in [
        format!("{}:ads", check_root.join("x").display()),
        format!(r"{}\.\sub", check_root.display()),
        format!(r"{}\\sub", check_root.display()),
        format!(r"{}\sub ", check_root.display()),
        format!(r"{}\sub.", check_root.display()),
        r"\\?\C:\foo\..\bar".into(),
        r"\\s\sh\d".into(),
        r"\/s\sh\d".into(),
        r"/\s\sh\d".into(),
        r"C:\".into(),
    ] {
        assert!(ensure_safe_local_dir(Path::new(&bad)).is_err());
        assert!(ensure_admin_locked_dir(Path::new(&bad), false).is_err());
    }
    let _ = fs::remove_dir_all(&check_root);

    // 4. 验证 SCRUBBED_DIRS 缓存状态机：同模式命中、模式切换（true -> false）重刷以及中途失败时立即失效旧缓存
    let cache_root = temp_dir("cache");
    let cached_dir = cache_root.join("cached-runtime");
    ensure_admin_locked_dir_with_cache(&cached_dir, true, true).unwrap();
    let ext_src = cache_root.join("ext.txt");
    fs::write(&ext_src, b"x").unwrap();
    let hl_probe = cached_dir.join("probe-hl.txt");
    fs::hard_link(&ext_src, &hl_probe).unwrap();
    ensure_admin_locked_dir_with_cache(&cached_dir, true, true).unwrap();
    assert!(hl_probe.exists(), "同模式缓存命中时不应重复递归扫描");
    ensure_admin_locked_dir_with_cache(&cached_dir, false, true).unwrap();
    assert!(
        !hl_probe.exists(),
        "allow_users_read_exec 模式切换时必须失效缓存并重新清洗子项"
    );

    // 构造超深子目录令 false -> true 切换中途失败，确认旧 false 缓存已被提前清除，修复深度后再次传 false 必定重新执行清洗
    let too_deep = cached_dir.join("d1/d2/d3/d4/d5/d6/d7/d8/d9/d10");
    fs::create_dir_all(&too_deep).unwrap();
    assert!(ensure_admin_locked_dir_with_cache(&cached_dir, true, true).is_err());
    fs::remove_dir_all(cached_dir.join("d1")).unwrap();
    let hl_after_fail = cached_dir.join("after-fail-hl.txt");
    fs::hard_link(&ext_src, &hl_after_fail).unwrap();
    ensure_admin_locked_dir_with_cache(&cached_dir, false, true).unwrap();
    assert!(
        !hl_after_fail.exists(),
        "中途清洗失败后旧模式缓存必须已失效，重回原模式时不得跳过清洗"
    );
    let _ = fs::remove_dir_all(&cache_root);
}
