// 使用本测试进程创建的离屏原生窗口，验证事件驱动的自绘浮层跟随与原游戏图钉隐藏隔离。
use super::*;
use crate::{multi_caption_pin_rect::overlay_rect, multi_window_caption::query_owner_geometry};
use windows_sys::Win32::{
    Foundation::RECT,
    UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DestroyWindow, GetClientRect, GetWindowRect, IsIconic,
        IsWindowVisible, RegisterClassW, SW_MINIMIZE, SW_SHOWNOACTIVATE, SWP_NOACTIVATE,
        SWP_NOSIZE, SWP_NOZORDER, SetWindowPos, ShowWindow, WNDCLASSW, WS_CAPTION,
        WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_MINIMIZEBOX, WS_POPUP, WS_SYSMENU, WS_THICKFRAME,
        WS_VISIBLE,
    },
};

#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetModuleHandleW(name: *const u16) -> *mut std::ffi::c_void;
}

// 夹具窗口与同进程模拟原游戏图钉，由测试独占；_dpi 保证断言使用物理坐标。
pub(crate) struct Fixture {
    pub(crate) owner: HWND,
    pub(crate) pin: HWND,
    _dpi: crate::multi_layout::DpiScope,
}
impl Fixture {
    // 创建离屏、不激活的主窗口和 Win32Window0title 图钉，返回本夹具拥有的句柄。
    pub(crate) fn new() -> Self {
        static CLASS: OnceLock<()> = OnceLock::new();
        let class: Vec<u16> = "Win32Window0title\0".encode_utf16().collect();
        CLASS.get_or_init(|| {
            let description = WNDCLASSW {
                lpfnWndProc: Some(DefWindowProcW),
                lpszClassName: class.as_ptr(),
                hInstance: unsafe { GetModuleHandleW(std::ptr::null()) },
                ..Default::default()
            };
            assert_ne!(unsafe { RegisterClassW(&description) }, 0);
        });
        let _dpi = crate::multi_layout::DpiScope::new().unwrap();
        let native: Vec<u16> = "STATIC\0".encode_utf16().collect();
        // 为每个并发或对照夹具分配互不重叠的离屏槽位，避免相邻测试窗口互相覆盖触发遮挡隐藏。
        static NEXT_SLOT: std::sync::atomic::AtomicI32 = std::sync::atomic::AtomicI32::new(0);
        let slot = NEXT_SLOT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let origin_x = -28000 + (slot % 16) * 1100;
        let origin_y = -20000 - (slot / 16) * 700;
        let owner = unsafe {
            CreateWindowExW(
                WS_EX_NOACTIVATE,
                native.as_ptr(),
                std::ptr::null(),
                WS_CAPTION | WS_MINIMIZEBOX | WS_SYSMENU | WS_THICKFRAME | WS_VISIBLE,
                origin_x,
                origin_y,
                900,
                550,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null(),
            )
        };
        assert!(!owner.is_null());
        let pin = unsafe {
            CreateWindowExW(
                WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW,
                class.as_ptr(),
                std::ptr::null(),
                WS_POPUP | WS_VISIBLE,
                origin_x + 800,
                origin_y + 5,
                20,
                20,
                owner,
                std::ptr::null_mut(),
                GetModuleHandleW(std::ptr::null()),
                std::ptr::null(),
            )
        };
        assert!(!pin.is_null());
        Self { owner, pin, _dpi }
    }

    // 返回自绘浮层是否已显示在原生最小化按钮零间隙左侧且原游戏图钉已隐藏。
    pub(super) fn overlay_aligned(&self) -> bool {
        let Some(overlay) = overlay_for(self.owner) else {
            return false;
        };
        if unsafe { IsWindowVisible(overlay) == 0 || IsWindowVisible(self.pin) != 0 } {
            return false;
        }
        let Some(geom) = query_owner_geometry(self.owner) else {
            return false;
        };
        let Some(expected) = overlay_rect(
            &geom.outer,
            geom.visible.as_ref(),
            geom.buttons.as_ref(),
            geom.minimize.as_ref(),
        ) else {
            return false;
        };
        let mut actual = RECT::default();
        if unsafe { GetWindowRect(overlay, &mut actual) } == 0 {
            return false;
        }
        actual.left == expected.left
            && actual.top == expected.top
            && actual.right == expected.right
            && actual.bottom == expected.bottom
    }
}
impl Drop for Fixture {
    // 解除订阅并销毁本测试创建的窗口，避免跨测试残留。
    fn drop(&mut self) {
        untrack_sync(self.owner);
        unsafe {
            DestroyWindow(self.pin);
            DestroyWindow(self.owner);
        }
    }
}

// predicate 是实际窗口状态断言；在最多一秒内泵送夹具消息，让跨线程异步请求落地。
pub(crate) fn wait_for(mut predicate: impl FnMut() -> bool) {
    let began = Instant::now();
    let mut message = MSG::default();
    loop {
        while unsafe { PeekMessageW(&mut message, std::ptr::null_mut(), 0, 0, PM_REMOVE) } != 0 {
            unsafe {
                TranslateMessage(&message);
                DispatchMessageW(&message);
            }
        }
        if predicate() {
            return;
        }
        assert!(
            began.elapsed() < Duration::from_secs(1),
            "窗口事件未在一秒内同步"
        );
        std::thread::sleep(Duration::from_millis(2));
    }
}

// 验证首次跟踪、主窗移动和最小化还原都由自绘浮层精准跟随，且未受管窗口保持原样。
#[test]
fn follows_restore_and_location_events_without_overriding_untracked_windows() {
    let unrelated = Fixture::new();
    let fixture = Fixture::new();
    crate::multi_window_caption::track(fixture.owner);
    let (sender, receiver) = mpsc::channel();
    SENDER
        .get()
        .unwrap()
        .as_ref()
        .unwrap()
        .send(Request::Ready(fixture.owner as usize, sender))
        .unwrap();
    assert!(receiver.recv_timeout(Duration::from_secs(1)).unwrap());
    wait_for(|| fixture.overlay_aligned());
    assert!(overlay_for(unrelated.owner).is_none());
    assert_ne!(unsafe { IsWindowVisible(unrelated.pin) }, 0);

    // 移动受管主窗后，浮层应由事件驱动自动跟随新坐标，且原图钉保持隐藏。
    let mut moved_from = RECT::default();
    assert_ne!(unsafe { GetWindowRect(fixture.owner, &mut moved_from) }, 0);
    unsafe {
        SetWindowPos(
            fixture.owner,
            std::ptr::null_mut(),
            moved_from.left + 120,
            moved_from.top + 80,
            0,
            0,
            SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
        );
    }
    wait_for(|| fixture.overlay_aligned());
    assert!(overlay_for(unrelated.owner).is_none());

    // 最小化时浮层隐藏；还原且游戏重显原图钉后，浮层重新对齐且客户区尺寸保持不变。
    let mut before = RECT::default();
    unsafe {
        GetClientRect(fixture.owner, &mut before);
        ShowWindow(fixture.owner, SW_MINIMIZE);
    }
    assert_ne!(unsafe { IsIconic(fixture.owner) }, 0);
    let overlay = overlay_for(fixture.owner).unwrap();
    wait_for(|| unsafe { IsWindowVisible(overlay) == 0 });
    unsafe {
        ShowWindow(fixture.owner, SW_SHOWNOACTIVATE);
        ShowWindow(fixture.pin, SW_SHOWNOACTIVATE);
    }
    assert_eq!(unsafe { IsIconic(fixture.owner) }, 0);
    wait_for(|| fixture.overlay_aligned());
    let mut after = RECT::default();
    unsafe {
        GetClientRect(fixture.owner, &mut after);
    }
    assert_eq!((before.right, before.bottom), (after.right, after.bottom));
    assert!(overlay_for(unrelated.owner).is_none());
    assert_ne!(unsafe { IsWindowVisible(unrelated.pin) }, 0);
}
