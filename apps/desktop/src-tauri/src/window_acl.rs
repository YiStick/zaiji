//! Tauri 多窗口命令级三层最小权限来源守卫（`main` 主工作台、`desktop-pet` 桌崽浮窗、`pet-fengmo` 逢魔查题窗）。

use tauri::WebviewWindow;

/// 主工作台窗口唯一合法标签。
pub(crate) const MAIN_WINDOW_LABEL: &str = "main";
/// 独立桌崽透明浮窗唯一合法标签。
pub(crate) const PET_WINDOW_LABEL: &str = crate::desktop_pet::PET_LABEL;
/// 独立逢魔答题置顶浮窗唯一合法标签。
pub(crate) const FENGMO_WINDOW_LABEL: &str = crate::pet_fengmo_window::PET_FENGMO_LABEL;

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

/// 校验 IPC 调用来源窗口标签是否为主窗口 `"main"` 或桌崽窗口 `"desktop-pet"`（阻断逢魔浮窗越权）。
pub(crate) fn check_main_or_pet_window_label(label: &str) -> Result<(), String> {
    if label == MAIN_WINDOW_LABEL || label == PET_WINDOW_LABEL {
        Ok(())
    } else {
        Err(format!(
            "安全限制：拒绝从未授权窗口（{label}）调用桌崽联动命令。"
        ))
    }
}

/// 要求当前 Tauri 命令仅允许由 `"main"` 主窗口或 `"desktop-pet"` 桌崽窗口发起。
pub(crate) fn require_main_or_pet_window(window: &WebviewWindow) -> Result<(), String> {
    check_main_or_pet_window_label(window.label())
}

/// 校验 IPC 调用来源窗口标签是否为主窗口 `"main"` 或逢魔查题窗 `"pet-fengmo"`。
pub(crate) fn check_main_or_fengmo_window_label(label: &str) -> Result<(), String> {
    if label == MAIN_WINDOW_LABEL || label == FENGMO_WINDOW_LABEL {
        Ok(())
    } else {
        Err(format!(
            "安全限制：拒绝从未授权窗口（{label}）调用逢魔查题窗命令。"
        ))
    }
}

/// 要求当前 Tauri 命令仅允许由 `"main"` 主窗口或 `"pet-fengmo"` 逢魔浮窗发起。
pub(crate) fn require_main_or_fengmo_window(window: &WebviewWindow) -> Result<(), String> {
    check_main_or_fengmo_window_label(window.label())
}
