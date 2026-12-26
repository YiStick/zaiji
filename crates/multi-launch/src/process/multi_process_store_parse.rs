//! 托管进程记录的严格写前校验、读盘容错自愈与实时存活归属核验。

use super::ProcessFile;
use crate::{
    multi_account_process::{self, AccountProcess},
    multi_launch::normalize_id,
};
use std::{collections::HashMap, path::Path};

fn is_valid_game_image(image: &str) -> bool {
    Path::new(image).file_name().is_some_and(|name| {
        let name = name.to_string_lossy();
        name.eq_ignore_ascii_case("onmyoji.exe") || name.eq_ignore_ascii_case("onmyoji_future.exe")
    })
}

/// 写前严格全量校验：归一化 UUID、拦截非法程序名、拦截重复 PID 或同窗冲突及超量记录。
pub(super) fn normalize_and_validate_strict(file: &mut ProcessFile) -> Result<(), String> {
    if file.version != 1 || file.processes.len() > 100 {
        return Err("窗口进程记录版本或数量无效。".into());
    }
    if let Some(wid) = &mut file.update_window {
        *wid = normalize_id(wid)?;
    }
    let mut by_wid: HashMap<String, &AccountProcess> = HashMap::with_capacity(file.processes.len());
    let mut by_pid: HashMap<u32, String> = HashMap::with_capacity(file.processes.len());
    for proc_info in &mut file.processes {
        proc_info.window_id = normalize_id(&proc_info.window_id)?;
        if !is_valid_game_image(&proc_info.image) {
            return Err("窗口进程记录中的程序路径无效。".into());
        }
        if let Some(prev) = by_wid.get(&proc_info.window_id)
            && (prev.pid != proc_info.pid
                || prev.created != proc_info.created
                || !prev.image.eq_ignore_ascii_case(&proc_info.image))
        {
            return Err("同一窗口存在冲突的游戏进程记录，已拒绝落盘。".into());
        }
        if let Some(owner_wid) = by_pid.get(&proc_info.pid)
            && owner_wid != &proc_info.window_id
        {
            return Err("同一游戏进程被多个窗口记录占用，已拒绝落盘。".into());
        }
        by_wid.insert(proc_info.window_id.clone(), proc_info);
        by_pid.insert(proc_info.pid, proc_info.window_id.clone());
    }
    if let Some(id) = &file.update_window
        && !by_wid.contains_key(id)
    {
        return Err("首窗更新记录缺少关联进程。".into());
    }
    Ok(())
}

/// 读盘解析：归一化 UUID，若存量历史记录出现重复 PID/同窗冲突则保留最新项并告警自愈，防止永久卡死。
pub(crate) fn parse_bytes(bytes: &[u8]) -> Result<ProcessFile, String> {
    let mut file: ProcessFile = serde_json::from_slice(bytes)
        .map_err(|error| format!("窗口进程记录损坏，已保留原文件：{error}"))?;
    if file.version != 1 || file.processes.len() > 100 {
        return Err("窗口进程记录版本或数量无效。".into());
    }
    if let Some(wid) = &mut file.update_window {
        *wid = normalize_id(wid)?;
    }
    let mut deduped: Vec<AccountProcess> = Vec::with_capacity(file.processes.len());
    let mut healed = false;
    for mut rec in file.processes {
        rec.window_id = normalize_id(&rec.window_id)?;
        if !is_valid_game_image(&rec.image) {
            return Err("窗口进程记录中的程序路径无效。".into());
        }
        let before = deduped.len();
        deduped.retain(|old| old.pid != rec.pid && old.window_id != rec.window_id);
        if deduped.len() != before {
            healed = true;
        }
        deduped.push(rec);
    }
    if healed {
        crate::logging::warn(
            "multi",
            "检测到存量窗口进程记录存在重复 PID 或窗口标识，已保留最新记录自愈。",
        );
    }
    file.processes = deduped;
    if let Some(id) = &file.update_window
        && !file
            .processes
            .iter()
            .any(|process| &process.window_id == id)
    {
        if healed {
            file.update_window = None;
        } else {
            return Err("首窗更新记录缺少关联进程。".into());
        }
    }
    Ok(file)
}

/// 过滤已退出及 PID 被复用的记录；冲突存活身份返回明确错误，绝不擅自盲选其一。
pub(crate) fn live(
    records: Vec<AccountProcess>,
) -> Result<HashMap<String, AccountProcess>, String> {
    let mut result: HashMap<String, AccountProcess> = HashMap::new();
    for mut record in records {
        record.window_id = normalize_id(&record.window_id)?;
        if !is_valid_game_image(&record.image) {
            return Err("窗口进程记录中的程序路径无效。".into());
        }
        if !multi_account_process::is_running(&record)? {
            continue;
        }
        if let Some(previous) = result.get(&record.window_id)
            && (previous.pid != record.pid
                || previous.created != record.created
                || !previous.image.eq_ignore_ascii_case(&record.image))
        {
            return Err("同一窗口存在冲突的游戏进程记录，请检查仍在运行的游戏。".into());
        }
        if result
            .values()
            .any(|other| other.pid == record.pid && other.window_id != record.window_id)
        {
            return Err("同一游戏进程被多个窗口记录占用，请检查窗口配置。".into());
        }
        result.insert(record.window_id.clone(), record);
    }
    Ok(result)
}
