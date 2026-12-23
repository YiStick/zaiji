// 验证批量窗口置前的标识去重、缺失统计、普通/置顶带 Z 序保持以及最小化与最大化处理。
use super::*;
use crate::{multi_caption_pin_zorder::is_topmost, multi_test_window::Fixture};
use std::{
    sync::Mutex,
    time::{Duration, Instant},
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GW_HWNDNEXT, GetWindow, HWND_TOP, IsZoomed, SW_HIDE, SW_MAXIMIZE, SW_MINIMIZE,
};

/// 串行化本模块内的 Win32 Z 序与窗口态测试，避免并发测试互相干扰离屏窗口前后顺序。
static WIN32_TEST_LOCK: Mutex<()> = Mutex::new(());

/// 等待离屏测试窗口的消息泵完成状态变更；超时返回假以便断言清晰暴露失败。
fn wait_until(predicate: impl Fn() -> bool) -> bool {
    // deadline 限定最长等待时间，避免异常窗口消息导致单测挂死。
    let deadline = Instant::now() + Duration::from_millis(600);
    while Instant::now() < deadline {
        if predicate() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(5));
    }
    predicate()
}

/// 沿 Win32 Z 序向下遍历，判断 upper 是否严格排在 lower 上方。
fn is_above(upper: HWND, lower: HWND) -> bool {
    // current 为当前扫描到的同级顶层窗口句柄。
    let mut current = upper;
    for _ in 0..4096 {
        // SAFETY: GetWindow(GW_HWNDNEXT) 仅执行只读 Z 序查询，句柄失效时返回空指针。
        current = unsafe { GetWindow(current, GW_HWNDNEXT) };
        if current.is_null() {
            return false;
        }
        if current == lower {
            return true;
        }
    }
    false
}

/// 调整测试窗口到指定 Z 序带顶部，供构造遮挡或置顶前置条件。
fn place_at_band_top(hwnd: HWND, topmost: bool) {
    let insert_after = if topmost { HWND_TOPMOST } else { HWND_TOP };
    // SAFETY: hwnd 为本测试独占创建的离屏窗口，仅在测试夹具生命周期内调用。
    let moved = unsafe { SetWindowPos(hwnd, insert_after, 0, 0, 0, 0, RAISE_WINDOW_FLAGS) };
    assert_ne!(moved, 0);
}

#[test]
fn dedupes_ids_counts_missing_and_serializes_camel_case() {
    let _guard = WIN32_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    // live 为可见测试窗，hidden 为显式隐藏的非最小化测试窗，应被计入 missing。
    let live = Fixture::new();
    let hidden = Fixture::new();
    // SAFETY: hidden.hwnd 由本测试独占创建；SW_HIDE 构造不可见且非最小化边界。
    unsafe { ShowWindow(hidden.hwnd, SW_HIDE) };
    assert!(wait_until(|| unsafe {
        IsWindowVisible(hidden.hwnd) == 0 && IsIconic(hidden.hwnd) == 0
    }));

    // resolved 仅包含 live 与 hidden，缺失标识和空白项应按去重后口径统计。
    let mut resolved = HashMap::new();
    resolved.insert("id-live".to_owned(), live.hwnd);
    resolved.insert("id-hidden".to_owned(), hidden.hwnd);

    let mut received_ids = Vec::new();
    let result = bring_resolved_instances(
        vec![
            "".into(),
            "   ".into(),
            "id-live".into(),
            " id-live ".into(),
            "id-missing".into(),
            "id-missing".into(),
            "id-hidden".into(),
        ],
        |unique_ids| {
            received_ids = unique_ids.to_vec();
            Ok(resolved)
        },
    )
    .unwrap();

    assert_eq!(received_ids, vec!["id-live", "id-missing", "id-hidden"]);
    assert_eq!(
        result,
        BringToFrontResult {
            brought: 1,
            restored: 0,
            missing: 2,
        }
    );
    assert_eq!(
        serde_json::to_value(result).unwrap(),
        serde_json::json!({ "brought": 1, "restored": 0, "missing": 2 })
    );
}

#[test]
fn state_lookup_counts_unregistered_uuids_as_missing_and_rejects_invalid_id() {
    let state = LaunchState::default();
    let id_a = "11111111-1111-1111-1111-111111111111".to_owned();
    let id_b = "22222222-2222-2222-2222-222222222222".to_owned();

    // 空列表与纯空白直接返回零计数，不触发无效标识错误。
    assert_eq!(
        bring_instances_to_front(vec!["".into(), "  ".into()], &state).unwrap(),
        BringToFrontResult::default()
    );
    // 未登记的合法 UUID 去重后计入 missing。
    assert_eq!(
        bring_instances_to_front(vec![id_a.clone(), id_a, id_b], &state).unwrap(),
        BringToFrontResult {
            brought: 0,
            restored: 0,
            missing: 2,
        }
    );
    // 非法格式标识保持与 instance_status 一致的显式错误路径。
    assert!(bring_instances_to_front(vec!["../invalid".into()], &state).is_err());
}

#[test]
fn raises_non_topmost_group_above_cover_preserving_order_without_topmost() {
    let _guard = WIN32_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    // first 与 second 为方案目标窗，cover 为挡在两者前方的同级普通窗口。
    let first = Fixture::new();
    let second = Fixture::new();
    let cover = Fixture::new();
    place_at_band_top(first.hwnd, false);
    place_at_band_top(second.hwnd, false);
    place_at_band_top(cover.hwnd, false);
    assert!(is_above(cover.hwnd, first.hwnd));
    assert!(is_above(cover.hwnd, second.hwnd));

    let result = bring_windows_to_front(&[first.hwnd, second.hwnd]);
    assert_eq!(
        result,
        BringToFrontResult {
            brought: 2,
            restored: 0,
            missing: 0,
        }
    );
    assert!(!is_topmost(first.hwnd));
    assert!(!is_topmost(second.hwnd));
    assert!(is_above(first.hwnd, second.hwnd));
    assert!(is_above(second.hwnd, cover.hwnd));
}

#[test]
fn preserves_existing_topmost_style_and_raises_within_topmost_band() {
    let _guard = WIN32_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    // pinned 为用户已置顶窗口，cover_topmost 遮挡在 pinned 上方，normal 保持普通带。
    let pinned = Fixture::new();
    let cover_topmost = Fixture::new();
    let normal = Fixture::new();
    place_at_band_top(pinned.hwnd, true);
    place_at_band_top(cover_topmost.hwnd, true);
    assert!(is_topmost(pinned.hwnd));
    assert!(!is_topmost(normal.hwnd));
    assert!(is_above(cover_topmost.hwnd, pinned.hwnd));

    let result = bring_windows_to_front(&[pinned.hwnd, normal.hwnd]);
    assert_eq!(
        result,
        BringToFrontResult {
            brought: 2,
            restored: 0,
            missing: 0,
        }
    );
    assert!(is_topmost(pinned.hwnd));
    assert!(!is_topmost(normal.hwnd));
    assert!(is_above(pinned.hwnd, cover_topmost.hwnd));
    assert!(is_above(pinned.hwnd, normal.hwnd));
}

#[test]
fn restores_minimized_window_and_keeps_maximized_window_maximized() {
    let _guard = WIN32_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    // minimized 用于验证最小化恢复计数与状态，maximized 用于验证不破坏已最大化态。
    let minimized = Fixture::new();
    let maximized = Fixture::new();
    // SAFETY: 两个句柄均由本测试独占创建与销毁。
    unsafe {
        ShowWindow(minimized.hwnd, SW_MINIMIZE);
        ShowWindow(maximized.hwnd, SW_MAXIMIZE);
    }
    assert!(wait_until(|| unsafe {
        IsIconic(minimized.hwnd) != 0 && IsZoomed(maximized.hwnd) != 0
    }));

    let result = bring_windows_to_front(&[minimized.hwnd, maximized.hwnd]);
    assert_eq!(
        result,
        BringToFrontResult {
            brought: 2,
            restored: 1,
            missing: 0,
        }
    );
    assert!(wait_until(|| unsafe { IsIconic(minimized.hwnd) == 0 }));
    assert_ne!(unsafe { IsZoomed(maximized.hwnd) }, 0);
    assert!(!is_topmost(minimized.hwnd));
    assert!(!is_topmost(maximized.hwnd));
}
