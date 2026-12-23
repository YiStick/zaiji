// 会话原值先持久保存，退出或异常重启后按完整进程身份恢复音量与独立静音状态。
use crate::{
    multi_account_process,
    multi_audio_sessions::visit,
    multi_audio_store::{self as store, Original},
};
use std::{
    collections::{HashMap, HashSet},
    fs::File,
    path::PathBuf,
    ptr,
};
use windows::{
    Win32::{
        Media::Audio::{
            AudioSessionStateActive, IMMDeviceEnumerator, ISimpleAudioVolume, MMDeviceEnumerator,
        },
        System::Com::{
            CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize,
        },
    },
    core::Interface,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

pub struct SessionVolumes {
    // 只复用线程内的枚举器，端点和会话继续实时读取；释放顺序必须早于CoUninitialize。
    devices: Option<IMMDeviceEnumerator>,
    // 进程存活期间持有恢复文件的管理权。
    _lock: File,
    root: PathBuf,
    originals: HashMap<String, Original>,
    pub route_mismatches: usize,
}
// 仅比较窗口归属，不切换用户焦点。
pub fn foreground_pid() -> Option<u32> {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return None;
        }
        let mut pid = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        (pid != 0).then_some(pid)
    }
}
impl SessionVolumes {
    // wait 表示新客户端可等待旧恢复进程，监护进程不得抢占新管理器。
    pub fn new(root: PathBuf, wait: bool) -> Result<Self, String> {
        let lock = store::lock(&root, wait)?;
        let originals = store::load(&root)?;
        unsafe {
            CoInitializeEx(None, COINIT_MULTITHREADED)
                .ok()
                .map_err(|e| e.to_string())?;
        }
        // SAFETY：当前线程已初始化COM；创建失败时立即平衡初始化计数，不遗留对象。
        let devices = match unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) } {
            Ok(devices) => devices,
            Err(error) => {
                unsafe {
                    CoUninitialize();
                }
                return Err(error.to_string());
            }
        };
        Ok(Self {
            devices: Some(devices),
            _lock: lock,
            root,
            originals,
            route_mismatches: 0,
        })
    }
    // 调用者核实托管 PID；原值落盘成功前禁止修改任何会话。
    pub fn apply(&mut self, pids: &[u32], target: impl Fn(u32) -> f32) -> Result<(), String> {
        let owned: HashSet<_> = pids.iter().copied().collect();
        let mut mismatched = HashSet::new();
        let result = visit(
            self.devices.as_ref().ok_or("音频枚举器已释放。")?,
            &owned,
            |session, pid, key, is_default| {
                let volume: ISimpleAudioVolume = session.cast().map_err(|e| e.to_string())?;
                unsafe {
                    if !is_default && session.GetState().ok() == Some(AudioSessionStateActive) {
                        mismatched.insert(pid);
                    }
                    let current = volume.GetMasterVolume().map_err(|e| e.to_string())?;
                    let muted = volume.GetMute().map_err(|e| e.to_string())?.as_bool();
                    if let Some(existing) = self.originals.get(&key) {
                        // 修改已有会话前再次三重核验进程身份，防止 PID 复用误操作无关进程。
                        if existing.process.pid != pid
                            || !multi_account_process::is_running(&existing.process)?
                        {
                            return Ok(());
                        }
                    } else {
                        let process = multi_account_process::inspect(pid, String::new())?
                            .ok_or("游戏音频进程已退出。")?;
                        self.originals.insert(
                            key.clone(),
                            Original {
                                process,
                                volume: current,
                                muted,
                            },
                        );
                        if let Err(error) = store::save(&self.root, &self.originals) {
                            self.originals.remove(&key);
                            return Err(error);
                        }
                    }
                    let wanted = target(pid);
                    if (current - wanted).abs() > 0.001 {
                        volume
                            .SetMasterVolume(wanted, ptr::null())
                            .map_err(|e| e.to_string())?;
                    }
                    if wanted > 0.0 && muted {
                        volume
                            .SetMute(false, ptr::null())
                            .map_err(|e| e.to_string())?;
                    }
                }
                Ok(())
            },
        );
        self.route_mismatches = mismatched.len();
        result
    }
    // 未重新出现的设备保留记录；已退出或 PID 复用的进程只移除记录，不修改其音频。
    pub fn restore(&mut self) -> Result<(), String> {
        let mut owned = HashSet::new();
        let mut dead = Vec::new();
        for (key, original) in &self.originals {
            if multi_account_process::is_running(&original.process)? {
                owned.insert(original.process.pid);
            } else {
                dead.push(key.clone());
            }
        }
        for key in &dead {
            self.originals.remove(key);
        }
        let mut changed = !dead.is_empty();
        let result = visit(
            self.devices.as_ref().ok_or("音频枚举器已释放。")?,
            &owned,
            |session, pid, key, _| {
                if let Some(original) = self.originals.get(&key) {
                    if original.process.pid != pid
                        || !multi_account_process::is_running(&original.process)?
                    {
                        return Ok(());
                    }
                    let volume: ISimpleAudioVolume = session.cast().map_err(|e| e.to_string())?;
                    unsafe {
                        volume
                            .SetMasterVolume(original.volume, ptr::null())
                            .map_err(|e| e.to_string())?;
                        volume
                            .SetMute(original.muted, ptr::null())
                            .map_err(|e| e.to_string())?;
                    }
                    self.originals.remove(&key);
                    changed = true;
                }
                Ok(())
            },
        );
        if changed {
            store::save(&self.root, &self.originals)?;
        }
        self.route_mismatches = 0;
        result
    }
}
impl Drop for SessionVolumes {
    fn drop(&mut self) {
        drop(self.devices.take());
        unsafe {
            CoUninitialize();
        }
    }
}
