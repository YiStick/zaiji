//! 批量资产读取与多开账号档案同步桥接：将宿主 `LivePlayer` 投影为纯 Rust `PlayerIdentity`。

use super::host::services_from;
use crate::live_reader::LivePlayer;
use tauri::AppHandle;
use zaiji_multi_launch::{
    PlayerIdentity, account::multi_account_read_sync::ReadBindings as CoreReadBindings,
};

/// 将宿主资产读取器返回的 `LivePlayer` 投影为账号核对所需的最小身份结构。
pub(crate) fn player_identity_from_live(player: &LivePlayer) -> PlayerIdentity {
    PlayerIdentity {
        name: player.name.clone(),
        server_id: player.server_id,
        old_server_id: player.old_server_id,
        short_id: player.short_id,
    }
}

/// 面向 `reader/batch_reader.rs` 的薄包装，保持原有 `capture(&AppHandle, &[u32])` 与 `sync` 签名。
#[derive(Default)]
pub(crate) struct ReadBindings(CoreReadBindings);

impl ReadBindings {
    /// 读取批次开始前捕获已核对的账号绑定快照。
    pub(crate) fn capture(app: &AppHandle, pids: &[u32]) -> Result<Self, String> {
        let services = services_from(app)?;
        Ok(Self(CoreReadBindings::capture(&services, pids)?))
    }

    /// 将单个已验证资产读取结果同步到对应运行中的已核对账号档案。
    pub(crate) fn sync(
        &self,
        app: &AppHandle,
        pid: u32,
        player: &LivePlayer,
    ) -> Result<(), String> {
        let services = services_from(app)?;
        let identity = player_identity_from_live(player);
        self.0.sync(&services, pid, &identity)
    }
}
