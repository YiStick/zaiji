// 获取桌宠局部鼠标坐标、全屏/锁屏休眠态并切换穿透；窗口忽略鼠标后仍可通过全局坐标恢复命中。
use tauri::WebviewWindow;
use windows_sys::Win32::Foundation::POINT;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
use windows_sys::Win32::UI::Shell::{
    QUNS_BUSY, QUNS_NOT_PRESENT, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN,
    SHQueryUserNotificationState,
};
use windows_sys::Win32::UI::WindowsAndMessaging::GetCursorPos;

// PointerSample 仅包含桌宠局部坐标、鼠标按钮与全屏/锁屏休眠态，不保存鼠标轨迹。
#[derive(serde::Serialize)]
pub(crate) struct PointerSample {
    // 相对于桌宠内容区的逻辑像素坐标。
    x: f64,
    y: f64,
    // 按住任一操作键时保持当前命中状态，避免拖拽和菜单点击中断。
    pressed: bool,
    // 当前系统是否处于全屏独占游戏、全屏视频、演示模式或锁屏/屏保状态。
    fullscreen: bool,
}

// 判定 Windows 通知状态码是否属于应自动暂停桌宠 3D 渲染的全屏或锁屏态。
pub(crate) fn is_fullscreen_or_locked_state(state: i32) -> bool {
    matches!(
        state,
        QUNS_NOT_PRESENT | QUNS_BUSY | QUNS_RUNNING_D3D_FULL_SCREEN | QUNS_PRESENTATION_MODE
    )
}

// 轻量查询系统当前是否处于全屏应用或锁屏状态，失败时安全回退 false。
fn query_fullscreen_or_locked() -> bool {
    let mut state: i32 = 0;
    let hr = unsafe { SHQueryUserNotificationState(&mut state) };
    hr >= 0 && is_fullscreen_or_locked_state(state)
}

// 只接受本应用桌宠窗口，拒绝主工作台和其他调用窗口。
fn require_pet(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == super::desktop_pet::PET_LABEL {
        Ok(())
    } else {
        Err("仅桌宠窗口可以修改模型命中状态".into())
    }
}

// window 为调用者；返回鼠标相对于透明无边框窗口的坐标及全屏休眠态。
#[tauri::command]
pub(crate) fn get_pet_pointer(window: WebviewWindow) -> Result<PointerSample, String> {
    require_pet(&window)?;
    let mut cursor = POINT { x: 0, y: 0 };
    if unsafe { GetCursorPos(&mut cursor) } == 0 {
        return Err("无法读取桌宠鼠标位置".into());
    }
    let origin = window.inner_position().map_err(|error| error.to_string())?;
    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    Ok(PointerSample {
        x: (cursor.x - origin.x) as f64 / scale,
        y: (cursor.y - origin.y) as f64 / scale,
        pressed: unsafe {
            GetAsyncKeyState(VK_LBUTTON as i32) < 0 || GetAsyncKeyState(VK_RBUTTON as i32) < 0
        },
        fullscreen: query_fullscreen_or_locked(),
    })
}

// window 为桌宠自身；ignore 为真实画面 Alpha 检测后得到的穿透状态。
#[tauri::command]
pub(crate) fn set_pet_passthrough(window: WebviewWindow, ignore: bool) -> Result<(), String> {
    require_pet(&window)?;
    window
        .set_ignore_cursor_events(ignore)
        .map_err(|error| format!("无法切换桌宠点击穿透：{error}"))
}

#[cfg(test)]
mod tests {
    use super::is_fullscreen_or_locked_state;
    use windows_sys::Win32::UI::Shell::{
        QUNS_ACCEPTS_NOTIFICATIONS, QUNS_APP, QUNS_BUSY, QUNS_NOT_PRESENT, QUNS_PRESENTATION_MODE,
        QUNS_QUIET_TIME, QUNS_RUNNING_D3D_FULL_SCREEN,
    };

    #[test]
    fn classifies_fullscreen_and_locked_states() {
        assert!(is_fullscreen_or_locked_state(QUNS_NOT_PRESENT));
        assert!(is_fullscreen_or_locked_state(QUNS_BUSY));
        assert!(is_fullscreen_or_locked_state(QUNS_RUNNING_D3D_FULL_SCREEN));
        assert!(is_fullscreen_or_locked_state(QUNS_PRESENTATION_MODE));
        assert!(!is_fullscreen_or_locked_state(QUNS_ACCEPTS_NOTIFICATIONS));
        assert!(!is_fullscreen_or_locked_state(QUNS_QUIET_TIME));
        assert!(!is_fullscreen_or_locked_state(QUNS_APP));
    }
}
