// 启动前准备实例自身的初始客户区，避免先以1136×640启动再与游戏加载逻辑反复改尺寸。
use crate::{multi_config_files, multi_layout_math::valid_size};
use serde::Deserialize;
use std::{fs, path::Path};

#[path = "multi_launch_size_xml.rs"]
mod xml;

// neox.xml 是小型启动配置，只读取一 MiB 内的已知文本。
const MAX_XML_BYTES: u64 = 1024 * 1024;

/// 前端选定的物理客户区；只用于未运行实例，扫码绑定不提供尺寸时保持游戏默认值。
#[derive(Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LaunchSize {
    /// 目标物理像素宽度和高度，与启动后的精确复测使用同一数值。
    pub width: i32,
    pub height: i32,
}

impl LaunchSize {
    /// 核实命令输入，必须在任何准备或进程创建之前调用。
    pub fn validate(self) -> Result<(), String> {
        if !valid_size(self.width, self.height) {
            return Err("启动窗口宽高超出允许范围。".into());
        }
        Ok(())
    }
}

/// instance 为经过身份与独立目录校验的未运行实例；size 缺失时不改变初始尺寸。
/// 只处理已识别的 UTF-8 neox.xml；缺失或未知结构回退原有启动后确认，不猜测字段。
pub(crate) fn apply(instance: &Path, size: Option<LaunchSize>) -> Result<bool, String> {
    let Some(size) = size else { return Ok(false) };
    size.validate()?;
    // path 只能位于本实例顶层；拒绝链接，避免触及共享安装或其他账号。
    let path = instance.join("neox.xml");
    if !multi_config_files::ordinary(&path)? {
        return Ok(false);
    }
    // metadata 限制读取预算，original 保留原编码与格式；未知编码不改写。
    let metadata = fs::metadata(&path).map_err(|error| error.to_string())?;
    if metadata.len() > MAX_XML_BYTES {
        return Ok(false);
    }
    let original = fs::read(&path).map_err(|error| error.to_string())?;
    let Ok(text) = std::str::from_utf8(&original) else {
        return Ok(false);
    };
    let Some(updated) = xml::rewrite(text, size) else {
        return Ok(false);
    };
    if updated.as_bytes() == original {
        return Ok(false);
    }
    // replace 沿用实例备份和原子替换；只有两个数值发生变化，相同尺寸不重复落盘。
    multi_config_files::replace(instance, "neox.xml", updated.as_bytes())?;
    Ok(true)
}

#[cfg(test)]
#[path = "multi_launch_size_tests.rs"]
mod tests;
