// 统一管理新启动和重启后恢复的游戏；关闭操作始终核实原进程身份。
use crate::multi_account_process::{self, AccountProcess};
use std::process::Child;

pub(crate) struct ManagedProcess {
    // 持有本次子进程句柄；恢复进程没有父子关系，不伪造 Child。
    pub(crate) child: Option<Child>,
    // 启动时保存的系统身份及是否从持久记录恢复。
    pub(crate) identity: AccountProcess,
    pub(crate) recovered: bool,
}

impl ManagedProcess {
    // 使用 PID、创建时间和路径核对；确认退出时立即释放 Child 内核句柄。
    pub(crate) fn running(&mut self) -> Result<bool, String> {
        if let Some(child) = &mut self.child
            && child
                .try_wait()
                .map_err(|error| error.to_string())?
                .is_some()
        {
            self.child = None;
            return Ok(false);
        }
        let live = multi_account_process::is_running(&self.identity)?;
        if !live {
            self.child = None;
        }
        Ok(live)
    }

    // 测试辅助：通过同一个已核实身份的终止句柄关闭并回收 Child 句柄。
    #[cfg(test)]
    pub(crate) fn terminate(&mut self) -> Result<(), String> {
        multi_account_process::terminate(&self.identity)?;
        if let Some(mut child) = self.child.take() {
            child.wait().map_err(|error| error.to_string())?;
        }
        Ok(())
    }
}
