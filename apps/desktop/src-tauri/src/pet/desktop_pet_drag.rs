// 原生桌面拖动只允许桌宠自身调用，等待系统左键松开后恢复模型动作。
use std::time::{Duration, Instant};
use tauri::Manager;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};

// window 为可信的调用来源窗口；不接受外部窗口句柄或进程编号。
#[tauri::command]
pub(crate) async fn drag_desktop_pet(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != super::desktop_pet::PET_LABEL {
        return Err("仅桌宠窗口可以发起桌面拖拽".into());
    }
    window
        .start_dragging()
        .map_err(|error| format!("无法拖动桌宠：{error}"))?;
    tauri::async_runtime::spawn_blocking(|| {
        // started 限制异常输入设备长时间不释放时的等待，不阻塞主界面。
        let started = Instant::now();
        while started.elapsed() < Duration::from_secs(60) {
            // 只读取左键状态；不向游戏或其他窗口发送输入。
            if unsafe { GetAsyncKeyState(VK_LBUTTON as i32) } >= 0 {
                break;
            }
            std::thread::sleep(Duration::from_millis(16));
        }
    })
    .await
    .map_err(|error| error.to_string())?;
    // 拖拽释放后记录桌崽最新物理坐标并兜底对齐逢魔查题浮窗。
    crate::pet_position::record_current_pet_position(window.app_handle());
    crate::pet_fengmo_window::sync_follow_pet(window.app_handle());
    Ok(())
}
