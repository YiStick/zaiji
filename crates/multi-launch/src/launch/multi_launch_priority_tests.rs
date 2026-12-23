//! 启动期临时 `BelowNormal` 优先级与身份核验自动恢复单元测试及真实 Win32 集成验收。
//!
//! 仅创建临时无害系统 `ping.exe` 子进程，并通过 RAII `ProcessGuard` 100% 回收，绝不触碰任何真实游戏进程。
use super::*;
use crate::{
    multi_account_process,
    multi_launch_detach::{
        CREATE_BREAKAWAY_FROM_JOB, CREATE_NEW_PROCESS_GROUP, DETACHED_PROCESS, game_creation_flags,
        spawn_detached_game,
    },
    multi_launch_options::{LaunchPriority, priority_creation_flag},
    multi_managed_process::ManagedProcess,
};
use std::{path::Path, process::Command};
use windows_sys::Win32::System::Threading::ABOVE_NORMAL_PRIORITY_CLASS;

/// 临时测试子进程清理守卫：析构时按已核实进程身份安全回收测试创建的 `ping.exe`。
struct ProcessGuard(AccountProcess);

impl Drop for ProcessGuard {
    fn drop(&mut self) {
        let _ = multi_account_process::terminate(&self.0);
    }
}

/// 构造带有限时长的无害系统 `ping.exe` 测试命令。
fn harmless_ping_command() -> Command {
    let ping = Path::new(&std::env::var_os("SystemRoot").expect("缺少 SystemRoot"))
        .join("System32/ping.exe");
    let mut command = Command::new(ping);
    command.args(["-n", "30", "127.0.0.1"]);
    command
}

/// 读取目标进程当前的 Win32 调度优先级标志位。
fn query_priority_class(pid: u32) -> u32 {
    // SAFETY：仅以只读查询权限读取测试进程优先级，读取后立即关闭句柄。
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        assert!(!handle.is_null(), "无法查询测试子进程优先级");
        let class = GetPriorityClass(handle);
        CloseHandle(handle);
        class
    }
}

/// 使用指定启动优先级拉起临时 `ping.exe`，返回 `Child`、已核实身份与自动清理守卫。
fn spawn_ping_with_priority(
    priority: LaunchPriority,
    window_id: &str,
) -> (std::process::Child, AccountProcess, ProcessGuard) {
    let mut command = harmless_ping_command();
    let child = spawn_detached_game(&mut command, priority).expect("拉起测试子进程失败");
    let identity = multi_account_process::inspect(child.id(), window_id.to_owned())
        .expect("查询测试子进程身份失败")
        .expect("测试子进程启动后立即退出");
    let guard = ProcessGuard(identity.clone());
    (child, identity, guard)
}

#[test]
fn below_normal_flag_and_kebab_case_deserialization_work() {
    assert_eq!(
        priority_creation_flag(LaunchPriority::BelowNormal),
        BELOW_NORMAL_PRIORITY_CLASS
    );
    assert_eq!(priority_creation_flag(LaunchPriority::Normal), 0);
    assert_eq!(
        priority_creation_flag(LaunchPriority::AboveNormal),
        ABOVE_NORMAL_PRIORITY_CLASS
    );
    assert_eq!(
        serde_json::from_str::<LaunchPriority>("\"below-normal\"").expect("应接受 below-normal"),
        LaunchPriority::BelowNormal
    );
    assert_eq!(
        serde_json::from_str::<LaunchPriority>("\"normal\"").expect("应接受 normal"),
        LaunchPriority::Normal
    );
    assert_eq!(
        serde_json::from_str::<LaunchPriority>("\"above-normal\"").expect("应接受 above-normal"),
        LaunchPriority::AboveNormal
    );
    assert!(serde_json::from_str::<LaunchPriority>("\"realtime\"").is_err());

    let flags = game_creation_flags(LaunchPriority::BelowNormal, true);
    assert_eq!(
        flags,
        CREATE_NEW_PROCESS_GROUP
            | DETACHED_PROCESS
            | BELOW_NORMAL_PRIORITY_CLASS
            | CREATE_BREAKAWAY_FROM_JOB
    );
}

#[test]
fn win32_restore_verifies_identity_promotes_once_and_is_idempotent() {
    let (_child, identity, guard) =
        spawn_ping_with_priority(LaunchPriority::BelowNormal, "win-below-1");
    assert_eq!(
        query_priority_class(identity.pid),
        BELOW_NORMAL_PRIORITY_CLASS
    );

    // 伪造创建时间时必须拒绝修改并保持原优先级不变。
    let mut forged_created = identity.clone();
    forged_created.created = identity.created.wrapping_add(1);
    assert!(!restore_normal_priority(&forged_created).expect("伪造时间戳不应返回系统错误"));
    assert_eq!(
        query_priority_class(identity.pid),
        BELOW_NORMAL_PRIORITY_CLASS
    );

    // 伪造镜像路径时同样拒绝修改。
    let mut forged_image = identity.clone();
    forged_image.image = r"C:\fake\other.exe".to_owned();
    assert!(!restore_normal_priority(&forged_image).expect("伪造镜像路径不应返回系统错误"));
    assert_eq!(
        query_priority_class(identity.pid),
        BELOW_NORMAL_PRIORITY_CLASS
    );

    // 真实身份首次调用应从 BelowNormal 提升回 NORMAL。
    assert!(restore_normal_priority(&identity).expect("真实身份恢复正常优先级失败"));
    assert_eq!(query_priority_class(identity.pid), NORMAL_PRIORITY_CLASS);

    // 二次调用验证幂等性，返回 Ok(false) 且维持 NORMAL。
    assert!(!restore_normal_priority(&identity).expect("重复恢复应幂等返回 Ok(false)"));
    assert_eq!(query_priority_class(identity.pid), NORMAL_PRIORITY_CLASS);
    drop(guard);
}

#[test]
fn win32_restore_skips_above_normal_and_exited_processes() {
    let (_child, above_id, above_guard) =
        spawn_ping_with_priority(LaunchPriority::AboveNormal, "win-above-1");
    assert_eq!(
        query_priority_class(above_id.pid),
        ABOVE_NORMAL_PRIORITY_CLASS
    );
    assert!(!restore_normal_priority(&above_id).expect("AboveNormal 进程应安全跳过"));
    assert_eq!(
        query_priority_class(above_id.pid),
        ABOVE_NORMAL_PRIORITY_CLASS
    );
    drop(above_guard);

    // 进程已退出后调用恢复应直接返回 Ok(false)。
    assert!(!restore_normal_priority(&above_id).expect("已退出进程应返回 Ok(false)"));
}

#[test]
fn batch_and_all_managed_helpers_restore_registered_processes() {
    let state = LaunchState::default();
    let (child_a, id_a, guard_a) = spawn_ping_with_priority(LaunchPriority::BelowNormal, "win-a");
    let (child_b, id_b, guard_b) = spawn_ping_with_priority(LaunchPriority::BelowNormal, "win-b");
    {
        let mut processes = state.0.lock().expect("锁定测试进程表失败");
        processes.insert(
            "win-a".to_owned(),
            ManagedProcess {
                child: Some(child_a),
                identity: id_a.clone(),
                recovered: false,
            },
        );
        processes.insert(
            "win-b".to_owned(),
            ManagedProcess {
                child: Some(child_b),
                identity: id_b.clone(),
                recovered: false,
            },
        );
    }

    // 仅恢复 win-a 时，win-a 升为 NORMAL 而 win-b 仍保持 BelowNormal。
    restore_batch_priorities(&state, &["win-a".to_owned()]);
    assert_eq!(query_priority_class(id_a.pid), NORMAL_PRIORITY_CLASS);
    assert_eq!(query_priority_class(id_b.pid), BELOW_NORMAL_PRIORITY_CLASS);

    // 兜底全量扫描应把剩余的 win-b 也恢复为 NORMAL。
    restore_all_managed_priorities(&state);
    assert_eq!(query_priority_class(id_b.pid), NORMAL_PRIORITY_CLASS);
    drop(guard_a);
    drop(guard_b);
}
