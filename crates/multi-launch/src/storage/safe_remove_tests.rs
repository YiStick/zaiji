//! 真实 NTFS Junction 金丝雀零穿透清理与路径边界安全测试。

use super::{DirFileId, resolve_non_sentinel_dir_id, safe_remove_tree};
use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

/// 隔离临时沙盒目录，仅在系统 temp 下创建并安全清理自身。
struct Sandbox(PathBuf);

impl Sandbox {
    fn new(tag: &str) -> Self {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root =
            std::env::temp_dir().join(format!("zaiji-saferm-{tag}-{}-{stamp}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        Self(root)
    }

    fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for Sandbox {
    fn drop(&mut self) {
        let _ = safe_remove_tree(&self.0, &std::env::temp_dir());
    }
}

/// 真实 NTFS Junction（含带尾斜杠、桌面与多级游戏资源联接）清理后外部金丝雀文件 100% 完好。
#[test]
fn real_ntfs_junctions_are_unlinked_without_touching_external_canary_files() {
    let sandbox = Sandbox::new("junction");
    let canary_game = sandbox.path().join("external-game");
    let canary_desktop = sandbox.path().join("external-desktop");
    fs::create_dir_all(canary_game.join("bin")).unwrap();
    fs::create_dir_all(canary_game.join("Documents/res")).unwrap();
    fs::create_dir_all(&canary_desktop).unwrap();
    let game_payload = b"CANARY-GAME-BINARY-BYTES-0123456789";
    let res_payload = b"CANARY-GAME-RES-BYTES-ABCDEF";
    let desktop_payload = b"CANARY-USER-DESKTOP-DOCUMENT";
    fs::write(canary_game.join("bin/onmyoji.exe"), game_payload).unwrap();
    fs::write(canary_game.join("Documents/res/pack.npk"), res_payload).unwrap();
    fs::write(canary_desktop.join("important.txt"), desktop_payload).unwrap();

    let accounts_root = sandbox.path().join("multi-accounts");
    let orphan = accounts_root.join("11111111-1111-4111-8111-111111111111");
    let profile = orphan.join("profile");
    let game_dir = profile.join("game");
    fs::create_dir_all(game_dir.join("Documents")).unwrap();
    fs::write(game_dir.join("Documents/clientconfig"), b"local-cfg").unwrap();

    // 真实创建模拟账号隔离目录中的 3 处 NTFS Junction。
    junction::create(&canary_desktop, profile.join("Desktop")).unwrap();
    junction::create(canary_game.join("bin"), game_dir.join("bin")).unwrap();
    junction::create(
        canary_game.join("Documents/res"),
        game_dir.join("Documents/res"),
    )
    .unwrap();

    // 模拟带尾部反斜杠的孤儿目录路径，验证去尾斜杠与零穿透。
    let trailing = PathBuf::from(format!("{}\\", orphan.display()));
    safe_remove_tree(&trailing, &accounts_root).unwrap();

    assert!(!orphan.exists());
    assert_eq!(
        fs::read(canary_game.join("bin/onmyoji.exe")).unwrap(),
        game_payload
    );
    assert_eq!(
        fs::read(canary_game.join("Documents/res/pack.npk")).unwrap(),
        res_payload
    );
    assert_eq!(
        fs::read(canary_desktop.join("important.txt")).unwrap(),
        desktop_payload
    );
}

/// 验证只读普通文件可正常清理，且越出允许父目录或盘符根路径一律硬拒绝。
#[test]
fn rejects_boundary_escape_and_clears_readonly_files() {
    let sandbox = Sandbox::new("boundary");
    let allowed = sandbox.path().join("allowed");
    let target = allowed.join("child");
    let outside = sandbox.path().join("outside");
    fs::create_dir_all(&target).unwrap();
    fs::create_dir_all(&outside).unwrap();

    let ro_file = target.join("readonly.txt");
    fs::write(&ro_file, b"ro").unwrap();
    let mut perms = fs::metadata(&ro_file).unwrap().permissions();
    perms.set_readonly(true);
    fs::set_permissions(&ro_file, perms).unwrap();

    assert!(safe_remove_tree(&outside, &allowed).is_err());
    assert!(outside.exists());
    assert!(safe_remove_tree(&target.join(".."), &allowed).is_err());
    assert!(allowed.exists());
    assert!(safe_remove_tree(Path::new(r"C:\"), &allowed).is_err());
    assert!(safe_remove_tree(Path::new("relative/path"), &allowed).is_err());

    safe_remove_tree(&target, &allowed).unwrap();
    assert!(!target.exists());
    // 中间多级父目录已缺失时应幂等返回 Ok(())，但越界缺失路径与内部联接中间段仍必须拦截。
    safe_remove_tree(&allowed.join("gone_a/gone_b/leaf"), &allowed).unwrap();
    assert!(safe_remove_tree(&outside.join("gone_a/leaf"), &allowed).is_err());

    let real_sub = allowed.join("real_sub");
    fs::create_dir_all(real_sub.join("keep")).unwrap();
    let internal_junc = allowed.join("junc_mid");
    junction::create(&real_sub, &internal_junc).unwrap();
    assert!(safe_remove_tree(&internal_junc.join("keep"), &allowed).is_err());
    assert!(real_sub.join("keep").is_dir());
}

/// 验证含孤立 UTF-16 代理项（非 UTF-8 文件名）的带尾斜杠路径在宽字符层零损剥离并安全删除。
#[test]
fn preserves_unpaired_utf16_surrogate_names_with_trailing_separator() {
    use std::ffi::OsString;
    use std::os::windows::ffi::{OsStrExt, OsStringExt};

    let sandbox = Sandbox::new("utf16");
    let allowed = sandbox.path().join("allowed");
    fs::create_dir_all(&allowed).unwrap();
    let surrogate_name = OsString::from_wide(&[u16::from(b'd'), 0xD800, u16::from(b'z')]);
    let target = allowed.join(&surrogate_name);
    fs::create_dir(&target).unwrap();
    fs::write(target.join("note.bin"), b"utf16-ok").unwrap();

    let mut with_slash: Vec<u16> = target.as_os_str().encode_wide().collect();
    with_slash.push(u16::from(b'\\'));
    let trailing_path = PathBuf::from(OsString::from_wide(&with_slash));

    safe_remove_tree(&trailing_path, &allowed).unwrap();
    assert!(!target.exists());
}

/// 验证 128 位 ReFS FileId 优先采纳，且全零 / 全 `0xFF`（`FILE_INVALID_FILE_ID`）退化哨兵一律硬拒绝。
#[test]
fn accepts_valid_128bit_refs_file_id_and_rejects_zero_or_max_sentinels() {
    let mut refs_a = [0u8; 16];
    refs_a[12] = 0x42;
    let mut refs_b = [0u8; 16];
    refs_b[12] = 0x99;
    let invalid_64 = (0x1234_5678, u32::MAX, u32::MAX);
    assert_eq!(
        resolve_non_sentinel_dir_id(Some((9, refs_a)), invalid_64),
        Some(DirFileId::V128(9, refs_a))
    );
    assert_ne!(
        resolve_non_sentinel_dir_id(Some((9, refs_a)), invalid_64),
        resolve_non_sentinel_dir_id(Some((9, refs_b)), invalid_64)
    );
    assert_eq!(resolve_non_sentinel_dir_id(None, invalid_64), None);
    assert_eq!(resolve_non_sentinel_dir_id(None, (9, 0, 0)), None);
    assert_eq!(
        resolve_non_sentinel_dir_id(Some((9, [0u8; 16])), (9, 0, 0)),
        None
    );
    assert_eq!(
        resolve_non_sentinel_dir_id(Some((9, [0xFFu8; 16])), invalid_64),
        None
    );
    assert_eq!(
        resolve_non_sentinel_dir_id(None, (9, 0, 7)),
        Some(DirFileId::V64(9, 0, 7))
    );
}
