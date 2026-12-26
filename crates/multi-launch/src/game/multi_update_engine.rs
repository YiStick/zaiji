// 监测 Windows 引擎补丁目录（bin_patch）与 bin 版本文件变化，不直接枚举进程。
use super::multi_update_process::{find_restarted_game, is_launcher_running};
use crate::multi_account_process::AccountProcess;
use std::{
    collections::HashSet,
    ffi::OsString,
    fs, io,
    path::{Path, PathBuf},
    time::SystemTime,
};

// 单个可执行文件的体积与修改时间，用于判断 bin 目录是否已替换。
type BinaryStamp = Option<(u64, SystemTime)>;
// bin_patch 目录内单条文件快照，用于识别下载期间的新增或改写活动。
type PatchEntryStamp = (OsString, u64, Option<SystemTime>);

/// 首窗启动前记录的引擎基线，用于识别补丁下载、替换和启动器自重启。
pub(super) struct EngineBaseline {
    // 规范化后的官方安装目录和当前实例目录。
    game_root: PathBuf,
    instance: PathBuf,
    // 引擎版本号与构建哈希文本，更新完成后会随 bin 目录同步变化。
    bin_version: Option<Vec<u8>>,
    hash_version: Option<Vec<u8>>,
    // 主程序与灰度程序的元数据，覆盖未改版本号时的二进制替换。
    onmyoji_exe: BinaryStamp,
    future_exe: BinaryStamp,
    // 启动前 bin_patch 的内容快照，区分历史残余与本次新写入的补丁。
    patch_snapshot: Vec<PatchEntryStamp>,
}

impl EngineBaseline {
    /// game_root 为官方安装目录，instance 为首窗独立目录；启动首窗前采集基线。
    pub(super) fn capture(game_root: &Path, instance: &Path) -> Result<Self, String> {
        Ok(Self {
            game_root: game_root.to_path_buf(),
            instance: instance.to_path_buf(),
            bin_version: read_optional(&game_root.join("bin/bin_version"))?,
            hash_version: read_optional(&game_root.join("bin/hash_version"))?,
            onmyoji_exe: binary_stamp(&game_root.join("bin/onmyoji.exe"))?,
            future_exe: binary_stamp(&game_root.join("bin/onmyoji_future.exe"))?,
            patch_snapshot: patch_fingerprint(&game_root.join("bin_patch"))?,
        })
    }

    /// 检查 bin 目录下的版本文件或主程序是否已发生更新。
    pub(super) fn has_changed(&self) -> Result<bool, String> {
        Ok(
            read_optional(&self.game_root.join("bin/bin_version"))? != self.bin_version
                || read_optional(&self.game_root.join("bin/hash_version"))? != self.hash_version
                || binary_stamp(&self.game_root.join("bin/onmyoji.exe"))? != self.onmyoji_exe
                || binary_stamp(&self.game_root.join("bin/onmyoji_future.exe"))? != self.future_exe,
        )
    }

    /// 检查 bin_patch 是否存在待应用补丁或本次新写入的下载文件。
    pub(super) fn has_patch_activity(&self) -> Result<bool, String> {
        Ok(has_pending_bin_patch(&self.game_root)?
            || patch_fingerprint(&self.game_root.join("bin_patch"))? != self.patch_snapshot)
    }

    /// 检查 bin_patch 目录当前是否仍有未应用的引擎补丁。
    pub(super) fn has_pending_patch(&self) -> Result<bool, String> {
        has_pending_bin_patch(&self.game_root)
    }

    /// 检查当前安装目录或实例对应的 Launch.exe 是否正在运行。
    pub(super) fn launcher_running(&self) -> Result<bool, String> {
        is_launcher_running(&self.game_root, Some(&self.instance))
    }

    /// original 为本次启动的原首窗进程；按 PEB 核实同实例重启的新游戏进程并排除其他受管 PID。
    pub(super) fn find_restarted(
        &self,
        original: &AccountProcess,
        excluded_pids: &HashSet<u32>,
    ) -> Result<Option<AccountProcess>, String> {
        find_restarted_game(&self.game_root, &self.instance, original, excluded_pids)
    }
}

/// game_root 为官方安装目录；判断 bin_patch 是否存在尚未应用到 bin 的引擎补丁。
pub(crate) fn has_pending_bin_patch(game_root: &Path) -> Result<bool, String> {
    let patch_dir = game_root.join("bin_patch");
    let mut entries = match fs::read_dir(&patch_dir) {
        Ok(entries) => entries,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(format!("无法检查 bin_patch 目录：{error}")),
    };
    let Some(first) = entries.next() else {
        return Ok(false);
    };
    first.map_err(|error| format!("无法读取 bin_patch 目录项：{error}"))?;
    // yys 是 Launch.exe 的强制拷贝触发文件，存在即表示引擎补丁尚未应用。
    if patch_dir.join("yys").exists() {
        return Ok(true);
    }
    let Some(patch_bytes) = read_optional(&patch_dir.join("bin_version"))? else {
        // 目录非空但尚未写入 bin_version，说明引擎补丁正在下载或上次下载中断。
        return Ok(true);
    };
    let Some(local_bytes) = read_optional(&game_root.join("bin/bin_version"))? else {
        return Ok(true);
    };
    match (parse_version(&patch_bytes), parse_version(&local_bytes)) {
        (Some(patch), Some(local)) => Ok(patch > local),
        _ => Ok(true),
    }
}

/// path 为版本文件路径；文件缺失返回 None，其他系统错误如实上抛。
fn read_optional(path: &Path) -> Result<Option<Vec<u8>>, String> {
    match fs::read(path) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(format!("无法读取引擎版本文件：{error}")),
    }
}

/// bytes 为 bin_version 原始字节；按 Launch.exe 规则解析十进制版本号。
fn parse_version(bytes: &[u8]) -> Option<u64> {
    std::str::from_utf8(bytes).ok()?.trim().parse().ok()
}

/// path 为主程序路径；返回长度和修改时间，缺失返回 None。
fn binary_stamp(path: &Path) -> Result<BinaryStamp, String> {
    match fs::metadata(path) {
        Ok(metadata) => Ok(Some((
            metadata.len(),
            metadata
                .modified()
                .map_err(|error| format!("无法读取引擎程序时间：{error}"))?,
        ))),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(format!("无法读取引擎程序状态：{error}")),
    }
}

/// patch_dir 为 bin_patch 路径；采集目录项的名称、大小和修改时间用于检测新下载。
fn patch_fingerprint(patch_dir: &Path) -> Result<Vec<PatchEntryStamp>, String> {
    let entries = match fs::read_dir(patch_dir) {
        Ok(entries) => entries,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(format!("无法读取 bin_patch 状态：{error}")),
    };
    let mut items = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|error| format!("无法读取 bin_patch 项：{error}"))?;
        let metadata = match entry.metadata() {
            Ok(metadata) => metadata,
            Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
            Err(error) => return Err(format!("无法读取 bin_patch 文件状态：{error}")),
        };
        items.push((entry.file_name(), metadata.len(), metadata.modified().ok()));
    }
    items.sort_by(|left, right| left.0.cmp(&right.0));
    Ok(items)
}

#[cfg(test)]
#[path = "multi_update_engine_tests.rs"]
mod tests;
