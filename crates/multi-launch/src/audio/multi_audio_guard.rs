// 音频恢复监护进程：在单一进程句柄上校验并等待本项目客户端退出，随后恢复已记录的托管游戏声音。
use crate::multi_process_identity::inspect_handle;
use std::{path::Path, process::Command};
use windows_sys::Win32::{
    Foundation::{CloseHandle, WAIT_OBJECT_0},
    System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, WaitForSingleObject},
};

/// Win32 `SYNCHRONIZE` 进程等待权限位。
const SYNCHRONIZE: u32 = 0x0010_0000;

// 监护在首次修改音频前启动；创建失败则管理器不修改会话。
pub fn start(root: &Path, expected_root: &Path) -> Result<(), String> {
    if root != expected_root {
        return Err("声音恢复目录与应用目录不一致。".into());
    }
    let identity = crate::multi_account_process::inspect(std::process::id(), String::new())?
        .ok_or("客户端身份不可用")?;
    let mut command = Command::new(std::env::current_exe().map_err(|e| e.to_string())?);
    command.args([
        "--audio-recovery-watch",
        &identity.pid.to_string(),
        &identity.created.to_string(),
    ]);
    crate::multi_launch_detach::spawn_detached_background(&mut command)
        .map_err(|e| format!("无法启动声音恢复监护：{e}"))?;
    Ok(())
}

// 在 GUI 初始化前识别后台监护模式，避免创建第二套客户端窗口与音频线程。
pub fn recovery_mode(expected_root: &Path) -> bool {
    let args: Vec<_> = std::env::args().collect();
    if args.get(1).map(String::as_str) != Some("--audio-recovery-watch") {
        return false;
    }
    if let Err(error) = recover(&args, expected_root) {
        crate::logging::error("multi", &format!("声音退出恢复：{error}"));
    }
    true
}

/// 在单句柄上核对客户端创建时间与程序路径，必要时等待其退出；若客户端已提前退出则直接进入恢复。
fn wait_for_client_exit(pid: u32, created: u64, expected_image: &str) -> Result<(), String> {
    // SAFETY: 仅请求只读查询与同步等待权限，不会修改或终止目标进程。
    let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | SYNCHRONIZE, 0, pid) };
    if handle.is_null() {
        let error = std::io::Error::last_os_error();
        // ERROR_INVALID_PARAMETER (87) 表示主客户端在监护拉起前已退出，需继续执行音量恢复。
        return if error.raw_os_error() == Some(87) {
            Ok(())
        } else {
            Err(format!("无法等待客户端退出：{error}"))
        };
    }
    let wait_result = (|| {
        // SAFETY: `handle` 已校验非空且具备 PROCESS_QUERY_LIMITED_INFORMATION，本函数末尾统一 CloseHandle。
        let identity =
            unsafe { inspect_handle(handle) }.map_err(|_| "无法核实主客户端身份。".to_string())?;
        let Some(identity) = identity else {
            return Ok(());
        };
        if !identity.matches(created, expected_image) {
            // 原主客户端已退出且 PID 被其他进程复用，直接跳过等待进入恢复（由锁防抢占新客户端）。
            return Ok(());
        }
        // SAFETY: `handle` 已在同一句柄上通过创建时间与可执行路径核验，且具备 SYNCHRONIZE 权限。
        if unsafe { WaitForSingleObject(handle, u32::MAX) } != WAIT_OBJECT_0 {
            return Err("等待客户端退出失败。".into());
        }
        Ok(())
    })();
    // SAFETY: `handle` 为本函数独占打开的有效 Win32 句柄，且仅在此释放一次。
    unsafe {
        CloseHandle(handle);
    }
    wait_result
}

fn recover(args: &[String], expected_root: &Path) -> Result<(), String> {
    if args.len() != 4 {
        return Err("恢复监护参数无效。".into());
    }
    let pid: u32 = args[2].parse().map_err(|_| "客户端编号无效")?;
    let created: u64 = args[3].parse().map_err(|_| "客户端时间无效")?;
    let image = std::env::current_exe().map_err(|e| e.to_string())?;
    wait_for_client_exit(pid, created, &image.to_string_lossy())?;
    // 新客户端若已持锁就接手旧记录，旧监护直接退出，不能恢复正在受管理的声音。
    if let Ok(mut sessions) =
        crate::multi_audio_windows::SessionVolumes::new(expected_root.to_path_buf(), false)
    {
        sessions.restore()?;
    }
    Ok(())
}
