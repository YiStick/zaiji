// 区分安装组件、经编译期 SHA-256 强验并暂存于 Owner(BA)+High MIC 受锁目录的运行副本与读取结果目录。
#[path = "reader_runtime.rs"]
pub(crate) mod runtime;

use std::{
    fs::{self, File},
    path::{Path, PathBuf},
    sync::{Arc, OnceLock},
};
use tauri::Manager;

#[rustfmt::skip]
const COMP_NAMES: [&str; 4] = ["zaiji-live-launcher.exe", "zaiji_live_agent_v1.dll", "zaiji_identity_agent_v1.dll", "zaiji_location_agent_v1.dll"];
#[rustfmt::skip]
const PINNED_SHA256: [&str; 4] = [env!("ZAIJI_PINNED_LAUNCHER_SHA256"), env!("ZAIJI_PINNED_LIVE_AGENT_SHA256"), env!("ZAIJI_PINNED_IDENTITY_AGENT_SHA256"), env!("ZAIJI_PINNED_LOCATION_AGENT_SHA256")];

static RESOURCES: OnceLock<ReaderResources> = OnceLock::new();

struct ReaderResources {
    packaged: ReaderPaths,
    directory: PathBuf,
    enforce_pinned_hashes: bool,
}

/// 读取结果根目录、头像缓存目录、已校验四组件路径及跨越子进程全程的（受锁目录锚定锁 + 启动器只读锁）。
#[derive(Clone)]
pub(crate) struct ReaderPaths {
    pub(crate) root: PathBuf,
    pub(crate) avatars_dir: PathBuf,
    pub(crate) launcher: PathBuf,
    pub(crate) live_agent: PathBuf,
    pub(crate) identity_agent: PathBuf,
    pub(crate) location_agent: PathBuf,
    pub(crate) runtime_pin: Option<Arc<(File, File)>>,
}

/// 仅调试构建编译期解析开发工作区读取器目录，发布产物绝不嵌入本机源码路径。
#[cfg(debug_assertions)]
fn resolve_dev_components(resource: &Path) -> Option<PathBuf> {
    let dbg = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/debug");
    #[rustfmt::skip]
    let is_dev = std::env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf)) == Some(dbg);
    (is_dev && !resource.join(COMP_NAMES[1]).is_file()).then(|| {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../crates/live-reader/target/debug")
    })
}

#[cfg(not(debug_assertions))]
fn resolve_dev_components(_resource: &Path) -> Option<PathBuf> {
    None
}

fn expected_hash(enforce: bool, pinned: &'static str) -> Option<&'static str> {
    (cfg!(not(debug_assertions)) || (enforce && !pinned.is_empty())).then_some(pinned)
}

/// 严格按白名单遍历清扫 `reader-runtime/`：任何未知文件或子目录因占锁或 `DELETE_PENDING` 残留时在清完其余项后 Fail-Closed 报错。
pub(crate) fn scrub_runtime_dir(directory: &Path, active_targets: &[&Path]) -> Result<(), String> {
    let dm = fs::symlink_metadata(directory).map_err(|e| format!("核验读取运行目录失败：{e}"))?;
    if !dm.is_dir() || crate::protocol_utils::is_symlink_or_reparse(&dm) {
        return Err("读取运行目录不是实体目录".into());
    }
    let dir = directory
        .canonicalize()
        .map_err(|e| format!("解析读取运行目录失败：{e}"))?;
    let keep = runtime::build_runtime_keep_list(active_targets);
    let cur_tmp = format!(".reader-{}-", std::process::id());
    let mut first_err: Option<String> = None;
    for entry in fs::read_dir(&dir).map_err(|e| format!("遍历读取运行目录失败：{e}"))? {
        let entry = entry.map_err(|e| format!("读取运行目录项失败：{e}"))?;
        let lower = entry.file_name().to_string_lossy().to_ascii_lowercase();
        if keep.contains(&lower) || (lower.starts_with(&cur_tmp) && lower.ends_with(".tmp")) {
            continue;
        }
        let path = entry.path();
        let meta = match fs::symlink_metadata(&path) {
            Ok(m) => m,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            Err(e) => {
                #[rustfmt::skip]
                first_err.get_or_insert(format!("读取非信任节点状态失败（{}）：{e}", path.display()));
                continue;
            }
        };
        runtime::remove_untrusted_runtime_node(&dir, &path, false);
        match fs::symlink_metadata(&path) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Ok(_) if runtime::is_tolerable_locked_stale(&lower, &meta) => {}
            _ => {
                #[rustfmt::skip]
                first_err.get_or_insert(format!("运行目录存在占用的非信任侧载节点：{}", path.display()));
            }
        }
    }
    first_err.map_or(Ok(()), Err)
}

fn stage_and_verify_components(
    directory: &Path,
    source_paths: &ReaderPaths,
    enforce: bool,
) -> Result<ReaderPaths, String> {
    let dir_pin = crate::win_security::ensure_admin_locked_dir_pinned(directory, true)?;
    let mut p = source_paths.clone();
    #[rustfmt::skip]
    let slots = [&mut p.launcher, &mut p.live_agent, &mut p.identity_agent, &mut p.location_agent];
    for (slot, pinned) in slots.into_iter().zip(PINNED_SHA256) {
        let exp = expected_hash(enforce, pinned);
        *slot = runtime::stage_verified_in_locked_dir(directory, slot, exp)
            .map_err(|e| format!("无法准备或校验读取组件 {}：{e}", slot.display()))?;
    }
    scrub_runtime_dir(directory, &p.components())?;
    let exe_exp = expected_hash(enforce, PINNED_SHA256[0]);
    let exe_lock = runtime::verify_locked_readonly(&p.launcher, exe_exp)
        .map_err(|e| format!("无法锁定并校验读取启动器二进制：{e}"))?;
    crate::win_security::verify_child_of_pinned_dir(&dir_pin, directory, &exe_lock, &p.launcher)?;
    p.runtime_pin = Some(Arc::new((dir_pin, exe_lock)));
    Ok(p)
}

impl ReaderPaths {
    fn components(&self) -> [&Path; 4] {
        #[rustfmt::skip]
        let list: [&Path; 4] = [&self.launcher, &self.live_agent, &self.identity_agent, &self.location_agent];
        list
    }

    /// 持 `FILE_SHARE_READ` 只读锁打开受锁运行目录内的启动器副本，强验编译期 `PINNED_SHA256[0]` 与受锁父目录内核归属。
    pub(crate) fn lock_verified_launcher(launcher: &Path) -> Result<File, String> {
        let enforce = RESOURCES.get().is_none_or(|r| r.enforce_pinned_hashes);
        let dir_guard = if let Some(r) = RESOURCES.get() {
            let pin = crate::win_security::ensure_admin_locked_dir_pinned(&r.directory, true)?;
            Some((&r.directory, pin))
        } else {
            None
        };
        let exe =
            runtime::verify_locked_readonly(launcher, expected_hash(enforce, PINNED_SHA256[0]))
                .map_err(|err| format!("无法锁定并校验读取启动器二进制：{err}"))?;
        if let Some((dir_path, ref pin)) = dir_guard {
            crate::win_security::verify_child_of_pinned_dir(pin, dir_path, &exe, launcher)?;
        }
        Ok(exe)
    }

    /// 初始化读取基准路径、锁定 `reader-runtime` 与 `avatars` 安全属性、强验 4 个组件哈希并清扫残留与侧载文件。
    pub(crate) fn initialize(app: &tauri::AppHandle) -> Result<(), String> {
        #[rustfmt::skip]
        let resource = app.path().resource_dir().map_err(|e| e.to_string())?.join("readers");
        let ud = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
        #[rustfmt::skip]
        let (root, avatars_dir, directory) = (ud.join("reader-results"), ud.join("avatars"), ud.join("reader-runtime"));
        crate::launcher_exec::prepare_and_sweep_reader_dirs(&root)?;
        crate::win_security::ensure_admin_locked_dir(&avatars_dir, true)?;
        let dev_override = resolve_dev_components(&resource);
        let enforce = dev_override.is_none();
        let paths = Self::at(root, avatars_dir, dev_override.unwrap_or(resource));
        if let Some(missing) = paths.components().into_iter().find(|f| !f.is_file()) {
            return Err(format!("读取组件缺失：{}", missing.display()));
        }
        let _ = stage_and_verify_components(&directory, &paths, enforce)?;
        #[rustfmt::skip]
        let res = ReaderResources { packaged: paths, directory, enforce_pinned_hashes: enforce };
        RESOURCES.set(res).map_err(|_| "读取路径已初始化".into())
    }

    /// 每次启动读取/绑定监听/定位前实时复核目录安全边界、强验 4 个组件编译期 SHA-256 并返回带目录与启动器保活锁的路径集。
    pub(crate) fn current() -> Result<Self, String> {
        let r = RESOURCES.get().ok_or("读取组件尚未初始化")?;
        crate::win_security::ensure_safe_local_dir(&r.packaged.root)?;
        crate::win_security::ensure_admin_locked_dir(&r.packaged.avatars_dir, true)?;
        stage_and_verify_components(&r.directory, &r.packaged, r.enforce_pinned_hashes)
    }

    pub(crate) fn at(root: PathBuf, avatars_dir: PathBuf, components: PathBuf) -> Self {
        #[rustfmt::skip]
        let [launcher, live_agent, identity_agent, location_agent] = COMP_NAMES.map(|n| components.join(n));
        #[rustfmt::skip]
        let out = Self { root, avatars_dir, launcher, live_agent, identity_agent, location_agent, runtime_pin: None };
        out
    }
}

/// 核实目标 PID 存活且映像为阴阳师客户端 `onmyoji.exe` 或 `onmyoji_future.exe`，返回完整进程三元组。
pub(crate) fn verify_onmyoji_process(
    pid: u32,
) -> Result<zaiji_multi_launch::AccountProcess, String> {
    let process = zaiji_multi_launch::inspect_game_process(pid, String::new())
        .map_err(|_| "无法核实目标游戏进程，请确认游戏正在运行且权限足够。".to_owned())?
        .ok_or_else(|| "目标游戏进程不是有效的阴阳师客户端或已退出。".to_owned())?;
    #[rustfmt::skip]
    let is_game = Path::new(&process.image).file_name().and_then(|n| n.to_str())
        .is_some_and(|n| ["onmyoji.exe", "onmyoji_future.exe"].iter().any(|g| n.eq_ignore_ascii_case(g)));
    #[rustfmt::skip]
    let res = is_game.then_some(process).ok_or_else(|| "目标游戏进程不是有效的阴阳师客户端或已退出。".into());
    res
}
