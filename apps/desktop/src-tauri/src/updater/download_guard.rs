//! 应用更新并发独占守卫、即时取消令牌与前端进度推送数据结构。

use serde::Serialize;
use std::{
    future::{Future, poll_fn},
    pin::pin,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    task::{Poll, Waker},
};
use tauri::ipc::Channel;

/// 推送至前端的实时更新阶段与字节进度载荷。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct UpdateProgress {
    pub stage: &'static str,
    pub mode: &'static str,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub message: String,
}

struct CancelToken {
    flag: AtomicBool,
    committing: AtomicBool,
    waker: Mutex<Option<Waker>>,
}

/// 应用更新全局并发、取消与增量落盘待重启状态，确保同一时刻仅允许一个更新任务执行。
#[derive(Default)]
pub(crate) struct UpdaterState {
    active: Arc<Mutex<Option<Arc<CancelToken>>>>,
    applied_pending_version: Mutex<Option<String>>,
}

/// 更新任务 RAII 守卫，离开作用域自动释放独占锁。
pub(crate) struct UpdateGuard {
    token: Arc<CancelToken>,
    active: Arc<Mutex<Option<Arc<CancelToken>>>>,
}

impl UpdateGuard {
    pub(crate) fn is_cancelled(&self) -> bool {
        self.token.flag.load(Ordering::Acquire)
    }

    /// 检查用户是否已请求取消；若已取消则立即返回统一错误消息。
    pub(crate) fn ensure_not_cancelled(&self) -> Result<(), String> {
        if self.is_cancelled() {
            return Err("已取消更新下载。".into());
        }
        Ok(())
    }

    /// 原子进入最终不可中断的落盘/拉起阶段：若此前已取消则中止，进入后 `cancel()` 将诚实返回 `Ok(false)`。
    pub(crate) fn try_enter_commit(&self) -> Result<(), String> {
        let _guard = self.active.lock().map_err(|e| e.to_string())?;
        if self.is_cancelled() {
            return Err("已取消更新下载。".into());
        }
        self.token.committing.store(true, Ordering::Release);
        Ok(())
    }

    /// 在增量回退整包下载前重置不可中断标记，恢复整包下载阶段的取消能力。
    pub(crate) fn reset_commit_phase(&self) {
        self.token.committing.store(false, Ordering::Release);
    }

    pub(crate) async fn race_cancel<F, T, E>(&self, fut: F, err_prefix: &str) -> Result<T, String>
    where
        F: Future<Output = Result<T, E>>,
        E: std::fmt::Display,
    {
        let mut pinned = pin!(fut);
        poll_fn(|cx| {
            if self.is_cancelled() {
                return Poll::Ready(Err("已取消更新下载。".into()));
            }
            if let Ok(mut slot) = self.token.waker.lock() {
                *slot = Some(cx.waker().clone());
            }
            if self.is_cancelled() {
                return Poll::Ready(Err("已取消更新下载。".into()));
            }
            match pinned.as_mut().poll(cx) {
                Poll::Ready(Ok(v)) => Poll::Ready(Ok(v)),
                Poll::Ready(Err(e)) => Poll::Ready(Err(format!("{err_prefix}{e}"))),
                Poll::Pending => Poll::Pending,
            }
        })
        .await
    }
}

impl Drop for UpdateGuard {
    fn drop(&mut self) {
        if let Ok(mut slot) = self.active.lock() {
            *slot = None;
        }
    }
}

impl UpdaterState {
    /// 登记独占更新任务；若已有活跃任务则拒绝重复启动。
    pub(crate) fn try_begin(&self) -> Result<UpdateGuard, String> {
        let mut slot = self.active.lock().map_err(|e| e.to_string())?;
        if slot.is_some() {
            return Err("已有更新任务正在进行，请勿重复启动。".into());
        }
        let token = Arc::new(CancelToken {
            flag: AtomicBool::new(false),
            committing: AtomicBool::new(false),
            waker: Mutex::new(None),
        });
        *slot = Some(Arc::clone(&token));
        Ok(UpdateGuard {
            token,
            active: Arc::clone(&self.active),
        })
    }

    /// 记录已完成增量原子替换、仅待重启进程生效的目标版本号。
    pub(crate) fn record_pending_restart(&self, version: &str) {
        if let Ok(mut slot) = self.applied_pending_version.lock() {
            *slot = Some(version.trim().to_owned());
        }
    }

    /// 判断指定目标版本是否已在本进程生命周期内完成增量落盘并处于待重启态。
    pub(crate) fn is_pending_restart_for(&self, version: &str) -> bool {
        self.applied_pending_version
            .lock()
            .ok()
            .and_then(|slot| slot.clone())
            .is_some_and(|saved| saved == version.trim())
    }

    /// 触发活跃更新任务取消并立即唤醒挂起中的下载流；若已进入最终原子提交阶段则诚实返回 `Ok(false)`。
    pub(crate) fn cancel(&self) -> Result<bool, String> {
        let slot = self.active.lock().map_err(|e| e.to_string())?;
        if let Some(token) = slot.as_ref() {
            if token.committing.load(Ordering::Acquire) {
                return Ok(false);
            }
            token.flag.store(true, Ordering::Release);
            if let Ok(mut waker_slot) = token.waker.lock()
                && let Some(waker) = waker_slot.take()
            {
                waker.wake();
            }
            return Ok(true);
        }
        Ok(false)
    }
}

/// 向前端通道发送一次更新进度事件。
pub(crate) fn emit_update_progress(
    on_event: &Channel<UpdateProgress>,
    stage: &'static str,
    mode: &'static str,
    downloaded_bytes: u64,
    total_bytes: Option<u64>,
    message: impl Into<String>,
) {
    let _ = on_event.send(UpdateProgress {
        stage,
        mode,
        downloaded_bytes,
        total_bytes,
        message: message.into(),
    });
}
