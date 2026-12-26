// 解析独立诊断探针可选的 `--pid` 与 `--expected-image` 命令行过滤参数。

/// 命令行诊断过滤参数（支持显式指定目标 `--pid` 与 `--expected-image` 完整可执行路径）。
#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct ProbeArgs {
    pub(crate) pid: Option<u32>,
    pub(crate) expected_image: Option<String>,
}

/// 解析命令行可选的 `--pid <u32>` 与 `--expected-image <path>` 参数。
pub(crate) fn parse_args(args: &[String]) -> Result<ProbeArgs, String> {
    let mut parsed = ProbeArgs::default();
    let mut idx = 0;
    while idx < args.len() {
        match args[idx].as_str() {
            "--pid" => {
                let raw = args.get(idx + 1).ok_or("--pid 缺少进程编号参数")?;
                parsed.pid = Some(raw.parse::<u32>().map_err(|_| format!("无效 PID：{raw}"))?);
                idx += 2;
            }
            "--expected-image" => {
                let raw = args.get(idx + 1).ok_or("--expected-image 缺少路径参数")?;
                parsed.expected_image = Some(raw.clone());
                idx += 2;
            }
            other => return Err(format!("不支持的参数：{other}")),
        }
    }
    Ok(parsed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_optional_pid_and_expected_image_flags() {
        let opts = parse_args(&[
            "--pid".to_string(),
            "4321".to_string(),
            "--expected-image".to_string(),
            r"D:\Onmyoji\bin\onmyoji.exe".to_string(),
        ])
        .expect("合法参数应解析通过");
        assert_eq!(opts.pid, Some(4321));
        assert_eq!(
            opts.expected_image.as_deref(),
            Some(r"D:\Onmyoji\bin\onmyoji.exe")
        );
        assert!(parse_args(&["--pid".to_string(), "abc".to_string()]).is_err());
        assert!(parse_args(&["--unknown".to_string()]).is_err());
    }
}
