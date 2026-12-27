// 设备与托管音频会话枚举，音量管理和输出路由提示共用同一次扫描。
use std::collections::HashSet;
use windows::{
    Win32::{
        Media::Audio::{
            DEVICE_STATE_ACTIVE, IAudioSessionControl, IAudioSessionControl2,
            IAudioSessionManager2, IMMDeviceEnumerator, eMultimedia, eRender,
        },
        System::Com::{CLSCTX_ALL, CoTaskMemFree},
    },
    core::Interface,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

/// 查询当前系统前台窗口所属进程编号（仅只读比较窗口归属，不切换用户焦点）。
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

// devices为同一COM工作线程持有的枚举器；每次仍读取当前端点与会话，保留设备切换和恢复能力。
pub fn visit(
    devices: &IMMDeviceEnumerator,
    owned: &HashSet<u32>,
    mut action: impl FnMut(&IAudioSessionControl, u32, String, bool) -> Result<(), String>,
) -> Result<(), String> {
    if owned.is_empty() {
        return Ok(());
    }
    unsafe {
        let default = devices
            .GetDefaultAudioEndpoint(eRender, eMultimedia)
            .ok()
            .and_then(|device| device.GetId().ok())
            .and_then(|raw| {
                let text = raw.to_string().ok();
                CoTaskMemFree(Some(raw.0.cast()));
                text
            });
        let endpoints = devices
            .EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)
            .map_err(|e| e.to_string())?;
        let mut first_error = None;
        for index in 0..endpoints.GetCount().map_err(|e| e.to_string())? {
            let result = (|| {
                let endpoint = endpoints.Item(index).map_err(|e| e.to_string())?;
                let raw = endpoint.GetId().map_err(|e| e.to_string())?;
                let id = raw.to_string().map_err(|e| e.to_string());
                CoTaskMemFree(Some(raw.0.cast()));
                let is_default = default
                    .as_ref()
                    .is_some_and(|default| id.as_ref().is_ok_and(|id| id == default));
                let manager: IAudioSessionManager2 = endpoint
                    .Activate(CLSCTX_ALL, None)
                    .map_err(|e| e.to_string())?;
                let sessions = manager.GetSessionEnumerator().map_err(|e| e.to_string())?;
                let mut session_error = None;
                for index in 0..sessions.GetCount().map_err(|e| e.to_string())? {
                    let single = (|| -> Result<(), String> {
                        let session = sessions.GetSession(index).map_err(|e| e.to_string())?;
                        let info: IAudioSessionControl2 = match session.cast() {
                            Ok(info) => info,
                            Err(_) => return Ok(()),
                        };
                        let mut pid = 0;
                        let result = (Interface::vtable(&info).GetProcessId)(
                            Interface::as_raw(&info),
                            &mut pid,
                        );
                        if result.0 != 0 {
                            if owned.contains(&pid) {
                                return Err("游戏音频会话由多个进程共享，暂不修改。".into());
                            }
                            return Ok(());
                        }
                        if !owned.contains(&pid) {
                            return Ok(());
                        }
                        let raw = info
                            .GetSessionInstanceIdentifier()
                            .map_err(|e| e.to_string())?;
                        let key = raw.to_string().map_err(|e| e.to_string());
                        CoTaskMemFree(Some(raw.0.cast()));
                        action(&session, pid, key?, is_default)
                    })();
                    // 单会话瞬时退出或共享异常不阻断同端点其余多开窗口的静音控制。
                    if let Err(err) = single
                        && session_error.is_none()
                    {
                        session_error = Some(err);
                    }
                }
                session_error.map_or(Ok(()), Err)
            })();
            if let Err(error) = result
                && first_error.is_none()
            {
                first_error = Some(error);
            }
        }
        first_error.map_or(Ok(()), Err)
    }
    .map_err(|e| format!("声音会话管理失败：{e}"))
}
