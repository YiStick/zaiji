// 使用独立中文临时目录验证读取组件复用、更新及并发发布，不连接游戏。
use super::*;
use std::{os::windows::fs::OpenOptionsExt, sync::Barrier, thread};
use windows_sys::Win32::Storage::FileSystem::FILE_SHARE_READ;

// 测试各自拥有来源、运行目录和专用父目录。
struct Fixture {
    // root 仅供本轮测试清理；source 模拟包内 DLL；runtime 模拟本机应用运行目录。
    root: PathBuf,
    source: PathBuf,
    runtime: PathBuf,
}

impl Fixture {
    // 创建空的隔离目录，并写入不含真实游戏或账号数据的替身组件。
    fn new() -> Self {
        // sequence 只区分测试进程内的目录，和产物内容无关。
        let sequence = TEMPORARY_SEQUENCE.fetch_add(1, Ordering::Relaxed);
        let root = std::env::temp_dir().join(format!(
            "崽记 读取副本测试-{}-{sequence}",
            std::process::id()
        ));
        fs::create_dir(&root).unwrap();
        // 路径及库名模拟正常安装目录，可以含中文和空格。
        let source = root.join("zaiji_live_agent_v1.dll");
        let runtime = root.join("运行 组件");
        fs::write(&source, b"first build").unwrap();
        Self {
            root,
            source,
            runtime,
        }
    }
}

impl Drop for Fixture {
    // 仅清理本测试创建的文件及已空目录。
    fn drop(&mut self) {
        if let Ok(entries) = fs::read_dir(&self.runtime) {
            for entry in entries {
                fs::remove_file(entry.unwrap().path()).unwrap();
            }
            fs::remove_dir(&self.runtime).unwrap();
        }
        fs::remove_file(&self.source).unwrap();
        fs::remove_dir(&self.root).unwrap();
    }
}

#[test]
fn installed_file_updates_while_previous_runtime_copy_is_locked() {
    // current 为旧版运行副本，locked 模拟游戏只允许共享读取的状态。
    let fixture = Fixture::new();
    let current = stage(&fixture.runtime, &fixture.source).unwrap();
    let locked = OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ)
        .open(&current)
        .unwrap();
    assert_eq!(current, stage(&fixture.runtime, &fixture.source).unwrap());
    assert!(OpenOptions::new().write(true).open(&current).is_err());
    fs::write(&fixture.source, b"updated build").unwrap();

    // updated 占用独立文件名；旧进程继续看到未修改的运行副本。
    let updated = stage(&fixture.runtime, &fixture.source).unwrap();
    assert_ne!(current.file_name(), updated.file_name());
    assert_eq!(fs::read(&current).unwrap(), b"first build");
    assert_eq!(fs::read(&updated).unwrap(), b"updated build");
    drop(locked);
}

#[test]
fn concurrent_reads_share_one_complete_copy() {
    // barrier 让两个读取任务同时准备首次副本。
    let fixture = Fixture::new();
    let barrier = Barrier::new(2);
    thread::scope(|scope| {
        // run 只读取本次替身组件。
        let run = || {
            barrier.wait();
            stage(&fixture.runtime, &fixture.source).unwrap()
        };
        // first 和 second 是并行任务返回的实际 DLL 路径。
        let first = scope.spawn(run);
        let second = scope.spawn(run);
        assert_eq!(first.join().unwrap(), second.join().unwrap());
    });
    assert_eq!(fs::read_dir(&fixture.runtime).unwrap().count(), 1);
}

#[test]
fn corrupt_copy_is_rejected() {
    // current 模拟上次写入后被外部改坏的运行文件。
    let fixture = Fixture::new();
    let current = stage(&fixture.runtime, &fixture.source).unwrap();
    fs::write(&current, b"different data").unwrap();
    assert_eq!(
        stage(&fixture.runtime, &fixture.source).unwrap_err().kind(),
        ErrorKind::InvalidData
    );
}
