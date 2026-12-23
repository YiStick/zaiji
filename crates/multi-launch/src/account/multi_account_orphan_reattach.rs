//! 孤儿账号目录确定性重挂实现：登记回档案、按需修复壳层并同步接管运行中进程。

use super::ReattachResult;
use crate::{
    launch::multi_instance_repair::repair_instance_shell,
    multi_account_process::AccountProcess,
    multi_account_store::{self as accounts, AccountRecord},
    multi_launch::validate_id,
    multi_managed_process::ManagedProcess,
    multi_process_claim::scan_claimable,
    multi_process_store as processes,
    runtime::MultiServices,
    storage::config_snapshot,
};
use std::{fs, io::ErrorKind, os::windows::fs::MetadataExt, path::Path};

/// 校验待重挂路径为已存在的独立实体目录，绝不凭空创建空目录或接受重解析点。
fn verify_existing_plain_dir(path: &Path) -> Result<(), String> {
    let meta = match fs::symlink_metadata(path) {
        Ok(meta) => meta,
        Err(error) if error.kind() == ErrorKind::NotFound => {
            return Err("待重挂的孤儿账号目录不存在。".into());
        }
        Err(error) => return Err(format!("无法检查孤儿账号目录：{error}")),
    };
    if !meta.is_dir() || (meta.file_attributes() & 0x400) != 0 {
        return Err("目标路径不是独立实体账号目录，已拒绝重挂。".into());
    }
    Ok(())
}

/// 将指定孤儿目录确定性重挂回 `accounts.json`；若正被游戏占用且提供 `window_id` 则同步接管进程。
pub fn reattach_orphan_account(
    account_id: &str,
    label: Option<String>,
    game_root: Option<&Path>,
    window_id: Option<String>,
    services: &MultiServices,
) -> Result<ReattachResult, String> {
    validate_id(account_id)?;
    if let Some(wid) = window_id.as_deref() {
        validate_id(wid)?;
    }
    let accounts_root = accounts::root(&services.paths);
    let target_dir = accounts_root.join(account_id);
    verify_existing_plain_dir(&target_dir)?;

    let claimed = scan_claimable(&services.paths, &[])?
        .claimed
        .into_iter()
        .find(|item| {
            item.account_id
                .as_deref()
                .is_some_and(|id| id.eq_ignore_ascii_case(account_id))
        });
    let running_pid = claimed.as_ref().map(|item| item.process.pid);
    let resolved_window_id = window_id.or_else(|| {
        claimed
            .as_ref()
            .filter(|item| !item.process.window_id.is_empty())
            .map(|item| item.process.window_id.clone())
    });
    let shell_repaired = match game_root {
        Some(root) if target_dir.join("profile/game").is_dir() => Some(repair_instance_shell(
            root,
            &target_dir.join("profile/game"),
            running_pid.is_some(),
        )?),
        _ => None,
    };
    let active_process = match (claimed, resolved_window_id.clone()) {
        (Some(item), Some(wid)) => Some(AccountProcess {
            window_id: wid,
            ..item.process
        }),
        _ => None,
    };
    let final_label = label
        .map(|text| text.trim().to_owned())
        .filter(|text| !text.is_empty())
        .unwrap_or_else(|| format!("已恢复账号 ({})", &account_id[..8]));
    accounts::validate_label(&final_label)?;

    {
        let _guard = services
            .account
            .0
            .lock()
            .map_err(|_| "账号档案暂不可用。")?;
        let _lock = accounts::lock(&accounts_root)?;
        let mut file = accounts::load(&accounts_root)?;
        if file
            .accounts
            .iter()
            .any(|record| record.id.eq_ignore_ascii_case(account_id))
        {
            return Err("该账号档案已在列表中，无需重复重挂。".into());
        }
        if file.accounts.len() >= 50 {
            return Err("最多保存 50 个账号档案。".into());
        }
        file.accounts.push(AccountRecord {
            id: account_id.to_owned(),
            label: final_label,
            role: None,
            active: active_process.clone(),
            expected_role: None,
            binding_window_id: None,
            binding_verified: false,
            auto_label: true,
            binding_logged_in: false,
            binding_closed: false,
            binding_reminded: false,
            binding_error: None,
        });
        accounts::save(&accounts_root, &file)?;
    }

    if let Some(identity) = active_process {
        let proc_root = processes::root(&services.paths);
        let _proc_lock = processes::lock(&proc_root)?;
        let mut proc_file = processes::load(&proc_root)?;
        let mut live_map = processes::live(std::mem::take(&mut proc_file.processes))?;
        live_map.insert(identity.window_id.clone(), identity.clone());
        proc_file.processes = live_map.into_values().collect();
        processes::save(&proc_root, &proc_file)?;
        let mut guard = services.launch.0.lock().map_err(|_| "启动状态不可用。")?;
        guard.insert(
            identity.window_id.clone(),
            ManagedProcess {
                child: None,
                identity,
                recovered: true,
            },
        );
    }
    let _ = config_snapshot::capture_from_storage(&services.paths);
    Ok(ReattachResult {
        account_id: account_id.to_owned(),
        window_id: resolved_window_id,
        running_pid,
        shell_repaired,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::safe_remove::safe_remove_tree;
    use std::time::{SystemTime, UNIX_EPOCH};

    /// 验证重挂拒绝不存在的目录（且不凭空建空目录），并拒绝目录联接重解析点。
    #[test]
    fn rejects_missing_directory_and_junction_without_creating_fake_profile() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root =
            std::env::temp_dir().join(format!("zaiji-reattach-{}-{stamp}", std::process::id()));
        let app_data = root.join("app-data");
        let external = root.join("external");
        fs::create_dir_all(app_data.join("multi-accounts")).unwrap();
        fs::create_dir_all(&external).unwrap();
        let services = MultiServices::headless(app_data.clone());

        let missing_id = "88888888-8888-4888-8888-888888888888";
        assert!(reattach_orphan_account(missing_id, None, None, None, &services).is_err());
        assert!(!app_data.join("multi-accounts").join(missing_id).exists());

        let link_id = "99999999-9999-4999-8999-999999999999";
        let link_path = app_data.join("multi-accounts").join(link_id);
        junction::create(&external, &link_path).unwrap();
        assert!(reattach_orphan_account(link_id, None, None, None, &services).is_err());
        assert!(
            accounts::load(&accounts::root(&services.paths))
                .unwrap()
                .accounts
                .is_empty()
        );

        let _ = safe_remove_tree(&root, &std::env::temp_dir());
    }
}
