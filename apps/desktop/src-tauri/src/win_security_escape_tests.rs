//! 验证普通非 `\\?\` 路径下尾句点/尾空格/`NUL` 子项同构清洗、0-ACE 空 DACL 自愈、外部硬链接 MFT 零污染与联接拦截。

use super::{
    clear_node_readonly_by_handle, ensure_admin_locked_dir, ensure_safe_local_dir, handle_id,
};
use std::{
    ffi::OsString,
    fs,
    mem::size_of,
    os::windows::{ffi::OsStringExt, fs::MetadataExt, io::AsRawHandle},
    path::{Path, PathBuf},
    ptr,
    sync::atomic::{AtomicU64, Ordering},
};
use windows_sys::Win32::{
    Security::{
        ACL,
        Authorization::{SE_FILE_OBJECT, SetSecurityInfo},
        DACL_SECURITY_INFORMATION, PROTECTED_DACL_SECURITY_INFORMATION,
    },
    Storage::FileSystem::{
        FILE_ATTRIBUTE_READONLY, FILE_BASIC_INFO, FILE_WRITE_ATTRIBUTES, FileBasicInfo,
        READ_CONTROL, SetFileInformationByHandle, WRITE_DAC,
    },
};

static ESCAPE_SEQ: AtomicU64 = AtomicU64::new(1);

fn temp_dir(tag: &str) -> PathBuf {
    let id = ESCAPE_SEQ.fetch_add(1, Ordering::Relaxed);
    let dir = std::env::temp_dir().join(format!("zaiji-win-esc-{tag}-{}-{id}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[rustfmt::skip]
fn stamp_readonly_on_shell(path: &Path) {
    let attrs = fs::symlink_metadata(path).unwrap().file_attributes();
    let h = handle_id::nt_open_reparse(path, FILE_WRITE_ATTRIBUTES, handle_id::SHARE_ALL).unwrap();
    let basic = FILE_BASIC_INFO { CreationTime: 0, LastAccessTime: 0, LastWriteTime: 0, ChangeTime: 0, FileAttributes: attrs | FILE_ATTRIBUTE_READONLY };
    unsafe { assert_ne!(SetFileInformationByHandle(h.as_raw_handle(), FileBasicInfo, (&raw const basic).cast(), size_of::<FILE_BASIC_INFO>() as u32), 0) };
}

#[rustfmt::skip]
fn stamp_empty_protected_dacl(path: &Path) {
    let acl = ACL { AclRevision: 2, Sbz1: 0, AclSize: size_of::<ACL>() as u16, AceCount: 0, Sbz2: 0 };
    let h = handle_id::nt_open_reparse(path, READ_CONTROL | WRITE_DAC, handle_id::SHARE_ALL).unwrap();
    let flags = DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION;
    assert_eq!(unsafe { SetSecurityInfo(h.as_raw_handle(), SE_FILE_OBJECT, flags, ptr::null_mut(), ptr::null_mut(), &raw const acl, ptr::null()) }, 0);
}

#[rustfmt::skip]
fn reset_dacl(path: &Path) {
    let h = handle_id::nt_open_reparse(path, READ_CONTROL | WRITE_DAC, handle_id::SHARE_ALL).unwrap();
    assert_eq!(unsafe { SetSecurityInfo(h.as_raw_handle(), SE_FILE_OBJECT, DACL_SECURITY_INFORMATION, ptr::null_mut(), ptr::null_mut(), ptr::null(), ptr::null()) }, 0);
}

#[test]
fn rescues_empty_dacl_on_plain_path_scrubs_trailing_dot_space_nul_and_preserves_external_mft() {
    let root = temp_dir("dacl");
    let staging = root.join("nested").join("updater-staging");
    fs::create_dir_all(&staging).unwrap();
    let v_staging = PathBuf::from(format!(r"\\?\{}", staging.display()));
    let keep_file = staging.join("legit-single-link.txt");
    fs::write(&keep_file, b"keep").unwrap();

    // 在待锁目录内经 `\\?\` 预植尾句点 `"hl."`、尾空格 `"hl "` 多硬链接文件、DOS 设备名 `"NUL"` 文件及 `0xD800` 代理码元文件
    let user_cfg = root.join("user-precious.json");
    fs::write(&user_cfg, b"v1").unwrap();
    let dot_hl = v_staging.join("hl.");
    let space_hl = v_staging.join("hl ");
    let nul_keep = v_staging.join("NUL");
    let surrogate_hl = v_staging.join(OsString::from_wide(&[0x68, 0x6c, 0xD800]));
    let surrogate_keep = v_staging.join(OsString::from_wide(&[0x6f, 0x6b, 0xD800]));
    fs::hard_link(&user_cfg, &dot_hl).unwrap();
    fs::hard_link(&user_cfg, &space_hl).unwrap();
    fs::write(&nul_keep, b"nul-ok").unwrap();
    fs::hard_link(&user_cfg, &surrogate_hl).unwrap();
    fs::write(&surrogate_keep, b"ok").unwrap();

    let ro_ext = root.join("external-readonly.bin");
    fs::write(&ro_ext, b"ro").unwrap();
    stamp_readonly_on_shell(&ro_ext);
    let ro_hl = staging.join("preplanted-ro-hardlink.bin");
    fs::hard_link(&ro_ext, &ro_hl).unwrap();

    let external_file = root.join("external-dp-readonly.bin");
    fs::write(&external_file, b"trap").unwrap();
    if super::is_current_process_elevated() {
        stamp_readonly_on_shell(&external_file);
    }
    let hardlinked = staging.join("preplanted-hardlink.bin");
    fs::hard_link(&external_file, &hardlinked).unwrap();

    let real_target = root.join("real-target");
    fs::create_dir_all(&real_target).unwrap();
    fs::write(real_target.join("canary.txt"), b"SAFE").unwrap();
    let inner_junction = staging.join("inner-junction");
    junction::create(&real_target, &inner_junction).unwrap();
    stamp_readonly_on_shell(&inner_junction);

    for node in [&keep_file, &hardlinked, &inner_junction, &staging] {
        stamp_empty_protected_dacl(node);
    }

    // 1. 直接传入生产同款的不带 `\\?\` 普通 PathBuf，验证内部自动升级 `\\?\` 同构清洗尾句点/尾空格/`NUL` 且零 DoS
    ensure_admin_locked_dir(&staging, false).unwrap();
    assert_eq!(fs::read(&keep_file).unwrap(), b"keep");
    assert_eq!(fs::read(&nul_keep).unwrap(), b"nul-ok");
    assert_eq!(fs::read(&surrogate_keep).unwrap(), b"ok");
    assert!(fs::symlink_metadata(&dot_hl).is_err() && fs::symlink_metadata(&space_hl).is_err());
    assert!(
        !surrogate_hl.exists()
            && !ro_hl.exists()
            && !hardlinked.exists()
            && !inner_junction.exists()
    );
    fs::write(&user_cfg, b"v2-still-writable").unwrap();
    let ro_h = fs::File::open(&ro_ext).unwrap();
    assert_ne!(
        handle_id::read_handle_info(&ro_h, &ro_ext)
            .unwrap()
            .dwFileAttributes
            & FILE_ATTRIBUTE_READONLY,
        0
    );
    drop(ro_h);
    clear_node_readonly_by_handle(
        &ro_ext,
        fs::symlink_metadata(&ro_ext).unwrap().file_attributes(),
    );
    assert!(fs::File::open(&external_file).is_err());
    if super::is_current_process_elevated() {
        assert!(
            fs::symlink_metadata(&external_file)
                .unwrap()
                .permissions()
                .readonly()
        );
    }

    let _ = fs::remove_file(&nul_keep);
    reset_dacl(&external_file);
    clear_node_readonly_by_handle(
        &external_file,
        fs::symlink_metadata(&external_file)
            .unwrap()
            .file_attributes(),
    );

    // 2. 验证 0-ACE 空 DACL 根目录联接及尾斜杠/句点联接逃逸均被 Fail-Closed 阻断，不触碰兄弟目录
    let victim_dir = root.join("nested").join("victim-sibling");
    fs::create_dir_all(&victim_dir).unwrap();
    let victim_hl_src = root.join("victim-src.txt");
    fs::write(&victim_hl_src, b"precious").unwrap();
    let victim_hl = victim_dir.join("shared-hardlink.txt");
    fs::hard_link(&victim_hl_src, &victim_hl).unwrap();
    let evil_junc = root.join("nested").join("evil-junction");
    junction::create(&victim_dir, &evil_junc).unwrap();
    stamp_empty_protected_dacl(&evil_junc);

    for escape in [
        evil_junc.display().to_string(),
        format!(r"{}\", evil_junc.display()),
        format!("{}/", evil_junc.display()),
        format!(r"\\?\{}\", evil_junc.display()),
        format!(r"{}\.", evil_junc.display()),
        format!(r"{}\sub", evil_junc.display()),
    ] {
        assert!(ensure_safe_local_dir(Path::new(&escape)).is_err());
        assert!(ensure_admin_locked_dir(Path::new(&escape), false).is_err());
    }
    assert!(victim_hl.exists());

    // 3. 提权态回归：预植含 `OWNER_RIGHTS (S-1-3-4 / OW)` 且显式拒绝 `WRITE_DAC` 的 `D:P(D;;WD;;;OW)` 目录与子文件，验证 SeRestorePrivilege 自愈
    if super::is_current_process_elevated() {
        let ow_dir = root.join("owner-rights-denied");
        fs::create_dir_all(&ow_dir).unwrap();
        let ow_child = ow_dir.join("single.bin");
        fs::write(&ow_child, b"ow").unwrap();
        let ow_psd = super::token_sid::parse_protected_sddl("D:P(D;;WD;;;OW)", false).unwrap();
        for p in [&ow_child, &ow_dir] {
            let h = handle_id::nt_open_reparse(p, READ_CONTROL | WRITE_DAC, handle_id::SHARE_ALL)
                .unwrap();
            #[rustfmt::skip]
            unsafe { assert_eq!(SetSecurityInfo(h.as_raw_handle(), SE_FILE_OBJECT, ow_psd.flags, ptr::null_mut(), ptr::null_mut(), ow_psd.dacl, ptr::null()), 0) };
        }
        assert!(
            handle_id::nt_open_reparse(&ow_dir, READ_CONTROL | WRITE_DAC, handle_id::SHARE_ALL)
                .is_err()
        );
        ensure_admin_locked_dir(&ow_dir, false).unwrap();
        assert_eq!(fs::read(&ow_child).unwrap(), b"ow");
    }

    reset_dacl(&evil_junc);
    let _ = junction::delete(&evil_junc);
    let _ = fs::remove_dir_all(&root);
}
