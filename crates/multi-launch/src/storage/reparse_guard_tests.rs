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
