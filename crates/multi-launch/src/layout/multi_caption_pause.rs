// 在同一窗口初始化和批量移动期间延后图钉同步；只合并已有请求，不保存跨任务裸句柄。
use std::{
    collections::HashMap,
    sync::{Mutex, OnceLock},
};
use windows_sys::Win32::Foundation::HWND;

static PAUSED: OnceLock<Mutex<HashMap<usize, usize>>> = OnceLock::new();

pub(crate) struct Pause {
    // 仅保存当前作用域借用的窗口值，嵌套计数在Drop中释放。
    handles: Vec<usize>,
}

impl Pause {
    /// 调用者已核实窗口，所有退出分支都恢复事件同步；不改变图钉最终目标。
    pub fn new(handles: &[HWND]) -> Self {
        let mut owned = Vec::new();
        if let Ok(mut entries) = PAUSED.get_or_init(Mutex::default).lock() {
            for hwnd in handles {
                let key = *hwnd as usize;
                *entries.entry(key).or_default() += 1;
                owned.push(key);
            }
        }
        Self { handles: owned }
    }
}

impl Drop for Pause {
    /// 仅减少本作用域持有的暂停计数，不丢弃后台已经合并的刷新请求。
    fn drop(&mut self) {
        if let Ok(mut entries) = PAUSED.get_or_init(Mutex::default).lock() {
            for hwnd in &self.handles {
                if let Some(count) = entries.get_mut(hwnd) {
                    *count -= 1;
                    if *count == 0 {
                        entries.remove(hwnd);
                    }
                }
            }
        }
    }
}

/// 消息线程检查本轮暂停状态；锁失败时允许继续同步，不永久冻结图钉。
pub(crate) fn paused(hwnd: usize) -> bool {
    PAUSED
        .get_or_init(Mutex::default)
        .lock()
        .is_ok_and(|entries| entries.contains_key(&hwnd))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn nested_scopes_resume_only_after_the_last_owner() {
        // 哨兵只用于本模块计数测试，不传给Windows系统调用。
        let hwnd = usize::MAX as HWND;
        let first = Pause::new(&[hwnd]);
        let second = Pause::new(&[hwnd]);
        assert!(paused(hwnd as usize));
        drop(first);
        assert!(paused(hwnd as usize));
        drop(second);
        assert!(!paused(hwnd as usize));
    }
}
