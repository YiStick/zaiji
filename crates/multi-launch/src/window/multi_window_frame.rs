// 保留原生标题栏和圆角，隐藏边框线；零间距排列另外重叠两侧完整边框占位。
use windows_sys::Win32::{
    Foundation::HWND,
    Graphics::Dwm::{DWMWA_BORDER_COLOR, DwmGetWindowAttribute, DwmSetWindowAttribute},
};

// DWM 官方隐藏边框颜色值，不改变客户区尺寸或移除标题栏样式。
const HIDDEN_BORDER_COLOR: u32 = 0xFFFFFFFE;

// 仅对调用者已核实的游戏 HWND 生效；旧系统不支持此属性时保留原生外观和多开功能。
// HWND 为 Win32 不透明系统句柄，不作为 Rust 裸指针解引用。
#[allow(clippy::not_unsafe_ptr_arg_deref)]
pub fn prepare(hwnd: HWND) -> Result<(), String> {
    // 纯享模式改变标题栏与边框占位，须先于固定尺寸偏好与几何测量生效。
    if let Err(error) = crate::multi_window_pure_preference::apply_configured(hwnd) {
        crate::logging::warn("multi", &format!("应用游戏纯享模式失败：{error}"));
    }
    // 新窗口和已恢复窗口沿用同一偏好；样式失败仍可通过崽记调整实际尺寸。
    if let Err(error) = crate::multi_window_size_lock::preference::apply_configured(hwnd) {
        crate::logging::warn("multi", &format!("应用固定窗口尺寸失败：{error}"));
    }
    crate::multi_window_caption::track(hwnd);
    // color 读取本窗口当前真实属性；主题或窗口重建后自然重新设置，不缓存旧句柄结果。
    let mut color = 0_u32;
    // SAFETY: hwnd 来自核实窗口，color 指针和尺寸在本调用期间有效。
    let measured = unsafe {
        DwmGetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR as u32,
            (&mut color as *mut u32).cast(),
            std::mem::size_of::<u32>() as u32,
        )
    };
    if measured >= 0 && color == HIDDEN_BORDER_COLOR {
        return Ok(());
    }
    // result 是 DWM 返回的 HRESULT；E_INVALIDARG 表示系统不支持此边框属性。
    let result = unsafe {
        DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR as u32,
            (&HIDDEN_BORDER_COLOR as *const u32).cast(),
            std::mem::size_of::<u32>() as u32,
        )
    };
    if result >= 0 || result == 0x80070057_u32 as i32 {
        Ok(())
    } else {
        Err(format!(
            "无法设置游戏窗口边框（HRESULT 0x{:08X}）。",
            result as u32
        ))
    }
}
