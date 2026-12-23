// 普通资产读取完成后，按原窗口进程及稳定角色身份刷新已核对档案的昵称和原区服。
use crate::{
    multi_account_identity::{ensure_role, role_from_player},
    multi_account_process::{AccountProcess, is_running},
    multi_account_store::{self as store, AccountRecord, AccountRole},
    runtime::{MultiServices, PlayerIdentity},
};

#[cfg(test)]
#[path = "multi_account_read_sync_tests.rs"]
mod tests;

/// 本批次开始前已有的已核对绑定，只用于同步来自对应进程的读取结果。
#[derive(Default)]
pub struct ReadBindings(
    // 本批次关联的档案和进程，未绑定的读取不会写档案。
    Vec<ReadBinding>,
);

/// 一次读取开始前的档案版本。晚到的结果不得覆盖读取期间变化的绑定或角色。
struct ReadBinding {
    // account_id 为档案标识，process 为包含创建时间和路径的原窗口进程。
    account_id: String,
    process: AccountProcess,
    // role 是读取开始前已经核对的角色。
    role: AccountRole,
}

impl ReadBindings {
    /// services 用于定位和锁定档案，pids 是本批次请求的游戏进程编号。
    /// 成功返回读取开始前的绑定快照，档案不可读时返回错误。
    pub fn capture(services: &MultiServices, pids: &[u32]) -> Result<Self, String> {
        // state 和文件锁只在取现有档案快照时持有，游戏读取在锁外进行。
        let root = store::root(&services.paths);
        let _guard = services
            .account
            .0
            .lock()
            .map_err(|_| "账号档案暂不可用。")?;
        let _file_lock = store::lock(&root)?;
        let file = crate::multi_account_cache::load(&root)?;
        // bindings 只包含本轮选择且已有角色核对记录的档案。
        let bindings = file
            .accounts
            .into_iter()
            .filter_map(|account| {
                // process 与 role 分别是档案登记的运行身份和已核对的角色。
                let process = account.active?;
                let role = account.role?;
                pids.contains(&process.pid).then_some(ReadBinding {
                    account_id: account.id,
                    process,
                    role,
                })
            })
            .collect();
        Ok(Self(bindings))
    }

    /// services 提供档案和界面事件，pid 和 player 来自本次已验证的资产读取。
    /// 只有原进程仍在并且角色身份一致时才同步，文件或进程核实失败时返回错误。
    pub fn sync(
        &self,
        services: &MultiServices,
        pid: u32,
        player: &PlayerIdentity,
    ) -> Result<(), String> {
        // role 缺少有效身份时无法用于同步，但不影响资产读取结果。
        let Ok(role) = role_from_player(player) else {
            return Ok(());
        };
        // target 只接受仍存活的原进程，避免 PID 复用将快照写到其他档案。
        let mut target = None;
        for binding in self.0.iter().filter(|binding| binding.process.pid == pid) {
            if is_running(&binding.process)? {
                if target.is_some() {
                    return Err("同一游戏进程对应多个账号档案。".into());
                }
                target = Some(binding);
            }
        }
        let Some(binding) = target else {
            return Ok(());
        };
        if binding.save_role(services, role)? {
            services
                .events
                .on_binding_changed(&binding.account_id)
                .map_err(|error| format!("档案已保存，无法通知界面刷新：{error}"))?;
        }
        Ok(())
    }
}

impl ReadBinding {
    /// services 提供档案目录，role 来自当前进程。返回是否完成一次新的档案写入。
    fn save_role(&self, services: &MultiServices, role: AccountRole) -> Result<bool, String> {
        // state 和文件锁覆盖复查与原子写入。通知界面前先释放两者。
        let root = store::root(&services.paths);
        let _guard = services
            .account
            .0
            .lock()
            .map_err(|_| "账号档案暂不可用。")?;
        let _file_lock = store::lock(&root)?;
        let mut file = crate::multi_account_cache::load(&root)?;
        // record 必须是读取开始时的档案标识，否则本次结果已失去原归属。
        let Some(record) = file
            .accounts
            .iter_mut()
            .find(|record| record.id == self.account_id)
        else {
            return Ok(false);
        };
        if !self.apply(record, role) {
            return Ok(false);
        }
        store::save(&root, &file)?;
        Ok(true)
    }

    /// 核对 record 是否仍为读取开始时的档案与绑定。
    /// role 必须是同一区服和角色编号。只更新展示身份，返回角色信息是否变化。
    fn apply(&self, record: &mut AccountRecord, mut role: AccountRole) -> bool {
        if record.active.as_ref() != Some(&self.process)
            || record.role.as_ref() != Some(&self.role)
            || ensure_role(Some(&self.role), &role).is_err()
        {
            return false;
        }
        role.old_server_id = role.old_server_id.or(self.role.old_server_id);
        if role == self.role {
            return false;
        }
        record.role = Some(role);
        true
    }
}
