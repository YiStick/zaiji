// 将读取桥接库加载到目标进程并等待执行结果。
use crate::modules::{find_module, loader_address};
use crate::validate::{validate_open_handle, validate_pid, verify_trusted_dll, TargetExpectation};
use std::{
    ffi::{c_void, CString},
    os::windows::ffi::OsStrExt,
    path::Path,
    ptr,
};
use windows_sys::Win32::Foundation::{CloseHandle, FreeLibrary, HMODULE, WAIT_OBJECT_0};
use windows_sys::Win32::System::Diagnostics::Debug::WriteProcessMemory;
use windows_sys::Win32::System::LibraryLoader::{
    GetProcAddress, LoadLibraryExW, DONT_RESOLVE_DLL_REFERENCES,
};
use windows_sys::Win32::System::Memory::{
    VirtualAllocEx, VirtualFreeEx, MEM_COMMIT, MEM_RELEASE, MEM_RESERVE, PAGE_READWRITE,
};
use windows_sys::Win32::System::Threading::{
    CreateRemoteThread, GetExitCodeThread, OpenProcess, WaitForSingleObject, PROCESS_CREATE_THREAD,
    PROCESS_QUERY_INFORMATION, PROCESS_VM_OPERATION, PROCESS_VM_READ, PROCESS_VM_WRITE,
};

// 将当前系统错误附加到操作名称；label 为操作名称。
pub(crate) fn err(label: &str) -> String {
    format!("{label}: {}", std::io::Error::last_os_error())
}
// 将路径编码为以零结尾的 Windows 宽字符；path 为输入路径。
fn wide(path: &Path) -> Vec<u16> {
    path.as_os_str().encode_wide().chain(Some(0)).collect()
}
/// 本地符号解析用模块句柄守卫，确保任意错误路径均释放 `FreeLibrary`。
struct LocalModule(HMODULE);

impl Drop for LocalModule {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: `self.0` 由 `LoadLibraryExW` 成功返回并由本守卫独占释放一次。
            unsafe {
                FreeLibrary(self.0);
            }
        }
    }
}

// 在目标进程加载桥接库并运行读取入口；参数为进程、库路径与三重核验期望身份。
// SAFETY: 内部对所有 Win32 句柄、本地模块与远端虚拟内存做空值校验与生命周期闭环，超时路径保留远端页防目标线程 UAF。
pub(crate) unsafe fn run(
    pid: u32,
    dll: &Path,
    target: &TargetExpectation<'_>,
    root: &Path,
) -> Result<(), String> {
    validate_pid(pid, target.name)?;
    // dll 与 _dll_lock：经官方白名单与同级字节校验通过的规范路径及只读防写锁句柄。
    let (dll, _dll_lock) = verify_trusted_dll(dll)?;
    // local：本地加载的桥接库句柄（由 RAII 守卫确保释放）。
    let local_raw = LoadLibraryExW(
        wide(&dll).as_ptr(),
        ptr::null_mut(),
        DONT_RESOLVE_DLL_REFERENCES,
    );
    if local_raw.is_null() {
        return Err(err("加载桥接符号"));
    }
    let local = LocalModule(local_raw);
    // entry：桥接入口函数地址。
    let entry =
        GetProcAddress(local.0, c"agent_run".as_ptr().cast()).ok_or("桥接入口不存在")? as usize;
    // offset：入口函数相对模块基址的偏移。
    let offset = entry
        .checked_sub(local.0 as usize)
        .ok_or("桥接入口地址无效")?;
    drop(local);
    // h：目标进程句柄。
    let h = OpenProcess(
        PROCESS_CREATE_THREAD
            | PROCESS_QUERY_INFORMATION
            | PROCESS_VM_OPERATION
            | PROCESS_VM_READ
            | PROCESS_VM_WRITE,
        0,
        pid,
    );
    if h.is_null() {
        return Err(err("打开游戏进程"));
    }
    // result：桥接执行结果。
    let result = (|| -> Result<(), String> {
        // 打开句柄后立即在同一句柄执行三重核验（存活/创建时间/完整路径）与架构位宽核验。
        validate_open_handle(h, target)?;
        // filename：桥接库文件名。
        let filename = dll.file_name().ok_or("桥接路径无效")?.to_string_lossy();
        // remote_base：目标进程中的桥接库基址。
        let remote_base = if let Some(base) = find_module(pid, &filename)? {
            base
        } else {
            // remote_loader 是按目标进程所属模块基址重定位的系统加载入口。
            let remote_loader = loader_address(pid)?;
            // path_w：桥接库的宽字符路径。
            let path_w = wide(&dll);
            // bytes：路径占用的字节数。
            let bytes = path_w.len() * 2;
            // mem：目标进程中存放路径的内存。
            let mem = VirtualAllocEx(
                h,
                ptr::null(),
                bytes,
                MEM_RESERVE | MEM_COMMIT,
                PAGE_READWRITE,
            );
            if mem.is_null() {
                return Err(err("分配桥接路径内存"));
            }
            // written：写入目标进程的字节数。
            let mut written = 0usize;
            if WriteProcessMemory(h, mem, path_w.as_ptr().cast(), bytes, &mut written) == 0
                || written != bytes
            {
                VirtualFreeEx(h, mem, 0, MEM_RELEASE);
                return Err(err("写入桥接路径"));
            }
            // start：目标进程中要调用的函数地址。
            let start: unsafe extern "system" fn(*mut c_void) -> u32 =
                std::mem::transmute(remote_loader);
            // thread：远程线程句柄。
            let thread =
                CreateRemoteThread(h, ptr::null(), 0, Some(start), mem, 0, ptr::null_mut());
            if thread.is_null() {
                VirtualFreeEx(h, mem, 0, MEM_RELEASE);
                return Err(err("启动桥接加载线程"));
            }
            // wait：线程等待结果。
            let wait = WaitForSingleObject(thread, 15000);
            CloseHandle(thread);
            if wait != WAIT_OBJECT_0 {
                return Err("桥接加载超时，未释放仍可能被使用的内存".into());
            }
            VirtualFreeEx(h, mem, 0, MEM_RELEASE);
            find_module(pid, &filename)?.ok_or("桥接 DLL 未加载成功")?
        };
        // start：目标进程中要调用的函数地址（使用溢出安全加法）。
        let target_addr = remote_base
            .checked_add(offset)
            .ok_or("桥接入口远程地址溢出")?;
        let start: unsafe extern "system" fn(*mut c_void) -> u32 = std::mem::transmute(target_addr);
        // context 包含显式目录，远程线程结束前保持内存有效。
        let context = CString::new(root.to_str().ok_or("读取目录不是有效 UTF-8")?)
            .map_err(|_| "读取目录含 NUL")?;
        let context_memory = crate::remote_memory::write(h, context.as_bytes_with_nul())?;
        // thread：远程线程句柄。
        let thread = CreateRemoteThread(
            h,
            ptr::null(),
            0,
            Some(start),
            context_memory,
            0,
            ptr::null_mut(),
        );
        if thread.is_null() {
            VirtualFreeEx(h, context_memory, 0, MEM_RELEASE);
            return Err(err("启动账号探测线程"));
        }
        // wait：线程等待结果。
        let wait = WaitForSingleObject(thread, 30000);
        // code：远程线程退出码。
        let mut code = 0u32;
        if wait == WAIT_OBJECT_0 {
            GetExitCodeThread(thread, &mut code);
        }
        CloseHandle(thread);
        if wait != WAIT_OBJECT_0 {
            return Err("账号探测超时，保留仍可能被线程使用的参数内存".into());
        }
        VirtualFreeEx(h, context_memory, 0, MEM_RELEASE);
        if code != 0 {
            return Err(format!("桥接运行失败，错误码 {code}"));
        }
        Ok(())
    })();
    CloseHandle(h);
    result
}
