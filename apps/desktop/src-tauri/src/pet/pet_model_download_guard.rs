// 桌崽模型下载并发控制、暂存清理互斥守卫、取消令牌与断点续传元信息读写；URL/SSRF 校验委托给独立模块。
#[path = "pet_model_download_url.rs"]
mod url_guard;

#[rustfmt::skip]
pub(crate) use url_guard::{filter_safe_dns_addrs, precheck_proxied_target_sync, validate_download_url};
#[cfg(test)]
#[rustfmt::skip]
pub(crate) use url_guard::{is_forbidden_dns_ip, is_official_github_download_host};

use serde::{Deserialize, Serialize};
#[rustfmt::skip]
use std::{
    collections::{HashMap, HashSet}, fs, future::{Future, poll_fn}, path::Path, pin::pin,
    sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}}, task::{Poll, Waker},
};

// 单个活跃下载的取消令牌与即时唤醒器（纯 std，无外部运行时依赖）。
#[rustfmt::skip]
struct CancelToken { flag: AtomicBool, committing: AtomicBool, waker: Mutex<Option<Waker>> }

// 内部并发注册表：记录活跃下载令牌、目录迁移/导入互斥态与 `.staging` 清理互斥态。
#[derive(Default)]
#[rustfmt::skip]
struct DownloadRegistry { active: HashMap<String, Arc<CancelToken>>, migrating: bool, cleaning_staging: bool }

/// 跟踪活跃下载、目录迁移/本地导入与 `.staging` 暂存清理的全局互斥状态。
#[derive(Default)]
#[rustfmt::skip]
pub(crate) struct PetDownloadState { registry: Arc<Mutex<DownloadRegistry>> }

/// 下载任务 RAII 守卫：离开作用域时自动清理该模型的活跃下载状态。
#[rustfmt::skip]
pub(crate) struct DownloadGuard { model_id: String, token: Arc<CancelToken>, registry: Arc<Mutex<DownloadRegistry>> }

/// 目录迁移与开发模型导入 RAII 守卫：阻塞新下载与暂存清理，离开作用域后自动释放。
#[rustfmt::skip]
pub(crate) struct MigrationGuard { registry: Arc<Mutex<DownloadRegistry>> }

/// `.staging` 暂存清理 RAII 守卫：清理期间冻结新下载与导入迁移，防止并发误删新创建的暂存或回滚备份。
#[rustfmt::skip]
pub(crate) struct StagingCleanGuard { registry: Arc<Mutex<DownloadRegistry>> }

impl DownloadGuard {
    /// 检查用户是否已请求取消当前模型下载。
    pub(crate) fn is_cancelled(&self) -> bool {
        self.token.flag.load(Ordering::Acquire)
    }

    /// 原子进入最终不可中断的模型切换阶段：若此前已取消则立即返回错误，进入后 `cancel()` 诚实返回 `Ok(false)`。
    pub(crate) fn try_enter_commit(&self) -> Result<(), String> {
        let _reg = self.registry.lock().map_err(|error| error.to_string())?;
        if self.is_cancelled() {
            return Err("已取消下载。".into());
        }
        self.token.committing.store(true, Ordering::Release);
        Ok(())
    }

    /// 竞争执行网络异步操作与取消信号，卡顿时可被 `cancel()` 立即唤醒中断。
    pub(crate) async fn race_cancel<F, T, E>(&self, fut: F, err_prefix: &str) -> Result<T, String>
    where
        F: Future<Output = Result<T, E>>,
        E: std::fmt::Display,
    {
        let mut pinned = pin!(fut);
        poll_fn(|cx| {
            if self.is_cancelled() {
                return Poll::Ready(Err("已取消下载。".into()));
            }
            if let Ok(mut slot) = self.token.waker.lock() {
                *slot = Some(cx.waker().clone());
            }
            if self.is_cancelled() {
                return Poll::Ready(Err("已取消下载。".into()));
            }
            match pinned.as_mut().poll(cx) {
                Poll::Ready(Ok(val)) => Poll::Ready(Ok(val)),
                Poll::Ready(Err(err)) => Poll::Ready(Err(format!("{err_prefix}{err}"))),
                Poll::Pending => Poll::Pending,
            }
        })
        .await
    }
}

impl Drop for DownloadGuard {
    #[rustfmt::skip]
    fn drop(&mut self) { if let Ok(mut reg) = self.registry.lock() { reg.active.remove(&self.model_id); } }
}

impl Drop for MigrationGuard {
    #[rustfmt::skip]
    fn drop(&mut self) { if let Ok(mut reg) = self.registry.lock() { reg.migrating = false; } }
}

impl Drop for StagingCleanGuard {
    #[rustfmt::skip]
    fn drop(&mut self) { if let Ok(mut reg) = self.registry.lock() { reg.cleaning_staging = false; } }
}

impl PetDownloadState {
    /// 登记一个模型下载任务；若正在迁移/导入、正在清理暂存或同一模型正在下载则拒绝启动。
    pub(crate) fn try_begin(&self, model_id: &str) -> Result<DownloadGuard, String> {
        let mut reg = self.registry.lock().map_err(|error| error.to_string())?;
        if reg.migrating {
            return Err("正在迁移或导入模型存储目录，请稍后再下载。".into());
        }
        if reg.cleaning_staging {
            return Err("正在清理模型暂存缓存，请稍后再下载。".into());
        }
        if reg.active.contains_key(model_id) {
            return Err("该式神模型正在下载中，请勿重复启动。".into());
        }
        #[rustfmt::skip]
        let token = Arc::new(CancelToken { flag: AtomicBool::new(false), committing: AtomicBool::new(false), waker: Mutex::new(None) });
        reg.active.insert(model_id.to_owned(), Arc::clone(&token));
        #[rustfmt::skip]
        let guard = DownloadGuard { model_id: model_id.to_owned(), token, registry: Arc::clone(&self.registry) };
        Ok(guard)
    }

    /// 申请目录迁移/本地导入独占守卫；若存在活跃下载、暂存清理或其他迁移任务则直接拒绝。
    pub(crate) fn try_begin_migration(&self) -> Result<MigrationGuard, String> {
        let mut reg = self.registry.lock().map_err(|error| error.to_string())?;
        if !reg.active.is_empty() {
            return Err("请先等待或取消正在进行的下载后再操作。".into());
        }
        if reg.migrating {
            return Err("正在迁移或导入模型存储目录，请稍候。".into());
        }
        if reg.cleaning_staging {
            return Err("正在清理模型暂存缓存，请稍后再操作。".into());
        }
        reg.migrating = true;
        let guard = MigrationGuard {
            registry: Arc::clone(&self.registry),
        };
        Ok(guard)
    }

    /// 原子申请 `.staging` 暂存清理守卫并快照当前存量活跃下载 ID（阻断迁移期清理及清理期并发新任务）。
    #[rustfmt::skip]
    pub(crate) fn try_begin_staging_clean(&self) -> Result<(StagingCleanGuard, HashSet<String>), String> {
        let mut reg = self.registry.lock().map_err(|error| error.to_string())?;
        if reg.migrating { return Err("正在导入或迁移桌崽模型，请稍后再清理缓存。".into()); }
        if reg.cleaning_staging { return Err("正在清理模型暂存缓存，请勿重复操作。".into()); }
        reg.cleaning_staging = true;
        Ok((StagingCleanGuard { registry: Arc::clone(&self.registry) }, reg.active.keys().cloned().collect()))
    }

    /// 触发指定模型的取消标记并唤醒挂起中的网络流；若未在下载或已进入原子提交阶段则诚实返回 `Ok(false)`。
    pub(crate) fn cancel(&self, model_id: &str) -> Result<bool, String> {
        let reg = self.registry.lock().map_err(|error| error.to_string())?;
        if let Some(token) = reg.active.get(model_id) {
            if token.committing.load(Ordering::Acquire) {
                return Ok(false);
            }
            token.flag.store(true, Ordering::Release);
            if let Ok(mut slot) = token.waker.lock()
                && let Some(waker) = slot.take()
            {
                waker.wake();
            }
            return Ok(true);
        }
        Ok(false)
    }

    /// 查询指定模型是否正在下载。
    pub(crate) fn is_active(&self, model_id: &str) -> Result<bool, String> {
        let reg = self.registry.lock().map_err(|error| error.to_string())?;
        Ok(reg.active.contains_key(model_id))
    }
}

/// 断点续传 `.part.meta` 记录，用于核对 `.part` 是否与当前下载源和目标哈希一致。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[rustfmt::skip]
pub(crate) struct PartMeta { pub url: String, pub sha256: String }

/// 读取 `.part.meta`；不存在或损坏时返回 None，由调用方安全重下。
pub(crate) fn read_part_meta(path: &Path) -> Option<PartMeta> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

/// 写入 `.part.meta`，标记当前 `.part` 归属的 URL 与 SHA-256。
pub(crate) fn write_part_meta(path: &Path, meta: &PartMeta) -> Result<(), String> {
    let bytes = serde_json::to_vec(meta).map_err(|error| error.to_string())?;
    fs::write(path, bytes).map_err(|error| format!("无法保存断点续传记录：{error}"))
}

#[cfg(test)]
#[path = "pet_model_download_tests.rs"]
mod tests;
