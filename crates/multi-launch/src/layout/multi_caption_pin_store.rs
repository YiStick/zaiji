// 维护单个受管主窗对应的自绘标题栏图钉浮层状态、脏绘判定与隐藏原图钉记录。
use crate::{
    multi_caption_pin_render::{PinRenderSpec, render_pin_bitmap},
    multi_caption_pin_theme::{PinInteraction, PinVisualState, TitlebarTone, resolve_palette},
    multi_caption_pin_window::DragState,
    multi_caption_pin_zorder::is_topmost,
};
use std::{cell::RefCell, collections::HashMap};
use windows_sys::Win32::Foundation::{HWND, RECT};

// 单个主窗口最多记录的已隐藏游戏图钉句柄数，防止异常窗口无限追加。
const MAX_HIDDEN_PINS: usize = 8;

thread_local! {
    // 仅由消息线程独占的主窗句柄值到浮层状态的映射，避免跨线程共享裸窗口句柄。
    pub(crate) static OVERLAYS: RefCell<HashMap<usize, PinOverlay>> = RefCell::new(HashMap::new());
}

/// 单个受管主窗对应的 ZaijiCaptionPin 浮层状态与原游戏图钉恢复记录。
pub(crate) struct PinOverlay {
    /// 所属游戏主窗口句柄（不建立跨进程 GWLP_HWNDPARENT 归属）。
    pub(crate) owner: HWND,
    /// 本进程拥有的分层图钉浮层句柄。
    pub(crate) overlay: HWND,
    /// 浮层最近一次同步的物理屏幕矩形。
    pub(crate) rect: RECT,
    /// 所属主窗当前物理 DPI。
    pub(crate) dpi: u32,
    /// 所属主窗当前是否处于置顶态。
    pub(crate) pinned: bool,
    /// 所属主窗当前是否为前景激活窗口。
    pub(crate) active: bool,
    /// 所属主窗标题栏明暗基调。
    pub(crate) tone: TitlebarTone,
    /// 鼠标是否正悬停在浮层矩形内。
    pub(crate) hovered: bool,
    /// 鼠标左键是否在浮层上按下并处于捕获状态。
    pub(crate) pressed: bool,
    /// 左键按住期间指针是否仍位于浮层矩形内。
    pub(crate) pressed_inside: bool,
    /// 浮层当前是否处于显示状态。
    pub(crate) visible: bool,
    /// 主窗移动/缩放与拖动隐藏状态机。
    pub(crate) drag: DragState,
    /// 点击失焦未置顶主窗图钉前的前景窗口，用于拖出取消点击时归还焦点避免滞留浮层。
    pub(crate) prev_foreground: HWND,
    /// 上一次成功提交给 UpdateLayeredWindow 的几何与绘制规格，用于跳过无变化重绘。
    last_rendered: Option<([i32; 4], PinRenderSpec)>,
    /// 本客户端隐藏过的原游戏 Win32Window0title 浮窗，清理或退出时逐一恢复。
    hidden_game_pins: Vec<HWND>,
}

impl PinOverlay {
    /// 基于已创建的浮层句柄初始化状态；创建后默认隐藏，首帧绘制完成后再显示。
    pub(crate) fn new(owner: HWND, overlay: HWND) -> Self {
        Self {
            owner,
            overlay,
            rect: RECT::default(),
            dpi: 96,
            pinned: is_topmost(owner),
            active: false,
            tone: TitlebarTone::Light,
            hovered: false,
            pressed: false,
            pressed_inside: false,
            visible: false,
            drag: DragState::default(),
            prev_foreground: std::ptr::null_mut(),
            last_rendered: None,
            hidden_game_pins: Vec::new(),
        }
    }

    /// 返回当前按钮矩形的物理像素宽高。
    pub(crate) fn size(&self) -> (i32, i32) {
        (
            self.rect.right - self.rect.left,
            self.rect.bottom - self.rect.top,
        )
    }

    /// 根据悬停、按下与按住期间指针位置推导当前视觉交互状态（按住拖出按钮外时恢复常态）。
    pub(crate) fn interaction(&self) -> PinInteraction {
        match (self.pressed, self.pressed_inside, self.hovered) {
            (true, true, _) => PinInteraction::Pressed,
            (true, false, _) => PinInteraction::Normal,
            (false, _, true) => PinInteraction::Hovered,
            (false, _, false) => PinInteraction::Normal,
        }
    }

    /// 构造当前状态对应的位图绘制规格；尺寸尚未就绪时返回 None。
    pub(crate) fn render_spec(&self) -> Option<PinRenderSpec> {
        let (width, height) = self.size();
        if width <= 0 || height <= 0 {
            return None;
        }
        let state = PinVisualState {
            pinned: self.pinned,
            active: self.active,
            interaction: self.interaction(),
        };
        Some(PinRenderSpec {
            width,
            height,
            dpi: self.dpi.max(96),
            pinned: self.pinned,
            palette: resolve_palette(self.tone, state),
        })
    }

    /// 若几何或视觉状态发生变化，重新生成预乘 BGRA 像素缓冲并返回待提交信息。
    pub(crate) fn prepare_paint(&mut self) -> Option<(HWND, RECT, Vec<u8>)> {
        let spec = self.render_spec()?;
        let rect_key = [
            self.rect.left,
            self.rect.top,
            self.rect.right,
            self.rect.bottom,
        ];
        if self.last_rendered == Some((rect_key, spec)) {
            return None;
        }
        let pixels = render_pin_bitmap(&spec);
        self.last_rendered = Some((rect_key, spec));
        Some((self.overlay, self.rect, pixels))
    }

    /// 处理鼠标移动：更新悬停与按住拖出状态，返回是否需新注册 TrackMouseEvent(TME_LEAVE)。
    pub(crate) fn on_mouse_move(&mut self, inside: bool) -> bool {
        let was_hovered = self.hovered;
        self.hovered = inside;
        if self.pressed {
            self.pressed_inside = inside;
            false
        } else {
            inside && !was_hovered
        }
    }

    /// 处理左键释放：先复位按下态（防同步 WM_CAPTURECHANGED 误清悬停），返回 (是否切换置顶, 是否续订离开)。
    pub(crate) fn on_lbutton_up(&mut self, inside: bool) -> (bool, bool) {
        let was_pressed = self.pressed;
        self.pressed = false;
        self.pressed_inside = false;
        self.hovered = inside;
        (was_pressed && inside, inside)
    }

    /// 处理被动丢失鼠标捕获：仅在原本处于按下态时复位全部交互态并返回 true。
    pub(crate) fn on_capture_lost(&mut self) -> bool {
        if !self.pressed {
            return false;
        }
        self.pressed = false;
        self.pressed_inside = false;
        self.hovered = false;
        true
    }

    /// 隐藏浮层并重置指针交互状态，返回需要执行 ShowWindow(SW_HIDE) 的句柄。
    pub(crate) fn take_hide(&mut self) -> Option<HWND> {
        self.hovered = false;
        self.pressed = false;
        self.pressed_inside = false;
        std::mem::replace(&mut self.visible, false).then_some(self.overlay)
    }

    /// 记录被隐藏的原游戏图钉句柄（去重并限制上限），供退出或取消跟踪时恢复。
    pub(crate) fn record_hidden_pin(&mut self, pin: HWND) {
        if !self.hidden_game_pins.contains(&pin) && self.hidden_game_pins.len() < MAX_HIDDEN_PINS {
            self.hidden_game_pins.push(pin);
        }
    }

    /// 取出浮层句柄与所有已记录的原游戏图钉句柄，用于脱离借用后安全销毁和恢复。
    pub(crate) fn take_cleanup(&mut self) -> (HWND, HWND, Vec<HWND>) {
        self.visible = false;
        (
            self.owner,
            self.overlay,
            std::mem::take(&mut self.hidden_game_pins),
        )
    }
}

/// 获取测试用非阻塞浮层句柄镜像表的全局锁引用。
#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
fn test_overlay_mirror() -> &'static std::sync::Mutex<HashMap<usize, usize>> {
    static MIRROR: std::sync::OnceLock<std::sync::Mutex<HashMap<usize, usize>>> =
        std::sync::OnceLock::new();
    MIRROR.get_or_init(Default::default)
}

/// 测试辅助：同步更新主窗到浮层句柄的非阻塞只读镜像，避免跨线程查询阻塞测试消息泵。
#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
pub(crate) fn record_test_overlay(owner: usize, overlay: Option<usize>) {
    if let Ok(mut map) = test_overlay_mirror().lock() {
        if let Some(hwnd) = overlay {
            map.insert(owner, hwnd);
        } else {
            map.remove(&owner);
        }
    }
}

/// 测试辅助：清空全部浮层镜像记录。
#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
pub(crate) fn clear_test_overlays() {
    if let Ok(mut map) = test_overlay_mirror().lock() {
        map.clear();
    }
}

/// 测试辅助：非阻塞查询指定受管主窗当前对应的浮层句柄。
#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
pub(crate) fn overlay_hwnd_for(owner: usize) -> Option<usize> {
    test_overlay_mirror()
        .lock()
        .ok()
        .and_then(|map| map.get(&owner).copied())
}
