// 验证原生限流不会超过许可数，等待进程退出可撤销，异常返回不会遗留许可。
use super::*;
use std::sync::{
    Arc, Barrier,
    atomic::{AtomicUsize, Ordering},
};

#[test]
fn initialization_limits_parallel_work_and_releases_every_permit() {
    for limit in [2, 4, 8] {
        // gate按生产配置限流，barrier让所有工作线程同时竞争，peak记录真实并行数。
        let gate = Arc::new(InitializationGate::new(limit));
        let barrier = Arc::new(Barrier::new(17));
        let active = Arc::new(AtomicUsize::new(0));
        let peak = Arc::new(AtomicUsize::new(0));
        let workers: Vec<_> = (0..16)
            .map(|_| {
                let (gate, barrier, active, peak) =
                    (gate.clone(), barrier.clone(), active.clone(), peak.clone());
                std::thread::spawn(move || {
                    barrier.wait();
                    let _permit = gate.acquire(|| Ok(true)).unwrap();
                    let count = active.fetch_add(1, Ordering::SeqCst) + 1;
                    peak.fetch_max(count, Ordering::SeqCst);
                    std::thread::sleep(Duration::from_millis(15));
                    active.fetch_sub(1, Ordering::SeqCst);
                })
            })
            .collect();
        barrier.wait();
        for worker in workers {
            worker.join().unwrap();
        }
        assert!(peak.load(Ordering::SeqCst) <= limit);
        assert!(peak.load(Ordering::SeqCst) > 1);
        assert_eq!(gate.state.lock().unwrap().active, 0);
        assert!(gate.state.lock().unwrap().queue.is_empty());
    }
}

#[test]
fn a_dead_waiter_is_removed_and_does_not_block_the_next_window() {
    let gate = Arc::new(InitializationGate::new(1));
    let held = gate.acquire(|| Ok(true)).unwrap();
    let waiting = gate.clone();
    let worker = std::thread::spawn(move || waiting.acquire(|| Ok(false)).is_err());
    assert!(worker.join().unwrap());
    assert!(gate.state.lock().unwrap().queue.is_empty());
    drop(held);
    assert!(gate.acquire(|| Ok(true)).is_ok());
}

#[test]
fn wakes_without_timeout_stall_and_cleans_up_ticket_if_live_check_panics() {
    let gate = Arc::new(InitializationGate::new(1));
    let held = gate.acquire(|| Ok(true)).unwrap();
    let in_live = Arc::new(Barrier::new(2));
    let live_released = Arc::new(Barrier::new(2));

    // 1. 在 waiter 执行锁外 `live()` 期间释放前一许可，重获锁后应立即放行而不睡满 250ms。
    let (g1, b_enter, b_exit) = (gate.clone(), in_live.clone(), live_released.clone());
    let began = Instant::now();
    let waiter = std::thread::spawn(move || {
        let _p = g1
            .acquire(|| {
                b_enter.wait();
                b_exit.wait();
                Ok(true)
            })
            .unwrap();
    });
    in_live.wait();
    drop(held);
    live_released.wait();
    waiter.join().unwrap();
    assert!(began.elapsed() < Duration::from_millis(150));

    // 2. 若 `live()` 回调意外 panic，RAII 票号守卫必须移除排队项，绝不死锁后续窗口。
    let held2 = gate.acquire(|| Ok(true)).unwrap();
    let g2 = gate.clone();
    let panicked = std::thread::spawn(move || {
        let _ = g2.acquire(|| -> Result<bool, String> { panic!("simulated live panic") });
    });
    assert!(panicked.join().is_err());
    assert!(gate.state.lock().unwrap().queue.is_empty());
    drop(held2);
    assert!(gate.acquire(|| Ok(true)).is_ok());
}
