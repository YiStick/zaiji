// 从嵌入脚本文本的第二行提取十六进制字节转义的 `__reader_root__` UTF-8 路径。
use std::path::PathBuf;

pub(crate) fn extract_reader_root(script: &[u8]) -> Option<PathBuf> {
    let recognized = script.windows(12).any(|w| w == b"ClientAvatar")
        || script.windows(13).any(|w| w == b"location_main");
    if !recognized {
        return None;
    }
    let text = String::from_utf8_lossy(script);
    let literal = text
        .lines()
        .nth(1)
        .and_then(|line| line.strip_prefix("__reader_root__ = b'"))
        .and_then(|line| line.strip_suffix("'.decode('utf-8')"))?;
    let bytes = literal
        .split("\\x")
        .skip(1)
        .map(|byte| u8::from_str_radix(byte, 16))
        .collect::<Result<Vec<u8>, _>>()
        .ok()?;
    let root = String::from_utf8(bytes).ok()?;
    Some(PathBuf::from(root))
}
