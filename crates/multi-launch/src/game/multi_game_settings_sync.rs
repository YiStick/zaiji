// 扫描普通多开与绑定账号目录并按显式变更同步未运行实例的 clientconfig。
use crate::{
    multi_config_files,
    multi_game_defaults::{self, ChangedGameSettings},
    multi_game_settings::{self, GameSettings},
    multi_launch::validate_id,
    storage::reparse_guard::is_forbidden_reparse,
};
use serde::Serialize;
use std::{collections::HashSet, fs, io::ErrorKind, path::Path};

/// 核验已存在目录为非受禁重解析点实体目录；缺失时返回 `Ok(false)`，命中联接/符号链接时报错阻断。
fn ensure_existing_plain_dir(path: &Path) -> Result<bool, String> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.is_dir() && !is_forbidden_reparse(path, &meta) => Ok(true),
        Ok(_) => Err("检测到异常联接或非目录节点，已停止同步公共游戏设置。".into()),
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(false),
        Err(err) => Err(format!("无法检查实例目录（{}）：{err}", path.display())),
    }
}

// 保存公共游戏设置后的同步反馈，供前端展示已同步数量与需重启提示。
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameSettingsSyncResult {
    // 持久化完成后的最新公共游戏默认设置。
    pub settings: GameSettings,
    // 本次实际同步写入 clientconfig 的未运行实例数量。
    pub updated_instances: usize,
    // 因实例正在运行而跳过同步的窗口数量。
    pub skipped_running_count: usize,
}

/// 先比对变更并同步全部未运行实例，全部成功后再提交公共设置，避免失败时磁盘与界面状态失步。
pub(super) fn configure_with(
    app_data: &Path,
    ordinary_root: Option<&Path>,
    settings: GameSettings,
    collect_running: impl FnOnce() -> Result<(HashSet<String>, HashSet<String>), String>,
    persist: impl FnOnce(&GameSettings) -> Result<(), String>,
) -> Result<GameSettingsSyncResult, String> {
    let previous = multi_game_settings::load_at(app_data)?;
    let changed = ChangedGameSettings::diff(&previous, &settings);
    if !changed.any() {
        return Ok(GameSettingsSyncResult {
            settings,
            updated_instances: 0,
            skipped_running_count: 0,
        });
    }
    let (running_ordinary, running_accounts) = collect_running()?;
    let result = sync_instances_at(
        app_data,
        ordinary_root,
        &settings,
        changed,
        &running_ordinary,
        &running_accounts,
    )?;
    persist(&settings)?;
    Ok(result)
}

/// 遍历普通实例与绑定账号游戏目录，对已存在 clientconfig 的未运行目录应用显式变更。
pub(super) fn sync_instances_at(
    app_data: &Path,
    ordinary_root: Option<&Path>,
    settings: &GameSettings,
    changed: ChangedGameSettings,
    running_ordinary: &HashSet<String>,
    running_accounts: &HashSet<String>,
) -> Result<GameSettingsSyncResult, String> {
    // updated_instances 与 skipped_running_count 分别统计本轮已更新和因运行跳过的目录数。
    let mut updated_instances = 0_usize;
    let mut skipped_running_count = 0_usize;
    if let Some(root) = ordinary_root {
        sync_directory_group(
            &root.join(".pinganchong-instances"),
            None,
            settings,
            changed,
            running_ordinary,
            &mut updated_instances,
            &mut skipped_running_count,
        )?;
    }
    sync_directory_group(
        &app_data.join("multi-accounts"),
        Some("profile/game"),
        settings,
        changed,
        running_accounts,
        &mut updated_instances,
        &mut skipped_running_count,
    )?;
    Ok(GameSettingsSyncResult {
        settings: settings.clone(),
        updated_instances,
        skipped_running_count,
    })
}

/// 扫描 base_dir 下符合 UUID 命名的实例目录，可选拼接 suffix 后按运行集合执行跳过或同步。
fn sync_directory_group(
    base_dir: &Path,
    suffix: Option<&str>,
    settings: &GameSettings,
    changed: ChangedGameSettings,
    running_ids: &HashSet<String>,
    updated_instances: &mut usize,
    skipped_running_count: &mut usize,
) -> Result<(), String> {
    if !ensure_existing_plain_dir(base_dir)? {
        return Ok(());
    }
    let entries = fs::read_dir(base_dir).map_err(|error| format!("无法扫描实例目录：{error}"))?;
    for entry in entries {
        let entry = entry.map_err(|error| error.to_string())?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let Ok(norm_name) = crate::multi_launch::normalize_id(&name) else {
            continue;
        };
        if validate_id(&norm_name).is_err() {
            continue;
        }
        let entry_path = entry.path();
        if !ensure_existing_plain_dir(&entry_path)? {
            continue;
        }
        let game_dir = match suffix {
            Some(sub) => {
                let mut cur = entry_path;
                let mut all_exist = true;
                for seg in sub.split('/') {
                    cur.push(seg);
                    if !ensure_existing_plain_dir(&cur)? {
                        all_exist = false;
                        break;
                    }
                }
                if !all_exist {
                    continue;
                }
                cur
            }
            None => entry_path,
        };
        let docs_dir = game_dir.join("Documents");
        if !ensure_existing_plain_dir(&docs_dir)?
            || !multi_config_files::ordinary(&docs_dir.join("clientconfig"))?
        {
            continue;
        }
        if running_ids.contains(&norm_name) || running_ids.contains(&name) {
            *skipped_running_count += 1;
            continue;
        }
        if multi_game_defaults::apply_changed(&game_dir, settings, changed)? {
            *updated_instances += 1;
        }
    }
    Ok(())
}
