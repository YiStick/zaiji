// 为账号隔离目录补齐文件选择器使用的桌面入口；只关联桌面，不共享登录或游戏设置目录。
use crate::{
    multi_account_environment::private_directory, multi_account_store as store,
    multi_launch::validate_id, runtime::StoragePaths,
};
use std::{fs, io::ErrorKind, path::Path};

// profile 是私有账号目录，desktop 是父客户端解析的真实桌面；已有入口原样保留，返回准备结果。
pub(crate) fn prepare(profile: &Path, desktop: Option<&Path>) -> Result<(), String> {
    private_directory(profile)?;
    // destination 是游戏按 USERPROFILE 拼接的入口；先检查实体，避免覆盖已有文件或失效联接。
    let destination = profile.join("Desktop");
    match fs::symlink_metadata(&destination) {
        Ok(_) if destination.is_dir() => return Ok(()),
        Ok(_) => return Err("账号桌面入口已存在但不可用，请检查后重试；原内容已保留。".into()),
        Err(error) if error.kind() == ErrorKind::NotFound => {}
        Err(error) => return Err(format!("无法检查账号桌面入口：{error}")),
    }
    if let Some(desktop) = desktop.filter(|desktop| desktop.is_absolute() && desktop.is_dir()) {
        // target、owner 使用实际路径排除将桌面指回私有目录的循环；支持中文、空格和重定向桌面。
        let target =
            fs::canonicalize(desktop).map_err(|error| format!("无法解析系统桌面：{error}"))?;
        let owner = fs::canonicalize(profile).map_err(|error| error.to_string())?;
        if !target.starts_with(&owner) && !owner.starts_with(&target) {
            match junction::create(&target, &destination) {
                Ok(()) => return Ok(()),
                // 不支持联接的卷回退到独立实体目录；不修改系统桌面、环境或注册表。
                Err(error) => crate::logging::warn(
                    "multi",
                    &format!("账号桌面联接未建立，将使用独立桌面入口：{error}"),
                ),
            }
        }
    }
    private_directory(&destination)
}

// root 是既有档案根目录，desktop 是实际桌面；只补已初始化账号，不读登录缓存，返回可用数量。
fn repair_profiles(root: &Path, desktop: Option<&Path>) -> Result<usize, String> {
    match fs::symlink_metadata(root) {
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(0),
        Err(error) => return Err(error.to_string()),
        Ok(_) => {}
    }
    // _guard 复用档案文件锁；ready、entry 记录可用入口数量及当前目录，不创建新账号档案。
    let _guard = store::lock(root)?;
    let mut ready = 0;
    for entry in fs::read_dir(root).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        if validate_id(&entry.file_name().to_string_lossy()).is_err()
            || !entry
                .file_type()
                .map_err(|error| error.to_string())?
                .is_dir()
        {
            continue;
        }
        // profile 必须已存在；prepare 再核对私有实体目录，拒绝把登录缓存路径当作联接操作。
        let profile = entry.path().join("profile");
        if !profile.exists() {
            continue;
        }
        match prepare(&profile, desktop) {
            Ok(()) => ready += 1,
            Err(error) => {
                crate::logging::warn("multi", &format!("已有账号桌面入口未修复：{error}"))
            }
        }
    }
    Ok(ready)
}

// paths 提供账号根目录与系统真实桌面；启动时修补旧档案，失败不阻断主界面。
pub fn restore(paths: &StoragePaths) {
    let root = store::root(paths);
    if let Err(error) = repair_profiles(&root, paths.desktop_dir.as_deref()) {
        crate::logging::warn("multi", &format!("账号桌面兼容检查未完成：{error}"));
    }
}

#[cfg(test)]
#[path = "multi_profile_desktop_tests.rs"]
mod tests;
