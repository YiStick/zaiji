// 攻略一图流 PNG 导出的目录校验、配置原子读写、防覆盖落盘与定位安全检查。
use crate::{
    pet_model_path_check::path_key,
    protocol_utils::{is_forbidden_ancestor_reparse, is_forbidden_file_reparse},
};
use serde::{Deserialize, Serialize};
use std::{
    fs, io,
    path::{Component, Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

/// 持久化到 `app_config_dir()/lineup-export-dir.json` 的配置模型。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LineupExportDirConfig {
    // 非空合法绝对路径表示自定义目录，None 表示使用系统默认目录。
    custom_dir: Option<String>,
}

/// 去除 Windows `\\?\` 扩展前缀，返回便于用户阅读与定位的绝对路径文本。
pub(crate) fn display_path(path: &Path) -> String {
    let raw = path.to_string_lossy();
    raw.strip_prefix(r"\\?\").unwrap_or(&raw).to_owned()
}

/// 校验自定义导出目录路径：拒绝 UNC/设备路径、盘符根、`.`/`..`、联接/符号链接、系统目录及跨用户目录。
pub(crate) fn validate_export_dir(dir: &Path) -> Result<(), String> {
    let raw = dir.to_string_lossy();
    let trimmed = raw.trim();
    if trimmed.is_empty() || raw.chars().any(char::is_control) {
        return Err("导出目录路径包含非法字符。".into());
    }
    if trimmed.starts_with(r"\\") || trimmed.starts_with("//") {
        return Err("安全限制：导出目录不支持网络 UNC 或设备前缀路径。".into());
    }
    let has_dot_segment = trimmed
        .split(['\\', '/'])
        .any(|seg| seg == "." || seg == "..");
    if !dir.is_absolute()
        || has_dot_segment
        || dir
            .components()
            .any(|part| matches!(part, Component::ParentDir | Component::CurDir))
    {
        return Err("导出目录必须是规范的绝对路径。".into());
    }
    if trimmed.trim_end_matches(['\\', '/']).len() <= 3 {
        return Err("安全限制：不能直接将磁盘根目录设为导出目录。".into());
    }
    let mut nearest_existing: Option<PathBuf> = None;
    for ancestor in dir.ancestors() {
        let s = ancestor.to_string_lossy();
        if s.trim_end_matches(['\\', '/']).len() <= 3 {
            break;
        }
        if let Ok(meta) = fs::symlink_metadata(ancestor) {
            if is_forbidden_ancestor_reparse(ancestor, &meta) {
                return Err("安全限制：导出目录及其祖先路径不能包含符号链接或目录联接。".into());
            }
            if !meta.is_dir() {
                return Err("导出目标路径已存在同名文件，请选择文件夹。".into());
            }
            if nearest_existing.is_none() {
                nearest_existing = Some(ancestor.to_path_buf());
            }
        }
    }
    let check_path = if let Some(existing) = nearest_existing {
        let canon = fs::canonicalize(&existing).map_err(|_| "导出目标父目录不可访问。")?;
        canon.join(dir.strip_prefix(&existing).unwrap_or(Path::new("")))
    } else {
        dir.to_path_buf()
    };
    crate::diagnostics::dest_guard::ensure_not_system_or_other_user_path(&check_path, "导出文件")
}

/// 从指定配置文件读取自定义导出目录；缺失、空白或非法路径返回 None。
pub(crate) fn read_custom_export_dir(config_path: &Path) -> Result<Option<PathBuf>, String> {
    if !config_path.exists() {
        return Ok(None);
    }
    let bytes =
        fs::read(config_path).map_err(|error| format!("无法读取攻略导出目录配置：{error}"))?;
    let parsed: LineupExportDirConfig = serde_json::from_slice(&bytes)
        .map_err(|error| format!("攻略导出目录配置格式无效：{error}"))?;
    let Some(raw) = parsed.custom_dir else {
        return Ok(None);
    };
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    let candidate = PathBuf::from(trimmed);
    if validate_export_dir(&candidate).is_err() {
        return Ok(None);
    }
    Ok(Some(candidate))
}

/// 原子写入自定义导出目录配置（None 表示恢复默认目录）。
pub(crate) fn write_custom_export_dir(
    config_path: &Path,
    custom_dir: Option<&Path>,
) -> Result<(), String> {
    if let Some(dir) = custom_dir {
        validate_export_dir(dir)?;
    }
    let parent = config_path.parent().ok_or("导出目录配置父路径无效。")?;
    fs::create_dir_all(parent).map_err(|error| format!("无法创建配置目录：{error}"))?;
    let config = LineupExportDirConfig {
        custom_dir: custom_dir.map(display_path),
    };
    let bytes = serde_json::to_vec_pretty(&config).map_err(|error| error.to_string())?;
    let tmp = config_path.with_extension("json.tmp");
    fs::write(&tmp, bytes).map_err(|error| format!("无法写入导出目录配置：{error}"))?;
    fs::rename(&tmp, config_path).map_err(|error| format!("无法提交导出目录配置：{error}"))?;
    Ok(())
}

/// 将 PNG 字节原子写入目标目录；遇重名自动生成 `name (1).png` 递增路径，绝不静默覆盖。
pub(crate) fn write_unique_png_atomic(
    dir: &Path,
    sanitized_name: &str,
    png_bytes: &[u8],
) -> Result<PathBuf, String> {
    validate_export_dir(dir)?;
    fs::create_dir_all(dir).map_err(|error| format!("无法创建导出目录：{error}"))?;
    let stem = sanitized_name
        .strip_suffix(".png")
        .unwrap_or("zaiji-lineup-guide");
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let tmp = dir.join(format!(".zaiji-export-{}-{stamp}.tmp", std::process::id()));
    fs::write(&tmp, png_bytes).map_err(|error| format!("写入导出图片失败：{error}"))?;
    for seq in 0u32..10_000 {
        let candidate_name = if seq == 0 {
            format!("{stem}.png")
        } else {
            format!("{stem} ({seq}).png")
        };
        let target = dir.join(candidate_name);
        match fs::hard_link(&tmp, &target) {
            Ok(()) => {
                let _ = fs::remove_file(&tmp);
                return Ok(target);
            }
            Err(err) if err.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(_) => {
                if target.exists() {
                    continue;
                }
                if fs::rename(&tmp, &target).is_ok() {
                    return Ok(target);
                }
            }
        }
    }
    let _ = fs::remove_file(&tmp);
    Err("导出目录中同名攻略图数量过多，请整理目录或修改标题后重试。".into())
}

/// 校验待打开/定位的导出文件路径是否位于允许的导出目录内且为真实 `.png` 文件。
pub(crate) fn validate_reveal_png_path(
    target: &Path,
    allowed_dirs: &[PathBuf],
) -> Result<String, String> {
    let raw = target.to_string_lossy();
    if raw.trim().is_empty()
        || raw.chars().any(char::is_control)
        || raw.contains('"')
        || !target.is_absolute()
        || target
            .components()
            .any(|part| matches!(part, Component::ParentDir))
    {
        return Err("待定位的文件路径无效。".into());
    }
    if !target
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("png"))
    {
        return Err("仅支持定位已导出的 PNG 图片文件。".into());
    }
    let meta = fs::symlink_metadata(target).map_err(|_| "导出的图片文件不存在或已被移动。")?;
    if is_forbidden_file_reparse(target, &meta) || !meta.is_file() {
        return Err("目标路径不是有效的本地图片文件。".into());
    }
    let parent = target.parent().ok_or("无法确认图片所在目录。")?;
    let parent_key = path_key(parent);
    let in_allowed = allowed_dirs.iter().any(|dir| path_key(dir) == parent_key);
    if !in_allowed {
        return Err("安全限制：仅允许定位当前或默认导出目录中的攻略图片。".into());
    }
    let canonical = fs::canonicalize(target).unwrap_or_else(|_| target.to_path_buf());
    Ok(display_path(&canonical))
}
