// 验证 `--data-dir` 必选边界、OneDrive 云盘祖先放行与目录联接正反双极拦截、目录句柄钉死与原子写入。
use super::{
    is_cloud_reparse_tag, parse, safe_write_in_pinned, validate_and_pin_output_dir,
    validate_and_pin_output_dir_with, DirNodeAttrs,
};
use std::{env, fs, os::windows::fs::MetadataExt, path::Path, process::Command};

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

#[test]
fn blocks_ntfs_junction_on_leaf_and_ancestor_while_allowing_onedrive_cloud_ancestors() {
    // 1. OneDrive / Cloud Files 标签白名单正反双极校验。
    for allowed in [
        0x8000_001A,
        0x8000_0021,
        0x9000_001A,
        0x9000_301A,
        0x9000_F01A,
    ] {
        assert!(
            is_cloud_reparse_tag(allowed),
            "应放行云同步重解析标签 {allowed:#x}"
        );
    }
    for blocked in [0, 0xA000_0003, 0xA000_000C, 0x8000_0000, 0x9000_001B] {
        assert!(
            !is_cloud_reparse_tag(blocked),
            "应拒绝非云同步标签 {blocked:#x}"
        );
    }

    // 2. 真实 NTFS 目录联接（0xA000_0003）作为叶目录或祖先目录均必须被正极阻断。
    let root = env::temp_dir().join(format!("zaiji-reparse-dual-{}", std::process::id()));
    let real_base = root.join("real-target");
    let real_child = real_base.join("reader-results");
    let junction_dir = root.join("junction-link");
    let _ = fs::remove_dir(&junction_dir);
    let _ = fs::remove_dir_all(&root);
    fs::create_dir_all(&real_child).unwrap();

    let status = Command::new("cmd")
        .args(["/C", "mklink", "/J"])
        .arg(&junction_dir)
        .arg(&real_base)
        .output()
        .expect("应可调用 cmd mklink /J")
        .status;
    assert!(status.success(), "测试环境创建 NTFS 目录联接失败");

    // 叶目录或祖先目录为真实 NTFS 联接（0xA000_0003）：生产入口直接拒绝。
    assert!(validate_and_pin_output_dir(&junction_dir).is_err());
    let child_via_junction = junction_dir.join("reader-results");
    assert!(
        validate_and_pin_output_dir(&child_via_junction).is_err(),
        "祖先目录为 NTFS 联接时必须拦截"
    );

    // 3. 模拟真实 Windows OneDrive / Cloud Files 非名代理重解析目录（is_dir=true, is_symlink=false, REPARSE=0x400）。
    let read_cloud_ancestor = |p: &Path| -> Result<DirNodeAttrs, String> {
        let m = fs::symlink_metadata(p).map_err(|e| e.to_string())?;
        let attrs = m.file_attributes() | if p == real_base { 0x400 } else { 0 };
        Ok((m.is_dir(), m.file_type().is_symlink(), attrs))
    };
    let pinned_cloud = validate_and_pin_output_dir_with(&real_child, read_cloud_ancestor, |p| {
        (p == real_base).then_some(0x9000_001A)
    })
    .expect("OneDrive 云盘祖先下的纯实体结果子目录应被放行并成功钉死句柄");
    assert!(pinned_cloud.path().is_dir());
    drop(pinned_cloud);

    // 正极阻断 A：祖先携带非云同步重解析标签（如 0x8000_0025）必须拒绝。
    assert!(
        validate_and_pin_output_dir_with(&real_child, read_cloud_ancestor, |p| {
            (p == real_base).then_some(0x8000_0025)
        })
        .is_err()
    );
    // 正极阻断 B：即使携带云标签（0x9000_001A），只要出现在叶目录本身也必须严格拒绝。
    let read_cloud_leaf = |p: &Path| -> Result<DirNodeAttrs, String> {
        let m = fs::symlink_metadata(p).map_err(|e| e.to_string())?;
        let attrs = m.file_attributes() | if p == real_child { 0x400 } else { 0 };
        Ok((m.is_dir(), m.file_type().is_symlink(), attrs))
    };
    assert!(
        validate_and_pin_output_dir_with(&real_child, read_cloud_leaf, |_| Some(0x9000_001A))
            .is_err()
    );

    // 清理：先用 remove_dir 安全摘除联接本身（严禁递归跟随），再删真实目录。
    fs::remove_dir(&junction_dir).unwrap();
    assert!(real_child.is_dir(), "摘除联接不得触碰真实目标目录");
    let _ = fs::remove_dir_all(&root);
}
