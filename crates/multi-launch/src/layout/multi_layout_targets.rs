// 同轮核实原进程并一次枚举所有目标窗口，不跨操作缓存裸HWND。
use crate::{multi_account_process, multi_launch::LaunchState};
use std::collections::{HashMap, HashSet};
use windows_sys::Win32::{Foundation::HWND, UI::WindowsAndMessaging::GetWindowThreadProcessId};

/// ids为最多五十个唯一稳定标识，state提供原进程身份；未登记、已退出或未出现的窗口不返回。
/// 查询失败仍返回错误，不能把无法核实的进程当作未运行。
pub(crate) fn resolve(
    ids: &[String],
    state: &LaunchState,
) -> Result<HashMap<String, HWND>, String> {
    if ids.len() > 50 {
        return Err("窗口数量或重复标识无效。".into());
    }
    let mut seen = HashSet::with_capacity(ids.len());
    let mut identities = Vec::with_capacity(ids.len());
    for id in ids {
        let norm = crate::multi_launch::normalize_id(id)?;
        if !seen.insert(norm.clone()) {
            return Err("窗口数量或重复标识无效。".into());
        }
        if let Some((identity, _)) = state.identity(&norm)?
            && multi_account_process::is_running(&identity)?
        {
            identities.push((norm, identity));
        }
    }
    let pids: Vec<_> = identities
        .iter()
        .map(|(_, identity)| identity.pid)
        .collect();
    let found = crate::multi_window_search::find(&pids);
    let mut windows = HashMap::with_capacity(identities.len());
    for (id, identity) in identities {
        if let Some(&hwnd) = found.get(&identity.pid) {
            // SAFETY：只读核实枚举句柄的当前归属，外部窗口由系统拥有，不转移所有权。
            let mut owner = 0;
            unsafe {
                GetWindowThreadProcessId(hwnd, &mut owner);
            }
            if owner == identity.pid && multi_account_process::is_running(&identity)? {
                windows.insert(id, hwnd);
            }
        }
    }
    Ok(windows)
}
