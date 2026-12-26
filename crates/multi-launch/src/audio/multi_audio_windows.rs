// 会话原值先持久保存，退出或异常重启后按完整进程身份恢复音量与独立静音状态。
use crate::{
    multi_account_process::{self, AccountProcess},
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
    devices: Option<IMMDeviceEnumerator>,
    _lock: File,
    root: PathBuf,
    originals: HashMap<String, Original>,
    pub route_mismatches: usize,
}

// 仅比较窗口归属，不切换用户焦点。
pub fn foreground_pid() -> Option<u32> {
    // SAFETY: GetForegroundWindow 与 GetWindowThreadProcessId 为只读前台窗口归属查询。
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
    pub fn new(root: PathBuf, wait: bool) -> Result<Self, String> {
        let lock = store::lock(&root, wait)?;
        let originals = store::load(&root)?;
        // SAFETY: 当前音频工作线程初始化多线程 COM 公寓，析构时成对调用 CoUninitialize。
        unsafe {
            CoInitializeEx(None, COINIT_MULTITHREADED)
                .ok()
                .map_err(|e| e.to_string())?;
        }
        // SAFETY: 当前线程已初始化 COM；创建失败时立即平衡初始化计数。
        let devices = match unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) } {
            Ok(devices) => devices,
            Err(error) => {
                // SAFETY: 与上方成功的 CoInitializeEx 配对卸载。
                unsafe { CoUninitialize() };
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

    fn prune_dead(&mut self, processes: &HashMap<u32, AccountProcess>) {
        if self.originals.is_empty() {
            return;
        }
        let before = self.originals.len();
        self.originals.retain(|_, orig| {
            processes.get(&orig.process.pid).is_some_and(|p| {
                p.created == orig.process.created
                    && p.image.eq_ignore_ascii_case(&orig.process.image)
            }) || multi_account_process::is_running(&orig.process).unwrap_or(false)
        });
        if self.originals.len() != before {
            let _ = store::save(&self.root, &self.originals);
        }
    }

    // 调用者传入经核实的托管进程三元组表；清理已退历史记录且原值落盘前禁止修改任何会话。
    pub fn apply(
        &mut self,
        processes: &HashMap<u32, AccountProcess>,
        target: impl Fn(u32) -> f32,
    ) -> Result<(), String> {
        self.prune_dead(processes);
        let owned: HashSet<_> = processes.keys().copied().collect();
        let mut mismatched = HashSet::new();
        let result = visit(
            self.devices.as_ref().ok_or("音频枚举器已释放。")?,
            &owned,
            |session, pid, key, is_default| {
                let volume: ISimpleAudioVolume = session.cast().map_err(|e| e.to_string())?;
                // SAFETY: COM 在本线程已初始化，session 与 volume 为本次枚举有效接口。
                unsafe {
                    if !is_default && session.GetState().ok() == Some(AudioSessionStateActive) {
                        mismatched.insert(pid);
                    }
                    let current = volume.GetMasterVolume().map_err(|e| e.to_string())?;
                    let muted = volume.GetMute().map_err(|e| e.to_string())?.as_bool();
                    if let Some(existing) = self.originals.get(&key) {
                        if existing.process.pid != pid
                            || !multi_account_process::is_running(&existing.process)?
                        {
                            return Ok(());
                        }
                    } else {
                        let Some(expected) = processes.get(&pid) else {
                            return Ok(());
                        };
                        if !multi_account_process::is_running(expected)? {
                            return Ok(());
                        }
                        let orig = Original {
                            process: expected.clone(),
                            volume: current,
                            muted,
                        };
                        self.originals.insert(key.clone(), orig);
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
        let before = self.originals.len();
        self.originals.retain(|_, orig| {
            let live = multi_account_process::is_running(&orig.process).unwrap_or(false);
            if live {
                owned.insert(orig.process.pid);
            }
            live
        });
        let mut changed = self.originals.len() != before;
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
                    // SAFETY: COM 在本线程已初始化，恢复先前读取到的游戏会话原始音量与静音态。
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
        // SAFETY: 先释放 COM 接口指针再卸载本线程 COM 公寓。
        unsafe { CoUninitialize() };
    }
}
