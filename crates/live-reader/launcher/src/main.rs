// 解析命令行参数并调用游戏读取桥接程序（正式版强制三重进程核验、支持双客户端名并物理隔离测试目标参数）。
mod arch_check;
mod batch;
mod bridge;
mod data_directory;
mod file_identity;
mod modules;
mod pinned_dir;
mod remote_memory;
mod scopes_arg;
mod validate;

use bridge::run;
use data_directory::safe_write_in_pinned;
use std::{env, path::Path};
use validate::{AllowedTargetKind, TargetExpectation};

/// 从命令行提取可选键值参数（如 `--expected-created` / `--expected-image` / `--targets-file`）。
fn take_opt(args: &mut Vec<String>, flag: &str) -> Result<Option<String>, String> {
    let Some(idx) = args.iter().position(|item| item == flag) else {
        return Ok(None);
    };
    if idx + 1 >= args.len() {
        return Err(format!("{flag} 缺少参数值"));
    }
    let val = args.remove(idx + 1);
    args.remove(idx);
    Ok(Some(val))
}

fn exit_arg_error(msg: &str) -> ! {
    eprintln!("{msg}");
    std::process::exit(2)
}

/// 判定首个模式标志是否为批量模式，并在非 `mock-test` 构建中严格拒绝 `--batch-test` 与 `--test`。
fn resolve_batch_mode(args: &[String]) -> Result<Option<AllowedTargetKind>, String> {
    match args.get(1).map(String::as_str) {
        Some("--batch") => Ok(Some(AllowedTargetKind::ProductionGame)),
        Some("--batch-test") => {
            #[cfg(feature = "mock-test")]
            {
                Ok(Some(AllowedTargetKind::MockTest))
            }
            #[cfg(not(feature = "mock-test"))]
            {
                Err("正式版读取启动器已禁用 --batch-test 测试目标参数".into())
            }
        }
        _ => Ok(None),
    }
}

/// 解析单窗目标进程允许类别，在正式构建中严格拒绝 `--test` 参数。
fn resolve_single_mode(args: &[String]) -> Result<(AllowedTargetKind, bool), String> {
    if args.iter().skip(1).any(|item| item == "--test") {
        #[cfg(not(feature = "mock-test"))]
        {
            return Err("正式版读取启动器已禁用 --test 测试目标参数".into());
        }
        #[cfg(feature = "mock-test")]
        if args.len() == 4 && args[3] == "--test" {
            return Ok((AllowedTargetKind::MockTest, true));
        }
    }
    if args.len() != 3 {
        return Err(
            "用法: zaiji-live-launcher PID 桥接DLL路径 --data-dir <目录> --expected-created <时间戳> --expected-image <完整路径>".into(),
        );
    }
    Ok((AllowedTargetKind::ProductionGame, false))
}

fn main() {
    let mut args: Vec<_> = env::args().collect();
    let root = data_directory::parse(&mut args).unwrap_or_else(|e| exit_arg_error(&e));
    let cli_scopes = scopes_arg::parse(&mut args).unwrap_or_else(|e| exit_arg_error(&e));
    let expected_created = take_opt(&mut args, "--expected-created")
        .and_then(|v| {
            v.map(|s| s.parse::<u64>().map_err(|e| e.to_string()))
                .transpose()
        })
        .unwrap_or_else(|e| exit_arg_error(&e));
    let expected_image =
        take_opt(&mut args, "--expected-image").unwrap_or_else(|e| exit_arg_error(&e));
    let targets_file = take_opt(&mut args, "--targets-file").unwrap_or_else(|e| exit_arg_error(&e));

    let batch_expected = resolve_batch_mode(&args).unwrap_or_else(|e| exit_arg_error(&e));
    if let Some(expected_kind) = batch_expected {
        if cli_scopes.is_some() {
            exit_arg_error("批量读取模式不支持 --scopes 参数");
        }
        if args.len() != 4 {
            exit_arg_error("批量读取必须通过 --targets-file <清单路径> 提供完整三元组目标清单");
        }
        let Some(manifest_path) = targets_file.as_deref() else {
            exit_arg_error("批量读取缺少必选 --targets-file <清单路径> 参数");
        };
        let result = batch::load_batch_targets_file(Path::new(manifest_path)).and_then(|targets| {
            batch::run_batch(
                Path::new(&args[2]),
                Path::new(&args[3]),
                &targets,
                expected_kind,
                &root,
            )
        });
        if let Err(error) = result {
            eprintln!("{error}");
            std::process::exit(1);
        }
        return;
    }

    let (expected_kind, is_mock_test) =
        resolve_single_mode(&args).unwrap_or_else(|e| exit_arg_error(&e));
    if expected_created.filter(|&c| c > 0).is_none()
        || expected_image
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .is_none()
    {
        exit_arg_error(
            "单窗读取必须同时传入非空 --expected-created 与 --expected-image 完成三重核验",
        );
    }
    let pid = args[1]
        .parse::<u32>()
        .unwrap_or_else(|e| exit_arg_error(&e.to_string()));
    let agent_path = Path::new(&args[2]);
    let _scopes_guard = scopes_arg::write_if_present(&root, pid, agent_path, cli_scopes.as_deref())
        .unwrap_or_else(|e| exit_arg_error(&e));
    let target = TargetExpectation {
        kind: expected_kind,
        created: expected_created,
        image: expected_image.as_deref(),
    };
    // SAFETY: agent_path、完整三元组 target 与已钉死句柄的实体目录 root 在同步等待期内全程有效。
    let result = unsafe { run(pid, agent_path, &target, root.path()) };
    drop(_scopes_guard);
    if !is_mock_test {
        let message = match &result {
            Ok(()) => "桥接线程已完成".to_string(),
            Err(e) => format!("桥接失败：{e}"),
        };
        let _ = safe_write_in_pinned(&root, &format!("launch-{pid}.txt"), message.as_bytes());
    }
    if let Err(e) = result {
        eprintln!("{e}");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::{resolve_batch_mode, resolve_single_mode, AllowedTargetKind};

    #[test]
    fn enforces_production_flag_boundaries_for_test_switches() {
        let single_test = vec![
            "launcher".into(),
            "100".into(),
            "a.dll".into(),
            "--test".into(),
        ];
        let batch_test = vec!["launcher".into(), "--batch-test".into()];
        #[cfg(feature = "mock-test")]
        {
            assert_eq!(
                resolve_single_mode(&single_test).unwrap(),
                (AllowedTargetKind::MockTest, true)
            );
            assert_eq!(
                resolve_batch_mode(&batch_test).unwrap(),
                Some(AllowedTargetKind::MockTest)
            );
        }
        #[cfg(not(feature = "mock-test"))]
        {
            assert!(resolve_single_mode(&single_test).is_err());
            assert!(resolve_batch_mode(&batch_test).is_err());
        }
        assert_eq!(
            resolve_batch_mode(&["launcher".into(), "--batch".into()]).unwrap(),
            Some(AllowedTargetKind::ProductionGame)
        );
    }
}
