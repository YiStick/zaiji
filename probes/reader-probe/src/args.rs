// 解析独立诊断探针可选的 `--pid`、`--expected-created`、`--expected-image` 与 `--out` 参数。

/// 命令行诊断过滤参数（支持显式指定目标进程三元组身份与受控输出文件路径）。
#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct ProbeArgs {
    pub(crate) pid: Option<u32>,
    pub(crate) expected_created: Option<u64>,
    pub(crate) expected_image: Option<String>,
    pub(crate) out: Option<String>,
}

/// 解析命令行可选的 `--pid <u32>`、`--expected-created <u64>`、`--expected-image <path>` 与 `--out <path>`。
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
            "--expected-created" => {
                let raw = args
                    .get(idx + 1)
                    .ok_or("--expected-created 缺少创建时间参数")?;
                let ts = raw
                    .parse::<u64>()
                    .map_err(|_| format!("无效创建时间：{raw}"))?;
                if ts == 0 {
                    return Err("--expected-created 不能为 0".into());
                }
                parsed.expected_created = Some(ts);
                idx += 2;
            }
            "--expected-image" => {
                let raw = args.get(idx + 1).ok_or("--expected-image 缺少路径参数")?;
                if raw.trim().is_empty() {
                    return Err("--expected-image 不能为空".into());
                }
                parsed.expected_image = Some(raw.clone());
                idx += 2;
            }
            "--out" => {
                let raw = args.get(idx + 1).ok_or("--out 缺少输出文件路径参数")?;
                if raw.trim().is_empty() {
                    return Err("--out 不能为空".into());
                }
                parsed.out = Some(raw.clone());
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
    fn parses_optional_triple_identity_and_output_flags() {
        let opts = parse_args(&[
            "--pid".to_string(),
            "4321".to_string(),
            "--expected-created".to_string(),
            "133500000000000000".to_string(),
            "--expected-image".to_string(),
            r"D:\Onmyoji\bin\onmyoji_future.exe".to_string(),
            "--out".to_string(),
            r"D:\Temp\probe.txt".to_string(),
        ])
        .expect("合法参数应解析通过");
        assert_eq!(opts.pid, Some(4321));
        assert_eq!(opts.expected_created, Some(133_500_000_000_000_000));
        assert_eq!(
            opts.expected_image.as_deref(),
            Some(r"D:\Onmyoji\bin\onmyoji_future.exe")
        );
        assert_eq!(opts.out.as_deref(), Some(r"D:\Temp\probe.txt"));
        assert!(parse_args(&["--pid".to_string(), "abc".to_string()]).is_err());
        assert!(parse_args(&["--expected-created".to_string(), "0".to_string()]).is_err());
        assert!(parse_args(&["--unknown".to_string()]).is_err());
    }
}
