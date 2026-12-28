//! `npk_path_guard` 只读打开路径安全守卫正反双极回归测试。

use std::path::{Path, PathBuf};

use crate::npk_index::{parse_npk_index_bytes, scan_package_file_readonly};
use crate::npk_index_tests::build_mock_nxpk;
use crate::npk_path_guard::reject_special_package_path;

#[test]
fn allows_chinese_multidot_and_extended_disk_paths_while_blocking_device_variants() {
    for allowed in [
        r"C:\Games\阴阳师\res\script.v1.npk",
        r"C:\Games\阴阳师\res\..\script.v1.npk",
        "../包体/foo.v1.npk",
        "D:/阴阳师/包体/foo.v1.npk",
        r"\\nas-01\onmyoji\阴阳师\res.npk",
        r"\\?\C:\Games\阴阳师\script.npk",
        "//?/C:/Games/阴阳师/script.npk",
        r"\\?\UNC\nas-01\onmyoji\阴阳师\res.npk",
        r"\\?\Volume{01234567-89ab-cdef-0123-456789abcdef}\阴阳师\res.npk",
    ] {
        assert_eq!(
            reject_special_package_path(Path::new(allowed)),
            Ok(()),
            "合法路径不应被误拦：{allowed}"
        );
    }

    for blocked_dev in [
        r"\\.",
        "//.",
        r"\\?",
        "//?",
        r"\??",
        "/??",
        r"\??\C:\Games\script.npk",
        "/??/C:/Games/script.npk",
        r"\\.\PhysicalDrive0",
        "//./PhysicalDrive0",
        "//./CON",
        r"\\?\GLOBALROOT\Device\Null",
        r"\\?\globalroot\Device\Harddisk0\DR0",
        "//?/C:/../GLOBALROOT/Device/Null",
        "//?/C:/../PhysicalDrive0",
        "//?/C:/../pipe/zaiji",
        "//?/Volume{01234567-89ab-cdef-0123-456789abcdef}/../GLOBALROOT/Device/Null",
        "//?/Volume{01234567-89ab-cdef-0123-456789abcdef}/.",
        "//?/Volume{01234567-89ab-cdef-0123-456789abcdef}/sub/..",
        r"\\?\Volume{01234567-89ab-cdef-0123-456789abcdef}\.",
        "//?/UNC/127.0.0.1/share/../pipe/zaiji",
        r"\\?\UNC\127.0.0.1\share\..\pipe\zaiji",
        r"\\127.0.0.1\share\..\pipe\zaiji",
        r"\\nas-01\onmyoji\.",
        r"\\nas-01\onmyoji\sub\..",
        r"\\127.0.0.1\IPC$\wkssvc",
        r"\\127.0.0.1\pipe.\zaiji",
        r"\\?\CON",
        r"\\?\pipe\zaiji",
        r"\\127.0.0.1\pipe\zaiji",
        r"\\localhost\MAILSLOT\zaiji",
        r"\\?\UNC\localhost\pipe\zaiji",
        r"\\?\UNC\.\share\res.npk",
        r"\\server_only\share_only",
        r"\\?\Volume{01234567-89ab-cdef-0123-456789abcdef}",
        r"\\?\Volume{01234567-89ab-cdef-0123-456789abcdef}\",
        r"\\?\UNC\server_only\share_only",
    ] {
        assert!(
            reject_special_package_path(Path::new(blocked_dev)).is_err(),
            "设备、越界折叠或非法 UNC 路径必须被阻断：{blocked_dev}"
        );
    }

    for blocked_dos in [
        "CON.npk",
        "CON.v1.npk",
        "LPT1.idx",
        "CONIN$.npk",
        "CLOCK$.npk",
        "COM\u{00B9}.npk",
        "LPT\u{00B3}.idx",
        r"C:\阴阳师\NUL\script.npk",
    ] {
        assert!(
            reject_special_package_path(Path::new(blocked_dos))
                .unwrap_err()
                .contains("保留设备"),
            "DOS 保留设备必须被阻断：{blocked_dos}"
        );
    }

    #[cfg(windows)]
    {
        use std::ffi::OsString;
        use std::os::windows::ffi::OsStringExt;
        // 含未配对 UTF-16 代理项扩展名 CON.<0xD800>.npk 不得因 to_str() 返回 None 而绕过 DOS 设备检查
        let units: Vec<u16> = "CON."
            .encode_utf16()
            .chain([0xD800])
            .chain(".npk".encode_utf16())
            .collect();
        let bad_os = OsString::from_wide(&units);
        assert!(reject_special_package_path(Path::new(&bad_os))
            .unwrap_err()
            .contains("保留设备"));
    }
}

#[test]
fn rejects_dirs_links_and_ads_while_scanning_regular_chinese_npk() {
    let raw = build_mock_nxpk(&[(3001, b"guarded-chunk")]);
    let expected = parse_npk_index_bytes(&raw).unwrap();
    let base = std::env::temp_dir().join(format!("zaiji-npk-guard-{}", std::process::id()));
    let cn_dir = base.join("阴阳师");
    std::fs::create_dir_all(&cn_dir).unwrap();
    let pkg_path = cn_dir.join("script.v1.npk");
    std::fs::write(&pkg_path, &raw).unwrap();

    assert_eq!(scan_package_file_readonly(&pkg_path).unwrap(), expected);
    assert!(scan_package_file_readonly(&cn_dir)
        .unwrap_err()
        .contains("普通文件"));
    let ads_path = PathBuf::from(format!("{}:hidden", pkg_path.display()));
    assert!(scan_package_file_readonly(&ads_path)
        .unwrap_err()
        .contains("ADS"));

    #[cfg(windows)]
    {
        let target_dir = base.join("real_dir");
        let junction_path = base.join("junction.npk");
        std::fs::create_dir_all(&target_dir).unwrap();
        let out = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(&junction_path)
            .arg(&target_dir)
            .output()
            .unwrap();
        assert!(out.status.success(), "mklink /J 应创建测试联接");
        let j_err = scan_package_file_readonly(&junction_path).unwrap_err();
        let _ = std::fs::remove_dir(&junction_path);
        let _ = std::fs::remove_dir(&target_dir);
        assert!(j_err.contains("符号链接或目录联接"));
    }
    #[cfg(unix)]
    {
        let link_path = base.join("symlink.npk");
        std::os::unix::fs::symlink(&pkg_path, &link_path).unwrap();
        let s_err = scan_package_file_readonly(&link_path).unwrap_err();
        let _ = std::fs::remove_file(&link_path);
        assert!(s_err.contains("符号链接"));
    }
    let _ = std::fs::remove_file(&pkg_path);
    let _ = std::fs::remove_dir(&cn_dir);
    let _ = std::fs::remove_dir(&base);
}
