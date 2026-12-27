// 查询受管主窗标题栏几何与原游戏图钉，并转发标题栏事件跟踪、刷新及退出恢复入口。
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, RECT},
    Graphics::Dwm::{
        DWMWA_CAPTION_BUTTON_BOUNDS, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS,
        DwmGetWindowAttribute,
    },
    UI::WindowsAndMessaging::{
        EnumWindows, GW_OWNER, GWL_EXSTYLE, GWL_STYLE, GetClassNameW, GetWindow, GetWindowLongW,
        GetWindowRect, GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible,
        SMTO_ABORTIFHUNG, SendMessageTimeoutW, TITLEBARINFOEX, WM_GETTITLEBARINFOEX, WS_CAPTION,
        WS_EX_CONTEXTHELP, WS_EX_TOOLWINDOW, WS_MINIMIZEBOX, WS_SYSMENU,
    },
};

// 跨进程查询 WM_GETTITLEBARINFOEX 的超时上限（毫秒），防止目标窗口卡顿时阻塞消息线程。
const TITLEBAR_INFO_TIMEOUT_MS: u32 = 50;
// TITLEBARINFOEX.rgrect 中最小化与关闭按钮的固定索引。
const TITLEBAR_MINIMIZE_INDEX: usize = 2;
const TITLEBAR_CLOSE_INDEX: usize = 5;
// Windows 标题栏元素辅助功能状态位：不可见与不在屏幕上。
const STATE_SYSTEM_INVISIBLE: u32 = 0x0000_8000;
const STATE_SYSTEM_OFFSCREEN: u32 = 0x0001_0000;

/// 单次图钉同步结果，供事件调度区分已到位、异步待复核、瞬态未就绪及无需重试的布局。
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum AlignOutcome {
    /// 浮层已在目标位置，无需再次调整。
    Aligned,
    /// 本轮隐藏了原游戏图钉或发起了异步调整，需后续复核是否保持稳定。
    Moved,
    /// 主窗正处于最小化态，浮层已隐藏且无需继续重试。
    Minimized,
    /// 还原或显示过渡期间窗口或 DWM 按钮边界尚未就绪，需有界复查。
    Pending,
    /// 窗口样式不符合标准标题栏接管边界，保持原样。
    Unsupported,
}

/// 受管主窗同坐标系（物理屏幕像素）下的标题栏外框与双源按钮边界快照。
#[derive(Clone, Copy)]
pub(crate) struct OwnerGeometry {
    /// 主窗口外框（GetWindowRect，含不可见缩放边框）。
    pub(crate) outer: RECT,
    /// 主窗口可见边界（DWMWA_EXTENDED_FRAME_BOUNDS），为空表示未读取到。
    pub(crate) visible: Option<RECT>,
    /// DWM 返回的相对外框左上角的标题栏按钮总区域（DWMWA_CAPTION_BUTTON_BOUNDS）。
    pub(crate) buttons: Option<RECT>,
    /// 系统返回的最小化按钮物理屏幕矩形（WM_GETTITLEBARINFOEX rgrect[2]）。
    pub(crate) minimize: Option<RECT>,
}

/// 枚举单个受管主窗下可见原游戏图钉（Win32Window0title）时使用的收集上下文。
struct PinSearch {
    /// 已核实归属的主窗口句柄。
    owner: HWND,
    /// 主窗口所属进程编号。
    pid: u32,
    /// 当前可见且直接属于 owner 的同进程 Win32Window0title 句柄列表。
    pins: Vec<HWND>,
}

/// 验证 hwnd 是 owner 直接拥有的同进程可见原游戏图钉（Win32Window0title）。
fn is_visible_owned_pin(hwnd: HWND, owner: HWND, expected_pid: u32) -> bool {
    // SAFETY: 窗口归属查询允许失效句柄，失败时返回空句柄。
    if unsafe { GetWindow(hwnd, GW_OWNER) } != owner {
        return false;
    }
    let mut pid = 0;
    // SAFETY: pid 写入地址在调用期间有效。
    unsafe { GetWindowThreadProcessId(hwnd, &mut pid) };
    // SAFETY: IsWindowVisible 仅读取窗口可见状态，窗口销毁时返回零。
    if pid != expected_pid || unsafe { IsWindowVisible(hwnd) } == 0 {
        return false;
    }
    let mut name = [0_u16; 64];
    // SAFETY: name 缓冲区在查询期间有效，长度按 UTF-16 单元传入。
    let length = unsafe { GetClassNameW(hwnd, name.as_mut_ptr(), name.len() as i32) };
    length > 0 && String::from_utf16_lossy(&name[..length as usize]) == "Win32Window0title"
}

/// EnumWindows 回调：收集所有属于目标主窗且当前可见的原游戏图钉句柄（catch_unwind 防跨 FFI 展开）。
unsafe extern "system" fn visit_game_pin(hwnd: HWND, data: LPARAM) -> i32 {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        // SAFETY: search 借用本次同步 EnumWindows 传入且存活的 PinSearch。
        let search = unsafe { &mut *(data as *mut PinSearch) };
        if is_visible_owned_pin(hwnd, search.owner, search.pid) {
            search.pins.push(hwnd);
        }
        1
    }))
    .unwrap_or(1)
}

/// 查找受管主窗下当前可见的同进程 Win32Window0title 列表，供隐藏并登记退出恢复。
pub(crate) fn find_visible_game_pins(owner: HWND, expected_pid: u32) -> Vec<HWND> {
    let mut search = PinSearch {
        owner,
        pid: expected_pid,
        pins: Vec::new(),
    };
    // SAFETY: search 在同步枚举及其回调期间有效。
    let _ = unsafe {
        EnumWindows(
            Some(visit_game_pin),
            &mut search as *mut PinSearch as LPARAM,
        )
    };
    search.pins
}

/// 判断主窗样式是否具备标准标题栏、系统菜单与最小化按钮，排除工具窗和帮助按钮窗口。
pub(crate) fn is_eligible_owner(hwnd: HWND) -> bool {
    // style、extended 用于确认标准带标题栏窗口，跳过无标题栏全屏与工具浮窗。
    let style = unsafe { GetWindowLongW(hwnd, GWL_STYLE) } as u32;
    let extended = unsafe { GetWindowLongW(hwnd, GWL_EXSTYLE) } as u32;
    let required = WS_CAPTION | WS_MINIMIZEBOX | WS_SYSMENU;
    style & required == required && extended & (WS_EX_CONTEXTHELP | WS_EX_TOOLWINDOW) == 0
}

/// 查询目标窗口是否被 DWM 遮蔽（如处于其他虚拟桌面或 UWP 挂起态）。
pub(crate) fn is_cloaked(hwnd: HWND) -> bool {
    let mut cloaked = 0_u32;
    // SAFETY: hwnd 来自已核实窗口，cloaked 地址与长度有效。
    let hr = unsafe {
        DwmGetWindowAttribute(
            hwnd,
            DWMWA_CLOAKED as u32,
            (&mut cloaked as *mut u32).cast(),
            std::mem::size_of::<u32>() as u32,
        )
    };
    hr >= 0 && cloaked != 0
}

/// 判断主窗是否存活、可见、未最小化且未被 DWM 遮蔽（位于当前虚拟桌面）。
pub(crate) fn is_owner_shown(hwnd: HWND) -> bool {
    // SAFETY: IsWindow/IsWindowVisible/IsIconic 允许任意句柄并仅执行只读状态查询。
    let visible =
        unsafe { IsWindow(hwnd) != 0 && IsWindowVisible(hwnd) != 0 && IsIconic(hwnd) == 0 };
    visible && !is_cloaked(hwnd)
}

/// 读取指定 DWM 矩形属性；调用失败或返回空矩形时返回 None。
fn query_dwm_rect(hwnd: HWND, attribute: u32) -> Option<RECT> {
    let mut rect = RECT::default();
    // SAFETY: hwnd 来自已核实窗口，rect 在本次同步 DWM 查询期间有效。
    let hr = unsafe {
        DwmGetWindowAttribute(
            hwnd,
            attribute,
            (&mut rect as *mut RECT).cast(),
            std::mem::size_of::<RECT>() as u32,
        )
    };
    (hr >= 0 && rect.right > rect.left && rect.bottom > rect.top).then_some(rect)
}

/// 通过跨进程自动封送的 WM_GETTITLEBARINFOEX 获取最小化按钮物理屏幕矩形；超时返回 None。
fn query_minimize_rect(hwnd: HWND) -> Option<RECT> {
    let mut info = TITLEBARINFOEX {
        cbSize: std::mem::size_of::<TITLEBARINFOEX>() as u32,
        ..Default::default()
    };
    let mut result = 0_usize;
    // SAFETY: info.cbSize 已初始化，SMTO_ABORTIFHUNG + 50ms 避免目标卡顿时阻塞消息线程。
    let delivered = unsafe {
        SendMessageTimeoutW(
            hwnd,
            WM_GETTITLEBARINFOEX,
            0,
            (&mut info as *mut TITLEBARINFOEX) as LPARAM,
            SMTO_ABORTIFHUNG,
            TITLEBAR_INFO_TIMEOUT_MS,
            &mut result,
        )
    };
    if delivered == 0 {
        return None;
    }
    let state = info.rgstate[TITLEBAR_MINIMIZE_INDEX];
    if state & (STATE_SYSTEM_INVISIBLE | STATE_SYSTEM_OFFSCREEN) != 0 {
        return None;
    }
    let minimize = info.rgrect[TITLEBAR_MINIMIZE_INDEX];
    let close = info.rgrect[TITLEBAR_CLOSE_INDEX];
    let valid = minimize.right > minimize.left
        && minimize.bottom > minimize.top
        && close.right > close.left
        && close.bottom > close.top
        && minimize.left < close.left;
    valid.then_some(minimize)
}

/// 在 PerMonitorV2 坐标系下读取主窗外框、可见边界、DWM 按钮区与系统最小化按钮矩形。
pub(crate) fn query_owner_geometry(hwnd: HWND) -> Option<OwnerGeometry> {
    // _dpi 保证读取坐标统一为物理屏幕像素。
    let _dpi = crate::multi_layout::DpiScope::new().ok()?;
    let mut outer = RECT::default();
    if unsafe { GetWindowRect(hwnd, &mut outer) == 0 } {
        return None;
    }
    Some(OwnerGeometry {
        outer,
        visible: query_dwm_rect(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS as u32),
        buttons: query_dwm_rect(hwnd, DWMWA_CAPTION_BUTTON_BOUNDS as u32),
        minimize: query_minimize_rect(hwnd),
    })
}

/// 请求后台消息线程合并刷新指定受管主窗的自绘标题栏图钉状态。
pub(crate) fn refresh(hwnd: HWND) {
    let mut pid = 0;
    // SAFETY: 只读查询主窗口归属进程，后台再次核实原进程后合并处理。
    if unsafe { GetWindowThreadProcessId(hwnd, &mut pid) } != 0 {
        crate::multi_caption_watch::refresh(hwnd, pid);
    }
}

/// 首次订阅受管主窗事件并显示自绘标题栏图钉；同一主窗口的重复订阅自动去重。
pub(crate) fn track(hwnd: HWND) {
    let mut pid = 0;
    if unsafe { GetWindowThreadProcessId(hwnd, &mut pid) } != 0 {
        crate::multi_caption_watch::track(hwnd, pid);
    }
}

/// 客户端退出时同步销毁全部自绘标题栏图钉浮层并恢复已隐藏的原游戏图钉。
pub(crate) fn shutdown() {
    crate::multi_caption_watch::shutdown();
}
