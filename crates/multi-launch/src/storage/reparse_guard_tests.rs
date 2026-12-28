//! `reparse_guard` 单元测试：覆盖云同步标签放行、中间联接阻断、祖先分区挂载锚点与真实 I/O 错误保留。

use super::*;
use crate::storage::safe_remove::safe_remove_tree;
use std::time::{SystemTime, UNIX_EPOCH};

#[test]
fn recognizes_cloud_reparse_tags_and_blocks_intermediate_junction_traversal() {
    assert!(is_cloud_reparse_tag(0x8000_001A));
    assert!(is_cloud_reparse_tag(0x8000_0021));
    assert!(is_cloud_reparse_tag(0x9000_001A));
    assert!(is_cloud_reparse_tag(0x9000_301A));
    assert!(!is_cloud_reparse_tag(0xA000_0003));
    assert!(!is_cloud_reparse_tag(0xA000_000C));
    assert!(!is_cloud_reparse_tag(0));

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root = std::env::temp_dir().join(format!("zaiji-repguard-{}-{stamp}", std::process::id()));
    let base = root.join("base");
    let outside = root.join("outside");
    fs::create_dir_all(&base).unwrap();
    fs::create_dir_all(&outside).unwrap();
    junction::create(&outside, base.join("mid")).unwrap();

    assert!(ensure_plain_subdir_chain(&base, &["mid", "leaf"]).is_err());
    assert!(!outside.join("leaf").exists());
    assert!(ensure_plain_subdir_chain(&base, &[".."]).is_err());

    let ok_path = ensure_plain_subdir_chain(&base, &["plain", "leaf"]).unwrap();
    assert!(ok_path.is_dir());
    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}

#[test]
fn allows_system_partition_junction_above_app_data_while_blocking_inner_junctions() {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root = std::env::temp_dir().join(format!("zaiji-repanchor-{}-{stamp}", std::process::id()));
    let mounted_disk = root.join("d-drive-users-stick");
    let outside = root.join("outside-canary");
    fs::create_dir_all(mounted_disk.join("AppData/Local")).unwrap();
    fs::create_dir_all(&outside).unwrap();
    let user_junction = root.join("c-users-stick");
    junction::create(&mounted_disk, &user_junction).unwrap();

    // 位于 com.zaiji.desktop 之上的用户目录分区挂载联接应正常放行。
    let app_audio = user_junction.join("AppData/Local/com.zaiji.desktop/audio");
    ensure_plain_dir_all(&app_audio).unwrap();
    assert!(app_audio.is_dir());

    // 位于 com.zaiji.desktop 自身或内部子树的任何 NTFS 联接仍必须 100% 拒绝穿透。
    let evil_sub = user_junction.join("AppData/Local/com.zaiji.desktop/evil-link");
    junction::create(&outside, &evil_sub).unwrap();
    let err = ensure_plain_dir_all_detailed(&evil_sub.join("sub")).unwrap_err();
    assert!(matches!(err, PlainDirError::ForbiddenReparse));
    assert!(
        err.format_labeled("音频配置目录")
            .contains("音频配置目录不是独立目录")
    );
    assert!(!outside.join("sub").exists());

    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}

#[test]
fn distinguishes_volume_mount_targets_from_junctions_and_protects_marker_files() {
    assert!(is_volume_mount_substitute_name(
        r"\??\Volume{01234567-89ab-cdef-0123-456789abcdef}\"
    ));
    assert!(is_volume_mount_substitute_name(
        r"\\?\volume{01234567-89AB-CDEF-0123-456789ABCDEF}"
    ));
    assert!(!is_volume_mount_substitute_name(
        r"\??\Volume{01234567-89ab-cdef-0123-456789abcdef}\Games"
    ));
    assert!(!is_volume_mount_substitute_name(r"\??\C:\Games\Onmyoji"));
    assert!(!is_volume_mount_substitute_name(r"\??\D:\阴阳师"));
    assert!(!is_volume_mount_substitute_name(r"\??\E:\游戏目录\阴阳师"));
    assert!(!is_volume_mount_substitute_name(r"\??\Volume{not-a-guid}\"));

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root = std::env::temp_dir().join(format!("zaiji-repmount-{}-{stamp}", std::process::id()));
    let real_target = root.join("real-target");
    let junc_base = root.join("junc-game-root");
    let inst = root.join("plain-inst");
    fs::create_dir_all(&real_target).unwrap();
    fs::create_dir_all(&inst).unwrap();
    junction::create(&real_target, &junc_base).unwrap();

    let sub_name = read_mount_point_substitute_name(&junc_base).expect("应读出联接重解析目标");
    assert!(!is_volume_mount_substitute_name(&sub_name));
    let junc_meta = fs::symlink_metadata(&junc_base).unwrap();
    assert!(!is_volume_mount_point(&junc_base, &junc_meta));
    assert!(
        ensure_plain_subdir_chain(&junc_base, &[".pinganchong-instances"]).is_err(),
        "普通目录联接伪装的游戏根目录必须被阻断，不得误认作系统卷挂载点"
    );

    // 实例标记被重解析点占据时：has_plain_file 返回 false，ensure_plain_marker_file 仅摘外壳再独占新建。
    let marker = inst.join(".pinganchong-ready");
    junction::create(&real_target, &marker).unwrap();
    assert!(!has_plain_file(&marker));
    assert!(ensure_plain_marker_file(&marker, ".pinganchong-ready").unwrap());
    assert!(has_plain_file(&marker));
    assert!(!ensure_plain_marker_file(&marker, ".pinganchong-ready").unwrap());
    assert!(real_target.is_dir());

    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}
