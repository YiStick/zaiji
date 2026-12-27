// 开发用进程只读权限探针，仅在 diagnostics 功能开启时构建，不进入安装包。
use std::io::Write;
use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::Threading::{
    OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ,
};

// 无输入参数；只检查实际游戏进程的只读句柄，不读取账号字段，结果写入工具自身目录。
fn main() -> Result<(), Box<dyn std::error::Error>> {
    // lines 收集本次只读权限结果，不能把权限成功当成资产读取成功。
    let mut lines = vec!["阴阳师进程只读权限检查".to_string()];
    // SAFETY: 仅枚举系统进程快照并对阴阳师双客户端尝试打开只读句柄，句柄均在作用域内立即关闭。
    unsafe {
        // snapshot、entry、ok 分别为进程快照、当前记录及枚举状态。
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot == INVALID_HANDLE_VALUE {
            return Err(std::io::Error::last_os_error().into());
        }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        let mut ok = Process32FirstW(snapshot, &mut entry);
        while ok != 0 {
            // end 按 NUL 截断真实进程名称，避免未初始化的尾部内容参与比较。
            let end = entry
                .szExeFile
                .iter()
                .position(|c| *c == 0)
                .unwrap_or(entry.szExeFile.len());
            let exe_name = String::from_utf16_lossy(&entry.szExeFile[..end]);
            if exe_name.eq_ignore_ascii_case("onmyoji.exe")
                || exe_name.eq_ignore_ascii_case("onmyoji_future.exe")
            {
                // handle 仅申请查询和读取权限，完成检查后立即关闭。
                let handle = OpenProcess(
                    PROCESS_QUERY_INFORMATION | PROCESS_VM_READ,
                    0,
                    entry.th32ProcessID,
                );
                if handle.is_null() {
                    lines.push(format!(
                        "PID {}: 失败，{}",
                        entry.th32ProcessID,
                        std::io::Error::last_os_error()
                    ));
                } else {
                    CloseHandle(handle);
                    lines.push(format!("PID {}: 只读句柄打开成功", entry.th32ProcessID));
                }
            }
            ok = Process32NextW(snapshot, &mut entry);
        }
        CloseHandle(snapshot);
    }
    if lines.len() == 1 {
        lines.push("未发现游戏进程".into());
    }
    // path、out 为开发工具的输出位置和文件，不写入安装包或已有账号档案。
    let path = std::env::current_exe()?
        .parent()
        .ok_or("missing executable directory")?
        .join("access-probe-result.txt");
    let mut out = std::fs::File::create(path)?;
    write!(out, "{}", lines.join("\n"))?;
    Ok(())
}
