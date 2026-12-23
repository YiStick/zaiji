// 一次位置提交绑定原进程与固定目标，陈旧DWM样本只能继续观察，不能累计纠偏。
use crate::{
    multi_position_owner::Owner,
    multi_window_bounds::{WindowBounds, bounds},
};
use std::time::{Duration, Instant};
use windows_sys::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{
        SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_NOSIZE, SWP_NOZORDER, SetWindowPos,
    },
};

pub(super) struct Pending {
    // 句柄只在本任务存活；owner绑定原内核对象，目标和初始尺寸在提交后固定。
    pub hwnd: HWND,
    pub owner: Owner,
    goal: (i32, i32),
    outer: (i32, i32),
    initial_size: (i32, i32),
    // 可见外框相同也可能发生客户区变化，两个尺寸分别核对。
    initial_client: (i32, i32),
    // 跨 DPI 导致 DWM 不可见边框偏移变化时，最多基于新实测偏移做一次二次校正。
    asynchronous: bool,
    pub(super) dpi_retries: u8,
    // last仅在本任务内保存真实采样；系统码只在本轮API失败时写入。
    last: WindowBounds,
    last_error: Option<i32>,
    matched: Option<Instant>,
    pub done: bool,
}
impl Pending {
    /// hwnd/goal来自已校验布局，actual是同一互斥操作的首个物理样本。
    pub fn new(hwnd: HWND, goal: (i32, i32), actual: &WindowBounds) -> Result<Self, String> {
        let owner = Owner::capture(hwnd)?;
        let outer = crate::multi_layout_prepare::outer_for_visible(goal, actual)?;
        Ok(Self {
            hwnd,
            owner,
            goal,
            outer,
            initial_size: (
                actual.visible.right - actual.visible.left,
                actual.visible.bottom - actual.visible.top,
            ),
            initial_client: actual.client_size(),
            asynchronous: true,
            dpi_retries: 0,
            matched: None,
            last: *actual,
            last_error: None,
            done: (actual.visible.left, actual.visible.top) == goal,
        })
    }
    /// asynchronous在本轮固定，不混用同步重发；返回是否实际提交。
    pub fn submit(&mut self, asynchronous: bool) -> Result<bool, String> {
        self.asynchronous = asynchronous;
        self.owner.check(self.hwnd)?;
        if self.done {
            return Ok(false);
        }
        self.post_outer()?;
        Ok(true)
    }
    /// 向系统提交当前计算出的 outer 坐标，保持尺寸、激活态与 Z 序不变。
    fn post_outer(&mut self) -> Result<(), String> {
        // SAFETY：原进程及窗口归属刚核实，只移动，不改变尺寸、激活或Z序。
        if unsafe {
            SetWindowPos(
                self.hwnd,
                std::ptr::null_mut(),
                self.outer.0,
                self.outer.1,
                0,
                0,
                SWP_NOSIZE
                    | SWP_NOZORDER
                    | SWP_NOACTIVATE
                    | if self.asynchronous {
                        SWP_ASYNCWINDOWPOS
                    } else {
                        0
                    },
            )
        } == 0
        {
            let error = std::io::Error::last_os_error();
            self.last_error = error.raw_os_error();
            return Err(format!("无法提交窗口移动：{error}"));
        }
        Ok(())
    }
    /// 只读真实边界，连续精确匹配至少16ms才完成；跨 DPI 引起边框偏移变化时做一次重算校正。
    pub fn observe(&mut self) -> Result<(), String> {
        self.owner.check(self.hwnd)?;
        let actual = bounds(self.hwnd)?;
        self.last = actual;
        // 混合 DPI 跨屏若触发晚到的 WM_DPICHANGED，按新 DWM 偏移与新外框做一次二次定位。
        let expected_offset = (self.outer.0 - self.goal.0, self.outer.1 - self.goal.1);
        let current_offset = crate::multi_layout_prepare::frame_offset(&actual);
        if self.dpi_retries == 0
            && current_offset != expected_offset
            && actual.client_size() == self.initial_client
        {
            self.outer = crate::multi_layout_prepare::outer_for_visible(self.goal, &actual)?;
            self.initial_size = (
                actual.visible.right - actual.visible.left,
                actual.visible.bottom - actual.visible.top,
            );
            self.dpi_retries = 1;
            self.matched = None;
            self.done = false;
            if (actual.visible.left, actual.visible.top) != self.goal {
                self.post_outer()?;
            }
            return Ok(());
        }
        let exact = (actual.visible.left, actual.visible.top) == self.goal
            && (actual.outer.left, actual.outer.top) == self.outer
            && (
                actual.visible.right - actual.visible.left,
                actual.visible.bottom - actual.visible.top,
            ) == self.initial_size
            && actual.client_size() == self.initial_client;
        if exact {
            let first = self.matched.get_or_insert_with(Instant::now);
            self.done = first.elapsed() >= Duration::from_millis(16);
        } else {
            self.matched = None;
            self.done = false;
        }
        Ok(())
    }

    /// 只导出最后实测尺寸和相对误差，不能用请求值代替样本。
    pub fn snapshot(&self) -> crate::multi_position_failure::PositionSnapshot {
        let actual = self.last;
        crate::multi_position_failure::PositionSnapshot {
            client: [
                actual.client.right - actual.client.left,
                actual.client.bottom - actual.client.top,
            ],
            visible_size: [
                actual.visible.right - actual.visible.left,
                actual.visible.bottom - actual.visible.top,
            ],
            visible_delta: [
                actual.visible.left - self.goal.0,
                actual.visible.top - self.goal.1,
            ],
            outer_delta: [
                actual.outer.left - self.outer.0,
                actual.outer.top - self.outer.1,
            ],
            size_delta: [
                actual.visible.right - actual.visible.left - self.initial_size.0,
                actual.visible.bottom - actual.visible.top - self.initial_size.1,
            ],
            os_error: self.last_error,
        }
    }
}
