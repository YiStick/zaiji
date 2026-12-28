//! Windows Task Scheduler 开机自启计划任务 XML 组装/作用域核验与受保护目录锁句柄 `<System32>\schtasks.exe` 执行。

use super::{exact_exe_path_matches, format_run_command, normalize_win_path};
#[rustfmt::skip]
use crate::{
    autostart_registry::{CurrentUserIdentity, decode_windows_bytes}, diagnostics::dest_guard::ensure_existing_ancestors_safe,
    protocol_utils::{is_forbidden_file_reparse, is_symlink_or_reparse}, win_security::{ensure_admin_locked_dir_pinned, verify_child_of_pinned_dir},
};
#[rustfmt::skip]
use std::{
    ffi::OsString, fs::{self, OpenOptions}, io::{Read, Write}, os::windows::{ffi::OsStringExt, fs::OpenOptionsExt, process::CommandExt},
    path::{Path, PathBuf}, process::{Command, Stdio}, sync::atomic::{AtomicU64, Ordering}, time::{SystemTime, UNIX_EPOCH},
};
#[rustfmt::skip]
use windows_sys::Win32::{Storage::FileSystem::FILE_FLAG_OPEN_REPARSE_POINT, System::SystemInformation::GetSystemDirectoryW};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const FILE_SHARE_READ_ONLY: u32 = 0x0000_0001;
static TASK_XML_SEQ: AtomicU64 = AtomicU64::new(1);

#[rustfmt::skip]
fn xml_escape(raw: &str) -> String { raw.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;") }
#[rustfmt::skip]
fn xml_unescape(raw: &str) -> String { raw.replace("&quot;", "\"").replace("&apos;", "'").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&") }

/// 将计划任务 XML 字符串编码为带 UTF-16LE BOM（`0xFF, 0xFE`）的字节切片。
#[rustfmt::skip]
pub(super) fn encode_utf16le_bom(xml: &str) -> Vec<u8> {
    let mut out = Vec::with_capacity(2 + xml.len() * 2);
    out.extend_from_slice(&[0xFF, 0xFE]);
    for u in xml.encode_utf16() { out.extend_from_slice(&u.to_le_bytes()); }
    out
}

/// 生成符合 Task Scheduler 1.2 Schema 的交互用户登录自启任务 XML（适配电池供电与无时长截断）。
#[rustfmt::skip]
pub(crate) fn build_autostart_task_xml(exe_path: &Path, user_sid: &str) -> Result<String, String> {
    let _ = format_run_command(exe_path)?;
    if !user_sid.starts_with("S-1-") || !user_sid.bytes().all(|b| b.is_ascii_digit() || b == b'-' || b == b'S') {
        return Err("当前登录用户 SID 无效，无法生成开机自启任务。".into());
    }
    let clean_exe = exe_path.to_str().map(|s| s.strip_prefix(r"\\?\").unwrap_or(s)).ok_or("当前程序路径不是有效的 UTF-8 路径。")?;
    let work_dir = Path::new(clean_exe).parent().and_then(Path::to_str).filter(|s| !s.is_empty()).ok_or("无法解析当前程序所在安装目录。")?;
    let (esc_exe, esc_dir, esc_sid) = (xml_escape(clean_exe), xml_escape(work_dir), xml_escape(user_sid));
    Ok(format!(
        "<?xml version=\"1.0\" encoding=\"UTF-16\"?>\r\n<Task version=\"1.2\" xmlns=\"http://schemas.microsoft.com/windows/2004/02/mit/task\">\r\n  <Triggers><LogonTrigger><Enabled>true</Enabled><UserId>{esc_sid}</UserId></LogonTrigger></Triggers>\r\n  <Principals><Principal id=\"Author\"><UserId>{esc_sid}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>HighestAvailable</RunLevel></Principal></Principals>\r\n  <Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><AllowHardTerminate>true</AllowHardTerminate><StartWhenAvailable>false</StartWhenAvailable><ExecutionTimeLimit>PT0S</ExecutionTimeLimit><Enabled>true</Enabled></Settings>\r\n  <Actions Context=\"Author\"><Exec><Command>&quot;{esc_exe}&quot;</Command><WorkingDirectory>{esc_dir}</WorkingDirectory></Exec></Actions>\r\n</Task>\r\n"
    ))
}

#[rustfmt::skip]
fn extract_all_elements<'a>(xml: &'a str, tag: &str) -> Vec<&'a str> {
    let (open, close, mut out, mut rest) = (format!("<{tag}"), format!("</{tag}>"), Vec::new(), xml);
    while let Some(idx) = rest.find(&open) {
        let after = &rest[idx + open.len()..];
        let Some(&next_b) = after.as_bytes().first() else { break; };
        if !matches!(next_b, b'>' | b'/' | b' ' | b'\t' | b'\r' | b'\n') { rest = after; continue; }
        let Some(gt) = after.find('>') else { break; };
        if after[..gt].trim_end().ends_with('/') { out.push(""); rest = &after[gt + 1..]; continue; }
        let body = &after[gt + 1..];
        let Some(end) = body.find(&close) else { break; };
        out.push(body[..end].trim());
        rest = &body[end + close.len()..];
    }
    out
}

#[rustfmt::skip]
fn extract_single<'a>(xml: &'a str, tag: &str) -> Option<&'a str> { let l = extract_all_elements(xml, tag); (l.len() == 1).then(|| l[0]) }
/// 按 Task Scheduler 1.2 XSD 语义判定块启用态：`<Enabled>` 缺省时默认为 `true`，显式存在时须为 `"true"`。
#[rustfmt::skip]
fn is_block_enabled(block: &str) -> bool { let l = extract_all_elements(block, "Enabled"); l.is_empty() || (l.len() == 1 && l[0].trim().eq_ignore_ascii_case("true")) }

/// 分作用域核验 `<Settings>`、`<LogonTrigger>`、`<Principal>` 与唯一无参 `<Exec>`，返回解转义后的 `<Command>`。
#[rustfmt::skip]
fn parse_verified_user_exec_command(xml: &str, identity: &CurrentUserIdentity) -> Option<String> {
    let settings = extract_single(xml, "Settings")?;
    if !is_block_enabled(settings) { return None; }
    let logon = extract_single(extract_single(xml, "Triggers")?, "LogonTrigger")?;
    if !is_block_enabled(logon) || !extract_single(logon, "UserId").map(xml_unescape).is_some_and(|u| identity.matches_user_id(&u)) {
        return None;
    }
    let principal = extract_single(extract_single(xml, "Principals")?, "Principal")?;
    let priv_ok = extract_single(principal, "RunLevel").is_some_and(|v| v.eq_ignore_ascii_case("HighestAvailable"))
        && extract_single(principal, "LogonType").is_some_and(|v| v.eq_ignore_ascii_case("InteractiveToken"))
        && extract_single(principal, "UserId").map(xml_unescape).is_some_and(|u| identity.matches_user_id(&u));
    if !priv_ok { return None; }
    let actions = extract_single(xml, "Actions")?;
    if !extract_all_elements(actions, "ComHandler").is_empty() { return None; }
    let exec = extract_single(actions, "Exec")?;
    if !extract_all_elements(exec, "Arguments").into_iter().all(|a| a.trim().is_empty()) { return None; }
    extract_single(exec, "Command").map(xml_unescape)
}

/// 核验已注册的计划任务 XML 是否处于启用态、双作用域绑定当前用户、具备 `HighestAvailable` 提权且精确指向当前主程序。
#[rustfmt::skip]
pub(crate) fn task_xml_matches_active_autostart(xml: &str, exe_path: &Path, identity: &CurrentUserIdentity) -> bool {
    parse_verified_user_exec_command(xml, identity).is_some_and(|cmd| exact_exe_path_matches(&cmd, exe_path))
}

/// 判断已有计划任务是否为当前登录用户启用的旧路径崽记任务（如从 `%LOCALAPPDATA%\Zaiji` 或 `\崽记` 迁移至新目录后路径滞后）。
#[rustfmt::skip]
pub(crate) fn task_xml_is_stale_zaiji_for_user(xml: &str, exe_path: &Path, identity: &CurrentUserIdentity) -> bool {
    let Some(cmd) = parse_verified_user_exec_command(xml, identity) else { return false; };
    let norm = normalize_win_path(cmd.trim().trim_matches('"'));
    !exact_exe_path_matches(&cmd, exe_path) && (norm.ends_with("\\zaiji.exe") || norm.ends_with("\\崽记.exe"))
}

#[rustfmt::skip]
fn resolve_verified_schtasks() -> Result<(PathBuf, PathBuf), String> {
    let mut buf = vec![0_u16; 320];
    // SAFETY: `buf` 为可写 UTF-16 缓冲区，容量以码元计传入 `GetSystemDirectoryW`。
    let len = unsafe { GetSystemDirectoryW(buf.as_mut_ptr(), buf.len() as u32) } as usize;
    if len == 0 || len >= buf.len() { return Err("无法解析 Windows System32 目录。".into()); }
    let sys_dir = PathBuf::from(OsString::from_wide(&buf[..len]));
    ensure_existing_ancestors_safe(&sys_dir, "System32 目录")?;
    let exe = sys_dir.join("schtasks.exe");
    let meta = fs::symlink_metadata(&exe).map_err(|e| format!("无法核验 schtasks.exe：{e}"))?;
    if !meta.is_file() || is_symlink_or_reparse(&meta) { return Err("系统 schtasks.exe 状态异常。".into()); }
    Ok((sys_dir, exe))
}

#[rustfmt::skip]
fn validate_task_name(task_name: &str) -> Result<(), String> {
    (!task_name.is_empty() && task_name.len() <= 64 && task_name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'))
        .then_some(()).ok_or_else(|| "计划任务名称包含非法字符。".into())
}

/// 查询指定计划任务的完整 XML 定义（任务不存在返回 `Ok(None)`，优先直读 UTF-16LE 任务文件防非中文系统转码丢字）。
#[rustfmt::skip]
pub(super) fn query_scheduled_task_xml(task_name: &str) -> Result<Option<String>, String> {
    validate_task_name(task_name)?;
    let (sys_dir, schtasks) = resolve_verified_schtasks()?;
    let out = Command::new(&schtasks).current_dir(&sys_dir).creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null()).args(["/Query", "/TN", task_name, "/XML"]).output()
        .map_err(|e| format!("查询开机自启计划任务失败：{e}"))?;
    if !out.status.success() { return Ok(None); }
    let disk_xml = sys_dir.join("Tasks").join(task_name);
    if let Ok(m) = fs::symlink_metadata(&disk_xml) && m.is_file() && !is_forbidden_file_reparse(&disk_xml, &m) && m.len() <= 131_072
        && let Ok(raw) = fs::read(&disk_xml)
    {
        return Ok(Some(decode_windows_bytes(&raw)));
    }
    Ok(Some(decode_windows_bytes(&out.stdout)))
}

/// 在管理员锁权（`SY/BA + High MIC`）锚定目录内创建并持只读共享锁跨进程传递给 `schtasks.exe`，物理阻断中完整性进程 TOCTOU 调包。
#[rustfmt::skip]
pub(super) fn register_scheduled_task_xml(task_name: &str, xml_utf16_bom: &[u8], temp_dir: &Path) -> Result<(), String> {
    validate_task_name(task_name)?;
    let dir_pin = ensure_admin_locked_dir_pinned(temp_dir, false)?;
    let (sys_dir, schtasks) = resolve_verified_schtasks()?;
    let (stamp, seq) = (SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos(), TASK_XML_SEQ.fetch_add(1, Ordering::Relaxed));
    let xml_path = temp_dir.join(format!(".zaiji-autostart-{}-{stamp}-{seq}.xml", std::process::id()));
    let write_res = (|| -> Result<(), String> {
        let mut wf = OpenOptions::new().write(true).create_new(true).share_mode(0)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT).open(&xml_path).map_err(|e| format!("创建开机自启任务定义失败：{e}"))?;
        verify_child_of_pinned_dir(&dir_pin, temp_dir, &wf, &xml_path)?;
        wf.write_all(xml_utf16_bom).and_then(|()| wf.flush()).map_err(|e| format!("写入开机自启任务定义失败：{e}"))
    })();
    if let Err(e) = write_res { let _ = fs::remove_file(&xml_path); return Err(e); }
    let lock_res = (|| -> Result<fs::File, String> {
        let mut rf = OpenOptions::new().read(true).share_mode(FILE_SHARE_READ_ONLY)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT).open(&xml_path).map_err(|e| format!("锁定开机自启任务定义失败：{e}"))?;
        verify_child_of_pinned_dir(&dir_pin, temp_dir, &rf, &xml_path)?;
        let mut check = Vec::with_capacity(xml_utf16_bom.len() + 8);
        rf.read_to_end(&mut check).map_err(|e| format!("复核任务定义失败：{e}"))?;
        (check == xml_utf16_bom).then_some(rf).ok_or_else(|| "开机自启任务定义校验不一致，已中止注册。".into())
    })();
    let read_lock = match lock_res { Ok(f) => f, Err(e) => { let _ = fs::remove_file(&xml_path); return Err(e); } };
    let out = Command::new(&schtasks).current_dir(&sys_dir).creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null()).arg("/Create").arg("/TN").arg(task_name).arg("/XML").arg(&xml_path).arg("/F").output();
    drop(read_lock);
    let _ = fs::remove_file(&xml_path);
    drop(dir_pin);
    let out = out.map_err(|e| format!("调用 schtasks 注册开机自启失败：{e}"))?;
    out.status.success().then_some(()).ok_or_else(|| format!("注册开机自启计划任务失败（需管理员权限且计划任务服务运行中）：{}", decode_windows_bytes(&out.stderr).trim()))
}

/// 幂等删除指定精确名称的开机自启计划任务（绝不使用通配符，任务不存在时直接返回成功）。
#[rustfmt::skip]
pub(super) fn delete_scheduled_task(task_name: &str) -> Result<(), String> {
    validate_task_name(task_name)?;
    let (sys_dir, schtasks) = resolve_verified_schtasks()?;
    let probe = Command::new(&schtasks).current_dir(&sys_dir).creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null()).args(["/Query", "/TN", task_name]).output()
        .map_err(|e| format!("核验开机自启计划任务状态失败：{e}"))?;
    if !probe.status.success() { return Ok(()); }
    let del = Command::new(&schtasks).current_dir(&sys_dir).creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null()).args(["/Delete", "/TN", task_name, "/F"]).output()
        .map_err(|e| format!("删除开机自启计划任务失败：{e}"))?;
    del.status.success().then_some(()).ok_or_else(|| format!("关闭开机自启计划任务失败：{}", decode_windows_bytes(&del.stderr).trim()))
}
