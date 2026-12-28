// 攻略一图流 PNG 导出的目录安全校验、ADS/UNC/网络盘拦截、配置原子读写、防覆盖落盘与定位检查。
#[rustfmt::skip]
use crate::{
    diagnostics::dest_guard::{
        canonicalize_safe_reveal_file, ensure_existing_ancestors_safe,
        ensure_not_system_or_other_user_path, is_reserved_dos_segment,
    },
    pet_model_path_check::path_key, protocol_utils::is_forbidden_file_reparse,
    win_security::ensure_safe_local_dir,
};
use serde::{Deserialize, Serialize};
#[rustfmt::skip]
use std::{
    fs::{self, OpenOptions}, io::{self, ErrorKind, Write}, os::windows::fs::OpenOptionsExt,
    path::{Path, PathBuf}, sync::atomic::{AtomicU64, Ordering}, time::{SystemTime, UNIX_EPOCH},
};
use windows_sys::Win32::Storage::FileSystem::FILE_FLAG_OPEN_REPARSE_POINT;

static TMP_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LineupExportDirConfig {
    custom_dir: Option<String>,
}

/// 归一化导出文件主干名，同构拦截尾空格句点与 DOS 保留设备名变体（如 `CON .v1`、`COM¹`、`CONIN$`），确保落盘与资源管理器定位一致。
pub(crate) fn normalize_safe_export_stem(raw_stem: &str, prefix: &str, fallback: &str) -> String {
    let trimmed = raw_stem.trim_end_matches(['.', ' ']);
    if trimmed.is_empty() {
        return fallback.to_owned();
    }
    if is_reserved_dos_segment(trimmed) {
        return format!("{prefix}-{trimmed}");
    }
    trimmed.to_owned()
}

/// 去除 Windows `\\?\` 扩展前缀，返回便于用户阅读与定位的绝对路径文本。
pub(crate) fn display_path(path: &Path) -> String {
    let raw = path.to_string_lossy();
    raw.strip_prefix(r"\\?\").unwrap_or(&raw).to_owned()
}

/// 校验自定义导出目录路径：拒绝 ADS、UNC/混合斜杠/设备路径、网络盘/SUBST、盘符根、跳转段、自顶向下联接、系统及跨用户目录。
#[rustfmt::skip]
pub(crate) fn validate_export_dir(dir: &Path) -> Result<(), String> {
    let Some(raw) = dir.to_str() else { return Err("导出目录路径编码无效。".into()); };
    if matches!(raw.as_bytes(), [b'\\' | b'/', b'\\' | b'/', ..]) {
        return Err("安全限制：导出目录不支持网络 UNC 或设备前缀路径。".into());
    }
    let &[_, b':', b'\\' | b'/', ..] = raw.as_bytes() else {
        return Err("导出目录必须是规范的本地磁盘绝对路径。".into());
    };
    if raw[3..].trim_end_matches(['\\', '/']).is_empty() {
        return Err("安全限制：不能直接将磁盘根目录设为导出目录。".into());
    }
    ensure_existing_ancestors_safe(dir, "导出目录")?;
    let mut nearest_existing: Option<&Path> = None;
    let ancs: Vec<&Path> = dir.ancestors().take_while(|a| a.to_string_lossy().trim_end_matches(['\\', '/']).len() > 3).collect();
    for anc in ancs.into_iter().rev() {
        if fs::symlink_metadata(anc).is_ok() { nearest_existing = Some(anc); } else { break; }
    }
    let check_path = if let Some(existing) = nearest_existing {
        let canon = fs::canonicalize(existing).map_err(|_| "导出目标父目录不可访问。")?;
        canon.join(dir.strip_prefix(existing).unwrap_or(Path::new("")))
    } else {
        dir.to_path_buf()
    };
    ensure_not_system_or_other_user_path(&check_path, "导出文件")
}

/// 从指定配置文件读取自定义导出目录（核验祖先目录非联接、非符号链接与 64 KiB 体积上限）；缺失或非法路径返回 None。
#[rustfmt::skip]
pub(crate) fn read_custom_export_dir(config_path: &Path) -> Result<Option<PathBuf>, String> {
    ensure_existing_ancestors_safe(config_path.parent().ok_or("导出目录配置父路径无效。")?, "导出目录配置")?;
    match fs::symlink_metadata(config_path) {
        Ok(m) if !m.is_file() || is_forbidden_file_reparse(config_path, &m) || m.len() > 65_536 => {
            return Err("导出目录配置文件形态或体积异常。".into());
        }
        Ok(_) => {}
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("无法核验攻略导出目录配置：{e}")),
    }
    let bytes = fs::read(config_path).map_err(|error| format!("无法读取攻略导出目录配置：{error}"))?;
    let parsed: LineupExportDirConfig = serde_json::from_slice(&bytes)
        .map_err(|error| format!("攻略导出目录配置格式无效：{error}"))?;
    let Some(trimmed) = parsed.custom_dir.as_deref().map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(None);
    };
    let candidate = PathBuf::from(trimmed);
    Ok(validate_export_dir(&candidate).ok().map(|()| candidate))
}

/// 原子写入自定义导出目录配置（None 表示恢复默认目录，拒绝重解析点并独占写临时文件）。
#[rustfmt::skip]
pub(crate) fn write_custom_export_dir(config_path: &Path, custom_dir: Option<&Path>) -> Result<(), String> {
    if let Some(dir) = custom_dir { validate_export_dir(dir)?; }
    ensure_safe_local_dir(config_path.parent().ok_or("导出目录配置父路径无效。")?)?;
    match fs::symlink_metadata(config_path) {
        Ok(m) if !m.is_file() || is_forbidden_file_reparse(config_path, &m) => return Err("导出目录配置文件路径形态异常。".into()),
        Ok(_) => {}
        Err(e) if e.kind() == ErrorKind::NotFound => {}
        Err(e) => return Err(format!("无法核验导出目录配置文件状态：{e}")),
    }
    let bytes = serde_json::to_vec_pretty(&LineupExportDirConfig { custom_dir: custom_dir.map(display_path) }).map_err(|e| e.to_string())?;
    let (stamp, seq) = (SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos(), TMP_SEQ.fetch_add(1, Ordering::Relaxed));
    let tmp = config_path.with_extension(format!("json.{}-{stamp}-{seq}.tmp", std::process::id()));
    let write_res = OpenOptions::new().write(true).create_new(true).custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(&tmp).and_then(|mut f| f.write_all(&bytes));
    if let Err(error) = write_res { let _ = fs::remove_file(&tmp); return Err(format!("无法写入导出目录配置：{error}")); }
    fs::rename(&tmp, config_path).map_err(|error| { let _ = fs::remove_file(&tmp); format!("无法提交导出目录配置：{error}") })
}

/// 将 PNG 字节原子写入目标目录；遇重名自动生成 `name (1).png` 递增路径，绝不静默覆盖。
pub(crate) fn write_unique_png_atomic(
    dir: &Path,
    sanitized_name: &str,
    png_bytes: &[u8],
) -> Result<PathBuf, String> {
    validate_export_dir(dir)?;
    ensure_safe_local_dir(dir)?;
    let stem = normalize_safe_export_stem(
        sanitized_name
            .strip_suffix(".png")
            .unwrap_or(sanitized_name),
        "lineup",
        "zaiji-lineup-guide",
    );
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp = dir.join(format!(
        ".zaiji-export-{}-{stamp}-{seq}.tmp",
        std::process::id()
    ));
    #[rustfmt::skip]
    let write_res = OpenOptions::new().write(true).create_new(true).custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(&tmp).and_then(|mut f| f.write_all(png_bytes));
    if let Err(error) = write_res {
        let _ = fs::remove_file(&tmp);
        return Err(format!("写入导出图片失败：{error}"));
    }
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
                if !matches!(fs::symlink_metadata(&target), Err(e) if e.kind() == ErrorKind::NotFound)
                {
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

/// 校验待打开/定位的导出文件路径是否位于允许的导出目录内且为真实本地 `.png` 文件。
pub(crate) fn validate_reveal_png_path(
    target: &Path,
    allowed_dirs: &[PathBuf],
) -> Result<String, String> {
    let canonical = canonicalize_safe_reveal_file(target, "png", "图片文件")?;
    let canon_parent = canonical.parent().ok_or("无法确认图片所在目录。")?;
    let parent_key = path_key(canon_parent);
    if !allowed_dirs.iter().any(|dir| path_key(dir) == parent_key) {
        return Err("安全限制：仅允许定位当前或默认导出目录中的攻略图片。".into());
    }
    Ok(display_path(&canonical))
}
