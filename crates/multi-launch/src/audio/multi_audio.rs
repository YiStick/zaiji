// 常驻管理本工具已核实游戏的音频，包含重启后恢复的窗口。
use crate::{
    multi_audio_store::{self as store, Settings},
    multi_audio_windows::SessionVolumes,
    runtime::MultiServices,
};
use serde::Serialize;
use std::{
    sync::{
        Mutex,
        atomic::{AtomicBool, Ordering},
    },
    thread::{self, JoinHandle},
    time::Duration,
};

// 界面设置和后台错误跨线程共享；音频 COM 对象只留在工作线程。
pub struct AudioState {
    config_lock: Mutex<()>,
    settings: Mutex<Settings>,
    error: Mutex<Option<String>>,
    route_mismatches: Mutex<usize>,
    stopping: AtomicBool,
    worker: Mutex<Option<JoinHandle<()>>>,
}

impl Default for AudioState {
    fn default() -> Self {
        Self {
            config_lock: Mutex::new(()),
            settings: Mutex::new(Settings {
                enabled: false,
                volume: 5,
            }),
            error: Mutex::new(None),
            route_mismatches: Mutex::new(0),
            stopping: AtomicBool::new(false),
            worker: Mutex::new(None),
        }
    }
}

#[derive(Serialize)]
pub struct AudioStatus {
    error: Option<String>,
    route_mismatches: usize,
}

// 配置范围由后端校验；禁用时后台恢复被修改的会话音量。
pub fn configure_audio(enabled: bool, volume: u8, services: &MultiServices) -> Result<(), String> {
    if volume > 100 {
        return Err("音量必须在 0 到 100 之间。".into());
    }
    let _write_guard = services
        .audio
        .config_lock
        .lock()
        .map_err(|_| "音量设置不可用。")?;
    let settings = Settings { enabled, volume };
    store::save_settings(&services.paths.audio_dir(), settings)?;
    *services
        .audio
        .settings
        .lock()
        .map_err(|_| "音量设置不可用。")? = settings;
    Ok(())
}

pub fn audio_status(state: &AudioState) -> Result<AudioStatus, String> {
    Ok(AudioStatus {
        error: state.error.lock().map_err(|_| "音量状态不可用。")?.clone(),
        route_mismatches: *state
            .route_mismatches
            .lock()
            .map_err(|_| "输出设备状态不可用。")?,
    })
}

// 比较系统前台进程与托管进程；切换到其他软件时游戏全部静音。
fn target_volume(pid: u32, foreground: Option<u32>, volume: u8) -> f32 {
    if Some(pid) == foreground {
        f32::from(volume) / 100.0
    } else {
        0.0
    }
}

pub fn start(services: MultiServices) {
    let handle = services.clone();
    let worker = thread::spawn(move || {
        let preparation = (|| {
            let root = handle.paths.audio_dir();
            if let Some(settings) = store::settings(&root)? {
                *handle
                    .audio
                    .settings
                    .lock()
                    .unwrap_or_else(|e| e.into_inner()) = settings;
            }
            let mut sessions = SessionVolumes::new(root.clone(), true)?;
            sessions.restore()?;
            crate::multi_audio_guard::start(&root, &handle.paths.audio_guard_dir)?;
            Ok::<_, String>(sessions)
        })();
        let mut sessions = match preparation {
            Ok(sessions) => sessions,
            Err(error) => {
                *handle.audio.error.lock().unwrap_or_else(|e| e.into_inner()) = Some(error);
                return;
            }
        };
        loop {
            let stopping = handle.audio.stopping.load(Ordering::Acquire);
            let settings = *handle
                .audio
                .settings
                .lock()
                .unwrap_or_else(|e| e.into_inner());
            let result = if stopping || !settings.enabled {
                sessions.restore()
            } else {
                handle.launch.running_processes().and_then(|processes| {
                    let foreground = crate::multi_audio_windows::foreground_pid();
                    sessions.apply(&processes, |pid| {
                        target_volume(pid, foreground, settings.volume)
                    })
                })
            };
            *handle.audio.error.lock().unwrap_or_else(|e| e.into_inner()) = result.err();
            *handle
                .audio
                .route_mismatches
                .lock()
                .unwrap_or_else(|e| e.into_inner()) = sessions.route_mismatches;
            if stopping {
                break;
            }
            thread::sleep(Duration::from_millis(500));
        }
    });
    *services
        .audio
        .worker
        .lock()
        .unwrap_or_else(|e| e.into_inner()) = Some(worker);
}

// 正常退出时等待后台恢复音量；不会关闭游戏。
pub fn shutdown(state: &AudioState) {
    state.stopping.store(true, Ordering::Release);
    if let Some(worker) = state
        .worker
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take()
    {
        let _ = worker.join();
    }
}

#[cfg(test)]
mod tests {
    use super::target_volume;
    #[test]
    fn only_foreground_game_has_configured_volume() {
        assert_eq!(target_volume(10, Some(10), 20), 0.2);
        assert_eq!(target_volume(11, Some(10), 20), 0.0);
        assert_eq!(target_volume(10, None, 5), 0.0);
        assert_eq!(target_volume(10, Some(10), 5), 0.05);
    }
}
