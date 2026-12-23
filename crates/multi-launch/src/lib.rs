//! 崽记多开窗口调度、布局算法、账号隔离与进程托管纯 Rust 核心库（零 GUI 运行时依赖）。

pub mod account;
pub mod audio;
pub mod game;
pub mod launch;
pub mod layout;
pub mod logging;
pub mod metrics;
pub mod process;
pub mod runtime;
pub mod startup;
pub mod storage;
pub mod window;

// 保留内部扁平路径再导出，使各领域子模块内部 `crate::multi_*` 路径零回归兼容。
pub(crate) use account::*;
pub(crate) use audio::*;
pub(crate) use game::*;
pub(crate) use launch::*;
pub(crate) use layout::*;
pub(crate) use process::*;
pub(crate) use startup::*;
pub(crate) use window::*;

// 面向宿主与基准运行器的高频核心类型便捷再导出。
pub use account::multi_account_orphan::{
    OrphanAccountProfile, ReattachResult, list_orphan_accounts, purge_orphan_account,
    reattach_orphan_account,
};
pub use account::multi_account_process::{AccountProcess, inspect as inspect_game_process};
pub use audio::multi_audio::{AudioState, AudioStatus};
pub use audio::multi_audio_guard::recovery_mode as audio_recovery_mode;
pub use launch::multi_instance_repair::{InstanceRepairReport, repair_instance_shell};
pub use logging::{LogSink, install_log_sink};
pub use process::multi_process_claim::{
    ClaimConfidence, ClaimScanReport, ClaimedProcess, scan_claimable,
};
pub use process::multi_process_marker::LaunchMode;
pub use process::multi_process_recovery::{
    ClaimRequest, ClaimedWindow, RecoveryState, RecoverySummary, claim_processes,
};
pub use process::multi_process_snapshot::{
    ProcessEntry, game_process_ids, has_running_game_clients, process_snapshot,
};
pub use runtime::{
    BindingReaderLocator, BindingReaderPaths, MultiEventSink, MultiServices,
    NoopBindingReaderLocator, NoopEventSink, PlayerIdentity, StoragePaths, init_server_catalog,
    server_name,
};
pub use storage::{
    config_snapshot::{
        SLOT_ACCOUNTS, SLOT_PROCESSES, SLOT_SETTINGS, SnapshotBundle, capture_from_storage,
        load_latest_valid_snapshot, save_snapshot,
    },
    json_store::{LoadSource, LoadedJson, load_with_previous, save_atomic_with_previous},
    safe_remove::safe_remove_tree,
};
