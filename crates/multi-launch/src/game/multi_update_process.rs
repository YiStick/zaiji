// 扫描系统进程快照，识别官方 Launch.exe 应用更新以及经 PEB 实例归属核验的引擎自重启新进程。
use crate::{
    multi_account_process::{self, AccountProcess},
    multi_process_marker::{ENV_WINDOW_ID, canonical_windows_key},
    multi_process_peb::{PebReadOutcome, ProcessPebInfo, inspect_peb},
    multi_process_snapshot::process_snapshot,
};
use std::{collections::HashSet, fs, path::Path};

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

/// 核实候选进程 PEB 中的受管窗口标识或当前工作目录确属本首窗实例，排除独立官方客户端与其他多开窗。
pub(crate) fn peb_matches_restarted_instance(
    peb: &ProcessPebInfo,
    instance: &Path,
    expected_window_id: &str,
) -> bool {
    if let Some(env_wid) = peb.env.get(ENV_WINDOW_ID).map(|s| s.trim())
        && !env_wid.is_empty()
    {
        return env_wid.eq_ignore_ascii_case(expected_window_id);
    }
    peb.current_dir.as_deref().is_some_and(|cwd| {
        let trimmed = cwd.trim();
        !trimmed.is_empty()
            && canonical_windows_key(Path::new(trimmed)) == canonical_windows_key(instance)
    })
}

/// 查找同安装目录中晚于原首窗创建且经 PEB 证实属于同一实例的新游戏进程；多候选歧义时拒绝盲选。
pub(crate) fn find_restarted_game(
    game_root: &Path,
    instance: &Path,
    original: &AccountProcess,
    excluded_pids: &HashSet<u32>,
) -> Result<Option<AccountProcess>, String> {
    let main_exe = game_root.join("bin/onmyoji.exe");
    let future_exe = game_root.join("bin/onmyoji_future.exe");
    let entries = process_snapshot().map_err(|error| format!("无法枚举进程：{error}"))?;
    let mut matches = Vec::new();
    for entry in entries {
        if entry.pid == original.pid
            || excluded_pids.contains(&entry.pid)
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
        let PebReadOutcome::Ok(peb) =
            inspect_peb(candidate.pid, candidate.created, &candidate.image)
        else {
            continue;
        };
        if peb_matches_restarted_instance(&peb, instance, &original.window_id) {
            matches.push(candidate);
        }
    }
    match matches.len() {
        0 => Ok(None),
        1 => Ok(matches.into_iter().next()),
        _ => Err(
            "检测到多个疑似重启的游戏进程，为避免误操作其他窗口已停止自动接管，请关闭更新窗口后重新启动多开。"
                .into(),
        ),
    }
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    #[test]
    fn peb_matching_requires_same_window_id_or_same_instance_cwd() {
        let win_a = "11111111-1111-4111-8111-111111111111";
        let win_b = "22222222-2222-4222-8222-222222222222";
        let instance = Path::new(
            r"C:\Games\Onmyoji\.pinganchong-instances\11111111-1111-4111-8111-111111111111",
        );
        let official_root = Path::new(r"C:\Games\Onmyoji");

        let mut env_match = BTreeMap::new();
        env_match.insert(ENV_WINDOW_ID.to_owned(), win_a.to_ascii_uppercase());
        let peb_same_env = ProcessPebInfo {
            current_dir: Some(official_root.to_string_lossy().into_owned()),
            env: env_match,
        };
        assert!(peb_matches_restarted_instance(
            &peb_same_env,
            instance,
            win_a
        ));
        assert!(!peb_matches_restarted_instance(
            &peb_same_env,
            instance,
            win_b
        ));

        let peb_same_cwd = ProcessPebInfo {
            current_dir: Some(format!(r"{}\", instance.display())),
            env: BTreeMap::new(),
        };
        assert!(peb_matches_restarted_instance(
            &peb_same_cwd,
            instance,
            win_a
        ));

        let peb_standalone = ProcessPebInfo {
            current_dir: Some(official_root.to_string_lossy().into_owned()),
            env: BTreeMap::new(),
        };
        assert!(!peb_matches_restarted_instance(
            &peb_standalone,
            instance,
            win_a
        ));
    }
}
