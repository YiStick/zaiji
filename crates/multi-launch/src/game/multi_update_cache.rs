// 复用官方安装中已更新的公共索引及版本记录；不复制账号、偏好或登录缓存。
use crate::multi_config_files::{ordinary, read as config, replace, write as write_config};
use serde_json::Value;
use std::{fs, path::Path};

// 这些文件描述公共音频、视频、包状态及着色器版本，没有登录身份字段。
const PUBLIC_INDEXES: &[&str] = &[
    "videoconfig",
    "yinpin_list.json",
    "cloudconfig",
    "featherconfig",
];
// 安装包清单会随官方更新改变；旧实例不能永远沿用第一次复制的清单。
const INSTALL_INDEXES: &[&str] = &[
    "cloud.json",
    "neox.xml",
    "pkginfo.json",
    "pkgmapping.json",
    "static.json",
    "update.ini",
    "win_version",
    "preload1.json",
    "preload2.json",
    "preload12.json",
    "preload13.json",
    "preload14.json",
    "preload15.json",
    "preload16.json",
];
// 仅同步客户端记录的实际资源版本，不复制下载开关或伪造已下载状态。
const VERSIONS: &[&str] = &[
    "last_app_version",
    "last_patch_version",
    "last_script_version",
    "last_res_version",
    "last_engine_version",
];

// 只比较明确的数字版本，不把未知文本当作新版本，也不覆盖比官方源更新的实例记录。
fn version(value: &Value) -> Option<Vec<u64>> {
    value
        .as_str()?
        .split('.')
        .map(str::parse)
        .collect::<Result<Vec<_>, _>>()
        .ok()
}

// 每次启动都检查公共缓存，不依赖星期、一次性初始化标记或上次启动时间。
pub fn sync(root: &Path, instance: &Path) -> Result<(), String> {
    let source = root.join("Documents");
    let documents = instance.join("Documents");
    crate::multi_account_environment::private_directory_labeled(&documents, "游戏实例数据目录")?;
    for name in INSTALL_INDEXES {
        let from = root.join(name);
        let to = instance.join(name);
        if !ordinary(&from)? {
            continue;
        }
        let newer = !ordinary(&to)?
            || fs::metadata(&from).and_then(|meta| meta.modified()).ok()
                > fs::metadata(&to).and_then(|meta| meta.modified()).ok();
        if newer {
            replace(
                instance,
                name,
                &fs::read(from).map_err(|error| error.to_string())?,
            )?;
        }
    }
    // 版本记录仅在资源目录实际指向该官方安装时才可复用。
    for name in ["cloudfilesys3", "cache_server_data", "res"] {
        if source.join(name).is_dir()
            && fs::canonicalize(source.join(name)).ok()
                != fs::canonicalize(documents.join(name)).ok()
        {
            return Err("实例没有共享同一官方资源，不能同步版本记录。".into());
        }
    }
    for name in PUBLIC_INDEXES {
        let from = source.join(name);
        let to = documents.join(name);
        if !ordinary(&from)? {
            continue;
        }
        let newer = !ordinary(&to)?
            || fs::metadata(&from).and_then(|meta| meta.modified()).ok()
                > fs::metadata(&to).and_then(|meta| meta.modified()).ok();
        if newer {
            replace(
                instance,
                &format!("Documents/{name}"),
                &fs::read(from).map_err(|error| error.to_string())?,
            )?;
        }
    }
    // 只合并资源版本；实例已有的角色、音量、显示偏好及未知字段全部保留。
    if let Some((official, _)) = config(&source.join("clientconfig"))? {
        let (mut local, hexadecimal) =
            config(&documents.join("clientconfig"))?.unwrap_or((serde_json::json!({}), true));
        let mut changed = false;
        for key in VERSIONS {
            if let Some(current) = version(&official[key])
                && version(&local[key]).is_none_or(|old| old < current)
            {
                local[*key] = official[key].clone();
                changed = true;
            }
        }
        if changed {
            write_config(instance, &local, hexadecimal)?;
        }
    }
    Ok(())
}

#[cfg(test)]
#[path = "multi_update_cache_tests.rs"]
mod tests;
