//! 音频托管线程测试：验证前台音量计算、默认禁用时零监护进程按需挂起以及重复启停的 `stopping` 标志复位。

use super::*;
use crate::{
    runtime::{MultiServices, NoopBindingReaderLocator, NoopEventSink, StoragePaths},
    storage::safe_remove::safe_remove_tree,
};
use std::{
    sync::Arc,
    time::{Instant, SystemTime, UNIX_EPOCH},
};

#[test]
fn only_foreground_game_has_configured_volume() {
    assert_eq!(target_volume(10, Some(10), 20), 0.2);
    assert_eq!(target_volume(11, Some(10), 20), 0.0);
    assert_eq!(target_volume(10, None, 5), 0.0);
    assert_eq!(target_volume(10, Some(10), 5), 0.05);
    // 用户接管前主动系统静音（orig_muted=true）时严禁越权解除静音；仅接管前未静音时允许恢复非零前台发声。
    assert!(!crate::multi_audio_windows::should_unmute_session(
        0.2, true, true
    ));
    assert!(crate::multi_audio_windows::should_unmute_session(
        0.2, true, false
    ));
    assert!(!crate::multi_audio_windows::should_unmute_session(
        0.0, true, false
    ));
    assert!(!crate::multi_audio_windows::should_unmute_session(
        0.2, false, false
    ));
}

#[test]
fn disabled_audio_parks_without_spawning_guard_and_supports_clean_restart() {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("zaiji-audio-lazy-{}-{stamp}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    // 刻意传入不一致的 audio_guard_dir：若默认禁用时仍错误拉起监护进程，multi_audio_guard::start 会立即报错写入 error。
    let paths = StoragePaths::new(dir.clone(), None, dir.join("mismatch-guard"));
    let services = MultiServices::new(
        paths,
        Arc::new(NoopEventSink),
        Arc::new(NoopBindingReaderLocator),
    );

    start(services.clone());
    std::thread::sleep(Duration::from_millis(60));
    assert_eq!(audio_status(&services.audio).unwrap().error, None);

    let stop_began = Instant::now();
    shutdown(&services.audio);
    assert!(stop_began.elapsed() < Duration::from_millis(450));

    // 二次 start 必须复位 stopping=false，不能在刚拉起时立刻误退出。
    start(services.clone());
    std::thread::sleep(Duration::from_millis(40));
    assert!(
        services
            .audio
            .worker
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|w| !w.is_finished())
    );
    shutdown(&services.audio);
    let _ = safe_remove_tree(&dir, &std::env::temp_dir());
}
