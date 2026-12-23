//! 脱离启动测试专用 Win32 Job Object 夹具与无害子进程生命周期守卫。
//!
//! 仅创建临时系统 `ping.exe` 与自测辅助进程，通过 RAII 守卫在断言失败或结束时
//! 100% 回收自身进程与 Job 句柄，绝不触碰任何外部或真实游戏进程。
use super::{CREATE_NO_WINDOW, LaunchPriority, spawn_detached_background, spawn_detached_game};
use crate::multi_account_process::{self, AccountProcess};
use std::{
    ffi::c_void,
    io::{self, BufRead, BufReader, Read, Write},
    mem::{size_of, zeroed},
    os::windows::{io::AsRawHandle, process::CommandExt},
    path::Path,
    process::{Child, Command, Stdio},
    ptr,
};
use windows_sys::Win32::{
    Foundation::{CloseHandle, HANDLE},
    System::{
        JobObjects::{
            AssignProcessToJobObject, CreateJobObjectW, IsProcessInJob,
            JOB_OBJECT_LIMIT_BREAKAWAY_OK, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
            JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectExtendedLimitInformation,
            SetInformationJobObject,
        },
        Threading::{GetPriorityClass, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION},
    },
};

/// 触发子测试辅助进程进入真实 Job 脱离验证的环境变量名。
pub(super) const HELPER_MODE_ENV: &str = "ZAIJI_DETACH_TEST_MODE";
/// 辅助进程向父测试汇报孙进程 PID 的标准输出前缀。
const PID_PREFIX: &str = "DETACH_PID=";

/// Win32 Job 句柄守卫：支持主动关闭触发 `KILL_ON_JOB_CLOSE`，并在析构时兜底释放。
pub(super) struct JobGuard(HANDLE);

impl JobGuard {
    /// 创建真实临时 Win32 Job Object，按需开启 `JOB_OBJECT_LIMIT_BREAKAWAY_OK`。
    pub(super) fn new(allow_breakaway: bool) -> Self {
        unsafe {
            let handle = CreateJobObjectW(ptr::null(), ptr::null());
            assert!(!handle.is_null(), "创建临时 Win32 Job Object 失败");
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
                | if allow_breakaway {
                    JOB_OBJECT_LIMIT_BREAKAWAY_OK
                } else {
                    0
                };
            let ok = SetInformationJobObject(
                handle,
                JobObjectExtendedLimitInformation,
                (&raw const info).cast::<c_void>(),
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            assert_ne!(ok, 0, "配置临时 Win32 Job Object 限制失败");
            Self(handle)
        }
    }

    /// 显式关闭 Job 句柄，立即终止仍留在作业内的测试进程。
    pub(super) fn close(&mut self) {
        if !self.0.is_null() {
            unsafe {
                CloseHandle(self.0);
            }
            self.0 = ptr::null_mut();
        }
    }
}

impl Drop for JobGuard {
    fn drop(&mut self) {
        self.close();
    }
}

/// 临时测试子进程清理守卫：析构时按已核实进程身份安全回收自身创建的无害进程。
pub(super) struct ProcessGuard(pub(super) AccountProcess);

impl Drop for ProcessGuard {
    fn drop(&mut self) {
        let _ = multi_account_process::terminate(&self.0);
    }
}

/// 构造带有限时长的无害系统 `ping.exe` 命令，绝不启动或触碰任何游戏进程。
pub(super) fn harmless_ping_command() -> Command {
    let ping = Path::new(&std::env::var_os("SystemRoot").expect("缺少 SystemRoot"))
        .join("System32/ping.exe");
    let mut command = Command::new(ping);
    command.args(["-n", "30", "127.0.0.1"]);
    command
}

/// 查询目标进程是否仍处于指定 Win32 Job Object 管辖范围内。
pub(super) fn process_in_job(pid: u32, job: HANDLE) -> bool {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        assert!(!handle.is_null(), "无法查询测试子进程 Job 状态");
        let mut inside = 0;
        let ok = IsProcessInJob(handle, job, &raw mut inside);
        CloseHandle(handle);
        assert_ne!(ok, 0, "IsProcessInJob 调用失败");
        inside != 0
    }
}

/// 查询目标进程当前的 Win32 调度优先级标志。
pub(super) fn process_priority_class(pid: u32) -> u32 {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        assert!(!handle.is_null(), "无法查询测试子进程优先级");
        let class = GetPriorityClass(handle);
        CloseHandle(handle);
        class
    }
}

/// 辅助进程入口逻辑：等待进入目标 Job 后调用脱离启动接口并汇报孙进程 PID。
pub(super) fn run_helper_entry() {
    let Ok(mode) = std::env::var(HELPER_MODE_ENV) else {
        return;
    };
    let mut ready = Vec::new();
    let _ = io::stdin().read_to_end(&mut ready);
    let mut command = harmless_ping_command();
    let mut child = match mode.as_str() {
        "game_above_normal" => spawn_detached_game(&mut command, LaunchPriority::AboveNormal),
        "game_normal" => spawn_detached_game(&mut command, LaunchPriority::Normal),
        "background" => spawn_detached_background(&mut command),
        other => panic!("未知辅助模式：{other}"),
    }
    .expect("辅助进程拉起脱离孙进程失败");
    println!("{PID_PREFIX}{}", child.id());
    let _ = io::stdout().flush();
    // 阻塞等待孙进程结束（正常流程中父测试会先关闭 Job 触发 KILL_ON_JOB_CLOSE 结束本辅助进程）。
    let _ = child.wait();
}

/// 在指定临时 Job 内拉起辅助进程，完成同步后返回 Job、辅助进程、孙进程守卫及入组状态。
pub(super) fn run_helper_in_job(
    mode: &str,
    allow_breakaway: bool,
) -> (JobGuard, Child, ProcessGuard, bool) {
    let job = JobGuard::new(allow_breakaway);
    let mut helper = Command::new(std::env::current_exe().expect("获取测试程序路径失败"))
        .args([
            "--exact",
            "launch::multi_launch_detach::tests::job_spawn_helper_entry",
            "--nocapture",
        ])
        .env(HELPER_MODE_ENV, mode)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .expect("启动辅助测试进程失败");
    let assigned = unsafe { AssignProcessToJobObject(job.0, helper.as_raw_handle()) };
    assert_ne!(assigned, 0, "将辅助进程加入临时 Job 失败");
    drop(helper.stdin.take());
    let stdout = helper.stdout.take().expect("缺少辅助进程 stdout");
    let pid = read_reported_pid(stdout);
    let identity = multi_account_process::inspect(pid, String::new())
        .expect("查询孙进程身份失败")
        .expect("孙进程在汇报后立即退出");
    let in_job = process_in_job(pid, job.0);
    (job, helper, ProcessGuard(identity), in_job)
}

/// 从辅助进程标准输出中提取孙进程 PID。
fn read_reported_pid(stdout: std::process::ChildStdout) -> u32 {
    for line in BufReader::new(stdout).lines() {
        let line = line.expect("读取辅助进程输出失败");
        if let Some(raw) = line.strip_prefix(PID_PREFIX) {
            return raw.trim().parse::<u32>().expect("解析孙进程 PID 失败");
        }
    }
    panic!("辅助进程未输出孙进程 PID");
}
