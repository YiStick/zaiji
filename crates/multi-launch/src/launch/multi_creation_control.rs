// 本轮创建的取消标记与生命周期，限定token，不持有AppHandle或游戏裸句柄。
use std::{
    collections::HashMap,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};
#[derive(Default)]
pub struct CreationState(Mutex<HashMap<String, Arc<AtomicBool>>>);
pub struct Lease<'a> {
    // state仅借用命令期间的管理器，token与flag共同防止迟到清理删除新任务。
    state: &'a CreationState,
    token: String,
    pub flag: Arc<AtomicBool>,
}
impl CreationState {
    /// token已由启动协议校验；大小写归一化后防同token重复命令创建窗口。
    pub fn begin(&self, token: &str) -> Result<Lease<'_>, String> {
        let norm = token.trim().to_ascii_lowercase();
        let mut tasks = self.0.lock().map_err(|_| "创建任务状态不可用。")?;
        if tasks.contains_key(&norm) || tasks.len() >= 50 {
            return Err("创建任务已存在或数量超限。".into());
        }
        let flag = Arc::new(AtomicBool::new(false));
        tasks.insert(norm.clone(), flag.clone());
        Ok(Lease {
            state: self,
            token: norm,
            flag,
        })
    }
    /// 只停止尚未创建的窗口，按小写归一化 token 查找本轮任务，不结束已创建的游戏。
    pub fn cancel(&self, token: &str) -> Result<bool, String> {
        let norm = token.trim().to_ascii_lowercase();
        let tasks = self.0.lock().map_err(|_| "创建任务状态不可用。")?;
        if let Some(flag) = tasks.get(&norm) {
            flag.store(true, Ordering::Release);
            return Ok(true);
        }
        Ok(false)
    }
}
impl Drop for Lease<'_> {
    /// 成功、失败及命令取消均释放标记；不会操作其他token或回收已创建游戏。
    fn drop(&mut self) {
        if let Ok(mut tasks) = self.state.0.lock()
            && tasks
                .get(&self.token)
                .is_some_and(|flag| Arc::ptr_eq(flag, &self.flag))
        {
            tasks.remove(&self.token);
        }
    }
}
