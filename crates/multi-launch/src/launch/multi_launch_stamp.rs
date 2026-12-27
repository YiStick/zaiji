// 为批次准备记录本机安装标记，文件改变时拒绝继续使用旧的快照。
use std::{fs, path::Path, time::SystemTime};

// 长度与修改时间足以使批次准备失效；文件缺失用 None 表示。
pub(super) type VersionStamp = Vec<Option<(u64, SystemTime)>>;
const VERSION_MARKERS: &[&str] = &[
    "Launch.exe",
    "bin/onmyoji.exe",
    "bin/onmyoji_future.exe",
    "bin/bin_version",
    "bin/hash_version",
    "win_version",
    "update.ini",
    "pkginfo.json",
    "neox.xml",
    "Documents/cloudconfig",
];

/// root 为官方安装目录；返回有序版本标记，访问失败时返回错误。
pub(super) fn stamp(root: &Path) -> Result<VersionStamp, String> {
    VERSION_MARKERS
        .iter()
        .map(|name| match fs::metadata(root.join(name)) {
            Ok(metadata) => Ok(Some((
                metadata.len(),
                metadata
                    .modified()
                    .map_err(|error| format!("无法读取游戏版本时间：{error}"))?,
            ))),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(format!("无法核实游戏版本标记：{error}")),
        })
        .collect()
}
