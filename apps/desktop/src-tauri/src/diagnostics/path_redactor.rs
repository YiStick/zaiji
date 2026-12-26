//! 严格 `O(N)` 单遍扫描的 Windows / POSIX 用户目录脱敏器（覆盖带空格用户名、中文标点与自定义 `%USERPROFILE%`）。

const BACKSLASH: char = '\\';

fn is_hard_user_delimiter(ch: char) -> bool {
    matches!(
        ch,
        '"' | '\''
            | '\n'
            | '\r'
            | '\t'
            | '<'
            | '>'
            | '|'
            | '?'
            | '*'
            | ':'
            | ','
            | ';'
            | ')'
            | ']'
            | '}'
            | '，'
            | '。'
            | '；'
            | '：'
            | '）'
            | '】'
            | '」'
            | '、'
    )
}

/// 在 `Users\` 或 `Users/` 之后定位用户名段结束字节偏移：
/// 若 64 字符内存在后续路径分隔符（且空格数 ≤ 2），优先截断至该分隔符以完整覆盖 `John Doe`；否则截断至空白或硬定界符。
fn find_username_end(after: &str) -> usize {
    let mut hard_stop = after.len();
    for (idx, ch) in after.char_indices() {
        if is_hard_user_delimiter(ch) {
            hard_stop = idx;
            break;
        }
        if idx > 128 {
            hard_stop = idx;
            break;
        }
    }
    let window = &after[..hard_stop];
    let mut spaces = 0_usize;
    let mut chars_seen = 0_usize;
    for (idx, ch) in window.char_indices() {
        if ch == BACKSLASH || ch == '/' {
            if chars_seen > 0 && !window[..idx].contains("..") {
                return idx;
            }
            break;
        }
        if ch == ' ' {
            spaces += 1;
            if spaces > 2 {
                break;
            }
        } else if ch.is_whitespace() {
            break;
        }
        chars_seen += 1;
        if chars_seen > 64 {
            break;
        }
    }
    window
        .char_indices()
        .find(|(_, ch)| ch.is_whitespace())
        .map_or(hard_stop, |(idx, _)| idx)
}

/// 使用缓存双游标在 `O(N)` 线性时间内完成全部 `Users\...` 与 `Users/...` 大小写无关脱敏。
fn redact_all_users_segments(raw: &str) -> String {
    // `to_ascii_lowercase` 仅转换单字节 A-Z，严格保持与原 UTF-8 字符串 1:1 字节等长与字符边界对齐。
    let lower = raw.to_ascii_lowercase();
    debug_assert_eq!(lower.len(), raw.len());

    let mut next_bs = lower.find("users\\");
    let mut next_fs = lower.find("users/");
    if next_bs.is_none() && next_fs.is_none() {
        return raw.to_owned();
    }

    let mut out = String::with_capacity(raw.len());
    let mut pos = 0_usize;
    while pos < raw.len() {
        if next_bs.is_some_and(|idx| idx < pos) {
            next_bs = lower[pos..].find("users\\").map(|off| pos + off);
        }
        if next_fs.is_some_and(|idx| idx < pos) {
            next_fs = lower[pos..].find("users/").map(|off| pos + off);
        }
        let hit = match (next_bs, next_fs) {
            (Some(a), Some(b)) if a <= b => Some((a, BACKSLASH)),
            (Some(_), Some(b)) => Some((b, '/')),
            (Some(a), None) => Some((a, BACKSLASH)),
            (None, Some(b)) => Some((b, '/')),
            (None, None) => None,
        };
        let Some((match_idx, sep)) = hit else {
            break;
        };
        out.push_str(&raw[pos..match_idx]);
        let after_users_idx = match_idx + 5;
        let sep_bytes = raw[after_users_idx..]
            .bytes()
            .take_while(|&b| b == sep as u8)
            .count();
        out.push_str("Users");
        out.push_str(&raw[after_users_idx..after_users_idx + sep_bytes]);
        let user_start = after_users_idx + sep_bytes;
        let user_len = find_username_end(&raw[user_start..]);
        if user_len > 0 {
            out.push_str("<REDACTED>");
        }
        pos = user_start + user_len;
    }
    out.push_str(&raw[pos..]);
    out
}

fn replace_ascii_case_insensitive(raw: &str, needle_lower: &str, replacement: &str) -> String {
    if needle_lower.len() < 4 || raw.len() < needle_lower.len() {
        return raw.to_owned();
    }
    let lower = raw.to_ascii_lowercase();
    let Some(first) = lower.find(needle_lower) else {
        return raw.to_owned();
    };
    let mut out = String::with_capacity(raw.len());
    let mut pos = 0_usize;
    let mut cur = Some(first);
    while let Some(idx) = cur {
        out.push_str(&raw[pos..idx]);
        out.push_str(replacement);
        pos = idx + needle_lower.len();
        cur = lower[pos..].find(needle_lower).map(|off| pos + off);
    }
    out.push_str(&raw[pos..]);
    out
}

/// 对日志文本中的 Windows/POSIX `Users` 路径及非默认盘符 `%USERPROFILE%` 执行 `O(N)` 脱敏。
pub(crate) fn sanitize_windows_user_paths(raw: &str) -> String {
    let mut redacted = redact_all_users_segments(raw);
    if let Some(profile_lower) = crate::win_security::current_user_profile_prefix()
        && profile_lower.len() >= 6
        && !profile_lower.contains(r"\users\")
    {
        redacted = replace_ascii_case_insensitive(&redacted, &profile_lower, "<USERPROFILE>");
        let slash_profile = profile_lower.replace('\\', "/");
        redacted = replace_ascii_case_insensitive(&redacted, &slash_profile, "<USERPROFILE>");
        let escaped_profile = profile_lower.replace('\\', r"\\");
        redacted = replace_ascii_case_insensitive(&redacted, &escaped_profile, "<USERPROFILE>");
    }
    redacted
}
