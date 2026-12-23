// 只缓存已校验的档案静态内容，运行状态仍实时核实；同客户端写入和外部原子替换都会失效。
use crate::multi_account_store::{self, AccountFile};
use std::{
    collections::HashMap,
    fs,
    os::windows::fs::MetadataExt,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::SystemTime,
};

// signature 包含长度、修改时间与创建时间，识别跨客户端同路径原子替换。
type Signature = (u64, SystemTime, u64);
type Entry = (Signature, AccountFile);
static FILES: OnceLock<Mutex<HashMap<PathBuf, Entry>>> = OnceLock::new();
const MAX_FILES: usize = 8;

/// root 是已经取得账号文件锁的独立目录；只返回内容快照，不缓存实时进程状态。
pub(crate) fn load(root: &Path) -> Result<AccountFile, String> {
    let path = root.join("accounts.json");
    let signature = match fs::metadata(&path) {
        Ok(metadata) => (
            metadata.len(),
            metadata.modified().map_err(|error| error.to_string())?,
            metadata.creation_time(),
        ),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            invalidate(root);
            return multi_account_store::load(root);
        }
        Err(error) => return Err(format!("无法核实账号档案版本：{error}")),
    };
    let cache = FILES.get_or_init(Mutex::default);
    if let Some((version, file)) = cache.lock().map_err(|_| "档案缓存不可用。")?.get(&path)
        && *version == signature
    {
        return Ok(file.clone());
    }
    let file = multi_account_store::load(root)?;
    let mut entries = cache.lock().map_err(|_| "档案缓存不可用。")?;
    if entries.len() >= MAX_FILES {
        entries.clear();
    }
    entries.insert(path, (signature, file.clone()));
    Ok(file)
}

/// root 为本次完成原子写入的目录，成功写入后使旧解析结果失效。
pub(crate) fn invalidate(root: &Path) {
    if let Some(cache) = FILES.get()
        && let Ok(mut entries) = cache.lock()
    {
        entries.remove(&root.join("accounts.json"));
    }
}

#[cfg(test)]
#[path = "multi_account_cache_tests.rs"]
mod tests;
