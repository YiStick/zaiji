// 桌崽位置五锚点计算、多屏越界钳位与配置持久化的离线单元测试。
use super::*;
use crate::pet_position_store::{read_position_config_at, save_position_config_at};
use std::time::{SystemTime, UNIX_EPOCH};

// 构造独立临时文件路径，确保测试间互不干扰且结束自动清理。
fn temp_config_path(tag: &str) -> std::path::PathBuf {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    std::env::temp_dir().join(format!(
        "zaiji-pet-pos-{tag}-{}-{stamp}.json",
        std::process::id()
    ))
}

#[test]
fn computes_all_five_anchors_at_standard_and_hidpi_scales() {
    let work = AreaRect {
        left: 0,
        top: 0,
        width: 1920,
        height: 1040,
    };
    assert_eq!(
        compute_anchor_position(work, 1.0, PetPositionAnchor::TopLeft),
        (16, 8)
    );
    assert_eq!(
        compute_anchor_position(work, 1.0, PetPositionAnchor::TopRight),
        (1920 - 544 - 16, 8)
    );
    assert_eq!(
        compute_anchor_position(work, 1.0, PetPositionAnchor::BottomLeft),
        (16, 1040 - 340 - 8)
    );
    assert_eq!(
        compute_anchor_position(work, 1.0, PetPositionAnchor::BottomRight),
        (1920 - 544 - 16, 1040 - 340 - 8)
    );
    assert_eq!(
        compute_anchor_position(work, 1.0, PetPositionAnchor::Center),
        ((1920 - 544) / 2, (1040 - 340) / 2)
    );

    // 1.5x 高 DPI 下物理宽高为 816x510，边距为 24x12，无逻辑/物理像素混算偏移。
    let work_hidpi = AreaRect {
        left: 0,
        top: 0,
        width: 2880,
        height: 1560,
    };
    assert_eq!(
        compute_anchor_position(work_hidpi, 1.5, PetPositionAnchor::BottomRight),
        (2880 - 816 - 24, 1560 - 510 - 12)
    );
    assert_eq!(
        compute_anchor_position(work_hidpi, 1.5, PetPositionAnchor::TopLeft),
        (24, 12)
    );
}

#[test]
fn prioritizes_remembered_position_and_respects_toggle() {
    let monitors = [MonitorWork {
        work: AreaRect {
            left: 0,
            top: 0,
            width: 1920,
            height: 1040,
        },
        scale: 1.0,
        is_primary: true,
    }];
    let remembered = PetPositionConfig {
        anchor: PetPositionAnchor::TopLeft,
        remember_last_position: true,
        last_position: Some(PetSavedPosition { x: 420, y: 260 }),
    };
    assert_eq!(
        resolve_open_position(&remembered, &monitors),
        Some((420, 260))
    );

    // 关闭记忆后忽略 last_position，按所选锚点打开。
    let disabled = PetPositionConfig {
        remember_last_position: false,
        ..remembered
    };
    assert_eq!(resolve_open_position(&disabled, &monitors), Some((16, 8)));

    // 默认配置无历史位置时回退右下角。
    assert_eq!(
        resolve_open_position(&PetPositionConfig::default(), &monitors),
        Some((1920 - 544 - 16, 1040 - 340 - 8))
    );
}

#[test]
fn restores_secondary_monitor_and_clamps_when_monitor_unplugged() {
    let primary = MonitorWork {
        work: AreaRect {
            left: 0,
            top: 0,
            width: 1920,
            height: 1040,
        },
        scale: 1.0,
        is_primary: true,
    };
    let left_secondary = MonitorWork {
        work: AreaRect {
            left: -1920,
            top: 0,
            width: 1920,
            height: 1040,
        },
        scale: 1.0,
        is_primary: false,
    };
    let config = PetPositionConfig {
        anchor: PetPositionAnchor::BottomRight,
        remember_last_position: true,
        last_position: Some(PetSavedPosition { x: -1500, y: 300 }),
    };
    // 副屏在线时直接恢复到副屏坐标（支持负坐标）。
    assert_eq!(
        resolve_open_position(&config, &[primary, left_secondary]),
        Some((-1500, 300))
    );
    // 副屏拔出后安全钳位回主屏可见工作区，绝不留在屏幕外。
    assert_eq!(resolve_open_position(&config, &[primary]), Some((0, 300)));

    // 分辨率缩小导致旧坐标越出右下边界时，自动钳位进可见工作区。
    let overflow = PetPositionConfig {
        anchor: PetPositionAnchor::BottomRight,
        remember_last_position: true,
        last_position: Some(PetSavedPosition { x: 2500, y: 1200 }),
    };
    assert_eq!(
        resolve_open_position(&overflow, &[primary]),
        Some((1920 - 544, 1040 - 340))
    );
}

#[test]
fn persists_reads_and_recovers_from_corrupt_or_sentinel_config() {
    let path = temp_config_path("roundtrip");
    // 文件不存在时返回默认配置（右下角 + 开启记忆）。
    assert_eq!(read_position_config_at(&path), PetPositionConfig::default());

    let custom = PetPositionConfig {
        anchor: PetPositionAnchor::Center,
        remember_last_position: false,
        last_position: Some(PetSavedPosition { x: 320, y: 180 }),
    };
    save_position_config_at(&path, &custom).expect("写入位置配置应成功");
    assert_eq!(read_position_config_at(&path), custom);

    // 写入 Windows 最小化哨兵值（-32000）时自动清洗为 None，不污染下次打开。
    let sentinel = PetPositionConfig {
        anchor: PetPositionAnchor::TopRight,
        remember_last_position: true,
        last_position: Some(PetSavedPosition {
            x: -32000,
            y: -32000,
        }),
    };
    save_position_config_at(&path, &sentinel).expect("保存哨兵配置应清洗");
    assert_eq!(read_position_config_at(&path).last_position, None);

    // 损坏 JSON 安全回退默认值。
    std::fs::write(&path, b"{not-valid-json").expect("写入损坏样本");
    assert_eq!(read_position_config_at(&path), PetPositionConfig::default());

    let _ = std::fs::remove_file(&path);
}
