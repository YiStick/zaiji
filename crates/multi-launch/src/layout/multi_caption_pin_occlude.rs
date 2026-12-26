// 四重真遮挡判定：透明边框剥离、核心框定向内缩、异形区域过滤与有界预算（≤ 60ms）WM_NCHITTEST/WindowFromPoint 核验。
use crate::{multi_caption_pin_proc::PIN_CLASS_NAME, multi_window_caption::is_cloaked};
use std::time::{Duration, Instant};
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, POINT, RECT},
    Graphics::Gdi::{
        COMPLEXREGION, CreateRectRgn, DeleteObject, GetWindowRgn, HRGN, NULLREGION, PtInRegion,
        SIMPLEREGION,
    },
    UI::WindowsAndMessaging::{
        GA_ROOT, GW_HWNDPREV, GW_OWNER, GWL_EXSTYLE, GetAncestor, GetLayeredWindowAttributes,
        GetWindow, GetWindowLongW, GetWindowRect, HTNOWHERE, HTTRANSPARENT, IsIconic,
        IsWindowVisible, LWA_ALPHA, LWA_COLORKEY, SMTO_ABORTIFHUNG, SMTO_BLOCK,
        SendMessageTimeoutW, WM_NCHITTEST, WS_EX_LAYERED, WS_EX_TRANSPARENT, WindowFromPoint,
    },
};

#[path = "multi_caption_pin_occlude_geom.rs"]
mod geom;

/// Z 序向上遍历上限、单窗口命中测试超时及单轮遮挡检测累计最大等待预算（防挂起窗口拖慢线程）。
const MAX_OCCLUDE_WALK_STEPS: usize = 128;
const HITTEST_TIMEOUT_MS: u32 = 15;
const MAX_OCCLUDE_BUDGET: Duration = Duration::from_millis(60);

/// RAII 管理临时 Win32 区域句柄，确保每次异形窗区域查询零 GDI 泄漏。
struct TempRgn(HRGN);
impl Drop for TempRgn {
    fn drop(&mut self) {
        // SAFETY: self.0 由本模块 CreateRectRgn 创建且仅在此处释放一次。
        if !self.0.is_null() {
            unsafe { DeleteObject(self.0) };
        }
    }
}

/// 第一重快速过滤：跳过不可见、最小化、被遮蔽、穿透、每像素/色键/全透明分层窗及己方图钉浮层。
fn should_skip_fast(cur: HWND, owner: HWND, overlay: HWND) -> bool {
    if cur == overlay || is_cloaked(cur) {
        return true;
    }
    // SAFETY: 均为只读窗口属性查询，句柄失效时安全返回零或空句柄。
    unsafe {
        if IsWindowVisible(cur) == 0 || IsIconic(cur) != 0 || GetWindow(cur, GW_OWNER) == owner {
            return true;
        }
        let ex = GetWindowLongW(cur, GWL_EXSTYLE) as u32;
        if (ex & WS_EX_TRANSPARENT) != 0 {
            return true;
        }
        if (ex & WS_EX_LAYERED) != 0 {
            let (mut alpha, mut flags) = (255_u8, 0_u32);
            let ok =
                GetLayeredWindowAttributes(cur, std::ptr::null_mut(), &mut alpha, &mut flags) != 0;
            if !ok
                || ((flags & LWA_ALPHA) != 0 && alpha == 0)
                || ((flags & LWA_COLORKEY) != 0 && ((flags & LWA_ALPHA) == 0 || alpha < 255))
            {
                return true;
            }
        }
    }
    geom::window_class_name(cur) == PIN_CLASS_NAME
}

/// 第三重异形区域核验：若窗口设置了空区域或在交点 (px, py) 处镂空，则不构成真实遮挡。
fn is_excluded_by_region(cur: HWND, px: i32, py: i32) -> bool {
    // SAFETY: 临时区域由 TempRgn 自动释放，GetWindowRgn/GetWindowRect/PtInRegion 均为只读查询。
    unsafe {
        let rgn = TempRgn(CreateRectRgn(0, 0, 0, 0));
        if rgn.0.is_null() {
            return false;
        }
        match GetWindowRgn(cur, rgn.0) {
            NULLREGION => true,
            SIMPLEREGION | COMPLEXREGION => {
                let mut wr = RECT::default();
                GetWindowRect(cur, &mut wr) != 0
                    && PtInRegion(rgn.0, px - wr.left, py - wr.top) == 0
            }
            _ => false,
        }
    }
}

/// 第四重真点击核验：仅对命中的候选窗发 15ms 超时 WM_NCHITTEST，跳过主动声明透明的窗口。
fn is_hit_transparent_at(cur: HWND, px: i32, py: i32) -> bool {
    let lp = (((py as i16 as u16 as usize) << 16) | (px as i16 as u16 as usize)) as LPARAM;
    let mut hit = 0_usize;
    // SAFETY: SMTO_ABORTIFHUNG | SMTO_BLOCK + 15ms 超时避免挂起；仅读取命中测试返回值。
    let ok = unsafe {
        SendMessageTimeoutW(
            cur,
            WM_NCHITTEST,
            0,
            lp,
            SMTO_ABORTIFHUNG | SMTO_BLOCK,
            HITTEST_TIMEOUT_MS,
            &mut hit,
        )
    };
    ok != 0 && (hit as isize == HTTRANSPARENT as isize || hit as isize == HTNOWHERE as isize)
}

/// 检查 owner 上方是否存在实际不透明且真实拦截命中的窗口覆盖图钉核心框（累计等待 ≤ 60ms）。
pub(crate) fn find_occluder(owner: HWND, overlay: HWND, rect: &RECT) -> Option<HWND> {
    let core = geom::pin_core_rect(owner, rect)?;
    let budget_start = Instant::now();
    // SAFETY: IsWindowVisible 与 GetWindow(GW_HWNDPREV) 均为只读状态与 Z 序链查询。
    let (overlay_hidden, mut cur) =
        unsafe { (IsWindowVisible(overlay) == 0, GetWindow(owner, GW_HWNDPREV)) };
    for _ in 0..MAX_OCCLUDE_WALK_STEPS {
        if cur.is_null() {
            return None;
        }
        if !should_skip_fast(cur, owner, overlay)
            && let Some(bounds) = geom::opaque_window_rect(cur)
            && bounds.right - bounds.left > 1
            && bounds.bottom - bounds.top > 1
            && let Some((px, py)) = geom::intersection_center(&bounds, &core)
            && !is_excluded_by_region(cur, px, py)
        {
            if budget_start.elapsed() >= MAX_OCCLUDE_BUDGET {
                // 第三方窗口命中测试累计耗时已达上限，保守视为遮挡以避免阻塞图钉消息泵。
                return Some(cur);
            }
            if !is_hit_transparent_at(cur, px, py) {
                if overlay_hidden {
                    // SAFETY: WindowFromPoint 与 GetAncestor 为纯只读屏幕命中查询。
                    let reaches_owner = unsafe {
                        let hit = WindowFromPoint(POINT { x: px, y: py });
                        !hit.is_null() && (hit == owner || GetAncestor(hit, GA_ROOT) == owner)
                    };
                    if reaches_owner {
                        // SAFETY: cur 非空，跳过未真实阻挡主窗的候选句柄继续向上检查。
                        cur = unsafe { GetWindow(cur, GW_HWNDPREV) };
                        continue;
                    }
                }
                return Some(cur);
            }
        }
        // SAFETY: cur 非空，向上推进至前一个顶层窗口。
        cur = unsafe { GetWindow(cur, GW_HWNDPREV) };
    }
    None
}

/// 判断图钉核心框是否被主窗上方真实不透明窗口遮挡。
pub(crate) fn check_occluded(owner: HWND, overlay: HWND, rect: &RECT) -> bool {
    find_occluder(owner, overlay, rect).is_some()
}
