// 扫描系统进程快照，识别官方 Launch.exe 应用更新以及引擎自重启后的新游戏进程。
use crate::{
    multi_account_process::{self, AccountProcess},
    multi_process_snapshot::process_snapshot,
};
use std::{fs, path::Path};

/// game_root 为官方安装目录，instance 为可选实例目录；检查对应的 Launch.exe 是否运行中。
pub(crate) fn is_launcher_running(
    game_root: &Path,
    instance: Option<&Path>,
) -> Result<bool, String> {
    let root_launcher = game_root.join("Launch.exe");
    let instance_launcher = instance.map(|dir| dir.join("Launch.exe"));
    let entries = process_snapshot().map_err(|error| format!("无法枚举进程：{error}"))?;
    for entry in entries {
        if !entry
            .image_name
            .as_deref()
            .is_some_and(|name| name.eq_ignore_ascii_case("Launch.exe"))
        {
            continue;
        }
        // 其他无关软件的高权限 Launch.exe 无权查询时跳过，不阻塞阴阳师启动。
        let Ok(Some(process)) = multi_account_process::inspect(entry.pid, String::new()) else {
            continue;
        };
        if same_path(&process.image, &root_launcher)
            || instance_launcher
                .as_ref()
                .is_some_and(|path| same_path(&process.image, path))
        {
            return Ok(true);
        }
    }
    Ok(false)
}

/// game_root 为官方安装目录，original 为原首窗进程；查找同目录中晚于原首窗创建的游戏进程。
pub(crate) fn find_restarted_game(
    game_root: &Path,
    original: &AccountProcess,
) -> Result<Option<AccountProcess>, String> {
    let main_exe = game_root.join("bin/onmyoji.exe");
    let future_exe = game_root.join("bin/onmyoji_future.exe");
    let entries = process_snapshot().map_err(|error| format!("无法枚举进程：{error}"))?;
    let mut latest: Option<AccountProcess> = None;
    for entry in entries {
        if entry.pid == original.pid
            || !entry.image_name.as_deref().is_some_and(|name| {
                name.eq_ignore_ascii_case("onmyoji.exe")
                    || name.eq_ignore_ascii_case("onmyoji_future.exe")
            })
        {
            continue;
        }
        let Ok(Some(candidate)) =
            multi_account_process::inspect(entry.pid, original.window_id.clone())
        else {
            continue;
        };
        if candidate.created < original.created {
            continue;
        }
        if !same_path(&candidate.image, &main_exe) && !same_path(&candidate.image, &future_exe) {
            continue;
        }
        if latest
            .as_ref()
            .is_none_or(|current| candidate.created >= current.created)
        {
            latest = Some(candidate);
        }
    }
    Ok(latest)
}

/// value 为 Windows 路径文本；去掉扩展路径前缀后用于回退比较。
fn strip_verbatim(value: &str) -> &str {
    value.strip_prefix(r"\\?\").unwrap_or(value)
}

/// left 为系统返回的进程路径，right 为预期文件路径；优先比较规范化路径，替换瞬间回退字面比较。
fn same_path(left: &str, right: &Path) -> bool {
    if let (Ok(a), Ok(b)) = (fs::canonicalize(Path::new(left)), fs::canonicalize(right)) {
        return a == b;
    }
    right
        .to_str()
        .is_some_and(|expected| strip_verbatim(left).eq_ignore_ascii_case(strip_verbatim(expected)))
}
