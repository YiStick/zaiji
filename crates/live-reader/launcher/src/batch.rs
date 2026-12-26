// 一次授权后顺序调用读取桥接，并通过安全原子文件报告各进程的状态。
use crate::bridge::run;
use crate::data_directory::{safe_write_file, validate_output_dir};
use crate::validate::TargetExpectation;
use std::path::Path;

// 执行批量任务；dll 是读取库，directory 是进度目录，pids 是目标进程编号。
pub(crate) fn run_batch(
    dll: &Path,
    directory: &Path,
    pids: &[u32],
    expected: &str,
    root: &Path,
) -> Result<(), String> {
    if pids.is_empty() {
        return Err("批量任务参数无效".into());
    }
    let directory = validate_output_dir(directory)?;
    let target = TargetExpectation {
        name: expected,
        created: None,
        image: None,
    };
    // pid 表示当前处理的游戏进程；各进程独立报告执行结果。
    for &pid in pids {
        safe_write_file(&directory.join(format!("{pid}.start")), b"")
            .map_err(|error| format!("无法写入读取进度：{error}"))?;
        // result 是当前进程的桥接结果，不会中断后续进程。
        // SAFETY: dll、target 与已校验实体目录 root 在整个桥接调用期间有效，句柄由 bridge::run 内部闭环释放。
        let result = unsafe { run(pid, dll, &target, root) };
        // status 为当前进程的完成信息；使用防重解析点原子替换发布。
        let status = match result {
            Ok(()) => serde_json::json!({"ok": true, "error": null}),
            Err(error) => serde_json::json!({"ok": false, "error": error}),
        };
        let completed = directory.join(format!("{pid}.done"));
        safe_write_file(&completed, status.to_string().as_bytes())?;
    }
    Ok(())
}
