//! 受管游戏窗口事件订阅目标句柄核验与生命周期封装（阻断 `HWND`/`PID` 复用 TOCTOU）。

use std::path::Path;
use windows_sys::Win32::{
    Foundation::{CloseHandle, HANDLE, HWND, WAIT_TIMEOUT},
    System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, WaitForSingleObject},
    UI::{
        Accessibility::{HWINEVENTHOOK, SetWinEventHook, UnhookWinEvent},
        WindowsAndMessaging::{
            EVENT_OBJECT_CLOAKED, EVENT_OBJECT_CREATE, EVENT_OBJECT_LOCATIONCHANGE,
            EVENT_OBJECT_SHOW, EVENT_OBJECT_UNCLOAKED, EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_MINIMIZEEND, EVENT_SYSTEM_MINIMIZESTART, EVENT_SYSTEM_MOVESIZEEND,
            EVENT_SYSTEM_MOVESIZESTART, GetWindowThreadProcessId, IsIconic, IsWindow, IsZoomed,
            WINEVENT_OUTOFCONTEXT,
        },
    },
};

/// 判断可执行文件路径基名是否为受支持的阴阳师桌面客户端。
pub(crate) fn is_managed_game_image(image: &str) -> bool {
    Path::new(image).file_name().is_some_and(|name| {
        let name = name.to_string_lossy();
        name.eq_ignore_ascii_case("onmyoji.exe") || name.eq_ignore_ascii_case("onmyoji_future.exe")
    })
}

/// 核实窗口所属进程是否允许挂载几何/图钉接管（正式构建仅允许游戏客户端，测试期放行本测试运行器夹具）。
pub(crate) fn is_allowed_window_owner(pid: u32, image: &str) -> bool {
    if is_managed_game_image(image) {
        return true;
    }
    #[cfg(any(test, feature = "win32-desktop-tests"))]
    {
        pid == std::process::id()
    }
    #[cfg(not(any(test, feature = "win32-desktop-tests")))]
    {
        let _ = pid;
        false
    }
}

/// 在同一已打开的进程句柄上核实目标仍存活且属于受管游戏程序，杜绝句柄打开前后的 PID 复用误挂。
pub(crate) fn verify_open_window_process(handle: HANDLE, pid: u32) -> bool {
    if handle.is_null() || pid == 0 {
        return false;
    }
    // SAFETY: handle 为调用方持有的有效查询句柄，仅执行只读进程时间与映像路径查询。
    let Ok(Some(identity)) = (unsafe { crate::multi_process_identity::inspect_handle(handle) })
    else {
        return false;
    };
    is_allowed_window_owner(pid, &identity.image)
}

/// 一个受管主窗口及其原进程句柄；进程退出后即失效，PID 重用不会继承旧订阅。
pub(super) struct Watch {
    /// 原主窗口句柄。
    pub(super) owner: HWND,
    /// 原主窗口所属进程编号。
    pub(super) pid: u32,
    /// 锁定原进程内核对象的只读等待句柄。
    process: HANDLE,
    /// 独立状态机跟踪最小化、最大化与拖动切换，避免最小化误触发还原。
    zoom: crate::multi_window_maximize::ZoomTracker,
    /// 仅订阅此进程的必要事件，必须在创建它们的消息线程卸载。
    hooks: Vec<HWINEVENTHOOK>,
}

impl Watch {
    /// `owner`、`pid` 是候选受管主窗口；同句柄核实游戏身份通过后建立原进程事件订阅。
    pub(super) fn new(owner: HWND, pid: u32) -> Option<Self> {
        if owner.is_null() || pid == 0 {
            return None;
        }
        // SAFETY: 仅申请只读查询与 SYNCHRONIZE 等待权限；非游戏或失效目标立即关闭句柄返回 None。
        let process =
            unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | 0x0010_0000, 0, pid) };
        if process.is_null() {
            return None;
        }
        if !verify_open_window_process(process, pid) {
            // SAFETY: 非受管游戏进程句柄不构造 Watch（避免 Drop 触碰外部窗口），直接关闭一次。
            unsafe { CloseHandle(process) };
            return None;
        }
        // SAFETY: IsZoomed 与 IsIconic 只读取主窗当前显示状态，句柄失效时返回零。
        let (iconic, zoomed) = unsafe { (IsIconic(owner) != 0, IsZoomed(owner) != 0) };
        let mut watch = Self {
            owner,
            pid,
            process,
            zoom: crate::multi_window_maximize::ZoomTracker::new(iconic, zoomed),
            hooks: Vec::new(),
        };
        if !watch.live() {
            return None;
        }
        for event in [
            EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_MINIMIZESTART,
            EVENT_SYSTEM_MINIMIZEEND,
            EVENT_SYSTEM_MOVESIZESTART,
            EVENT_SYSTEM_MOVESIZEEND,
            EVENT_OBJECT_CREATE,
            EVENT_OBJECT_SHOW,
            EVENT_OBJECT_LOCATIONCHANGE,
            EVENT_OBJECT_CLOAKED,
            EVENT_OBJECT_UNCLOAKED,
        ] {
            // SAFETY: 订阅本线程进程外 WINEVENT_OUTOFCONTEXT 回调 events::changed，由 Watch::drop 在同一线程卸载。
            let hook = unsafe {
                SetWinEventHook(
                    event,
                    event,
                    std::ptr::null_mut(),
                    Some(super::events::changed),
                    pid,
                    0,
                    WINEVENT_OUTOFCONTEXT,
                )
            };
            if hook.is_null() {
                return None;
            }
            watch.hooks.push(hook);
        }
        if !iconic && !zoomed {
            crate::multi_window_maximize::record_normal_if_missing(owner);
        } else if !iconic && zoomed {
            crate::multi_window_maximize::on_maximized(owner);
        }
        Some(watch)
    }

    /// 委托状态机处理当前窗口事件，返回是否发生缩放态变化及需派发的后台动作。
    pub(super) fn observe_event(
        &mut self,
        event: u32,
        is_owner: bool,
    ) -> (bool, Option<crate::multi_window_maximize::ZoomAction>) {
        // SAFETY: 调用方已通过 live() 核实主窗仍存活，仅读取最小化与最大化状态。
        let (iconic, zoomed) = unsafe { (IsIconic(self.owner) != 0, IsZoomed(self.owner) != 0) };
        self.zoom.step(event, is_owner, iconic, zoomed)
    }

    /// 核对原进程仍在运行、原主窗口仍存在且属于原 PID，拒绝旧窗口句柄或 PID 重用。
    pub(super) fn live(&self) -> bool {
        let mut pid = 0;
        // SAFETY: self.process 为 Watch 持有的有效进程句柄，IsWindow 与 GetWindowThreadProcessId 安全容忍已销毁的 HWND。
        unsafe {
            WaitForSingleObject(self.process, 0) == WAIT_TIMEOUT
                && IsWindow(self.owner) != 0
                && GetWindowThreadProcessId(self.owner, &mut pid) != 0
                && pid == self.pid
        }
    }
}

impl Drop for Watch {
    /// 消息线程清理已退出目标或结束时，销毁浮层并恢复原图钉、卸载钩子、移除快照并关闭进程句柄。
    fn drop(&mut self) {
        crate::multi_caption_pin_window::remove_owner(self.owner);
        crate::multi_window_maximize::forget(self.owner as usize);
        for hook in &self.hooks {
            // SAFETY: Watch 仅在消息泵线程内创建与析构，*hook 为有效非空的 WinEvent 钩子句柄。
            unsafe {
                UnhookWinEvent(*hook);
            }
        }
        // SAFETY: self.process 由 Watch::new 非空校验后独占持有，析构时仅关闭一次。
        unsafe {
            CloseHandle(self.process);
        }
    }
}
