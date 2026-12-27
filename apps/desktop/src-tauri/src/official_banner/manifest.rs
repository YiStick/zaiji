//! 本地多版本官网绘卷清单 `manifest.json` 读写、周三 `07:00` 周期槽位计算与缓存清理。

use crate::protocol_utils::is_forbidden_file_reparse;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Component, Path};
use std::sync::{
    Mutex, OnceLock,
    atomic::{AtomicU64, Ordering},
};

/// 绘卷清单读写改互斥锁，防止启动后台同步与用户切换/删除命令并发踩踏临时文件。
pub(crate) static MANIFEST_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
static MANIFEST_TMP_SEQ: AtomicU64 = AtomicU64::new(1);

/// 供 `sync` 模块在读改写绘卷清单时复用同一串行互斥锁与已持锁落盘函数。
pub(crate) fn lock_manifest() -> std::sync::MutexGuard<'static, ()> {
    MANIFEST_LOCK
        .get_or_init(|| Mutex::new(()))
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

/// 子包内置离线保底绘卷唯一标识（不可删除）。
pub(crate) const BUILTIN_BANNER_ID: &str = "builtin-courtyard-v1";
/// 本地最多保留的非内置官网历史绘卷张数。
pub(crate) const MAX_CACHED_OFFICIAL_BANNERS: usize = 12;
const MANIFEST_FILE: &str = "manifest.json";

/// 单张本地官网绘卷或内置保底绘卷记录。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BannerItem {
    pub id: String,
    pub title: String,
    pub file_name: String,
    pub sha256: String,
    pub fetched_at: String,
    pub source_url: String,
    pub builtin: bool,
    pub protocol_url: String,
}

/// 本地多版本绘卷库清单契约。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BannerManifest {
    pub active_id: String,
    pub last_checked_slot: u64,
    pub items: Vec<BannerItem>,
}

/// 构造始终置底保底的内置平安庭院绘卷条目。
pub(crate) fn builtin_banner_item() -> BannerItem {
    BannerItem {
        id: BUILTIN_BANNER_ID.into(),
        title: "平安月夜庭院（内置保底）".into(),
        file_name: String::new(),
        sha256: "builtin".into(),
        fetched_at: "2026-01-01".into(),
        source_url: "builtin://courtyard-scroll".into(),
        builtin: true,
        protocol_url: String::new(),
    }
}

impl Default for BannerManifest {
    fn default() -> Self {
        Self {
            active_id: BUILTIN_BANNER_ID.into(),
            last_checked_slot: 0,
            items: vec![builtin_banner_item()],
        }
    }
}

/// 计算北京时间（UTC+8）每周三 `07:00` 维护周期递增槽位号。
pub(crate) fn wednesday_0700_cst_slot(unix_secs: u64) -> u64 {
    // 1970-01-07 07:00:00 CST 对应 Unix 514,800 秒；+90,000 秒后恰对齐 604,800 整数倍。
    unix_secs.saturating_add(90_000) / 604_800
}

/// 从绘卷目录读取清单并确保内置保底项始终存在；文件缺失或损坏时安全回退默认清单。
pub(crate) fn load_banner_manifest(banners_dir: &Path) -> BannerManifest {
    let path = banners_dir.join(MANIFEST_FILE);
    let mut manifest = fs::read_to_string(&path)
        .ok()
        .and_then(|txt| serde_json::from_str::<BannerManifest>(&txt).ok())
        .unwrap_or_default();

    if !manifest.items.iter().any(|i| i.id == BUILTIN_BANNER_ID) {
        manifest.items.insert(0, builtin_banner_item());
    }
    if !manifest.items.iter().any(|i| i.id == manifest.active_id) {
        manifest.active_id = BUILTIN_BANNER_ID.into();
    }
    manifest
}

/// 校验缓存绘卷文件名必须为单段无盘符前缀、无路径分隔符与控制字符的安全普通文件名。
pub(crate) fn is_safe_banner_file_name(name: &str) -> bool {
    if name.is_empty()
        || name.len() > 96
        || name.contains([':', '/', '\\'])
        || name.contains("..")
        || name.chars().any(char::is_control)
    {
        return false;
    }
    let mut comps = Path::new(name).components();
    matches!(
        (comps.next(), comps.next()),
        (Some(Component::Normal(_)), None)
    )
}

/// 内部无锁持久化（由已持有 `MANIFEST_LOCK` 的路径调用）。
pub(crate) fn save_banner_manifest_locked(
    banners_dir: &Path,
    manifest: &BannerManifest,
) -> Result<(), String> {
    fs::create_dir_all(banners_dir).map_err(|err| format!("创建绘卷缓存目录失败：{err}"))?;
    let json = serde_json::to_string_pretty(manifest)
        .map_err(|err| format!("序列化绘卷清单失败：{err}"))?;
    let target = banners_dir.join(MANIFEST_FILE);
    let seq = MANIFEST_TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let temp = banners_dir.join(format!("manifest.{}.{seq}.tmp", std::process::id()));
    fs::write(&temp, json.as_bytes()).map_err(|err| format!("写入临时绘卷清单失败：{err}"))?;
    if let Err(err) = fs::rename(&temp, &target) {
        let _ = fs::remove_file(&temp);
        return Err(format!("替换绘卷清单失败：{err}"));
    }
    Ok(())
}

/// 切换当前激活的背景绘卷编号。
pub(crate) fn set_active_banner_in_dir(
    banners_dir: &Path,
    banner_id: &str,
) -> Result<BannerManifest, String> {
    let _guard = lock_manifest();
    let mut manifest = load_banner_manifest(banners_dir);
    if !manifest.items.iter().any(|item| item.id == banner_id) {
        return Err("指定的绘卷版本不存在。".into());
    }
    manifest.active_id = banner_id.to_owned();
    save_banner_manifest_locked(banners_dir, &manifest)?;
    Ok(manifest)
}

fn remove_banner_file_if_plain(banners_dir: &Path, file_name: &str) {
    if is_safe_banner_file_name(file_name) {
        let file_path = banners_dir.join(file_name);
        if fs::symlink_metadata(&file_path)
            .is_ok_and(|meta| meta.is_file() && !is_forbidden_file_reparse(&file_path, &meta))
        {
            let _ = fs::remove_file(file_path);
        }
    }
}

/// 保留最近 `max_keep` 张官网绘卷以及内置/当前激活项，自动淘汰超限旧绘卷缓存文件。
pub(crate) fn prune_excess_official_banners(
    banners_dir: &Path,
    manifest: &mut BannerManifest,
    max_keep: usize,
) {
    let mut kept_official = 0usize;
    let active_id = manifest.active_id.clone();
    manifest.items.retain(|item| {
        if item.builtin {
            return true;
        }
        if item.id == active_id || kept_official < max_keep {
            kept_official += 1;
            true
        } else {
            remove_banner_file_if_plain(banners_dir, &item.file_name);
            false
        }
    });
}

/// 删除指定的非激活、非内置历史缓存绘卷。
pub(crate) fn remove_cached_banner_in_dir(
    banners_dir: &Path,
    banner_id: &str,
) -> Result<BannerManifest, String> {
    if banner_id == BUILTIN_BANNER_ID {
        return Err("内置保底绘卷不可删除。".into());
    }
    let _guard = lock_manifest();
    let mut manifest = load_banner_manifest(banners_dir);
    if manifest.active_id == banner_id {
        return Err("当前激活中的绘卷不可直接删除，请先切换其他绘卷。".into());
    }
    let Some(pos) = manifest.items.iter().position(|item| item.id == banner_id) else {
        return Err("未找到指定的缓存绘卷。".into());
    };
    let removed = manifest.items.remove(pos);
    remove_banner_file_if_plain(banners_dir, &removed.file_name);
    save_banner_manifest_locked(banners_dir, &manifest)?;
    Ok(manifest)
}
