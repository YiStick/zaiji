//! 账号档案集合的 UUID 小写归一化、备注校验与存量控制字符容错自愈。

use super::AccountFile;
use crate::multi_launch::normalize_id;
use std::collections::HashSet;

/// 备注只用于区分账号，限制 1~40 个非空白且不含控制字符的有效字符。
pub fn validate_label(label: &str) -> Result<(), String> {
    if label.trim().is_empty() || label.chars().count() > 40 || label.chars().any(char::is_control)
    {
        return Err("账号备注请输入 1 到 40 个有效字符。".into());
    }
    Ok(())
}

/// 统一校验并小写归一化档案集合；`heal_legacy_label` 仅在读盘时净化历史控制字符。
pub(super) fn normalize_and_validate(
    file: &mut AccountFile,
    heal_legacy_label: bool,
) -> Result<(), String> {
    if file.version != 1 || file.accounts.len() > 50 {
        return Err("账号档案版本或数量无效。".into());
    }
    let mut ids = HashSet::with_capacity(file.accounts.len());
    for account in &mut file.accounts {
        account.id = normalize_id(&account.id)?;
        if let Some(wid) = &mut account.binding_window_id {
            *wid = normalize_id(wid)?;
        }
        if let Some(active) = &mut account.active {
            active.window_id = normalize_id(&active.window_id)?;
        }
        if heal_legacy_label && account.label.chars().any(char::is_control) {
            let cleaned: String = account
                .label
                .chars()
                .filter(|ch| !ch.is_control())
                .collect();
            let trimmed = cleaned.trim();
            account.label = if trimmed.is_empty() {
                account
                    .role
                    .as_ref()
                    .map(|r| {
                        crate::multi_account_names::label(&r.name, r.server_id, r.old_server_id)
                    })
                    .unwrap_or_else(|| format!("账号 ({})", &account.id[..8]))
            } else {
                trimmed.chars().take(40).collect()
            };
            crate::logging::warn("multi", "已净化存量账号档案备注中的控制字符。");
        }
        validate_label(&account.label)?;
        if !ids.insert(account.id.clone()) {
            return Err("账号档案存在重复标识。".into());
        }
    }
    Ok(())
}
