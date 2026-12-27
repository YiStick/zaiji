//! Tauri 多窗口命令级最小权限来源守卫，阻断辅助浮窗越权调用高敏主工作台管理命令。

use tauri::WebviewWindow;

/// 主工作台窗口唯一合法标签。
pub(crate) const MAIN_WINDOW_LABEL: &str = "main";

/// 校验 IPC 调用来源窗口标签是否为主工作台窗口 `"main"`。
pub(crate) fn check_main_window_label(label: &str) -> Result<(), String> {
    if label == MAIN_WINDOW_LABEL {
        Ok(())
    } else {
        Err(format!(
            "安全限制：拒绝从辅助窗口（{label}）调用主工作台管理命令。"
        ))
    }
}

/// 要求当前 Tauri 命令必须由 `"main"` 主窗口发起，否则立即拒绝执行。
pub(crate) fn require_main_window(window: &WebviewWindow) -> Result<(), String> {
    check_main_window_label(window.label())
}
