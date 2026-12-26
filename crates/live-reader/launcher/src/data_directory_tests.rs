// 验证 `--data-dir` 必选边界、Win32 系统保护目录拦截、目录句柄钉死与原子写入。
use super::{parse, safe_write_in_pinned, validate_and_pin_output_dir};
use std::{env, fs, path::Path};

#[test]
fn requires_explicit_data_dir_and_pins_directory_against_rename_or_delete() {
    let mut missing = vec![
        "zaiji-live-launcher".into(),
        "1234".into(),
        "agent.dll".into(),
    ];
    let missing_err = parse(&mut missing).err().expect("缺少 --data-dir 必须拒绝");
    assert!(missing_err.contains("--data-dir"));

    let dir = env::temp_dir().join(format!("zaiji-datadir-test-{}", std::process::id()));
    let _ = fs::create_dir_all(&dir);
    let extended = format!(r"\\?\{}", dir.display());
    let mut args = vec![
        "zaiji-live-launcher".into(),
        "1234".into(),
        "agent.dll".into(),
        "--data-dir".into(),
        extended,
        "--expected-created".into(),
        "99".into(),
        "--expected-image".into(),
        r"C:\game\bin\onmyoji.exe".into(),
    ];
    let pinned = parse(&mut args).expect("应接受扩展前缀与后续标志共存");
    assert!(pinned.path().is_dir());
    assert_eq!(args.len(), 7);

    // 句柄钉死生效期间（无 FILE_SHARE_DELETE），任何重命名或删除该目录的企图均被内核拒绝。
    let renamed = dir.with_extension("hijack");
    assert!(
        fs::rename(&dir, &renamed).is_err(),
        "钉死句柄存活期间内核必须阻止重命名目录"
    );

    safe_write_in_pinned(&pinned, "probe-test.txt", b"verified-payload").unwrap();
    assert_eq!(
        fs::read(dir.join("probe-test.txt")).unwrap(),
        b"verified-payload"
    );
    assert!(safe_write_in_pinned(&pinned, "../escape.txt", b"x").is_err());

    assert!(validate_and_pin_output_dir(Path::new(r"\\server\share")).is_err());
    assert!(validate_and_pin_output_dir(Path::new(r"\\?\UNC\server\share")).is_err());
    if let Some(win_dir) = env::var_os("SystemRoot") {
        assert!(validate_and_pin_output_dir(Path::new(&win_dir)).is_err());
    }

    drop(pinned);
    let _ = fs::remove_file(dir.join("probe-test.txt"));
    let _ = fs::remove_dir(&dir);
}
