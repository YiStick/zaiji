// 检测游戏主窗原生标题栏明暗与强调色，并生成常态、悬停、按下及失焦态的配色方案。
use windows_sys::Win32::{
    Foundation::HWND,
    Graphics::Dwm::{DWMWA_CAPTION_COLOR, DWMWA_USE_IMMERSIVE_DARK_MODE, DwmGetWindowAttribute},
    System::Registry::{HKEY_CURRENT_USER, RRF_RT_REG_DWORD, RegGetValueW},
};

// 旧版 Windows 10 (1903/1909) 使用的未公开沉浸暗色模式属性编号。
const DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1: u32 = 19;
// DWM 颜色属性中表示“系统默认”与“无颜色”的哨兵值。
const DWM_COLOR_DEFAULT: u32 = 0xFFFF_FFFF;
const DWM_COLOR_NONE: u32 = 0xFFFF_FFFE;
// Windows 官方 WinUI/DWM 亮暗分界阈值：(2*R + 5*G + B) > 1024 判定为浅色背景。
const LIGHT_COLOR_THRESHOLD: u32 = 8 * 128;

/// 非预乘直通 RGBA 颜色；渲染层在合成到 32 位 DIB 前统一执行预乘。
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Rgba {
    /// 红色通道（0..=255）。
    pub(crate) r: u8,
    /// 绿色通道（0..=255）。
    pub(crate) g: u8,
    /// 蓝色通道（0..=255）。
    pub(crate) b: u8,
    /// 不透明度通道（0..=255）。
    pub(crate) a: u8,
}

/// 标题栏背景明暗基调，用于决定图标墨色与悬停/按下高亮方向。
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum TitlebarTone {
    /// 浅色标题栏（采用深黑墨色图标与半透明黑色悬停叠层）。
    Light,
    /// 深色标题栏（采用纯白墨色图标与半透明白色悬停叠层）。
    Dark,
}

/// 标题栏图钉按钮当前的指针交互状态。
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum PinInteraction {
    /// 常规未悬停态。
    Normal,
    /// 指针停留在按钮矩形内。
    Hovered,
    /// 左键在按钮矩形内按下且指针仍位于矩形内。
    Pressed,
}

/// 图钉按钮单次绘制所需的完整视觉状态快照。
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct PinVisualState {
    /// 目标主窗是否已处于置顶（WS_EX_TOPMOST）态。
    pub(crate) pinned: bool,
    /// 目标主窗是否为当前前景激活窗口。
    pub(crate) active: bool,
    /// 当前指针交互态（常态、悬停或按下）。
    pub(crate) interaction: PinInteraction,
}

/// 按钮单帧绘制使用的背景与图标直通配色。
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct PinPalette {
    /// 按钮矩形背景色；常态使用 alpha=1 保持视觉透明同时保留完整鼠标命中区。
    pub(crate) background: Rgba,
    /// 图钉图标墨色；失焦且未悬停时自动淡化至约 45% 不透明度。
    pub(crate) ink: Rgba,
}

/// 按 Windows 标准感知亮度公式判断 COLORREF（0x00BBGGRR）是否为浅色背景。
pub(crate) fn is_color_light(colorref: u32) -> bool {
    // red、green、blue 分别拆出 COLORREF/ABGR 中的红绿蓝字节。
    let red = colorref & 0xFF;
    let green = (colorref >> 8) & 0xFF;
    let blue = (colorref >> 16) & 0xFF;
    2 * red + 5 * green + blue > LIGHT_COLOR_THRESHOLD
}

/// 读取当前用户注册表指定路径下的 REG_DWORD 值；键不存在或类型不匹配时返回 None。
fn read_hkcu_dword(subkey: &str, value_name: &str) -> Option<u32> {
    // key_wide、val_wide 为带空终止符的 UTF-16 注册表路径与值名。
    let key_wide: Vec<u16> = subkey.encode_utf16().chain(std::iter::once(0)).collect();
    let val_wide: Vec<u16> = value_name
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    // data、size 存放 RegGetValueW 写回的 32 位整数及字节数。
    let mut data = 0_u32;
    let mut size = std::mem::size_of::<u32>() as u32;
    // SAFETY: 缓冲指针与长度在同步系统调用期间有效，仅执行只读注册表查询。
    let status = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            key_wide.as_ptr(),
            val_wide.as_ptr(),
            RRF_RT_REG_DWORD,
            std::ptr::null_mut(),
            (&mut data as *mut u32).cast(),
            &mut size,
        )
    };
    (status == 0).then_some(data)
}

/// 查询指定窗口的单个 DWM 32 位属性；系统不支持或调用失败时返回 None。
fn query_dwm_u32(hwnd: HWND, attribute: u32) -> Option<u32> {
    // value 接收 DWM 返回的整型属性。
    let mut value = 0_u32;
    // SAFETY: hwnd 来自已核实受管窗口，value 地址与字节长度严格匹配。
    let hr = unsafe {
        DwmGetWindowAttribute(
            hwnd,
            attribute,
            (&mut value as *mut u32).cast(),
            std::mem::size_of::<u32>() as u32,
        )
    };
    (hr >= 0).then_some(value)
}

/// 检测目标主窗当前真实标题栏明暗基调：依次核对 DWM 标题色、系统强调色与暗色标题属性。
pub(crate) fn detect_titlebar_tone(owner: HWND, active: bool) -> TitlebarTone {
    // 1. 若窗口显式设置了 Win11 标题栏颜色，直接以其感知亮度判定。
    if let Some(color) = query_dwm_u32(owner, DWMWA_CAPTION_COLOR as u32)
        && color != DWM_COLOR_DEFAULT
        && color != DWM_COLOR_NONE
    {
        return if is_color_light(color) {
            TitlebarTone::Light
        } else {
            TitlebarTone::Dark
        };
    }
    // 2. 若系统开启“在标题栏和窗口边框上显示强调色”，按激活/失焦强调色亮度判定。
    let dwm_key = r"Software\Microsoft\Windows\DWM";
    if read_hkcu_dword(dwm_key, "ColorPrevalence") == Some(1) {
        let accent = if active {
            read_hkcu_dword(dwm_key, "AccentColor")
        } else {
            read_hkcu_dword(dwm_key, "AccentColorInactive")
        };
        if let Some(color) = accent {
            return if is_color_light(color) {
                TitlebarTone::Light
            } else {
                TitlebarTone::Dark
            };
        }
    }
    // 3. 核对窗口自身沉浸暗色标题栏标志（未启用的经典 Win32 窗口保持浅色标题栏）。
    if let Some(dark) = query_dwm_u32(owner, DWMWA_USE_IMMERSIVE_DARK_MODE as u32)
        .or_else(|| query_dwm_u32(owner, DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1))
    {
        return if dark != 0 {
            TitlebarTone::Dark
        } else {
            TitlebarTone::Light
        };
    }
    // 4. Win10 等不支持上述 DWM 属性的系统上，经典 Win32 窗口未开强调色时标题栏恒为浅色，
    //    不得按 AppsUseLightTheme 回退为深色，避免暗黑模式下在白色标题栏上绘出不可见白图标。
    TitlebarTone::Light
}

/// 按标题栏明暗与交互/失焦状态生成与 Windows 10/11 原生按钮一致的配色。
pub(crate) fn resolve_palette(tone: TitlebarTone, state: PinVisualState) -> PinPalette {
    // background 在常态采用 alpha=1 保持视觉全透明且完整命中鼠标，悬停与按下叠加原生微亮/微暗。
    let background = match (tone, state.interaction) {
        (_, PinInteraction::Normal) => Rgba {
            r: 0,
            g: 0,
            b: 0,
            a: 1,
        },
        (TitlebarTone::Light, PinInteraction::Hovered) => Rgba {
            r: 0,
            g: 0,
            b: 0,
            a: 15,
        },
        (TitlebarTone::Light, PinInteraction::Pressed) => Rgba {
            r: 0,
            g: 0,
            b: 0,
            a: 30,
        },
        (TitlebarTone::Dark, PinInteraction::Hovered) => Rgba {
            r: 255,
            g: 255,
            b: 255,
            a: 20,
        },
        (TitlebarTone::Dark, PinInteraction::Pressed) => Rgba {
            r: 255,
            g: 255,
            b: 255,
            a: 36,
        },
    };
    // dimmed 在失焦且未悬停/未按下时淡化图标至约 45% 不透明度；悬停即恢复清晰墨色。
    let dimmed = !state.active && state.interaction == PinInteraction::Normal;
    let ink = match tone {
        TitlebarTone::Light => Rgba {
            r: 0,
            g: 0,
            b: 0,
            a: if dimmed { 110 } else { 235 },
        },
        TitlebarTone::Dark => Rgba {
            r: 255,
            g: 255,
            b: 255,
            a: if dimmed { 115 } else { 242 },
        },
    };
    PinPalette { background, ink }
}
