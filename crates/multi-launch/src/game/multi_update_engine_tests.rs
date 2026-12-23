// 用隔离临时目录测试 bin_patch 待应用判定与引擎基线变化检测，不访问真实游戏或进程。
use super::*;
use std::{
    sync::atomic::{AtomicU64, Ordering},
    time::UNIX_EPOCH,
};

// 并发测试使用独立序号构造临时目录。
static SEQUENCE: AtomicU64 = AtomicU64::new(0);

struct Fixture {
    // 伪造的官方安装目录和首窗实例目录。
    root: PathBuf,
    instance: PathBuf,
}

impl Fixture {
    fn new() -> Self {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!(
            "zaiji-update-engine-{}-{stamp}-{}",
            std::process::id(),
            SEQUENCE.fetch_add(1, Ordering::Relaxed)
        ));
        let instance = root.join("instance");
        fs::create_dir_all(root.join("bin")).unwrap();
        fs::create_dir_all(root.join("bin_patch")).unwrap();
        fs::create_dir_all(&instance).unwrap();
        fs::write(root.join("bin/onmyoji.exe"), b"old-engine").unwrap();
        fs::write(root.join("bin/bin_version"), b"2475800").unwrap();
        fs::write(root.join("bin/hash_version"), b"nx3_old").unwrap();
        Self { root, instance }
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        assert_eq!(self.root.parent(), Some(std::env::temp_dir().as_path()));
        assert!(
            self.root
                .file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("zaiji-update-engine-")
        );
        fs::remove_dir_all(&self.root).unwrap();
    }
}

// 区分空目录、部分下载、强制触发文件、待拷贝新版本以及手动拷贝后的已应用残留。
#[test]
fn detects_pending_bin_patch_states_accurately() {
    let fixture = Fixture::new();
    assert!(!has_pending_bin_patch(&fixture.root).unwrap());

    // 下载中只有 DLL，尚未写 bin_version，须判定为待更新。
    fs::write(fixture.root.join("bin_patch/UniWER.dll"), b"dll").unwrap();
    assert!(has_pending_bin_patch(&fixture.root).unwrap());

    // 写入高于本地的 bin_version，须判定为待应用。
    fs::write(fixture.root.join("bin_patch/bin_version"), b"2475866").unwrap();
    assert!(has_pending_bin_patch(&fixture.root).unwrap());

    // 用户手动复制（而非移动）到 bin 后版本号一致且无 yys 触发文件，不应永久误报。
    fs::write(fixture.root.join("bin/bin_version"), b"2475866").unwrap();
    assert!(!has_pending_bin_patch(&fixture.root).unwrap());

    // 存在 yys 触发文件时，即使版本号相同仍视为待拷贝。
    fs::write(fixture.root.join("bin_patch/yys"), b"1").unwrap();
    assert!(has_pending_bin_patch(&fixture.root).unwrap());
}

// 引擎基线能识别 bin 目录更新和 bin_patch 在本次启动后新写入的活动。
#[test]
fn baseline_detects_engine_and_patch_directory_changes() {
    let fixture = Fixture::new();
    // 预先放置一份同版本残留文件，验证基线仍可捕捉到后续新增下载。
    fs::write(fixture.root.join("bin_patch/bin_version"), b"2475800").unwrap();
    let baseline = EngineBaseline::capture(&fixture.root, &fixture.instance).unwrap();
    assert!(!baseline.has_changed().unwrap());
    assert!(!baseline.has_patch_activity().unwrap());

    fs::write(fixture.root.join("bin_patch/OrbitSDK.dll"), b"new-dll").unwrap();
    assert!(baseline.has_patch_activity().unwrap());

    fs::write(fixture.root.join("bin/bin_version"), b"2475866").unwrap();
    assert!(baseline.has_changed().unwrap());
}
