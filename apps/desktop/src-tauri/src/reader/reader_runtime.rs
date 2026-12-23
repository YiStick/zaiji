// 以 DLL 内容为标识准备独立运行副本，使安装目录中的源文件可以正常更新。
use sha2::{Digest, Sha256};
use std::{
    fs::{self, OpenOptions},
    io::{self, ErrorKind, Write},
    os::windows::{ffi::OsStrExt, fs::MetadataExt},
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};
use windows_sys::Win32::Storage::FileSystem::{FILE_ATTRIBUTE_REPARSE_POINT, MoveFileExW};

// 同一进程内的并行任务共享序列，各自独占临时文件。
static TEMPORARY_SEQUENCE: AtomicU64 = AtomicU64::new(0);

// directory 为客户端专用运行目录，source 是当前安装包或开发配置中的 DLL。
// 返回与来源内容一致的完整路径，已有副本通过校验后直接复用。
pub(super) fn stage(directory: &Path, source: &Path) -> io::Result<PathBuf> {
    fs::create_dir_all(directory)?;
    // metadata 用于拒绝目录联接及其他重解析点，副本只能发布到应用运行目录。
    let metadata = fs::symlink_metadata(directory)?;
    if !metadata.is_dir() || metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
        return Err(io::Error::new(ErrorKind::InvalidData, "读取运行目录无效"));
    }
    // directory 转为 Windows 可传给 MoveFileExW 的绝对扩展路径，哈希文件名支持长用户目录。
    let directory = directory.canonicalize()?;

    // stem 保留组件种类和版本。digest 也进入文件名，确保不同内容拥有不同的模块名。
    let stem = source
        .file_stem()
        .and_then(|name| name.to_str())
        .ok_or_else(|| io::Error::new(ErrorKind::InvalidInput, "读取组件文件名无效"))?;
    let bytes = fs::read(source)?;
    let digest = Sha256::digest(&bytes);
    let target = directory.join(format!("{stem}-{digest:x}.dll"));
    if matches_source(&target, &bytes)? {
        return Ok(target);
    }

    // timestamp 和 sequence 保证进程重启及并发时也各用一个临时文件，发布前先写入完整内容。
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(io::Error::other)?
        .as_nanos();
    let sequence = TEMPORARY_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let temporary = directory.join(format!(
        ".reader-{}-{timestamp}-{sequence}.tmp",
        std::process::id()
    ));
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temporary)?;
    // result 确保先关闭写入句柄再发布。失败时只清理本任务创建的临时文件。
    let result = (|| {
        file.write_all(&bytes)?;
        file.sync_all()?;
        drop(file);
        publish(&temporary, &target)
    })();
    if let Err(error) = result {
        let _ = fs::remove_file(&temporary);
        // 另一任务可能已发布完整相同文件，核实后复用。
        if !matches_source(&target, &bytes)? {
            return Err(error);
        }
    }
    Ok(target)
}

// target 为运行副本，bytes 为当前包内组件。不存在时返回 false，损坏或重定向时拒绝加载。
fn matches_source(target: &Path, bytes: &[u8]) -> io::Result<bool> {
    // metadata 校验副本确为普通文件，内容校验在返回路径前完成。
    let metadata = match fs::symlink_metadata(target) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(error),
    };
    if !metadata.is_file()
        || metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
        || fs::read(target)? != bytes
    {
        return Err(io::Error::new(
            ErrorKind::InvalidData,
            format!("读取组件运行副本与安装内容不一致：{}", target.display()),
        ));
    }
    Ok(true)
}

// temporary 与 target 位于同一目录。只发布到尚不存在的文件名，保留任何已经发布的副本。
fn publish(temporary: &Path, target: &Path) -> io::Result<()> {
    // existing、new_name 为发布调用期间存活的零结尾 Windows 路径。
    let [existing, new_name] = [temporary, target].map(|path| {
        path.as_os_str()
            .encode_wide()
            .chain([0])
            .collect::<Vec<_>>()
    });
    // SAFETY: 两个缓冲区都已终止且在调用期间存活。标志 0 允许同目录重命名，不覆盖目标。
    if unsafe { MoveFileExW(existing.as_ptr(), new_name.as_ptr(), 0) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

#[cfg(test)]
#[path = "reader_runtime_tests.rs"]
mod tests;
