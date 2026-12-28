// 为数据档案检测结果附带已核实托管进程的主窗口标题。
use super::GameProcess;
use crate::multi::host::services_from;
use windows_sys::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{GetWindowTextW, GetWindowThreadProcessId},
};
use zaiji_multi_launch::window::multi_window_search;

/// 枚举当前阴阳师进程及托管窗口标题（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) async fn list_game_clients(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
) -> Result<Vec<GameProcess>, String> {
    crate::window_acl::require_main_window(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        // clients 是本轮检测结果；pids 来自核实过创建时间和进程路径的托管记录。
        let mut clients = super::list_game_clients()?;
        let pids = services_from(&app)
            .ok()
            .and_then(|services| services.launch.running_pids().ok())
            .unwrap_or_default();
        // windows 只包含同一轮枚举获得的托管主窗口，不按名称匹配进程。
        let windows = multi_window_search::find(&pids);
        for client in &mut clients {
            client.window_title = windows
                .get(&client.pid)
                .and_then(|&hwnd| read_title(hwnd, client.pid));
        }
        Ok(clients)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// hwnd 为本轮查到的主窗口，pid 为检测结果的进程编号。只读取窗口标题，不更改窗口。
fn read_title(hwnd: HWND, pid: u32) -> Option<String> {
    // units 容纳最多 100 个 Unicode 字符及终止符，与托管窗口标题长度相同。
    let mut units = [0_u16; 201];
    // owner 复核读取标题的窗口仍归属本轮检测对象；len 是实际读取的 UTF-16 长度。
    let mut owner = 0;
    // SAFETY: hwnd 来自当前枚举，缓冲区和进程编号输出地址在调用期间有效。
    let len = unsafe {
        let len = GetWindowTextW(hwnd, units.as_mut_ptr(), units.len() as i32);
        GetWindowThreadProcessId(hwnd, &mut owner);
        len
    };
    if len <= 0 || owner != pid {
        return None;
    }
    // title 只用于显示，既不用于角色身份，也不影响该客户端的读取权限。
    let title = String::from_utf16_lossy(&units[..len as usize]);
    distinguishable_title(&title).map(str::to_owned)
}

/// title 为系统标题栏文本。原生游戏名与按序号生成的默认标题视为未命名。
fn distinguishable_title(title: &str) -> Option<&str> {
    let title = title.trim();
    if title.is_empty() || title.eq_ignore_ascii_case("onmyoji") {
        return None;
    }
    if title.strip_prefix("阴阳师").is_some_and(|suffix| {
        let suffix = suffix.trim();
        suffix
            .strip_prefix("客户端")
            .unwrap_or(suffix)
            .trim()
            .bytes()
            .all(|byte| byte.is_ascii_digit())
    }) {
        return None;
    }
    Some(title)
}

#[cfg(test)]
mod tests {
    use super::distinguishable_title;

    /// 仅展示用户自定义或带区服角色名的可区分窗口标题，过滤默认客户端名与纯序号后缀。
    #[test]
    fn only_distinguishable_captions_are_displayed() {
        for title in ["", "  ", "阴阳师", "阴阳师 01", "阴阳师客户端 6", "Onmyoji"] {
            assert_eq!(distinguishable_title(title), None);
        }
        assert_eq!(
            distinguishable_title(" 晨星-相伴长情 "),
            Some("晨星-相伴长情")
        );
        assert_eq!(distinguishable_title("阴阳师 小号"), Some("阴阳师 小号"));
    }
}
