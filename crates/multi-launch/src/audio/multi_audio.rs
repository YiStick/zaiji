// 常驻管理本工具已核实游戏的音频；禁用且无待恢复记录时零轮询挂起、不拉起额外监护子进程。
use crate::{
    multi_audio_store::{self as store, Settings},
    multi_audio_windows::SessionVolumes,
    runtime::MultiServices,
};
use serde::Serialize;
use std::{
    sync::{
        Condvar, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    thread::{self, JoinHandle},
    time::Duration,
};

// 界面设置和后台错误跨线程共享；音频 COM 对象只留在工作线程。
pub struct AudioState {
    config_lock: Mutex<()>,
    settings: Mutex<Settings>,
    wake: Condvar,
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
            wake: Condvar::new(),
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

// 配置范围由后端校验；变更时立即经 Condvar 唤醒后台音频线程同步应用或恢复。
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
    services.audio.wake.notify_all();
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
    services.audio.stopping.store(false, Ordering::Release);
    let handle = services.clone();
    let worker = thread::spawn(move || {
        let root = handle.paths.audio_dir();
        let preparation = (|| {
            if let Some(settings) = store::settings(&root)? {
                *handle
                    .audio
                    .settings
                    .lock()
                    .unwrap_or_else(|e| e.into_inner()) = settings;
            }
            let mut sessions = SessionVolumes::new(root.clone(), true)?;
            if sessions.has_pending_originals() {
                sessions.restore()?;
            }
            Ok::<_, String>(sessions)
        })();
        let mut sessions = match preparation {
            Ok(sessions) => sessions,
            Err(error) => {
                *handle.audio.error.lock().unwrap_or_else(|e| e.into_inner()) = Some(error);
                return;
            }
        };
        let mut guard_started = false;
        loop {
            let stopping = handle.audio.stopping.load(Ordering::Acquire);
            let settings = *handle
                .audio
                .settings
                .lock()
                .unwrap_or_else(|e| e.into_inner());
            let need_guard = !stopping && (settings.enabled || sessions.has_pending_originals());
            let result = if need_guard && !guard_started {
                match crate::multi_audio_guard::start(&root, &handle.paths.audio_guard_dir) {
                    Ok(()) => {
                        guard_started = true;
                        None
                    }
                    Err(err) => Some(Err(err)),
                }
            } else {
                None
            };
            let result = match result {
                Some(guard_err) => guard_err,
                None if stopping || !settings.enabled => {
                    if sessions.has_pending_originals() {
                        sessions.restore()
                    } else {
                        Ok(())
                    }
                }
                None => handle.launch.running_processes().and_then(|processes| {
                    let foreground = crate::multi_audio_windows::foreground_pid();
                    sessions.apply(&processes, |pid| {
                        target_volume(pid, foreground, settings.volume)
                    })
                }),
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
            let guard = handle
                .audio
                .settings
                .lock()
                .unwrap_or_else(|e| e.into_inner());
            if handle.audio.stopping.load(Ordering::Acquire) {
                continue;
            }
            if !guard.enabled && !sessions.has_pending_originals() {
                drop(handle.audio.wake.wait(guard));
            } else {
                drop(
                    handle
                        .audio
                        .wake
                        .wait_timeout(guard, Duration::from_millis(500)),
                );
            }
        }
    });
    *services
        .audio
        .worker
        .lock()
        .unwrap_or_else(|e| e.into_inner()) = Some(worker);
}

// 正常退出时立即唤醒并等待后台恢复音量；不会关闭游戏。
pub fn shutdown(state: &AudioState) {
    state.stopping.store(true, Ordering::Release);
    state.wake.notify_all();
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
#[path = "multi_audio_tests.rs"]
mod tests;
