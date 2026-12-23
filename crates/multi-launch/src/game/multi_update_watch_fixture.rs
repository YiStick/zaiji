// 为两阶段更新测试提供临时日志夹具和按步推进的受控监视器，不访问真实进程。
use super::super::UpdateMonitor;
use crate::multi_account_process::AccountProcess;
use std::{
    fs::{self, File},
    io::Write,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

// 与真实游戏一致的日志片段，用于回放资源热更与引擎检查。
pub(super) const START: &[u8] = b"[07:42:53.001] M [PatchCloud] start patch\r\n";
pub(super) const SKIP: &[u8] = b"[07:42:53.002] M download res is zero, so skip\r\n";
pub(super) const DOWNLOAD: &[u8] =
    b"[07:42:54.003]   [GAME] StaticPatcher download, finish!  total_task: 2, total_bytes: 200\r\n";
pub(super) const SUCCESS: &[u8] =
    b"[07:43:09.303] M [PatchCloud] preload download finished, error_code: 0 ('no_error')\r\n";
pub(super) const RELOAD: &[u8] = b"[07:43:09.662] M [PatchCloud] reload end\r\n";
pub(super) const CLOSED: &[u8] = b"[07:43:09.666] M [PatchCloud] panel close first\r\n";
pub(super) const ENGINE_PLIST: &[u8] =
    b"[07:43:09.675]   request url:https://g37.update.netease.com:443/pl/onmyoji2_win_engine_py3_r3.plist\r\n";
pub(super) const LOGIN: &[u8] = b"[07:49:37.157] M [UIManager] openUI PCSDKLoginPanel\r\n";

static SEQUENCE: AtomicU64 = AtomicU64::new(0);

// 仅拥有临时日志目录的测试夹具。
pub(super) struct LogFixture(pub(super) PathBuf);

impl LogFixture {
    pub(super) fn new() -> Self {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let path = std::env::temp_dir().join(format!(
            "zaiji-watch-update-{}-{stamp}-{}",
            std::process::id(),
            SEQUENCE.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(path.join("Documents/log")).unwrap();
        Self(path)
    }

    pub(super) fn write_log(&self, name: &str, lines: &[&[u8]]) {
        let mut file = File::create(self.0.join("Documents/log").join(name)).unwrap();
        for line in lines {
            file.write_all(line).unwrap();
        }
    }
}

impl Drop for LogFixture {
    fn drop(&mut self) {
        assert_eq!(self.0.parent(), Some(std::env::temp_dir().as_path()));
        fs::remove_dir_all(&self.0).unwrap();
    }
}

// 构造受控进程身份，不触发系统进程查询。
pub(super) fn fake_process(pid: u32, created: u64) -> AccountProcess {
    AccountProcess {
        pid,
        created,
        image: r"C:\Games\Onmyoji\bin\onmyoji.exe".into(),
        window_id: "11111111-1111-4111-8111-111111111111".into(),
    }
}

// 离线监视器的可变状态，便于按轮询步数推进两阶段更新。
#[derive(Default)]
pub(super) struct ScriptedState {
    pub(super) step: usize,
    pub(super) running_pid: Option<u32>,
    pub(super) patch_activity: bool,
    pub(super) pending_patch: bool,
    pub(super) engine_changed: bool,
    pub(super) launcher_running: bool,
    pub(super) restarted: Option<AccountProcess>,
}

// 按轮询步数驱动状态演进的离线监视器。
pub(super) struct ScriptedMonitor<F> {
    pub(super) state: ScriptedState,
    pub(super) advance: F,
}

impl<F: FnMut(&mut ScriptedState)> UpdateMonitor for ScriptedMonitor<F> {
    fn is_running(&mut self, process: &AccountProcess) -> Result<bool, String> {
        Ok(self.state.running_pid == Some(process.pid))
    }
    fn has_patch_activity(&mut self) -> Result<bool, String> {
        Ok(self.state.patch_activity)
    }
    fn has_pending_patch(&mut self) -> Result<bool, String> {
        Ok(self.state.pending_patch)
    }
    fn has_engine_changed(&mut self) -> Result<bool, String> {
        Ok(self.state.engine_changed)
    }
    fn launcher_running(&mut self) -> Result<bool, String> {
        Ok(self.state.launcher_running)
    }
    fn find_restarted(&mut self, _: &AccountProcess) -> Result<Option<AccountProcess>, String> {
        Ok(self.state.restarted.clone())
    }
    fn sleep(&mut self, _: Duration) {
        self.state.step += 1;
        (self.advance)(&mut self.state);
    }
}
