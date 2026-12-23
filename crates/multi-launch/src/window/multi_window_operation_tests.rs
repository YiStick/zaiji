// 只测试自己的互斥对象，证明竞争立即退出、不同窗口不互锁且错误退出可以重试。
use super::WindowOperation;
use std::{sync::mpsc, thread};

#[test]
fn rejects_a_competing_operation_and_releases_ownership_after_errors() {
    let name = format!("Local\\Zaiji-operation-test-{}", std::process::id());
    let guard = WindowOperation::named(&name).unwrap();
    let competing = name.clone();
    let worker = thread::spawn(move || {
        assert!(WindowOperation::named(&competing).is_err());
        assert!(WindowOperation::named(&format!("{competing}-other")).is_ok());
    });
    worker.join().unwrap();
    drop(guard);
    let (sender, receiver) = mpsc::channel();
    let worker = thread::spawn(move || {
        // result 模拟中途报错，RAII 必须在函数返回时释放占用。
        let result = (|| {
            let _guard = WindowOperation::named(&name)?;
            Err::<(), _>("fixture error".to_owned())
        })();
        assert!(result.is_err());
        sender.send(WindowOperation::named(&name).is_ok()).unwrap();
    });
    assert!(receiver.recv().unwrap());
    worker.join().unwrap();
}
