// 验证隔离账号目录预置本机已同意协议缓存的白名单过滤、只补缺失、防联接穿透与大文件拦截。
use super::seed_from_dir;
use std::{
    fs,
    os::windows::fs::MetadataExt,
    path::PathBuf,
    time::{SystemTime, UNIX_EPOCH},
};

/// 创建测试独占临时目录并在作用域结束时自动清理。
struct TempDir(PathBuf);

impl TempDir {
    fn new(prefix: &str) -> Self {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system clock")
            .as_nanos();
        let path = std::env::temp_dir().join(format!("{prefix}-{}-{stamp}", std::process::id()));
        fs::create_dir_all(&path).expect("create temp dir");
        Self(path)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn seeds_only_allowlisted_host_files_without_overwriting_existing_or_copying_account_file() {
    let temp = TempDir::new("zaiji-agreement-seed");
    let host = temp.0.join("host-ucv");
    let profile = temp.0.join("profile");
    fs::create_dir_all(&host).unwrap();

    fs::write(host.join("1591DCF8FC361C6C434A3B2652DF08C5"), b"ver-48").unwrap();
    fs::write(host.join("B71B634E28A0491A0E5F89053E519CDC"), b"accept-444").unwrap();
    fs::write(
        host.join("C54F0D22BCEBC5B5F04D00DDA322FDA6"),
        b"manifest-2083",
    )
    .unwrap();
    // 账号相关文件与无关文件绝不可被复制。
    fs::write(
        host.join("C1A6EEFB36E82C960A236C3C9B216F80"),
        b"per-account-uid",
    )
    .unwrap();
    fs::write(host.join("extra.db"), b"secret").unwrap();

    let copied = seed_from_dir(&profile, &host).unwrap();
    assert_eq!(copied, 3);

    let dest = profile.join("AppData/Local/UniCompactView");
    assert_eq!(
        fs::read(dest.join("1591DCF8FC361C6C434A3B2652DF08C5")).unwrap(),
        b"ver-48"
    );
    assert_eq!(
        fs::read(dest.join("B71B634E28A0491A0E5F89053E519CDC")).unwrap(),
        b"accept-444"
    );
    assert_eq!(
        fs::read(dest.join("C54F0D22BCEBC5B5F04D00DDA322FDA6")).unwrap(),
        b"manifest-2083"
    );
    assert!(!dest.join("C1A6EEFB36E82C960A236C3C9B216F80").exists());
    assert!(!dest.join("extra.db").exists());
    assert_eq!(
        fs::symlink_metadata(&dest).unwrap().file_attributes() & 0x400,
        0
    );

    // 已有文件绝不被后续启动覆盖。
    fs::write(
        dest.join("B71B634E28A0491A0E5F89053E519CDC"),
        b"account-own",
    )
    .unwrap();
    let second = seed_from_dir(&profile, &host).unwrap();
    assert_eq!(second, 0);
    assert_eq!(
        fs::read(dest.join("B71B634E28A0491A0E5F89053E519CDC")).unwrap(),
        b"account-own"
    );
}

#[test]
fn skips_missing_oversized_or_junction_source_and_rejects_junction_destination() {
    let temp = TempDir::new("zaiji-agreement-guard");
    let profile = temp.0.join("profile");
    assert_eq!(seed_from_dir(&profile, &temp.0.join("missing")).unwrap(), 0);

    // 超过 64 KiB 的异常源白名单文件应被忽略。
    let host = temp.0.join("host-oversized");
    fs::create_dir_all(&host).unwrap();
    fs::write(
        host.join("1591DCF8FC361C6C434A3B2652DF08C5"),
        vec![1u8; 70 * 1024],
    )
    .unwrap();
    assert_eq!(seed_from_dir(&profile, &host).unwrap(), 0);
    assert!(
        !profile
            .join("AppData/Local/UniCompactView/1591DCF8FC361C6C434A3B2652DF08C5")
            .exists()
    );

    // 源目录为 NTFS Junction 时跳过复制。
    let real_src = temp.0.join("real-src");
    fs::create_dir_all(&real_src).unwrap();
    fs::write(real_src.join("1591DCF8FC361C6C434A3B2652DF08C5"), b"ok").unwrap();
    let linked_src = temp.0.join("linked-src");
    junction::create(&real_src, &linked_src).unwrap();
    assert_eq!(seed_from_dir(&profile, &linked_src).unwrap(), 0);
    let _ = fs::remove_dir(&linked_src);

    // 目标 UniCompactView 目录若被篡改为 Junction，必须拒绝写入并返回错误。
    let bad_profile = temp.0.join("bad-profile");
    fs::create_dir_all(bad_profile.join("AppData/Local")).unwrap();
    let external = temp.0.join("external");
    fs::create_dir_all(&external).unwrap();
    let linked_dest = bad_profile.join("AppData/Local/UniCompactView");
    junction::create(&external, &linked_dest).unwrap();
    assert!(seed_from_dir(&bad_profile, &real_src).is_err());
    let _ = fs::remove_dir(&linked_dest);
}
