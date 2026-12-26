//! 实例壳层非破坏性修复单测：验证顶层文件槽位被置入重解析点时仅摘除外壳并补拷普通文件，零穿透外部目录。

use super::*;
use crate::storage::safe_remove::safe_remove_tree;
use std::time::{SystemTime, UNIX_EPOCH};

#[test]
fn unlinks_reparse_point_at_top_level_file_slot_without_modifying_external_target() {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root =
        std::env::temp_dir().join(format!("zaiji-repair-test-{}-{stamp}", std::process::id()));
    let game_root = root.join("game");
    let instance = root.join("instance");
    let external = root.join("external");
    fs::create_dir_all(game_root.join("bin")).unwrap();
    fs::create_dir_all(game_root.join("Documents")).unwrap();
    fs::create_dir_all(&instance).unwrap();
    fs::create_dir_all(&external).unwrap();
    fs::write(game_root.join("Launch.exe"), b"launcher").unwrap();
    fs::write(game_root.join("bin/onmyoji.exe"), b"engine").unwrap();
    fs::write(game_root.join("neox.xml"), b"<neox/>").unwrap();
    fs::write(external.join("keep.txt"), b"untouched").unwrap();

    // 在顶层配置文件槽位构造指向外部目录的 NTFS 联接，修复时应摘除联接外壳再写入普通文件。
    junction::create(&external, instance.join("neox.xml")).unwrap();
    let report = repair_instance_shell(&game_root, &instance, false).unwrap();
    assert!(report.copied_files >= 2);
    let meta = fs::symlink_metadata(instance.join("neox.xml")).unwrap();
    assert!(meta.is_file() && (meta.file_attributes() & 0x400) == 0);
    assert_eq!(fs::read(instance.join("neox.xml")).unwrap(), b"<neox/>");
    assert_eq!(fs::read(external.join("keep.txt")).unwrap(), b"untouched");

    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}
