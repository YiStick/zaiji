// 写入已核对目标的远程参数，调用方在线程完成后释放；超时不得释放仍可能使用的内存。
use crate::bridge::err;
use std::{ffi::c_void, ptr};
use windows_sys::Win32::{
    Foundation::HANDLE,
    System::{
        Diagnostics::Debug::WriteProcessMemory,
        Memory::{
            VirtualAllocEx, VirtualFreeEx, MEM_COMMIT, MEM_RELEASE, MEM_RESERVE, PAGE_READWRITE,
        },
    },
};

// process 为已验证的游戏或模拟进程；bytes 包含完整参数及其末尾 NUL，返回远程地址。
// SAFETY: 调用方保证 process 句柄具备 VM_OPERATION | VM_WRITE 权限；写入不足时立即 VirtualFreeEx 回收。
pub(crate) unsafe fn write(process: HANDLE, bytes: &[u8]) -> Result<*mut c_void, String> {
    // memory 仅属于本次调用；written 核对完整写入，失败立即回收。
    let memory = VirtualAllocEx(
        process,
        ptr::null(),
        bytes.len(),
        MEM_RESERVE | MEM_COMMIT,
        PAGE_READWRITE,
    );
    if memory.is_null() {
        return Err(err("分配桥接参数内存"));
    }
    let mut written = 0;
    if WriteProcessMemory(
        process,
        memory,
        bytes.as_ptr().cast(),
        bytes.len(),
        &mut written,
    ) == 0
        || written != bytes.len()
    {
        VirtualFreeEx(process, memory, 0, MEM_RELEASE);
        return Err(err("写入桥接参数"));
    }
    Ok(memory)
}
