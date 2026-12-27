// 只读取首窗独立的本次启动日志，跳过已存在的内容和历史轮换文件。
use super::multi_update_progress::{PatchProgress, Progress};
use std::{
    collections::HashMap,
    ffi::OsStr,
    fs::{self, File},
    io::{self, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};

// 文件头用于区分旧文件追加和启动时重新创建。读取量有界，轮询不积压长日志。
const HEADER_BYTES: usize = 128;
const READ_BYTES: usize = 64 * 1024;
const MAX_LINE_BYTES: usize = 8192;

struct LogHead {
    // len 取自打开的文件句柄，Windows 下目录列表的长度可能滞后。
    len: u64,
    prefix: Vec<u8>,
}

pub(super) struct UpdateLog {
    // 账号或普通实例的独立日志目录及本次创建之前的文件头。
    directory: PathBuf,
    baseline: HashMap<PathBuf, LogHead>,
    // 锁定唯一的新会话后，沿用文件句柄接收追加内容。
    current: Option<LogStream>,
}

struct LogStream {
    // 当前锁定日志的路径、文件头与已读偏移，用于引擎自重启时排除上一进程日志。
    path: PathBuf,
    prefix: Vec<u8>,
    offset: u64,
    // 已定位到本次会话的文件，poll 只从当前位置继续读取。
    file: File,
    // 跨越两次读取的半行；超长行直接丢弃直到遇到换行。
    partial: Vec<u8>,
    discarded: bool,
    progress: PatchProgress,
}

impl UpdateLog {
    /// instance 为已准备的独立目录。进程创建前保存日志基线，旧完成信号不能影响本轮。
    pub(super) fn capture(instance: &Path) -> Result<Self, String> {
        let directory = instance.join("Documents/log");
        let mut baseline = HashMap::new();
        for path in log_paths(&directory)? {
            if let Some(mut file) = open(&path)? {
                baseline.insert(path, head(&mut file)?);
            }
        }
        Ok(Self {
            directory,
            baseline,
            current: None,
        })
    }

    /// 引擎补丁自重启时调用：把上一进程读过的日志写入基线，仅监听重启后新生成的日志。
    pub(super) fn reset_for_restart(&mut self) -> Result<(), String> {
        if let Some(mut stream) = self.current.take() {
            stream.drain()?;
            self.baseline.insert(
                stream.path,
                LogHead {
                    len: stream.offset,
                    prefix: stream.prefix,
                },
            );
        }
        Ok(())
    }

    /// 等待唯一一份新写入的实时日志，然后增量读取本次补丁检查状态。
    pub(super) fn poll(&mut self) -> Result<Progress, String> {
        if self.current.is_none() {
            self.current = self.new_stream()?;
        }
        self.current
            .as_mut()
            .map_or(Ok(Progress::Checking), LogStream::poll)
    }

    /// 用文件头与长度识别当前实例中新建、截断或追加的活动日志。
    fn new_stream(&self) -> Result<Option<LogStream>, String> {
        let mut current = None;
        for path in log_paths(&self.directory)? {
            let Some(mut file) = open(&path)? else {
                continue;
            };
            let now = head(&mut file)?;
            let position = self
                .baseline
                .get(&path)
                .filter(|old| now.len >= old.len && now.prefix.starts_with(&old.prefix))
                .map_or(0, |old| old.len);
            if now.len <= position {
                continue;
            }
            if current.is_some() {
                return Err("首窗出现多个活动日志，无法核实本次游戏更新。".into());
            }
            file.seek(SeekFrom::Start(position)).map_err(read_error)?;
            current = Some(LogStream {
                path,
                prefix: now.prefix,
                offset: position,
                file,
                partial: Vec::new(),
                discarded: false,
                progress: PatchProgress::default(),
            });
        }
        Ok(current)
    }
}

impl LogStream {
    /// 只处理读到换行的记录。即使读取边界落在版本或错误码中间，也要等待下一次读取。
    fn poll(&mut self) -> Result<Progress, String> {
        // chunk 只在本次轮询保留，partial 至多保存一条有界未完成记录。
        let mut chunk = [0_u8; READ_BYTES];
        let length = self.file.read(&mut chunk).map_err(read_error)?;
        self.offset += length as u64;
        for part in chunk[..length].split_inclusive(|byte| *byte == b'\n') {
            if !self.discarded && self.partial.len() + part.len() <= MAX_LINE_BYTES {
                self.partial.extend_from_slice(part);
            } else {
                self.discarded = true;
            }
            if part.ends_with(b"\n") {
                if !self.discarded {
                    self.progress.observe(&self.partial);
                }
                self.partial.clear();
                self.discarded = false;
            }
        }
        Ok(self.progress.progress())
    }

    /// 上一进程退出后推进偏移至文件末尾，避免重启切换时把旧日志误当成新会话。
    fn drain(&mut self) -> Result<(), String> {
        let end = self.file.seek(SeekFrom::End(0)).map_err(read_error)?;
        if end > self.offset {
            self.offset = end;
        }
        Ok(())
    }
}

/// directory 是当前实例的独立日志目录，缺失表示进程还没建立日志。
fn log_paths(directory: &Path) -> Result<Vec<PathBuf>, String> {
    match fs::symlink_metadata(directory) {
        Ok(metadata)
            if metadata.is_dir()
                && !crate::storage::reparse_guard::is_forbidden_reparse(directory, &metadata) => {}
        Ok(_) => return Err("首窗日志目录不是独立目录。".into()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(read_error(error)),
    }
    let mut paths = Vec::new();
    for entry in fs::read_dir(directory).map_err(read_error)? {
        let entry = entry.map_err(read_error)?;
        if is_live_name(&entry.file_name()) {
            paths.push(entry.path());
        }
    }
    Ok(paths)
}

/// name 为目录项名称。各游戏进程可以得到不同编号，历史 _old 文件始终跳过。
fn is_live_name(name: &OsStr) -> bool {
    let Some(name) = name.to_str() else {
        return false;
    };
    name == "log.txt"
        || name
            .strip_prefix("log_inst")
            .and_then(|tail| tail.strip_suffix(".txt"))
            .is_some_and(|index| {
                !index.is_empty() && index.bytes().all(|byte| byte.is_ascii_digit())
            })
}

/// path 为当前实例的活动日志。轮换中的缺失可以继续等待，其他读取失败明确报告。
fn open(path: &Path) -> Result<Option<File>, String> {
    if !crate::multi_config_files::ordinary(path)? {
        return Ok(None);
    }
    match File::open(path) {
        Ok(file) => Ok(Some(file)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(read_error(error)),
    }
}

/// file 为刚打开的只读日志句柄；返回实际长度与有界文件头。
fn head(file: &mut File) -> Result<LogHead, String> {
    let len = file.metadata().map_err(read_error)?.len();
    let mut prefix = Vec::with_capacity(HEADER_BYTES);
    file.take(HEADER_BYTES as u64)
        .read_to_end(&mut prefix)
        .map_err(read_error)?;
    Ok(LogHead { len, prefix })
}

/// error 为日志读取错误，只呈现系统原因。
fn read_error(error: io::Error) -> String {
    format!("无法读取首窗更新日志：{error}")
}

#[cfg(test)]
#[path = "multi_update_log_tests.rs"]
mod tests;
