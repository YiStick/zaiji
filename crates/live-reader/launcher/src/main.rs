// 解析命令行参数并调用游戏读取桥接程序。
mod batch;
mod bridge;
mod data_directory;
mod modules;
mod remote_memory;
mod scopes_arg;
mod validate;
use bridge::run;
use data_directory::safe_write_file;
use std::{env, path::Path};
use validate::TargetExpectation;

/// 从命令行提取可选键值参数（如 `--expected-created` / `--expected-image`）。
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

// 读取进程编号和桥接库路径，失败时返回非零退出状态。
fn main() {
    // args：命令行参数。
    let mut args: Vec<_> = env::args().collect();
    // root 为客户端显式传入的用户结果目录，不依赖开发工作区。
    let root = data_directory::parse(&mut args).unwrap_or_else(|error| {
        eprintln!("{error}");
        std::process::exit(2)
    });
    let cli_scopes = scopes_arg::parse(&mut args).unwrap_or_else(|error| {
        eprintln!("{error}");
        std::process::exit(2)
    });
    let expected_created = take_opt(&mut args, "--expected-created")
        .and_then(|v| {
            v.map(|s| s.parse::<u64>().map_err(|e| e.to_string()))
                .transpose()
        })
        .unwrap_or_else(|error| {
            eprintln!("{error}");
            std::process::exit(2)
        });
    let expected_image = take_opt(&mut args, "--expected-image").unwrap_or_else(|error| {
        eprintln!("{error}");
        std::process::exit(2)
    });
    // --batch 后依次传入桥接库路径、进度目录和一个或多个进程编号。
    if matches!(
        args.get(1).map(String::as_str),
        Some("--batch" | "--batch-test")
    ) {
        if cli_scopes.is_some() {
            eprintln!("批量读取模式不支持 --scopes 参数");
            std::process::exit(2);
        }
        if args.len() < 5 {
            eprintln!("批量读取参数不足");
            std::process::exit(2);
        }
        // pids 为已验证的数字进程编号列表。
        let pids: Result<Vec<u32>, _> = args[4..].iter().map(|value| value.parse()).collect();
        // expected 是批量模式允许访问的进程名；测试模式只允许模拟进程。
        let expected = if args[1] == "--batch-test" {
            "zaiji-live-mock.exe"
        } else {
            "onmyoji.exe"
        };
        let result = pids.map_err(|error| error.to_string()).and_then(|ids| {
            batch::run_batch(
                Path::new(&args[2]),
                Path::new(&args[3]),
                &ids,
                expected,
                &root,
            )
        });
        if let Err(error) = result {
            eprintln!("{error}");
            std::process::exit(1);
        }
        return;
    }
    if args.len() != 3 && !(args.len() == 4 && args[3] == "--test") {
        eprintln!("用法: zaiji-live-launcher PID 桥接DLL路径 [--test]");
        std::process::exit(2);
    }
    // expected：本次允许连接的目标进程名称。
    let expected = if args.len() == 4 {
        "zaiji-live-mock.exe"
    } else {
        "onmyoji.exe"
    };
    // pid：目标进程编号。
    let pid = match args[1].parse::<u32>() {
        Ok(p) => p,
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(2)
        }
    };
    let agent_path = Path::new(&args[2]);
    if let Err(e) = scopes_arg::write_if_present(&root, pid, agent_path, cli_scopes.as_deref()) {
        eprintln!("{e}");
        std::process::exit(2);
    }
    // result：桥接调用结果（携带可选创建时间与完整路径实现三重核验）。
    let target = TargetExpectation {
        name: expected,
        created: expected_created,
        image: expected_image.as_deref(),
    };
    // SAFETY: agent_path、target 与经 validate_output_dir 校验的 root 在本次同步等待期内全程有效。
    let result = unsafe { run(pid, agent_path, &target, &root) };
    if args.len() == 3 {
        // message：写入日志的执行状态。
        let message = match &result {
            Ok(()) => "桥接线程已完成".to_string(),
            Err(e) => format!("桥接失败：{e}"),
        };
        let _ = safe_write_file(&root.join(format!("launch-{pid}.txt")), message.as_bytes());
    }
    if let Err(e) = result {
        eprintln!("{e}");
        std::process::exit(1);
    }
}
