//! 纯 Win32 单实例插件：兼容 `tauri-plugin-single-instance` 唤醒协议，接入 `resources_table` 退出清理与跨线程亲和销毁。

#[path = "single_instance_win32_protocol.rs"]
mod protocol;

use protocol::{
    MAX_COPYDATA_BYTES, WM_DESTROY_SELF, create_hidden_target_window, decode_copydata_payload,
    destroy_target_window, encode_wide, get_window_ptr, is_existing_instance_mutex_error,
    notify_existing_instance, protocol_names, set_window_ptr,
};
use std::{
    ffi::c_void,
    panic::{AssertUnwindSafe, catch_unwind},
    ptr,
    sync::{
        Arc,
        atomic::{AtomicIsize, Ordering},
    },
};
use tauri::{
    AppHandle, Manager, Resource, ResourceId, Runtime,
    plugin::{self, TauriPlugin},
};
use windows_sys::Win32::{
    Foundation::{CloseHandle, GetLastError, HWND, LPARAM, LRESULT, WPARAM},
    System::{
        DataExchange::COPYDATASTRUCT,
        LibraryLoader::GetModuleHandleW,
        Threading::{CreateMutexW, GetCurrentThreadId, ReleaseMutex},
    },
    UI::WindowsAndMessaging::{
        DefWindowProcW, DestroyWindow, GWLP_USERDATA, UnregisterClassW, WM_COPYDATA, WM_DESTROY,
    },
};

type Callback<R> = dyn Fn(&AppHandle<R>, Vec<String>, String) + Send + Sync + 'static;

/// 记录在 `StateManager` 的轻量资源槽 ID（避免直接持有 `AppHandle` 形成强引用闭环）。
#[allow(dead_code)]
struct InstanceLockResourceId(ResourceId);

/// 存入 Tauri `resources_table` 的单实例锁资源：`cleanup_before_exit()`（退出或 `restart()` 前）确定性触发 `Drop`。
struct InstanceLock<R: Runtime> {
    owner_tid: u32,
    mutex: isize,
    window: isize,
    class_name: Vec<u16>,
    userdata_slot: Arc<AtomicIsize>,
    _marker: std::marker::PhantomData<fn() -> R>,
}

impl<R: Runtime> Resource for InstanceLock<R> {}

impl<R: Runtime> Drop for InstanceLock<R> {
    fn drop(&mut self) {
        let window_gone = destroy_target_window(self.window as HWND, self.owner_tid);
        // SAFETY: 仅当窗口已确切销毁（`wnd_proc` 绝不再运行）时才兜底回收剩余 `Arc` 与注销窗口类，杜绝跨线程超时 UAF。
        unsafe {
            if window_gone {
                let leftover = self.userdata_slot.swap(0, Ordering::AcqRel);
                if leftover != 0 {
                    drop(Arc::from_raw(leftover as *const WindowUserData<R>));
                }
            }
            let hmutex = self.mutex as *mut c_void;
            if !hmutex.is_null() {
                ReleaseMutex(hmutex);
                CloseHandle(hmutex);
            }
            if window_gone {
                UnregisterClassW(self.class_name.as_ptr(), GetModuleHandleW(ptr::null()));
            }
        }
    }
}

struct WindowUserData<R: Runtime> {
    app: AppHandle<R>,
    callback: Box<Callback<R>>,
    slot: Arc<AtomicIsize>,
}

// SAFETY: Win32 窗口过程仅由系统消息分发调用，全量包裹 `catch_unwind` 且以 `Arc` 克隆保护回调期重入生命周期。
unsafe extern "system" fn wnd_proc<R: Runtime>(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    catch_unwind(AssertUnwindSafe(|| match msg {
        WM_DESTROY_SELF => {
            // SAFETY: 当前位于窗口所属创建线程，直接安全调用 `DestroyWindow`。
            unsafe { DestroyWindow(hwnd) };
            0
        }
        WM_COPYDATA => {
            if lparam == 0 {
                return 0;
            }
            // SAFETY: `WM_COPYDATA` 同步处理期内系统将 `COPYDATASTRUCT` 及其缓冲只读映射入本进程。
            let cds = unsafe { &*(lparam as *const COPYDATASTRUCT) };
            let len = cds.cbData as usize;
            if len > MAX_COPYDATA_BYTES {
                return 1;
            }
            let slice = if cds.lpData.is_null() || len == 0 {
                &[][..]
            } else {
                // SAFETY: `lpData` 非空且 `len <= 64 KiB`，在本次消息周期内有效。
                unsafe { std::slice::from_raw_parts(cds.lpData.cast::<u8>(), len) }
            };
            // SAFETY: 读取窗口绑定的 `WindowUserData<R>` 指针并先增持 `Arc` 强引用，消除回调期重入销毁 UAF。
            let ptr_val = unsafe { get_window_ptr(hwnd, GWLP_USERDATA) };
            if ptr_val != 0
                && let Some((cwd, args)) = decode_copydata_payload(cds.dwData, slice)
            {
                let raw = ptr_val as *const WindowUserData<R>;
                // SAFETY: `ptr_val != 0` 代表窗口槽位尚未被清零，`raw` 指向存活 `Arc`。
                let holder = unsafe {
                    Arc::increment_strong_count(raw);
                    Arc::from_raw(raw)
                };
                (holder.callback)(&holder.app, args, cwd);
            }
            1
        }
        WM_DESTROY => {
            // SAFETY: 先清零 `GWLP_USERDATA` 再原子交换 `slot`，确保与跨线程超时兜底严格互斥，绝不二次释放。
            let ptr_val = unsafe { get_window_ptr(hwnd, GWLP_USERDATA) };
            if ptr_val != 0 {
                // SAFETY: 置零窗口私有数据槽位。
                unsafe { set_window_ptr(hwnd, GWLP_USERDATA, 0) };
                let raw = ptr_val as *const WindowUserData<R>;
                // SAFETY: 通过 `slot.swap(0)` 竞争唯一所有权，胜出方负责 `Arc::from_raw` 释放。
                unsafe {
                    if (&*raw).slot.swap(0, Ordering::AcqRel) != 0 {
                        drop(Arc::from_raw(raw));
                    }
                }
            }
            0
        }
        // SAFETY: 其余消息交由系统默认窗口过程处理。
        _ => unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
    }))
    .unwrap_or(0)
}

/// 初始化单实例插件：首实例登记 `Resource` 持有互斥量与隐藏窗口，次实例（含跨权限）唤醒首实例后立即退出。
pub(crate) fn init<R, F>(callback: F) -> TauriPlugin<R>
where
    R: Runtime,
    F: Fn(&AppHandle<R>, Vec<String>, String) + Send + Sync + 'static,
{
    plugin::Builder::new("single-instance")
        .setup(move |app, _api| {
            let (cls, win, mtx) = protocol_names(&app.config().identifier);
            let (class_name, window_name, mutex_name) =
                (encode_wide(cls), encode_wide(win), encode_wide(mtx));
            // SAFETY: `mutex_name` 为 NUL 结尾宽串，紧邻读取同线程 `GetLastError` 与创建线程 TID。
            let (hmutex, err, owner_tid) = unsafe {
                let h = CreateMutexW(ptr::null(), 1, mutex_name.as_ptr());
                (h, GetLastError(), GetCurrentThreadId())
            };
            if is_existing_instance_mutex_error(err) {
                notify_existing_instance(&class_name, &window_name);
                if !hmutex.is_null() {
                    // SAFETY: 关闭次实例打开的已有互斥量句柄（非所有者不调 ReleaseMutex）。
                    unsafe { CloseHandle(hmutex) };
                }
                app.cleanup_before_exit();
                std::process::exit(0);
            }
            let userdata_slot = Arc::new(AtomicIsize::new(0));
            let arc_data = Arc::new(WindowUserData {
                app: app.clone(),
                callback: Box::new(callback),
                slot: Arc::clone(&userdata_slot),
            });
            let hwnd = create_hidden_target_window(
                &class_name,
                &window_name,
                Some(wnd_proc::<R>),
                &userdata_slot,
                move || Arc::into_raw(arc_data) as isize,
            );
            let rid = app.resources_table().add(InstanceLock::<R> {
                owner_tid,
                mutex: hmutex as isize,
                window: hwnd as isize,
                class_name,
                userdata_slot,
                _marker: std::marker::PhantomData,
            });
            app.manage(InstanceLockResourceId(rid));
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "single_instance_win32_tests.rs"]
mod tests;
