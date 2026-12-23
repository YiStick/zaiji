// 用清理过的补丁信号和临时目录回放首窗检查，不读取真实账号日志或启动游戏。
use super::*;
use std::{
    io::Write,
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

// START / SUCCESS / RELOAD / ENGINE_CHECK / LOGIN 为本机已核对的日志格式，只保留阶段信号。
const START: &[u8] = b"[08:00:01.001] M [PatchCloud] start patch\r\n";
const SKIP: &[u8] = b"[08:00:01.002] M download res is zero, so skip\r\n";
const DOWNLOAD: &[u8] =
    b"[08:00:01.003]   [GAME] StaticPatcher download, finish!  total_task: 2, total_bytes: 200\r\n";
const SUCCESS: &[u8] =
    b"[08:00:01.004] M [PatchCloud] preload download finished, error_code: 0 ('no_error')\r\n";
const RELOAD: &[u8] = b"[08:00:01.005] M [PatchCloud] reload end\r\n";
const CLOSED: &[u8] = b"[08:00:01.006] M [PatchCloud] panel close first\r\n";
const ENGINE_CHECK: &[u8] =
    b"[08:00:01.007]   request url:https://g37.update.netease.com:443/pl/onmyoji2_win_engine_py3_r3.plist\r\n";
const LOGIN: &[u8] = b"[08:00:02.008] M [UIManager] openUI PCSDKLoginPanel\r\n";

// 并行测试使用递增序号区分目录，不依赖时钟精度。
static SEQUENCE: AtomicU64 = AtomicU64::new(0);

struct Fixture(PathBuf);

impl Fixture {
    // 每个夹具独占本次新建的日志目录。
    fn new() -> Self {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let path = std::env::temp_dir().join(format!(
            "zaiji-update-log-{}-{stamp}-{}",
            std::process::id(),
            SEQUENCE.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(path.join("Documents/log")).unwrap();
        Self(path)
    }

    // name 为当前测试的活动或历史日志名，返回可以逐条写入的文件。
    fn file(&self, name: &str) -> File {
        File::create(self.0.join("Documents/log").join(name)).unwrap()
    }
}

impl Drop for Fixture {
    // 只清理当前夹具创建的临时路径。
    fn drop(&mut self) {
        assert_eq!(self.0.parent(), Some(std::env::temp_dir().as_path()));
        assert!(
            self.0
                .file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("zaiji-update-log-")
        );
        fs::remove_dir_all(&self.0).unwrap();
    }
}

// 同一目录的旧成功记录和 _old 文件都不能解除本次首窗检查。
#[test]
fn old_results_do_not_admit_new_windows() {
    let fixture = Fixture::new();
    let mut old = fixture.file("log_inst1.txt");
    for line in [START, SKIP, SUCCESS, RELOAD, CLOSED, ENGINE_CHECK, LOGIN] {
        old.write_all(line).unwrap();
    }
    drop(old);
    let mut log = UpdateLog::capture(&fixture.0).unwrap();
    assert_eq!(log.poll().unwrap(), Progress::Checking);

    let mut archive = fixture.file("log_inst1_old_0.txt");
    for line in [
        START,
        DOWNLOAD,
        SUCCESS,
        RELOAD,
        CLOSED,
        ENGINE_CHECK,
        LOGIN,
    ] {
        archive.write_all(line).unwrap();
    }
    assert_eq!(log.poll().unwrap(), Progress::Checking);

    // 仅关闭 PatchCloud 界面还不能放行，须通过引擎检查进入登录界面。
    let mut live = fixture.file("log_inst3.txt");
    for line in [START, SKIP, SUCCESS, RELOAD, CLOSED, ENGINE_CHECK] {
        live.write_all(line).unwrap();
    }
    assert_eq!(log.poll().unwrap(), Progress::Checking);

    live.write_all(LOGIN).unwrap();
    assert_eq!(log.poll().unwrap(), Progress::Current);
}

// 补丁界面关闭后仍在检查引擎更新，只有进入登录界面才算完成本轮更新。
#[test]
fn update_waits_past_patch_panel_until_login_ui_opens() {
    let fixture = Fixture::new();
    let mut log = UpdateLog::capture(&fixture.0).unwrap();
    let mut live = fixture.file("log.txt");
    live.write_all(START).unwrap();
    assert_eq!(log.poll().unwrap(), Progress::Checking);
    for line in [DOWNLOAD, SUCCESS, RELOAD, CLOSED, ENGINE_CHECK] {
        live.write_all(line).unwrap();
    }
    assert_eq!(log.poll().unwrap(), Progress::Updating);
    live.write_all(&LOGIN[..LOGIN.len() - 1]).unwrap();
    assert_eq!(log.poll().unwrap(), Progress::Updating);
    live.write_all(b"\n").unwrap();
    assert_eq!(log.poll().unwrap(), Progress::Updated);
}

// 引擎自重启轮换旧日志并创建新 log.txt 后，即使轮换先于重置发生也能完整读取新日志。
#[test]
fn restart_handoff_picks_up_rotated_new_session_log() {
    let fixture = Fixture::new();
    let mut log = UpdateLog::capture(&fixture.0).unwrap();
    let mut first = fixture.file("log.txt");
    first
        .write_all(b"[07:42:45.992] M [CLIENT] Exe module file: onmyoji.exe\r\n")
        .unwrap();
    for line in [START, DOWNLOAD, SUCCESS, RELOAD, CLOSED, ENGINE_CHECK] {
        first.write_all(line).unwrap();
    }
    assert_eq!(log.poll().unwrap(), Progress::Updating);
    drop(first);

    // 模拟 Launch.exe 极快拉起新进程：新进程先轮换旧 log.txt 并写出完整启动日志。
    fs::rename(
        fixture.0.join("Documents/log/log.txt"),
        fixture.0.join("Documents/log/log_old_0.txt"),
    )
    .unwrap();
    let mut second = fixture.file("log.txt");
    second
        .write_all(b"[07:45:40.100] M [CLIENT] Exe module file: onmyoji.exe\r\n")
        .unwrap();
    for line in [START, SKIP, SUCCESS, RELOAD, CLOSED, ENGINE_CHECK, LOGIN] {
        second.write_all(line).unwrap();
    }
    drop(second);

    log.reset_for_restart().unwrap();
    assert_eq!(log.poll().unwrap(), Progress::Current);
}

// 失败结果在重载与界面记录出现前后都不得报告完成。
#[test]
fn failed_preload_does_not_count_as_an_update() {
    let mut progress = PatchProgress::default();
    for line in [
        START,
        DOWNLOAD,
        b"[08:00:01.004] M [PatchCloud] preload download finished, error_code: -3 ('failed')\n",
        RELOAD,
        CLOSED,
        LOGIN,
    ] {
        progress.observe(line);
    }
    assert_eq!(progress.progress(), Progress::Failed(-3));
}
