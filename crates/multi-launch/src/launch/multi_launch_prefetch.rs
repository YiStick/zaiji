// 可选的小范围只读预热实验，预算和耗时全部计入开始启动后的准备阶段，默认关闭。
use serde::Serialize;
use std::{
    fs::File,
    io::Read,
    path::Path,
    time::{Duration, Instant},
};

// 只读取不含账号数据的已知引擎入口；不扫描资源目录，不修改或清空系统缓存。
const HOT_FILES: &[&str] = &[
    "bin/onmyoji.exe",
    "bin/onmyoji_future.exe",
    "bin/python.dll",
    "bin/world2d.dll",
    "neox.xml",
];
const TIME_BUDGET: Duration = Duration::from_millis(200);
const MAX_MIB: u32 = 64;

/// 报告实际读取字节和时间，不宣称它们已经命中游戏后续的热路径。
#[derive(Clone, Default, Serialize)]
pub struct PrefetchReport {
    // 字节上限、实际读取量、打开的公共入口文件数及整个预读耗时。
    pub budget_bytes: u64,
    pub read_bytes: u64,
    pub file_count: u32,
    pub elapsed_ms: f64,
}

/// root为本轮规范化官方目录，mib为0至64MiB实验预算；缺失文件直接跳过。
pub(crate) fn run(root: &Path, mib: u32) -> Result<PrefetchReport, String> {
    if mib > MAX_MIB {
        return Err("资源预读预算超出限制。".into());
    }
    let mut report = PrefetchReport {
        budget_bytes: u64::from(mib) * 1024 * 1024,
        ..Default::default()
    };
    if mib == 0 {
        return Ok(report);
    }
    let began = Instant::now();
    let mut buffer = vec![0_u8; 64 * 1024];
    for relative in HOT_FILES {
        if report.read_bytes >= report.budget_bytes || began.elapsed() >= TIME_BUDGET {
            break;
        }
        // canonical确保联接没有把读取引到所选安装之外；只操作官方入口文件。
        let Ok(canonical) = root.join(relative).canonicalize() else {
            continue;
        };
        if !canonical.starts_with(root) {
            continue;
        }
        let Ok(mut file) = File::open(canonical) else {
            continue;
        };
        report.file_count += 1;
        while report.read_bytes < report.budget_bytes && began.elapsed() < TIME_BUDGET {
            let amount = buffer
                .len()
                .min((report.budget_bytes - report.read_bytes) as usize);
            match file.read(&mut buffer[..amount]) {
                Ok(0) | Err(_) => break,
                Ok(read) => report.read_bytes += read as u64,
            }
        }
    }
    report.elapsed_ms = began.elapsed().as_secs_f64() * 1000.0;
    Ok(report)
}

#[cfg(test)]
#[path = "multi_launch_prefetch_tests.rs"]
mod tests;
