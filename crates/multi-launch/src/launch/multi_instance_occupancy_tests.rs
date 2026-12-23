//! 实例目录占用只读判定纯单元测试：覆盖同目录、跨目录、官方父目录、退出与保守拦截边界。

use super::*;
use crate::multi_process_peb::ProcessPebInfo;
use std::collections::BTreeMap;

/// 构造仅携带工作目录的最小 PEB 替身，不访问真实进程。
fn peb_with_dir(dir: Option<&str>) -> PebReadOutcome {
    PebReadOutcome::Ok(ProcessPebInfo {
        current_dir: dir.map(ToOwned::to_owned),
        env: BTreeMap::new(),
    })
}

#[test]
fn allows_migration_when_only_other_instances_are_running() {
    let target = normalize_windows_path(r"C:\AppData\multi-accounts\acc-2\profile\game");
    let in_use = check_processes_with(
        &target,
        &[101, 102],
        |pid| Ok(Some((pid as u64, r"E:\yys\bin\onmyoji.exe".into()))),
        |pid, _, _| {
            if pid == 101 {
                peb_with_dir(Some(r"C:\AppData\multi-accounts\acc-1\profile\game\"))
            } else {
                peb_with_dir(Some(r"E:\yys"))
            }
        },
    );
    assert!(!in_use);
}

#[test]
fn blocks_when_game_process_uses_same_instance_or_subdir() {
    let target = normalize_windows_path(r"C:\AppData\multi-accounts\acc-2\profile\game");
    let same = check_processes_with(
        &target,
        &[201],
        |_| Ok(Some((1, r"E:\yys\bin\onmyoji.exe".into()))),
        |_, _, _| peb_with_dir(Some(r"c:\appdata\multi-accounts\acc-2\profile\game\")),
    );
    assert!(same);

    let child = check_processes_with(
        &target,
        &[202],
        |_| Ok(Some((2, r"E:\yys\bin\onmyoji.exe".into()))),
        |_, _, _| peb_with_dir(Some(r"C:\AppData\multi-accounts\acc-2\profile\game\bin")),
    );
    assert!(child);
}

#[test]
fn does_not_false_positive_on_sibling_prefix_or_parent_game_root() {
    let target = normalize_windows_path(r"E:\yys\.pinganchong-instances\win-1");
    assert!(!path_uses_instance(
        &target,
        &normalize_windows_path(r"E:\yys")
    ));
    assert!(!path_uses_instance(
        &target,
        &normalize_windows_path(r"E:\yys\.pinganchong-instances\win-10")
    ));
}

#[test]
fn fails_closed_on_unverifiable_or_missing_cwd_and_ignores_exited() {
    let target = normalize_windows_path(r"C:\AppData\multi-accounts\acc-2\profile\game");
    assert!(check_processes_with(
        &target,
        &[301],
        |_| Ok(Some((1, r"E:\yys\bin\onmyoji.exe".into()))),
        |_, _, _| PebReadOutcome::AccessDenied,
    ));
    assert!(check_processes_with(
        &target,
        &[302],
        |_| Ok(Some((1, r"E:\yys\bin\onmyoji.exe".into()))),
        |_, _, _| PebReadOutcome::Failed("read failed".into()),
    ));
    assert!(check_processes_with(
        &target,
        &[303],
        |_| Ok(Some((1, r"E:\yys\bin\onmyoji.exe".into()))),
        |_, _, _| peb_with_dir(None),
    ));
    assert!(check_processes_with(
        &target,
        &[304],
        |_| Err("inspect failed".into()),
        |_, _, _| peb_with_dir(Some(r"E:\yys")),
    ));
    assert!(!check_processes_with(
        &target,
        &[305, 306],
        |pid| Ok((pid == 306).then(|| (1, r"E:\yys\bin\onmyoji.exe".into()))),
        |_, _, _| PebReadOutcome::Exited,
    ));
}
