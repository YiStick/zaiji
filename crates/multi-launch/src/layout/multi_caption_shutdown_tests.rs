//! 隔离验证标题栏事件泵的非终态 `ClearAll`、终态 `Shutdown` 门闩排空以及入队/受理双级迟到拦截（零污染全局门闩）。

use super::*;

/// 验证门闩开启前正常入队、`ClearAll` 清理后仍可重挂、以及终态 `Shutdown` 后入队与受理双级硬阻断。
#[test]
fn isolated_latch_supports_clear_all_then_blocks_enqueue_and_accept_after_shutdown() {
    let latch = AtomicBool::new(false);
    let (tx, rx) = mpsc::sync_channel(8);

    // 1. 正向放行：门闩闭合前，入队正常成功；ClearAll 排空积压但不锁死门闩，后续仍允许重新入队。
    assert!(try_enqueue_with_latch(&latch, &tx, 0x1234, 999_999, true));
    let (clear_tx, clear_rx) = mpsc::channel();
    tx.send(Request::ClearAll(clear_tx)).unwrap();
    let first = rx.recv().unwrap();
    accept_with_latch(first, &rx, &latch);
    let second = rx.recv().unwrap();
    accept_with_latch(second, &rx, &latch);
    assert!(!latch.load(Ordering::SeqCst));
    assert!(clear_rx.try_recv().is_ok());
    assert!(try_enqueue_with_latch(&latch, &tx, 0x5678, 999_999, false));
    let _ = rx.try_recv();

    // 2. 终态停机：Shutdown 闭合门闩并一次性排空同批积压的 Track 请求。
    let (ack_tx, ack_rx) = mpsc::channel();
    tx.send(Request::Shutdown(ack_tx)).unwrap();
    assert!(try_enqueue_with_latch(&latch, &tx, 0x1234, 999_999, true));
    let stop_req = rx.recv().unwrap();
    accept_with_latch(stop_req, &rx, &latch);
    assert!(latch.load(Ordering::SeqCst));
    assert!(ack_rx.try_recv().is_ok());
    assert!(rx.try_recv().is_err());

    // 3. 反向阻断：门闩闭合后，入队（track/refresh）与受理双双拒绝迟到请求，且不污染全局 SHUTTING_DOWN。
    assert!(!try_enqueue_with_latch(&latch, &tx, 0x1234, 999_999, true));
    assert!(rx.try_recv().is_err());
    accept_with_latch(Request::Track(0x1234, 999_999, true), &rx, &latch);
    let has_due = SCHEDULE.with(|s| {
        !s.borrow_mut()
            .take_due(Instant::now() + Duration::from_secs(5), |_| false)
            .is_empty()
    });
    assert!(!has_due);
    assert!(!SHUTTING_DOWN.load(Ordering::SeqCst));
}
