/** @file 存量冻结基线：记录 Rust 生产代码中既有未标注 SAFETY 的 unsafe 块与裸 .unwrap() 上限，严禁任何新增。 */

/** 单文件存量基线配额（只允许递减清零，严禁新增或上调）。 */
export interface RustSafetyQuota {
  /** 既有缺少 `// SAFETY:` 注释的 unsafe 块数量上限。 */
  readonly undocumentedUnsafe: number;
  /** 既有生产路径裸 `.unwrap()` 数量上限。 */
  readonly unwrapCalls: number;
}

/** 以紧凑二元组 `[undocumentedUnsafe, unwrapCalls]` 冻结的存量基线表。 */
const RAW_BASELINE: readonly (readonly [string, number, number])[] = [
  ['apps/desktop/src-tauri/src/autostart_registry.rs', 8, 0],
  ['apps/desktop/src-tauri/src/diagnostics/access_probe.rs', 1, 0],
  ['apps/desktop/src-tauri/src/pet/desktop_pet_drag.rs', 1, 0],
  ['apps/desktop/src-tauri/src/pet/pet_pointer.rs', 3, 0],
  ['apps/desktop/src-tauri/src/reader/batch_reader.rs', 5, 0],
  ['apps/desktop/src-tauri/src/reader/memory_probe.rs', 1, 0],
  ['crates/multi-launch/src/account/multi_account_identity.rs', 0, 1],
  ['crates/multi-launch/src/account/multi_account_process.rs', 2, 0],
  ['crates/multi-launch/src/account/multi_binding_reader.rs', 0, 1],
  ['crates/multi-launch/src/audio/multi_audio.rs', 0, 7],
  ['crates/multi-launch/src/audio/multi_audio_guard.rs', 3, 0],
  ['crates/multi-launch/src/audio/multi_audio_sessions.rs', 1, 0],
  ['crates/multi-launch/src/audio/multi_audio_windows.rs', 7, 0],
  ['crates/multi-launch/src/game/multi_config_files.rs', 0, 2],
  ['crates/multi-launch/src/launch/multi_launch_priority.rs', 5, 0],
  ['crates/multi-launch/src/layout/multi_caption_pin_present.rs', 1, 0],
  ['crates/multi-launch/src/layout/multi_caption_pin_proc.rs', 5, 0],
  ['crates/multi-launch/src/layout/multi_caption_pin_window.rs', 3, 0],
  ['crates/multi-launch/src/layout/multi_caption_pin_zorder.rs', 2, 0],
  ['crates/multi-launch/src/layout/multi_caption_pump.rs', 1, 0],
  ['crates/multi-launch/src/layout/multi_layout.rs', 3, 0],
  ['crates/multi-launch/src/layout/multi_layout_edges.rs', 0, 2],
  ['crates/multi-launch/src/layout/multi_layout_targets.rs', 1, 0],
  ['crates/multi-launch/src/layout/multi_monitors.rs', 7, 0],
  ['crates/multi-launch/src/layout/multi_position_owner.rs', 4, 0],
  ['crates/multi-launch/src/layout/multi_position_pending.rs', 1, 0],
  ['crates/multi-launch/src/metrics/process_handles.rs', 1, 0],
  ['crates/multi-launch/src/process/multi_process_identity.rs', 3, 0],
  ['crates/multi-launch/src/process/multi_process_recovery.rs', 0, 1],
  ['crates/multi-launch/src/startup/multi_startup_resources.rs', 5, 0],
  ['crates/multi-launch/src/startup/multi_startup_task.rs', 1, 0],
  ['crates/multi-launch/src/window/multi_window.rs', 2, 0],
  ['crates/multi-launch/src/window/multi_window_bounds.rs', 4, 0],
  ['crates/multi-launch/src/window/multi_window_caption.rs', 4, 0],
  ['crates/multi-launch/src/window/multi_window_frame.rs', 1, 0],
  ['crates/multi-launch/src/window/multi_window_front.rs', 1, 0],
  ['crates/multi-launch/src/window/multi_window_signal_events.rs', 2, 0],
];

/** 冻结的存量基线映射（键为相对仓库根的正斜杠路径）。 */
export const RUST_SAFETY_BASELINE: Readonly<Record<string, RustSafetyQuota>> = Object.fromEntries(
  RAW_BASELINE.map(([file, undocumentedUnsafe, unwrapCalls]) => [
    file,
    { undocumentedUnsafe, unwrapCalls },
  ]),
);
