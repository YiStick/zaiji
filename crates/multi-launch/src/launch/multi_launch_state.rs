// 保存新启动及恢复的游戏进程身份，供多开窗口和声音管理共享。
use crate::multi_managed_process::ManagedProcess;
use std::{collections::HashMap, sync::Mutex};

#[derive(Default)]
pub struct LaunchState(
    // 进程表只在查询、登记或关闭时短暂持锁。
    pub(crate) Mutex<HashMap<String, ManagedProcess>>,
    // 启动准备独立串行化，避免磁盘访问期间堵塞状态查询，同时拒绝同配置重复启动。
    pub(crate) Mutex<()>,
    // 恢复失败时保留错误，禁止将未知状态当作停止或启动重复窗口。
    pub(crate) Mutex<Option<String>>,
    // 本客户端当前显式启动批次的只读准备快照；结束或超时后失效。
    pub(crate) Mutex<Option<crate::multi_launch::batch::PreparedLaunchBatch>>,
);

impl LaunchState {
    /// 获取身份仍有效的完整托管进程三元组映射（`pid -> AccountProcess`），同时自动修剪确认已退出的旧句柄。
    pub fn running_processes(
        &self,
    ) -> Result<HashMap<u32, crate::multi_account_process::AccountProcess>, String> {
        let entries: Vec<(String, crate::multi_account_process::AccountProcess)> = self
            .0
            .lock()
            .map_err(|_| "启动状态不可用。")?
            .iter()
            .map(|(wid, process)| (wid.clone(), process.identity.clone()))
            .collect();
        let mut active = HashMap::with_capacity(entries.len());
        let mut exited = Vec::new();
        for (wid, identity) in entries {
            if crate::multi_account_process::is_running(&identity)? {
                active.insert(identity.pid, identity);
            } else {
                exited.push((wid, identity));
            }
        }
        if !exited.is_empty()
            && let Ok(mut guard) = self.0.lock()
        {
            for (wid, dead) in exited {
                if guard.get(&wid).is_some_and(|p| {
                    p.identity.pid == dead.pid && p.identity.created == dead.created
                }) && let Some(mut removed) = guard.remove(&wid)
                    && let Some(mut child) = removed.child.take()
                {
                    let _ = child.try_wait();
                }
            }
        }
        Ok(active)
    }

    /// 当指定窗口记录仍指向同一进程身份（`pid + created`）时将其从进程表移除并返回可选 `Child` 句柄。
    pub(crate) fn take_matching(
        &self,
        id: &str,
        expected: &crate::multi_account_process::AccountProcess,
    ) -> Option<std::process::Child> {
        let norm = id.to_ascii_lowercase();
        let mut guard = self.0.lock().ok()?;
        let matches = guard.get(&norm).is_some_and(|p| {
            p.identity.pid == expected.pid && p.identity.created == expected.created
        });
        if matches {
            guard.remove(&norm).and_then(|mut p| p.child.take())
        } else {
            None
        }
    }

    // 获取身份仍有效的托管进程，不按进程名或窗口标题推断归属。
    pub fn running_pids(&self) -> Result<Vec<u32>, String> {
        Ok(self.running_processes()?.into_keys().collect())
    }

    /// id 为稳定实例标识；按小写归一化键返回短锁取得的身份及恢复标记，不在锁内访问外部进程。
    pub(crate) fn identity(
        &self,
        id: &str,
    ) -> Result<Option<(crate::multi_account_process::AccountProcess, bool)>, String> {
        self.ensure_recovered()?;
        let norm = id.to_ascii_lowercase();
        let guard = self.0.lock().map_err(|_| "启动状态不可用。")?;
        Ok(guard
            .get(&norm)
            .or_else(|| guard.get(id))
            .map(|process| (process.identity.clone(), process.recovered)))
    }

    // 恢复错误不允许降级为“未运行”，由界面显示并保留原记录。
    pub(crate) fn ensure_recovered(&self) -> Result<(), String> {
        match self.2.lock().map_err(|_| "恢复状态不可用。")?.as_ref() {
            Some(error) => Err(error.clone()),
            None => Ok(()),
        }
    }
}
