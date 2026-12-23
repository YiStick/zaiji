use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::Debug::ReadProcessMemory;
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Module32FirstW, Process32FirstW, Process32NextW, MODULEENTRY32W,
    PROCESSENTRY32W, TH32CS_SNAPMODULE, TH32CS_SNAPMODULE32, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::Threading::{
    OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ,
};

// 无输入参数；返回实际进程访问与 PE 标记核对结果，权限和进程缺失均作为明确错误。
fn probe() -> Result<String, String> {
    // SAFETY: 使用已初始化尺寸的 Windows 结构体，核对句柄和返回长度；所有新建句柄在返回前关闭。
    unsafe {
        // snapshot、entry 为进程快照和当前条目；dwSize 按实际结构体初始化。
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot == INVALID_HANDLE_VALUE {
            return Err(format!("列举进程失败: {}", std::io::Error::last_os_error()));
        }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        // ok、pid 记录枚举状态及已匹配的目标编号，缺失时不猜测目标。
        let mut ok = Process32FirstW(snapshot, &mut entry);
        let mut pid = None;
        while ok != 0 {
            // len 限定当前进程名中的有效 UTF-16 字符，不读取缓冲区外内容。
            let len = entry
                .szExeFile
                .iter()
                .position(|c| *c == 0)
                .unwrap_or(entry.szExeFile.len());
            if String::from_utf16_lossy(&entry.szExeFile[..len]).eq_ignore_ascii_case("onmyoji.exe")
            {
                pid = Some(entry.th32ProcessID);
                break;
            }
            ok = Process32NextW(snapshot, &mut entry);
        }
        CloseHandle(snapshot);
        // pid、handle 为实际匹配编号及只读进程句柄，权限不足立即返回。
        let pid = pid.ok_or("未找到游戏进程")?;
        let handle = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, 0, pid);
        if handle.is_null() {
            return Err(format!("打开进程失败: {}", std::io::Error::last_os_error()));
        }
        // modules、module 是只用于定位主模块的快照与尺寸已初始化的首条记录。
        let modules = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE | TH32CS_SNAPMODULE32, pid);
        if modules == INVALID_HANDLE_VALUE {
            // e 必须在关闭句柄之前保存，避免覆盖实际系统错误。
            let e = std::io::Error::last_os_error();
            CloseHandle(handle);
            return Err(format!("读取模块信息失败: {e}"));
        }
        let mut module: MODULEENTRY32W = std::mem::zeroed();
        module.dwSize = std::mem::size_of::<MODULEENTRY32W>() as u32;
        if Module32FirstW(modules, &mut module) == 0 {
            // e 保留主模块读取失败的原始原因。
            let e = std::io::Error::last_os_error();
            CloseHandle(modules);
            CloseHandle(handle);
            return Err(format!("读取主模块失败: {e}"));
        }
        // buf、read、result 只容纳两个标记字节、实际读取长度与系统调用状态。
        let mut buf = [0u8; 2];
        let mut read = 0usize;
        let result = ReadProcessMemory(
            handle,
            module.modBaseAddr.cast(),
            buf.as_mut_ptr().cast(),
            buf.len(),
            &mut read,
        );
        // err 在任何清理调用前保存读取错误，随后统一释放两个句柄。
        let err = if result == 0 {
            Some(std::io::Error::last_os_error())
        } else {
            None
        };
        CloseHandle(modules);
        CloseHandle(handle);
        if let Some(e) = err {
            return Err(format!("读取内存失败: {e}"));
        }
        if read != 2 || buf != *b"MZ" {
            return Err("读取到的主模块标识不符合预期".into());
        }
        Ok(format!(
            "PID {pid}: 已从游戏主模块读取并验证 2 字节 PE 标识；尚未读取账号数据。"
        ))
    }
}
// 人工诊断入口；返回写文件状态，无法定位自身目录时明确失败，不因路径缺失产生 panic。
fn main() -> Result<(), String> {
    // result 是只读诊断说明；executable、directory、output 明确本程序旁的唯一结果路径。
    let result = probe().unwrap_or_else(|e| format!("失败：{e}"));
    let executable =
        std::env::current_exe().map_err(|error| format!("无法定位诊断程序：{error}"))?;
    let directory = executable.parent().ok_or("诊断程序缺少有效目录")?;
    let output = directory.join("memory-probe-result.txt");
    std::fs::write(output, result).map_err(|error| format!("无法写入诊断结果：{error}"))
}
// 历史只读诊断探针：人工运行时只核对主模块的两个 PE 字节，不读取或保存账号对象。
